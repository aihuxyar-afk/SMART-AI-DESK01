import type { ReactNode } from 'react';
import {
  BookOpen,
  FileSearch,
  Home,
  Info,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { PageKey } from '../../hooks/useSettings';
import { ThemeToggle } from './ThemeToggle';

export interface NavDestination {
  key: PageKey;
  label: string;
  shortLabel: string;
  icon: ReactNode;
}

export const NAV_DESTINATIONS: readonly NavDestination[] = [
  { key: 'home', label: 'باش بەت', shortLabel: 'باش بەت', icon: <Home className="h-5 w-5" /> },
  { key: 'chat', label: 'AI سۆھبەت', shortLabel: 'سۆھبەت', icon: <MessageSquare className="h-5 w-5" /> },
  { key: 'library', label: 'ھۆججەت ئامبىرى', shortLabel: 'ئامبار', icon: <BookOpen className="h-5 w-5" /> },
  { key: 'document', label: 'ھۆججەت ئانالىزى', shortLabel: 'ئانالىز', icon: <FileSearch className="h-5 w-5" /> },
  { key: 'study', label: 'ئۆگىنىش ستۇدىيەسى', shortLabel: 'ئۆگىنىش', icon: <Sparkles className="h-5 w-5" /> },
  { key: 'settings', label: 'تەڭشەكلەر', shortLabel: 'تەڭشەك', icon: <Settings className="h-5 w-5" /> },
];

export interface SidebarProps {
  activePage: PageKey;
  darkMode: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectPage: (page: PageKey) => void;
  onToggleTheme: () => void;
  onOpenAbout: () => void;
  onOpenCommandPalette: () => void;
}

/**
 * Collapsible Desktop RTL Sidebar (expanded 248px <-> icon rail 72px)
 * so Split-View Document Reader + AI Chat get maximum widescreen room.
 */
export function Sidebar({
  activePage,
  darkMode,
  collapsed,
  onToggleCollapse,
  onSelectPage,
  onToggleTheme,
  onOpenAbout,
  onOpenCommandPalette,
}: SidebarProps) {
  return (
    <aside
      className={`hidden md:flex md:shrink-0 md:flex-col border-l border-slate-200/80 bg-white/85 p-3 backdrop-blur-md transition-colors dark:border-slate-800/80 dark:bg-slate-900/80 ${
        collapsed ? 'md:w-[76px]' : 'md:w-60'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2 px-1 pt-1">
        {!collapsed && (
          <span className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            SMART AI DESK
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'مۇندەرىجىنى يېيىش' : 'مۇندەرىجىنى يىغىش'}
          title={collapsed ? 'مۇندەرىجىنى يېيىش' : 'مۇندەرىجىنى يىغىش'}
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#1565a8] dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {collapsed ? (
            <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelRightClose className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Compact Command Palette Trigger (Ctrl + K) */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        title="تېز بۇيرۇق تاختىسى (Ctrl+K)"
        aria-label="تېز بۇيرۇق تاختىسى"
        className={`mb-4 flex min-h-[42px] w-full items-center rounded-xl border border-slate-200/90 bg-slate-50/90 px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-[#1565a8]/40 hover:text-[#1565a8] focus-visible:outline-2 focus-visible:outline-[#1565a8] dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-sky-500/40 dark:hover:text-sky-300 ${
          collapsed ? 'justify-center' : 'justify-between gap-2'
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate whitespace-nowrap">تېز ئىزدەش...</span>}
        </span>
        {!collapsed && (
          <span dir="ltr" className="shrink-0 font-mono text-[10px] text-slate-400">
            Ctrl+K
          </span>
        )}
      </button>

      <nav className="flex flex-1 flex-col gap-1.5" aria-label="ئاساسىي مۇندەرىجە">
        {NAV_DESTINATIONS.map((item) => {
          const isActive = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectPage(item.key)}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#1565a8] ${
                collapsed ? 'justify-center' : ''
              } ${
                isActive
                  ? 'bg-[#1565a8] text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/80'
              }`}
            >
              <span className="shrink-0" aria-hidden="true">
                {item.icon}
              </span>
              {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="mt-5 space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-800/80">
        <ThemeToggle
          darkMode={darkMode}
          onToggle={onToggleTheme}
          compact={collapsed}
          className={collapsed ? 'w-full' : 'w-full'}
        />
        <button
          type="button"
          onClick={onOpenAbout}
          title="UyghurAI ھەققىدە"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#1565a8] dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="whitespace-nowrap">UyghurAI ھەققىدە</span>}
        </button>
      </div>
    </aside>
  );
}
