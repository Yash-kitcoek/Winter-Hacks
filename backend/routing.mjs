import { Err, T, all, claim, get } from "./core.mjs";
import { aggregateShelters, haversineKm, isValidLocation, validateCoordinates } from "./coldwave.mjs";
import { buildAllocationComparison } from "./allocator.mjs";

export const STRAIGHT_LINE_DISCLAIMER =
  "Distances shown are straight-line (Haversine) distances, not actual road distances or travel ETAs.";

/**
 * Modular distance provider interface so a road-routing provider can be swapped in later.
 */
export const straightLineProvider = {
  distanceType: "STRAIGHT_LINE",
  disclaimer: STRAIGHT_LINE_DISCLAIMER,
  distanceKm(from, to) {
    return haversineKm(from, to);
  },
};

const URG_WEIGHT = { CRITICAL: 1, HIGH: 0.75, NORMAL: 0.5, LOW: 0.25 };

/**
 * Evaluates ColdWave forecast risk near a shelter for dispatch planning.
 * Never declares roads impassable based solely on weather; always requires human review.
 */
export function buildWeatherDispatchWarning(snapshot, shelterName) {
  if (!snapshot || !snapshot.weather) {
    return {
      hasWarning: false,
      weatherStatus: "UNAVAILABLE",
      severity: "NONE",
      roadStatusAssumed: false,
      requiresHumanApproval: false,
      message: null,
    };
  }

  const deteriorating = Boolean(snapshot.isDeteriorating);
  const highRisk = snapshot.riskCategory === "Severe" || snapshot.riskCategory === "High";
  if (!deteriorating && !highRisk) {
    return {
      hasWarning: false,
      weatherStatus: snapshot.freshnessStatus || "FRESH",
      severity: "NONE",
      riskCategory: snapshot.riskCategory,
      riskScore: snapshot.riskScore,
      roadStatusAssumed: false,
      requiresHumanApproval: false,
      message: null,
    };
  }

  const severity = snapshot.riskCategory === "Severe" || deteriorating ? "HIGH" : "ADVISORY";
  const temp = snapshot.weather.minTemp72hC;
  const wind = snapshot.weather.maxWindSpeedKmh;
  const label = shelterName || snapshot.shelterName || "shelter";

  return {
    hasWarning: true,
    weatherStatus: snapshot.freshnessStatus || "FRESH",
    severity,
    riskCategory: snapshot.riskCategory,
    riskScore: snapshot.riskScore,
    isDeteriorating: deteriorating,
    roadStatusAssumed: false,
    requiresHumanApproval: true,
    message: `Weather advisory near ${label}: ${snapshot.riskCategory || "Elevated"} cold exposure (${temp}°C min, ${wind} km/h wind${deteriorating ? ", deteriorating forecast" : ""}). Review dispatch timing and protective staging; road conditions are not inferred from weather alone.`,
  };
}

/**
 * Finds and ranks suitable collection centre lots for an open shelter request.
 */
export function findNearestCentresForRequest(
  request,
  lots,
  { snapshot = null, distanceProvider = straightLineProvider } = {}
) {
  const candidates = lots.filter((l) => l.itemType === request.itemType && (l.availableQty || 0) > 0);
  if (candidates.length === 0) return [];

  const reqLoc = isValidLocation(request.location) ? request.location : null;
  const urgScore = URG_WEIGHT[request.urgency] ?? 0.5;
  const coldScore = typeof snapshot?.riskScore === "number" ? snapshot.riskScore / 100 : 0.35;

  return candidates
    .map((lot) => {
      const lotLoc = isValidLocation(lot.location) ? lot.location : null;
      const straightLineKm = reqLoc && lotLoc ? distanceProvider.distanceKm(lotLoc, reqLoc) : null;
      const stockCoverage = Math.min(1, lot.availableQty / Math.max(1, request.openQty));
      const proximityScore = straightLineKm !== null ? 1 / (1 + straightLineKm / 25) : 0.15;
      const suitabilityScore = Math.round(
        (0.45 * proximityScore + 0.25 * stockCoverage + 0.15 * urgScore + 0.15 * coldScore) * 100
      );

      return {
        inventoryId: lot.inventoryId,
        centreId: lot.centreId,
        itemType: lot.itemType,
        availableQty: lot.availableQty,
        allocatableQty: Math.min(lot.availableQty, request.openQty),
        location: lotLoc,
        hasCoordinates: Boolean(lotLoc && reqLoc),
        distanceKm: straightLineKm,
        distanceType: distanceProvider.distanceType,
        suitabilityScore,
      };
    })
    .sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm || b.suitabilityScore - a.suitabilityScore;
      }
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return b.suitabilityScore - a.suitabilityScore || b.availableQty - a.availableQty;
    });
}

