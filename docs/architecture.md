# Architecture

## Principles

- **Zero third-party packages.** The app runs on Node.js 22 alone: `node:http`, `node:sqlite`, `node:crypto`, `node:zlib` and `node:test`. There is no build step and no dependency tree to audit.
- **One process, one society.** Each society has its own database and document vault on its own server. Nothing is shared between societies.
- **Money in integer paise.** The ledger stores paise. Values read from documents are whole rupees and carry a `_rs` suffix in their keys until they are confirmed.
- **Suggestions, not decisions.** Text extracted from a document is a suggestion. A member confirms it, and the office verifies it.
- **Rules in data.** Rates, thresholds and deadlines live in `config/rules.json`, each with its source and status.

## Request path

```
server.js  ->  app.js handler
                 |- security headers
                 |- /static/*  -> serveStatic (GET and HEAD only)
                 |- router.match(method, path)  -> 404 or 405
                 |- session from cookie (loadSession)
                 |- route not public and no user -> redirect to /login (before reading the body)
                 |- POST: same-origin check -> parse form or upload -> CSRF token check
                 |- GET: take flash message from cookie
                 |- route handler (src/pages/*)  -> domain modules -> db
                 `- response, or error page, or redirect with flash message
```

Each route can declare `public` and `back`. A `UserError` thrown by a form returns the person to `back` with a message, so no form ever shows a raw error page.

## Modules

| Module | Role |
| --- | --- |
| `src/server.js` | Start-up: checks the master key, creates the lock file, starts the listener and the scheduler, shuts down on SIGINT or SIGTERM. |
| `src/app.js` | Connects the database, keys, notifier and routes. Holds the request pipeline above. |
| `src/config.js` | Reads environment variables and the two config files. |
| `src/http.js` | Router, cookie and form parsing, multipart uploads, security headers, static files. |
| `src/html.js`, `src/layout.js` | Escaping template tag, form and table helpers, page layout. |
| `src/auth.js` | One-time code sign-in, sessions, the role policy (`POLICY`). |
| `src/pages/public.js` | Sign-in, sign-out, receipt check, health check. |
| `src/pages/member.js` | Member screens: dashboard, statement, receipts, documents, notices, requests, data export. |
| `src/pages/admin.js` | Office overview, flats, users, audit log. |
| `src/pages/admin-money.js` | Billing, rate card, payments, reversals, deposits, approvals, vouchers, exports. |
| `src/pages/admin-docs.js` | Document review, society documents, compliance, notices, backups. |
| `src/billing.js` | Monthly bill runs, GST, simple interest, charge lines. |
| `src/payments.js` | Payment recording, FIFO allocation, advance credit, reversals, statements. |
| `src/approvals.js` | Maker-checker: a request and a decision by different officers. |
| `src/tax.js` | TDS per voucher, cumulative thresholds, quarterly summary. |
| `src/compliance.js` | Compliance calendar, alerts, expiry radar. |
| `src/documents.js` | Upload, versions, encryption in the vault, review, completeness. |
| `src/fields.js` | Document types, field specs, labelled extraction rules, PII redaction, cross-checks. |
| `src/textEngines.js` | Text from PDF or image: `pdftotext`, then Tesseract, then a built-in PDF reader. |
| `src/notify.js` | Outbox with idempotency keys. Providers: console, memory, resend, webhook. |
| `src/audit.js` | Hash-chained audit log and its verification. |
| `src/backup.js`, `src/tar.js` | Encrypted backup format, verification, restore, retention. |
| `src/ops.js` | Scheduled jobs, system status, backup helpers, receipt tokens. |
| `src/scheduler.js` | Runs the daily jobs in IST, once a day each. |
| `src/db.js`, `src/crypto.js`, `src/money.js`, `src/dates.js` | Database access and migrations, encryption, money and date helpers. |

## Data model

- **Flats and people:** `flats`, `users` (roles and relations), `sessions`, `otp_challenges`.
- **Billing:** `charge_rates`, `bills`, `bill_lines`, `interest_postings`.
- **Money:** `payments`, `allocations`, `deposits`, `vouchers`, `counters` (gapless receipt and voucher numbers).
- **Documents:** `documents` (one per item), `document_versions` (each upload, with extracted and confirmed values).
- **Governance:** `approvals`, `notices`, `member_requests`, `compliance_items`.
- **System:** `notifications` (outbox), `audit_log`, `meta` (fingerprint, job markers, backup status).

## Key decisions

**Audit chain.** Each audit row stores the SHA-256 of the previous hash and its own fields. The chain head is written into each backup manifest, so a restored database can be checked against it.

**Vault.** Each document version is encrypted with a key derived from the master key (HMAC-based subkeys). Its SHA-256 is stored with the version and checked on every read.

**Backups.** A backup is a gzip-compressed tar file, encrypted with a key from scrypt (`N=2^15`) and AES-256-GCM. It holds `VACUUM INTO` copies of the database, the vault, the config and the exports. It is verified before a restore touches live data, and the current data is saved first.

**Receipts.** Receipt numbers are gapless per financial year and come from `counters` inside a transaction. The public check token is a truncated HMAC of the receipt number, and it reveals no member details.

**Billing.** Interest is simple, not compounded. It is posted as a bill line on the next bill, so it is never counted twice. Payments are allocated oldest first, and advances are applied to the next bill. A bill run stops with a message when a flat has no carpet area or when no rate card is set. Nothing is written in either case.

**Approvals.** A reversal, a deposit refund, a bill void or an interest waiver needs a second officer. The maker cannot approve their own request. The decision and its effect are applied in one transaction.

**Extraction.** Magic bytes decide the file type. Text comes from the best available engine. Labelled rules give each value a confidence score and the evidence text. Aadhaar and PAN are redacted before storage, and ID-proof fields are never extracted. Cross-checks flag a wing or flat mismatch, an agreement dated in the future, a possession date before the agreement, and expired or soon-expiring documents.

**Notifications.** Every message goes through an outbox row with an idempotency key, so a retry never sends twice. Non-transactional messages are recorded but not sent while `NOTIFY_DRY_RUN` is on. Login codes are always sent.

## Tests

- `tests/core.test.js`, `fields.test.js`, `documents.test.js`, `backup.test.js`, `ledger.test.js`: unit tests for each domain module.
- `tests/app.test.js`: starts the real app over HTTP, creates the society with the real seed script, and walks through every main flow. It ends with a check that every signed-in route calls an authorization helper. A new route without one fails the test.
- `tests/helpers.js`: shared fixtures, including a generated PDF for the agreement.
