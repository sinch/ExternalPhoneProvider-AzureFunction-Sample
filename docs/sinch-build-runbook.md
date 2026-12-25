# Sinch Build SMS support runbook and pilot checklist

Use this runbook to triage errors from the `sinch-build` Azure Function and verify readiness for a production pilot.

For customer escalations, direct customers to open a **Sinch Support ticket** (never GitHub Issues). Never collect or paste access keys, secrets, phone numbers, OTP codes, or encrypted payloads into tickets or logs.

---

## HTTP status triage

| Function HTTP status | Likely cause | What to check and fix |
| --- | --- | --- |
| `401` (no Function invocation) | Easy Auth rejected an unauthenticated or unauthorized caller. | Expected for missing-token checks. If Microsoft Entra calls fail with `401`, check **Function App > Settings > Authentication** issuer, audience (`applicationId`), and allowed Microsoft caller app IDs. |
| `400` (`provider_http_error`) | Sinch Conversation API returned HTTP `400`, `401`, `403`, `404`, or `422` (bad access key/secret, wrong region for the project, invalid `app_id`/`project_id`, or unconfigured SMS channel). | Check `providerHttpStatus` in Application Insights. Verify `sinch-build-key-id` and `sinch-build-key-secret` in Key Vault belong to `SINCH_BUILD_PROJECT_ID`, confirm `SINCH_BUILD_REGION` (`us`, `eu`, `br`) matches the project's Conversation API region, and confirm the app has an active SMS channel and default sender. |
| `429` (`provider_http_error`) | Sinch Conversation API rate-limited the project or app. | Check Conversation API throughput limits with Sinch Support. Do not add aggressive retries inside the Function. |
| `502` (`credential_unavailable`) | Missing, empty, disabled, or expired Key Vault secret, or missing Key Vault RBAC role. | Open **Key Vault > Secrets** and confirm `sinch-build-key-id` and `sinch-build-key-secret` both have an **Enabled** current version, and the Function's system-assigned managed identity has **Key Vault Secrets User**. |
| `502` (`request_build_failed`) | Invalid or missing `SINCH_BUILD_REGION`, `SINCH_BUILD_PROJECT_ID`, or `SINCH_BUILD_APP_ID`, or a `voice` request routed to an SMS-only endpoint. | Confirm `SINCH_BUILD_REGION` is lowercase `us`, `eu`, or `br`, project and app IDs match your Sinch Dashboard values, and only the Entra **SMS** policy points to this Function. |
| `502` (`provider_http_error` / `provider_network_error` / `unrecognized_provider_status`) | Sinch Conversation API returned `5xx`, invalid JSON, missing `message_id`/`accepted_time`, or a network error. | Check `providerHttpStatus` and `failureReason` in Application Insights; open a Sinch Support ticket with UTC time and `correlationId`. |
| `504` (`provider_timeout`) | Sinch Conversation API did not reply within 2000 ms (`EPP_PROVIDER_TIMEOUT_MS`). | Check `providerElapsedMs` in Application Insights and verify the Azure Function region is geographically close to `SINCH_BUILD_REGION`. Check Conversation API message logs before retrying. |

---

## Safe Application Insights queries

```kusto
AppTraces
| where TimeGenerated > ago(1h)
| where Message has "provider_response_processed" or Message has "request_failed"
| extend parsed = parse_json(Message)
| project
    TimeGenerated,
    eventName = tostring(parsed.eventName),
    httpStatus = toint(parsed.httpStatus),
    providerHttpStatus = toint(parsed.providerHttpStatus),
    providerMessageId = tostring(parsed.providerMessageId),
    providerElapsedMs = toint(parsed.providerElapsedMs),
    failureReason = tostring(parsed.failureReason),
    correlationId = tostring(parsed["x-ms-correlation-id"])
| order by TimeGenerated desc
```

---

## Production pilot checklist

Complete every item before routing pilot traffic to live SMS:

- **Release provenance**: Deploy the signed-off, tagged `sinch-build` release ZIP (`released-package.zip`) and verify its SHA-256 checksum matches `SHA256SUMS.txt`.
- **Region alignment**: Confirm `SINCH_BUILD_REGION` (`us`, `eu`, or `br`) matches the Conversation API project region, and host the Azure Function in a nearby Azure region to keep p95 latency under 2.5 seconds.
- **Conversation app SMS channel**: Confirm `SINCH_BUILD_APP_ID` has its SMS channel active and its default SMS sender configured (no fixed global sender override in app settings).
- **Passcode storage**: Confirm the app's `dispatch_retention_policy.ttl_days` is `0` (default), so Sinch does not store passcode messages. With this setting, a message cannot be looked up later by its ID. Confirm delivery on the handset or with a delivery receipt webhook.
- **Key Vault hygiene**: Confirm `sinch-build-key-id` and `sinch-build-key-secret` use enabled production versions, disabled placeholders remain disabled, and Key Vault certificate expiry contacts are set (12-month validity).
- **Easy Auth check**: Confirm unauthenticated `POST /api/SendOtp` returns HTTP `401`.
- **Evaluation mode check**: Run Entra SMS evaluation (`isEvaluationModeEnabled: true`) and confirm HTTP `200` in Function Invocations and `DeliveryMethod: TelephonyProviderEvaluation` in Entra Audit Logs.
- **Live SMS pilot check**: Switch `isEvaluationModeEnabled` to `false`, complete a real sign-in, confirm the exact OTP (leading zeros kept) arrives from the app's default SMS sender, confirm `DeliveryMethod: TelephonyProvider`, and verify p95 latency stays under 2.5 seconds.
- **Log hygiene check**: Audit `AppTraces` and confirm zero phone numbers, zero OTP codes, and zero access keys appear.
- **Rollback readiness**: Keep the saved pre-migration Entra SMS policy JSON and verify rollback procedure before expanding traffic.
