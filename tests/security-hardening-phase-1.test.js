import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { csvCell } from '../src/pages/common.js';
import { extractBuiltinPdfText } from '../src/textEngines.js';
import { test } from 'node:test';
import { createNotifier } from '../src/notify.js';
import { buildCsvTemplate } from '../src/migration.js';
import { run, one, migrate } from '../src/db.js';
import { documentCompleteness } from '../src/documents.js';
import { makeTempDir, openTestDb, seedSociety } from './helpers.js';
import { buildCorrectionReport, buildWarningReport } from '../src/migration-core.js';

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

    migrate(db); // legacy cleanup belongs to the database migration, not notifier construction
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

    run(db, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'otp:legacy-other-template', 'sms', '9999999999', 'legacy_template',
    'OTP 777888', 'FAILED', 'echoed 777888', new Date().toISOString());
    migrate(db);
    const prefixedLegacy = one(db, 'SELECT body, error FROM notifications WHERE idempotency_key = ?', 'otp:legacy-other-template');
    assert.doesNotMatch(prefixedLegacy.body, /777888/);
    assert.equal(prefixedLegacy.error, null);

    const logs = [];
    const consoleNotifier = createNotifier({ db, provider: 'console', dryRun: false, logger: { log: (line) => logs.push(line) } });
    await consoleNotifier.send({ key: 'console-otp', channel: 'sms', to: '9999999999', template: 'login_code', body: 'Your code is 112233', transactional: true });
    assert.doesNotMatch(logs.join(' '), /112233/);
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

test('shared CSV encoder neutralises formula-like text, including leading whitespace', () => {
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('   =1+1'), "'   =1+1");
  assert.equal(csvCell('\t=1+1'), "'\t=1+1");
  assert.equal(csvCell('-not a numeric value'), "'-not a numeric value");
  assert.equal(csvCell(-125), '-125', 'numeric values retain their numeric representation');
  assert.equal(csvCell('Lift, maintenance'), '"Lift, maintenance"');
});

test('built-in PDF reader skips compressed streams that exceed the decompression ceiling', () => {
  const payload = Buffer.from('BT (This text must not be expanded without a limit) Tj ET');
  const normal = Buffer.concat([
    Buffer.from('%PDF-1.4\n<< /Filter /FlateDecode >>\nstream\n'),
    deflateSync(payload),
    Buffer.from('\nendstream\n%%EOF'),
  ]);
  assert.match(extractBuiltinPdfText(normal), /This text must not be expanded/);

  const bomb = Buffer.concat([
    Buffer.from('%PDF-1.4\n<< /Filter /FlateDecode >>\nstream\n'),
    deflateSync(Buffer.from('A'.repeat(3 * 1024 * 1024))),
    Buffer.from('\nendstream\n%%EOF'),
  ]);
  assert.equal(extractBuiltinPdfText(bomb), '');
});


test('built-in PDF reader enforces an aggregate inflation budget across streams', () => {
  const chunks = [Buffer.from('%PDF-1.4\n')];
  for (let i = 0; i < 12; i += 1) {
    const payload = Buffer.from('BT (A) Tj ET' + ' '.repeat(900 * 1024));
    chunks.push(Buffer.from('<< /Length 1 /Filter /FlateDecode >>\nstream\n'));
    chunks.push(deflateSync(payload));
    chunks.push(Buffer.from('\nendstream\nendobj\n'));
  }
  const extracted = extractBuiltinPdfText(Buffer.concat(chunks));
  assert.ok(extracted.split('A').length - 1 <= 8, 'aggregate inflated bytes are capped near 8 MiB');
});

test('migration correction and warning reports use the shared formula-safe CSV encoder', () => {
  const correction = buildCorrectionReport([{ row: 2, code: 'BAD', message: '   =1+1' }]);
  const warning = buildWarningReport([{ row: 3, code: 'WARN', message: '\n=1+1' }]);
  assert.match(correction, /'   =1\+1/);
  assert.match(warning, /'\n=1\+1/);
});


test('unknown legacy uploader relationships stay unknown and are excluded from owner completeness', async () => {
  const dir = await makeTempDir('clearblock-legacy-document-privacy-');
  const db = openTestDb(dir);
  try {
    seedSociety(db);
    const flatId = one(db, 'SELECT id FROM flats ORDER BY id LIMIT 1').id;
    const ownerId = run(db, `INSERT INTO users (name, role, relation, flat_id, created_at)
      VALUES ('Privacy Test Owner', 'MEMBER', 'OWNER', ?, ?)`, flatId, new Date().toISOString()).lastId;
    const tenantId = run(db, `INSERT INTO users (name, role, relation, flat_id, created_at)
      VALUES ('Privacy Test Tenant', 'MEMBER', 'TENANT', ?, ?)`, flatId, new Date().toISOString()).lastId;
    const now = new Date().toISOString();

    run(db, `INSERT INTO documents (flat_id, scope, doc_type, title, uploaded_by, uploader_relation_at_upload, created_at)
      VALUES (?, 'FLAT', 'AGREEMENT_FOR_SALE', 'Legacy unknown relationship', ?, NULL, ?)`, flatId, tenantId, now);
    run(db, `INSERT INTO documents (flat_id, scope, doc_type, title, uploaded_by, uploader_relation_at_upload, created_at)
      VALUES (?, 'FLAT', 'POSSESSION_LETTER', 'Explicit owner upload', ?, 'OWNER', ?)`, flatId, ownerId, now);

    // Re-running startup migration must never infer an old upload's relationship from today's user role.
    migrate(db);
    assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE title = ?', 'Legacy unknown relationship').uploader_relation_at_upload, null);

    const completeness = documentCompleteness(db, flatId, 'OWNER', ownerId);
    assert.ok(!completeness.uploadedNotVerified.includes('AGREEMENT_FOR_SALE'),
      'an unknown legacy upload is not counted as an owner-visible document');
    assert.ok(completeness.uploadedNotVerified.includes('POSSESSION_LETTER'),
      'an explicitly recorded owner upload remains visible');
    assert.ok(completeness.missing.includes('AGREEMENT_FOR_SALE'));
  } finally {
    db.close();
  }
});
