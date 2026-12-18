/**
 * Configurable Equity-Aware Allocation Engine
 * Priority formula: P = 0.30*C + 0.25*D + 0.20*V + 0.15*U + 0.10*G
 * Disclaimer: Initial heuristic humanitarian triage weights, not medically validated clinical thresholds.
 */
export const ALLOCATOR_CONFIG = {
  weights: {
    coldRisk: 0.30,
    deprivation: 0.25,
    vulnerability: 0.20,
    urgency: 0.15,
    unmetGap: 0.10,
  },
  urgencyScores: {
    CRITICAL: 100,
    HIGH: 75,
    NORMAL: 50,
    LOW: 25,
  },
  defaults: {
    coldRiskWhenMissing: 35,
    vulnerabilityWhenMissing: 30,
  },
  deprivationHorizonHours: 72,
  stageAShare: 0.60, // Up to 60% of scarce supply reserved for Stage A baseline equity pass
  stageAMinPriority: 40, // Priority threshold for Stage A eligibility (falls back to all if none qualify)
  disclaimer:
    "Equity-aware allocation weights are initial heuristic operational parameters for winter relief triage, not medically validated clinical thresholds.",
};

const TRADITIONAL_URG = { CRITICAL: 1, HIGH: 0.75, NORMAL: 0.5, LOW: 0.25 };

const clamp = (min, max, val) => Math.max(min, Math.min(max, val));

/**
 * Computes Gini coefficient over an array of non-negative coverage ratios in [0, 1].
 * Returns 0 for empty sets, singletons, or zero-sum distributions.
 */
export function computeGini(values) {
  const n = values.length;
  if (n <= 1) return 0;
  const clean = values.map((v) => (Number.isFinite(v) && v >= 0 ? v : 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;

  let diffSum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      diffSum += Math.abs(clean[i] - clean[j]);
    }
  }
  return Number((diffSum / (2 * n * sum)).toFixed(4));
}

function resolvePeopleAffected(r) {
  if (Number.isInteger(r.peopleAffected) && r.peopleAffected > 0) return r.peopleAffected;
  if (Number.isInteger(r.peopleCount) && r.peopleCount > 0) return r.peopleCount;
  return null;
}

function resolveVulnerableCount(r, peopleAffected) {
  if (!Number.isInteger(r.vulnerablePeopleCount) || r.vulnerablePeopleCount < 0) return null;
  if (peopleAffected !== null) return Math.min(r.vulnerablePeopleCount, peopleAffected);
  return r.vulnerablePeopleCount;
}

/**
 * Scores a single open shelter request across the 5 normalized (0-100) equity dimensions.
 */
