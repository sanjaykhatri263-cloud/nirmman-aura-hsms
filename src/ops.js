import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { applyRetention, createBackup, verifyBackup } from './backup.js';
import { uploadBackupToS3 } from './backup-object-store.js';
import { cleanupAuth } from './auth.js';
import { appendAudit, verifyAuditChain } from './audit.js';
import { buildComplianceCalendar, syncCalendar } from './compliance.js';
import { APP_VERSION } from './config.js';
import { addDays, fyOf, istDate } from './dates.js';
import { many, getMeta, setMeta } from './db.js';
import { hmacHex, safeEqual } from './crypto.js';
import { formatINR } from './money.js';

/**
 * Operations shared by the admin pages and the scheduler: encrypted backups, payment reminders,
 * compliance calendar sync, housekeeping, and the status shown on the overview.
 * Every function takes the application context `c` (db, config, society, rules, keys, notifier).
 */

export const BACKUP_NAME = /^hsms-[A-Za-z0-9-]+\.hsmsbak$/;

/** Receipt verification token: a short HMAC, so a printed receipt can be checked without exposing data. */
export function receiptToken(keys, receiptNo) {
  return hmacHex(keys.receipt, receiptNo).slice(0, 16);
}

export function verifyReceiptToken(keys, receiptNo, token) {
  return safeEqual(receiptToken(keys, receiptNo), String(token ?? ''));
}

function recordJob(c, name, status, detail) {
  setMeta(c.db, `job:${name}`, JSON.stringify({ at: new Date().toISOString(), status, detail: String(detail ?? '').slice(0, 300) }));
}

/**
 * Creates an encrypted backup, checks it can be opened and read back, then applies retention.
 * The backup is refused if BACKUP_PASSPHRASE is not configured, so nothing is ever stored unencrypted.
 */
export async function makeBackup(c, { reason, actorId = null }) {
  const passphrase = c.config.backupPassphrase;
  if (!passphrase) throw new Error('BACKUP_PASSPHRASE is not set on the server, so no backup was made.');
  const head = verifyAuditChain(c.db).head;
  const out = await createBackup({
    db: c.db,
    vaultDir: c.config.vaultDir,
    configDir: c.config.configDir,
    backupDir: c.config.backupDir,
    passphrase,
    reason,
    mirrorDir: c.config.backupMirrorDir || null,
    appVersion: APP_VERSION,
    auditHead: head,
  });
  const check = await verifyBackup({ file: out.file, passphrase, scratchDir: c.config.dataDir });
  if (!check.ok) throw new Error(`The new backup failed its own check: ${check.errors.slice(0, 3).join('; ')}`);
  let offsite = null;
  if (c.config.backupObjectStore?.enabled) {
    offsite = await uploadBackupToS3({ file: out.file, store: c.config.backupObjectStore });
  } else if (c.config.production) {
    throw new Error('Production backup is incomplete: configure private S3-compatible off-site storage before relying on this backup.');
  }
  const retention = await applyRetention({ backupDir: c.config.backupDir, keepDaily: 30, keepMonthly: 12, protect: [out.file] });
  const name = basename(out.file);
  setMeta(c.db, 'backup_last', JSON.stringify({ at: new Date().toISOString(), name, bytes: out.bytes, verified: true, offsiteKey: offsite?.key ?? null }));
  setMeta(c.db, 'backup_error', '');
  appendAudit(c.db, {
    actorId,
    action: 'BACKUP_CREATED',
    entity: 'backups',
    entityId: name,
    payload: { reason, bytes: out.bytes, sha256: out.sha256, offsiteKey: offsite?.key ?? null, offsiteSha256: offsite?.sha256 ?? null, pruned: retention.deleted.length },
  });
  return { name, bytes: out.bytes, sha256: out.sha256, offsiteKey: offsite?.key ?? null, pruned: retention.deleted.length };
}

export async function checkStoredBackup(c, name, { actorId = null } = {}) {
  if (!BACKUP_NAME.test(name)) throw new Error('That is not a backup file name');
  if (!c.config.backupPassphrase) throw new Error('BACKUP_PASSPHRASE is not set, so backups cannot be opened for checking');
  const result = await verifyBackup({ file: join(c.config.backupDir, name), passphrase: c.config.backupPassphrase, scratchDir: c.config.dataDir });
  appendAudit(c.db, {
    actorId,
    action: result.ok ? 'BACKUP_VERIFIED' : 'BACKUP_VERIFY_FAILED',
    entity: 'backups',
    entityId: name,
    payload: { errors: result.errors.slice(0, 5) },
  });
  return result;
}

export async function listStoredBackups(c) {
  const names = await readdir(c.config.backupDir).catch(() => []);
  const rows = [];
  for (const name of names.filter((n) => BACKUP_NAME.test(n)).sort().reverse()) {
    const info = await stat(join(c.config.backupDir, name));
    rows.push({ name, bytes: info.size, modified: info.mtime.toISOString() });
  }
  return rows;
}

