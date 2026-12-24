import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNotifier } from '../src/notify.js';
import { buildCsvTemplate } from '../src/migration.js';
import { run, one } from '../src/db.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';

test('login-code notifications deliver the code but never persist it in SQLite', async () => {
  const dir = await makeTempDir('clearblock-otp-redaction-');
  const db = openTestDb(dir);
  try {
    seedSociety(db);
    run(db, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'legacy-otp', 'sms', '9999999999', 'login_code',
    'Your login code is 123456. It expires in 10 minutes.', 'FAILED', 'provider echoed 123456', new Date().toISOString());

    const notifier = createNotifier({ db, provider: 'memory', dryRun: false });
    const legacy = one(db, 'SELECT body FROM notifications WHERE idempotency_key = ?', 'legacy-otp');
    assert.doesNotMatch(legacy.body, /123456/);
    assert.match(legacy.body, /intentionally not retained/);
    assert.equal(one(db, 'SELECT error FROM notifications WHERE idempotency_key = ?', 'legacy-otp').error, null);

    const code = '654321';
    const result = await notifier.send({
      key: 'new-otp', channel: 'sms', to: '9999999999', template: 'login_code',
      body: `Your login code is ${code}. It expires in 10 minutes.`, transactional: true,
    });
    assert.equal(result.status, 'SENT');
    assert.match(notifier.memory[0].body, new RegExp(code), 'the recipient-facing message still contains the code');
    const stored = one(db, 'SELECT body FROM notifications WHERE idempotency_key = ?', 'new-otp');
    assert.doesNotMatch(stored.body, new RegExp(code));
    assert.match(stored.body, /intentionally not retained/);
  } finally {
    db.close();
  }
});

test('migration CSV templates contain a UTF-8 BOM and real CRLF row separators', () => {
  const csv = buildCsvTemplate(['name', 'notes'], ['Lift Services', 'Line one, line two']);
  assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = csv.toString('utf8').slice(1);
  assert.ok(text.includes('\r\n'), 'CSV rows use CRLF');
  assert.equal(text.split('\r\n').length, 2);
  assert.doesNotMatch(text, /\\r\\n/, 'the file must not contain literal escape sequences');
  assert.doesNotMatch(text, /\\uFEFF/, 'the file must not contain a literal BOM escape');
});
