import { Moon, Sun } from 'lucide-react';

export interface ThemeToggleProps {
  darkMode: boolean;
  onToggle: () => void;
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({
  darkMode,
  onToggle,
  compact = false,
  className = '',
}: ThemeToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={darkMode ? 'كۈندۈزلۈك كۆرۈنۈشكە ئالماشتۇرۇش' : 'كېچىلىك كۆرۈنۈشكە ئالماشتۇرۇش'}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1565a8] dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800 ${className}`}
    >
      {darkMode ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0 text-[#1565a8]" aria-hidden="true" />
      )}
      {!compact && (
        <span className="whitespace-nowrap">
          {darkMode ? 'كۈندۈزلۈك كۆرۈنۈش' : 'كېچىلىك كۆرۈنۈش'}
        </span>
      )}
    </button>
  );
}
