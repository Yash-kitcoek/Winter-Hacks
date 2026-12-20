# WinterAid - Deployment Checklist (Phases 2-5)

> **Unverified cloud instructions.** WinterAid has not been deployed to AWS; these steps have not been run end to end. For the working local setup see the README section *Quick start: full app locally*.

**Team CIPHER - Complete Deployment Progress Tracker**

---

## PHASE 2: BACKEND DEPLOYMENT (ROHAN - 60 MIN)

### Prerequisites (10 min)
- [ ] AWS CLI installed (`aws --version`)
- [ ] SAM CLI installed (`sam --version`)
- [ ] AWS credentials configured (`aws sts get-caller-identity`)
- [ ] Code secret generated and saved

### Deployment (20 min)
- [ ] `cd backend && npm install` succeeds
- [ ] `sam build` succeeds
- [ ] `sam deploy --guided` succeeds
- [ ] CloudFormation stack CREATE_COMPLETE
- [ ] **SAVED:** ApiUrl = ___________________________________
- [ ] **SAVED:** UserPoolId = ___________________________________
- [ ] **SAVED:** ClientId = ___________________________________

### Verification (5 min)
- [ ] API health endpoint works: `GET https://xxxxx.execute-api.ap-south-1.amazonaws.com/health`
- [ ] Returns `{"status":"ok"}`
- [ ] 7 DynamoDB tables created (`aws dynamodb list-tables`)

### User Creation (10 min)
- [ ] centre@example.com created with DONATION_CENTRE group
- [ ] shelter@example.com created with SHELTER group
- [ ] volunteer@example.com created with VOLUNTEER group
- [ ] coordinator@example.com created with COORDINATOR group
- [ ] All users have password: <YOUR-DEMO-PASSWORD>
- [ ] Verified: `aws cognito-idp list-users --user-pool-id <POOL>` shows 4 users

### Handoff to Yash
- [ ] Shared ApiUrl with Yash
- [ ] Shared UserPoolId with Yash
- [ ] Shared ClientId with Yash
- [ ] Shared demo credentials with Yash

---

## PHASE 3: FRONTEND CONFIGURATION (YASH - 10 MIN)

### Environment Setup (5 min)
- [ ] Opened `frontend/.env`
- [ ] Updated VITE_USER_POOL_ID with value from Rohan
- [ ] Updated VITE_USER_POOL_CLIENT_ID with value from Rohan
- [ ] Updated VITE_API_URL with value from Rohan
- [ ] VITE_AWS_REGION = ap-south-1
- [ ] Saved `.env` file

### Local Testing (5 min)
- [ ] `npm run dev` starts successfully
- [ ] Browser opens to http://localhost:5173
- [ ] Login page appears
- [ ] Can login with centre@example.com / <YOUR-DEMO-PASSWORD>
- [ ] Redirects to Dashboard after login
- [ ] Dashboard displays (may show zero stats if no data)
- [ ] Navigation menu works
- [ ] No console errors (check F12)

## PHASE 4: END-TO-END TESTING (BOTH - 30 MIN)

### Basic Workflow Test (20 min)

#### Test 1: Inventory Creation
- [ ] Login as: centre@example.com / <YOUR-DEMO-PASSWORD>
- [ ] Navigate to "Add Inventory"
- [ ] Create: 100 Blankets at (28.6139, 77.2090) "Delhi Collection Centre"
- [ ] Submit succeeds
- [ ] Lot appears in Inventory list with availableQty=100

#### Test 2: Request Creation
- [ ] Logout
- [ ] Login as: shelter@example.com / <YOUR-DEMO-PASSWORD>
- [ ] Navigate to "Create Request"
- [ ] Create Request 1: 70 Blankets, HIGH urgency, (28.5244, 77.1855) "Rohini Shelter"
- [ ] Create Request 2: 50 Blankets, CRITICAL urgency, (28.7041, 77.1025) "Pitampura Shelter"
- [ ] Both requests appear in Requests list

#### Test 3: Matching & Allocation
- [ ] Logout
- [ ] Login as: volunteer@example.com / <YOUR-DEMO-PASSWORD>
- [ ] Navigate to Inventory
- [ ] Click "Find Matches" on 100-blanket lot
- [ ] Verify CRITICAL request (Pitampura) ranks first
- [ ] Verify HIGH request (Rohini) ranks second
- [ ] Check priority scores displayed

