/**
 * SMART AI DESK — Document, Chunk, Note, StudySession & Snapshot Repository
 * 100% Local-First IndexedDB operations via Dexie.js with atomic cascade semantics.
 */

import type {
  AgentQualityReport,
  BackupSnapshot,
  ChunkItem,
  ConversationItem,
  DashboardStats,
  DocumentItem,
  FlashcardItem,
  ImportSnapshotSummary,
  KeyTakeawayItem,
  MessageItem,
  NewChunkInput,
  NewDocumentInput,
  NoteItem,
  QuizItem,
  SourceReference,
  StudySessionItem,
  StudySessionKind,
} from '../../types/smartDesk';
import {
  DatabaseOperationError,
  SENSITIVE_SETTING_KEYS,
  SmartDeskDatabase,
  db as defaultDb,
  utcNowIso,
} from './database';

export class DocumentRepository {
  private readonly db: SmartDeskDatabase;

  constructor(database: SmartDeskDatabase = defaultDb) {
    this.db = database;
  }

  private wrapError(operation: string, err: unknown): never {
    const detail = err instanceof Error ? err.message : String(err);
    throw new DatabaseOperationError(`${operation} failed: ${detail}`, err);
  }

  // ---------------------------------------------------------------------------
  // Documents & Chunks
  // ---------------------------------------------------------------------------

  public async createDocument(input: NewDocumentInput): Promise<number> {
    try {
      const record: Omit<DocumentItem, 'id'> = {
        title: input.title.trim() || 'ھۆججەت',
        file_path: input.file_path,
        file_type: input.file_type.toLowerCase(),
        page_count: Math.max(0, Math.trunc(input.page_count)),
        file_hash: input.file_hash,
        file_size: input.file_size,
        added_at: input.added_at ?? utcNowIso(),
      };
      const id = await this.db.documents.add(record as DocumentItem);
      return Number(id);
    } catch (err) {
      this.wrapError('createDocument', err);
    }
  }

  public async getDocument(docId: number): Promise<DocumentItem | null> {
    try {
      const found = await this.db.documents.get(docId);
      return found ?? null;
    } catch (err) {
      this.wrapError('getDocument', err);
    }
  }

  public async getDocumentByHash(fileHash: string): Promise<DocumentItem | null> {
    try {
      if (!fileHash) return null;
      const found = await this.db.documents.where('file_hash').equals(fileHash).first();
      return found ?? null;
    } catch (err) {
      this.wrapError('getDocumentByHash', err);
    }
  }

  public async listDocuments(searchQuery = ''): Promise<DocumentItem[]> {
    try {
      const trimmed = searchQuery.trim().toLowerCase();
      const [allDocs, allChunks] = await Promise.all([
        this.db.documents.toArray(),
        this.db.chunks.toArray(),
      ]);

      const chunkCounts = new Map<number, number>();
      for (const chunk of allChunks) {
        chunkCounts.set(chunk.document_id, (chunkCounts.get(chunk.document_id) ?? 0) + 1);
      }

      const filtered = trimmed
        ? allDocs.filter(
            (doc) =>
              doc.title.toLowerCase().includes(trimmed) ||
              doc.file_type.toLowerCase().includes(trimmed),
          )
        : allDocs;

      return filtered
        .map((doc) => ({
          ...doc,
          chunk_count: chunkCounts.get(doc.id) ?? 0,
        }))
        .sort((a, b) => {
          const cmp = b.added_at.localeCompare(a.added_at);
          return cmp !== 0 ? cmp : b.id - a.id;
        });
    } catch (err) {
      this.wrapError('listDocuments', err);
    }
  }

  /**
   * Atomically deletes a document, cascades delete to its chunks,
   * and sets document_id = null on associated notes, study_sessions, and job_runs.
   */
  public async deleteDocument(docId: number): Promise<boolean> {
    try {
      let existed = false;
      await this.db.transaction(
        'rw',
        [
          this.db.documents,
          this.db.chunks,
          this.db.notes,
          this.db.study_sessions,
          this.db.job_runs,
        ],
        async () => {
          const existing = await this.db.documents.get(docId);
          if (!existing) {
            existed = false;
            return;
          }
          existed = true;
          await this.db.chunks.where('document_id').equals(docId).delete();
          await this.db.notes
            .where('document_id')
            .equals(docId)
            .modify({ document_id: null });
          await this.db.study_sessions
            .where('document_id')
            .equals(docId)
            .modify({ document_id: null });
          await this.db.job_runs
            .where('document_id')
            .equals(docId)
            .modify({ document_id: null });
          await this.db.documents.delete(docId);
        },
      );
      return existed;
    } catch (err) {
      this.wrapError('deleteDocument', err);
    }
  }

