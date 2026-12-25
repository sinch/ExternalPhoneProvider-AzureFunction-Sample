# Customer guide: Set up Sinch Build SMS for Microsoft Entra ID (BYOT)

Use this guide to deploy the **Sinch Build** (`sinch-build`) Azure Function package in your Azure subscription and connect Microsoft Entra ID to the Sinch Conversation API for SMS one-time passcode (OTP) delivery.

This integration supports **SMS only**. Voice passcodes are rejected without contacting Sinch. Outbound SMS messages use the Conversation API app's configured **default SMS sender** (no fixed global sender override).

For help with Sinch Build projects, Conversation API apps, access keys, or delivery issues, open a **Sinch Support ticket** through your Sinch support portal. Do not open GitHub Issues for account or support requests, and never share access keys, secrets, phone numbers, or OTP codes in tickets.

## How it works

Microsoft Entra ID sends an authenticated, encrypted SMS OTP request to an Azure Function (`SendOtp`) running in your Azure subscription. Easy Auth verifies that Microsoft is the caller. The Function decrypts the payload using a private key stored in Azure Key Vault, reads your Sinch Build Access Key ID and Access Key Secret from Key Vault via Managed Identity, and sends the unchanged SMS passcode to `POST https://{us|eu|br}.conversation.api.sinch.com/v1/projects/{project_id}/messages:send` using HTTP Basic authentication.

## Prerequisites

Prepare these items before you deploy:

- **Sinch Build project and Conversation API app**:
  - **Project ID** (`SINCH_BUILD_PROJECT_ID`)
  - **Conversation App ID** (`SINCH_BUILD_APP_ID`) configured with an active **SMS channel** and **default SMS sender**
  - **Conversation API region** (`SINCH_BUILD_REGION`): `us`, `eu`, or `br`
  - **Access Key ID** and **Access Key Secret** created under **Access Keys** in the Sinch Customer Dashboard
- **Azure subscription**: A subscription with **Owner**, or **Contributor** plus **Role Based Access Control Administrator** at subscription scope, and quota for Linux Azure Functions (`FC1` Flex Consumption or `EP1` Premium). Activate any eligible PIM role before deploying.
- **Microsoft Entra ID tenant**: A workforce tenant where your user login has active **Application Administrator**, **Privileged Role Administrator**, and **Authentication Policy Administrator** roles (activate in PIM first if eligible).
- **Tools**: Azure Cloud Shell in PowerShell mode, or PowerShell 7+ (`pwsh`) with Azure CLI 2.61+ (`az`) and Bicep (`az bicep install`).
- **Test user**: A user in your Entra tenant with a mobile phone number able to receive SMS from your Conversation API app.

## Step 1: Collect your Sinch Build credentials and IDs

