/**
 * SMART AI DESK — Multi-Agent Quality Gate Engine Types
 * Strict TypeScript contracts (zero `any`) for the 4-stage Evaluator-Optimizer chain:
 *   Stage 1: InputGuardAgent  -> Stage 2: RetrieverAgent
 *   Stage 3: GeneratorAgent  <-> Stage 4: VerifierAgent
 */

import type {
  AgentQualityReport,
  AgentStageEvent,
  AgentStageId,
  AgentStageStatus,
  ChunkItem,
  GlossaryTermItem,
  GlossaryViolation,
  GroundedAnswer,
  MessageItem,
  SourceReference,
} from '../../types/smartDesk';
import type { CancellationToken } from '../orchestrator/contracts';

export type AgentMode =
  | 'ask_doc'
  | 'chat'
  | 'summarize'
  | 'translate'
  | 'quiz'
  | 'flashcards'
  | 'key_points';

export interface RubricCheckResult {
  id: string;
  name: string;
  passed: boolean;
  score: number;
  detail: string;
  uyghurFeedback: string;
}

export interface RubricEvaluation {
  passed: boolean;
  overallScore: number;
  checks: RubricCheckResult[];
  feedback: string;
  warningBadge: string | null;
}

export interface InputGuardInput {
  jobId: string;
  mode: AgentMode;
  userInput: string;
  documentId?: number | null;
}

export interface InputGuardOutput {
  sanitizedInput: string;
  normalizedQuery: string;
  detectedRisks: string[];
  evaluation: RubricEvaluation;
}

export interface RetrieverInput {
  jobId: string;
  mode: AgentMode;
  query: string;
  documentId?: number | null;
  documentTitle?: string;
  topK: number;
  preloadedText?: string;
  attempt: number;
  previousQueries: ReadonlyArray<string>;
}

export interface RetrieverOutput {
  chunks: ChunkItem[];
  relevanceScore: number;
  effectiveQuery: string;
  wrappedContext: string;
  sourceReferences: SourceReference[];
  evaluation: RubricEvaluation;
}

export interface GeneratorInput {
  jobId: string;
  mode: AgentMode;
  userInput: string;
  lang: string;
  model: string;
  documentTitle?: string;
  wrappedContext?: string;
  sourceReferences: ReadonlyArray<SourceReference>;
  targetLang?: string;
  quizCount?: number;
  conversationHistory?: ReadonlyArray<Pick<MessageItem, 'role' | 'content'>>;
  glossaryTerms?: ReadonlyArray<GlossaryTermItem>;
  revisionFeedback?: string | null;
  revisionAttempt: number;
  timeoutMs: number;
  cancelToken?: CancellationToken;
}

export interface GeneratorOutput {
  rawText: string;
  model: string;
  tokensIn: number | null;
  tokensOut: number | null;
  latencyMs: number;
  revisionAttempt: number;
  evaluation: RubricEvaluation;
}

export interface VerifierInput {
  jobId: string;
  mode: AgentMode;
  userInput: string;
  lang: string;
  targetLang?: string;
  model: string;
  candidateText: string;
  documentTitle: string;
  chunks: ReadonlyArray<ChunkItem>;
  sourceReferences: ReadonlyArray<SourceReference>;
  glossaryTerms?: ReadonlyArray<GlossaryTermItem>;
  enableLlmVerification: boolean;
  timeoutMs: number;
  cancelToken?: CancellationToken;
}

export interface VerifierOutput {
  finalText: string;
  groundedAnswer: GroundedAnswer;
  verified: boolean;
  evaluation: RubricEvaluation;
  llmAudited: boolean;
  glossaryViolations?: GlossaryViolation[];
}

export interface AgentPipelineRequest {
  jobId: string;
  mode: AgentMode;
  userInput: string;
  lang: string;
  model: string;
  documentId?: number | null;
  documentTitle?: string;
  topK?: number;
  targetLang?: string;
  quizCount?: number;
  conversationHistory?: ReadonlyArray<Pick<MessageItem, 'role' | 'content'>>;
  preloadedText?: string;
  glossaryTerms?: ReadonlyArray<GlossaryTermItem>;
  cancelToken?: CancellationToken;
}

export interface AgentPipelineResult {
  outputText: string;
  groundedAnswer: GroundedAnswer | null;
  selectedChunks: ChunkItem[];
  sourceReferences: SourceReference[];
  qualityReport: AgentQualityReport;
  degraded: boolean;
  warningBadge: string | null;
}

export interface AgentPipelineConfig {
  maxRetries: number;
  minRelevanceScore: number;
  timeoutMs: number;
  enableLlmVerification: boolean;
}

export type AgentEventListener = (event: AgentStageEvent) => void;

export const STAGE_LABELS_UG: Readonly<Record<AgentStageId, string>> = {
  input_guard: 'بىخەتەرلىك تەكشۈرۈشى',
  retriever: 'مەنبە ئىزدەش',
  generator: 'جاۋاب ھاسىللاش',
  verifier: 'سۈپەت ۋە مەنبە دەلىللەش',
};

export type { AgentQualityReport, AgentStageEvent, AgentStageId, AgentStageStatus };
