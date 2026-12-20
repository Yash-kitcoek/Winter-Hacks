# WinterAid — Submission Write-up

**WeMakeDevs Winter Hacks 2026 × AWS Builder Center · Team CIPHER · Project idea: Blanket Run**

Repository: https://github.com/Yash-kitcoek/Winter-Hacks  
Demo video: https://youtu.be/nfUHbiFH-hI

## Problem

In winter, donation centres collect blankets and jackets, night shelters need them, and volunteers carry them across the city. These groups usually coordinate through chat groups and spreadsheets, which causes three problems:

- The same bundle gets promised to two places.
- A shelter whose need has become urgent gets missed.
- No one can prove a delivery actually reached the shelter.

## Who it is for

| Role | What they do in WinterAid |
|---|---|
| Donation centre | Logs stock and sees where its own lots are going |
| Shelter | Posts needs, updates them, and confirms each handover with a code |
| Volunteer | Claims stock, moves it through pickup and transit, returns or reroutes surplus |
| Relief coordinator | Sees everything, watches cold risk, and runs what-if scenarios |

## Solution and key features

1. **Inventory and requests.** Covers blankets, jackets, sweaters and other items. Requests have four urgency levels, and needs can be raised or lowered while a delivery is under way.
2. **Safe concurrent claims.** A claim updates the lot, the request and the delivery in one DynamoDB transaction with conditions. When two volunteers claim the last stock, exactly one succeeds and the other gets a clear conflict message. Idempotency keys stop double submissions.
3. **Equity-aware allocation.** Requests are ranked on cold risk, waiting time, vulnerability, urgency and unmet gap. The ranking is shown side by side with a plain urgency-first baseline, using the same stock (shelters reached, unmet demand, and the Gini of shelter coverage).
4. **ColdWave.** Live 72-hour Open-Meteo forecasts are turned into a 0–100 cold-exposure score for each shelter. It is an operational indicator, not an official warning.
5. **Verified handover.** A delivery completes only when the shelter's 6-digit code matches. The code is derived with HMAC and compared in constant time, expires after 7 days, and locks after 5 wrong attempts. Each handover produces an audit record and a signed receipt.
6. **Dispatch map.** Shows centres, shelters and volunteers (with consent), and suggests straight-line multi-stop routes.
7. **What-if simulator.** Lets a coordinator model scenarios such as a cold snap or a centre closure without changing live data.
8. **Role-based access.** Each role sees only its own pages. The backend enforces the same rules (details below).

## Technical implementation

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router and Leaflet. Uses the Amplify JS library for Cognito sign-in.
- **Backend:** one Node.js 24 Lambda handler (`backend/handler.mjs`) with 38 routes, built on the AWS SDK v3 DynamoDB Document Client.
- **Infrastructure as code:** `backend/template.yaml` (AWS SAM) defines:
  - a Cognito user pool with 4 groups;
  - an HTTP API with a JWT authorizer;
  - the Lambda function;
  - 7 DynamoDB tables (on-demand);
  - an EventBridge Scheduler job every 30 minutes;
  - an optional SNS alert topic.
- **Authorization:**
  - Every route except `/health` needs a user id (401) and an allowed role (403).
  - Records are scoped to their owner: a centre sees only its own lots, a shelter only its own requests, and a volunteer can change only its own deliveries.
  - Another organisation's lot returns 404, so its existence is not revealed.
  - The full matrix is in [ARCHITECTURE.md](ARCHITECTURE.md).
- **Tests:** 34 `node:test` tests (`cd backend; npm test`). They cover allocation, ColdWave, routing, the simulator, delivery verification, the local server and authorization. Frontend lint passes with 0 warnings, and the production build succeeds.

## How AWS is used (and what is local)

We built WinterAid for AWS. However, **our AWS account could not be activated before the deadline**: sign-up and payment verification were not completed. So the project is **not deployed**, and we make no claim that it runs on AWS today.

What does run today:

- **AWS SAM template.** It is the single source of truth. The local server reads all 38 API routes from it.
- **AWS Lambda handler code.** The exact production handler runs locally behind a small Node HTTP server, which builds the same event shape API Gateway would send.
- **Amazon DynamoDB Local** (Docker). It runs the real conditional writes and `TransactWriteItems` calls through the AWS SDK v3.
- **Mock authentication.** A role picker replaces Cognito. It sends an **unsigned** demo token, and the server listens on 127.0.0.1 only. This is a demonstration convenience, **not identity verification**.
- **EventBridge.** It is not run locally. ColdWave refreshes on demand instead.

To deploy, run `sam build && sam deploy --guided`, then host the frontend with Amplify. This path is written down in the README but has **not been verified**.

## Social impact

- Stock is never promised twice, so volunteers don't waste trips and shelters aren't let down.
- Shelters facing the coldest forecasts and the longest waits rise to the top, instead of whoever asks loudest.
- Handover codes and receipts give donors and coordinators proof that a delivery happened.

All demo data is synthetic. We have **no field deployment and no measured real-world impact**.

## Known limitations

1. The cloud deployment is unverified (see above).
2. One Cognito user stands for one organisation; organisations with several users are not modelled.
3. There are no CloudWatch alarms, log retention, API throttling or backups in the template.
4. Routes are straight-line estimates, not road navigation or ETAs.
5. ColdWave weights and the allocation weights are heuristics that have not been validated. The Gini figure is not population-weighted.
6. List endpoints scan whole tables. That is fine for a demo but needs indexes at scale.

## AI tools used

As the rules require, we disclose that we used **Claude Code (Anthropic)** as an AI coding assistant for code, tests and documentation. The team reviewed and tested everything committed. Third-party libraries and data are credited, with their licences, in the README (*Credits and licences*).

## Team

Team CIPHER: Rohan Yelapure (backend and AWS infrastructure), Yash Gaikwad (frontend and integration).
