import { useEffect, useRef } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  Download,
  FileCode2,
  FileText,
  GraduationCap,
  Network,
  Search,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { StudyTaskKind } from '../../hooks/useStudy';
import type {
  ChunkItem,
  DocumentItem,
  GroundedAnswer,
  SourceReference,
} from '../../types/smartDesk';
import { CitationBadge, InlineCitedText } from '../components/CitationBadge';
import { GlassCard } from '../components/GlassCard';

export interface DocumentPageProps {
  documents: DocumentItem[];
  selectedDocId: number | null;
  activeDoc: DocumentItem | null;
  docChunks: ChunkItem[];
  activeChunk: ChunkItem | null;
  activeChunkIndex: number;
  highlightedChunkId: number | null;
  mobileReaderOpen: boolean;
  localChunkQuery: string;
  docQuestion: string;
  groundedResult: GroundedAnswer | null;
  busy: boolean;
  onSelectDoc: (docId: number) => void;
  onSearchChunks: (query: string) => Promise<void>;
  onSelectChunkIndex: (idx: number) => void;
  onSetMobileReaderOpen: (open: boolean) => void;
  onChangeQuestion: (q: string) => void;
  onAskDocument: () => Promise<void>;
  onJumpToReference: (ref: SourceReference) => void;
  onOpenStudyForDoc: (docId: number, autoTask?: StudyTaskKind | 'pack' | 'mindmap') => void;
  onUploadFiles: (files: FileList | null) => Promise<void>;
  onImportSample: () => Promise<void>;
  onSaveAnswerNote: () => Promise<void>;
  onExportAnswer: () => void;
  onExportAnswerHtml: () => void;
}

interface ReaderBodyProps {
  docChunks: ChunkItem[];
  activeChunkIndex: number;
  highlightedChunkId: number | null;
  localChunkQuery: string;
  onSearchChunks: (query: string) => Promise<void>;
  onSelectChunkIndex: (idx: number) => void;
}

