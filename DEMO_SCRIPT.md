# WinterAid - 3-Minute Demo Script

**For Judges: WeMakeDevs × AWS Builder Center**  
**Team CIPHER**

---

## Pre-Demo Setup (Before Judges Arrive)

### 1. Reset & Seed Data (5 min before demo)

```powershell
cd backend

# Clean existing data
$env:INV="winteraid-backend-Inventory-XXXXXXXXX"  # Replace with actual table name
$env:REQ="winteraid-backend-Requests-XXXXXXXXX"
$env:DEL="winteraid-backend-Deliveries-XXXXXXXXX"
node reset-demo.mjs

# Seed fresh demo data
node seed-demo.mjs
```

### 2. Prepare Browser Tabs

- **Tab 1 (Donation Centre):**  
  Login: `centre@example.com` / `WinterAid2026!`  
  Navigate to: Dashboard

- **Tab 2 (Shelter):**  
  Login: `shelter@example.com` / `WinterAid2026!`  
  Navigate to: Requests

- **Tab 3 (Volunteer):**  
  Login: `volunteer@example.com` / `WinterAid2026!`  
  Navigate to: Inventory

- **Tab 4 (Incognito - for race test):**  
  Login: `coordinator@example.com` / `WinterAid2026!`  
  Navigate to: Inventory

---

## Demo Flow (3 Minutes)

### Part 1: Problem Statement (30 seconds)

**Opening:**
> "WinterAid solves the coordination challenge during winter emergencies. When multiple donation centres have supplies, and multiple shelters have urgent needs, how do we ensure fair allocation and prevent double-booking?"

**Show: Dashboard (Tab 1)**
- Point to: "5 inventory lots, 580 total items available"
- Point to: "8 shelter requests, 550 total demand"
- **Key insight:** "More demand than supply → need smart allocation"

---

### Part 2: Equity Allocation Algorithm (60 seconds)

**Narration:**
> "Traditional systems use first-come-first-served. WinterAid uses a 5-factor equity algorithm."

**Show: Matching Flow (Tab 3)**

1. **Click Inventory → "Delhi Central Library" (150 Blankets)**
2. **Click "Find Matches"**
3. **Point to ranking:**
   - 🔴 Old Delhi Night Shelter (CRITICAL, 120 qty) → **Priority: 0.87**
   - 🟠 Kashmere Gate (HIGH, 100 qty) → **Priority: 0.74**
   - 🟡 Anand Vihar (MEDIUM, 80 qty) → **Priority: 0.62**
   - 🟢 Mayur Vihar (LOW, 50 qty) → **Priority: 0.48**

**Explain Formula:**
> "30% criticality, 25% demand-fit, 20% vulnerability, 15% urgency, 10% geography. CRITICAL needs rank first, but we also balance demand-fit to avoid waste."

**Show: Allocation Comparison (if time)**
- Click "Comparison" tab
- **Point out:** "Equity vs Proximity vs Greedy algorithms visualized"

---

### Part 3: Race Condition Handling (60 seconds) ⚠️ CRITICAL DEMO

**Narration:**
> "The key innovation: atomic transactions prevent over-allocation when two volunteers claim the same stock simultaneously."

**Setup:**
1. **Tab 3 (Volunteer):** Navigate to Inventory → Delhi Central Library (150 Blankets) → Matches
2. **Tab 4 (Coordinator - Incognito):** Same path

**Live Demo:**
3. **Both tabs:** Position claim dialogs next to each other
4. **Tab 3:** Enter `claimKey: "demo-claim-rohan"`, qty: 50, select Old Delhi Shelter
5. **Tab 4:** Enter `claimKey: "demo-claim-yash"`, qty: 50, select Kashmere Gate Shelter
6. **Click BOTH "Claim" buttons simultaneously** (countdown: 3, 2, 1, GO!)

**Expected Result:**
- ✅ **One tab:** "Delivery created successfully" (201)
- ❌ **Other tab:** "409 Conflict - Insufficient quantity available. Max claimable: 50 (or 0)"

**Verify:**
7. **Refresh Inventory page** → `availableQty = 100 or 50` (NOT negative!)
8. **Show Deliveries page** → Only 1 delivery created (no duplicates)

**Key Message:**
> "DynamoDB conditional writes ensure only one claim succeeds. No over-allocation, no duplicate deliveries. This is production-grade concurrency handling."

---

### Part 4: Verified Delivery & Digital Receipt (30 seconds)

**Narration:**
> "Accountability through verification: shelters generate handover codes, volunteers enter them on-site."

**Show:**

1. **Tab 3 (Volunteer):** 
   - View delivery detail
   - Update stage: **PICKED_UP** → **IN_TRANSIT**

2. **Tab 2 (Shelter):**
   - Navigate to Deliveries
   - View same delivery
   - **Show 6-digit handover code** (e.g., `487392`)

3. **Tab 3 (Volunteer):**
   - Click "Verify Delivery"
   - Enter handover code from shelter
   - Submit

4. **Show Digital Receipt:**
   - Delivery status: **DELIVERED** ✓
   - **Point to HMAC signature:** `abc123def456...`
   - Explain: "Cryptographically signed receipt. Can't be forged or tampered with."

**Key Message:**
> "HMAC-signed receipts prove delivery authenticity. Full audit trail in DynamoDB."

---

## Bonus Features (If Time Remains)

### ColdWave Intelligence (Optional - 30 seconds)

