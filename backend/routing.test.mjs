import test from "node:test";
import assert from "node:assert/strict";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import * as c from "./core.mjs";
import * as rt from "./routing.mjs";
import { createHandler } from "./handler.mjs";

const KEYS = {
  [c.T.inv]: "inventoryId",
  [c.T.req]: "requestId",
  [c.T.del]: "deliveryId",
  [c.T.risk]: "shelterId",
  [c.T.vol]: "volunteerId",
};

function createMemoryDb() {
  const tables = new Map([
    [c.T.inv, new Map()],
    [c.T.req, new Map()],
    [c.T.del, new Map()],
    [c.T.risk, new Map()],
    [c.T.vol, new Map()],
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

function jwtEvent(routeKey, { sub = "user_1", groups = [], body } = {}) {
  return {
    routeKey,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    requestContext: {
      authorizer: { jwt: { claims: { sub, "cognito:groups": groups } } },
    },
  };
}

test("empty map datasets and zero available inventory return clean responses", async () => {
  const db = createMemoryDb();
  const map = await rt.getMapOverview(db);
  assert.deepEqual(map.centres, []);
  assert.deepEqual(map.shelters, []);
  assert.deepEqual(map.volunteers, []);
  assert.deepEqual(map.deliveries, []);
  assert.equal(map.distanceType, "STRAIGHT_LINE");
  assert.match(map.distanceDisclaimer, /straight-line/i);

  const tasks = await rt.getDispatchTasks(db);
  assert.deepEqual(tasks.tasks, []);

  const route = await rt.planMultiStopRoute(db, { capacity: 50 });
  assert.deepEqual(route.orderedStops, []);
  assert.equal(route.totalAssignedQty, 0);
});

test("nearest suitable centre selection across multiple centres and missing coordinates", async () => {
  const db = createMemoryDb();

  // Far centre (~180 km away)
  const farLot = await c.createLot(db, "c_far", {
    itemType: "BLANKET",
    qty: 100,
    location: { lat: 27.0, lng: 77.2, label: "Far Depot" },
  });
  // Unlocated centre
  await c.createLot(db, "c_nocoord", {
    itemType: "BLANKET",
    qty: 200,
  });
  // Near centre (~4 km away)
  const nearLot = await c.createLot(db, "c_near", {
    itemType: "BLANKET",
    qty: 80,
    location: { lat: 28.63, lng: 77.22, label: "Near Depot" },
  });

  // Shelter near Delhi (28.6139, 77.209) + shelter with missing coords
  await c.createRequest(db, "s_near", {
    itemType: "BLANKET",
    qty: 40,
    urgency: "HIGH",
    name: "Central Shelter",
    location: { lat: 28.6139, lng: 77.209 },
  });
  await c.createRequest(db, "s_nocoord", {
    itemType: "BLANKET",
    qty: 30,
    urgency: "NORMAL",
    name: "Unlocated Shelter",
  });

  const { tasks } = await rt.getDispatchTasks(db);
  assert.equal(tasks.length, 2);

  const nearTask = tasks.find((t) => t.shelterName === "Central Shelter");
  assert.equal(nearTask.inventoryId, nearLot.inventoryId);
  assert.equal(nearTask.distanceType, "STRAIGHT_LINE");
  assert.ok(nearTask.distanceKm !== null && nearTask.distanceKm < 10);
  assert.ok(nearTask.candidateCentres.findIndex((x) => x.inventoryId === nearLot.inventoryId) === 0);
  assert.ok(nearTask.candidateCentres.findIndex((x) => x.inventoryId === farLot.inventoryId) === 1);

  const noCoordTask = tasks.find((t) => t.shelterName === "Unlocated Shelter");
  assert.equal(noCoordTask.distanceKm, null);
  assert.equal(noCoordTask.weatherWarning.weatherStatus, "UNAVAILABLE");
});

test("nearest-neighbour multi-stop routing respects volunteer capacity and orders stops by proximity", async () => {
  const db = createMemoryDb();

  const lot = await c.createLot(db, "c_hub", {
    itemType: "JACKET",
    qty: 100,
    location: { lat: 28.60, lng: 77.20, label: "Hub Zero" },
  });

  // Stop A (~1.5 km from Hub), Stop B (~50 km from Hub), Stop C (~3 km from Stop A)
  const rA = await c.createRequest(db, "s_A", {
    itemType: "JACKET",
    qty: 20,
    urgency: "HIGH",
    name: "Stop A",
    location: { lat: 28.61, lng: 77.21 },
  });
  const rB = await c.createRequest(db, "s_B", {
    itemType: "JACKET",
    qty: 40,
    urgency: "CRITICAL",
    name: "Stop B Far",
    location: { lat: 29.05, lng: 77.20 },
  });
  const rC = await c.createRequest(db, "s_C", {
    itemType: "JACKET",
    qty: 25,
    urgency: "NORMAL",
    name: "Stop C",
    location: { lat: 28.63, lng: 77.22 },
  });

  // Capacity = 35 -> should pick up 35 units, visit Stop A (20) then Stop C (15 partial) and NOT exceed 35
  const route = await rt.planMultiStopRoute(db, {
    inventoryId: lot.inventoryId,
    capacity: 35,
  });

  assert.equal(route.distanceType, "STRAIGHT_LINE");
  assert.equal(route.totalAssignedQty, 35);
  assert.equal(route.capacityUsed, 35);
  assert.equal(route.orderedStops.length, 3); // PICKUP + 2 DELIVERY stops
  assert.equal(route.orderedStops[0].stopType, "PICKUP");
  assert.equal(route.orderedStops[1].requestId, rA.requestId);
  assert.equal(route.orderedStops[1].qty, 20);
  assert.equal(route.orderedStops[2].requestId, rC.requestId);
  assert.equal(route.orderedStops[2].qty, 15);
  assert.ok(route.totalStraightLineKm > 0);
  assert.ok(!route.orderedStops.some((s) => s.requestId === rB.requestId));
});

test("weather-aware dispatch flags deteriorating forecast without declaring roads impassable", async () => {
  const db = createMemoryDb();
  await c.createLot(db, "c_1", {
    itemType: "BLANKET",
    qty: 50,
    location: { lat: 28.60, lng: 77.20 },
  });
  await c.createRequest(db, "s_cold", {
    itemType: "BLANKET",
    qty: 30,
    urgency: "HIGH",
    name: "Cold Shelter",
    location: { lat: 28.62, lng: 77.21 },
  });
  await db.send(
    new PutCommand({
      TableName: c.T.risk,
      Item: {
        shelterId: "s_cold",
        shelterName: "Cold Shelter",
        riskScore: 84,
        riskCategory: "Severe",
        isDeteriorating: true,
        freshnessStatus: "FRESH",
        weather: { minTemp72hC: -12, maxWindSpeedKmh: 38 },
      },
    })
  );

  const { tasks } = await rt.getDispatchTasks(db);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].weatherWarning.hasWarning, true);
  assert.equal(tasks[0].weatherWarning.roadStatusAssumed, false);
  assert.equal(tasks[0].weatherWarning.requiresHumanApproval, true);
  assert.match(tasks[0].weatherWarning.message, /Cold Shelter/);
});

test("volunteer consent privacy, role permissions, duplicate claim prevention, and pickup/dest storage", async () => {
  const db = createMemoryDb();
  const h = createHandler({ db });

  // Non-volunteer cannot update /volunteers/me
  const forbiddenVol = await h(
    jwtEvent("PATCH /volunteers/me", {
      sub: "s_1",
      groups: ["SHELTER"],
      body: { available: true },
    })
  );
  assert.equal(forbiddenVol.statusCode, 403);

  // Invalid volunteer coordinates rejected
  const badCoords = await h(
    jwtEvent("PATCH /volunteers/me", {
      sub: "v_1",
      groups: ["VOLUNTEER"],
      body: { available: true, shareLocation: true, latitude: 120, longitude: 10 },
    })
  );
  assert.equal(badCoords.statusCode, 400);

  // Volunteer opts in without sharing location -> location stays null on map
  await h(
    jwtEvent("PATCH /volunteers/me", {
      sub: "v_1",
      groups: ["VOLUNTEER"],
      body: { available: true, shareLocation: false, capacity: 40, latitude: 28.61, longitude: 77.21 },
    })
  );
  const mapHidden = JSON.parse((await h(jwtEvent("GET /map/overview", { groups: ["COORDINATOR"] }))).body);
  assert.equal(mapHidden.volunteers.length, 1);
  assert.equal(mapHidden.volunteers[0].location, null);

  // Volunteer explicitly enables shareLocation -> coordinates appear on map
  await h(
    jwtEvent("PATCH /volunteers/me", {
      sub: "v_1",
      groups: ["VOLUNTEER"],
      body: { available: true, shareLocation: true, latitude: 28.61, longitude: 77.21 },
    })
  );
  const mapShown = JSON.parse((await h(jwtEvent("GET /map/overview", { groups: ["COORDINATOR"] }))).body);
  assert.deepEqual(mapShown.volunteers[0].location, { lat: 28.61, lng: 77.21 });

  // Duplicate assignment prevention across two volunteers claiming same stop
  const lot = await c.createLot(db, "c_1", { itemType: "BLANKET", qty: 30, location: { lat: 28.6, lng: 77.2 } });
  const req = await c.createRequest(db, "s_1", { itemType: "BLANKET", qty: 30, location: { lat: 28.62, lng: 77.22 } });

  const claim1 = await h(
    jwtEvent("POST /dispatch/route/claim", {
      sub: "v_1",
      groups: ["VOLUNTEER"],
      body: { stops: [{ inventoryId: lot.inventoryId, requestId: req.requestId, qty: 30 }], routeKey: "rt1" },
    })
  );
  const body1 = JSON.parse(claim1.body);
  assert.equal(body1.claimed.length, 1);
  assert.equal(body1.claimed[0].pickupLocation.lat, 28.6);
  assert.equal(body1.claimed[0].destinationLocation.lat, 28.62);

  // Second volunteer tries to claim the exact same task -> blocked atomically with conflict
  const claim2 = await h(
    jwtEvent("POST /dispatch/route/claim", {
      sub: "v_2",
      groups: ["VOLUNTEER"],
      body: { stops: [{ inventoryId: lot.inventoryId, requestId: req.requestId, qty: 30 }], routeKey: "rt2" },
    })
  );
  const body2 = JSON.parse(claim2.body);
  assert.equal(body2.claimed.length, 0);
  assert.equal(body2.conflicts.length, 1);
  assert.equal(body2.conflicts[0].code, "CHANGED");

  assert.deepEqual((await c.reconcile(db)).mismatches, []);
});
