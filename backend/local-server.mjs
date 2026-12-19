// Local mode: runs the real Lambda handler behind a tiny HTTP server, backed by DynamoDB Local.
// Stands in for API Gateway + Cognito so the app works without an AWS account.
// Dev only: trusts the demo token from the frontend. Never expose this server publicly.
import http from "node:http";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { DynamoDBClient, CreateTableCommand, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

process.env.AUDIT ||= "DeliveryAudit"; // enables audit records, same as the SAM template does
const { createHandler } = await import("./handler.mjs");
const { T } = await import("./core.mjs");

const PORT = Number(process.env.PORT || 3001);
const ORIGIN = process.env.WEB_ORIGIN || "http://localhost:5173";
const raw = new DynamoDBClient({
  endpoint: process.env.DYNAMO_ENDPOINT || "http://127.0.0.1:8000",
  region: "ap-south-1",
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
});
export const db = DynamoDBDocumentClient.from(raw, { marshallOptions: { removeUndefinedValues: true } });

// Same tables and keys as backend/template.yaml
const KEYS = { [T.inv]: "inventoryId", [T.req]: "requestId", [T.del]: "deliveryId", [T.risk]: "shelterId", [T.vol]: "volunteerId", [T.sim]: "simulationId", [T.audit]: "auditId" };

export async function ensureTables() {
  const { TableNames = [] } = await raw.send(new ListTablesCommand({}));
  for (const [name, key] of Object.entries(KEYS)) {
    if (TableNames.includes(name)) continue;
    await raw.send(new CreateTableCommand({
      TableName: name, BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [{ AttributeName: key, AttributeType: "S" }],
      KeySchema: [{ AttributeName: key, KeyType: "HASH" }],
    }));
  }
}

// Routes come from the SAM template, so local and AWS expose exactly the same API.
const template = readFileSync(new URL("./template.yaml", import.meta.url), "utf8");
const routes = [...template.matchAll(/Method: (\w+), Path: '([^']+)'/g)]
  .map(([, method, path]) => ({
    method, path,
    names: [...path.matchAll(/\{(\w+)\}/g)].map(m => m[1]),
    re: new RegExp("^" + path.replace(/\{\w+\}/g, "([^/]+)") + "$"),
  }))
  .sort((a, b) => a.names.length - b.names.length); // literal paths (/deliveries/my) before /deliveries/{id}

export function matchRoute(method, pathname) {
  for (const r of routes) {
    const m = r.method === method && r.re.exec(pathname);
    if (m) return { routeKey: `${method} ${r.path}`, pathParameters: Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

// Demo token = "demo." + base64url(JSON {sub, groups}); built by frontend/src/lib/demo.ts
export function claimsFrom(authHeader = "") {
  const token = authHeader.replace(/^Bearer /, "");
  if (!token.startsWith("demo.")) return null;
  try {
    const { sub, groups } = JSON.parse(Buffer.from(token.slice(5), "base64url").toString());
    return typeof sub === "string" && Array.isArray(groups) ? { sub, "cognito:groups": groups.join(",") } : null;
  } catch { return null; }
}

export function createServer(handler = createHandler({ db })) {
  return http.createServer(async (req, res) => {
    const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
    const send = (status, body, headers = {}) => { res.writeHead(status, { ...cors, "content-type": "application/json", ...headers }); res.end(body); };
    if (req.method === "OPTIONS") return send(204, "");

    const url = new URL(req.url, "http://localhost");
    const route = matchRoute(req.method, url.pathname);
    if (!route) return send(404, JSON.stringify({ message: "Not Found" }));

    const claims = claimsFrom(req.headers.authorization);
    if (!claims && route.routeKey !== "GET /health") return send(401, JSON.stringify({ message: "Unauthorized" }));

    let body = "";
    for await (const chunk of req) body += chunk;
    const event = {
      ...route,
      queryStringParameters: url.search ? Object.fromEntries(url.searchParams) : undefined,
      body: body || undefined,
      requestContext: { authorizer: { jwt: { claims } } },
    };
    try {
      const out = await handler(event);
      send(out.statusCode, out.body, out.headers);
    } catch (e) {
      console.error(e);
      send(500, JSON.stringify({ code: "INTERNAL" }));
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await ensureTables();
  createServer().listen(PORT, "127.0.0.1", () => console.log(`WinterAid local API on http://127.0.0.1:${PORT} (DynamoDB Local, ${routes.length} routes)`));
}
