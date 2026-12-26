# ClearBlock A-to-Z

**One society. Every task. One clear evidence trail.**  
Marathi-first, guided society operations that connect people, work, money, decisions and supporting evidence—from everyday requests to year-end review.

**Clear records. Confident decisions.** remains the brand tagline.

ClearBlock is the product brand. Nirmman Aura HSMS is its first-society deployment configuration for Nirmman Aura Co-operative Housing Society Ltd., Ambegaon Budruk, Tal. Haveli, Dist. Pune. See [the brand system](docs/brand-guidelines.md) and [the ClearBlock mark](public/clearblock-mark.svg).

One Node.js application with no third-party runtime packages. Society data stays on the society-controlled host and configured storage, whether self-hosted or on a dedicated production service. The public demo is a separate static copy with fabricated data only.

## What it does

**Members** sign in with a one-time code sent to their email address or mobile number. They can:

- See their flat, amount due, overdue amount, advance, deposits held, bills and payments, with ageing.
- Print a statement and printable receipts. Anyone can check a receipt with its token, and the check shows no member details.
- Upload the agreement for sale, possession letter, share certificate, nomination and other flat documents. The app suggests the field values from the document text. The member confirms them, and the office then verifies them.
- Send requests to the office (correction, erasure, grievance, maintenance), read notices, and download their own data as JSON.

**Office** (chairman, secretary, treasurer and auditor roles) can:

- Manage flats, members and roles.
- Set the rate card, run monthly billing, and record payments. Each payment gets a gapless receipt number.
- Reverse a payment only with a second officer's approval (maker-checker).
- Record deposits and refunds, and record vouchers with TDS by quarter.
- Review uploaded documents, publish society documents, and track the compliance calendar and expiring documents.
- Publish notices, read the audit log and check its hash chain, and export CSV files.
- Run and check encrypted backups.

Local rules (interest, GST, TDS, AGM dates) are kept in `config/rules.json`, each with its source and verification status. See [docs/regulations.md](docs/regulations.md).

## Quick start

Requirements: Node.js 22.13 or newer. Optional: `pdftotext` (poppler) and Tesseract with English and Marathi data, for text extraction from scanned documents.

```sh
npm test                                   # run the test suite
npm run keygen                             # prints HSMS_MASTER_KEY: store it, keep an offline copy
cp .env.example .env                       # fill in the values, see below
npm run seed -- --chairman-name "Full name" --chairman-contact office@example.com
npm start                                  # http://127.0.0.1:3000
```

`--chairman-contact` takes an email address or a 10-digit mobile number. The seed command refuses to run on a database that already has flats. It creates 150 flats (wings A, B and C), the chairman account if you give one, and the compliance calendar.

Before the first billing run:

1. Fill in the blanks in `config/society.json`: registration number, GSTIN, PAN, UPI ID, email and phone. They are empty on purpose. The values in the Gemini spec were not used because they could not be confirmed.
2. Enter the monthly rates on the Billing page.
3. Enter each flat's carpet area. Billing refuses to bill a flat with no area, so a missing figure cannot produce a silent zero charge.
4. Set the notification provider and check it with one real message before turning off `NOTIFY_DRY_RUN`.

## Configuration

Settings come from environment variables. Copy `.env.example` to `.env`. Never commit `.env`.

