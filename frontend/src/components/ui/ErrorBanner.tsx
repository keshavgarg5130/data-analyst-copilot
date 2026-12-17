import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBannerProps {
  title: string;
  message: string;
  code?: string;
  onRetry?: () => void;
}

export function ErrorBanner({ title, message, code, onRetry }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-rose-200"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <div className="text-xs">
          <p className="font-semibold text-rose-100">
            {title}
            {code ? <span className="ml-2 font-mono text-[11px] text-rose-300">[{code}]</span> : null}
          </p>
          <p className="mt-0.5 text-rose-200/90">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-100 transition hover:bg-rose-500/30"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      ) : null}
    </div>
  );
}
