import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossCheck, detectDocType, extractFields, parseDate, parseMoney, redactPII } from '../src/fields.js';
import { extractBuiltinPdfText, extractText } from '../src/textEngines.js';

/* All sample texts are synthetic. Names and numbers are invented for testing. */

const AGREEMENT = `AGREEMENT FOR SALE
This Agreement for Sale is made and executed on this 12th March 2019 at Pune.
Promoter: Sample Developers LLP
Buyer name: Buyer Name Sample
Project name: Sample Heights
Flat No. 304, Wing A, Floor 3
Carpet area: 512 sq ft
Total consideration: ₹62,50,000/-
Stamp duty paid: Rs 3,75,000
Registration No: PNA-2019-4471
Registered on: 14 March 2019
Sub-Registrar office: Haveli 12
MahaRERA registration: P52100012345
The purchaser has read the terms above.`;

const POSSESSION = `Date: 12/03/2020
Letter of Possession
Sample Developers LLP hands over possession of Flat No. A-304 to Buyer Name Sample.
Possession date: 12/03/2020
Outstanding amount settled: Rs 1,20,000`;

const SHARE = `SHARE CERTIFICATE
Certificate No: SC-0042
Name of member: Buyer Name Sample
This certifies that the member holds 5 fully paid shares.
Face value: Rs 50 each
Distinctive Nos. 201 to 205
Flat No. 304, Wing A
Date of issue: 15/04/2019`;

const LIFT = `LIFT LICENCE
Lift Licence No: LFT/PUNE/2026/118
Issued by: Electrical Inspectorate Pune Division
Issue date: 01 Jan 2026
Valid till: 31 Dec 2026`;

test('money and date parsers handle Indian formats', () => {
  assert.equal(parseMoney('6,25,000.50'), 625001, 'rounds half up');
  assert.equal(parseMoney('INR 6250000.00'), 6250000);
  assert.equal(parseDate('12th March 2019'), '2019-03-12');
  assert.equal(parseDate('12/03/2020'), '2020-03-12');
  assert.equal(parseDate('2019-03-12'), '2019-03-12');
  assert.equal(parseDate('March 12, 2019'), '2019-03-12');
  assert.equal(parseDate('31/02/2020'), null, 'impossible dates are rejected');
});

test('redaction masks Aadhaar, PAN and bank account numbers only', () => {
  const r = redactPII('Aadhaar 1234 5678 9012, PAN ABCDE1234F, A/c No: 123456789012, phone 9876543210, dated 12/03/2019');
  assert.match(r.text, /XXXX XXXX 9012/);
  assert.match(r.text, /\[PAN REDACTED\]/);
  assert.match(r.text, /A\/c No: XXXXXX9012/);
  assert.match(r.text, /9876543210/, 'phone numbers stay');
  assert.match(r.text, /12\/03\/2019/, 'dates stay');
  assert.deepEqual(r.redactions.map((x) => x.type).sort(), ['AADHAAR', 'BANK_ACCOUNT', 'PAN']);
});

test('document type detection picks the right type', () => {
  assert.equal(detectDocType(AGREEMENT).docType, 'AGREEMENT_FOR_SALE');
  assert.equal(detectDocType(POSSESSION).docType, 'POSSESSION_LETTER');
  assert.equal(detectDocType(SHARE).docType, 'SHARE_CERTIFICATE');
  assert.equal(detectDocType(LIFT).docType, 'LIFT_LICENCE');
  assert.equal(detectDocType('nothing relevant here').docType, 'OTHER');
});

test('agreement for sale: flat, wing, amounts, dates and registration', () => {
  const r = extractFields({ text: AGREEMENT, docType: 'AGREEMENT_FOR_SALE' });
  assert.equal(r.fields.flat_no.value, 'A-304', 'wing letter joins the flat number');
  assert.equal(r.fields.wing.value, 'A');
  assert.equal(r.fields.consideration_rs.value, 6250000);
  assert.equal(r.fields.stamp_duty_rs.value, 375000);
  assert.equal(r.fields.agreement_date.value, '2019-03-12');
  assert.equal(r.fields.registration_date.value, '2019-03-14');
  assert.equal(r.fields.registration_no.value, 'PNA-2019-4471');
  assert.equal(r.fields.carpet_area_sqft.value, 512);
  assert.equal(r.fields.buyer_name.value, 'Buyer Name Sample');
  assert.equal(r.fields.mahrera_registration_no.value, 'P52100012345');
  assert.equal(r.fields.sub_registrar_office.value, 'Haveli');
  assert.ok(!r.missing.includes('consideration_rs'));
});

