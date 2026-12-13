import { useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  FileText,
  GraduationCap,
  HelpCircle,
  Layers,
  Network,
  RotateCcw,
  RotateCw,
  Sparkles,
  Table2,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { StudyStudioTab } from '../../hooks/useSmartDeskApp';
import type { StudyTaskKind } from '../../hooks/useStudy';
import type {
  AgentQualityReport,
  DocumentItem,
  FlashcardItem,
  KeyTakeawayItem,
  MindMapTreeResult,
  NoteItem,
  QuizItem,
  SourceReference,
  SrsCardItem,
  SrsRating,
  SrsStatsSummary,
  StudySessionItem,
  SupportedLanguage,
} from '../../types/smartDesk';
import { CitationBadge, InlineCitedText } from '../components/CitationBadge';
import { GlassCard, MiniCard } from '../components/GlassCard';
import { MindMapViewer } from '../components/MindMapViewer';
import { SrsDailyReviewPanel, SrsDueBanner } from '../components/SrsDailyReviewPanel';

export interface StudyPageProps {
  activeTab: StudyStudioTab;
  darkMode: boolean;
  documents: DocumentItem[];
  studyDocId: number | null;
  studyCustomText: string;
  studyTargetLang: SupportedLanguage;
  studyOutput: string;
  quizItems: QuizItem[];
  quizAnswers: Record<number, string>;
  flashcards: FlashcardItem[];
  keyPoints: KeyTakeawayItem[];
  studySources: SourceReference[];
  studyQualityReport: AgentQualityReport | null;
  notes: NoteItem[];
  studySessions: StudySessionItem[];
  noteTitle: string;
  noteContent: string;
  mindMap: MindMapTreeResult | null;
  mindMapTopic: string;
  dueCards: SrsCardItem[];
  srsStats: SrsStatsSummary;
  busy: boolean;
  onChangeTab: (tab: StudyStudioTab) => void;
  onSelectStudyDoc: (docId: number | null) => void;
  onChangeCustomText: (val: string) => void;
  onChangeTargetLang: (lang: SupportedLanguage) => void;
  onRunStudyTask: (kind: StudyTaskKind) => Promise<void>;
  onRunOneClickStudyPack: () => Promise<void>;
  onSelectQuizAnswer: (qIdx: number, letter: string) => void;
  onResetQuizAnswers: () => void;
  onChangeNoteTitle: (val: string) => void;
  onChangeNoteContent: (val: string) => void;
  onSaveNote: () => Promise<void>;
  onDeleteNote: (id: number) => Promise<void>;
  onOpenNote: (note: NoteItem) => void;
  onOpenSession: (session: StudySessionItem) => void;
  onDeleteSession: (id: number) => Promise<void>;
  onExportOutput: () => void;
  onExportStudyHtml: () => void;
  onChangeMindMapTopic: (val: string) => void;
  onGenerateMindMap: () => Promise<void>;
  onExportMindMapHtml: () => void;
  onReviewSrsCard: (cardId: number, rating: SrsRating) => Promise<void>;
  onDeleteSrsCard: (cardId: number) => Promise<void>;
  previewNextInterval: (card: SrsCardItem, rating: SrsRating) => string;
  onJumpToReference: (ref: SourceReference) => void;
}

const STUDIO_TABS: ReadonlyArray<{
  key: StudyStudioTab;
  label: string;
  task?: StudyTaskKind;
  icon: typeof FileText;
}> = [
  { key: 'summary', label: 'قىسقىچە مەزمۇن', task: 'summarize', icon: FileText },
  { key: 'quiz', label: 'سىناق', task: 'quiz', icon: HelpCircle },
  { key: 'flashcards', label: 'كارتىلار', task: 'flashcards', icon: Layers },
  { key: 'key_points', label: 'مۇھىم نۇقتىلار', task: 'key_points', icon: Table2 },
  { key: 'mindmap', label: 'ئەقلىي خەرىتە', icon: Network },
  { key: 'srs', label: 'تەكرارلاش', icon: RotateCw },
];

const LANGUAGES: SupportedLanguage[] = ['ئۇيغۇرچە', 'ئەرەبچە', 'ئىنگلىزچە'];

/**
 * One-Click Study Studio:
 * Generates 4 Quality-Gated outputs from any document:
 *   1. Concise Summary (with interactive `[مەنبە X]` citations)
 *   2. Interactive Quiz (instant feedback + score)
 *   3. Interactive Flip Flashcards (tap-to-flip deck)
 *   4. Key Takeaways Table (structured RTL table with citation jumps)
 */
export function StudyPage({
  activeTab,
  darkMode,
  documents,
  studyDocId,
  studyCustomText,
  studyTargetLang,
  studyOutput,
  quizItems,
  quizAnswers,
  flashcards,
  keyPoints,
  studySources,
  studyQualityReport,
  notes,
  studySessions,
  noteTitle,
  noteContent,
  mindMap,
  mindMapTopic,
  dueCards,
  srsStats,
  busy,
  onChangeTab,
  onSelectStudyDoc,
  onChangeCustomText,
  onChangeTargetLang,
  onRunStudyTask,
  onRunOneClickStudyPack,
  onSelectQuizAnswer,
  onResetQuizAnswers,
  onChangeNoteTitle,
  onChangeNoteContent,
  onSaveNote,
  onDeleteNote,
  onOpenNote,
  onOpenSession,
  onDeleteSession,
  onExportOutput,
  onExportStudyHtml,
  onChangeMindMapTopic,
  onGenerateMindMap,
  onExportMindMapHtml,
  onReviewSrsCard,
  onDeleteSrsCard,
  previewNextInterval,
  onJumpToReference,
}: StudyPageProps) {
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  const selectedDocTitle =
    documents.find((d) => d.id === studyDocId)?.title ?? null;

  const safeCardIndex = flashcards.length > 0 ? Math.min(cardIndex, flashcards.length - 1) : 0;
  const currentCard = flashcards[safeCardIndex] ?? null;

  const answeredCount = Object.keys(quizAnswers).length;
  const correctCount = quizItems.reduce((acc, q, idx) => {
    const picked = quizAnswers[idx];
    if (!picked) return acc;
    return q.answer.trim().toUpperCase().startsWith(picked.trim().toUpperCase()) ? acc + 1 : acc;
  }, 0);

  const qualityVerified = studyQualityReport ? studyQualityReport.passed : true;
  const qualityWarning = studyQualityReport?.warning ?? null;

  const findReferenceByIndex = (idx?: number): SourceReference | undefined => {
    if (!idx) return undefined;
    return studySources.find((r) => r.source_index === idx) ?? studySources[idx - 1];
  };

  return (
    <div className="space-y-5">
      {/* Compact Due Today Spaced Repetition Banner */}
      {activeTab !== 'srs' && (
        <SrsDueBanner dueCount={srsStats.due_today} onStartReview={() => onChangeTab('srs')} />
      )}

      {/* Studio Control Bar */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              بىر چېكىشلىك ئۆگىنىش ستۇدىيەسى
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              ھۆججىتىڭىزدىن يىغىنچاق، سىناق، ئەستە تۇتۇش كارتىسى ۋە مۇھىم نۇقتىلار جەدۋىلى تۈزۈڭ.
            </p>
          </div>

          <button
            type="button"
            disabled={busy || (studyDocId === null && !studyCustomText.trim())}
            onClick={() => void onRunOneClickStudyPack()}
            className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1565a8] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            <span>بىر چېكىشتە تولۇق بولاق (4 نەتىجە)</span>
          </button>
        </div>

        {/* Document Selector */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <select
            aria-label="ئۆگىنىش ھۆججىتى"
            value={studyDocId ?? ''}
            onChange={(e) => onSelectStudyDoc(e.target.value ? Number(e.target.value) : null)}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
          >
            <option value="">ھۆججەت تاللاڭ...</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title} ({doc.page_count} بەت)
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={
              busy ||
              (activeTab === 'mindmap'
                ? studyDocId === null && !mindMapTopic.trim()
                : activeTab === 'srs'
                  ? true
                  : studyDocId === null && !studyCustomText.trim())
            }
            onClick={() => {
              if (activeTab === 'mindmap') {
                void onGenerateMindMap();
                return;
              }
              const tabCfg = STUDIO_TABS.find((t) => t.key === activeTab);
              if (tabCfg?.task) void onRunStudyTask(tabCfg.task);
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Sparkles className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
            <span>ھازىرقى بۆلەكنى ھاسىل قىلىش</span>
          </button>
        </div>

        {/* Progressive Disclosure: Custom Text & Translation */}
        <details className="group rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span>ئىختىيارىي تېكىست چاپلاش ياكى تەرجىمە قىلىش</span>
            <ChevronDown
              className="h-4 w-4 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-3 space-y-3">
            <textarea
              rows={3}
              value={studyCustomText}
              onChange={(e) => onChangeCustomText(e.target.value)}
              placeholder="ئەگەر ھۆججەت ئورنىغا ئۆز تېكىستىڭىزنى ئىشلەتمەكچى بولسىڭىز بۇ يەرگە چاپلاڭ..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="نىشان تىل"
                value={studyTargetLang}
                onChange={(e) => onChangeTargetLang(e.target.value as SupportedLanguage)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || (studyDocId === null && !studyCustomText.trim())}
                onClick={() => {
                  onChangeTab('summary');
                  void onRunStudyTask('translate');
                }}
                className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                تەرجىمە قىلىش
              </button>
            </div>
          </div>
        </details>
      </GlassCard>

      {/* 6-Tab Studio Segmented Bar */}
      <div
        role="tablist"
        aria-label="ئۆگىنىش نەتىجە تۈرلىرى"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
      >
        {STUDIO_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          const count =
            tab.key === 'quiz'
              ? quizItems.length
              : tab.key === 'flashcards'
                ? flashcards.length
                : tab.key === 'key_points'
                  ? keyPoints.length
                  : tab.key === 'mindmap'
                    ? mindMap?.node_count ?? 0
                    : tab.key === 'srs'
                      ? srsStats.due_today
                      : studyOutput
                        ? 1
                        : 0;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeTab(tab.key)}
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                  : 'border-slate-200/80 bg-white/80 text-slate-700 hover:bg-white dark:border-slate-800 dark:bg-slate-900/75 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
              {count > 0 && (
                <span className="tabular-nums opacity-85">({count})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Studio Tab Content */}
      <GlassCard padding="md" className="space-y-4">
        {/* TAB 1: Concise Summary */}
        {activeTab === 'summary' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">قىسقىچە مەزمۇن</h2>
              {(studyOutput || quizItems.length > 0 || flashcards.length > 0 || keyPoints.length > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {studyOutput && (
                    <button
                      type="button"
                      onClick={onExportOutput}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Markdown</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onExportStudyHtml}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
                    <span>مۇستەقىل HTML</span>
                  </button>
                </div>
              )}
            </div>

            {studyOutput ? (
              <>
                <InlineCitedText
                  text={studyOutput}
                  references={studySources}
                  onJumpToReference={onJumpToReference}
                  className="text-sm leading-[1.85] text-slate-800 dark:text-slate-100"
                />
                {(studySources.length > 0 || !qualityVerified) && (
                  <CitationBadge
                    verified={qualityVerified}
                    warning={qualityWarning}
                    references={studySources}
                    onJumpToReference={onJumpToReference}
                  />
                )}
              </>
            ) : (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                يۇقىرىدىكى «بىر چېكىشتە تولۇق بولاق» ياكى «ھازىرقى بۆلەكنى ھاسىل قىلىش» كۇنۇپكىسىنى
                بېسىپ يىغىنچاق تەييارلاڭ.
              </p>
            )}
          </div>
        )}

        {/* TAB 2: Interactive Quiz */}
        {activeTab === 'quiz' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                ئۆزئارا تەسىرلىك سىناق
              </h2>
              {quizItems.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold tabular-nums text-[#1565a8] dark:text-sky-400">
                    نەتىجە: {correctCount} / {answeredCount} ({quizItems.length} سوئال)
                  </span>
                  <button
                    type="button"
                    onClick={onResetQuizAnswers}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>قايتا باشلاش</span>
                  </button>
                </div>
              )}
            </div>

            {quizItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                تېخى سىناق تۈزۈلمىدى.
              </p>
            ) : (
              <div className="space-y-4">
                {quizItems.map((q, qIdx) => {
                  const chosen = quizAnswers[qIdx];
                  const isAnswered = Boolean(chosen);
                  return (
                    <div
                      key={qIdx}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                      <p className="uyghur-prose text-sm font-bold leading-[1.8] text-slate-900 dark:text-white">
                        {qIdx + 1}. {q.question}
                      </p>
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {q.options.map((optText, optIdx) => {
                          const letterMatch = optText.trim().match(/^([A-D])[).:\-\s]/i);
                          const letter = letterMatch
                            ? letterMatch[1].toUpperCase()
                            : String.fromCharCode(65 + optIdx);
                          const displayText = letterMatch ? optText : `${letter}. ${optText}`;
                          const isSelected = chosen === letter;
                          const isCorrectOption = q.answer.trim().toUpperCase().startsWith(letter);
                          let style =
                            'border-slate-200 bg-white text-slate-800 hover:border-[#1565a8]/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
                          if (isAnswered) {
                            if (isCorrectOption) {
                              style =
                                'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200';
                            } else if (isSelected) {
                              style =
                                'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-600 dark:bg-rose-950/50 dark:text-rose-200';
                            }
                          }
                          return (
                            <button
                              key={`${qIdx}-${letter}`}
                              type="button"
                              onClick={() => onSelectQuizAnswer(qIdx, letter)}
                              className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-right text-xs font-semibold transition-colors ${style}`}
                            >
                              <span>{displayText}</span>
                              {isAnswered && isCorrectOption && (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              )}
                              {isAnswered && isSelected && !isCorrectOption && (
                                <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {isAnswered && q.explanation && (
                        <p className="uyghur-prose mt-3 text-xs leading-[1.8] text-slate-600 dark:text-slate-300">
                          چۈشەندۈرۈش: {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Interactive Flip Flashcards */}
        {activeTab === 'flashcards' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                ئەستە تۇتۇش كارتىلىرى
              </h2>
              {flashcards.length > 0 && (
                <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  {safeCardIndex + 1} / {flashcards.length}
                </span>
              )}
            </div>

            {!currentCard ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                تېخى كارتا ھاسىل قىلىنمىدى.
              </p>
            ) : (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setCardFlipped((v) => !v)}
                  className="flex min-h-[196px] w-full flex-col items-center justify-center rounded-2xl border border-[#1565a8]/30 bg-gradient-to-br from-sky-50/90 to-white p-6 text-center transition-all hover:border-[#1565a8] dark:border-sky-700/50 dark:from-slate-900 dark:to-sky-950/30"
                >
                  <span className="mb-2 text-[11px] font-semibold text-[#1565a8] dark:text-sky-400">
                    {cardFlipped ? 'جاۋاب (ئارقا يۈزى)' : 'سوئال / ئۇقۇم (ئالدى يۈزى)'}
                  </span>
                  <p className="uyghur-prose max-w-xl text-base font-bold text-slate-900 dark:text-white">
                    {cardFlipped ? currentCard.back : currentCard.front}
                  </p>
                  <span className="mt-4 text-[11px] text-slate-400 dark:text-slate-500">
                    كارتىنى ئۆرۈش ئۈچۈن بېسىڭ
                  </span>
                </button>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={safeCardIndex === 0}
                    onClick={() => {
                      setCardFlipped(false);
                      setCardIndex((i) => Math.max(0, i - 1));
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    <span>ئالدىنقى</span>
                  </button>

                  {currentCard.source_index &&
                    (() => {
                      const ref = findReferenceByIndex(currentCard.source_index);
                      if (!ref) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => onJumpToReference(ref)}
                          className="text-xs font-semibold text-[#1565a8] hover:underline dark:text-sky-400"
                        >
                          [مەنبە {currentCard.source_index}] نى كۆرۈش
                        </button>
                      );
                    })()}

                  <button
                    type="button"
                    disabled={safeCardIndex >= flashcards.length - 1}
                    onClick={() => {
                      setCardFlipped(false);
                      setCardIndex((i) => Math.min(flashcards.length - 1, i + 1));
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <span>كېيىنكى</span>
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Key Takeaways Table */}
        {activeTab === 'key_points' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              مۇھىم نۇقتىلار جەدۋىلى
            </h2>

            {keyPoints.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                تېخى مۇھىم نۇقتىلار جەدۋىلى تۈزۈلمىدى.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-2.5 pl-3 font-semibold">تېما / ئۇقۇم</th>
                      <th className="py-2.5 pl-3 font-semibold">مۇھىم خۇلاسە</th>
                      <th className="py-2.5 font-semibold">مەنبە</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {keyPoints.map((row, idx) => {
                      const ref = findReferenceByIndex(row.source_index);
                      return (
                        <tr key={idx}>
                          <td className="py-3 pl-3 font-bold text-slate-900 dark:text-white">
                            {row.topic}
                          </td>
                          <td className="uyghur-prose py-3 pl-3 text-slate-700 dark:text-slate-300">
                            <span className="block">{row.key_point}</span>
                            {row.evidence && (
                              <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                                {row.evidence}
                              </span>
                            )}
                          </td>
                          <td className="py-3 whitespace-nowrap">
                            {ref ? (
                              <button
                                type="button"
                                onClick={() => onJumpToReference(ref)}
                                className="inline-flex min-h-[34px] items-center rounded-lg border border-[#1565a8]/30 bg-sky-50 px-2.5 text-xs font-semibold text-[#0c4a6e] hover:bg-sky-100 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-300"
                              >
                                [مەنبە {row.source_index}]
                              </button>
                            ) : (
                              <span className="text-slate-400">
                                {row.source_index ? `[مەنبە ${row.source_index}]` : '—'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: Auto Mind Map Visualizer (Pure Offline RTL SVG) */}
        {activeTab === 'mindmap' && (
          <MindMapViewer
            mindMap={mindMap}
            topicInput={mindMapTopic}
            selectedDocTitle={selectedDocTitle}
            busy={busy}
            darkMode={darkMode}
            onChangeTopic={onChangeMindMapTopic}
            onGenerate={onGenerateMindMap}
            onExportHtml={onExportMindMapHtml}
            onJumpToReference={onJumpToReference}
          />
        )}

        {/* TAB 6: Local Spaced Repetition Daily Review (SM-2) */}
        {activeTab === 'srs' && (
          <SrsDailyReviewPanel
            dueCards={dueCards}
            stats={srsStats}
            onReviewCard={onReviewSrsCard}
            onDeleteCard={onDeleteSrsCard}
            previewNextInterval={previewNextInterval}
          />
        )}
      </GlassCard>

      {/* Progressive Disclosure: Notes & Study History */}
      <details className="group rounded-2xl border border-slate-200/80 bg-white/75 p-4 text-slate-900 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/65 dark:text-slate-100">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <span>
            شەخسىي خاتىرىلەر ({notes.length}) ۋە ئۆگىنىش تارىخى ({studySessions.length})
          </span>
          <ChevronDown
            className="h-4 w-4 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="mt-4 grid grid-cols-1 gap-5 border-t border-slate-200/70 pt-4 dark:border-slate-800/70 lg:grid-cols-2">
          {/* Quick Note Editor & Saved Notes */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">يېڭى خاتىرە يېزىش</h3>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => onChangeNoteTitle(e.target.value)}
              placeholder="خاتىرە ماۋزۇسى..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            />
            <textarea
              rows={2}
              value={noteContent}
              onChange={(e) => onChangeNoteContent(e.target.value)}
              placeholder="خاتىرە مەزمۇنى..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={!noteContent.trim()}
              onClick={() => void onSaveNote()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white hover:bg-[#0f4f85] disabled:opacity-40 dark:bg-sky-500 dark:text-slate-950"
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>خاتىرىنى ساقلاش</span>
            </button>

            <div className="space-y-2 pt-2">
              {notes.slice(0, 6).map((note) => (
                <MiniCard
                  key={note.id}
                  icon={<FileText className="h-4 w-4" />}
                  title={note.title}
                  description={note.content}
                  status="خاتىرە"
                  onClick={() => {
                    onOpenNote(note);
                    onChangeTab('summary');
                  }}
                  actionSlot={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteNote(note.id);
                      }}
                      aria-label="ئۆچۈرۈش"
                      className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  }
                />
              ))}
            </div>
          </div>

          {/* Saved Study Sessions */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">ساقلانغان ئۆگىنىشلەر</h3>
            {studySessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">تارىخ يوق.</p>
            ) : (
              studySessions.slice(0, 8).map((session) => (
                <MiniCard
                  key={session.id}
                  icon={<GraduationCap className="h-4 w-4" />}
                  title={session.title}
                  description={session.output_text}
                  status={session.kind}
                  statusTone="accent"
                  onClick={() => {
                    onOpenSession(session);
                    if (session.kind === 'quiz') onChangeTab('quiz');
                    else if (session.kind === 'flashcards') onChangeTab('flashcards');
                    else if (session.kind === 'key_points') onChangeTab('key_points');
                    else onChangeTab('summary');
                  }}
                  actionSlot={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteSession(session.id);
                      }}
                      aria-label="ئۆچۈرۈش"
                      className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  }
                />
              ))
            )}
          </div>
        </div>
      </details>
    </div>
  );
}