/**
 * Returns real saved geographical entities for the Leaflet Live Relief Map.
 */
export async function getMapOverview(db, { distanceProvider = straightLineProvider } = {}) {
  const [lots, requests, deliveries, snapshots, volunteers] = await Promise.all([
    all(db, T.inv),
    all(db, T.req),
    all(db, T.del),
    all(db, T.risk).catch(() => []),
    all(db, T.vol).catch(() => []),
  ]);

  const snapMap = new Map(snapshots.map((s) => [s.shelterId, s]));
  const lotMap = new Map(lots.map((l) => [l.inventoryId, l]));
  const reqMap = new Map(requests.map((r) => [r.requestId, r]));

  const centres = lots
    .filter((l) => isValidLocation(l.location))
    .map((l) => ({
      inventoryId: l.inventoryId,
      centreId: l.centreId,
      itemType: l.itemType,
      availableQty: l.availableQty,
      reservedQty: l.reservedQty,
      deliveredQty: l.deliveredQty,
      totalQty: l.totalQty,
      location: validateCoordinates(l.location),
    }));

  const aggregatedShelters = aggregateShelters(requests);
  const shelters = aggregatedShelters.map((s) => {
    const snap = snapMap.get(s.shelterId) || null;
    const weatherWarning = buildWeatherDispatchWarning(snap, s.shelterName);
    return {
      shelterId: s.shelterId,
      shelterName: s.shelterName,
      location: s.location,
      openQty: s.openQty,
      requestedQty: s.requestedQty,
      fulfilledQty: s.fulfilledQty,
      reservedQty: s.reservedQty,
      highestUrgency: s.highestUrgency,
      riskScore: snap?.riskScore ?? null,
      riskCategory: snap?.riskCategory ?? null,
      isDeteriorating: Boolean(snap?.isDeteriorating),
      freshnessStatus: snap?.freshnessStatus ?? "UNAVAILABLE",
      weatherWarning,
      openRequestIds: s.openRequestIds,
    };
  });

  // Strict privacy guard: expose volunteer locations ONLY when explicitly opted-in (shareLocation === true)
  const availableVolunteers = volunteers
    .filter((v) => v.available === true)
    .map((v) => ({
      volunteerId: v.volunteerId,
      displayName: v.displayName || `Volunteer ${String(v.volunteerId).slice(0, 6)}`,
      available: true,
      capacity: v.capacity || 50,
      shareLocation: Boolean(v.shareLocation),
      location: v.shareLocation === true && isValidLocation(v.location) ? validateCoordinates(v.location) : null,
      updatedAt: v.updatedAt || null,
    }));

  const mapDeliveries = deliveries.map((d) => {
    const lot = lotMap.get(d.inventoryId);
    const req = reqMap.get(d.requestId);
    const pickupLocation = isValidLocation(d.pickupLocation)
      ? validateCoordinates(d.pickupLocation)
      : isValidLocation(lot?.location)
        ? validateCoordinates(lot.location)
        : null;
    const destinationLocation = isValidLocation(d.destinationLocation)
      ? validateCoordinates(d.destinationLocation)
      : isValidLocation(req?.location)
        ? validateCoordinates(req.location)
        : null;

    return {
      deliveryId: d.deliveryId,
      inventoryId: d.inventoryId,
      requestId: d.requestId,
      volunteerId: d.volunteerId,
      itemType: lot?.itemType || req?.itemType || "OTHER",
      shelterName: req?.name || "Shelter",
      qty: d.qty,
      surplusQty: d.surplusQty || 0,
      stage: d.stage,
      pickupLocation,
      destinationLocation,
      straightLineKm:
        pickupLocation && destinationLocation
          ? distanceProvider.distanceKm(pickupLocation, destinationLocation)
          : null,
      createdAt: d.createdAt,
    };
  });

  const weatherAlerts = shelters
    .filter((s) => s.weatherWarning.hasWarning)
    .map((s) => ({
      shelterId: s.shelterId,
      shelterName: s.shelterName,
      location: s.location,
      ...s.weatherWarning,
    }));

  return {
    generatedAt: new Date().toISOString(),
    distanceType: distanceProvider.distanceType,
    distanceDisclaimer: distanceProvider.disclaimer,
    centres,
    shelters,
    volunteers: availableVolunteers,
    deliveries: mapDeliveries,
    weatherAlerts,
  };
}

