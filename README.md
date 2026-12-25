# Sinch SMS for Microsoft Entra ID (BYOT)

Deploy a Bring Your Own Telephony (BYOT) Azure Function in your Azure subscription to connect Microsoft Entra ID to **Sinch Engage** or **Sinch Build (Conversation API)** for SMS one-time passcode (OTP) delivery.

Built on Microsoft's External Phone Provider (EPP) Azure Functions framework (JavaScript runtime). Each provider ships as its own separate, provider-isolated release package (`engage-v*` or `build-v*`).

> **Need help?** Open a **Sinch Support ticket** through your Sinch support portal. Do not open GitHub Issues for account, onboarding, or delivery support. Never share API keys, access keys, secrets, phone numbers, OTP codes, or encrypted payloads in tickets.

---

## Which Sinch provider should I choose?

Identify your Sinch product by the portal you sign in to and the credentials you use:

| Check | **Sinch Engage (`sinch-engage`)** | **Sinch Build (`sinch-build`)** |
| --- | --- | --- |
| Portal URL | [`app.sinch.com`](https://app.sinch.com) (formerly MessageMedia Hub) | [`dashboard.sinch.com`](https://dashboard.sinch.com) (Conversation API) |
| API Base URI / Region | `us`, `eu`, or `au` (`{region}.app.api.sinch.com`) | `us`, `eu`, or `br` (`{region}.conversation.api.sinch.com`) |
| Credentials (Azure Key Vault) | Basic Auth **API Key** (`sinch-engage-api-key`) + **API Secret** (`sinch-engage-api-secret`) from **Settings > API Settings** | **Access Key ID** (`sinch-build-key-id`) + **Access Key Secret** (`sinch-build-key-secret`) from **Settings > Access Keys** |
| Required app settings | `SINCH_ENGAGE_REGION` (optional E.164 `SINCH_ENGAGE_SOURCE_NUMBER`) | `SINCH_BUILD_REGION`, `SINCH_BUILD_PROJECT_ID`, `SINCH_BUILD_APP_ID` |
| Sender behavior | Account default sender, or optional registered E.164 override | Conversation API app's configured default SMS sender |
| Supported channels | Production **SMS** (Voice `TTS` retained for POC testing only) | **SMS only** (Voice requests are rejected with zero outbound calls) |
| GitHub Release tag | `engage-v*` | `build-v*` |
| Setup & support guides | [Sinch Engage setup guide](docs/sinch-engage.md) · [Support runbook & pilot checklist](docs/sinch-engage-runbook.md) | [Sinch Build setup guide](docs/sinch-build.md) · [Support runbook & pilot checklist](docs/sinch-build-runbook.md) |

> **Do not mix packages and providers.** Each GitHub Release contains a single provider-isolated ZIP. Always copy the complete `Setup-Epp.ps1` command from your provider's release (`engage-v*` with `-Provider sinch-engage`, or `build-v*` with `-Provider sinch-build`). Mixing them causes `unknown_provider` (`HTTP 400`).

---

## Architecture

![Single-region architecture showing Easy Auth, SendOtp, the Key Vault encryption certificate, monitoring, and phone delivery](docs/images/single-region-architecture.png)

1. Microsoft Entra ID sends an authenticated, JWE-encrypted OTP request to `POST /api/SendOtp` in your Azure subscription.
2. Easy Auth verifies Microsoft's caller identity and rejects unauthenticated requests with `HTTP 401`.
3. The Function decrypts the delivery payload using your Key Vault encryption certificate, reads your Sinch credentials from Key Vault via Managed Identity, and sends the unchanged OTP to your chosen Sinch regional API within a 2-second outbound timeout.
4. A `200` response confirms **Sinch accepted the message**; confirm handset receipt separately.

---

## Quick start

1. Choose your provider in the table above and open its setup guide:
   - [Sinch Engage (`sinch-engage`) setup guide](docs/sinch-engage.md)
   - [Sinch Build (`sinch-build`) setup guide](docs/sinch-build.md)
2. Download the matching release ZIP (`engage-v*` or `build-v*`) and verify its SHA-256 checksum against `SHA256SUMS.txt` on the same GitHub Release before deploying:
   ```powershell
   Invoke-WebRequest -Uri '<release-zip-url>' -OutFile .\released-package.zip
   (Get-FileHash .\released-package.zip -Algorithm SHA256).Hash.ToLowerInvariant()
   ```
3. Run the pinned `Setup-Epp.ps1` command from your provider's release notes with `-PackagePath .\released-package.zip` (or the release HTTPS URL).
4. Complete the five mandatory post-deployment checks below before enabling live traffic.

---

## Key setup reminders

- **Upload real credentials in Azure Key Vault after setup**: Setup creates **disabled placeholder secrets**. Create an **Enabled New Version** with your raw credentials (never Base64-encode them yourself) and leave the placeholders disabled.
- **Match your exact Sinch region**: Pick `us`, `eu`, or `au` for Engage, or `us`, `eu`, or `br` for Build. A region mismatch causes `401`/`502` even with valid keys.
- **Verify Easy Auth first**: Confirm an unauthenticated `POST` to `/api/SendOtp` returns `HTTP 401`.
- **Test Evaluation Mode with a pilot group before live rollout**: Configure `/beta/policies/authenticationMethodsPolicy/authenticationMethodConfigurations/sms` with `isEvaluationModeEnabled: true` targeting a small pilot security group first (keep a fallback MFA method such as Microsoft Authenticator on your admin account), confirm `HTTP 200` in Function Invocations, then switch `isEvaluationModeEnabled` to `false`.
- **Monitor latency and log hygiene**: Host the Azure Function in a region close to your Entra tenant and Sinch region so p95 latency stays under 2.5 seconds. Confirm Application Insights logs contain zero phone numbers, OTPs, or secrets.

---

## Documentation

| Topic | Guide |
| --- | --- |
| Sinch Engage SMS setup | [Sinch Engage customer guide](docs/sinch-engage.md) |
| Sinch Engage error triage & pilot checklist | [Sinch Engage support runbook](docs/sinch-engage-runbook.md) |
| Sinch Build SMS setup | [Sinch Build customer guide](docs/sinch-build.md) |
| Sinch Build error triage & pilot checklist | [Sinch Build support runbook](docs/sinch-build-runbook.md) |
| Setup script reference & permissions | [Setup reference](setup/docs/README.md) |
| Troubleshooting Azure & Entra setup | [Troubleshooting](setup/docs/Troubleshooting.md) |
| Send OTP API contract & monitoring | [Send OTP API](docs/CONTRACT.md) · [Monitoring](docs/MONITORING.md) · [Technical reference](TECHNICAL.md) |
| Release changes | [Changelog](CHANGELOG.md) |
| Support, security reports & contributions | [Support](SUPPORT.md) · [Security policy](SECURITY.md) · [Contributing](CONTRIBUTING.md) |
