import { isIsoDate, daysBetween } from './dates.js';

/**
 * Turns document text into suggested fields. Output is a suggestion: a member confirms it, and
 * the secretary verifies it. Nothing is written to the ledger from here.
 * Aadhaar, PAN and bank numbers are redacted before any value or evidence snippet is produced.
 */

const D = String.raw`(\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9},?\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4})`;
const M = String.raw`(?:(?:₹|Rs\.?|INR)\s*)?([\d,]+(?:\.\d+)?)`;
const FLAT = String.raw`([A-Z]?[-\/ ]?\d{1,4}[A-Z]?)\b`;

export const DOC_TYPES = [
  'AGREEMENT_FOR_SALE', 'POSSESSION_LETTER', 'SHARE_CERTIFICATE', 'OCCUPANCY_CERTIFICATE', 'NOC_TRANSFER',
  'NOMINATION_FORM', 'LEASE_AGREEMENT', 'MAINTENANCE_RECEIPT', 'LIFT_LICENCE', 'FIRE_NOC', 'INSURANCE_POLICY',
  'PROPERTY_TAX_RECEIPT', 'AMC_CONTRACT', 'ID_PROOF', 'OTHER',
];

/**
 * Money values are whole rupees, as printed on the document. The ledger uses paise. The _rs
 * suffix on a money key keeps the two units apart.
 */
const f = (key, label, type) => ({ key, label: type === 'money' ? `${label} (Rs)` : label, type });
const COMMON_FLAT = [f('wing', 'Wing', 'text'), f('flat_no', 'Flat number', 'flat')];
const EXPIRY_CERT = [
  f('certificate_no', 'Certificate or licence number', 'text'),
  f('issuer_name', 'Issued by', 'text'),
  f('issue_date', 'Issue date', 'date'),
  f('expiry_date', 'Expiry date', 'date'),
  f('amount_rs', 'Amount', 'money'),
];

export const FIELD_SPECS = {
  AGREEMENT_FOR_SALE: [
    f('buyer_name', 'Buyer name', 'text'), f('promoter_name', 'Promoter or developer', 'text'), f('project_name', 'Project name', 'text'),
    ...COMMON_FLAT, f('floor', 'Floor', 'number'), f('carpet_area_sqft', 'Carpet area (sq ft)', 'number'),
    f('consideration_rs', 'Consideration amount', 'money'), f('agreement_date', 'Agreement date', 'date'),
    f('registration_no', 'Registration number', 'text'), f('registration_date', 'Registration date', 'date'),
    f('sub_registrar_office', 'Sub-registrar office', 'text'), f('stamp_duty_rs', 'Stamp duty paid', 'money'),
    f('mahrera_registration_no', 'MahaRERA registration number', 'text'),
  ],
  POSSESSION_LETTER: [
    f('buyer_name', 'Buyer name', 'text'), f('promoter_name', 'Promoter or developer', 'text'), ...COMMON_FLAT,
    f('possession_date', 'Possession date', 'date'), f('letter_date', 'Letter date', 'date'),
    f('outstanding_rs', 'Outstanding amount at possession', 'money'),
  ],
  SHARE_CERTIFICATE: [
    f('certificate_no', 'Share certificate number', 'text'), f('member_name', 'Member name', 'text'), ...COMMON_FLAT,
    f('number_of_shares', 'Number of shares', 'number'), f('share_value_rs', 'Value per share', 'money'),
    f('distinctive_from', 'Distinctive number from', 'number'), f('distinctive_to', 'Distinctive number to', 'number'),
    f('issue_date', 'Issue date', 'date'),
  ],
  OCCUPANCY_CERTIFICATE: [
    f('oc_no', 'Occupancy certificate number', 'text'), f('issue_date', 'Issue date', 'date'),
    f('building_name', 'Building name', 'text'), f('wing', 'Wing', 'text'), f('issuing_authority', 'Issuing authority', 'text'),
  ],
  NOC_TRANSFER: [...COMMON_FLAT, f('noc_date', 'NOC date', 'date'), f('transferor_name', 'Transferor', 'text'), f('transferee_name', 'Transferee', 'text')],
  NOMINATION_FORM: [f('nominee_name', 'Nominee name', 'text'), f('relation', 'Relation to member', 'text'), f('flat_no', 'Flat number', 'flat'), f('form_date', 'Form date', 'date')],
  LEASE_AGREEMENT: [
    f('tenant_name', 'Tenant (licensee)', 'text'), f('landlord_name', 'Owner (licensor)', 'text'), ...COMMON_FLAT,
    f('start_date', 'Start date', 'date'), f('end_date', 'End date', 'date'), f('term_months', 'Term (months)', 'number'),
    f('monthly_rent_rs', 'Monthly rent', 'money'), f('deposit_rs', 'Security deposit', 'money'), f('registration_no', 'Registration number', 'text'),
  ],
  MAINTENANCE_RECEIPT: [
    f('receipt_no', 'Receipt number', 'text'), f('amount_rs', 'Amount', 'money'), f('receipt_date', 'Receipt date', 'date'),
    f('period', 'Period', 'text'), f('flat_no', 'Flat number', 'flat'), f('payment_mode', 'Payment mode', 'text'),
  ],
  LIFT_LICENCE: EXPIRY_CERT,
  FIRE_NOC: EXPIRY_CERT,
  PROPERTY_TAX_RECEIPT: EXPIRY_CERT,
  INSURANCE_POLICY: [
    f('policy_no', 'Policy number', 'text'), f('issuer_name', 'Insurer', 'text'), f('issue_date', 'Issue date', 'date'),
    f('expiry_date', 'Expiry date', 'date'), f('amount_rs', 'Premium or sum insured', 'money'),
  ],
  AMC_CONTRACT: [
    f('vendor_name', 'Vendor', 'text'), f('issue_date', 'Start date', 'date'), f('expiry_date', 'End date', 'date'), f('amount_rs', 'Contract value', 'money'),
  ],
  ID_PROOF: [],
  OTHER: [],
};

