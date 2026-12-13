/**
 * SMART AI DESK — IndexedDB Local-First Persistence Layer (Dexie.js)
 * Ported from SQLiteRepository (SDD.md Section 3) with versioned migrations
 * and Web Crypto AES-GCM encryption at rest for sensitive local settings.
 */

import Dexie, { type Table } from 'dexie';
import type {
  ChunkItem,
  ConversationItem,
  DocumentItem,
  ErrorCode,
  GlossaryTermItem,
  JobRunItem,
  MessageItem,
  NoteItem,
  SettingEntry,
  SrsCardItem,
  StructuredLogEntry,
  StudySessionItem,
} from '../../types/smartDesk';

export const DB_NAME = 'SmartAIDeskDB';
export const SENSITIVE_SETTING_KEYS: ReadonlySet<string> = new Set(['gemini_api_key']);
const ENC_V2_PREFIX = 'enc:v2:';

/**
 * Standard database error mapped to SPEC.md error code E-006.
 */
export class DatabaseOperationError extends Error {
  public readonly error_code: ErrorCode = 'E-006';

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'DatabaseOperationError';
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

export function utcNowIso(): string {
  return new Date().toISOString();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Local encryption at rest for sensitive settings (e.g. user-provided Gemini API key).
 * Uses Web Crypto API (PBKDF2-SHA256 + AES-256-GCM) with zero external dependencies.
 */
export class LocalSettingCipher {
  private readonly namespaceSeed: string;
  private cachedKey: CryptoKey | null = null;

  constructor(namespaceSeed = DB_NAME) {
    this.namespaceSeed = namespaceSeed;
  }

  private async getCryptoKey(): Promise<CryptoKey | null> {
    if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
      return null;
    }
    if (this.cachedKey) {
      return this.cachedKey;
    }
    const originPart =
      typeof globalThis.location !== 'undefined' && globalThis.location.origin
        ? globalThis.location.origin
        : 'smart-ai-desk-local';
    const seedBytes = new TextEncoder().encode(
      `UyghurAI|SmartAIDesk|${this.namespaceSeed}|${originPart}`,
    );
    const saltBytes = new TextEncoder().encode('UyghurAI-SmartAIDesk-LocalCipher-v2');
    const baseKey = await globalThis.crypto.subtle.importKey(
      'raw',
      seedBytes,
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    this.cachedKey = await globalThis.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: 100_000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    return this.cachedKey;
  }

  public async encrypt(plaintext: string): Promise<string> {
    if (!plaintext) {
      return '';
    }
    const key = await this.getCryptoKey();
    if (!key) {
      // Fallback for restricted non-WebCrypto test environments
      return `${ENC_V2_PREFIX}plain:${bytesToBase64(new TextEncoder().encode(plaintext))}`;
    }
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded,
    );
    const cipherBytes = new Uint8Array(cipherBuf);
    const combined = new Uint8Array(iv.length + cipherBytes.length);
    combined.set(iv, 0);
    combined.set(cipherBytes, iv.length);
    return `${ENC_V2_PREFIX}${bytesToBase64(combined)}`;
  }

  public async decrypt(stored: string): Promise<string> {
    if (!stored) {
      return '';
    }
    if (!stored.startsWith(ENC_V2_PREFIX)) {
      return stored;
    }
    const payloadStr = stored.slice(ENC_V2_PREFIX.length);
    if (payloadStr.startsWith('plain:')) {
      return new TextDecoder().decode(base64ToBytes(payloadStr.slice('plain:'.length)));
    }
    const key = await this.getCryptoKey();
    if (!key) {
      throw new Error('Web Crypto unavailable to decrypt local setting');
    }
    const combined = base64ToBytes(payloadStr);
    if (combined.length < 13) {
      throw new Error('Invalid encrypted setting payload');
    }
    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    );
    return new TextDecoder().decode(plainBuf);
  }
}

/**
 * Versioned Dexie IndexedDB database for SMART AI DESK.
 */
export class SmartDeskDatabase extends Dexie {
  public documents!: Table<DocumentItem, number>;
  public chunks!: Table<ChunkItem, number>;
  public conversations!: Table<ConversationItem, number>;
  public messages!: Table<MessageItem, number>;
  public notes!: Table<NoteItem, number>;
  public study_sessions!: Table<StudySessionItem, number>;
  public settings!: Table<SettingEntry, string>;
  public job_runs!: Table<JobRunItem, string>;
  public logs!: Table<StructuredLogEntry, number>;
  public glossary!: Table<GlossaryTermItem, number>;
  public srsCards!: Table<SrsCardItem, number>;

  public readonly cipher: LocalSettingCipher;

  constructor(databaseName = DB_NAME) {
    super(databaseName);
    this.cipher = new LocalSettingCipher(databaseName);

    // Schema v1: Core 7 tables mirrored from SDD.md Section 3
    this.version(1).stores({
      documents: '++id, title, file_type, &file_hash, added_at',
      chunks: '++id, document_id, [document_id+chunk_index], page_start, page_end',
      conversations: '++id, title, created_at, updated_at',
      messages: '++id, conversation_id, role, created_at',
      notes: '++id, document_id, title, created_at',
      settings: '&key',
      job_runs: '&job_id, task_type, document_id, status, created_at',
    });

    // Schema v2: Add dedicated study_sessions & local structured logs tables
    this.version(2)
      .stores({
        documents: '++id, title, file_type, &file_hash, added_at',
        chunks: '++id, document_id, [document_id+chunk_index], page_start, page_end',
        conversations: '++id, title, created_at, updated_at',
        messages: '++id, conversation_id, role, created_at',
        notes: '++id, document_id, title, created_at',
        study_sessions: '++id, document_id, kind, created_at',
        settings: '&key, updated_at',
        job_runs: '&job_id, task_type, document_id, status, created_at',
        logs: '++id, level, category, job_id, timestamp',
      })
      .upgrade(async (tx) => {
        const now = utcNowIso();
        await tx
          .table('settings')
          .toCollection()
          .modify((entry: Partial<SettingEntry>) => {
            if (!entry.updated_at) {
              entry.updated_at = now;
            }
          });
      });

    // Schema v3 (Release V2.5): Add Custom Uyghur Glossary & Spaced Repetition (SRS) tables
    this.version(3).stores({
      documents: '++id, title, file_type, &file_hash, added_at',
      chunks: '++id, document_id, [document_id+chunk_index], page_start, page_end',
      conversations: '++id, title, created_at, updated_at',
      messages: '++id, conversation_id, role, created_at',
      notes: '++id, document_id, title, created_at',
      study_sessions: '++id, document_id, kind, created_at',
      settings: '&key, updated_at',
      job_runs: '&job_id, task_type, document_id, status, created_at',
      logs: '++id, level, category, job_id, timestamp',
      glossary: '++id, &source_term, target_term, category, enabled, updated_at',
      srsCards: '++id, document_id, source_type, next_review_at, repetitions, created_at',
    });
  }
}

export function createDatabase(databaseName?: string): SmartDeskDatabase {
  return new SmartDeskDatabase(databaseName);
}

export const db = new SmartDeskDatabase(DB_NAME);
