import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { appendAudit } from './audit.js';
import { decryptBuffer, encryptBuffer, randomToken, sha256Hex } from './crypto.js';
import { crossCheck, DOC_TYPES, detectDocType, extractFields, fieldSpecs, parseValue } from './fields.js';
import { many, one, run, transaction } from './db.js';
import { extractText } from './textEngines.js';

/**
 * Document vault: encrypted uploads, versioning, extraction, member confirmation and secretary
 * verification. Plaintext exists only in memory during an upload or a download.
 */

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/** Documents every owner's file should eventually hold (society checklist; editable later). */
export const REQUIRED_FLAT_DOCS = ['AGREEMENT_FOR_SALE', 'POSSESSION_LETTER', 'SHARE_CERTIFICATE', 'NOMINATION_FORM'];

/**
 * Detects the real file type from its first bytes. The browser's claimed type is not trusted.
 * @param {Buffer} buffer
 * @returns {'application/pdf'|'image/jpeg'|'image/png'|null}
 */
export function sniffMime(buffer) {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 4 && buffer[0] === 0x89 && buffer.subarray(1, 4).toString('latin1') === 'PNG') return 'image/png';
  return null;
}

/**
 * Stores a new document (version 1) and runs extraction on it.
 * @param {{ db: object, vault: { dir: string, key: Buffer }, uploaderId: number, flat: { id: number, wing: string, number: string }|null, scope?: 'FLAT'|'SOCIETY', docType: string, title: string, filename: string, buffer: Buffer, expiryDate?: string|null, today?: string, fyStartMonth?: number }} args
 */