test('possession letter: dates are normalised and the flat is read', () => {
  const r = extractFields({ text: POSSESSION, docType: 'POSSESSION_LETTER' });
  assert.equal(r.fields.possession_date.value, '2020-03-12');
  assert.equal(r.fields.letter_date.value, '2020-03-12');
  assert.equal(r.fields.flat_no.value, 'A-304');
  assert.equal(r.fields.outstanding_rs.value, 120000);
});

test('share certificate: shares, value and distinctive range', () => {
  const r = extractFields({ text: SHARE, docType: 'SHARE_CERTIFICATE' });
  assert.equal(r.fields.certificate_no.value, 'SC-0042');
  assert.equal(r.fields.member_name.value, 'Buyer Name Sample');
  assert.equal(r.fields.number_of_shares.value, 5);
  assert.equal(r.fields.share_value_rs.value, 50);
  assert.equal(r.fields.distinctive_from.value, 201);
  assert.equal(r.fields.distinctive_to.value, 205);
  assert.equal(r.fields.issue_date.value, '2019-04-15');
});

test('expiry-type certificates give an expiry date for the radar', () => {
  const r = extractFields({ text: LIFT, docType: 'LIFT_LICENCE' });
  assert.equal(r.fields.expiry_date.value, '2026-12-31');
  assert.equal(r.fields.issue_date.value, '2026-01-01');
  assert.equal(r.fields.certificate_no.value, 'LFT/PUNE/2026/118');
});

test('ID proof: no fields are extracted and no ID digits leak into evidence', () => {
  const r = extractFields({ text: 'Government of India. Aadhaar 1234 5678 9012. Name: Sample Person', docType: 'ID_PROOF' });
  assert.deepEqual(r.fields, {});
  assert.ok(r.warnings.some((w) => w.includes('never extracted')));
  assert.equal(r.redactions[0].type, 'AADHAAR');
});

test('cross-check flags a wrong flat, a past expiry and an unregistered long lease', () => {
  const issues = crossCheck({
    fields: {
      flat_no: { value: 'B-304' },
      expiry_date: { value: '2026-12-01' },
      term_months: { value: 24 },
    },
    flat: { wing: 'A', number: '304' },
    today: '2026-12-19',
  });
  assert.ok(issues.some((i) => i.field === 'wing' && i.severity === 'critical'));
  assert.ok(issues.some((i) => i.field === 'expiry_date' && i.message.startsWith('Expired')));
  assert.ok(issues.some((i) => i.field === 'registration_no' && i.severity === 'warning'));
});

test('cross-check flags an agreement dated in the future and a matching flat cleanly', () => {
  const issues = crossCheck({
    fields: { flat_no: { value: 'A-304' }, agreement_date: { value: '2030-01-01' } },
    flat: { wing: 'A', number: '304' },
    today: '2026-12-19',
  });
  assert.deepEqual(issues.map((i) => i.field), ['agreement_date']);
});

test('plain text is returned as-is and built-in PDF reader finds literal strings', async () => {
  const plain = await extractText({ buffer: Buffer.from('Flat No. A-304 Wing A carpet area 512 sq ft'), mime: 'text/plain' });
  assert.equal(plain.engine, 'plain');
  assert.match(plain.text, /A-304/);

  const content = 'BT /F1 12 Tf 72 720 Td (Flat No. A-304 Wing A carpet area 512 sq ft) Tj ET';
  const pdf = `%PDF-1.4\n4 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n%%EOF`;
  assert.match(extractBuiltinPdfText(Buffer.from(pdf, 'latin1')), /A-304/);
});
