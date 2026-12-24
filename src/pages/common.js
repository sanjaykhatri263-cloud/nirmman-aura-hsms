import { can } from '../auth.js';
import { MAX_UPLOAD_BYTES, sniffMime } from '../documents.js';
import { HttpError, redirect, sendHtml, setCookie } from '../http.js';
import { layout } from '../layout.js';

/** Shared helpers for the page modules: rendering, flash messages, input parsing, labels, CSV, words. */

export const FLASH_COOKIE = 'hsms_flash';

/** A problem with what the user typed. Shown as a message, not as an error page. */
export class UserError extends Error {}

export const DOC_LABELS = {
  AGREEMENT_FOR_SALE: 'Agreement for sale',
  POSSESSION_LETTER: 'Possession letter',
  SHARE_CERTIFICATE: 'Share certificate',
  NOMINATION_FORM: 'Nomination form',
  NOC_TRANSFER: 'NOC for transfer',
  LEASE_AGREEMENT: 'Leave and licence agreement',
  MAINTENANCE_RECEIPT: 'Maintenance receipt',
  PROPERTY_TAX_RECEIPT: 'Property tax receipt',
  INSURANCE_POLICY: 'Insurance policy',
  OCCUPANCY_CERTIFICATE: 'Occupancy certificate',
  LIFT_LICENCE: 'Lift licence',
  FIRE_NOC: 'Fire NOC',
  AMC_CONTRACT: 'AMC contract',
  OTHER: 'Other document',
};

/**
 * Flat-level documents a member may upload. ID_PROOF is deliberately not offered: the society keeps
 * masked references only, so no Aadhaar or PAN copy is stored.
 */
export const MEMBER_DOC_TYPES = [
  'AGREEMENT_FOR_SALE',
  'POSSESSION_LETTER',
  'SHARE_CERTIFICATE',
  'NOMINATION_FORM',
  'NOC_TRANSFER',
  'LEASE_AGREEMENT',
  'MAINTENANCE_RECEIPT',
  'PROPERTY_TAX_RECEIPT',
  'INSURANCE_POLICY',
  'OTHER',
];

/** Building-level documents the committee uploads once and every member can read. */
export const SOCIETY_DOC_TYPES = ['OCCUPANCY_CERTIFICATE', 'LIFT_LICENCE', 'FIRE_NOC', 'AMC_CONTRACT', 'OTHER'];

export const PAYMENT_MODES = ['UPI', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'CASH', 'DD', 'OTHER'];

export const occupancyLabel = (value) => ({ OWNER_OCCUPIED: 'Owner-occupied', RENTED: 'Rented out', VACANT: 'Vacant' })[value] ?? value;

export const relationLabel = (value) => ({ OWNER: 'Owner', CO_OWNER: 'Co-owner', TENANT: 'Tenant', FAMILY: 'Family member' })[value] ?? '—';

export const roleLabel = (value) => ({ CHAIRMAN: 'Chairman', SECRETARY: 'Secretary', TREASURER: 'Treasurer', AUDITOR: 'Auditor', MEMBER: 'Member' })[value] ?? value;

export function encodeFlash(kind, text) {
  return Buffer.from(JSON.stringify({ k: kind, t: String(text).slice(0, 400) })).toString('base64url');
}

/** Reads a flash cookie. Anything malformed is ignored rather than shown. */
export function decodeFlash(value) {
  if (!value) return null;
  try {
    const o = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (typeof o.t !== 'string' || !['ok', 'error', 'info'].includes(o.k)) return null;
    return { kind: o.k, text: o.t };
  } catch {
    return null;
  }
}

/** Redirects with a one-time message, shown on the next page load. */
export function flashRedirect(r, location, kind, text) {
  setCookie(r.res, FLASH_COOKIE, encodeFlash(kind, text), { maxAge: 120, secure: r.c.config.cookieSecure });
  redirect(r.res, location);
}

export function render(r, { title, body, status = 200 }) {
  const page = layout({
    title,
    society: r.c.society,
    user: r.user,
    csrf: r.csrf,
    path: r.url.pathname,
    flash: r.flash ?? null,
    body,
  });
  sendHtml(r.res, status, page);
}

/** Throws 401 when signed out, or 403 when the role lacks any of the named permissions. */
export function requireUser(r, ...actions) {
  if (!r.user) throw new HttpError(401, 'Please sign in to continue.');
  if (!actions.every((a) => can(r.user, a))) throw new HttpError(403, 'Your role does not allow this page.');
}

