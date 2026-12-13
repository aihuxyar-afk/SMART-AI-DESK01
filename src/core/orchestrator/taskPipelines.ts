/**
 * SMART AI DESK — Concrete Task Execution Pipelines
 * Single-responsibility pipeline implementations for document ingestion,
 * grounded Q&A (RAG), study generation (summarize/translate/quiz), local search,
 * and offline workspace persistence with structured error logging.
 */

import type { BackupSnapshot } from '../../types/smartDesk';
import type { ChatRepository } from '../db/chatRepo';
import { DatabaseOperationError } from '../db/database';
import type { DocumentRepository } from '../db/documentRepo';
import type { GlossaryRepository } from '../db/glossaryRepo';
import type { SrsRepository } from '../db/srsRepo';
import type { AIService } from '../services/aiService';
import type { ChunkService } from '../services/chunkService';
import type { DocumentService, RawFileInput } from '../services/documentService';
import type { ExportService } from '../services/exportService';
import type { LocalLogger } from '../services/logger';
import type { SearchService } from '../services/searchService';
import {
  CancellationToken,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TOP_K,
  JobRequest,
  OrchestratorError,
} from './contracts';
import type { AgentPipeline } from '../agents/agentPipeline';
import type { AgentEventListener } from '../agents/types';
import type { BackupService } from '../services/backupService';
import type { CrossDocService } from '../services/crossDocService';
import type { MindMapService } from '../services/mindMapService';
import type { CitationVerifier, InjectionGuard } from './guards';
import type { QuizItem, SrsRating } from '../../types/smartDesk';

