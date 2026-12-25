# Changelog

This file lists the changes in each release that affect customers. Sinch Engage and Sinch Build are separate packages, and each has its own version. Versions follow [Semantic Versioning](https://semver.org). Release dates are on the [GitHub Releases page](https://github.com/sinch/ExternalPhoneProvider-AzureFunction-Sample/releases).

## Sinch Build

### build-v1.0.0

First release of the Sinch Build package (`sinch-build`).

- Sends Microsoft Entra ID SMS passcodes through the Sinch Conversation API.
- Supports the `us`, `eu`, and `br` regions.
- Uses the default SMS sender of your Conversation API app.
- Reads the access key ID and secret from Azure Key Vault through managed identity.
- Rejects voice requests without contacting Sinch.
- Sends passcodes in dispatch mode, so Sinch does not create contacts or conversation history.
- Supports Microsoft Entra tenants in every region, including the EU.

## Sinch Engage

### engage-v1.0.0

First release of the Sinch Engage package (`sinch-engage`).

- Sends Microsoft Entra ID SMS passcodes through the Sinch Engage Messages API.
- Supports the `us`, `eu`, and `au` regions.
- Uses your account's default sender, or an optional registered sender number.
- Reads the API key and secret from Azure Key Vault through managed identity.
- Supports Microsoft Entra tenants in every region, including the EU.
- Includes text-to-speech voice for proof-of-concept testing only.
