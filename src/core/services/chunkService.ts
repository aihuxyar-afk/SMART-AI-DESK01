/**
 * SMART AI DESK — Deterministic Document Chunking Service
 * Faithfully ported from smart_ai_desk/services/chunk_service.py
 * SPEC.md Section 3: default 800 words per chunk, 90 words overlap, exact [page_start, page_end].
 */

import type { NewChunkInput, ParsedPage } from '../../types/smartDesk';
import {
  DEFAULT_CHUNK_OVERLAP_WORDS,
  DEFAULT_CHUNK_SIZE_WORDS,
} from '../orchestrator/contracts';

interface TaggedWord {
  readonly pageNumber: number;
  readonly word: string;
}

export class ChunkService {
  public readonly chunkSizeWords: number;
  public readonly overlapWords: number;

  constructor(
    chunkSizeWords = DEFAULT_CHUNK_SIZE_WORDS,
    overlapWords = DEFAULT_CHUNK_OVERLAP_WORDS,
  ) {
    if (!Number.isInteger(chunkSizeWords) || chunkSizeWords <= 0) {
      throw new RangeError('chunkSizeWords must be a positive integer');
    }
    if (!Number.isInteger(overlapWords) || overlapWords < 0 || overlapWords >= chunkSizeWords) {
      throw new RangeError('overlapWords must be >= 0 and < chunkSizeWords');
    }
    this.chunkSizeWords = chunkSizeWords;
    this.overlapWords = overlapWords;
  }

  /**
   * Pairs every word with its originating page number and slices overlapping windows,
   * guaranteeing exact [page_start, page_end] attribution across page boundaries.
   */
  public chunkPages(pages: ReadonlyArray<ParsedPage>): NewChunkInput[] {
    const taggedWords: TaggedWord[] = [];

    for (const page of pages) {
      const pageNum = Math.trunc(page.page_number);
      const trimmed = page.text.trim();
      if (!trimmed) continue;

      const words = trimmed.split(/\s+/);
      for (const word of words) {
        if (word) {
          taggedWords.push({ pageNumber: pageNum, word });
        }
      }
    }

    if (taggedWords.length === 0) {
      return [];
    }

    const chunks: NewChunkInput[] = [];
    const step = Math.max(1, this.chunkSizeWords - this.overlapWords);
    let chunkIndex = 0;
    let pos = 0;
    const total = taggedWords.length;

    while (pos < total) {
      const end = Math.min(total, pos + this.chunkSizeWords);
      const windowSlice = taggedWords.slice(pos, end);

      let pageStart = windowSlice[0].pageNumber;
      let pageEnd = windowSlice[0].pageNumber;
      const wordsOut: string[] = new Array(windowSlice.length);

      for (let i = 0; i < windowSlice.length; i += 1) {
        const entry = windowSlice[i];
        if (entry.pageNumber < pageStart) pageStart = entry.pageNumber;
        if (entry.pageNumber > pageEnd) pageEnd = entry.pageNumber;
        wordsOut[i] = entry.word;
      }

      chunks.push({
        chunk_index: chunkIndex,
        page_start: pageStart,
        page_end: pageEnd,
        content: wordsOut.join(' '),
      });

      chunkIndex += 1;
      if (pos + this.chunkSizeWords >= total) {
        break;
      }
      pos += step;
    }

    return chunks;
  }
}

export const chunkService = new ChunkService();
