import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BookMarked,
  BookOpen,
  Download,
  FileSearch,
  FileText,
  GitCompare,
  Home,
  MessageSquarePlus,
  Moon,
  Network,
  RotateCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { PageKey } from '../../hooks/useSettings';
import type { DocumentItem } from '../../types/smartDesk';

export interface CommandPaletteProps {
  open: boolean;
  darkMode: boolean;
  documents: DocumentItem[];
  srsDueCount: number;
  glossaryCount: number;
  onClose: () => void;
  onNavigate: (page: PageKey) => void;
  onOpenDocument: (docId: number) => void;
  onNewChat: () => void;
  onToggleTheme: () => void;
  onExportBackup: () => void;
  onStartDailyReview: () => void;
  onOpenGlossary: () => void;
  onOpenCompareDocs: () => void;
  onOpenMindMap: () => void;
}

interface PaletteEntry {
  id: string;
  group: 'تېز ھەرىكەتلەر' | 'بەتلەر' | 'ھۆججەتلەر';
  title: string;
  subtitle: string;
  keywords: string;
  icon: ReactNode;
  run: () => void;
}

function fuzzyMatchScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const hay = target.toLowerCase();
  const directIdx = hay.indexOf(q);
  if (directIdx >= 0) {
    return 100 - Math.min(directIdx, 50);
  }
  // Subsequence fuzzy score
  let qi = 0;
  let score = 0;
  for (let i = 0; i < hay.length && qi < q.length; i++) {
    if (hay[i] === q[qi]) {
      qi++;
      score += 2;
    }
  }
  return qi === q.length ? score : 0;
}

/**
 * Global Keyboard-First RTL Command Palette (`Ctrl+K` / `Cmd+K`):
 * Instant fuzzy search across Quick Actions, Navigation Pages, and Local Documents
 * with full ArrowUp / ArrowDown / Enter / Esc keyboard navigation.
 */
