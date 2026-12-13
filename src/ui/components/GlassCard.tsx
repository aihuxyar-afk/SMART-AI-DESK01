import type { ReactNode } from 'react';

export interface GlassCardProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_MAP: Record<NonNullable<GlassCardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

/**
 * Refined single-elevation Glassmorphism surface with crisp Light/Dark contrast.
 */
export function GlassCard({ children, className = '', padding = 'md' }: GlassCardProps) {
  return (
    <section
      className={`rounded-2xl border border-slate-200/80 bg-white/85 text-slate-900 shadow-xs backdrop-blur-md transition-colors dark:border-slate-800/80 dark:bg-slate-900/75 dark:text-slate-100 ${PADDING_MAP[padding]} ${className}`}
    >
      {children}
    </section>
  );
}

export interface MiniCardProps {
  /** Data point 1: Icon + concise single-line title */
  icon: ReactNode;
  title: string;
  /** Data point 2: Single-line concise description */
  description: string;
  /** Data point 3: Compact status label (e.g., "تەييار", "12 بەت") */
  status: string;
  statusTone?: 'neutral' | 'accent' | 'success' | 'warning';
  onClick?: () => void;
  actionSlot?: ReactNode;
  className?: string;
}

const STATUS_TONE_MAP: Record<NonNullable<MiniCardProps['statusTone']>, string> = {
  neutral: 'text-slate-500 dark:text-slate-400',
  accent: 'text-[#1565a8] dark:text-sky-400',
  success: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
};

/**
 * Strict 3-Data-Point Mini-Card enforcing zero visual clutter:
 *   1. Icon + Title
 *   2. Single-line concise description
 *   3. Compact unboxed status label
 */
export function MiniCard({
  icon,
  title,
  description,
  status,
  statusTone = 'neutral',
  onClick,
  actionSlot,
  className = '',
}: MiniCardProps) {
  const interactive = Boolean(onClick);
  const body = (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100/90 text-[#1565a8] dark:bg-slate-800/90 dark:text-sky-400"
          aria-hidden="true"
        >
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`whitespace-nowrap text-xs font-semibold tabular-nums ${STATUS_TONE_MAP[statusTone]}`}
        >
          {status}
        </span>
        {actionSlot}
      </div>
    </div>
  );

  const baseClass = `w-full rounded-2xl border border-slate-200/80 bg-white/85 p-4 text-right text-slate-900 transition-transform duration-150 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/75 dark:text-slate-100 ${
    interactive
      ? 'cursor-pointer hover:-translate-y-0.5 hover:border-[#1565a8]/40 focus-visible:outline-2 focus-visible:outline-[#1565a8] dark:hover:border-sky-500/40'
      : ''
  } ${className}`;

  if (interactive) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.();
          }
        }}
        className={baseClass}
      >
        {body}
      </div>
    );
  }

  return <article className={baseClass}>{body}</article>;
}