#### Test 4: Delivery Claim
- [ ] On matches page, claim 50 blankets for Pitampura (CRITICAL request)
- [ ] Use claim key: "test-claim-1"
- [ ] Submit succeeds (201 Created)
- [ ] Delivery appears in "My Deliveries"
- [ ] Delivery stage = CLAIMED
- [ ] Remaining inventory availableQty = 50 (verify on Inventory page)

#### Test 5: Delivery Progression
- [ ] View delivery detail
- [ ] Update stage: PICKED_UP
- [ ] Verify pickedUpAt timestamp appears
- [ ] Update stage: IN_TRANSIT
- [ ] Verify inTransitAt timestamp appears
- [ ] Verify handover code NOT visible (volunteer shouldn't see it yet)

#### Test 6: Handover Code (Shelter)
- [ ] Logout
- [ ] Login as: shelter@example.com / <YOUR-DEMO-PASSWORD>
- [ ] Navigate to Deliveries
- [ ] Find the 50-blanket delivery
- [ ] Verify handover code visible (6 digits)
- [ ] **WRITE DOWN CODE:** ____________

#### Test 7: Verified Delivery
- [ ] Logout
- [ ] Login as: volunteer@example.com / <YOUR-DEMO-PASSWORD>
- [ ] View delivery detail
- [ ] Enter handover code from Test 6
- [ ] Submit verification
- [ ] Verify stage changes to DELIVERED
- [ ] Verify digital receipt appears
- [ ] Verify receipt shows: shelterName, qty, timestamp, HMAC signature

### Race Condition Test (10 min) - CRITICAL!

- [ ] Open TWO browser windows (or one incognito)
- [ ] Window 1: Login as volunteer@example.com
- [ ] Window 2: Login as coordinator@example.com (pretending to be second volunteer)
- [ ] Both navigate to Inventory → 100-blanket lot → Find Matches
- [ ] Both try to claim 50 blankets from remaining 50 units **at the same time**
- [ ] **EXPECTED:** One succeeds (201 Created), other gets 409 Conflict
- [ ] **VERIFY:** Conflict response includes `maxClaimableNow: 0` or similar
- [ ] **VERIFY:** Inventory availableQty = 0 (not negative!)
- [ ] **VERIFY:** No duplicate deliveries created (check Deliveries list)

---

## PHASE 5: PRODUCTION HARDENING (BOTH - 90-180 MIN)

### Part 1: Frontend Production Deployment (30 min)

#### Amplify Hosting Setup
- [ ] Code committed to Git repository
- [ ] Repository pushed to GitHub
- [ ] Amplify Console: New app → Host web app
- [ ] Connected GitHub repository
- [ ] Build settings configured (see README, *AWS deployment*)
- [ ] Environment variables set:
  - [ ] VITE_API_URL = https://xxxxx.execute-api.ap-south-1.amazonaws.com
  - [ ] VITE_USER_POOL_ID = ap-south-1_xxxxxx
  - [ ] VITE_USER_POOL_CLIENT_ID = xxxxxxxxxxxxxx
  - [ ] VITE_AWS_REGION = ap-south-1
- [ ] Amplify build succeeded
- [ ] **PRODUCTION URL:** https://main.xxxxxxxxxxxxx.amplifyapp.com

#### Backend CORS Update
- [ ] Updated backend/template.yaml WebOrigin parameter
- [ ] Redeployed: `sam deploy --parameter-overrides WebOrigin=https://...`
- [ ] Verified production login works (no CORS errors)

### Part 2: Security Hardening (30 min)

#### API Throttling
- [ ] Added DefaultRouteSettings to template.yaml (ThrottlingRateLimit: 50, ThrottlingBurstLimit: 100)
- [ ] Redeployed backend
- [ ] Verified throttling in API Gateway console

#### Lambda Security
- [ ] Added ReservedConcurrentExecutions: 10 to Lambda function
- [ ] Added warmup handler in handler.mjs
- [ ] Redeployed backend

#### CloudWatch Logs
- [ ] Set log retention: 7 days for /aws/lambda/winteraid-backend-Fn

### Part 3: Monitoring (30 min)

#### Dashboard
- [ ] Created CloudWatch dashboard: WinterAid-Operations
- [ ] 4 widgets added (API rate, Lambda errors, DynamoDB throttles, logs)
- [ ] Dashboard accessible from CloudWatch Console

#### Alarms
- [ ] Alarm 1: WinterAid-HighErrorRate (>10 errors in 5 min)
- [ ] Alarm 2: WinterAid-APIThrottling (ThrottleCount >1)
- [ ] Alarm 3: WinterAid-DynamoDBLatency (>100ms avg)

### Part 4: Performance Optimization (20 min)

#### Lambda Warmup
- [ ] Added EventBridge rule: rate(5 minutes)
- [ ] Added WarmUpPermission in template.yaml
- [ ] Warmup handler responds with statusCode 200
- [ ] Deployed and verified warmup invocations in CloudWatch

#### Optional: DynamoDB GSI
- [ ] ⚠️ Optional: Added shelterIndex GSI to Deliveries table
- [ ] ⚠️ Optional: Updated query code to use GSI

### Part 5: Demo Data Preparation (20 min)

#### Seed Scripts Created
- [ ] backend/reset-demo.mjs exists
- [ ] backend/seed-demo.mjs exists
- [ ] Environment variables set (INV, REQ, DEL table names)
- [ ] Ran reset: `node reset-demo.mjs`
- [ ] Ran seed: `node seed-demo.mjs`
- [ ] Verified: 5 inventory lots, 8 requests in production

### Part 6: Documentation (30 min)

#### Core Documentation
- [ ] README.md updated with production URL
- [ ] README.md updated with deployment instructions
- [ ] ARCHITECTURE.md created with system diagrams
- [ ] DEMO_SCRIPT.md created for judges
- [ ] README *AWS deployment* section reviewed

#### Additional Docs
- [ ] All credentials documented privately
- [ ] Demo rehearsal notes added to DEMO_SCRIPT.md

### Part 7: Launch Checklist (10 min)

#### Pre-Submission Verification
- [ ] Production HTTPS URL works in incognito window
- [ ] Can login as all 4 user roles
- [ ] Complete workflow tested in production
- [ ] Race condition test passed in production
- [ ] Handover verification works
- [ ] Digital receipt displays HMAC
- [ ] No console errors (F12 DevTools)
- [ ] API responses <2 seconds
- [ ] CloudWatch dashboard shows data
- [ ] Alarms configured and visible

#### Final Checks
- [ ] Demo rehearsed at least once
- [ ] 3-minute demo script ready
- [ ] Repository clean (no .env committed)
- [ ] All TODO comments addressed or documented

---

## VERIFICATION CHECKLIST (All Phases)

### Security
- [ ] Cannot access protected routes without login
- [ ] Logout works correctly
- [ ] 403 error when wrong role tries protected action
- [ ] JWT token visible in Network tab → Request Headers
- [ ] No console errors about CORS

### Data Integrity
- [ ] Inventory availableQty never goes negative
- [ ] Request openQty decreases when claimed
- [ ] Delivery stages follow correct order (CLAIMED → PICKED_UP → IN_TRANSIT → DELIVERED)
- [ ] Digital receipt only appears for DELIVERED deliveries
- [ ] No duplicate deliveries from race condition

### UI/UX
- [ ] All navigation links work
- [ ] Forms validate input (try submitting empty form)
- [ ] Error messages appear for failed operations
- [ ] Success messages appear for completed operations
- [ ] Loading states during API calls (if implemented)
- [ ] Data refreshes after create/update operations

---

## SUCCESS CRITERIA

### Must Pass (Critical)
- ✅ Login works for all 4 user types
- ✅ Complete workflow: Inventory → Request → Match → Claim → Deliver → Verify
- ✅ Race condition handled correctly (409 conflict, no over-allocation)
- ✅ Handover verification works
- ✅ Digital receipt generated
- ✅ No negative inventory

### Should Pass (Important)
- ✅ Dashboard displays stats correctly
- ✅ All navigation works
- ✅ No console errors
- ✅ API responses are fast (<2 seconds)
- ✅ Cognito groups enforce role-based access

### Nice to Have (Optional)
- ⚠️ ColdWave radar shows risk scores (requires location-based weather data)
- ⚠️ Allocation comparison charts render (if implemented)
- ⚠️ Map displays centres/shelters/volunteers (if Leaflet working)
- ⚠️ Simulator scenarios work (if time to test)

---

## TROUBLESHOOTING QUICK REFERENCE

| Issue | Check | Fix |
|-------|-------|-----|
| Login fails | Browser console, .env values | Verify UserPoolId, ClientId correct |
| API returns 403 | Network tab, user groups | Verify user in correct Cognito group |
| API returns 404 | VITE_API_URL in .env | Verify URL matches Rohan's ApiUrl |
| CORS error | Browser console | Verify WebOrigin in SAM template = http://localhost:5173 |
| 409 conflict (not in race test) | Inventory availableQty, Request openQty | Refresh page, check actual availability |
| Handover code invalid | Check expiry, attempts count | Refresh code if expired, verify correct code |
| Digital receipt missing | Delivery stage | Verify stage = DELIVERED, verification succeeded |

---

## PHASE 2 & 3 COMPLETION

**Backend Deployed:** ☐ YES ☐ NO  
**Frontend Configured:** ☐ YES ☐ NO  
**End-to-End Test Passed:** ☐ YES ☐ NO  
**Race Condition Test Passed:** ☐ YES ☐ NO  

**Deployment Date:** _______________  
**Time Taken:** _______________  

---

## PHASE 5 COMPLETION (Production Ready)

**Frontend Deployed to Amplify:** ☐ YES ☐ NO  
**Production URL:** _______________  
**Security Hardening Complete:** ☐ YES ☐ NO  
**Monitoring Active:** ☐ YES ☐ NO  
**Demo Data Seeded:** ☐ YES ☐ NO  
**Documentation Complete:** ☐ YES ☐ NO  
**Demo Rehearsed:** ☐ YES ☐ NO  

**Production Launch Date:** _______________  
**Total Development Time:** _______________  

---

## OVERALL PROJECT STATUS

**Phase 1:** ✅ Frontend build fixed (TypeScript errors resolved)  
**Phase 2:** ☐ Backend deployed to AWS  
**Phase 3:** ☐ Frontend configured with AWS credentials  
**Phase 4:** ☐ End-to-end testing complete  
**Phase 5:** ☐ Production hardening complete  

**Ready for Submission:** ☐ YES ☐ NO  
**Ready for Judging:** ☐ YES ☐ NO  

---

## NEXT STEPS

**Current Phase:** _______________ (2 / 3 / 4 / 5)

**Blocking Issues:**
- [ ] None - ready to proceed
- [ ] AWS CLI/SAM CLI installation needed
- [ ] Waiting for backend deployment
- [ ] Waiting for credentials
- [ ] Other: _______________

**Next Action:**
_____________________________________________

---

## TEAM SIGN-OFF

**Rohan (Backend/Infrastructure):**  
Signature: ______________________ Date: __________

**Yash (Frontend/Integration):**  
Signature: ______________________ Date: __________

---

## SUBMISSION CHECKLIST (Final)

Before submitting to WeMakeDevs judging:

- [ ] Production URL works publicly
- [ ] Demo video recorded (if required)
- [ ] GitHub repository public
- [ ] README.md comprehensive
- [ ] Architecture diagram included
- [ ] Demo script prepared
- [ ] All team members briefed
- [ ] Q&A preparation complete

**Submission Date:** _______________  
**Submission Confirmed:** ☐ YES ☐ NO

---

**Next Steps:**
- [ ] **Phase 5:** Deploy frontend to Amplify Hosting (see README, *AWS deployment*)
- [ ] **Phase 5:** Add security hardening (throttling, alarms, monitoring)
- [ ] **Phase 5:** Seed demo dataset for judges (run backend/seed-demo.mjs)
- [ ] **Phase 5:** Update README with production URL
- [ ] **Phase 5:** Prepare 3-minute demo script
- [ ] Optional: Record demo video

---

**Questions or Issues?**
- Check CloudWatch Logs: `aws logs tail /aws/lambda/winteraid-backend-Fn-xxxxx --follow`
- Check browser console (F12)
- Check Network tab for API responses
- Review troubleshooting sections in DEPLOY_BACKEND.md