/** '₹1,250.50', '1250', 'Rs 1,250' -> paise. Returns null when the text is not a plain amount. */
export function parseRupees(value) {
  const s = String(value ?? '').replace(/[₹,\s]|Rs\.?|INR/gi, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function parseCount(value) {
  const s = String(value ?? '').trim();
  return /^\d{1,9}$/.test(s) ? Number(s) : null;
}

/** Accepts only a real calendar date in YYYY-MM-DD form. */
export function validDate(value) {
  const s = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

export function optionalDate(value, label) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const d = validDate(s);
  if (!d) throw new UserError(`${label} must be a real date`);
  return d;
}

export function text(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

/** Refuses anything that is not a PDF, JPG or PNG within the size limit. Runs before any storage. */
export function checkUpload(file) {
  if (!file || !file.data || file.data.length === 0) throw new UserError('Choose a file to upload.');
  if (file.data.length > MAX_UPLOAD_BYTES) throw new UserError('That file is larger than 15 MB. Scan it at a lower resolution and try again.');
  if (!sniffMime(file.data)) throw new UserError('Only PDF, JPG and PNG files are accepted. Scan or export the document to one of these.');
}

/** A value for a CSV cell. Text starting with = + - @ is prefixed so spreadsheets do not run it as a formula. */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let s = String(value);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const SMALL = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n) {
  if (n < 20) return SMALL[n];
  const o = n % 10;
  return o ? `${TENS[Math.floor(n / 10)]} ${SMALL[o]}` : TENS[Math.floor(n / 10)];
}

function below1000(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${SMALL[h]} Hundred` : '', rest ? below100(rest) : ''].filter(Boolean).join(' ');
}

/** Indian numbering in words for receipts, e.g. 158000 paise -> 'One Thousand Five Hundred Eighty Rupees only'. */
export function amountInWords(paise) {
  let rupees = Math.floor(paise / 100);
  const fraction = paise % 100;
  if (rupees === 0 && fraction === 0) return 'Zero Rupees only';
  const parts = [];
  const crore = Math.floor(rupees / 10000000);
  rupees %= 10000000;
  const lakh = Math.floor(rupees / 100000);
  rupees %= 100000;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rupees) parts.push(below1000(rupees));
  let out = `${parts.join(' ') || 'Zero'} Rupees`;
  if (fraction) out += ` and ${below100(fraction)} Paise`;
  return `${out} only`;
}

/** Hides most of a phone number for displays that do not need the full number. */
export function maskPhone(phone) {
  if (!phone) return '—';
  return `${'•'.repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}

export const DEPOSIT_KINDS = ['MAINTENANCE_DEPOSIT', 'CORPUS_FUND', 'ENTRANCE_FEE', 'SECURITY_DEPOSIT', 'OTHER'];

export const REQUEST_KINDS = [
  ['CORRECTION', 'Correct my details'],
  ['MAINTENANCE', 'Maintenance complaint'],
  ['GRIEVANCE', 'Grievance'],
  ['ERASURE', 'Erase my personal data'],
];

export const NOTICE_AUDIENCES = [
  ['ALL', 'Everyone'],
  ['OWNERS', 'Owners and co-owners'],
  ['COMMITTEE', 'Committee only'],
];

export const SEVERITY = { CRITICAL: ['Overdue', 'bad'], WARNING: ['Due soon', 'warn'], INFO: ['Upcoming', 'info'] };

export const BILL_STATUS = { OPEN: 'Open', PARTIAL: 'Part paid', PAID: 'Paid', VOID: 'Cancelled' };

export const PAYMENT_STATUS = { CLEARED: 'Recorded', BOUNCED: 'Reversed' };

export const DOC_STATUS = { UPLOADED: 'Waiting for check', VERIFIED: 'Verified', REJECTED: 'Needs changes' };

export const APPROVAL_LABELS = {
  PAYMENT_REVERSAL: 'Reverse a payment',
  DEPOSIT_REFUND: 'Refund a deposit',
  BILL_VOID: 'Cancel a bill',
  INTEREST_WAIVER: 'Waive interest',
  VOUCHER_PAYMENT: 'Vendor payment voucher',
};

export const purposeLabel = (value) => ({ MAINTENANCE: 'Maintenance', DEPOSIT: 'Deposit', OTHER: 'Other charges' })[value] ?? value;

export const depositKindLabel = (value) =>
  ({ MAINTENANCE_DEPOSIT: 'Maintenance deposit', CORPUS_FUND: 'Corpus fund', ENTRANCE_FEE: 'Entrance fee', SECURITY_DEPOSIT: 'Security deposit', OTHER: 'Other' })[value] ?? value;

export const depositStatusLabel = (value) => ({ HELD: 'Held', REFUND_PENDING: 'Refund waiting for approval', REFUNDED: 'Refunded', ADJUSTED: 'Adjusted' })[value] ?? value;

export const labelOf = (map, value) => map[value] ?? value;

/** A numeric id from the address. Anything else is a plain 404, never a query. */
export function idParam(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(404, 'Not found');
  return n;
}

export function bytesLabel(n) {
  return n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`;
}

/** Paise as a plain rupee figure for spreadsheets, e.g. 128000 -> '1280.00'. */
export function paiseToRupeesText(paise) {
  return (Number(paise) / 100).toFixed(2);
}

function asUserError(err) {
  if (err instanceof UserError) return err;
  // Programming errors keep their generic 500 page rather than showing internal text to a member.
  if (err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError) return err;
  if (/UNIQUE constraint|constraint failed|SQLITE/i.test(err.message)) {
    return new UserError('That could not be saved because it clashes with an existing record. Check it and try again.');
  }
  return new UserError(err.message);
}

/** Runs a domain action. Its plain-language business-rule errors become messages the user can act on. */
export function attempt(fn) {
  try {
    return fn();
  } catch (err) {
    throw asUserError(err);
  }
}

export async function attemptAsync(fn) {
  try {
    return await fn();
  } catch (err) {
    throw asUserError(err);
  }
}

export function financialYearStart(today, fyStartMonth = 4) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = month >= fyStartMonth ? year : year - 1;
  return `${start}-${String(fyStartMonth).padStart(2, '0')}-01`;
}