/** Each rule: regex, confidence, and the capture group that holds the value (default 1). */
const RULES = {
  buyer_name: [[/(?:purchaser|allottee|buyer)\s*(?:name)?\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,60})/i, 'medium']],
  promoter_name: [[/(?:promoter|developer)\s*(?:name)?\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9 .&,()\-]{2,80})/i, 'high']],
  project_name: [[/(?:project|building|society)\s*name\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9 .&\-]{2,60})/i, 'high']],
  wing: [[/\bwing\s*[:\-]?\s*([A-Za-z])\b/i, 'high'], [/\bwing\s*[:\-]?\s*([A-Za-z])\b/i, 'low']],
  flat_no: [
    [new RegExp(String.raw`\bflat\s*(?:no\.?|number|#)?\s*[:\-]?\s*${FLAT}`, 'i'), 'high'],
    [new RegExp(String.raw`\b([A-Z])\s*[-\/]\s*(\d{3,4})\b`), 'low'],
  ],
  floor: [[/\bfloor\s*(?:no\.?)?\s*[:\-]?\s*(\d{1,2})\b/i, 'high']],
  carpet_area_sqft: [[/carpet\s*area[^\n\d]{0,40}?([\d,]+(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|square\s*feet)/i, 'high']],
  consideration_rs: [[new RegExp(String.raw`(?:total\s+)?(?:sale\s+)?consideration[^\n]{0,60}?${M}`, 'i'), 'high']],
  agreement_date: [
    [new RegExp(String.raw`(?:agreement|deed)[^\n]{0,40}?(?:dated|made|executed|entered into|on)\s*(?:this\s*)?${D}`, 'i'), 'high'],
    [new RegExp(String.raw`\bdated\s*[:\-]?\s*${D}`, 'i'), 'medium'],
  ],
  registration_no: [[/(?:registration|registered|document)\s*(?:no\.?|number)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\/\-]{2,30})/i, 'high']],
  registration_date: [[new RegExp(String.raw`registered\s+on\s*[:\-]?\s*${D}`, 'i'), 'high']],
  sub_registrar_office: [[/sub[\s-]*registrar(?:\s*office)?\s*[:\-]?\s*([A-Za-z][A-Za-z ,.\-]{2,60})/i, 'high']],
  stamp_duty_rs: [[new RegExp(String.raw`stamp\s*duty[^\n\d]{0,30}?${M}`, 'i'), 'high']],
  mahrera_registration_no: [[/MahaRERA[^\n]{0,40}?(P\d{8,}[A-Za-z0-9\/\-]*)/i, 'high']],
  possession_date: [[new RegExp(String.raw`possession[^\n]{0,40}?(?:on|date)\s*[:\-]?\s*${D}`, 'i'), 'high']],
  letter_date: [[new RegExp(String.raw`^\s*(?:date\s*[:\-]?\s*)?${D}`, 'im'), 'medium']],
  outstanding_rs: [[new RegExp(String.raw`outstanding[^\n]{0,60}?${M}`, 'i'), 'high']],
  certificate_no: [[/(?:certificate|licen[cs]e|contract|receipt|noc)\s*(?:no\.?|number)\s*[:\-]?\s*([A-Za-z0-9\/\-]{2,30})/i, 'high']],
  member_name: [[/(?:name of (?:the )?member|member name|registered holder|holder)\s*[:\-]?\s*([A-Za-z][A-Za-z .]{2,60})/i, 'high']],
  number_of_shares: [[/(\d{1,4})\s*(?:fully\s*paid(?:[\s-]*up)?\s*)?shares?\b/i, 'high']],
  share_value_rs: [[new RegExp(String.raw`(?:face value|nominal value|value)[^\n]{0,30}?${M}\s*(?:each|per share)`, 'i'), 'high']],
  distinctive_from: [[/distinctive[^\n\d]{0,20}(\d{1,6})\s*(?:to|-|–)\s*(\d{1,6})/i, 'high', 1]],
  distinctive_to: [[/distinctive[^\n\d]{0,20}(\d{1,6})\s*(?:to|-|–)\s*(\d{1,6})/i, 'high', 2]],
  issue_date: [[new RegExp(String.raw`(?:date of issue|issued on|issue date|valid from)\s*[:\-]?\s*${D}`, 'i'), 'high']],
  oc_no: [[/(?:oc|occupancy certificate)\s*(?:no\.?|number)\s*[:\-]?\s*([A-Za-z0-9\/\-]{2,30})/i, 'high']],
  building_name: [[/building\s*(?:name)?\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9 .\-]{2,40})/i, 'high']],
  issuing_authority: [[/(?:issued by|issuing authority)\s*[:\-]?\s*([A-Za-z][A-Za-z .,\-]{3,80})/i, 'high']],
  noc_date: [[new RegExp(String.raw`\bdate\s*[:\-]\s*${D}`, 'i'), 'medium']],
  transferor_name: [[/transferor\s*(?:name)?\s*[:\-]?\s*([A-Za-z][A-Za-z .]{2,60})/i, 'high']],
  transferee_name: [[/transferee\s*(?:name)?\s*[:\-]?\s*([A-Za-z][A-Za-z .]{2,60})/i, 'high']],
  nominee_name: [[/nominee\s*(?:name)?\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,60})/i, 'high']],
  relation: [[/relation(?:ship)?\s*(?:with (?:the )?member)?\s*[:\-]\s*([A-Za-z][A-Za-z ]{2,30})/i, 'high']],
  form_date: [[new RegExp(String.raw`\bdate\s*[:\-]\s*${D}`, 'i'), 'medium']],
  tenant_name: [[/(?:licensee|tenant)\s*(?:name)?\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,60})/i, 'high']],
  landlord_name: [[/(?:licensor|landlord|owner)\s*(?:name)?\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,60})/i, 'high']],
  start_date: [[new RegExp(String.raw`(?:commencing|commencement|starting|start date|from)\s*(?:on|date)?\s*[:\-]?\s*${D}`, 'i'), 'high']],
  end_date: [[new RegExp(String.raw`(?:ending|expiring|expiry|till|until|end date)\s*(?:on|date)?\s*[:\-]?\s*${D}`, 'i'), 'high']],
  term_months: [[/(\d{1,2})\s*(?:\([A-Za-z]+\)\s*)?months?\b/i, 'medium']],
  monthly_rent_rs: [[new RegExp(String.raw`(?:monthly\s+)?rent[^\n]{0,40}?${M}`, 'i'), 'high']],
  deposit_rs: [[new RegExp(String.raw`(?:security\s+)?deposit[^\n]{0,40}?${M}`, 'i'), 'high']],
  receipt_no: [[/receipt\s*(?:no\.?|number)\s*[:\-]?\s*([A-Za-z0-9\/\-]{1,20})/i, 'high']],
  amount_rs: [[new RegExp(String.raw`(?:amount|received|sum|premium|contract value|annual fee)[^\n]{0,30}?${M}`, 'i'), 'medium']],
  receipt_date: [[new RegExp(String.raw`(?:receipt\s*)?date\s*[:\-]\s*${D}`, 'i'), 'high']],
  period: [[/(?:for the (?:month|period) of|towards|period)\s*[:\-]?\s*([A-Za-z]+\s+\d{4}|\d{4}-\d{2})/i, 'high']],
  payment_mode: [[/(?:mode|payment mode)\s*[:\-]?\s*(UPI|NEFT|RTGS|IMPS|CHEQUE|CASH|DD)/i, 'high']],
  policy_no: [[/policy\s*(?:no\.?|number)\s*[:\-]?\s*([A-Za-z0-9\/\-]{4,30})/i, 'high']],
  issuer_name: [[/(?:issued by|issuer|insurer|insurance company)\s*[:\-]?\s*([A-Za-z][A-Za-z .,&\-]{3,80})/i, 'high']],
  expiry_date: [[new RegExp(String.raw`(?:valid\s*(?:up\s*)?(?:till|until|upto|to)|expir(?:y|es|ing)(?:\s*date|\s*on)?|renewal due)\s*[:\-]?\s*${D}`, 'i'), 'high']],
  vendor_name: [[/(?:vendor|service provider|contractor)\s*(?:name)?\s*[:\-]\s*([A-Za-z][A-Za-z0-9 .&\-]{3,80})/i, 'high']],
};

