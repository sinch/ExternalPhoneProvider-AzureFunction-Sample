# Security policy

## Report a vulnerability

Email [security@sinch.com](mailto:security@sinch.com). This is the vulnerability contact published in the [Sinch Trust Center](https://trust.sinch.com).

Do not report a vulnerability in a public GitHub issue, pull request, or discussion.

Include this information:

- The release tag, for example `engage-v1.0.0`, or the commit.
- The affected file or component.
- The steps to reproduce the problem, and its possible effect.

Do not include API keys, access keys, secrets, private keys, phone numbers, one-time passcodes, or encrypted request bodies. Use made-up values in your example.

If the problem is in Microsoft Entra ID, Azure, or Microsoft's original sample code, report it to the [Microsoft Security Response Center](https://msrc.microsoft.com/report).

## If a credential is exposed

1. Create a new credential in your Sinch account.
2. Add it to Azure Key Vault as a new enabled version, and confirm that sign-in works.
3. Delete the exposed credential in your Sinch account.
4. Open a Sinch Support ticket if you see messages that you did not send.

## Supported versions

Security fixes go into a new release of the affected package. Use the latest `engage-v*` or `build-v*` release. Published releases are not changed.

## Verify your download

Each release includes `SHA256SUMS.txt`. Compare it with the SHA-256 checksum of `released-package.zip` before you deploy.
