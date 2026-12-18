import test from "node:test";
import assert from "node:assert/strict";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import * as c from "./core.mjs";
import * as sim from "./simulator.mjs";
import { createHandler } from "./handler.mjs";

const KEYS = {
  [c.T.inv]: "inventoryId",
  [c.T.req]: "requestId",
  [c.T.del]: "deliveryId",
  [c.T.risk]: "shelterId",
  [c.T.vol]: "volunteerId",
  [c.T.sim]: "simulationId",
};

function createMemoryDb() {
  const tables = new Map([
    [c.T.inv, new Map()],
    [c.T.req, new Map()],
    [c.T.del, new Map()],
    [c.T.risk, new Map()],
    [c.T.vol, new Map()],
    [c.T.sim, new Map()],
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
    tables,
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

async function seedWorld(db) {
  const lot1 = await c.createLot(db, "centre_1", {
    itemType: "BLANKET",
    qty: 100,
    location: { lat: 28.60, lng: 77.20, label: "Primary Depot" },
  });
  const lot2 = await c.createLot(db, "centre_2", {
    itemType: "BLANKET",
    qty: 40,
    location: { lat: 28.66, lng: 77.25, label: "Backup Depot" },
  });
  const lot3 = await c.createLot(db, "centre_2", {
    itemType: "JACKET",
    qty: 50,
    location: { lat: 28.66, lng: 77.25, label: "Backup Depot" },
  });

  const reqA = await c.createRequest(db, "s_A", {
    itemType: "BLANKET",
    qty: 60,
    urgency: "HIGH",
    name: "Shelter Alpha",
    peopleAffected: 50,
    vulnerablePeopleCount: 20,
    location: { lat: 28.62, lng: 77.21 },
  });
  const reqB = await c.createRequest(db, "s_B", {
    itemType: "BLANKET",
    qty: 50,
    urgency: "NORMAL",
    name: "Shelter Beta",
    peopleAffected: 40,
    location: { lat: 28.64, lng: 77.23 },
  });

  // Mild weather baseline (~3°C, Watch/Elevated)
  for (const [sid, sname] of [
    ["s_A", "Shelter Alpha"],
    ["s_B", "Shelter Beta"],
  ]) {
    await db.send(
      new PutCommand({
        TableName: c.T.risk,
        Item: {
          shelterId: sid,
          shelterName: sname,
          riskScore: 22,
          riskCategory: "Watch",
          isDeteriorating: false,
          weather: {
            currentTempC: 8,
            currentApparentTempC: 6,
            minTemp24hC: 5,
            minTemp72hC: 4,
            minApparentTemp24hC: 3,
            minApparentTemp72hC: 2,
            maxWindSpeedKmh: 16,
            maxPrecipProbPct: 30,
            coldWetHours: 1,
            coolingDropC: 2,
            hourly: [{ time: "2026-12-17T12:00", tempC: 8, apparentTempC: 6, windSpeedKmh: 16, precipProbPct: 30 }],
          },
        },
      })
    );
  }

  await c.upsertVolunteerProfile(db, "vol_1", { available: true, capacity: 60, shareLocation: false });
  await c.upsertVolunteerProfile(db, "vol_2", { available: true, capacity: 60, shareLocation: false });

  return { lot1, lot2, lot3, reqA, reqB };
}

test("empty datasets and input validation bounds work cleanly", async () => {
  const db = createMemoryDb();
  const emptyRes = await sim.runSimulation(db, {});
  assert.equal(emptyRes.isSimulated, true);
  assert.equal(emptyRes.before.totalDemand, 0);
  assert.equal(emptyRes.after.totalDemand, 0);
  assert.equal(emptyRes.before.giniCoefficient, 0);
  assert.equal(emptyRes.after.giniCoefficient, 0);

  await assert.rejects(sim.runSimulation(db, { tempDeltaC: -50 }), { code: "BAD_TEMP_DELTA" });
  await assert.rejects(sim.runSimulation(db, { volunteerAvailabilityPct: 150 }), { code: "BAD_VOLUNTEER_PCT" });
});

test("temperature drop, demand surge, and inventory drop recalculate risk, priorities, and shortages", async () => {
  const db = createMemoryDb();
  await seedWorld(db);

  const res = await sim.runSimulation(db, {
    presetId: "SEVERE_COLD_WAVE",
    blanketDeltaPct: -50,
    jacketDeltaPct: -100,
  });

  assert.equal(res.isSimulated, true);
  assert.match(res.simulationLabel, /SIMULATED/i);
  assert.ok(res.comparison.newlyHighRiskShelters.length >= 1);
  assert.ok(res.after.totalDemand > res.before.totalDemand);
  assert.ok(res.comparison.additionalInventoryRequired > 0);
  assert.ok(res.after.totalAvailableSupply < res.before.totalAvailableSupply);
  assert.ok(res.after.remainingShortage > res.before.remainingShortage);
  assert.ok(res.comparison.requestChanges.some((rc) => rc.priorityDelta > 0));
});

test("zero volunteers, inaccessible shelters, and offline centres trigger contingencies without altering live DB", async () => {
  const db = createMemoryDb();
  const { lot1, reqA } = await seedWorld(db);

  // Zero volunteers
  const zeroVol = await sim.runSimulation(db, { volunteerAvailabilityPct: 0 });
  assert.equal(zeroVol.after.volunteerCount, 0);
  assert.equal(zeroVol.after.totalVolunteerCapacity, 0);
  assert.equal(zeroVol.after.routeStopsCount, 0);
  assert.equal(zeroVol.after.capacityGapUnits, zeroVol.after.totalAllocated);

  // Inaccessible shelter + unavailable primary centre
  const disrupted = await sim.runSimulation(db, {
    inaccessibleShelterIds: [reqA.shelterId],
    unavailableCentreIds: [lot1.inventoryId],
  });
  assert.ok(disrupted.comparison.reassignments.some((r) => r.type === "SHELTER_INACCESSIBLE"));
  assert.ok(disrupted.comparison.reassignments.some((r) => r.type === "CENTRE_REASSIGNMENT"));

  // Confirm live DB records were NOT modified
  const liveLot1 = await c.get(db, c.T.inv, lot1.inventoryId);
  assert.equal(liveLot1.availableQty, 100);
  const liveReqA = await c.get(db, c.T.req, reqA.requestId);
  assert.equal(liveReqA.openQty, 60);
  assert.equal(db.tables.get(c.T.del).size, 0);
});

test("all four presets, simulation history persistence, and concurrent real operations preserve integrity", async () => {
  const db = createMemoryDb();
  const { lot1, reqA } = await seedWorld(db);

  for (const preset of sim.SIMULATION_PRESETS) {
    const out = await sim.runSimulation(db, { presetId: preset.id });
    assert.equal(out.isSimulated, true);
    assert.equal(out.scenarioName, preset.name);
  }

  // Run saved simulation concurrently with a real claim
  const h = createHandler({ db });
  const [simHttpRes, claimRes] = await Promise.all([
    h({
      routeKey: "POST /simulations",
      body: JSON.stringify({ presetId: "SEVERE_COLD_WAVE", scenarioName: "Winter Storm Test" }),
      requestContext: { authorizer: { jwt: { claims: { sub: "coord_1", "cognito:groups": ["COORDINATOR"] } } } },
    }),
    c.claim(db, "vol_1", { inventoryId: lot1.inventoryId, requestId: reqA.requestId, qty: 25, key: "live_claim_1" }),
  ]);

  assert.equal(simHttpRes.statusCode, 201);
  const saved = JSON.parse(simHttpRes.body);
  assert.equal(saved.isSimulated, true);
  assert.equal(saved.scenarioName, "Winter Storm Test");
  assert.equal(claimRes.qty, 25);

  // Saved simulations live ONLY in Simulations table, never in Deliveries or Inventory
  const listRes = await h({
    routeKey: "GET /simulations",
    requestContext: { authorizer: { jwt: { claims: { sub: "coord_1", "cognito:groups": ["COORDINATOR"] } } } },
  });
  assert.equal(listRes.statusCode, 200);
  const list = JSON.parse(listRes.body);
  assert.equal(list.length, 1);

  assert.equal(db.tables.get(c.T.del).size, 1);
  assert.deepEqual((await c.reconcile(db)).mismatches, []);
});