const KEYWORDS = {
  AGREEMENT_FOR_SALE: ['agreement for sale', 'purchaser', 'promoter', 'consideration', 'carpet area'],
  POSSESSION_LETTER: ['possession', 'handover', 'letter of possession'],
  SHARE_CERTIFICATE: ['share certificate', 'distinctive', 'fully paid'],
  OCCUPANCY_CERTIFICATE: ['occupancy certificate', 'oc no'],
  NOC_TRANSFER: ['no objection', 'transfer', 'noc'],
  NOMINATION_FORM: ['nomination', 'nominee'],
  LEASE_AGREEMENT: ['leave and license', 'leave & license', 'licensor', 'licensee'],
  MAINTENANCE_RECEIPT: ['received with thanks', 'receipt'],
  LIFT_LICENCE: ['lift', 'elevator'],
  FIRE_NOC: ['fire', 'fire brigade'],
  INSURANCE_POLICY: ['policy', 'insured', 'sum insured', 'premium'],
  PROPERTY_TAX_RECEIPT: ['property tax', 'municipal'],
  AMC_CONTRACT: ['annual maintenance contract', 'amc'],
  ID_PROOF: ['aadhaar', 'permanent account number', 'income tax department', 'passport', 'government of india'],
};

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/**
 * Redacts Aadhaar, PAN and bank account numbers. Phones, dates and amounts are left alone.
 * @param {string} text
 * @returns {{ text: string, redactions: { type: string, count: number }[] }}
 */
