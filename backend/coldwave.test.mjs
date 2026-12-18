import test from "node:test";
import assert from "node:assert/strict";
import * as c from "./core.mjs";
import * as cw from "./coldwave.mjs";
import { createHandler } from "./handler.mjs";

const KEYS = {
  [c.T.inv]: "inventoryId",
  [c.T.req]: "requestId",
  [c.T.del]: "deliveryId",
  [c.T.risk]: "shelterId",
};

/**
 * Minimal in-memory DynamoDB Document Client test double supporting
 * GetCommand, PutCommand, ScanCommand, and atomic TransactWriteCommand.
 */
function createMemoryDb() {
  const tables = new Map([
    [c.T.inv, new Map()],
    [c.T.req, new Map()],
    [c.T.del, new Map()],
    [c.T.risk, new Map()],
  ]);

  function applyUpdate(item, u) {
    const names = u.ExpressionAttributeNames || {};
    const vals = u.ExpressionAttributeValues || {};

    if (u.ConditionExpression) {
      const clauses = u.ConditionExpression.split(" AND ").map((s) => s.trim());
      for (const clause of clauses) {
        let m = clause.match(/^(#f\d+)\s*=\s*(:v\d+)$/);
        if (m) {
          if (item?.[names[m[1]]] !== vals[m[2]]) {
            const err = new Error("Condition failed");
            err.name = "TransactionCanceledException";
            err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
            throw err;
          }
          continue;
        }
        m = clause.match(/^(#f\d+)\s*>=\s*(:v\d+)$/);
        if (m) {
          if ((item?.[names[m[1]]] ?? 0) < vals[m[2]]) {
            const err = new Error("Condition failed");
            err.name = "TransactionCanceledException";
            err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
            throw err;
          }
        }
      }
    }

    const next = { ...item };
    const expr = u.UpdateExpression.replace(/^SET\s+/, "");
    for (const part of expr.split(",").map((s) => s.trim())) {
      const addMatch = part.match(/^(#f\d+)\s*=\s*(#f\d+)\s*\+\s*(:v\d+)$/);
      if (addMatch) {
        const field = names[addMatch[1]];
        next[field] = (next[field] ?? 0) + vals[addMatch[3]];
        continue;
      }
      const setMatch = part.match(/^(#f\d+)\s*=\s*(:v\d+)$/);
      if (setMatch) {
        next[names[setMatch[1]]] = vals[setMatch[2]];
      }
    }
    return next;
  }

  return {
    tables,
    async send(cmd) {
      const name = cmd.constructor.name;
      const input = cmd.input;
      if (name === "GetCommand") {
        const t = tables.get(input.TableName);
        const keyField = KEYS[input.TableName];
        const item = t.get(input.Key[keyField]);
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (name === "PutCommand") {
        const t = tables.get(input.TableName);
        const keyField = KEYS[input.TableName];
        t.set(input.Item[keyField], structuredClone(input.Item));
        return {};
      }
      if (name === "ScanCommand") {
        const t = tables.get(input.TableName);
        return { Items: Array.from(t.values()).map((x) => structuredClone(x)) };
      }
      if (name === "TransactWriteCommand") {
        // Clone tables before applying transaction so failures roll back cleanly
        const staged = new Map();
        for (const [k, v] of tables.entries()) {
          staged.set(k, new Map(Array.from(v.entries()).map(([ik, iv]) => [ik, structuredClone(iv)])));
        }
        for (const txItem of input.TransactItems) {
          if (txItem.Put) {
            const { TableName, Item, ConditionExpression } = txItem.Put;
            const t = staged.get(TableName);
            const keyField = KEYS[TableName];
            if (ConditionExpression?.includes("attribute_not_exists") && t.has(Item[keyField])) {
              const err = new Error("ConditionalCheckFailed");
              err.name = "TransactionCanceledException";
              err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
              throw err;
            }
            t.set(Item[keyField], structuredClone(Item));
          } else if (txItem.Update) {
            const u = txItem.Update;
            const t = staged.get(u.TableName);
            const keyField = KEYS[u.TableName];
            const id = u.Key[keyField];
            const existing = t.get(id);
            if (!existing) {
              const err = new Error("Missing");
              err.name = "TransactionCanceledException";
              err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
              throw err;
            }
            t.set(id, applyUpdate(existing, u));
          }
        }
        for (const [k, v] of staged.entries()) tables.set(k, v);
        return {};
      }
      throw new Error(`Unsupported command: ${name}`);
    },
  };
}

function makeOpenMeteoPayload({ startIso = "2026-12-17T12:00", temps, apparents, winds, precips }) {
  const count = temps.length;
  const startMs = Date.parse(startIso + "Z");
  const time = Array.from({ length: count }, (_, i) =>
    new Date(startMs + i * 3600 * 1000).toISOString().slice(0, 16)
  );
  return {
    hourly: {
      time,
      temperature_2m: temps,
      apparent_temperature: apparents || temps,
      wind_speed_10m: winds || Array(count).fill(10),
      precipitation_probability: precips || Array(count).fill(10),
    },
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

function jwtEvent(routeKey, { sub = "user_1", groups = [], body, pathParameters, queryStringParameters } = {}) {
  return {
    routeKey,
    pathParameters,
    queryStringParameters,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    requestContext: {
      authorizer: {
        jwt: {
          claims: {
            sub,
            "cognito:groups": groups,
          },
        },
      },
    },
  };
}

test("calculateColdRisk produces Watch, Elevated, High, and Severe deterministic scores", () => {
  const mild = cw.calculateColdRisk({
    minTemp24hC: 11,
    minTemp72hC: 10,
    minApparentTemp72hC: 9,
    maxWindSpeedKmh: 10,
    maxPrecipProbPct: 20,
    coldWetHours: 0,
    coolingDropC: 1,
  });
  assert.equal(mild.riskCategory, "Watch");
  assert.ok(mild.riskScore >= 0 && mild.riskScore < 30);
  assert.equal(mild.isDeteriorating, false);

  const elevated = cw.calculateColdRisk({
    minTemp24hC: 3,
    minTemp72hC: 1,
    minApparentTemp72hC: -2,
    maxWindSpeedKmh: 20,
    maxPrecipProbPct: 30,
    coldWetHours: 2,
    coolingDropC: 3,
  });
  assert.equal(elevated.riskCategory, "Elevated");
  assert.ok(elevated.riskScore >= 30 && elevated.riskScore < 55);

  const high = cw.calculateColdRisk({
    minTemp24hC: -3,
    minTemp72hC: -6,
    minApparentTemp72hC: -11,
    maxWindSpeedKmh: 28,
    maxPrecipProbPct: 50,
    coldWetHours: 6,
    coolingDropC: 5,
  });
  assert.equal(high.riskCategory, "High");
  assert.equal(high.isDeteriorating, true);
  assert.ok(high.riskScore >= 55 && high.riskScore < 80);

  const severe = cw.calculateColdRisk({
    minTemp24hC: -12,
    minTemp72hC: -16,
    minApparentTemp72hC: -22,
    maxWindSpeedKmh: 48,
    maxPrecipProbPct: 85,
    coldWetHours: 14,
    coolingDropC: 12,
  });
  assert.equal(severe.riskCategory, "Severe");
  assert.ok(severe.riskScore >= 80 && severe.riskScore <= 100);
  assert.match(severe.disclaimer, /Not an official meteorological warning/i);
});

test("valid Open-Meteo response, caching, shortage detection, and nearest centre recommendation", async () => {
  const db = createMemoryDb();
  const nowMs = Date.parse("2026-12-17T12:00:00Z");

  // Collection centre lot with coordinates (~5 km from Shelter A)
  const centreLot = await c.createLot(db, "centre_1", {
    itemType: "BLANKET",
    qty: 100,
    location: { lat: 28.65, lng: 77.22, label: "North Depot" },
  });

  // Shelter A requires 65 blankets, 20 already reserved/delivered -> open gap 45
  const reqA = await c.createRequest(db, "shelter_A", {
    itemType: "BLANKET",
    qty: 65,
    urgency: "HIGH",
    name: "Shelter A",
    peopleCount: 50,
    location: { lat: 28.6139, lng: 77.209, label: "Central Camp" },
  });
  await c.claim(db, "vol_1", {
    inventoryId: centreLot.inventoryId,
    requestId: reqA.requestId,
    qty: 20,
    key: "claim_20",
  });

  // Deteriorating forecast: starts at 6°C, drops to -6°C with -12°C feels-like & wind
  const payload = makeOpenMeteoPayload({
    startIso: "2026-12-17T12:00",
    temps: [6, 4, 2, 0, -2, -4, -6, -5],
    apparents: [4, 1, -2, -5, -8, -10, -12, -10],
    winds: [12, 18, 25, 32, 35, 30, 26, 20],
    precips: [20, 40, 65, 70, 50, 30, 20, 10],
  });

  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    return jsonResponse(payload, 200);
  };

  const overview = await cw.getRiskOverview(db, { fetchImpl, nowMs });
  assert.equal(fetchCalls, 1);
  assert.equal(overview.dataSource, "OPEN_METEO");
  assert.equal(overview.isSimulated, false);
  assert.equal(overview.summary.sheltersMonitored, 1);
  assert.equal(overview.summary.highRiskShelters, 1);
  assert.equal(overview.summary.totalPeopleReported, 50);
  assert.equal(overview.summary.totalOpenRequirementQty, 45);
  assert.equal(overview.shelters[0].freshnessStatus, "FRESH");
  assert.equal(overview.shelters[0].isDeteriorating, true);

  // Verify recommendation explains gap & nearest centre distance without auto-moving stock
  assert.equal(overview.recommendations.length, 1);
  const rec = overview.recommendations[0];
  assert.equal(rec.recommendedQty, 45);
  assert.equal(rec.requiresCoordinatorApproval, true);
  assert.ok(rec.distanceKm !== null && rec.distanceKm < 10);
  assert.match(rec.message, /Forecast conditions are deteriorating near Shelter A/);
  assert.match(rec.message, /20 allocated\/delivered blankets against a reported requirement of 65/);
  assert.match(rec.message, /reviewing a transfer of 45 blankets/);

  // Inventory was NOT automatically moved
  const lotAfter = await c.get(db, c.T.inv, centreLot.inventoryId);
  assert.equal(lotAfter.availableQty, 80);

  // Second call within cache TTL uses DynamoDB snapshot without calling Open-Meteo
  const cachedOverview = await cw.getRiskOverview(db, { fetchImpl, nowMs: nowMs + 5 * 60 * 1000 });
  assert.equal(fetchCalls, 1);
  assert.equal(cachedOverview.shelters[0].freshnessStatus, "FRESH");
});

test("missing coordinates and backward compatibility with legacy requests", async () => {
  const db = createMemoryDb();
  const nowMs = Date.parse("2026-12-17T12:00:00Z");

  // Legacy request without location or peopleCount
  const legacyReq = await c.createRequest(db, "shelter_legacy", {
    itemType: "JACKET",
    qty: 30,
    urgency: "NORMAL",
    name: "Legacy Shelter",
  });
  assert.equal(legacyReq.location, undefined);
  assert.equal(legacyReq.openQty, 30);

  let fetchCalls = 0;
  const overview = await cw.getRiskOverview(db, {
    fetchImpl: async () => {
      fetchCalls += 1;
      return jsonResponse({}, 200);
    },
    nowMs,
  });

  assert.equal(fetchCalls, 0);
  assert.equal(overview.summary.totalShelters, 1);
  assert.equal(overview.summary.sheltersMonitored, 0);
  assert.equal(overview.summary.sheltersMissingCoordinates, 1);
  assert.equal(overview.shelters[0].eligibilityStatus, "MISSING_COORDINATES");
  assert.equal(overview.shelters[0].riskScore, null);
  assert.equal(overview.shelters[0].location, null);

  // Invalid coordinates rejected cleanly
  await assert.rejects(
    c.createRequest(db, "shelter_bad", {
      itemType: "BLANKET",
      qty: 10,
      location: { lat: 95, lng: 10 },
    }),
    { code: "BAD_COORDINATES" }
  );
});

test("API failures, rate limits, timeouts, and stale cache fallback", async () => {
  const db = createMemoryDb();
  const t0 = Date.parse("2026-12-17T12:00:00Z");

  const lot = await c.createLot(db, "centre_1", { itemType: "BLANKET", qty: 50 });
  const req = await c.createRequest(db, "shelter_1", {
    itemType: "BLANKET",
    qty: 25,
    name: "North Shelter",
    location: { lat: 30.0, lng: 78.0 },
  });

  // 1. No cache + upstream 429 rate limit -> graceful UNAVAILABLE without throwing 500
  const rateLimitedOverview = await cw.getRiskOverview(db, {
    fetchImpl: async () => jsonResponse({}, 429),
    nowMs: t0,
  });
  assert.equal(rateLimitedOverview.shelters[0].eligibilityStatus, "WEATHER_UNAVAILABLE");
  assert.equal(rateLimitedOverview.shelters[0].freshnessStatus, "UNAVAILABLE");
  assert.equal(rateLimitedOverview.shelters[0].weatherError.code, "WEATHER_RATE_LIMITED");

  // 2. Successful fetch populates snapshot
  const payload = makeOpenMeteoPayload({
    startIso: "2026-12-17T12:00",
    temps: [2, 0, -2, -3],
  });
  await cw.getRiskOverview(db, {
    fetchImpl: async () => jsonResponse(payload, 200),
    nowMs: t0,
  });

  // 3. Four hours later (past cacheTtlMs & staleAfterMs), upstream times out -> serves STALE cached forecast
  const tLater = t0 + 4 * 60 * 60 * 1000;
  const staleOverview = await cw.getRiskOverview(db, {
    fetchImpl: async () => {
      const err = new Error("Timed out");
      err.name = "TimeoutError";
      throw err;
    },
    nowMs: tLater,
  });
  assert.equal(staleOverview.shelters[0].freshnessStatus, "STALE");
  assert.equal(staleOverview.shelters[0].weatherError.code, "WEATHER_TIMEOUT");
  assert.ok(staleOverview.shelters[0].riskScore !== null);

  // 4. Existing claim & delivery lifecycle remains completely unaffected by weather failures
  const delivery = await c.claim(db, "vol_1", {
    inventoryId: lot.inventoryId,
    requestId: req.requestId,
    qty: 25,
    key: "k_weather_resilient",
  });
  await c.advance(db, "vol_1", delivery.deliveryId, { stage: "PICKED_UP" });
  await c.advance(db, "vol_1", delivery.deliveryId, { stage: "IN_TRANSIT" });
  await c.advance(db, "vol_1", delivery.deliveryId, { stage: "DELIVERED", code: c.codeFor(delivery) });
  assert.deepEqual((await c.reconcile(db)).mismatches, []);
});

test("risk changes when forecast worsens on refresh and handler routes/EventBridge/SNS work", async () => {
  const db = createMemoryDb();
  let tempMode = "mild";
  const fetchImpl = async () => {
    const payload =
      tempMode === "mild"
        ? makeOpenMeteoPayload({ startIso: "2026-12-17T12:00", temps: [10, 9, 8, 8], winds: [8, 8, 8, 8] })
        : makeOpenMeteoPayload({
            startIso: "2026-12-17T12:00",
            temps: [2, -4, -10, -14],
            apparents: [-2, -10, -17, -21],
            winds: [25, 35, 45, 42],
            precips: [40, 75, 85, 60],
          });
    return jsonResponse(payload, 200);
  };

  const alerts = [];
  const h = createHandler({
    db,
    fetchImpl,
    publishAlert: async (msg) => alerts.push(msg),
  });

  // Shelter creates request without location first, then adds location via PATCH /requests/{id}/location
  const createRes = await h(
    jwtEvent("POST /requests", {
      sub: "shelter_x",
      groups: ["SHELTER"],
      body: { itemType: "BLANKET", qty: 40, urgency: "HIGH", name: "Hill Shelter", peopleCount: 35 },
    })
  );
  assert.equal(createRes.statusCode, 201);
  const createdReq = JSON.parse(createRes.body);

  // Volunteer cannot patch shelter location
  const forbiddenLoc = await h(
    jwtEvent("PATCH /requests/{id}/location", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: createdReq.requestId },
      body: { lat: 31.1, lng: 77.1 },
    })
  );
  assert.equal(forbiddenLoc.statusCode, 403);

  const patchRes = await h(
    jwtEvent("PATCH /requests/{id}/location", {
      sub: "shelter_x",
      groups: ["SHELTER"],
      pathParameters: { id: createdReq.requestId },
      body: { location: { lat: 31.1048, lng: 77.1734, label: "Shimla Ridge" } },
    })
  );
  assert.equal(patchRes.statusCode, 200);

  // Initial forecast: mild -> Watch
  const detail1 = await h(
    jwtEvent("GET /risk/forecast/{shelterId}", {
      sub: "coord_1",
      groups: ["COORDINATOR"],
      pathParameters: { shelterId: "shelter_x" },
    })
  );
  assert.equal(detail1.statusCode, 200);
  const body1 = JSON.parse(detail1.body);
  assert.equal(body1.riskCategory, "Watch");

  // Weather worsens -> scheduled EventBridge refresh updates risk to Severe and triggers SNS alert
  tempMode = "severe";
  process.env.ALERT_TOPIC_ARN = "arn:aws:sns:ap-south-1:123456789012:coldwave";
  const schedRes = await h({ type: "COLDWAVE_REFRESH" });
  assert.equal(schedRes.statusCode, 200);
  assert.equal(schedRes.highRiskShelters, 1);
  assert.equal(schedRes.alertsSent, 1);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].Message, /Hill Shelter/);

  // Immediate repeat refresh respects alert cooldown -> 0 new alerts sent
  const schedRes2 = await h({ type: "COLDWAVE_REFRESH" });
  assert.equal(schedRes2.alertsSent, 0);
  delete process.env.ALERT_TOPIC_ARN;

  // Verify GET /risk/shelters reflects updated Severe score
  const listRes = await h(
    jwtEvent("GET /risk/shelters", { sub: "coord_1", groups: ["COORDINATOR"] })
  );
  assert.equal(listRes.statusCode, 200);
  const listBody = JSON.parse(listRes.body);
  assert.equal(listBody.shelters[0].riskCategory, "Severe");
  assert.ok(listBody.shelters[0].riskScore >= 80);
});
