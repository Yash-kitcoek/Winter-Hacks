import { ReactNode } from 'react';
import { AppShell } from './AppShell';

export const buttonPrimary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:opacity-50';
export const buttonSecondary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-50';
export const card = 'rounded-2xl bg-white shadow-sm ring-1 ring-slate-200';

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </header>
  );
}

export function PageLoading({ label }: { label: string }) {
  return (
    <AppShell>
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-sm text-slate-500" role="status">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-sky-500" />
        {label}
      </div>
    </AppShell>
  );
}

// Stacked bar for quantities that add up to a total (e.g. delivered / reserved / available).
export function QtyBar({ total, parts }: { total: number; parts: { value: number; className: string; label: string }[] }) {
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {parts.map((p) => (
          <div key={p.label} className={p.className} style={{ width: total > 0 ? `${(p.value / total) * 100}%` : 0 }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${p.className}`} />
            {p.label} <span className="font-semibold text-slate-700">{p.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
