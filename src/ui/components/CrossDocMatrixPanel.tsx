import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  FileCode2,
  GitCompare,
  Sparkles,
} from 'lucide-react';
import type {
  ComparisonCategory,
  CrossDocComparisonResult,
  DocumentItem,
  SourceReference,
} from '../../types/smartDesk';
import { CitationBadge } from './CitationBadge';
import { GlassCard } from './GlassCard';

export interface CrossDocMatrixPanelProps {
  documents: DocumentItem[];
  selectedDocIds: number[];
  focusQuestion: string;
  comparison: CrossDocComparisonResult | null;
  busy: boolean;
  onToggleDocId: (docId: number) => void;
  onChangeFocusQuestion: (val: string) => void;
  onRunCompare: () => Promise<void>;
  onExportHtml: () => void;
  onJumpToReference: (ref: SourceReference) => void;
}

const CATEGORY_LABELS: Record<ComparisonCategory, string> = {
  consensus: 'ئورتاق قاراش',
  difference: 'مۇھىم پەرق',
  contradiction: 'بىۋاسىتە زىددىيەت',
};

const CATEGORY_TEXT_TONE: Record<ComparisonCategory, string> = {
  consensus: 'text-emerald-700 dark:text-emerald-400',
  difference: 'text-amber-700 dark:text-amber-400',
  contradiction: 'text-rose-700 dark:text-rose-400',
};

const CATEGORY_ORDER: Record<ComparisonCategory, number> = {
  contradiction: 0,
  difference: 1,
  consensus: 2,
};

/**
 * Cross-Document Comparison & Contradiction Matrix:
 * Select 2–5 documents from the local Library, run the Multi-Agent Quality Gate,
 * and explore a filterable & sortable RTL Matrix where every claim links directly
 * via `[مەنبە X]` to the exact document & chunk.
 */
