# WinterAid — Architecture

**Team CIPHER · WeMakeDevs Winter Hacks 2026 × AWS Builder Center**

Everything here is taken from the source (`backend/template.yaml`, `backend/*.mjs`, `frontend/src`).

> **Deployment status:** The AWS stack has **not been deployed or verified**. The project runs end to end only in **local mode**: the same Lambda handler runs behind `backend/local-server.mjs`, against DynamoDB Local in Docker. Nothing below claims that cloud resources are running.

## 1. Components

```mermaid
flowchart TB
    FE[React 18 + TypeScript + Vite\nTailwind, Leaflet] -->|Cognito JWT| API[API Gateway HTTP API\nJWT authorizer]
    FE -. local mode: demo token .-> LS[local-server.mjs\n127.0.0.1:3001]
    API --> FN[Lambda, Node.js 24.x\nhandler.mjs]
    LS --> FN
    FN --> DDB[(DynamoDB: 7 tables)]
    LS -. local .-> DDBL[(DynamoDB Local, Docker)]
    EB[EventBridge Scheduler\nrate 30 minutes] --> FN
    FN --> OM[Open-Meteo Forecast API]
    FN -. only if AlertEmail set .-> SNS[SNS topic + email]
```

### What `backend/template.yaml` defines

| Resource | Settings in the template |
|---|---|
| Cognito user pool + app client | Groups `DONATION_CENTRE`, `SHELTER`, `VOLUNTEER`, `COORDINATOR` |
| API Gateway HTTP API | Cognito JWT authorizer by default; `GET /health` has no authorizer; CORS allows the `WebOrigin` parameter (default `http://localhost:5173`) |
| Lambda function | `nodejs24.x`, 256 MB, 15 s timeout, one handler for all 38 routes |
| DynamoDB | 7 tables, `PAY_PER_REQUEST` |
| EventBridge Scheduler | Calls the Lambda every 30 minutes to refresh ColdWave |
| SNS | Topic and email subscription, created only when `AlertEmail` is set |
| Parameters | `CodeSecret` (NoEcho, HMAC key), `WebOrigin`, `AlertEmail` |

**Not defined in the template:** CloudWatch alarms, dashboards, log retention, API throttling limits, DynamoDB point-in-time recovery, and Amplify Hosting. Lambda writes to the CloudWatch log group AWS creates by default, which keeps logs with no expiry. `amplify.yml` is a build spec for a hosting app that you create separately.

### Local mode

| Cloud piece | Local stand-in |
|---|---|
| API Gateway | `local-server.mjs` (node:http). It reads the 38 routes from `template.yaml` and passes the same event shape to the real handler |
| Cognito | A role picker in the frontend (`VITE_DEMO_MODE=true`) that sends an **unsigned** token, `demo.<base64url {sub, groups}>`. The server listens on 127.0.0.1 only. This is **not real identity verification** |
| DynamoDB | `amazon/dynamodb-local` in Docker, in memory (`npm run local:db`) |
| EventBridge | Not run. ColdWave refreshes on demand through `POST /risk/refresh` |

## 2. Backend modules

| File | Responsibility |
|---|---|
| `handler.mjs` | Routing, authentication (`sub` and `cognito:groups` claims), role and ownership checks, error mapping |
| `core.mjs` | Inventory, requests, claims, delivery stages, handover codes, receipts, integrity check, audit |
| `allocator.mjs` | Equity-aware and greedy allocation, comparison metrics, Gini of shelter coverage |
| `coldwave.mjs` | Open-Meteo fetch, 0–100 cold-exposure score, snapshot cache, optional SNS alert |
| `routing.mjs` | Map overview, dispatch tasks, straight-line (Haversine) nearest-neighbour routes |
| `simulator.mjs` | What-if scenarios. Runs on copies of the data and never writes live stock |

## 3. Data model (partition keys and main fields)

| Table | PK | Main fields |
|---|---|---|
| Inventory | `inventoryId` | `centreId`, `itemType`, `totalQty`, `availableQty`, `reservedQty`, `deliveredQty` |
| Requests | `requestId` | `shelterId`, `itemType`, `urgency`, `requestedQty`, `openQty`, `reservedQty`, `fulfilledQty`, `surplusQty`, `ver` |
| Deliveries | `deliveryId` | `inventoryId`, `requestId`, `volunteerId`, `qty`, `stage`, `ver`, `bodyHash` (idempotency), `verificationStatus`, `attempts`, `handoverExpiresAt` |
| RiskSnapshots | `shelterId` | Score, factors, forecast freshness |
| Volunteers | `volunteerId` | Availability, capacity, location-sharing preference |
| Simulations | `simulationId` | Saved what-if inputs and results |
| DeliveryAudit | `auditId` | Delivery events (who did what, and when) |