/**
 * Generates volunteer dispatch tasks pairing open shelter needs with nearest suitable centres.
 */
export async function getDispatchTasks(db, { distanceProvider = straightLineProvider } = {}) {
  const [lots, requests, deliveries, snapshots] = await Promise.all([
    all(db, T.inv),
    all(db, T.req),
    all(db, T.del),
    all(db, T.risk).catch(() => []),
  ]);

  const snapMap = new Map(snapshots.map((s) => [s.shelterId, s]));
  const openRequests = requests.filter((r) => (r.openQty || 0) > 0);
  const availableLots = lots.filter((l) => (l.availableQty || 0) > 0);

  // Use equity allocation scores where lots match so priority aligns with Phase 2
  const lotScoresByReq = new Map();
  for (const lot of availableLots) {
    const plan = buildAllocationComparison(lot, openRequests, { snapshots, deliveries });
    for (const m of plan.matches) {
      const prev = lotScoresByReq.get(m.requestId);
      if (!prev || m.score > prev.score) {
        lotScoresByReq.set(m.requestId, { score: m.score, explanation: m.explanation });
      }
    }
  }

  const tasks = [];
  for (const r of openRequests) {
    const snap = snapMap.get(r.shelterId) || null;
    const candidates = findNearestCentresForRequest(r, availableLots, { snapshot: snap, distanceProvider });
    if (candidates.length === 0) continue;

    const best = candidates[0];
    const scoreMeta = lotScoresByReq.get(r.requestId);
    const weatherWarning = buildWeatherDispatchWarning(snap, r.name);

    tasks.push({
      taskId: `task_${best.inventoryId}_${r.requestId}`,
      inventoryId: best.inventoryId,
      centreId: best.centreId,
      requestId: r.requestId,
      shelterId: r.shelterId,
      shelterName: r.name || `Shelter ${String(r.shelterId).slice(0, 8)}`,
      itemType: r.itemType,
      requiredQty: r.openQty,
      availableQty: best.availableQty,
      recommendedQty: best.allocatableQty,
      urgency: r.urgency,
      priorityScore: scoreMeta?.score ?? Math.round((URG_WEIGHT[r.urgency] ?? 0.5) * 100),
      pickupLocation: best.location,
      destinationLocation: isValidLocation(r.location) ? validateCoordinates(r.location) : null,
      distanceKm: best.distanceKm,
      distanceType: distanceProvider.distanceType,
      candidateCentres: candidates,
      weatherWarning,
      status: "OPEN_FOR_CLAIM",
    });
  }

  tasks.sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
      b.recommendedQty - a.recommendedQty
  );

  return {
    generatedAt: new Date().toISOString(),
    distanceType: distanceProvider.distanceType,
    distanceDisclaimer: distanceProvider.disclaimer,
    tasks,
  };
}

/**
 * Pure nearest-neighbour multi-stop route planner operating on in-memory arrays.
 * Reused by both live dispatch and the isolated Emergency Simulator.
 */