export interface TaskPipelineContext {
  documentRepo: DocumentRepository;
  chatRepo: ChatRepository;
  glossaryRepo?: GlossaryRepository;
  srsRepo?: SrsRepository;
  documentService: DocumentService;
  chunkService: ChunkService;
  searchService: SearchService;
  aiService: AIService;
  exportService: ExportService;
  backupService: BackupService;
  crossDocService?: CrossDocService;
  mindMapService?: MindMapService;
  logger: LocalLogger;
  injectionGuard: InjectionGuard;
  citationVerifier: CitationVerifier;
  agentPipeline: AgentPipeline;
  timeoutMs: number;
  maxRetries: number;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function parseOptionalDocId(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export class TaskPipelines {
  private readonly ctx: TaskPipelineContext;

  constructor(context: TaskPipelineContext) {
    this.ctx = context;
  }

  // ---------------------------------------------------------------------------
  // Document Ingestion Pipelines
  // ---------------------------------------------------------------------------

  public async importDocument(
    payload: Record<string, unknown>,
    jobId: string,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('import_doc', jobId, async () => {
      const fileObj = payload.file;
      if (fileObj instanceof File) {
        const buffer = await fileObj.arrayBuffer();
        return this.importBuffer({
          filename: fileObj.name,
          buffer,
          filePath: fileObj.name,
        });
      }

      const filename = String(payload.filename ?? payload.file_path ?? '').trim();
      if (payload.buffer instanceof ArrayBuffer) {
        return this.importBuffer({ filename, buffer: payload.buffer, filePath: filename });
      }

      if (typeof payload.content_base64 === 'string' && payload.content_base64.length > 0) {
        const buffer = base64ToArrayBuffer(payload.content_base64);
        return this.importBuffer({ filename, buffer, filePath: filename });
      }

      if (typeof payload.raw_text === 'string' && payload.raw_text.length > 0) {
        const encoded = new TextEncoder().encode(payload.raw_text);
        const buffer = encoded.buffer.slice(
          encoded.byteOffset,
          encoded.byteOffset + encoded.byteLength,
        );
        return this.importBuffer({ filename: filename || 'document.txt', buffer });
      }

      throw new OrchestratorError('E-007', 'No readable file payload supplied');
    });
  }

  public async importSample(jobId: string): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('import_sample', jobId, async () => {
      const sample = this.ctx.documentService.createSampleDocumentInput();
      return this.importBuffer(sample);
    });
  }

  private async importBuffer(raw: RawFileInput): Promise<Record<string, unknown>> {
    const parsed = await this.ctx.documentService.parseBuffer(raw);

    const existing = await this.ctx.documentRepo.getDocumentByHash(parsed.file_hash);
    if (existing) {
      const existingChunks = await this.ctx.documentRepo.getChunks(existing.id);
      return {
        document_id: existing.id,
        title: existing.title,
        page_count: existing.page_count,
        chunk_count: existingChunks.length,
        duplicate: true,
      };
    }

    const chunks = this.ctx.chunkService.chunkPages(parsed.pages);
    if (chunks.length === 0) {
      throw new OrchestratorError('E-002', 'Chunking produced 0 chunks');
    }

    const docId = await this.ctx.documentRepo.createDocument({
      title: parsed.title,
      file_path: parsed.file_path,
      file_type: parsed.file_type,
      page_count: parsed.page_count,
      file_hash: parsed.file_hash,
      file_size: parsed.file_size,
    });
    const savedChunks = await this.ctx.documentRepo.addChunks(docId, chunks);

    return {
      document_id: docId,
      title: parsed.title,
      page_count: parsed.page_count,
      chunk_count: savedChunks,
      duplicate: false,
    };
  }

  // ---------------------------------------------------------------------------
  // Grounded Document Q&A (RAG) & Chat Pipelines (Multi-Agent Quality Gate)
  // ---------------------------------------------------------------------------

  public async askDocument(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('ask_doc', request.jobId, async () => {
      const docId = Number(request.payload.document_id);
      const question = String(request.payload.question ?? '').trim();
      const doc = await this.ctx.documentRepo.getDocument(docId);
      if (!doc) throw new OrchestratorError('E-007', 'Document missing');

      const model = await this.resolveModelName();
      const topK = Number(request.payload.top_k ?? DEFAULT_TOP_K);

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'ask_doc',
          userInput: question,
          lang: request.lang,
          model,
          documentId: docId,
          documentTitle: doc.title,
          topK,
          cancelToken,
        },
        onAgentStage,
      );

      const grounded = pipelineRes.groundedAnswer ?? {
        answer_text: pipelineRes.outputText,
        source_references: pipelineRes.sourceReferences,
        verified: !pipelineRes.degraded,
        warning: pipelineRes.warningBadge,
        degraded: pipelineRes.degraded,
        quality_report: pipelineRes.qualityReport,
      };

      let convId = parseOptionalDocId(request.payload.conversation_id);
      if (convId === null) {
        convId = await this.ctx.chatRepo.createConversation(`ھۆججەت: ${doc.title}`);
      }

      await this.ctx.chatRepo.addMessage(convId, 'user', question);
      await this.ctx.chatRepo.addMessage(
        convId,
        'assistant',
        grounded.answer_text,
        JSON.stringify(grounded),
      );

      return {
        conversation_id: convId,
        document_id: docId,
        grounded_answer: grounded,
        selected_chunks: pipelineRes.selectedChunks,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  public async chat(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('chat', request.jobId, async () => {
      const message = String(request.payload.message ?? '').trim();
      let convId = parseOptionalDocId(request.payload.conversation_id);
      if (convId === null) {
        convId = await this.ctx.chatRepo.createConversation(
          message.slice(0, 40) || 'يېڭى سۆھبەت',
        );
      }

      const history = await this.ctx.chatRepo.getRecentMessages(convId, 10);
      const model = await this.resolveModelName();

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'chat',
          userInput: message,
          lang: request.lang,
          model,
          conversationHistory: history,
          cancelToken,
        },
        onAgentStage,
      );

      await this.ctx.chatRepo.addMessage(convId, 'user', message);
      await this.ctx.chatRepo.addMessage(convId, 'assistant', pipelineRes.outputText);

      return {
        conversation_id: convId,
        answer_text: pipelineRes.outputText,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Study Generation Pipelines (Summarize, Translate, Quiz)
  // ---------------------------------------------------------------------------

  public async summarize(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('summarize', request.jobId, async () => {
      const { docId, title, rawText } = await this.resolveStudyMeta(request.payload);
      const model = await this.resolveModelName();

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'summarize',
          userInput: rawText,
          preloadedText: rawText,
          lang: request.lang,
          model,
          documentId: docId,
          documentTitle: title,
          cancelToken,
        },
        onAgentStage,
      );

      const [noteId, sessionId] = await Promise.all([
        this.ctx.documentRepo.createNote(`يىغىنچاق: ${title}`, pipelineRes.outputText, docId),
        this.ctx.documentRepo.createStudySession({
          kind: 'summarize',
          title: `يىغىنچاق: ${title}`,
          targetLang: request.lang,
          outputText: pipelineRes.outputText,
          documentId: docId,
          sourceReferences: pipelineRes.sourceReferences,
          qualityReport: pipelineRes.qualityReport,
        }),
      ]);

      return {
        summary_text: pipelineRes.outputText,
        note_id: noteId,
        session_id: sessionId,
        source_references: pipelineRes.sourceReferences,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  public async translate(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('translate', request.jobId, async () => {
      const targetLang = String(request.payload.target_lang ?? request.lang ?? 'ئۇيغۇرچە');
      const { docId, title, rawText } = await this.resolveStudyMeta(request.payload);
      const model = await this.resolveModelName();

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'translate',
          userInput: rawText,
          preloadedText: rawText,
          lang: request.lang,
          targetLang,
          model,
          documentId: docId,
          documentTitle: title,
          cancelToken,
        },
        onAgentStage,
      );

      const sessionId = await this.ctx.documentRepo.createStudySession({
        kind: 'translate',
        title: `تەرجىمە (${targetLang}): ${title}`,
        targetLang,
        outputText: pipelineRes.outputText,
        documentId: docId,
        sourceReferences: pipelineRes.sourceReferences,
        qualityReport: pipelineRes.qualityReport,
      });

      if (request.payload.save_note) {
        await this.ctx.documentRepo.createNote(
          `تەرجىمە (${targetLang}): ${title}`,
          pipelineRes.outputText,
          docId,
        );
      }

      return {
        translated_text: pipelineRes.outputText,
        target_lang: targetLang,
        session_id: sessionId,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  public async quiz(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('quiz', request.jobId, async () => {
      const { docId, title, rawText } = await this.resolveStudyMeta(request.payload);
      const count = Number(request.payload.count ?? 5);
      const model = await this.resolveModelName();

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'quiz',
          userInput: rawText,
          preloadedText: rawText,
          lang: request.lang,
          quizCount: count,
          model,
          documentId: docId,
          documentTitle: title,
          cancelToken,
        },
        onAgentStage,
      );

      const quizItems = this.ctx.aiService.parseQuizResponse(pipelineRes.outputText);
      const [noteId, sessionId] = await Promise.all([
        this.ctx.documentRepo.createNote(`سىناق سوئاللىرى: ${title}`, pipelineRes.outputText, docId),
        this.ctx.documentRepo.createStudySession({
          kind: 'quiz',
          title: `سىناق سوئاللىرى: ${title}`,
          targetLang: request.lang,
          outputText: pipelineRes.outputText,
          documentId: docId,
          quizItems,
          sourceReferences: pipelineRes.sourceReferences,
          qualityReport: pipelineRes.qualityReport,
        }),
      ]);

      return {
        quiz_items: quizItems,
        raw_text: pipelineRes.outputText,
        note_id: noteId,
        session_id: sessionId,
        source_references: pipelineRes.sourceReferences,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  public async flashcards(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('flashcards', request.jobId, async () => {
      const { docId, title, rawText } = await this.resolveStudyMeta(request.payload);
      const count = Number(request.payload.count ?? 6);
      const model = await this.resolveModelName();

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'flashcards',
          userInput: rawText,
          preloadedText: rawText,
          lang: request.lang,
          quizCount: count,
          model,
          documentId: docId,
          documentTitle: title,
          cancelToken,
        },
        onAgentStage,
      );

      const flashcards = this.ctx.aiService.parseFlashcardsResponse(pipelineRes.outputText);
      const [noteId, sessionId] = await Promise.all([
        this.ctx.documentRepo.createNote(`ئەستە تۇتۇش كارتىسى: ${title}`, pipelineRes.outputText, docId),
        this.ctx.documentRepo.createStudySession({
          kind: 'flashcards',
          title: `ئەستە تۇتۇش كارتىسى: ${title}`,
          targetLang: request.lang,
          outputText: pipelineRes.outputText,
          documentId: docId,
          flashcards,
          sourceReferences: pipelineRes.sourceReferences,
          qualityReport: pipelineRes.qualityReport,
        }),
        this.ctx.srsRepo
          ? this.ctx.srsRepo.upsertFromFlashcards(flashcards, docId)
          : Promise.resolve(0),
      ]);

      return {
        flashcards,
        raw_text: pipelineRes.outputText,
        note_id: noteId,
        session_id: sessionId,
        source_references: pipelineRes.sourceReferences,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  public async keyPoints(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('key_points', request.jobId, async () => {
      const { docId, title, rawText } = await this.resolveStudyMeta(request.payload);
      const model = await this.resolveModelName();

      const pipelineRes = await this.ctx.agentPipeline.run(
        {
          jobId: request.jobId,
          mode: 'key_points',
          userInput: rawText,
          preloadedText: rawText,
          lang: request.lang,
          model,
          documentId: docId,
          documentTitle: title,
          cancelToken,
        },
        onAgentStage,
      );

      const keyPoints = this.ctx.aiService.parseKeyTakeawaysResponse(pipelineRes.outputText);
      const [noteId, sessionId] = await Promise.all([
        this.ctx.documentRepo.createNote(`مۇھىم نۇقتىلار جەدۋىلى: ${title}`, pipelineRes.outputText, docId),
        this.ctx.documentRepo.createStudySession({
          kind: 'key_points',
          title: `مۇھىم نۇقتىلار جەدۋىلى: ${title}`,
          targetLang: request.lang,
          outputText: pipelineRes.outputText,
          documentId: docId,
          keyPoints,
          sourceReferences: pipelineRes.sourceReferences,
          qualityReport: pipelineRes.qualityReport,
        }),
      ]);

      return {
        key_points: keyPoints,
        raw_text: pipelineRes.outputText,
        note_id: noteId,
        session_id: sessionId,
        source_references: pipelineRes.sourceReferences,
        quality_report: pipelineRes.qualityReport,
      };
    });
  }

  /**
   * One-Click Study Studio: generates all 4 structured outputs (Summary, Quiz,
   * Flip Flashcards, Key Takeaways Table) through the Multi-Agent Quality Gate.
   */
  public async generateStudyPack(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('generate_study_pack', request.jobId, async () => {
      const [summaryRes, quizRes, flashcardsRes, keyPointsRes] = [
        await this.summarize(request, cancelToken, onAgentStage),
        await this.quiz(request, cancelToken, onAgentStage),
        await this.flashcards(request, cancelToken, onAgentStage),
        await this.keyPoints(request, cancelToken, onAgentStage),
      ];

      return {
        study_pack: {
          summary: String(summaryRes.summary_text ?? ''),
          quiz_items: quizRes.quiz_items ?? [],
          flashcards: flashcardsRes.flashcards ?? [],
          key_points: keyPointsRes.key_points ?? [],
          source_references:
            summaryRes.source_references ??
            flashcardsRes.source_references ??
            keyPointsRes.source_references ??
            [],
          quality_report: keyPointsRes.quality_report ?? summaryRes.quality_report ?? null,
        },
        summary_text: summaryRes.summary_text,
        quiz_items: quizRes.quiz_items,
        flashcards: flashcardsRes.flashcards,
        key_points: keyPointsRes.key_points,
        source_references: summaryRes.source_references ?? [],
        quality_report: keyPointsRes.quality_report ?? summaryRes.quality_report ?? null,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Local Offline Search & Workspace CRUD Pipelines
  // ---------------------------------------------------------------------------

  public async searchLocal(
    payload: Record<string, unknown>,
    jobId: string,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('search_local', jobId, async () => {
      const docId = Number(payload.document_id);
      const chunks = await this.ctx.documentRepo.getChunks(docId);
      const topK = Number(payload.top_k ?? DEFAULT_TOP_K);
      const matches = this.ctx.searchService.search(chunks, String(payload.query ?? ''), topK, true);
      return { matches };
    });
  }

  public async listDocs(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const documents = await this.ctx.documentRepo.listDocuments(String(payload.query ?? ''));
    return { documents };
  }

  public async getDocDetail(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const docId = Number(payload.document_id);
    const doc = await this.ctx.documentRepo.getDocument(docId);
    if (!doc) throw new OrchestratorError('E-007', 'Document not found');
    const [chunks, notes] = await Promise.all([
      this.ctx.documentRepo.getChunks(docId),
      this.ctx.documentRepo.listNotes(docId),
    ]);
    return { document: doc, chunks, notes };
  }

  public async deleteDoc(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const deleted = await this.ctx.documentRepo.deleteDocument(Number(payload.document_id));
    return { deleted };
  }

  public async listConversations(): Promise<Record<string, unknown>> {
    const conversations = await this.ctx.chatRepo.listConversations();
    return { conversations };
  }

  public async createConversation(
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const convId = await this.ctx.chatRepo.createConversation(
      String(payload.title ?? 'يېڭى سۆھبەت'),
    );
    return { conversation_id: convId };
  }

  public async deleteConversation(
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const deleted = await this.ctx.chatRepo.deleteConversation(Number(payload.conversation_id));
    return { deleted };
  }

  public async getMessages(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const messages = await this.ctx.chatRepo.getMessages(Number(payload.conversation_id));
    return { messages };
  }

  public async listNotes(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const notes = await this.ctx.documentRepo.listNotes(parseOptionalDocId(payload.document_id));
    return { notes };
  }

  public async saveNote(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const noteId = await this.ctx.documentRepo.createNote(
      String(payload.title ?? 'خاتىرە'),
      String(payload.content ?? ''),
      parseOptionalDocId(payload.document_id),
    );
    return { note_id: noteId };
  }

  public async deleteNote(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const deleted = await this.ctx.documentRepo.deleteNote(Number(payload.note_id));
    return { deleted };
  }

  public async listStudySessions(
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const study_sessions = await this.ctx.documentRepo.listStudySessions(
      parseOptionalDocId(payload.document_id),
    );
    return { study_sessions };
  }

  public async deleteStudySession(
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const deleted = await this.ctx.documentRepo.deleteStudySession(Number(payload.session_id));
    return { deleted };
  }

  public async getSettings(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const maskSecrets = payload.mask_secrets !== false;
    const settings = await this.ctx.chatRepo.getAllSettings(maskSecrets);
    return { settings };
  }

  public async saveSettings(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const entries = (payload.settings ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(entries)) {
      await this.ctx.chatRepo.setSetting(k, String(v ?? ''));
    }
    return { saved: true };
  }

  public async listJobRuns(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const job_runs = await this.ctx.chatRepo.listJobRuns(Number(payload.limit ?? 50));
    return { job_runs };
  }

  public async getDashboardStats(): Promise<Record<string, unknown>> {
    const [stats, recent_jobs] = await Promise.all([
      this.ctx.documentRepo.getDashboardStats(),
      this.ctx.chatRepo.listJobRuns(8),
    ]);
    return { stats, recent_jobs };
  }

  public async exportBackupJson(
    payload: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    const includeSensitive = payload.include_sensitive_keys === true;
    const bundle = await this.ctx.backupService.exportWorkspace({
      includeSensitiveKeys: includeSensitive,
    });
    return {
      snapshot: bundle.snapshot,
      filename: bundle.filename,
      json: bundle.json,
      byte_size: bundle.byteSize,
    };
  }

  public async importBackupJson(
    payload: Record<string, unknown>,
    jobId: string,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('import_backup_json', jobId, async () => {
      const rawSnapshot = payload.snapshot;
      const allowSensitiveImport = payload.allow_sensitive_import === true;
      const input: string | Partial<BackupSnapshot> =
        typeof rawSnapshot === 'string'
          ? rawSnapshot
          : (rawSnapshot as Partial<BackupSnapshot>);

      const result = await this.ctx.backupService.importWorkspace(input, {
        allowSensitiveImport,
      });
      return {
        imported: result.summary,
        schema_version: result.schemaVersion,
        warnings: result.warnings,
      };
    });
  }

  public async wipeData(jobId: string): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('wipe_data', jobId, async () => {
      await this.ctx.documentRepo.wipeAllData();
      await this.ctx.logger.clearLogs();
      return { wiped: true };
    });
  }

  // ---------------------------------------------------------------------------
  // V2.5 Pro Pipelines: Cross-Doc Matrix, Auto Mind Map, Glossary & SRS
  // ---------------------------------------------------------------------------

  public async compareDocs(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('compare_docs', request.jobId, async () => {
      if (!this.ctx.crossDocService) {
        throw new OrchestratorError('E-005', 'CrossDocService not initialized');
      }
      const rawIds = Array.isArray(request.payload.document_ids)
        ? (request.payload.document_ids as unknown[]).map((v) => Number(v))
        : [];
      const focusQuestion = String(request.payload.focus_question ?? '').trim();
      const model = await this.resolveModelName();

      const comparison = await this.ctx.crossDocService.compareDocuments(
        {
          jobId: request.jobId,
          documentIds: rawIds,
          focusQuestion,
          lang: request.lang,
          model,
          maxRetries: this.ctx.maxRetries,
          timeoutMs: this.ctx.timeoutMs,
          cancelToken,
        },
        onAgentStage,
      );
      return { comparison };
    });
  }

  public async generateMindMap(
    request: JobRequest,
    cancelToken?: CancellationToken,
    onAgentStage?: AgentEventListener,
  ): Promise<Record<string, unknown>> {
    return this.runLoggedPipeline('generate_mindmap', request.jobId, async () => {
      if (!this.ctx.mindMapService) {
        throw new OrchestratorError('E-005', 'MindMapService not initialized');
      }
      const docId = parseOptionalDocId(request.payload.document_id);
      const topicOrText = String(request.payload.text ?? request.payload.topic ?? '').trim();
      const model = await this.resolveModelName();

      const mindmap = await this.ctx.mindMapService.generateMindMap(
        {
          jobId: request.jobId,
          documentId: docId,
          topicOrText,
          lang: request.lang,
          model,
          maxRetries: this.ctx.maxRetries,
          timeoutMs: this.ctx.timeoutMs,
          cancelToken,
        },
        onAgentStage,
      );
      return { mindmap };
    });
  }

  public async listGlossary(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.glossaryRepo) return { terms: [] };
    const query = String(payload.query ?? '').trim();
    const terms = query
      ? await this.ctx.glossaryRepo.searchTerms(query)
      : await this.ctx.glossaryRepo.listTerms(payload.only_enabled === true);
    return { terms };
  }

  public async saveGlossaryTerm(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.glossaryRepo) throw new OrchestratorError('E-006', 'Glossary repo unavailable');
    const idParam = parseOptionalDocId(payload.id);
    if (idParam !== null) {
      const updated = await this.ctx.glossaryRepo.updateTerm(idParam, {
        source_term: payload.source_term !== undefined ? String(payload.source_term) : undefined,
        target_term: payload.target_term !== undefined ? String(payload.target_term) : undefined,
        category: payload.category !== undefined ? String(payload.category) : undefined,
        notes: payload.notes !== undefined ? String(payload.notes) : undefined,
        enabled: typeof payload.enabled === 'boolean' ? payload.enabled : undefined,
      });
      return { id: idParam, updated };
    }
    const id = await this.ctx.glossaryRepo.upsertTerm({
      source_term: String(payload.source_term ?? ''),
      target_term: String(payload.target_term ?? ''),
      category: payload.category ? String(payload.category) : undefined,
      notes: payload.notes ? String(payload.notes) : undefined,
      enabled: typeof payload.enabled === 'boolean' ? payload.enabled : true,
    });
    return { id };
  }

  public async deleteGlossaryTerm(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.glossaryRepo) return { deleted: false };
    const deleted = await this.ctx.glossaryRepo.deleteTerm(Number(payload.id));
    return { deleted };
  }

  public async exportGlossaryJson(): Promise<Record<string, unknown>> {
    if (!this.ctx.glossaryRepo) return { json: '[]' };
    const json = await this.ctx.glossaryRepo.exportTermsJson();
    return { json, filename: `smart_ai_desk_glossary_${new Date().toISOString().slice(0, 10)}.json` };
  }

  public async importGlossaryJson(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.glossaryRepo) throw new OrchestratorError('E-006', 'Glossary repo unavailable');
    const summary = await this.ctx.glossaryRepo.importTermsJson(String(payload.json ?? ''));
    return { summary };
  }

  public async listSrsDue(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.srsRepo) return { cards: [], all_cards: [] };
    const docId = parseOptionalDocId(payload.document_id);
    const [cards, stats] = await Promise.all([
      this.ctx.srsRepo.listDueCards(new Date(), docId),
      this.ctx.srsRepo.getStats(new Date()),
    ]);
    return { cards, stats };
  }

  public async getSrsStats(): Promise<Record<string, unknown>> {
    if (!this.ctx.srsRepo) {
      return { stats: { total: 0, due_today: 0, learning: 0, mastered: 0 } };
    }
    const stats = await this.ctx.srsRepo.getStats(new Date());
    return { stats };
  }

  public async reviewSrsCard(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.srsRepo) throw new OrchestratorError('E-006', 'SRS repo unavailable');
    const cardId = Number(payload.card_id);
    const rating = String(payload.rating ?? 'good') as SrsRating;
    const card = await this.ctx.srsRepo.submitReview(cardId, rating);
    const stats = await this.ctx.srsRepo.getStats(new Date());
    return { card, stats };
  }

  public async recordQuizMiss(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.srsRepo) return { card_id: null };
    const quizItem = payload.quiz_item as QuizItem | undefined;
    if (!quizItem || !quizItem.question) return { card_id: null };
    const cardId = await this.ctx.srsRepo.recordMissedQuiz(
      quizItem,
      parseOptionalDocId(payload.document_id),
    );
    const stats = await this.ctx.srsRepo.getStats(new Date());
    return { card_id: cardId, stats };
  }

  public async deleteSrsCard(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.ctx.srsRepo) return { deleted: false };
    const deleted = await this.ctx.srsRepo.deleteCard(Number(payload.card_id));
    return { deleted };
  }

  // ---------------------------------------------------------------------------
  // Internal Helpers (Study Source, Model Resolution, Retry, Logging)
  // ---------------------------------------------------------------------------

  private async resolveStudyMeta(
    payload: Record<string, unknown>,
  ): Promise<{ docId: number | null; title: string; rawText: string }> {
    const docId = parseOptionalDocId(payload.document_id);
    if (docId !== null) {
      const doc = await this.ctx.documentRepo.getDocument(docId);
      if (!doc) throw new OrchestratorError('E-007', 'Document not found');
      return { docId, title: doc.title, rawText: '' };
    }
    return {
      docId: null,
      title: 'ئىشلەتكۈچى تېكىستى',
      rawText: String(payload.text ?? '').trim(),
    };
  }

  private async resolveModelName(): Promise<string> {
    const saved = (await this.ctx.chatRepo.getSetting('gemini_model'))?.trim();
    return saved || DEFAULT_GEMINI_MODEL;
  }

  private async runLoggedPipeline(
    taskType: string,
    jobId: string,
    fn: () => Promise<Record<string, unknown>>,
  ): Promise<Record<string, unknown>> {
    const startedAt = performance.now();
    try {
      const result = await fn();
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      this.ctx.logger.debug('orchestrator', `Pipeline ${taskType} succeeded`, {
        jobId,
        taskType,
        latencyMs,
      });
      return result;
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
      if (err instanceof OrchestratorError) {
        this.ctx.logger.warn('orchestrator', `Pipeline ${taskType} failed (${err.errorCode}): ${err.detail}`, {
          jobId,
          taskType,
          latencyMs,
          errorCode: err.errorCode,
        });
        throw err;
      }
      if (err instanceof DatabaseOperationError) {
        this.ctx.logger.error('db', `Pipeline ${taskType} DB error: ${err.message}`, {
          jobId,
          taskType,
          latencyMs,
          errorCode: 'E-006',
        });
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.ctx.logger.error('orchestrator', `Pipeline ${taskType} unexpected error: ${message}`, {
        jobId,
        taskType,
        latencyMs,
        errorCode: 'E-005',
      });
      throw err;
    }
  }
}
