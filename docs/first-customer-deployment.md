# First-customer deployment runbook

**Status: prepared, not approved for live customer records.** This runbook describes a production web service separate from the public static demo.

## Architecture selected for the first controlled pilot

- Node.js application, Node 22.13 or newer.
- SQLite database, encrypted document vault and backups stored beneath `/var/data`.
- One Render web-service instance in Singapore on the 1 CPU / 2 GB plan with a 5 GB persistent disk. At Render's currently published rates this is approximately USD $25/month compute + $1.25/month disk = USD $26.25/month base, before bandwidth overages, object-storage charges, email-provider charges, taxes and currency conversion. Reconfirm pricing at checkout. The app's current encrypted-backup implementation buffers archive content in memory, so the 2 GB plan is a safer pilot starting point than 512 MB; run a representative document-volume backup load test before cutover.
- HTTPS public endpoint and `/healthz` readiness check.
- GitHub CI checks gate automatic deployments.
- Email OTP through Resend as the initial notification path. This supports email addresses, not mobile-number OTP. SMS/WhatsApp requires a separately configured gateway and DLT-compliant templates.
- Encrypted backups are uploaded to a private S3-compatible object-storage bucket and checked remotely by size and SHA-256 metadata. The bucket is a separate service/account from the application disk.
- No automatic seeding. No sample people, sample flat owners, or demo transactions are copied into the customer database.

## Important platform constraints

1. Render's default filesystem is ephemeral. Only the mounted `/var/data` directory persists.
2. The application uses SQLite and a local encrypted document vault. Keep exactly one running instance; do not enable horizontal scaling.
3. A service-attached persistent disk requires a paid web service and disables zero-downtime deploys. Expect a short interruption during deploys.
4. The Render disk's automatic snapshots are not a substitute for application-consistent encrypted HSMS backups or off-site recovery.
5. This Blueprint is a proposed paid configuration. Do not apply it until the customer/owner has reviewed the recurring cost and accepted it.
6. The application can upload encrypted backups to a configured private S3-compatible object store and verifies remote size plus SHA-256 metadata. Actual retrieval and isolated restore, separate restore credentials, lifecycle/retention policy and measured recovery remain hard go-live gates.

## Blueprint setup

The repository-root `render.yaml` defines a separate `nirmman-aura-hsms-live` web service. It does not change the existing static demo service.

During initial Blueprint setup, set these values directly in the Render Dashboard:
- `HSMS_PUBLIC_URL`: the final HTTPS URL.
- `RESEND_API_KEY`: customer-approved email provider credential.
- `RESEND_FROM`: sender address on a domain verified by the email provider.
- `HSMS_BACKUP_S3_ENDPOINT`, `HSMS_BACKUP_S3_BUCKET`, `HSMS_BACKUP_S3_ACCESS_KEY_ID`, `HSMS_BACKUP_S3_SECRET_ACCESS_KEY`: private S3-compatible bucket details and a dedicated credential. Set `HSMS_BACKUP_S3_REGION` to the provider's signing region (`auto` for Cloudflare R2).

Render generates separate `HSMS_MASTER_KEY` and `BACKUP_PASSPHRASE` values. Export and escrow both securely under the society's approved key-custody procedure. Never put either value in Git, email, tickets or this chat.

The service copies `config/society.json` and `config/rules.json` to persistent storage on first start only. Later deployments preserve the customer-edited files and do not overwrite them with repository defaults. After configuration, run `npm run preflight` from the service shell. It must report no blockers before the pilot begins. Set `HSMS_BACKUP_OFFSITE_VERIFIED=1` only after an independently operated off-site encrypted copy has been retrieved and successfully restored in an isolated environment; a same-disk mirror or Render disk snapshot is not enough.

## Before any real records are entered

- [ ] Committee authorises the pilot, data controller/owner, system administrator and vendor responsibilities in recorded minutes.
- [ ] Society registration certificate and registered bye-laws obtained; legal identity and official contact details verified.
- [ ] CA confirms accounting policy, chart of accounts, opening balances, GST/TDS applicability and report mappings.
- [ ] Advocate/co-operative-law professional confirms applicable statutory and bye-law workflows and dates.
- [ ] Every configured rule has a primary source, version/date, checker and VERIFIED status. Contested/unknown rules remain disabled for operational decisions.
- [ ] Approved role-to-person matrix; no shared logins; account recovery and officer exit process tested.
- [ ] Email OTP delivery tested with representative committee/member accounts. Mobile OTP is not enabled by this Blueprint.
- [ ] Persistent storage test completed: create a non-sensitive test record, redeploy/restart, and verify it remains.
- [ ] Encrypted backup uploaded to the private off-site bucket, retrieved and successfully restored into an isolated test instance; remote size and SHA-256 metadata match.
- [ ] Remote bucket access is private; service credential is scoped to required object operations; separate restore credential and lifecycle/retention policy are documented and tested.
- [ ] Restore time and maximum acceptable data-loss window agreed and recorded.
- [ ] Security/privacy review covers authentication, authorisation, OTP abuse, file uploads, exports, audit log, retention, incident handling and access revocation.
- [ ] Migration rehearsal completed from signed source records; flat/member counts and every opening balance reconciled; exceptions signed off.
- [ ] Committee and representative members complete Marathi-first user acceptance, including mobile devices, print/export and accessibility.
- [ ] Existing society accounting/records remain authoritative throughout the parallel pilot.
- [ ] Written go-live approval records scope, date, rollback owner, support contacts and exit/export procedure.

## Cutover rules

- Do not seed or import any live data until the preflight and all acceptance gates are signed off.
- Do not bulk-import guessed flat owners, phone numbers, carpet areas, rates, opening balances or bank transactions.
- Never mark missing source evidence as zero, nil, verified or complete.
- No payment execution or bank credential collection is part of this system.
- A clean dashboard is not proof that omitted source records are complete.
- Keep the prior accounting records and statutory books available during the pilot.
- If reconciliation, backup recovery, permission isolation or OTP delivery fails, stop the pilot and return to the existing process.

## Operational ownership

Record named primary and deputy owners for: application administration, key custody, backups, restore drills, member onboarding/offboarding, finance review, security incidents, vendor access, and monthly access review. At least one person other than the operator must be able to retrieve the keys and restore a verified backup.

## Exit and portability

At contract end or on committee instruction, provide a verified encrypted backup, CSV/PDF exports where supported, document-vault export, data dictionary/schema version, key-custody transfer and deletion certificate for any vendor-held copies, subject to the society's retention obligations.

## Current readiness decision

**Not approved for production records.** The Blueprint is a technical deployment template, not evidence of successful infrastructure provisioning, security assessment, backup restore, financial validation or committee acceptance.
