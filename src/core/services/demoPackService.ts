/**
 * SMART AI DESK — Built-In First-Launch Uyghur Demo Pack Service
 * Seeds a realistic, 100% offline starter workspace on first launch (only when
 * the documents store is empty and `demoInitialized` is not yet `'true'`):
 *   1. One 5-paragraph Uyghur sample article on AI & modern knowledge management (chunked & indexed)
 *   2. One pre-generated Mind Map JSON tree attached to exact document & chunk references
 *   3. Three pre-built SRS Flashcards scheduled as due today
 *   4. Three starter Uyghur Glossary pairs (`Cache -> غەملەك`, `Framework -> رامكا`, `Prompt -> بۇيرۇق`)
 */

import type {
  ChunkItem,
  DemoPackSeedResult,
  FlashcardItem,
  MindMapTreeResult,
  NewGlossaryTermInput,
  ParsedPage,
  SourceReference,
} from '../../types/smartDesk';
import { ChatRepository, chatRepo as defaultChatRepo } from '../db/chatRepo';
import { DocumentRepository, documentRepo as defaultDocumentRepo } from '../db/documentRepo';
import { GlossaryRepository, glossaryRepo as defaultGlossaryRepo } from '../db/glossaryRepo';
import { SrsRepository, srsRepo as defaultSrsRepo } from '../db/srsRepo';
import { ChunkService } from './chunkService';

export const DEMO_INITIALIZED_KEY = 'demoInitialized';
export const DEMO_DOCUMENT_ID_KEY = 'demo_document_id';
export const DEMO_MINDMAP_JSON_KEY = 'demo_mindmap_json';
export const DEMO_FILE_HASH = 'smartdesk-uyghur-demo-pack-v1';

export const DEMO_ARTICLE_TITLE = 'سۈنئىي ئەقىل ۋە زامانىۋى بىلىم باشقۇرۇش';

