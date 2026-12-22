import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { verifyAuditChain } from '../src/audit.js';
import { one } from '../src/db.js';
import {
  addDocumentVersion,
  confirmFields,
  documentCompleteness,
  MAX_UPLOAD_BYTES,
  readDocument,
  reviewDocument,
  sniffMime,
  storeNewDocument,
} from '../src/documents.js';
import { AGREEMENT_LINES, makePdf, makeTempDir, openTestDb, seedSociety } from './helpers.js';

const TODAY = '2026-12-19';

/** Opens a fresh vault: temp DB, one flat, one member, one secretary, and a random vault key. */
async function fixture() {
  const dir = await makeTempDir();
  const db = openTestDb(dir);
  const ids = seedSociety(db);
  const vault = { dir: join(dir, 'vault'), key: randomBytes(32) };
  const flat = { id: ids.flatId, wing: 'A', number: '304' };
  const close = async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  };
  return { dir, db, vault, flat, ...ids, close };
}

async function storeAgreement(f) {
  return storeNewDocument({
    db: f.db,
    vault: f.vault,
    uploaderId: f.memberId,
    flat: f.flat,
    docType: 'AGREEMENT_FOR_SALE',
    title: 'Agreement for sale',
    filename: 'agreement.pdf',
    buffer: makePdf(AGREEMENT_LINES),
    today: TODAY,
  });
}

test('sniffMime trusts the file bytes, not the claimed type', () => {
  assert.equal(sniffMime(Buffer.from('%PDF-1.4 rest')), 'application/pdf');
  assert.equal(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])), 'image/jpeg');
  assert.equal(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(sniffMime(Buffer.from('<html><script>alert(1)</script></html>')), null);
  assert.equal(sniffMime(Buffer.alloc(0)), null);
});

test('uploads are refused for unknown type, empty file, wrong format and excess size; nothing is saved', async () => {
  const f = await fixture();
  try {
    const base = { db: f.db, vault: f.vault, uploaderId: f.memberId, flat: f.flat, title: 'x', filename: 'x.pdf', today: TODAY };
    await assert.rejects(storeNewDocument({ ...base, docType: 'NOT_A_TYPE', buffer: makePdf(['x']) }), /Unknown document type/);
    await assert.rejects(storeNewDocument({ ...base, docType: 'AGREEMENT_FOR_SALE', buffer: Buffer.alloc(0) }), /empty/);
    await assert.rejects(storeNewDocument({ ...base, docType: 'AGREEMENT_FOR_SALE', buffer: Buffer.from('plain text') }), /Only PDF, JPG and PNG/);
    const huge = Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(MAX_UPLOAD_BYTES)]);
    await assert.rejects(storeNewDocument({ ...base, docType: 'AGREEMENT_FOR_SALE', buffer: huge }), /larger than/);
    assert.equal(one(f.db, 'SELECT COUNT(*) AS n FROM documents').n, 0);
  } finally {
    await f.close();
  }
});

test('stored agreement is encrypted at rest, extracts fields, and reads back byte-for-byte', async () => {
  const f = await fixture();
  try {
    const pdf = makePdf(AGREEMENT_LINES);
    const stored = await storeNewDocument({
      db: f.db,
      vault: f.vault,
      uploaderId: f.memberId,
      flat: f.flat,
      docType: 'AGREEMENT_FOR_SALE',
      title: 'Agreement for sale',
      filename: 'agreement.pdf',
      buffer: pdf,
      today: TODAY,
    });
    assert.equal(stored.version, 1);
    assert.equal(stored.extraction.fields.flat_no?.value, 'A-304');
    assert.equal(stored.extraction.fields.consideration_rs?.value, 6250000);

    const row = one(f.db, 'SELECT * FROM document_versions WHERE document_id = ? AND version = 1', stored.documentId);
    const onDisk = await readFile(join(f.vault.dir, row.vault_name));
    assert.equal(onDisk.includes(Buffer.from('Buyer Name Sample')), false, 'no plaintext name on disk');
    assert.equal(onDisk.includes(Buffer.from('%PDF-')), false, 'no plaintext PDF header on disk');

    const back = await readDocument({ db: f.db, vault: f.vault, documentId: stored.documentId });
    assert.ok(back.buffer.equals(pdf), 'bytes round-trip exactly');
    assert.equal(back.mime, 'application/pdf');
  } finally {
    await f.close();
  }
});

