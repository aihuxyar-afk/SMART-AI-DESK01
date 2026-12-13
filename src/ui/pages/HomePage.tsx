import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  FileText,
  GraduationCap,
  HelpCircle,
  Layers,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { PageKey } from '../../hooks/useSettings';
import type { StudyTaskKind } from '../../hooks/useStudy';
import type { DashboardStats, DocumentItem, JobRunItem } from '../../types/smartDesk';
import { GlassCard, MiniCard } from '../components/GlassCard';
import { SrsDueBanner } from '../components/SrsDailyReviewPanel';

export interface HomePageProps {
  documents: DocumentItem[];
  stats: DashboardStats;
  jobRuns: JobRunItem[];
  srsDueCount: number;
  busy: boolean;
  onQuickAsk: (question: string) => Promise<void>;
  onUploadAndOpen: (files: FileList | null) => Promise<void>;
  onImportSampleAndOpen: () => Promise<void>;
  onOpenAnalyzer: (docId: number) => void;
  onOpenStudy: (docId?: number | null, autoTask?: StudyTaskKind | 'pack') => void;
  onStartDailyReview: () => void;
  onNavigate: (page: PageKey) => void;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'يەرلىك ھۆججەت';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Progressive-Disclosure Home Workspace:
 * Focused strictly on the top 3 user actions:
 *   1. Ask / Search & Upload Hero Bar
 *   2. Recent Documents (strict 3-data-point MiniCards)
 *   3. Quick Study Studio Actions
 * Technical metrics & job logs are tucked inside an expandable disclosure panel.
 */
export function HomePage({
  documents,
  stats,
  jobRuns,
  srsDueCount,
  busy,
  onQuickAsk,
  onUploadAndOpen,
  onImportSampleAndOpen,
  onOpenAnalyzer,
  onOpenStudy,
  onStartDailyReview,
  onNavigate,
}: HomePageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPrompt, setQuickPrompt] = useState('');

  const recentDocs = documents.slice(0, 6);
  const primaryDocId = recentDocs[0]?.id ?? null;

  const submitQuickAsk = async (): Promise<void> => {
    const clean = quickPrompt.trim();
    if (!clean || busy) return;
    setQuickPrompt('');
    await onQuickAsk(clean);
  };

