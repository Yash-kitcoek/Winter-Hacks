import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ShelterRiskAssessment } from '../../lib/types';
import { LocationFields } from '../../components/LocationFields';
import { LocationFormValues, parseOptionalLocation } from '../../lib/location';
import { ForecastTrendChart } from './ForecastTrendChart';
import { formatTimestamp, getFreshnessBadgeClass, getRiskBadgeClass } from './riskStyles';

interface ShelterDetailModalProps {
  shelter: ShelterRiskAssessment;
  onClose: () => void;
  onUpdated: () => void;
}

export function ShelterDetailModal({ shelter, onClose, onUpdated }: ShelterDetailModalProps) {
  const { user } = useAuth();
  const [detail, setDetail] = useState<ShelterRiskAssessment>(shelter);
  const [loading, setLoading] = useState(false);
  const [locForm, setLocForm] = useState<LocationFormValues>({
    lat: shelter.location ? String(shelter.location.lat) : '',
    lng: shelter.location ? String(shelter.location.lng) : '',
    label: shelter.location?.label || '',
  });
  const [savingLoc, setSavingLoc] = useState(false);
  const [locError, setLocError] = useState('');

  const canEditLocation =
    user?.role === 'COORDINATOR' || (user?.role === 'SHELTER' && user.userId === shelter.shelterId);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api<ShelterRiskAssessment>(`/risk/forecast/${encodeURIComponent(shelter.shelterId)}`)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch(() => {
        // Keep passed-in summary if detail fetch fails
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shelter.shelterId]);

  async function handleSaveLocation(e: FormEvent) {
    e.preventDefault();
    setLocError('');
    const parsed = parseOptionalLocation(locForm);
    if (parsed.error || !parsed.location) {
      setLocError(parsed.error || 'Enter both latitude and longitude');
      return;
    }
    const targetRequestId = detail.requestIds[0];
    if (!targetRequestId) {
      setLocError('No shelter request available to attach coordinates');
      return;
    }
    setSavingLoc(true);
    try {
      await api(`/requests/${targetRequestId}/location`, 'PATCH', { location: parsed.location });
      const refreshed = await api<ShelterRiskAssessment>(
        `/risk/forecast/${encodeURIComponent(shelter.shelterId)}?refresh=true`
      );
      setDetail(refreshed);
      onUpdated();
    } catch {
      setLocError('Failed to save coordinates. Ensure you have permission for this shelter.');
    } finally {
      setSavingLoc(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 flex items-start justify-center p-4 sm:p-6">
      <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-200 my-4">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-start justify-between">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-lg font-bold">{detail.shelterName}</h3>
              {detail.riskCategory && (
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getRiskBadgeClass(detail.riskCategory)}`}>
                  {detail.riskCategory} ({detail.riskScore}/100)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {detail.location
                ? `${detail.location.label ? detail.location.label + ' • ' : ''}${detail.location.lat}, ${detail.location.lng}`
                : 'Coordinates not provided'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white text-sm font-medium px-2 py-1 rounded hover:bg-slate-800"
          >
            Close
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2">
              <span className={`px-2 py-0.5 rounded-full font-medium ${getFreshnessBadgeClass(detail.freshnessStatus)}`}>
                Forecast: {detail.freshnessStatus}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-medium">
                Source: {detail.isSimulated ? 'Simulated Demo' : 'Live Open-Meteo API'}
              </span>
              {detail.isDeteriorating && (
                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 font-medium">
                  Deteriorating Forecast
                </span>
              )}
            </div>
            <span className="text-slate-500">Updated: {formatTimestamp(detail.forecastFetchedAt)}</span>
          </div>

          {loading && <p className="text-xs text-sky-600">Refreshing latest forecast explanation...</p>}

          {detail.weatherError && (
            <div className="rounded-md bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
              {detail.weatherError.message} ({detail.weatherError.code})
            </div>
          )}

          {/* Factor-by-factor score explanation */}
          {detail.factors && detail.factors.length > 0 ? (
            <div>
              <h4 className="text-sm font-semibold text-slate-900 mb-3">
                Risk Score Explanation (Deterministic Model)
              </h4>
              <div className="space-y-3">
                {detail.factors.map((f) => {
                  const pct = f.maxPoints > 0 ? Math.round((f.points / f.maxPoints) * 100) : 0;
                  return (
                    <div key={f.key} className="rounded-md border border-slate-200 p-3 bg-slate-50">
                      <div className="flex justify-between text-xs font-medium text-slate-800 mb-1">
                        <span>{f.label}</span>
                        <span>
                          {f.points} / {f.maxPoints} pts
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mb-1.5">
                        <div className="h-full bg-sky-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-xs text-slate-600">{f.summary}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              {detail.eligibilityStatus === 'MISSING_COORDINATES'
                ? 'Weather risk cannot be computed until valid shelter coordinates are added.'
                : 'Weather forecast data is temporarily unavailable for this shelter.'}
            </div>
          )}

          {/* 72h Hourly Chart */}
          {detail.weather && <ForecastTrendChart hourly={detail.weather.hourly} />}

          {/* Supply & Demand Snapshot */}
          <div className="rounded-lg border border-slate-200 p-4">
            <h4 className="text-sm font-semibold text-slate-900 mb-3">Supply &amp; Demand Status</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center mb-3">
              <div className="bg-slate-50 rounded p-2">
                <div className="text-xs text-slate-500">Requested</div>
                <div className="text-base font-bold text-slate-900">{detail.requestedQty}</div>
              </div>
              <div className="bg-slate-50 rounded p-2">
                <div className="text-xs text-slate-500">Allocated / Delivered</div>
                <div className="text-base font-bold text-emerald-700">{detail.reservedQty + detail.fulfilledQty}</div>
              </div>
              <div className="bg-slate-50 rounded p-2">
                <div className="text-xs text-slate-500">Unmet Gap</div>
                <div className="text-base font-bold text-red-700">{detail.openQty}</div>
              </div>
              <div className="bg-slate-50 rounded p-2">
                <div className="text-xs text-slate-500">People Reported</div>
                <div className="text-base font-bold text-slate-900">
                  {detail.hasReportedPeopleCount ? detail.reportedPeopleCount : '—'}
                </div>
              </div>
            </div>

            {detail.recommendations.length > 0 && (
              <div className="space-y-2 mt-3 pt-3 border-t border-slate-200">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Recommended Coordinator Actions (Manual Approval Required)
                </div>
                {detail.recommendations.map((rec) => (
                  <div key={rec.id} className="rounded-md bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                    <p>{rec.message}</p>
                    {rec.sourceInventoryId && (
                      <Link
                        to={`/inventory/${rec.sourceInventoryId}/matches`}
                        className="inline-block mt-2 font-semibold text-sky-700 hover:text-sky-900 underline"
                      >
                        Review Lot &amp; Claim Matches →
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add / Update Coordinates when missing or editable */}
          {canEditLocation && detail.requestIds.length > 0 && (
            <form onSubmit={handleSaveLocation} className="space-y-3 border-t border-slate-200 pt-4">
              <LocationFields
                value={locForm}
                onChange={setLocForm}
                title={detail.location ? 'Update Shelter Coordinates' : 'Add Shelter Coordinates to Enable Monitoring'}
                helperText="Updates the shelter's request coordinates and refreshes Open-Meteo risk evaluation."
              />
              {locError && <p className="text-xs text-red-600">{locError}</p>}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingLoc}
                  className="px-4 py-2 rounded-md text-xs font-semibold btn-gradient disabled:opacity-50"
                >
                  {savingLoc ? 'Saving & Refreshing...' : 'Save Coordinates & Assess Risk'}
                </button>
              </div>
            </form>
          )}

          <p className="text-[11px] text-slate-500 border-t border-slate-200 pt-3">{detail.disclaimer}</p>
        </div>
      </div>
    </div>
  );
}
