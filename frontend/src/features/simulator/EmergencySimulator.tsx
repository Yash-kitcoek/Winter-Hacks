import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { SavedSimulationRecord, SimulationPreset, SimulationRunResponse } from '../../lib/types';
import { AppShell } from '../../components/AppShell';
import { SimulationComparisonCharts } from './SimulationComparisonCharts';

const DEFAULT_FORM = {
  scenarioName: 'Custom What-If Scenario',
  presetId: null as string | null,
  tempDeltaC: 0,
  blanketDeltaPct: 0,
  jacketDeltaPct: 0,
  shelterDemandDeltaPct: 0,
  volunteerAvailabilityPct: 100,
  disruptedCentreDropPct: 0,
  disruptPrimaryCentre: false,
  disruptPrimaryShelter: false,
  inaccessibleShelterIds: [] as string[],
  unavailableCentreIds: [] as string[],
};

export default function EmergencySimulator() {
  const [presets, setPresets] = useState<SimulationPreset[]>([]);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [result, setResult] = useState<SimulationRunResponse | null>(null);
  const [history, setHistory] = useState<SavedSimulationRecord[]>([]);
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    initialize();
  }, []);

  async function initialize() {
    setLoading(true);
    setError('');
    try {
      const [presetList, baselineRun, saved] = await Promise.all([
        api<SimulationPreset[]>('/simulations/presets'),
        api<SimulationRunResponse>('/simulations/run', 'POST', DEFAULT_FORM),
        api<SavedSimulationRecord[]>('/simulations').catch(() => []),
      ]);
      setPresets(presetList);
      setResult(baselineRun);
      setHistory(saved);
      if (saved.length >= 2) {
        setCompareA(saved[0].simulationId);
        setCompareB(saved[1].simulationId);
      }
    } catch {
      setError('Failed to initialize Emergency Simulator.');
    } finally {
      setLoading(false);
    }
  }

  async function runScenario(payload = form) {
    setRunning(true);
    setError('');
    setNotice('');
    try {
      const res = await api<SimulationRunResponse>('/simulations/run', 'POST', payload);
      setResult(res);
    } catch {
      setError('Failed to execute What-If simulation.');
    } finally {
      setRunning(false);
    }
  }

  async function saveScenario() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await api<SavedSimulationRecord>('/simulations', 'POST', form);
      setResult(saved.fullResult);
      const list = await api<SavedSimulationRecord[]>('/simulations');
      setHistory(list);
      setNotice(`Saved simulated scenario "${saved.scenarioName}" to simulation history.`);
    } catch {
      setError('Failed to save simulation snapshot.');
    } finally {
      setSaving(false);
    }
  }

  function applyPreset(p: SimulationPreset) {
    const next = {
      ...DEFAULT_FORM,
      ...p.inputs,
      scenarioName: p.name,
      presetId: p.id,
      inaccessibleShelterIds: [],
      unavailableCentreIds: [],
    };
    setForm(next);
    runScenario(next);
  }

  function resetScenario() {
    setForm(DEFAULT_FORM);
    runScenario(DEFAULT_FORM);
  }

  function toggleListItem(field: 'inaccessibleShelterIds' | 'unavailableCentreIds', id: string) {
    setForm((prev) => {
      const exists = prev[field].includes(id);
      return {
        ...prev,
        presetId: null,
        [field]: exists ? prev[field].filter((x) => x !== id) : [...prev[field], id],
      };
    });
  }

  const savedA = history.find((h) => h.simulationId === compareA) || null;
  const savedB = history.find((h) => h.simulationId === compareB) || null;

  if (loading) {
    return (
      <AppShell>
        <div className="max-w-7xl mx-auto py-16 px-4 text-center text-slate-600">
          Loading WinterAid Emergency Simulator...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900">WinterAid Emergency What-If Simulator</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                ISOLATED SANDBOX
              </span>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              Stress-test cold-risk, equity allocation, and volunteer routing using real algorithms without touching live data.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetScenario}
              className="px-3 py-2 rounded-md text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              Reset Scenario
            </button>
            <button
              type="button"
              onClick={saveScenario}
              disabled={saving}
              className="px-3 py-2 rounded-md text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save to History'}
            </button>
            <button
              type="button"
              onClick={() => runScenario(form)}
              disabled={running}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {running ? 'Simulating...' : 'Run Simulation'}
            </button>
          </div>
        </div>

        {/* Mandatory Isolation Banner */}
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 font-medium">
          {result?.simulationLabel ||
            'SIMULATED WHAT-IF SCENARIO — Isolated in-memory calculation; does not modify live inventory, requests, or deliveries.'}
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

        {/* Scenario Presets */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Predefined Emergency Scenarios</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  form.presetId === p.id
                    ? 'border-amber-500 bg-amber-50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">{p.name}</div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{p.description}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Scenario Controls */}
          <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Scenario Parameters</h2>

            <div>
              <label className="block text-xs font-medium text-slate-700">Scenario Name</label>
              <input
                type="text"
                value={form.scenarioName}
                onChange={(e) => setForm({ ...form, scenarioName: e.target.value })}
                className="mt-1 block w-full border border-slate-300 rounded-md px-3 py-1.5 text-xs"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Temperature Change</span>
                <span className="font-bold text-sky-700">{form.tempDeltaC > 0 ? `+${form.tempDeltaC}` : form.tempDeltaC}°C</span>
              </div>
              <input
                type="range"
                min="-20"
                max="10"
                step="1"
                value={form.tempDeltaC}
                onChange={(e) => setForm({ ...form, presetId: null, tempDeltaC: Number(e.target.value) })}
                className="w-full mt-1"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Blanket Inventory Delta</span>
                <span className="font-bold">{form.blanketDeltaPct > 0 ? `+${form.blanketDeltaPct}` : form.blanketDeltaPct}%</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                step="5"
                value={form.blanketDeltaPct}
                onChange={(e) => setForm({ ...form, presetId: null, blanketDeltaPct: Number(e.target.value) })}
                className="w-full mt-1"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Jacket Inventory Delta</span>
                <span className="font-bold">{form.jacketDeltaPct > 0 ? `+${form.jacketDeltaPct}` : form.jacketDeltaPct}%</span>
              </div>
              <input
                type="range"
                min="-100"
                max="100"
                step="5"
                value={form.jacketDeltaPct}
                onChange={(e) => setForm({ ...form, presetId: null, jacketDeltaPct: Number(e.target.value) })}
                className="w-full mt-1"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Shelter Demand Change</span>
                <span className="font-bold text-amber-700">
                  {form.shelterDemandDeltaPct > 0 ? `+${form.shelterDemandDeltaPct}` : form.shelterDemandDeltaPct}%
                </span>
              </div>
              <input
                type="range"
                min="-50"
                max="200"
                step="10"
                value={form.shelterDemandDeltaPct}
                onChange={(e) => setForm({ ...form, presetId: null, shelterDemandDeltaPct: Number(e.target.value) })}
                className="w-full mt-1"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span>Volunteer Availability</span>
                <span className="font-bold text-purple-700">{form.volunteerAvailabilityPct}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={form.volunteerAvailabilityPct}
                onChange={(e) => setForm({ ...form, presetId: null, volunteerAvailabilityPct: Number(e.target.value) })}
                className="w-full mt-1"
              />
            </div>

            {result && result.entities.shelters.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700 mb-2">Mark Shelters Inaccessible</div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {result.entities.shelters.map((s) => (
                    <label key={s.shelterId} className="flex items-center space-x-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.inaccessibleShelterIds.includes(s.shelterId)}
                        onChange={() => toggleListItem('inaccessibleShelterIds', s.shelterId)}
                      />
                      <span className="truncate">{s.shelterName}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {result && result.entities.centres.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700 mb-2">Mark Collection Centres Offline</div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {result.entities.centres.map((c) => (
                    <label key={c.inventoryId} className="flex items-center space-x-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.unavailableCentreIds.includes(c.inventoryId)}
                        onChange={() => toggleListItem('unavailableCentreIds', c.inventoryId)}
                      />
                      <span className="truncate">
                        {c.label} ({c.availableQty} {c.itemType})
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Results & Before vs After */}
          {result && (
            <div className="lg:col-span-2 space-y-6">
              {/* Before vs After KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">Demand &amp; Additional Need</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {result.before.totalDemand} → {result.after.totalDemand}
                  </div>
                  <div className="text-xs text-amber-700 mt-0.5">
                    +{result.comparison.additionalInventoryRequired} additional units needed
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">Supply vs Remaining Shortage</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {result.before.remainingShortage} →{' '}
                    <span className={result.after.remainingShortage > result.before.remainingShortage ? 'text-red-600' : 'text-emerald-700'}>
                      {result.after.remainingShortage}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Supply: {result.before.totalAvailableSupply} → {result.after.totalAvailableSupply} units
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">Newly High/Severe Risk</div>
                  <div className="mt-1 text-lg font-bold text-red-600">
                    +{result.comparison.newlyHighRiskShelters.length} shelter(s)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Fulfilled: {result.before.demandFulfilledPct}% → {result.after.demandFulfilledPct}%
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">Fairness (Gini Coefficient)</div>
                  <div className="mt-1 text-lg font-bold text-sky-700">
                    {result.before.giniCoefficient.toFixed(3)} → {result.after.giniCoefficient.toFixed(3)}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Delta: {result.comparison.giniDelta >= 0 ? '+' : ''}
                    {result.comparison.giniDelta.toFixed(3)} (0 = equal)
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">Volunteer Capacity</div>
                  <div className="mt-1 text-lg font-bold text-purple-700">
                    {result.before.totalVolunteerCapacity} → {result.after.totalVolunteerCapacity} units
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {result.after.capacityGapUnits > 0
                      ? `${result.after.capacityGapUnits} unit capacity shortfall`
                      : `${result.after.volunteerCount} active volunteer(s)`}
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm">
                  <div className="text-[11px] font-medium text-slate-500 uppercase">Est. Route (Straight-Line)</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {result.before.estimatedRouteKm} → {result.after.estimatedRouteKm} km
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {result.after.routeStopsCount} stop(s) • not road ETA
                  </div>
                </div>
              </div>

              <SimulationComparisonCharts result={result} />

              {/* Revised Priority & Allocations Table */}
              <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Simulated Priority &amp; Revised Shelter Allocations
                  </h3>
                  <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                    SIMULATED OUTPUT
                  </span>
                </div>
                {result.comparison.requestChanges.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No open requests in baseline snapshot.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-4 py-2 text-left font-medium">Shelter</th>
                          <th className="px-4 py-2 text-left font-medium">Item</th>
                          <th className="px-4 py-2 text-right font-medium">Priority (Before → After)</th>
                          <th className="px-4 py-2 text-right font-medium">Allocated (Before → After)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.comparison.requestChanges.map((rc) => (
                          <tr key={rc.requestId}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">{rc.shelterName}</td>
                            <td className="px-4 py-2.5 text-slate-600">{rc.itemType}</td>
                            <td className="px-4 py-2.5 text-right">
                              {rc.beforePriority} → <strong>{rc.afterPriority}</strong>
                              {rc.priorityDelta !== 0 && (
                                <span className={`ml-1 ${rc.priorityDelta > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                                  ({rc.priorityDelta > 0 ? '+' : ''}
                                  {rc.priorityDelta})
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {rc.beforeAllocated} → <strong>{rc.afterAllocated}</strong>
                              {rc.allocationDelta !== 0 && (
                                <span className={`ml-1 ${rc.allocationDelta > 0 ? 'text-emerald-600' : 'text-amber-700'}`}>
                                  ({rc.allocationDelta > 0 ? '+' : ''}
                                  {rc.allocationDelta})
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Suggested Reassignments */}
              {result.comparison.reassignments.length > 0 && (
                <div className="bg-white rounded-lg border border-amber-200 p-5 space-y-2 shadow-sm">
                  <h3 className="text-sm font-semibold text-amber-950">
                    Suggested Reassignments &amp; Contingencies ({result.comparison.reassignments.length})
                  </h3>
                  {result.comparison.reassignments.map((r, i) => (
                    <div key={`${r.shelterId}-${i}`} className="text-xs bg-amber-50 border border-amber-200 rounded p-2.5 text-amber-950">
                      {r.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Simulation History & Side-by-Side Comparator */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Saved Simulation History ({history.length})</h2>
            <span className="text-xs text-slate-500">Stored separately from production inventory &amp; deliveries</span>
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-slate-500">No saved simulations yet. Click &ldquo;Save to History&rdquo; above to store a scenario.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {history.slice(0, 6).map((item) => (
                  <div key={item.simulationId} className="border border-slate-200 rounded-md p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-start">
                      <span className="font-bold text-slate-900">{item.scenarioName}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">SIMULATED</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{new Date(item.createdAt).toLocaleString()}</div>
                    <div className="text-slate-700">
                      Fulfilled: {item.after.demandFulfilledPct ?? 0}% • Shortage: {item.after.remainingShortage ?? 0} • Gini:{' '}
                      {(item.after.giniCoefficient ?? 0).toFixed(3)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...DEFAULT_FORM, ...item.inputs });
                        setResult(item.fullResult);
                      }}
                      className="text-sky-700 font-semibold underline"
                    >
                      Load Scenario
                    </button>
                  </div>
                ))}
              </div>

              {history.length >= 2 && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-800">Compare Saved Scenarios</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={compareA}
                      onChange={(e) => setCompareA(e.target.value)}
                      className="border border-slate-300 rounded-md px-3 py-1.5 text-xs"
                    >
                      {history.map((h) => (
                        <option key={h.simulationId} value={h.simulationId}>
                          A: {h.scenarioName} ({new Date(h.createdAt).toLocaleDateString()})
                        </option>
                      ))}
                    </select>
                    <select
                      value={compareB}
                      onChange={(e) => setCompareB(e.target.value)}
                      className="border border-slate-300 rounded-md px-3 py-1.5 text-xs"
                    >
                      {history.map((h) => (
                        <option key={h.simulationId} value={h.simulationId}>
                          B: {h.scenarioName} ({new Date(h.createdAt).toLocaleDateString()})
                        </option>
                      ))}
                    </select>
                  </div>

                  {savedA && savedB && (
                    <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 rounded p-3 border border-slate-200">
                      <div>
                        <div className="font-bold text-slate-900">{savedA.scenarioName}</div>
                        <div>Demand: {savedA.after.totalDemand} | Allocated: {savedA.after.totalAllocated}</div>
                        <div>Shortage: {savedA.after.remainingShortage} | Gini: {(savedA.after.giniCoefficient ?? 0).toFixed(3)}</div>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">{savedB.scenarioName}</div>
                        <div>Demand: {savedB.after.totalDemand} | Allocated: {savedB.after.totalAllocated}</div>
                        <div>Shortage: {savedB.after.remainingShortage} | Gini: {(savedB.after.giniCoefficient ?? 0).toFixed(3)}</div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
