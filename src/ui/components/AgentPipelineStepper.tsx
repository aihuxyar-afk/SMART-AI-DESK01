import { AlertTriangle, Check, Circle, Loader2, RefreshCw } from 'lucide-react';
import type { LiveAgentStageMap } from '../../hooks/useSettings';
import type { AgentStageEvent, AgentStageId } from '../../types/smartDesk';

export interface AgentPipelineStepperProps {
  stages: LiveAgentStageMap;
  compact?: boolean;
  onCancel?: () => void;
  className?: string;
}

const ORDERED_STAGES: ReadonlyArray<{ id: AgentStageId; shortLabel: string }> = [
  { id: 'input_guard', shortLabel: 'بىخەتەرلىك' },
  { id: 'retriever', shortLabel: 'مەنبە' },
  { id: 'generator', shortLabel: 'جاۋاب' },
  { id: 'verifier', shortLabel: 'سۈپەت' },
];

function StageIcon({ evt }: { evt?: AgentStageEvent }) {
  const status = evt?.status ?? 'pending';
  if (status === 'passed') {
    return <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
  }
  if (status === 'retrying') {
    return <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-600 dark:text-amber-400" aria-hidden="true" />;
  }
  if (status === 'running') {
    return <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1565a8] dark:text-sky-400" aria-hidden="true" />;
  }
  if (status === 'failed') {
    return <AlertTriangle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />;
  }
  return <Circle className="h-3 w-3 text-slate-300 dark:text-slate-600" aria-hidden="true" />;
}

/**
 * Compact live progress stepper visualizing the 4-stage Multi-Agent Quality Gate
 * in Uyghur with retry counters and tabular latency.
 */
export function AgentPipelineStepper({
  stages,
  compact = false,
  onCancel,
  className = '',
}: AgentPipelineStepperProps) {
  const activeStage = ORDERED_STAGES.map((s) => stages[s.id]).find(
    (evt) => evt?.status === 'running' || evt?.status === 'retrying',
  );
  const failedStage = ORDERED_STAGES.map((s) => stages[s.id]).find(
    (evt) => evt?.status === 'failed',
  );

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3 text-slate-900 shadow-xs backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/85 dark:text-slate-100 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs font-semibold">
          {ORDERED_STAGES.map((item, idx) => {
            const evt = stages[item.id];
            const status = evt?.status ?? 'pending';
            const textTone =
              status === 'passed'
                ? 'text-emerald-700 dark:text-emerald-300'
                : status === 'running'
                  ? 'text-[#1565a8] dark:text-sky-300'
                  : status === 'retrying'
                    ? 'text-amber-700 dark:text-amber-300'
                    : status === 'failed'
                      ? 'text-rose-700 dark:text-rose-300'
                      : 'text-slate-400 dark:text-slate-500';

            return (
              <li key={item.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <StageIcon evt={evt} />
                <span className={textTone}>{item.shortLabel}</span>
                {evt && evt.attempt > 0 && (
                  <span
                    dir="ltr"
                    className="font-mono text-[10px] tabular-nums text-amber-600 dark:text-amber-400"
                  >
                    ×{evt.attempt}
                  </span>
                )}
                {!compact && evt && evt.latency_ms > 0 && status === 'passed' && (
                  <span
                    dir="ltr"
                    className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500"
                  >
                    {evt.latency_ms}ms
                  </span>
                )}
                {idx < ORDERED_STAGES.length - 1 && (
                  <span
                    className="mx-1 text-slate-300 dark:text-slate-700"
                    aria-hidden="true"
                  >
                    ←
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            توختىتىش
          </button>
        )}
      </div>

      {!compact && (activeStage || failedStage) && (
        <p className="mt-2 truncate text-xs text-slate-600 dark:text-slate-400">
          {activeStage?.message ?? failedStage?.message}
        </p>
      )}
    </div>
  );
}