export async function storeNewDocument(args) {
  const { db, vault, uploaderId, flat = null, scope = 'FLAT', docType, title, filename, buffer, expiryDate = null } = args;
  assertUpload(docType, buffer);
  const mime = sniffMime(buffer);
  const extraction = await runExtraction({ buffer, mime, filename, docType, flat, today: args.today });
  const vaultName = await writeEncrypted(vault, buffer);
  const now = new Date().toISOString();
  return transaction(db, () => {
    const uploader = one(db, 'SELECT relation FROM users WHERE id = ?', uploaderId);
    if (!uploader) throw new Error('Document uploader no longer exists');
    const { lastId: documentId } = run(
      db,
      `INSERT INTO documents (flat_id, scope, doc_type, title, uploaded_by, status, current_version, expiry_date, created_at, uploader_relation_at_upload)
       VALUES (?, ?, ?, ?, ?, 'UPLOADED', 1, ?, ?, ?)`,
      flat?.id ?? null, scope, docType, title, uploaderId, expiryDate ?? extraction.fields.expiry_date?.value ?? null, now, uploader.relation ?? null,
    );
    run(
      db,
      `INSERT INTO document_versions (document_id, version, filename, mime, bytes, sha256, vault_name, extraction_status, extraction_json, created_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      documentId, sanitizeFilename(filename), mime, buffer.length, sha256Hex(buffer), vaultName, extraction.status, JSON.stringify(extraction), now,
    );
    appendAudit(db, { actorId: uploaderId, action: 'DOCUMENT_UPLOADED', entity: 'documents', entityId: documentId, payload: { docType, scope, bytes: buffer.length, sha256: sha256Hex(buffer) } });
    return { documentId, version: 1, extraction };
  });
}

/**
 * Adds a new version of an existing document. Status returns to UPLOADED so it is re-verified.
 * @param {{ db: object, vault: { dir: string, key: Buffer }, documentId: number, uploaderId: number, filename: string, buffer: Buffer, flat: object|null }} args
 */
export async function addDocumentVersion(args) {
  const { db, vault, documentId, uploaderId, filename, buffer, flat = null } = args;
  const doc = one(db, 'SELECT * FROM documents WHERE id = ?', documentId);
  if (!doc) throw new Error('Document not found');
  assertUpload(doc.doc_type, buffer);
  const mime = sniffMime(buffer);
  const extraction = await runExtraction({ buffer, mime, filename, docType: doc.doc_type, flat, today: args.today });
  const vaultName = await writeEncrypted(vault, buffer);
  const version = doc.current_version + 1;
  const now = new Date().toISOString();
  return transaction(db, () => {
    run(
      db,
      `INSERT INTO document_versions (document_id, version, filename, mime, bytes, sha256, vault_name, extraction_status, extraction_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      documentId, version, sanitizeFilename(filename), mime, buffer.length, sha256Hex(buffer), vaultName, extraction.status, JSON.stringify(extraction), now,
    );
    run(db, "UPDATE documents SET current_version = ?, status = 'UPLOADED', reviewed_by = NULL, reviewed_at = NULL WHERE id = ?", version, documentId);
    appendAudit(db, { actorId: uploaderId, action: 'DOCUMENT_VERSION_ADDED', entity: 'documents', entityId: documentId, payload: { version, sha256: sha256Hex(buffer) } });
    return { documentId, version, extraction };
  });
}

/**
 * Saves the values the member confirmed (or corrected) for one version. Values are normalised
 * with the same parsers as extraction, so a typo such as "1O" is rejected instead of stored.
 * @param {{ db: object, documentId: number, version: number, actorId: number, submitted: Record<string, string>, docType: string }} args
 * @returns {{ values: Record<string, any>, errors: string[] }}
 */
export function confirmFields({ db, documentId, version, actorId, submitted, docType }) {
  const specs = fieldSpecs(docType);
  const values = {};
  const errors = [];
  for (const spec of specs) {
    const raw = submitted[spec.key];
    if (raw === undefined || String(raw).trim() === '') continue;
    const value = parseValue(String(raw), spec.type);
    if (value === null) errors.push(`${spec.label}: "${raw}" is not a valid ${spec.type}`);
    else values[spec.key] = value;
  }
  if (errors.length) return { values, errors };
  const expiry = values.expiry_date ?? null;
  transaction(db, () => {
    run(
      db,
      'UPDATE document_versions SET confirmed_json = ? WHERE document_id = ? AND version = ?',
      JSON.stringify({ values, confirmedBy: actorId, confirmedAt: new Date().toISOString() }),
      documentId,
      version,
    );
    if (expiry) run(db, 'UPDATE documents SET expiry_date = ? WHERE id = ?', expiry, documentId);
    appendAudit(db, { actorId, action: 'DOCUMENT_FIELDS_CONFIRMED', entity: 'documents', entityId: documentId, payload: { version, fields: Object.keys(values) } });
  });
  return { values, errors };
}

/**
 * Secretary or chairman decision on a document.
 * @param {{ db: object, documentId: number, reviewerId: number, decision: 'VERIFIED'|'REJECTED', note?: string }} args
 */
export function reviewDocument({ db, documentId, reviewerId, decision, note = '' }) {
  if (!['VERIFIED', 'REJECTED'].includes(decision)) throw new Error('Decision must be VERIFIED or REJECTED');
  return transaction(db, () => {
    const doc = one(db, 'SELECT * FROM documents WHERE id = ?', documentId);
    if (!doc) throw new Error('Document not found');
    const now = new Date().toISOString();
    run(db, 'UPDATE documents SET status = ?, reviewed_by = ?, reviewed_at = ?, reviewer_note = ? WHERE id = ?', decision, reviewerId, now, note, documentId);
    appendAudit(db, { actorId: reviewerId, action: `DOCUMENT_${decision}`, entity: 'documents', entityId: documentId, payload: { note } });
    return { documentId, status: decision };
  });
}

/**
 * Reads and decrypts a stored version, checking its SHA-256 before returning it.
 * @param {{ db: object, vault: { dir: string, key: Buffer }, documentId: number, version?: number }} args
 * @returns {Promise<{ buffer: Buffer, mime: string, filename: string }>}
 */
export async function readDocument({ db, vault, documentId, version }) {
  const doc = one(db, 'SELECT * FROM documents WHERE id = ?', documentId);
  if (!doc) throw new Error('Document not found');
  const v = one(db, 'SELECT * FROM document_versions WHERE document_id = ? AND version = ?', documentId, version ?? doc.current_version);
  if (!v) throw new Error('Version not found');
  const blob = await readFile(join(vault.dir, v.vault_name));
  const buffer = decryptBuffer(vault.key, blob);
  if (sha256Hex(buffer) !== v.sha256) throw new Error('Integrity check failed: the stored file does not match its recorded hash');
  return { buffer, mime: v.mime, filename: v.filename };
}

/**
 * Which of the society's required documents a flat has verified or uploaded.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} flatId
 */
export function documentCompleteness(db, flatId, relation = null, userId = null) {
  const rows = relation === null && userId === null
    ? many(db, "SELECT doc_type, status FROM documents WHERE flat_id = ? AND status != 'REJECTED'", flatId)
    : relation === 'OWNER' || relation === 'CO_OWNER'
      ? many(db, `SELECT doc_type, status FROM documents WHERE flat_id = ? AND status != 'REJECTED'
          AND (uploader_relation_at_upload IN ('OWNER','CO_OWNER') OR uploaded_by = ?)`, flatId, userId ?? -1)
      : many(db, "SELECT doc_type, status FROM documents WHERE flat_id = ? AND uploaded_by = ? AND status != 'REJECTED'", flatId, userId ?? -1);
  const verified = new Set(rows.filter((r) => r.status === 'VERIFIED').map((r) => r.doc_type));
  const uploaded = new Set(rows.map((r) => r.doc_type));
  const percent = Math.round((verified.size / REQUIRED_FLAT_DOCS.length) * 100);
  return {
    percent,
    verified: REQUIRED_FLAT_DOCS.filter((t) => verified.has(t)),
    uploadedNotVerified: REQUIRED_FLAT_DOCS.filter((t) => uploaded.has(t) && !verified.has(t)),
    missing: REQUIRED_FLAT_DOCS.filter((t) => !uploaded.has(t)),
  };
}

async function runExtraction({ buffer, mime, filename, docType, flat, today }) {
  const text = await extractText({ buffer, mime, filename }).catch((err) => ({ text: '', engine: 'none', warnings: [`Extraction failed: ${err.message}`] }));
  const hint = detectDocType(text.text);
  const extracted = text.text ? extractFields({ text: text.text, docType }) : { fields: {}, missing: fieldSpecs(docType).map((s) => s.key), warnings: [], redactions: [] };
  const checks = flat ? crossCheck({ fields: extracted.fields, flat, today: today ?? new Date() }) : [];
  const warnings = [...text.warnings, ...extracted.warnings];
  if (hint.docType !== 'OTHER' && hint.docType !== docType && hint.score >= 2) {
    warnings.push(`The file looks like a ${hint.docType.replace(/_/g, ' ').toLowerCase()}, but you chose ${docType.replace(/_/g, ' ').toLowerCase()}. Check the type.`);
  }
  const status = text.engine === 'none' ? 'NO_TEXT' : 'DONE';
  return {
    status,
    engine: text.engine,
    detectedType: hint.docType,
    fields: extracted.fields,
    missing: extracted.missing,
    crossChecks: checks,
    warnings,
    redactions: extracted.redactions,
  };
}

async function writeEncrypted(vault, buffer) {
  await mkdir(vault.dir, { recursive: true });
  const name = `${randomToken(18)}.bin`;
  const target = join(vault.dir, name);
  const tmp = `${target}.tmp`;
  await writeFile(tmp, encryptBuffer(vault.key, buffer), { mode: 0o600 });
  await rename(tmp, target);
  return name;
}

function assertUpload(docType, buffer) {
  if (!DOC_TYPES.includes(docType)) throw new Error(`Unknown document type: ${docType}`);
  if (!buffer || buffer.length === 0) throw new Error('The file is empty');
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error(`The file is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
  if (!sniffMime(buffer)) throw new Error('Only PDF, JPG and PNG files are accepted');
}

function sanitizeFilename(name) {
  return String(name || 'upload').replace(/[^\w.\- ]+/g, '_').slice(0, 120);
}
