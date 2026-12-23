# Storage architecture decision: Google Drive and HSMS

**Status:** Recommended architecture; integration not yet enabled.

## Decision

Use the HSMS relational database as the authoritative system of record for members, flats, bills, receipts, allocations, vouchers, approvals, assets, work orders, procurement, compliance and audit events. Use Google Drive as an optional document and encrypted-backup repository.

Drive is a file service. It does not provide the relational constraints, transactional multi-record updates, ledger invariants or domain-level authorization that the HSMS requires.

## Target topology

```text
Mobile / Desktop browser
        |
        | HTTPS + session + CSRF
        v
HSMS application server
   |                 |
   | SQL transaction | OAuth 2.0 / Drive API
   v                 v
Relational DB     Society-controlled Drive
(authoritative)   (documents / encrypted backups)
   |                 |
   +---- metadata ---+
      file ID, SHA-256, version, category,
      owner, related entity, access class

Independent encrypted backup + restore verification
```

## What belongs where

| Data | Authoritative location | Drive use |
|---|---|---|
| Member, flat and role records | HSMS database | No primary copy |
| Bills, receipts, allocations, vouchers and approvals | HSMS database | Signed/exported supporting files only |
| Bank statement rows and matches | HSMS database | Original statement file may be retained as evidence |
| Agreements, invoices, quotations, minutes, certificates and photos | File repository with HSMS metadata | Suitable primary file store |
| Audit events and business state transitions | HSMS database | Periodic export/backup copy only |
| Database backup | Encrypted backup artifact | Off-site copy, never sole copy |
| App secrets, OAuth refresh tokens and service-account keys | Secret manager / protected server environment | Never in Drive folders or source control |

## Drive integration requirements

- Use the Google Drive API through the backend only.
- Prefer OAuth 2.0 user consent for a society-controlled account. Select the narrowest practical scope and avoid broad Drive access if per-file access can meet the use case.
- If using a Shared Drive, confirm that the society account owns/administers it and that committee access is governed by society policy.
- Do not assume a service account's files consume or inherit the society account's storage. Google documents service-account ownership separately; test ownership and sharing before choosing that model.
- Store refresh tokens encrypted at rest; rotate/revoke on disconnect and log administrative actions.
- Do not expose Drive file IDs as authorization. Every download must first pass HSMS permission checks.
- Default to private files and no “anyone with the link” permissions.
- Store content SHA-256, byte size, MIME type, upload operator, timestamp, Drive revision/version, related record and classification.
- Upload sensitive backup archives only after application-level encryption. Verify integrity after retrieval.
- Add retry/backoff for rate limits, resumable uploads for large files, duplicate detection and idempotency.
- Provide a local export/backup route so the society is not locked into one Google account.

## appDataFolder caution

Google's Drive API appDataFolder is hidden from the Drive UI and only accessible to the creating application. It is suitable for private app configuration, not for society documents that committee members need to browse or share. Google also documents that appDataFolder files cannot be shared and may be deleted when the app is uninstalled or the user deletes the folder.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Personal account owner leaves committee | Society-controlled account / Shared Drive and documented admin succession |
| Accidental public sharing | Private-by-default, restricted permissions, periodic ACL review |
| Token compromise | Backend-only OAuth, encrypted token storage, revocation and audit log |
| File deleted or overwritten | Revision metadata, independent encrypted backups, retention and restore tests |
| Duplicate uploads | SHA-256 deduplication and idempotency key |
| API quota / outage | Queue/retry, visible sync state, local temporary staging and no loss of DB transaction |
| Drive unavailable | Core ledger and workflows continue; document upload queues or reports degraded state |
| False assumption of backup | Scheduled integrity verification and actual restore drill |

## Go-live checklist

- [ ] Society-controlled Google account / Shared Drive chosen.
- [ ] Folder structure and ownership approved by committee.
- [ ] OAuth consent screen and least-privilege scopes configured.
- [ ] Backend secret storage available; no credentials in GitHub or browser bundle.
- [ ] Access matrix and file classification approved.
- [ ] Upload/download, revocation, duplicate, quota and outage tests pass.
- [ ] Encrypted backup upload and checksum verification pass.
- [ ] Restore drill succeeds using an independently retained copy.
- [ ] Retention, deletion, member access and committee handover policy documented.

## References

- Google Drive API overview: https://developers.google.com/workspace/drive/api/guides/about-sdk
- Create and manage files / ownership: https://developers.google.com/workspace/drive/api/guides/create-file
- Application data folder: https://developers.google.com/workspace/drive/api/guides/appdata
- OAuth 2.0 web server applications: https://developers.google.com/identity/protocols/oauth2/web-server
- Drive API quotas: https://developers.google.com/workspace/drive/api/guides/quotas
