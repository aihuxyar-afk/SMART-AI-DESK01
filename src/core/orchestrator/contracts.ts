/**
 * SMART AI DESK — Orchestrator Contracts & Error Catalog
 * Faithfully ported from smart_ai_desk/config.py & smart_ai_desk/orchestrator/contracts.py
 * (SPEC.md Sections 2, 3, and 4).
 */

import type {
  ErrorCode,
  ErrorSpec,
  GroundedAnswer,
  JobEvent,
  JobState,
  SupportedLanguage,
} from '../../types/smartDesk';

export const APP_NAME = 'SMART AI DESK';
export const ORG_NAME = 'UyghurAI';
export const APP_VERSION = '2.3.0';

/** Valid active Gemini Flash model (zero deprecated models). */
export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

/** Chunking & retrieval defaults from SPEC.md Section 3. */
export const DEFAULT_CHUNK_SIZE_WORDS = 800;
export const DEFAULT_CHUNK_OVERLAP_WORDS = 90;
export const DEFAULT_TOP_K = 4;

/** AI timeout & retry policy from SPEC.md Section 3. */
export const AI_TIMEOUT_MS = 30_000;
export const AI_MAX_RETRIES = 2;

export const SUPPORTED_FILE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.pdf',
  '.docx',
  '.txt',
]);

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  'ئۇيغۇرچە',
  'ئەرەبچە',
  'ئىنگلىزچە',
];

/** SPEC.md Section 4: E-001..E-007 Uyghur Error Catalog. */
export const ERROR_CATALOG: Readonly<Record<ErrorCode, ErrorSpec>> = {
  'E-001': {
    code: 'E-001',
    meaning: 'قوللىمايدىغان فورمات',
    ui_message: 'بۇ فورماتنى ئاچقىلى بولمايدۇ. پەقەت PDF، DOCX ياكى TXT ھۆججىتىنى تاللاڭ.',
    action_hint: 'ئىمپورتنى توختىتىش',
  },
  'E-002': {
    code: 'E-002',
    meaning: 'بوش/تېكىستسىز ھۆججەت',
    ui_message: 'ھۆججەتتىن تېكىست چىقمىدى. سىكانېرلانغان رەسىم PDF بولسا OCR تەلەپ قىلىنىدۇ.',
    action_hint: 'ساندانغا يازماسلىق، OCR ئەسكەرتمىسى',
  },
  'E-003': {
    code: 'E-003',
    meaning: 'API ئاچقۇچى يوق',
    ui_message: 'تەڭشەك بېتىدىن ئىناۋەتلىك Gemini API ئاچقۇچىنى كىرگۈزۈڭ.',
    action_hint: 'تەڭشەك بېتىگە يېتەكلەش',
  },
  'E-004': {
    code: 'E-004',
    meaning: 'تور ئۈزۈلگەن',
    ui_message: 'تور ئۇلىنىشىنى تەكشۈرۈڭ. يەرلىك ھۆججەت ۋە خاتىرىلىرىڭىز تورسىز داۋاملىق ئىشلەيدۇ.',
    action_hint: 'يەرلىك ھۆججەت كۆرۈشنى ساقلاش',
  },
  'E-005': {
    code: 'E-005',
    meaning: 'API چەكلىمىسى/خاتالىقى',
    ui_message: 'سۈنئىي ئەقىل مۇلازىمىتى ۋاقىتلىق ئالدىراش ياكى چەكلىمىگە يەتتى، كېيىن قايتا سىناڭ.',
    action_hint: 'چەكلىك قايتا سىناش، ئۇچۇر',
  },
  'E-006': {
    code: 'E-006',
    meaning: 'ساندان خاتالىقى',
    ui_message: 'سانلىق مەلۇمات يەرلىك ساندانغا ساقلانمىدى. ساقلاش بوشلۇقى ياكى ھوقۇقنى تەكشۈرۈڭ.',
    action_hint: 'Transaction rollback، job_runs ۋە log',
  },
  'E-007': {
    code: 'E-007',
    meaning: 'ھۆججەت تېپىلمىدى',
    ui_message: 'تاللانغان ھۆججەت تېپىلمىدى، قايتا تاللاڭ.',
    action_hint: 'قايتا تاللاش تەكلىپى',
  },
};

