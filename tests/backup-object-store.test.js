import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { uploadBackupToS3 } from '../src/backup-object-store.js';

const store = {
  endpoint: 'https://account.r2.cloudflarestorage.com',
  bucket: 'society-backups',
  region: 'auto',
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key-not-real',
  prefix: 'nirmman-aura/production',
};

test('uploads only the encrypted backup and verifies remote size and SHA-256 metadata', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hsms-s3-backup-'));
  const file = join(dir, 'hsms-2026-12-23-manual-ab12cd.hsmsbak');
  const bytes = Buffer.from('HSMSBK01 encrypted test payload');
  await writeFile(file, bytes);
  const checksum = createHash('sha256').update(bytes).digest('hex');
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), method: options.method, headers: options.headers, body: options.body });
    if (options.method === 'PUT') return new Response(null, { status: 200 });
    return new Response(null, { status: 200, headers: { 'content-length': String(bytes.length), 'x-amz-meta-hsms-sha256': checksum } });
  };
  try {
    const result = await uploadBackupToS3({ file, store, fetchImpl, now: new Date('2026-12-23T09:30:00.000Z') });
    assert.deepEqual(result, { key: 'nirmman-aura/production/' + file.split('/').at(-1), bytes: bytes.length, sha256: checksum });
    assert.deepEqual(calls.map((call) => call.method), ['PUT', 'HEAD']);
    assert.ok(calls[0].url.startsWith('https://account.r2.cloudflarestorage.com/society-backups/'));
    assert.match(calls[0].headers.authorization, /^AWS4-HMAC-SHA256 Credential=test-access-key\//);
    assert.equal(calls[0].headers['x-amz-meta-hsms-sha256'], checksum);
    assert.equal(calls[0].body.equals(await readFile(file)), true);
    assert.equal(calls[1].headers.authorization.startsWith('AWS4-HMAC-SHA256'), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('rejects a remote object whose size or checksum metadata differs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hsms-s3-mismatch-'));
  const file = join(dir, 'sample.hsmsbak');
  await writeFile(file, 'encrypted bytes');
  const fetchImpl = async (_url, options) => options.method === 'PUT'
    ? new Response(null, { status: 200 })
    : new Response(null, { status: 200, headers: { 'content-length': '1', 'x-amz-meta-hsms-sha256': 'wrong' } });
  try {
    await assert.rejects(uploadBackupToS3({ file, store, fetchImpl }), /size or SHA-256 metadata does not match/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('rejects insecure endpoints and incomplete credentials before upload', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hsms-s3-invalid-'));
  const file = join(dir, 'sample.hsmsbak');
  await writeFile(file, 'encrypted bytes');
  try {
    await assert.rejects(uploadBackupToS3({ file, store: { ...store, endpoint: 'http://storage.example.test' } }), /HTTPS URL/);
    await assert.rejects(uploadBackupToS3({ file, store: { ...store, secretAccessKey: '' } }), /not fully configured/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
