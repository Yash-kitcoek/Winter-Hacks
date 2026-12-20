# WinterAid Frontend - Phase 3 Quick Start

> **Unverified cloud instructions.** WinterAid has not been deployed to AWS; these steps have not been run end to end. For the working local setup see the README section *Quick start: full app locally*.

**FOR YASH - 5 MINUTE SETUP**

## Prerequisites

Get from Rohan:
- ApiUrl (starts with https://)
- UserPoolId (starts with ap-south-1_)
- ClientId (long random string)

## Step 1: Update .env (2 min)

Open `d:\Hackthone\Winter Hacks\frontend\.env` in notepad or VS Code.

Replace with:
```env
VITE_USER_POOL_ID=<PASTE_USER_POOL_ID>
VITE_USER_POOL_CLIENT_ID=<PASTE_CLIENT_ID>
VITE_AWS_REGION=ap-south-1
VITE_API_URL=<PASTE_API_URL>
```

**Example (with fake values):**
```env
VITE_USER_POOL_ID=ap-south-1_a1B2c3D4E
VITE_USER_POOL_CLIENT_ID=7a8b9c0d1e2f3g4h5i6j7k8l9m
VITE_AWS_REGION=ap-south-1
VITE_API_URL=https://abc123xyz.execute-api.ap-south-1.amazonaws.com
```

Save file (Ctrl+S).

## Step 2: Start Server (1 min)

```powershell
cd "d:\Hackthone\Winter Hacks\frontend"
npm run dev
```

**Expected:**
```
  VITE v5.4.21  ready in 577 ms
  ➜  Local:   http://localhost:5173/
```

## Step 3: Test Login (2 min)

1. Open: http://localhost:5173
2. Login: centre@example.com / <YOUR-DEMO-PASSWORD>
3. Should see Dashboard

## Troubleshooting

### "Invalid VITE_USER_POOL_ID"
- Check format: must be `ap-south-1_<random>`
- No extra spaces
- Restart dev server after changing .env

### "CORS blocked"
Ask Rohan to redeploy with correct WebOrigin:
```powershell
cd backend
sam deploy --parameter-overrides WebOrigin=http://localhost:5173
```

### "User does not exist"
Ask Rohan to create user:
```powershell
$POOL = "ap-south-1_xxxxx"
aws cognito-idp admin-create-user --user-pool-id $POOL --username centre@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username centre@example.com --password "<YOUR-DEMO-PASSWORD>" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username centre@example.com --group-name DONATION_CENTRE
```

### Still stuck?
Press F12 in browser → Check Console tab for specific error message

---

**After login works, proceed to Phase 4 testing with Rohan!**
