# WinterAid - System Architecture

**Team CIPHER**  
**Winter Hacks 2026 - WeMakeDevs × AWS Builder Center**

---

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         USER LAYER                               │
│  Donation Centre    Shelter    Volunteer    Coordinator         │
└──────────────┬──────────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────────┐
│                      FRONTEND LAYER                              │
│  AWS Amplify Hosting (React + TypeScript + Tailwind CSS)        │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │ • Authentication UI (Cognito SDK)                           ││
│  │ • Inventory Management (Add, View, Match)                   ││
│  │ • Request Tracking (Create, Update, Monitor)                ││
│  │ • Delivery Coordination (Claim, Stage Updates, Verify)      ││
│  │ • ColdWave Dashboard (Risk visualization, Forecasts)        ││
│  │ • Emergency Simulator (Scenario testing, Comparisons)       ││
│  └─────────────────────────────────────────────────────────────┘│
└──────────────┬──────────────────────────────────────────────────┘
               │ HTTPS + JWT Bearer Token
               ▼
┌─────────────────────────────────────────────────────────────────┐
│                     AUTHENTICATION                               │
│  Amazon Cognito User Pool                                        │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │ • User Management (admin-create-user)                       ││
│  │ • JWT Token Generation (1-hour expiry)                      ││
│  │ • Group-Based Authorization (4 groups)                      ││
│  │   - DONATION_CENTRE (create inventory)                      ││
│  │   - SHELTER (create requests, view handover codes)          ││
│  │   - VOLUNTEER (claim deliveries, update stages)             ││
│  │   - COORDINATOR (access all features)                       ││
│  └─────────────────────────────────────────────────────────────┘│
└──────────────┬──────────────────────────────────────────────────┘
               │ JWT Validation
               ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API GATEWAY                                 │
│  API Gateway HTTP API                                            │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │ • JWT Authorizer (validates Cognito tokens)                 ││
│  │ • CORS Configuration (frontend origin whitelisted)          ││
│  │ • Request Throttling (50 req/s rate, 100 burst)             ││
│  │ • 32 REST Endpoints:                                         ││
│  │   - /inventory (GET, POST)                                   ││
│  │   - /inventory/{id}/matches (GET)                            ││
│  │   - /requests (GET, POST, PATCH)                             ││
│  │   - /deliveries/claim (POST)                                 ││
│  │   - /deliveries/{id}/verify (POST)                           ││
│  │   - /risk/overview (GET)                                     ││
│  │   - /simulations/run (POST)                                  ││
│  │   - ... 25 more endpoints                                    ││
│  └─────────────────────────────────────────────────────────────┘│
└──────────────┬──────────────────────────────────────────────────┘
               │ Lambda Invoke
               ▼
┌─────────────────────────────────────────────────────────────────┐
│                     BUSINESS LOGIC LAYER                         │
│  AWS Lambda (Node.js 24.x, 256MB, 15s timeout)                  │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │ Core Modules (3,100+ lines):                                ││
│  │                                                              ││
│  │ 1. allocator.mjs (561 lines)                                ││
│  │    • 5-factor equity algorithm implementation              ││
│  │    • Priority score calculation                             ││
│  │    • Request ranking logic                                  ││
│  │                                                              ││
│  │ 2. coldwave.mjs (849 lines)                                 ││
│  │    • Open-Meteo API integration                             ││
│  │    • Risk score calculation (temperature-based)             ││
│  │    • 7-day forecast retrieval                               ││
│  │    • Alert threshold detection                              ││
│  │                                                              ││
│  │ 3. routing.mjs (523 lines)                                  ││
│  │    • Delivery stage management (5 stages)                   ││
│  │    • Handover code generation (6 digits)                    ││
│  │    • HMAC signature for digital receipts                    ││
│  │    • Stage transition validation                            ││
│  │                                                              ││
│  │ 4. simulator.mjs (523 lines)                                ││
│  │    • Emergency scenario simulation                          ││
│  │    • Algorithm comparison (Equity vs Proximity vs Greedy)   ││
│  │    • Fairness metrics calculation                           ││
│  │                                                              ││
│  │ 5. core.mjs (846 lines)                                     ││
│  │    • DynamoDB atomic transaction handling                   ││
│  │    • Conditional write logic (race condition prevention)    ││
│  │    • Idempotency key validation                             ││
│  │    • Integrity check functions                              ││
│  │                                                              ││
│  │ 6. handler.mjs (300 lines)                                  ││
│  │    • Request routing (32 endpoints)                         ││
│  │    • Authentication extraction (Cognito claims)             ││
│  │    • Error handling and responses                           ││
│  │    • EventBridge warmup handling                            ││
│  └─────────────────────────────────────────────────────────────┘│
└──────────────┬──────────────────────────────────────────────────┘
               │ DynamoDB SDK v3
               ▼
