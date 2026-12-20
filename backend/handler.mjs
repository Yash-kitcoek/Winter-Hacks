import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import * as c from "./core.mjs";
import * as cw from "./coldwave.mjs";
import * as rt from "./routing.mjs";
import * as sim from "./simulator.mjs";

const defaultDb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const safe = ({ bodyHash, handoverSalt, ...d }) => d;
const buildQrPayload = (d, code) => `winteraid://handover?deliveryId=${encodeURIComponent(d.deliveryId)}&code=${code}`;

async function defaultPublishAlert(params) {
  if (!process.env.ALERT_TOPIC_ARN) return;
  const { SNSClient, PublishCommand } = await import("@aws-sdk/client-sns");
  const sns = new SNSClient({});
  await sns.send(new PublishCommand(params));
}

export function createHandler({ db = defaultDb, fetchImpl = globalThis.fetch, publishAlert = defaultPublishAlert } = {}) {
  return async function handler(event) {
    const reply = (statusCode, body) => ({ statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    // Phase 5: Lambda warmup invocation (keep container alive)
    if (event?.type === "WARMUP") {
      console.log("Warmup invocation - keeping container alive");
      return { statusCode: 200, body: "warm" };
    }

    // EventBridge Scheduler periodic ColdWave refresh invocation
    if (event?.type === "COLDWAVE_REFRESH" || event?.source === "aws.scheduler") {
      try {
        const result = await cw.refreshAllRisks(db, { fetchImpl, publishAlert });
        return { statusCode: 200, refreshedAt: result.refreshedAt, sheltersMonitored: result.sheltersMonitored, highRiskShelters: result.highRiskShelters, alertsSent: result.alertsSent };
      } catch (e) {
        console.error("COLDWAVE_REFRESH_FAILED", e);
        throw e;
      }
    }

    const route = event?.routeKey;   // never log the event: it holds the login token
    if (route === "GET /health") return reply(200, { status: "ok" });
    try {
      // API Gateway's JWT authorizer normally guarantees claims; still deny if they are missing.
      const claims = event?.requestContext?.authorizer?.jwt?.claims;
      const user = typeof claims?.sub === "string" && claims.sub ? claims.sub : null;
      if (!user) throw new c.Err(401, "UNAUTHORIZED");
      const groups = String(claims["cognito:groups"] || "").replace(/[\[\]"]/g, "").split(/[ ,]+/).filter(Boolean);
      const need = role => { if (!groups.includes(role)) throw new c.Err(403, "FORBIDDEN"); };
      const needAny = roles => { if (!roles.some(r => groups.includes(r))) throw new c.Err(403, "FORBIDDEN"); };
      const isCoord = groups.includes("COORDINATOR"), isCentre = groups.includes("DONATION_CENTRE");
      const isShelter = groups.includes("SHELTER"), isVol = groups.includes("VOLUNTEER");
      // One Cognito user = one organisation: centreId / shelterId hold the creator's sub.
      // Records without an owner match nobody but coordinators (default deny).
      const lotVisible = l => isCoord || isVol || (isCentre && l.centreId === user);
      const lotForReader = async lotId => {
        const lot = await c.get(db, c.T.inv, lotId);
        if (!lot || !lotVisible(lot)) throw new c.Err(404, "NOT_FOUND"); // 404, not 403: don't confirm other orgs' ids exist
        return lot;
      };
      let b = {};
      if (event.body) {
        try { b = JSON.parse(event.body); }
        catch { throw new c.Err(400, "BAD_JSON"); }
      }
      const id = event.pathParameters?.id;
      const shelterId = event.pathParameters?.shelterId;
      for (const v of [id, shelterId]) if (v !== undefined && !/^[A-Za-z0-9_.:-]{1,128}$/.test(v)) throw new c.Err(400, "BAD_ID");
      const qs = event.queryStringParameters || {};
      const riskOpts = { fetchImpl, forceRefresh: qs.refresh === "true", cachedOnly: qs.cachedOnly === "true" };
      const owns = async requestId => (await c.get(db, c.T.req, requestId))?.shelterId === user;
      const enrichDelivery = async (d, { includeCode = false } = {}) => {
        const base = safe(d);
        let shelterName = base.shelterName;
        let centreId = base.centreId;
        let itemType = base.itemType;
        if (!shelterName || !itemType || !centreId) {
          const [req, lot] = await Promise.all([
            !shelterName ? c.get(db, c.T.req, d.requestId).catch(() => null) : null,
            !itemType || !centreId ? c.get(db, c.T.inv, d.inventoryId).catch(() => null) : null,
          ]);
          if (!shelterName && req) shelterName = req.name || "";
          if (!centreId && lot) centreId = lot.centreId || "";
          if (!itemType && lot) itemType = lot.itemType || "OTHER";
        }
        const enriched = {
          ...base,
          shelterName: shelterName || "Relief Shelter",
          centreId: centreId || "",
          itemType: itemType || "OTHER",
          ...(d.stage === "DELIVERED" ? { receipt: c.buildDigitalReceipt({ ...d, shelterName, centreId, itemType }) } : {}),
        };
        if (includeCode && !["DELIVERED", "CANCELLED"].includes(d.stage)) {
          const code = c.codeFor(d);
          enriched.handoverCode = code;
          enriched.qrPayload = buildQrPayload(d, code);
        }
        return enriched;
      };
      const myDeliveries = async () => {
        const all = await c.all(db, c.T.del);
        if (groups.includes("VOLUNTEER")) return all.filter(d => d.volunteerId === user).map(safe);
        if (groups.includes("COORDINATOR")) {
          return Promise.all(all.map(d => enrichDelivery(d, { includeCode: true })));
        }
        need("SHELTER");
        const own = new Set((await c.all(db, c.T.req)).filter(r => r.shelterId === user).map(r => r.requestId));
        return Promise.all(all.filter(d => own.has(d.requestId)).map(d => enrichDelivery(d, { includeCode: true })));
      };
      switch (route) {
        case "GET /health": return reply(200, { status: "ok" });
        case "GET /inventory": {
          needAny(["COORDINATOR", "DONATION_CENTRE", "VOLUNTEER"]);
          // centres: own lots; volunteers: lots with stock to claim; coordinators: all
          const lots = await c.all(db, c.T.inv);
          return reply(200, lots.filter(l => isCoord || (isCentre && l.centreId === user) || (isVol && l.availableQty > 0)));
        }
        case "POST /inventory": need("DONATION_CENTRE"); return reply(201, await c.createLot(db, user, b));
        case "GET /inventory/{id}/matches": needAny(["COORDINATOR", "DONATION_CENTRE", "VOLUNTEER"]); await lotForReader(id); return reply(200, await c.matches(db, id));
        case "GET /inventory/{id}/allocation": needAny(["COORDINATOR", "DONATION_CENTRE", "VOLUNTEER"]); await lotForReader(id); return reply(200, await c.allocationPlan(db, id));
        case "GET /requests": {
          needAny(["COORDINATOR", "DONATION_CENTRE", "SHELTER"]);
          // shelters: own requests only; centres read open demand to plan donations; coordinators: all
          const reqs = await c.all(db, c.T.req);
          return reply(200, reqs.filter(r => isCoord || isCentre || (isShelter && r.shelterId === user)));
        }
        case "POST /requests": need("SHELTER"); return reply(201, await c.createRequest(db, user, b));
        case "PATCH /requests/{id}/need": need("SHELTER"); return reply(200, await c.changeNeed(db, user, id, b));
        case "PATCH /requests/{id}/location": needAny(["SHELTER", "COORDINATOR"]); return reply(200, await c.updateRequestLocation(db, user, id, { location: b.location ?? b, latitude: b.latitude, longitude: b.longitude, isCoordinator: groups.includes("COORDINATOR") }));
        case "GET /deliveries/my": return reply(200, await myDeliveries());
        case "GET /deliveries/{id}": {
          const d = await c.get(db, c.T.del, id);
          if (!d) throw new c.Err(404, "NOT_FOUND");
          const isCoordinator = groups.includes("COORDINATOR");
          const isShelterOwner = await owns(d.requestId);
          if (d.volunteerId !== user && !isShelterOwner && !isCoordinator) throw new c.Err(403, "FORBIDDEN");
          return reply(200, await enrichDelivery(d, { includeCode: isShelterOwner || isCoordinator }));
        }
        case "GET /deliveries/{id}/code": {
          const d = await c.get(db, c.T.del, id);
          if (!d) throw new c.Err(404, "NOT_FOUND");
          const isCoordinator = groups.includes("COORDINATOR");
          const isShelterOwner = await owns(d.requestId);
          if (!isShelterOwner && !isCoordinator) throw new c.Err(403, "FORBIDDEN");
          if (["DELIVERED", "CANCELLED"].includes(d.stage)) throw new c.Err(409, "ALREADY_CLOSED");
          const code = c.codeFor(d);
          return reply(200, {
            deliveryId: d.deliveryId,
            stage: d.stage,
            verificationStatus: d.verificationStatus || "PENDING",
            attempts: d.attempts || 0,
            handoverExpiresAt: d.handoverExpiresAt || null,
            handoverCode: code,
            qrPayload: buildQrPayload(d, code),
          });
        }
        case "POST /deliveries/{id}/code/refresh": {
          needAny(["SHELTER", "COORDINATOR"]);
          const updated = await c.refreshHandoverCode(db, user, id, { isCoordinator: groups.includes("COORDINATOR") });
          const code = c.codeFor(updated);
          return reply(200, {
            deliveryId: updated.deliveryId,
            stage: updated.stage,
            verificationStatus: updated.verificationStatus,
            attempts: updated.attempts,
            handoverExpiresAt: updated.handoverExpiresAt,
            handoverCode: code,
            qrPayload: buildQrPayload(updated, code),
          });
        }
        case "GET /deliveries/{id}/receipt": {
          const d = await c.get(db, c.T.del, id);
          if (!d) throw new c.Err(404, "NOT_FOUND");
          const isCoordinator = groups.includes("COORDINATOR");
          const isShelterOwner = await owns(d.requestId);
          const isCentreOwner = groups.includes("DONATION_CENTRE") && (await c.get(db, c.T.inv, d.inventoryId))?.centreId === user;
          if (d.volunteerId !== user && !isShelterOwner && !isCoordinator && !isCentreOwner) throw new c.Err(403, "FORBIDDEN");
          if (d.stage !== "DELIVERED") throw new c.Err(409, "NOT_DELIVERED");
          const enriched = await enrichDelivery(d, { includeCode: false });
          return reply(200, enriched.receipt);
        }
        case "GET /deliveries/{id}/options": need("VOLUNTEER"); return reply(200, await c.rerouteOptions(db, user, id));
        case "POST /deliveries/claim": need("VOLUNTEER"); return reply(201, safe(await c.claim(db, user, b)));
        case "POST /deliveries/{id}/stage": {
          need("VOLUNTEER");
          const updated = await c.advance(db, user, id, b);
          return reply(200, await enrichDelivery(updated, { includeCode: false }));
        }
        case "POST /deliveries/{id}/verify": {
          need("VOLUNTEER");
          const updated = await c.advance(db, user, id, { stage: "DELIVERED", code: b.code, qrPayload: b.qrPayload });
          return reply(200, await enrichDelivery(updated, { includeCode: false }));
        }
        case "POST /deliveries/{id}/reroute": need("VOLUNTEER"); return reply(201, safe(await c.reroute(db, user, id, b)));
        case "POST /deliveries/{id}/return": need("VOLUNTEER"); return reply(200, safe(await c.returnSurplus(db, user, id)));
        case "GET /audit/deliveries": {
          needAny(["COORDINATOR", "DONATION_CENTRE"]);
          let allDel = await c.all(db, c.T.del);
          if (!isCoord) { // centres see only deliveries drawn from their own lots
            const own = new Set((await c.all(db, c.T.inv)).filter(l => l.centreId === user).map(l => l.inventoryId));
            allDel = allDel.filter(d => own.has(d.inventoryId));
          }
          const entries = allDel.flatMap(d => (Array.isArray(d.auditTrail) ? d.auditTrail : []))
            .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
          return reply(200, {
            summary: {
              totalDeliveries: allDel.length,
              verifiedDeliveries: allDel.filter(d => d.verificationStatus === "VERIFIED" || d.stage === "DELIVERED").length,
              lockedDeliveries: allDel.filter(d => (d.attempts || 0) >= 5).length,
              pendingVerification: allDel.filter(d => !["DELIVERED", "CANCELLED"].includes(d.stage)).length,
            },
            events: entries,
          });
        }
        case "GET /integrity": {
          needAny(["DONATION_CENTRE", "COORDINATOR"]);
          const result = await c.reconcile(db);
          if (isCoord) return reply(200, result);
          const own = (await c.all(db, c.T.inv)).filter(l => l.centreId === user).map(l => l.inventoryId);
          return reply(200, { checked: own.length, mismatches: result.mismatches.filter(x => own.includes(x)) });
        }
        case "GET /dashboard/summary": {
          needAny(["COORDINATOR", "DONATION_CENTRE", "SHELTER", "VOLUNTEER"]);
          const [inv, req, del] = await Promise.all([c.all(db, c.T.inv), c.all(db, c.T.req), c.all(db, c.T.del)]);
          return reply(200, { role: groups[0], stats: { availableLots: inv.filter(l => l.availableQty > 0).length,
            openRequests: req.filter(r => r.openQty > 0).length, activeDeliveries: del.filter(d => !["DELIVERED", "CANCELLED"].includes(d.stage)).length } });
        }
        case "GET /risk/overview": needAny(["COORDINATOR", "DONATION_CENTRE", "SHELTER", "VOLUNTEER"]); return reply(200, await cw.getRiskOverview(db, riskOpts));
        case "GET /risk/shelters": {
          needAny(["COORDINATOR", "DONATION_CENTRE", "SHELTER", "VOLUNTEER"]);
          const data = await cw.getSheltersRisk(db, riskOpts);
          return reply(200, { generatedAt: new Date(data.nowMs).toISOString(), dataSource: "OPEN_METEO", isSimulated: false, disclaimer: cw.COLDWAVE_DISCLAIMER, shelters: data.shelters, recommendations: data.recommendations });
        }
        case "GET /risk/forecast/{shelterId}": needAny(["COORDINATOR", "DONATION_CENTRE", "SHELTER", "VOLUNTEER"]); return reply(200, await cw.getShelterForecast(db, shelterId, riskOpts));
        case "POST /risk/refresh": needAny(["DONATION_CENTRE", "COORDINATOR"]); return reply(200, await cw.refreshAllRisks(db, { fetchImpl, publishAlert }));
        // Map shows consenting volunteers' locations: only roles that dispatch see it.
        case "GET /map/overview": needAny(["COORDINATOR", "DONATION_CENTRE", "VOLUNTEER"]); return reply(200, await rt.getMapOverview(db));
        case "GET /dispatch/tasks": needAny(["COORDINATOR", "DONATION_CENTRE", "VOLUNTEER"]); return reply(200, await rt.getDispatchTasks(db));
        case "POST /dispatch/route": needAny(["VOLUNTEER", "COORDINATOR", "DONATION_CENTRE"]); if (b.inventoryId) await lotForReader(b.inventoryId); return reply(200, await rt.planMultiStopRoute(db, { volunteerId: groups.includes("VOLUNTEER") ? user : null, inventoryId: b.inventoryId, capacity: b.capacity ?? 50, startLocation: b.startLocation }));
        case "POST /dispatch/route/claim": need("VOLUNTEER"); return reply(200, await rt.claimRouteStops(db, user, b));
        case "GET /volunteers/me": need("VOLUNTEER"); return reply(200, await c.getVolunteerProfile(db, user));
        case "PATCH /volunteers/me": need("VOLUNTEER"); return reply(200, await c.upsertVolunteerProfile(db, user, b));
        // What-if planning reads every shelter and lot: coordinators only.
        case "GET /simulations/presets": need("COORDINATOR"); return reply(200, sim.SIMULATION_PRESETS);
        case "GET /simulations": need("COORDINATOR"); return reply(200, await sim.listSimulations(db));
        case "GET /simulations/{id}": need("COORDINATOR"); return reply(200, await sim.getSimulation(db, id));
        case "POST /simulations/run": need("COORDINATOR"); return reply(200, await sim.runSimulation(db, b));
        case "POST /simulations": need("COORDINATOR"); return reply(201, await sim.saveSimulation(db, user, b));
        default: return reply(404, { code: "NOT_FOUND" });
      }
    } catch (e) {
      if (e instanceof c.Err) { console.log(JSON.stringify({ conflict: e.code, route })); return reply(e.status, { code: e.code, extra: e.extra }); }
      console.error(route, e); return reply(500, { code: "INTERNAL_ERROR" });
    }
  };
}

export const handler = createHandler();
