# Operations

This is the runbook for the person who keeps the server running: the office's technical volunteer or a paid administrator.

## Keys: store them before anything else

| Key | Where it is used | If it is lost |
| --- | --- | --- |
| `HSMS_MASTER_KEY` | Encrypts stored documents and signs receipt checks. Created by `npm run keygen`. | Stored documents cannot be opened, and the server refuses to start with any other key. |
| `BACKUP_PASSPHRASE` | Encrypts backups. | Backups cannot be opened. |

Store both in the server's environment or a secrets store, never in git. Keep an offline copy of each, with the society's office records, in two places. The server stores a fingerprint of the master key in the database and refuses to start with a different key.

There is no key rotation tool yet.

## First start

1. Run `npm run keygen`. Copy the printed key into `.env`, and make the offline copy.
2. Copy `.env.example` to `.env`. Set `NODE_ENV=production`, `HSMS_PUBLIC_URL`, `BACKUP_PASSPHRASE`, and the notification settings. Leave `NOTIFY_DRY_RUN=1` until one real message has been tested.
3. Fill in `config/society.json`. Check each value against the society's records.
4. Run `npm run seed -- --chairman-name "Full name" --chairman-contact <email or 10-digit mobile>`. It refuses to run on a database that already has flats.
5. Start the server with `npm start`, or with Docker Compose. Sign in with the chairman's contact. The code arrives by the chosen channel.
6. Enter the monthly rates and each flat's carpet area. Then add the other officers from the Users page.
7. Check the Overview page. Its "Fix these first" box lists anything still open, such as a missing passphrase or dry-run notifications.

## Daily jobs

The server runs these inside its own process, once a day, in Indian Standard Time. Each job saves a marker, so a restart does not run it twice on the same day. A job that was due while the server was down runs when the server starts again, as long as its window is still open.

| Job | Time (IST) | What it does |
| --- | --- | --- |
| Cleanup | from 00:30 | Removes expired sessions and login codes. |
| Backup | from 02:00 | Writes and verifies an encrypted local backup; in production it also requires a configured private S3-compatible off-site store and verifies the uploaded object's size and SHA-256 metadata. Failures show on the Overview page. |
| Compliance | from 06:00 | Adds calendar rows for the current and next financial year. |
| Reminders | 10:00 to 19:00 | Sends payment reminders for bills due within three days and for overdue bills. |

The reminder window is in office hours by design. The job runs once a day, so a server that starts after 19:00 sends that day's reminders the next day.

## Backups

