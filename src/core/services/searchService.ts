/**
 * SMART AI DESK — Local Multilingual Full-Text Search Service (MiniSearch + Uyghur Morphology)
 * Combines MiniSearch BM25 scoring with Uyghur/Arabic/English partial-stem matching
 * and exact phrase bonus (SPEC.md Section 3: top_k = 4).
 */

import MiniSearch from 'minisearch';
import type { ChunkItem } from '../../types/smartDesk';
import { DEFAULT_TOP_K } from '../orchestrator/contracts';

const TOKEN_PATTERN = /[\w\u0600-\u06FF\u0750-\u077F]+/g;

interface IndexedChunkDoc {
  id: number;
  content: string;
}

export class SearchService {
  /**
   * Unicode-aware tokenizer supporting Uyghur, Arabic, and Latin scripts.
   */
  public tokenize(text: string): string[] {
    const matches = text.match(TOKEN_PATTERN);
    if (!matches) return [];
    const tokens: string[] = [];
    for (const tok of matches) {
      if (tok.length >= 2) {
        tokens.push(tok.toLowerCase());
      }
    }
    return tokens;
  }

  /**
   * Deterministic lexical + Uyghur suffix-tolerant chunk scorer (ported from search_service.py).
   */
  public scoreChunk(content: string, queryTokens: ReadonlyArray<string>, rawQuery: string): number {
    if (queryTokens.length === 0) return 0;

    const loweredContent = content.toLowerCase();
    const contentTokens = this.tokenize(content);
    if (contentTokens.length === 0) return 0;

    const tokenCounts = new Map<string, number>();
    for (const tok of contentTokens) {
      tokenCounts.set(tok, (tokenCounts.get(tok) ?? 0) + 1);
    }

    const uniqueQueryTokens = Array.from(new Set(queryTokens));
    let matchedUnique = 0;
    let totalHits = 0;

    for (const qTok of uniqueQueryTokens) {
      const exactCount = tokenCounts.get(qTok) ?? 0;
      if (exactCount > 0) {
        matchedUnique += 1;
        totalHits += Math.min(exactCount, 8);
      } else {
        // Uyghur agglutinative suffix support: check substring match against content tokens
        let partial = 0;
        for (const cTok of tokenCounts.keys()) {
          if (cTok.includes(qTok)) {
            partial += 1;
          }
        }
        if (partial > 0) {
          matchedUnique += 0.6;
          totalHits += Math.min(partial, 4) * 0.5;
        }
      }
    }

    const trimmedQuery = rawQuery.trim().toLowerCase();
    const phraseBonus = trimmedQuery && loweredContent.includes(trimmedQuery) ? 3.0 : 0.0;
    const coverage = matchedUnique / Math.max(1, uniqueQueryTokens.length);
    return coverage * 5.0 + totalHits + phraseBonus;
  }

  /**
   * Hybrid MiniSearch BM25 + Uyghur morphological scorer over document chunks.
   * 100% offline, deterministic, and fast across Web, Desktop (.exe), and Mobile (.apk).
   */
  public search(
    chunks: ReadonlyArray<ChunkItem>,
    query: string,
    topK = DEFAULT_TOP_K,
    requireMatch = false,
  ): ChunkItem[] {
    if (chunks.length === 0) return [];

    const queryTokens = this.tokenize(query);
    const bm25Scores = new Map<number, number>();

    if (queryTokens.length > 0) {
      const mini = new MiniSearch<IndexedChunkDoc>({
        fields: ['content'],
        storeFields: [],
        tokenize: (text) => this.tokenize(text),
        processTerm: (term) => term.toLowerCase(),
      });

      mini.addAll(
        chunks.map((chunk, idx) => ({
          id: idx,
          content: chunk.content,
        })),
      );

      const hits = mini.search(query, {
        prefix: true,
        fuzzy: 0.15,
        combineWith: 'OR',
      });
      for (const hit of hits) {
        bm25Scores.set(Number(hit.id), hit.score);
      }
    }

    const scored = chunks.map((chunk, idx) => {
      const lexical = this.scoreChunk(chunk.content, queryTokens, query);
      const bm25 = bm25Scores.get(idx) ?? 0;
      const combined = lexical + bm25 * 0.5;
      return {
        score: combined,
        index: idx,
        item: {
          ...chunk,
          score: Math.round(combined * 10_000) / 10_000,
        },
      };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });

    const limit = Math.max(1, Math.trunc(topK));
    if (requireMatch) {
      return scored
        .filter((entry) => entry.score > 0)
        .slice(0, limit)
        .map((entry) => entry.item);
    }

    return scored.slice(0, limit).map((entry) => entry.item);
  }
}

export const searchService = new SearchService();
