import test from "node:test";
import assert from "node:assert/strict";
import * as c from "./core.mjs";
import { createHandler } from "./handler.mjs";
import { createMemoryDb, jwtEvent } from "./test-helpers.mjs";

const COORD = { sub: "coord_1", groups: ["COORDINATOR"] };
const CENTRE_A = { sub: "centre_A", groups: ["DONATION_CENTRE"] };
const CENTRE_B = { sub: "centre_B", groups: ["DONATION_CENTRE"] };
const SHELTER_A = { sub: "shelter_A", groups: ["SHELTER"] };
const SHELTER_B = { sub: "shelter_B", groups: ["SHELTER"] };
const VOL_1 = { sub: "vol_1", groups: ["VOLUNTEER"] };
const VOL_2 = { sub: "vol_2", groups: ["VOLUNTEER"] };
const NO_ROLE = { sub: "nobody", groups: [] };

async function setup() {
  const db = createMemoryDb();
  const h = createHandler({ db, fetchImpl: async () => { throw new Error("offline"); }, publishAlert: async () => {} });
  const lotA = await c.createLot(db, "centre_A", { itemType: "BLANKET", qty: 100, location: { lat: 28.6, lng: 77.2 } });
  const lotB = await c.createLot(db, "centre_B", { itemType: "BLANKET", qty: 50, location: { lat: 28.5, lng: 77.1 } });
  const emptyLot = await c.createLot(db, "centre_B", { itemType: "JACKET", qty: 1 });
  const reqA = await c.createRequest(db, "shelter_A", { itemType: "BLANKET", qty: 40, urgency: "HIGH", name: "Shelter A", location: { lat: 28.65, lng: 77.23 } });
  const reqB = await c.createRequest(db, "shelter_B", { itemType: "BLANKET", qty: 30, urgency: "NORMAL", name: "Shelter B", location: { lat: 28.66, lng: 77.22 } });
  const call = (who, routeKey, opts = {}) => h(jwtEvent(routeKey, { ...who, ...opts }));
  const claimEmpty = await c.createRequest(db, "shelter_B", { itemType: "JACKET", qty: 1, name: "Jacket need" });
  assert.equal((await call(VOL_2, "POST /deliveries/claim", { body: { inventoryId: emptyLot.inventoryId, requestId: claimEmpty.requestId, qty: 1, key: "drain" } })).statusCode, 201);
  const claim = await call(VOL_1, "POST /deliveries/claim", { body: { inventoryId: lotA.inventoryId, requestId: reqA.requestId, qty: 20, key: "k1" } });
  assert.equal(claim.statusCode, 201);
  const delivery = JSON.parse(claim.body);
  return { db, call, lotA, lotB, emptyLot, reqA, reqB, delivery };
}

const body = res => JSON.parse(res.body);
const ids = (res, key) => body(res).map(x => x[key]).sort();

test("unauthenticated and role-less callers are denied; /health stays public", async () => {
  const { db } = await setup();
  const h = createHandler({ db });
  assert.equal((await h({ routeKey: "GET /health" })).statusCode, 200);
  assert.equal((await h({ routeKey: "GET /inventory" })).statusCode, 401, "no authorizer context");
  assert.equal((await h({ routeKey: "GET /inventory", requestContext: { authorizer: { jwt: { claims: {} } } } })).statusCode, 401, "no sub");
  for (const route of ["GET /inventory", "GET /requests", "GET /dashboard/summary", "GET /risk/overview", "GET /map/overview", "GET /dispatch/tasks", "GET /simulations", "GET /audit/deliveries", "GET /integrity", "GET /deliveries/my"]) {
    assert.equal((await h(jwtEvent(route, NO_ROLE))).statusCode, 403, route);
  }
});

test("GET /inventory: centres see own lots, volunteers see claimable stock, shelters denied", async () => {
  const { call, lotA, lotB, emptyLot } = await setup();
  assert.deepEqual(ids(await call(CENTRE_A, "GET /inventory"), "inventoryId"), [lotA.inventoryId]);
  assert.deepEqual(ids(await call(CENTRE_B, "GET /inventory"), "inventoryId"), [lotB.inventoryId, emptyLot.inventoryId].sort());
  assert.deepEqual(ids(await call(VOL_1, "GET /inventory"), "inventoryId"), [lotA.inventoryId, lotB.inventoryId].sort());
  assert.equal(body(await call(COORD, "GET /inventory")).length, 3);
  assert.equal((await call(SHELTER_A, "GET /inventory")).statusCode, 403);
});

