import { useRef } from 'react';
import {
  BookOpen,
  FileText,
  GitCompare,
  GraduationCap,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { UploadNotice } from '../../hooks/useDocuments';
import type { LibraryViewMode } from '../../hooks/useSmartDeskApp';
import type {
  CrossDocComparisonResult,
  DocumentItem,
  SourceReference,
} from '../../types/smartDesk';
import { CrossDocMatrixPanel } from '../components/CrossDocMatrixPanel';
import { GlassCard, MiniCard } from '../components/GlassCard';

export interface LibraryPageProps {
  documents: DocumentItem[];
  docSearch: string;
  uploadNotice: UploadNotice | null;
  viewMode: LibraryViewMode;
  compareDocIds: number[];
  compareFocusQuestion: string;
  comparisonResult: CrossDocComparisonResult | null;
  busy: boolean;
  onChangeViewMode: (mode: LibraryViewMode) => void;
  onSearch: (query: string) => Promise<void>;
  onUploadFiles: (files: FileList | null) => Promise<void>;
  onImportSample: () => Promise<void>;
  onOpenAnalyzer: (docId: number) => void;
  onOpenStudyForDoc: (docId: number) => void;
  onDeleteDoc: (docId: number) => Promise<void>;
  onDismissNotice: () => void;
  onToggleCompareDocId: (docId: number) => void;
  onChangeCompareFocus: (val: string) => void;
  onRunCompare: () => Promise<void>;
  onExportComparisonHtml: () => void;
  onJumpToReference: (ref: SourceReference) => void;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'يەرلىك ھۆججەت';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Clean Local Document Library enforcing strict 3-data-point MiniCard discipline,
 * plus integrated Cross-Document Comparison & Contradiction Matrix mode.
 */
export function LibraryPage({
  documents,
  docSearch,
  uploadNotice,
  viewMode,
  compareDocIds,
  compareFocusQuestion,
  comparisonResult,
  busy,
  onChangeViewMode,
  onSearch,
  onUploadFiles,
  onImportSample,
  onOpenAnalyzer,
  onOpenStudyForDoc,
  onDeleteDoc,
  onDismissNotice,
  onToggleCompareDocId,
  onChangeCompareFocus,
  onRunCompare,
  onExportComparisonHtml,
  onJumpToReference,
}: LibraryPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <GlassCard padding="md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">ھۆججەت ئامبىرى</h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              بارلىق PDF، DOCX ۋە TXT ھۆججەتلەر پەقەت يەرلىك ئۈسكۈنىڭىزدە ئىندېكسلىنىدۇ.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                void onUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>ھۆججەت قوشۇش</span>
            </button>
            <button
              type="button"
              onClick={() => void onImportSample()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Sparkles className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
              <span>ئۈلگە</span>
            </button>
          </div>
        </div>

        {/* Segmented View Switcher: Documents vs Cross-Doc Comparison Matrix */}
        <div
          role="tablist"
          aria-label="ئامبار كۆرۈنۈشى"
          className="mt-4 grid grid-cols-2 gap-2 sm:inline-grid"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'documents'}
            onClick={() => onChangeViewMode('documents')}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
              viewMode === 'documents'
                ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>ھۆججەتلەر ({documents.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'compare'}
            onClick={() => onChangeViewMode('compare')}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors ${
              viewMode === 'compare'
                ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <GitCompare className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>كۆپ ھۆججەت سېلىشتۇرۇش</span>
          </button>
        </div>

        {viewMode === 'documents' && (
          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={docSearch}
              onChange={(e) => void onSearch(e.target.value)}
              placeholder="ھۆججەت نامى بويىچە تورسىز ئىزدەش..."
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-10 pl-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:focus:border-sky-400"
            />
          </div>
        )}
      </GlassCard>

      {/* Upload confirmation banner */}
      {uploadNotice && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs font-semibold text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <span>
            «{uploadNotice.title}»{' '}
            {uploadNotice.duplicate ? 'بۇرۇنلا ساقلانغان' : 'ئۇتۇقلۇق ئىندېكسلاندى'} ·{' '}
            {uploadNotice.pages} بەت · {uploadNotice.chunks} بۆلەك
          </span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="تاقاش"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {viewMode === 'compare' ? (
        <CrossDocMatrixPanel
          documents={documents}
          selectedDocIds={compareDocIds}
          focusQuestion={compareFocusQuestion}
          comparison={comparisonResult}
          busy={busy}
          onToggleDocId={onToggleCompareDocId}
          onChangeFocusQuestion={onChangeCompareFocus}
          onRunCompare={onRunCompare}
          onExportHtml={onExportComparisonHtml}
          onJumpToReference={onJumpToReference}
        />
      ) : documents.length === 0 ? (
        <GlassCard padding="lg" className="text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">ھۆججەت تېپىلمىدى</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            يۇقىرىدىكى «ھۆججەت قوشۇش» كۇنۇپكىسىنى بېسىپ تۇنجى ھۆججىتىڭىزنى يۈكلەڭ.
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {documents.map((doc) => (
            <MiniCard
              key={doc.id}
              icon={<FileText className="h-4 w-4" />}
              title={doc.title}
              description={`${doc.file_type.toUpperCase()} · ${formatFileSize(doc.file_size)}`}
              status={`${doc.page_count} بەت`}
              statusTone="accent"
              onClick={() => onOpenAnalyzer(doc.id)}
              actionSlot={
                <div
                  className="flex items-center gap-1"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onOpenStudyForDoc(doc.id)}
                    title="ئۆگىنىش ستۇدىيەسى"
                    aria-label="ئۆگىنىش ستۇدىيەسى"
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#1565a8] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                  >
                    <GraduationCap className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteDoc(doc.id)}
                    title="ئۆچۈرۈش"
                    aria-label="ئۆچۈرۈش"
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
