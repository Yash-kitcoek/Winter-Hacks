# WinterAid - Quick Start Guide

**Team CIPHER** | Winter Hacks 2026

---

## 🎯 For Hackathon Judges/Users

**Live Demo Credentials:**
- **Donation Centre:** `centre@example.com` / `WinterAid2026!`
- **Shelter:** `shelter@example.com` / `WinterAid2026!`
- **Volunteer:** `volunteer@example.com` / `WinterAid2026!`
- **Coordinator:** `coordinator@example.com` / `WinterAid2026!`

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
| **backend/DEPLOY.md** | Quick backend deployment commands | Backend deployment |
| **frontend/PHASE3_QUICKSTART.md** | Frontend setup (5 min) | Frontend configuration |

### Deployment Steps

**1. Backend (60 min)** → See `backend/DEPLOY.md`
```powershell
cd backend
sam build
sam deploy --guided
# Create Cognito users
```

**2. Frontend (10 min)** → See `frontend/PHASE3_QUICKSTART.md`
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

```
winteraid/
├── README.md                      ← Project overview
├── DEPLOYMENT_CHECKLIST.md        ← Deployment guide
├── DEMO_SCRIPT.md                 ← Demo walkthrough
├── ARCHITECTURE.md                ← System architecture
├── backend/
│   ├── DEPLOY.md                  ← Backend quick deploy
│   ├── template.yaml              ← AWS SAM template
│   ├── handler.mjs                ← API Lambda handler
│   ├── core.mjs                   ← Atomic transactions
│   ├── allocator.mjs              ← Equity algorithm
│   ├── coldwave.mjs               ← Weather integration
│   ├── routing.mjs                ← Delivery stages
│   ├── seed-demo.mjs              ← Demo data script
│   └── reset-demo.mjs             ← Clean data script
└── frontend/
    ├── PHASE3_QUICKSTART.md       ← Frontend setup
    ├── src/
    │   ├── features/              ← React components
    │   └── lib/                   ← API & auth
    └── .env                       ← Config (update this!)
```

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

- **Backend:** 3,100+ lines of production code
- **Frontend:** 1,400+ lines React/TypeScript
- **AWS Services:** 8 (Cognito, API Gateway, Lambda, DynamoDB, etc.)
- **Cost:** $0 on AWS Free Tier (demo), ~$10/month (production)
- **Deployment Time:** 90 minutes (backend + frontend + testing)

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
2. `backend/DEPLOY.md` - Quick backend commands
3. `frontend/PHASE3_QUICKSTART.md` - Frontend setup
4. `DEMO_SCRIPT.md` - Presentation guide

**Key innovations to highlight:**
- ✅ Atomic DynamoDB transactions (race condition proof)
- ✅ 5-factor equity allocation (not first-come-first-served)
- ✅ Open-Meteo weather integration (real-time)
- ✅ HMAC-signed receipts (tamper-proof)

---

**Team CIPHER** | Built with AWS + Claude AI 🚀
