import { RiskOverviewResponse } from '../../lib/types';

interface RiskDistributionChartProps {
  distribution: RiskOverviewResponse['riskDistribution'];
  totalShelters: number;
}

const SEGMENTS = [
  { key: 'Severe', label: 'Severe (80-100)', bar: 'bg-red-600', dot: 'bg-red-600' },
  { key: 'High', label: 'High (55-79)', bar: 'bg-orange-500', dot: 'bg-orange-500' },
  { key: 'Elevated', label: 'Elevated (30-54)', bar: 'bg-amber-400', dot: 'bg-amber-400' },
  { key: 'Watch', label: 'Watch (0-29)', bar: 'bg-sky-500', dot: 'bg-sky-500' },
  { key: 'MissingCoordinates', label: 'Missing Coordinates', bar: 'bg-slate-400', dot: 'bg-slate-400' },
  { key: 'Unavailable', label: 'Weather Unavailable', bar: 'bg-slate-300', dot: 'bg-slate-300' },
] as const;

export function RiskDistributionChart({ distribution, totalShelters }: RiskDistributionChartProps) {
  const denom = Math.max(1, totalShelters);

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-semibold text-slate-900">Risk Distribution</h3>
        <span className="text-xs text-slate-500">{totalShelters} total shelters</span>
      </div>

      {totalShelters === 0 ? (
        <p className="text-sm text-slate-500 py-4">No shelters with requests recorded yet.</p>
      ) : (
        <>
          <div className="w-full h-4 rounded-full overflow-hidden bg-slate-100 flex mb-4">
            {SEGMENTS.map((seg) => {
              const count = distribution[seg.key] || 0;
              if (count === 0) return null;
              const pct = (count / denom) * 100;
              return (
                <div
                  key={seg.key}
                  style={{ width: `${pct}%` }}
                  className={`${seg.bar} transition-all`}
                  title={`${seg.label}: ${count}`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {SEGMENTS.map((seg) => {
              const count = distribution[seg.key] || 0;
              const pct = totalShelters > 0 ? Math.round((count / totalShelters) * 100) : 0;
              return (
                <div key={seg.key} className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 border border-slate-100">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${seg.dot}`} />
                    <span className="text-xs text-slate-700 truncate">{seg.label}</span>
                  </div>
                  <span className="text-xs font-semibold text-slate-900 ml-2">
                    {count} <span className="text-slate-400 font-normal">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