/** Sends payment reminders for bills due within three days or overdue. Each stage is sent once per bill and person. */
export async function sendDueReminders(c, today = istDate()) {
  const bills = many(
    c.db,
    `SELECT b.id, b.flat_id, b.period, b.due_on, b.total_paise, b.paid_paise, f.wing, f.number
       FROM bills b JOIN flats f ON f.id = b.flat_id
      WHERE b.status IN ('OPEN', 'PARTIAL') AND b.total_paise > b.paid_paise AND b.due_on <= ?`,
    addDays(today, 3),
  );
  let sent = 0;
  let skipped = 0;
  for (const b of bills) {
    const overdue = b.due_on < today;
    const stage = overdue ? `overdue-${today.slice(0, 7)}` : 'due-soon';
    const outstanding = formatINR(b.total_paise - b.paid_paise);
    const users = many(c.db, "SELECT id, email, phone FROM users WHERE active = 1 AND role = 'MEMBER' AND flat_id = ?", b.flat_id);
    for (const u of users) {
      const to = u.email || u.phone;
      if (!to) {
        skipped += 1;
        continue;
      }
      const pay = c.society.upi_id ? ` Pay by UPI to ${c.society.upi_id}, quoting flat ${b.wing}-${b.number}.` : '';
      const body = `${c.society.name}: maintenance for ${b.period} (flat ${b.wing}-${b.number}) is ${overdue ? 'overdue' : 'due'} on ${b.due_on}. Outstanding ${outstanding}.${pay}`;
      const result = await c.notifier.send({
        key: `due:${b.id}:${stage}:${u.id}`,
        channel: u.email ? 'email' : 'sms',
        to,
        template: 'maintenance_reminder',
        subject: `${c.society.name}: maintenance ${overdue ? 'overdue' : 'due'}`,
        body,
      });
      if (result.status === 'SENT' || result.status === 'DRY_RUN') sent += 1;
    }
  }
  return { candidates: bills.length, sent, skipped };
}

/** Adds this and next financial year to the compliance calendar. Existing rows, and their DONE status, are kept. */
export function syncComplianceCalendar(c, today = istDate()) {
  const fy = fyOf(today, c.rules.fy_start_month ?? 4);
  const startYear = Number(fy.slice(0, 4));
  const nextFy = `${startYear + 1}-${String((startYear + 2) % 100).padStart(2, '0')}`;
  const gstEnabled = Boolean(c.rules.gst?.enabled);
  const items = [
    ...buildComplianceCalendar({ fy, rules: c.rules, gstEnabled }),
    ...buildComplianceCalendar({ fy: nextFy, rules: c.rules, gstEnabled }),
  ];
  return { fy, inserted: syncCalendar(c.db, items) };
}

export function housekeeping(c) {
  return cleanupAuth(c.db, Date.now());
}

/** Records the outcome of a scheduled job, so the overview can show when each job last ran. */
export const jobs = {
  async backup(c) {
    try {
      const result = await makeBackup(c, { reason: 'scheduled' });
      recordJob(c, 'backup', 'ok', result.name);
      return result;
    } catch (err) {
      setMeta(c.db, 'backup_error', JSON.stringify({ at: new Date().toISOString(), message: err.message }));
      appendAudit(c.db, { action: 'BACKUP_FAILED', entity: 'backups', payload: { message: err.message } });
      recordJob(c, 'backup', 'failed', err.message);
      throw err;
    }
  },
  async reminders(c) {
    const result = await sendDueReminders(c);
    recordJob(c, 'reminders', 'ok', `${result.sent} sent, ${result.skipped} without contact`);
    return result;
  },
  compliance(c) {
    const result = syncComplianceCalendar(c);
    recordJob(c, 'compliance', 'ok', `${result.inserted} calendar rows added for ${result.fy}`);
    return result;
  },
  cleanup(c) {
    const result = housekeeping(c);
    recordJob(c, 'cleanup', 'ok', `${result.sessions} sessions, ${result.challenges} login codes removed`);
    return result;
  },
};

/** Everything the overview and the backup page need to show whether the system is healthy. */
export function systemStatus(c) {
  const read = (key) => {
    const raw = getMeta(c.db, key);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  return {
    backupLast: read('backup_last'),
    backupError: read('backup_error'),
    jobs: { backup: read('job:backup'), reminders: read('job:reminders'), compliance: read('job:compliance'), cleanup: read('job:cleanup') },
    chain: verifyAuditChain(c.db),
    passphraseSet: Boolean(c.config.backupPassphrase),
    notify: { provider: c.config.notify.provider, dryRun: c.config.notify.dryRun },
  };
}
