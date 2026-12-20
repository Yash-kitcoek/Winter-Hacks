# WinterAid - Quick Start Guide

> **Unverified cloud instructions.** WinterAid has not been deployed to AWS; these steps have not been run end to end. For the working local setup see the README section *Quick start: full app locally*.

**Team CIPHER** | Winter Hacks 2026

---

## 🎯 For Hackathon Judges/Users

**Live Demo Credentials:**
- **Donation Centre:** `centre@example.com` / `<YOUR-DEMO-PASSWORD>`
- **Shelter:** `shelter@example.com` / `<YOUR-DEMO-PASSWORD>`
- **Volunteer:** `volunteer@example.com` / `<YOUR-DEMO-PASSWORD>`
- **Coordinator:** `coordinator@example.com` / `<YOUR-DEMO-PASSWORD>`

**Key Features to Test:**
1. ✅ **Race Condition Prevention** - Try claiming same stock from 2 browsers simultaneously
2. ✅ **Equity Allocation** - See 5-factor priority ranking in action
3. ✅ **Verified Delivery** - Handover codes + HMAC-signed receipts
4. ✅ **ColdWave Intelligence** - Weather-based risk assessment

---

## 🚀 For Developers

### Essential Files

| File | Purpose | When to Use |
|------|---------|-------------|
| **README.md** | Project overview, features, setup | Start here |
| **DEPLOYMENT_CHECKLIST.md** | Step-by-step deployment guide | Deploying to AWS |
| **DEMO_SCRIPT.md** | 3-minute demo walkthrough | Before presenting |
| **ARCHITECTURE.md** | System diagrams, data model | Understanding architecture |
| **docs/DEPLOY_BACKEND.md** | Quick backend deployment commands | Backend deployment |
| **docs/FRONTEND_SETUP.md** | Frontend setup (5 min) | Frontend configuration |

### Deployment Steps

**1. Backend (60 min)** → See `docs/DEPLOY_BACKEND.md`
```powershell
cd backend
sam build
sam deploy --guided
# Create Cognito users
```

**2. Frontend (10 min)** → See `docs/FRONTEND_SETUP.md`
```powershell
cd frontend
# Update .env with backend values
npm run dev
```

**3. Demo Data (5 min)**
```powershell
cd backend
node seed-demo.mjs
```

**4. Test (30 min)** → See `DEPLOYMENT_CHECKLIST.md` Phase 4

---

## 📂 Project Structure

See the repository structure section in the root `README.md`.

---

## 🎤 Demo Flow (3 Minutes)

**See DEMO_SCRIPT.md for detailed walkthrough**

1. **Problem (30s):** Winter relief coordination challenge
2. **Equity Algorithm (60s):** Show priority ranking
3. **Race Condition (60s):** Live demo with 2 browsers ⚠️ KEY MOMENT
4. **Verified Delivery (30s):** Handover code + digital receipt

---

## 🔧 Troubleshooting

| Issue | Fix |
|-------|-----|
| Login fails | Check `.env` values match backend outputs |
| 403 errors | Verify user in correct Cognito group |
| CORS errors | Verify `WebOrigin` parameter matches frontend URL |
| Race test both succeed | Ensure different `claimKey` values |

---

## 📊 Key Metrics

- **AWS Services:** 8 (Cognito, API Gateway, Lambda, DynamoDB, etc.)
- **Cost:** not measured. Review current AWS pricing and set a billing alert before deploying.

---

## 🏆 Hackathon Submission Checklist

- [ ] Backend deployed to AWS
- [ ] Frontend connects successfully
- [ ] All 4 user roles working
- [ ] Race condition test passed ⚠️ CRITICAL
- [ ] Demo rehearsed
- [ ] Screenshots/video captured
- [ ] GitHub repo clean & documented

---

## 📞 Need Help?

**Check these files:**
1. `DEPLOYMENT_CHECKLIST.md` - Complete deployment guide
2. `docs/DEPLOY_BACKEND.md` - Quick backend commands
3. `docs/FRONTEND_SETUP.md` - Frontend setup
4. `DEMO_SCRIPT.md` - Presentation guide

**Key innovations to highlight:**
- ✅ Atomic DynamoDB transactions (race condition proof)
- ✅ 5-factor equity allocation (not first-come-first-served)
- ✅ Open-Meteo weather integration (real-time)
- ✅ HMAC-signed receipts (tamper-proof)

---

**Team CIPHER** | Built with AWS + Claude AI 🚀
