import { useRef, useState } from 'react';
import {
  BookMarked,
  Check,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { GlossaryTermItem, NewGlossaryTermInput } from '../../types/smartDesk';
import { GlassCard } from './GlassCard';

export interface GlossaryManagerPanelProps {
  terms: GlossaryTermItem[];
  query: string;
  onSearch: (q: string) => Promise<void>;
  onSaveTerm: (input: NewGlossaryTermInput) => Promise<boolean>;
  onDeleteTerm: (termId: number) => Promise<void>;
  onExportJson: () => Promise<void>;
  onImportJson: (file: File) => Promise<{ imported: number; updated: number } | null>;
}

/**
 * Custom Uyghur Glossary Guard Manager:
 * Allows defining strict source -> Uyghur term pairs (e.g., `Cache -> غەملەك`),
 * toggling active rules, editing/deleting, and importing/exporting JSON offline.
 */
export function GlossaryManagerPanel({
  terms,
  query,
  onSearch,
  onSaveTerm,
  onDeleteTerm,
  onExportJson,
  onImportJson,
}: GlossaryManagerPanelProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceTerm, setSourceTerm] = useState('');
  const [targetTerm, setTargetTerm] = useState('');
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [editingSource, setEditingSource] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resetForm = (): void => {
    setSourceTerm('');
    setTargetTerm('');
    setCategory('');
    setNotes('');
    setEditingSource(null);
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!sourceTerm.trim() || !targetTerm.trim()) return;
    const ok = await onSaveTerm({
      source_term: sourceTerm.trim(),
      target_term: targetTerm.trim(),
      category: category.trim(),
      notes: notes.trim(),
      enabled: true,
    });
    if (ok) {
      setNotice(
        editingSource
          ? `«${sourceTerm.trim()}» ئاتالغۇسى يېڭىلاندى.`
          : `«${sourceTerm.trim()} → ${targetTerm.trim()}» لوغەتكە قوشۇلدى.`,
      );
      resetForm();
    }
  };

  const startEdit = (item: GlossaryTermItem): void => {
    setSourceTerm(item.source_term);
    setTargetTerm(item.target_term);
    setCategory(item.category ?? '');
    setNotes(item.notes ?? '');
    setEditingSource(item.source_term);
    setNotice(null);
  };

  const toggleEnabled = async (item: GlossaryTermItem): Promise<void> => {
    await onSaveTerm({
      source_term: item.source_term,
      target_term: item.target_term,
      category: item.category,
      notes: item.notes,
      enabled: !item.enabled,
    });
  };

  const handleImportFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const result = await onImportJson(file);
    if (result) {
      setNotice(
        `لوغەت كىرگۈزۈلدى: ${result.imported} يېڭى قوشۇلدى، ${result.updated} يېڭىلاندى.`,
      );
    } else {
      setNotice('ئىناۋەتلىك لوغەت JSON ھۆججىتى تاللاڭ.');
    }
  };

  const activeCount = terms.filter((t) => t.enabled).length;

  return (
    <div className="space-y-5">
      {/* Header & JSON Import/Export */}
      <GlassCard padding="md" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#1565a8] dark:bg-slate-800 dark:text-sky-400"
              aria-hidden="true"
            >
              <BookMarked className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                ئۇيغۇرچە ئاتالغۇلار قوغدىغۇچى (Glossary Guard)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                بۇ يەردە بېكىتىلگەن ئاتالغۇلار بارلىق AI جاۋابلىرىدا بىردەك ئىشلىتىلىدۇ ۋە تەكشۈرۈش
                قاپقىقى تەرىپىدىن كاپالەتلەندۈرۈلىدۇ · ئاكتىپ:{' '}
                <span className="font-semibold tabular-nums">{activeCount}</span> /{' '}
                <span className="tabular-nums">{terms.length}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onExportJson()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>JSON چىقىرىش</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                void handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>JSON كىرگۈزۈش</span>
            </button>
          </div>
        </div>

        {/* Add / Edit Term Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="grid grid-cols-1 gap-2.5 border-t border-slate-200/70 pt-4 dark:border-slate-800/70 sm:grid-cols-12"
        >
          <input
            type="text"
            value={sourceTerm}
            onChange={(e) => setSourceTerm(e.target.value)}
            placeholder="ئەسلى ئاتالغۇ (مەسىلەن: Cache)"
            dir="auto"
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 sm:col-span-3"
          />
          <input
            type="text"
            value={targetTerm}
            onChange={(e) => setTargetTerm(e.target.value)}
            placeholder="ئۇيغۇرچە قارشىلىقى (مەسىلەن: غەملەك)"
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 sm:col-span-3"
          />
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="تۈرى (ئىختىيارىي: كومپيۇتېر)"
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 sm:col-span-2"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="قىسقىچە ئىزاھات (ئىختىيارىي)"
            className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 sm:col-span-2"
          />
          <div className="flex items-center gap-1.5 sm:col-span-2">
            <button
              type="submit"
              disabled={!sourceTerm.trim() || !targetTerm.trim()}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1565a8] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-40 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              {editingSource ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{editingSource ? 'يېڭىلاش' : 'قوشۇش'}</span>
            </button>
            {editingSource && (
              <button
                type="button"
                onClick={resetForm}
                aria-label="بىكار قىلىش"
                className="inline-flex min-h-[44px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        {notice && (
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{notice}</p>
        )}
      </GlassCard>

      {/* Search & Terms Table */}
      <GlassCard padding="md" className="space-y-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => void onSearch(e.target.value)}
            placeholder="ئاتالغۇلار ئىچىدە ئىزدەش..."
            className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pr-10 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
          />
        </div>

        {terms.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            تېخى ئاتالغۇ قوشۇلمىدى. مەسىلەن: <strong dir="ltr">Cache → غەملەك</strong> ياكى{' '}
            <strong dir="ltr">Framework → رامكا</strong> قوشۇپ سىناپ بېقىڭ.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pl-3 font-semibold">ئەسلى ئاتالغۇ</th>
                  <th className="py-2.5 pl-3 font-semibold">ئۇيغۇرچە قارشىلىقى</th>
                  <th className="py-2.5 pl-3 font-semibold">تۈر / ئىزاھات</th>
                  <th className="py-2.5 pl-3 font-semibold">ھالەت</th>
                  <th className="py-2.5 font-semibold">مەشغۇلات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {terms.map((item) => (
                  <tr key={item.id} className={item.enabled ? '' : 'opacity-60'}>
                    <td dir="auto" className="py-3 pl-3 font-mono font-semibold text-slate-900 dark:text-white">
                      {item.source_term}
                    </td>
                    <td className="py-3 pl-3 font-bold text-[#1565a8] dark:text-sky-400">
                      {item.target_term}
                    </td>
                    <td className="py-3 pl-3 text-slate-600 dark:text-slate-300">
                      {[item.category, item.notes].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-3 pl-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void toggleEnabled(item)}
                        className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                          item.enabled
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {item.enabled ? 'ئاكتىپ' : 'تاقاق'}
                      </button>
                    </td>
                    <td className="py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          aria-label="تەھرىرلەش"
                          title="تەھرىرلەش"
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#1565a8] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteTerm(item.id)}
                          aria-label="ئۆچۈرۈش"
                          title="ئۆچۈرۈش"
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