export const CORE_TASK_TYPES: ReadonlySet<string> = new Set([
  'import_doc',
  'import_uploaded',
  'import_sample',
  'ask_doc',
  'summarize',
  'translate',
  'quiz',
  'flashcards',
  'key_points',
  'generate_study_pack',
  'compare_docs',
  'generate_mindmap',
  'chat',
]);

export const AI_TASK_TYPES: ReadonlySet<string> = new Set([
  'ask_doc',
  'summarize',
  'translate',
  'quiz',
  'flashcards',
  'key_points',
  'generate_study_pack',
  'compare_docs',
  'generate_mindmap',
  'chat',
]);

export const ALL_TASK_TYPES: ReadonlySet<string> = new Set([
  ...CORE_TASK_TYPES,
  'list_docs',
  'get_doc_detail',
  'delete_doc',
  'list_conversations',
  'create_conversation',
  'delete_conversation',
  'get_messages',
  'list_notes',
  'save_note',
  'delete_note',
  'list_study_sessions',
  'delete_study_session',
  'get_settings',
  'save_settings',
  'list_job_runs',
  'get_dashboard_stats',
  'export_content',
  'export_backup_json',
  'import_backup_json',
  'wipe_data',
  'search_local',
  'list_glossary',
  'save_glossary_term',
  'delete_glossary_term',
  'export_glossary_json',
  'import_glossary_json',
  'list_srs_due',
  'get_srs_stats',
  'review_srs_card',
  'record_quiz_miss',
  'delete_srs_card',
]);

export function generateJobId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const rand = Math.random().toString(16).slice(2, 10);
  return `job-${Date.now().toString(16)}-${rand}`;
}

export class JobRequest {
  public readonly jobId: string;
  public readonly taskType: string;
  public readonly payload: Record<string, unknown>;
  public readonly lang: string;

  constructor(params: {
    taskType: string;
    payload?: Record<string, unknown>;
    lang?: string;
    jobId?: string;
  }) {
    this.jobId = params.jobId || generateJobId();
    this.taskType = params.taskType;
    this.payload = params.payload ?? {};
    this.lang = params.lang || 'ئۇيغۇرچە';
  }
}

export function createJobEvent(params: {
  jobId: string;
  state: JobState;
  progressMsg: string;
  data?: Record<string, unknown> | null;
  errorCode?: ErrorCode | string | null;
  agentStage?: import('../../types/smartDesk').AgentStageEvent | null;
}): JobEvent {
  return {
    job_id: params.jobId,
    state: params.state,
    progress_msg: params.progressMsg,
    data: params.data ?? null,
    error_code: params.errorCode ?? null,
    agent_stage: params.agentStage ?? null,
  };
}

export type EventCallback = (event: JobEvent) => void;

export class CancellationToken {
  private readonly controller = new AbortController();

  public cancel(): void {
    if (!this.controller.signal.aborted) {
      this.controller.abort();
    }
  }

  public isCancelled(): boolean {
    return this.controller.signal.aborted;
  }

  public get signal(): AbortSignal {
    return this.controller.signal;
  }
}

export class OrchestratorError extends Error {
  public readonly errorCode: ErrorCode;
  public readonly uiMessage: string;
  public readonly detail: string;

  constructor(errorCode: ErrorCode, detail = '', uiMessage?: string) {
    const spec = ERROR_CATALOG[errorCode];
    const resolvedUi = uiMessage ?? spec?.ui_message ?? 'نامەلۇم خاتالىق كۆرۈلدى.';
    super(detail || resolvedUi);
    this.name = 'OrchestratorError';
    this.errorCode = errorCode;
    this.uiMessage = resolvedUi;
    this.detail = detail;
  }
}

export type { GroundedAnswer };
