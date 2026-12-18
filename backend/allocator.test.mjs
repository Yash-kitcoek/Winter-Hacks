import test from "node:test";
import assert from "node:assert/strict";
import * as c from "./core.mjs";
import * as alloc from "./allocator.mjs";
import { createHandler } from "./handler.mjs";

const KEYS = {
  [c.T.inv]: "inventoryId",
  [c.T.req]: "requestId",
  [c.T.del]: "deliveryId",
  [c.T.risk]: "shelterId",
};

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
      for (const clause of u.ConditionExpression.split(" AND ").map((s) => s.trim())) {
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
        if (m && (item?.[names[m[1]]] ?? 0) < vals[m[2]]) {
          const err = new Error("Condition failed");
          err.name = "TransactionCanceledException";
          err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
          throw err;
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
      if (setMatch) next[names[setMatch[1]]] = vals[setMatch[2]];
    }
    return next;
  }

  return {
    async send(cmd) {
      const name = cmd.constructor.name;
      const input = cmd.input;
      if (name === "GetCommand") {
        const item = tables.get(input.TableName).get(input.Key[KEYS[input.TableName]]);
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (name === "PutCommand") {
        tables.get(input.TableName).set(input.Item[KEYS[input.TableName]], structuredClone(input.Item));
        return {};
      }
      if (name === "ScanCommand") {
        return { Items: Array.from(tables.get(input.TableName).values()).map((x) => structuredClone(x)) };
      }
      if (name === "TransactWriteCommand") {
        const staged = new Map();
        for (const [k, v] of tables.entries()) {
          staged.set(k, new Map(Array.from(v.entries()).map(([ik, iv]) => [ik, structuredClone(iv)])));
        }
        for (const txItem of input.TransactItems) {
          if (txItem.Put) {
            const { TableName, Item, ConditionExpression } = txItem.Put;
            const t = staged.get(TableName);
            const kf = KEYS[TableName];
            if (ConditionExpression?.includes("attribute_not_exists") && t.has(Item[kf])) {
              const err = new Error("ConditionalCheckFailed");
              err.name = "TransactionCanceledException";
              err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
              throw err;
            }
            t.set(Item[kf], structuredClone(Item));
          } else if (txItem.Update) {
            const u = txItem.Update;
            const t = staged.get(u.TableName);
            const existing = t.get(u.Key[KEYS[u.TableName]]);
            if (!existing) {
              const err = new Error("Missing");
              err.name = "TransactionCanceledException";
              err.CancellationReasons = [{ Code: "ConditionalCheckFailed" }];
              throw err;
            }
            t.set(u.Key[KEYS[u.TableName]], applyUpdate(existing, u));
          }
        }
        for (const [k, v] of staged.entries()) tables.set(k, v);
        return {};
      }
      throw new Error(`Unsupported command: ${name}`);
    },
  };
}

test("computeGini handles empty, equal, and unequal coverage distributions accurately", () => {
  assert.equal(alloc.computeGini([]), 0);
  assert.equal(alloc.computeGini([0, 0, 0]), 0);
  assert.equal(alloc.computeGini([0.5, 0.5, 0.5]), 0);
  assert.equal(alloc.computeGini([1, 0]), 0.5);
  assert.ok(alloc.computeGini([1, 0, 0, 0]) > 0.7);
});

