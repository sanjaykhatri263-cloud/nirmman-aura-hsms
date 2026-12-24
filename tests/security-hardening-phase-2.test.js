import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { chmod, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import { getMeta, migrate, one, openDatabase, run, SCHEMA_VERSION } from '../src/db.js';
import { capture, extractBuiltinPdfText, textOperators } from '../src/textEngines.js';
import { makeTempDir } from './helpers.js';

const execFileAsync = promisify(execFile);

function makeFlateObj(id, body, extraDict = '') {
  return Buffer.concat([
    Buffer.from(`${id} 0 obj\n<< /Filter /FlateDecode ${extraDict}>>\nstream\n`),
    deflateSync(Buffer.from(body, 'latin1')),
    Buffer.from('\nendstream\nendobj\n'),
  ]);
}

test('built-in PDF reader detects /FlateDecode when dictionary contains nested << ... >> structures', () => {
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n'),
    makeFlateObj(1, 'BT (Nested DecodeParms works cleanly) Tj ET', '/DecodeParms << /Predictor 12 /Columns 4 >> /Length 42 '),
    Buffer.from('%%EOF'),
  ]);
  assert.match(extractBuiltinPdfText(pdf), /Nested DecodeParms works cleanly/);
});

test('built-in PDF reader extracts more than ten small valid compressed streams', () => {
  const parts = [Buffer.from('%PDF-1.4\n')];
  for (let i = 1; i <= 14; i += 1) {
    parts.push(makeFlateObj(i, `BT (SMALL_PAGE_${i}) Tj ET` + ' '.repeat(1024)));
  }
  parts.push(Buffer.from('%%EOF'));
  const text = extractBuiltinPdfText(Buffer.concat(parts));
  for (let i = 1; i <= 14; i += 1) {
    assert.match(text, new RegExp(`SMALL_PAGE_${i}\\b`), `missing stream ${i}`);
  }
});

test('built-in PDF reader skips a corrupt compressed stream without dropping later valid text', () => {
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n'),
    Buffer.from('1 0 obj\n<< /Filter /FlateDecode >>\nstream\nNOT_VALID_ZLIB_BYTES\nendstream\nendobj\n'),
    makeFlateObj(2, 'BT (VALID_LATER_PAGE_TEXT) Tj ET'),
    Buffer.from('%%EOF'),
  ]);
  assert.match(extractBuiltinPdfText(pdf), /VALID_LATER_PAGE_TEXT/);
});

test('built-in PDF reader does not count endstream tokens toward the real stream ceiling', () => {
  // 120 real streams produce 240 occurrences of "stream" (120 real + 120 inside "endstream").
  // With MAX_PDF_STREAMS = 200, all 120 must still be read when endstream is excluded.
  const parts = [Buffer.from('%PDF-1.4\n')];
  for (let i = 1; i <= 120; i += 1) {
    parts.push(makeFlateObj(i, `BT (S${i}) Tj ET`));
  }
  parts.push(Buffer.from('%%EOF'));
  const text = extractBuiltinPdfText(Buffer.concat(parts));
  assert.match(text, /\bS1\b/);
  assert.match(text, /\bS105\b/);
  assert.match(text, /\bS120\b/);
});

test('textOperators parses nested/escaped Tj and TJ strings linearly and survives unmatched delimiters', () => {
  const valid = 'BT (Hello (world) \\(escaped\\) \\101) Tj [(Part 1) -120 (Part 2)] TJ ET';
  assert.deepEqual(textOperators(valid), ['Hello (world) (escaped) A', 'Part 1Part 2']);

  const malformed = '('.repeat(150_000) + 'unclosed';
  const start = Date.now();
  const parsed = textOperators(malformed);
  assert.equal(Date.now() - start < 1000, true, 'unmatched parentheses must complete quickly in linear time');
  assert.deepEqual(parsed, []);

  const unclosedArray = '[(alpha) (beta';
  assert.deepEqual(textOperators(unclosedArray), []);
});

