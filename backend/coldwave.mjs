import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { Err, T, all, get } from "./core.mjs";

/**
 * Configurable ColdWave Intelligence scoring model.
 * Weights sum to 100 across 5 transparent deterministic operational factors.
 * Disclaimer: Operational cold-exposure logistics indicator only; not an official
 * meteorological warning or clinical hypothermia prediction.
 */
export const RISK_CONFIG = {
  openMeteoUrl: "https://api.open-meteo.com/v1/forecast",
  forecastDays: 3,
  fetchTimeoutMs: Number(process.env.WEATHER_TIMEOUT_MS || 4500),
  cacheTtlMs: Number(process.env.WEATHER_CACHE_TTL_MS || 30 * 60 * 1000), // 30 minutes
  staleAfterMs: Number(process.env.WEATHER_STALE_AFTER_MS || 3 * 60 * 60 * 1000), // 3 hours
  alertCooldownMs: Number(process.env.ALERT_COOLDOWN_MS || 6 * 60 * 60 * 1000), // 6 hours
  batchConcurrency: 5,
  deteriorationThresholdC: 4, // >= 4°C forecast drop triggers deteriorating flag
  weights: {
    cold: 35,
    apparent: 25,
    wind: 15,
    precipitation: 10,
    deterioration: 15,
  },
  thresholds: {
    // [value, scoreFraction] sorted descending by value for piecewise linear interpolation
    coldTempC: [
      [12, 0],
      [6, 0.2],
      [0, 0.48],
      [-5, 0.72],
      [-10, 0.88],
      [-15, 1],
    ],
    apparentTempC: [
      [10, 0],
      [3, 0.24],
      [-3, 0.52],
      [-9, 0.78],
      [-16, 1],
    ],
    windKmh: [
      [8, 0],
      [18, 0.35],
      [30, 0.68],
      [45, 1],
    ],
    precipProbPct: [
      [15, 0],
      [40, 0.4],
      [70, 0.8],
      [90, 1],
    ],
    coolingDropC: [
      [1.5, 0],
      [4, 0.38],
      [8, 0.72],
      [12, 1],
    ],
  },
  categories: {
    severeMin: 80,
    highMin: 55,
    elevatedMin: 30,
  },
};

export const COLDWAVE_DISCLAIMER =
  "Operational cold-exposure logistics indicator derived from Open-Meteo forecast data. Not an official meteorological warning or clinically validated hypothermia prediction.";

/**
 * Piecewise-linear interpolation helper.
 * When `descending` is true, lower input values produce higher scores (e.g., colder temperatures).
 */
