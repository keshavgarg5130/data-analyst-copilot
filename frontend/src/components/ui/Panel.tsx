import type { ReactNode } from 'react';

interface PanelProps {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({
  title,
  subtitle,
  headerAction,
  children,
  className = '',
}: PanelProps) {
  return (
    <section
      className={`rounded-2xl border border-slate-800/90 bg-slate-900/70 shadow-sm backdrop-blur-sm ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-100">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p> : null}
        </div>
        {headerAction ? <div className="flex items-center gap-2">{headerAction}</div> : null}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}