export function planMultiStopRoutePure({
  lots,
  requests,
  deliveries = [],
  snapshots = [],
  inventoryId = null,
  capacity = 50,
  startLocation = null,
  distanceProvider = straightLineProvider,
} = {}) {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Err(400, "BAD_CAPACITY");
  }

  const effectiveStart = startLocation ? validateCoordinates(startLocation) : null;
  const snapMap = new Map(snapshots.map((s) => [s.shelterId, s]));
  const availableLots = lots.filter((l) => (l.availableQty || 0) > 0);
  if (availableLots.length === 0) {
    return {
      distanceType: distanceProvider.distanceType,
      distanceDisclaimer: distanceProvider.disclaimer,
      strategy: "nearest_neighbour",
      orderedStops: [],
      totalStraightLineKm: 0,
      totalAssignedQty: 0,
      capacityUsed: 0,
      volunteerCapacity: capacity,
      weatherWarnings: [],
      requiresHumanApproval: true,
      assignmentSummary: "No inventory lots currently have available stock for routing.",
    };
  }

  let selectedLot = inventoryId ? availableLots.find((l) => l.inventoryId === inventoryId) : null;
  if (inventoryId && !selectedLot) {
    throw new Err(409, "NO_AVAILABLE_STOCK");
  }

  if (!selectedLot) {
    const matchingLots = availableLots.filter((l) =>
      requests.some((r) => r.itemType === l.itemType && (r.openQty || 0) > 0 && isValidLocation(r.location))
    );
    const pool = matchingLots.length > 0 ? matchingLots : availableLots;
    selectedLot = [...pool].sort((a, b) => {
      const aLoc = isValidLocation(a.location) ? a.location : null;
      const bLoc = isValidLocation(b.location) ? b.location : null;
      if (effectiveStart && aLoc && bLoc) {
        return distanceProvider.distanceKm(effectiveStart, aLoc) - distanceProvider.distanceKm(effectiveStart, bLoc);
      }
      if (aLoc && !bLoc) return -1;
      if (!aLoc && bLoc) return 1;
      return b.availableQty - a.availableQty;
    })[0];
  }

  const plan = buildAllocationComparison(selectedLot, requests, { snapshots, deliveries });
  const scoreMap = new Map(plan.matches.map((m) => [m.requestId, m.score]));

  const eligibleStops = requests.filter(
    (r) => r.itemType === selectedLot.itemType && (r.openQty || 0) > 0 && isValidLocation(r.location)
  );

  const loadBudget = Math.min(capacity, selectedLot.availableQty);
  if (loadBudget <= 0 || eligibleStops.length === 0) {
    return {
      distanceType: distanceProvider.distanceType,
      distanceDisclaimer: distanceProvider.disclaimer,
      strategy: "nearest_neighbour",
      inventoryId: selectedLot.inventoryId,
      itemType: selectedLot.itemType,
      orderedStops: [],
      totalStraightLineKm: 0,
      totalAssignedQty: 0,
      capacityUsed: 0,
      volunteerCapacity: capacity,
      weatherWarnings: [],
      requiresHumanApproval: true,
      assignmentSummary:
        eligibleStops.length === 0
          ? `No open ${selectedLot.itemType} shelter requests with valid coordinates match lot ${selectedLot.inventoryId}.`
          : "Selected lot has zero available capacity.",
    };
  }

  const pickupLoc = isValidLocation(selectedLot.location) ? validateCoordinates(selectedLot.location) : null;
  let currentPos = pickupLoc || effectiveStart;
  const startToPickupKm =
    effectiveStart && pickupLoc ? distanceProvider.distanceKm(effectiveStart, pickupLoc) : 0;

  let remainingCap = loadBudget;
  const unvisited = [...eligibleStops];
  const deliveryStops = [];
  let totalKm = startToPickupKm;
  const weatherWarnings = [];

  while (remainingCap > 0 && unvisited.length > 0) {
    unvisited.sort((a, b) => {
      const da = currentPos ? distanceProvider.distanceKm(currentPos, a.location) : 0;
      const db = currentPos ? distanceProvider.distanceKm(currentPos, b.location) : 0;
      if (da !== db) return da - db;
      return (scoreMap.get(b.requestId) || 0) - (scoreMap.get(a.requestId) || 0);
    });

    const nextReq = unvisited.shift();
    const stopLoc = validateCoordinates(nextReq.location);
    const legKm = currentPos ? distanceProvider.distanceKm(currentPos, stopLoc) : 0;
    const qty = Math.min(remainingCap, nextReq.openQty);
    if (qty <= 0) continue;

    totalKm = Number((totalKm + legKm).toFixed(1));
    remainingCap -= qty;
    currentPos = stopLoc;

    const snap = snapMap.get(nextReq.shelterId) || null;
    const warning = buildWeatherDispatchWarning(snap, nextReq.name);
    if (warning.hasWarning) {
      weatherWarnings.push({ shelterId: nextReq.shelterId, shelterName: nextReq.name, ...warning });
    }

    deliveryStops.push({
      order: deliveryStops.length + 2,
      stopType: "DELIVERY",
      requestId: nextReq.requestId,
      shelterId: nextReq.shelterId,
      label: nextReq.name || `Shelter ${String(nextReq.shelterId).slice(0, 8)}`,
      location: stopLoc,
      itemType: selectedLot.itemType,
      qty,
      openQty: nextReq.openQty,
      priorityScore: scoreMap.get(nextReq.requestId) ?? 50,
      legDistanceKm: legKm,
      cumulativeDistanceKm: totalKm,
      weatherWarning: warning,
    });
  }

  const totalAssignedQty = loadBudget - remainingCap;
  const pickupStop = {
    order: 1,
    stopType: "PICKUP",
    inventoryId: selectedLot.inventoryId,
    label: pickupLoc?.label || `Collection Centre (${selectedLot.inventoryId.slice(0, 10)})`,
    location: pickupLoc,
    itemType: selectedLot.itemType,
    qty: totalAssignedQty,
    legDistanceKm: startToPickupKm,
    cumulativeDistanceKm: startToPickupKm,
    weatherWarning: null,
  };

  const orderedStops = totalAssignedQty > 0 ? [pickupStop, ...deliveryStops] : [];

  return {
    distanceType: distanceProvider.distanceType,
    distanceDisclaimer: distanceProvider.disclaimer,
    strategy: "nearest_neighbour",
    inventoryId: selectedLot.inventoryId,
    itemType: selectedLot.itemType,
    orderedStops,
    totalStraightLineKm: Number(totalKm.toFixed(1)),
    totalAssignedQty,
    capacityUsed: totalAssignedQty,
    volunteerCapacity: capacity,
    weatherWarnings,
    requiresHumanApproval: true,
    assignmentSummary:
      orderedStops.length > 0
        ? `Pickup ${totalAssignedQty} ${selectedLot.itemType} from ${pickupStop.label} and deliver across ${deliveryStops.length} shelter stop(s) over ${totalKm.toFixed(1)} km straight-line distance.`
        : "No route stops could be scheduled.",
  };
}

