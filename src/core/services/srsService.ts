/**
 * SMART AI DESK — Local Spaced Repetition Engine (Deterministic SM-2 Algorithm)
 * Pure offline scheduling math for Flashcards and missed Quiz questions.
 * Zero external dependencies; deterministic across Web, Windows (.exe), and Android (.apk).
 */

import type {
  NewSrsCardInput,
  SrsCardItem,
  SrsRating,
  SrsStatsSummary,
} from '../../types/smartDesk';

export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;
export const MAX_EASE_FACTOR = 3.5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Maps human-friendly 4-button ratings to standard SM-2 quality grades (0..5).
 */
export const SRS_RATING_QUALITY: Readonly<Record<SrsRating, number>> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
};

export interface SrsScheduleUpdate {
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  next_review_at: string;
  last_reviewed_at: string;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampEase(ef: number): number {
  return roundTwo(Math.max(MIN_EASE_FACTOR, Math.min(MAX_EASE_FACTOR, ef)));
}

export class SrsService {
  /**
   * Creates default SM-2 state for a brand-new card due immediately for its first review.
   */
  public createInitialRecord(
    input: NewSrsCardInput,
    nowDate: Date = new Date(),
  ): Omit<SrsCardItem, 'id'> {
    const nowIso = nowDate.toISOString();
    return {
      document_id: input.document_id ?? null,
      source_type: input.source_type,
      front: input.front.trim(),
      back: input.back.trim(),
      tag: input.tag?.trim() || undefined,
      source_index: input.source_index,
      ease_factor: DEFAULT_EASE_FACTOR,
      interval_days: 0,
      repetitions: 0,
      lapses: 0,
      next_review_at: nowIso,
      last_reviewed_at: null,
      created_at: nowIso,
    };
  }

  /**
   * Computes the next SM-2 scheduling state deterministically given a card and user rating.
   */
  public computeNextSchedule(
    card: Pick<SrsCardItem, 'ease_factor' | 'interval_days' | 'repetitions' | 'lapses'>,
    rating: SrsRating,
    nowDate: Date = new Date(),
  ): SrsScheduleUpdate {
    const q = SRS_RATING_QUALITY[rating];
    const currentEase = Number.isFinite(card.ease_factor) ? card.ease_factor : DEFAULT_EASE_FACTOR;
    const currentInterval = Math.max(0, Math.trunc(card.interval_days || 0));
    const currentReps = Math.max(0, Math.trunc(card.repetitions || 0));
    const currentLapses = Math.max(0, Math.trunc(card.lapses || 0));

    let nextRepetitions = currentReps;
    let nextLapses = currentLapses;
    let nextIntervalDays = 1;
    let nextEase = currentEase;

    if (rating === 'again' || q < 3) {
      // Lapse: reset repetitions, record lapse, decrease ease factor, re-queue for tomorrow (1 day)
      nextRepetitions = 0;
      nextLapses = currentLapses + 1;
      nextIntervalDays = 1;
      nextEase = clampEase(currentEase - 0.2);
    } else {
      // Standard SM-2 ease factor update: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
      const delta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
      nextEase = clampEase(currentEase + delta);
      nextRepetitions = currentReps + 1;

      if (currentReps === 0) {
        nextIntervalDays = rating === 'easy' ? 4 : 1;
      } else if (currentReps === 1) {
        nextIntervalDays = rating === 'hard' ? 3 : rating === 'easy' ? 8 : 6;
      } else {
        const baseInterval = Math.max(1, currentInterval);
        const multiplier = rating === 'hard' ? 0.85 : rating === 'easy' ? 1.3 : 1.0;
        nextIntervalDays = Math.max(1, Math.round(baseInterval * nextEase * multiplier));
      }
    }

    const nextReviewDate = new Date(nowDate.getTime() + nextIntervalDays * MS_PER_DAY);
    return {
      ease_factor: nextEase,
      interval_days: nextIntervalDays,
      repetitions: nextRepetitions,
      lapses: nextLapses,
      next_review_at: nextReviewDate.toISOString(),
      last_reviewed_at: nowDate.toISOString(),
    };
  }

  /**
   * Checks whether a card is due for review at or before `nowDate`.
   */
  public isCardDue(card: Pick<SrsCardItem, 'next_review_at'>, nowDate: Date = new Date()): boolean {
    const dueMs = Date.parse(card.next_review_at);
    if (!Number.isFinite(dueMs)) return true;
    return dueMs <= nowDate.getTime();
  }

  /**
   * Filters and prioritizes due cards (oldest overdue first, then lowest repetitions).
   */
  public getDueCards(
    cards: ReadonlyArray<SrsCardItem>,
    nowDate: Date = new Date(),
  ): SrsCardItem[] {
    return cards
      .filter((c) => this.isCardDue(c, nowDate))
      .sort((a, b) => {
        const cmp = a.next_review_at.localeCompare(b.next_review_at);
        return cmp !== 0 ? cmp : a.repetitions - b.repetitions;
      });
  }

  /**
   * Computes high-level mastery & due-today counts for dashboard badges.
   */
  public computeStats(
    cards: ReadonlyArray<SrsCardItem>,
    nowDate: Date = new Date(),
  ): SrsStatsSummary {
    let dueToday = 0;
    let mastered = 0;
    let learning = 0;

    for (const card of cards) {
      if (this.isCardDue(card, nowDate)) {
        dueToday += 1;
      }
      if (card.repetitions >= 3 && card.interval_days >= 14) {
        mastered += 1;
      } else {
        learning += 1;
      }
    }

    return {
      total: cards.length,
      due_today: dueToday,
      learning,
      mastered,
    };
  }

  /**
   * Formats a compact Uyghur preview label for each SM-2 button (e.g., "1 كۈن", "6 كۈن").
   */
  public previewIntervalLabelUg(
    card: Pick<SrsCardItem, 'ease_factor' | 'interval_days' | 'repetitions' | 'lapses'>,
    rating: SrsRating,
    nowDate: Date = new Date(),
  ): string {
    const preview = this.computeNextSchedule(card, rating, nowDate);
    return `${preview.interval_days} كۈن`;
  }
}

export const srsService = new SrsService();
