/**
 * SMART AI DESK — Conversations, Messages, Settings & JobRuns Repository
 * 100% Local-First IndexedDB persistence via Dexie.js with encrypted secret storage.
 */

import type {
  ConversationItem,
  JobRunItem,
  JobState,
  MessageItem,
} from '../../types/smartDesk';
import {
  DatabaseOperationError,
  SENSITIVE_SETTING_KEYS,
  SmartDeskDatabase,
  db as defaultDb,
  utcNowIso,
} from './database';

export class ChatRepository {
  private readonly db: SmartDeskDatabase;

  constructor(database: SmartDeskDatabase = defaultDb) {
    this.db = database;
  }

  private wrapError(operation: string, err: unknown): never {
    const detail = err instanceof Error ? err.message : String(err);
    throw new DatabaseOperationError(`${operation} failed: ${detail}`, err);
  }

  // ---------------------------------------------------------------------------
  // Conversations & Messages
  // ---------------------------------------------------------------------------

  public async createConversation(title: string): Promise<number> {
    try {
      const now = utcNowIso();
      const id = await this.db.conversations.add({
        title: title.trim() || 'يېڭى سۆھبەت',
        created_at: now,
        updated_at: now,
      } as ConversationItem);
      return Number(id);
    } catch (err) {
      this.wrapError('createConversation', err);
    }
  }

  public async getConversation(conversationId: number): Promise<ConversationItem | null> {
    try {
      const found = await this.db.conversations.get(conversationId);
      return found ?? null;
    } catch (err) {
      this.wrapError('getConversation', err);
    }
  }

  public async listConversations(): Promise<ConversationItem[]> {
    try {
      const all = await this.db.conversations.toArray();
      return all.sort((a, b) => {
        const cmp = b.updated_at.localeCompare(a.updated_at);
        return cmp !== 0 ? cmp : b.id - a.id;
      });
    } catch (err) {
      this.wrapError('listConversations', err);
    }
  }

  public async updateConversationTitle(conversationId: number, title: string): Promise<boolean> {
    try {
      const count = await this.db.conversations.update(conversationId, {
        title: title.trim() || 'يېڭى سۆھبەت',
        updated_at: utcNowIso(),
      });
      return count > 0;
    } catch (err) {
      this.wrapError('updateConversationTitle', err);
    }
  }

  /**
   * Atomically deletes a conversation and cascades delete to all its messages.
   */
  public async deleteConversation(conversationId: number): Promise<boolean> {
    try {
      let existed = false;
      await this.db.transaction('rw', [this.db.conversations, this.db.messages], async () => {
        const existing = await this.db.conversations.get(conversationId);
        if (!existing) {
          existed = false;
          return;
        }
        existed = true;
        await this.db.messages.where('conversation_id').equals(conversationId).delete();
        await this.db.conversations.delete(conversationId);
      });
      return existed;
    } catch (err) {
      this.wrapError('deleteConversation', err);
    }
  }

  public async addMessage(
    conversationId: number,
    role: 'user' | 'assistant',
    content: string,
    sourceJson: string | null = null,
  ): Promise<number> {
    try {
      const now = utcNowIso();
      let newId = 0;
      await this.db.transaction('rw', [this.db.conversations, this.db.messages], async () => {
        newId = Number(
          await this.db.messages.add({
            conversation_id: conversationId,
            role,
            content,
            source_json: sourceJson,
            created_at: now,
          } as MessageItem),
        );
        await this.db.conversations.update(conversationId, { updated_at: now });
      });
      return newId;
    } catch (err) {
      this.wrapError('addMessage', err);
    }
  }

  public async getMessages(conversationId: number): Promise<MessageItem[]> {
    try {
      const rows = await this.db.messages
        .where('conversation_id')
        .equals(conversationId)
        .toArray();
      return rows.sort((a, b) => a.id - b.id);
    } catch (err) {
      this.wrapError('getMessages', err);
    }
  }

  public async getRecentMessages(conversationId: number, limit = 10): Promise<MessageItem[]> {
    const all = await this.getMessages(conversationId);
    return limit > 0 ? all.slice(-limit) : all;
  }

