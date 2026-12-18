import assert from "node:assert/strict";
import { DynamoDBClient, CreateTableCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import * as c from "./core.mjs";
const raw = new DynamoDBClient({ endpoint: "http://127.0.0.1:5055", region: "ap-south-1", credentials: { accessKeyId: "x", secretAccessKey: "x" } });
const db = DynamoDBDocumentClient.from(raw);
for (const [TableName, k] of [["Inventory", "inventoryId"], ["Requests", "requestId"], ["Deliveries", "deliveryId"]])
  await raw.send(new CreateTableCommand({ TableName, BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [{ AttributeName: k, AttributeType: "S" }], KeySchema: [{ AttributeName: k, KeyType: "HASH" }] }));
const clean = async () => assert.deepEqual((await c.reconcile(db)).mismatches, []);
const lot = await c.createLot(db, "centre", { itemType: "BLANKET", qty: 100 });
const mk = (qty, urgency, name) => c.createRequest(db, "s_" + name, { itemType: "BLANKET", qty, urgency, name });
const A = await mk(70, "HIGH", "A"), B = await mk(50, "CRITICAL", "B"), C = await mk(40, "NORMAL", "C");
assert.equal((await c.matches(db, lot.inventoryId))[0].name, "B");
const claim = (user, r, qty, key) => c.claim(db, user, { inventoryId: lot.inventoryId, requestId: r.requestId, qty, key });
const b = await claim("v1", B, 50, "k1");
assert.equal((await claim("v1", B, 50, "k1")).deliveryId, b.deliveryId);
await assert.rejects(claim("v1", B, 10, "k1"), { code: "KEY_REUSED" });
await assert.rejects(claim("v2", A, 70, "k2"), e => e.extra.maxClaimableNow === 50);
const a = await claim("v2", A, 50, "k3"); await clean();
await c.advance(db, "v2", a.deliveryId, { stage: "PICKED_UP" });
await c.advance(db, "v2", a.deliveryId, { stage: "IN_TRANSIT" });
await c.changeNeed(db, "s_A", A.requestId, { newNeed: 20 }); await clean();
assert.equal((await c.get(db, "Deliveries", a.deliveryId)).surplusQty, 30);
await assert.rejects(c.advance(db, "v2", a.deliveryId, { stage: "DELIVERED" }), { code: "RESOLVE_SURPLUS_FIRST" });
const rr = { toRequestId: C.requestId, qty: 30, key: "r1" };
const n = await c.reroute(db, "v2", a.deliveryId, rr);
assert.equal((await c.reroute(db, "v2", a.deliveryId, rr)).deliveryId, n.deliveryId); await clean();
const aAfterReroute = await c.get(db, "Deliveries", a.deliveryId);
await assert.rejects(c.advance(db, "v2", a.deliveryId, { stage: "DELIVERED" }), { code: "CODE_REQUIRED" });
await c.advance(db, "v2", a.deliveryId, { stage: "DELIVERED", code: c.codeFor(aAfterReroute) }); await clean();
// need drops before pickup: stock returns
await c.changeNeed(db, "s_B", B.requestId, { newNeed: 30 }); await clean();
assert.equal((await c.get(db, "Inventory", lot.inventoryId)).availableQty, 20);
// need drops on the road, nobody takes it: return
await c.changeNeed(db, "s_C", C.requestId, { newNeed: 10 }); await c.returnSurplus(db, "v2", n.deliveryId); await clean();
assert.equal((await c.get(db, "Inventory", lot.inventoryId)).availableQty, 40);
// 20 claims of 10 at once on 40 units
const D = await mk(200, "LOW", "D");
const out = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => claim("p" + i, D, 10, "p" + i)));
const won = out.filter(o => o.status === "fulfilled").length;
const end = await c.get(db, "Inventory", lot.inventoryId);
assert.ok(won <= 4 && end.availableQty === 40 - 10 * won && end.availableQty >= 0); await clean();
console.log(`ALL TESTS PASSED (parallel: ${won} of 20 claims succeeded)`);
