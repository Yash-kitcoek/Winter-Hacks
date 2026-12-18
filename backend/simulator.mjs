import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { Err, T, all, get } from "./core.mjs";
import { aggregateShelters, calculateColdRisk, isValidLocation } from "./coldwave.mjs";
import { buildAllocationComparison, computeGini, scoreRequestEquity } from "./allocator.mjs";
import { STRAIGHT_LINE_DISCLAIMER, findNearestCentresForRequest, planMultiStopRoutePure } from "./routing.mjs";

export const SIMULATION_LABEL =
  "SIMULATED WHAT-IF SCENARIO — Isolated in-memory calculation; does not modify live inventory, requests, or deliveries.";

export const SIMULATION_PRESETS = [
  {
    id: "SEVERE_COLD_WAVE",
    name: "Severe Cold Wave",
    description: "Temperatures fall by 10°C while winter-relief shelter demand increases by 40%.",
    inputs: {
      tempDeltaC: -10,
      blanketDeltaPct: 0,
      jacketDeltaPct: 0,
      shelterDemandDeltaPct: 40,
      volunteerAvailabilityPct: 100,
      disruptedCentreDropPct: 0,
      disruptPrimaryCentre: false,
      disruptPrimaryShelter: false,
    },
  },
  {
    id: "INVENTORY_DISRUPTION",
    name: "Inventory Disruption",
    description: "Primary collection centre loses 75% of available stock and overall blanket inventory drops 25%.",
    inputs: {
      tempDeltaC: 0,
      blanketDeltaPct: -25,
      jacketDeltaPct: 0,
      shelterDemandDeltaPct: 0,
      volunteerAvailabilityPct: 100,
      disruptedCentreDropPct: 75,
      disruptPrimaryCentre: true,
      disruptPrimaryShelter: false,
    },
  },
  {
    id: "VOLUNTEER_SHORTAGE",
    name: "Volunteer Shortage",
    description: "75% of active volunteers become unavailable, reducing transport capacity.",
    inputs: {
      tempDeltaC: 0,
      blanketDeltaPct: 0,
      jacketDeltaPct: 0,
      shelterDemandDeltaPct: 0,
      volunteerAvailabilityPct: 25,
      disruptedCentreDropPct: 0,
      disruptPrimaryCentre: false,
      disruptPrimaryShelter: false,
    },
  },
  {
    id: "SHELTER_DISRUPTION",
    name: "Shelter & Hub Disruption",
    description: "Primary shelter becomes temporarily inaccessible and primary depot goes offline, triggering reassignment.",
    inputs: {
      tempDeltaC: -3,
      blanketDeltaPct: 0,
      jacketDeltaPct: 0,
      shelterDemandDeltaPct: 10,
      volunteerAvailabilityPct: 100,
      disruptedCentreDropPct: 100,
      disruptPrimaryCentre: true,
      disruptPrimaryShelter: true,
    },
  },
];

function boundedNum(val, min, max, fallback, code) {
  if (val === undefined || val === null || val === "") return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) throw new Err(400, code);
  return n;
}