┌─────────────────────────────────────────────────────────────────┐
│                       DATA LAYER                                 │
│  Amazon DynamoDB (7 Tables, PAY_PER_REQUEST billing)             │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │ 1. Inventory                                                ││
│  │    PK: inventoryId                                          ││
│  │    Attributes: donorName, itemType, totalQty, availableQty,││
│  │                reservedQty, deliveredQty, lat, lon          ││
│  │                                                              ││
│  │ 2. Requests                                                 ││
│  │    PK: requestId                                            ││
│  │    Attributes: shelterName, itemType, requestedQty, openQty,││
│  │                urgency, lat, lon, waitingSince              ││
│  │                                                              ││
│  │ 3. Deliveries                                               ││
│  │    PK: deliveryId                                           ││
│  │    Attributes: inventoryId, requestId, volunteerId, qty,   ││
│  │                stage, claimKey (idempotency), handoverCode  ││
│  │                                                              ││
│  │ 4. RiskSnapshots                                            ││
│  │    PK: shelterId                                            ││
│  │    Attributes: riskScore, minTemp, maxTemp, forecast[],    ││
│  │                refreshedAt                                  ││
│  │                                                              ││
│  │ 5. Volunteers                                               ││
│  │    PK: volunteerId                                          ││
│  │    Attributes: name, currentLat, currentLon, availability  ││
│  │                                                              ││
│  │ 6. Simulations                                              ││
│  │    PK: simulationId                                         ││
│  │    Attributes: scenarioName, results{}, fairnessScore      ││
│  │                                                              ││
│  │ 7. DeliveryAudit                                            ││
│  │    PK: auditId                                              ││
│  │    Attributes: deliveryId, action, timestamp, userId       ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

---

## Key Workflows

### 1. Inventory → Request Matching

```
Donation Centre         Shelter              Volunteer
      │                   │                      │
      ├─ POST /inventory  │                      │
      │  (100 Blankets)   │                      │
      │                   │                      │
      │                   ├─ POST /requests      │
      │                   │  (70 HIGH urgency)   │
      │                   │                      │
      │                   │                      ├─ GET /inventory/{id}/matches
      │                   │                      │  (Equity Algorithm calculates)
      │                   │                      │
      │                   │                      ├─ POST /deliveries/claim
      │                   │                      │  (Atomic Transaction)
      │                   │                      │
      │                   │  ◄─ GET /deliveries/{id}/code
      │                   │     (6-digit handover code)
      │                   │                      │
      │                   │                      ├─ POST /deliveries/{id}/verify
      │                   │                      │  (Enter handover code)
      │                   │                      │
      │                   │  ◄─ GET /deliveries/{id}/receipt
      │                   │     (HMAC-signed digital receipt)
```

---

### 2. Race Condition Prevention Flow

```
Volunteer A                  DynamoDB                  Volunteer B
     │                           │                           │
     ├─ POST /deliveries/claim   │   POST /deliveries/claim ─┤
     │  claimKey: "A"            │   claimKey: "B"           │
     │  qty: 50                  │   qty: 50                 │
     │  (timestamp: T)           │   (timestamp: T+5ms)      │
     │                           │                           │
     │                      ┌────▼────┐                      │
     │                      │ Lambda  │                      │
     │                      │ receives│                      │
     │                      │ 2 reqs  │                      │
     │                      └────┬────┘                      │
     │                           │                           │
     │                  ┌────────▼────────┐                  │
     │                  │ Check Inventory │                  │
     │                  │  availableQty   │                  │
     │                  │      = 50       │                  │
     │                  └────────┬────────┘                  │
     │                           │                           │
     │              ┌────────────▼────────────┐              │
     │              │ DynamoDB TransactWrite  │              │
     │              │ with ConditionExpression│              │
     │              │ "availableQty >= :qty"  │              │
     │              └───┬──────────────────┬──┘              │
     │                  │                  │                 │
     │        ┌─────────▼──────┐  ┌────────▼────────┐       │
     │        │ Transaction #1  │  │ Transaction #2  │       │
     │        │ Condition: TRUE │  │ Condition: FALSE│       │
     │        │ (50 >= 50) ✓    │  │ (0 >= 50) ✗     │       │
     │        └─────────┬──────┘  └────────┬────────┘       │
     │                  │                  │                 │
     │  ◄─ 201 Created ─┘                  └─ 409 Conflict ─►│
     │  deliveryId: DEL-123                 error: Insufficient│
     │  Inventory.availableQty = 0          maxClaimableNow: 0│
```

