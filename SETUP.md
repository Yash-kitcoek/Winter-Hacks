# WinterAid - Quick Start Guide

## Project Status: not yet deployed or tested on AWS

### What's Complete ✅

**Backend** (not yet deployed):
- ✅ Core business logic with DynamoDB transactions
- ✅ API handler with Cognito JWT authorization
- ✅ SAM template with all AWS services
- ✅ Local test suite with moto mock
- ✅ Atomic claim handling with race condition protection
- ✅ Re-routing and change-need logic
- ✅ Integrity check functionality

**Frontend** (not yet deployed):
- ✅ React + TypeScript + Vite setup
- ✅ Cognito authentication with AWS Amplify
- ✅ All pages and routes
- ✅ API client with JWT tokens
- ✅ Role-based dashboards
- ✅ Inventory, Requests, Matching, Deliveries features
- ✅ Responsive Tailwind CSS styling

---

## Next Steps (In Order)

### 1. Backend Deployment (Rohan - 30 min)

```powershell
cd backend
npm install
sam build
sam deploy --guided
```

**Deployment parameters:**
- Stack name: `winteraid-backend`
- AWS Region: `ap-south-1`
- CodeSecret: `<strong-secret-value>`
- WebOrigin: `http://localhost:5173`
- Confirm changes: `Y`
- Allow SAM CLI IAM role creation: `Y`
- Save arguments to config: `Y`

**Save these outputs:**
```
ApiUrl: https://xxxxx.execute-api.ap-south-1.amazonaws.com
UserPoolId: ap-south-1_xxxxx
ClientId: xxxxxxxxxxxxxxxxxxxxx
```

### 2. Create Demo Users (Rohan - 10 min)

Replace `YOUR_POOL_ID` with UserPoolId from above:

```powershell
$POOL = "YOUR_POOL_ID"

# Centre user
aws cognito-idp admin-create-user --user-pool-id $POOL --username centre@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username centre@example.com --password "CHOOSE-A-PASSWORD" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username centre@example.com --group-name DONATION_CENTRE

# Shelter user
aws cognito-idp admin-create-user --user-pool-id $POOL --username shelter@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username shelter@example.com --password "CHOOSE-A-PASSWORD" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username shelter@example.com --group-name SHELTER

# Volunteer user
aws cognito-idp admin-create-user --user-pool-id $POOL --username volunteer@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username volunteer@example.com --password "CHOOSE-A-PASSWORD" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username volunteer@example.com --group-name VOLUNTEER
```

### 3. Configure Frontend (Yash - 5 min)

```powershell
cd frontend
copy .env.example .env
```

Edit `frontend/.env` with values from step 1:
```
VITE_USER_POOL_ID=YOUR_USER_POOL_ID
VITE_USER_POOL_CLIENT_ID=YOUR_CLIENT_ID
VITE_AWS_REGION=ap-south-1
VITE_API_URL=YOUR_API_URL
```

### 4. Install & Run Frontend (Yash - 5 min)

```powershell
cd frontend
npm install
npm run dev
```

Frontend will be available at: http://localhost:5173

### 5. Test End-to-End (Both - 15 min)

#### Test as Donation Centre:
1. Login: centre@example.com / CHOOSE-A-PASSWORD
2. Add Inventory: 100 Blankets
3. Verify lot appears in list

#### Test as Shelter:
1. Logout and login: shelter@example.com / CHOOSE-A-PASSWORD
2. Create Request: 70 Blankets, HIGH urgency
3. Verify request appears

#### Test as Volunteer:
1. Logout and login: volunteer@example.com / CHOOSE-A-PASSWORD
2. Go to Inventory
3. Click "Find Matches" on the 100-blanket lot
4. See ranked shelter request
5. Claim 70 blankets
6. Verify delivery appears in "My Deliveries"
7. Update status: PICKED_UP → IN_TRANSIT → DELIVERED

#### Test Concurrency (Critical!):
1. Open TWO browser windows (or one incognito)
2. Both login as different volunteers
3. Both try to claim 70 from same 100-unit lot
4. **Expected**: One succeeds, one gets "Stock changed!" error

---

## Production Deployment

### Deploy Frontend to Amplify Hosting

```powershell
cd frontend
npm run build
```

The `dist/` folder is ready to deploy to:
- AWS Amplify Hosting (recommended)
- Vercel
- Netlify
- Any static hosting

### Update CORS After Frontend Deployment

```powershell
cd backend
sam deploy --parameter-overrides WebOrigin=https://your-frontend-url.com
```

---

## Demo Credentials

| Role | Email | Password |
|------|-------|----------|
| Donation Centre | centre@example.com | CHOOSE-A-PASSWORD |
| Shelter | shelter@example.com | CHOOSE-A-PASSWORD |
| Volunteer | volunteer@example.com | CHOOSE-A-PASSWORD |

---

## Troubleshooting

### "Invalid CORS" Error
- Redeploy backend with correct WebOrigin parameter
- Ensure frontend URL matches exactly (include https://)

### Login Fails
- Verify user created in Cognito
- Check password meets requirements
- Confirm user added to correct group

### API Returns 403
- Verify JWT token in request header
- Check user has correct role/group
- Ensure Cognito group names match: DONATION_CENTRE, SHELTER, VOLUNTEER

### Claim Returns 409 (Expected!)
- This is correct behavior for race conditions
- Show clear message to user
- Refresh available quantities

### Can't See Data
- Check API_URL in .env is correct
- Verify CORS configured
- Check browser console for errors
- Verify Cognito credentials in .env

---

## Key Files Reference

### Backend
- `core.mjs` - Business logic and DynamoDB transactions
- `handler.mjs` - API routes and authorization
- `template.yaml` - AWS infrastructure as code
- `test.mjs` - Test suite

### Frontend
- `src/lib/api.ts` - API client with JWT
- `src/lib/auth.tsx` - Cognito authentication
- `src/features/` - All page components
- `.env` - Configuration (never commit!)

---

## AWS Resources Created

After `sam deploy`, you'll have:

1. **Cognito User Pool** - Authentication
2. **3 Cognito Groups** - DONATION_CENTRE, SHELTER, VOLUNTEER
3. **API Gateway HTTP API** - REST endpoints with JWT auth
4. **Lambda Function** - Backend logic
5. **3 DynamoDB Tables** - Inventory, Requests, Deliveries
6. **CloudWatch Log Groups** - Monitoring

---

## Cost Monitoring

**Free Tier Usage:**
- Cognito: 50,000 MAUs free
- API Gateway: 1M requests/month free
- Lambda: 1M requests + 400,000 GB-seconds/month free
- DynamoDB: 25 GB storage + 25 RCU/WCU free

**Set Budget Alert:**
```powershell
# Recommended: $5 budget with 80% threshold alert
```

**Clean Up After Hackathon:**
```powershell
sam delete --stack-name winteraid-backend
```

---

## Support

**Documentation:**
- [AWS SAM Docs](https://docs.aws.amazon.com/serverless-application-model/)
- [Amplify Auth](https://docs.amplify.aws/lib/auth/getting-started/q/platform/js/)
- [DynamoDB Transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)

**Team CIPHER:**
- Rohan Yelapure - Backend/AWS
- Yash Gaikwad - Frontend/Integration

---

**You're ready to build! 🚀**