function scoreCurve(value, points, descending = true) {
  if (!Number.isFinite(value)) return 0;
  if (descending) {
    if (value >= points[0][0]) return points[0][1];
    if (value <= points[points.length - 1][0]) return points[points.length - 1][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[i + 1];
      if (value <= x0 && value >= x1) {
        const t = (x0 - value) / (x0 - x1);
        return y0 + t * (y1 - y0);
      }
    }
    return 0;
  }
  if (value <= points[0][0]) return points[0][1];
  if (value >= points[points.length - 1][0]) return points[points.length - 1][1];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    if (value >= x0 && value <= x1) {
      const t = (value - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return 0;
}

export function validateCoordinates(location) {
  if (location === undefined || location === null) return null;
  if (typeof location !== "object" || Array.isArray(location)) {
    throw new Err(400, "BAD_COORDINATES");
  }
  const lat = Number(location.lat);
  const lng = Number(location.lng ?? location.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Err(400, "BAD_COORDINATES");
  }
  const clean = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  if (typeof location.label === "string" && location.label.trim()) {
    clean.label = location.label.trim().slice(0, 120);
  }
  return clean;
}

export function isValidLocation(location) {
  if (!location || typeof location !== "object") return false;
  const lat = Number(location.lat);
  const lng = Number(location.lng ?? location.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function haversineKm(a, b) {
  if (!isValidLocation(a) || !isValidLocation(b)) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Number((2 * R * Math.asin(Math.min(1, Math.sqrt(h)))).toFixed(1));
}

function sameCoords(a, b) {
  if (!isValidLocation(a) || !isValidLocation(b)) return false;
  return Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lng - b.lng) < 0.001;
}

/**
 * Parses Open-Meteo hourly forecast payload into structured 24-72h metrics.
 */
export function parseOpenMeteoResponse(payload, nowMs = Date.now()) {
  const h = payload?.hourly;
  if (!h || !Array.isArray(h.time) || h.time.length === 0 || !Array.isArray(h.temperature_2m)) {
    throw new Err(502, "WEATHER_MALFORMED");
  }

  const times = h.time;
  const temps = h.temperature_2m;
  const apparents = Array.isArray(h.apparent_temperature) ? h.apparent_temperature : temps;
  const winds = Array.isArray(h.wind_speed_10m) ? h.wind_speed_10m : [];
  const precips = Array.isArray(h.precipitation_probability) ? h.precipitation_probability : [];

  // Align window to current hour onward (up to 72h)
  let startIdx = times.findIndex((t) => Date.parse(t + (t.endsWith("Z") ? "" : "Z")) >= nowMs - 3600 * 1000);
  if (startIdx < 0) startIdx = 0;

  const sliceEnd = Math.min(times.length, startIdx + 72);
  const hourly = [];
  for (let i = startIdx; i < sliceEnd; i++) {
    const tempC = Number(temps[i]);
    const apparentTempC = Number(apparents[i] ?? tempC);
    const windSpeedKmh = Number(winds[i] ?? 0);
    const precipProbPct = Number(precips[i] ?? 0);
    if (!Number.isFinite(tempC)) continue;
    hourly.push({
      time: times[i],
      tempC: Number(tempC.toFixed(1)),
      apparentTempC: Number((Number.isFinite(apparentTempC) ? apparentTempC : tempC).toFixed(1)),
      windSpeedKmh: Number((Number.isFinite(windSpeedKmh) ? windSpeedKmh : 0).toFixed(1)),
      precipProbPct: Number((Number.isFinite(precipProbPct) ? precipProbPct : 0).toFixed(0)),
    });
  }

  if (hourly.length === 0) {
    throw new Err(502, "WEATHER_MALFORMED");
  }

  const next24 = hourly.slice(0, 24);
  const current = hourly[0];
  const minTemp24hC = Math.min(...next24.map((x) => x.tempC));
  const minTemp72hC = Math.min(...hourly.map((x) => x.tempC));
  const minApparentTemp24hC = Math.min(...next24.map((x) => x.apparentTempC));
  const minApparentTemp72hC = Math.min(...hourly.map((x) => x.apparentTempC));
  const maxWindSpeedKmh = Math.max(...hourly.map((x) => x.windSpeedKmh));
  const maxPrecipProbPct = Math.max(...hourly.map((x) => x.precipProbPct));
  const coldWetHours = hourly.filter((x) => x.tempC <= 4 && x.precipProbPct >= 40).length;

  const tempDelta24hC = Number((minTemp24hC - current.tempC).toFixed(1));
  const tempDelta72hC = Number((minTemp72hC - current.tempC).toFixed(1));
  const apparentDelta72hC = Number((minApparentTemp72hC - current.apparentTempC).toFixed(1));
  const coolingDropC = Number(Math.max(0, -tempDelta72hC, -apparentDelta72hC).toFixed(1));

  return {
    forecastTimestamp: current.time,
    currentTempC: current.tempC,
    currentApparentTempC: current.apparentTempC,
    minTemp24hC,
    minTemp72hC,
    minApparentTemp24hC,
    minApparentTemp72hC,
    maxWindSpeedKmh,
    maxPrecipProbPct,
    coldWetHours,
    tempDelta24hC,
    tempDelta72hC,
    coolingDropC,
    hourly,
  };
}

/**
 * Fetches 72-hour hourly weather forecast from Open-Meteo with timeout & error classification.
 */
export async function fetchOpenMeteoForecast(
  lat,
  lng,
  { fetchImpl = globalThis.fetch, config = RISK_CONFIG, nowMs = Date.now() } = {}
) {
  const clean = validateCoordinates({ lat, lng });
  if (typeof fetchImpl !== "function") {
    throw new Err(503, "WEATHER_FETCH_UNAVAILABLE");
  }

  const url = new URL(config.openMeteoUrl);
  url.searchParams.set("latitude", String(clean.lat));
  url.searchParams.set("longitude", String(clean.lng));
  url.searchParams.set(
    "hourly",
    "temperature_2m,apparent_temperature,wind_speed_10m,precipitation_probability"
  );
  url.searchParams.set("forecast_days", String(config.forecastDays));
  url.searchParams.set("timezone", "UTC");

  let res;
  try {
    res = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(config.fetchTimeoutMs),
    });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new Err(504, "WEATHER_TIMEOUT");
    }
    throw new Err(502, "WEATHER_NETWORK_ERROR");
  }

  if (res.status === 429) {
    throw new Err(429, "WEATHER_RATE_LIMITED");
  }
  if (!res.ok) {
    throw new Err(502, "WEATHER_UPSTREAM_ERROR", { upstreamStatus: res.status });
  }

  let payload;
  try {
    payload = await res.json();
  } catch {
    throw new Err(502, "WEATHER_MALFORMED");
  }

  return parseOpenMeteoResponse(payload, nowMs);
}