const DEMO_PAGES: ReadonlyArray<ParsedPage> = [
  {
    page_number: 1,
    text:
      'زامانىۋى رەقەملىك دەۋردە شەخسىي بىلىم باشقۇرۇش پەقەت ھۆججەت ساقلاش بىلەنلا چەكلەنمەيدۇ؛ بەلكى ئۇچۇرنى تېز تېپىش، ' +
      'چوڭقۇر تەھلىل قىلىش ۋە ئۇزۇن مۇددەتلىك ئەستە ساقلاش جەريانىغا ئايلاندى. يەرلىك-ئالدى (Local-First) بىناكارلىقى ' +
      'بارلىق ھۆججەت، خاتىرە ۋە ئۆگىنىش بولاقلىرىنى بىۋاسىتە ئىشلەتكۈچىنىڭ ئۆز ئۈسكۈنىسىدىكى سانداندا ساقلايدۇ. بۇ ئۇسۇل ' +
      'تور ئۈزۈلگەن ئەھۋالدىمۇ خىزمەتنىڭ ئۈزۈلمەسلىكىگە ۋە شەخسىي مەخپىيەتلىكنىڭ تولۇق قوغدىلىشىغا كاپالەتلىك قىلىدۇ.\n\n' +
      'ھۆججەتلەرنى ئۈنۈملۈك بىر تەرەپ قىلىش ئۈچۈن مەزمۇن ئالدى بىلەن مۇقىم چوڭلۇقتىكى بۆلەكلەرگە (Chunks) ئايرىلىدۇ ۋە ' +
      'يەرلىك ئىزدەش ماتورىدا ئىندېكسلىنىدۇ. ئىشلەتكۈچى سوئال سورىغاندا، سىستېما ئالدى بىلەن ئەڭ ماس كېلىدىغان بۆلەكلەرنى ' +
      'تېپىپ چىقىدۇ، ئاندىن سۈنئىي ئەقىلگە پەقەت شۇ دەلىللەرگە تايىنىپ جاۋاب يېزىشنى بۇيرۇيدۇ. ھەر بىر جۈملە ئارقىسىدىكى ' +
      'مەنبە بەلگىسى بىۋاسىتە ئەسلى ھۆججەتنىڭ دەل شۇ بۆلىكىگە سەكرەپ، ئويدۇرما ئۇچۇر خەۋپىنى نۆلگە يېقىنلاشتۇرىدۇ.\n\n' +
      'كەسپىي تېخنىكىلىق ماتېرىياللارنى ئۇيغۇرچە ئوقۇش ۋە تەرجىمە قىلىشتا ئاتالغۇ بىردەكلىكى ئىنتايىن مۇھىم. مەسىلەن، ' +
      'يۇمشاق دېتال قۇرۇلۇشىدا Cache دېگەن سۆز ئىزچىل «غەملەك»، Framework بولسا «رامكا»، Prompt بولسا «بۇيرۇق» دەپ ' +
      'ئىپادىلىنىشى كېرەك. خاس ئۇيغۇرچە لوغەت قوغدىغۇچى (Glossary Guard) بۇ قائىدىلەرنى ھەر بىر بۇيرۇققا ئاپتوماتىك كىرگۈزۈپ، ' +
      'تەرجىمە ۋە خۇلاسىنىڭ ساپ ھەم ئۆلچەملىك چىقىشىنى تەكشۈرىدۇ.',
  },
  {
    page_number: 2,
    text:
      'مۇرەككەپ ماقالىلەرنى تېز چۈشىنىش ئۈچۈن قۇرۇلمىلىق ئەقلىي خەرىتە (Mind Map) ۋە كۆپ ھۆججەت سېلىشتۇرۇش ماترىتساسى ' +
      'ناھايىتى كۈچلۈك قورال ھېسابلىنىدۇ. ئەقلىي خەرىتە ئاساسىي ئۇقۇملارنى شاخچىلارغا ئايرىپ كۆرۈنۈشلۈك شەكىلدە نامايان ' +
      'قىلىدۇ؛ كۆپ ھۆججەت سېلىشتۇرۇش بولسا ئوخشىمىغان مەنبەلەردىكى ئورتاق قاراش، پەرق ۋە بىۋاسىتە زىددىيەتلەرنى بىر جەدۋەلدە ' +
      'ئېنىق كۆرسىتىپ بېرىدۇ.\n\n' +
      'ئاخىرىدا، ئۆگەنگەن بىلىمنى ئۇزۇن مۇددەت ئېسىدە تۇتۇش ئۈچۈن ئارىلىقلىق تەكرارلاش (Spaced Repetition / SM-2) سىستېمىسى ' +
      'ھەل قىلغۇچ رول ئوينايدۇ. ئوقۇش جەريانىدا ھاسىل بولغان ئەستە تۇتۇش كارتىلىرى ۋە سىناقتا خاتا جاۋاب بەرگەن سوئاللار ' +
      'ئاپتوماتىك ھالدا كۈندىلىك تەكرارلاش تىزىملىكىگە قوشۇلىدۇ. ھەر كۈنى بىر قانچە مىنۇت ۋاقىت ئاجرىتىپ تەكرارلاش ئارقىلىق ' +
      'قىسقا مۇددەتلىك ئوقۇش نەتىجىسىنى مۇستەھكەم كەسپىي ماھارەتكە ئايلاندۇرغىلى بولىدۇ.',
  },
];

export const DEMO_GLOSSARY_TERMS: ReadonlyArray<NewGlossaryTermInput> = [
  {
    source_term: 'Cache',
    target_term: 'غەملەك',
    category: 'تېخنىكا',
    notes: 'سانلىق مەلۇماتنى تېز زىيارەت قىلىش ئۈچۈن ۋاقىتلىق ساقلاش رايونى',
    enabled: true,
  },
  {
    source_term: 'Framework',
    target_term: 'رامكا',
    category: 'يۇمشاق دېتال',
    notes: 'ئەپ ۋە سىستېما قۇرۇشتا ئىشلىتىلىدىغان ئاساسىي قۇرۇلما',
    enabled: true,
  },
  {
    source_term: 'Prompt',
    target_term: 'بۇيرۇق',
    category: 'سۈنئىي ئەقىل',
    notes: 'سۈنئىي ئەقىل مودېلىغا بېرىلىدىغان يېتەكچى كۆرسەتمە',
    enabled: true,
  },
];

