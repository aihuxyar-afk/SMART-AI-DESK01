/**
 * SMART AI DESK — Cross-Device Local Backup Service (.smartdesk.json)
 * Exports and imports the entire IndexedDB workspace (documents, chunks, chats,
 * notes, study sessions, and non-sensitive settings) with schema validation,
 * integrity checksums, and strict API-key redaction by default.
 */

import type {
  BackupSnapshot,
  ImportSnapshotSummary,
} from '../../types/smartDesk';
import { ChatRepository, chatRepo as defaultChatRepo } from '../db/chatRepo';
import { SENSITIVE_SETTING_KEYS } from '../db/database';
import { DocumentRepository, documentRepo as defaultDocRepo } from '../db/documentRepo';
import { OrchestratorError } from '../orchestrator/contracts';
import { ExportService, exportService as defaultExportService } from './exportService';
import { LocalLogger, logger as defaultLogger } from './logger';

export const BACKUP_FORMAT_ID = 'smartdesk-v3' as const;
export const BACKUP_SCHEMA_VERSION = 3;
export const BACKUP_FILE_EXTENSION = '.smartdesk.json';

export interface BackupExportOptions {
  /** Strictly false by default; raw API keys are NEVER exported unless explicitly confirmed. */
  includeSensitiveKeys?: boolean;
}

export interface BackupImportOptions {
  /** Strictly false by default; sensitive settings inside backups are ignored unless explicitly confirmed. */
  allowSensitiveImport?: boolean;
}

export interface SmartDeskBackupBundle {
  filename: string;
  json: string;
  snapshot: BackupSnapshot;
  byteSize: number;
}

export interface BackupValidationResult {
  valid: boolean;
  snapshot: BackupSnapshot;
  schemaVersion: number;
  warnings: string[];
}

export interface BackupImportResult {
  summary: ImportSnapshotSummary;
  schemaVersion: number;
  warnings: string[];
}

/**
 * Deterministic 64-bit hex checksum over canonical backup payload (works 100% offline
 * across Web, Tauri .exe, Electron, Android Capacitor WebView, and Node Vitest).
 */
