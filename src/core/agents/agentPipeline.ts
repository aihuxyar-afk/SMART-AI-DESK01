/**
 * SMART AI DESK — Evaluator-Optimizer Multi-Agent Quality Gate Pipeline
 * Coordinates Stage 1 (InputGuard) -> Stage 2 (Retriever) -> Stage 3 (Generator) <-> Stage 4 (Verifier)
 * with:
 *   - Hard circuit breaker (maxRetries <= 2 per stage)
 *   - Best-candidate fallback flagged with a clear Uyghur warning badge
 *   - Hybrid Gate pattern (0ms deterministic TS checks first, LLM audit second)
 *   - Real-time AgentStageEvent emission for live UI steppers
 */

import type {
  AgentQualityReport,
  AgentStageEvent,
  AgentStageId,
  AgentStageStatus,
} from '../../types/smartDesk';
import type { DocumentRepository } from '../db/documentRepo';
import type { GlossaryRepository } from '../db/glossaryRepo';
import {
  AI_TIMEOUT_MS,
  DEFAULT_TOP_K,
  OrchestratorError,
} from '../orchestrator/contracts';
import type { CitationVerifier, InjectionGuard } from '../orchestrator/guards';
import type { AIService } from '../services/aiService';
import type { LocalLogger } from '../services/logger';
import type { SearchService } from '../services/searchService';
import { GeneratorAgent } from './generatorAgent';
import { InputGuardAgent } from './inputGuardAgent';
import { RetrieverAgent } from './retrieverAgent';
import {
  DEFAULT_MAX_RETRIES,
  DEGRADED_WARNING_UG,
  MIN_RELEVANCE_THRESHOLD,
} from './rubrics';
import {
  STAGE_LABELS_UG,
  type AgentEventListener,
  type AgentPipelineConfig,
  type AgentPipelineRequest,
  type AgentPipelineResult,
  type RetrieverOutput,
  type VerifierOutput,
} from './types';
import { VerifierAgent } from './verifierAgent';

export interface AgentPipelineDeps {
  documentRepo: DocumentRepository;
  glossaryRepo?: GlossaryRepository;
  searchService: SearchService;
  aiService: AIService;
  injectionGuard: InjectionGuard;
  citationVerifier: CitationVerifier;
  logger: LocalLogger;
  config?: Partial<AgentPipelineConfig>;
}

export class AgentPipeline {
  public readonly inputGuardAgent: InputGuardAgent;
  public readonly retrieverAgent: RetrieverAgent;
  public readonly generatorAgent: GeneratorAgent;
  public readonly verifierAgent: VerifierAgent;
  public readonly config: AgentPipelineConfig;
  private readonly glossaryRepo?: GlossaryRepository;
  private readonly logger: LocalLogger;

  constructor(deps: AgentPipelineDeps) {
    // Hard-enforce circuit breaker: never allow more than DEFAULT_MAX_RETRIES (2) retries
    const requestedRetries = deps.config?.maxRetries ?? DEFAULT_MAX_RETRIES;
    const safeMaxRetries = Math.max(0, Math.min(DEFAULT_MAX_RETRIES, Math.trunc(requestedRetries)));

    this.config = {
      maxRetries: safeMaxRetries,
      minRelevanceScore: deps.config?.minRelevanceScore ?? MIN_RELEVANCE_THRESHOLD,
      timeoutMs: deps.config?.timeoutMs ?? AI_TIMEOUT_MS,
      enableLlmVerification:
        deps.config?.enableLlmVerification ?? safeMaxRetries > 0,
    };
    this.glossaryRepo = deps.glossaryRepo;
    this.logger = deps.logger;

    this.inputGuardAgent = new InputGuardAgent(deps.injectionGuard, deps.logger);
    this.retrieverAgent = new RetrieverAgent({
      documentRepo: deps.documentRepo,
      searchService: deps.searchService,
      injectionGuard: deps.injectionGuard,
      logger: deps.logger,
      minRelevanceScore: this.config.minRelevanceScore,
    });
    this.generatorAgent = new GeneratorAgent(deps.aiService, deps.logger);
    this.verifierAgent = new VerifierAgent({
      aiService: deps.aiService,
      citationVerifier: deps.citationVerifier,
      injectionGuard: deps.injectionGuard,
      logger: deps.logger,
    });
  }

