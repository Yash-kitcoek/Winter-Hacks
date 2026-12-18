import { AllocationPlanResponse } from '../../lib/types';

interface AllocationComparisonPanelProps {
  plan: AllocationPlanResponse;
}

export function AllocationComparisonPanel({ plan }: AllocationComparisonPanelProps) {
  const { equity, traditional, comparison } = plan.metrics;

  const eqByShelter = new Map(equity.shelterCoverage.map((s) => [s.shelterId, s]));
  const tradByShelter = new Map(traditional.shelterCoverage.map((s) => [s.shelterId, s]));
  const shelterRows = Array.from(eqByShelter.values());

  const giniImproved = comparison.giniDelta < 0;
  const giniLabel =
    comparison.giniDelta === 0
      ? 'Equal Gini'
      : giniImproved
        ? `${Math.abs(comparison.giniDelta).toFixed(3)} lower inequality`
        : `${comparison.giniDelta.toFixed(3)} higher Gini`;

  return (
    <div className="space-y-6">
      {/* Unmet Demand Analytics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 uppercase">Lot Supply Available</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{plan.lot.availableQty}</div>
          <div className="text-xs text-slate-500 mt-0.5">{plan.lot.itemType}</div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 uppercase">Total Open Demand</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{equity.totalOpenDemand}</div>
          <div className="text-xs text-slate-500 mt-0.5">{equity.totalRequests} open request(s)</div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 uppercase">Recommended Fulfillment</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {equity.totalAllocatedUnits} <span className="text-sm font-normal">({equity.demandFulfilledPct}%)</span>
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {equity.sheltersReached} of {equity.totalRequests} requests reached
          </div>
        </div>
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 uppercase">Residual Unmet Demand</div>
          <div className="mt-1 text-2xl font-bold text-amber-700">{equity.unmetDemand}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {equity.unmetNeedHours} unmet-need hours
          </div>
        </div>
      </div>

      {/* Strategy A vs Strategy B Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">
              Traditional vs WinterAid Equity Strategy
            </h3>
            <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
              Same supply &amp; demand dataset
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-medium">Metric</th>
                  <th className="py-2 text-right font-medium">Traditional (Greedy)</th>
                  <th className="py-2 text-right font-medium text-sky-700">WinterAid Equity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 text-slate-700">Allocated Units</td>
                  <td className="py-2 text-right font-medium">{traditional.totalAllocatedUnits}</td>
                  <td className="py-2 text-right font-semibold text-slate-900">{equity.totalAllocatedUnits}</td>
                </tr>
                <tr>
                  <td className="py-2 text-slate-700">Demand Fulfilled</td>
                  <td className="py-2 text-right font-medium">{traditional.demandFulfilledPct}%</td>
                  <td className="py-2 text-right font-semibold text-slate-900">{equity.demandFulfilledPct}%</td>
                </tr>
                <tr>
                  <td className="py-2 text-slate-700">Shelters Reached</td>
                  <td className="py-2 text-right font-medium">{traditional.sheltersReached}</td>
                  <td className="py-2 text-right font-semibold text-sky-700">
                    {equity.sheltersReached}
                    {comparison.sheltersReachedDelta !== 0 && (
                      <span className="ml-1 text-[11px] text-emerald-700">
                        ({comparison.sheltersReachedDelta > 0 ? '+' : ''}
                        {comparison.sheltersReachedDelta})
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 text-slate-700">Coverage Gini (0 = Equal)</td>
                  <td className="py-2 text-right font-medium">{traditional.giniCoefficient.toFixed(3)}</td>
                  <td className="py-2 text-right font-semibold text-sky-700">
                    {equity.giniCoefficient.toFixed(3)}{' '}
                    <span className="text-[11px] text-slate-500 font-normal">({giniLabel})</span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 text-slate-700">Unmet-Need Hours</td>
                  <td className="py-2 text-right font-medium">{traditional.unmetNeedHours}</td>
                  <td className="py-2 text-right font-semibold text-slate-900">{equity.unmetNeedHours}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Shelter-wise Coverage Fairness Chart */}
        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-slate-900">
              Shelter Coverage Fairness Comparison
            </h3>
            <div className="flex items-center space-x-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 mr-1" /> Traditional
              </span>
              <span className="inline-flex items-center">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 mr-1" /> Equity-Aware
              </span>
            </div>
          </div>

          {shelterRows.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No open demand to compare.</p>
          ) : (
            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {shelterRows.map((row) => {
                const tradRow = tradByShelter.get(row.shelterId);
                const eqPct = Math.round(row.coverageRatio * 100);
                const tradPct = Math.round((tradRow?.coverageRatio || 0) * 100);
                return (
                  <div key={row.shelterId} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-800 truncate pr-2">{row.shelterName}</span>
                      <span className="text-slate-500 flex-shrink-0">
                        Trad {tradPct}% vs Equity <strong className="text-sky-700">{eqPct}%</strong>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-slate-400 rounded-full" style={{ width: `${tradPct}%` }} />
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-sky-600 rounded-full" style={{ width: `${eqPct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
