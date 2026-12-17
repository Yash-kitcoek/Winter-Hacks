# WinterAid - Smart Winter Relief Coordination Platform

> Every blanket reaches someone who still needs it, even when plans change on the road.

**Team CIPHER** | Winter Hacks 2026 | Built for WeMakeDevs × AWS Builder Center

## Problem

During winter, community groups collect blankets, jackets, and warm essentials. Donation stock is scattered across multiple collection points, while shelters have changing needs. Without a shared view of inventory, demand, and delivery ownership:

- Donations can be misallocated
- Requests remain unseen
- Volunteers duplicate effort
- The same stock can be promised more than once

## Solution

WinterAid is a role-based coordination platform that:

1. **Registers winter donations** at collection centers with real-time inventory tracking
2. **Captures shelter requests** with urgency, quantity, and delivery details
3. **Ranks stock-to-need matches** using transparent rules (urgency, quantity fit, waiting time)
4. **Reserves allocations safely** using DynamoDB atomic transactions - preventing over-allocation
5. **Tracks deliveries** through pickup → in-transit → delivered stages
6. **Handles changing needs** mid-route with smart re-routing

## Key Innovation

**Concurrency-Safe Claims**: Two volunteers can try to claim the same stock simultaneously. DynamoDB conditional writes and transactions ensure only one succeeds, with the database as the source of truth. The losing claim receives instant feedback with updated availability.

## Architecture

```
React Frontend (Amplify Hosting)
        ↓ (Cognito JWT)
API Gateway HTTP API (JWT Authorizer)
        ↓
AWS Lambda (Node.js)
        ↓
Amazon DynamoDB (3 tables: Inventory, Requests, Deliveries)
        ↓
CloudWatch Logs
```

### AWS Services Used

- **Amazon Cognito**: User authentication and role-based authorization (DONATION_CENTRE, SHELTER, VOLUNTEER)
- **API Gateway HTTP API**: REST API with JWT authorizer
- **AWS Lambda**: Backend business logic and transaction handling
- **Amazon DynamoDB**: NoSQL database with conditional writes for atomic reservations
- **AWS Amplify Hosting**: Frontend hosting and CI/CD
- **CloudWatch**: Logs and monitoring

## Tech Stack

**Frontend:**
- React 18
- TypeScript
- Vite
- Tailwind CSS
- AWS Amplify (Auth)
- React Router

**Backend:**
- Node.js 24.x
- AWS SDK for JavaScript v3
- DynamoDB Document Client

**Infrastructure:**
- AWS SAM (Serverless Application Model)

## Local Setup

### Prerequisites

- Node.js 18+
- Python 3 (for local DynamoDB mock)
- AWS CLI configured
- AWS SAM CLI

### Backend Setup

```powershell
cd backend
npm install

# Local testing with mock DynamoDB
pip install "moto[server]"

# Terminal 1: Start mock DynamoDB server
python mock_server.py

# Terminal 2: Run tests
node test.mjs
```

### Frontend Setup

```powershell
cd frontend
npm install

# Copy and configure environment variables
copy .env.example .env

# Update .env with your AWS Cognito and API Gateway details:
# VITE_USER_POOL_ID=your-pool-id
# VITE_USER_POOL_CLIENT_ID=your-client-id
# VITE_AWS_REGION=ap-south-1
# VITE_API_URL=https://your-api.execute-api.ap-south-1.amazonaws.com

# Start dev server
npm run dev
```

## AWS Deployment

### 1. Deploy Backend

```powershell
cd backend
sam build
sam deploy --guided

# Follow prompts:
# - Stack name: winteraid-backend
# - Region: ap-south-1
# - CodeSecret: (enter a secret value)
# - WebOrigin: http://localhost:5173 (update after frontend deployment)
# - Confirm changes: Y
# - Allow SAM CLI IAM role creation: Y
# - Save arguments to config: Y
```

**Save the outputs:**
- ApiUrl
- UserPoolId
- ClientId

### 2. Create Demo Users

```powershell
# Replace POOL_ID with your UserPoolId
$POOL = "your-user-pool-id"

# Create donation centre user
aws cognito-idp admin-create-user --user-pool-id $POOL --username centre@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username centre@example.com --password "CHOOSE-A-PASSWORD" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username centre@example.com --group-name DONATION_CENTRE

# Create shelter user
aws cognito-idp admin-create-user --user-pool-id $POOL --username shelter@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username shelter@example.com --password "CHOOSE-A-PASSWORD" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username shelter@example.com --group-name SHELTER

# Create volunteer user
aws cognito-idp admin-create-user --user-pool-id $POOL --username volunteer@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username volunteer@example.com --password "CHOOSE-A-PASSWORD" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username volunteer@example.com --group-name VOLUNTEER
```

### 3. Deploy Frontend

```powershell
cd frontend

# Update .env with deployed backend values
# VITE_API_URL=<ApiUrl from SAM outputs>
# VITE_USER_POOL_ID=<UserPoolId from SAM outputs>
# VITE_USER_POOL_CLIENT_ID=<ClientId from SAM outputs>
# VITE_AWS_REGION=ap-south-1

npm run build

# Deploy to Amplify Hosting (or any static hosting)
# After deployment, update SAM template with WebOrigin parameter
# and redeploy: sam deploy --parameter-overrides WebOrigin=https://your-frontend-url.amplifyapp.com
```

## Demo Credentials

**Donation Centre:**
- Email: centre@example.com
- Password: CHOOSE-A-PASSWORD

**Shelter:**
- Email: shelter@example.com
- Password: CHOOSE-A-PASSWORD

**Volunteer:**
- Email: volunteer@example.com
- Password: CHOOSE-A-PASSWORD

## Testing

### Unit Tests (Backend)

```powershell
cd backend
python mock_server.py  # Terminal 1
node test.mjs          # Terminal 2
```

### Must-Pass Tests

1. **Concurrent Claims**: Two volunteers claim 70 and 50 units from 100 available → one succeeds, one gets 409 conflict
2. **Idempotency**: Same claim key twice → returns same delivery, no duplicate
3. **Authorization**: Wrong role or user → 403 Forbidden
4. **Validation**: Quantity 0, -1, or 2.5 → 400 Bad Request
5. **Integrity Check**: After all operations → 0 mismatches
6. **Re-routing**: Need changes mid-route → surplus marked, can be re-routed

### Integration Test Flow

1. Centre adds 100 blankets
2. Shelter A requests 70 (HIGH urgency)
3. Shelter B requests 50 (CRITICAL urgency)
4. View matches → B ranks first (higher urgency)
5. Volunteer claims 50 for B
6. Volunteer marks PICKED_UP → IN_TRANSIT → DELIVERED
7. Verify inventory: available=50, reserved=0, delivered=50

## Known Limitations

- **Demo data only**: Seed users and organizations for demonstration
- **No distance ranking**: matches use urgency, quantity fit and waiting time
- **No physical verification**: App coordinates allocations, doesn't verify item quality or final delivery
- **No maps**

## Team

**Team CIPHER**
- Rohan Yelapure (Backend, AWS Infrastructure)
- Yash Gaikwad (Frontend, Integration)

## AI Tools Used

- Claude (Anthropic) - Architecture planning, code generation, debugging
- GitHub Copilot - Code completion and suggestions

## License

MIT License - See LICENSE file

## Acknowledgments

Built for Winter Hacks 2026 organized by WeMakeDevs in collaboration with AWS Builder Center.

---

