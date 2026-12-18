import { FreshnessStatus, RiskCategory } from '../../lib/types';

export function getRiskBadgeClass(category: RiskCategory | null): string {
  switch (category) {
    case 'Severe':
      return 'bg-red-100 text-red-800 border border-red-300';
    case 'High':
      return 'bg-orange-100 text-orange-800 border border-orange-300';
    case 'Elevated':
      return 'bg-amber-100 text-amber-800 border border-amber-300';
    case 'Watch':
      return 'bg-sky-100 text-sky-800 border border-sky-300';
    default:
      return 'bg-slate-100 text-slate-700 border border-slate-300';
  }
}

export function getRiskBarClass(category: RiskCategory | null): string {
  switch (category) {
    case 'Severe':
      return 'bg-red-600';
    case 'High':
      return 'bg-orange-500';
    case 'Elevated':
      return 'bg-amber-500';
    case 'Watch':
      return 'bg-sky-500';
    default:
      return 'bg-slate-400';
  }
}

export function getFreshnessBadgeClass(status: FreshnessStatus): string {
  switch (status) {
    case 'FRESH':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'STALE':
      return 'bg-amber-50 text-amber-700 border border-amber-200';
    case 'UNAVAILABLE':
    default:
      return 'bg-slate-100 text-slate-600 border border-slate-200';
  }
}

export function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Not yet fetched';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleString();
}
