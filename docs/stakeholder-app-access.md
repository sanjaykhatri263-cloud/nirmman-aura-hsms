# ClearBlock stakeholder app access

## One link for every stakeholder

Use the society's approved HTTPS application address. The standard sign-in link is:

`https://<approved-society-host>/login`

Replace the placeholder only after the society's production host has been approved and verified. Do not circulate the GitHub Pages sample-data demo as a working app.

Every stakeholder uses the same app URL and signs in with their own registered email address or mobile number and a one-time code. The server routes each signed-in person to the workspace for their account and enforces role permissions on protected pages and actions. Do not share accounts, OTPs, session links or browser profiles.

## Install on a phone

- **Android / Chrome:** open the HTTPS sign-in link. When the browser offers **Install app**, use the ClearBlock **Install app** control or the browser menu's install option.
- **iPhone / iPad / Safari:** open the HTTPS sign-in link, tap **Share**, then **Add to Home Screen**.
- **Desktop:** use the browser's install control when available, or bookmark the sign-in link.

The app is a Progressive Web App shell. The service worker caches only public static interface assets. It deliberately does **not** cache HTML pages, login flows, member statements, uploaded documents, financial records or other authenticated content. An internet connection and the approved society server are still required to sign in and use the application; this is not an offline records app.

The **Share app link** control shares the common sign-in address, not a user's current page, role, session or private record. The recipient must authenticate independently.

## Before circulation

1. Confirm the final HTTPS host and test it from Android, iPhone and desktop browsers.
2. Confirm email OTP delivery and, separately, mobile OTP delivery if an approved DLT-compliant SMS gateway has been configured. Do not promise SMS/WhatsApp sign-in until it has been tested.
3. Create and verify each stakeholder's individual account and role. Confirm least-privilege access, account recovery and offboarding.
4. Share the common `/login` address through the society-approved communication channel.
5. Keep the public demo URL clearly labelled **sample data only — forms do not save**.

## Current limitations

- The install experience depends on browser support and HTTPS. iOS uses Safari's **Add to Home Screen** flow; the browser install prompt is not guaranteed to appear on every device.
- The application is online-first. Cached assets do not make authenticated records available offline.
- This implementation does not publish an Android APK or an app-store listing.
- A shared sign-in URL does not grant access. The existing individual OTP and server-side role checks remain mandatory.
- Production circulation remains subject to the deployment, security, backup/restore, provider, committee-authorization and pilot acceptance gates in the first-customer deployment runbook.