export function CrossDocMatrixPanel({
  documents,
  selectedDocIds,
  focusQuestion,
  comparison,
  busy,
  onToggleDocId,
  onChangeFocusQuestion,
  onRunCompare,
  onExportHtml,
  onJumpToReference,
}: CrossDocMatrixPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ComparisonCategory>('all');
  const [sortBy, setSortBy] = useState<'category' | 'topic'>('category');

  const counts = useMemo(() => {
    const rows = comparison?.rows ?? [];
    return {
      all: rows.length,
      consensus: rows.filter((r) => r.category === 'consensus').length,
      difference: rows.filter((r) => r.category === 'difference').length,
      contradiction: rows.filter((r) => r.category === 'contradiction').length,
    };
  }, [comparison]);

  const visibleRows = useMemo(() => {
    if (!comparison) return [];
    const filtered =
      categoryFilter === 'all'
        ? comparison.rows
        : comparison.rows.filter((r) => r.category === categoryFilter);
    return [...filtered].sort((a, b) => {
      if (sortBy === 'topic') {
        return a.aspect.localeCompare(b.aspect, 'ug');
      }
      return CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
    });
  }, [comparison, categoryFilter, sortBy]);

  const findReference = (idx?: number): SourceReference | undefined => {
    if (!idx || !comparison) return undefined;
    return (
      comparison.source_references.find((r) => r.source_index === idx) ??
      comparison.source_references[idx - 1]
    );
  };

  const canRun = selectedDocIds.length >= 2 && selectedDocIds.length <= 5 && !busy;

  return (
    <div className="space-y-5">
      {/* Document Multi-Selector (2–5 docs) */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              كۆپ ھۆججەت سېلىشتۇرۇش ۋە زىددىيەت ماترىتساسى
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              ئامباردىن 2 دىن 5 گىچە ھۆججەت تاللاڭ؛ ئورتاق قاراش، پەرق ۋە بىۋاسىتە زىددىيەتلەرنى
              مەنبەلىك ھالدا سېلىشتۇرىدۇ.
            </p>
          </div>
          <span className="text-xs font-semibold tabular-nums text-[#1565a8] dark:text-sky-400">
            تاللانغىنى: {selectedDocIds.length} / 5
          </span>
        </div>

        {documents.length < 2 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            سېلىشتۇرۇش ئۈچۈن ئاز دېگەندە 2 ھۆججەت يۈكلەنگەن بولۇشى كېرەك.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {documents.map((doc) => {
                const selected = selectedDocIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onToggleDocId(doc.id)}
                    aria-pressed={selected}
                    className={`flex min-h-[46px] items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-right text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-[#1565a8] bg-sky-50/90 text-[#0c4a6e] dark:border-sky-500 dark:bg-sky-950/60 dark:text-sky-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{doc.title}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-[11px] font-normal tabular-nums text-slate-500 dark:text-slate-400">
                        {doc.page_count} بەت
                      </span>
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-md border ${
                          selected
                            ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={focusQuestion}
                onChange={(e) => onChangeFocusQuestion(e.target.value)}
                placeholder="ئىختىيارىي سېلىشتۇرۇش نۇقتىسى (مەسىلەن: بىخەتەرلىك ياكى باھا پەرقى)..."
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={!canRun}
                onClick={() => void onRunCompare()}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1565a8] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-40 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>سېلىشتۇرۇش ماترىتساسى قۇرۇش</span>
              </button>
            </div>
          </>
        )}
      </GlassCard>

      {/* Matrix Result */}
      {comparison && (
        <GlassCard padding="md" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {comparison.title}
              </h3>
              {comparison.focus_question && (
                <p className="uyghur-prose mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {comparison.focus_question}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onExportHtml}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileCode2 className="h-4 w-4 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
              <span>مۇستەقىل HTML چىقىرىش</span>
            </button>
          </div>

          {/* Interactive Category Filter + Sort Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-200/70 py-3 dark:border-slate-800/70">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="تۈر سۈزگۈچ">
              {(
                [
                  { key: 'all', label: `ھەممىسى (${counts.all})` },
                  { key: 'contradiction', label: `زىددىيەت (${counts.contradiction})` },
                  { key: 'difference', label: `پەرق (${counts.difference})` },
                  { key: 'consensus', label: `ئورتاق قاراش (${counts.consensus})` },
                ] as const
              ).map((tab) => {
                const active = categoryFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCategoryFilter(tab.key)}
                    className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                      active
                        ? 'border-[#1565a8] bg-[#1565a8] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSortBy((s) => (s === 'category' ? 'topic' : 'category'))}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تەرتىپ: {sortBy === 'category' ? 'زىددىيەت دەرىجىسى' : 'تېما نامى'}</span>
            </button>
          </div>

          {/* Sortable RTL Comparison Matrix Table */}
          {visibleRows.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              بۇ سۈزگۈچكە ماس كېلىدىغان قۇر تېپىلمىدى.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2.5 pl-3 font-semibold whitespace-nowrap">تۈرى</th>
                    <th className="py-2.5 pl-3 font-semibold">تېما ۋە خۇلاسە</th>
                    {comparison.documents.map((doc) => (
                      <th key={doc.id} className="min-w-[160px] py-2.5 pl-3 font-semibold">
                        {doc.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {visibleRows.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-3 pl-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${CATEGORY_TEXT_TONE[row.category]}`}
                        >
                          {row.category === 'contradiction' && (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{CATEGORY_LABELS[row.category]}</span>
                        </span>
                      </td>
                      <td className="min-w-[200px] py-3 pl-3">
                        <p className="font-bold text-slate-900 dark:text-white">{row.aspect}</p>
                        {row.summary && (
                          <p className="uyghur-prose mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {row.summary}
                          </p>
                        )}
                      </td>
                      {comparison.documents.map((doc) => {
                        const cell =
                          row.cells.find((c) => c.document_id === doc.id) ??
                          row.cells.find((c) => c.document_title === doc.title);
                        const ref = findReference(cell?.source_index);
                        return (
                          <td key={doc.id} className="py-3 pl-3 text-slate-700 dark:text-slate-200">
                            <p className="uyghur-prose">{cell?.stance || '—'}</p>
                            {cell?.source_index &&
                              (ref ? (
                                <button
                                  type="button"
                                  onClick={() => onJumpToReference(ref)}
                                  className="mt-1.5 inline-flex min-h-[30px] items-center rounded-lg border border-[#1565a8]/30 bg-sky-50 px-2 text-[11px] font-semibold text-[#0c4a6e] hover:bg-sky-100 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-300"
                                >
                                  [مەنبە {cell.source_index}]
                                </button>
                              ) : (
                                <span className="mt-1 block text-[11px] text-slate-400">
                                  [مەنبە {cell.source_index}]
                                </span>
                              ))}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <CitationBadge
            verified={comparison.quality_report ? comparison.quality_report.passed : true}
            warning={comparison.quality_report?.warning ?? null}
            references={comparison.source_references}
            onJumpToReference={onJumpToReference}
          />
        </GlassCard>
      )}

      {!comparison && documents.length >= 2 && (
        <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-slate-800">
          <GitCompare className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            يۇقىرىدىن 2–5 ھۆججەتنى تاللاپ «سېلىشتۇرۇش ماترىتساسى قۇرۇش» كۇنۇپكىسىنى بېسىڭ.
          </p>
        </div>
      )}
    </div>
  );
}