/**
 * Transparent deterministic cold-exposure operational risk scoring (0-100).
 */
export function calculateColdRisk(weather, config = RISK_CONFIG) {
  if (!weather) {
    return {
      riskScore: null,
      riskCategory: null,
      isDeteriorating: false,
      factors: [],
      contributingFactors: [],
      disclaimer: COLDWAVE_DISCLAIMER,
    };
  }

  const w = config.weights;
  const t = config.thresholds;

  const coldFraction = scoreCurve(weather.minTemp72hC, t.coldTempC, true);
  const coldPts = Math.round(coldFraction * w.cold * 10) / 10;

  const apparentFraction = scoreCurve(weather.minApparentTemp72hC, t.apparentTempC, true);
  const apparentPts = Math.round(apparentFraction * w.apparent * 10) / 10;

  let windFraction = scoreCurve(weather.maxWindSpeedKmh, t.windKmh, false);
  // Wind matters less for cold exposure when temperatures remain mild
  if (weather.minTemp72hC > 10) windFraction *= 0.4;
  else if (weather.minTemp72hC > 4) windFraction *= 0.7;
  const windPts = Math.round(windFraction * w.wind * 10) / 10;

  let precipFraction = scoreCurve(weather.maxPrecipProbPct, t.precipProbPct, false);
  if (weather.minTemp72hC > 12) precipFraction *= 0.25;
  else if (weather.minTemp72hC > 6) precipFraction *= 0.6;
  const precipPts = Math.round(precipFraction * w.precipitation * 10) / 10;

  const detFraction = scoreCurve(weather.coolingDropC, t.coolingDropC, false);
  const detPts = Math.round(detFraction * w.deterioration * 10) / 10;

  const riskScore = Math.max(
    0,
    Math.min(100, Math.round(coldPts + apparentPts + windPts + precipPts + detPts))
  );

  let riskCategory = "Watch";
  if (riskScore >= config.categories.severeMin) riskCategory = "Severe";
  else if (riskScore >= config.categories.highMin) riskCategory = "High";
  else if (riskScore >= config.categories.elevatedMin) riskCategory = "Elevated";

  const isDeteriorating = weather.coolingDropC >= config.deteriorationThresholdC;

  const factors = [
    {
      key: "cold",
      label: "Forecast Cold Conditions",
      points: Math.round(coldPts),
      maxPoints: w.cold,
      value: weather.minTemp72hC,
      unit: "°C (72h min)",
      summary: `72h min ${weather.minTemp72hC}°C (24h min ${weather.minTemp24hC}°C)`,
    },
    {
      key: "apparent",
      label: "Apparent Temperature (Feels-Like)",
      points: Math.round(apparentPts),
      maxPoints: w.apparent,
      value: weather.minApparentTemp72hC,
      unit: "°C",
      summary: `Feels as cold as ${weather.minApparentTemp72hC}°C`,
    },
    {
      key: "wind",
      label: "Wind Exposure",
      points: Math.round(windPts),
      maxPoints: w.wind,
      value: weather.maxWindSpeedKmh,
      unit: "km/h",
      summary: `Peak winds up to ${weather.maxWindSpeedKmh} km/h`,
    },
    {
      key: "precipitation",
      label: "Precipitation Exposure",
      points: Math.round(precipPts),
      maxPoints: w.precipitation,
      value: weather.maxPrecipProbPct,
      unit: "%",
      summary: `Up to ${weather.maxPrecipProbPct}% precip probability (${weather.coldWetHours} cold-wet hrs)`,
    },
    {
      key: "deterioration",
      label: "Forecast Cooling Trend (24–72h)",
      points: Math.round(detPts),
      maxPoints: w.deterioration,
      value: weather.coolingDropC,
      unit: "°C drop",
      summary:
        weather.coolingDropC > 0
          ? `Forecast drops by ${weather.coolingDropC}°C over next 72h`
          : "No significant cooling trend over next 72h",
    },
  ];

  const contributingFactors = [...factors]
    .filter((f) => f.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((f) => `${f.label}: ${f.summary} (+${f.points}/${f.maxPoints})`);

  if (contributingFactors.length === 0) {
    contributingFactors.push("Mild forecast conditions within baseline watch thresholds");
  }

  return {
    riskScore,
    riskCategory,
    isDeteriorating,
    factors,
    contributingFactors,
    disclaimer: COLDWAVE_DISCLAIMER,
  };
}

export function computeFreshnessStatus(fetchedAtIso, config = RISK_CONFIG, nowMs = Date.now()) {
  if (!fetchedAtIso) return "UNAVAILABLE";
  const ts = Date.parse(fetchedAtIso);
  if (!Number.isFinite(ts)) return "UNAVAILABLE";
  return nowMs - ts > config.staleAfterMs ? "STALE" : "FRESH";
}

function isCacheFresh(snapshot, location, config = RISK_CONFIG, nowMs = Date.now()) {
  if (!snapshot?.weather || !snapshot?.forecastFetchedAt) return false;
  if (!sameCoords(snapshot.location, location)) return false;
  const fetchedMs = Date.parse(snapshot.forecastFetchedAt);
  if (!Number.isFinite(fetchedMs)) return false;
  return nowMs - fetchedMs < config.cacheTtlMs;
}

const URG_RANK = { CRITICAL: 4, HIGH: 3, NORMAL: 2, LOW: 1 };

/**
 * Aggregates existing Requests rows into per-shelter demand profiles without inventing missing fields.
 */
export function aggregateShelters(requests) {
  const byShelter = new Map();
  // Sort newest first so latest shelter name / valid coordinates take precedence
  const sorted = [...requests].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  for (const r of sorted) {
    const shelterId = r.shelterId;
    if (!shelterId) continue;

    let entry = byShelter.get(shelterId);
    if (!entry) {
      entry = {
        shelterId,
        shelterName: r.name || `Shelter ${shelterId.slice(0, 8)}`,
        location: null,
        requestIds: [],
        openRequestIds: [],
        requestedQty: 0,
        openQty: 0,
        reservedQty: 0,
        fulfilledQty: 0,
        surplusQty: 0,
        reportedStockQty: 0,
        reportedPeopleCount: 0,
        hasReportedPeopleCount: false,
        openRequestsCount: 0,
        highestUrgency: "LOW",
        byItemType: {},
      };
      byShelter.set(shelterId, entry);
    }

    if (!entry.shelterName && r.name) entry.shelterName = r.name;
    const reqLoc = r.location ?? (r.latitude !== undefined && r.longitude !== undefined ? { lat: r.latitude, lng: r.longitude } : null);
    if (!entry.location && isValidLocation(reqLoc)) {
      entry.location = validateCoordinates(reqLoc);
    }

    entry.requestIds.push(r.requestId);
    if ((r.openQty || 0) > 0) {
      entry.openRequestIds.push(r.requestId);
      entry.openRequestsCount += 1;
    }

    entry.requestedQty += Number(r.requestedQty || 0);
    entry.openQty += Number(r.openQty || 0);
    entry.reservedQty += Number(r.reservedQty || 0);
    entry.fulfilledQty += Number(r.fulfilledQty || 0);
    entry.surplusQty += Number(r.surplusQty || 0);

    if (Number.isInteger(r.currentStockQty) && r.currentStockQty >= 0 && (r.openQty || 0) > 0) {
      entry.reportedStockQty += r.currentStockQty;
    }
    const people = Number.isInteger(r.peopleAffected) ? r.peopleAffected : r.peopleCount;
    if (Number.isInteger(people) && people > 0 && (r.openQty || 0) > 0) {
      entry.reportedPeopleCount += people;
      entry.hasReportedPeopleCount = true;
    }

    if ((r.openQty || 0) > 0 && (URG_RANK[r.urgency] || 0) > (URG_RANK[entry.highestUrgency] || 0)) {
      entry.highestUrgency = r.urgency;
    }

    const item = r.itemType || "OTHER";
    if (!entry.byItemType[item]) {
      entry.byItemType[item] = { requestedQty: 0, openQty: 0, reservedQty: 0, fulfilledQty: 0 };
    }
    entry.byItemType[item].requestedQty += Number(r.requestedQty || 0);
    entry.byItemType[item].openQty += Number(r.openQty || 0);
    entry.byItemType[item].reservedQty += Number(r.reservedQty || 0);
    entry.byItemType[item].fulfilledQty += Number(r.fulfilledQty || 0);
  }

  return Array.from(byShelter.values());
}

/**
 * Finds the best candidate collection centre inventory lot for an unmet shelter item need.
 * Uses Haversine distance when both locations are available; never invents coordinates.
 */
function findBestSourceLot(shelter, itemType, lots) {
  const candidates = lots.filter((l) => l.itemType === itemType && (l.availableQty || 0) > 0);
  if (candidates.length === 0) return null;

  const ranked = candidates.map((lot) => {
    const distanceKm =
      isValidLocation(shelter.location) && isValidLocation(lot.location)
        ? haversineKm(shelter.location, lot.location)
        : null;
    return { lot, distanceKm };
  });

  ranked.sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    return (b.lot.availableQty || 0) - (a.lot.availableQty || 0);
  });

  return ranked[0];
}