function DocumentReaderBody({
  docChunks,
  activeChunkIndex,
  highlightedChunkId,
  localChunkQuery,
  onSearchChunks,
  onSelectChunkIndex,
}: ReaderBodyProps) {
  const chunkElsRef = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    const targetId = highlightedChunkId ?? docChunks[activeChunkIndex]?.id ?? null;
    if (targetId === null) return;
    const el = chunkElsRef.current[targetId];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedChunkId, activeChunkIndex, docChunks]);

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={localChunkQuery}
          onChange={(e) => void onSearchChunks(e.target.value)}
          placeholder="ھۆججەت ئىچىدە تورسىز ئىزدەش..."
          className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pr-9 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
        />
      </div>

      {docChunks.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          ماس كېلىدىغان بۆلەك تېپىلمىدى.
        </p>
      ) : (
        <div className="max-h-[58vh] space-y-2.5 overflow-y-auto pl-1 lg:max-h-[64vh]">
          {docChunks.map((chunk, idx) => {
            const isHighlighted = highlightedChunkId === chunk.id;
            const isActive = idx === activeChunkIndex;
            return (
              <button
                key={chunk.id}
                ref={(node) => {
                  chunkElsRef.current[chunk.id] = node;
                }}
                type="button"
                onClick={() => onSelectChunkIndex(idx)}
                className={`block w-full rounded-xl border p-3.5 text-right transition-all ${
                  isHighlighted
                    ? 'border-[#1565a8] bg-sky-50/90 ring-2 ring-[#1565a8]/40 dark:border-sky-400 dark:bg-sky-950/60 dark:ring-sky-400/35'
                    : isActive
                      ? 'border-slate-300 bg-slate-50/90 dark:border-slate-700 dark:bg-slate-800/80'
                      : 'border-slate-200/70 bg-white/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="text-[#1565a8] dark:text-sky-400">
                    بۆلەك #{chunk.chunk_index + 1}
                    {isHighlighted ? ' · مەنبە نىشانى' : ''}
                  </span>
                  <span dir="ltr" className="tabular-nums text-slate-500 dark:text-slate-400">
                    بەت {chunk.page_start}–{chunk.page_end}
                  </span>
                </div>
                <p className="uyghur-prose text-[13px] leading-[1.85] text-slate-700 dark:text-slate-200">
                  {chunk.content}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Responsive Split-View Document Workspace:
 * - Desktop: Side-by-side Document Reader + Grounded AI Q&A with exact chunk scroll & highlight
 * - Mobile: Focused AI Q&A + smooth Bottom Sheet Drawer that auto-opens on any `[مەنبە X]` tap
 */
export function DocumentPage({
  documents,
  selectedDocId,
  activeDoc,
  docChunks,
  activeChunk,
  activeChunkIndex,
  highlightedChunkId,
  mobileReaderOpen,
  localChunkQuery,
  docQuestion,
  groundedResult,
  busy,
  onSelectDoc,
  onSearchChunks,
  onSelectChunkIndex,
  onSetMobileReaderOpen,
  onChangeQuestion,
  onAskDocument,
  onJumpToReference,
  onOpenStudyForDoc,
  onUploadFiles,
  onImportSample,
  onSaveAnswerNote,
  onExportAnswer,
  onExportAnswerHtml,
}: DocumentPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (documents.length === 0) {
    return (
      <GlassCard padding="lg" className="text-center">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-[#1565a8] dark:bg-sky-950/60 dark:text-sky-400">
          <FileText className="h-6 w-6" />
        </div>
        <h1 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
          ھۆججەت تەھلىل قىلىش ئۈچۈن ھۆججەت يۈكلەڭ
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          PDF، DOCX ياكى TXT يۈكلەپ، مەنبە بەتلىرىگە بىۋاسىتە سەكرەيدىغان سوئال-جاۋابنى باشلاڭ.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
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
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white hover:bg-[#0f4f85] dark:bg-sky-500 dark:text-slate-950"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>ھۆججەت يۈكلەش</span>
          </button>
          <button
            type="button"
            onClick={() => void onImportSample()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Sparkles className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
            <span>ئۈلگە ھۆججەت</span>
          </button>
        </div>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Document Selector & Actions Bar */}
      <GlassCard padding="sm">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <select
              aria-label="ھۆججەت تاللاش"
              value={selectedDocId ?? ''}
              onChange={(e) => onSelectDoc(Number(e.target.value))}
              className="min-h-[44px] w-full max-w-md rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.page_count} بەت)
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mobile-only trigger to open Document Reader Bottom Sheet */}
            <button
              type="button"
              onClick={() => onSetMobileReaderOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 lg:hidden"
            >
              <BookOpen className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
              <span>ھۆججەت مەزمۇنى ({docChunks.length})</span>
            </button>

            {activeDoc && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenStudyForDoc(activeDoc.id, 'pack')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1565a8]/30 bg-sky-50/80 px-3.5 text-xs font-semibold text-[#0c4a6e] transition-colors hover:bg-sky-100 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-900/50"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  <span>بىر چېكىشتە ئۆگىنىش بولىقى</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudyForDoc(activeDoc.id, 'mindmap')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Network className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
                  <span>ئەقلىي خەرىتە</span>
                </button>
              </>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Desktop Split-View Workspace: Grounded Q&A + Document Reader */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Grounded AI Q&A Column */}
        <GlassCard padding="md" className="flex flex-col gap-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">مەنبەلىك سوئال-جاۋاب</h2>
            {activeDoc && (
              <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {activeDoc.page_count} بەت · {docChunks.length} بۆلەك
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onAskDocument();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={docQuestion}
              onChange={(e) => onChangeQuestion(e.target.value)}
              placeholder="بۇ ھۆججەت ھەققىدە سوئال يېزىڭ..."
              className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={busy || !docQuestion.trim()}
              aria-label="سوراش"
              className="inline-flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">سوراش</span>
            </button>
          </form>

          {groundedResult ? (
            <div className="space-y-4 border-t border-slate-200/70 pt-4 dark:border-slate-800/70">
              <InlineCitedText
                text={groundedResult.answer_text}
                references={groundedResult.source_references}
                onJumpToReference={onJumpToReference}
                className="text-sm text-slate-800 dark:text-slate-100"
              />

              <CitationBadge
                verified={groundedResult.verified}
                warning={groundedResult.warning}
                references={groundedResult.source_references}
                onJumpToReference={onJumpToReference}
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void onSaveAnswerNote()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>خاتىرىگە ساقلاش</span>
                </button>
                <button
                  type="button"
                  onClick={onExportAnswer}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Markdown چۈشۈرۈش</span>
                </button>
                <button
                  type="button"
                  onClick={onExportAnswerHtml}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
                  <span>مۇستەقىل HTML</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ھەر قانداق سوئال سوراڭ — جاۋاب ئىچىدىكى [مەنبە X] بەلگىلىرى بىۋاسىتە ئەسلى بۆلەككە
                سەكرەيدۇ.
              </p>
              {activeChunk && (
                <p className="mt-2 truncate text-[11px] text-slate-400 dark:text-slate-500">
                  ھازىرقى بۆلەك: بەت {activeChunk.page_start}–{activeChunk.page_end}
                </p>
              )}
            </div>
          )}
        </GlassCard>

        {/* Desktop Document Reader Column (Split-View) */}
        <GlassCard padding="md" className="hidden lg:col-span-6 lg:block">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {activeDoc?.title ?? 'ھۆججەت كۆرگۈچ'}
            </h2>
            <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              بۆلەك {activeChunkIndex + 1} / {docChunks.length}
            </span>
          </div>
          <DocumentReaderBody
            docChunks={docChunks}
            activeChunkIndex={activeChunkIndex}
            highlightedChunkId={highlightedChunkId}
            localChunkQuery={localChunkQuery}
            onSearchChunks={onSearchChunks}
            onSelectChunkIndex={onSelectChunkIndex}
          />
        </GlassCard>
      </div>

      {/* Mobile Bottom Sheet Drawer for Document Reader (auto-opens on [مەنبە X] click) */}
      {mobileReaderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ھۆججەت مەنبە كۆرگۈچ"
          className="fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs lg:hidden"
          onClick={() => onSetMobileReaderOpen(false)}
        >
          <div
            className="flex max-h-[82vh] w-full flex-col rounded-t-3xl border-t border-slate-200 bg-white p-4 pb-safe shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {activeDoc?.title ?? 'ھۆججەت كۆرگۈچ'}
                </h2>
                <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  بۆلەك {activeChunkIndex + 1} / {docChunks.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSetMobileReaderOpen(false)}
                aria-label="تاقاش"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <DocumentReaderBody
              docChunks={docChunks}
              activeChunkIndex={activeChunkIndex}
              highlightedChunkId={highlightedChunkId}
              localChunkQuery={localChunkQuery}
              onSearchChunks={onSearchChunks}
              onSelectChunkIndex={onSelectChunkIndex}
            />
          </div>
        </div>
      )}
    </div>
  );
}
