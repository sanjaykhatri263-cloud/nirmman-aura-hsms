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
| Backup | from 02:00 | Writes an encrypted backup, then checks it. Failures show on the Overview page. |
| Compliance | from 06:00 | Adds calendar rows for the current and next financial year. |
| Reminders | 10:00 to 19:00 | Sends payment reminders for bills due within three days and for overdue bills. |

The reminder window is in office hours by design. The job runs once a day, so a server that starts after 19:00 sends that day's reminders the next day.

## Backups

- Contents: the database, the document vault, the config files and the exports. All of it is encrypted with `BACKUP_PASSPHRASE`.
- Where: `data/backups/`. If `HSMS_BACKUP_MIRROR_DIR` is set, each backup is also copied there.
- Retention: the last 30 daily and 12 monthly backups.
- Commands:

```sh
npm run backup                          # make a backup now, and check it
npm run backup:list                     # list stored backups, newest first
npm run backup:verify -- <file>         # open a backup and check every entry
```

- Off-site: copy the newest backup to a second location every week, such as an external drive kept elsewhere or a cloud bucket. The copy stays encrypted.

## Restore runbook

Use this when data is lost or damaged. Test it first on a copy (see the restore drill).

1. Stop the server. The restore refuses to run while the server is up.
2. Choose the backup. Run `npm run backup:list`, then `npm run backup:verify -- <file>`. Do not restore a backup that fails the check.
3. Run `npm run restore -- <file> --yes`. The restore replaces the database, the vault and the config files. It saves the current data first as a pre-restore backup, and prints where it is.
4. If the restore warns about a different master key, set the original `HSMS_MASTER_KEY` before starting. Otherwise the stored documents cannot be opened.
5. Start the server. Check the Overview page: the audit chain should be intact and the last backup should be recent.

## Restore drill

Once a quarter:

1. Copy the newest backup to a new empty folder.
2. Start a second server on that folder, with the same master key and a different port.
3. Sign in as the chairman, check the flat count, the latest bill and the latest receipt, and check the audit chain on the Audit page.
4. Stop the second server and delete the folder. Record the date and the result in the office records.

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

## Security notes

- Sign-in uses one-time codes. Codes expire after 10 minutes, and each code allows five attempts. Five codes are allowed per contact in 15 minutes. The response is the same whether or not the contact exists.
- Sessions end after two hours without activity. Cookies are `HttpOnly` and `SameSite=Lax`, and `Secure` when the public address uses https.
- Every signed-in form carries the session's token. Every POST must come from this site. The content security policy allows only the app's own scripts and styles.
- Uploads must be PDF, JPEG or PNG, up to 15 MB. The type is checked from the file's contents, not its name. Downloads are sent as attachments and are never cached.
- The data folder is created with mode `0700`, and the database file with `0600`.

## Limits to know about

- One process and one SQLite database per society. There is no high availability and no multi-society hosting.
- Backups read each file into memory. Switch to streaming before the vault grows large.
- The scheduler runs inside the server process. If the server is down at 02:00, the backup runs when the server starts again.
- GitHub Actions CI has run successfully on recent commits. The Docker image build and runtime remain unverified.
