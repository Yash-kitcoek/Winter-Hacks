import test from "node:test";
import assert from "node:assert/strict";
import * as c from "./core.mjs";
import { createHandler } from "./handler.mjs";
import { createMemoryDb, jwtEvent } from "./test-helpers.mjs";


async function setupInTransitDelivery(db, h) {
  const lot = await c.createLot(db, "centre_1", {
    itemType: "BLANKET",
    qty: 100,
    location: { lat: 28.60, lng: 77.20, label: "Central Warehouse" },
  });
  const req = await c.createRequest(db, "shelter_1", {
    itemType: "BLANKET",
    qty: 40,
    urgency: "HIGH",
    name: "North Camp",
  });

  const claimRes = await h(
    jwtEvent("POST /deliveries/claim", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      body: { inventoryId: lot.inventoryId, requestId: req.requestId, qty: 40, key: "k_v1" },
    })
  );
  assert.equal(claimRes.statusCode, 201);
  const claimed = JSON.parse(claimRes.body);
  // Secret/salt/code must NEVER be exposed to volunteer on claim or GET
  assert.equal(claimed.handoverCode, undefined);
  assert.equal(claimed.handoverSalt, undefined);
  assert.equal(claimed.bodyHash, undefined);

  await h(
    jwtEvent("POST /deliveries/{id}/stage", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: claimed.deliveryId },
      body: { stage: "PICKED_UP" },
    })
  );
  await h(
    jwtEvent("POST /deliveries/{id}/stage", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: claimed.deliveryId },
      body: { stage: "IN_TRANSIT" },
    })
  );

  return { lot, req, deliveryId: claimed.deliveryId };
}

