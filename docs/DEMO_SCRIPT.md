# WinterAid — Demo Video Script (target 2:45, hard limit < 3:00)

**WeMakeDevs Winter Hacks 2026 × AWS Builder Center · Team CIPHER**

Judges see only this video (no live demo). It must show: what WinterAid does, who it is for, and **where AWS fits while it runs**. Features not shown on video are unlikely to be counted.

Judging criteria to hit: idea & impact · built on AWS · design & usability · execution · demo video.

---

## Before recording

**No AWS account yet?** Record in local demo mode (README, *Quick start: full app locally*). Then: reset data with `npm run local:db` + `npm run seed:local`, use the role picker instead of Cognito users, and in the AWS shot show `backend/template.yaml` plus the DynamoDB Local terminal instead of the console. Say plainly: "running locally on DynamoDB Local; the same SAM template deploys it to Lambda, API Gateway, Cognito and DynamoDB." Skip the Amplify URL step.

1. Deploy backend (`docs/DEPLOY_BACKEND.md`) and frontend (Amplify Hosting, see README). Record on the **live Amplify URL**, not localhost — it proves execution.
2. Reset and seed demo data (`backend/reset-demo.mjs`, `backend/seed-demo.mjs` with the real table names from the stack outputs).
3. Create one Cognito user per role (`COORDINATOR`, `DONATION_CENTRE`, `SHELTER`, `VOLUNTEER`). Use passwords that are not committed anywhere.
4. Open browser tabs: one normal window + one incognito window (two roles at once). Open AWS console tabs: CloudFormation stack resources, DynamoDB `Deliveries` table, Lambda CloudWatch logs, EventBridge schedule.
5. Recorder: OBS Studio, 1080p, browser zoom 110–125 %, mic tested. Hide bookmarks bar and personal tabs.
6. Upload to YouTube as **Public** or **Unlisted**. Check length is under 3:00.

---

## Shot list

| Time | Screen | Say (short) |
|---|---|---|
| 0:00–0:20 | Landing page (`/`): hero, then scroll to "Two volunteers, one bundle" | "Every winter, donation centres, night shelters and volunteers coordinate blankets over WhatsApp and spreadsheets. Stock gets double-promised, urgent shelters get missed, deliveries can't be proven. WinterAid puts that whole workflow in one app — for relief coordinators, shelters, donation centres and volunteers." |
| 0:20–0:35 | Architecture diagram (README mermaid) | "It's fully serverless on AWS, defined with AWS SAM: Cognito for role-based sign-in, API Gateway, Lambda, seven DynamoDB tables, EventBridge Scheduler and SNS. Frontend on Amplify Hosting." |
| 0:35–0:55 | Login as coordinator → Dashboard | Show live Amplify URL in address bar. "Coordinator dashboard: open demand vs available stock across centres." |
| 0:55–1:20 | ColdWave Radar → shelter detail modal | "ColdWave pulls 72-hour Open-Meteo forecasts. EventBridge refreshes it every 30 minutes through Lambda. Each shelter gets a 0–100 cold-exposure score from temperature, feels-like, wind, rain and cooling trend." Flash EventBridge schedule tab for 2 s. |
| 1:20–1:50 | Inventory → a lot → Matches → Allocation comparison panel | "Instead of first-come-first-served, WinterAid scores requests on cold risk, waiting time, vulnerability, urgency and unmet gap. Here it's compared with a plain urgency-greedy baseline on the same stock — more shelters reached, lower Gini on coverage." Read the actual numbers on screen. |
| 1:50–2:10 | Two windows side by side: two users claim the same stock | "Two volunteers claim the last stock at once. DynamoDB transactions with conditional writes let exactly one win; the other gets a conflict. No over-allocation." Then show the `Deliveries` table in the DynamoDB console: one row. |
| 2:10–2:30 | Delivery detail: PICKED_UP → IN_TRANSIT → shelter shows handover code → volunteer enters it → DELIVERED + digital receipt | "Delivery is only marked delivered when the shelter's HMAC handover code matches — five wrong tries locks it. Completion produces a signed receipt and audit record." |
| 2:30–2:42 | Emergency Simulator: run a preset, show comparison charts | "Coordinators can run what-if scenarios — a cold snap, a closed centre — without touching live data." |
| 2:42–2:50 | Back to dashboard / closing slide with repo URL | "WinterAid: fair, verifiable winter relief, built on AWS. Thanks!" |

If running long, cut the simulator shot first, then shorten ColdWave.

---

## Honesty rules (judges notice)

- Read numbers from the screen; don't invent percentages.
- Routes are straight-line suggestions, not road navigation. ColdWave is an operational indicator, not an official weather warning.
- Label simulator results as simulated. Use synthetic demo data only.

## Backup for the race-condition shot

If the simultaneous click is hard to capture, record a terminal running:

```powershell
cd backend; node --test verification.test.mjs
```

and point at `concurrent delivery completion executes exactly once`. Say clearly it's the automated test, then show the live single-claim conflict message in the UI.

## Write-up (paste into the submission form)

> **WinterAid** is a serverless winter-relief coordination platform for shelters, donation centres, volunteers and coordinators. It ranks shelter requests with an equity-aware allocator that factors forecast cold exposure (Open-Meteo via a scheduled Lambda), waiting time, vulnerability, urgency and unmet demand, and compares it with a greedy baseline. DynamoDB transactions prevent double-allocation when volunteers claim stock concurrently, and deliveries are completed only after HMAC handover-code verification, producing a signed receipt and audit trail. A what-if simulator lets coordinators test cold snaps and centre closures. Built with AWS SAM, Cognito, API Gateway, Lambda (Node.js 24), DynamoDB, EventBridge Scheduler, SNS and Amplify Hosting; frontend in React + TypeScript + Tailwind + Leaflet.