export function redactPII(text) {
  const counts = {};
  let out = String(text ?? '').replace(/((?:A\/c|A\/C|Account|Acc\.?|Bank A\/c)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*)(\d{9,18})\b/gi, (_, label, digits) => {
    counts.BANK_ACCOUNT = (counts.BANK_ACCOUNT ?? 0) + 1;
    return `${label}XXXXXX${digits.slice(-4)}`;
  });
  out = out.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, () => {
    counts.PAN = (counts.PAN ?? 0) + 1;
    return '[PAN REDACTED]';
  });
  out = out.replace(/(?<![\d])(\d{4})[ -]?(\d{4})[ -]?(\d{4})(?![\d])/g, (_, a, b, c) => {
    counts.AADHAAR = (counts.AADHAAR ?? 0) + 1;
    return `XXXX XXXX ${c}`;
  });
  return { text: out, redactions: Object.entries(counts).map(([type, count]) => ({ type, count })) };
}

/**
 * Guesses the document type by keyword hits.
 * @param {string} text
 * @returns {{ docType: string, score: number, runnerUp: { docType: string, score: number } }}
 */
export function detectDocType(text) {
  const haystack = String(text ?? '').toLowerCase();
  const scores = Object.entries(KEYWORDS).map(([docType, words]) => ({
    docType,
    score: words.filter((w) => haystack.includes(w)).length,
  }));
  scores.sort((a, b) => b.score - a.score);
  const [best, second] = scores;
  if (!best || best.score === 0) return { docType: 'OTHER', score: 0, runnerUp: { docType: 'OTHER', score: 0 } };
  return { docType: best.docType, score: best.score, runnerUp: { docType: second.docType, score: second.score } };
}

