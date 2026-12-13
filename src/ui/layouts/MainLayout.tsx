import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Info, Loader2, Search, X } from 'lucide-react';
import type { LiveAgentStageMap, PageKey } from '../../hooks/useSettings';
import type { JobEvent } from '../../types/smartDesk';
import { AgentPipelineStepper } from '../components/AgentPipelineStepper';
import { NAV_DESTINATIONS, Sidebar } from '../components/Sidebar';
import { ThemeToggle } from '../components/ThemeToggle';

export interface MainLayoutProps {
  activePage: PageKey;
  darkMode: boolean;
  busyMsg: string | null;
  agentStages: LiveAgentStageMap;
  lastEvent: JobEvent | null;
  onSelectPage: (page: PageKey) => void;
  onToggleTheme: () => void;
  onClearError: () => void;
  onCancelBusy?: () => void;
  onOpenCommandPalette: () => void;
  children: ReactNode;
}

/**
 * Responsive RTL Application Shell:
 * - Desktop (.exe / Web): Collapsible RTL sidebar + refined glassmorphic workspace canvas
 * - Mobile (.apk / Touch): Compact <= 52px top header + thumb-zone bottom navigation bar (>= 44px targets)
 * - Live Multi-Agent Stepper replaces generic loading spinners whenever the Quality Gate runs
 */
export function MainLayout({
  activePage,
  darkMode,
  busyMsg,
  agentStages,
  lastEvent,
  onSelectPage,
  onToggleTheme,
  onClearError,
  onCancelBusy,
  onOpenCommandPalette,
  children,
}: MainLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showAbout, setShowAbout] = useState(false);

  // Keyboard shortcuts Alt/Ctrl + 1..6 and Esc
  useEffect(() => {
    const pages: PageKey[] = ['home', 'chat', 'library', 'document', 'study', 'settings'];
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setShowAbout(false);
      }
      if ((e.ctrlKey || e.altKey) && e.key >= '1' && e.key <= '6') {
        e.preventDefault();
        onSelectPage(pages[Number(e.key) - 1]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSelectPage]);

  const currentNav = NAV_DESTINATIONS.find((n) => n.key === activePage);
  const hasAgentTelemetry = Object.keys(agentStages).length > 0;

  return (
    <div
      dir="rtl"
      className="flex min-h-screen flex-col bg-[#f4f7fb] text-slate-900 transition-colors dark:bg-[#09101d] dark:text-slate-100 md:flex-row"
    >
      {/* Collapsible Desktop RTL Sidebar */}
      <Sidebar
        activePage={activePage}
        darkMode={darkMode}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onSelectPage={onSelectPage}
        onToggleTheme={onToggleTheme}
        onOpenAbout={() => setShowAbout(true)}
        onOpenCommandPalette={onOpenCommandPalette}
      />

      {/* Main Viewport Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header (<= 52px) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md pt-safe dark:border-slate-800/80 dark:bg-slate-900/90 md:hidden">
          <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
            {currentNav?.label ?? 'SMART AI DESK'}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="تېز ئىزدەش"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Search className="h-4 w-4" />
            </button>
            <ThemeToggle darkMode={darkMode} onToggle={onToggleTheme} compact />
            <button
              type="button"
              onClick={() => setShowAbout(true)}
              aria-label="UyghurAI ھەققىدە"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Live Multi-Agent Stepper / Compact Progress / Error Banner */}
        {(busyMsg || lastEvent?.state === 'FAILED') && (
          <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">
            {busyMsg && hasAgentTelemetry ? (
              <AgentPipelineStepper stages={agentStages} onCancel={onCancelBusy} />
            ) : (
              <div
                role="status"
                className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                  lastEvent?.state === 'FAILED' && !busyMsg
                    ? 'border-rose-300/80 bg-rose-50/90 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-200'
                    : 'border-sky-300/80 bg-sky-50/90 text-sky-900 dark:border-sky-900/70 dark:bg-sky-950/60 dark:text-sky-200'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {busyMsg ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1565a8] dark:text-sky-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <span className="leading-6">
                    {busyMsg ||
                      `[${lastEvent?.error_code || 'ERROR'}] ${lastEvent?.progress_msg ?? ''}`}
                  </span>
                </div>
                {busyMsg && onCancelBusy ? (
                  <button
                    type="button"
                    onClick={onCancelBusy}
                    className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-sky-400/70 bg-white/80 px-3 py-1 text-xs font-semibold text-sky-900 transition-colors hover:bg-white dark:border-sky-700 dark:bg-slate-900/80 dark:text-sky-200"
                  >
                    توختىتىش
                  </button>
                ) : (
                  !busyMsg && (
                    <button
                      type="button"
                      onClick={onClearError}
                      aria-label="تاقاش"
                      className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Content Region (extra bottom padding on mobile for fixed bottom nav) */}
        <main className="flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 md:pb-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>

        {/* Quiet Desktop Footer */}
        <footer className="hidden border-t border-slate-200/80 bg-white/75 px-6 py-2.5 text-center text-xs text-slate-500 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-900/75 dark:text-slate-400 md:block">
          UyghurAI گۇرۇپپىسى — SMART AI DESK · %100 يەرلىك، تورسىز ۋە مەخپىيەتلىككە ھۆرمەت قىلىدىغان بىلىم بوشلۇقى
        </footer>
      </div>

      {/* Mobile Thumb-Zone Bottom Navigation Bar (>= 44px touch targets + safe-area insets) */}
      <nav
        aria-label="تېلېفون مۇندەرىجىسى"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-safe dark:border-slate-800/90 dark:bg-slate-900/95 md:hidden"
      >
        <div className="grid grid-cols-6 items-center px-1 pt-1">
          {NAV_DESTINATIONS.map((item) => {
            const isActive = activePage === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectPage(item.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors ${
                  isActive
                    ? 'text-[#1565a8] dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span className="shrink-0" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="max-w-full truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* About UyghurAI Modal */}
      {showAbout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="UyghurAI ھەققىدە"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={() => setShowAbout(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">SMART AI DESK — UyghurAI</h2>
              <button
                type="button"
                onClick={() => setShowAbout(false)}
                aria-label="تاقاش"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="uyghur-prose mt-3 text-sm text-slate-600 dark:text-slate-300">
              شەرقىي تۈركىستانلىقلار ئۈچۈن پاكىز، يەڭگىل، %100 يەرلىك تورسىز (Local-First) ۋە
              مەخپىيەتلىككە تولۇق ھۆرمەت قىلىدىغان ئەقلىي بىلىم بوشلۇقى. بارلىق ھۆججەتلەر،
              بۆلەكلەر، سۆھبەتلەر ۋە خاتىرىلەر پەقەت ئۈسكۈنىڭىزدىكى IndexedDB ساندانىدا ساقلىنىدۇ.
            </p>
            <p className="mt-4 text-xs font-semibold text-[#1565a8] dark:text-sky-400">
              «بىلىم ئىنساننى يۈكسەلتىدۇ، ئەقىل يول كۆرسىتىدۇ.» — قۇتادغۇبىلىك
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
