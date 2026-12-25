# Contributing

Sinch maintains this repository and updates it through an automated release sync. The sync replaces the files here, so a change that is made only on GitHub is lost at the next sync.

## Suggest a change

Open a Sinch Support ticket and describe the problem or idea. Include the release tag and the file name. For a security problem, follow the [security policy](SECURITY.md) instead.

If your suggestion is about Microsoft's original framework and not the Sinch providers, use [Microsoft's repository](https://github.com/Azure-Samples/ExternalPhoneProvider-AzureFunction-Sample).

## Change your own copy

The [license](LICENSE) lets you copy and change the code. Before you deploy a changed copy, run the tests:

```bash
cd javascript
npm ci
npm test
```

Then build the package from the repository root with PowerShell 7:

```powershell
./package-sinch-provider.ps1 -Provider sinch-engage
```

Use `-Provider sinch-build` for Sinch Build. Never commit real credentials, phone numbers, or tenant details. Use made-up values in tests.
