# WinterAid — Demo Video Script (target 2:30, local mode)

**WeMakeDevs Winter Hacks 2026 × AWS Builder Center · Team CIPHER · Blanket Run**

Judges score five things: **idea and impact, AWS integration, design and usability, execution, and the video itself**. Each shot below is tagged with the criterion it covers. The video shows the app **running locally**, and the narration says so honestly.

About 340 spoken words, at a calm pace of about 140 words a minute. **Bold lines are what you say.** *Italic lines are what you do.*

---

## Setup (do once, before recording)

1. Start Docker Desktop and wait until it shows "running".
2. Open terminal 1 in `backend/` and run these three commands:
   - `npm run local:db`
   - `npm run seed:local`
   - `npm run local`

   Leave the last one running.
3. Open terminal 2 in `frontend/` and run `npm run dev`. Leave it running.
4. Browser: open `http://localhost:5173` and set the zoom to 110 %. Hide the bookmarks bar and close personal tabs.
5. In your editor, keep `backend/template.yaml` open.
6. Recorder: OBS at 1080p, with the microphone tested.
7. **Record each scene as its own clip, then cut them together.** Role switching (Sign out, then Choose a role) happens off camera.
8. Before the final take, reset the data: in terminal 1 press Ctrl+C, run `npm run local:db` and `npm run seed:local`, then run `npm run local` again.

---

## Script

### 0:00 – 0:18 · Hook and problem *(idea and impact)*
*Show the landing page at `/`. Scroll slowly from the hero section to "How it works".*

**"Every winter, donation centres collect blankets and jackets, night shelters need them, and volunteers carry them across the city — usually coordinated over chat groups and spreadsheets. Stock gets promised twice, the most urgent shelter gets missed, and nobody can prove a delivery arrived. This is WinterAid, our take on the Blanket Run idea."**

### 0:18 – 0:38 · Architecture and AWS *(AWS integration, honesty)*
*Show `template.yaml` in the editor and scroll through the resources. Then show terminal 1 with "WinterAid local API … 38 routes".*

**"The backend is defined with AWS SAM: Cognito with four role groups, an HTTP API with a JWT authorizer, one Node 24 Lambda, seven DynamoDB tables, EventBridge Scheduler and SNS. Our AWS account couldn't be activated in time, so today it runs locally — the exact Lambda handler, on Amazon DynamoDB Local, with the routes read straight from this template. Sign-in is a local role picker instead of Cognito."**

### 0:38 – 1:00 · Four roles, one workflow *(design and usability)*
*Click "Get started". The role picker appears.*
*Choose **Old Delhi Night Shelter**. Show **My requests**, then the **New request** form. Show the fields without submitting.*
*Cut. Choose **Delhi Central Donation Centre** and show **My stock**.*

**"There are four roles: shelters, donation centres, volunteers and coordinators. A shelter posts what it needs — item, quantity, urgency and location. A centre logs donated stock. Each role sees only its own pages, and the backend enforces that too: a centre only ever sees its own lots, and a shelter only its own requests."**

### 1:00 – 1:30 · Fair allocation and race-safe claims *(execution, the technical highlight)*
*Cut. Choose **Asha (volunteer)**, open **Find stock**, then **Find matches** on the Delhi **Blanket** lot (150).*
*Point at the "Traditional vs WinterAid Equity" table and the shelter coverage bars.*

**"Instead of first-come-first-served, WinterAid ranks shelters on forecast cold risk, waiting time, vulnerability, urgency and unmet need, and compares that with a plain greedy baseline on the same stock."**
*Read the real numbers on screen, e.g. "4 shelters reached instead of 2".*

*Scroll down. Select Old Delhi Night Shelter and click **Race test (5 concurrent claims)**.*

**"Now five claims hit the same stock at the same moment. A single DynamoDB transaction with conditional writes lets exactly one win — the others are refused. Stock can never go negative or be promised twice."**
*Point at the "1 accepted, 4 refused" message.*

### 1:30 – 1:58 · Verified handover *(execution, trust)*
*Open **My pickups** and the new delivery. Click **Mark as PICKED UP**, then **Mark as IN TRANSIT**.*
*Cut. Choose **Old Delhi Night Shelter**, open **Incoming deliveries** and the same delivery. Show the 6-digit code.*
*Cut. Choose **Asha**, open the delivery, type a wrong code (shows "4 attempts remaining"), then type the real code.*

**"The delivery only completes when the shelter's handover code matches. The code is HMAC-based, expires after seven days, and locks after five wrong tries. Once verified, the volunteer gets a signed digital receipt, and every step is in an append-only audit trail."**
*Point at the receipt card and the audit trail.*

### 1:58 – 2:18 · Winter-specific intelligence *(idea and impact)*
*Cut. Choose **Relief Coordinator** and open **ColdWave Radar**. Point at the cards and Recommended Actions.*
*Then briefly show **Map & Dispatch** (the map with centres, shelters and volunteers).*

**"ColdWave pulls live 72-hour Open-Meteo forecasts and scores each shelter's cold exposure from zero to a hundred — it's an operational indicator, not an official warning. On the dispatch map, volunteers get straight-line route suggestions to the shelters that need help most."**

### 2:18 – 2:30 · Close *(impact)*
*Open the **Emergency Simulator**, run the **Severe Cold Wave** preset, and briefly show the comparison chart. End on the dashboard or the landing page, with the GitHub URL on screen.*

**"Coordinators can even test a cold snap before it hits, without touching live stock. WinterAid: fair, race-safe, verifiable winter relief — built for AWS. The code, tests and write-up are on GitHub. Thank you."**

---

## Timing safety

- **Running long?** Cut the simulator part of the close first, then the map shot in the ColdWave scene.
- **Running short?** Add 5 seconds showing **Run integrity check** as the centre ("Checked 2 records: 0 mismatches").
- The maximum allowed is 3:00, and 2:30 leaves room for a title card.

## Honesty rules (judges notice)

- Never say "deployed on AWS", "live on AWS" or "in production". Say: **"defined for AWS with SAM, running locally on DynamoDB Local."**
- Read numbers off the screen. Don't invent impact figures; all data is synthetic.
- Routes are straight-line suggestions, not road navigation.
- Simulator output is simulated. Say so if you show it.
- Claim only as the **volunteer**. The dispatch page also shows Claim buttons to centres, but the backend refuses them.

## Backup for the race shot

If the race-test message doesn't appear, run `npm test` in `backend/` on screen instead. Point at `concurrent delivery completion executes exactly once`, and say it's the automated test.

## Upload checklist

- [ ] Total length ≤ 3:00 (aim for 2:30)
- [ ] YouTube visibility set to **Public** or **Unlisted**
- [ ] Title: "WinterAid — Winter Hacks 2026 (Blanket Run) | Team CIPHER"
- [ ] Description includes the repo link: https://github.com/Yash-kitcoek/Winter-Hacks
- [ ] Video link pasted into the submission form, along with the write-up from `docs/SUBMISSION.md`
