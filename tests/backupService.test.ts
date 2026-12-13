import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatRepository } from '../src/core/db/chatRepo';
import { SmartDeskDatabase } from '../src/core/db/database';
import { DocumentRepository } from '../src/core/db/documentRepo';
import {
  BACKUP_FILE_EXTENSION,
  BACKUP_FORMAT_ID,
  BACKUP_SCHEMA_VERSION,
  BackupService,
  computeBackupChecksum,
} from '../src/core/services/backupService';
import { LocalLogger } from '../src/core/services/logger';

describe('BackupService (.smartdesk.json Cross-Device Local Backup)', () => {
  let db: SmartDeskDatabase;
  let docRepo: DocumentRepository;
  let chatRepo: ChatRepository;
  let logger: LocalLogger;
  let backupSvc: BackupService;

  beforeEach(() => {
    const uniqueName = `SmartDeskBackup_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db = new SmartDeskDatabase(uniqueName);
    docRepo = new DocumentRepository(db);
    chatRepo = new ChatRepository(db);
    logger = new LocalLogger(db, false);
    backupSvc = new BackupService({ documentRepo: docRepo, chatRepo, logger });
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  async function seedFullWorkspace(): Promise<void> {
    await chatRepo.setSetting('theme', 'dark');
    await chatRepo.setSetting('default_language', 'ئۇيغۇرچە');
    await chatRepo.setSetting('gemini_model', 'gemini-2.5-flash');
    await chatRepo.setSetting('gemini_api_key', 'AIzaSySecretBackupTestKey987654321');

    const docId = await docRepo.createDocument({
      title: 'ئۇيغۇر تارىخى دەرسلىكى',
      file_path: 'history.pdf',
      file_type: 'pdf',
      page_count: 3,
      file_hash: 'sha256-history-001',
      file_size: 4096,
    });
    await docRepo.addChunks(docId, [
      { chunk_index: 0, page_start: 1, page_end: 1, content: 'قۇتادغۇبىلىك 1069-يىلى يېزىلغان.' },
      { chunk_index: 1, page_start: 2, page_end: 3, content: 'دىۋانۇ لۇغەتىت تۈرك تىلشۇناسلىق ئەسىرى.' },
    ]);

    const convId = await chatRepo.createConversation('تارىخ سۆھبىتى');
    await chatRepo.addMessage(convId, 'user', 'قۇتادغۇبىلىك قاچان يېزىلغان؟');
    await chatRepo.addMessage(
      convId,
      'assistant',
      'قۇتادغۇبىلىك 1069-يىلى يېزىلغان [مەنبە 1].',
      JSON.stringify([
        {
          source_index: 1,
          document_id: docId,
          doc_title: 'ئۇيغۇر تارىخى دەرسلىكى',
          page_start: 1,
          page_end: 1,
        },
      ]),
    );

    await docRepo.createNote('مۇھىم خاتىرە', 'ئاساسىي مەزمۇنلار ساقلاندى.', docId);

    await docRepo.createStudySession({
      documentId: docId,
      kind: 'flashcards',
      title: 'تارىخ كارتىلىرى',
      targetLang: 'ئۇيغۇرچە',
      outputText: 'كارتا بولىقى',
      flashcards: [
        { front: 'قۇتادغۇبىلىك قاچان يېزىلغان؟', back: '1069-يىلى', source_index: 1 },
      ],
      keyPoints: [
        {
          topic: 'قۇتادغۇبىلىك',
          key_point: 'يۈسۈپ خاس ھاجىپنىڭ پەلسەپەۋى ئەسىرى',
          evidence: '1-بەت',
          source_index: 1,
        },
      ],
    });
  }

  it('exports a valid smartdesk-v3 .smartdesk.json bundle with checksum and excludes API keys by default', async () => {
    await seedFullWorkspace();

    const bundle = await backupSvc.exportWorkspace();

    expect(bundle.filename.endsWith(BACKUP_FILE_EXTENSION)).toBe(true);
    expect(bundle.byteSize).toBeGreaterThan(0);
    expect(bundle.snapshot.format).toBe(BACKUP_FORMAT_ID);
    expect(bundle.snapshot.schema_version).toBe(BACKUP_SCHEMA_VERSION);
    expect(bundle.snapshot.app).toBe('SMART AI DESK');
    expect(bundle.snapshot.includes_sensitive_keys).toBe(false);
    expect(bundle.snapshot.checksum).toMatch(/^fnv64-[0-9a-f]{16}$/);
    expect(bundle.snapshot.counts).toEqual({
      documents: 1,
      chunks: 2,
      conversations: 1,
      messages: 2,
      notes: 1,
      study_sessions: 1,
    });

    // Raw API key must NEVER appear in default export
    expect(bundle.snapshot.settings.gemini_api_key).toBeUndefined();
    expect(bundle.json).not.toContain('AIzaSySecretBackupTestKey987654321');
    expect(bundle.snapshot.settings.theme).toBe('dark');
  });

  it('exports raw sensitive keys ONLY when includeSensitiveKeys is explicitly confirmed', async () => {
    await seedFullWorkspace();

    const bundle = await backupSvc.exportWorkspace({ includeSensitiveKeys: true });

    expect(bundle.snapshot.includes_sensitive_keys).toBe(true);
    expect(bundle.snapshot.settings.gemini_api_key).toBe('AIzaSySecretBackupTestKey987654321');
  });

  it('round-trips full workspace (docs, chunks, chats, notes, study sessions, flashcards, key points) across wipe and import', async () => {
    await seedFullWorkspace();
    const bundle = await backupSvc.exportWorkspace();

    // Wipe database completely to simulate moving to a new Desktop (.exe) or Mobile (.apk) device
    await docRepo.wipeAllData();
    expect((await docRepo.getDashboardStats()).documents).toBe(0);

    const imported = await backupSvc.importWorkspace(bundle.json);
    expect(imported.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(imported.summary).toEqual({
      documents: 1,
      conversations: 1,
      notes: 1,
      study_sessions: 1,
    });

    const docs = await docRepo.listDocuments();
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toBe('ئۇيغۇر تارىخى دەرسلىكى');

    const chunks = await docRepo.getChunks(docs[0].id);
    expect(chunks).toHaveLength(2);
    expect(chunks[0].document_id).toBe(docs[0].id);

    const sessions = await docRepo.listStudySessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].flashcards).toHaveLength(1);
    expect(sessions[0].flashcards?.[0].back).toBe('1069-يىلى');
    expect(sessions[0].key_points).toHaveLength(1);
    expect(sessions[0].key_points?.[0].topic).toBe('قۇتادغۇبىلىك');

    const restoredTheme = await chatRepo.getSetting('theme');
    expect(restoredTheme).toBe('dark');
  });

  it('skips sensitive keys on import by default and imports them only when allowSensitiveImport is true', async () => {
    await seedFullWorkspace();
    const sensitiveBundle = await backupSvc.exportWorkspace({ includeSensitiveKeys: true });

    await docRepo.wipeAllData();

    // 1. Default import must skip sensitive key and emit warning
    const safeImport = await backupSvc.importWorkspace(sensitiveBundle.json);
    expect(safeImport.warnings.length).toBeGreaterThan(0);
    expect(await chatRepo.getSetting('gemini_api_key')).toBeNull();

    // 2. Opt-in import restores the key encrypted at rest
    await docRepo.wipeAllData();
    const optInImport = await backupSvc.importWorkspace(sensitiveBundle.json, {
      allowSensitiveImport: true,
    });
    expect(optInImport.warnings).toHaveLength(0);
    expect(await chatRepo.getSetting('gemini_api_key')).toBe('AIzaSySecretBackupTestKey987654321');
    const rawRow = await db.settings.get('gemini_api_key');
    expect(rawRow?.value).not.toBe('AIzaSySecretBackupTestKey987654321');
  });

  it('rejects empty input, invalid JSON, wrong app, unsupported schema, malformed docs, and tampered checksums with E-001', async () => {
    await seedFullWorkspace();
    const bundle = await backupSvc.exportWorkspace();

    expect(() => backupSvc.validateAndParse('   ')).toThrowError();
    expect(() => backupSvc.validateAndParse('{bad json')).toThrowError();
    expect(() => backupSvc.validateAndParse('[]')).toThrowError();
    expect(() =>
      backupSvc.validateAndParse(JSON.stringify({ app: 'OTHER APP', documents: [] })),
    ).toThrowError();
    expect(() =>
      backupSvc.validateAndParse(
        JSON.stringify({ app: 'SMART AI DESK', schema_version: 99, documents: [] }),
      ),
    ).toThrowError();
    expect(() =>
      backupSvc.validateAndParse(
        JSON.stringify({ app: 'SMART AI DESK', schema_version: 3 }),
      ),
    ).toThrowError();
    expect(() =>
      backupSvc.validateAndParse(
        JSON.stringify({
          app: 'SMART AI DESK',
          schema_version: 3,
          documents: [{ invalid: true }],
        }),
      ),
    ).toThrowError();

    // Tamper with a document title after checksum generation -> must fail checksum check
    const tampered = JSON.parse(bundle.json) as typeof bundle.snapshot;
    tampered.documents[0].title = 'ئۆزگەرتىلگەن ماۋزۇ';
    expect(() => backupSvc.validateAndParse(JSON.stringify(tampered))).toThrowError();

    // Deterministic checksum check: recomputing matches
    const { checksum: _old, ...unsigned } = tampered;
    expect(computeBackupChecksum(unsigned)).not.toBe(bundle.snapshot.checksum);
  });
});