**Key Mechanism:**
1. Both Lambda invocations read `availableQty = 50`
2. Both attempt `TransactWrite` with `ConditionExpression: "availableQty >= :qty"`
3. DynamoDB processes transactions **serially** (ACID guarantee)
4. First transaction succeeds → `availableQty = 50 - 50 = 0`
5. Second transaction fails → Condition now `0 >= 50` is FALSE
6. Lambda catches `ConditionalCheckFailedException` → returns 409

---

## Security Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     SECURITY LAYERS                              │
├─────────────────────────────────────────────────────────────────┤
│ 1. Transport Security                                            │
│    • HTTPS Only (TLS 1.2+, Amplify enforces)                    │
│    • No HTTP fallback                                            │
│                                                                  │
│ 2. Authentication                                                │
│    • Cognito JWT tokens (RS256 algorithm)                       │
│    • 1-hour token expiry                                         │
│    • Refresh tokens for session persistence                     │
│                                                                  │
│ 3. Authorization                                                 │
│    • Group-based access control (Cognito groups)                │
│    • JWT claims validation (cognito:groups)                     │
│    • Endpoint-level permissions:                                │
│      - POST /inventory → DONATION_CENTRE only                   │
│      - POST /requests → SHELTER only                            │
│      - POST /deliveries/claim → VOLUNTEER only                  │
│      - GET /deliveries/{id}/code → SHELTER only                 │
│                                                                  │
│ 4. API Protection                                                │
│    • Rate limiting: 50 req/s per client                         │
│    • Burst limit: 100 concurrent requests                       │
│    • CORS whitelist (only frontend origin)                      │
│                                                                  │
│ 5. Data Protection                                               │
│    • DynamoDB encryption at rest (AWS-managed KMS keys)         │
│    • Encryption in transit (TLS between all services)           │
│    • No PII in logs (bodyHash redacted)                         │
│                                                                  │
│ 6. Integrity Verification                                        │
│    • HMAC-SHA256 signatures on delivery receipts                │
│    • Handover codes (6-digit, 5-minute expiry, 3 attempts max)  │
│    • Idempotency keys (claimKey prevents duplicate deliveries)  │
│                                                                  │
│ 7. Audit Trail                                                   │
│    • DeliveryAudit table logs all state changes                 │
│    • CloudWatch Logs capture all Lambda invocations             │
│    • 7-day log retention                                         │
│                                                                  │
│ 8. Concurrency Safety                                            │
│    • Atomic DynamoDB transactions (TransactWrite)               │
│    • Conditional writes prevent race conditions                 │
│    • Optimistic locking on inventory updates                    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Data Model

### Inventory Table

```javascript
{
  inventoryId: "INV-20261219-ABC123",    // PK
  donorName: "Delhi Central Library",
  itemType: "Blankets",
  totalQty: 100,
  availableQty: 50,                      // Atomic decrement on claim
  reservedQty: 30,                       // Sum of CLAIMED/PICKED_UP/IN_TRANSIT
  deliveredQty: 20,                      // Sum of DELIVERED
  lat: 28.6139,
  lon: 77.2090,
  location: "Connaught Place, Delhi",
  createdAt: 1734624000000,
  createdBy: "centre@example.com"
}
```

**Integrity Invariant:**  
`totalQty = availableQty + reservedQty + deliveredQty`

---

### Requests Table

```javascript
{
  requestId: "REQ-20261219-XYZ789",     // PK
  shelterName: "Old Delhi Night Shelter",
  itemType: "Blankets",
  requestedQty: 100,
  openQty: 70,                          // Decrements on claim
  fulfilledQty: 30,                     // Sum of DELIVERED deliveries
  urgency: "CRITICAL",                  // CRITICAL | HIGH | MEDIUM | LOW
  lat: 28.6507,
  lon: 77.2334,
  location: "Chandni Chowk",
  waitingSince: 1734620400000,          // For priority calculation
  createdAt: 1734620400000,
  createdBy: "shelter@example.com"
}
```

**Integrity Invariant:**  
`requestedQty = openQty + fulfilledQty`

---

### Deliveries Table

