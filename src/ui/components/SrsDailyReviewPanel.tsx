import { useState } from 'react';
import { ArrowLeft, CheckCircle2, RotateCw, Trash2 } from 'lucide-react';
import type { SrsCardItem, SrsRating, SrsStatsSummary } from '../../types/smartDesk';

export interface SrsDueBannerProps {
  dueCount: number;
  onStartReview: () => void;
}

/**
 * Compact Due Today Banner displayed on HomePage and StudyPage
 * whenever the Local Spaced Repetition Engine has due flashcards or missed quizzes.
 */
export function SrsDueBanner({ dueCount, onStartReview }: SrsDueBannerProps) {
  if (dueCount <= 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-4 py-3 text-slate-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-slate-100">
      <div className="flex items-center gap-2.5">
        <RotateCw className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
        <span className="text-xs font-bold tabular-nums text-amber-950 dark:text-amber-200">
          بۈگۈن تەكرارلاشقا تېگىشلىك {dueCount} كارتا بار
        </span>
      </div>
      <button
        type="button"
        onClick={onStartReview}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
      >
        <span>كۈندىلىك تەكرارلاش</span>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface SrsDailyReviewPanelProps {
  dueCards: SrsCardItem[];
  stats: SrsStatsSummary;
  onReviewCard: (cardId: number, rating: SrsRating) => Promise<void>;
  onDeleteCard: (cardId: number) => Promise<void>;
  previewNextInterval: (card: SrsCardItem, rating: SrsRating) => string;
}

const RATING_OPTIONS: ReadonlyArray<{
  rating: SrsRating;
  label: string;
  className: string;
}> = [
  {
    rating: 'again',
    label: 'قايتا',
    className:
      'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
  },
  {
    rating: 'hard',
    label: 'قىيىن',
    className:
      'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  },
  {
    rating: 'good',
    label: 'ياخشى',
    className:
      'border-[#1565a8]/40 bg-sky-50 text-[#0c4a6e] hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200',
  },
  {
    rating: 'easy',
    label: 'ئاسان',
    className:
      'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  },
];

/**
 * One-Click Local Spaced Repetition (SM-2) Daily Review Mode:
 * Reviews due flashcards and missed quiz questions, updates intervals deterministically
 * in Dexie.js, and shows clear next-review interval previews.
 */
export function SrsDailyReviewPanel({
  dueCards,
  stats,
  onReviewCard,
  onDeleteCard,
  previewNextInterval,
}: SrsDailyReviewPanelProps) {
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const currentCard = dueCards[0] ?? null;

  const handleRate = async (rating: SrsRating): Promise<void> => {
    if (!currentCard || submitting) return;
    setSubmitting(true);
    try {
      await onReviewCard(currentCard.id, rating);
      setRevealed(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Stats Header (unboxed tabular numerals) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          كۈندىلىك تەكرارلاش (SM-2)
        </h2>
        <div className="flex items-center gap-3 text-slate-500 tabular-nums dark:text-slate-400">
          <span>
            بۈگۈنكى: <strong className="text-amber-700 dark:text-amber-400">{stats.due_today}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            ئىگىلەنگەن: <strong className="text-emerald-700 dark:text-emerald-400">{stats.mastered}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            جەمئىي: <strong className="text-slate-900 dark:text-white">{stats.total}</strong>
          </span>
        </div>
      </div>

      {!currentCard ? (
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 py-10 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <CheckCircle2
            className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
            {stats.total > 0
              ? 'بۈگۈنكى بارلىق تەكرارلاش تاماملاندى!'
              : 'تەكرارلاش كارتىسى تېخى يوق'}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {stats.total > 0
              ? `جەمئىي ${stats.total} كارتىدىن ${stats.mastered} كارتىنى مۇقىم ئىگىلىدىڭىز.`
              : 'ئۆگىنىش ستۇدىيەسىدە كارتا ھاسىل قىلسىڭىز ياكى سىناقتا خاتا جاۋاب بەرسىڭىز، بۇ يەرگە ئاپتوماتىك قوشۇلىدۇ.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Card Metadata Row */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              {currentCard.source_type === 'quiz_miss' ? 'خاتا سىناق سوئالى' : 'ئەستە تۇتۇش كارتىسى'} ·
              تەكرارلاش: {currentCard.repetitions} · قالغىنى: {dueCards.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setRevealed(false);
                void onDeleteCard(currentCard.id);
              }}
              aria-label="كارتىنى ئۆچۈرۈش"
              title="كارتىنى ئۆچۈرۈش"
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Interactive Reveal Card */}
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            className="flex min-h-[210px] w-full flex-col items-center justify-center rounded-2xl border border-[#1565a8]/30 bg-gradient-to-br from-sky-50/90 to-white p-6 text-center transition-colors hover:border-[#1565a8] dark:border-sky-700/50 dark:from-slate-900 dark:to-sky-950/30"
          >
            <span className="mb-2 text-[11px] font-semibold text-[#1565a8] dark:text-sky-400">
              {revealed ? 'جاۋاب ۋە چۈشەندۈرۈش' : 'سوئال / ئۇقۇم'}
            </span>
            <p className="uyghur-prose max-w-xl text-base font-bold text-slate-900 dark:text-white">
              {currentCard.front}
            </p>
            {revealed ? (
              <div className="mt-4 w-full max-w-xl border-t border-slate-200/80 pt-4 dark:border-slate-700/80">
                <p className="uyghur-prose text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  {currentCard.back}
                </p>
              </div>
            ) : (
              <span className="mt-4 text-[11px] text-slate-400 dark:text-slate-500">
                جاۋابنى كۆرۈش ئۈچۈن كارتىنى بېسىڭ
              </span>
            )}
          </button>

          {/* Reveal CTA or 4 SM-2 Rating Buttons */}
          {!revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#1565a8] text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              جاۋابنى كۆرسىتىش
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RATING_OPTIONS.map((opt) => (
                <button
                  key={opt.rating}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleRate(opt.rating)}
                  className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${opt.className}`}
                >
                  <span>{opt.label}</span>
                  <span className="mt-0.5 text-[11px] font-medium tabular-nums opacity-80">
                    {previewNextInterval(currentCard, opt.rating)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
