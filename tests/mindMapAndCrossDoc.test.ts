import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SmartDeskDatabase } from '../src/core/db/database';
import { DocumentRepository } from '../src/core/db/documentRepo';
import { GlossaryRepository } from '../src/core/db/glossaryRepo';
import { InjectionGuard } from '../src/core/orchestrator/guards';
import { AIService } from '../src/core/services/aiService';
import {
  CrossDocService,
  parseComparisonMatrixResponse,
} from '../src/core/services/crossDocService';
import { LocalLogger } from '../src/core/services/logger';
import {
  MAX_MINDMAP_DEPTH,
  MAX_MINDMAP_NODES,
  MindMapService,
  parseMindMapTree,
} from '../src/core/services/mindMapService';
import { SearchService } from '../src/core/services/searchService';

describe('MindMapService & CrossDocService (V2.5 Pro Engines)', () => {
  let db: SmartDeskDatabase;
  let docRepo: DocumentRepository;
  let glossaryRepo: GlossaryRepository;
  let logger: LocalLogger;
  let injectionGuard: InjectionGuard;
  let searchService: SearchService;

  beforeEach(() => {
    const uniqueName = `SmartDeskPro_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db = new SmartDeskDatabase(uniqueName);
    docRepo = new DocumentRepository(db);
    glossaryRepo = new GlossaryRepository(db);
    logger = new LocalLogger(db, false);
    injectionGuard = new InjectionGuard(logger);
    searchService = new SearchService();
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('parseMindMapTree validates strict JSON trees, clamps max depth & nodes, and falls back cleanly on bullet text', () => {
    // 1. Valid fenced JSON tree with out-of-range source_index clamped away
    const validRaw = '```json\n' + JSON.stringify({
      label: 'سۈنئىي ئەقىل',
      summary: 'ئاساسىي قۇرۇلما',
      children: [
        { label: 'ماشىنا ئۆگىنىشى', source_index: 1, children: [{ label: 'نېرۋا تورى', children: [] }] },
        { label: 'تىل مودېللىرى', source_index: 99, children: [] },
      ],
    }) + '\n```';

    const parsed = parseMindMapTree(validRaw, 'زاپاس ماۋزۇ', 2);
    expect(parsed.parsedFromJson).toBe(true);
    expect(parsed.root.label).toBe('سۈنئىي ئەقىل');
    expect(parsed.root.children).toHaveLength(2);
    expect(parsed.root.children[0].source_index).toBe(1);
    expect(parsed.root.children[1].source_index).toBeUndefined();
    expect(parsed.nodeCount).toBe(4);
    expect(parsed.maxDepth).toBe(3);

    // 2. Deeply nested & huge tree clamped strictly to MAX_MINDMAP_DEPTH and MAX_MINDMAP_NODES
    const deepTree = {
      label: 'Root',
      children: Array.from({ length: 80 }, (_, idx) => ({
        label: `Branch ${idx + 1}`,
        children: [
          {
            label: 'L3',
            children: [
              {
                label: 'L4',
                children: [{ label: 'L5 should be pruned', children: [] }],
              },
            ],
          },
        ],
      })),
    };
    const clamped = parseMindMapTree(JSON.stringify(deepTree), 'Root', 0);
    expect(clamped.nodeCount).toBeLessThanOrEqual(MAX_MINDMAP_NODES);
    expect(clamped.maxDepth).toBeLessThanOrEqual(MAX_MINDMAP_DEPTH);

    // 3. Plain bullet text fallback never crashes
    const fallback = parseMindMapTree('- بىرىنچى نۇقتا\n- ئىككىنچى نۇقتا', 'تېما', 0);
    expect(fallback.parsedFromJson).toBe(false);
    expect(fallback.root.children).toHaveLength(2);
  });

  it('MindMapService retries when LLM outputs non-JSON first and passes once valid tree JSON is returned', async () => {
    let calls = 0;
    const aiService = new AIService({
      logger,
      transport: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            text: 'بۇ پەقەت ئاددىي تېكىست، JSON ئەمەس.',
            model: 'gemini-2.5-flash',
            tokensIn: 30,
            tokensOut: 15,
            latencyMs: 5,
          };
        }
        return {
          text: JSON.stringify({
            label: 'يەرلىك بىلىم بوشلۇقى',
            children: [
              { label: 'مەخپىيەتلىك', children: [] },
              { label: 'تورسىز ئىزدەش', children: [] },
            ],
          }),
          model: 'gemini-2.5-flash',
          tokensIn: 40,
          tokensOut: 30,
          latencyMs: 6,
        };
      },
    });

    const service = new MindMapService({
      documentRepo: docRepo,
      glossaryRepo,
      aiService,
      injectionGuard,
      logger,
    });

    const result = await service.generateMindMap({
      jobId: 'job-mm-retry',
      topicOrText: 'يەرلىك بىلىم بوشلۇقى',
      lang: 'ئۇيغۇرچە',
    });

    expect(calls).toBe(2);
    expect(result.quality_report?.passed).toBe(true);
    expect(result.quality_report?.total_retries).toBe(1);
    expect(result.root.children).toHaveLength(2);
  });

  it('CrossDocService enforces 2–5 document bounds and produces a cited RTL Comparison Matrix', async () => {
    const doc1 = await docRepo.createDocument({
      title: 'پىلان 2025',
      file_path: 'plan2025.pdf',
      file_type: 'pdf',
      page_count: 1,
      file_hash: 'hash-cmp-1',
    });
    await docRepo.addChunks(doc1, [
      { chunk_index: 0, page_start: 1, page_end: 1, content: 'بارلىق ھۆججەتلەر يەرلىكتە ساقلىنىدۇ ۋە مەخپىيەتلىك بىرىنچى ئورۇندا.' },
    ]);

    const doc2 = await docRepo.createDocument({
      title: 'پىلان 2026',
      file_path: 'plan2026.pdf',
      file_type: 'pdf',
      page_count: 1,
      file_hash: 'hash-cmp-2',
    });
    await docRepo.addChunks(doc2, [
      { chunk_index: 0, page_start: 1, page_end: 1, content: 'بەزى زاپاسلار بۇلۇتقا يوللىنىدۇ، ئەمما مەخپىيەتلىك مۇھىم.' },
    ]);

    const aiService = new AIService({
      logger,
      transport: async () => ({
        text: JSON.stringify([
          {
            aspect: 'مەخپىيەتلىك پىرىنسىپى',
            category: 'consensus',
            summary: 'ھەر ئىككى پىلان مەخپىيەتلىكنى تەكىتلەيدۇ [مەنبە 1].',
            cells: [
              { document_id: doc1, document_title: 'پىلان 2025', stance: 'مەخپىيەتلىك بىرىنچى ئورۇندا', source_index: 1 },
              { document_id: doc2, document_title: 'پىلان 2026', stance: 'مەخپىيەتلىك مۇھىم', source_index: 2 },
            ],
          },
          {
            aspect: 'ساقلاش ئورنى',
            category: 'contradiction',
            summary: 'يەرلىك ساقلاش بىلەن بۇلۇتقا يوللاش ئارىسىدا زىددىيەت بار.',
            cells: [
              { document_id: doc1, document_title: 'پىلان 2025', stance: 'پەقەت يەرلىكتە ساقلىنىدۇ', source_index: 1 },
              { document_id: doc2, document_title: 'پىلان 2026', stance: 'بۇلۇتقا يوللىنىدۇ', source_index: 2 },
            ],
          },
        ]),
        model: 'gemini-2.5-flash',
        tokensIn: 80,
        tokensOut: 60,
        latencyMs: 12,
      }),
    });

    const service = new CrossDocService({
      documentRepo: docRepo,
      glossaryRepo,
      searchService,
      aiService,
      injectionGuard,
      logger,
    });

    // Rejects < 2 documents cleanly
    await expect(
      service.compareDocuments({ jobId: 'job-cmp-too-few', documentIds: [doc1] }),
    ).rejects.toMatchObject({ errorCode: 'E-001' });

    // Rejects > 5 documents cleanly
    await expect(
      service.compareDocuments({ jobId: 'job-cmp-too-many', documentIds: [1, 2, 3, 4, 5, 6] }),
    ).rejects.toMatchObject({ errorCode: 'E-001' });

    // Valid 2-doc comparison
    const result = await service.compareDocuments({
      jobId: 'job-cmp-ok',
      documentIds: [doc1, doc2],
      focusQuestion: 'ساقلاش ۋە مەخپىيەتلىك',
    });

    expect(result.quality_report?.passed).toBe(true);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].category).toBe('consensus');
    expect(result.rows[1].category).toBe('contradiction');
    expect(result.source_references).toHaveLength(2);
    expect(result.source_references[0].document_id).toBe(doc1);
    expect(typeof result.source_references[0].chunk_id).toBe('number');
    expect(result.source_references[1].document_id).toBe(doc2);

    // Pure parser guarantees every doc column exists even if LLM omitted one cell
    const partialRows = parseComparisonMatrixResponse(
      JSON.stringify([{ aspect: 'نۇقتا', category: 'پەرق', summary: 'پەرق بار', cells: [{ document_id: doc1, stance: 'مەيدان 1', source_index: 1 }] }]),
      result.documents,
      result.source_references,
    );
    expect(partialRows[0].category).toBe('difference');
    expect(partialRows[0].cells).toHaveLength(2);
  });
});