  public async addChunks(documentId: number, chunks: NewChunkInput[]): Promise<number> {
    if (chunks.length === 0) return 0;
    try {
      const rows = chunks.map((chunk) => ({
        document_id: documentId,
        chunk_index: Math.trunc(chunk.chunk_index),
        page_start: Math.trunc(chunk.page_start),
        page_end: Math.trunc(chunk.page_end),
        content: chunk.content,
      }));
      await this.db.chunks.bulkAdd(rows as ChunkItem[]);
      return rows.length;
    } catch (err) {
      this.wrapError('addChunks', err);
    }
  }

  public async getChunks(documentId: number): Promise<ChunkItem[]> {
    try {
      const items = await this.db.chunks.where('document_id').equals(documentId).toArray();
      return items.sort((a, b) => a.chunk_index - b.chunk_index);
    } catch (err) {
      this.wrapError('getChunks', err);
    }
  }

  public async getAllChunks(): Promise<ChunkItem[]> {
    try {
      return await this.db.chunks.toArray();
    } catch (err) {
      this.wrapError('getAllChunks', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Notes
  // ---------------------------------------------------------------------------

  public async createNote(
    title: string,
    content: string,
    documentId: number | null = null,
  ): Promise<number> {
    try {
      const record: Omit<NoteItem, 'id'> = {
        document_id: documentId,
        title: title.trim() || 'خاتىرە',
        content,
        created_at: utcNowIso(),
      };
      const id = await this.db.notes.add(record as NoteItem);
      return Number(id);
    } catch (err) {
      this.wrapError('createNote', err);
    }
  }

  public async listNotes(documentId: number | null = null): Promise<NoteItem[]> {
    try {
      const [notes, docs] = await Promise.all([
        documentId !== null
          ? this.db.notes.where('document_id').equals(documentId).toArray()
          : this.db.notes.toArray(),
        this.db.documents.toArray(),
      ]);

      const docTitleMap = new Map<number, string>();
      for (const doc of docs) {
        docTitleMap.set(doc.id, doc.title);
      }

      return notes
        .map((note) => ({
          ...note,
          document_title:
            note.document_id !== null ? (docTitleMap.get(note.document_id) ?? null) : null,
        }))
        .sort((a, b) => {
          const cmp = b.created_at.localeCompare(a.created_at);
          return cmp !== 0 ? cmp : b.id - a.id;
        });
    } catch (err) {
      this.wrapError('listNotes', err);
    }
  }

  public async deleteNote(noteId: number): Promise<boolean> {
    try {
      const existing = await this.db.notes.get(noteId);
      if (!existing) return false;
      await this.db.notes.delete(noteId);
      return true;
    } catch (err) {
      this.wrapError('deleteNote', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Study Sessions
  // ---------------------------------------------------------------------------

  public async createStudySession(params: {
    kind: StudySessionKind;
    title: string;
    targetLang: string;
    outputText: string;
    documentId?: number | null;
    quizItems?: QuizItem[];
    flashcards?: FlashcardItem[];
    keyPoints?: KeyTakeawayItem[];
    sourceReferences?: SourceReference[];
    qualityReport?: AgentQualityReport | null;
  }): Promise<number> {
    try {
      const record: Omit<StudySessionItem, 'id'> = {
        document_id: params.documentId ?? null,
        kind: params.kind,
        title: params.title.trim() || 'ئۆگىنىش خاتىرىسى',
        target_lang: params.targetLang,
        output_text: params.outputText,
        quiz_items: params.quizItems,
        flashcards: params.flashcards,
        key_points: params.keyPoints,
        source_references: params.sourceReferences,
        quality_report: params.qualityReport ?? null,
        created_at: utcNowIso(),
      };
      const id = await this.db.study_sessions.add(record as StudySessionItem);
      return Number(id);
    } catch (err) {
      this.wrapError('createStudySession', err);
    }
  }

  public async listStudySessions(documentId: number | null = null): Promise<StudySessionItem[]> {
    try {
      const [sessions, docs] = await Promise.all([
        documentId !== null
          ? this.db.study_sessions.where('document_id').equals(documentId).toArray()
          : this.db.study_sessions.toArray(),
        this.db.documents.toArray(),
      ]);
      const docTitleMap = new Map<number, string>();
      for (const doc of docs) {
        docTitleMap.set(doc.id, doc.title);
      }

      return sessions
        .map((session) => ({
          ...session,
          document_title:
            session.document_id !== null
              ? (docTitleMap.get(session.document_id) ?? null)
              : null,
        }))
        .sort((a, b) => {
          const cmp = b.created_at.localeCompare(a.created_at);
          return cmp !== 0 ? cmp : b.id - a.id;
        });
    } catch (err) {
      this.wrapError('listStudySessions', err);
    }
  }

  public async deleteStudySession(sessionId: number): Promise<boolean> {
    try {
      const existing = await this.db.study_sessions.get(sessionId);
      if (!existing) return false;
      await this.db.study_sessions.delete(sessionId);
      return true;
    } catch (err) {
      this.wrapError('deleteStudySession', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Dashboard Stats & Data Sovereignty (Export / Import / Wipe)
  // ---------------------------------------------------------------------------

  public async getDashboardStats(): Promise<DashboardStats> {
    try {
      const [documents, chunks, conversations, notes, study_sessions, job_runs] =
        await Promise.all([
          this.db.documents.count(),
          this.db.chunks.count(),
          this.db.conversations.count(),
          this.db.notes.count(),
          this.db.study_sessions.count(),
          this.db.job_runs.count(),
        ]);
      return { documents, chunks, conversations, notes, study_sessions, job_runs };
    } catch (err) {
      this.wrapError('getDashboardStats', err);
    }
  }

  /**
   * Exports all user data in open JSON format, strictly excluding sensitive keys (e.g. API key).
   */
  public async exportSnapshot(): Promise<BackupSnapshot> {
    try {
      const [documents, chunks, conversations, messages, notes, studySessions, settingsRows] =
        await Promise.all([
          this.db.documents.orderBy('id').toArray(),
          this.db.chunks.orderBy('id').toArray(),
          this.db.conversations.orderBy('id').toArray(),
          this.db.messages.orderBy('id').toArray(),
          this.db.notes.orderBy('id').toArray(),
          this.db.study_sessions.orderBy('id').toArray(),
          this.db.settings.toArray(),
        ]);

      const safeSettings: Record<string, string> = {};
      for (const row of settingsRows) {
        if (!SENSITIVE_SETTING_KEYS.has(row.key)) {
          safeSettings[row.key] = row.value;
        }
      }

      return {
        schema_version: 2,
        app: 'SMART AI DESK',
        organization: 'UyghurAI',
        exported_at: utcNowIso(),
        documents,
        chunks,
        conversations,
        messages,
        notes,
        study_sessions: studySessions,
        settings: safeSettings,
      };
    } catch (err) {
      this.wrapError('exportSnapshot', err);
    }
  }

  /**
   * Restores data from a JSON backup snapshot with SHA-256 deduplication and FK ID remapping.
   */
  public async importSnapshot(snapshot: Partial<BackupSnapshot>): Promise<ImportSnapshotSummary> {
    let importedDocs = 0;
    let importedConvs = 0;
    let importedNotes = 0;
    let importedSessions = 0;

    try {
      await this.db.transaction(
        'rw',
        [
          this.db.documents,
          this.db.chunks,
          this.db.conversations,
          this.db.messages,
          this.db.notes,
          this.db.study_sessions,
          this.db.settings,
        ],
        async () => {
          const docIdMap = new Map<number, number>();

          for (const doc of snapshot.documents ?? []) {
            const oldId = Number(doc.id);
            const fileHash = doc.file_hash ?? '';
            const existing = fileHash
              ? await this.db.documents.where('file_hash').equals(fileHash).first()
              : undefined;

            if (existing) {
              docIdMap.set(oldId, existing.id);
              continue;
            }

            const newId = Number(
              await this.db.documents.add({
                title: doc.title,
                file_path: doc.file_path,
                file_type: doc.file_type,
                page_count: Number(doc.page_count ?? 0),
                file_hash: fileHash || `imported-${Date.now()}-${oldId}-${Math.random().toString(36).slice(2, 8)}`,
                file_size: doc.file_size,
                added_at: doc.added_at || utcNowIso(),
              } as DocumentItem),
            );
            docIdMap.set(oldId, newId);
            importedDocs += 1;
          }

          for (const chunk of snapshot.chunks ?? []) {
            const targetDocId = docIdMap.get(Number(chunk.document_id));
            if (targetDocId === undefined) continue;

            const existingChunk = await this.db.chunks
              .where('[document_id+chunk_index]')
              .equals([targetDocId, Number(chunk.chunk_index)])
              .first();

            if (!existingChunk) {
              await this.db.chunks.add({
                document_id: targetDocId,
                chunk_index: Number(chunk.chunk_index),
                page_start: Number(chunk.page_start),
                page_end: Number(chunk.page_end),
                content: chunk.content,
              } as ChunkItem);
            }
          }

          const convIdMap = new Map<number, number>();
          for (const conv of snapshot.conversations ?? []) {
            const oldCid = Number(conv.id);
            const now = utcNowIso();
            const newCid = Number(
              await this.db.conversations.add({
                title: conv.title || 'يېڭى سۆھبەت',
                created_at: conv.created_at || now,
                updated_at: conv.updated_at || now,
              } as ConversationItem),
            );
            convIdMap.set(oldCid, newCid);
            importedConvs += 1;
          }

          for (const msg of snapshot.messages ?? []) {
            const targetCid = convIdMap.get(Number(msg.conversation_id));
            if (targetCid === undefined) continue;
            await this.db.messages.add({
              conversation_id: targetCid,
              role: msg.role === 'user' ? 'user' : 'assistant',
              content: msg.content,
              source_json: msg.source_json ?? null,
              created_at: msg.created_at || utcNowIso(),
            } as MessageItem);
          }

          for (const note of snapshot.notes ?? []) {
            const mappedDocId =
              note.document_id !== null && note.document_id !== undefined
                ? (docIdMap.get(Number(note.document_id)) ?? null)
                : null;
            await this.db.notes.add({
              document_id: mappedDocId,
              title: note.title || 'خاتىرە',
              content: note.content,
              created_at: note.created_at || utcNowIso(),
            } as NoteItem);
            importedNotes += 1;
          }

          for (const session of snapshot.study_sessions ?? []) {
            const mappedDocId =
              session.document_id !== null && session.document_id !== undefined
                ? (docIdMap.get(Number(session.document_id)) ?? null)
                : null;
            await this.db.study_sessions.add({
              document_id: mappedDocId,
              kind: session.kind,
              title: session.title,
              target_lang: session.target_lang,
              output_text: session.output_text,
              quiz_items: session.quiz_items,
              flashcards: session.flashcards,
              key_points: session.key_points,
              source_references: session.source_references,
              quality_report: session.quality_report ?? null,
              created_at: session.created_at || utcNowIso(),
            } as StudySessionItem);
            importedSessions += 1;
          }

          const now = utcNowIso();
          for (const [key, value] of Object.entries(snapshot.settings ?? {})) {
            if (!SENSITIVE_SETTING_KEYS.has(key)) {
              await this.db.settings.put({ key, value: String(value), updated_at: now });
            }
          }
        },
      );

      return {
        documents: importedDocs,
        conversations: importedConvs,
        notes: importedNotes,
        study_sessions: importedSessions,
      };
    } catch (err) {
      this.wrapError('importSnapshot', err);
    }
  }

  /**
   * Cleanly wipes all local data across every IndexedDB store (Data Sovereignty / Reset).
   */
  public async wipeAllData(): Promise<void> {
    try {
      await this.db.transaction(
        'rw',
        [
          this.db.messages,
          this.db.conversations,
          this.db.notes,
          this.db.study_sessions,
          this.db.chunks,
          this.db.job_runs,
          this.db.documents,
          this.db.settings,
          this.db.logs,
          this.db.glossary,
          this.db.srsCards,
        ],
        async () => {
          await Promise.all([
            this.db.messages.clear(),
            this.db.conversations.clear(),
            this.db.notes.clear(),
            this.db.study_sessions.clear(),
            this.db.chunks.clear(),
            this.db.job_runs.clear(),
            this.db.documents.clear(),
            this.db.settings.clear(),
            this.db.logs.clear(),
            this.db.glossary.clear(),
            this.db.srsCards.clear(),
          ]);
        },
      );
    } catch (err) {
      this.wrapError('wipeAllData', err);
    }
  }
}

export const documentRepo = new DocumentRepository(defaultDb);