export function validateSimulationInputs(raw = {}) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Err(400, "BAD_SIMULATION_INPUTS");
  }
  const preset = raw.presetId ? SIMULATION_PRESETS.find((p) => p.id === raw.presetId) : null;
  const merged = { ...(preset ? preset.inputs : {}), ...raw };

  const inaccessibleShelterIds = Array.isArray(merged.inaccessibleShelterIds)
    ? [...new Set(merged.inaccessibleShelterIds.map(String).filter(Boolean))]
    : [];
  const unavailableCentreIds = Array.isArray(merged.unavailableCentreIds)
    ? [...new Set(merged.unavailableCentreIds.map(String).filter(Boolean))]
    : [];

  return {
    scenarioName:
      typeof merged.scenarioName === "string" && merged.scenarioName.trim()
        ? merged.scenarioName.trim().slice(0, 100)
        : preset?.name || "Custom What-If Scenario",
    presetId: preset?.id || null,
    tempDeltaC: boundedNum(merged.tempDeltaC, -30, 20, 0, "BAD_TEMP_DELTA"),
    blanketDeltaPct: boundedNum(merged.blanketDeltaPct, -100, 300, 0, "BAD_INVENTORY_DELTA"),
    jacketDeltaPct: boundedNum(merged.jacketDeltaPct, -100, 300, 0, "BAD_INVENTORY_DELTA"),
    shelterDemandDeltaPct: boundedNum(merged.shelterDemandDeltaPct, -90, 300, 0, "BAD_DEMAND_DELTA"),
    volunteerAvailabilityPct: boundedNum(merged.volunteerAvailabilityPct, 0, 100, 100, "BAD_VOLUNTEER_PCT"),
    disruptedCentreDropPct: boundedNum(merged.disruptedCentreDropPct, 0, 100, 0, "BAD_CENTRE_DROP"),
    disruptPrimaryCentre: Boolean(merged.disruptPrimaryCentre),
    disruptPrimaryShelter: Boolean(merged.disruptPrimaryShelter),
    inaccessibleShelterIds,
    unavailableCentreIds,
  };
}

function shiftWeatherByDelta(weather, tempDeltaC) {
  if (!weather) return null;
  if (tempDeltaC === 0) return structuredClone(weather);
  const shift = (v) => Number((Number(v) + tempDeltaC).toFixed(1));
  const nextCoolingDrop =
    tempDeltaC < 0
      ? Number((Number(weather.coolingDropC || 0) + Math.abs(tempDeltaC)).toFixed(1))
      : Math.max(0, Number((Number(weather.coolingDropC || 0) - tempDeltaC * 0.5).toFixed(1)));

  return {
    ...weather,
    currentTempC: shift(weather.currentTempC),
    currentApparentTempC: shift(weather.currentApparentTempC),
    minTemp24hC: shift(weather.minTemp24hC),
    minTemp72hC: shift(weather.minTemp72hC),
    minApparentTemp24hC: shift(weather.minApparentTemp24hC),
    minApparentTemp72hC: shift(weather.minApparentTemp72hC),
    coolingDropC: nextCoolingDrop,
    hourly: Array.isArray(weather.hourly)
      ? weather.hourly.map((h) => ({
          ...h,
          tempC: shift(h.tempC),
          apparentTempC: shift(h.apparentTempC),
        }))
      : [],
  };
}

