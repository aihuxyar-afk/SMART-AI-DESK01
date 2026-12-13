/**
 * SMART AI DESK — Task Intent Classifier & Pipeline Router
 * Maps incoming JobRequests to semantic intents and concrete TaskPipelines
 * handlers without coupling lifecycle orchestration to execution internals.
 */

import type { GroundedAnswer } from '../../types/smartDesk';
import type { LocalLogger } from '../services/logger';
import { CancellationToken, JobRequest, OrchestratorError } from './contracts';
import type { TaskPipelines } from './taskPipelines';

import type { AgentEventListener } from '../agents/types';

export type TaskIntent =
  | 'ingestion'
  | 'rag'
  | 'chat'
  | 'study'
  | 'search'
  | 'workspace';

export interface DispatchOutcome {
  data: Record<string, unknown>;
  verifiedNeeded: boolean;
  intent: TaskIntent;
}

type PipelineHandler = (
  request: JobRequest,
  cancelToken?: CancellationToken,
  onAgentStage?: AgentEventListener,
) => Promise<Record<string, unknown>>;

interface RouteDefinition {
  intent: TaskIntent;
  verifiedNeeded: boolean;
  execute: PipelineHandler;
}

const INGESTION_TASKS: ReadonlySet<string> = new Set([
  'import_doc',
  'import_uploaded',
  'import_sample',
]);

const STUDY_TASKS: ReadonlySet<string> = new Set([
  'summarize',
  'translate',
  'quiz',
  'flashcards',
  'key_points',
  'generate_study_pack',
  'compare_docs',
  'generate_mindmap',
]);

/**
 * Classifies a task_type into its high-level execution domain.
 */
export function classifyTaskIntent(taskType: string): TaskIntent {
  if (INGESTION_TASKS.has(taskType)) return 'ingestion';
  if (taskType === 'ask_doc') return 'rag';
  if (taskType === 'chat') return 'chat';
  if (STUDY_TASKS.has(taskType)) return 'study';
  if (taskType === 'search_local') return 'search';
  return 'workspace';
}

/**
 * Generates a concise audit summary of a JobRequest input for job_runs persistence.
 */
export function summarizeTaskInput(request: JobRequest): string {
  const payload = request.payload;
  if (request.taskType === 'import_doc' || request.taskType === 'import_uploaded') {
    const fileObj = payload.file;
    return fileObj instanceof File
      ? fileObj.name
      : String(payload.filename ?? payload.file_path ?? '');
  }
  if (request.taskType === 'ask_doc') {
    return String(payload.question ?? '').slice(0, 120);
  }
  if (request.taskType === 'chat') {
    return String(payload.message ?? '').slice(0, 120);
  }
  return request.taskType;
}

/**
 * Generates a concise audit summary of a pipeline outcome for job_runs persistence.
 */
export function summarizeTaskOutput(
  taskType: string,
  data: Record<string, unknown>,
): string {
  if (INGESTION_TASKS.has(taskType)) {
    return `doc_id=${String(data.document_id ?? '')}, chunks=${String(data.chunk_count ?? 0)}`;
  }
  if (taskType === 'ask_doc') {
    const ans = data.grounded_answer as GroundedAnswer | undefined;
    return `verified=${String(ans?.verified ?? false)}`;
  }
  return 'ok';
}

export class TaskRouter {
  private readonly routes: Readonly<Record<string, RouteDefinition>>;
  private readonly logger: LocalLogger;