**Show:**
- Navigate to "ColdWave Radar"
- **Point out color-coded risk:**
  - 🔴 Red: High risk (temp < -2°C)
  - 🟡 Yellow: Medium risk (0-5°C)
  - 🟢 Green: Low risk (>5°C)

- Click on a high-risk shelter → Show 7-day forecast chart
- **Explain:** "Open-Meteo API refreshes forecasts every 30 minutes via EventBridge Scheduler"

### Emergency Simulator (Optional - 30 seconds)

**Show:**
- Navigate to "Emergency Simulator"
- Run "Sudden Cold Snap" preset
- **Show comparison chart:**
  - Equity Algorithm: 85% fairness
  - Proximity-Only: 62% fairness
  - Greedy (largest first): 58% fairness

- **Explain:** "Coordinators can test 'what-if' scenarios before real emergencies"

---

## Key Metrics to Highlight

**During Demo, Mention:**

✅ **Zero negative inventory** after race condition test  
✅ **Sub-250ms API responses** (check Network tab F12)  
✅ **5-factor equity formula** (not just first-come-first-served)  
✅ **HMAC-verified receipts** (tamper-proof audit trail)  
✅ **Atomic DynamoDB transactions** (production-grade concurrency)  
✅ **Role-based authorization** (Cognito groups enforce permissions)  

---

## Q&A Preparation

### Expected Questions & Answers

**Q: How does the equity algorithm work?**  
A: 5-factor weighted score:
- **Criticality (30%):** CRITICAL > HIGH > MEDIUM > LOW
- **Demand-fit (25%):** How well supply matches request qty (avoid waste)
- **Vulnerability (20%):** Shelter population, cold exposure
- **Urgency (15%):** Waiting time
- **Geography (10%):** Distance proximity

This prevents both over-allocation to low-need shelters and under-allocation to dispersed shelters.

---

**Q: What if a volunteer's route changes mid-delivery?**  
A: Re-routing feature: Shelters can reduce their need mid-flight. Surplus is marked and automatically re-matched to other requests. The allocation algorithm recalculates priorities dynamically.

---

**Q: How do you prevent fraud?**  
A: 3 layers:
1. **Cognito group-based authorization:** Only shelters can create requests, only volunteers can claim deliveries
2. **HMAC-signed delivery receipts:** Cryptographic signatures prevent tampering
3. **Audit trail:** DeliveryAudit table tracks all state changes with timestamps

---

**Q: What's the cost to run this?**  
A: 
- **Demo (hackathon):** $0 on AWS Free Tier
- **Production (1000 shelters, 10K requests/month):** ~$10.50/month
  - DynamoDB: ~$5
  - Lambda: ~$2
  - API Gateway: ~$3.50
  - Amplify: $0 (CDN only, within free tier)

---

**Q: Why DynamoDB over RDS?**  
A: 
1. **Atomic transactions:** Conditional writes are simpler in DynamoDB for race conditions
2. **NoSQL flexibility:** Shelter data schemas evolve (new fields, nested objects)
3. **Pay-per-request billing:** Scales to zero (cost-effective for demos)
4. **Low latency:** Single-digit millisecond reads/writes

---

**Q: What AWS services are used?**  
A:
- **Amazon Cognito:** User authentication (4 user groups)
- **API Gateway HTTP API:** REST endpoints (32 routes)
- **AWS Lambda:** Node.js 24.x business logic
- **Amazon DynamoDB:** 7 tables (Inventory, Requests, Deliveries, etc.)
- **AWS Amplify Hosting:** Frontend (React + TypeScript)
- **CloudWatch:** Logs, metrics, alarms
- **EventBridge Scheduler:** ColdWave refresh every 30 min
- **SNS (optional):** Cold wave alert emails

---

## Success Indicators (Checklist During Demo)

**Judges Should Observe:**

✅ Race condition test: 1 success (201), 1 conflict (409)  
✅ No console errors (F12 DevTools)  
✅ Handover verification works (6-digit code accepted)  
✅ Digital receipt displays HMAC signature  
✅ Allocation ranking shows priority scores  
✅ All 3 user roles functional (centre, shelter, volunteer)  
✅ API responses fast (<2 seconds)  

---

## Troubleshooting (During Demo)

| Issue | Quick Fix |
|-------|-----------|
| Login fails | Check .env values, verify user in Cognito |
| 403 Forbidden | User not in correct group → check Cognito groups |
| Race test both succeed | Different claimKeys used? Refresh inventory, retry |
| Handover code invalid | Code expired (5 min timeout) → refresh code |
| CORS error | WebOrigin parameter mismatch → check SAM template |

---

## Closing Statement (15 seconds)

**After Demo:**
> "WinterAid demonstrates production-grade engineering: atomic transactions prevent race conditions, equity algorithms ensure fairness, and verified delivery builds accountability. Built in 2 weeks using AWS serverless services and Claude AI assistance. Thank you!"

**Hand off to Q&A** 🎤

---

## Post-Demo Notes

**What Worked Well:**
- [ ] Race condition test demonstrated clearly
- [ ] Equity ranking visible and understandable
- [ ] Handover verification smooth
- [ ] No technical glitches

**What Could Improve:**
- [ ] ...
- [ ] ...

**Judge Feedback:**
- [ ] ...
- [ ] ...

---

**Demo Duration:** 3 minutes (core) + 1 minute (bonus)  
**Last Rehearsed:** _______________  
**Demo Confidence:** ☐ Ready ☐ Needs practice

**Team CIPHER** | WinterAid v1.0 | Built with AWS + Claude AI
