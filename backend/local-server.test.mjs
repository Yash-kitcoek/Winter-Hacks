import test from "node:test";
import assert from "node:assert/strict";
import { matchRoute, claimsFrom } from "./local-server.mjs";

test("local routes: literal path wins over {id}, params decoded", () => {
  assert.equal(matchRoute("GET", "/deliveries/my").routeKey, "GET /deliveries/my");
  assert.deepEqual(matchRoute("GET", "/deliveries/del_1"), { routeKey: "GET /deliveries/{id}", pathParameters: { id: "del_1" } });
  assert.equal(matchRoute("DELETE", "/inventory"), null);
});

test("demo token: valid parses to claims, anything else rejected", () => {
  const t = "demo." + Buffer.from(JSON.stringify({ sub: "volunteer-asha", groups: ["VOLUNTEER"] })).toString("base64url");
  assert.deepEqual(claimsFrom("Bearer " + t), { sub: "volunteer-asha", "cognito:groups": "VOLUNTEER" });
  assert.equal(claimsFrom("Bearer eyJhbGciOi.real.jwt"), null);
  assert.equal(claimsFrom("Bearer demo.not-json"), null);
  assert.equal(claimsFrom(undefined), null);
});