function evaluateState({
  lots,
  requests,
  deliveries,
  snapshots,
  volunteers,
  inaccessibleSet,
  unavailableCentreSet,
  nowMs,
}) {
  const snapMap = new Map(snapshots.map((s) => [s.shelterId, s]));
  const aggregated = aggregateShelters(requests);

  const riskDistribution = { Watch: 0, Elevated: 0, High: 0, Severe: 0, Unavailable: 0 };
  const shelterRisks = aggregated.map((s) => {
    const snap = snapMap.get(s.shelterId) || null;
    if (!snap || snap.riskScore === null || snap.riskScore === undefined) {
      riskDistribution.Unavailable += 1;
    } else if (snap.riskCategory) {
      riskDistribution[snap.riskCategory] = (riskDistribution[snap.riskCategory] || 0) + 1;
    }
    return {
      shelterId: s.shelterId,
      shelterName: s.shelterName,
      riskScore: snap?.riskScore ?? null,
      riskCategory: snap?.riskCategory ?? null,
      isDeteriorating: Boolean(snap?.isDeteriorating),
      inaccessible: inaccessibleSet.has(s.shelterId),
    };
  });

  // Available supply summary on this isolated snapshot
  const activeLots = lots
    .filter((l) => !unavailableCentreSet.has(l.inventoryId) && !unavailableCentreSet.has(l.centreId) && (l.availableQty || 0) > 0)
    .sort((a, b) => b.availableQty - a.availableQty || String(a.inventoryId).localeCompare(String(b.inventoryId)));

  const supplyByType = {};
  for (const l of activeLots) {
    supplyByType[l.itemType] = (supplyByType[l.itemType] || 0) + l.availableQty;
  }
  const totalAvailableSupply = activeLots.reduce((s, l) => s + l.availableQty, 0);

  // Clone requests for sequential multi-lot virtual equity allocation (never touches DB!)
  const workingReqs = structuredClone(requests);
  const allocByReq = new Map(workingReqs.map((r) => [r.requestId, 0]));
  const priorityByReq = new Map();

  const maxOpenQty = Math.max(1, ...workingReqs.map((r) => Number(r.openQty || 0)));
  for (const r of workingReqs) {
    const scored = scoreRequestEquity(r, {
      snapshot: snapMap.get(r.shelterId) || null,
      maxOpenQty,
      nowMs,
    });
    priorityByReq.set(r.requestId, scored.priorityScore);
  }

  for (const lot of activeLots) {
    const accessibleOpen = workingReqs.filter(
      (r) => !inaccessibleSet.has(r.shelterId) && r.itemType === lot.itemType && (r.openQty || 0) > 0
    );
    if (accessibleOpen.length === 0) continue;

    const plan = buildAllocationComparison(lot, accessibleOpen, { snapshots, deliveries, nowMs });
    for (const m of plan.matches) {
      if (m.recommendedQty <= 0) continue;
      allocByReq.set(m.requestId, (allocByReq.get(m.requestId) || 0) + m.recommendedQty);
      const target = workingReqs.find((r) => r.requestId === m.requestId);
      if (target) {
        target.openQty = Math.max(0, target.openQty - m.recommendedQty);
        target.reservedQty = (target.reservedQty || 0) + m.recommendedQty;
      }
    }
  }

  // Aggregate demand, coverage, and Gini across all shelters
  const totalDemand = requests.reduce((s, r) => s + Math.max(0, Number(r.openQty || 0)), 0);
  let totalAllocated = 0;
  const shelterMap = new Map();

  for (const r of requests) {
    const recQty = allocByReq.get(r.requestId) || 0;
    totalAllocated += recQty;
    const sKey = r.shelterId || r.requestId;
    const entry = shelterMap.get(sKey) || {
      shelterId: sKey,
      shelterName: r.name || sKey,
      requestedQty: 0,
      openBefore: 0,
      allocatedQty: 0,
      coveredAfter: 0,
      remainingShortage: 0,
      inaccessible: inaccessibleSet.has(sKey),
    };
    const reqQty = Math.max(0, Number(r.requestedQty || r.openQty || 0));
    const coveredBefore = Number(r.fulfilledQty || 0) + Number(r.reservedQty || 0);
    entry.requestedQty += reqQty;
    entry.openBefore += Math.max(0, Number(r.openQty || 0));
    entry.allocatedQty += recQty;
    entry.coveredAfter += coveredBefore + recQty;
    entry.remainingShortage += Math.max(0, Number(r.openQty || 0) - recQty);
    shelterMap.set(sKey, entry);
  }

  const shelterCoverage = Array.from(shelterMap.values()).map((s) => ({
    ...s,
    coveragePct: s.requestedQty > 0 ? Number((Math.min(1, s.coveredAfter / s.requestedQty) * 100).toFixed(1)) : 100,
    coverageRatio: s.requestedQty > 0 ? Math.min(1, s.coveredAfter / s.requestedQty) : 1,
  }));

  const giniCoefficient = computeGini(shelterCoverage.map((s) => s.coverageRatio));
  const remainingShortage = Math.max(0, totalDemand - totalAllocated);
  const demandFulfilledPct = totalDemand > 0 ? Number(((totalAllocated / totalDemand) * 100).toFixed(1)) : 0;

  // Volunteer capacity & simulated route estimate (using Phase 3 pure planner)
  const activeVolunteers = volunteers.filter((v) => v.available === true);
  const totalVolunteerCapacity = activeVolunteers.reduce((s, v) => s + (v.capacity || 50), 0);
  const maxSingleRouteCap = activeVolunteers.length > 0 ? Math.max(...activeVolunteers.map((v) => v.capacity || 50)) : 0;

  let routePlan = {
    orderedStops: [],
    totalStraightLineKm: 0,
    totalAssignedQty: 0,
  };
  if (activeVolunteers.length > 0 && activeLots.length > 0) {
    const accessibleRequestsForRoute = requests.filter((r) => !inaccessibleSet.has(r.shelterId));
    routePlan = planMultiStopRoutePure({
      lots: activeLots,
      requests: accessibleRequestsForRoute,
      deliveries,
      snapshots,
      capacity: totalVolunteerCapacity > 0 ? totalVolunteerCapacity : maxSingleRouteCap || 50,
    });
  }

  return {
    riskDistribution,
    shelterRisks,
    totalDemand,
    totalAvailableSupply,
    supplyByType,
    totalAllocated,
    remainingShortage,
    demandFulfilledPct,
    giniCoefficient,
    sheltersReached: shelterCoverage.filter((s) => s.allocatedQty > 0).length,
    shelterCoverage,
    priorityByReq: Object.fromEntries(priorityByReq),
    allocByReq: Object.fromEntries(allocByReq),
    volunteerCount: activeVolunteers.length,
    totalVolunteerCapacity,
    capacityGapUnits: Math.max(0, totalAllocated - totalVolunteerCapacity),
    routeStopsCount: routePlan.orderedStops.filter((s) => s.stopType === "DELIVERY").length,
    estimatedRouteKm: routePlan.totalStraightLineKm,
  };
}