  constructor(pipelines: TaskPipelines, logger: LocalLogger) {
    this.logger = logger;
    this.routes = {
      // Document Ingestion
      import_doc: {
        intent: 'ingestion',
        verifiedNeeded: false,
        execute: (req) => pipelines.importDocument(req.payload, req.jobId),
      },
      import_uploaded: {
        intent: 'ingestion',
        verifiedNeeded: false,
        execute: (req) => pipelines.importDocument(req.payload, req.jobId),
      },
      import_sample: {
        intent: 'ingestion',
        verifiedNeeded: false,
        execute: (req) => pipelines.importSample(req.jobId),
      },

      // Grounded Document Q&A (RAG) & Chat
      ask_doc: {
        intent: 'rag',
        verifiedNeeded: true,
        execute: (req, token, onStage) => pipelines.askDocument(req, token, onStage),
      },
      chat: {
        intent: 'chat',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.chat(req, token, onStage),
      },

      // Study Generation
      summarize: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.summarize(req, token, onStage),
      },
      translate: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.translate(req, token, onStage),
      },
      quiz: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.quiz(req, token, onStage),
      },
      flashcards: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.flashcards(req, token, onStage),
      },
      key_points: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.keyPoints(req, token, onStage),
      },
      generate_study_pack: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.generateStudyPack(req, token, onStage),
      },
      compare_docs: {
        intent: 'study',
        verifiedNeeded: true,
        execute: (req, token, onStage) => pipelines.compareDocs(req, token, onStage),
      },
      generate_mindmap: {
        intent: 'study',
        verifiedNeeded: false,
        execute: (req, token, onStage) => pipelines.generateMindMap(req, token, onStage),
      },

      // Local Offline Search
      search_local: {
        intent: 'search',
        verifiedNeeded: false,
        execute: (req) => pipelines.searchLocal(req.payload, req.jobId),
      },

      // Workspace CRUD & Backup Operations
      list_docs: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.listDocs(req.payload),
      },
      get_doc_detail: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.getDocDetail(req.payload),
      },
      delete_doc: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.deleteDoc(req.payload),
      },
      list_conversations: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: () => pipelines.listConversations(),
      },
      create_conversation: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.createConversation(req.payload),
      },
      delete_conversation: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.deleteConversation(req.payload),
      },
      get_messages: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.getMessages(req.payload),
      },
      list_notes: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.listNotes(req.payload),
      },
      save_note: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.saveNote(req.payload),
      },
      delete_note: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.deleteNote(req.payload),
      },
      list_study_sessions: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.listStudySessions(req.payload),
      },
      delete_study_session: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.deleteStudySession(req.payload),
      },
      get_settings: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.getSettings(req.payload),
      },
      save_settings: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.saveSettings(req.payload),
      },
      list_job_runs: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.listJobRuns(req.payload),
      },
      get_dashboard_stats: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: () => pipelines.getDashboardStats(),
      },
      export_backup_json: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.exportBackupJson(req.payload),
      },
      import_backup_json: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.importBackupJson(req.payload, req.jobId),
      },
      wipe_data: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.wipeData(req.jobId),
      },
      list_glossary: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.listGlossary(req.payload),
      },
      save_glossary_term: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.saveGlossaryTerm(req.payload),
      },
      delete_glossary_term: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.deleteGlossaryTerm(req.payload),
      },
      export_glossary_json: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: () => pipelines.exportGlossaryJson(),
      },
      import_glossary_json: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.importGlossaryJson(req.payload),
      },
      list_srs_due: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.listSrsDue(req.payload),
      },
      get_srs_stats: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: () => pipelines.getSrsStats(),
      },
      review_srs_card: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.reviewSrsCard(req.payload),
      },
      record_quiz_miss: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.recordQuizMiss(req.payload),
      },
      delete_srs_card: {
        intent: 'workspace',
        verifiedNeeded: false,
        execute: (req) => pipelines.deleteSrsCard(req.payload),
      },
    };
  }

  public async route(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<DispatchOutcome> {
    const routeDef = this.routes[request.taskType];
    if (!routeDef) {
      throw new OrchestratorError('E-001', `Unhandled task_type: ${request.taskType}`);
    }

    this.logger.debug('orchestrator', `Routing ${request.taskType} -> ${routeDef.intent}`, {
      jobId: request.jobId,
      taskType: request.taskType,
    });

    const data = await routeDef.execute(request, cancelToken, onAgentStage);
    return {
      data,
      verifiedNeeded: routeDef.verifiedNeeded,
      intent: routeDef.intent,
    };
  }
}