test("mandatory verification, role authorization, wrong codes, lockout, and code refresh", async () => {
  const db = createMemoryDb();
  const h = createHandler({ db });
  const { deliveryId } = await setupInTransitDelivery(db, h);

  // 1. Volunteer cannot skip directly without code or read /code endpoint
  const noCode = await h(
    jwtEvent("POST /deliveries/{id}/stage", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
      body: { stage: "DELIVERED" },
    })
  );
  assert.equal(noCode.statusCode, 400);
  assert.equal(JSON.parse(noCode.body).code, "CODE_REQUIRED");

  const volReadCode = await h(
    jwtEvent("GET /deliveries/{id}/code", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
    })
  );
  assert.equal(volReadCode.statusCode, 403);

  const volGetDelivery = JSON.parse(
    (
      await h(
        jwtEvent("GET /deliveries/{id}", {
          sub: "vol_1",
          groups: ["VOLUNTEER"],
          pathParameters: { id: deliveryId },
        })
      )
    ).body
  );
  assert.equal(volGetDelivery.handoverCode, undefined);
  assert.equal(volGetDelivery.handoverSalt, undefined);

  // Other shelter cannot access the handover code
  const otherShelterCode = await h(
    jwtEvent("GET /deliveries/{id}/code", {
      sub: "shelter_other",
      groups: ["SHELTER"],
      pathParameters: { id: deliveryId },
    })
  );
  assert.equal(otherShelterCode.statusCode, 403);

  // Owning shelter can read the code
  const shelterCodeRes = await h(
    jwtEvent("GET /deliveries/{id}/code", {
      sub: "shelter_1",
      groups: ["SHELTER"],
      pathParameters: { id: deliveryId },
    })
  );
  assert.equal(shelterCodeRes.statusCode, 200);
  const { handoverCode } = JSON.parse(shelterCodeRes.body);
  assert.match(handoverCode, /^\d{6}$/);

  // 2. Five wrong attempts lock the delivery
  const wrongCode = handoverCode === "000000" ? "999999" : "000000";
  for (let i = 1; i <= 5; i++) {
    const res = await h(
      jwtEvent("POST /deliveries/{id}/verify", {
        sub: "vol_1",
        groups: ["VOLUNTEER"],
        pathParameters: { id: deliveryId },
        body: { code: wrongCode },
      })
    );
    assert.equal(res.statusCode, 400);
    assert.equal(JSON.parse(res.body).code, "WRONG_CODE");
    assert.equal(JSON.parse(res.body).extra.attemptsRemaining, 5 - i);
  }

  // 6th attempt even with old valid code is rejected with 423 LOCKED
  const lockedRes = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
      body: { code: handoverCode },
    })
  );
  assert.equal(lockedRes.statusCode, 423);
  assert.equal(JSON.parse(lockedRes.body).code, "LOCKED");

  // 3. Coordinator refreshes code -> old code fails, new QR payload succeeds
  const refreshRes = await h(
    jwtEvent("POST /deliveries/{id}/code/refresh", {
      sub: "coord_1",
      groups: ["COORDINATOR"],
      pathParameters: { id: deliveryId },
    })
  );
  assert.equal(refreshRes.statusCode, 200);
  const refreshed = JSON.parse(refreshRes.body);
  assert.equal(refreshed.attempts, 0);

  // QR token belonging to another delivery is rejected
  const mismatchQr = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
      body: { qrPayload: `winteraid://handover?deliveryId=del_other&code=${refreshed.handoverCode}` },
    })
  );
  assert.equal(mismatchQr.statusCode, 400);
  assert.equal(JSON.parse(mismatchQr.body).code, "QR_DELIVERY_MISMATCH");

  // Valid QR payload completes delivery once and produces receipt & audit trail
  const verifyRes = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
      body: { qrPayload: refreshed.qrPayload },
    })
  );
  assert.equal(verifyRes.statusCode, 200);
  const completed = JSON.parse(verifyRes.body);
  assert.equal(completed.stage, "DELIVERED");
  assert.equal(completed.verificationStatus, "VERIFIED");
  assert.equal(completed.verificationMethod, "HMAC_QR");
  assert.ok(completed.receipt);
  assert.equal(completed.receipt.deliveredQty, 40);
  assert.ok(completed.receipt.receiptSignature);

  // Replay attempt after completion is rejected with 409 ALREADY_DELIVERED
  const replayVerify = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
      body: { code: refreshed.handoverCode },
    })
  );
  assert.equal(replayVerify.statusCode, 409);
  assert.equal(JSON.parse(replayVerify.body).code, "ALREADY_DELIVERED");

  // Audit endpoint returns full timeline
  const auditRes = await h(
    jwtEvent("GET /audit/deliveries", {
      sub: "coord_1",
      groups: ["COORDINATOR"],
    })
  );
  assert.equal(auditRes.statusCode, 200);
  const audit = JSON.parse(auditRes.body);
  assert.equal(audit.summary.verifiedDeliveries, 1);
  assert.ok(audit.events.some((e) => e.eventType === "DELIVERED"));
  assert.ok(audit.events.some((e) => e.eventType === "FAILED_VERIFICATION"));
  assert.ok(audit.events.some((e) => e.eventType === "CODE_REFRESHED"));

  // Digital receipt endpoint accessible to authorized shelter, denied to unrelated user
  const receiptOk = await h(
    jwtEvent("GET /deliveries/{id}/receipt", {
      sub: "shelter_1",
      groups: ["SHELTER"],
      pathParameters: { id: deliveryId },
    })
  );
  assert.equal(receiptOk.statusCode, 200);
  const receiptDenied = await h(
    jwtEvent("GET /deliveries/{id}/receipt", {
      sub: "random_user",
      groups: ["VOLUNTEER"],
      pathParameters: { id: deliveryId },
    })
  );
  assert.equal(receiptDenied.statusCode, 403);

  assert.deepEqual((await c.reconcile(db)).mismatches, []);
});