1. Sign in to the [Sinch Customer Dashboard](https://dashboard.sinch.com).
2. Select your **Project** and note your **Project ID** (`SINCH_BUILD_PROJECT_ID`).
3. Open **Conversation API > Apps**, select your SMS-enabled app, and note:
   - **App ID** (`SINCH_BUILD_APP_ID`)
   - **Region** (`us`, `eu`, or `br`) for `SINCH_BUILD_REGION`
   - Confirm the app's **SMS channel** is active and has its default SMS sender configured.
   - Confirm the app's dispatch retention (`dispatch_retention_policy.ttl_days`) is `0`, which is the default. The Function sends every passcode in dispatch mode, so Sinch does not create a contact or conversation. A value from `1` to `7` stores the message, including the passcode, for that number of days.
4. Open **Settings > Access Keys** -> **Create key**, give it a clear name (for example `entra-byot-sms`), and copy both the **Key ID** and **Key Secret** immediately (the secret is shown only once).

## Step 2: Deploy the Sinch Build package to Azure

Sign in to Azure CLI in your target tenant and subscription:

```bash
az login --tenant '<tenant-id>'
az account set --subscription '<subscription-id>'
```

### Standard deployment from the public Sinch GitHub release

Run these commands in Azure Cloud Shell (PowerShell mode) or PowerShell 7+. Replace `<repo-name>`, `<commit-sha>`, and `<release-tag>` with the pinned values from the `build-v*` Sinch GitHub release notes (do not use an `engage-v*` release with `-Provider sinch-build`):

```powershell
$repository = 'sinch/<repo-name>'
$revision   = '<40-character-commit-sha>'
$releaseTag = '<build-vX.Y.Z>'
$zipUrl     = "https://github.com/$repository/releases/download/$releaseTag/released-package.zip"

# 1. Download and verify the ZIP checksum against SHA256SUMS.txt on the same GitHub Release.
Invoke-WebRequest -Uri $zipUrl -OutFile .\released-package.zip
(Get-FileHash .\released-package.zip -Algorithm SHA256).Hash.ToLowerInvariant()

# 2. Download, review, and run Setup-Epp.ps1 using the verified ZIP.
Invoke-WebRequest `
    -Uri "https://raw.githubusercontent.com/$repository/$revision/setup/Setup-Epp.ps1" `
    -OutFile .\Setup-Epp.ps1

.\Setup-Epp.ps1 `
    -SourceRepository $repository `
    -SourceRef $revision `
    -Provider sinch-build `
    -Language javascript `
    -PackagePath .\released-package.zip
```

### Pre-release or local package deployment

If deploying a locally built `artifacts/sinch-build/released-package.zip` before a public GitHub release:

```powershell
pwsh -NoProfile -Command '
  Import-Module ./setup/support/Epp.Setup.psm1 -Force
  $sha = (git rev-parse HEAD).Trim()
  Invoke-EppSetup `
    -TenantId "<tenant-id>" `
    -SubscriptionId "<subscription-id>" `
    -AssetDirectory (Resolve-Path ./setup).Path `
    -SourceBaseUri "https://raw.githubusercontent.com/Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample/$sha/setup" `
    -PackagePath (Resolve-Path ./artifacts/sinch-build/released-package.zip).Path `
    -Provider sinch-build `
    -Language javascript `
    -OutputDirectory (Join-Path (Get-Location) "epp-output")
'
```

### Interactive prompt choices

- **Application**: Press **Enter** at the list to choose **Create a new application**, then enter a display name (for example `Sinch Build BYOT`).
- **Azure region**: Choose a region close to your Microsoft Entra tenant and Sinch Conversation API region (for example `eastus` / `westus2` for `us`, `westeurope` for `eu`, `brazilsouth` for `br`).
- **Provider**: Confirm `sinch-build`.
- **`SINCH_BUILD_REGION`**: Enter `us`, `eu`, or `br` (no default). It must match your Conversation API app region. An EU tenant does not select `eu` automatically: if your data must stay in the EU, use an app in the `eu` region and enter `eu`.
- **`SINCH_BUILD_PROJECT_ID`**: Enter your Sinch Project ID.
- **`SINCH_BUILD_APP_ID`**: Enter your Conversation API App ID.
- **Service plan**: Choose **`1` (`FC1` Flex Consumption)** or **`2` (`EP1` Premium)** and enter a 2–8 character lowercase resource prefix starting with a letter (for example `contoso`).
- Review the full deployment plan and enter **`Yes`** to deploy.

Save `epp-output/deployment-*.json` in restricted storage (`endpointUrl`, `applicationId`, Key Vault name, Function App name). Do not commit `epp-output/` to source control.

## Step 3: Upload your Sinch Build access keys to Key Vault

Setup creates two **disabled placeholder secrets** in Key Vault. Replace them with enabled versions before testing live SMS:

1. Open [Azure portal](https://portal.azure.com) -> open the Key Vault named in `deployment-*.json` -> **Objects > Secrets**.
2. Select **`sinch-build-key-id`** -> **+ New Version** -> paste your raw **Access Key ID** -> set **Enabled = Yes** -> **Create**.
3. Select **`sinch-build-key-secret`** -> **+ New Version** -> paste your raw **Access Key Secret** -> set **Enabled = Yes** -> **Create**.
4. Leave the two original disabled placeholder versions disabled.

Do not Base64-encode the credentials yourself. The Function builds `Authorization: Basic` automatically.

## Step 4: Verify Easy Auth

```bash
curl -i -X POST "<endpointUrl>" -H "Content-Type: application/json" -d '{}'
```

Expect `HTTP 401` and zero Function invocations.

## Step 5: Configure Microsoft Entra SMS policy (Evaluation first, then Live)

1. Open [Microsoft Graph Explorer](https://developer.microsoft.com/graph/graph-explorer) signed in as **Authentication Policy Administrator**.
2. Click your **profile icon** (top-right) -> **Consent to permissions** -> search **`Policy.ReadWrite.AuthenticationMethod`** -> click **Consent**.
3. Run **GET** (`beta`) on `https://graph.microsoft.com/beta/policies/authenticationMethodsPolicy/authenticationMethodConfigurations/sms` and save the full JSON backup.
4. Run **PATCH** on that same URL with `"isEvaluationModeEnabled": true` (preserving existing `includeTargets` in production, or targeting an isolated pilot security group during testing):

```json
{
  "@odata.type": "#microsoft.graph.smsAuthenticationMethodConfiguration",
  "state": "enabled",
  "includeTargets": [
    {
      "targetType": "group",
      "id": "<pilot-group-object-id>",
      "isRegistrationRequired": false,
      "isUsableForSignIn": true
    }
  ],
  "telecomProviderSettings": {
    "url": "<endpointUrl>",
    "appId": "<applicationId>",
    "isEvaluationModeEnabled": true,
    "migrationPercentage": 100
  }
}
```

5. Sign in to [My Account](https://myaccount.microsoft.com) as your test user in an **InPrivate window**, choose **Text (SMS)**, and confirm **SendOtp > Invocations** shows **`HTTP 200`** (`evaluation_completed`) and Entra Audit Logs show `DeliveryMethod: TelephonyProviderEvaluation`.
6. Run **PATCH** again with `"isEvaluationModeEnabled": false`, sign in again in a fresh InPrivate window, and confirm:
   - The SMS OTP arrives from your Conversation API app's default SMS sender and completes sign-in.
   - **SendOtp > Invocations** / Application Insights shows **`HTTP 200`**, `providerName: "sinch-build"`, `providerHttpStatus: 200`, `providerMessageId`, and latency under **2.5 seconds**.
   - **Entra Audit Logs** (`Azure MFA`) show **`DeliveryMethod: TelephonyProvider`**.
   - Application Insights logs contain zero phone numbers, OTP codes, or access keys.

## Roll back

Run **PATCH** on the SMS policy URL restoring your saved backup JSON (or setting `"migrationPercentage": 0` / `"state": "disabled"` if SMS was originally disabled) and verify with **GET**.

## Support

Open a **Sinch Support ticket** with UTC timestamps, HTTP status codes, Function latency, Entra correlation IDs, and the Sinch `providerMessageId`. Never share access keys, secrets, phone numbers, or OTP codes.