export function scoreRequestEquity(
  request,
  { snapshot = null, latestDeliveredAt = null, maxOpenQty = 1, nowMs = Date.now(), config = ALLOCATOR_CONFIG } = {}
) {
  const w = config.weights;

  // 1. C: Operational cold-risk score (0-100)
  const hasColdRisk = typeof snapshot?.riskScore === "number" && Number.isFinite(snapshot.riskScore);
  const C = clamp(0, 100, hasColdRisk ? snapshot.riskScore : config.defaults.coldRiskWhenMissing);

  // 2. D: Deprivation / waiting-time score (0-100)
  const reportedMs = Date.parse(request.reportedAt || request.createdAt);
  const waitHours = Number.isFinite(reportedMs) ? Math.max(0, (nowMs - reportedMs) / 3600000) : 0;

  const effectiveLastDel = request.lastDeliveryAt || latestDeliveredAt;
  const lastDelMs = effectiveLastDel ? Date.parse(effectiveLastDel) : NaN;
  const hoursSinceDelivery = Number.isFinite(lastDelMs) ? Math.max(0, (nowMs - lastDelMs) / 3600000) : null;

  const effectiveDeprivationHours =
    hoursSinceDelivery !== null ? Math.max(waitHours, hoursSinceDelivery) : waitHours * 1.15;
  const waitComponent = Math.min(100, (effectiveDeprivationHours / config.deprivationHorizonHours) * 100);
  const currentCovered = Number(request.fulfilledQty || 0) + Number(request.reservedQty || 0);
  const requestedQty = Math.max(1, Number(request.requestedQty || request.openQty || 1));
  const coverageRatioBefore = clamp(0, 1, currentCovered / requestedQty);
  const coverageDeficit = 1 - coverageRatioBefore;
  const D = clamp(0, 100, 0.70 * waitComponent + 30 * coverageDeficit);

  // 3. V: Aggregate vulnerability indicator (0-100)
  const peopleAffected = resolvePeopleAffected(request);
  const vulnerableCount = resolveVulnerableCount(request, peopleAffected);
  let V = config.defaults.vulnerabilityWhenMissing;
  let vulnerabilitySource = "DEFAULT_NEUTRAL";

  if (vulnerableCount !== null && peopleAffected !== null && peopleAffected > 0) {
    const shareScore = Math.min(1, vulnerableCount / peopleAffected / 0.6) * 70;
    const scaleScore = Math.min(1, vulnerableCount / 50) * 30;
    V = clamp(0, 100, shareScore + scaleScore);
    vulnerabilitySource = "REPORTED_RATIO";
  } else if (vulnerableCount !== null) {
    V = clamp(0, 100, (vulnerableCount / 40) * 100);
    vulnerabilitySource = "REPORTED_COUNT";
  } else if (peopleAffected !== null) {
    V = clamp(0, 100, 20 + Math.min(40, (peopleAffected / 100) * 40));
    vulnerabilitySource = "PEOPLE_AFFECTED";
  }

  // 4. U: Existing request urgency (0-100)
  const U = config.urgencyScores[request.urgency] ?? config.urgencyScores.NORMAL;

  // 5. G: Unmet inventory gap (0-100)
  const openQty = Math.max(0, Number(request.openQty || 0));
  const unmetRatio = clamp(0, 1, openQty / requestedQty);
  const relativeScale = maxOpenQty > 0 ? clamp(0, 1, openQty / maxOpenQty) : 0;
  const G = openQty > 0 ? clamp(0, 100, 65 * unmetRatio + 35 * relativeScale) : 0;

  const coldContribution = Number((w.coldRisk * C).toFixed(1));
  const deprivationContribution = Number((w.deprivation * D).toFixed(1));
  const vulnerabilityContribution = Number((w.vulnerability * V).toFixed(1));
  const urgencyContribution = Number((w.urgency * U).toFixed(1));
  const unmetGapContribution = Number((w.unmetGap * G).toFixed(1));

  const priorityScore = clamp(
    0,
    100,
    Math.round(
      coldContribution +
        deprivationContribution +
        vulnerabilityContribution +
        urgencyContribution +
        unmetGapContribution
    )
  );

  return {
    priorityScore,
    waitHours: Number(waitHours.toFixed(1)),
    coverageRatioBefore: Number(coverageRatioBefore.toFixed(4)),
    coldRiskSource: hasColdRisk ? "COLDWAVE_SNAPSHOT" : "DEFAULT_NEUTRAL",
    riskCategory: snapshot?.riskCategory || null,
    vulnerabilitySource,
    peopleAffected,
    vulnerablePeopleCount: vulnerableCount,
    breakdown: {
      coldRisk: { raw: Number(C.toFixed(1)), weight: w.coldRisk, contribution: coldContribution },
      deprivation: { raw: Number(D.toFixed(1)), weight: w.deprivation, contribution: deprivationContribution },
      vulnerability: { raw: Number(V.toFixed(1)), weight: w.vulnerability, contribution: vulnerabilityContribution },
      urgency: { raw: Number(U.toFixed(1)), weight: w.urgency, contribution: urgencyContribution },
      unmetGap: { raw: Number(G.toFixed(1)), weight: w.unmetGap, contribution: unmetGapContribution },
    },
  };
}

