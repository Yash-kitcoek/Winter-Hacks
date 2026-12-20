import { useCallback, useEffect, useState, useRef, FormEvent } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api, ApiException } from '../../lib/api';
import { AllocationPlanResponse, Match } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { AllocationComparisonPanel } from './AllocationComparisonPanel';
import { useAuth } from '../../lib/auth';
import { hasRole } from '../../lib/roles';

export default function InventoryMatches() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isVolunteer = hasRole(user?.roles, 'VOLUNTEER');
  const [plan, setPlan] = useState<AllocationPlanResponse | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<string>('');
  const [claimQty, setClaimQty] = useState('');
  const [approvedIds, setApprovedIds] = useState<Record<string, boolean>>({});
  const [left, setLeft] = useState(0);
  const [race, setRace] = useState('');
  const keys = useRef<Record<string, string>>({});
  const keyFor = (s: string) => (keys.current[s] ??= crypto.randomUUID());

  async function claim(qty: number, requestId = selectedRequest) {
    const sig = `${requestId}:${qty}`;
    await api('/deliveries/claim', 'POST', { inventoryId: id, requestId, qty, key: keyFor(sig) });
    delete keys.current[sig];
    navigate('/deliveries');
  }

  // Demo: five real claims at the same moment. Use a demo lot.
  async function raceTest() {
    const qty = Number(claimQty);
    if (!Number.isInteger(qty) || qty <= 0) return setError('Enter a quantity first');
    const out = await Promise.allSettled([1, 2, 3, 4, 5].map(() =>
      api('/deliveries/claim', 'POST', { inventoryId: id, requestId: selectedRequest, qty, key: crypto.randomUUID() })));
    const won = out.filter((o) => o.status === 'fulfilled').length;
    setRace(`5 claims of ${qty} at once: ${won} accepted, ${5 - won} refused`);
    loadMatches();
  }

  // Ref so refreshing the plan doesn't re-run the effect every time a shelter is selected
  const selectedRef = useRef(selectedRequest);
  selectedRef.current = selectedRequest;

  const loadMatches = useCallback(async () => {
    try {
      const allocation = await api<AllocationPlanResponse>(`/inventory/${id}/allocation`);
      setPlan(allocation);
      setMatches(allocation.matches);
      if (allocation.matches.length > 0 && !selectedRef.current) {
        const first = allocation.matches[0];
        setSelectedRequest(first.requestId);
        if (first.recommendedQty && first.recommendedQty > 0) {
          setClaimQty(String(first.recommendedQty));
        }
      }
    } catch {
      try {
        const fallback = await api<Match[]>(`/inventory/${id}/matches`);
        setMatches(fallback);
      } catch {
        setError('Failed to load matches');
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  function selectMatch(match: Match) {
    setSelectedRequest(match.requestId);
    if (match.recommendedQty && match.recommendedQty > 0) {
      setClaimQty(String(match.recommendedQty));
    } else {
      setClaimQty(String(match.openQty));
    }
  }

  function toggleApprove(requestId: string) {
    setApprovedIds((prev) => ({ ...prev, [requestId]: !prev[requestId] }));
  }

  const activeMatch = matches.find((m) => m.requestId === selectedRequest) || matches[0] || null;

  async function handleClaim(e: FormEvent) {
    e.preventDefault();
    if (!selectedRequest || !claimQty) return;

    setError('');
    setClaiming(true);

    try {
      const quantity = parseInt(claimQty, 10);
      if (quantity <= 0 || !Number.isInteger(quantity)) {
        setError('Quantity must be a positive whole number');
        setClaiming(false);
        return;
      }

      setLeft(0);
      await claim(quantity);
    } catch (err) {
      if (err instanceof ApiException) {
        if (err.code === 'CHANGED' && err.extra?.maxClaimableNow !== undefined) {
          setLeft(Number(err.extra.maxClaimableNow));
          setError(
            `Stock changed! Maximum claimable now: ${err.extra.maxClaimableNow} units`
          );
          loadMatches(); // Refresh
        } else if (err.code === 'FORBIDDEN') {
          setError('Only a signed-in Volunteer can claim a delivery transaction. Coordinators can review and approve recommendations for volunteer dispatch.');
        } else {
          setError(err.code);
        }
      } else {
        setError('Failed to claim delivery');
      }
    } finally {
      setClaiming(false);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-xl text-slate-600">Loading equity allocation plan...</div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <Link
                to="/inventory"
                className="text-sm text-sky-700 hover:text-sky-900"
              >
                ← Back to Inventory
              </Link>
              <h2 className="text-2xl font-bold text-slate-900 mt-1">
                Equity-Aware Allocation &amp; Matching
              </h2>
              <p className="text-sm text-slate-600">
                Two-stage fair distribution combining cold risk, deprivation, vulnerability, urgency, and unmet gap.
              </p>
            </div>
          </div>

          {plan?.disclaimer && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
              {plan.disclaimer}
            </div>
          )}

          {error && (
            <div className="rounded-md bg-red-50 border border-red-200 p-4">
              <div className="text-sm text-red-700">{error}</div>
            </div>
          )}

          {left > 0 && (
            <button onClick={() => claim(left).then(() => setLeft(0)).catch(() => { setLeft(0); setError('Stock changed again, please retry'); loadMatches(); })}
              className="px-4 py-2 rounded-md text-white bg-green-600">Claim {left} instead</button>
          )}
          {race && <div className="rounded-md bg-blue-50 border border-blue-200 p-4 text-sm text-blue-900">{race}</div>}

          {plan && <AllocationComparisonPanel plan={plan} />}

          {matches.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-lg shadow-sm border border-slate-200">
              <p className="text-gray-500">No matching open requests found for this inventory lot.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Shelter Priority Ranking */}
              <div className="lg:col-span-2 bg-white shadow-sm ring-1 ring-slate-200 overflow-hidden rounded-2xl">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-base font-semibold text-slate-900">
                    Shelter Priority Ranking ({matches.length})
                  </h3>
                  <span className="text-xs text-slate-500">Select a shelter to inspect &amp; claim</span>
                </div>
                <ul className="divide-y divide-slate-200">
                  {matches.map((match, index) => {
                    const isSelected = selectedRequest === match.requestId;
                    const isApproved = Boolean(approvedIds[match.requestId]);
                    return (
                      <li
                        key={match.requestId}
                        className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                          isSelected ? 'bg-sky-50/70 border-l-4 border-sky-600' : ''
                        }`}
                        onClick={() => selectMatch(match)}
                      >
                        <div className="px-5 py-4 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-slate-900 text-white text-xs font-bold">
                                  {index + 1}
                                </span>
                                <p className="text-sm font-bold text-slate-900">
                                  {match.name || 'Unnamed Shelter'}
                                </p>
                                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-slate-100 text-slate-700">
                                  {match.urgency}
                                </span>
                                {isApproved && (
                                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-100 text-emerald-800">
                                    Coordinator Approved
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-1">
                                Open: {match.openQty} of {match.requestedQty} {match.itemType}
                                {match.waitHours !== undefined ? ` • Waiting ${Math.floor(match.waitHours)}h` : ''}
                              </p>
                            </div>

                            <div className="text-right flex-shrink-0">
                              <div className="text-lg font-bold text-sky-700">
                                {match.score} <span className="text-xs font-normal text-slate-500">/100</span>
                              </div>
                              {match.recommendedQty !== undefined && (
                                <div className="text-xs font-semibold text-emerald-700">
                                  Rec: {match.recommendedQty} units
                                  {match.traditionalQty !== undefined && (
                                    <span className="text-slate-400 font-normal"> (Trad: {match.traditionalQty})</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {match.reasons.map((reason, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 rounded"
                              >
                                {reason}
                              </span>
                            ))}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Explanation Panel & Secure Claim Execution */}
              <div className="space-y-6">
                {activeMatch && (
                  <div className="bg-white shadow-sm ring-1 ring-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">
                          Allocation Explanation
                        </h3>
                        <p className="text-xs text-slate-500">{activeMatch.name || activeMatch.requestId}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleApprove(activeMatch.requestId)}
                        className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                          approvedIds[activeMatch.requestId]
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {approvedIds[activeMatch.requestId] ? 'Approved ✓' : 'Approve Split'}
                      </button>
                    </div>

                    {activeMatch.explanation && (
                      <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-md p-3">
                        {activeMatch.explanation}
                      </p>
                    )}

                    {activeMatch.breakdown && (
                      <div className="space-y-2.5">
                        <div className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                          Normalized Score Breakdown
                        </div>
                        {[
                          { label: 'Cold Risk (30%)', item: activeMatch.breakdown.coldRisk, color: 'bg-sky-600' },
                          { label: 'Deprivation / Wait (25%)', item: activeMatch.breakdown.deprivation, color: 'bg-indigo-600' },
                          { label: 'Vulnerability (20%)', item: activeMatch.breakdown.vulnerability, color: 'bg-purple-600' },
                          { label: 'Urgency (15%)', item: activeMatch.breakdown.urgency, color: 'bg-orange-500' },
                          { label: 'Unmet Gap (10%)', item: activeMatch.breakdown.unmetGap, color: 'bg-amber-500' },
                        ].map((row) => (
                          <div key={row.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-700">{row.label}</span>
                              <span className="font-medium text-slate-900">
                                {row.item.raw}/100 → +{row.item.contribution} pts
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div className={`h-full ${row.color} rounded-full`} style={{ width: `${row.item.raw}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {selectedRequest && !isVolunteer && (
                  <p className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-800 ring-1 ring-blue-100">
                    Volunteers claim deliveries from this lot. Sign in as a volunteer to claim for this shelter.
                  </p>
                )}

                {selectedRequest && isVolunteer && (
                  <div className="bg-white shadow-sm ring-1 ring-slate-200 rounded-2xl p-5">
                    <h3 className="text-base font-semibold text-slate-900 mb-3">
                      Execute Atomic Claim
                    </h3>
                    <form onSubmit={handleClaim} className="space-y-4">
                      <div>
                        <label
                          htmlFor="claimQty"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Quantity to Claim (Recommended: {activeMatch?.recommendedQty ?? '—'})
                        </label>
                        <input
                          type="number"
                          id="claimQty"
                          min="1"
                          step="1"
                          required
                          value={claimQty}
                          onChange={(e) => setClaimQty(e.target.value)}
                          className="mt-1 block w-full border border-slate-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-sky-500 focus:border-sky-500 sm:text-sm"
                          placeholder="Enter quantity"
                        />
                      </div>
                      <div className="flex flex-col gap-2">
                        <button
                          type="submit"
                          disabled={claiming}
                          className="w-full inline-flex justify-center items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white btn-gradient disabled:opacity-50"
                        >
                          {claiming ? 'Claiming...' : 'Claim Delivery (Atomic Transaction)'}
                        </button>
                        <button
                          type="button"
                          onClick={raceTest}
                          className="w-full px-4 py-2 text-xs rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          Race test (5 concurrent claims)
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