const ITEM_PLURAL = {
  BLANKET: "blankets",
  JACKET: "jackets",
  SWEATER: "sweaters",
  OTHER: "winter items",
};

/**
 * Generates explainable coordinator recommendations connecting forecast risk to supply gaps.
 * Never mutates inventory or creates transfers automatically.
 */
export function buildRecommendations(shelterAssessments, inventoryLots) {
  const recommendations = [];

  for (const s of shelterAssessments) {
    if (s.openQty <= 0) continue;
    const highOrDeteriorating =
      s.riskCategory === "Severe" ||
      s.riskCategory === "High" ||
      s.isDeteriorating ||
      (s.riskCategory === "Elevated" && s.openQty > 0);

    if (!highOrDeteriorating && s.eligibilityStatus !== "MISSING_COORDINATES") continue;

    // Prioritize item types with open need (BLANKET, JACKET, SWEATER, OTHER)
    const itemEntries = Object.entries(s.byItemType).filter(([, stats]) => stats.openQty > 0);
    for (const [itemType, stats] of itemEntries) {
      const best = findBestSourceLot(s, itemType, inventoryLots);
      const itemLabel = ITEM_PLURAL[itemType] || "units";
      const availableAtShelter = stats.fulfilledQty + stats.reservedQty;
      const requiredTotal = stats.requestedQty;
      const gapQty = stats.openQty;
      const suggestedQty = best ? Math.min(gapQty, best.lot.availableQty) : gapQty;

      let lead = `${s.shelterName} has an open requirement of ${gapQty} ${itemLabel}.`;
      if (s.isDeteriorating) {
        lead = `Forecast conditions are deteriorating near ${s.shelterName}.`;
      } else if (s.riskCategory === "Severe" || s.riskCategory === "High") {
        lead = `Cold exposure risk is ${s.riskCategory} (${s.riskScore}/100) near ${s.shelterName}.`;
      } else if (s.riskCategory === "Elevated") {
        lead = `Cold exposure risk is Elevated (${s.riskScore}/100) near ${s.shelterName}.`;
      }

      const stockClause = `The shelter currently has ${availableAtShelter} allocated/delivered ${itemLabel} against a reported requirement of ${requiredTotal}.`;
      const actionClause = best
        ? `WinterAid recommends reviewing a transfer of ${suggestedQty} ${itemLabel} from ${
            best.distanceKm !== null
              ? `the nearest suitable collection centre (${best.distanceKm} km away, lot ${best.lot.inventoryId.slice(0, 10)})`
              : `collection centre lot ${best.lot.inventoryId.slice(0, 10)} (${best.lot.availableQty} available)`
          }.`
        : `No matching ${itemLabel} stock is currently available in registered collection centres; coordinator sourcing is recommended.`;

      recommendations.push({
        id: `rec_${s.shelterId}_${itemType}`,
        shelterId: s.shelterId,
        shelterName: s.shelterName,
        itemType,
        riskScore: s.riskScore,
        riskCategory: s.riskCategory,
        isDeteriorating: s.isDeteriorating,
        shelterAvailableQty: availableAtShelter,
        reportedRequirementQty: requiredTotal,
        unmetGapQty: gapQty,
        recommendedQty: suggestedQty,
        sourceInventoryId: best?.lot.inventoryId || null,
        sourceAvailableQty: best?.lot.availableQty || 0,
        distanceKm: best?.distanceKm ?? null,
        priority: s.riskCategory === "Severe" ? "CRITICAL" : s.riskCategory === "High" || s.isDeteriorating ? "HIGH" : "MEDIUM",
        requiresCoordinatorApproval: true,
        message: `${lead} ${stockClause} ${actionClause}`,
      });
    }
  }

  return recommendations.sort((a, b) => (b.riskScore ?? -1) - (a.riskScore ?? -1) || b.unmetGapQty - a.unmetGapQty);
}