/**
 * Pure What-If Simulator operating exclusively on isolated in-memory copies.
 */
export function runSimulationPure(
  { lots = [], requests = [], deliveries = [], snapshots = [], volunteers = [] },
  rawInputs = {},
  { nowMs = Date.now() } = {}
) {
  const inputs = validateSimulationInputs(rawInputs);

  // Clone baseline completely
  const baseLots = structuredClone(lots);
  const baseRequests = structuredClone(requests);
  const baseDeliveries = structuredClone(deliveries);
  const baseSnapshots = structuredClone(snapshots);
  const baseVolunteers = structuredClone(volunteers);

  const before = evaluateState({
    lots: baseLots,
    requests: baseRequests,
    deliveries: baseDeliveries,
    snapshots: baseSnapshots,
    volunteers: baseVolunteers,
    inaccessibleSet: new Set(),
    unavailableCentreSet: new Set(),
    nowMs,
  });

  // Build isolated scenario copy
  const simLots = structuredClone(lots);
  const simRequests = structuredClone(requests);
  const simSnapshots = structuredClone(snapshots);
  let simVolunteers = structuredClone(volunteers);

  const unavailableCentreSet = new Set(inputs.unavailableCentreIds);
  if (inputs.disruptPrimaryCentre && unavailableCentreSet.size === 0 && simLots.length > 0) {
    const primary = [...simLots].sort((a, b) => (b.availableQty || 0) - (a.availableQty || 0))[0];
    if (primary) {
      if (inputs.disruptedCentreDropPct >= 100) {
        unavailableCentreSet.add(primary.inventoryId);
      } else if (inputs.disruptedCentreDropPct > 0) {
        primary.availableQty = Math.max(
          0,
          Math.round(primary.availableQty * (1 - inputs.disruptedCentreDropPct / 100))
        );
      }
    }
  } else if (inputs.disruptedCentreDropPct > 0 && unavailableCentreSet.size > 0) {
    for (const l of simLots) {
      if (unavailableCentreSet.has(l.inventoryId) || unavailableCentreSet.has(l.centreId)) {
        if (inputs.disruptedCentreDropPct < 100) {
          l.availableQty = Math.max(
            0,
            Math.round(l.availableQty * (1 - inputs.disruptedCentreDropPct / 100))
          );
          unavailableCentreSet.delete(l.inventoryId);
          unavailableCentreSet.delete(l.centreId);
        }
      }
    }
  }

  // Apply item-level inventory percentage deltas
  for (const l of simLots) {
    if (l.itemType === "BLANKET" && inputs.blanketDeltaPct !== 0) {
      l.availableQty = Math.max(0, Math.round(l.availableQty * (1 + inputs.blanketDeltaPct / 100)));
    }
    if (l.itemType === "JACKET" && inputs.jacketDeltaPct !== 0) {
      l.availableQty = Math.max(0, Math.round(l.availableQty * (1 + inputs.jacketDeltaPct / 100)));
    }
  }

  const inaccessibleSet = new Set(inputs.inaccessibleShelterIds);
  if (inputs.disruptPrimaryShelter && inaccessibleSet.size === 0 && simRequests.length > 0) {
    const sortedReqs = [...simRequests].sort((a, b) => (b.openQty || 0) - (a.openQty || 0));
    if (sortedReqs[0]?.shelterId) inaccessibleSet.add(sortedReqs[0].shelterId);
  }

  // Apply shelter demand percentage delta
  if (inputs.shelterDemandDeltaPct !== 0) {
    const factor = 1 + inputs.shelterDemandDeltaPct / 100;
    for (const r of simRequests) {
      const nextOpen = Math.max(0, Math.round((r.openQty || 0) * factor));
      const delta = nextOpen - (r.openQty || 0);
      r.openQty = nextOpen;
      r.requestedQty = Math.max(r.fulfilledQty + r.reservedQty + nextOpen, (r.requestedQty || 0) + delta);
    }
  }

  // Recalculate ColdWave risk snapshots using shifted weather temperatures
  const recalculatedSnapshots = simSnapshots.map((snap) => {
    if (!snap.weather) return snap;
    const shiftedWeather = shiftWeatherByDelta(snap.weather, inputs.tempDeltaC);
    const recalculated = calculateColdRisk(shiftedWeather);
    return {
      ...snap,
      weather: shiftedWeather,
      riskScore: recalculated.riskScore,
      riskCategory: recalculated.riskCategory,
      isDeteriorating: recalculated.isDeteriorating,
      factors: recalculated.factors,
      contributingFactors: recalculated.contributingFactors,
    };
  });

  // Apply volunteer availability percentage
  const availList = simVolunteers.filter((v) => v.available === true);
  if (inputs.volunteerAvailabilityPct === 0) {
    simVolunteers = simVolunteers.map((v) => ({ ...v, available: false }));
  } else if (inputs.volunteerAvailabilityPct < 100 && availList.length > 0) {
    const keepCount = Math.max(0, Math.floor((availList.length * inputs.volunteerAvailabilityPct) / 100));
    if (keepCount === 0) {
      // Scale single volunteer capacity down proportionally when only 1 volunteer exists
      simVolunteers = simVolunteers.map((v) =>
        v.available
          ? { ...v, capacity: Math.max(1, Math.round((v.capacity || 50) * (inputs.volunteerAvailabilityPct / 100))) }
          : v
      );
    } else {
      const keepIds = new Set(availList.slice(0, keepCount).map((v) => v.volunteerId));
      simVolunteers = simVolunteers.map((v) =>
        v.available && !keepIds.has(v.volunteerId) ? { ...v, available: false } : v
      );
    }
  }

  const after = evaluateState({
    lots: simLots,
    requests: simRequests,
    deliveries: structuredClone(deliveries),
    snapshots: recalculatedSnapshots,
    volunteers: simVolunteers,
    inaccessibleSet,
    unavailableCentreSet,
    nowMs,
  });

  // Identify newly High/Severe shelters
  const beforeRiskMap = new Map(before.shelterRisks.map((s) => [s.shelterId, s]));
  const newlyHighRiskShelters = after.shelterRisks.filter((s) => {
    const prev = beforeRiskMap.get(s.shelterId);
    const wasHigh = prev?.riskCategory === "High" || prev?.riskCategory === "Severe";
    const isHigh = s.riskCategory === "High" || s.riskCategory === "Severe";
    return isHigh && !wasHigh;
  });

  // Suggested reassignments when centres or shelters are disrupted
  const reassignments = [];
  const activeSimLots = simLots.filter(
    (l) => !unavailableCentreSet.has(l.inventoryId) && !unavailableCentreSet.has(l.centreId) && l.availableQty > 0
  );
  for (const r of simRequests) {
    if ((r.openQty || 0) <= 0) continue;
    if (inaccessibleSet.has(r.shelterId)) {
      reassignments.push({
        type: "SHELTER_INACCESSIBLE",
        shelterId: r.shelterId,
        shelterName: r.name || r.shelterId,
        qty: r.openQty,
        message: `${r.name || r.shelterId} is marked inaccessible; hold/stage ${r.openQty} ${r.itemType} units or coordinate alternate handover point.`,
      });
      continue;
    }
    if (unavailableCentreSet.size > 0) {
      const alt = findNearestCentresForRequest(r, activeSimLots);
      if (alt.length > 0) {
        reassignments.push({
          type: "CENTRE_REASSIGNMENT",
          shelterId: r.shelterId,
          shelterName: r.name || r.shelterId,
          toInventoryId: alt[0].inventoryId,
          qty: alt[0].allocatableQty,
          distanceKm: alt[0].distanceKm,
          message: `Reassign ${alt[0].allocatableQty} ${r.itemType} for ${r.name || r.shelterId} from backup centre ${alt[0].inventoryId.slice(0, 10)}${alt[0].distanceKm !== null ? ` (${alt[0].distanceKm} km straight-line)` : ""}.`,
        });
      }
    }
  }

  // Per-request priority & allocation changes
  const requestChanges = requests.map((r) => {
    const bPri = before.priorityByReq[r.requestId] ?? 0;
    const aPri = after.priorityByReq[r.requestId] ?? 0;
    const bAlloc = before.allocByReq[r.requestId] ?? 0;
    const aAlloc = after.allocByReq[r.requestId] ?? 0;
    return {
      requestId: r.requestId,
      shelterId: r.shelterId,
      shelterName: r.name || r.shelterId,
      itemType: r.itemType,
      beforePriority: bPri,
      afterPriority: aPri,
      priorityDelta: aPri - bPri,
      beforeAllocated: bAlloc,
      afterAllocated: aAlloc,
      allocationDelta: aAlloc - bAlloc,
    };
  });

  // Clean shelter & centre lists for UI selector controls
  const entities = {
    shelters: aggregateShelters(requests).map((s) => ({
      shelterId: s.shelterId,
      shelterName: s.shelterName,
      hasLocation: isValidLocation(s.location),
    })),
    centres: lots.map((l) => ({
      inventoryId: l.inventoryId,
      centreId: l.centreId,
      itemType: l.itemType,
      availableQty: l.availableQty,
      label: l.location?.label || `${l.itemType} (${l.inventoryId.slice(0, 10)})`,
    })),
  };

  return {
    isSimulated: true,
    simulationLabel: SIMULATION_LABEL,
    distanceType: "STRAIGHT_LINE",
    distanceDisclaimer: STRAIGHT_LINE_DISCLAIMER,
    generatedAt: new Date(nowMs).toISOString(),
    scenarioName: inputs.scenarioName,
    inputs,
    before,
    after,
    comparison: {
      newlyHighRiskShelters,
      additionalInventoryRequired: Math.max(0, after.totalDemand - before.totalDemand),
      shortageDelta: after.remainingShortage - before.remainingShortage,
      allocatedDelta: after.totalAllocated - before.totalAllocated,
      giniDelta: Number((after.giniCoefficient - before.giniCoefficient).toFixed(4)),
      demandFulfilledPctDelta: Number((after.demandFulfilledPct - before.demandFulfilledPct).toFixed(1)),
      volunteerCapacityDelta: after.totalVolunteerCapacity - before.totalVolunteerCapacity,
      routeDistanceDeltaKm: Number((after.estimatedRouteKm - before.estimatedRouteKm).toFixed(1)),
      reassignments,
      requestChanges,
    },
    entities,
  };
}

