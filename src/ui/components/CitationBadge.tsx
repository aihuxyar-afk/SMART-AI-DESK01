import { Fragment } from 'react';
import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import type { SourceReference } from '../../types/smartDesk';

export interface CitationBadgeProps {
  verified: boolean;
  warning: string | null;
  references: ReadonlyArray<SourceReference>;
  onJumpToReference?: (ref: SourceReference) => void;
  onJumpToPage?: (pageStart: number, pageEnd: number) => void;
}

const INLINE_SOURCE_REGEX = /(\[(?:مەنبە|مەنبەسى|source|src)\s*[:：]?\s*\d+(?:\s*[,،]\s*\d+)*\])/gi;

export interface InlineCitedTextProps {
  text: string;
  references: ReadonlyArray<SourceReference>;
  onJumpToReference?: (ref: SourceReference) => void;
  className?: string;
}

/**
 * Renders prose with interactive clickable `[مەنبە X]` buttons mapped to exact
 * SourceReference (`document_id`, `chunk_id`, `page_start`, `page_end`).
 */
export function InlineCitedText({
  text,
  references,
  onJumpToReference,
  className = '',
}: InlineCitedTextProps) {
  if (!text) return null;
  const parts = text.split(INLINE_SOURCE_REGEX);

  return (
    <div className={`uyghur-prose whitespace-pre-wrap ${className}`}>
      {parts.map((part, idx) => {
        const match = part.match(/^\[(?:مەنبە|مەنبەسى|source|src)\s*[:：]?\s*(\d+)/i);
        if (!match) {
          return <Fragment key={idx}>{part}</Fragment>;
        }
        const sourceNumber = Number.parseInt(match[1], 10);
        const ref =
          references.find((r) => r.source_index === sourceNumber) ??
          references[sourceNumber - 1];
        if (!ref || !onJumpToReference) {
          return (
            <span
              key={idx}
              className="mx-0.5 inline font-semibold text-[#1565a8] dark:text-sky-400"
            >
              {part}
            </span>
          );
        }
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onJumpToReference(ref)}
            title={`${ref.doc_title} · بەت ${ref.page_start}–${ref.page_end}`}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-[#1565a8]/35 bg-sky-50 px-1.5 py-0.5 text-xs font-bold text-[#0c4a6e] transition-colors hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-[#1565a8] dark:border-sky-600/50 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/70"
          >
            <span>[مەنبە {sourceNumber}]</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Displays verification status (paired with explicit icon + Uyghur label)
 * and interactive chunk-jump controls bound to exact `document_id` and `chunk_id`.
 */
export function CitationBadge({
  verified,
  warning,
  references,
  onJumpToReference,
  onJumpToPage,
}: CitationBadgeProps) {
  const handleJump = (ref: SourceReference): void => {
    if (onJumpToReference) {
      onJumpToReference(ref);
    } else {
      onJumpToPage?.(ref.page_start, ref.page_end);
    }
  };

  return (
    <div className="space-y-3">
      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
          verified
            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
            : 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
        }`}
      >
        {verified ? (
          <>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>سۈپەت ۋە مەنبە دەلىللەندى</span>
          </>
        ) : (
          <>
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{warning || 'مەنبە دەلىللەنمىدى؛ ئەسلى بەتنى تەكشۈرۈڭ'}</span>
          </>
        )}
      </div>

      {references.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {references.map((ref, idx) => {
            const labelNum = ref.source_index ?? idx + 1;
            return (
              <button
                key={`${ref.document_id ?? 'doc'}-${ref.chunk_id ?? idx}-${ref.page_start}`}
                type="button"
                onClick={() => handleJump(ref)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#1565a8]/30 bg-sky-50/80 px-3 py-1.5 text-xs font-semibold text-[#0c4a6e] transition-colors hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-[#1565a8] dark:border-sky-700/60 dark:bg-sky-950/40 dark:text-sky-200 dark:hover:bg-sky-900/50"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">مەنبە {labelNum}</span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="tabular-nums whitespace-nowrap">
                  بەت {ref.page_start}–{ref.page_end}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
