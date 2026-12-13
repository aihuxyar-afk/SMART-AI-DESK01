/**
 * SMART AI DESK — Thin Local-First TaskOrchestrator Facade (< 150 lines)
 * Coordinates ValidationGuard, TaskRouter, TaskPipelines, AgentPipeline, BackupService,
 * CrossDocService, MindMapService, GlossaryRepository, and SrsRepository.
 */

import type { AgentStageEvent, ErrorCode, JobEvent, JobRequestPayload, JobState, OrchestratorResponse } from '../../types/smartDesk';
import { AgentPipeline } from '../agents/agentPipeline';
import { ChatRepository, chatRepo as defaultChatRepo } from '../db/chatRepo';
import { DatabaseOperationError } from '../db/database';
import { DocumentRepository, documentRepo as defaultDocRepo } from '../db/documentRepo';
import { GlossaryRepository, glossaryRepo as defaultGlossaryRepo } from '../db/glossaryRepo';
import { SrsRepository, srsRepo as defaultSrsRepo } from '../db/srsRepo';
import { AIService, aiService as defaultAiService } from '../services/aiService';
import { BackupService } from '../services/backupService';
import { ChunkService, chunkService as defaultChunkService } from '../services/chunkService';
import { CrossDocService } from '../services/crossDocService';
import { DocumentService, documentService as defaultDocService } from '../services/documentService';
import { ExportService, exportService as defaultExportService } from '../services/exportService';
import { LocalLogger, logger as defaultLogger } from '../services/logger';
import { MindMapService } from '../services/mindMapService';
import { SearchService, searchService as defaultSearchService } from '../services/searchService';
import { AI_MAX_RETRIES, AI_TIMEOUT_MS, CORE_TASK_TYPES, CancellationToken, ERROR_CATALOG, JobRequest, OrchestratorError, createJobEvent, type EventCallback } from './contracts';
import { CitationVerifier, InjectionGuard, ValidationGuard, type GuardRepositoryReader } from './guards';
import { TaskPipelines } from './taskPipelines';
import { TaskRouter, summarizeTaskInput, summarizeTaskOutput } from './taskRouter';

export interface TaskOrchestratorDeps {
  documentRepo?: DocumentRepository; chatRepo?: ChatRepository; glossaryRepo?: GlossaryRepository; srsRepo?: SrsRepository;
  documentService?: DocumentService; chunkService?: ChunkService; searchService?: SearchService; aiService?: AIService;
  exportService?: ExportService; backupService?: BackupService; crossDocService?: CrossDocService; mindMapService?: MindMapService;
  logger?: LocalLogger; timeoutMs?: number; maxRetries?: number; enableLlmVerification?: boolean;
}

export class TaskOrchestrator {
  public readonly documentRepo: DocumentRepository;
  public readonly chatRepo: ChatRepository;
  public readonly glossaryRepo: GlossaryRepository;
  public readonly srsRepo: SrsRepository;
  public readonly documentService: DocumentService;
  public readonly chunkService: ChunkService;
  public readonly searchService: SearchService;
  public readonly aiService: AIService;
  public readonly exportService: ExportService;
  public readonly backupService: BackupService;
  public readonly crossDocService: CrossDocService;
  public readonly mindMapService: MindMapService;
  public readonly logger: LocalLogger;
  public readonly validationGuard: ValidationGuard;
  public readonly injectionGuard: InjectionGuard;
  public readonly citationVerifier: CitationVerifier;
  public readonly agentPipeline: AgentPipeline;
  public readonly pipelines: TaskPipelines;
  public readonly router: TaskRouter;
  public readonly timeoutMs: number;
  public readonly maxRetries: number;

  constructor(deps?: TaskOrchestratorDeps) {
    this.documentRepo = deps?.documentRepo ?? defaultDocRepo;
    this.chatRepo = deps?.chatRepo ?? defaultChatRepo;
    this.glossaryRepo = deps?.glossaryRepo ?? defaultGlossaryRepo;
    this.srsRepo = deps?.srsRepo ?? defaultSrsRepo;
    this.documentService = deps?.documentService ?? defaultDocService;
    this.chunkService = deps?.chunkService ?? defaultChunkService;
    this.searchService = deps?.searchService ?? defaultSearchService;
    this.aiService = deps?.aiService ?? defaultAiService;
    this.exportService = deps?.exportService ?? defaultExportService;
    this.logger = deps?.logger ?? defaultLogger;
    this.validationGuard = new ValidationGuard(this.logger);
    this.injectionGuard = new InjectionGuard(this.logger);
    this.citationVerifier = new CitationVerifier(this.logger);
    this.timeoutMs = deps?.timeoutMs ?? AI_TIMEOUT_MS;
    this.maxRetries = deps?.maxRetries ?? AI_MAX_RETRIES;
    this.backupService = deps?.backupService ?? new BackupService({ documentRepo: this.documentRepo, chatRepo: this.chatRepo, exportService: this.exportService, logger: this.logger });
    this.crossDocService = deps?.crossDocService ?? new CrossDocService({ documentRepo: this.documentRepo, glossaryRepo: this.glossaryRepo, searchService: this.searchService, aiService: this.aiService, injectionGuard: this.injectionGuard, logger: this.logger });
    this.mindMapService = deps?.mindMapService ?? new MindMapService({ documentRepo: this.documentRepo, glossaryRepo: this.glossaryRepo, aiService: this.aiService, injectionGuard: this.injectionGuard, logger: this.logger });
    this.agentPipeline = new AgentPipeline({ documentRepo: this.documentRepo, glossaryRepo: this.glossaryRepo, searchService: this.searchService, aiService: this.aiService, injectionGuard: this.injectionGuard, citationVerifier: this.citationVerifier, logger: this.logger, config: { maxRetries: this.maxRetries, timeoutMs: this.timeoutMs, enableLlmVerification: deps?.enableLlmVerification } });
    this.pipelines = new TaskPipelines(this);
    this.router = new TaskRouter(this.pipelines, this.logger);
  }

