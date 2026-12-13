import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  onError?: (error: Error, componentStack: string) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level React ErrorBoundary providing zero-crash resilience and Uyghur recovery UI.
 * Pure UI component: delegates error reporting upward via `onError` callback (zero src/core imports).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'كۆرۈنمە يۈزدە كۈتۈلمىگەن خاتالىق كۆرۈلدى.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info.componentStack?.slice(0, 240) ?? '');
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-screen items-center justify-center bg-[#f3f7fb] p-6 text-slate-900 dark:bg-[#09101e] dark:text-slate-100"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white/90 p-6 shadow-sm backdrop-blur-md dark:border-rose-900/60 dark:bg-slate-900/90">
            <div className="flex items-center gap-3 text-rose-700 dark:text-rose-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-bold">كۆرۈنمە يۈزدە خاتالىق كۆرۈلدى</h1>
            </div>
            <p className="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-300">
              يەرلىك سانلىق مەلۇماتلىرىڭىز بىخەتەر ساقلانغان. تۆۋەندىكى كۇنۇپكىنى بېسىپ ئەپنى قايتا
              قوزغىتىڭ.
            </p>
            {this.state.errorMessage && (
              <div
                dir="ltr"
                className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
              >
                {this.state.errorMessage}
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1565a8] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0e4f87]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>قايتا سىناش</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                بەتنى يېڭىلاش
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