  // ---------------------------------------------------------------------------
  // Job Runs (Orchestrator Audit Trail)
  // ---------------------------------------------------------------------------

  public async createJobRun(params: {
    jobId: string;
    taskType: string;
    documentId?: number | null;
    inputSummary?: string | null;
  }): Promise<void> {
    try {
      const record: JobRunItem = {
        job_id: params.jobId,
        task_type: params.taskType,
        document_id: params.documentId ?? null,
        status: 'QUEUED',
        error_code: null,
        duration_ms: 0,
        input_summary: params.inputSummary ?? null,
        output_summary: null,
        created_at: utcNowIso(),
        finished_at: null,
      };
      await this.db.job_runs.put(record);
    } catch (err) {
      this.wrapError('createJobRun', err);
    }
  }

  public async updateJobRun(
    jobId: string,
    patch: {
      status: JobState;
      errorCode?: string | null;
      durationMs?: number | null;
      outputSummary?: string | null;
      finished?: boolean;
    },
  ): Promise<void> {
    try {
      const existing = await this.db.job_runs.get(jobId);
      if (!existing) return;

      const updated: JobRunItem = {
        ...existing,
        status: patch.status,
        error_code: patch.errorCode !== undefined ? patch.errorCode : existing.error_code,
        duration_ms:
          patch.durationMs !== undefined && patch.durationMs !== null
            ? Math.trunc(patch.durationMs)
            : existing.duration_ms,
        output_summary:
          patch.outputSummary !== undefined ? patch.outputSummary : existing.output_summary,
        finished_at: patch.finished ? utcNowIso() : existing.finished_at,
      };
      await this.db.job_runs.put(updated);
    } catch (err) {
      this.wrapError('updateJobRun', err);
    }
  }

  public async getJobRun(jobId: string): Promise<JobRunItem | null> {
    try {
      const found = await this.db.job_runs.get(jobId);
      return found ?? null;
    } catch (err) {
      this.wrapError('getJobRun', err);
    }
  }

  public async listJobRuns(limit = 50): Promise<JobRunItem[]> {
    try {
      const rows = await this.db.job_runs.toArray();
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.slice(0, Math.max(1, Math.trunc(limit)));
    } catch (err) {
      this.wrapError('listJobRuns', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Local Settings (Encrypted at rest for sensitive keys)
  // ---------------------------------------------------------------------------

  public async setSetting(key: string, value: string): Promise<void> {
    try {
      const storedValue =
        SENSITIVE_SETTING_KEYS.has(key) && value
          ? await this.db.cipher.encrypt(value)
          : value;
      await this.db.settings.put({
        key,
        value: storedValue,
        updated_at: utcNowIso(),
      });
    } catch (err) {
      this.wrapError('setSetting', err);
    }
  }

  public async getSetting(key: string, fallback: string | null = null): Promise<string | null> {
    try {
      const row = await this.db.settings.get(key);
      if (!row) return fallback;
      if (SENSITIVE_SETTING_KEYS.has(key) && row.value) {
        try {
          return await this.db.cipher.decrypt(row.value);
        } catch {
          return fallback;
        }
      }
      return row.value;
    } catch (err) {
      this.wrapError('getSetting', err);
    }
  }

  public async getAllSettings(maskSecrets = true): Promise<Record<string, string>> {
    try {
      const rows = await this.db.settings.toArray();
      const result: Record<string, string> = {};
      for (const row of rows) {
        if (SENSITIVE_SETTING_KEYS.has(row.key)) {
          if (!row.value) {
            result[row.key] = '';
          } else if (maskSecrets) {
            result[row.key] = '********';
          } else {
            try {
              result[row.key] = await this.db.cipher.decrypt(row.value);
            } catch {
              result[row.key] = '';
            }
          }
        } else {
          result[row.key] = row.value;
        }
      }
      return result;
    } catch (err) {
      this.wrapError('getAllSettings', err);
    }
  }

  public async deleteSetting(key: string): Promise<void> {
    try {
      await this.db.settings.delete(key);
    } catch (err) {
      this.wrapError('deleteSetting', err);
    }
  }
}

export const chatRepo = new ChatRepository(defaultDb);
