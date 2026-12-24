import { relative, sep } from 'node:path';

/**
 * Checks production configuration before the first real society record is entered.
 * This is deliberately conservative: it checks configuration, not legal, accounting,
 * infrastructure, security-assessment or user-acceptance evidence.
 */
function within(parent, child) {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + sep) && rel !== '..');
}

function collectRuleStatuses(value, path = 'rules', found = []) {
  if (!value || typeof value !== 'object') return found;
  if (typeof value.status === 'string') found.push({ path: path + '.status', status: value.status });
  for (const [key, child] of Object.entries(value)) {
    if (key === 'status' || key.startsWith('_')) continue;
    if (child && typeof child === 'object') collectRuleStatuses(child, path + '.' + key, found);
  }
  return found;
}

export function productionPreflight(config) {
  const blockers = [];
  const warnings = [];
  const add = (message) => blockers.push(message);

  if (!config.production) add('Set NODE_ENV=production.');
  if (!config.cookieSecure || !/^https:\/\//i.test(config.publicUrl || '')) add('Set HSMS_PUBLIC_URL to the final HTTPS customer URL; secure session cookies depend on it.');
  if (!Buffer.isBuffer(config.masterKey) || config.masterKey.length < 32) add('Set a valid HSMS_MASTER_KEY generated with npm run keygen.');
  const passphrase = String(config.backupPassphrase || '').trim();
  if (passphrase.length < 16) add('Set BACKUP_PASSPHRASE to a strong, separately stored passphrase of at least 16 characters.');
  if (Buffer.isBuffer(config.masterKey) && config.masterKey.length >= 32 && passphrase) {
    const candidates = [passphrase];
    const compact = passphrase.replace(/\\s+/g, '');
    candidates.push(compact);
    for (const encoded of [compact, compact.replace(/-/g, '+').replace(/_/g, '/')]) {
      if (/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) candidates.push(Buffer.from(encoded, 'base64').toString('base64'));
    }
    if (/^[A-Fa-f0-9]+$/.test(compact) && compact.length % 2 === 0) candidates.push(Buffer.from(compact, 'hex').toString('base64'));
    if (candidates.includes(config.masterKey.toString('base64'))
      || candidates.includes(config.masterKey.toString('base64url'))
      || candidates.includes(config.masterKey.toString('hex'))
      || Buffer.from(passphrase, 'utf8').equals(config.masterKey)) {
      add('Use a backup passphrase different from HSMS_MASTER_KEY.');
    }
  }

  if (within(config.rootDir, config.dataDir)) add('Move HSMS_DATA_DIR outside the application/source directory onto a persistent, access-controlled volume.');
  if (!config.backupObjectStore?.enabled) add('Configure private S3-compatible off-site backup storage (HTTPS endpoint, bucket, region and dedicated access credentials).');
  if (!config.backupOffsiteVerified) add('Complete an off-site encrypted backup upload, retrieve it and successfully restore it in an isolated environment, then set HSMS_BACKUP_OFFSITE_VERIFIED=1. A same-disk mirror or platform snapshot alone is not sufficient.');

  const provider = config.notify?.provider;
  if (!['resend', 'webhook'].includes(provider)) add('Choose a production notification provider (resend or webhook); console/memory are not customer delivery providers.');
  if (provider === 'resend' && (!config.notify.resendApiKey || !config.notify.resendFrom)) add('Configure RESEND_API_KEY and RESEND_FROM.');
  if (provider === 'webhook') {
    if (!/^https:\/\//i.test(config.notify.webhookUrl || '')) add('Set NOTIFY_WEBHOOK_URL to an HTTPS endpoint.');
    if (!config.notify.webhookToken) add('Set NOTIFY_WEBHOOK_TOKEN.');
  }
  if (config.notify?.dryRun) warnings.push('NOTIFY_DRY_RUN is enabled: reminders and notices are not sent. Keep this during testing; switch it off only after an approved real-message test.');

  for (const field of ['name', 'address', 'registration_no', 'email', 'phone']) {
    if (!String(config.society?.[field] ?? '').trim()) add('Complete config/society.json field: ' + field + '.');
  }

  const statuses = collectRuleStatuses(config.rules);
  if (statuses.length === 0) add('No source-status entries were found in config/rules.json; review the rules register before go-live.');
  for (const item of statuses) {
    if (item.status.toUpperCase() !== 'VERIFIED') add('Professional/source review required: ' + item.path + ' is ' + item.status + '.');
  }

  warnings.push('This preflight checks configuration only. It cannot prove persistent-volume behaviour, restore success, security-test results, migration reconciliation, role acceptance, accounting correctness, or CA/advocate approval.');
  return { ready: blockers.length === 0, blockers, warnings };
}
