# Huawei Wallet employee business cards

## Which service should we request?

The Samsung implementation uses a Generic Card for employee contact sharing. Ask Huawei for an employee business card or generic visual pass first. The [Huawei server demo](https://github.com/HMS-Core/hms-wallet-severdemo/tree/27f290d/src/test/resources/data) demonstrates Loyalty, offers, tickets and gift cards. It does not establish that employee cards are allowed under Loyalty. This prototype targets Loyalty only as a technical candidate. Obtain written confirmation before submitting under that category. Do not describe staff as loyalty customers. If Huawei requires another service, change the model, instance schema and API routes before issuing.

Suggested inquiry for Huawei Developer Support

> We need a non-payment employee business card for UAE Huawei IDs, with a company logo, portrait, English and Arabic names and job titles, mobile, email, a QR code to an HTTPS contact page, employee changes, expiry and deactivation. No door access, payment or points. Which service type is approved? Can we use Loyalty, and what are the supported fields, barcode types, callback requirements, regional hosts and test accounts?

| Samsung scenario | Huawei prototype and acceptance check |
|---|---|
| Employee details | memberName and additional fields. Confirm placement, Arabic direction and truncation on device. |
| Branding and photo | Model logo URL. Employee portrait and exact Samsung layout are pending template confirmation. |
| QR and contact | qrCode opens the web profile with vCard download. Confirm scanning and link behavior. Anyone with the URL can read the enabled contact. |
| Profile change | Save profile changes the public page. Sync pass sends a full PUT with the same serial. Verify refresh on an already saved pass. |
| Expiry and deactivation | Profile checks dates and enabled flag. Sync sends status and expiry. Confirm inactive state acceptance and Wallet behavior. Previously downloaded contacts remain. |
| Automated jobs, callback history | Pending. No scheduler, callback receiver, automatic retry or device removal tracking. |

## Portal checklist

1. Register a verified developer for your organization. In [AppGallery Connect](https://developer.huawei.com/consumer/en/service/josp/agc/index.html) create or choose the project and app. Record the App ID and App secret from App information. Enable Wallet Kit in the app's API management.
2. Follow [Huawei's Wallet Kit codelab, sections 4–7](https://developer.huawei.com/consumer/en/codelab/HMSWalletKit/index.html?cardName=HMSWalletKit&lang=en). Use the security components RSAUtils tool. Upload only publickey.txt. Keep the matching private key in a backend secret store. The committed huawei.pem is Huawei's public encryption key from JweUtil.java, unrelated to your signing key. Check it against the current regional instructions.
3. Under Develop → Earning → Wallet Kit → Apply for Wallet Kit, select the confirmed service, enter your unique Service ID and public key. If a callback is mandatory, arrange a verified HTTPS receiver before submission. This prototype provides none. Record the approved Service ID as SERVICE_ID (passTypeIdentifier). MODEL_ID (passStyleIdentifier) is your own stable template identifier, e.g. EmployeeV1.
4. Confirm the account's data region with Huawei. Use the matching REST and H5 origins from the [regional table](https://github.com/HMS-Core/hms-wallet-severdemo#readme). Do not infer them from the phone location or send contacts to multiple regions.
5. Prepare a public HTTPS logo and use only fictional employees during validation. Review the model with Huawei before creating it. A model is shared across employees.

## Run locally without a phone

Node 24, npm ci, npm test, npm start. Start the [React app](https://github.com/shlcharolia/huawei-wallet-react/tree/feature/huawei-add-to-wallet-integration) separately. Open http://localhost:5173. Without environment variables the API listens on loopback, uses volatile memory and makes no Huawei requests. Save the demo employee, inspect the payload, open the QR destination and download the contact. Disable the employee, save and reload the old URL. Expect 404. Localhost links cannot be opened on another device.

## Live pilot and later Vercel setup

Use separate projects. Set VITE_API_URL on React to the Node origin. Configure these variables only on Node. Use HTTPS origins without trailing slashes.

- FRONTEND = React origin, ADMIN_TOKEN = long random operator secret, DATABASE_URL = Neon connection string. Required on Vercel even for preview. Create the table once with `CREATE TABLE employees (id text PRIMARY KEY, data jsonb NOT NULL);`
- APP_ID, APP_SECRET, SERVICE_ID, MODEL_ID, ORGANIZATION, LOGO_URL, API_ORIGIN, WEB_ORIGIN. PRIVATE_KEY must be the signing key in PKCS#8 PEM format with real or escaped newlines. Never commit it.
- LIVE=true enables remote writes. CLAIM_PARAMETER defaults to content per [JweTest.java](https://github.com/HMS-Core/hms-wallet-severdemo/blob/27f290d/src/test/java/com/huawei/wallet/hms/jwe/JweTest.java). The codelab uses jwt. Confirm which the approved H5 endpoint accepts.

Enter the admin token and Connect. Save one fictional profile and inspect its payload. Create shared model once, then Issue pass once per employee. Open the resulting private link immediately. The link is not persisted. Sign in with the intended Huawei ID in a browser, select Add then View. Check the same account in Huawei Wallet for native rendering and refresh. Change the title, save and sync, then disable, save and sync. Confirm the prior QR stops working and inspect the wallet state.

If a request fails, check the provider by serial before retrying. Local saves and remote operations are separate. Tests use mocked provider responses. Live approval, QR support on Loyalty, signing interoperability, field limits and native behavior remain unverified. Restrict deployment to a pilot until the open items above, operator authentication, audit logging and privacy review are complete.
