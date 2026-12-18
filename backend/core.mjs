import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { GetCommand, PutCommand, ScanCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { buildAllocationComparison } from "./allocator.mjs";

const EPHEMERAL_DEV_SECRET = randomBytes(32).toString("hex");
const MAX_VERIFICATION_ATTEMPTS = 5;
const CODE_TTL_MS = Number(process.env.CODE_TTL_MS || 7 * 24 * 60 * 60 * 1000);

function getCodeSecret() {
  if (process.env.CODE_SECRET && process.env.CODE_SECRET.trim()) {
    return process.env.CODE_SECRET;
  }
  if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
    throw new Err(500, "MISSING_CODE_SECRET");
  }
  return EPHEMERAL_DEV_SECRET;
}

export const T = {
  inv: process.env.INV || "Inventory",
  req: process.env.REQ || "Requests",
  del: process.env.DEL || "Deliveries",
  risk: process.env.RISK || "RiskSnapshots",
  vol: process.env.VOL || "Volunteers",
  sim: process.env.SIM || "Simulations",
  audit: process.env.AUDIT || "DeliveryAudit",
};
export class Err extends Error { constructor(status, code, extra = {}) { super(code); Object.assign(this, { status, code, extra }); } }
const sha = s => createHash("sha256").update(s).digest("hex").slice(0, 24);
const posInt = n => { if (!Number.isInteger(n) || n <= 0) throw new Err(400, "BAD_QTY"); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = {
  [T.inv]: "inventoryId",
  [T.req]: "requestId",
  [T.del]: "deliveryId",
  [T.risk]: "shelterId",
  [T.vol]: "volunteerId",
  [T.sim]: "simulationId",
  [T.audit]: "auditId",
};
const ITEM_TYPES = new Set(["BLANKET", "JACKET", "SWEATER", "OTHER"]);
const URG_LEVELS = new Set(["CRITICAL", "HIGH", "NORMAL", "LOW"]);

function parseLocation(loc, latitude, longitude) {
  let source = loc;
  if ((source === undefined || source === null) && (latitude !== undefined || longitude !== undefined)) {
    source = { lat: latitude, lng: longitude };
  }
  if (source === undefined || source === null) return undefined;
  if (typeof source !== "object" || Array.isArray(source)) throw new Err(400, "BAD_COORDINATES");
  const lat = Number(source.lat ?? source.latitude), lng = Number(source.lng ?? source.lon ?? source.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Err(400, "BAD_COORDINATES");
  }
  const clean = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  if (typeof source.label === "string" && source.label.trim()) clean.label = source.label.trim().slice(0, 120);
  return clean;
}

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

export async function createLot(db, user, { itemType, qty, location, latitude, longitude }) {
  posInt(qty);
  if (!ITEM_TYPES.has(itemType)) throw new Err(400, "BAD_ITEM_TYPE");
  const loc = parseLocation(location, latitude, longitude);
  const x = {
    inventoryId: "inv_" + crypto.randomUUID(), centreId: user, itemType,
    totalQty: qty, availableQty: qty, reservedQty: 0, deliveredQty: 0,
    ...(loc ? { location: loc, latitude: loc.lat, longitude: loc.lng } : {}),
    createdAt: new Date().toISOString()
  };
  await db.send(new PutCommand({ TableName: T.inv, Item: x })); return x;
}
export async function createRequest(
  db,
  user,
  {
    itemType,
    qty,
    urgency = "NORMAL",
    name = "",
    location,
    latitude,
    longitude,
    peopleCount,
    peopleAffected,
    vulnerablePeopleCount,
    lastDeliveryAt,
    reportedAt,
    currentStockQty,
  }
) {
  posInt(qty);
  if (!ITEM_TYPES.has(itemType)) throw new Err(400, "BAD_ITEM_TYPE");
  if (!URG_LEVELS.has(urgency)) throw new Err(400, "BAD_URGENCY");
  const loc = parseLocation(location, latitude, longitude);
  const extras = {};
  if (loc) {
    extras.location = loc;
    extras.latitude = loc.lat;
    extras.longitude = loc.lng;
  }
  const effectivePeople = peopleAffected ?? peopleCount;
  if (effectivePeople !== undefined && effectivePeople !== null && effectivePeople !== "") {
    if (!Number.isInteger(effectivePeople) || effectivePeople <= 0) throw new Err(400, "BAD_PEOPLE_COUNT");
    extras.peopleAffected = effectivePeople;
    extras.peopleCount = effectivePeople;
  }
  if (vulnerablePeopleCount !== undefined && vulnerablePeopleCount !== null && vulnerablePeopleCount !== "") {
    if (!Number.isInteger(vulnerablePeopleCount) || vulnerablePeopleCount < 0) {
      throw new Err(400, "BAD_VULNERABLE_COUNT");
    }
    if (extras.peopleAffected !== undefined && vulnerablePeopleCount > extras.peopleAffected) {
      throw new Err(400, "BAD_VULNERABLE_COUNT");
    }
    extras.vulnerablePeopleCount = vulnerablePeopleCount;
  }
  if (lastDeliveryAt !== undefined && lastDeliveryAt !== null && lastDeliveryAt !== "") {
    if (typeof lastDeliveryAt !== "string" || !Number.isFinite(Date.parse(lastDeliveryAt))) {
      throw new Err(400, "BAD_TIMESTAMP");
    }
    extras.lastDeliveryAt = new Date(lastDeliveryAt).toISOString();
  }
  const nowIso = new Date().toISOString();
  if (reportedAt !== undefined && reportedAt !== null && reportedAt !== "") {
    if (typeof reportedAt !== "string" || !Number.isFinite(Date.parse(reportedAt))) {
      throw new Err(400, "BAD_TIMESTAMP");
    }
    extras.reportedAt = new Date(reportedAt).toISOString();
  }
  if (currentStockQty !== undefined && currentStockQty !== null && currentStockQty !== "") {
    if (!Number.isInteger(currentStockQty) || currentStockQty < 0) throw new Err(400, "BAD_QTY");
    extras.currentStockQty = currentStockQty;
  }
  const x = {
    requestId: "req_" + crypto.randomUUID(), shelterId: user, name, itemType, urgency,
    requestedQty: qty, openQty: qty, reservedQty: 0, fulfilledQty: 0, surplusQty: 0, ver: 0,
    ...extras,
    createdAt: nowIso
  };
  await db.send(new PutCommand({ TableName: T.req, Item: x })); return x;
}
export async function updateRequestLocation(db, user, requestId, { location, latitude, longitude, isCoordinator = false }) {
  const loc = parseLocation(location, latitude, longitude);
  if (!loc) throw new Err(400, "BAD_COORDINATES");
  const r = await must(db, T.req, requestId);
  if (!isCoordinator && r.shelterId !== user) throw new Err(403, "NOT_YOURS");
  await tx(db, [upd(T.req, requestId, { set: { location: loc, latitude: loc.lat, longitude: loc.lng }, add: { ver: 1 }, cond: { ver: r.ver } })]);
  return get(db, T.req, requestId);
}
export async function allocationPlan(db, inventoryId, opts = {}) {
  const lot = await must(db, T.inv, inventoryId);
  const [requests, snapshots, deliveries] = await Promise.all([
    all(db, T.req),
    all(db, T.risk).catch(() => []),
    all(db, T.del).catch(() => []),
  ]);
  return buildAllocationComparison(lot, requests, { snapshots, deliveries, ...opts });
}
export async function matches(db, inventoryId, opts = {}) {
  const plan = await allocationPlan(db, inventoryId, opts);
  return plan.matches;
}

function buildAuditEntry(delivery, { eventType, actorId, status, details = {} }) {
  return {
    auditId: `aud_${crypto.randomUUID()}`,
    deliveryId: delivery.deliveryId,
    volunteerId: delivery.volunteerId,
    shelterId: delivery.shelterId || null,
    requestId: delivery.requestId,
    inventoryId: delivery.inventoryId,
    eventType,
    actorId,
    qty: delivery.qty,
    status,
    timestamp: new Date().toISOString(),
    ...details,
  };
}

async function appendAuditRecord(db, entry) {
  if (!process.env.AUDIT && !db.__hasAuditTable) return;
  try {
    await db.send(
      new PutCommand({
        TableName: T.audit,
        Item: entry,
        ConditionExpression: "attribute_not_exists(auditId)",
      })
    );
  } catch (err) {
    if (err?.name !== "ResourceNotFoundException") {
      console.error("AUDIT_WRITE_FAILED", entry.eventType, err?.name);
    }
  }
}

export async function claim(db, user, { inventoryId, requestId, qty, key }) {
  posInt(qty); if (!key) throw new Err(400, "MISSING_KEY");
  const deliveryId = "del_" + sha(`${user}:${key}`), bodyHash = sha(JSON.stringify([inventoryId, requestId, qty]));
  const replay = async () => { const d = await get(db, T.del, deliveryId);
    if (d && d.bodyHash !== bodyHash) throw new Err(409, "KEY_REUSED"); return d; };
  const before = await replay(); if (before) return before;
  const lot = await must(db, T.inv, inventoryId), r = await must(db, T.req, requestId);
  if (lot.itemType !== r.itemType) throw new Err(400, "ITEM_MISMATCH");
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
  const d = {
    deliveryId,
    bodyHash,
    inventoryId,
    requestId,
    shelterId: r.shelterId,
    shelterName: r.name || "",
    centreId: lot.centreId,
    itemType: lot.itemType,
    volunteerId: user,
    qty,
    surplusQty: 0,
    stage: "CLAIMED",
    verificationStatus: "PENDING",
    handoverSalt: randomBytes(16).toString("hex"),
    handoverExpiresAt: expiresAt,
    ver: 0,
    attempts: 0,
    ...(lot.location ? { pickupLocation: lot.location } : {}),
    ...(r.location ? { destinationLocation: r.location } : {}),
    createdAt: nowIso,
  };
  const claimAudit = buildAuditEntry(d, { eventType: "CLAIMED", actorId: user, status: "CLAIMED" });
  d.auditTrail = [claimAudit];
  try {
    await tx(db, [
      upd(T.inv, inventoryId, { add: { availableQty: -qty, reservedQty: qty }, min: { availableQty: qty } }),
      upd(T.req, requestId, { add: { openQty: -qty, reservedQty: qty, ver: 1 }, min: { openQty: qty } }),
      put(T.del, d)]);
    await appendAuditRecord(db, claimAudit);
    return d;
  } catch (e) {
    const done = await replay(); if (done) return done;
    if (e.code !== "CHANGED") throw e;
    const a = await get(db, T.inv, inventoryId), b = await get(db, T.req, requestId);  // read BOTH
    throw new Err(409, "CHANGED", { maxClaimableNow: Math.min(a.availableQty, b.openQty) });
  }
}

async function mine(db, user, id) { const d = await must(db, T.del, id); if (d.volunteerId !== user) throw new Err(403, "NOT_YOURS"); return d; }

/**
 * Generates the 6-digit HMAC handover code.
 * Supports both delivery objects (bound to per-delivery handoverSalt) and legacy ID-only calls.
 */
export const codeFor = (deliveryOrId) => {
  const isObj = deliveryOrId && typeof deliveryOrId === "object";
  const id = isObj ? deliveryOrId.deliveryId : String(deliveryOrId || "");
  const material = isObj && deliveryOrId.handoverSalt
    ? `${id}:${deliveryOrId.handoverSalt}:${deliveryOrId.requestId || ""}`
    : id;
  return String(
    parseInt(createHmac("sha256", getCodeSecret()).update(material).digest("hex").slice(0, 8), 16) % 1e6
  ).padStart(6, "0");
};

export function safeTimingCompareCode(submitted, expected) {
  if (typeof submitted !== "string" || typeof expected !== "string") return false;
  const cleanSubmitted = submitted.trim();
  if (!/^\d{6}$/.test(cleanSubmitted) || !/^\d{6}$/.test(expected)) return false;
  const a = Buffer.from(cleanSubmitted, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseSubmittedHandover({ code, qrPayload } = {}) {
  if (typeof qrPayload === "string" && qrPayload.trim()) {
    const raw = qrPayload.trim();
    if (raw.startsWith("winteraid://")) {
      try {
        const u = new URL(raw);
        return {
          code: u.searchParams.get("code") || "",
          qrDeliveryId: u.searchParams.get("deliveryId") || "",
          verificationMethod: "HMAC_QR",
        };
      } catch {
        throw new Err(400, "BAD_QR_PAYLOAD");
      }
    }
    if (raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw);
        return {
          code: String(parsed.code || ""),
          qrDeliveryId: String(parsed.deliveryId || ""),
          verificationMethod: "HMAC_QR",
        };
      } catch {
        throw new Err(400, "BAD_QR_PAYLOAD");
      }
    }
  }
  return {
    code: typeof code === "string" ? code.trim() : "",
    qrDeliveryId: null,
    verificationMethod: "HMAC_CODE",
  };
}

export function buildDigitalReceipt(d) {
  if (!d || d.stage !== "DELIVERED") return null;
  const verifiedAt = d.verifiedAt || d.deliveredAt || d.createdAt;
  const receiptCore = {
    deliveryId: d.deliveryId,
    requestId: d.requestId,
    inventoryId: d.inventoryId,
    shelterId: d.shelterId || null,
    shelterName: d.shelterName || "Relief Shelter",
    centreId: d.centreId || null,
    pickupLabel: d.pickupLocation?.label || null,
    itemType: d.itemType || "WINTER_ITEM",
    deliveredQty: d.qty,
    volunteerId: d.volunteerId,
    pickedUpAt: d.pickedUpAt || null,
    verificationTimestamp: verifiedAt,
    verifiedBy: d.verifiedBy || d.volunteerId,
    verificationMethod: d.verificationMethod || "HMAC_CODE",
    finalStatus: d.stage,
  };
  const receiptSignature = createHmac("sha256", getCodeSecret())
    .update(JSON.stringify(receiptCore))
    .digest("hex")
    .slice(0, 16);
  return { ...receiptCore, receiptSignature };
}

export async function refreshHandoverCode(db, user, id, { isCoordinator = false } = {}) {
  const d = await must(db, T.del, id);
  if (["DELIVERED", "CANCELLED"].includes(d.stage)) throw new Err(409, "ALREADY_CLOSED");
  if (!isCoordinator) {
    const r = await must(db, T.req, d.requestId);
    if (r.shelterId !== user) throw new Err(403, "FORBIDDEN");
  }
  const nextSalt = randomBytes(16).toString("hex");
  const nextExpiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
  const auditEntry = buildAuditEntry(d, {
    eventType: "CODE_REFRESHED",
    actorId: user,
    status: d.stage,
  });
  const nextTrail = [...(Array.isArray(d.auditTrail) ? d.auditTrail : []), auditEntry];
  await tx(db, [
    upd(T.del, id, {
      set: {
        handoverSalt: nextSalt,
        handoverExpiresAt: nextExpiresAt,
        attempts: 0,
        verificationStatus: "PENDING",
        auditTrail: nextTrail,
      },
      add: { ver: 1 },
      cond: { ver: d.ver },
    }),
  ]);
  await appendAuditRecord(db, auditEntry);
  return get(db, T.del, id);
}

const NEXT = { CLAIMED: "PICKED_UP", PICKED_UP: "IN_TRANSIT", IN_TRANSIT: "DELIVERED" };
export async function advance(db, user, id, { stage, code, qrPayload } = {}) {
  const d = await mine(db, user, id);
  if (d.stage === "DELIVERED") throw new Err(409, "ALREADY_DELIVERED");
  if (NEXT[d.stage] !== stage) throw new Err(409, "BAD_STAGE");

  const nowIso = new Date().toISOString();
  const prevTrail = Array.isArray(d.auditTrail) ? d.auditTrail : [];

  if (stage !== "DELIVERED") {
    const stageEntry = buildAuditEntry(d, { eventType: stage, actorId: user, status: stage });
    const stageTimestamps =
      stage === "PICKED_UP" ? { pickedUpAt: nowIso } : stage === "IN_TRANSIT" ? { inTransitAt: nowIso } : {};
    await tx(db, [
      upd(T.del, id, {
        set: { stage, ...stageTimestamps, auditTrail: [...prevTrail, stageEntry] },
        add: { ver: 1 },
        cond: { ver: d.ver },
      }),
    ]);
    await appendAuditRecord(db, stageEntry);
    return get(db, T.del, id);
  }

  if (d.surplusQty > 0) throw new Err(409, "RESOLVE_SURPLUS_FIRST");

  // Mandatory HMAC handover verification for DELIVERED status
  if (process.env.REQUIRE_CODE === "false") {
    throw new Err(500, "INSECURE_VERIFICATION_CONFIG");
  }
  if ((d.attempts || 0) >= MAX_VERIFICATION_ATTEMPTS) {
    throw new Err(423, "LOCKED", { maxAttempts: MAX_VERIFICATION_ATTEMPTS });
  }
  if (!d.handoverExpiresAt || !Number.isFinite(Date.parse(d.handoverExpiresAt))) {
    throw new Err(409, "MISSING_VERIFICATION_STATE");
  }
  if (Date.now() > Date.parse(d.handoverExpiresAt)) {
    throw new Err(410, "CODE_EXPIRED");
  }

  const parsed = parseSubmittedHandover({ code, qrPayload });
  if (parsed.qrDeliveryId && parsed.qrDeliveryId !== id) {
    throw new Err(400, "QR_DELIVERY_MISMATCH");
  }
  if (!parsed.code) {
    throw new Err(400, "CODE_REQUIRED");
  }

  const expectedCode = codeFor(d);
  if (!safeTimingCompareCode(parsed.code, expectedCode)) {
    const nextAttempts = (d.attempts || 0) + 1;
    const failEntry = buildAuditEntry(d, {
      eventType: "FAILED_VERIFICATION",
      actorId: user,
      status: d.stage,
      details: { attempt: nextAttempts },
    });
    await tx(db, [
      upd(T.del, id, {
        add: { attempts: 1, ver: 1 },
        set: {
          verificationStatus: nextAttempts >= MAX_VERIFICATION_ATTEMPTS ? "LOCKED" : "PENDING",
          auditTrail: [...prevTrail, failEntry],
        },
        cond: { ver: d.ver },
      }),
    ]);
    await appendAuditRecord(db, failEntry);
    throw new Err(400, "WRONG_CODE", {
      attemptsRemaining: Math.max(0, MAX_VERIFICATION_ATTEMPTS - nextAttempts),
    });
  }

  const r = await must(db, T.req, d.requestId);
  const deliveredEntry = buildAuditEntry(
    { ...d, shelterId: d.shelterId || r.shelterId },
    {
      eventType: "DELIVERED",
      actorId: user,
      status: "DELIVERED",
      details: {
        verifiedBy: user,
        verificationMethod: parsed.verificationMethod,
        pickedUpAt: d.pickedUpAt || null,
        verifiedAt: nowIso,
      },
    }
  );

  await tx(db, [
    upd(T.del, id, {
      set: {
        stage: "DELIVERED",
        shelterId: d.shelterId || r.shelterId,
        shelterName: d.shelterName || r.name || "",
        deliveredAt: nowIso,
        verifiedAt: nowIso,
        verifiedBy: user,
        verificationMethod: parsed.verificationMethod,
        verificationStatus: "VERIFIED",
        auditTrail: [...prevTrail, deliveredEntry],
      },
      add: { ver: 1 },
      cond: { ver: d.ver },
    }),
    upd(T.inv, d.inventoryId, { add: { reservedQty: -d.qty, deliveredQty: d.qty } }),
    upd(T.req, d.requestId, { set: { lastDeliveryAt: nowIso }, add: { reservedQty: -d.qty, fulfilledQty: d.qty, ver: 1 } }),
  ]);
  await appendAuditRecord(db, deliveredEntry);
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
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
  const n = {
    ...d,
    deliveryId: newId,
    bodyHash,
    requestId: toRequestId,
    shelterId: to.shelterId,
    shelterName: to.name || "",
    qty,
    surplusQty: 0,
    ver: 0,
    attempts: 0,
    verificationStatus: "PENDING",
    handoverSalt: randomBytes(16).toString("hex"),
    handoverExpiresAt: expiresAt,
    pickedUpAt: d.pickedUpAt || null,
    inTransitAt: d.inTransitAt || null,
    ...(to.location ? { destinationLocation: to.location } : {}),
    createdAt: nowIso,
  };
  const rerouteAudit = buildAuditEntry(n, {
    eventType: "REROUTED",
    actorId: user,
    status: n.stage,
    details: { fromDeliveryId: d.deliveryId, fromRequestId: d.requestId },
  });
  n.auditTrail = [rerouteAudit];
  await tx(db, [release(d, qty), shrink(d.requestId, qty),
    upd(T.req, toRequestId, { add: { openQty: -qty, reservedQty: qty, ver: 1 }, min: { openQty: qty } }), put(T.del, n)]);
  await appendAuditRecord(db, rerouteAudit);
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
export async function getVolunteerProfile(db, volunteerId) {
  const item = await get(db, T.vol, volunteerId);
  if (!item) {
    return { volunteerId, available: false, shareLocation: false, capacity: 50, location: null, updatedAt: null };
  }
  return {
    ...item,
    location: item.shareLocation === true ? item.location ?? null : null,
  };
}

export async function upsertVolunteerProfile(db, volunteerId, { available, capacity, shareLocation, location, latitude, longitude, displayName }) {
  const existing = await get(db, T.vol, volunteerId);
  const nextAvailable = available !== undefined ? Boolean(available) : (existing?.available ?? false);
  const nextShare = shareLocation !== undefined ? Boolean(shareLocation) : (existing?.shareLocation ?? false);
  let nextCapacity = existing?.capacity ?? 50;
  if (capacity !== undefined && capacity !== null && capacity !== "") {
    if (!Number.isInteger(capacity) || capacity <= 0) throw new Err(400, "BAD_QTY");
    nextCapacity = capacity;
  }

  let nextLoc;
  if (nextShare) {
    const provided = parseLocation(location, latitude, longitude);
    nextLoc = provided ?? existing?.location;
  }

  const record = {
    volunteerId,
    available: nextAvailable,
    shareLocation: nextShare,
    capacity: nextCapacity,
    ...(typeof displayName === "string" && displayName.trim() ? { displayName: displayName.trim().slice(0, 80) } : existing?.displayName ? { displayName: existing.displayName } : {}),
    ...(nextShare && nextLoc ? { location: nextLoc, latitude: nextLoc.lat, longitude: nextLoc.lng } : {}),
    updatedAt: new Date().toISOString(),
  };
  await db.send(new PutCommand({ TableName: T.vol, Item: record }));
  return { ...record, location: record.shareLocation ? record.location ?? null : null };
}

export async function rerouteOptions(db, user, id) {
  const URG_SORT = { CRITICAL: 1, HIGH: 0.75, NORMAL: 0.5, LOW: 0.25 };
  const d = await mine(db, user, id), lot = await must(db, T.inv, d.inventoryId);
  return (await all(db, T.req)).filter(r => r.requestId !== d.requestId && r.itemType === lot.itemType && r.openQty > 0)
    .sort((a, b) => URG_SORT[b.urgency] - URG_SORT[a.urgency] || a.createdAt.localeCompare(b.createdAt));
}