  return (
    <div className="space-y-6">
      {/* Compact Spaced Repetition Due Today Banner */}
      <SrsDueBanner dueCount={srsDueCount} onStartReview={onStartDailyReview} />

      {/* 1. Primary Action: Ask / Search & Upload Hero Bar */}
      <GlassCard padding="lg">
        <div className="max-w-3xl">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            ئەقلىي بىلىم بوشلۇقىڭىزغا خۇش كەپسىز
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            ھۆججەت يۈكلەڭ، مەنبەلىك سوئال سوراڭ ياكى بىر چېكىش بىلەن ئۆگىنىش ماتېرىيالى تەييارلاڭ.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuickAsk();
          }}
          className="mt-5 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder={
                primaryDocId !== null
                  ? 'ھۆججىتىڭىزدىن مەنبەلىك سوئال سوراڭ...'
                  : 'ئۇيغۇرچە سوئال سوراڭ ياكى ئىزدەڭ...'
              }
              className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white pr-10 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:focus:border-sky-400"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !quickPrompt.trim()}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1565a8] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <span>سوراش</span>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            className="hidden"
            onChange={(e) => {
              void onUploadAndOpen(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-[#1565a8]/50 hover:text-[#1565a8] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:border-sky-500/50 dark:hover:text-sky-300"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>ھۆججەت يۈكلەش (PDF / DOCX / TXT)</span>
          </button>

          {documents.length === 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onImportSampleAndOpen()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Sparkles className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
              <span>ئۈلگە ھۆججەت بىلەن سىناش</span>
            </button>
          )}
        </div>
      </GlassCard>

      {/* 2. Recent Documents (Strict 3-Data-Point MiniCards) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">يېقىنقى ھۆججەتلەر</h2>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="text-xs font-semibold text-[#1565a8] hover:underline dark:text-sky-400"
          >
            بارلىقى ({stats.documents})
          </button>
        </div>

        {recentDocs.length === 0 ? (
          <GlassCard padding="md" className="text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              تېخى ھۆججەت يۈكلەنمىدى
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              PDF، DOCX ياكى TXT ھۆججەت يۈكلەپ تورسىز تەھلىل ۋە مەنبەلىك سوئال-جاۋابنى باشلاڭ.
            </p>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentDocs.map((doc) => (
              <MiniCard
                key={doc.id}
                icon={<FileText className="h-4 w-4" />}
                title={doc.title}
                description={`${doc.file_type.toUpperCase()} · ${formatFileSize(doc.file_size)}`}
                status={`${doc.page_count} بەت`}
                statusTone="accent"
                onClick={() => onOpenAnalyzer(doc.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 3. Quick Study Studio Actions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            تېز ئۆگىنىش ھەرىكەتلىرى
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('study')}
            className="text-xs font-semibold text-[#1565a8] hover:underline dark:text-sky-400"
          >
            ئۆگىنىش ستۇدىيەسىگە كىرىش
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MiniCard
            icon={<GraduationCap className="h-4 w-4" />}
            title="تولۇق ئۆگىنىش بولىقى"
            description="يىغىنچاق + سىناق + كارتا + جەدۋەل"
            status="بىر چېكىش"
            statusTone="success"
            onClick={() => onOpenStudy(primaryDocId, primaryDocId !== null ? 'pack' : undefined)}
          />
          <MiniCard
            icon={<HelpCircle className="h-4 w-4" />}
            title="ئۆزئارا تەسىرلىك سىناق"
            description="ئاپتوماتىك سوئال ۋە توغرا جاۋاب تەكشۈرۈش"
            status="تەييار"
            statusTone="accent"
            onClick={() => onOpenStudy(primaryDocId, primaryDocId !== null ? 'quiz' : undefined)}
          />
          <MiniCard
            icon={<Layers className="h-4 w-4" />}
            title="ئەستە تۇتۇش كارتىلىرى"
            description="ئالدى-ئارقا ئۆرۈلىدىغان ئۆگىنىش كارتىسى"
            status="تەييار"
            statusTone="accent"
            onClick={() =>
              onOpenStudy(primaryDocId, primaryDocId !== null ? 'flashcards' : undefined)
            }
          />
        </div>
      </section>

      {/* Progressive Disclosure: Secondary Workspace Summary & Recent Activity */}
      <details className="group rounded-2xl border border-slate-200/80 bg-white/70 p-4 text-slate-900 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/60 dark:text-slate-100">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span>تەپسىلىي خىزمەت خاتىرىسى ۋە سانلىق مەلۇماتلار</span>
          <ChevronDown
            className="h-4 w-4 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="mt-4 space-y-4 border-t border-slate-200/70 pt-4 dark:border-slate-800/70">
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <span className="block text-slate-500 dark:text-slate-400">ھۆججەتلەر</span>
              <span className="mt-0.5 block text-base font-bold tabular-nums">{stats.documents}</span>
            </div>
            <div>
              <span className="block text-slate-500 dark:text-slate-400">ئىندېكس بۆلەكلىرى</span>
              <span className="mt-0.5 block text-base font-bold tabular-nums">{stats.chunks}</span>
            </div>
            <div>
              <span className="block text-slate-500 dark:text-slate-400">سۆھبەتلەر</span>
              <span className="mt-0.5 block text-base font-bold tabular-nums">
                {stats.conversations}
              </span>
            </div>
            <div>
              <span className="block text-slate-500 dark:text-slate-400">ئۆگىنىش / خاتىرە</span>
              <span className="mt-0.5 block text-base font-bold tabular-nums">
                {stats.study_sessions + stats.notes}
              </span>
            </div>
          </div>

          {jobRuns.length > 0 && (
            <div className="divide-y divide-slate-200/60 text-xs dark:divide-slate-800/60">
              {jobRuns.slice(0, 5).map((job) => (
                <div key={job.job_id} className="flex items-center justify-between gap-3 py-2">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                    {job.output_summary || job.input_summary || job.task_type}
                  </span>
                  <span
                    className={`shrink-0 font-semibold ${
                      job.status === 'DONE'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {job.status === 'DONE' ? 'تاماملاندى' : job.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
