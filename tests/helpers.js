import { readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, openDatabase, run } from '../src/db.js';

/** Shared test helpers. Every name and number here is invented. */

export function loadRules() {
  return JSON.parse(readFileSync(new URL('../config/rules.json', import.meta.url), 'utf8'));
}

export function makeTempDir(prefix = 'hsms-test-') {
  return mkdtemp(join(tmpdir(), prefix));
}

export function openTestDb(dir) {
  const db = openDatabase(join(dir, 'hsms.db'));
  migrate(db);
  return db;
}

/** One flat with a secretary and a member. Returns their ids. */
export function seedSociety(db, { wing = 'A', number = '304', carpetSqft = 512, occupancy = 'OWNER_OCCUPIED' } = {}) {
  const flat = run(
    db,
    'INSERT INTO flats (wing, number, floor, carpet_sqft, occupancy) VALUES (?, ?, 3, ?, ?)',
    wing,
    number,
    carpetSqft,
    occupancy,
  );
  const secretary = run(
    db,
    "INSERT INTO users (name, phone, email, role, active, created_at) VALUES ('Secretary Sample', '9000000001', 'secretary@example.test', 'SECRETARY', 1, '2026-01-01T00:00:00.000Z')",
  );
  const member = run(
    db,
    "INSERT INTO users (name, phone, email, role, relation, flat_id, active, created_at) VALUES ('Member Sample', '9000000002', 'member@example.test', 'MEMBER', 'OWNER', ?, 1, '2026-01-01T00:00:00.000Z')",
    flat.lastId,
  );
  return { flatId: flat.lastId, secretaryId: secretary.lastId, memberId: member.lastId };
}

/**
 * Builds a small, valid, uncompressed PDF with one page of text lines (ASCII only).
 * Both pdftotext and the built-in reader can read it.
 * @param {string[]} lines
 * @returns {Buffer}
 */
export function makePdf(lines) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const ops = ['BT', '/F1 11 Tf', '14 TL', '72 740 Td', ...lines.map((l) => `(${esc(l)}) Tj T*`), 'ET'];
  const content = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

export const AGREEMENT_LINES = [
  'AGREEMENT FOR SALE',
  'This Agreement for Sale is made and executed on this 12th March 2019 at Pune.',
  'Buyer name: Buyer Name Sample',
  'Flat No. 304, Wing A, Floor 3',
  'Carpet area: 512 sq ft',
  'Total consideration: Rs 62,50,000/-',
  'Registration No: PNA-2019-4471',
  'Registered on: 14 March 2019',
];