export const DEMO_FLASHCARDS: ReadonlyArray<FlashcardItem> = [
  {
    front: 'يەرلىك-ئالدى (Local-First) بىلىم باشقۇرۇشنىڭ ئاساسلىق ئەۋزەللىكى نېمە؟',
    back: 'بارلىق ھۆججەت، خاتىرە ۋە ئۆگىنىش سانلىق مەلۇماتلىرى ئۆز ئۈسكۈنىڭىزدە ساقلىنىپ، تور سىرتىدىمۇ تېز ئىشلەيدۇ ۋە مەخپىيەتلىكنى قوغدايدۇ.',
    tag: 'ئۈلگە · بىخەتەرلىك',
    source_index: 1,
  },
  {
    front: 'خاس ئۇيغۇرچە لوغەت قوغدىغۇچى (Glossary Guard) نېمە رول ئوينايدۇ؟',
    back: 'Cache (غەملەك)، Framework (رامكا) ۋە Prompt (بۇيرۇق) قاتارلىق ئاتالغۇلارنىڭ ئۇيغۇرچە ئىپادىلىنىشىنى ئىزچىل ۋە توغرا ساقلايدۇ.',
    tag: 'ئۈلگە · لوغەت',
    source_index: 2,
  },
  {
    front: 'ئارىلىقلىق تەكرارلاش (SM-2 Spaced Repetition) نېمە ئۈچۈن ئۈنۈملۈك؟',
    back: 'ئەستە تۇتۇش كارتىلىرى ۋە سىناقتا خاتا كەتكەن سوئاللارنى ئەڭ مۇۋاپىق ۋاقىتتا قايتا تەكرارلىتىپ، ئۇزۇن مۇددەتلىك خاتىرىنى مۇستەھكەملەيدۇ.',
    tag: 'ئۈلگە · ئۆگىنىش',
    source_index: 3,
  },
];

function buildDemoMindMap(
  documentId: number,
  chunks: ReadonlyArray<ChunkItem>,
  nowIso: string,
): MindMapTreeResult {
  const c1 = chunks[0];
  const c2 = chunks[1] ?? chunks[0];
  const c3 = chunks[chunks.length - 1] ?? chunks[0];

  const sourceReferences: SourceReference[] = [c1, c2, c3]
    .filter((chunk): chunk is ChunkItem => Boolean(chunk))
    .map((chunk, idx) => ({
      source_index: idx + 1,
      document_id: documentId,
      chunk_id: chunk.id,
      doc_title: DEMO_ARTICLE_TITLE,
      page_start: chunk.page_start,
      page_end: chunk.page_end,
      snippet: chunk.content.slice(0, 180),
    }));

  const root = {
    id: 'demo-root',
    label: DEMO_ARTICLE_TITLE,
    summary: 'يەرلىك-ئالدى، مەنبەلىك ۋە ئۇزۇن مۇددەتلىك ئۆگىنىش خىزمەت سىستېمىسى',
    source_index: 1,
    children: [
      {
        id: 'demo-branch-1',
        label: 'يەرلىك-ئالدى بىخەتەرلىك',
        summary: 'تور سىرتىدا تولۇق ئىشلەش ۋە شەخسىي ساندان مەخپىيەتلىكى',
        source_index: 1,
        children: [
          {
            id: 'demo-leaf-1a',
            label: 'IndexedDB يەرلىك ساقلاش',
            summary: 'ھۆججەت ۋە خاتىرىلەر ئۆز ئۈسكۈنىڭىزدە تۇرىدۇ',
            source_index: 1,
            children: [],
          },
          {
            id: 'demo-leaf-1b',
            label: 'بۆلەكلەش ۋە يەرلىك ئىزدەش',
            summary: 'ھۆججەتلەرنى بۆلەكلەرگە ئايرىپ تېز ئىندېكسلاش',
            source_index: 1,
            children: [],
          },
        ],
      },
      {
        id: 'demo-branch-2',
        label: 'مەنبەلىك تەھلىل ۋە لوغەت',
        summary: 'دەلىللىك جاۋاب بېرىش ۋە ئۇيغۇرچە ئاتالغۇ ئۆلچىمى',
        source_index: 2,
        children: [
          {
            id: 'demo-leaf-2a',
            label: 'مەنبە سەكرەش ([مەنبە X])',
            summary: 'ئەسلى ھۆججەت بۆلىكىگە بىۋاسىتە سەكرەپ دەلىللەش',
            source_index: 2,
            children: [],
          },
          {
            id: 'demo-leaf-2b',
            label: 'لوغەت قوغدىغۇچى',
            summary: 'Cache → غەملەك، Framework → رامكا، Prompt → بۇيرۇق',
            source_index: 2,
            children: [],
          },
        ],
      },
      {
        id: 'demo-branch-3',
        label: 'ئۆگىنىش ۋە ئۇزۇن مۇددەتلىك خاتىرە',
        summary: 'كۆرۈنۈشلۈك تەھلىل ۋە ئارىلىقلىق تەكرارلاش',
        source_index: Math.min(3, sourceReferences.length),
        children: [
          {
            id: 'demo-leaf-3a',
            label: 'ئەقلىي خەرىتە ۋە سېلىشتۇرۇش',
            summary: 'كۆپ ھۆججەتتىكى ئورتاقلىق ۋە زىددىيەتنى ئېنىقلاش',
            source_index: Math.min(3, sourceReferences.length),
            children: [],
          },
          {
            id: 'demo-leaf-3b',
            label: 'SM-2 كۈندىلىك تەكرارلاش',
            summary: 'كارتا ۋە سىناق خاتالىقلىرىنى ئاپتوماتىك پىلانلاش',
            source_index: Math.min(3, sourceReferences.length),
            children: [],
          },
        ],
      },
    ],
  };

  return {
    title: DEMO_ARTICLE_TITLE,
    root,
    node_count: 10,
    max_depth: 3,
    source_references: sourceReferences,
    quality_report: null,
    created_at: nowIso,
  };
}

