import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatRepository } from '../src/core/db/chatRepo';
import { LocalSettingCipher, SmartDeskDatabase } from '../src/core/db/database';
import { DocumentRepository } from '../src/core/db/documentRepo';
import { TaskOrchestrator } from '../src/core/orchestrator/taskOrchestrator';
import { AIService } from '../src/core/services/aiService';
import { LocalLogger } from '../src/core/services/logger';
import type { GroundedAnswer } from '../src/types/smartDesk';

describe('Dexie Repositories, LocalSettingCipher & TaskOrchestrator', () => {
  let db: SmartDeskDatabase;
  let docRepo: DocumentRepository;
  let chatRepo: ChatRepository;
  let logger: LocalLogger;

  beforeEach(() => {
    const uniqueName = `SmartDeskTest_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db = new SmartDeskDatabase(uniqueName);
    docRepo = new DocumentRepository(db);
    chatRepo = new ChatRepository(db);
    logger = new LocalLogger(db);
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('encrypts and decrypts sensitive settings at rest and masks them when requested', async () => {
    const cipher = new LocalSettingCipher('test-ns');
    const secret = 'AIzaSySecretUnitTestKey99999';
    const encrypted = await cipher.encrypt(secret);
    expect(encrypted).not.toContain(secret);
    expect(await cipher.decrypt(encrypted)).toBe(secret);

    await chatRepo.setSetting('gemini_api_key', secret);
    await chatRepo.setSetting('theme', 'dark');

    const rawRow = await db.settings.get('gemini_api_key');
    expect(rawRow?.value).not.toBe(secret);
    expect(await chatRepo.getSetting('gemini_api_key')).toBe(secret);

    const masked = await chatRepo.getAllSettings(true);
    expect(masked.gemini_api_key).toBe('********');
    expect(masked.theme).toBe('dark');
  });

  it('creates documents, cascades chunk deletion, and nullifies note references atomically', async () => {
    const docId = await docRepo.createDocument({
      title: 'ئۇيغۇر ئەدەبىياتى',
      file_path: 'lit.pdf',
      file_type: 'pdf',
      page_count: 2,
      file_hash: 'sha256-unique-1',
    });
    await docRepo.addChunks(docId, [
      { chunk_index: 0, page_start: 1, page_end: 1, content: 'بىرىنچى بەت مەزمۇنى' },
      { chunk_index: 1, page_start: 2, page_end: 2, content: 'ئىككىنچى بەت مەزمۇنى' },
    ]);
    await docRepo.createNote('مۇھىم خاتىرە', 'بۇ خاتىرە ساقلىنىپ قېلىشى كېرەك', docId);

    expect(await docRepo.getChunks(docId)).toHaveLength(2);
    expect(await docRepo.getDocumentByHash('sha256-unique-1')).not.toBeNull();

    const deleted = await docRepo.deleteDocument(docId);
    expect(deleted).toBe(true);
    expect(await docRepo.getDocument(docId)).toBeNull();
    expect(await docRepo.getChunks(docId)).toHaveLength(0);

    const remainingNotes = await docRepo.listNotes();
    expect(remainingNotes).toHaveLength(1);
    expect(remainingNotes[0].document_id).toBeNull();
  });

  it('exports JSON snapshots without sensitive API keys and restores cleanly with FK remapping', async () => {
    await chatRepo.setSetting('gemini_api_key', 'AIzaSyNeverExportThisKey123');
    await chatRepo.setSetting('theme', 'dark');

    const docId = await docRepo.createDocument({
      title: 'زاپاس سىناق ھۆججىتى',
      file_path: 'backup.txt',
      file_type: 'txt',
      page_count: 1,
      file_hash: 'hash-backup-1',
    });
    await docRepo.addChunks(docId, [
      { chunk_index: 0, page_start: 1, page_end: 1, content: 'زاپاس سىناق مەزمۇنى' },
    ]);
    const convId = await chatRepo.createConversation('سىناق سۆھبەت');
    await chatRepo.addMessage(convId, 'user', 'سالام');
    await chatRepo.addMessage(convId, 'assistant', 'ۋەئەلەيكۇم ئەسسالام');

    const snapshot = await docRepo.exportSnapshot();
    expect(snapshot.settings.gemini_api_key).toBeUndefined();
    expect(snapshot.settings.theme).toBe('dark');
    expect(snapshot.documents).toHaveLength(1);
    expect(snapshot.messages).toHaveLength(2);

    await docRepo.wipeAllData();
    expect((await docRepo.getDashboardStats()).documents).toBe(0);

    const summary = await docRepo.importSnapshot(snapshot);
    expect(summary.documents).toBe(1);
    expect(summary.conversations).toBe(1);

    const restoredDocs = await docRepo.listDocuments();
    expect(restoredDocs).toHaveLength(1);
    const restoredChunks = await docRepo.getChunks(restoredDocs[0].id);
    expect(restoredChunks).toHaveLength(1);
    expect(restoredChunks[0].document_id).toBe(restoredDocs[0].id);

    const restoredConvs = await chatRepo.listConversations();
    expect(restoredConvs).toHaveLength(1);
    const restoredMsgs = await chatRepo.getMessages(restoredConvs[0].id);
    expect(restoredMsgs).toHaveLength(2);
  });

  it('runs TaskOrchestrator end-to-end: sample import, offline search, and grounded citation verification', async () => {
    let mockAnswer = 'بۇ ھۆججەت مەخپىيەتلىكنى قوغداشنى تەكىتلەيدۇ (بەت 1).';
    const mockAi = new AIService({
      logger,
      transport: async () => ({
        text: mockAnswer,
        model: 'gemini-4-hydrogen',
        tokensIn: 40,
        tokensOut: 20,
        latencyMs: 12,
      }),
    });

    const orchestrator = new TaskOrchestrator({
      documentRepo: docRepo,
      chatRepo,
      aiService: mockAi,
      logger,
      maxRetries: 0,
    });

    // 1. Offline sample document import
    const importRes = await orchestrator.dispatch({ task_type: 'import_sample' });
    expect(importRes.event.state).toBe('DONE');
    const docId = Number(importRes.event.data?.document_id);
    expect(docId).toBeGreaterThan(0);

    // 2. Ask doc with empty question -> blocked by ValidationGuard with E-002
    const blockedRes = await orchestrator.dispatch({
      task_type: 'ask_doc',
      payload: { document_id: docId, question: '   ' },
    });
    expect(blockedRes.event.state).toBe('FAILED');
    expect(blockedRes.event.error_code).toBe('E-002');

    // 3. Run verified grounded Q&A directly via server-proxied AIService (no client key needed)
    const okRes = await orchestrator.dispatch({
      task_type: 'ask_doc',
      payload: { document_id: docId, question: 'مەخپىيەتلىك قانداق قوغدىلىدۇ؟' },
    });
    expect(okRes.event.state).toBe('DONE');
    const grounded = okRes.event.data?.grounded_answer as GroundedAnswer;
    expect(grounded.verified).toBe(true);
    expect(grounded.warning).toBeNull();

    // 4. Hallucinated page number -> CitationVerifier marks verified = false
    mockAnswer = 'بۇ جاۋاب 99-بەتتىن ئېلىندى (بەت 99).';
    const hallucinatedRes = await orchestrator.dispatch({
      task_type: 'ask_doc',
      payload: { document_id: docId, question: 'بەت نومۇرى نەچچە؟' },
    });
    expect(hallucinatedRes.event.state).toBe('DONE');
    const unverified = hallucinatedRes.event.data?.grounded_answer as GroundedAnswer;
    expect(unverified.verified).toBe(false);
    expect(unverified.warning).toBeTruthy();

    // Verify audit trail persisted in Dexie job_runs
    const runs = await chatRepo.listJobRuns(10);
    expect(runs.length).toBeGreaterThanOrEqual(3);
  });
});