/**
 * Computes fairness and fulfillment metrics for a candidate allocation plan over the same demand pool.
 */
export function computePlanMetrics(scoredRequests, allocationsByRequestId) {
  if (scoredRequests.length === 0) {
    return {
      totalOpenDemand: 0,
      totalRequestedDemand: 0,
      totalAllocatedUnits: 0,
      unmetDemand: 0,
      demandFulfilledPct: 0,
      overallCoveragePct: 0,
      sheltersReached: 0,
      totalRequests: 0,
      unmetNeedHours: 0,
      giniCoefficient: 0,
      shelterCoverage: [],
    };
  }

  let totalOpenDemand = 0;
  let totalRequestedDemand = 0;
  let totalAllocatedUnits = 0;
  let totalCoveredAfter = 0;
  let unmetNeedHours = 0;
  let sheltersReached = 0;

  const shelterMap = new Map();

  for (const r of scoredRequests) {
    const allocated = allocationsByRequestId.get(r.requestId) || 0;
    const open = Math.max(0, Number(r.openQty || 0));
    const reqQty = Math.max(0, Number(r.requestedQty || open));
    const coveredBefore = Number(r.fulfilledQty || 0) + Number(r.reservedQty || 0);
    const coveredAfter = coveredBefore + allocated;
    const remainingOpen = Math.max(0, open - allocated);

    totalOpenDemand += open;
    totalRequestedDemand += reqQty;
    totalAllocatedUnits += allocated;
    totalCoveredAfter += coveredAfter;
    unmetNeedHours += remainingOpen * Math.max(1, r.waitHours || 0);
    if (allocated > 0) sheltersReached += 1;

    const sKey = r.shelterId || r.requestId;
    const prev = shelterMap.get(sKey) || {
      shelterId: sKey,
      shelterName: r.name || sKey,
      requestedQty: 0,
      coveredBefore: 0,
      allocatedQty: 0,
      coveredAfter: 0,
      remainingOpen: 0,
    };
    prev.requestedQty += reqQty;
    prev.coveredBefore += coveredBefore;
    prev.allocatedQty += allocated;
    prev.coveredAfter += coveredAfter;
    prev.remainingOpen += remainingOpen;
    shelterMap.set(sKey, prev);
  }

  const shelterCoverage = Array.from(shelterMap.values()).map((s) => ({
    ...s,
    coverageRatio: s.requestedQty > 0 ? Number(clamp(0, 1, s.coveredAfter / s.requestedQty).toFixed(4)) : 1,
  }));

  const giniCoefficient = computeGini(shelterCoverage.map((s) => s.coverageRatio));
  const unmetDemand = Math.max(0, totalOpenDemand - totalAllocatedUnits);
  const demandFulfilledPct =
    totalOpenDemand > 0 ? Number(((totalAllocatedUnits / totalOpenDemand) * 100).toFixed(1)) : 0;
  const overallCoveragePct =
    totalRequestedDemand > 0 ? Number(((totalCoveredAfter / totalRequestedDemand) * 100).toFixed(1)) : 0;

  return {
    totalOpenDemand,
    totalRequestedDemand,
    totalAllocatedUnits,
    unmetDemand,
    demandFulfilledPct,
    overallCoveragePct,
    sheltersReached,
    totalRequests: scoredRequests.length,
    unmetNeedHours: Number(unmetNeedHours.toFixed(1)),
    giniCoefficient,
    shelterCoverage,
  };
}

/**
 * Baseline Strategy A: Traditional urgency-based greedy allocation (same scoring formula as original core.mjs).
 */
