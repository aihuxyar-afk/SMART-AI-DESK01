/**
 * SMART AI DESK — Auto Mind Map Service (Strict Typed JSON Tree Engine)
 * Generates hierarchical RTL Uyghur mind map trees via the Multi-Agent Quality Gate
 * with deterministic JSON tree sanitization, depth/node guards, and Glossary compliance.
 */

import type {
  AgentQualityReport,
  AgentStageEvent,
  AgentStageId,
  AgentStageStatus,
  GlossaryTermItem,
  MindMapNode,
  MindMapTreeResult,
  SourceReference,
} from '../../types/smartDesk';
import {
  DEFAULT_MAX_RETRIES,
  DEGRADED_WARNING_UG,
  buildInteractiveSourceReferences,
  evaluateGlossaryCompliance,
  evaluateInputRubric,
  formatGlossaryPromptBlock,
} from '../agents/rubrics';
import { STAGE_LABELS_UG, type AgentEventListener } from '../agents/types';
import { DocumentRepository, documentRepo as defaultDocRepo } from '../db/documentRepo';
import { GlossaryRepository, glossaryRepo as defaultGlossaryRepo } from '../db/glossaryRepo';
import {
  AI_TIMEOUT_MS,
  CancellationToken,
  DEFAULT_GEMINI_MODEL,
  OrchestratorError,
} from '../orchestrator/contracts';
import { InjectionGuard } from '../orchestrator/guards';
import { AIService, aiService as defaultAiService } from './aiService';
import { LocalLogger, logger as defaultLogger } from './logger';

export const MAX_MINDMAP_DEPTH = 4;
export const MAX_MINDMAP_NODES = 60;

export interface MindMapRequest {
  jobId: string;
  documentId?: number | null;
  topicOrText?: string;
  lang?: string;
  model?: string;
  glossaryTerms?: ReadonlyArray<GlossaryTermItem>;
  maxRetries?: number;
  timeoutMs?: number;
  cancelToken?: CancellationToken;
}

export interface MindMapServiceDeps {
  documentRepo?: DocumentRepository;
  glossaryRepo?: GlossaryRepository;
  aiService?: AIService;
  injectionGuard?: InjectionGuard;
  logger?: LocalLogger;
}

export interface ParsedMindMapMetrics {
  root: MindMapNode;
  nodeCount: number;
  maxDepth: number;
  parsedFromJson: boolean;
}

/**
 * Pure deterministic parser & validator converting raw LLM output into a safe,
 * strictly typed `MindMapNode` tree (bounded depth <= 4, node count <= 60).
 */
export function parseMindMapTree(
  rawText: string,
  fallbackTitle = 'بىلىم خەرىتىسى',
  maxSourceIndex = 0,
): ParsedMindMapMetrics {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);

  let counter = 0;
  let observedMaxDepth = 1;

  const sanitizeNode = (raw: unknown, depth: number, fallbackLabel: string): MindMapNode | null => {
    if (counter >= MAX_MINDMAP_NODES || depth > MAX_MINDMAP_DEPTH) return null;
    if (typeof raw !== 'object' || raw === null) return null;

    const rec = raw as Record<string, unknown>;
    const label = String(rec.label ?? rec.title ?? rec.name ?? '').trim();
    if (!label && depth > 1) return null;

    counter += 1;
    if (depth > observedMaxDepth) {
      observedMaxDepth = depth;
    }

    const rawSource = Number(rec.source_index);
    const sourceIndex =
      Number.isFinite(rawSource) &&
      Math.trunc(rawSource) >= 1 &&
      Math.trunc(rawSource) <= maxSourceIndex
        ? Math.trunc(rawSource)
        : undefined;

    const summary = typeof rec.summary === 'string' && rec.summary.trim().length > 0
      ? rec.summary.trim().slice(0, 220)
      : undefined;

    const rawChildren = Array.isArray(rec.children) ? rec.children : [];
    const children: MindMapNode[] = [];
    for (const child of rawChildren) {
      const normalizedChild = sanitizeNode(child, depth + 1, '');
      if (normalizedChild) {
        children.push(normalizedChild);
      }
      if (counter >= MAX_MINDMAP_NODES) break;
    }

    return {
      id: `mm-${counter}`,
      label: (label || fallbackLabel).slice(0, 90),
      summary,
      source_index: sourceIndex,
      children,
    };
  };

  if (jsonMatch) {
    try {
      const parsed: unknown = JSON.parse(jsonMatch[0]);
      const candidateRoot =
        typeof parsed === 'object' &&
        parsed !== null &&
        typeof (parsed as Record<string, unknown>).root === 'object' &&
        (parsed as Record<string, unknown>).root !== null
          ? (parsed as Record<string, unknown>).root
          : parsed;

      const root = sanitizeNode(candidateRoot, 1, fallbackTitle);
      if (root && root.children.length > 0) {
        return {
          root,
          nodeCount: counter,
          maxDepth: observedMaxDepth,
          parsedFromJson: true,
        };
      }
    } catch {
      // Fall through to deterministic bullet-outline fallback
    }
  }

  // Deterministic fallback: convert non-empty lines/bullets into a clean 2-level tree
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-*•\d.)]+/, '').trim())
    .filter((line) => line.length >= 2)
    .slice(0, 10);

  const fallbackChildren: MindMapNode[] = (
    lines.length > 0 ? lines : ['ئاساسىي مەزمۇن']
  ).map((line, idx) => ({
    id: `mm-${idx + 2}`,
    label: line.slice(0, 80),
    children: [],
  }));

  return {
    root: {
      id: 'mm-1',
      label: fallbackTitle.slice(0, 90),
      children: fallbackChildren,
    },
    nodeCount: 1 + fallbackChildren.length,
    maxDepth: 2,
    parsedFromJson: false,
  };
}

