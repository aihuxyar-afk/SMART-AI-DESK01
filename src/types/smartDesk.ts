/**
 * SMART AI DESK — Core Domain Types & Contracts (100% Local-First TypeScript)
 * Strictly typed (zero `any`), shared across src/core/, src/hooks/, and src/ui/.
 */

export type JobState = 'QUEUED' | 'GUARDED' | 'RUNNING' | 'VERIFIED' | 'DONE' | 'FAILED';

export type ErrorCode = 'E-001' | 'E-002' | 'E-003' | 'E-004' | 'E-005' | 'E-006' | 'E-007';

export type SupportedLanguage = 'ئۇيغۇرچە' | 'ئەرەبچە' | 'ئىنگلىزچە';

export type ThemeMode = 'light' | 'dark';

export type CoreTaskType =
  | 'import_doc'
  | 'import_uploaded'
  | 'import_sample'
  | 'ask_doc'
  | 'summarize'
  | 'translate'
  | 'quiz'
  | 'flashcards'
  | 'key_points'
  | 'generate_study_pack'
  | 'compare_docs'
  | 'generate_mindmap'
  | 'chat';

export type WorkspaceTaskType =
  | 'list_docs'
  | 'get_doc_detail'
  | 'delete_doc'
  | 'list_conversations'
  | 'create_conversation'
  | 'delete_conversation'
  | 'get_messages'
  | 'list_notes'
  | 'save_note'
  | 'delete_note'
  | 'list_study_sessions'
  | 'delete_study_session'
  | 'get_settings'
  | 'save_settings'
  | 'list_job_runs'
  | 'get_dashboard_stats'
  | 'export_content'
  | 'export_backup_json'
  | 'import_backup_json'
  | 'wipe_data'
  | 'search_local'
  | 'list_glossary'
  | 'save_glossary_term'
  | 'delete_glossary_term'
  | 'export_glossary_json'
  | 'import_glossary_json'
  | 'list_srs_due'
  | 'get_srs_stats'
  | 'review_srs_card'
  | 'record_quiz_miss'
  | 'delete_srs_card';

export type TaskType = CoreTaskType | WorkspaceTaskType;

export interface ErrorSpec {
  readonly code: ErrorCode;
  readonly meaning: string;
  readonly ui_message: string;
  readonly action_hint: string;
}

export interface JobRequestPayload {
  job_id?: string;
  task_type: string;
  payload?: Record<string, unknown>;
  lang?: string;
}

export type AgentStageId = 'input_guard' | 'retriever' | 'generator' | 'verifier';

export type AgentStageStatus = 'pending' | 'running' | 'retrying' | 'passed' | 'failed';

export interface AgentStageEvent {
  job_id: string;
  stage: AgentStageId;
  label: string;
  status: AgentStageStatus;
  attempt: number;
  max_retries: number;
  latency_ms: number;
  score?: number | null;
  message: string;
  feedback?: string | null;
  timestamp: string;
}

export interface AgentQualityReport {
  passed: boolean;
  degraded: boolean;
  warning: string | null;
  stages: AgentStageEvent[];
  total_latency_ms: number;
  total_retries: number;
  relevance_score: number;
  citation_count: number;
}

export interface JobEvent {
  job_id: string;
  state: JobState;
  progress_msg: string;
  data?: Record<string, unknown> | null;
  error_code?: ErrorCode | string | null;
  agent_stage?: AgentStageEvent | null;
}

export interface OrchestratorResponse {
  event: JobEvent;
  events: JobEvent[];
}

export interface ParsedPage {
  page_number: number;
  text: string;
}

export interface DocumentItem {
  id: number;
  title: string;
  file_path: string;
  file_type: string;
  page_count: number;
  file_hash?: string;
  file_size?: number;
  chunk_count?: number;
  added_at: string;
}

export interface NewDocumentInput {
  title: string;
  file_path: string;
  file_type: string;
  page_count: number;
  file_hash: string;
  file_size?: number;
  added_at?: string;
}

export interface ChunkItem {
  id: number;
  document_id: number;
  chunk_index: number;
  page_start: number;
  page_end: number;
  content: string;
  score?: number;
}

export interface NewChunkInput {
  chunk_index: number;
  page_start: number;
  page_end: number;
  content: string;
}