async function saveSnapshot(db, snapshot) {
  try {
    await db.send(new PutCommand({ TableName: T.risk, Item: snapshot }));
  } catch (err) {
    // Do not fail read paths if snapshot persistence hits a transient issue
    console.error("Failed to persist risk snapshot", snapshot.shelterId, err?.name || err?.message);
  }
}

/**
 * Evaluates a single shelter's weather + risk using cache-aside and graceful fallback.
 */
async function evaluateShelter(
  db,
  shelter,
  snapshotMap,
  weatherMemo,
  { fetchImpl, config, nowMs, forceRefresh = false, cachedOnly = false }
) {
  const existing = snapshotMap.get(shelter.shelterId);

  if (!isValidLocation(shelter.location)) {
    return {
      ...shelter,
      eligibilityStatus: "MISSING_COORDINATES",
      riskScore: null,
      riskCategory: null,
      isDeteriorating: false,
      factors: [],
      contributingFactors: ["Shelter coordinates have not been provided yet"],
      weather: null,
      forecastTimestamp: null,
      forecastFetchedAt: null,
      freshnessStatus: "UNAVAILABLE",
      weatherError: null,
      dataSource: "OPEN_METEO",
      isSimulated: false,
      disclaimer: COLDWAVE_DISCLAIMER,
    };
  }

  const coordKey = `${shelter.location.lat.toFixed(2)},${shelter.location.lng.toFixed(2)}`;
  let weather = null;
  let forecastFetchedAt = existing?.forecastFetchedAt || null;
  let freshnessStatus = "UNAVAILABLE";
  let weatherError = null;

  const cacheHit = !forceRefresh && isCacheFresh(existing, shelter.location, config, nowMs);

  if (cacheHit) {
    weather = existing.weather;
    forecastFetchedAt = existing.forecastFetchedAt;
    freshnessStatus = computeFreshnessStatus(forecastFetchedAt, config, nowMs);
  } else if (cachedOnly) {
    if (existing?.weather && sameCoords(existing.location, shelter.location)) {
      weather = existing.weather;
      freshnessStatus = computeFreshnessStatus(existing.forecastFetchedAt, config, nowMs);
    }
  } else {
    try {
      if (!weatherMemo.has(coordKey)) {
        weatherMemo.set(
          coordKey,
          fetchOpenMeteoForecast(shelter.location.lat, shelter.location.lng, { fetchImpl, config, nowMs })
        );
      }
      weather = await weatherMemo.get(coordKey);
      forecastFetchedAt = new Date(nowMs).toISOString();
      freshnessStatus = "FRESH";
    } catch (err) {
      weatherError = {
        code: err?.code || "WEATHER_FETCH_FAILED",
        message: "Live forecast refresh unavailable; using latest cached data if present",
        failedAt: new Date(nowMs).toISOString(),
      };
      if (existing?.weather && sameCoords(existing.location, shelter.location)) {
        weather = existing.weather;
        forecastFetchedAt = existing.forecastFetchedAt;
        freshnessStatus = "STALE";
      }
    }
  }

  const risk = calculateColdRisk(weather, config);
  const eligibilityStatus = weather ? "MONITORED" : "WEATHER_UNAVAILABLE";

  const assessment = {
    ...shelter,
    eligibilityStatus,
    ...risk,
    weather,
    forecastTimestamp: weather?.forecastTimestamp || existing?.forecastTimestamp || null,
    forecastFetchedAt,
    freshnessStatus,
    weatherError,
    dataSource: "OPEN_METEO",
    isSimulated: false,
  };

  if (weather && (!cacheHit || existing?.riskScore == null)) {
    const snapshot = {
      shelterId: shelter.shelterId,
      shelterName: shelter.shelterName,
      location: shelter.location,
      riskScore: assessment.riskScore,
      riskCategory: assessment.riskCategory,
      isDeteriorating: assessment.isDeteriorating,
      factors: assessment.factors,
      contributingFactors: assessment.contributingFactors,
      weather,
      forecastTimestamp: assessment.forecastTimestamp,
      forecastFetchedAt,
      freshnessStatus,
      lastAlertSentAt: existing?.lastAlertSentAt || null,
      dataSource: "OPEN_METEO",
    };
    await saveSnapshot(db, snapshot);
  }

  return assessment;
}