export function CommandPalette({
  open,
  darkMode,
  documents,
  srsDueCount,
  glossaryCount,
  onClose,
  onNavigate,
  onOpenDocument,
  onNewChat,
  onToggleTheme,
  onExportBackup,
  onStartDailyReview,
  onOpenGlossary,
  onOpenCompareDocs,
  onOpenMindMap,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const actions: PaletteEntry[] = [
      {
        id: 'act-new-chat',
        group: 'تېز ھەرىكەتلەر',
        title: 'يېڭى AI سۆھبەت باشلاش',
        subtitle: 'بوش سۆھبەت كۆزنىكى ئېچىش',
        keywords: 'new chat سۆھبەت يېڭى پاراڭ',
        icon: <MessageSquarePlus className="h-4 w-4" />,
        run: onNewChat,
      },
      {
        id: 'act-daily-review',
        group: 'تېز ھەرىكەتلەر',
        title: 'كۈندىلىك تەكرارلاشنى باشلاش (SRS)',
        subtitle:
          srsDueCount > 0
            ? `بۈگۈن تەكرارلاشقا تېگىشلىك ${srsDueCount} كارتا بار`
            : 'تەكرارلاش كارتىلىرىنى كۆرۈش',
        keywords: 'srs daily review flashcards تەكرارلاش كارتا ئەستە تۇتۇش',
        icon: <RotateCw className="h-4 w-4" />,
        run: onStartDailyReview,
      },
      {
        id: 'act-compare-docs',
        group: 'تېز ھەرىكەتلەر',
        title: 'كۆپ ھۆججەت سېلىشتۇرۇش ماترىتساسى',
        subtitle: '2–5 ھۆججەتتىكى ئورتاقلىق، پەرق ۋە زىددىيەتنى تېپىش',
        keywords: 'compare matrix contradiction سېلىشتۇرۇش زىددىيەت پەرق',
        icon: <GitCompare className="h-4 w-4" />,
        run: onOpenCompareDocs,
      },
      {
        id: 'act-mindmap',
        group: 'تېز ھەرىكەتلەر',
        title: 'ئەقلىي خەرىتە (Mind Map) قۇرۇش',
        subtitle: 'ھۆججەت ياكى تېمىدىن ئۆزئارا تەسىرلىك SVG دەرەخ خەرىتىسى ياساش',
        keywords: 'mindmap mind map svg خەرىتە دەرەخ ئەقلىي',
        icon: <Network className="h-4 w-4" />,
        run: onOpenMindMap,
      },
      {
        id: 'act-glossary',
        group: 'تېز ھەرىكەتلەر',
        title: 'ئۇيغۇرچە ئاتالغۇلار لوغىتىنى ئېچىش',
        subtitle: `${glossaryCount} دانە تەڭشەلگەن ئاتالغۇ قوغدىغۇچ`,
        keywords: 'glossary dictionary terms لوغەت ئاتالغۇ تەرجىمە',
        icon: <BookMarked className="h-4 w-4" />,
        run: onOpenGlossary,
      },
      {
        id: 'act-theme',
        group: 'تېز ھەرىكەتلەر',
        title: darkMode ? 'يورۇق كۆرۈنۈشكە ئالماشتۇرۇش' : 'قاراڭغۇ كۆرۈنۈشكە ئالماشتۇرۇش',
        subtitle: 'كۈندۈزلۈك / كېچىلىك كۆرۈنۈش ئۇسلۇبى',
        keywords: 'theme dark light mode تېما قاراڭغۇ يورۇق كۆرۈنۈش',
        icon: darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        run: onToggleTheme,
      },
      {
        id: 'act-backup',
        group: 'تېز ھەرىكەتلەر',
        title: 'زاپاس ھۆججەت چىقىرىش (.smartdesk.json)',
        subtitle: 'بارلىق يەرلىك ھۆججەت ۋە ئۆگىنىش سانلىق مەلۇماتلىرىنى چۈشۈرۈش',
        keywords: 'backup export json smartdesk زاپاس چىقىرىش ساقلاش',
        icon: <Download className="h-4 w-4" />,
        run: onExportBackup,
      },
    ];

    const pages: PaletteEntry[] = [
      {
        id: 'nav-home',
        group: 'بەتلەر',
        title: 'باش بەت',
        subtitle: 'تېز سوئال، يېقىنقى ھۆججەتلەر ۋە كۈندىلىك تەكرارلاش',
        keywords: 'home باش بەت',
        icon: <Home className="h-4 w-4" />,
        run: () => onNavigate('home'),
      },
      {
        id: 'nav-library',
        group: 'بەتلەر',
        title: 'ھۆججەت ئامبىرى',
        subtitle: 'بارلىق يەرلىك PDF / DOCX / TXT ھۆججەتلەر',
        keywords: 'library documents ئامبار ھۆججەتلەر',
        icon: <BookOpen className="h-4 w-4" />,
        run: () => onNavigate('library'),
      },
      {
        id: 'nav-document',
        group: 'بەتلەر',
        title: 'ھۆججەت ئانالىزى',
        subtitle: 'ئىككى بۆلەكلىك ئوقۇغۇچ ۋە مەنبەلىك سوئال-جاۋاب',
        keywords: 'document analyzer reader ئانالىز مەنبە',
        icon: <FileSearch className="h-4 w-4" />,
        run: () => onNavigate('document'),
      },
      {
        id: 'nav-study',
        group: 'بەتلەر',
        title: 'ئۆگىنىش ستۇدىيەسى',
        subtitle: 'يىغىنچاق، سىناق، كارتا، جەدۋەل، ئەقلىي خەرىتە ۋە SRS',
        keywords: 'study studio quiz flashcards ئۆگىنىش سىناق',
        icon: <Sparkles className="h-4 w-4" />,
        run: () => onNavigate('study'),
      },
      {
        id: 'nav-settings',
        group: 'بەتلەر',
        title: 'تەڭشەكلەر',
        subtitle: 'تىل، مودېل، زاپاسلاش ۋە ئۇيغۇرچە لوغەت',
        keywords: 'settings preferences تەڭشەك',
        icon: <Settings className="h-4 w-4" />,
        run: () => onNavigate('settings'),
      },
    ];

    const docItems: PaletteEntry[] = documents.map((doc) => ({
      id: `doc-${doc.id}`,
      group: 'ھۆججەتلەر',
      title: doc.title,
      subtitle: `${doc.file_type.toUpperCase()} · ${doc.page_count} بەت`,
      keywords: `${doc.title} ${doc.file_type} ھۆججەت`,
      icon: <FileText className="h-4 w-4" />,
      run: () => onOpenDocument(doc.id),
    }));

    return [...actions, ...docItems, ...pages];
  }, [
    darkMode,
    documents,
    srsDueCount,
    glossaryCount,
    onNewChat,
    onStartDailyReview,
    onOpenCompareDocs,
    onOpenMindMap,
    onOpenGlossary,
    onToggleTheme,
    onExportBackup,
    onNavigate,
    onOpenDocument,
  ]);

  const filtered = useMemo(() => {
    if (!query.trim()) return allEntries;
    return allEntries
      .map((entry) => ({
        entry,
        score: Math.max(
          fuzzyMatchScore(query, entry.title) * 1.4,
          fuzzyMatchScore(query, entry.subtitle),
          fuzzyMatchScore(query, entry.keywords),
        ),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.entry);
  }, [allEntries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  if (!open) return null;

  const executeEntry = (entry: PaletteEntry | undefined): void => {
    if (!entry) return;
    onClose();
    entry.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx + 1) % filtered.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeEntry(filtered[activeIndex]);
    }
  };

  // Group filtered entries while preserving flat keyboard index order
  const groups: Array<{ name: PaletteEntry['group']; items: Array<{ entry: PaletteEntry; flatIdx: number }> }> = [];
  filtered.forEach((entry, flatIdx) => {
    let grp = groups.find((g) => g.name === entry.group);
    if (!grp) {
      grp = { name: entry.group, items: [] };
      groups.push(grp);
    }
    grp.items.push({ entry, flatIdx });
  });

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="تېز بۇيرۇق تاختىسى"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[10vh] backdrop-blur-xs"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-[#1565a8] dark:text-sky-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ھۆججەت، بەت ياكى تېز بۇيرۇق ئىزدەڭ..."
            className="min-h-[38px] flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="تاقاش"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[58vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              «{query}» بويىچە ماس بۇيرۇق ياكى ھۆججەت تېپىلمىدى.
            </div>
          ) : (
            <div className="space-y-3">
              {groups.map((grp) => (
                <div key={grp.name}>
                  <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {grp.name}
                  </div>
                  <div className="space-y-0.5">
                    {grp.items.map(({ entry, flatIdx }) => {
                      const isActive = flatIdx === activeIndex;
                      return (
                        <button
                          key={entry.id}
                          ref={(el) => {
                            itemRefs.current[flatIdx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => executeEntry(entry)}
                          className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 py-2 text-right transition-colors ${
                            isActive
                              ? 'bg-[#1565a8] text-white dark:bg-sky-500 dark:text-slate-950'
                              : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <span
                            className={`shrink-0 ${
                              isActive
                                ? 'text-white dark:text-slate-950'
                                : 'text-[#1565a8] dark:text-sky-400'
                            }`}
                            aria-hidden="true"
                          >
                            {entry.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold">{entry.title}</span>
                            <span
                              className={`block truncate text-[11px] ${
                                isActive
                                  ? 'text-sky-100 dark:text-slate-800'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {entry.subtitle}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quiet Keyboard Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>↑↓ تاللاش · Enter ئىجرا قىلىش · Esc تاقاش</span>
          <span dir="ltr" className="font-mono tabular-nums">
            Ctrl + K
          </span>
        </div>
      </div>
    </div>
  );
}