`centreId`, `shelterId` and `volunteerId` are set to the Cognito `sub` of the user who created the record. One user stands for one organisation.

`GET /integrity` checks these invariants: `totalQty = availableQty + reservedQty + deliveredQty`, and that request totals match the deliveries recorded against them.

## 4. Key flows

### Concurrent claims

`POST /deliveries/claim` needs an idempotency key. It writes the delivery, the inventory decrement and the request decrement in **one `TransactWriteItems` call**, with conditions that `availableQty` and `openQty` are each at least the claimed quantity. If a competing claim already took the stock, the transaction is cancelled, and the API returns `409 CHANGED` with `maxClaimableNow`. Repeating a call with the same key returns the original delivery. Reusing a key with a different body returns `409 KEY_REUSED`.

Evidence: in-memory tests (`verification.test.mjs`) and a local probe in which two parallel claims on the same lot gave one 201 and one 409. This has **not** been load-tested against real DynamoDB.

### Delivery stages and handover

The stages go `CLAIMED → PICKED_UP → IN_TRANSIT → DELIVERED`, and a delivery can also become `CANCELLED`. `DELIVERED` is reached only through `POST /deliveries/{id}/verify`:

- The shelter's 6-digit code is derived with HMAC rather than stored, and it is compared in constant time.
- It expires after **7 days** by default (`CODE_TTL_MS`).
- It locks after **5** failed attempts.

A successful verification writes an audit entry and an HMAC-signed receipt. In local mode the HMAC key is random for each process unless `CODE_SECRET` is set.

### Changing needs

`PATCH /requests/{id}/need` (owning shelter only) raises or lowers demand:

- If demand falls, unclaimed reservations go back to stock.
- In-flight surplus is marked; the volunteer can then return it (`/return`) or reroute it (`/reroute`) to another open request.

## 5. Authorization model (enforced in `handler.mjs`)

These rules apply to every route except `/health`:

- A missing or empty `sub` returns **401**.
- A role the route does not allow returns **403** `FORBIDDEN`.
- An object the caller may not see returns **404** `NOT_FOUND`, so its existence is not revealed.
- An object the caller can see but may not change returns **403** `NOT_YOURS`.
- Path ids are validated, and a malformed id returns **400**.
- Role is read only from the token, never from the request body.

| Area | Who | Scope |
|---|---|---|
| `GET /inventory`, `/inventory/{id}/matches`, `/allocation` | Coordinator, centre, volunteer | Centre: own lots only. Volunteer: lots with stock available. Coordinator: all |
| `POST /inventory` | Centre | — |
| `GET /requests` | Coordinator, centre, shelter | Shelter: own requests only |
| `POST /requests`, `PATCH /requests/{id}/need` | Shelter | Owner only |
| `PATCH /requests/{id}/location` | Shelter, coordinator | Shelter: owner only |
| Claim, stage, verify, return, reroute | Volunteer | Assigned volunteer only |
| `GET /deliveries/{id}`, `/receipt` | Assigned volunteer, receiving shelter, coordinator (receipt also: source centre) | Others get 403 |
| `GET /deliveries/{id}/code`, `POST …/code/refresh` | Receiving shelter, coordinator | — |
| `GET /audit/deliveries`, `GET /integrity` | Coordinator, centre | Centre: own lots only |
| `GET /map/overview`, `/dispatch/tasks` | Coordinator, centre, volunteer | Shelters are excluded because the map shows volunteer locations |
| `/simulations*` | Coordinator | — |
| `/dashboard/summary`, `/risk/*` | All four roles | Aggregate or forecast data |

The frontend hides pages a role cannot use (`frontend/src/lib/roles.ts`), but only the backend enforces access. `backend/authorization.test.mjs` covers these rules.

## 6. Tests

`npm test` in `backend/` runs the ColdWave, allocator, routing, simulator, verification, local-server and authorization suites with `node:test` against an in-memory database. `npm run test:moto` is an optional workflow test against a Moto mock DynamoDB server. Neither suite proves how the deployed AWS stack behaves.

## 7. Known gaps

- Cloud deployment, IAM behaviour and EventBridge scheduling are unverified.
- There are no alarms, throttling settings, log retention or backups.
- "Organisation" means a single Cognito user; there are no multi-user organisations.
- Routes are straight-line suggestions, not road navigation.
- ColdWave is an operational indicator, not an official weather warning.
- List endpoints use full-table `Scan`, which is fine for a demo but needs indexes at scale.
