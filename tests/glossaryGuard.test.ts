import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AgentPipeline } from '../src/core/agents/agentPipeline';
import {
  evaluateGlossaryCompliance,
  formatGlossaryPromptBlock,
} from '../src/core/agents/rubrics';
import { SmartDeskDatabase } from '../src/core/db/database';
import { DocumentRepository } from '../src/core/db/documentRepo';
import { GlossaryRepository } from '../src/core/db/glossaryRepo';
import { CitationVerifier, InjectionGuard } from '../src/core/orchestrator/guards';
import { AIService } from '../src/core/services/aiService';
import { LocalLogger } from '../src/core/services/logger';
import { SearchService } from '../src/core/services/searchService';
import type { GlossaryTermItem } from '../src/types/smartDesk';

describe('Custom Uyghur Glossary Guard (Repository + Hybrid Verifier + AgentPipeline)', () => {
  let db: SmartDeskDatabase;
  let glossaryRepo: GlossaryRepository;
  let docRepo: DocumentRepository;
  let logger: LocalLogger;

  beforeEach(() => {
    const uniqueName = `SmartDeskGlossary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db = new SmartDeskDatabase(uniqueName);
    glossaryRepo = new GlossaryRepository(db);
    docRepo = new DocumentRepository(db);
    logger = new LocalLogger(db, false);
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('supports Dexie CRUD, case-insensitive upsert, search, and JSON import/export round-trip', async () => {
    const id1 = await glossaryRepo.upsertTerm({
      source_term: 'Cache',
      target_term: 'غەملەك',
      category: 'كومپيۇتېر',
      notes: 'تېز ساقلىغۇچ',
      enabled: true,
    });
    const id2 = await glossaryRepo.upsertTerm({
      source_term: 'Framework',
      target_term: 'رامكا',
      category: 'يۇمشاق دېتال',
      enabled: false,
    });

    // Case-insensitive upsert updates existing entry rather than duplicating
    const updatedId = await glossaryRepo.upsertTerm({
      source_term: 'cache',
      target_term: 'غەملەك',
      category: 'سىستېما',
      enabled: true,
    });
    expect(updatedId).toBe(id1);

    const enabledOnly = await glossaryRepo.listTerms(true);
    expect(enabledOnly).toHaveLength(1);
    expect(enabledOnly[0].target_term).toBe('غەملەك');

    const searchHits = await glossaryRepo.searchTerms('رامكا');
    expect(searchHits).toHaveLength(1);
    expect(searchHits[0].id).toBe(id2);

    // Export JSON and re-import into a wiped table
    const exportedJson = await glossaryRepo.exportTermsJson();
    expect(exportedJson).toContain('smartdesk-glossary-v1');
    await glossaryRepo.clearAll();
    expect(await glossaryRepo.listTerms(false)).toHaveLength(0);

    const summary = await glossaryRepo.importTermsJson(exportedJson);
    expect(summary.imported).toBe(2);
    expect(summary.updated).toBe(0);
    expect(await glossaryRepo.listTerms(false)).toHaveLength(2);
  });

  it('injects active glossary rules into prompts and flags violations deterministically in 0ms', () => {
    const terms: GlossaryTermItem[] = [
      {
        id: 1,
        source_term: 'Cache',
        target_term: 'غەملەك',
        enabled: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 2,
        source_term: 'Framework',
        target_term: 'رامكا',
        enabled: false,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    const promptBlock = formatGlossaryPromptBlock(terms, 'This Cache speeds up reads.');
    expect(promptBlock).toContain('Cache');
    expect(promptBlock).toContain('غەملەك');
    expect(promptBlock).not.toContain('رامكا'); // disabled term excluded

    // Violation when source mentions Cache but Uyghur output omits غەملەك
    const failCheck = evaluateGlossaryCompliance({
      candidateText: 'بۇ ۋاقىتلىق ساقلىغۇچ سۈرئەتنى تېزلىتىدۇ.',
      sourceContext: 'The local Cache speeds up document reads.',
      glossaryTerms: terms,
    });
    expect(failCheck.passed).toBe(false);
    expect(failCheck.violations).toHaveLength(1);
    expect(failCheck.violations[0].expected_target).toBe('غەملەك');

    // Passes when target Uyghur term (with suffix inflection) is used
    const passCheck = evaluateGlossaryCompliance({
      candidateText: 'يەرلىك غەملەكنىڭ سۈرئىتى ئىنتايىن يۇقىرى.',
      sourceContext: 'The local Cache speeds up document reads.',
      glossaryTerms: terms,
    });
    expect(passCheck.passed).toBe(true);
    expect(passCheck.violations).toHaveLength(0);
  });

  it('auto-revises through AgentPipeline when Stage 3 violates Glossary Guard and passes on retry', async () => {
    await glossaryRepo.upsertTerm({
      source_term: 'Cache',
      target_term: 'غەملەك',
      enabled: true,
    });

    const docId = await docRepo.createDocument({
      title: 'تېخنىكا قوللانمىسى',
      file_path: 'tech.txt',
      file_type: 'txt',
      page_count: 1,
      file_hash: 'hash-glossary-doc',
    });
    await docRepo.addChunks(docId, [
      {
        chunk_index: 0,
        page_start: 1,
        page_end: 1,
        content:
          'Local Cache تېز ئىزدەش ئۈچۈن ئىشلىتىلىدۇ؛ Cache stores search indexes for instant offline retrieval.',
      },
    ]);

    let attempts = 0;
    const seenSystems: string[] = [];
    const seenPrompts: string[] = [];

    const aiService = new AIService({
      logger,
      transport: async (req) => {
        attempts += 1;
        seenSystems.push(req.systemInstruction ?? '');
        seenPrompts.push(req.prompt);
        if (attempts === 1) {
          // Violates glossary: omits 'غەملەك'
          return {
            text: 'يەرلىك ۋاقىتلىق ساقلىغۇچ ئىزدەش ئىندېكسىنى تېز ساقلايدۇ [مەنبە 1].',
            model: 'gemini-2.5-flash',
            tokensIn: 45,
            tokensOut: 20,
            latencyMs: 8,
          };
        }
        // Revision obeys Glossary Guard
        return {
          text: 'يەرلىك غەملەك ئىزدەش ئىندېكسىنى تېز ساقلايدۇ [مەنبە 1].',
          model: 'gemini-2.5-flash',
          tokensIn: 55,
          tokensOut: 22,
          latencyMs: 9,
        };
      },
    });

    const pipeline = new AgentPipeline({
      documentRepo: docRepo,
      glossaryRepo,
      searchService: new SearchService(),
      aiService,
      injectionGuard: new InjectionGuard(logger),
      citationVerifier: new CitationVerifier(logger),
      logger,
      config: { enableLlmVerification: false, maxRetries: 2 },
    });

    const res = await pipeline.run({
      jobId: 'job-glossary-retry',
      mode: 'ask_doc',
      userInput: 'Cache نېمە ئۈچۈن ئىشلىتىلىدۇ؟',
      lang: 'ئۇيغۇرچە',
      model: 'gemini-2.5-flash',
      documentId: docId,
      documentTitle: 'تېخنىكا قوللانمىسى',
    });

    expect(attempts).toBe(2);
    expect(seenSystems[0]).toContain('غەملەك');
    expect(seenPrompts[1]).toContain('غەملەك');
    expect(res.degraded).toBe(false);
    expect(res.qualityReport.passed).toBe(true);
    expect(res.qualityReport.total_retries).toBe(1);
    expect(res.outputText).toContain('غەملەك');
  });
});
