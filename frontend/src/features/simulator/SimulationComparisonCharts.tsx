import { SimulationRunResponse } from '../../lib/types';

interface SimulationComparisonChartsProps {
  result: SimulationRunResponse;
}

const RISK_BUCKETS = [
  { key: 'Severe', label: 'Severe', color: 'bg-red-600' },
  { key: 'High', label: 'High', color: 'bg-orange-500' },
  { key: 'Elevated', label: 'Elevated', color: 'bg-amber-400' },
  { key: 'Watch', label: 'Watch', color: 'bg-sky-500' },
  { key: 'Unavailable', label: 'Unmonitored', color: 'bg-slate-300' },
] as const;

export function SimulationComparisonCharts({ result }: SimulationComparisonChartsProps) {
  const { before, after } = result;
  const maxRiskCount = Math.max(
    1,
    ...RISK_BUCKETS.flatMap((b) => [before.riskDistribution[b.key] || 0, after.riskDistribution[b.key] || 0])
  );
  const beforeMap = new Map(before.shelterCoverage.map((s) => [s.shelterId, s]));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Risk Distribution Before vs After */}
      <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-slate-900">Risk Distribution: Baseline vs Simulated</h3>
          <div className="flex items-center space-x-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 mr-1" /> Baseline
            </span>
            <span className="inline-flex items-center">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 mr-1" /> Simulated
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {RISK_BUCKETS.map((b) => {
            const bVal = before.riskDistribution[b.key] || 0;
            const aVal = after.riskDistribution[b.key] || 0;
            return (
              <div key={b.key} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{b.label}</span>
                  <span className="text-slate-600">
                    {bVal} → <strong className="text-slate-900">{aVal}</strong> shelter(s)
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-400 rounded-full" style={{ width: `${(bVal / maxRiskCount) * 100}%` }} />
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${b.color} rounded-full`} style={{ width: `${(aVal / maxRiskCount) * 100}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Shelter Coverage Before vs After */}
      <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-slate-900">Shelter Coverage: Baseline vs Simulated</h3>
          <span className="text-xs text-slate-500">
            Gini: {before.giniCoefficient.toFixed(3)} → {after.giniCoefficient.toFixed(3)}
          </span>
        </div>

        {after.shelterCoverage.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">No shelter demand in dataset.</p>
        ) : (
          <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
            {after.shelterCoverage.map((row) => {
              const bRow = beforeMap.get(row.shelterId);
              const bPct = bRow?.coveragePct ?? 0;
              return (
                <div key={row.shelterId} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-2">
                      {row.shelterName}
                      {row.inaccessible && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                          Inaccessible
                        </span>
                      )}
                    </span>
                    <span className="text-slate-600 flex-shrink-0">
                      {bPct}% → <strong className="text-sky-700">{row.coveragePct}%</strong>
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-slate-400 rounded-full" style={{ width: `${bPct}%` }} />
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${row.inaccessible ? 'bg-red-400' : 'bg-sky-600'}`}
                        style={{ width: `${row.coveragePct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