export interface ConversationItem {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface MessageItem {
  id: number;
  conversation_id: number;
  role: 'user' | 'assistant';
  content: string;
  source_json?: string | null;
  created_at: string;
}

export interface NoteItem {
  id: number;
  document_id: number | null;
  document_title?: string | null;
  title: string;
  content: string;
  created_at: string;
}

export type StudySessionKind =
  | 'summarize'
  | 'translate'
  | 'quiz'
  | 'flashcards'
  | 'key_points';

export interface FlashcardItem {
  front: string;
  back: string;
  tag?: string;
  source_index?: number;
}

export interface KeyTakeawayItem {
  topic: string;
  key_point: string;
  evidence: string;
  source_index?: number;
}

export interface StudySessionItem {
  id: number;
  document_id: number | null;
  document_title?: string | null;
  kind: StudySessionKind;
  title: string;
  target_lang: string;
  output_text: string;
  quiz_items?: QuizItem[];
  flashcards?: FlashcardItem[];
  key_points?: KeyTakeawayItem[];
  source_references?: SourceReference[];
  quality_report?: AgentQualityReport | null;
  created_at: string;
}

export interface StudyPackResult {
  summary: string;
  quiz_items: QuizItem[];
  flashcards: FlashcardItem[];
  key_points: KeyTakeawayItem[];
  source_references: SourceReference[];
  quality_report?: AgentQualityReport | null;
}

export interface SettingEntry {
  key: string;
  value: string;
  updated_at: string;
}

export interface AppSettings {
  theme: ThemeMode;
  default_language: SupportedLanguage;
  gemini_api_key: string;
  gemini_model: string;
}

export interface JobRunItem {
  job_id: string;
  task_type: string;
  document_id: number | null;
  status: JobState;
  error_code: string | null;
  duration_ms: number;
  input_summary: string | null;
  output_summary: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface SourceReference {
  source_index?: number;
  document_id?: number;
  chunk_id?: number;
  doc_title: string;
  page_start: number;
  page_end: number;
  snippet?: string;
}

export interface GroundedAnswer {
  answer_text: string;
  source_references: SourceReference[];
  verified: boolean;
  warning: string | null;
  degraded?: boolean;
  quality_report?: AgentQualityReport | null;
}

export interface QuizItem {
  question: string;
  options: string[];
  answer: string;
  explanation: string;
}

export interface DashboardStats {
  documents: number;
  chunks: number;
  conversations: number;
  notes: number;
  study_sessions: number;
  job_runs: number;
}

export interface BackupSnapshot {
  format?: 'smartdesk-v3';
  schema_version: number;
  app: 'SMART AI DESK';
  organization: 'UyghurAI';
  exported_at: string;
  includes_sensitive_keys?: boolean;
  checksum?: string;
  counts?: {
    documents: number;
    chunks: number;
    conversations: number;
    messages: number;
    notes: number;
    study_sessions: number;
  };
  documents: DocumentItem[];
  chunks: ChunkItem[];
  conversations: ConversationItem[];
  messages: MessageItem[];
  notes: NoteItem[];
  study_sessions?: StudySessionItem[];
  glossary?: GlossaryTermItem[];
  srs_cards?: SrsCardItem[];
  settings: Record<string, string>;
}

export interface GlossaryTermItem {
  id: number;
  source_term: string;
  target_term: string;
  category?: string;
  notes?: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface NewGlossaryTermInput {
  source_term: string;
  target_term: string;
  category?: string;
  notes?: string;
  enabled?: boolean;
}

export interface GlossaryViolation {
  source_term: string;
  expected_target: string;
  reason: string;
}

export type SrsCardSourceType = 'flashcard' | 'quiz_miss';

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export interface SrsCardItem {
  id: number;
  document_id: number | null;
  source_type: SrsCardSourceType;
  front: string;
  back: string;
  tag?: string;
  source_index?: number;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  created_at: string;
}

export interface NewSrsCardInput {
  document_id?: number | null;
  source_type: SrsCardSourceType;
  front: string;
  back: string;
  tag?: string;
  source_index?: number;
}

export interface SrsStatsSummary {
  total: number;
  due_today: number;
  learning: number;
  mastered: number;
}

export type ComparisonCategory = 'consensus' | 'difference' | 'contradiction';

export interface ComparisonDocCell {
  document_id: number;
  document_title: string;
  stance: string;
  source_index?: number;
}

export interface ComparisonMatrixRow {
  id: string;
  aspect: string;
  category: ComparisonCategory;
  summary: string;
  cells: ComparisonDocCell[];
  source_indices: number[];
}

export interface CrossDocComparisonResult {
  title: string;
  focus_question: string;
  documents: Array<{ id: number; title: string }>;
  rows: ComparisonMatrixRow[];
  source_references: SourceReference[];
  quality_report?: AgentQualityReport | null;
  created_at: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  summary?: string;
  source_index?: number;
  children: MindMapNode[];
}

export interface MindMapTreeResult {
  title: string;
  root: MindMapNode;
  node_count: number;
  max_depth: number;
  source_references: SourceReference[];
  quality_report?: AgentQualityReport | null;
  created_at: string;
}

export type HtmlExportKind = 'summary' | 'qa' | 'study' | 'comparison' | 'mindmap';

export interface HtmlExportDocumentInput {
  title: string;
  subtitle?: string;
  kind: HtmlExportKind;
  contentText?: string;
  comparison?: CrossDocComparisonResult;
  mindMap?: MindMapTreeResult;
  sourceReferences?: ReadonlyArray<SourceReference>;
  exportedAt?: string;
}

export interface ImportSnapshotSummary {
  documents: number;
  conversations: number;
  notes: number;
  study_sessions: number;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogCategory =
  | 'orchestrator'
  | 'guard'
  | 'ai'
  | 'db'
  | 'document'
  | 'ui'
  | 'system';

export interface StructuredLogEntry {
  id?: number;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  job_id?: string | null;
  task_type?: string | null;
  latency_ms?: number | null;
  tokens_in?: number | null;
  tokens_out?: number | null;
  guard_name?: string | null;
  guard_blocked?: boolean;
  error_code?: string | null;
  meta?: Record<string, string | number | boolean | null>;
}

export interface TelemetryMetricsSummary {
  total_logs: number;
  ai_calls: number;
  avg_ai_latency_ms: number;
  total_tokens_in: number;
  total_tokens_out: number;
  guard_blocks: number;
  error_count: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  errorUyghur?: string;
}

export interface CustomFontInfo {
  name: string;
  format: 'woff2' | 'truetype';
  sizeBytes: number;
}

export interface DemoPackSeedResult {
  seeded: boolean;
  alreadyInitialized: boolean;
  documentId: number | null;
  chunkCount: number;
  flashcardCount: number;
  glossaryCount: number;
  mindMap: MindMapTreeResult | null;
}

