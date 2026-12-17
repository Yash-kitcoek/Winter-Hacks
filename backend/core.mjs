import { createHash, createHmac } from "node:crypto";
import { GetCommand, PutCommand, ScanCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";

export const T = { inv: process.env.INV || "Inventory", req: process.env.REQ || "Requests", del: process.env.DEL || "Deliveries" };
export class Err extends Error { constructor(status, code, extra = {}) { super(code); Object.assign(this, { status, code, extra }); } }
const sha = s => createHash("sha256").update(s).digest("hex").slice(0, 24);
const posInt = n => { if (!Number.isInteger(n) || n <= 0) throw new Err(400, "BAD_QTY"); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = { [T.inv]: "inventoryId", [T.req]: "requestId", [T.del]: "deliveryId" };

export async function get(db, table, id) {
  if (!id) throw new Err(400, "MISSING_ID");
  const { Item } = await db.send(new GetCommand({ TableName: table, Key: { [KEY[table]]: id }, ConsistentRead: true }));
  return Item;
}
async function must(db, table, id) { const x = await get(db, table, id); if (!x) throw new Err(404, "NOT_FOUND"); return x; }
export async function all(db, table) {
  let items = [], k;
  do { const r = await db.send(new ScanCommand({ TableName: table, ExclusiveStartKey: k, ConsistentRead: true }));
    items = items.concat(r.Items); k = r.LastEvaluatedKey; } while (k);
  return items;
}
// add: numeric deltas, set: new values, cond: equality checks, min: field >= value
function upd(table, id, { add = {}, set = {}, cond = {}, min = {} }) {
  const n = {}, v = {}, s = [], c = []; let i = 0;
  const ref = (f, val) => { const k = i++; n["#f" + k] = f; if (val !== undefined) v[":v" + k] = val; return ["#f" + k, ":v" + k]; };
  for (const [f, d] of Object.entries(add)) { const [a, b] = ref(f, d); s.push(`${a} = ${a} + ${b}`); }
  for (const [f, x] of Object.entries(set)) { const [a, b] = ref(f, x); s.push(`${a} = ${b}`); }
  for (const [f, x] of Object.entries(cond)) { const [a, b] = ref(f, x); c.push(`${a} = ${b}`); }
  for (const [f, x] of Object.entries(min)) { const [a, b] = ref(f, x); c.push(`${a} >= ${b}`); }
  return { Update: { TableName: table, Key: { [KEY[table]]: id }, UpdateExpression: "SET " + s.join(", "),
    ...(c.length && { ConditionExpression: c.join(" AND ") }), ExpressionAttributeNames: n, ExpressionAttributeValues: v } };
}
const put = (table, Item) => ({ Put: { TableName: table, Item, ConditionExpression: "attribute_not_exists(#k)", ExpressionAttributeNames: { "#k": KEY[table] } } });

// Retry only transient conflicts. A failed condition means the data really changed.
async function tx(db, items) {
  for (let a = 0; a < 4; a++) {
    try { return await db.send(new TransactWriteCommand({ TransactItems: items })); }
    catch (e) {
      if (e.name !== "TransactionCanceledException" && e.name !== "TransactionConflictException") throw e;
      const codes = (e.CancellationReasons || []).map(r => r.Code);
      if (codes.includes("ConditionalCheckFailed")) throw new Err(409, "CHANGED");
      if (e.name === "TransactionCanceledException" && !codes.includes("TransactionConflict")) throw e;
      await sleep(Math.random() * 100 * 2 ** a);
    }
  }
  throw new Err(409, "BUSY");
}

export async function createLot(db, user, { itemType, qty }) {
  posInt(qty);
  const x = { inventoryId: "inv_" + crypto.randomUUID(), centreId: user, itemType, totalQty: qty, availableQty: qty, reservedQty: 0, deliveredQty: 0, createdAt: new Date().toISOString() };
  await db.send(new PutCommand({ TableName: T.inv, Item: x })); return x;
}
export async function createRequest(db, user, { itemType, qty, urgency = "NORMAL", name = "" }) {
  posInt(qty);
  const x = { requestId: "req_" + crypto.randomUUID(), shelterId: user, name, itemType, urgency, requestedQty: qty, openQty: qty, reservedQty: 0, fulfilledQty: 0, surplusQty: 0, ver: 0, createdAt: new Date().toISOString() };
  await db.send(new PutCommand({ TableName: T.req, Item: x })); return x;
}
const URG = { CRITICAL: 1, HIGH: .75, NORMAL: .5, LOW: .25 };
export async function matches(db, inventoryId) {
  const lot = await must(db, T.inv, inventoryId);
  return (await all(db, T.req)).filter(r => r.itemType === lot.itemType && r.openQty > 0 && lot.availableQty > 0).map(r => {
    const fit = Math.min(1, lot.availableQty / r.openQty), days = (Date.now() - Date.parse(r.createdAt)) / 864e5;
    const score = Math.round(40 * (URG[r.urgency] ?? .5) + 25 * fit + 15 * Math.min(1, days / 7));
    return { ...r, score, reasons: [`${r.urgency} need`, `${Math.min(lot.availableQty, r.openQty)} of ${r.openQty} units`, `open ${Math.floor(days)} day(s)`] };
  }).sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt));
}