test('legacy OTP rows containing both digits and "intentionally not retained" are still scrubbed', async () => {
  const dir = await makeTempDir('clearblock-otp-exact-');
  const dbPath = join(dir, 'hsms.db');
  const db = openDatabase(dbPath);
  try {
    migrate(db);
    run(db, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'otp:sneaky-phrase', 'sms', '9999999999', 'login_code',
    'Code 998877 intentionally not retained', 'SENT', null, '2026-01-01T00:00:00.000Z');
    run(db, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'otp:non-login-template', 'sms', '9999999999', 'custom_sms',
    'Your OTP 445566 intentionally not retained', 'FAILED', 'gateway 445566', '2026-01-01T00:00:00.000Z');

    migrate(db);

    const row1 = one(db, 'SELECT body, error FROM notifications WHERE idempotency_key = ?', 'otp:sneaky-phrase');
    assert.equal(row1.body, 'One-time login code sent. The code is intentionally not retained.');
    assert.doesNotMatch(row1.body, /998877/);

    const row2 = one(db, 'SELECT body, error FROM notifications WHERE idempotency_key = ?', 'otp:non-login-template');
    assert.equal(row2.body, 'One-time login code sent. The code is intentionally not retained.');
    assert.equal(row2.error, null);
    assert.doesNotMatch(row2.body, /445566/);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('migrate fails safely when WAL truncation is blocked by a concurrent reader and clears once released', async () => {
  const dir = await makeTempDir('clearblock-wal-busy-');
  const dbPath = join(dir, 'hsms.db');
  let writer = openDatabase(dbPath);
  const reader = openDatabase(dbPath);
  try {
    migrate(writer);
    run(writer, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'otp:busy-reader', 'sms', '9999999999', 'login_code',
    'Your code is 551199', 'SENT', null, '2026-01-01T00:00:00.000Z');

    // Hold an active read snapshot so PRAGMA wal_checkpoint(TRUNCATE) returns busy=1.
    reader.exec('BEGIN; SELECT id FROM notifications LIMIT 1;');

    assert.throws(
      () => migrate(writer),
      /WAL truncation could not complete.*busy=1/,
    );

    // Even though WAL truncation was blocked, the table row itself is already scrubbed.
    assert.doesNotMatch(
      one(writer, 'SELECT body FROM notifications WHERE idempotency_key = ?', 'otp:busy-reader').body,
      /551199/,
    );

    reader.exec('ROLLBACK;');
    // Re-insert another unredacted row to confirm cleanup + checkpoint succeed once reader finishes.
    run(writer, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'otp:after-release', 'sms', '9999999999', 'login_code',
    'Your code is 662200', 'SENT', null, '2026-01-01T00:00:00.000Z');
    migrate(writer);
    assert.doesNotMatch(
      one(writer, 'SELECT body FROM notifications WHERE idempotency_key = ?', 'otp:after-release').body,
      /662200/,
    );
  } finally {
    reader.close();
    writer.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('schema v47 migrates v46 safely, recovers interrupted backfill, and never overwrites post-v47 office uploads on role change', async () => {
  const dir = await makeTempDir('clearblock-v47-migration-');
  const dbPath = join(dir, 'hsms.db');
  const db = openDatabase(dbPath);
  try {
    migrate(db);
    // Simulate a pre-v47 database: drop the v47 meta marker and simulate v46 state.
    run(db, "DELETE FROM meta WHERE key = 'migration:v47_uploader_relation_backfilled'");
    db.exec('PRAGMA user_version = 46');

    const flatId = run(db, "INSERT INTO flats (wing,number,carpet_sqft,occupancy,active) VALUES ('A','201',650,'OWNER_OCCUPIED',1)").lastId;
    const tenantId = run(db, "INSERT INTO users (name,role,relation,flat_id,active,created_at) VALUES ('Legacy Tenant','MEMBER','TENANT',?,1,'2026-01-01T00:00:00Z')", flatId).lastId;
    const officeId = run(db, "INSERT INTO users (name,role,relation,flat_id,active,created_at) VALUES ('Legacy Office','SECRETARY',NULL,?,1,'2026-01-01T00:00:00Z')", flatId).lastId;

    const legacyTenantDoc = run(db, "INSERT INTO documents (flat_id,scope,doc_type,title,uploaded_by,uploader_relation_at_upload,status,current_version,created_at) VALUES (?,'FLAT','LEASE_AGREEMENT','Legacy Lease',?,NULL,'UPLOADED',1,'2026-01-01T00:00:00Z')", flatId, tenantId).lastId;
    const legacyOfficeDoc = run(db, "INSERT INTO documents (flat_id,scope,doc_type,title,uploaded_by,uploader_relation_at_upload,status,current_version,created_at) VALUES (?,'FLAT','SHARE_CERTIFICATE','Legacy Share Cert',?,NULL,'VERIFIED',1,'2026-01-01T00:00:00Z')", flatId, officeId).lastId;

    // First upgrade migrates v46 -> v47 and backfills legacyTenantDoc while leaving office doc NULL.
    migrate(db);
    assert.equal(one(db, 'PRAGMA user_version').user_version, SCHEMA_VERSION);
    assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', legacyTenantDoc).uploader_relation_at_upload, 'TENANT');
    assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', legacyOfficeDoc).uploader_relation_at_upload, null);

    // Later convert the office user to TENANT and run migrate() again on restart.
    run(db, "UPDATE users SET role='MEMBER', relation='TENANT' WHERE id = ?", officeId);
    migrate(db);
    assert.equal(
      one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', legacyOfficeDoc).uploader_relation_at_upload,
      null,
      'post-v47 restart must never overwrite an office upload snapshot with a later role',
    );
    assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', legacyTenantDoc).uploader_relation_at_upload, 'TENANT');

    // Simulate interrupted backfill: column exists, meta marker absent, row still NULL.
    const lateDoc = run(db, "INSERT INTO documents (flat_id,scope,doc_type,title,uploaded_by,uploader_relation_at_upload,status,current_version,created_at) VALUES (?,'FLAT','OTHER','Interrupted Row',?,NULL,'UPLOADED',1,'2026-01-02T00:00:00Z')", flatId, tenantId).lastId;
    run(db, "DELETE FROM meta WHERE key = 'migration:v47_uploader_relation_backfilled'");
    migrate(db);
    assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', lateDoc).uploader_relation_at_upload, 'TENANT');
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('capture preserves split multi-byte UTF-8 Marathi text across subprocess chunks', async () => {
  const sample = 'सदनिका ए-३०४ ची देखभाल पावती क्रमांक १२३४५';
  const script = `
    const buf = Buffer.from(${JSON.stringify(sample)}, 'utf8');
    let i = 0;
    const tick = () => {
      if (i >= buf.length) return;
      process.stdout.write(buf.subarray(i, i + 1));
      i += 1;
      setTimeout(tick, 1);
    };
    tick();
  `;
  const res = await capture(process.execPath, ['-e', script], 5000);
  assert.equal(res.code, 0);
  assert.equal(res.timedOut, false);
  assert.equal(res.outputExceeded, false);
  assert.equal(res.stdout, sample);
  assert.ok(!res.stdout.includes('\uFFFD'), 'split Devanagari bytes must not corrupt UTF-8');
});

test('capture distinguishes timeout and output-limit truncation without corrupting trailing UTF-8', async () => {
  const timedOut = await capture(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], 150);
  assert.equal(timedOut.code, -1);
  assert.equal(timedOut.timedOut, true);
  assert.equal(timedOut.outputExceeded, false);
  assert.match(timedOut.stderr, /timed out/i);

  // Limit set mid-Devanagari character (3 bytes per char -> 10 bytes truncates inside 4th char).
  const capped = await capture(
    process.execPath,
    ['-e', "process.stdout.write('सदनिका'.repeat(20))"],
    5000,
    { maxStdoutBytes: 10 },
  );
  assert.equal(capped.code, -1);
  assert.equal(capped.outputExceeded, true);
  assert.equal(capped.timedOut, false);
  assert.equal(capped.stderr, 'Process output limit exceeded.');
  assert.equal(capped.stdout, 'सदन');
  assert.ok(!capped.stdout.includes('\uFFFD'));

  const stderrCapped = await capture(
    process.execPath,
    ['-e', "process.stderr.write('x'.repeat(200))"],
    5000,
    { maxStderrBytes: 50 },
  );
  assert.equal(stderrCapped.code, -1);
  assert.equal(stderrCapped.outputExceeded, true);
  assert.equal(stderrCapped.stderr, 'Process output limit exceeded.');
});

test('extractText reports output-limit truncation distinctly instead of claiming no text layer', async () => {
  const dir = await makeTempDir('clearblock-fake-pdftotext-');
  const bin = join(dir, 'pdftotext');
  try {
    await writeFile(bin, `#!/usr/bin/env node
if (process.argv.includes('-v')) { console.log('pdftotext fake 1.0'); process.exit(0); }
process.stdout.write('A'.repeat(3 * 1024 * 1024));
`);
    await chmod(bin, 0o755);

    const { stdout } = await execFileAsync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { extractText } from './src/textEngines.js';
         const r = await extractText({ buffer: Buffer.from('%PDF-1.4\\n%%EOF'), mime: 'application/pdf' });
         console.log(JSON.stringify(r));`,
      ],
      {
        cwd: process.cwd(),
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      },
    );
    const parsed = JSON.parse(stdout.trim());
    assert.equal(parsed.text, '');
    assert.equal(parsed.engine, 'none');
    assert.match(parsed.warnings.join(' '), /exceeded the safety limit/i);
    assert.doesNotMatch(parsed.warnings.join(' '), /No text layer found/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('WAL checkpoint recovery runs after a busy failure even when the retry scrubs zero new OTP rows', async () => {
  const dir = await makeTempDir('clearblock-wal-recovery-');
  const dbPath = join(dir, 'hsms.db');
  const walPath = `${dbPath}-wal`;
  const writer = openDatabase(dbPath);
  const reader = openDatabase(dbPath);
  try {
    migrate(writer);
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_verified_v1'), '1');
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_pending'), null);

    // 1. Insert a legacy OTP notification.
    run(writer, `INSERT INTO notifications
      (idempotency_key, channel, recipient, template, body, status, error, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'otp:wal-recovery-gap', 'sms', '9999999999', 'login_code',
    'Your code is 774411', 'SENT', null, '2026-01-01T00:00:00.000Z');

    // 2. Hold a concurrent read snapshot so WAL truncation reports busy=1.
    reader.exec('BEGIN; SELECT id FROM notifications LIMIT 1;');

    // 3. Confirm checkpoint failure is detected, row is scrubbed, pending marker persists, and WAL still holds OTP bytes.
    assert.throws(
      () => migrate(writer),
      /WAL truncation could not complete.*busy=1/,
    );
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_pending'), '1');
    assert.doesNotMatch(
      one(writer, 'SELECT body FROM notifications WHERE idempotency_key = ?', 'otp:wal-recovery-gap').body,
      /774411/,
    );
    const walWhileBusy = existsSync(walPath) ? readFileSync(walPath) : Buffer.alloc(0);
    assert.equal(walWhileBusy.includes(Buffer.from('774411')), true, 'WAL still retains pre-scrub OTP bytes while busy');

    // 4. Close the original writer while the reader still holds its WAL snapshot.
    // This simulates the application process stopping after the failed checkpoint.
    writer.close();

    // 5. Release the reader, then open a fresh writer connection to the same database.
    reader.exec('ROLLBACK;');
    writer = openDatabase(dbPath);

    // 6. Retry startup migration WITHOUT inserting another OTP (scrub changes zero rows).
    migrate(writer);

    // 7. Confirm recovery cleared the pending marker and kept verified=1.
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_pending'), null);
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_verified_v1'), '1');

    // 8. Verify OTP bytes are gone from both main DB and WAL.
    const dbBytes = readFileSync(dbPath);
    const walAfter = existsSync(walPath) ? readFileSync(walPath) : Buffer.alloc(0);
    assert.equal(dbBytes.includes(Buffer.from('774411')), false, 'main DB must not contain scrubbed OTP bytes');
    assert.equal(walAfter.includes(Buffer.from('774411')), false, 'WAL must not contain scrubbed OTP bytes after recovery');

    // 9. Verify an ordinary subsequent startup/migration remains successful and idempotent.
    migrate(writer);
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_pending'), null);
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_verified_v1'), '1');

    // 10. Verify upgrade from a prior state without otp_wal_checkpoint_verified_v1 also recovers.
    run(writer, "DELETE FROM meta WHERE key = 'migration:otp_wal_checkpoint_verified_v1'");
    reader.exec('BEGIN; SELECT id FROM notifications LIMIT 1;');
    assert.throws(() => migrate(writer), /WAL truncation could not complete.*busy=1/);
    reader.exec('ROLLBACK;');
    migrate(writer);
    assert.equal(getMeta(writer, 'migration:otp_wal_checkpoint_verified_v1'), '1');
  } finally {
    reader.close();
    writer.close();
    await rm(dir, { recursive: true, force: true });
  }
});