| Variable | Purpose | Default |
| --- | --- | --- |
| `NODE_ENV` | `production` turns on safety checks. The server refuses the `console` notifier in production. | unset |
| `HSMS_MASTER_KEY` | Required. Protects stored documents and receipt checks. Create it with `npm run keygen`. | none |
| `BACKUP_PASSPHRASE` | Required for backups. Keep it separate from the master key. | none |
| `HSMS_PUBLIC_URL` | Public address of the site. Use `https` in production, which also marks cookies `Secure`. Receipt links use it. | `http://localhost:3000` |
| `HSMS_HOST` | Address to listen on. Keep `127.0.0.1` behind a reverse proxy. | `127.0.0.1` |
| `PORT` | Port to listen on. | `3000` |
| `HSMS_DATA_DIR` | Database, document vault and lock file. | `./data` |
| `HSMS_CONFIG_DIR` | Folder with `society.json` and `rules.json`. | `./config` |
| `HSMS_BACKUP_MIRROR_DIR` | Optional local second copy; not off-site protection. | unset |
| `HSMS_BACKUP_S3_ENDPOINT`, `HSMS_BACKUP_S3_BUCKET`, `HSMS_BACKUP_S3_REGION` | Private S3-compatible off-site object-storage destination. | unset |
| `HSMS_BACKUP_S3_ACCESS_KEY_ID`, `HSMS_BACKUP_S3_SECRET_ACCESS_KEY`, `HSMS_BACKUP_S3_PREFIX` | Dedicated least-privilege upload credentials and object prefix. | unset |
| `HSMS_BACKUP_OFFSITE_VERIFIED` | Set to `1` only after retrieving a remote backup and successfully restoring it in isolation. | `0` |
| `NOTIFY_PROVIDER` | `console` (development only), `memory` (tests), `resend` (email only) or `webhook` (to an SMS or WhatsApp gateway you run). | `console` |
| `NOTIFY_DRY_RUN` | While `1`, reminders and notices are recorded but not sent. Login codes are always sent. | `1` |
| `RESEND_API_KEY`, `RESEND_FROM` | Email through Resend. | unset |
| `NOTIFY_WEBHOOK_URL`, `NOTIFY_WEBHOOK_TOKEN` | Webhook that receives each message as JSON. | unset |

Sign-in by mobile number needs the `webhook` provider connected to an SMS gateway with DLT-registered templates. The `resend` provider sends email only.

## ClearBlock Gate

The Gate module provides individual OTP-based guard access, pre-filled visitor/delivery/courier/cab/staff categories, flat-linked member approval, controlled admission and exit, and an append-only event history. It is a first release, not yet an offline-capable access-control system. See [the Gate operating guide](docs/clearblock-gate.md) and [the first-customer launch playbook](docs/first-customer-launch-playbook.md). Do not use the static demo for live visitor records.

## Deployment

- Run the app behind a reverse proxy that handles HTTPS (Caddy or nginx). The proxy must pass the `Host` header through unchanged, because the app refuses form posts whose `Origin` does not match `Host`.
- Docker: `docker compose up -d --build`. The compose file publishes port 3000 on the host's loopback address only. Put the proxy in front of it.
- Keep the data volume on a disk that is backed up off-site, and follow the backup routine below.
- Full steps are in [docs/operations.md](docs/operations.md). The separate [first-customer deployment runbook](docs/first-customer-deployment.md) describes the proposed Render production service, persistent storage, first-start configuration bootstrap and customer acceptance gates.

## Core function delivery

The [core-function delivery roadmap](docs/core-functions-roadmap.md) sequences member self-service, committee operations, finance, procurement/facilities, governance/audit and operational readiness. It distinguishes existing synthetic workflow coverage from the additional live, expert and release acceptance required.

## Stakeholder app link

Every stakeholder uses the same approved HTTPS sign-in address and their own one-time-code account. The app can be installed on supported phones as a Progressive Web App; it does not require separate APKs or shared credentials. See [stakeholder app access and installation](docs/stakeholder-app-access.md). The public demo below is sample data only and is not the working stakeholder app.

## Demo site

GitHub Pages publishes a sample-data copy of the app's screens (`.github/workflows/demo-pages.yml`). `scripts/build-demo.js` seeds a temporary database with made-up people and flats, adds sample activity through the app's own forms, and saves each screen as plain HTML.

