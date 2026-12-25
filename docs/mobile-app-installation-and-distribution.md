# Mobile app installation and distribution decision

Status: product direction approved; first PWA implementation is in progress on PR #199. Automated and real-device acceptance gates remain open.

## Product outcome

A flat owner, committee member, office employee, auditor, security operator or other authorised stakeholder must be able to install **ClearBlock** on a personal mobile device and launch it from a normal app icon. Routine use must not require finding, bookmarking or repeatedly opening a website link.

The Nirmman Aura deployment remains a society-specific tenant/configuration of the ClearBlock product. One application and one identity/security model serve all roles; the authenticated server decides which screens and actions each person may access.

## Distribution strategy

Deliver in two deliberate stages:

1. **Installable web app foundation (PWA).** Add a standards-compliant web app manifest, purpose-designed app icons, theme/background colours, standalone display mode, install affordance and a service worker. Support Android Chrome installation and iOS Safari Add to Home Screen. Keep the web app fully usable when installation is unavailable or declined.
2. **Store distribution.** Prepare a Google Play release and an Apple App Store release so stakeholders can search for ClearBlock and install it through the store, without receiving a direct website URL. Evaluate the least-complex compliant packaging approach after validating the production HTTPS origin, authentication redirects, file uploads/downloads, OTP flows, push requirements and store policies. A Trusted Web Activity may be suitable for Android if domain verification and browser compatibility pass. For iOS, assess a Capacitor/native shell and ensure the submitted app provides durable app-like value and satisfies App Review; do not assume a thin website wrapper will be accepted.

Do not publish an APK from an unknown source or ask residents to enable Android sideloading. Do not promise store availability until developer accounts, legal entity/ownership, privacy disclosures, support contact, production domain and store review are ready.

## Installation and first-run experience

- Product display name: **ClearBlock**. Society deployment label: **Nirmman Aura**.
- Provide a recognisable, legible launcher icon and launch/splash treatment using approved brand assets.
- After first successful sign-in, explain how to install the app when the platform supports it. Do not repeatedly nag users who dismissed the prompt.
- On Android, use the browser's supported install prompt only when its installability criteria are met; otherwise show concise Chrome menu instructions for Install app / Add to Home screen. Hide fallback guidance once the app is installed or the native prompt is available.
- On iPhone/iPad, provide Safari-specific Add to Home Screen guidance; do not display a false native install prompt.
- After installation, open in standalone mode where supported, preserve safe navigation and provide a clear sign-out/account-switch path for shared devices.
- The app must remain usable by stakeholders who choose not to install it.

## Security and privacy requirements (non-negotiable)

- Never cache authenticated HTML, API responses, OTPs, session cookies, member statements, receipts, documents, exports, notices restricted by role, or any other personal/society data in the service worker Cache Storage.
- Service worker caching is limited to explicitly allow-listed, versioned, public static assets. Use network-only for all authenticated and data-bearing routes; ensure sign-out and account switching cannot expose a prior user's content.
- Do not put credentials, bearer tokens, OTPs, session identifiers or personal data in URLs, manifests, install metadata, push payloads or local storage.
- Preserve server-side authorisation and flat/member ownership checks. An installed shell is not a security boundary and must not grant permissions.
- Keep HTTPS, secure cookie, CSRF/Origin checks, CSP and existing session expiry behaviour intact. Never weaken them to make a wrapper work.
- Do not enable offline writes or offline access to sensitive records in this phase. A visible offline state must explain that a connection is required.
- Avoid push notifications until consent, notification preference controls, safe payload design, provider choice and delivery audit requirements are approved.
- App updates must not strand users on incompatible cached assets or bypass server-side schema compatibility. Use versioned static assets and a tested cache retirement strategy.

## Accessibility, usability and localisation

- Mobile-first layouts, large touch targets, readable text at system zoom, keyboard/screen-reader labels, visible focus, reduced-motion support and Marathi-first copy with clear English fallback.
- Installation instructions must be short, illustrated where helpful, and specific to Android/iOS.
- App launch must land on the correct authenticated destination; unauthenticated users go to the normal sign-in flow.
- Test on real Android and iPhone devices, including low-memory devices and slow/interrupted networks.

## Release and acceptance gates

1. Confirm the production hostname and HTTPS origin; the public static demo is never the live application and must not be used for real member records.
2. Confirm ClearBlock brand/icon assets and Nirmman Aura tenant naming.
3. Implemented in PR #199: standalone manifest, dedicated 192×192 and 512×512 SVG launcher assets, root-scoped service worker, Android install-prompt affordance and iOS Safari Add to Home Screen hint. Native iOS PNG icon and device-level validation remain open.
4. Added automated tests in PR #199 for manifest response/MIME type, launcher icon dimensions/routes, root service-worker scope, public-static cache allow-list, install UI hooks and CSP. Browser-level tests for sign-out/account switching and real install-prompt behaviour remain open.
5. Run full application tests, security checks, public-demo build/audit and dependency/build checks.
6. Perform manual Android Chrome and iOS Safari installation tests, then verify installed launch, sign-in, OTP, file upload/download, navigation, sign-out and account switching.
7. Complete privacy policy, terms, support contact, app-store metadata, screenshots, age/content declarations, data-safety/privacy disclosures and developer-account ownership.
8. Obtain explicit release approval before production deployment or store submission.

## Explicitly out of scope until separately approved

- Production deployment, production domain/DNS changes or live data migration.
- Paid Apple/Google developer enrolment, hosting, messaging or push services.
- Publishing to either app store or distributing signed binaries.
- Offline access to member data, offline transactions or background sync.
- Push notifications or external stakeholder communications.

## Product decision

The success measure is not merely a manifest file. A stakeholder should be able to discover ClearBlock in the relevant app store, install it, see its icon on the phone and securely use the same role-governed society application. PWA installation is the first technical milestone; app-store distribution is the intended stakeholder-friendly end state.


### Platform icon note

The web manifest now declares separate 192×192 and 512×512 SVG launcher assets and automated tests verify their routes and MIME types. A native-size PNG Apple touch icon has not been generated or device-validated yet; iOS Add to Home Screen may therefore use its fallback icon until that separate asset is completed.