/**
 * Nearest-neighbour multi-stop volunteer route planner.
 * Plans pickup from a suitable centre lot followed by ordered shelter delivery stops within volunteer capacity.
 */
export async function planMultiStopRoute(
  db,
  {
    volunteerId = null,
    inventoryId = null,
    capacity = 50,
    startLocation = null,
    distanceProvider = straightLineProvider,
  } = {}
) {
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Err(400, "BAD_CAPACITY");
  }

  let effectiveStart = startLocation ? validateCoordinates(startLocation) : null;
  if (!effectiveStart && volunteerId) {
    const vol = await get(db, T.vol, volunteerId).catch(() => null);
    if (vol?.shareLocation === true && isValidLocation(vol.location)) {
      effectiveStart = validateCoordinates(vol.location);
    }
  }

  const [lots, requests, deliveries, snapshots] = await Promise.all([
    all(db, T.inv),
    all(db, T.req),
    all(db, T.del),
    all(db, T.risk).catch(() => []),
  ]);

  return planMultiStopRoutePure({
    lots,
    requests,
    deliveries,
    snapshots,
    inventoryId,
    capacity,
    startLocation: effectiveStart,
    distanceProvider,
  });
}

/**
 * Claims all delivery stops in a planned route using existing atomic DynamoDB claim transactions.
 */
export async function claimRouteStops(db, user, { stops, routeKey }) {
  if (!Array.isArray(stops) || stops.length === 0) {
    throw new Err(400, "MISSING_STOPS");
  }
  if (!routeKey) {
    throw new Err(400, "MISSING_KEY");
  }

  const claimed = [];
  const conflicts = [];

  for (const stop of stops) {
    if (!stop.inventoryId || !stop.requestId || !Number.isInteger(stop.qty) || stop.qty <= 0) {
      conflicts.push({ requestId: stop.requestId || "unknown", code: "BAD_STOP" });
      continue;
    }
    try {
      const delivery = await claim(db, user, {
        inventoryId: stop.inventoryId,
        requestId: stop.requestId,
        qty: stop.qty,
        key: `${routeKey}:${stop.requestId}`,
      });
      claimed.push(delivery);
    } catch (err) {
      conflicts.push({
        requestId: stop.requestId,
        code: err?.code || "CLAIM_FAILED",
        extra: err?.extra,
      });
    }
  }

  return { claimed, conflicts };
}