test("lot matches/allocation: other centres get 404, bad and unknown ids handled", async () => {
  const { call, lotA } = await setup();
  const p = { pathParameters: { id: lotA.inventoryId } };
  for (const route of ["GET /inventory/{id}/matches", "GET /inventory/{id}/allocation"]) {
    assert.equal((await call(CENTRE_A, route, p)).statusCode, 200, `${route} owner`);
    assert.equal((await call(VOL_1, route, p)).statusCode, 200, `${route} volunteer`);
    assert.equal((await call(COORD, route, p)).statusCode, 200, `${route} coordinator`);
    assert.equal((await call(CENTRE_B, route, p)).statusCode, 404, `${route} other centre`);
    assert.equal((await call(SHELTER_A, route, p)).statusCode, 403, `${route} shelter`);
    assert.equal((await call(COORD, route, { pathParameters: { id: "inv_missing" } })).statusCode, 404, `${route} unknown`);
    assert.equal((await call(COORD, route, { pathParameters: { id: "../../etc" } })).statusCode, 400, `${route} malformed`);
  }
  assert.equal((await call(CENTRE_B, "POST /dispatch/route", { body: { inventoryId: lotA.inventoryId } })).statusCode, 404);
});

test("GET /requests: shelters see only their own; volunteers denied", async () => {
  const { call, reqA } = await setup();
  assert.deepEqual(ids(await call(SHELTER_A, "GET /requests"), "requestId"), [reqA.requestId]);
  assert.ok(!ids(await call(SHELTER_B, "GET /requests"), "requestId").includes(reqA.requestId));
  assert.equal(body(await call(CENTRE_A, "GET /requests")).length, 3, "centres read demand to plan donations");
  assert.equal(body(await call(COORD, "GET /requests")).length, 3);
  assert.equal((await call(VOL_1, "GET /requests")).statusCode, 403);
});

test("writes outside the caller's role or ownership are rejected", async () => {
  const { call, reqA, delivery } = await setup();
  const onReqA = { pathParameters: { id: reqA.requestId } };
  assert.equal((await call(SHELTER_B, "PATCH /requests/{id}/need", { ...onReqA, body: { newNeed: 1 } })).statusCode, 403);
  assert.equal((await call(SHELTER_B, "PATCH /requests/{id}/location", { ...onReqA, body: { location: { lat: 1, lng: 1 } } })).statusCode, 403);
  assert.equal((await call(VOL_1, "PATCH /requests/{id}/need", { ...onReqA, body: { newNeed: 1 } })).statusCode, 403);
  assert.equal((await call(SHELTER_A, "POST /inventory", { body: { itemType: "BLANKET", qty: 5 } })).statusCode, 403);
  assert.equal((await call(CENTRE_A, "POST /requests", { body: { itemType: "BLANKET", qty: 5 } })).statusCode, 403);
  assert.equal((await call(SHELTER_A, "POST /deliveries/claim", { body: { role: "VOLUNTEER" } })).statusCode, 403, "role comes from the token, not the body");
  const onDel = { pathParameters: { id: delivery.deliveryId } };
  assert.equal((await call(VOL_2, "POST /deliveries/{id}/stage", { ...onDel, body: { stage: "PICKED_UP" } })).statusCode, 403);
  assert.equal((await call(VOL_2, "POST /deliveries/{id}/verify", { ...onDel, body: { code: "000000" } })).statusCode, 403);
  assert.equal((await call(VOL_2, "POST /deliveries/{id}/return", onDel)).statusCode, 403);
  assert.equal((await call(SHELTER_B, "POST /deliveries/{id}/code/refresh", onDel)).statusCode, 403);
  assert.equal((await call(COORD, "POST /simulations/run", { body: {} })).statusCode !== 403, true, "coordinator may simulate");
  assert.equal((await call(VOL_1, "POST /simulations/run", { body: {} })).statusCode, 403);
});