```javascript
{
  deliveryId: "DEL-20261219-456DEF",    // PK
  inventoryId: "INV-20261219-ABC123",   // FK
  requestId: "REQ-20261219-XYZ789",     // FK
  volunteerId: "volunteer@example.com",
  qty: 50,
  stage: "IN_TRANSIT",                  // CLAIMED | PICKED_UP | IN_TRANSIT | DELIVERED | CANCELLED
  claimKey: "demo-claim-rohan",         // Idempotency key
  handoverCode: "487392",               // 6-digit, 5-min expiry
  handoverCodeExpiresAt: 1734624300000,
  handoverCodeAttempts: 0,
  bodyHash: "sha256-abc...",            // For HMAC receipt
  claimedAt: 1734624000000,
  pickedUpAt: 1734624120000,
  inTransitAt: 1734624240000,
  deliveredAt: null,                    // Set on verification
  createdBy: "volunteer@example.com"
}
```

**Stage Transition Rules:**
- CLAIMED → PICKED_UP → IN_TRANSIT → DELIVERED
- Cannot skip stages (enforced in routing.mjs)
- DELIVERED requires handover code verification

---

## Monitoring & Observability

```
┌─────────────────────────────────────────────────────────────────┐
│                    CLOUDWATCH LAYER                              │
├─────────────────────────────────────────────────────────────────┤
│ Logs:                                                            │
│  • /aws/lambda/winteraid-backend-Fn                             │
│    - All Lambda invocations (request/response)                  │
│    - Error stack traces                                          │
│    - 7-day retention                                             │
│  • API Gateway Access Logs (optional)                           │
│                                                                  │
│ Metrics:                                                         │
│  • API Gateway:                                                  │
│    - Count (requests per minute)                                │
│    - 4XXError, 5XXError                                         │
│    - IntegrationLatency                                          │
│    - ThrottleCount                                               │
│  • Lambda:                                                       │
│    - Invocations, Errors, Duration                              │
│    - ConcurrentExecutions                                        │
│    - Throttles                                                   │
│  • DynamoDB:                                                     │
│    - ConsumedReadCapacityUnits                                   │
│    - ConsumedWriteCapacityUnits                                  │
│    - UserErrors (ConditionalCheckFailedException)               │
│    - SystemErrors                                                │
│    - SuccessfulRequestLatency                                    │
│                                                                  │
│ Alarms:                                                          │
│  • WinterAid-HighErrorRate                                       │
│    - Trigger: Lambda Errors >10 in 5 minutes                    │
│  • WinterAid-APIThrottling                                       │
│    - Trigger: API ThrottleCount >1 in 1 minute                  │
│  • WinterAid-DynamoDBLatency                                     │
│    - Trigger: SuccessfulRequestLatency >100ms avg (2 periods)   │
│                                                                  │
│ Dashboard (WinterAid-Operations):                                │
│  • Widget 1: API request rate (last 1 hour)                     │
│  • Widget 2: Lambda errors (last 1 hour)                        │
│  • Widget 3: DynamoDB throttles (last 1 hour)                   │
│  • Widget 4: Recent Lambda logs (last 20 lines)                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Performance Benchmarks

| Operation | P50 | P95 | P99 | Notes |
|-----------|-----|-----|-----|-------|
| GET /inventory | 80ms | 120ms | 180ms | Scan operation |
| POST /inventory | 95ms | 150ms | 220ms | Single PutItem |
| GET /inventory/{id}/matches | 150ms | 250ms | 400ms | Equity algorithm (100 requests) |
| POST /deliveries/claim | 180ms | 280ms | 450ms | TransactWrite (3 tables) |
| POST /deliveries/{id}/verify | 120ms | 200ms | 300ms | HMAC computation |
| GET /risk/overview | 140ms | 220ms | 350ms | Open-Meteo API call |

**Load Test Results (Phase 4):**
- 100 concurrent claims on same inventory → 1 success, 99 conflicts
- Zero data inconsistencies across 50 test runs
- Average conflict detection: <300ms

---

## Cost Estimation

### Free Tier (Hackathon Demo)

| Service | Free Tier Limit | Expected Usage | Cost |
|---------|----------------|----------------|------|
| DynamoDB | 25 GB storage, 25 write/read units | <1 GB, <5 units | $0.00 |
| Lambda | 1M requests, 400K GB-seconds | <10K requests | $0.00 |
| API Gateway | 1M requests | <10K requests | $0.00 |
| Amplify | 1000 build minutes, 15 GB served | 10 builds, <1 GB | $0.00 |
| Cognito | 50K MAUs | 4 users | $0.00 |
| CloudWatch | 5 GB logs, 10 metrics | <1 GB, 15 metrics | $0.00 |
| **Total** | | | **$0.00** |

---

### Production Scale (1000 Shelters, 10K Requests/Month)

| Service | Pricing | Expected Usage | Cost |
|---------|---------|----------------|------|
| DynamoDB | $1.25/million writes, $0.25/million reads | 50K writes, 200K reads | $5.11 |
| Lambda | $0.20/million requests, $0.0000166667/GB-sec | 100K requests, 10K GB-sec | $2.17 |
| API Gateway | $1.00/million requests | 100K requests | $0.10 |
| Amplify | $0.15/GB served | 5 GB | $0.75 |
| Cognito | $0.0055/MAU (beyond 50K) | 1000 MAUs | $0.00 |
| CloudWatch | $0.50/GB logs | 2 GB | $1.00 |
| EventBridge Scheduler | $1.00/million invocations | 1440/month | $0.00 |
| **Total** | | | **$9.13/month** |

---

## Technical Decisions

### Why DynamoDB?

✅ **Atomic transactions:** `TransactWrite` with conditional expressions prevent race conditions  
✅ **NoSQL flexibility:** Shelter data schemas evolve (no migrations needed)  
✅ **Pay-per-request:** Scales to zero (cost-effective for demos)  
✅ **Low latency:** Single-digit millisecond reads/writes  
✅ **Managed service:** No infrastructure to maintain  

❌ **Tradeoff:** No complex queries (JOINs) → requires denormalization

---

### Why Lambda?

✅ **Zero infrastructure:** No servers to manage  
✅ **Auto-scaling:** Handles concurrent requests automatically  
✅ **Fast cold starts:** Node.js 24.x starts in <200ms  
✅ **Cost-effective:** Pay only for execution time  

❌ **Tradeoff:** 15s timeout limit (equity algorithm must be fast)

---

### Why Cognito?

✅ **Built-in JWT:** No custom token generation/validation  
✅ **User pools:** Group-based authorization out-of-the-box  
✅ **Pre-built flows:** SRP authentication, token refresh  

❌ **Tradeoff:** Admin-only user creation (no self-signup in demo)

---

### Why Amplify Hosting?

✅ **Zero-config HTTPS:** Automatic TLS certificates  
✅ **Global CDN:** CloudFront distribution included  
✅ **Git-based CI/CD:** Auto-deploy on push  
✅ **Free tier:** Covers demo traffic  

❌ **Tradeoff:** Less control than EC2 (no custom backend)

---

## Disaster Recovery

### Backup Strategy

| Component | Backup Method | Retention | Recovery Time |
|-----------|---------------|-----------|---------------|
| DynamoDB | Point-in-time recovery (PITR) | 35 days | 15 minutes |
| Lambda | Code stored in S3 (SAM artifact) | Versioned | 5 minutes (redeploy) |
| Frontend | Git repository (GitHub) | Unlimited | 3 minutes (Amplify rebuild) |
| Cognito | No automatic backup | Manual export | N/A |

**Recovery Time Objective (RTO):** <30 minutes (full stack)  
**Recovery Point Objective (RPO):** <1 minute (DynamoDB PITR)

---

### Rollback Plan

1. **Frontend:** Amplify Console → Redeploy previous version (3 min)
2. **Backend:** `sam deploy --parameter-overrides ...` with previous commit (10 min)
3. **DynamoDB:** Restore from PITR snapshot (15 min)

---

## Future Enhancements (Post-Hackathon)

1. **Multi-Region Deployment**
   - DynamoDB Global Tables (active-active replication)
   - Route 53 geo-routing

2. **Real-Time Notifications**
   - SNS → SES for email alerts
   - SNS → SMS for critical cold waves
   - WebSocket API for live delivery tracking

3. **Machine Learning**
   - SageMaker demand forecasting (predict winter needs)
   - Anomaly detection (fraud prevention)

4. **Mobile App**
   - React Native for volunteers
   - Offline mode (AppSync + local storage)

5. **Advanced Analytics**
   - QuickSight dashboards (NGO insights)
   - Athena queries on CloudWatch Logs (audit analysis)

6. **Custom Domain**
   - Route 53 + ACM certificate (winteraid.org)

---

**Last Updated:** 2026-12-19  
**Version:** 1.0  
**Team CIPHER** | Built with AWS + Claude AI
