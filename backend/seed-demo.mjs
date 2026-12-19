// Seed synthetic Delhi demo data through the real API handler, so every record passes the same validation as the app.
//   Local mode:  node seed-demo.mjs --local      (DynamoDB Local, see local-server.mjs)
//   AWS:         set INV, REQ, DEL, RISK, VOL, SIM, AUDIT to the stack's table names, then: node seed-demo.mjs
// Run once on empty tables; running again adds duplicates.
import { createHandler } from "./handler.mjs";

const local = process.argv.includes("--local");
let handler;
if (local) {
  const { db, ensureTables } = await import("./local-server.mjs");
  await ensureTables();
  handler = createHandler({ db });
} else {
  handler = createHandler();
}

// User ids match the demo logins in frontend/src/lib/demo.ts
async function call(sub, group, routeKey, body) {
  const out = await handler({
    routeKey,
    body: body && JSON.stringify(body),
    requestContext: { authorizer: { jwt: { claims: { sub, "cognito:groups": group } } } },
  });
  if (out.statusCode >= 300) throw new Error(`${routeKey} as ${sub}: ${out.statusCode} ${out.body}`);
  return JSON.parse(out.body);
}

const hoursAgo = h => new Date(Date.now() - h * 3600e3).toISOString();

const lots = [
  ["centre-delhi", "BLANKET", 150, 28.6139, 77.2090],
  ["centre-delhi", "JACKET", 80, 28.6139, 77.2090],
  ["centre-dwarka", "BLANKET", 120, 28.5921, 77.0460],
  ["centre-dwarka", "SWEATER", 60, 28.5921, 77.0460],
];

const requests = [
  ["shelter-old-delhi", "Old Delhi Night Shelter", "BLANKET", 120, "CRITICAL", 28.6507, 77.2334, 140, 35, 30],
  ["shelter-kashmere", "Kashmere Gate Shelter", "BLANKET", 100, "HIGH", 28.6679, 77.2273, 110, 20, 18],
  ["shelter-nizamuddin", "Nizamuddin Railway Shelter", "JACKET", 60, "CRITICAL", 28.5878, 77.2507, 75, 25, 40],
  ["shelter-anand-vihar", "Anand Vihar Bus Terminal Shelter", "BLANKET", 80, "NORMAL", 28.6469, 77.3156, 90, 12, 10],
  ["shelter-mayur-vihar", "Mayur Vihar Community Shelter", "BLANKET", 50, "LOW", 28.6079, 77.2983, 60, 6, 4],
  ["shelter-lajpat", "Lajpat Nagar Night Shelter", "SWEATER", 45, "HIGH", 28.5678, 77.2434, 55, 15, 22],
];

const volunteers = [
  ["volunteer-asha", "Asha (volunteer)", 28.6300, 77.2200, 60],
  ["volunteer-ravi", "Ravi (volunteer)", 28.6000, 77.1800, 40],
];

for (const [centre, itemType, qty, lat, lng] of lots) {
  await call(centre, "DONATION_CENTRE", "POST /inventory", { itemType, qty, location: { lat, lng } });
}
for (const [shelter, name, itemType, qty, urgency, lat, lng, people, vulnerable, waitedHours] of requests) {
  await call(shelter, "SHELTER", "POST /requests", {
    name, itemType, qty, urgency, location: { lat, lng, label: name },
    peopleAffected: people, vulnerablePeopleCount: vulnerable, lastDeliveryAt: hoursAgo(waitedHours),
  });
}
for (const [id, displayName, lat, lng, capacity] of volunteers) {
  await call(id, "VOLUNTEER", "PATCH /volunteers/me", { displayName, available: true, shareLocation: true, capacity, location: { lat, lng } });
}
console.log(`Seeded ${lots.length} inventory lots, ${requests.length} shelter requests, ${volunteers.length} volunteers.`);

try {
  const r = await call("coordinator", "COORDINATOR", "POST /risk/refresh");
  console.log(`ColdWave refreshed: ${r.sheltersMonitored} shelters, ${r.highRiskShelters} high risk.`);
} catch (e) {
  console.warn("ColdWave refresh skipped (needs internet for Open-Meteo):", e.message);
}
