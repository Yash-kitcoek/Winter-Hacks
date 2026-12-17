import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import * as c from "./core.mjs";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const safe = ({ bodyHash, ...d }) => d;

export async function handler(event) {
  const reply = (statusCode, body) => ({ statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const route = event.routeKey;   // never log the event: it holds the login token
  if (route === "GET /health") return reply(200, { status: "ok" });
  try {
    const claims = event.requestContext.authorizer.jwt.claims, user = claims.sub;
    const groups = String(claims["cognito:groups"] || "").replace(/[\[\]"]/g, "").split(/[ ,]+/).filter(Boolean);
    const need = role => { if (!groups.includes(role)) throw new c.Err(403, "FORBIDDEN"); };
    const b = event.body ? JSON.parse(event.body) : {}, id = event.pathParameters?.id;
    const owns = async requestId => (await c.get(db, c.T.req, requestId))?.shelterId === user;
    const myDeliveries = async () => {
      const all = await c.all(db, c.T.del);
      if (groups.includes("VOLUNTEER")) return all.filter(d => d.volunteerId === user).map(safe);
      need("SHELTER");
      const own = new Set((await c.all(db, c.T.req)).filter(r => r.shelterId === user).map(r => r.requestId));
      return all.filter(d => own.has(d.requestId)).map(d => ({ ...safe(d), handoverCode: c.codeFor(d.deliveryId) }));
    };
    switch (route) {
      case "GET /health": return reply(200, { status: "ok" });
      case "GET /inventory": return reply(200, await c.all(db, c.T.inv));
      case "POST /inventory": need("DONATION_CENTRE"); return reply(201, await c.createLot(db, user, b));
      case "GET /inventory/{id}/matches": return reply(200, await c.matches(db, id));
      case "GET /requests": return reply(200, await c.all(db, c.T.req));
      case "POST /requests": need("SHELTER"); return reply(201, await c.createRequest(db, user, b));
      case "PATCH /requests/{id}/need": need("SHELTER"); return reply(200, await c.changeNeed(db, user, id, b));
      case "GET /deliveries/my": return reply(200, await myDeliveries());
      case "GET /deliveries/{id}": {
        const d = await c.get(db, c.T.del, id);
        if (!d) throw new c.Err(404, "NOT_FOUND");
        if (d.volunteerId !== user && !(await owns(d.requestId))) throw new c.Err(403, "FORBIDDEN");
        return reply(200, safe(d));
      }
      case "GET /deliveries/{id}/options": need("VOLUNTEER"); return reply(200, await c.rerouteOptions(db, user, id));
      case "POST /deliveries/claim": need("VOLUNTEER"); return reply(201, safe(await c.claim(db, user, b)));
      case "POST /deliveries/{id}/stage": need("VOLUNTEER"); return reply(200, safe(await c.advance(db, user, id, b)));
      case "POST /deliveries/{id}/reroute": need("VOLUNTEER"); return reply(201, safe(await c.reroute(db, user, id, b)));
      case "POST /deliveries/{id}/return": need("VOLUNTEER"); return reply(200, safe(await c.returnSurplus(db, user, id)));
      case "GET /integrity": need("DONATION_CENTRE"); return reply(200, await c.reconcile(db));
      case "GET /dashboard/summary": {
        const [inv, req, del] = await Promise.all([c.all(db, c.T.inv), c.all(db, c.T.req), c.all(db, c.T.del)]);
        return reply(200, { role: groups[0], stats: { availableLots: inv.filter(l => l.availableQty > 0).length,
          openRequests: req.filter(r => r.openQty > 0).length, activeDeliveries: del.filter(d => !["DELIVERED", "CANCELLED"].includes(d.stage)).length } });
      }
      default: return reply(404, { code: "NOT_FOUND" });
    }
  } catch (e) {
    if (e instanceof c.Err) { console.log(JSON.stringify({ conflict: e.code, route })); return reply(e.status, { code: e.code, extra: e.extra }); }
    console.error(route, e); return reply(500, { code: "INTERNAL_ERROR" });
  }
}