test("insufficient supply: two-stage allocation avoids winner-take-all and lowers Gini vs traditional", () => {
  const nowMs = Date.parse("2026-12-17T12:00:00Z");
  const lot = { inventoryId: "inv_1", itemType: "BLANKET", availableQty: 100 };

  const requests = [
    {
      requestId: "r_crit_new",
      shelterId: "s_1",
      name: "Shelter Alpha",
      itemType: "BLANKET",
      urgency: "CRITICAL",
      requestedQty: 100,
      openQty: 100,
      reservedQty: 0,
      fulfilledQty: 0,
      createdAt: "2026-12-17T11:00:00Z",
    },
    {
      requestId: "r_high_cold_old",
      shelterId: "s_2",
      name: "Shelter Beta",
      itemType: "BLANKET",
      urgency: "HIGH",
      requestedQty: 80,
      openQty: 80,
      reservedQty: 0,
      fulfilledQty: 0,
      peopleAffected: 80,
      vulnerablePeopleCount: 40,
      reportedAt: "2026-12-15T12:00:00Z",
      createdAt: "2026-12-15T12:00:00Z",
    },
    {
      requestId: "r_high_vuln",
      shelterId: "s_3",
      name: "Shelter Gamma",
      itemType: "BLANKET",
      urgency: "HIGH",
      requestedQty: 60,
      openQty: 60,
      reservedQty: 0,
      fulfilledQty: 0,
      peopleAffected: 60,
      vulnerablePeopleCount: 35,
      reportedAt: "2026-12-16T00:00:00Z",
      createdAt: "2026-12-16T00:00:00Z",
    },
  ];

  const snapshots = [
    { shelterId: "s_1", riskScore: 45, riskCategory: "Elevated" },
    { shelterId: "s_2", riskScore: 85, riskCategory: "Severe" },
    { shelterId: "s_3", riskScore: 72, riskCategory: "High" },
  ];

  const plan = alloc.buildAllocationComparison(lot, requests, { snapshots, nowMs });

  assert.equal(plan.metrics.equity.totalAllocatedUnits, 100);
  assert.equal(plan.metrics.equity.unmetDemand, 140);
  assert.equal(plan.metrics.traditional.totalAllocatedUnits, 100);

  // Traditional greedy gives all 100 to Shelter Alpha (1 shelter reached). Equity reaches all 3 shelters.
  assert.equal(plan.metrics.traditional.sheltersReached, 1);
  assert.equal(plan.metrics.equity.sheltersReached, 3);
  assert.ok(plan.metrics.equity.giniCoefficient < plan.metrics.traditional.giniCoefficient);

  // Verify every recommendation never exceeds openQty and sum equals availableQty
  const sumRec = plan.matches.reduce((s, m) => s + m.recommendedQty, 0);
  assert.equal(sumRec, 100);
  for (const m of plan.matches) {
    assert.ok(m.recommendedQty >= 0 && m.recommendedQty <= m.openQty);
    assert.ok(m.explanation.length > 20);
    assert.ok(m.breakdown.coldRisk && m.breakdown.deprivation && m.breakdown.vulnerability);
  }
});

test("excess supply fulfills 100% of demand without over-allocating", () => {
  const nowMs = Date.parse("2026-12-17T12:00:00Z");
  const lot = { inventoryId: "inv_excess", itemType: "JACKET", availableQty: 500 };
  const requests = [
    { requestId: "r1", shelterId: "s1", name: "S1", itemType: "JACKET", urgency: "HIGH", requestedQty: 40, openQty: 40, reservedQty: 0, fulfilledQty: 0, createdAt: "2026-12-17T06:00:00Z" },
    { requestId: "r2", shelterId: "s2", name: "S2", itemType: "JACKET", urgency: "LOW", requestedQty: 60, openQty: 60, reservedQty: 0, fulfilledQty: 0, createdAt: "2026-12-17T08:00:00Z" },
  ];

  const plan = alloc.buildAllocationComparison(lot, requests, { nowMs });
  assert.equal(plan.metrics.equity.totalAllocatedUnits, 100);
  assert.equal(plan.metrics.equity.unmetDemand, 0);
  assert.equal(plan.metrics.equity.demandFulfilledPct, 100);
  assert.equal(plan.metrics.equity.giniCoefficient, 0);
  assert.equal(plan.matches.find((m) => m.requestId === "r1").recommendedQty, 40);
  assert.equal(plan.matches.find((m) => m.requestId === "r2").recommendedQty, 60);
});

test("zero demand and zero supply produce clean zeroed metrics without NaN", () => {
  const planEmpty = alloc.buildAllocationComparison(
    { inventoryId: "inv_0", itemType: "BLANKET", availableQty: 50 },
    []
  );
  assert.equal(planEmpty.matches.length, 0);
  assert.equal(planEmpty.metrics.equity.totalOpenDemand, 0);
  assert.equal(planEmpty.metrics.equity.giniCoefficient, 0);

  const planZeroStock = alloc.buildAllocationComparison(
    { inventoryId: "inv_empty", itemType: "BLANKET", availableQty: 0 },
    [{ requestId: "r1", shelterId: "s1", itemType: "BLANKET", urgency: "HIGH", requestedQty: 20, openQty: 20, createdAt: "2026-12-17T00:00:00Z" }]
  );
  assert.equal(planZeroStock.matches.length, 0);
  assert.equal(planZeroStock.metrics.equity.totalAllocatedUnits, 0);
});

