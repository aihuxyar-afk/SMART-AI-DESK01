import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SmartDeskDatabase } from '../src/core/db/database';
import { SrsRepository } from '../src/core/db/srsRepo';
import {
  DEFAULT_EASE_FACTOR,
  MAX_EASE_FACTOR,
  MIN_EASE_FACTOR,
  SrsService,
} from '../src/core/services/srsService';

describe('Local Spaced Repetition Engine (SrsService & SrsRepository)', () => {
  const srs = new SrsService();
  let db: SmartDeskDatabase;
  let repo: SrsRepository;

  beforeEach(() => {
    const uniqueName = `SmartDeskSrs_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    db = new SmartDeskDatabase(uniqueName);
    repo = new SrsRepository(db, srs);
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('progresses intervals deterministically on repeated "good" and "easy" ratings', () => {
    const baseTime = new Date('2026-06-01T08:00:00.000Z');
    const card = srs.createInitialRecord(
      { source_type: 'flashcard', front: 'Cache دېگەن نېمە؟', back: 'غەملەك — تېز زىيارەت ساقلىغۇچ.' },
      baseTime,
    );

    // 1st review: good -> 1 day, reps = 1
    const r1 = srs.computeNextSchedule(card, 'good', baseTime);
    expect(r1.repetitions).toBe(1);
    expect(r1.interval_days).toBe(1);
    expect(r1.ease_factor).toBe(DEFAULT_EASE_FACTOR);

    // 2nd review: good -> 6 days, reps = 2
    const r2 = srs.computeNextSchedule(r1, 'good', new Date(r1.next_review_at));
    expect(r2.repetitions).toBe(2);
    expect(r2.interval_days).toBe(6);

    // 3rd review: easy -> interval grows with ease & easy multiplier (>= 14 days mastered threshold)
    const r3 = srs.computeNextSchedule(r2, 'easy', new Date(r2.next_review_at));
    expect(r3.repetitions).toBe(3);
    expect(r3.interval_days).toBeGreaterThanOrEqual(14);
    expect(r3.ease_factor).toBeGreaterThan(r2.ease_factor);
    expect(r3.ease_factor).toBeLessThanOrEqual(MAX_EASE_FACTOR);
  });

  it('resets repetitions on "again" lapse and clamps ease factor strictly >= MIN_EASE_FACTOR (1.3)', () => {
    const now = new Date('2026-06-05T10:00:00.000Z');
    let state = {
      ease_factor: 1.4,
      interval_days: 20,
      repetitions: 5,
      lapses: 1,
    };

    const afterLapse = srs.computeNextSchedule(state, 'again', now);
    expect(afterLapse.repetitions).toBe(0);
    expect(afterLapse.lapses).toBe(2);
    expect(afterLapse.interval_days).toBe(1);
    expect(afterLapse.ease_factor).toBe(MIN_EASE_FACTOR);

    // Repeated lapses never drop below MIN_EASE_FACTOR
    state = afterLapse;
    const secondLapse = srs.computeNextSchedule(state, 'again', now);
    expect(secondLapse.ease_factor).toBe(MIN_EASE_FACTOR);
    expect(secondLapse.lapses).toBe(3);
  });

  it('formats Uyghur interval previews and computes accurate due & mastery statistics', () => {
    const now = new Date('2026-06-10T12:00:00.000Z');
    const dueCard = {
      id: 1,
      ...srs.createInitialRecord(
        { source_type: 'flashcard', front: 'س1', back: 'ج1' },
        new Date('2026-06-09T12:00:00.000Z'),
      ),
    };
    const masteredCard = {
      id: 2,
      ...srs.createInitialRecord(
        { source_type: 'flashcard', front: 'س2', back: 'ج2' },
        new Date('2026-06-01T12:00:00.000Z'),
      ),
      repetitions: 4,
      interval_days: 30,
      next_review_at: '2026-07-01T12:00:00.000Z',
    };

    expect(srs.previewIntervalLabelUg(dueCard, 'good', now)).toBe('1 كۈن');
    expect(srs.previewIntervalLabelUg(dueCard, 'easy', now)).toBe('4 كۈن');

    const dueList = srs.getDueCards([masteredCard, dueCard], now);
    expect(dueList.map((c) => c.id)).toEqual([1]);

    const stats = srs.computeStats([dueCard, masteredCard], now);
    expect(stats).toEqual({
      total: 2,
      due_today: 1,
      learning: 1,
      mastered: 1,
    });
  });

  it('persists flashcards, deduplicates identical fronts, enrolls missed quizzes, and updates reviews in Dexie', async () => {
    const t0 = new Date('2026-06-12T09:00:00.000Z');

    const count1 = await repo.upsertFromFlashcards(
      [
        { front: 'Framework', back: 'رامكا' },
        { front: 'Cache', back: 'غەملەك' },
      ],
      10,
      t0,
    );
    expect(count1).toBe(2);

    // Re-enrolling same front updates without creating duplicate rows
    await repo.upsertFromFlashcards([{ front: 'cache', back: 'غەملەك (يېڭىلانغان)' }], 10, t0);
    const allAfterFlashcards = await repo.listAllCards(10);
    expect(allAfterFlashcards).toHaveLength(2);
    expect(allAfterFlashcards.find((c) => c.front.toLowerCase() === 'cache')?.back).toBe(
      'غەملەك (يېڭىلانغان)',
    );

    // Submitting a "good" review schedules card 1 day out so it is no longer due at t0
    const firstCard = allAfterFlashcards[0];
    const reviewed = await repo.submitReview(firstCard.id, 'good', t0);
    expect(reviewed?.repetitions).toBe(1);
    expect(await repo.countDueCards(t0)).toBe(1);

    // Recording a missed quiz question enrolls it immediately as due
    const missId = await repo.recordMissedQuiz(
      {
        question: 'IndexedDB قەيەردە ساقلىنىدۇ؟',
        options: ['A. بۇلۇتتا', 'B. يەرلىك توركۆرگۈدە'],
        answer: 'B',
        explanation: 'يەرلىك سانداندا ساقلىنىدۇ.',
      },
      10,
      t0,
    );
    const missCard = await repo.getCard(missId);
    expect(missCard?.source_type).toBe('quiz_miss');
    expect(await repo.countDueCards(t0)).toBe(2);

    expect(await repo.deleteCard(missId)).toBe(true);
    expect(await repo.countDueCards(t0)).toBe(1);
  });
});
