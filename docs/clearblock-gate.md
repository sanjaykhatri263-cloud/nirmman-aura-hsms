# ClearBlock Gate — Smart Society Entry

## Purpose
A guard-first, Marathi-first gate desk for visitors, food delivery, couriers, cabs, domestic help, technicians and movers. Each arrival is tied to a flat, receives a numbered reference and waits for a resident decision before admission.

## Security journey
1. The committee creates a dedicated login account under Users with role MEMBER and no flat linked.
2. A Chairman or Secretary assigns that account under Admin → ClearBlock Gate. Assignment changes its session role to GATE; it does not grant access to member finance or committee administration.
3. The guard signs in using the existing one-time-code login on the assigned phone/email.
4. The guard selects a pre-filled arrival type/provider, flat and person name, then sends the flat alert.
5. The linked flat's active member accounts see the request in Gate alerts. They approve or decline.
6. Only an APPROVED request can be admitted. The guard records exit separately. Each transition is written to an append-only gate event history and the central audit log.

## Pre-filled categories and providers
Arrival types: visitor, food delivery, courier, cab, domestic help, service technician, movers and other.
Providers include Zomato, Swiggy, Blinkit, Zepto, BigBasket, Instamart, Amazon, Flipkart, India Post, Blue Dart, Delhivery, DTDC, Ecom Express, Shadowfax, Urban Company, Ola, Uber and Rapido. Provider names are labels only; no external provider integration is implied.

## Notifications
An in-app Gate alert is created for the flat. If a member phone is registered, the app also queues a WhatsApp notification through the configured notification webhook. Delivery is only confirmed when the notification provider reports SENT. DRY_RUN, FAILED and IN_APP_ONLY are not represented as delivered. WhatsApp/SMS credentials and provider approval must be configured separately; no provider account is created by this feature.

## Safety and privacy
- Never collect delivery OTPs, Aadhaar/PAN, bank/card data or ID-document photographs.
- Store only a short parcel/order reference when useful; do not ask for full order credentials.
- Resident approval is required before admission in this initial workflow. Society emergency procedures remain authoritative during emergencies or network outages.
- Gate operator accounts must be individual; never share a resident or committee login.
- Deactivating an operator blocks future GATE role resolution on the next request/session lookup.
- Audit history is append-only. Corrections are recorded as new events; visit records are not silently deleted.

## Operational boundary / next hardening
This first release provides secure OTP-based gate login, flat-linked approvals, entry/exit tracking, audit events and notification-outbox integration. It does not yet provide device push notifications, QR passes, visitor pre-registration, recurring domestic-help schedules, vehicle whitelist, parcel handover signatures, camera/ANPR integration, emergency muster or offline synchronisation. These require separate security/privacy design and acceptance testing. A browser alert screen is not a substitute for a staffed emergency process.

Before live use, verify the member-to-flat mapping, add and test individual guard accounts, test OTP delivery and the WhatsApp webhook, agree visitor/parcel policy, and conduct a day/night shift acceptance test using fabricated data first.
