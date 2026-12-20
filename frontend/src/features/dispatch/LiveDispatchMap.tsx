import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiException } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  DeliveryStage,
  DispatchTasksResponse,
  MapOverviewResponse,
  MultiStopRouteResponse,
  RiskCategory,
  VolunteerProfile,
} from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { ReliefMapCanvas } from './ReliefMapCanvas';

export default function LiveDispatchMap() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [mapData, setMapData] = useState<MapOverviewResponse | null>(null);
  const [dispatchData, setDispatchData] = useState<DispatchTasksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [shelterSearch, setShelterSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | DeliveryStage>('ALL');
  const [centreFilter, setCentreFilter] = useState<string>('ALL');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskCategory>('ALL');

  // Volunteer availability & explicit location consent
  const [volAvailable, setVolAvailable] = useState(false);
  const [volCapacity, setVolCapacity] = useState('50');
  const [volShareLoc, setVolShareLoc] = useState(false);
  const [volLat, setVolLat] = useState('');
  const [volLng, setVolLng] = useState('');
  const [pickMode, setPickMode] = useState(false);
  const [savingVol, setSavingVol] = useState(false);

  // Multi-stop route planner
  const [routeCapacity, setRouteCapacity] = useState('50');
  const [routeLotId, setRouteLotId] = useState('');
  const [plannedRoute, setPlannedRoute] = useState<MultiStopRouteResponse | null>(null);
  const [planningRoute, setPlanningRoute] = useState(false);
  const [claimingTask, setClaimingTask] = useState('');

  const keys = useRef<Record<string, string>>({});
  const keyFor = (s: string) => (keys.current[s] ??= crypto.randomUUID());

  const isVolunteer = user?.role === 'VOLUNTEER';

  // Full-page spinner only on first load; refreshes after an action run in the background
  // so the page doesn't collapse and the action's success/error message survives.
  const loadAll = useCallback(async (initial = false) => {
    if (initial) {
      setLoading(true);
      setError('');
    }
    try {
      const [m, d] = await Promise.all([
        api<MapOverviewResponse>('/map/overview'),
        api<DispatchTasksResponse>('/dispatch/tasks'),
      ]);
      setMapData(m);
      setDispatchData(d);

      if (isVolunteer) {
        try {
          const prof = await api<VolunteerProfile>('/volunteers/me');
          setVolAvailable(Boolean(prof.available));
          setVolCapacity(String(prof.capacity || 50));
          setRouteCapacity(String(prof.capacity || 50));
          setVolShareLoc(Boolean(prof.shareLocation));
          if (prof.location) {
            setVolLat(String(prof.location.lat));
            setVolLng(String(prof.location.lng));
          }
        } catch {
          // Optional profile fetch
        }
      }
    } catch {
      setError('Failed to load Live Relief Map & Dispatch data.');
    } finally {
      setLoading(false);
    }
  }, [isVolunteer]);

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  async function handleSaveVolunteer(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setSavingVol(true);
    try {
      const cap = parseInt(volCapacity, 10);
      if (!Number.isInteger(cap) || cap <= 0) {
        setError('Volunteer capacity must be a positive whole number');
        setSavingVol(false);
        return;
      }
      const body: Record<string, unknown> = {
        available: volAvailable,
        capacity: cap,
        shareLocation: volShareLoc,
      };
      if (volShareLoc) {
        if (!volLat.trim() || !volLng.trim()) {
          setError('Provide latitude and longitude (or click on the map) when location sharing is enabled');
          setSavingVol(false);
          return;
        }
        body.latitude = Number(volLat);
        body.longitude = Number(volLng);
      }

      await api('/volunteers/me', 'PATCH', body);
      setPickMode(false);
      setNotice('Volunteer availability and privacy preferences saved.');
      await loadAll();
    } catch {
      setError('Failed to update volunteer settings.');
    } finally {
      setSavingVol(false);
    }
  }

  async function handlePlanRoute(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    const cap = parseInt(routeCapacity, 10);
    if (!Number.isInteger(cap) || cap <= 0) {
      setError('Route capacity must be a positive whole number');
      return;
    }
    setPlanningRoute(true);
    try {
      const res = await api<MultiStopRouteResponse>('/dispatch/route', 'POST', {
        capacity: cap,
        ...(routeLotId ? { inventoryId: routeLotId } : {}),
      });
      setPlannedRoute(res);
    } catch (err) {
      if (err instanceof ApiException) setError(err.code);
      else setError('Failed to generate multi-stop route.');
    } finally {
      setPlanningRoute(false);
    }
  }

  async function handleClaimSingleTask(inventoryId: string, requestId: string, qty: number) {
    setError('');
    setNotice('');
    setClaimingTask(requestId);
    try {
      const sig = `dispatch:${inventoryId}:${requestId}:${qty}`;
      await api('/deliveries/claim', 'POST', { inventoryId, requestId, qty, key: keyFor(sig) });
      delete keys.current[sig];
      navigate('/deliveries');
    } catch (err) {
      if (err instanceof ApiException) {
        if (err.code === 'CHANGED') {
          setError(`Task stock changed! Max claimable now: ${err.extra?.maxClaimableNow ?? 0}`);
          await loadAll();
        } else if (err.code === 'FORBIDDEN') {
          setError('Only signed-in Volunteers can claim dispatch tasks.');
        } else {
          setError(`Claim failed: ${err.code}`);
        }
      } else {
        setError('Failed to claim dispatch task. Is the API running?');
      }
    } finally {
      setClaimingTask('');
    }
  }

  async function handleClaimPlannedRoute() {
    if (!plannedRoute || !plannedRoute.inventoryId) return;
    const deliveryStops = plannedRoute.orderedStops
      .filter((s) => s.stopType === 'DELIVERY' && s.requestId)
      .map((s) => ({
        inventoryId: plannedRoute.inventoryId!,
        requestId: s.requestId!,
        qty: s.qty,
      }));
    if (deliveryStops.length === 0) return;

    setError('');
    setNotice('');
    setPlanningRoute(true);
    try {
      const rKey = keyFor(`route:${plannedRoute.inventoryId}:${deliveryStops.map((s) => s.requestId).join(',')}`);
      const res = await api<{ claimed: unknown[]; conflicts: Array<{ requestId: string; code: string }> }>(
        '/dispatch/route/claim',
        'POST',
        { stops: deliveryStops, routeKey: rKey }
      );
      if (res.conflicts.length > 0) {
        setNotice(
          `Claimed ${res.claimed.length} stop(s); ${res.conflicts.length} stop(s) changed concurrently and were skipped.`
        );
      } else {
        setNotice(`Successfully claimed all ${res.claimed.length} route stop(s)!`);
      }
      await loadAll();
    } catch (err) {
      if (err instanceof ApiException) setError(err.code);
      else setError('Failed to claim route stops.');
    } finally {
      setPlanningRoute(false);
    }
  }

  const filteredCentres = useMemo(() => {
    if (!mapData) return [];
    if (centreFilter === 'ALL') return mapData.centres;
    return mapData.centres.filter((c) => c.inventoryId === centreFilter);
  }, [mapData, centreFilter]);

  const filteredShelters = useMemo(() => {
    if (!mapData) return [];
    const q = shelterSearch.trim().toLowerCase();
    return mapData.shelters.filter((s) => {
      if (q && !s.shelterName.toLowerCase().includes(q)) return false;
      if (riskFilter !== 'ALL' && s.riskCategory !== riskFilter) return false;
      return true;
    });
  }, [mapData, shelterSearch, riskFilter]);

  const filteredDeliveries = useMemo(() => {
    if (!mapData) return [];
    const q = shelterSearch.trim().toLowerCase();
    return mapData.deliveries.filter((d) => {
      if (stageFilter !== 'ALL' && d.stage !== stageFilter) return false;
      if (centreFilter !== 'ALL' && d.inventoryId !== centreFilter) return false;
      if (q && !d.shelterName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [mapData, stageFilter, centreFilter, shelterSearch]);

  const filteredTasks = useMemo(() => {
    if (!dispatchData) return [];
    const q = shelterSearch.trim().toLowerCase();
    return dispatchData.tasks.filter((t) => {
      if (q && !t.shelterName.toLowerCase().includes(q)) return false;
      if (centreFilter !== 'ALL' && t.inventoryId !== centreFilter) return false;
      if (riskFilter !== 'ALL' && t.weatherWarning.riskCategory !== riskFilter) return false;
      return true;
    });
  }, [dispatchData, shelterSearch, centreFilter, riskFilter]);

  if (loading) {
    return (
      <AppShell>
        <div className="max-w-7xl mx-auto py-16 px-4 text-center text-slate-600">
          Loading Live Relief Map &amp; GeoAI Dispatch...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Live Relief Map &amp; GeoAI Dispatch</h1>
            <p className="text-sm text-slate-600">
              Coordinate pickups, nearest suitable collection centres, volunteer routes, and weather-aware delivery staging.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadAll()}
            className="px-4 py-2 rounded-md text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 self-start"
          >
            Refresh Map &amp; Tasks
          </button>
        </div>

        {/* Straight-line distance notice */}
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
          <strong>Routing &amp; Distance Notice:</strong>{' '}
          {mapData?.distanceDisclaimer ||
            'Distances shown are straight-line (Haversine) distances, not actual road distances or travel ETAs.'}
        </div>

        {/* Fixed toast: claim buttons sit far down this page, so a message at the top would be off-screen */}
        {(error || notice) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`fixed bottom-6 right-6 z-50 flex max-w-sm items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-xl ring-1 ${error ? 'bg-rose-50 text-rose-800 ring-rose-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'}`}
          >
            <span className="flex-1">{error || notice}</span>
            <button type="button" onClick={() => { setError(''); setNotice(''); }} aria-label="Dismiss" className="font-bold opacity-60 hover:opacity-100">×</button>
          </div>
        )}

        {/* Weather-Aware Dispatch Advisories */}
        {mapData && mapData.weatherAlerts.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-amber-950">
                Weather-Aware Dispatch Advisories ({mapData.weatherAlerts.length})
              </h3>
              <span className="text-[11px] font-medium text-amber-800">
                Human approval required • Roads not assumed blocked
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {mapData.weatherAlerts.map((w) => (
                <div key={w.shelterId} className="text-xs text-amber-900 bg-white/70 rounded p-2.5 border border-amber-200">
                  {w.message}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Map Filters */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="search"
            value={shelterSearch}
            onChange={(e) => setShelterSearch(e.target.value)}
            placeholder="Filter by shelter name..."
            className="border border-slate-300 rounded-md px-3 py-1.5 text-xs focus:outline-none focus:ring-sky-500 focus:border-sky-500"
          />
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as 'ALL' | DeliveryStage)}
            className="border border-slate-300 rounded-md px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Delivery Stages</option>
            <option value="CLAIMED">CLAIMED</option>
            <option value="PICKED_UP">PICKED_UP</option>
            <option value="IN_TRANSIT">IN_TRANSIT</option>
            <option value="DELIVERED">DELIVERED</option>
          </select>
          <select
            value={centreFilter}
            onChange={(e) => setCentreFilter(e.target.value)}
            className="border border-slate-300 rounded-md px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Collection Centres</option>
            {mapData?.centres.map((c) => (
              <option key={c.inventoryId} value={c.inventoryId}>
                {c.location.label || c.inventoryId.slice(0, 12)} ({c.itemType}: {c.availableQty})
              </option>
            ))}
          </select>
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as 'ALL' | RiskCategory)}
            className="border border-slate-300 rounded-md px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Risk Levels</option>
            <option value="Severe">Severe</option>
            <option value="High">High</option>
            <option value="Elevated">Elevated</option>
            <option value="Watch">Watch</option>
          </select>
        </div>

        {/* Interactive Leaflet Map */}
        {mapData && (
          <ReliefMapCanvas
            centres={filteredCentres}
            shelters={filteredShelters}
            volunteers={mapData.volunteers}
            deliveries={filteredDeliveries}
            routeStops={plannedRoute?.orderedStops || []}
            pickMode={pickMode}
            onPickLocation={(lat, lng) => {
              setVolLat(String(lat));
              setVolLng(String(lng));
              setVolShareLoc(true);
              setPickMode(false);
            }}
          />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 cols: Dispatch Tasks & Active Deliveries */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  Available Dispatch Assignments ({filteredTasks.length})
                </h2>
                <span className="text-xs text-slate-500">Ranked by priority &amp; straight-line proximity</span>
              </div>
              {filteredTasks.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No open dispatch assignments match your current filters.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {filteredTasks.map((task) => (
                    <li key={task.taskId} className="p-4 sm:p-5 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{task.shelterName}</span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800">
                              {task.itemType} • {task.recommendedQty} / {task.requiredQty} units
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                              Priority {task.priorityScore}/100 ({task.urgency})
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1">
                            Pickup: <strong>{task.pickupLocation?.label || task.inventoryId.slice(0, 12)}</strong>
                            {task.pickupLocation ? ` (${task.pickupLocation.lat.toFixed(2)}, ${task.pickupLocation.lng.toFixed(2)})` : ' (no coords)'}
                            {' → '}
                            Destination:{' '}
                            {task.destinationLocation
                              ? `${task.destinationLocation.label || task.shelterName} (${task.destinationLocation.lat.toFixed(2)}, ${task.destinationLocation.lng.toFixed(2)})`
                              : 'No shelter coords'}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {task.distanceKm !== null
                              ? `${task.distanceKm} km straight-line distance (not road ETA)`
                              : 'Straight-line distance unavailable (missing coordinates)'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            type="button"
                            disabled={claimingTask === task.requestId}
                            onClick={() => handleClaimSingleTask(task.inventoryId, task.requestId, task.recommendedQty)}
                            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50"
                          >
                            {claimingTask === task.requestId ? 'Claiming...' : `Claim ${task.recommendedQty}`}
                          </button>
                        </div>
                      </div>

                      {task.weatherWarning.hasWarning && (
                        <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded p-2">
                          {task.weatherWarning.message}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Active Deliveries */}
            <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h2 className="text-base font-semibold text-slate-900">
                  Deliveries on Map ({filteredDeliveries.length})
                </h2>
              </div>
              {filteredDeliveries.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">No deliveries match current filters.</div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {filteredDeliveries.slice(0, 12).map((d) => (
                    <li key={d.deliveryId} className="px-5 py-3 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{d.shelterName}</span> • {d.qty} {d.itemType}
                        {d.straightLineKm !== null && (
                          <span className="text-slate-500"> • {d.straightLineKm} km straight-line</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold">
                          {d.stage}
                        </span>
                        <Link to={`/deliveries/${d.deliveryId}`} className="text-sky-700 font-semibold underline">
                          Open
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right Col: Multi-Stop Route Planner & Volunteer Opt-In Settings */}
          <div className="space-y-6">
            <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Nearest-Neighbour Route Planner</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Plans an ordered pickup + multi-shelter delivery sequence within vehicle/volunteer capacity.
                </p>
              </div>

              <form onSubmit={handlePlanRoute} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Volunteer Capacity (Units)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={routeCapacity}
                    onChange={(e) => setRouteCapacity(e.target.value)}
                    className="mt-1 block w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Source Lot (Optional)</label>
                  <select
                    value={routeLotId}
                    onChange={(e) => setRouteLotId(e.target.value)}
                    className="mt-1 block w-full border border-slate-300 rounded-md px-3 py-1.5 text-xs"
                  >
                    <option value="">Auto-select best suitable lot</option>
                    {mapData?.centres.map((c) => (
                      <option key={c.inventoryId} value={c.inventoryId}>
                        {c.location.label || c.inventoryId.slice(0, 12)} ({c.itemType}: {c.availableQty})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={planningRoute}
                  className="w-full px-4 py-2 rounded-md text-sm font-semibold btn-gradient disabled:opacity-50"
                >
                  {planningRoute ? 'Planning...' : 'Plan Multi-Stop Route'}
                </button>
              </form>

              {plannedRoute && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded border border-slate-200">
                    <div className="font-semibold text-slate-900 mb-1">Assignment Summary</div>
                    <p>{plannedRoute.assignmentSummary}</p>
                    <div className="mt-1.5 text-[11px] text-slate-500">
                      Total straight-line distance: <strong>{plannedRoute.totalStraightLineKm} km</strong> (not road distance/ETA) • Load: {plannedRoute.capacityUsed}/{plannedRoute.volunteerCapacity}
                    </div>
                  </div>

                  {plannedRoute.weatherWarnings.length > 0 && (
                    <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded">
                      <strong>Weather Review Recommended:</strong> {plannedRoute.weatherWarnings[0].message}
                    </div>
                  )}

                  {plannedRoute.orderedStops.length > 0 && (
                    <ol className="space-y-2">
                      {plannedRoute.orderedStops.map((stop) => (
                        <li key={`${stop.order}-${stop.stopType}`} className="text-xs border border-slate-200 rounded p-2.5">
                          <div className="flex justify-between font-semibold text-slate-900">
                            <span>
                              #{stop.order} {stop.stopType}: {stop.label}
                            </span>
                            <span>{stop.qty} units</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Leg: {stop.legDistanceKm} km • Cumulative: {stop.cumulativeDistanceKm} km straight-line
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}

                  {isVolunteer && plannedRoute.orderedStops.some((s) => s.stopType === 'DELIVERY') && (
                    <button
                      type="button"
                      onClick={handleClaimPlannedRoute}
                      disabled={planningRoute}
                      className="w-full px-4 py-2 rounded-md text-xs font-semibold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50"
                    >
                      Approve &amp; Claim All Planned Stops
                    </button>
                  )}
                </div>
              )}
            </div>

            {isVolunteer && (
              <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5 space-y-3">
                <h2 className="text-base font-semibold text-slate-900">Volunteer Availability &amp; Privacy</h2>
                <p className="text-xs text-slate-500">
                  Your coordinates are never collected or shared on the relief map unless you explicitly opt in below.
                </p>

                <form onSubmit={handleSaveVolunteer} className="space-y-3 text-xs">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={volAvailable}
                      onChange={(e) => setVolAvailable(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span className="font-medium text-slate-800">Available for dispatch assignments</span>
                  </label>

                  <div>
                    <label className="block font-medium text-slate-700">Carry Capacity (Units)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={volCapacity}
                      onChange={(e) => setVolCapacity(e.target.value)}
                      className="mt-1 block w-full border border-slate-300 rounded-md px-3 py-1.5"
                    />
                  </div>

                  <label className="flex items-center space-x-2 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={volShareLoc}
                      onChange={(e) => setVolShareLoc(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span className="font-medium text-slate-800">Explicitly share my location on relief map</span>
                  </label>

                  {volShareLoc && (
                    <div className="space-y-2 bg-slate-50 p-3 rounded border border-slate-200">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          step="any"
                          placeholder="Latitude"
                          value={volLat}
                          onChange={(e) => setVolLat(e.target.value)}
                          className="border border-slate-300 rounded px-2 py-1"
                        />
                        <input
                          type="number"
                          step="any"
                          placeholder="Longitude"
                          value={volLng}
                          onChange={(e) => setVolLng(e.target.value)}
                          className="border border-slate-300 rounded px-2 py-1"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setPickMode((v) => !v)}
                        className="w-full py-1.5 rounded border border-purple-300 bg-purple-50 text-purple-800 font-medium"
                      >
                        {pickMode ? 'Cancel Map Selection' : 'Pick Coordinates on Map'}
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingVol}
                    className="w-full px-4 py-2 rounded-md text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingVol ? 'Saving...' : 'Save Volunteer Settings'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