/**
 * Returns the field list for a document type.
 * @param {string} docType
 */
export function fieldSpecs(docType) {
  return FIELD_SPECS[docType] ?? [];
}

/**
 * Extracts suggested fields from text.
 * @param {{ text: string, docType: string }} args
 * @returns {{ docType: string, fields: Record<string, { value: string|number, confidence: string, evidence: string }>, missing: string[], warnings: string[], redactions: object[] }}
 */
export function extractFields({ text, docType }) {
  const { text: clean, redactions } = redactPII(text);
  const warnings = [];
  if (docType === 'ID_PROOF') {
    warnings.push('ID numbers are never extracted or stored. Only the document itself is kept, encrypted.');
    return { docType, fields: {}, missing: [], warnings, redactions };
  }
  const specs = fieldSpecs(docType);
  const fields = {};
  for (const spec of specs) {
    const hit = findField(clean, spec);
    if (hit) fields[spec.key] = hit;
  }
  if (fields.flat_no && fields.wing && !fields.flat_no.value.includes('-') && /^\d+$/.test(String(fields.flat_no.value))) {
    fields.flat_no = { ...fields.flat_no, value: `${fields.wing.value}-${fields.flat_no.value}` };
  }
  const missing = specs.map((s) => s.key).filter((k) => !fields[k]);
  return { docType, fields, missing, warnings, redactions };
}

function findField(text, spec) {
  const rules = RULES[spec.key] ?? [];
  for (const [re, confidence, group = 1] of rules) {
    const m = re.exec(text);
    if (!m) continue;
    const value = parseValue(m[group], spec.type);
    if (value === null || value === undefined || value === '') continue;
    if (spec.key === 'wing' && !/^[A-Z]$/.test(String(value))) continue;
    const evidence = m[0].replace(/\s+/g, ' ').slice(0, 80);
    return { value, confidence, evidence };
  }
  return null;
}

/**
 * Normalises a raw captured value by field type.
 * @param {string} raw
 * @param {'text'|'date'|'money'|'number'|'flat'} type
 */
export function parseValue(raw, type) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (type === 'date') return parseDate(s);
  if (type === 'money') return parseMoney(s);
  if (type === 'number') {
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  if (type === 'flat') {
    const m = /^([A-Za-z])?\s*[-\/ ]?\s*(\d{1,4})([A-Za-z])?$/.exec(s);
    if (!m) return null;
    const wing = m[1] ?? m[3];
    return wing ? `${wing.toUpperCase()}-${m[2]}` : m[2];
  }
  return s;
}