  public async run(
    request: AgentPipelineRequest,
    onStageEvent?: AgentEventListener,
  ): Promise<AgentPipelineResult> {
    const pipelineStart = performance.now();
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
    }): AgentStageEvent => {
      const evt: AgentStageEvent = {
        job_id: request.jobId,
        stage: params.stage,
        label: STAGE_LABELS_UG[params.stage],
        status: params.status,
        attempt: params.attempt,
        max_retries: this.config.maxRetries,
        latency_ms: Math.max(0, Math.round(params.latencyMs)),
        score: params.score ?? null,
        message: params.message,
        feedback: params.feedback ?? null,
        timestamp: new Date().toISOString(),
      };
      recordedStages.push(evt);
      onStageEvent?.(evt);
      return evt;
    };

    // Emit initial pending snapshot for UI stepper clarity
    for (const stage of ['input_guard', 'retriever', 'generator', 'verifier'] as const) {
      emitStage({
        stage,
        status: 'pending',
        attempt: 0,
        latencyMs: 0,
        message: `${STAGE_LABELS_UG[stage]} كۈتۈۋاتىدۇ...`,
      });
    }

    // -------------------------------------------------------------------------
    // STAGE 1: Input Guard Agent (0ms deterministic fail-fast)
    // -------------------------------------------------------------------------
    const s1Start = performance.now();
    emitStage({
      stage: 'input_guard',
      status: 'running',
      attempt: 0,
      latencyMs: 0,
      message: 'بىخەتەرلىك ۋە كىرگۈزۈش قائىدىسى تەكشۈرۈلۈۋاتىدۇ...',
    });

    let sanitizedInput = request.userInput.trim();
    try {
      const guardOut = this.inputGuardAgent.execute({
        jobId: request.jobId,
        mode: request.mode,
        userInput: request.userInput,
        documentId: request.documentId,
      });
      sanitizedInput = guardOut.sanitizedInput;
      emitStage({
        stage: 'input_guard',
        status: 'passed',
        attempt: 0,
        latencyMs: performance.now() - s1Start,
        score: guardOut.evaluation.overallScore,
        message: 'بىخەتەرلىك تەكشۈرۈلدى',
      });
    } catch (err) {
      const detail = err instanceof OrchestratorError ? err.uiMessage : String(err);
      emitStage({
        stage: 'input_guard',
        status: 'failed',
        attempt: 0,
        latencyMs: performance.now() - s1Start,
        score: 0,
        message: detail,
        feedback: detail,
      });
      throw err;
    }

    // -------------------------------------------------------------------------
    // STAGE 2: Retriever Agent (with <= maxRetries query-rewrite loop)
    // -------------------------------------------------------------------------
    const s2Start = performance.now();
    let bestRetrieval: RetrieverOutput | null = null;
    const previousQueries: string[] = [];
    const maxRetrieverAttempts = this.config.maxRetries + 1;

    for (let attempt = 0; attempt < maxRetrieverAttempts; attempt += 1) {
      if (request.cancelToken?.isCancelled()) {
        throw new OrchestratorError('E-004', 'Cancelled', 'ۋەزىپە بىكار قىلىندى.');
      }

      emitStage({
        stage: 'retriever',
        status: attempt === 0 ? 'running' : 'retrying',
        attempt,
        latencyMs: performance.now() - s2Start,
        message:
          attempt === 0
            ? 'يەرلىك مەنبە بۆلەكلىرى ئىزدەلمەكتە...'
            : `ئىزدەش سۆزى كېڭەيتىلىپ قايتا ئىزدەلمەكتە (${attempt}/${this.config.maxRetries})...`,
      });

      const current = await this.retrieverAgent.execute({
        jobId: request.jobId,
        mode: request.mode,
        query: sanitizedInput,
        documentId: request.documentId,
        documentTitle: request.documentTitle,
        topK: request.topK ?? DEFAULT_TOP_K,
        preloadedText: request.preloadedText,
        attempt,
        previousQueries,
      });
      previousQueries.push(current.effectiveQuery);

      if (!bestRetrieval || current.relevanceScore > bestRetrieval.relevanceScore) {
        bestRetrieval = current;
      }

      if (current.evaluation.passed) {
        emitStage({
          stage: 'retriever',
          status: 'passed',
          attempt,
          latencyMs: performance.now() - s2Start,
          score: current.relevanceScore,
          message:
            current.chunks.length > 0
              ? `مەنبە تېپىلدى (${current.chunks.length} بۆلەك، ${Math.round(current.relevanceScore * 100)}%)`
              : 'مەزمۇن تەييارلاندى',
        });
        break;
      }

      if (attempt < maxRetrieverAttempts - 1) {
        totalRetries += 1;
      } else {
        // Circuit breaker tripped on Retriever: proceed with best available candidate
        emitStage({
          stage: 'retriever',
          status: 'failed',
          attempt,
          latencyMs: performance.now() - s2Start,
          score: bestRetrieval.relevanceScore,
          message: 'ئەڭ يېقىن مەنبە بۆلەكلىرى تاللاندى (تۆۋەن ماسلىشىش)',
          feedback: bestRetrieval.evaluation.feedback,
        });
      }
    }

    if (!bestRetrieval) {
      throw new OrchestratorError('E-002', 'Retriever produced no output');
    }

    // -------------------------------------------------------------------------
    // STAGE 3 <-> STAGE 4: Generator <-> Verifier Evaluator-Optimizer Loop
    // -------------------------------------------------------------------------
    const docTitle =
      request.documentTitle ||
      bestRetrieval.sourceReferences[0]?.doc_title ||
      'ھۆججەت';

    const activeGlossaryTerms =
      request.glossaryTerms !== undefined
        ? request.glossaryTerms
        : this.glossaryRepo
          ? await this.glossaryRepo.listTerms(true)
          : [];

    let revisionFeedback: string | null = null;
    let bestVerification: VerifierOutput | null = null;
    const maxEvalAttempts = this.config.maxRetries + 1;

    for (let attempt = 0; attempt < maxEvalAttempts; attempt += 1) {
      if (request.cancelToken?.isCancelled()) {
        throw new OrchestratorError('E-004', 'Cancelled', 'ۋەزىپە بىكار قىلىندى.');
      }

      // Stage 3: Generator
      const s3Start = performance.now();
      emitStage({
        stage: 'generator',
        status: attempt === 0 ? 'running' : 'retrying',
        attempt,
        latencyMs: 0,
        message:
          attempt === 0
            ? 'ئۇيغۇرچە جاۋاب ھاسىل قىلىنىۋاتىدۇ...'
            : `تۈزىتىش پىكرىگە ئاساسەن قايتا يېزىلىۋاتىدۇ (${attempt}/${this.config.maxRetries})...`,
        feedback: revisionFeedback,
      });

      const genOut = await this.generatorAgent.execute({
        jobId: request.jobId,
        mode: request.mode,
        userInput: sanitizedInput,
        lang: request.lang,
        model: request.model,
        documentTitle: docTitle,
        wrappedContext: bestRetrieval.wrappedContext,
        sourceReferences: bestRetrieval.sourceReferences,
        targetLang: request.targetLang,
        quizCount: request.quizCount,
        conversationHistory: request.conversationHistory,
        glossaryTerms: activeGlossaryTerms,
        revisionFeedback,
        revisionAttempt: attempt,
        timeoutMs: this.config.timeoutMs,
        cancelToken: request.cancelToken,
      });

      emitStage({
        stage: 'generator',
        status: genOut.evaluation.passed ? 'passed' : 'retrying',
        attempt,
        latencyMs: performance.now() - s3Start,
        score: genOut.evaluation.overallScore,
        message: genOut.evaluation.passed
          ? 'جاۋاب تەييارلاندى'
          : 'دەسلەپكى فورمات تەكشۈرۈشىدىن ئۆتمىدى',
        feedback: genOut.evaluation.feedback || null,
      });

      // Stage 4: Verifier (Hybrid Gate)
      const s4Start = performance.now();
      emitStage({
        stage: 'verifier',
        status: attempt === 0 ? 'running' : 'retrying',
        attempt,
        latencyMs: 0,
        message: 'سۈپەت ۋە مەنبە دەلىللىنىۋاتىدۇ...',
      });

      const verOut = await this.verifierAgent.execute({
        jobId: request.jobId,
        mode: request.mode,
        userInput: sanitizedInput,
        lang: request.lang,
        targetLang: request.targetLang,
        model: request.model,
        candidateText: genOut.rawText,
        documentTitle: docTitle,
        chunks: bestRetrieval.chunks,
        sourceReferences: bestRetrieval.sourceReferences,
        glossaryTerms: activeGlossaryTerms,
        enableLlmVerification: this.config.enableLlmVerification,
        timeoutMs: this.config.timeoutMs,
        cancelToken: request.cancelToken,
      });

      const isBetterCandidate =
        !bestVerification ||
        (verOut.verified && !bestVerification.verified) ||
        verOut.evaluation.overallScore > bestVerification.evaluation.overallScore;
      if (isBetterCandidate) {
        bestVerification = verOut;
      }

      if (verOut.evaluation.passed && genOut.evaluation.passed) {
        emitStage({
          stage: 'verifier',
          status: 'passed',
          attempt,
          latencyMs: performance.now() - s4Start,
          score: verOut.evaluation.overallScore,
          message: 'مەنبە ۋە سۈپەت دەلىللەندى',
        });
        break;
      }

      revisionFeedback =
        [genOut.evaluation.feedback, verOut.evaluation.feedback]
          .filter((msg) => msg.trim().length > 0)
          .join(' ') || 'مەنبە بەلگىسىنى توغرا كۆرسىتىپ جاۋابنى ياخشىلاڭ.';

      if (attempt < maxEvalAttempts - 1) {
        totalRetries += 1;
        emitStage({
          stage: 'verifier',
          status: 'retrying',
          attempt,
          latencyMs: performance.now() - s4Start,
          score: verOut.evaluation.overallScore,
          message: `سۈپەت تۈزىتىش تەلەپ قىلىندى (${attempt + 1}/${this.config.maxRetries})...`,
          feedback: revisionFeedback,
        });
      } else {
        // Circuit breaker tripped after maxRetries: return best candidate with warning badge
        const bestScore = bestVerification
          ? bestVerification.evaluation.overallScore
          : verOut.evaluation.overallScore;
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

    if (!bestVerification) {
      throw new OrchestratorError('E-005', 'Verifier produced no candidate');
    }

    const totalLatencyMs = Math.max(1, Math.round(performance.now() - pipelineStart));
    const retrievalDegraded = !bestRetrieval.evaluation.passed;
    const verifierDegraded = !bestVerification.evaluation.passed;
    const degraded = retrievalDegraded || verifierDegraded;
    const warningBadge = verifierDegraded
      ? bestVerification.groundedAnswer.warning || DEGRADED_WARNING_UG
      : retrievalDegraded
        ? bestRetrieval.evaluation.warningBadge
        : null;

    const qualityReport: AgentQualityReport = {
      passed: !degraded,
      degraded,
      warning: warningBadge,
      stages: recordedStages,
      total_latency_ms: totalLatencyMs,
      total_retries: totalRetries,
      relevance_score: bestRetrieval.relevanceScore,
      citation_count: bestRetrieval.sourceReferences.length,
    };

    const groundedAnswer =
      request.mode === 'ask_doc'
        ? {
            ...bestVerification.groundedAnswer,
            degraded,
            warning: bestVerification.verified ? (retrievalDegraded ? warningBadge : null) : bestVerification.groundedAnswer.warning,
            quality_report: qualityReport,
          }
        : null;

    this.logger.info('orchestrator', `AgentPipeline ${request.mode} finished`, {
      jobId: request.jobId,
      taskType: request.mode,
      latencyMs: totalLatencyMs,
      meta: {
        passed: qualityReport.passed,
        degraded,
        retries: totalRetries,
        relevance: bestRetrieval.relevanceScore,
      },
    });

    return {
      outputText: bestVerification.finalText,
      groundedAnswer,
      selectedChunks: bestRetrieval.chunks,
      sourceReferences: bestRetrieval.sourceReferences,
      qualityReport,
      degraded,
      warningBadge,
    };
  }
}