test("deliveries: only the volunteer, the receiving shelter and coordinators can read them", async () => {
  const { call, delivery } = await setup();
  const onDel = { pathParameters: { id: delivery.deliveryId } };
  assert.equal((await call(VOL_1, "GET /deliveries/{id}", onDel)).statusCode, 200);
  assert.equal((await call(SHELTER_A, "GET /deliveries/{id}", onDel)).statusCode, 200);
  assert.equal((await call(COORD, "GET /deliveries/{id}", onDel)).statusCode, 200);
  assert.equal((await call(VOL_2, "GET /deliveries/{id}", onDel)).statusCode, 403);
  assert.equal((await call(SHELTER_B, "GET /deliveries/{id}", onDel)).statusCode, 403);
  assert.equal((await call(SHELTER_B, "GET /deliveries/{id}/code", onDel)).statusCode, 403);
  assert.equal((await call(VOL_1, "GET /deliveries/{id}/code", onDel)).statusCode, 403, "volunteer never sees the code");
  assert.equal((await call(COORD, "GET /deliveries/{id}", { pathParameters: { id: "del_missing" } })).statusCode, 404);
  assert.equal((await call(CENTRE_A, "GET /deliveries/my")).statusCode, 403);
  assert.deepEqual(ids(await call(VOL_2, "GET /deliveries/my"), "deliveryId").includes(delivery.deliveryId), false);
  assert.deepEqual(ids(await call(SHELTER_B, "GET /deliveries/my"), "deliveryId").includes(delivery.deliveryId), false);
});

test("audit and integrity are scoped to the centre's own lots", async () => {
  const { call, delivery } = await setup();
  const auditA = body(await call(CENTRE_A, "GET /audit/deliveries"));
  assert.equal(auditA.summary.totalDeliveries, 1);
  assert.ok(auditA.events.every(e => e.deliveryId === delivery.deliveryId));
  const auditB = body(await call(CENTRE_B, "GET /audit/deliveries"));
  assert.ok(auditB.events.every(e => e.deliveryId !== delivery.deliveryId), "centre B must not see centre A's deliveries");
  assert.equal(body(await call(COORD, "GET /audit/deliveries")).summary.totalDeliveries, 2);
  assert.equal((await call(VOL_1, "GET /audit/deliveries")).statusCode, 403);
  assert.equal((await call(SHELTER_A, "GET /audit/deliveries")).statusCode, 403);
  assert.equal(body(await call(CENTRE_A, "GET /integrity")).checked, 1);
  assert.deepEqual(body(await call(COORD, "GET /integrity")).mismatches, [], "ledger stays consistent after claims");
});

test("dispatch data and simulations are limited to roles that use them", async () => {
  const { call } = await setup();
  for (const who of [COORD, CENTRE_A, VOL_1]) {
    assert.equal((await call(who, "GET /map/overview")).statusCode, 200);
    assert.equal((await call(who, "GET /dispatch/tasks")).statusCode, 200);
  }
  assert.equal((await call(SHELTER_A, "GET /map/overview")).statusCode, 403, "map holds volunteer locations");
  assert.equal((await call(SHELTER_A, "GET /dispatch/tasks")).statusCode, 403);
  assert.equal((await call(COORD, "GET /simulations")).statusCode, 200);
  for (const who of [CENTRE_A, SHELTER_A, VOL_1]) assert.equal((await call(who, "GET /simulations")).statusCode, 403);
});

test("records with no owner are never treated as everyone's", async () => {
  const { db, call } = await setup();
  const { PutCommand } = await import("@aws-sdk/lib-dynamodb");
  await db.send(new PutCommand({ TableName: c.T.inv, Item: { inventoryId: "inv_orphan", itemType: "BLANKET", totalQty: 5, availableQty: 5, reservedQty: 0, deliveredQty: 0 } }));
  await db.send(new PutCommand({ TableName: c.T.req, Item: { requestId: "req_orphan", itemType: "BLANKET", requestedQty: 5, openQty: 5, reservedQty: 0, fulfilledQty: 0, surplusQty: 0, ver: 0 } }));
  for (const who of [CENTRE_A, CENTRE_B]) {
    assert.ok(!ids(await call(who, "GET /inventory"), "inventoryId").includes("inv_orphan"));
    assert.equal((await call(who, "GET /inventory/{id}/matches", { pathParameters: { id: "inv_orphan" } })).statusCode, 404);
  }
  for (const who of [SHELTER_A, SHELTER_B]) {
    assert.ok(!ids(await call(who, "GET /requests"), "requestId").includes("req_orphan"));
    assert.equal((await call(who, "PATCH /requests/{id}/need", { pathParameters: { id: "req_orphan" }, body: { newNeed: 1 } })).statusCode, 403);
  }
  assert.ok(ids(await call(COORD, "GET /inventory"), "inventoryId").includes("inv_orphan"), "coordinator still sees it");
});