export interface DemoPackClearResult {
  removedDocument: boolean;
  removedCards: number;
  removedGlossary: number;
}

export class DemoPackService {
  private readonly documentRepo: DocumentRepository;
  private readonly chatRepo: ChatRepository;
  private readonly glossaryRepo: GlossaryRepository;
  private readonly srsRepo: SrsRepository;
  private readonly chunker: ChunkService;

  constructor(deps?: {
    documentRepo?: DocumentRepository;
    chatRepo?: ChatRepository;
    glossaryRepo?: GlossaryRepository;
    srsRepo?: SrsRepository;
    chunker?: ChunkService;
  }) {
    this.documentRepo = deps?.documentRepo ?? defaultDocumentRepo;
    this.chatRepo = deps?.chatRepo ?? defaultChatRepo;
    this.glossaryRepo = deps?.glossaryRepo ?? defaultGlossaryRepo;
    this.srsRepo = deps?.srsRepo ?? defaultSrsRepo;
    this.chunker = deps?.chunker ?? new ChunkService(95, 15);
  }

  public async getSavedDemoMindMap(): Promise<MindMapTreeResult | null> {
    const raw = await this.chatRepo.getSetting(DEMO_MINDMAP_JSON_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as MindMapTreeResult;
      if (parsed && parsed.root && typeof parsed.root.label === 'string') {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Idempotent first-launch seeder.
   * Seeds ONLY when `documents` table is empty AND `demoInitialized !== 'true'`.
   */
  public async seedIfFirstLaunch(nowDate: Date = new Date()): Promise<DemoPackSeedResult> {
    const [initialized, existingDocs] = await Promise.all([
      this.chatRepo.getSetting(DEMO_INITIALIZED_KEY),
      this.documentRepo.listDocuments(''),
    ]);

    if (initialized === 'true' || existingDocs.length > 0) {
      if (initialized !== 'true') {
        await this.chatRepo.setSetting(DEMO_INITIALIZED_KEY, 'true');
      }
      const savedDocIdRaw = await this.chatRepo.getSetting(DEMO_DOCUMENT_ID_KEY);
      const savedDocId = savedDocIdRaw ? Number(savedDocIdRaw) : null;
      const savedMindMap = await this.getSavedDemoMindMap();
      return {
        seeded: false,
        alreadyInitialized: true,
        documentId: Number.isFinite(savedDocId) ? savedDocId : null,
        chunkCount: 0,
        flashcardCount: 0,
        glossaryCount: 0,
        mindMap: savedMindMap,
      };
    }

    return this.seedDemoData(nowDate);
  }

  /**
   * Explicitly reloads the offline Uyghur starter pack (clears old demo items first so there are no duplicates).
   */
  public async reloadDemoPack(nowDate: Date = new Date()): Promise<DemoPackSeedResult> {
    await this.clearDemoPack();
    return this.seedDemoData(nowDate);
  }

  /**
   * Removes demo document, demo SRS flashcards, demo Mind Map cache, and unmodified starter glossary pairs
   * while keeping `demoInitialized = 'true'` so it will NOT auto-reseed on next launch.
   */
  public async clearDemoPack(): Promise<DemoPackClearResult> {
    let removedDocument = false;
    let removedCards = 0;
    let removedGlossary = 0;

    const savedDocIdRaw = await this.chatRepo.getSetting(DEMO_DOCUMENT_ID_KEY);
    const savedDocId = savedDocIdRaw ? Number(savedDocIdRaw) : null;

    let targetDocId: number | null =
      savedDocId !== null && Number.isFinite(savedDocId) ? savedDocId : null;

    if (targetDocId === null) {
      const byHash = await this.documentRepo.getDocumentByHash(DEMO_FILE_HASH);
      if (byHash) targetDocId = byHash.id;
    }

    if (targetDocId !== null) {
      const cards = await this.srsRepo.listAllCards(targetDocId);
      for (const card of cards) {
        if (await this.srsRepo.deleteCard(card.id)) {
          removedCards += 1;
        }
      }
      removedDocument = await this.documentRepo.deleteDocument(targetDocId);
    }

    // Also remove any demo flashcards that might have been orphaned
    const demoFronts = new Set(DEMO_FLASHCARDS.map((fc) => fc.front.trim().toLowerCase()));
    const remainingCards = await this.srsRepo.listAllCards();
    for (const card of remainingCards) {
      if (demoFronts.has(card.front.trim().toLowerCase())) {
        if (await this.srsRepo.deleteCard(card.id)) {
          removedCards += 1;
        }
      }
    }

    for (const term of DEMO_GLOSSARY_TERMS) {
      const found = await this.glossaryRepo.findBySourceTerm(term.source_term);
      if (found && found.target_term.trim() === term.target_term.trim()) {
        if (await this.glossaryRepo.deleteTerm(found.id)) {
          removedGlossary += 1;
        }
      }
    }

    await Promise.all([
      this.chatRepo.deleteSetting(DEMO_DOCUMENT_ID_KEY),
      this.chatRepo.deleteSetting(DEMO_MINDMAP_JSON_KEY),
      this.chatRepo.setSetting(DEMO_INITIALIZED_KEY, 'true'),
    ]);

    return {
      removedDocument,
      removedCards,
      removedGlossary,
    };
  }

  private async seedDemoData(nowDate: Date): Promise<DemoPackSeedResult> {
    const nowIso = nowDate.toISOString();
    const totalChars = DEMO_PAGES.reduce((acc, p) => acc + p.text.length, 0);

    // 1. Seed chunked Uyghur starter article (deduplicated by DEMO_FILE_HASH)
    let docId: number;
    const existingDemo = await this.documentRepo.getDocumentByHash(DEMO_FILE_HASH);
    if (existingDemo) {
      docId = existingDemo.id;
    } else {
      docId = await this.documentRepo.createDocument({
        title: DEMO_ARTICLE_TITLE,
        file_path: 'demo/ai_knowledge_management_ug.md',
        file_type: 'md',
        page_count: DEMO_PAGES.length,
        file_hash: DEMO_FILE_HASH,
        file_size: totalChars * 2,
        added_at: nowIso,
      });
    }

    let chunks = await this.documentRepo.getChunks(docId);
    if (chunks.length === 0) {
      const preparedChunks = this.chunker.chunkPages(DEMO_PAGES);
      await this.documentRepo.addChunks(docId, preparedChunks);
      chunks = await this.documentRepo.getChunks(docId);
    }

    // 2. Build & persist pre-generated Mind Map JSON tree linked to exact doc/chunk IDs
    const mindMap = buildDemoMindMap(docId, chunks, nowIso);

    // 3. Seed 3 pre-built SRS Flashcards due immediately today
    const flashcardCount = await this.srsRepo.upsertFromFlashcards(
      DEMO_FLASHCARDS,
      docId,
      nowDate,
    );

    // 4. Seed 3 starter Uyghur Glossary pairs
    let glossaryCount = 0;
    for (const pair of DEMO_GLOSSARY_TERMS) {
      await this.glossaryRepo.upsertTerm(pair);
      glossaryCount += 1;
    }

    await Promise.all([
      this.chatRepo.setSetting(DEMO_INITIALIZED_KEY, 'true'),
      this.chatRepo.setSetting(DEMO_DOCUMENT_ID_KEY, String(docId)),
      this.chatRepo.setSetting(DEMO_MINDMAP_JSON_KEY, JSON.stringify(mindMap)),
    ]);

    return {
      seeded: true,
      alreadyInitialized: false,
      documentId: docId,
      chunkCount: chunks.length,
      flashcardCount,
      glossaryCount,
      mindMap,
    };
  }
}

export const demoPackService = new DemoPackService();