async function mapInBatches(items, batchSize, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(batch.map(fn))));
  }
  return results;
}

export async function getSheltersRisk(db, opts = {}) {
  const config = { ...RISK_CONFIG, ...(opts.config || {}) };
  const nowMs = opts.nowMs ?? Date.now();
  const [requests, inventoryLots, snapshots] = await Promise.all([
    all(db, T.req),
    all(db, T.inv),
    all(db, T.risk).catch(() => []),
  ]);

  const snapshotMap = new Map(snapshots.map((s) => [s.shelterId, s]));
  const shelters = aggregateShelters(requests);
  const weatherMemo = new Map();

  const assessments = await mapInBatches(shelters, config.batchConcurrency, (shelter) =>
    evaluateShelter(db, shelter, snapshotMap, weatherMemo, {
      fetchImpl: opts.fetchImpl,
      config,
      nowMs,
      forceRefresh: Boolean(opts.forceRefresh),
      cachedOnly: Boolean(opts.cachedOnly),
    })
  );

  // Attach shelter-specific recommendations
  const recommendations = buildRecommendations(assessments, inventoryLots);
  const recsByShelter = new Map();
  for (const rec of recommendations) {
    if (!recsByShelter.has(rec.shelterId)) recsByShelter.set(rec.shelterId, []);
    recsByShelter.get(rec.shelterId).push(rec);
  }

  const enriched = assessments
    .map((a) => ({
      ...a,
      recommendations: recsByShelter.get(a.shelterId) || [],
    }))
    .sort((a, b) => (b.riskScore ?? -1) - (a.riskScore ?? -1) || b.openQty - a.openQty);

  return { shelters: enriched, recommendations, inventoryLots, nowMs };
}

