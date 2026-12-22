/**
 * Calendar-date helpers. Dates are handled as ISO strings ('YYYY-MM-DD') in Asia/Kolkata
 * so that a bill due on the 10th means the 10th in India, whatever the server's timezone.
 */

const IST = 'Asia/Kolkata';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {Date} [date]
 * @returns {string} 'YYYY-MM-DD' for the given instant, as seen in India
 */
export function istDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/**
 * @param {string} iso 'YYYY-MM-DD'
 * @param {number} days
 * @returns {string}
 */
export function addDays(iso, days) {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

/**
 * Whole days from a to b (b - a), using calendar dates.
 * @param {string} a ISO date
 * @param {string} b ISO date
 * @returns {number}
 */
export function daysBetween(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / 86400000);
}

/**
 * Billing period key 'YYYY-MM' for an ISO date.
 * @param {string} iso
 * @returns {string}
 */
export function periodOf(iso) {
  return iso.slice(0, 7);
}

/**
 * Financial year label for an ISO date, e.g. '2026-04-01' with FY starting in April -> '2026-27'.
 * @param {string} iso
 * @param {number} [fyStartMonth=4]
 * @returns {string}
 */
export function fyOf(iso, fyStartMonth = 4) {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const start = month >= fyStartMonth ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * Checks that a value is a real calendar date in ISO form.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  return toIso(parseIso(value)) === value;
}

/**
 * Last day of the month for a 'YYYY-MM' period, as ISO date.
 * @param {string} period
 * @returns {string}
 */
export function endOfPeriod(period) {
  const [y, m] = period.split('-').map(Number);
  return toIso(new Date(Date.UTC(y, m, 0)));
}

function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIso(date) {
  return date.toISOString().slice(0, 10);
}