/**
 * Parses Indian-style and ISO dates into 'YYYY-MM-DD'. Returns null for anything ambiguous.
 * @param {string} s
 * @returns {string|null}
 */
export function parseDate(s) {
  const t = s.trim().replace(/(\d)(st|nd|rd|th)\b/i, '$1');
  let y;
  let mo;
  let d;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) [, y, mo, d] = m.map(Number);
  if (!m && (m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(t))) {
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
  }
  if (!m && (m = /^(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})$/.exec(t))) {
    d = Number(m[1]);
    mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
    y = Number(m[3]);
  }
  if (!m && (m = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/.exec(t))) {
    mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    d = Number(m[2]);
    y = Number(m[3]);
  }
  if (!mo || !y || !d) return null;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

/**
 * Parses money into whole rupees, rounding half up. Returns null when there is no number.
 * @param {string} s
 * @returns {number|null}
 */
export function parseMoney(s) {
  const cleaned = String(s).replace(/[₹,\s]|Rs\.?|INR/gi, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned));
}

/**
 * Cross-checks extracted values against the society register and against each other.
 * @param {{ fields: Record<string, { value: any }>, flat?: { wing: string, number: string }|null, today?: Date|string }} args
 * @returns {{ severity: 'info'|'warning'|'critical', field: string, message: string }[]}
 */
export function crossCheck({ fields, flat = null, today = new Date() }) {
  const issues = [];
  const todayIso = typeof today === 'string' ? today : today.toISOString().slice(0, 10);
  const val = (k) => fields[k]?.value;

  if (flat && val('flat_no')) {
    const m = /^([A-Z])?-?(\d{1,4})$/.exec(String(val('flat_no')));
    const docWing = m?.[1] ?? val('wing');
    if (m && String(m[2]) !== String(flat.number)) {
      issues.push({ severity: 'critical', field: 'flat_no', message: `Document shows flat ${val('flat_no')}, but the register shows ${flat.wing}-${flat.number}.` });
    }
    if (docWing && flat.wing && String(docWing).toUpperCase() !== String(flat.wing).toUpperCase()) {
      issues.push({ severity: 'critical', field: 'wing', message: `Document shows wing ${docWing}, but the register shows wing ${flat.wing}.` });
    }
  }
  if (val('agreement_date') && val('agreement_date') > todayIso) {
    issues.push({ severity: 'critical', field: 'agreement_date', message: 'Agreement date is in the future.' });
  }
  if (val('possession_date') && val('agreement_date') && val('possession_date') < val('agreement_date')) {
    issues.push({ severity: 'warning', field: 'possession_date', message: 'Possession date is earlier than the agreement date. Check both dates.' });
  }
  if (val('expiry_date')) {
    const days = daysBetween(todayIso, val('expiry_date'));
    if (days < 0) issues.push({ severity: 'warning', field: 'expiry_date', message: `Expired on ${val('expiry_date')}.` });
    else if (days <= 30) issues.push({ severity: 'warning', field: 'expiry_date', message: `Expires in ${days} days (${val('expiry_date')}).` });
  }
  const termMonths = val('term_months') ?? (val('start_date') && val('end_date') ? Math.round(daysBetween(val('start_date'), val('end_date')) / 30.4) : null);
  if (termMonths && termMonths > 11 && !val('registration_no')) {
    issues.push({ severity: 'warning', field: 'registration_no', message: 'Leave and license agreements longer than 11 months are normally registered. No registration number was found. Verify with your advocate.' });
  }
  if (termMonths && fields.monthly_rent_rs === undefined && fields.deposit_rs === undefined) {
    issues.push({ severity: 'info', field: 'monthly_rent_rs', message: 'No rent or deposit found. Enter them if the agreement has them.' });
  }
  return issues;
}