export async function getRiskOverview(db, opts = {}) {
  const { shelters, recommendations, nowMs } = await getSheltersRisk(db, opts);

  const riskDistribution = {
    Watch: 0,
    Elevated: 0,
    High: 0,
    Severe: 0,
    Unavailable: 0,
    MissingCoordinates: 0,
  };

  let lastForecastUpdate = null;
  for (const s of shelters) {
    if (s.eligibilityStatus === "MISSING_COORDINATES") {
      riskDistribution.MissingCoordinates += 1;
    } else if (!s.riskCategory) {
      riskDistribution.Unavailable += 1;
    } else {
      riskDistribution[s.riskCategory] = (riskDistribution[s.riskCategory] || 0) + 1;
    }
    if (s.forecastFetchedAt && (!lastForecastUpdate || s.forecastFetchedAt > lastForecastUpdate)) {
      lastForecastUpdate = s.forecastFetchedAt;
    }
  }

  return {
    generatedAt: new Date(nowMs).toISOString(),
    dataSource: "OPEN_METEO",
    isSimulated: false,
    disclaimer: COLDWAVE_DISCLAIMER,
    summary: {
      totalShelters: shelters.length,
      sheltersMonitored: shelters.filter((s) => s.eligibilityStatus === "MONITORED").length,
      sheltersMissingCoordinates: riskDistribution.MissingCoordinates,
      highRiskShelters: riskDistribution.High + riskDistribution.Severe,
      severeRiskShelters: riskDistribution.Severe,
      deterioratingShelters: shelters.filter((s) => s.isDeteriorating).length,
      sheltersWithShortages: shelters.filter((s) => s.openQty > 0).length,
      totalPeopleReported: shelters.reduce((sum, s) => sum + s.reportedPeopleCount, 0),
      totalOpenRequirementQty: shelters.reduce((sum, s) => sum + s.openQty, 0),
      lastForecastUpdate,
    },
    riskDistribution,
    recommendations,
    shelters,
  };
}

