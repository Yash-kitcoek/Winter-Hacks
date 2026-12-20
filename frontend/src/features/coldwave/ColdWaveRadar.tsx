import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RiskOverviewResponse, ShelterRiskAssessment } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { RiskDistributionChart } from './RiskDistributionChart';
import { ShelterDetailModal } from './ShelterDetailModal';
import { formatTimestamp, getFreshnessBadgeClass, getRiskBadgeClass, getRiskBarClass } from './riskStyles';

type FilterMode = 'ALL' | 'Severe' | 'High' | 'Elevated' | 'Watch' | 'MISSING_COORDINATES';

export default function ColdWaveRadar() {
  const { user } = useAuth();
  const [data, setData] = useState<RiskOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [shortageOnly, setShortageOnly] = useState(false);
  const [deterioratingOnly, setDeterioratingOnly] = useState(false);
  const [selected, setSelected] = useState<ShelterRiskAssessment | null>(null);

  const canForceRefresh = user?.role === 'COORDINATOR' || user?.role === 'DONATION_CENTRE';

  const loadOverview = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      if (force && canForceRefresh) {
        const res = await api<{ overview: RiskOverviewResponse }>('/risk/refresh', 'POST');
        setData(res.overview);
      } else {
        const res = await api<RiskOverviewResponse>(`/risk/overview${force ? '?refresh=true' : ''}`);
        setData(res);
      }
    } catch {
      setError('Unable to load ColdWave Intelligence overview. Core inventory & delivery operations remain unaffected.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canForceRefresh]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const filteredShelters = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.shelters.filter((s) => {
      if (q) {
        const matchName = s.shelterName.toLowerCase().includes(q);
        const matchLabel = s.location?.label?.toLowerCase().includes(q);
        if (!matchName && !matchLabel) return false;
      }
      if (filter === 'MISSING_COORDINATES') {
        if (s.eligibilityStatus !== 'MISSING_COORDINATES') return false;
      } else if (filter !== 'ALL') {
        if (s.riskCategory !== filter) return false;
      }
      if (shortageOnly && s.openQty <= 0) return false;
      if (deterioratingOnly && !s.isDeteriorating) return false;
      return true;
    });
  }, [data, search, filter, shortageOnly, deterioratingOnly]);

  if (loading) {
    return (
      <AppShell>
        <div className="max-w-7xl mx-auto py-16 px-4 text-center text-slate-600">
          Loading ColdWave Intelligence Radar...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">ColdWave Exposure Radar</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {data?.isSimulated ? 'Simulated Demo Data' : 'Live Open-Meteo Forecast'}
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              Proactive cold-exposure operational risk &amp; winter relief gap analysis across monitored shelters.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right text-xs text-slate-500">
              <div>Last Forecast Update</div>
              <div className="font-medium text-slate-700">
                {formatTimestamp(data?.summary.lastForecastUpdate || null)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadOverview(true)}
              disabled={refreshing}
              className="px-4 py-2 rounded-md text-sm font-medium btn-gradient disabled:opacity-50"
            >
              {refreshing ? 'Refreshing...' : 'Refresh Forecasts'}
            </button>
          </div>
        </div>

        {/* Operational Disclaimer */}
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <strong>Operational Indicator Notice:</strong>{' '}
          {data?.disclaimer ||
            'Operational cold-exposure logistics indicator derived from Open-Meteo forecast data. Not an official meteorological warning or clinically validated hypothermia prediction.'}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {data && (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Shelters Monitored
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <div className="text-2xl font-bold text-slate-900">
                    {data.summary.sheltersMonitored}
                    <span className="text-sm font-normal text-slate-500"> / {data.summary.totalShelters}</span>
                  </div>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.summary.sheltersMissingCoordinates} missing coordinates
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  High &amp; Severe Risk
                </div>
                <div className="mt-2 text-2xl font-bold text-red-600">{data.summary.highRiskShelters}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.summary.severeRiskShelters} severe • {data.summary.deterioratingShelters} deteriorating
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  People Reported Needing Protection
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {data.summary.totalPeopleReported}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Aggregated from open shelter requests
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Unmet Supply Gap
                </div>
                <div className="mt-2 text-2xl font-bold text-amber-700">
                  {data.summary.totalOpenRequirementQty} <span className="text-sm font-normal">units</span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Across {data.summary.sheltersWithShortages} shelter(s) with shortages
                </div>
              </div>
            </div>

            {/* Risk Distribution + Recommendations */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RiskDistributionChart
                distribution={data.riskDistribution}
                totalShelters={data.summary.totalShelters}
              />

              <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-base font-semibold text-slate-900">
                    Recommended Actions ({data.recommendations.length})
                  </h3>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    Coordinator Approval Required
                  </span>
                </div>

                {data.recommendations.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">
                    No urgent cold-driven supply gaps detected right now.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                    {data.recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-md border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {rec.shelterName} • {rec.itemType}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold ${
                              rec.priority === 'CRITICAL'
                                ? 'bg-red-100 text-red-800'
                                : rec.priority === 'HIGH'
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {rec.priority}
                          </span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">{rec.message}</p>
                        {rec.sourceInventoryId && (
                          <Link
                            to={`/inventory/${rec.sourceInventoryId}/matches`}
                            className="inline-block font-semibold text-sky-700 hover:text-sky-900 underline"
                          >
                            Inspect Matching Lot →
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'Severe', 'High', 'Elevated', 'Watch', 'MISSING_COORDINATES'] as FilterMode[]).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setFilter(mode)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        filter === mode
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {mode === 'ALL'
                        ? 'All Shelters'
                        : mode === 'MISSING_COORDINATES'
                          ? 'Missing Coords'
                          : mode}
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center text-xs text-slate-700 space-x-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shortageOnly}
                    onChange={(e) => setShortageOnly(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span>Inventory gap only</span>
                </label>
                <label className="inline-flex items-center text-xs text-slate-700 space-x-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deterioratingOnly}
                    onChange={(e) => setDeterioratingOnly(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span>Deteriorating only</span>
                </label>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search shelter or area..."
                  className="border border-slate-300 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-sky-500 focus:border-sky-500"
                />
              </div>
            </div>

            {/* Shelter Cards */}
            {filteredShelters.length === 0 ? (
              <div className="bg-white rounded-lg border border-slate-200 p-10 text-center text-sm text-slate-500">
                No shelters match the current filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredShelters.map((s) => {
                  const allocated = s.reservedQty + s.fulfilledQty;
                  const coveragePct =
                    s.requestedQty > 0 ? Math.min(100, Math.round((allocated / s.requestedQty) * 100)) : 100;

                  return (
                    <div
                      key={s.shelterId}
                      className="bg-white rounded-lg shadow-sm border border-slate-200 flex flex-col justify-between overflow-hidden"
                    >
                      <div className={`h-1.5 w-full ${getRiskBarClass(s.riskCategory)}`} />
                      <div className="p-5 space-y-4 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-slate-900">{s.shelterName}</h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {s.location
                                ? `${s.location.label ? s.location.label + ' • ' : ''}${s.location.lat.toFixed(2)}, ${s.location.lng.toFixed(2)}`
                                : 'Coordinates not provided'}
                            </p>
                          </div>
                          <div className="text-right">
                            {s.riskCategory ? (
                              <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${getRiskBadgeClass(s.riskCategory)}`}>
                                {s.riskCategory} • {s.riskScore}
                              </span>
                            ) : (
                              <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                                {s.eligibilityStatus === 'MISSING_COORDINATES' ? 'No Coords' : 'Unavailable'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <span className={`px-2 py-0.5 rounded-full font-medium ${getFreshnessBadgeClass(s.freshnessStatus)}`}>
                            {s.freshnessStatus}
                          </span>
                          {s.isDeteriorating && (
                            <span className="px-2 py-0.5 rounded-full font-medium bg-red-50 text-red-700 border border-red-200">
                              Cooling -{s.weather?.coolingDropC}°C
                            </span>
                          )}
                          {s.openQty > 0 && (
                            <span className="px-2 py-0.5 rounded-full font-medium bg-amber-50 text-amber-800 border border-amber-200">
                              Gap: {s.openQty} units
                            </span>
                          )}
                        </div>

                        {s.weather ? (
                          <div className="grid grid-cols-4 gap-2 rounded-md bg-slate-50 p-2.5 text-center border border-slate-100">
                            <div>
                              <div className="text-[10px] text-slate-500">72h Min</div>
                              <div className="text-xs font-bold text-slate-900">{s.weather.minTemp72hC}°C</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Feels Like</div>
                              <div className="text-xs font-bold text-slate-900">{s.weather.minApparentTemp72hC}°C</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Wind</div>
                              <div className="text-xs font-bold text-slate-900">{s.weather.maxWindSpeedKmh} km/h</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Precip</div>
                              <div className="text-xs font-bold text-slate-900">{s.weather.maxPrecipProbPct}%</div>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-md bg-slate-50 p-3 text-xs text-slate-500 border border-slate-100">
                            {s.eligibilityStatus === 'MISSING_COORDINATES'
                              ? 'Add shelter coordinates to retrieve Open-Meteo forecasts.'
                              : 'Forecast temporarily unavailable.'}
                          </div>
                        )}

                        <div>
                          <div className="flex justify-between text-xs text-slate-600 mb-1">
                            <span>Supply Coverage ({allocated}/{s.requestedQty})</span>
                            <span className="font-semibold text-slate-900">
                              {s.openQty > 0 ? `${s.openQty} needed` : 'Covered'}
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${coveragePct}%` }} />
                          </div>
                          <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                            <span>
                              People reported: {s.hasReportedPeopleCount ? s.reportedPeopleCount : 'Not specified'}
                            </span>
                            <span>Updated: {s.forecastFetchedAt ? new Date(s.forecastFetchedAt).toLocaleTimeString() : '—'}</span>
                          </div>
                        </div>

                        {s.contributingFactors.length > 0 && (
                          <p className="text-xs text-slate-600 line-clamp-2">{s.contributingFactors[0]}</p>
                        )}
                      </div>

                      <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                        <span className="text-[11px] text-slate-500">
                          {s.recommendations.length} recommendation(s)
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelected(s)}
                          className="text-xs font-semibold text-sky-700 hover:text-sky-900"
                        >
                          Inspect Risk Explanation →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {selected && (
          <ShelterDetailModal
            shelter={selected}
            onClose={() => setSelected(null)}
            onUpdated={() => loadOverview(false)}
          />
        )}
      </div>
    </AppShell>
  );
}
