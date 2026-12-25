# Support

| You need help with | Where to go |
| --- | --- |
| Sinch accounts, credentials, sender numbers, or message delivery | Open a **Sinch Support ticket** through your Sinch support portal |
| Errors from the Azure Function | Follow the [Engage runbook](docs/sinch-engage-runbook.md) or [Build runbook](docs/sinch-build-runbook.md), then open a Sinch Support ticket |
| Azure or Microsoft Entra setup | Follow the [troubleshooting guide](setup/docs/Troubleshooting.md), then contact Microsoft Support |
| A security vulnerability | Follow the [security policy](SECURITY.md) |

Do not use GitHub Issues for support.

## What to include in a ticket

- The release tag, for example `engage-v1.0.0`.
- The time of the problem in UTC.
- The HTTP status code and the Function response time.
- The Microsoft Entra correlation ID.
- The Sinch message ID (`providerMessageId`), if there is one.

Never include API keys, access keys, secrets, phone numbers, one-time passcodes, or encrypted request bodies.