export function runTraditionalAllocation(lot, openRequests, nowMs = Date.now()) {
  const available = Math.max(0, Number(lot.availableQty || 0));
  const ranked = openRequests
    .map((r) => {
      const fit = available > 0 && r.openQty > 0 ? Math.min(1, available / r.openQty) : 0;
      const days = Math.max(0, (nowMs - Date.parse(r.createdAt)) / 864e5);
      const traditionalScore = Math.round(
        40 * (TRADITIONAL_URG[r.urgency] ?? 0.5) + 25 * fit + 15 * Math.min(1, days / 7)
      );
      return { ...r, traditionalScore };
    })
    .sort((a, b) => b.traditionalScore - a.traditionalScore || String(a.createdAt).localeCompare(String(b.createdAt)));

  let remaining = available;
  const allocations = new Map();
  for (const r of ranked) {
    if (remaining <= 0) {
      allocations.set(r.requestId, 0);
      continue;
    }
    const qty = Math.min(remaining, Math.max(0, r.openQty));
    allocations.set(r.requestId, qty);
    remaining -= qty;
  }

  return { ranked, allocations };
}

/**
 * Strategy B: Two-Stage Equity-Aware Allocation (Stage A fair baseline + Stage B progressive filling).
 */
export function runEquityAllocation(lot, scoredRequests, config = ALLOCATOR_CONFIG) {
  const available = Math.max(0, Number(lot.availableQty || 0));
  const allocations = new Map(scoredRequests.map((r) => [r.requestId, 0]));
  const stageBreakdown = new Map(scoredRequests.map((r) => [r.requestId, { stageA: 0, stageB: 0 }]));

  if (available <= 0 || scoredRequests.length === 0) {
    return { allocations, stageBreakdown };
  }

  const ordered = [...scoredRequests].sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      String(a.createdAt).localeCompare(String(b.createdAt)) ||
      String(a.requestId).localeCompare(String(b.requestId))
  );

  // If supply covers all open demand, satisfy every request completely
  const totalOpen = ordered.reduce((sum, r) => sum + r.openQty, 0);
  if (available >= totalOpen) {
    for (const r of ordered) {
      allocations.set(r.requestId, r.openQty);
      stageBreakdown.set(r.requestId, { stageA: r.openQty, stageB: 0 });
    }
    return { allocations, stageBreakdown };
  }

  // Stage A: Initial fair allocation across eligible high-priority shelters (progressive water-filling)
  const stageABudget = Math.min(available, Math.max(1, Math.round(available * config.stageAShare)));
  let stageACandidates = ordered.filter((r) => r.priorityScore >= config.stageAMinPriority && r.openQty > 0);
  if (stageACandidates.length === 0) stageACandidates = ordered.filter((r) => r.openQty > 0);

  let remainingA = stageABudget;
  let remainingTotal = available;

  // Compute fair Stage A cap per candidate proportional to priority score & unmet need
  const sumScore = Math.max(1, stageACandidates.reduce((s, r) => s + Math.max(1, r.priorityScore), 0));
  const stageACaps = new Map();
  for (const r of stageACandidates) {
    const share = Math.max(1, Math.floor((stageABudget * Math.max(1, r.priorityScore)) / sumScore));
    stageACaps.set(r.requestId, Math.min(r.openQty, share));
  }

  // Progressive filling in Stage A: allocate 1 unit per round to the lowest-covered candidate under its Stage A cap
  while (remainingA > 0 && remainingTotal > 0) {
    let best = null;
    let bestRank = -Infinity;
    for (const r of stageACandidates) {
      const cur = allocations.get(r.requestId);
      const cap = stageACaps.get(r.requestId);
      if (cur >= cap || cur >= r.openQty) continue;
      const reqQty = Math.max(1, r.requestedQty || r.openQty);
      const covAfter = (Number(r.fulfilledQty || 0) + Number(r.reservedQty || 0) + cur) / reqQty;
      // Lower coverage and higher priority score win the next unit
      const rank = (r.priorityScore + 10) * (1.05 - clamp(0, 1, covAfter));
      if (rank > bestRank) {
        bestRank = rank;
        best = r;
      }
    }
    if (!best) break;
    allocations.set(best.requestId, allocations.get(best.requestId) + 1);
    stageBreakdown.get(best.requestId).stageA += 1;
    remainingA -= 1;
    remainingTotal -= 1;
  }

  // Stage B: Progressive filling of remaining stock by weighted unmet need, coverage, risk & deprivation
  while (remainingTotal > 0) {
    let best = null;
    let bestMarginalScore = -Infinity;
    for (const r of ordered) {
      const cur = allocations.get(r.requestId);
      if (cur >= r.openQty) continue;
      const reqQty = Math.max(1, r.requestedQty || r.openQty);
      const covAfter = clamp(0, 1, (Number(r.fulfilledQty || 0) + Number(r.reservedQty || 0) + cur) / reqQty);
      const residualFactor = 1 - covAfter;
      const deprivationBoost = 1 + (r.breakdown.deprivation.raw / 200);
      const riskBoost = 1 + (r.breakdown.coldRisk.raw / 250);
      const marginalScore = (r.priorityScore + 5) * (0.2 + residualFactor) * deprivationBoost * riskBoost;
      if (marginalScore > bestMarginalScore) {
        bestMarginalScore = marginalScore;
        best = r;
      }
    }
    if (!best) break;
    allocations.set(best.requestId, allocations.get(best.requestId) + 1);
    stageBreakdown.get(best.requestId).stageB += 1;
    remainingTotal -= 1;
  }

  return { allocations, stageBreakdown };
}