export async function claim(db, user, { inventoryId, requestId, qty, key }) {
  posInt(qty); if (!key) throw new Err(400, "MISSING_KEY");
  const deliveryId = "del_" + sha(`${user}:${key}`), bodyHash = sha(JSON.stringify([inventoryId, requestId, qty]));
  const replay = async () => { const d = await get(db, T.del, deliveryId);
    if (d && d.bodyHash !== bodyHash) throw new Err(409, "KEY_REUSED"); return d; };
  const before = await replay(); if (before) return before;
  const lot = await must(db, T.inv, inventoryId), r = await must(db, T.req, requestId);
  if (lot.itemType !== r.itemType) throw new Err(400, "ITEM_MISMATCH");
  const d = { deliveryId, bodyHash, inventoryId, requestId, volunteerId: user, qty, surplusQty: 0, stage: "CLAIMED", ver: 0, attempts: 0, createdAt: new Date().toISOString() };
  try {
    await tx(db, [
      upd(T.inv, inventoryId, { add: { availableQty: -qty, reservedQty: qty }, min: { availableQty: qty } }),
      upd(T.req, requestId, { add: { openQty: -qty, reservedQty: qty, ver: 1 }, min: { openQty: qty } }),
      put(T.del, d)]);
    return d;
  } catch (e) {
    const done = await replay(); if (done) return done;
    if (e.code !== "CHANGED") throw e;
    const a = await get(db, T.inv, inventoryId), b = await get(db, T.req, requestId);  // read BOTH
    throw new Err(409, "CHANGED", { maxClaimableNow: Math.min(a.availableQty, b.openQty) });
  }
}

async function mine(db, user, id) { const d = await must(db, T.del, id); if (d.volunteerId !== user) throw new Err(403, "NOT_YOURS"); return d; }
export const codeFor = id => String(parseInt(createHmac("sha256", process.env.CODE_SECRET || "dev-only").update(id).digest("hex").slice(0, 8), 16) % 1e6).padStart(6, "0");

const NEXT = { CLAIMED: "PICKED_UP", PICKED_UP: "IN_TRANSIT", IN_TRANSIT: "DELIVERED" };
export async function advance(db, user, id, { stage, code }) {
  const d = await mine(db, user, id);
  if (NEXT[d.stage] !== stage) throw new Err(409, "BAD_STAGE");
  const move = upd(T.del, id, { set: { stage }, add: { ver: 1 }, cond: { ver: d.ver } });
  if (stage !== "DELIVERED") { await tx(db, [move]); return get(db, T.del, id); }
  if (d.surplusQty > 0) throw new Err(409, "RESOLVE_SURPLUS_FIRST");
  if (process.env.REQUIRE_CODE === "true") {
    if (d.attempts >= 5) throw new Err(423, "LOCKED");
    if (code !== codeFor(id)) { await tx(db, [upd(T.del, id, { add: { attempts: 1, ver: 1 }, cond: { ver: d.ver } })]); throw new Err(400, "WRONG_CODE"); }
  }
  await tx(db, [move,
    upd(T.inv, d.inventoryId, { add: { reservedQty: -d.qty, deliveredQty: d.qty } }),
    upd(T.req, d.requestId, { add: { reservedQty: -d.qty, fulfilledQty: d.qty, ver: 1 } })]);
  return get(db, T.del, id);
}

// Shelter sets the TOTAL it now wants (including what already arrived).
export async function changeNeed(db, user, requestId, { newNeed }) {
  if (!Number.isInteger(newNeed) || newNeed < 0) throw new Err(400, "BAD_QTY");
  const r = await must(db, T.req, requestId);
  if (r.shelterId !== user) throw new Err(403, "NOT_YOURS");
  if (newNeed < r.fulfilledQty) throw new Err(409, "ALREADY_DELIVERED_MORE");
  let diff = newNeed - (r.requestedQty - r.surplusQty);
  if (diff === 0) return r;
  const active = (await all(db, T.del)).filter(d => d.requestId === requestId && !["DELIVERED", "CANCELLED"].includes(d.stage))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const reqAdd = { requestedQty: 0, openQty: 0, reservedQty: 0, surplusQty: 0, ver: 1 }, lots = {}, writes = [];
  if (diff > 0) {                                  // need went up: take surplus back first
    for (const d of active) { const x = Math.min(diff, d.surplusQty); if (!x) continue; diff -= x; reqAdd.surplusQty -= x;
      writes.push(upd(T.del, d.deliveryId, { add: { surplusQty: -x, ver: 1 }, cond: { ver: d.ver } })); }
    reqAdd.requestedQty += diff; reqAdd.openQty += diff;
  } else {
    let cut = -diff; const open = Math.min(cut, r.openQty); cut -= open; reqAdd.requestedQty -= open; reqAdd.openQty -= open;
    for (const d of active) {
      const x = Math.min(cut, d.qty - d.surplusQty); if (!x) continue; cut -= x;
      if (d.stage === "CLAIMED") {                 // not picked up: stock goes back
        writes.push(upd(T.del, d.deliveryId, { add: { qty: -x, ver: 1 }, set: { stage: d.qty === x ? "CANCELLED" : "CLAIMED" }, cond: { ver: d.ver } }));
        lots[d.inventoryId] = (lots[d.inventoryId] || 0) + x; reqAdd.requestedQty -= x; reqAdd.reservedQty -= x;
      } else {                                     // on the road: mark as surplus
        writes.push(upd(T.del, d.deliveryId, { add: { surplusQty: x, ver: 1 }, cond: { ver: d.ver } })); reqAdd.surplusQty += x;
      }
    }
    if (cut > 0) throw new Err(409, "CHANGED");
  }
  for (const [id, x] of Object.entries(lots)) writes.push(upd(T.inv, id, { add: { availableQty: x, reservedQty: -x } }));
  await tx(db, [upd(T.req, requestId, { add: reqAdd, cond: { ver: r.ver } }), ...writes]);
  return get(db, T.req, requestId);
}