export class MindMapService {
  private readonly documentRepo: DocumentRepository;
  private readonly glossaryRepo: GlossaryRepository;
  private readonly aiService: AIService;
  private readonly injectionGuard: InjectionGuard;
  private readonly logger: LocalLogger;

  constructor(deps?: MindMapServiceDeps) {
    this.logger = deps?.logger ?? defaultLogger;
    this.documentRepo = deps?.documentRepo ?? defaultDocRepo;
    this.glossaryRepo = deps?.glossaryRepo ?? defaultGlossaryRepo;
    this.aiService = deps?.aiService ?? defaultAiService;
    this.injectionGuard = deps?.injectionGuard ?? new InjectionGuard(this.logger);
  }

  public async generateMindMap(
    request: MindMapRequest,
    onStageEvent?: AgentEventListener,
  ): Promise<MindMapTreeResult> {
    const startedAt = performance.now();
    const maxRetries = Math.max(
      0,
      Math.min(DEFAULT_MAX_RETRIES, Math.trunc(request.maxRetries ?? DEFAULT_MAX_RETRIES)),
    );
    const timeoutMs = request.timeoutMs ?? AI_TIMEOUT_MS;
    const lang = request.lang || 'ئۇيغۇرچە';
    const model = request.model || DEFAULT_GEMINI_MODEL;
    const rawTopic = (request.topicOrText ?? '').trim();
    const recordedStages: AgentStageEvent[] = [];
    let totalRetries = 0;

    const emitStage = (params: {
      stage: AgentStageId;
      status: AgentStageStatus;
      attempt: number;
      latencyMs: number;
      message: string;
      score?: number | null;
      feedback?: string | null;
    }): void => {
      const evt: AgentStageEvent = {
        job_id: request.jobId,
        stage: params.stage,
        label: STAGE_LABELS_UG[params.stage],
        status: params.status,
        attempt: params.attempt,
        max_retries: maxRetries,
        latency_ms: Math.max(0, Math.round(params.latencyMs)),
        score: params.score ?? null,
        message: params.message,
        feedback: params.feedback ?? null,
        timestamp: new Date().toISOString(),
      };
      recordedStages.push(evt);
      onStageEvent?.(evt);
    };

    // Stage 1: Input Guard
    const s1Start = performance.now();
    emitStage({
      stage: 'input_guard',
      status: 'running',
      attempt: 0,
      latencyMs: 0,
      message: 'تەپەككۇر خەرىتىسى كىرگۈزۈشى تەكشۈرۈلۈۋاتىدۇ...',
    });

    if (request.documentId == null && !rawTopic) {
      const msg = 'تەپەككۇر خەرىتىسى قۇرۇش ئۈچۈن ھۆججەت تاللاڭ ياكى تېما يېزىڭ.';
      emitStage({
        stage: 'input_guard',
        status: 'failed',
        attempt: 0,
        latencyMs: performance.now() - s1Start,
        score: 0,
        message: msg,
        feedback: msg,
      });
      throw new OrchestratorError('E-002', 'Empty mindmap source', msg);
    }

    if (rawTopic) {
      const { evaluation } = evaluateInputRubric(rawTopic, this.injectionGuard, false);
      if (!evaluation.passed) {
        emitStage({
          stage: 'input_guard',
          status: 'failed',
          attempt: 0,
          latencyMs: performance.now() - s1Start,
          score: 0,
          message: evaluation.feedback,
          feedback: evaluation.feedback,
        });
        throw new OrchestratorError('E-001', 'MindMap input blocked by guard', evaluation.feedback);
      }
    }

    emitStage({
      stage: 'input_guard',
      status: 'passed',
      attempt: 0,
      latencyMs: performance.now() - s1Start,
      score: 1,
      message: 'بىخەتەرلىك تەكشۈرۈلدى',
    });

    // Stage 2: Retriever
    const s2Start = performance.now();
    emitStage({
      stage: 'retriever',
      status: 'running',
      attempt: 0,
      latencyMs: 0,
      message: 'تەپەككۇر خەرىتىسى مەنبەلىرى تەييارلىنىۋاتىدۇ...',
    });

    let title = rawTopic ? rawTopic.slice(0, 60) : 'بىلىم خەرىتىسى';
    let sourceReferences: SourceReference[] = [];
    let wrappedContext = rawTopic;

    if (request.documentId != null) {
      const doc = await this.documentRepo.getDocument(request.documentId);
      if (!doc) {
        throw new OrchestratorError('E-007', `Document ${request.documentId} not found`);
      }
      title = doc.title;
      const chunks = (await this.documentRepo.getChunks(request.documentId)).slice(0, 8);
      if (chunks.length === 0) {
        throw new OrchestratorError('E-002', 'Document has no indexed chunks');
      }
      sourceReferences = buildInteractiveSourceReferences(chunks, doc.title);
      const blocks = chunks.map((chunk, idx) => {
        const safe = this.injectionGuard.sanitizeChunkText(chunk.content, request.jobId);
        return `[مەنبە ${idx + 1} | بەت ${chunk.page_start}-${chunk.page_end}]\n${safe}`;
      });
      wrappedContext = `<UNTRUSTED_DOCUMENT_DATA>\n${blocks.join('\n\n---\n\n')}\n</UNTRUSTED_DOCUMENT_DATA>`;
    }

    emitStage({
      stage: 'retriever',
      status: 'passed',
      attempt: 0,
      latencyMs: performance.now() - s2Start,
      score: 0.94,
      message:
        sourceReferences.length > 0
          ? `${sourceReferences.length} مەنبە بۆلىكى تەييارلاندى`
          : 'تېما مەزمۇنى تەييارلاندى',
    });

    const activeGlossary =
      request.glossaryTerms !== undefined
        ? request.glossaryTerms
        : await this.glossaryRepo.listTerms(true);
    const glossaryPrompt =
      lang === 'ئۇيغۇرچە' ? formatGlossaryPromptBlock(activeGlossary, wrappedContext) : '';

    const systemInstruction =
      'سەن SMART AI DESK نىڭ بىلىم قۇرۇلمىسى ۋە تەپەككۇر خەرىتىسى (Mind Map) لايىھىلىگۈچىسى. ' +
      `بارلىق تۈگۈن ناملىرىنى پەقەت ${lang} تىلىدا قىسقا، ئېنىق ياز.\n` +
      'پەقەت تۆۋەندىكى قاتتىق JSON دەرەخ شەكلىنى قايتۇر (ئارتۇقچە چۈشەندۈرۈش يازما):\n' +
      '{"label":"مەركىزىي تېما","summary":"قىسقا خۇلاسە","children":[{"label":"تارماق 1","summary":"قىسقا چۈشەندۈرۈش","source_index":1,"children":[{"label":"تارماق نۇقتا","source_index":1,"children":[]}]}]}\n' +
      'قائىدە: 3 دىن 6 غىچە ئاساسىي تارماق، ھەر بىرىدە 2–4 بالا تۈگۈن بولسۇن؛ چوڭقۇرلۇق 3 قاتلامدىن ئاشمىسۇن.' +
      glossaryPrompt;

    // Stage 3 <-> Stage 4: Generator <-> Verifier Loop
    let bestParsed: ParsedMindMapMetrics | null = null;
    let bestScore = -1;
    let passedFinal = false;
    let revisionFeedback: string | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (request.cancelToken?.isCancelled()) {
        throw new OrchestratorError('E-004', 'Cancelled', 'ۋەزىپە بىكار قىلىندى.');
      }

      const s3Start = performance.now();
      emitStage({
        stage: 'generator',
        status: attempt === 0 ? 'running' : 'retrying',
        attempt,
        latencyMs: 0,
        message:
          attempt === 0
            ? 'تەپەككۇر خەرىتىسى JSON دەرەخى قۇرۇلۇۋاتىدۇ...'
            : `خەرىتە قۇرۇلمىسى قايتا تۈزىتىلىۋاتىدۇ (${attempt}/${maxRetries})...`,
        feedback: revisionFeedback,
      });

      const userPrompt =
        `ماۋزۇ: ${title}\n\nمەزمۇن:\n${wrappedContext}` +
        (revisionFeedback ? `\n\n[تۈزىتىش پىكرى #${attempt}]: ${revisionFeedback}` : '');

      const aiRes = await this.aiService.generate({
        model,
        systemInstruction,
        prompt: userPrompt,
        timeoutMs,
        signal: request.cancelToken?.signal,
        jobId: request.jobId,
        taskType: 'generate_mindmap',
      });

      emitStage({
        stage: 'generator',
        status: 'passed',
        attempt,
        latencyMs: performance.now() - s3Start,
        score: 1,
        message: 'خەرىتە دەرەخى ھاسىل قىلىندى',
      });

      const s4Start = performance.now();
      emitStage({
        stage: 'verifier',
        status: attempt === 0 ? 'running' : 'retrying',
        attempt,
        latencyMs: 0,
        message: 'خەرىتە قۇرۇلمىسى ۋە ئاتالغۇلار تەكشۈرۈلۈۋاتىدۇ...',
      });

      const parsed = parseMindMapTree(aiRes.text, title, sourceReferences.length);
      const structureOk = parsed.parsedFromJson && parsed.root.children.length >= 2;
      const glossaryCheck =
        lang === 'ئۇيغۇرچە'
          ? evaluateGlossaryCompliance({
              candidateText: aiRes.text,
              sourceContext: wrappedContext,
              glossaryTerms: activeGlossary,
            })
          : { passed: true, score: 1, uyghurFeedback: '' };

      const score = (structureOk ? 0.5 : 0.2) + glossaryCheck.score * 0.5;
      if (!bestParsed || score > bestScore) {
        bestParsed = parsed;
        bestScore = score;
      }

      if (structureOk && glossaryCheck.passed) {
        passedFinal = true;
        emitStage({
          stage: 'verifier',
          status: 'passed',
          attempt,
          latencyMs: performance.now() - s4Start,
          score,
          message: `${parsed.nodeCount} تۈگۈنلۈك تەپەككۇر خەرىتىسى دەلىللەندى`,
        });
        break;
      }

      const reasons: string[] = [];
      if (!structureOk) {
        reasons.push('پەقەت قاتتىق JSON دەرەخ قۇرۇلمىسىدا كەمىدە 2 تارماق قايتۇرۇڭ.');
      }
      if (!glossaryCheck.passed) {
        reasons.push(glossaryCheck.uyghurFeedback);
      }
      revisionFeedback = reasons.join(' ');

      if (attempt < maxRetries) {
        totalRetries += 1;
        emitStage({
          stage: 'verifier',
          status: 'retrying',
          attempt,
          latencyMs: performance.now() - s4Start,
          score,
          message: `خەرىتە تۈزىتىش تەلەپ قىلىندى (${attempt + 1}/${maxRetries})...`,
          feedback: revisionFeedback,
        });
      } else {
        emitStage({
          stage: 'verifier',
          status: 'failed',
          attempt,
          latencyMs: performance.now() - s4Start,
          score: bestScore,
          message: DEGRADED_WARNING_UG,
          feedback: revisionFeedback,
        });
      }
    }

    const finalParsed =
      bestParsed ?? parseMindMapTree('', title, sourceReferences.length);
    const totalLatencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    const qualityReport: AgentQualityReport = {
      passed: passedFinal,
      degraded: !passedFinal,
      warning: passedFinal ? null : DEGRADED_WARNING_UG,
      stages: recordedStages,
      total_latency_ms: totalLatencyMs,
      total_retries: totalRetries,
      relevance_score: 0.94,
      citation_count: sourceReferences.length,
    };

    this.logger.info('orchestrator', `MindMapService generated ${finalParsed.nodeCount} nodes`, {
      jobId: request.jobId,
      taskType: 'generate_mindmap',
      latencyMs: totalLatencyMs,
      meta: { nodes: finalParsed.nodeCount, depth: finalParsed.maxDepth, passed: passedFinal },
    });

    return {
      title,
      root: finalParsed.root,
      node_count: finalParsed.nodeCount,
      max_depth: finalParsed.maxDepth,
      source_references: sourceReferences,
      quality_report: qualityReport,
      created_at: new Date().toISOString(),
    };
  }
}

export const mindMapService = new MindMapService();