export function computeBackupChecksum(snapshot: Omit<BackupSnapshot, 'checksum'>): string {
  const canonical = JSON.stringify({
    schema_version: snapshot.schema_version,
    app: snapshot.app,
    documents: snapshot.documents,
    chunks: snapshot.chunks,
    conversations: snapshot.conversations,
    messages: snapshot.messages,
    notes: snapshot.notes,
    study_sessions: snapshot.study_sessions ?? [],
    settings: snapshot.settings,
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i += 1) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv64-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export class BackupService {
  private readonly documentRepo: DocumentRepository;
  private readonly chatRepo: ChatRepository;
  private readonly exportService: ExportService;
  private readonly logger: LocalLogger;

  constructor(deps?: {
    documentRepo?: DocumentRepository;
    chatRepo?: ChatRepository;
    exportService?: ExportService;
    logger?: LocalLogger;
  }) {
    this.documentRepo = deps?.documentRepo ?? defaultDocRepo;
    this.chatRepo = deps?.chatRepo ?? defaultChatRepo;
    this.exportService = deps?.exportService ?? defaultExportService;
    this.logger = deps?.logger ?? defaultLogger;
  }

  /**
   * Exports the entire local IndexedDB workspace as a validated `.smartdesk.json` bundle.
   * Never exports sensitive API keys unless `options.includeSensitiveKeys === true`.
   */
  public async exportWorkspace(
    options: BackupExportOptions = {},
  ): Promise<SmartDeskBackupBundle> {
    const includeSensitive = options.includeSensitiveKeys === true;
    const baseSnapshot = await this.documentRepo.exportSnapshot();

    const settings: Record<string, string> = {};
    for (const [key, value] of Object.entries(baseSnapshot.settings)) {
      if (!SENSITIVE_SETTING_KEYS.has(key)) {
        settings[key] = value;
      }
    }

    if (includeSensitive) {
      for (const sensitiveKey of SENSITIVE_SETTING_KEYS) {
        const decrypted = await this.chatRepo.getSetting(sensitiveKey);
        if (decrypted) {
          settings[sensitiveKey] = decrypted;
        }
      }
    }

    const studySessions = baseSnapshot.study_sessions ?? [];
    const unsigned: Omit<BackupSnapshot, 'checksum'> = {
      format: BACKUP_FORMAT_ID,
      schema_version: BACKUP_SCHEMA_VERSION,
      app: 'SMART AI DESK',
      organization: 'UyghurAI',
      exported_at: baseSnapshot.exported_at,
      includes_sensitive_keys: includeSensitive,
      counts: {
        documents: baseSnapshot.documents.length,
        chunks: baseSnapshot.chunks.length,
        conversations: baseSnapshot.conversations.length,
        messages: baseSnapshot.messages.length,
        notes: baseSnapshot.notes.length,
        study_sessions: studySessions.length,
      },
      documents: baseSnapshot.documents,
      chunks: baseSnapshot.chunks,
      conversations: baseSnapshot.conversations,
      messages: baseSnapshot.messages,
      notes: baseSnapshot.notes,
      study_sessions: studySessions,
      settings,
    };

    const snapshot: BackupSnapshot = {
      ...unsigned,
      checksum: computeBackupChecksum(unsigned),
    };

    const json = JSON.stringify(snapshot, null, 2);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `smart_ai_desk_${dateStamp}${BACKUP_FILE_EXTENSION}`;
    const byteSize = new TextEncoder().encode(json).byteLength;

    this.logger.info('db', `Workspace backup exported (${filename})`, {
      meta: {
        documents: snapshot.documents.length,
        chunks: snapshot.chunks.length,
        studySessions: studySessions.length,
        includeSensitive,
      },
    });

    return { filename, json, snapshot, byteSize };
  }

  /**
   * Validates raw JSON text (or parsed object) against the `.smartdesk.json` schema
   * and verifies integrity checksums when present.
   */
  public validateAndParse(
    rawInput: string | Partial<BackupSnapshot>,
    options: BackupImportOptions = {},
  ): BackupValidationResult {
    let parsed: unknown;
    if (typeof rawInput === 'string') {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        throw new OrchestratorError(
          'E-001',
          'Empty backup file',
          'زاپاس ھۆججەت بوش، ئىناۋەتلىك .smartdesk.json ھۆججىتىنى تاللاڭ.',
        );
      }
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        throw new OrchestratorError(
          'E-001',
          `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`,
          'بۇ ھۆججەت ئىناۋەتلىك JSON / .smartdesk.json زاپاس ھۆججىتى ئەمەس.',
        );
      }
    } else {
      parsed = rawInput;
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new OrchestratorError(
        'E-001',
        'Backup root must be a JSON object',
        'زاپاس ھۆججەت قۇرۇلمىسى خاتا.',
      );
    }

    const rec = parsed as Record<string, unknown>;
    if (rec.app !== undefined && rec.app !== 'SMART AI DESK') {
      throw new OrchestratorError(
        'E-001',
        `Unsupported backup app identifier: ${String(rec.app)}`,
        'بۇ ھۆججەت SMART AI DESK نىڭ زاپاس ھۆججىتى ئەمەس.',
      );
    }

    const schemaVersion = Number(rec.schema_version ?? 2);
    if (!Number.isFinite(schemaVersion) || schemaVersion < 1 || schemaVersion > BACKUP_SCHEMA_VERSION) {
      throw new OrchestratorError(
        'E-001',
        `Unsupported schema_version: ${String(rec.schema_version)}`,
        `بۇ زاپاس ھۆججەت نەشرى (${String(rec.schema_version)}) قوللىنىلمايدۇ.`,
      );
    }

    if (!Array.isArray(rec.documents)) {
      throw new OrchestratorError(
        'E-001',
        'Missing required documents array',
        'بۇ ھۆججەتتە ھۆججەتلەر تىزىملىكى (documents) يوق.',
      );
    }

    const warnings: string[] = [];
    const optionalArrays = ['chunks', 'conversations', 'messages', 'notes', 'study_sessions'] as const;
    for (const field of optionalArrays) {
      if (rec[field] !== undefined && !Array.isArray(rec[field])) {
        throw new OrchestratorError(
          'E-001',
          `Invalid field "${field}": expected array`,
          `زاپاس ھۆججەتتىكى "${field}" بۆلىكىنىڭ فورماتى خاتا.`,
        );
      }
    }

    // Validate minimum document record shape
    for (const doc of rec.documents as unknown[]) {
      if (
        typeof doc !== 'object' ||
        doc === null ||
        typeof (doc as Record<string, unknown>).title !== 'string'
      ) {
        throw new OrchestratorError(
          'E-001',
          'Malformed document record inside backup',
          'زاپاس ھۆججەتتىكى ھۆججەت ئۇچۇرى بۇزۇلغان.',
        );
      }
    }

    const rawSettings =
      typeof rec.settings === 'object' && rec.settings !== null && !Array.isArray(rec.settings)
        ? (rec.settings as Record<string, unknown>)
        : {};

    // Verify integrity checksum BEFORE stripping settings if present
    if (typeof rec.checksum === 'string' && rec.checksum.length > 0) {
      const candidateWithoutChecksum: Omit<BackupSnapshot, 'checksum'> = {
        format: rec.format === BACKUP_FORMAT_ID ? BACKUP_FORMAT_ID : undefined,
        schema_version: schemaVersion,
        app: 'SMART AI DESK',
        organization: 'UyghurAI',
        exported_at: typeof rec.exported_at === 'string' ? rec.exported_at : '',
        documents: rec.documents as BackupSnapshot['documents'],
        chunks: (rec.chunks as BackupSnapshot['chunks']) ?? [],
        conversations: (rec.conversations as BackupSnapshot['conversations']) ?? [],
        messages: (rec.messages as BackupSnapshot['messages']) ?? [],
        notes: (rec.notes as BackupSnapshot['notes']) ?? [],
        study_sessions: (rec.study_sessions as BackupSnapshot['study_sessions']) ?? [],
        settings: Object.fromEntries(
          Object.entries(rawSettings).map(([k, v]) => [k, String(v ?? '')]),
        ),
      };
      const expected = computeBackupChecksum(candidateWithoutChecksum);
      if (rec.checksum !== expected) {
        throw new OrchestratorError(
          'E-001',
          `Backup checksum mismatch (expected ${expected}, got ${rec.checksum})`,
          'زاپاس ھۆججەتنىڭ تولۇقلۇق تەكشۈرۈش كودى (checksum) ماس كەلمىدى؛ ھۆججەت بۇزۇلغان بولۇشى مۇمكىن.',
        );
      }
    } else if (schemaVersion < BACKUP_SCHEMA_VERSION) {
      warnings.push('كونا نەشرىدىكى زاپاس ھۆججەت ماسلاشتۇرۇلۇپ ئېچىلدى.');
    }

    const sanitizedSettings: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawSettings)) {
      if (SENSITIVE_SETTING_KEYS.has(key)) {
        if (options.allowSensitiveImport === true) {
          sanitizedSettings[key] = String(value ?? '');
        } else {
          warnings.push('بىخەتەرلىك ئۈچۈن زاپاس ھۆججەتتىكى مەخپىي API ئاچقۇچى ئاتلاپ ئۆتۈلدى.');
        }
      } else {
        sanitizedSettings[key] = String(value ?? '');
      }
    }

    const snapshot: BackupSnapshot = {
      format: BACKUP_FORMAT_ID,
      schema_version: schemaVersion,
      app: 'SMART AI DESK',
      organization: 'UyghurAI',
      exported_at: typeof rec.exported_at === 'string' ? rec.exported_at : new Date().toISOString(),
      includes_sensitive_keys: options.allowSensitiveImport === true && rec.includes_sensitive_keys === true,
      documents: rec.documents as BackupSnapshot['documents'],
      chunks: (rec.chunks as BackupSnapshot['chunks']) ?? [],
      conversations: (rec.conversations as BackupSnapshot['conversations']) ?? [],
      messages: (rec.messages as BackupSnapshot['messages']) ?? [],
      notes: (rec.notes as BackupSnapshot['notes']) ?? [],
      study_sessions: (rec.study_sessions as BackupSnapshot['study_sessions']) ?? [],
      settings: sanitizedSettings,
    };

    return { valid: true, snapshot, schemaVersion, warnings };
  }

  /**
   * Validates and atomically imports a `.smartdesk.json` backup into IndexedDB.
   */
  public async importWorkspace(
    rawInput: string | Partial<BackupSnapshot>,
    options: BackupImportOptions = {},
  ): Promise<BackupImportResult> {
    const validated = this.validateAndParse(rawInput, options);
    const summary = await this.documentRepo.importSnapshot(validated.snapshot);

    // If caller explicitly confirmed importing sensitive keys, store them encrypted via ChatRepository
    if (options.allowSensitiveImport === true) {
      for (const key of SENSITIVE_SETTING_KEYS) {
        const val = validated.snapshot.settings[key];
        if (val) {
          await this.chatRepo.setSetting(key, val);
        }
      }
    }

    this.logger.info('db', 'Workspace backup imported cleanly', {
      meta: {
        documents: summary.documents,
        conversations: summary.conversations,
        notes: summary.notes,
        studySessions: summary.study_sessions,
        schemaVersion: validated.schemaVersion,
      },
    });

    return {
      summary,
      schemaVersion: validated.schemaVersion,
      warnings: validated.warnings,
    };
  }

  public downloadBackup(bundle: SmartDeskBackupBundle): void {
    this.exportService.downloadFile(
      bundle.filename,
      bundle.json,
      'application/json;charset=utf-8',
    );
  }
}

export const backupService = new BackupService();