export async function getShelterForecast(db, shelterId, opts = {}) {
  if (!shelterId) throw new Err(400, "MISSING_ID");
  const config = { ...RISK_CONFIG, ...(opts.config || {}) };
  const nowMs = opts.nowMs ?? Date.now();
  const [requests, inventoryLots, existingSnapshot] = await Promise.all([
    all(db, T.req),
    all(db, T.inv),
    get(db, T.risk, shelterId).catch(() => null),
  ]);

  const shelters = aggregateShelters(requests);
  const shelter = shelters.find((s) => s.shelterId === shelterId);
  if (!shelter) throw new Err(404, "NOT_FOUND");

  const snapshotMap = new Map(existingSnapshot ? [[shelterId, existingSnapshot]] : []);
  const assessment = await evaluateShelter(db, shelter, snapshotMap, new Map(), {
    fetchImpl: opts.fetchImpl,
    config,
    nowMs,
    forceRefresh: Boolean(opts.forceRefresh),
    cachedOnly: Boolean(opts.cachedOnly),
  });

  const recommendations = buildRecommendations([assessment], inventoryLots);
  return { ...assessment, recommendations };
}

/**
 * Refreshes all shelter forecasts (used by manual refresh and EventBridge Scheduler).
 * Publishes an SNS summary alert only when ALERT_TOPIC_ARN is configured and high/severe shelters exceed cooldown.
 */
export async function refreshAllRisks(db, opts = {}) {
  const config = { ...RISK_CONFIG, ...(opts.config || {}) };
  const nowMs = opts.nowMs ?? Date.now();
  const overview = await getRiskOverview(db, { ...opts, forceRefresh: true, nowMs });

  const topicArn = opts.topicArn ?? process.env.ALERT_TOPIC_ARN ?? "";
  let alertsSent = 0;

  if (topicArn && opts.publishAlert) {
    const snapshots = await all(db, T.risk).catch(() => []);
    const snapMap = new Map(snapshots.map((s) => [s.shelterId, s]));

    const alertable = overview.shelters.filter((s) => {
      if (s.riskCategory !== "High" && s.riskCategory !== "Severe") return false;
      const prev = snapMap.get(s.shelterId);
      const lastSent = prev?.lastAlertSentAt ? Date.parse(prev.lastAlertSentAt) : 0;
      return !Number.isFinite(lastSent) || nowMs - lastSent >= config.alertCooldownMs;
    });

    if (alertable.length > 0) {
      const lines = alertable.map(
        (s) =>
          `- ${s.shelterName}: ${s.riskCategory} (${s.riskScore}/100), min ${s.weather?.minTemp72hC}°C, open need ${s.openQty}`
      );
      await opts.publishAlert({
        TopicArn: topicArn,
        Subject: `WinterAid ColdWave Alert: ${alertable.length} shelter(s) at High/Severe cold risk`,
        Message: [
          "WinterAid ColdWave Intelligence scheduled check detected elevated cold-exposure risk:",
          "",
          ...lines,
          "",
          COLDWAVE_DISCLAIMER,
        ].join("\n"),
      });
      alertsSent = alertable.length;

      const sentAt = new Date(nowMs).toISOString();
      await Promise.all(
        alertable.map((s) => {
          const prev = snapMap.get(s.shelterId);
          return prev ? saveSnapshot(db, { ...prev, lastAlertSentAt: sentAt }) : Promise.resolve();
        })
      );
    }
  }

  return {
    refreshedAt: overview.generatedAt,
    sheltersMonitored: overview.summary.sheltersMonitored,
    highRiskShelters: overview.summary.highRiskShelters,
    alertsSent,
    overview,
  };
}