function buildExplanation(r, recommendedQty, stages, comparableAvgCoverage) {
  const reasons = [];
  if (r.breakdown.deprivation.raw >= 55) {
    reasons.push(`its request has remained unmet for ${Math.floor(r.waitHours)}h`);
  }
  if (r.breakdown.coldRisk.raw >= 55) {
    reasons.push(`its operational cold risk is ${r.riskCategory || "elevated"} (${r.breakdown.coldRisk.raw}/100)`);
  } else if (r.breakdown.coldRisk.raw >= 30) {
    reasons.push(`its cold-exposure risk is elevated (${r.breakdown.coldRisk.raw}/100)`);
  }
  if (r.coverageRatioBefore < comparableAvgCoverage - 0.05) {
    reasons.push("its current coverage is lower than comparable shelters");
  }
  if (r.breakdown.vulnerability.raw >= 55 && r.vulnerablePeopleCount !== null) {
    reasons.push(`it reports ${r.vulnerablePeopleCount} vulnerable people needing protection`);
  }
  if (r.urgency === "CRITICAL" || r.urgency === "HIGH") {
    reasons.push(`its request urgency is ${r.urgency}`);
  }
  if (reasons.length === 0) {
    reasons.push(`balanced priority across cold risk, waiting time, urgency, and unmet gap (${r.openQty} units open)`);
  }

  const label = r.name || `Shelter ${String(r.shelterId || r.requestId).slice(0, 8)}`;
  const tier = r.priorityScore >= 70 ? "high" : r.priorityScore >= 45 ? "elevated" : "moderate";

  if (recommendedQty === 0) {
    return `${label} scored ${r.priorityScore}/100, but 0 units are recommended from this lot because scarce stock was prioritized for higher-deprivation/higher-risk shelters.`;
  }

  const stageNote =
    stages.stageA > 0 && stages.stageB > 0
      ? `(${stages.stageA} from Stage A baseline equity + ${stages.stageB} from Stage B weighted need)`
      : stages.stageA > 0
        ? `(Stage A fair baseline pass)`
        : `(Stage B weighted residual pass)`;

  return `${label} receives ${tier} priority (${r.priorityScore}/100) because ${reasons.join(", ")}. Recommended ${recommendedQty} of ${r.openQty} open units ${stageNote}.`;
}

/**
 * Generates the complete equity-aware allocation plan and Traditional vs Equity-Aware comparison.
 */