export async function runSimulation(db, rawInputs = {}, opts = {}) {
  const [lots, requests, deliveries, snapshots, volunteers] = await Promise.all([
    all(db, T.inv),
    all(db, T.req),
    all(db, T.del),
    all(db, T.risk).catch(() => []),
    all(db, T.vol).catch(() => []),
  ]);

  return runSimulationPure({ lots, requests, deliveries, snapshots, volunteers }, rawInputs, opts);
}

/**
 * Saves a simulation snapshot ONLY in the isolated Simulations table (never touches production tables).
 */
export async function saveSimulation(db, user, rawInputs = {}, opts = {}) {
  const result = await runSimulation(db, rawInputs, opts);
  const record = {
    simulationId: "sim_" + crypto.randomUUID(),
    createdBy: user,
    createdAt: result.generatedAt,
    isSimulated: true,
    scenarioName: result.scenarioName,
    inputs: result.inputs,
    before: {
      totalDemand: result.before.totalDemand,
      totalAvailableSupply: result.before.totalAvailableSupply,
      totalAllocated: result.before.totalAllocated,
      remainingShortage: result.before.remainingShortage,
      demandFulfilledPct: result.before.demandFulfilledPct,
      giniCoefficient: result.before.giniCoefficient,
      riskDistribution: result.before.riskDistribution,
      volunteerCount: result.before.volunteerCount,
      totalVolunteerCapacity: result.before.totalVolunteerCapacity,
      estimatedRouteKm: result.before.estimatedRouteKm,
    },
    after: {
      totalDemand: result.after.totalDemand,
      totalAvailableSupply: result.after.totalAvailableSupply,
      totalAllocated: result.after.totalAllocated,
      remainingShortage: result.after.remainingShortage,
      demandFulfilledPct: result.after.demandFulfilledPct,
      giniCoefficient: result.after.giniCoefficient,
      riskDistribution: result.after.riskDistribution,
      volunteerCount: result.after.volunteerCount,
      totalVolunteerCapacity: result.after.totalVolunteerCapacity,
      estimatedRouteKm: result.after.estimatedRouteKm,
    },
    comparison: {
      newlyHighRiskCount: result.comparison.newlyHighRiskShelters.length,
      additionalInventoryRequired: result.comparison.additionalInventoryRequired,
      shortageDelta: result.comparison.shortageDelta,
      allocatedDelta: result.comparison.allocatedDelta,
      giniDelta: result.comparison.giniDelta,
      demandFulfilledPctDelta: result.comparison.demandFulfilledPctDelta,
      volunteerCapacityDelta: result.comparison.volunteerCapacityDelta,
      routeDistanceDeltaKm: result.comparison.routeDistanceDeltaKm,
      reassignmentsCount: result.comparison.reassignments.length,
    },
    fullResult: result,
  };

  await db.send(new PutCommand({ TableName: T.sim, Item: record }));
  return record;
}

export async function listSimulations(db) {
  const items = await all(db, T.sim).catch(() => []);
  return items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

export async function getSimulation(db, simulationId) {
  const item = await get(db, T.sim, simulationId);
  if (!item) throw new Err(404, "NOT_FOUND");
  return item;
}
