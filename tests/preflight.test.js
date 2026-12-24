import test from 'node:test';
import assert from 'node:assert/strict';
import { productionPreflight } from '../src/preflight.js';

function readyConfig() {
  return {
    rootDir: '/app',
    dataDir: '/var/lib/hsms',
    backupMirrorDir: '',
    backupOffsiteVerified: true,
    backupObjectStore: { enabled: true },
    production: true,
    publicUrl: 'https://society.example.org',
    cookieSecure: true,
    masterKey: Buffer.alloc(32, 7),
    backupPassphrase: 'separate-backup-passphrase',
    notify: { provider: 'resend', resendApiKey: 'test-key', resendFrom: 'office@example.org', dryRun: true },
    society: { name: 'Example Society', address: 'Pune', registration_no: 'PUN/123/2020', email: 'office@example.org', phone: '9876543210' },
    rules: { billing: { interest: { status: 'VERIFIED' } }, gst: { status: 'VERIFIED' } },
  };
}

test('production preflight passes configuration but retains non-certification warnings', () => {
  const result = productionPreflight(readyConfig());
  assert.equal(result.ready, true);
  assert.deepEqual(result.blockers, []);
  assert.ok(result.warnings.some((item) => item.includes('NOTIFY_DRY_RUN')));
  assert.ok(result.warnings.some((item) => item.includes('cannot prove')));
});

test('production preflight detects a backup passphrase that reuses the master key in base64 form', () => {
  const config = readyConfig();
  config.backupPassphrase = config.masterKey.toString('base64');
  const result = productionPreflight(config);
  assert.equal(result.ready, false);
  assert.ok(result.blockers.some((item) => item.includes('Use a backup passphrase different from HSMS_MASTER_KEY')));
});

test('production preflight rejects equivalent master-key encodings and whitespace-only passphrases', () => {
  const key = Buffer.alloc(32, 7);
  for (const encoded of [key.toString('base64').replace(/=+$/, ''), key.toString('base64url'), key.toString('hex'), ` ${key.toString('base64')} `]) {
    const config = readyConfig();
    config.backupPassphrase = encoded;
    const result = productionPreflight(config);
    assert.equal(result.ready, false, `rejected reused key encoding: ${encoded.slice(0, 12)}`);
    assert.ok(result.blockers.some((item) => item.includes('different from HSMS_MASTER_KEY')));
  }
  const spaces = readyConfig();
  spaces.backupPassphrase = '                ';
  assert.equal(productionPreflight(spaces).ready, false);
});

test('production preflight blocks insecure URL, in-repository data, missing off-site backup and weak secrets', () => {
  const config = readyConfig();
  config.publicUrl = 'http://society.example.org';
  config.cookieSecure = false;
  config.dataDir = '/app/data';
  config.backupOffsiteVerified = false;
  config.backupPassphrase = 'short';
  config.masterKey = null;
  const result = productionPreflight(config);
  assert.equal(result.ready, false);
  assert.ok(result.blockers.some((item) => item.includes('HTTPS')));
  assert.ok(result.blockers.some((item) => item.includes('persistent, access-controlled volume')));
  assert.ok(result.blockers.some((item) => item.includes('off-site encrypted backup')));
  assert.ok(result.blockers.some((item) => item.includes('BACKUP_PASSPHRASE')));
  assert.ok(result.blockers.some((item) => item.includes('HSMS_MASTER_KEY')));
});

test('production preflight blocks unverified or contested rule values', () => {
  const config = readyConfig();
  config.rules.billing.interest.status = 'PARTLY VERIFIED';
  config.rules.gst.status = 'CONTESTED';
  const result = productionPreflight(config);
  assert.equal(result.ready, false);
  assert.ok(result.blockers.some((item) => item.includes('billing.interest.status is PARTLY VERIFIED')));
  assert.ok(result.blockers.some((item) => item.includes('gst.status is CONTESTED')));
});

test('production preflight validates provider settings and society identity', () => {
  const config = readyConfig();
  config.notify = { provider: 'webhook', webhookUrl: 'http://insecure.example.org', webhookToken: '' };
  config.society.registration_no = '';
  const result = productionPreflight(config);
  assert.ok(result.blockers.some((item) => item.includes('HTTPS endpoint')));
  assert.ok(result.blockers.some((item) => item.includes('NOTIFY_WEBHOOK_TOKEN')));
  assert.ok(result.blockers.some((item) => item.includes('registration_no')));
});

test('a local backup mirror is not accepted as proof of off-site recovery', () => {
  const config = readyConfig();
  config.backupMirrorDir = '/var/data/backup-mirror';
  config.backupOffsiteVerified = false;
  const result = productionPreflight(config);
  assert.equal(result.ready, false);
  assert.ok(result.blockers.some((item) => item.includes('same-disk mirror or platform snapshot alone is not sufficient')));
});

test('production preflight blocks missing S3-compatible off-site backup configuration', () => {
  const config = readyConfig();
  config.backupObjectStore = { enabled: false };
  const result = productionPreflight(config);
  assert.equal(result.ready, false);
  assert.ok(result.blockers.some((item) => item.includes('Configure private S3-compatible off-site backup storage')));
});
