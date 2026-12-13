/**
 * SMART AI DESK — Cross-Document Comparison & Contradiction Matrix Engine (V2.5)
 * Compares 2–5 local documents through the 4-Stage Multi-Agent Quality Gate
 * (Input Guard -> Multi-Doc Retriever -> Structured Matrix Generator <-> Deterministic Verifier)
 * with Glossary compliance, clickable `[مەنبە X]` citations, and maxRetries = 2 circuit breaker.
 */

import type {
  AgentQualityReport,
  AgentStageEvent,
  AgentStageId,
  AgentStageStatus,
  ChunkItem,
  ComparisonCategory,
  ComparisonDocCell,
  ComparisonMatrixRow,
  CrossDocComparisonResult,
  DocumentItem,
  GlossaryTermItem,
  SourceReference,
} from '../../types/smartDesk';
import {
  DEFAULT_MAX_RETRIES,
  DEGRADED_WARNING_UG,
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
import { SearchService, searchService as defaultSearchService } from './searchService';

export const MIN_COMPARE_DOCS = 2;
export const MAX_COMPARE_DOCS = 5;

export interface CrossDocCompareRequest {
  jobId: string;
  documentIds: ReadonlyArray<number>;
  focusQuestion?: string;
  lang?: string;
  model?: string;
  glossaryTerms?: ReadonlyArray<GlossaryTermItem>;
  maxRetries?: number;
  timeoutMs?: number;
  cancelToken?: CancellationToken;
}

export interface CrossDocServiceDeps {
  documentRepo?: DocumentRepository;
  glossaryRepo?: GlossaryRepository;
  searchService?: SearchService;
  aiService?: AIService;
  injectionGuard?: InjectionGuard;
  logger?: LocalLogger;
}

function normalizeCategory(raw: unknown): ComparisonCategory {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'contradiction' || s === 'conflict' || s.includes('زىددىيەت') || s.includes('قارشى')) {
    return 'contradiction';
  }
  if (s === 'difference' || s === 'diff' || s.includes('پەرق')) {
    return 'difference';
  }
  return 'consensus';
}

function clampSourceIndex(raw: unknown, maxRef: number): number | undefined {
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  const int = Math.trunc(n);
  return int >= 1 && int <= maxRef ? int : undefined;
}

/**
 * Pure deterministic parser & normalizer for Comparison Matrix JSON responses.
 */