const release = (d, qty) => upd(T.del, d.deliveryId, { add: { qty: -qty, surplusQty: -qty, ver: 1 }, set: { stage: d.qty === qty ? "CANCELLED" : d.stage }, cond: { ver: d.ver } });
const shrink = (requestId, qty) => upd(T.req, requestId, { add: { requestedQty: -qty, reservedQty: -qty, surplusQty: -qty, ver: 1 }, min: { surplusQty: qty } });

export async function reroute(db, user, id, { toRequestId, qty, key }) {
  posInt(qty); if (!key) throw new Err(400, "MISSING_KEY");
  const newId = "del_" + sha(`${user}:${key}`), bodyHash = sha(JSON.stringify([id, toRequestId, qty]));
  const done = await get(db, T.del, newId);
  if (done) { if (done.bodyHash !== bodyHash) throw new Err(409, "KEY_REUSED"); return done; }
  const d = await mine(db, user, id), to = await must(db, T.req, toRequestId), lot = await must(db, T.inv, d.inventoryId);
  if (qty > d.surplusQty || to.requestId === d.requestId || to.itemType !== lot.itemType) throw new Err(409, "BAD_REROUTE");
  const n = { ...d, deliveryId: newId, bodyHash, requestId: toRequestId, qty, surplusQty: 0, ver: 0, attempts: 0, createdAt: new Date().toISOString() };
  await tx(db, [release(d, qty), shrink(d.requestId, qty),
    upd(T.req, toRequestId, { add: { openQty: -qty, reservedQty: qty, ver: 1 }, min: { openQty: qty } }), put(T.del, n)]);
  return n;
}
export async function returnSurplus(db, user, id) {
  const d = await mine(db, user, id), q = d.surplusQty;
  if (!q) throw new Err(409, "NO_SURPLUS");
  await tx(db, [release(d, q), shrink(d.requestId, q), upd(T.inv, d.inventoryId, { add: { reservedQty: -q, availableQty: q } })]);
  return get(db, T.del, id);
}

export async function reconcile(db) {
  const [inv, req, del] = await Promise.all([all(db, T.inv), all(db, T.req), all(db, T.del)]);
  const sum = (f, k = "qty") => del.filter(f).reduce((a, d) => a + d[k], 0), live = d => !["DELIVERED", "CANCELLED"].includes(d.stage), bad = [];
  for (const l of inv) { const f = d => d.inventoryId === l.inventoryId;
    if (l.availableQty < 0 || l.totalQty !== l.availableQty + l.reservedQty + l.deliveredQty || l.reservedQty !== sum(d => f(d) && live(d)) || l.deliveredQty !== sum(d => f(d) && d.stage === "DELIVERED")) bad.push(l.inventoryId); }
  for (const r of req) { const f = d => d.requestId === r.requestId;
    if (r.openQty < 0 || r.requestedQty !== r.openQty + r.reservedQty + r.fulfilledQty || r.reservedQty !== sum(d => f(d) && live(d)) || r.fulfilledQty !== sum(d => f(d) && d.stage === "DELIVERED") || r.surplusQty !== sum(d => f(d) && live(d), "surplusQty")) bad.push(r.requestId); }
  return { checked: inv.length + req.length, mismatches: bad };
}

// Where can surplus go? Does not depend on the lot having free stock.
export async function rerouteOptions(db, user, id) {
  const d = await mine(db, user, id), lot = await must(db, T.inv, d.inventoryId);
  return (await all(db, T.req)).filter(r => r.requestId !== d.requestId && r.itemType === lot.itemType && r.openQty > 0)
    .sort((a, b) => URG[b.urgency] - URG[a.urgency] || a.createdAt.localeCompare(b.createdAt));
}