test('a changed byte in the vault is refused on read; a wrong vault key is refused too', async () => {
  const f = await fixture();
  try {
    const stored = await storeAgreement(f);
    const row = one(f.db, 'SELECT vault_name FROM document_versions WHERE document_id = ?', stored.documentId);
    const file = join(f.vault.dir, row.vault_name);
    const blob = await readFile(file);
    blob[blob.length - 3] ^= 0x01;
    await writeFile(file, blob);
    await assert.rejects(readDocument({ db: f.db, vault: f.vault, documentId: stored.documentId }), /authenticate/i);

    const wrongKey = { dir: f.vault.dir, key: randomBytes(32) };
    await assert.rejects(readDocument({ db: f.db, vault: wrongKey, documentId: stored.documentId }), /authenticate/i);
  } finally {
    await f.close();
  }
});

test('member-confirmed values are normalised; a typo is rejected and nothing is saved', async () => {
  const f = await fixture();
  try {
    const stored = await storeAgreement(f);
    const bad = confirmFields({
      db: f.db,
      documentId: stored.documentId,
      version: 1,
      actorId: f.memberId,
      docType: 'AGREEMENT_FOR_SALE',
      submitted: { consideration_rs: '1O,000' },
    });
    assert.equal(bad.errors.length, 1, 'letter O in place of zero is rejected');
    assert.equal(one(f.db, 'SELECT confirmed_json FROM document_versions WHERE document_id = ?', stored.documentId).confirmed_json, null);

    const good = confirmFields({
      db: f.db,
      documentId: stored.documentId,
      version: 1,
      actorId: f.memberId,
      docType: 'AGREEMENT_FOR_SALE',
      submitted: { consideration_rs: '62,50,000', agreement_date: '12/03/2019', buyer_name: 'Buyer Name Sample' },
    });
    assert.deepEqual(good.errors, []);
    assert.equal(good.values.consideration_rs, 6250000);
    assert.equal(good.values.agreement_date, '2019-03-12');
    const saved = JSON.parse(one(f.db, 'SELECT confirmed_json FROM document_versions WHERE document_id = ?', stored.documentId).confirmed_json);
    assert.equal(saved.values.consideration_rs, 6250000);
    assert.equal(saved.confirmedBy, f.memberId);
  } finally {
    await f.close();
  }
});

test('a new version resets review to UPLOADED, keeps version 1 readable, and the audit chain stays intact', async () => {
  const f = await fixture();
  try {
    const stored = await storeAgreement(f);
    reviewDocument({ db: f.db, documentId: stored.documentId, reviewerId: f.secretaryId, decision: 'VERIFIED', note: 'Matches register' });
    assert.equal(one(f.db, 'SELECT status FROM documents WHERE id = ?', stored.documentId).status, 'VERIFIED');

    const v2 = await addDocumentVersion({
      db: f.db,
      vault: f.vault,
      documentId: stored.documentId,
      uploaderId: f.memberId,
      filename: 'agreement-scan-2.pdf',
      buffer: makePdf(AGREEMENT_LINES),
      flat: f.flat,
      today: TODAY,
    });
    assert.equal(v2.version, 2);
    const doc = one(f.db, 'SELECT current_version, status FROM documents WHERE id = ?', stored.documentId);
    assert.equal(doc.current_version, 2);
    assert.equal(doc.status, 'UPLOADED', 'a changed document must be verified again');

    const v1 = await readDocument({ db: f.db, vault: f.vault, documentId: stored.documentId, version: 1 });
    assert.equal(v1.filename, 'agreement.pdf');

    const chain = verifyAuditChain(f.db);
    assert.equal(chain.ok, true, chain.reason);
  } finally {
    await f.close();
  }
});

test('review accepts only VERIFIED or REJECTED; completeness counts verified required documents', async () => {
  const f = await fixture();
  try {
    const stored = await storeAgreement(f);
    assert.throws(
      () => reviewDocument({ db: f.db, documentId: stored.documentId, reviewerId: f.secretaryId, decision: 'MAYBE' }),
      /VERIFIED or REJECTED/,
    );

    const before = documentCompleteness(f.db, f.flatId);
    assert.deepEqual(before.verified, []);
    assert.deepEqual(before.uploadedNotVerified, ['AGREEMENT_FOR_SALE']);
    assert.equal(before.percent, 0);

    reviewDocument({ db: f.db, documentId: stored.documentId, reviewerId: f.secretaryId, decision: 'VERIFIED' });
    const after = documentCompleteness(f.db, f.flatId);
    assert.deepEqual(after.verified, ['AGREEMENT_FOR_SALE']);
    assert.equal(after.percent, 25);
    assert.ok(after.missing.includes('POSSESSION_LETTER'));
    assert.ok(after.missing.includes('SHARE_CERTIFICATE'));
  } finally {
    await f.close();
  }
});
