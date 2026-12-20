# WinterAid — Smart Winter Relief Coordination Platform

> Coordinate winter donations, shelter needs, volunteer dispatch and verified delivery through one operational workflow.

Built for the **Blanket Run** idea at WeMakeDevs Winter Hacks 2026: help a volunteer group turn donated blankets and jackets into deliveries, keeping stock correct when two volunteers claim the same bundle or needs change mid-route.

**Team:** CIPHER  
**Project type:** Full-stack serverless application / development prototype

WinterAid is designed to help community organisations coordinate blankets, jackets and other winter essentials across donation centres, shelters and volunteers. It brings inventory, shelter requests, winter-risk context, allocation recommendations and delivery records into one application.

> **Project status:** Development prototype built for **WeMakeDevs Winter Hacks 2026** (with AWS Builder Center). Backend tests (34) pass, the frontend production build succeeds, and the full app runs **locally** on DynamoDB Local (see *Local development*). The AWS stack is defined in SAM but has **not been deployed or verified** (the team's AWS account could not be activated before the deadline).

## Submission links

| Item | Link |
|---|---|
| Source code | https://github.com/Yash-kitcoek/Winter-Hacks |
| Submission write-up | [docs/SUBMISSION.md](docs/SUBMISSION.md) |
| Demo video (< 3 min, local mode) | https://youtu.be/nfUHbiFH-hI |
| Live deployment | None. The app runs locally only; see *AWS deployment* |

## Hackathon rules checklist

| Rule (Winter Hacks 2026) | WinterAid |
|---|---|
| Public repository | This repo |
| Built during the event | All commits are dated 17–20 Dec 2026 (`git log`) |
| Short write-up: problem, build, where AWS fits | [docs/SUBMISSION.md](docs/SUBMISSION.md) |
| AI coding tools listed in the write-up | See [AI tools used](#ai-tools-used) |
| Demo video on YouTube, at most 3 min, public or unlisted | https://youtu.be/nfUHbiFH-hI |
| Uses AWS, and the video shows it | AWS SAM template, AWS Lambda handler, Amazon DynamoDB Local, AWS SDK v3 (see below) |
| Third-party code credited with a licence that allows use | See [Credits and licences](#credits-and-licences) |
| Team of 1–4 | Team CIPHER, 2 members |

## Where AWS fits

Rows marked **(local)** run today in local mode. The other services are defined in `backend/template.yaml` but have **not been deployed**.

| AWS service | What WinterAid uses it for |
|---|---|
| AWS SAM (open source) **(local)** | Entire backend defined as code in `backend/template.yaml`; local server reads its routes |
| Amazon DynamoDB Local **(local)** | Local mode runs the real handler and transactions against it |
| AWS SDK for JavaScript v3 (open source) **(local)** | All DynamoDB access, conditional writes and transactions |
| Amazon Cognito | Sign-in and role groups: `DONATION_CENTRE`, `SHELTER`, `VOLUNTEER`, `COORDINATOR` |
| Amazon API Gateway (HTTP API) | JWT-protected REST API |
| AWS Lambda (Node.js 24) | All business logic: allocation, claims, ColdWave, routing, simulator |
| Amazon DynamoDB | 7 tables; conditional writes + transactions stop double-allocation of stock |
| Amazon EventBridge Scheduler | Refreshes ColdWave forecast risk every 30 minutes |
| Amazon SNS | Optional email alerts when shelter cold-risk turns severe |
| AWS Amplify (JS library + Hosting) | Cognito auth in the browser and frontend hosting via `amplify.yml` |

---

## Contents

- [The problem](#the-problem)
- [How WinterAid works](#how-winteraid-works)
- [Core capabilities](#core-capabilities)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Repository structure](#repository-structure)
- [Local development](#local-development)
- [Configuration](#configuration)
- [AWS deployment](#aws-deployment)
- [API overview](#api-overview)
- [Testing and verification](#testing-and-verification)
- [Security and privacy notes](#security-and-privacy-notes)
- [Known limitations and future improvements](#known-limitations-and-future-improvements)
- [Team](#team)

## The problem

Winter-relief work often involves several disconnected groups:

- Donation centres record available blankets, jackets and other supplies.
- Shelters submit requests that can change as conditions and donations change.
- Volunteers collect and deliver supplies.
- Coordinators need to understand which needs are urgent and whether deliveries were completed.

When those activities are tracked separately, teams can lose visibility into available stock, duplicate delivery effort, over-promise supplies or miss a shelter whose needs have become more urgent.

## How WinterAid works

WinterAid connects the main relief workflow:

1. A donation centre records available winter supplies.
2. A shelter submits a request with item type, quantity, urgency and location information.
3. ColdWave provides an operational summary of forecast cold exposure for shelters with usable coordinates.
4. The allocation engine compares an urgency-based baseline with an equity-aware recommendation.
5. A volunteer claims an allocation and progresses the delivery through pickup and transit.
6. The handover is verified before the delivery is marked complete.
7. Coordinators can review operational summaries, delivery history and what-if simulations.

The platform supports changing needs during a delivery, including returning surplus stock or rerouting it to another open request.

## Core capabilities

### 1. Inventory and shelter requests

- Record inventory lots for `BLANKET`, `JACKET`, `SWEATER` and `OTHER` items.
- Track total, available, reserved and delivered quantities.
- Create shelter requests with requested quantity and urgency (`CRITICAL`, `HIGH`, `NORMAL` or `LOW`).
- Track open, reserved, fulfilled and surplus quantities as requests and deliveries change.

### 2. Concurrency-safe allocation and claims

The backend uses DynamoDB conditional updates and transactional writes when reserving stock and request quantities. The database is the source of truth for a claim: a competing claim should fail when the required stock or open request quantity is no longer available.

The claim flow also supports idempotency keys so a repeated request can return the original delivery rather than create a second claim. Conflicting or stale claims are returned as conflicts for the client to handle.

### 3. ColdWave Intelligence

ColdWave uses hourly forecast data from the [Open-Meteo Forecast API](https://open-meteo.com/en/docs) to create an operational cold-exposure indicator for monitored shelters.

The current deterministic scoring configuration combines five factors:

| Factor | Weight |
|---|---:|
| Forecast minimum temperature | 35% |
| Forecast minimum apparent temperature | 25% |
| Maximum forecast wind speed | 15% |
| Maximum precipitation probability | 10% |
| Forecast cooling trend | 15% |

The backend requests up to 72 hours of hourly forecast data and assigns a score from 0–100, grouped into `Watch`, `Elevated`, `High` and `Severe` categories. It also records contributing factors, forecast freshness and deterioration information. Forecast snapshots can be refreshed through the API or the scheduled Lambda invocation configured in the SAM template.

**Important:** ColdWave is an operational logistics indicator based on configurable heuristics. It is not an official weather warning, a clinical assessment or a validated prediction of hypothermia. The present scoring summary uses minimum/maximum values across the forecast window; those extrema may occur at different hours. The score should therefore not be interpreted as a single, simultaneous weather condition. The weights and thresholds require further validation before real-world use.

### 4. Equity-aware allocation comparison

The allocation module calculates a priority score from five configurable dimensions:

\[
P = 0.30C + 0.25D + 0.20V + 0.15U + 0.10G
\]

Where:

- **C** — operational cold-risk score
- **D** — deprivation / waiting-time signal
- **V** — aggregate vulnerability indicator
- **U** — request urgency
- **G** — unmet-demand gap

The current equity-aware strategy uses a two-stage allocation process: an initial fair-allocation pass for eligible high-priority requests, followed by progressive allocation of remaining stock. The module compares this strategy with a traditional urgency-based greedy baseline using the same inventory lot and request set.

The comparison currently reports measures including total open demand, allocated units, unmet demand, fulfilment and coverage percentages, shelters reached, unmet-need hours and a Gini coefficient calculated from **shelter-level coverage ratios**.

**Important:** The current Gini measure is not population-weighted and should not be described as individual-level fairness. The scoring weights are initial operational heuristics, not medically or socially validated constants. The engine is decision support: a coordinator should review recommendations and the project should retain an auditable override process before operational use.

### 5. Map, dispatch and route planning

The dispatch functionality brings together locations for donation centres, shelters, volunteers and deliveries. It can identify candidate supply centres and generate multi-stop route suggestions subject to volunteer capacity.

The current route provider uses straight-line Haversine distance and a nearest-neighbour ordering strategy. It does **not** calculate road-network routes, traffic conditions or guaranteed travel times. The interface and demo should describe these as approximate straight-line distances and route suggestions, not live navigation or ETA predictions.

Volunteer profiles include an availability setting, capacity and a location-sharing preference. Location data should only be collected and displayed with appropriate consent and access controls.

### 6. Delivery verification and digital receipts

The delivery workflow supports the following stages:

`CLAIMED → PICKED_UP → IN_TRANSIT → DELIVERED`

Before a delivery can be marked `DELIVERED`, the backend requires a handover code or supported QR payload. The code is generated using HMAC, compared using a timing-safe comparison, expires after a configured period (seven days by default), and is subject to a maximum of five failed attempts before lockout. Delivery state changes and verification events are recorded in audit data. A completed delivery can produce an HMAC-signed receipt record.

This is an application-level verification record. It does not independently prove the physical condition of donated items or replace an in-person safeguarding process.

### 7. Emergency what-if simulator

The simulator provides preset and custom scenarios for exploring changes such as:

- Temperature and forecast conditions
- Blanket and jacket supply
- Shelter demand
- Volunteer availability
- Donation-centre disruption
- Inaccessible shelters or centres

A what-if run evaluates a scenario without applying its simulated stock or demand changes to live operational records. Users can save scenarios to simulation history for later comparison. Saved simulations are application records and should be labelled as simulated results in reports and demonstrations.

### 8. Operational dashboard and audit views

The frontend includes operations, inventory, requests, matching, deliveries, ColdWave, dispatch and simulator screens. The backend exposes summary, integrity and delivery-audit endpoints. Each endpoint enforces role and ownership rules in the backend; see [Security and privacy notes](#security-and-privacy-notes).

---

## Architecture

The backend infrastructure is defined in `backend/template.yaml` using AWS Serverless Application Model (SAM). The template defines a Cognito user pool, an authenticated API Gateway HTTP API, one Lambda function, seven DynamoDB tables, a scheduled forecast refresh role and schedule, and an optional SNS email-alert topic and subscription.

```mermaid
flowchart TB
    subgraph Client[Client application]
        FE[React + TypeScript + Vite]
        AUTH[AWS Amplify Auth library]
        FE -->|Sign in / refresh session| AUTH
    end

    COG[AWS Cognito User Pool\nDONATION_CENTRE · SHELTER\nVOLUNTEER · COORDINATOR]
    AUTH --> COG
    FE -->|HTTPS + Cognito JWT| API[Amazon API Gateway\nHTTP API + JWT authorizer]
    API --> FN[AWS Lambda\nNode.js 24.x]

    FN --> INV[(DynamoDB: Inventory)]
    FN --> REQ[(DynamoDB: Requests)]
    FN --> DEL[(DynamoDB: Deliveries)]
    FN --> RISK[(DynamoDB: RiskSnapshots)]
    FN --> VOL[(DynamoDB: Volunteers)]
    FN --> SIM[(DynamoDB: Simulations)]
    FN --> AUD[(DynamoDB: DeliveryAudit)]

    EB[Amazon EventBridge Scheduler\nEvery 30 minutes] -->|Invoke refresh| FN
    FN -->|Forecast request| MET[Open-Meteo Forecast API]
    FN -. optional alert .-> SNS[Amazon SNS topic\nOptional email subscription]
```

### AWS resources defined by the SAM template

| Resource | Purpose |
|---|---|
| Amazon Cognito User Pool and Client | User authentication and JWT issuance |
| Cognito groups | `DONATION_CENTRE`, `SHELTER`, `VOLUNTEER`, `COORDINATOR` |
| API Gateway HTTP API | Authenticated HTTP endpoints; `/health` is configured without an authorizer |
| AWS Lambda | Backend request handling and scheduled ColdWave refresh |
| DynamoDB `Inventory` | Donation lots and inventory quantities |
| DynamoDB `Requests` | Shelter requests and demand state |
| DynamoDB `Deliveries` | Delivery assignments and status |
| DynamoDB `RiskSnapshots` | Cached shelter forecast/risk snapshots |
| DynamoDB `Volunteers` | Volunteer profiles and availability/location preferences |
| DynamoDB `Simulations` | Saved what-if simulation history |
| DynamoDB `DeliveryAudit` | Delivery audit records |
| EventBridge Scheduler | Invokes the ColdWave refresh every 30 minutes |
| Amazon SNS | Optional ColdWave alert topic and email subscription when `AlertEmail` is provided |
| IAM roles and policies | Lambda data access and scheduler invocation permissions |

All seven DynamoDB tables use `PAY_PER_REQUEST` billing in the supplied template. AWS usage may still incur charges; review current AWS pricing and configure billing alerts before deploying.

**Hosting note:** The frontend uses the AWS Amplify JavaScript library for Cognito authentication. The supplied SAM template does not create an Amplify Hosting application or configure frontend CI/CD. The Vite `dist/` output must be hosted separately (for example, through a separately configured static hosting service). The final frontend origin must match the backend `WebOrigin` CORS parameter.

## Technology stack

### Frontend

- React 18
- TypeScript
- Vite
- React Router
- Tailwind CSS
- AWS Amplify Auth
- Leaflet and React-Leaflet for the dispatch map

### Backend

- Node.js ES modules
- Node.js 24.x Lambda runtime in the SAM template
- AWS SDK for JavaScript v3
- DynamoDB Document Client
- Node.js built-in test runner (`node:test`)

### Cloud and external services

- AWS SAM
- Amazon API Gateway HTTP API
- AWS Lambda
- Amazon Cognito
- Amazon DynamoDB
- Amazon EventBridge Scheduler
- Amazon SNS (optional email alerts)
- Open-Meteo Forecast API
- Moto server for local DynamoDB-backed integration testing

---

## Repository structure

```text
Winter Hacks/
├── README.md
├── amplify.yml                   # AWS Amplify Hosting build spec (builds frontend/)
├── docs/
│   ├── ARCHITECTURE.md            # Components, data model, access rules
│   ├── SUBMISSION.md              # Hackathon write-up
│   ├── DEMO_SCRIPT.md             # < 3 min video shot list
│   ├── DEPLOY_BACKEND.md          # SAM deploy commands
│   ├── DEPLOYMENT_CHECKLIST.md    # End-to-end deploy and test checklist
│   ├── FRONTEND_SETUP.md          # Frontend env setup
│   └── QUICK_START.md
├── backend/
│   ├── template.yaml              # AWS SAM infrastructure
│   ├── handler.mjs                # API Gateway and scheduled-event handler
│   ├── core.mjs                   # Inventory, requests, claims and deliveries
│   ├── allocator.mjs              # Traditional and equity-aware allocation
│   ├── coldwave.mjs               # Open-Meteo integration and risk scoring
│   ├── routing.mjs                # Map data, dispatch and route suggestions
│   ├── simulator.mjs              # What-if simulation engine
│   ├── local-server.mjs           # Local API server (demo mode, DynamoDB Local)
│   ├── seed-demo.mjs / reset-demo.mjs  # Demo data scripts
│   ├── *.test.mjs                 # node:test suites (incl. authorization.test.mjs)
│   ├── test-helpers.mjs           # In-memory DB and JWT event helpers for tests
│   ├── test.mjs + mock_server.py  # Moto-backed workflow test
│   └── package.json
└── frontend/
    ├── src/
    │   ├── components/            # Shared app shell and protected routes
    │   ├── features/              # One folder per product feature
    │   ├── lib/                   # Auth, API client and types
    │   ├── App.tsx
    │   └── main.tsx
    ├── .env.example
    ├── package.json
    └── vite.config.ts
```

---

## Local development

### Quick start: full app locally, no AWS account (demo mode)

Runs the **same Lambda handler** behind a small local server (`backend/local-server.mjs`) with **Amazon DynamoDB Local** in Docker. API routes are read from `template.yaml`, so local and AWS expose the same API. Cognito is replaced by a role picker; ColdWave still calls the live Open-Meteo API.

Needs Docker Desktop running and Node.js 24.

```powershell
cd backend
npm ci
npm run local:db      # start DynamoDB Local (in-memory) on port 8000
npm run seed:local    # create tables and synthetic Delhi demo data through the API handler
npm run local         # API on http://127.0.0.1:3001
```

In a second terminal:

```powershell
cd frontend
npm ci
Set-Content .env.local "VITE_DEMO_MODE=true`nVITE_API_URL=http://localhost:3001"
npm run dev           # http://localhost:5173, choose a role to sign in
```

Reset demo data: run `npm run local:db` then `npm run seed:local` again (the database is in-memory). Use a separate browser window (or incognito) to sign in as a second user, e.g. two volunteers for the concurrent-claim demo.

Demo mode trusts unsigned tokens and binds to 127.0.0.1 only. Never set `VITE_DEMO_MODE` in a hosted build.

### Available scripts

| Where | Script | What it does |
|---|---|---|
| `backend/` | `npm test` | All `node:test` suites (in-memory DB, no Docker needed) |
| `backend/` | `npm run local:db` / `local:db:stop` | Start (fresh, in-memory) / stop DynamoDB Local in Docker on port 8000 |
| `backend/` | `npm run seed:local` | Create tables and synthetic demo data through the handler |
| `backend/` | `npm run local` | Local API on `http://127.0.0.1:3001` |
| `backend/` | `npm run test:moto` | Optional workflow test against a Moto mock server |
| `frontend/` | `npm run dev` | Vite dev server on `http://localhost:5173` |
| `frontend/` | `npm run lint` | ESLint, fails on any warning |
| `frontend/` | `npm run build` | Type-check and production build to `dist/` |

### Prerequisites

- Node.js 24 recommended to match the Lambda runtime; Vite frontend tooling supports Node.js 18 or later.
- npm.
- Python 3 and pip (only for the Moto-backed test server).
- AWS CLI and AWS SAM CLI (only for AWS deployment).

### 1. Backend dependencies and unit tests

```bash
cd backend
npm ci
npm test
```

The `npm test` script runs the ColdWave, allocation, routing, simulation, delivery verification, local-server and authorization suites using Node's built-in test runner (34 tests).

### 2. Moto-backed core workflow test (optional)

Install Moto:

```bash
python -m pip install "moto[server]"
```

Start the mock DynamoDB server in the first terminal:

```bash
cd backend
python mock_server.py
```

In a second terminal, run:

```bash
cd backend
npm ci
npm run test:moto
```

The mock server listens on `http://127.0.0.1:5055`. The workflow test creates its own three core tables (`Inventory`, `Requests` and `Deliveries`). Restart the mock server before repeating this test. Moto is a local test double; it does not prove real AWS concurrency or deployment behaviour. The code comments also note that parallel transaction behaviour should be checked against a real DynamoDB environment before relying on it operationally.

### 3. Frontend dependencies and development server

```bash
cd frontend
npm ci
```

Then configure the environment file as described below and start Vite:

```bash
npm run dev
```

The development server is configured for `http://localhost:5173`.

---

## Configuration

### Frontend environment variables

Copy the example file:

```bash
cd frontend
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

Set the values for the deployed Cognito user pool and API:

```dotenv
VITE_USER_POOL_ID=your-cognito-user-pool-id
VITE_USER_POOL_CLIENT_ID=your-cognito-app-client-id
VITE_AWS_REGION=ap-south-1
VITE_API_URL=https://your-api-id.execute-api.ap-south-1.amazonaws.com
```

Only public client configuration belongs in `VITE_` variables. Vite embeds `VITE_` values into the browser build. **Never put AWS credentials, HMAC signing secrets, private API keys or other secrets in the frontend environment file.**

### Backend / SAM parameters

The supplied SAM template defines these deployment parameters:

| Parameter | Purpose |
|---|---|
| `CodeSecret` | Secret used for HMAC handover-code and receipt-signature generation; provide a strong secret and keep it private |
| `WebOrigin` | Exact frontend origin allowed by API CORS; defaults to `http://localhost:5173` |
| `AlertEmail` | Optional email address for ColdWave SNS notifications; leave empty to omit the email subscription |

The SAM template injects table names, `CODE_SECRET`, and `REQUIRE_CODE=true` into the Lambda environment. The default handover-code lifetime in the backend is seven days and the failed verification limit is five attempts.

Do not commit `.env`, `samconfig.toml`, AWS credentials or generated secrets. The repository ignore rules are intended to exclude local environment files and SAM build output; review `git status` before committing.

---

## AWS deployment

> Deployment has **not been verified** for the supplied repository snapshot. The following is a deployment path defined by the source configuration, not a claim that resources are already running.

### 1. Configure AWS access

Install and configure the AWS CLI for an account and region you are authorized to use. Review AWS costs and permissions first. The template creates billable cloud resources, including DynamoDB tables, a Lambda function, an HTTP API, scheduler resources and potentially an SNS topic/subscription.

### 2. Build and deploy the backend

```bash
cd backend
npm ci
sam build
sam deploy --guided
```

During guided deployment:

- Choose a stack name, for example `winteraid-backend`.
- Select the target AWS region, for example `ap-south-1`.
- Supply a strong `CodeSecret` when prompted.
- Set `WebOrigin` to the frontend origin (use `http://localhost:5173` for local development initially).
- Set `AlertEmail` only if email alerts are needed. An SNS email subscription normally requires recipient confirmation.
- Review the change set and IAM role creation prompts before approving deployment.

After deployment, record the stack outputs:

- `ApiUrl`
- `UserPoolId`
- `ClientId`

Do not publish secret values or credentials in the README, screenshots or source control.

### 3. Create and assign Cognito users

The template creates these Cognito groups:

- `DONATION_CENTRE`
- `SHELTER`
- `VOLUNTEER`
- `COORDINATOR`

Create test users in the deployed user pool through the Cognito console or an authorized administrative workflow, and assign each user to the appropriate group. Do not place shared demo passwords in this repository. Use unique temporary credentials and rotate or delete test accounts after a demonstration.

### 4. Configure and build the frontend

Set the frontend `.env` values using `UserPoolId`, `ClientId`, `ApiUrl` and the deployed region from the SAM outputs.

```bash
cd frontend
npm ci
npm run build
```

Host the frontend with **AWS Amplify Hosting**: in the Amplify console choose *Deploy an app* → GitHub → this repo, branch `main`. Amplify reads the root `amplify.yml` (app root `frontend`). Add the four `VITE_*` variables under *Environment variables*, then add a rewrite rule `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>` → `/index.html` (200) so React Router deep links work. After hosting, update `WebOrigin` to the exact deployed frontend origin and redeploy the backend if necessary.

### 5. Verify the deployed system

Before presenting the project as live, verify all of the following in the target AWS account:

- The stack deployment completed successfully.
- The API `/health` endpoint responds.
- Cognito sign-in returns a valid JWT for each test role.
- Protected API endpoints reject missing or invalid JWTs.
- Inventory and request records persist in the expected DynamoDB tables.
- Two competing claims cannot over-allocate stock in real DynamoDB.
- EventBridge invokes the ColdWave refresh Lambda on schedule.
- Open-Meteo failures and stale forecast data are handled as expected.
- SNS alerts work only when configured and the email subscription is confirmed.
- Delivery verification, audit records and digital receipts work end to end.

### 6. Clean up staging resources

When the environment is no longer needed, review the stack and its data-retention implications, then remove the stack using SAM:

```bash
cd backend
sam delete --stack-name winteraid-backend
```

Confirm the stack name and AWS region before deleting. Export any test evidence or data you need to retain first.

---

## API overview

The API is implemented in `backend/handler.mjs`. API Gateway uses a Cognito JWT authorizer by default; `/health` is explicitly configured without an authorizer.

| Area | Representative endpoints | Purpose |
|---|---|---|
| Health | `GET /health` | Unauthenticated health response |
| Inventory | `GET/POST /inventory`, `GET /inventory/{id}/matches`, `GET /inventory/{id}/allocation` | Inventory lots, matches and allocation comparison |
| Requests | `GET/POST /requests`, `PATCH /requests/{id}/need`, `PATCH /requests/{id}/location` | Shelter demand and updates |
| Deliveries | `GET /deliveries/my`, `POST /deliveries/claim`, `POST /deliveries/{id}/stage`, `POST /deliveries/{id}/verify` | Claims, status changes and handover verification |
| Delivery management | `POST /deliveries/{id}/reroute`, `POST /deliveries/{id}/return`, `GET /deliveries/{id}/receipt` | Rerouting, surplus return and receipts |
| ColdWave | `GET /risk/overview`, `GET /risk/shelters`, `GET /risk/forecast/{shelterId}`, `POST /risk/refresh` | Forecast risk and refresh operations |
| Dispatch | `GET /map/overview`, `GET /dispatch/tasks`, `POST /dispatch/route`, `POST /dispatch/route/claim` | Map data and dispatch planning |
| Volunteers | `GET/PATCH /volunteers/me` | Volunteer profile and availability |
| Simulator | `GET /simulations/presets`, `GET /simulations`, `POST /simulations/run`, `POST /simulations` | Presets, what-if runs and saved scenario history |
| Operations | `GET /dashboard/summary`, `GET /integrity`, `GET /audit/deliveries` | Summary, reconciliation and audit information |

The table is a quick orientation, not a substitute for the route definitions and authorization logic in `handler.mjs`.

---

## Testing and verification

### Automated test suites

Run from `backend/` after installing dependencies:

```bash
npm test
```

The configured suites cover:

- Allocation scoring, comparison metrics and allocation behaviour
- ColdWave parsing, risk scoring, caching and upstream API error cases
- Dispatch map data, nearest-neighbour routing and volunteer location preferences
- Simulation validation, presets and isolated what-if scenarios
- Delivery verification, expiry, attempt limits and concurrent completion cases
- Local server routing and demo-token handling
- Authorization: 401/403/404 responses, per-centre and per-shelter scoping, ownership of writes

The tests include in-memory/fake database behaviour for many business-logic cases. The Moto-backed test is separate. Neither local tests nor Moto establish the correctness of a production deployment; test critical DynamoDB transaction and IAM behaviour in an isolated AWS staging environment.

### Current snapshot verification notes

Latest local checks:

| Check | Result in supplied snapshot | Explanation |
|---|---|---|
| Frontend `npm run lint` | **Pass** (20 Dec 2026) | 0 errors, 0 warnings, no `eslint-disable` comments. |
| Frontend `npm run build` | **Pass** (20 Dec 2026) | `tsc && vite build` succeeds; one bundle-size warning. |
| Backend `npm test` | **Pass** (20 Dec 2026) | 34 tests, 0 failures. |
| AWS deployment | **Not verified** | AWS account could not be activated. |
| Live end-to-end workflow | **Not verified** | Requires a configured backend, Cognito users, frontend environment and successful integration testing. |

Update this table when checks are rerun. Only mark a check as passing after preserving the command output or another reproducible verification record.

---

## Security and privacy notes

WinterAid is a prototype and should not be used to store sensitive shelter or beneficiary information until the following issues have been reviewed and addressed.

- The HTTP API uses a Cognito JWT authorizer. The handler also rejects any call without a user id (401) and checks the role on every route except `/health` (403, deny by default).
- Records are scoped by owner. A donation centre sees and audits only its own lots, a shelter sees only its own requests, and a volunteer can change only deliveries assigned to them. Another organisation's lot returns 404, so its existence is not revealed. Simulations are coordinator-only, and the map/dispatch view (which shows volunteer locations) is not available to shelters. The full matrix is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#5-authorization-model-enforced-in-handlermjs); `backend/authorization.test.mjs` tests it.
- An "organisation" is one Cognito user. Multi-user organisations are not modelled.
- **Local demo mode has no real identity check:** the role picker sends an unsigned token that the local server accepts. It binds to 127.0.0.1 and is only for demonstration.
- Dashboard and ColdWave risk data are aggregates and visible to all four roles.
- The frontend shows each role only the pages it can use (`frontend/src/lib/roles.ts`) and redirects other addresses to the dashboard. This is a usability layer; all security enforcement stays in the backend.
- Keep `CodeSecret` private, use least-privilege IAM, and do not log JWTs, handover codes or sensitive location data.
- Collect volunteer location only with clear consent and provide a way to stop sharing it.
- Use synthetic demonstration records unless the project has appropriate consent, access controls, retention rules and operational approval for real records.

This section is a development checklist, not a security certification or a statement that the application has passed a formal penetration test.

## Known limitations and future improvements

1. **AWS verification:** deploy to an isolated staging account and verify Cognito, API Gateway, Lambda, all DynamoDB tables, EventBridge and optional SNS behaviour.
2. **Organisations:** support several users per organisation (one Cognito user is one organisation today) and replace local demo tokens with Cognito in any shared environment.
3. **ColdWave validation:** evaluate scoring thresholds and time-aligned forecast features against a documented historical or synthetic test set. Keep the operational disclaimer visible.
4. **Allocation evaluation:** compare both strategies with the same datasets and constraints; add population-weighted coverage metrics before making claims about fairness for individuals.
5. **Routing:** integrate a road-network routing service if real road distance and ETA are required; otherwise continue labelling results as straight-line estimates.
6. **Impact reporting:** calculate demo outcomes from application records and clearly label simulated or synthetic results. Do not claim real-world impact without field validation.
7. **Operational readiness:** add CloudWatch alarms, log retention, API throttling, DynamoDB backups (none are in the template today), incident handling and a documented privacy review before real deployment.

## Team

**Team CIPHER**

- Rohan Yelapure — Backend and AWS infrastructure
- Yash Gaikwad — Frontend and integration

---

## AI tools used

As the hackathon rules require, we disclose the AI coding tools we used: **Claude Code (Anthropic)** helped with the code, tests and documentation. The team reviewed and tested everything committed.

## Credits and licences

WinterAid's own code was written during the event. It uses these third-party projects, data and services:

| Project / data | Used for | Licence |
|---|---|---|
| [AWS SAM](https://aws.amazon.com/serverless/sam/) | Infrastructure as code (`template.yaml`) | Apache-2.0 |
| [AWS SDK for JavaScript v3](https://github.com/aws/aws-sdk-js-v3) | DynamoDB and SNS access | Apache-2.0 |
| [Amazon DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html) | Local database (Docker image `amazon/dynamodb-local`) | Amazon DynamoDB Local licence |
| [AWS Amplify JS](https://github.com/aws-amplify/amplify-js) | Cognito sign-in in the browser | Apache-2.0 |
| [React](https://react.dev/), [React Router](https://reactrouter.com/) | Frontend UI and routing | MIT |
| [Vite](https://vitejs.dev/), [Tailwind CSS](https://tailwindcss.com/), [TypeScript](https://www.typescriptlang.org/) | Build and styling | MIT / MIT / Apache-2.0 |
| [Leaflet](https://leafletjs.com/) | Dispatch map | BSD-2-Clause |
| [React Leaflet](https://react-leaflet.js.org/) | React bindings for Leaflet | Hippocratic-2.1 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Map tiles (attribution shown on the map) | ODbL, © OpenStreetMap contributors |
| [Open-Meteo](https://open-meteo.com/) | Weather forecasts for ColdWave | Data under CC BY 4.0 |
| [Sora](https://fonts.google.com/specimen/Sora), [Manrope](https://fonts.google.com/specimen/Manrope) (Google Fonts) | Typography | SIL Open Font License 1.1 |
| [Moto](https://docs.getmoto.org/) | Optional mock-DynamoDB test | Apache-2.0 |