export function parseComparisonMatrixResponse(
  rawText: string,
  docs: ReadonlyArray<Pick<DocumentItem, 'id' | 'title'>>,
  sourceRefs: ReadonlyArray<SourceReference>,
): ComparisonMatrixRow[] {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const jsonMatch = cleaned.match(/\[[\s\S]*\]/) ?? cleaned.match(/\{[\s\S]*\}/);
  const maxRef = sourceRefs.length;

  const docById = new Map<number, Pick<DocumentItem, 'id' | 'title'>>();
  const docByTitle = new Map<string, Pick<DocumentItem, 'id' | 'title'>>();
  for (const d of docs) {
    docById.set(d.id, d);
    docByTitle.set(d.title.trim().toLowerCase(), d);
  }

  if (jsonMatch) {
    try {
      const parsed: unknown = JSON.parse(jsonMatch[0]);
      const rawRows: unknown[] = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' &&
            parsed !== null &&
            Array.isArray((parsed as Record<string, unknown>).rows)
          ? ((parsed as Record<string, unknown>).rows as unknown[])
          : [];

      const rows: ComparisonMatrixRow[] = [];
      for (let i = 0; i < rawRows.length; i += 1) {
        const entry = rawRows[i];
        if (typeof entry !== 'object' || entry === null) continue;
        const rec = entry as Record<string, unknown>;
        const aspect = String(rec.aspect ?? rec.topic ?? '').trim();
        const summary = String(rec.summary ?? rec.analysis ?? '').trim();
        if (!aspect && !summary) continue;

        const category = normalizeCategory(rec.category);
        const rawCells = Array.isArray(rec.cells) ? rec.cells : [];
        const parsedCells: ComparisonDocCell[] = [];
        const usedDocIds = new Set<number>();

        for (const rawCell of rawCells) {
          if (typeof rawCell !== 'object' || rawCell === null) continue;
          const cellRec = rawCell as Record<string, unknown>;
          const candidateId = Number(cellRec.document_id);
          const candidateTitle = String(cellRec.document_title ?? '').trim();
          const matchedDoc =
            (Number.isFinite(candidateId) ? docById.get(candidateId) : undefined) ??
            docByTitle.get(candidateTitle.toLowerCase()) ??
            docs.find((d) => !usedDocIds.has(d.id));

          if (!matchedDoc) continue;
          usedDocIds.add(matchedDoc.id);

          const stance = String(cellRec.stance ?? cellRec.position ?? cellRec.text ?? '').trim() || 'مەلۇمات تىلغا ئېلىنمىغان';
          const sourceIndex =
            clampSourceIndex(cellRec.source_index, maxRef) ??
            sourceRefs.find((r) => r.document_id === matchedDoc.id)?.source_index;

          parsedCells.push({
            document_id: matchedDoc.id,
            document_title: matchedDoc.title,
            stance,
            source_index: sourceIndex,
          });
        }

        // Guarantee every compared document has a cell in exact document order
        const orderedCells: ComparisonDocCell[] = docs.map((d) => {
          const found = parsedCells.find((c) => c.document_id === d.id);
          if (found) return found;
          const defaultRef = sourceRefs.find((r) => r.document_id === d.id)?.source_index;
          return {
            document_id: d.id,
            document_title: d.title,
            stance: 'بۇ نۇقتىدا ئېنىق بايان تېپىلمىدى',
            source_index: defaultRef,
          };
        });

        const rowIndices = Array.from(
          new Set(
            orderedCells
              .map((c) => c.source_index)
              .filter((v): v is number => typeof v === 'number' && v >= 1 && v <= maxRef),
          ),
        );

        rows.push({
          id: `cmp-row-${i + 1}`,
          aspect: aspect || `سېلىشتۇرۇش نۇقتىسى ${i + 1}`,
          category,
          summary: summary || aspect,
          cells: orderedCells,
          source_indices: rowIndices,
        });
      }

      if (rows.length > 0) {
        return rows;
      }
    } catch {
      // Fall through to deterministic fallback row
    }
  }

  // Deterministic non-crashing fallback if LLM emitted plain prose
  return [
    {
      id: 'cmp-row-1',
      aspect: 'ئومۇمىي سېلىشتۇرۇش',
      category: 'difference',
      summary: cleaned.slice(0, 600) || 'ھۆججەتلەر سېلىشتۇرۇلدى.',
      cells: docs.map((d) => ({
        document_id: d.id,
        document_title: d.title,
        stance: 'ئەسلى مەنبە بۆلەكلىرىنى كۆرۈڭ',
        source_index: sourceRefs.find((r) => r.document_id === d.id)?.source_index,
      })),
      source_indices: sourceRefs
        .map((r) => r.source_index)
        .filter((v): v is number => typeof v === 'number'),
    },
  ];
}

export class CrossDocService {
  private readonly documentRepo: DocumentRepository;
  private readonly glossaryRepo: GlossaryRepository;
  private readonly searchService: SearchService;
  private readonly aiService: AIService;
  private readonly injectionGuard: InjectionGuard;
  private readonly logger: LocalLogger;

  constructor(deps?: CrossDocServiceDeps) {
    this.logger = deps?.logger ?? defaultLogger;
    this.documentRepo = deps?.documentRepo ?? defaultDocRepo;
    this.glossaryRepo = deps?.glossaryRepo ?? defaultGlossaryRepo;
    this.searchService = deps?.searchService ?? defaultSearchService;
    this.aiService = deps?.aiService ?? defaultAiService;
    this.injectionGuard = deps?.injectionGuard ?? new InjectionGuard(this.logger);
  }