  private get guardReader(): GuardRepositoryReader {
    return {
      getDocument: (docId: number) => this.documentRepo.getDocument(docId),
      getSetting: (key: string, fallback?: string | null) => this.chatRepo.getSetting(key, fallback),
    };
  }

  public async dispatch(input: JobRequestPayload, eventCallback?: EventCallback, cancelToken?: CancellationToken): Promise<OrchestratorResponse> {
    const events: JobEvent[] = [];
    const req = new JobRequest({ jobId: input.job_id, taskType: input.task_type, payload: input.payload, lang: input.lang });
    const finalEvent = await this.execute(req, (evt) => { events.push(evt); eventCallback?.(evt); }, cancelToken);
    return { event: finalEvent, events };
  }

  public async execute(request: JobRequest, eventCallback?: EventCallback, cancelToken?: CancellationToken): Promise<JobEvent> {
    const startedAt = performance.now();
    const trackInDb = CORE_TASK_TYPES.has(request.taskType);
    const rawDocId = request.payload.document_id;
    const docId = rawDocId != null && Number.isFinite(Number(rawDocId)) ? Number(rawDocId) : null;
    const step = async (state: JobState, progressMsg: string, persist = true): Promise<void> => {
      if (trackInDb && persist) await this.chatRepo.updateJobRun(request.jobId, { status: state });
      eventCallback?.(createJobEvent({ jobId: request.jobId, state, progressMsg }));
    };
    const onAgentStage = (stageEvt: AgentStageEvent): void => {
      eventCallback?.(createJobEvent({ jobId: request.jobId, state: 'RUNNING', progressMsg: stageEvt.message, agentStage: stageEvt }));
    };

    try {
      if (trackInDb) await this.chatRepo.createJobRun({ jobId: request.jobId, taskType: request.taskType, documentId: docId, inputSummary: summarizeTaskInput(request) });
      await step('QUEUED', 'ۋەزىپە ئۆچرەتكە قوشۇلدى...', false);
      if (cancelToken?.isCancelled()) throw new OrchestratorError('E-004', 'Cancelled', 'ۋەزىپە بىكار قىلىندى.');
      await this.validationGuard.validate(request, this.guardReader);
      await step('GUARDED', 'بىخەتەرلىك ۋە كىرگۈزۈش تەكشۈرۈشىدىن ئۆتتى...');
      await step('RUNNING', 'ۋەزىپە ئىجرا بولۇۋاتىدۇ...');

      const outcome = await this.router.route(request, cancelToken, onAgentStage);
      if (outcome.verifiedNeeded) await step('VERIFIED', 'مەنبە بەت نومۇرلىرى دەلىللەندى...');

      const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (trackInDb) await this.chatRepo.updateJobRun(request.jobId, { status: 'DONE', durationMs, finished: true, outputSummary: summarizeTaskOutput(request.taskType, outcome.data) });
      this.logger.info('orchestrator', `Job ${request.taskType} completed`, { jobId: request.jobId, taskType: request.taskType, latencyMs: durationMs });
      const done = createJobEvent({ jobId: request.jobId, state: 'DONE', progressMsg: 'ۋەزىپە مۇۋەپپەقىيەتلىك تاماملاندى.', data: outcome.data });
      eventCallback?.(done);
      return done;
    } catch (err) {
      return this.failJob(request, err, startedAt, trackInDb, eventCallback);
    }
  }

  private async failJob(request: JobRequest, err: unknown, startedAt: number, trackInDb: boolean, eventCallback?: EventCallback): Promise<JobEvent> {
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
    const isOrch = err instanceof OrchestratorError;
    const isDb = err instanceof DatabaseOperationError;
    const errorCode: ErrorCode = isOrch ? err.errorCode : isDb ? 'E-006' : 'E-005';
    const detail = isOrch ? err.detail : err instanceof Error ? err.message : String(err);
    const uiMsg = isOrch ? err.uiMessage : ERROR_CATALOG[errorCode].ui_message;
    const meta = { jobId: request.jobId, taskType: request.taskType, latencyMs: durationMs, errorCode };
    if (isOrch) this.logger.warn('orchestrator', `Job failed (${errorCode}): ${detail}`, meta);
    else this.logger.error(isDb ? 'db' : 'orchestrator', `Job failure: ${detail}`, meta);
    if (trackInDb && !isDb) await this.chatRepo.updateJobRun(request.jobId, { status: 'FAILED', errorCode, durationMs, outputSummary: isOrch ? uiMsg : detail, finished: true }).catch(() => undefined);
    const failed = createJobEvent({ jobId: request.jobId, state: 'FAILED', progressMsg: uiMsg, data: { detail }, errorCode });
    eventCallback?.(failed);
    return failed;
  }
}

export const taskOrchestrator = new TaskOrchestrator();