- **Contents:** the database, document vault, JSON configuration files and exports. The archive is encrypted with `BACKUP_PASSPHRASE` before it is written or uploaded.
- **Local location:** `data/backups/` (or the configured data directory's `backups/` folder). Local retention keeps the newest backup for each of the last 30 days and the first backup for each of the last 12 months.
- **Optional local mirror:** `HSMS_BACKUP_MIRROR_DIR` makes a second local copy and checks that it matches byte-for-byte. A mirror on the same disk, host or failure domain is **not off-site protection**.
- **Production off-site requirement:** configure all five `HSMS_BACKUP_S3_*` connection values shown in `.env.example` (endpoint, bucket, region, access key ID and secret access key). Use a private bucket and a dedicated least-privilege credential. Production backup creation fails if this object store is not fully configured.
- **Upload verification:** after local archive verification, the application uploads the encrypted archive over HTTPS and checks the remote object's content length and `x-amz-meta-hsms-sha256` metadata against the local bytes. This confirms the upload metadata; it does **not** prove that the object can later be retrieved or restored.
- **Remote retention:** the application applies retention to local backup files only. Configure and test bucket versioning/lifecycle/retention separately with the storage provider; do not assume local pruning deletes remote objects.
- **Remote recovery:** periodically retrieve an off-site object using the separately controlled restore process, verify it with `npm run backup:verify -- <file>`, and restore it into an isolated test instance. Record the result, restore time and recovered data checks. Do not set `HSMS_BACKUP_OFFSITE_VERIFIED=1` until a retrieved remote backup has passed an isolated restore. The application currently uploads and HEAD-checks objects; retrieval and restore remain operator-run procedures.

Commands:

```sh
npm run backup                          # make an encrypted backup, verify it and (in production) upload it off-site
npm run backup:list                     # list local backups, newest first
npm run backup:verify -- <file>         # decrypt and check every archive entry and the database
```

A successful local verification or remote metadata check is not a completed restore drill. Keep the backup passphrase and document master key in separate, approved custody arrangements. Never put either secret in Git, email, tickets or chat.

## Restore runbook

Use this when data is lost or damaged. Test it first on a copy (see the restore drill).

1. Stop the server. The restore refuses to run while the server is up.
2. Obtain the selected backup file from the local backup folder or retrieve it from the private off-site bucket using the approved restore credential and procedure.
3. Run `npm run backup:verify -- <file>`. Do not restore a backup that fails the check.
4. Run `npm run restore -- <file> --yes`. The restore replaces the database, the vault and the config files. It saves the current data first as a pre-restore backup when the existing database is present.
5. Use the original `HSMS_MASTER_KEY` for the restored vault and the original `BACKUP_PASSPHRASE` to open the backup. If either is unavailable, stop; do not improvise replacement keys.
6. Start the server. Check the Overview page, flat/member counts, a recent bill and receipt, document access and the audit chain. Record the restore result.

## Restore drill

Once a quarter, and before first use of real society records:

1. Retrieve the newest selected backup from the off-site store using the documented recovery credential (or copy a local backup for a local-only test).
2. Verify the archive before restoring.
3. Start a separate isolated instance with a separate empty data directory, the correct original keys and a different port. Do not point it at production storage.
4. Check the flat/member counts, a recent bill and receipt, document access and the audit chain. Record the restore duration and the point-in-time represented by the backup.
5. Stop the isolated instance and securely remove its temporary data according to the approved procedure. Record the date, operator, reviewer, result and any exceptions in the office records.

## Upgrades

1. Stop the server and make a backup.
2. Get the new code, then run `npm test`.
3. Start the server. Database changes are applied when it starts. The database records its schema version, and there is no downgrade.
4. Check the Overview page and sign in once.

If an upgrade fails, stop the server, restore the backup made in step 1 into the folder, and start the previous version.

## Monitoring

- `GET /healthz` returns `{"ok": true, "version": "..."}` when the server is running. Use it for uptime checks.
- The Overview page shows the state of each job, the audit chain, the backup status and the notification mode.
- The server log holds start-up messages, job results and errors. It never holds login codes, keys, form values or request bodies. In production, errors are logged as messages without stack traces.
- Check the backup job's status and error on the Overview page after the scheduled run. A failed upload means the production backup job is incomplete even if a local archive was created.

## Security notes

- Sign-in uses one-time codes. Codes expire after 10 minutes, and each code allows five attempts. Five codes are allowed per contact in 15 minutes. The response is the same whether or not the contact exists.
- Sessions end after two hours without activity. Cookies are `HttpOnly` and `SameSite=Lax`, and `Secure` when the public address uses https.
- Every signed-in form carries the session's token. Every POST must come from this site. The content security policy allows only the app's own scripts and styles.
- Uploads must be PDF, JPEG or PNG, up to 15 MB. The type is checked from the file's contents, not its name. Downloads are sent as attachments and are never cached.
- The data folder is created with mode `0700`, and the database file with `0600`.

## Limits to know about

- One process and one SQLite database per society. There is no high availability and no multi-society hosting.
- Backup and restore archive processing reads the archive and its contents into memory. Test with representative document volumes and keep within the documented resource limits before expanding the vault.
- The scheduler runs inside the server process. If the server is down at 02:00, the backup runs when the server starts again.
- GitHub Actions CI has run successfully on recent commits. The Docker image build and runtime remain unverified.
