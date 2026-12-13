import { describe, expect, it } from 'vitest';
import { ChunkService } from '../src/core/services/chunkService';
import { SearchService } from '../src/core/services/searchService';
import type { ChunkItem, ParsedPage } from '../src/types/smartDesk';

describe('ChunkService', () => {
  it('validates chunk size and overlap bounds', () => {
    expect(() => new ChunkService(0, 0)).toThrow(RangeError);
    expect(() => new ChunkService(100, 100)).toThrow(RangeError);
    expect(() => new ChunkService(100, -5)).toThrow(RangeError);
  });

  it('returns empty array for blank pages', () => {
    const svc = new ChunkService(800, 90);
    const pages: ParsedPage[] = [
      { page_number: 1, text: '   \n\t  ' },
      { page_number: 2, text: '' },
    ];
    expect(svc.chunkPages(pages)).toEqual([]);
  });

  it('slices overlapping 800-word windows with 90-word overlap and exact [page_start, page_end]', () => {
    const svc = new ChunkService(800, 90);
    const page1Words = Array.from({ length: 500 }, (_, i) => `بەت1سۆز${i}`).join(' ');
    const page2Words = Array.from({ length: 500 }, (_, i) => `بەت2سۆز${i}`).join(' ');
    const page3Words = Array.from({ length: 500 }, (_, i) => `بەت3سۆز${i}`).join(' ');

    const chunks = svc.chunkPages([
      { page_number: 1, text: page1Words },
      { page_number: 2, text: page2Words },
      { page_number: 3, text: page3Words },
    ]);

    // 1500 total words, step = 710:
    // chunk 0: [0..800) => pages 1..2
    // chunk 1: [710..1500) => pages 2..3 (790 words, hits end -> stops)
    expect(chunks).toHaveLength(2);
    expect(chunks[0].chunk_index).toBe(0);
    expect(chunks[0].page_start).toBe(1);
    expect(chunks[0].page_end).toBe(2);
    expect(chunks[0].content.split(' ')).toHaveLength(800);

    expect(chunks[1].chunk_index).toBe(1);
    expect(chunks[1].page_start).toBe(2);
    expect(chunks[1].page_end).toBe(3);

    // Verify exact 90-word overlap between end of chunk 0 and start of chunk 1
    const chunk0Tail = chunks[0].content.split(' ').slice(-90);
    const chunk1Head = chunks[1].content.split(' ').slice(0, 90);
    expect(chunk1Head).toEqual(chunk0Tail);
  });
});

describe('SearchService', () => {
  const searchService = new SearchService();

  const chunks: ChunkItem[] = [
    {
      id: 1,
      document_id: 10,
      chunk_index: 0,
      page_start: 1,
      page_end: 1,
      content: 'قۇتادغۇبىلىك ئەسىرىدە بىلىم، ئەقىل ۋە ئادالەت مۇھىم ئورۇندا تۇرىدۇ.',
    },
    {
      id: 2,
      document_id: 10,
      chunk_index: 1,
      page_start: 2,
      page_end: 2,
      content: 'مەخپىيەتلىكنى قوغداش ئۈچۈن بارلىق ھۆججەتلەر يەرلىك ئۈسكۈنىدە ساقلىنىدۇ.',
    },
    {
      id: 3,
      document_id: 10,
      chunk_index: 2,
      page_start: 3,
      page_end: 3,
      content: 'Local-first privacy architecture ensures zero telemetry on Windows and Android.',
    },
  ];

  it('tokenizes Uyghur, Arabic, and Latin text while ignoring single-char noise', () => {
    const tokens = searchService.tokenize('بۇ بىر سىناق: Local-First a 123!');
    expect(tokens).toContain('بۇ');
    expect(tokens).toContain('سىناق');
    expect(tokens).toContain('local');
    expect(tokens).toContain('first');
    expect(tokens).not.toContain('a');
  });

  it('ranks Uyghur morphological suffix variants accurately via partial-stem + BM25 scoring', () => {
    // Query stem "ھۆججەت" should match inflected "ھۆججەتلەر" in chunk 2
    const results = searchService.search(chunks, 'ھۆججەت يەرلىك', 2, true);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].id).toBe(2);
    expect(results[0].score).toBeGreaterThan(0);
  });

  it('applies phrase bonus and respects requireMatch and topK limits', () => {
    const exactMatch = searchService.search(chunks, 'zero telemetry', 1, true);
    expect(exactMatch).toHaveLength(1);
    expect(exactMatch[0].id).toBe(3);

    const noMatch = searchService.search(chunks, 'كائىنات راكېتا تەجرىبىسى', 4, true);
    expect(noMatch).toEqual([]);
  });
});