export function buildAllocationComparison(
  lot,
  allRequests,
  { snapshots = [], deliveries = [], nowMs = Date.now(), config = ALLOCATOR_CONFIG } = {}
) {
  const openRequests = allRequests.filter(
    (r) => r.itemType === lot.itemType && (r.openQty || 0) > 0 && (lot.availableQty || 0) > 0
  );

  const snapshotMap = new Map(snapshots.map((s) => [s.shelterId, s]));
  const latestDeliveryByShelter = new Map();
  for (const d of deliveries) {
    if (d.stage !== "DELIVERED") continue;
    const req = allRequests.find((r) => r.requestId === d.requestId);
    const sId = req?.shelterId;
    if (!sId) continue;
    const ts = d.deliveredAt || d.createdAt;
    const prev = latestDeliveryByShelter.get(sId);
    if (!prev || String(ts) > String(prev)) latestDeliveryByShelter.set(sId, ts);
  }

  const maxOpenQty = Math.max(1, ...openRequests.map((r) => Number(r.openQty || 0)));

  const scored = openRequests.map((r) => {
    const scoreInfo = scoreRequestEquity(r, {
      snapshot: snapshotMap.get(r.shelterId) || null,
      latestDeliveredAt: latestDeliveryByShelter.get(r.shelterId) || null,
      maxOpenQty,
      nowMs,
      config,
    });
    return { ...r, ...scoreInfo };
  });

  const avgCoverage =
    scored.length > 0 ? scored.reduce((s, r) => s + r.coverageRatioBefore, 0) / scored.length : 0;

  const { ranked: tradRanked, allocations: tradAlloc } = runTraditionalAllocation(lot, scored, nowMs);
  const tradScoreMap = new Map(tradRanked.map((r) => [r.requestId, r.traditionalScore]));

  const { allocations: eqAlloc, stageBreakdown } = runEquityAllocation(lot, scored, config);

  const equityMetrics = computePlanMetrics(scored, eqAlloc);
  const traditionalMetrics = computePlanMetrics(scored, tradAlloc);

  const matches = scored
    .map((r) => {
      const recommendedQty = eqAlloc.get(r.requestId) || 0;
      const traditionalQty = tradAlloc.get(r.requestId) || 0;
      const stages = stageBreakdown.get(r.requestId) || { stageA: 0, stageB: 0 };
      const explanation = buildExplanation(r, recommendedQty, stages, avgCoverage);
      const reasons = [
        `${r.urgency} urgency`,
        `Cold risk ${r.breakdown.coldRisk.raw}/100`,
        `Waiting ${Math.floor(r.waitHours)}h`,
        `Rec: ${recommendedQty}/${r.openQty} units`,
      ];
      return {
        ...r,
        score: r.priorityScore,
        traditionalScore: tradScoreMap.get(r.requestId) ?? 0,
        recommendedQty,
        traditionalQty,
        stageAAlloc: stages.stageA,
        stageBAlloc: stages.stageB,
        reasons,
        explanation,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.recommendedQty - a.recommendedQty ||
        String(a.createdAt).localeCompare(String(b.createdAt))
    );

  return {
    lot,
    generatedAt: new Date(nowMs).toISOString(),
    weights: config.weights,
    disclaimer: config.disclaimer,
    matches,
    metrics: {
      equity: equityMetrics,
      traditional: traditionalMetrics,
      comparison: {
        giniDelta: Number((equityMetrics.giniCoefficient - traditionalMetrics.giniCoefficient).toFixed(4)),
        sheltersReachedDelta: equityMetrics.sheltersReached - traditionalMetrics.sheltersReached,
        unmetNeedHoursDelta: Number(
          (equityMetrics.unmetNeedHours - traditionalMetrics.unmetNeedHours).toFixed(1)
        ),
        allocatedDelta: equityMetrics.totalAllocatedUnits - traditionalMetrics.totalAllocatedUnits,
      },
    },
  };
}