test("concurrent delivery completion executes exactly once and preserves inventory/request invariants", async () => {
  const db = createMemoryDb();
  const h = createHandler({ db });
  const { lot, req, deliveryId } = await setupInTransitDelivery(db, h);

  const { handoverCode } = JSON.parse(
    (
      await h(
        jwtEvent("GET /deliveries/{id}/code", {
          sub: "shelter_1",
          groups: ["SHELTER"],
          pathParameters: { id: deliveryId },
        })
      )
    ).body
  );

  // Fire 5 concurrent verification requests for the same delivery
  const outcomes = await Promise.all(
    Array.from({ length: 5 }, () =>
      h(
        jwtEvent("POST /deliveries/{id}/verify", {
          sub: "vol_1",
          groups: ["VOLUNTEER"],
          pathParameters: { id: deliveryId },
          body: { code: handoverCode },
        })
      )
    )
  );

  const successes = outcomes.filter((r) => r.statusCode === 200);
  const rejected = outcomes.filter((r) => r.statusCode === 409);
  assert.equal(successes.length, 1);
  assert.equal(rejected.length, 4);

  const finalLot = await c.get(db, c.T.inv, lot.inventoryId);
  assert.equal(finalLot.deliveredQty, 40);
  assert.equal(finalLot.reservedQty, 0);
  assert.equal(finalLot.availableQty, 60);

  const finalReq = await c.get(db, c.T.req, req.requestId);
  assert.equal(finalReq.fulfilledQty, 40);
  assert.equal(finalReq.reservedQty, 0);

  assert.deepEqual((await c.reconcile(db)).mismatches, []);
});

test("missing or expired verification state is rejected and recoverable via refresh", async () => {
  const db = createMemoryDb();
  const h = createHandler({ db });

  const lot = await c.createLot(db, "centre_1", { itemType: "JACKET", qty: 20 });
  const req = await c.createRequest(db, "shelter_1", { itemType: "JACKET", qty: 20, name: "South Camp" });
  const d = await c.claim(db, "vol_1", { inventoryId: lot.inventoryId, requestId: req.requestId, qty: 20, key: "exp_1" });

  // Cannot skip directly from CLAIMED to DELIVERED
  await assert.rejects(
    c.advance(db, "vol_1", d.deliveryId, { stage: "DELIVERED", code: c.codeFor(d) }),
    { code: "BAD_STAGE" }
  );

  await c.advance(db, "vol_1", d.deliveryId, { stage: "PICKED_UP" });
  await c.advance(db, "vol_1", d.deliveryId, { stage: "IN_TRANSIT" });

  // Missing verification state (e.g., legacy item missing handoverExpiresAt)
  const stored = db.tables.get(c.T.del).get(d.deliveryId);
  const origExp = stored.handoverExpiresAt;
  delete stored.handoverExpiresAt;
  const missingStateRes = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: d.deliveryId },
      body: { code: c.codeFor(stored) },
    })
  );
  assert.equal(missingStateRes.statusCode, 409);
  assert.equal(JSON.parse(missingStateRes.body).code, "MISSING_VERIFICATION_STATE");

  // Expire the handover code in DB
  stored.handoverExpiresAt = new Date(Date.now() - 60_000).toISOString();
  const expiredRes = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: d.deliveryId },
      body: { code: c.codeFor(stored) },
    })
  );
  assert.equal(expiredRes.statusCode, 410);
  assert.equal(JSON.parse(expiredRes.body).code, "CODE_EXPIRED");

  // Recover via authorized shelter refresh
  assert.ok(origExp);
  const refreshed = JSON.parse(
    (
      await h(
        jwtEvent("POST /deliveries/{id}/code/refresh", {
          sub: "shelter_1",
          groups: ["SHELTER"],
          pathParameters: { id: d.deliveryId },
        })
      )
    ).body
  );
  const okRes = await h(
    jwtEvent("POST /deliveries/{id}/verify", {
      sub: "vol_1",
      groups: ["VOLUNTEER"],
      pathParameters: { id: d.deliveryId },
      body: { code: refreshed.handoverCode },
    })
  );
  assert.equal(okRes.statusCode, 200);
});
