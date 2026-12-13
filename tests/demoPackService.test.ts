import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatRepository } from '../src/core/db/chatRepo';
import { SmartDeskDatabase } from '../src/core/db/database';
import { DocumentRepository } from '../src/core/db/documentRepo';
import { GlossaryRepository } from '../src/core/db/glossaryRepo';
import { SrsRepository } from '../src/core/db/srsRepo';
import {
  DEMO_ARTICLE_TITLE,
  DEMO_INITIALIZED_KEY,
  DemoPackService,
} from '../src/core/services/demoPackService';
import { SearchService } from '../src/core/services/searchService';
import { SrsService } from '../src/core/services/srsService';

describe('Built-in Offline Uyghur Demo Pack (DemoPackService)', () => {
  let db: SmartDeskDatabase;
  let documentRepo: DocumentRepository;
  let chatRepo: ChatRepository;
  let glossaryRepo: GlossaryRepository;
  let srsRepo: SrsRepository;
  let searchService: SearchService;
  let demoPack: DemoPackService;

  beforeEach(() => {
    const uniqueName = `SmartDeskDemoPack_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db = new SmartDeskDatabase(uniqueName);
    documentRepo = new DocumentRepository(db);
    chatRepo = new ChatRepository(db);
    glossaryRepo = new GlossaryRepository(db);
    srsRepo = new SrsRepository(db, new SrsService());
    searchService = new SearchService();
    demoPack = new DemoPackService({
      documentRepo,
      chatRepo,
      glossaryRepo,
      srsRepo,
    });
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('seeds article, chunks, mind map, 3 due SRS flashcards, and 3 glossary pairs idempotently on first launch', async () => {
    const now = new Date('2026-06-15T10:00:00.000Z');
    const first = await demoPack.seedIfFirstLaunch(now);

    expect(first.seeded).toBe(true);
    expect(first.alreadyInitialized).toBe(false);
    expect(first.documentId).not.toBeNull();
    expect(first.chunkCount).toBeGreaterThanOrEqual(2);
    expect(first.flashcardCount).toBe(3);
    expect(first.glossaryCount).toBe(3);

    // 1. Article is stored, chunked, and immediately searchable via SearchService
    const docs = await documentRepo.listDocuments('');
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toBe(DEMO_ARTICLE_TITLE);

    const chunks = await documentRepo.getChunks(docs[0].id);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    const hits = searchService.search(chunks, 'غەملەك لوغەت قوغدىغۇچى', 3, true);
    expect(hits.length).toBeGreaterThan(0);

    // 2. Pre-generated Mind Map JSON tree has valid document/chunk references and persists offline
    expect(first.mindMap).not.toBeNull();
    expect(first.mindMap?.root.children.length).toBe(3);
    expect(first.mindMap?.source_references[0]?.document_id).toBe(docs[0].id);
    expect(first.mindMap?.source_references[0]?.chunk_id).toBe(chunks[0].id);
    const savedMindMap = await demoPack.getSavedDemoMindMap();
    expect(savedMindMap?.root.label).toBe(DEMO_ARTICLE_TITLE);

    // 3. Three SRS Flashcards are scheduled as due today
    const dueCards = await srsRepo.listDueCards(now);
    expect(dueCards).toHaveLength(3);

    // 4. Three starter Glossary pairs exist
    const terms = await glossaryRepo.listTerms(true);
    const pairs = new Map(terms.map((t) => [t.source_term, t.target_term]));
    expect(pairs.get('Cache')).toBe('غەملەك');
    expect(pairs.get('Framework')).toBe('رامكا');
    expect(pairs.get('Prompt')).toBe('بۇيرۇق');

    // 5. Second call is strictly idempotent (no duplicate docs, cards, or glossary terms)
    const second = await demoPack.seedIfFirstLaunch(now);
    expect(second.seeded).toBe(false);
    expect(second.alreadyInitialized).toBe(true);
    expect(await documentRepo.listDocuments('')).toHaveLength(1);
    expect(await srsRepo.listDueCards(now)).toHaveLength(3);
    expect(await glossaryRepo.listTerms(false)).toHaveLength(3);
  });

  it('skips auto-seeding if user already has documents in IndexedDB', async () => {
    await documentRepo.createDocument({
      title: 'ئىشلەتكۈچى ھۆججىتى',
      file_path: 'user/doc.txt',
      file_type: 'txt',
      page_count: 1,
      file_hash: 'user-hash-001',
    });

    const result = await demoPack.seedIfFirstLaunch();
    expect(result.seeded).toBe(false);
    expect(result.alreadyInitialized).toBe(true);
    expect(await chatRepo.getSetting(DEMO_INITIALIZED_KEY)).toBe('true');
    expect(await documentRepo.listDocuments('')).toHaveLength(1);
  });

  it('supports clearDemoPack (without auto-reseeding) and reloadDemoPack cleanly', async () => {
    const now = new Date('2026-06-16T08:00:00.000Z');
    await demoPack.seedIfFirstLaunch(now);

    const cleared = await demoPack.clearDemoPack();
    expect(cleared.removedDocument).toBe(true);
    expect(cleared.removedCards).toBe(3);
    expect(cleared.removedGlossary).toBe(3);
    expect(await documentRepo.listDocuments('')).toHaveLength(0);
    expect(await srsRepo.listAllCards()).toHaveLength(0);
    expect(await glossaryRepo.listTerms(false)).toHaveLength(0);
    expect(await demoPack.getSavedDemoMindMap()).toBeNull();

    // Subsequent first-launch check must NOT re-seed after user cleared demo
    const afterClear = await demoPack.seedIfFirstLaunch(now);
    expect(afterClear.seeded).toBe(false);
    expect(await documentRepo.listDocuments('')).toHaveLength(0);

    // Explicit Reload Demo restores all 4 demo artifacts cleanly
    const reloaded = await demoPack.reloadDemoPack(now);
    expect(reloaded.seeded).toBe(true);
    expect(await documentRepo.listDocuments('')).toHaveLength(1);
    expect(await srsRepo.listDueCards(now)).toHaveLength(3);
    expect(await glossaryRepo.listTerms(false)).toHaveLength(3);
    expect(await demoPack.getSavedDemoMindMap()).not.toBeNull();
  });
});
