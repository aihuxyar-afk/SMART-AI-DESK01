/**
 * SMART AI DESK — Spaced Repetition Repository (Dexie.js)
 * Persists SRS cards derived from Study Studio Flashcards and missed Quiz items,
 * applying deterministic SM-2 schedule updates via SrsService.
 */

import type {
  FlashcardItem,
  NewSrsCardInput,
  QuizItem,
  SrsCardItem,
  SrsRating,
  SrsStatsSummary,
} from '../../types/smartDesk';
import { SrsService, srsService as defaultSrsService } from '../services/srsService';
import { DatabaseOperationError, SmartDeskDatabase, db as defaultDb } from './database';

export class SrsRepository {
  private readonly db: SmartDeskDatabase;
  private readonly srsService: SrsService;

  constructor(database: SmartDeskDatabase = defaultDb, service: SrsService = defaultSrsService) {
    this.db = database;
    this.srsService = service;
  }

  private wrapError(op: string, err: unknown): never {
    const msg = err instanceof Error ? err.message : String(err);
    throw new DatabaseOperationError(`SRS DB operation "${op}" failed: ${msg}`, err);
  }

  public async listAllCards(documentId: number | null = null): Promise<SrsCardItem[]> {
    try {
      const items =
        documentId !== null
          ? await this.db.srsCards.where('document_id').equals(documentId).toArray()
          : await this.db.srsCards.toArray();
      return items.sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));
    } catch (err) {
      this.wrapError('listAllCards', err);
    }
  }

  public async listDueCards(
    nowDate: Date = new Date(),
    documentId: number | null = null,
  ): Promise<SrsCardItem[]> {
    const all = await this.listAllCards(documentId);
    return this.srsService.getDueCards(all, nowDate);
  }

  public async countDueCards(nowDate: Date = new Date()): Promise<number> {
    const due = await this.listDueCards(nowDate);
    return due.length;
  }

  public async getStats(nowDate: Date = new Date()): Promise<SrsStatsSummary> {
    const all = await this.listAllCards();
    return this.srsService.computeStats(all, nowDate);
  }

  public async getCard(id: number): Promise<SrsCardItem | null> {
    try {
      const card = await this.db.srsCards.get(id);
      return card ?? null;
    } catch (err) {
      this.wrapError('getCard', err);
    }
  }

  /**
   * Inserts a new SRS card or updates its answer/tag if an identical `front`
   * already exists for the same `document_id`.
   */
  public async upsertCard(
    input: NewSrsCardInput,
    nowDate: Date = new Date(),
  ): Promise<number> {
    try {
      const normalizedFront = input.front.trim().toLowerCase();
      const back = input.back.trim();
      if (!normalizedFront || !back) {
        throw new Error('Both front and back text are required for an SRS card');
      }

      const targetDocId = input.document_id ?? null;
      const existingList = await this.listAllCards(targetDocId);
      const duplicate = existingList.find(
        (c) =>
          c.document_id === targetDocId && c.front.trim().toLowerCase() === normalizedFront,
      );

      if (duplicate) {
        await this.db.srsCards.update(duplicate.id, {
          back,
          tag: input.tag?.trim() || duplicate.tag,
          source_index: input.source_index ?? duplicate.source_index,
        });
        return duplicate.id;
      }

      const record = this.srsService.createInitialRecord(input, nowDate);
      const id = await this.db.srsCards.add(record as SrsCardItem);
      return Number(id);
    } catch (err) {
      this.wrapError('upsertCard', err);
    }
  }

  /**
   * Bulk-enrolls Study Studio flashcards into the local Spaced Repetition queue.
   */
  public async upsertFromFlashcards(
    flashcards: ReadonlyArray<FlashcardItem>,
    documentId: number | null = null,
    nowDate: Date = new Date(),
  ): Promise<number> {
    let enrolled = 0;
    for (const fc of flashcards) {
      if (!fc.front.trim() || !fc.back.trim()) continue;
      await this.upsertCard(
        {
          document_id: documentId,
          source_type: 'flashcard',
          front: fc.front,
          back: fc.back,
          tag: fc.tag,
          source_index: fc.source_index,
        },
        nowDate,
      );
      enrolled += 1;
    }
    return enrolled;
  }

  /**
   * Enrolls a missed quiz question as a due-now SRS card (or resets an existing card's review date).
   */
  public async recordMissedQuiz(
    quizItem: QuizItem,
    documentId: number | null = null,
    nowDate: Date = new Date(),
  ): Promise<number> {
    const answerText = quizItem.explanation
      ? `${quizItem.answer} — ${quizItem.explanation}`
      : quizItem.answer;

    const id = await this.upsertCard(
      {
        document_id: documentId,
        source_type: 'quiz_miss',
        front: quizItem.question,
        back: answerText,
        tag: 'سىناق خاتالىقى',
      },
      nowDate,
    );

    // Ensure missed quiz item is immediately queued for review
    await this.db.srsCards.update(id, {
      next_review_at: nowDate.toISOString(),
    });
    return id;
  }

  /**
   * Applies a user rating (`again | hard | good | easy`) and persists the new SM-2 schedule.
   */
  public async submitReview(
    cardId: number,
    rating: SrsRating,
    nowDate: Date = new Date(),
  ): Promise<SrsCardItem | null> {
    try {
      const card = await this.db.srsCards.get(cardId);
      if (!card) return null;

      const update = this.srsService.computeNextSchedule(card, rating, nowDate);
      await this.db.srsCards.update(cardId, update);
      return { ...card, ...update };
    } catch (err) {
      this.wrapError('submitReview', err);
    }
  }

  public async deleteCard(cardId: number): Promise<boolean> {
    try {
      const existing = await this.db.srsCards.get(cardId);
      if (!existing) return false;
      await this.db.srsCards.delete(cardId);
      return true;
    } catch (err) {
      this.wrapError('deleteCard', err);
    }
  }

  public async clearAll(): Promise<void> {
    try {
      await this.db.srsCards.clear();
    } catch (err) {
      this.wrapError('clearAll', err);
    }
  }
}

export const srsRepo = new SrsRepository();