test("equal urgency differentiates properly by waiting time, cold risk, and vulnerability", () => {
  const nowMs = Date.parse("2026-12-17T12:00:00Z");
  const base = {
    itemType: "BLANKET",
    urgency: "NORMAL",
    requestedQty: 50,
    openQty: 50,
    reservedQty: 0,
    fulfilledQty: 0,
  };

  // Waiting time difference
  const sShort = alloc.scoreRequestEquity({ ...base, requestId: "r_new", createdAt: "2026-12-17T10:00:00Z" }, { maxOpenQty: 50, nowMs });
  const sLong = alloc.scoreRequestEquity({ ...base, requestId: "r_old", reportedAt: "2026-12-14T12:00:00Z", createdAt: "2026-12-14T12:00:00Z" }, { maxOpenQty: 50, nowMs });
  assert.ok(sLong.breakdown.deprivation.raw > sShort.breakdown.deprivation.raw);
  assert.ok(sLong.priorityScore > sShort.priorityScore);

  // Cold risk difference
  const sMild = alloc.scoreRequestEquity({ ...base, requestId: "r_m", createdAt: "2026-12-17T10:00:00Z" }, { snapshot: { riskScore: 15, riskCategory: "Watch" }, maxOpenQty: 50, nowMs });
  const sSevere = alloc.scoreRequestEquity({ ...base, requestId: "r_s", createdAt: "2026-12-17T10:00:00Z" }, { snapshot: { riskScore: 90, riskCategory: "Severe" }, maxOpenQty: 50, nowMs });
  assert.ok(sSevere.priorityScore > sMild.priorityScore);

  // Vulnerability difference
  const sLowV = alloc.scoreRequestEquity({ ...base, requestId: "r_lv", peopleAffected: 50, vulnerablePeopleCount: 2, createdAt: "2026-12-17T10:00:00Z" }, { maxOpenQty: 50, nowMs });
  const sHighV = alloc.scoreRequestEquity({ ...base, requestId: "r_hv", peopleAffected: 50, vulnerablePeopleCount: 35, createdAt: "2026-12-17T10:00:00Z" }, { maxOpenQty: 50, nowMs });
  assert.ok(sHighV.breakdown.vulnerability.raw > sLowV.breakdown.vulnerability.raw);
  assert.ok(sHighV.priorityScore > sLowV.priorityScore);
});

test("extended request fields validation, atomic claims, idempotency, concurrency, and reconcile", async () => {
  const db = createMemoryDb();

  // Reject vulnerablePeopleCount > peopleAffected
  await assert.rejects(
    c.createRequest(db, "s_bad", {
      itemType: "BLANKET",
      qty: 20,
      peopleAffected: 10,
      vulnerablePeopleCount: 12,
    }),
    { code: "BAD_VULNERABLE_COUNT" }
  );

  const lot = await c.createLot(db, "centre_1", { itemType: "BLANKET", qty: 100, latitude: 28.61, longitude: 77.21 });
  const reqA = await c.createRequest(db, "s_A", {
    itemType: "BLANKET",
    qty: 70,
    urgency: "HIGH",
    name: "Shelter A",
    peopleAffected: 60,
    vulnerablePeopleCount: 25,
    latitude: 28.65,
    longitude: 77.23,
    reportedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
  });
  const reqB = await c.createRequest(db, "s_B", {
    itemType: "BLANKET",
    qty: 60,
    urgency: "CRITICAL",
    name: "Shelter B",
  });

  // Matches & handler allocation endpoint work cleanly
  const h = createHandler({ db });
  const allocRes = await h({
    routeKey: "GET /inventory/{id}/allocation",
    pathParameters: { id: lot.inventoryId },
    requestContext: { authorizer: { jwt: { claims: { sub: "coord_1", "cognito:groups": ["COORDINATOR"] } } } },
  });
  assert.equal(allocRes.statusCode, 200);
  const plan = JSON.parse(allocRes.body);
  assert.equal(plan.matches.length, 2);
  assert.equal(plan.metrics.equity.totalAllocatedUnits, 100);

  // Claim recommended qty with idempotency
  const recA = plan.matches.find((m) => m.requestId === reqA.requestId).recommendedQty;
  const d1 = await c.claim(db, "vol_1", { inventoryId: lot.inventoryId, requestId: reqA.requestId, qty: recA, key: "eq_1" });
  const d1Replay = await c.claim(db, "vol_1", { inventoryId: lot.inventoryId, requestId: reqA.requestId, qty: recA, key: "eq_1" });
  assert.equal(d1Replay.deliveryId, d1.deliveryId);

  // Concurrent claims competing for remaining stock preserve inventory bounds
  const remaining = (await c.get(db, c.T.inv, lot.inventoryId)).availableQty;
  const race = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) =>
      c.claim(db, "v_" + i, { inventoryId: lot.inventoryId, requestId: reqB.requestId, qty: Math.min(30, remaining), key: "race_" + i })
    )
  );
  const won = race.filter((r) => r.status === "fulfilled").length;
  assert.ok(won >= 1);

  // Advance delivery to DELIVERED with mandatory handover code and verify lastDeliveryAt + reconciliation
  await c.advance(db, "vol_1", d1.deliveryId, { stage: "PICKED_UP" });
  await c.advance(db, "vol_1", d1.deliveryId, { stage: "IN_TRANSIT" });
  await c.advance(db, "vol_1", d1.deliveryId, { stage: "DELIVERED", code: c.codeFor(d1) });
  const updatedA = await c.get(db, c.T.req, reqA.requestId);
  assert.ok(updatedA.lastDeliveryAt);

  assert.deepEqual((await c.reconcile(db)).mismatches, []);
});
