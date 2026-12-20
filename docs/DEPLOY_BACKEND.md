# WinterAid Backend - Quick Deploy Commands

> **Unverified cloud instructions.** WinterAid has not been deployed to AWS; these steps have not been run end to end. For the working local setup see the README section *Quick start: full app locally*.

**For Rohan - Phase 2 Deployment**

## Prerequisites

1. Install AWS CLI: https://awscli.amazonaws.com/AWSCLIV2.msi
2. Install SAM CLI: https://github.com/aws/aws-sam-cli/releases/latest/download/AWS_SAM_CLI_64_PY3.msi
3. Restart PowerShell after installation

## Step 1: Configure AWS

```powershell
aws configure
# Enter: Access Key ID, Secret Access Key, Region: ap-south-1, Format: json
aws sts get-caller-identity  # Verify credentials
```

## Step 2: Generate Code Secret

```powershell
# PowerShell method
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$secret = [Convert]::ToBase64String($bytes)
Write-Host "Your Code Secret: $secret"
```

## Step 3: Build & Deploy

```powershell
cd "d:\Hackthone\Winter Hacks\backend"
npm install
sam build
sam deploy --guided
```

**During sam deploy, enter:**
- Stack Name: `winteraid-backend`
- Region: `ap-south-1`
- CodeSecret: `<paste secret from step 2>`
- WebOrigin: `http://localhost:5173`
- AlertEmail: `<leave blank or enter your email>`
- Confirm changes: `y`
- Allow IAM role creation: `Y`
- Save config: `Y`

## Step 4: Save Outputs

After deployment completes, copy these values:

```
ApiUrl: https://xxxxx.execute-api.ap-south-1.amazonaws.com
UserPoolId: ap-south-1_xxxxx
ClientId: xxxxxxxxxxxxxxxxxxxxx
```

## Step 5: Create Demo Users

```powershell
# Set your UserPoolId
$POOL = "ap-south-1_xxxxx"

# Donation Centre
aws cognito-idp admin-create-user --user-pool-id $POOL --username centre@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username centre@example.com --password "<YOUR-DEMO-PASSWORD>" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username centre@example.com --group-name DONATION_CENTRE

# Shelter
aws cognito-idp admin-create-user --user-pool-id $POOL --username shelter@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username shelter@example.com --password "<YOUR-DEMO-PASSWORD>" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username shelter@example.com --group-name SHELTER

# Volunteer
aws cognito-idp admin-create-user --user-pool-id $POOL --username volunteer@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username volunteer@example.com --password "<YOUR-DEMO-PASSWORD>" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username volunteer@example.com --group-name VOLUNTEER

# Coordinator
aws cognito-idp admin-create-user --user-pool-id $POOL --username coordinator@example.com --message-action SUPPRESS
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username coordinator@example.com --password "<YOUR-DEMO-PASSWORD>" --permanent
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username coordinator@example.com --group-name COORDINATOR
```

## Step 6: Verify

```powershell
# Test API
$API_URL = "https://xxxxx.execute-api.ap-south-1.amazonaws.com"
Invoke-RestMethod -Uri "$API_URL/health" -Method GET
# Expected: {"status":"ok"}

# Verify users
aws cognito-idp list-users --user-pool-id $POOL --query "Users[].Username"
# Expected: 4 users listed
```

## Share with Yash (Frontend)

```
ApiUrl: https://xxxxx.execute-api.ap-south-1.amazonaws.com
UserPoolId: ap-south-1_xxxxx
ClientId: xxxxxxxxxxxxxxxxxxxxx

Demo Credentials:
- centre@example.com / <YOUR-DEMO-PASSWORD>
- shelter@example.com / <YOUR-DEMO-PASSWORD>
- volunteer@example.com / <YOUR-DEMO-PASSWORD>
- coordinator@example.com / <YOUR-DEMO-PASSWORD>
```

## Cleanup (After Hackathon)

```powershell
aws cloudformation delete-stack --stack-name winteraid-backend
aws cloudformation wait stack-delete-complete --stack-name winteraid-backend
```

---

**Total Time:** 60 minutes  
**Questions?** Check CloudWatch Logs: `aws logs tail /aws/lambda/winteraid-backend-Fn-xxxxx --follow`