- The copy has no server. Its forms are shown but do nothing, and nothing is saved.
- It holds no real records, names, addresses or credentials. Sample addresses use reserved example domains, and the build refuses to publish any other address.
- It is not the real app. The real app runs on the society's own server.

To build it locally, run `node scripts/build-demo.js`. It writes to `demo-site/`, which is not committed.

## Backups

- Made every night at 02:00 IST, and on demand from the Backups page or with `npm run backup`. Each backup is checked right after it is written.
- Encrypted with `BACKUP_PASSPHRASE` (scrypt, then AES-256-GCM). A backup holds the database, the document vault, the config files and the exports.
- Kept locally: the last 30 daily and 12 monthly backups.
- When S3-compatible storage is configured, the encrypted backup is uploaded to the private bucket and its remote size and SHA-256 metadata are checked. Configure remote retention/lifecycle separately; the application does not delete remote objects.
- Set `HSMS_BACKUP_OFFSITE_VERIFIED=1` only after a retrieved remote backup has been successfully restored in isolation.
- Restore: stop the server, then run `npm run restore -- <backup-file> --yes`. The current data is saved first as a pre-restore backup.

## Tests

`npm test` runs two sets of tests:

- The Node.js built-in test suite covers application, security, data-integrity and end-to-end workflows. The exact current test count is reported by CI for each commit; do not rely on a fixed count in this overview.

## Status

Implemented and covered by repository tests does not mean production-ready or approved for real society records.

- Unit and end-to-end tests run in GitHub Actions; the exact commit's run is the source of truth for pass/fail and test count.
- The server has been started and checked with a clean shutdown and a lock against a second copy. The pages were checked at phone and desktop widths in Chromium, with no horizontal scroll and no console errors.
- The isolated bank-to-member-statement pilot candidate includes a synthetic bank reconciliation acceptance path, immutable financial-close JSON snapshot, hash-verified printable HTML evidence pack and traceable Audit & AGM evidence index. See [the pilot readiness pack](docs/pilot-readiness-pack.md) for current scope, verification evidence and limitations.
- The pilot readiness pack's 67-step live acceptance matrix is NOT RUN until an authorized society pilot is conducted. Its restore section is a plan, not a completed restore drill.
- The pilot candidate is on an isolated branch; it is not the production application and has not been deployed or approved for real member/bank data.

Not done, or needs the society to act:

- No SMS gateway is built in. Mobile sign-in and SMS reminders need a DLT-registered gateway connected through the `webhook` provider.
- Tax, interest, GST and bye-law values come from third-party sources. They are flagged in `config/rules.json` and listed in [docs/regulations.md](docs/regulations.md). Nothing in this project is legal or tax advice. A CA and an advocate must confirm them before go-live.
- Accuracy of text extraction from scanned Marathi and English documents has not been measured. Extracted values are suggestions only. The member confirms them, and the office verifies them.
- Not load tested. One process, one society database.
- The backup routine reads each file into memory. That is fine at the expected size. Switch to streaming before the vault grows large.
- GitHub Actions CI and the GitHub Pages demo workflow have run successfully on recent commits. The Docker image build and runtime remain unverified.

## Layout

```
src/           application code (server, routes, billing, documents, backups)
src/pages/     screens for members, the office and the public
public/        stylesheet and a small script (no inline scripts, for the Content-Security-Policy)
config/        society.json and rules.json
scripts/       keygen, seed, backup, restore and the demo build
tests/         unit and end-to-end tests
docs/          architecture, operations and regulations
```

Further reading: [docs/architecture.md](docs/architecture.md), [docs/operations.md](docs/operations.md), [docs/regulations.md](docs/regulations.md).


## Platform data-trust architecture

- [Controlled migration and procurement blueprint](docs/migration-procurement-blueprint.md)
- [Document and Google Drive storage architecture](docs/storage-architecture-google-drive.md)

The relational database remains the authoritative system of record. Google Drive is optional document storage only; no Drive integration or OAuth access is enabled by these documents.