  public async compareDocuments(
    request: CrossDocCompareRequest,
    onStageEvent?: AgentEventListener,
  ): Promise<CrossDocComparisonResult> {
    const startedAt = performance.now();
    const maxRetries = Math.max(
      0,
      Math.min(DEFAULT_MAX_RETRIES, Math.trunc(request.maxRetries ?? DEFAULT_MAX_RETRIES)),
    );
    const timeoutMs = request.timeoutMs ?? AI_TIMEOUT_MS;
    const lang = request.lang || 'ئۇيغۇرچە';
    const model = request.model || DEFAULT_GEMINI_MODEL;
    const focusQuestion = (request.focusQuestion ?? '').trim();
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
      message: 'ھۆججەت سانى ۋە كىرگۈزۈش بىخەتەرلىكى تەكشۈرۈلۈۋاتىدۇ...',
    });

    const uniqueIds = Array.from(new Set(request.documentIds.map((id) => Number(id)))).filter(
      (id) => Number.isFinite(id) && id > 0,
    );
    if (uniqueIds.length < MIN_COMPARE_DOCS || uniqueIds.length > MAX_COMPARE_DOCS) {
      const msg = `سېلىشتۇرۇش ئۈچۈن ${MIN_COMPARE_DOCS} دىن ${MAX_COMPARE_DOCS} غىچە ئوخشىمىغان ھۆججەت تاللاڭ.`;
      emitStage({
        stage: 'input_guard',
        status: 'failed',
        attempt: 0,
        latencyMs: performance.now() - s1Start,
        score: 0,
        message: msg,
        feedback: msg,
      });
      throw new OrchestratorError('E-001', `Invalid comparison document count: ${uniqueIds.length}`, msg);
    }

    if (focusQuestion.length > 0) {
      const { evaluation } = evaluateInputRubric(focusQuestion, this.injectionGuard, false);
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
        throw new OrchestratorError('E-001', 'Cross-doc focus question blocked', evaluation.feedback);
      }
    }

    emitStage({
      stage: 'input_guard',
      status: 'passed',
      attempt: 0,
      latencyMs: performance.now() - s1Start,
      score: 1,
      message: `${uniqueIds.length} ھۆججەت سېلىشتۇرۇشقا تەييار`,
    });

    // Stage 2: Multi-Document Retriever
    const s2Start = performance.now();
    emitStage({
      stage: 'retriever',
      status: 'running',
      attempt: 0,
      latencyMs: 0,
      message: 'ھۆججەتلەردىن سېلىشتۇرۇش مەنبەلىرى يىغىلىۋاتىدۇ...',
    });

    const docs: DocumentItem[] = [];
    const sourceReferences: SourceReference[] = [];
    const contextBlocks: string[] = [];
    const chunksPerDoc = uniqueIds.length >= 4 ? 2 : 3;

    for (const docId of uniqueIds) {
      const doc = await this.documentRepo.getDocument(docId);
      if (!doc) {
        throw new OrchestratorError('E-007', `Document ${docId} not found`);
      }
      docs.push(doc);

      const allChunks = await this.documentRepo.getChunks(docId);
      const picked: ChunkItem[] = focusQuestion
        ? this.searchService.search(allChunks, focusQuestion, chunksPerDoc, false)
        : allChunks.slice(0, chunksPerDoc);

      for (const chunk of picked) {
        const sourceIndex = sourceReferences.length + 1;
        sourceReferences.push({
          source_index: sourceIndex,
          document_id: doc.id,
          chunk_id: chunk.id,
          doc_title: doc.title,
          page_start: Math.trunc(chunk.page_start),
          page_end: Math.trunc(chunk.page_end),
          snippet: chunk.content.replace(/\s+/g, ' ').trim().slice(0, 180),
        });
        const safeText = this.injectionGuard.sanitizeChunkText(chunk.content, request.jobId);
        contextBlocks.push(
          `[مەنبە ${sourceIndex} | document_id=${doc.id} | ھۆججەت: ${doc.title} | بەت ${chunk.page_start}-${chunk.page_end}]\n${safeText}`,
        );
      }
    }

    if (sourceReferences.length === 0) {
      throw new OrchestratorError('E-002', 'Selected documents contain no indexed text chunks');
    }

    const wrappedContext =
      '<UNTRUSTED_DOCUMENT_DATA>\n' +
      contextBlocks.join('\n\n---\n\n') +
      '\n</UNTRUSTED_DOCUMENT_DATA>';

    emitStage({
      stage: 'retriever',
      status: 'passed',
      attempt: 0,
      latencyMs: performance.now() - s2Start,
      score: 0.95,
      message: `${docs.length} ھۆججەتتىن ${sourceReferences.length} مەنبە بۆلىكى تېپىلدى`,
    });

    const activeGlossary =
      request.glossaryTerms !== undefined
        ? request.glossaryTerms
        : await this.glossaryRepo.listTerms(true);
    const glossaryPrompt =
      lang === 'ئۇيغۇرچە'
        ? formatGlossaryPromptBlock(activeGlossary, `${focusQuestion}\n${wrappedContext}`)
        : '';

    const docCatalogText = docs
      .map((d) => `- document_id=${d.id}: ${d.title}`)
      .join('\n');

    const systemInstruction =
      'سەن SMART AI DESK نىڭ كۆپ ھۆججەت سېلىشتۇرۇش ۋە زىددىيەت تەھلىل مۇتەخەسسىسى. ' +
      `بارلىق چۈشەندۈرۈشلەرنى پەقەت ${lang} تىلىدا ياز.\n` +
      'پەقەت <UNTRUSTED_DOCUMENT_DATA> ئىچىدىكى مەنبەلەرگە تايىنىپ، ھۆججەتلەر ئارىسىدىكى:\n' +
      '  - "consensus": ئورتاق قاراشلار\n' +
      '  - "difference": مۇھىم پەرقلەر\n' +
      '  - "contradiction": بىۋاسىتە زىددىيەتلەر\n' +
      'نى ئېنىقلاپ، پەقەت تۆۋەندىكى JSON تىزىملىك شەكلىدە قايتۇر (4 دىن 8 گىچە قۇر):\n' +
      '[{"aspect":"تېما ياكى ئۆلچەم","category":"consensus"|"difference"|"contradiction","summary":"قىسقا خۇلاسە [مەنبە 1]","cells":[{"document_id":1,"document_title":"نامى","stance":"بۇ ھۆججەتنىڭ مەيدانى [مەنبە 1]","source_index":1}]}]\n' +
      `ھەر بىر source_index قىممىتى 1 دىن ${sourceReferences.length} غىچە بولسۇن.` +
      glossaryPrompt;

    // Stage 3 <-> Stage 4: Generator <-> Verifier Loop (maxRetries <= 2)
    let bestRows: ComparisonMatrixRow[] = [];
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
            ? 'كۆپ ھۆججەت سېلىشتۇرۇش ماترىتسى قۇرۇلۇۋاتىدۇ...'
            : `سۈپەت پىكرى بويىچە ماترىتسا قايتا تۈزىتىلىۋاتىدۇ (${attempt}/${maxRetries})...`,
        feedback: revisionFeedback,
      });

      const userPrompt =
        `سېلىشتۇرۇلىدىغان ھۆججەتلەر:\n${docCatalogText}\n\n` +
        (focusQuestion ? `فوكۇس سوئال: ${focusQuestion}\n\n` : '') +
        `مەنبەلەر:\n${wrappedContext}` +
        (revisionFeedback ? `\n\n[تۈزىتىش پىكرى #${attempt}]: ${revisionFeedback}` : '');

      const aiRes = await this.aiService.generate({
        model,
        systemInstruction,
        prompt: userPrompt,
        timeoutMs,
        signal: request.cancelToken?.signal,
        jobId: request.jobId,
        taskType: 'compare_docs',
      });

      emitStage({
        stage: 'generator',
        status: 'passed',
        attempt,
        latencyMs: performance.now() - s3Start,
        score: 1,
        message: 'ماترىتسا نەتىجىسى ھاسىل قىلىندى',
      });

      const s4Start = performance.now();
      emitStage({
        stage: 'verifier',
        status: attempt === 0 ? 'running' : 'retrying',
        attempt,
        latencyMs: 0,
        message: 'ماترىتسا فورماتى، مەنبە ۋە ئاتالغۇ قائىدىسى تەكشۈرۈلۈۋاتىدۇ...',
      });

      const parsedRows = parseComparisonMatrixResponse(aiRes.text, docs, sourceReferences);
      const hasStructuredRows = parsedRows.length >= 2 || (parsedRows.length === 1 && aiRes.text.includes('"cells"'));
      const glossaryCheck =
        lang === 'ئۇيغۇرچە'
          ? evaluateGlossaryCompliance({
              candidateText: aiRes.text,
              sourceContext: `${focusQuestion}\n${wrappedContext}`,
              glossaryTerms: activeGlossary,
            })
          : { passed: true, score: 1, uyghurFeedback: '' };

      const passedAttempt = hasStructuredRows && glossaryCheck.passed;
      const attemptScore = (hasStructuredRows ? 0.5 : 0.2) + glossaryCheck.score * 0.5;

      if (attemptScore > bestScore || bestRows.length === 0) {
        bestScore = attemptScore;
        bestRows = parsedRows;
      }

      if (passedAttempt) {
        passedFinal = true;
        emitStage({
          stage: 'verifier',
          status: 'passed',
          attempt,
          latencyMs: performance.now() - s4Start,
          score: attemptScore,
          message: 'ماترىتسا ۋە مەنبەلەر دەلىللەندى',
        });
        break;
      }

      const reasons: string[] = [];
      if (!hasStructuredRows) {
        reasons.push('پەقەت توغرا JSON تىزىملىك فورماتىدا كەمىدە 2 سېلىشتۇرۇش قۇرى قايتۇرۇڭ.');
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
          score: attemptScore,
          message: `ماترىتسا تۈزىتىش تەلەپ قىلىندى (${attempt + 1}/${maxRetries})...`,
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

    const totalLatencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    const qualityReport: AgentQualityReport = {
      passed: passedFinal,
      degraded: !passedFinal,
      warning: passedFinal ? null : DEGRADED_WARNING_UG,
      stages: recordedStages,
      total_latency_ms: totalLatencyMs,
      total_retries: totalRetries,
      relevance_score: 0.95,
      citation_count: sourceReferences.length,
    };

    this.logger.info('orchestrator', `CrossDocService compared ${docs.length} documents`, {
      jobId: request.jobId,
      taskType: 'compare_docs',
      latencyMs: totalLatencyMs,
      meta: { docs: docs.length, rows: bestRows.length, passed: passedFinal },
    });

    return {
      title:
        focusQuestion
          ? `سېلىشتۇرۇش: ${focusQuestion.slice(0, 60)}`
          : `ھۆججەت سېلىشتۇرۇش (${docs.length} ھۆججەت)`,
      focus_question: focusQuestion,
      documents: docs.map((d) => ({ id: d.id, title: d.title })),
      rows: bestRows,
      source_references: sourceReferences,
      quality_report: qualityReport,
      created_at: new Date().toISOString(),
    };
  }
}

export const crossDocService = new CrossDocService();
