/**
 * Money is stored as integer paise (1 rupee = 100 paise) so that totals never drift
 * because of floating-point arithmetic. Only formatting and parsing touch decimals.
 */

/**
 * Converts a rupee amount (number or string such as "1,25,000.50" or "₹500") to paise.
 * Rounds half away from zero at the paisa level.
 * @param {number|string} value
 * @returns {number} integer paise
 */
export function rupeesToPaise(value) {
  const cleaned = typeof value === 'string' ? value.replace(/[₹,\s]|Rs\.?|INR/gi, '') : value;
  const n = Number(cleaned);
  if (cleaned === '' || !Number.isFinite(n)) {
    throw new TypeError(`Not a valid amount: ${value}`);
  }
  return Math.round(Number((n * 100).toFixed(4)));
}

/**
 * Applies a percentage to an integer paise amount, rounding to the nearest paisa.
 * @param {number} paise
 * @param {number} pct e.g. 18 for 18%
 * @returns {number}
 */
export function percentOf(paise, pct) {
  return Math.round((paise * pct) / 100);
}

/**
 * Formats paise as Indian-style currency, e.g. 625000050 -> "₹6,25,000.50".
 * @param {number} paise
 * @param {{ symbol?: boolean, decimals?: boolean }} [opts]
 * @returns {string}
 */
export function formatINR(paise, { symbol = true, decimals = true } = {}) {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  const digits = String(rupees);
  const grouped =
    digits.length <= 3
      ? digits
      : `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${digits.slice(-3)}`;
  const body = decimals ? `${grouped}.${fraction}` : grouped;
  return `${sign}${symbol ? '₹' : ''}${body}`;
}

/**
 * Sums an array of integer paise values.
 * @param {number[]} values
 * @returns {number}
 */
export function sumPaise(values) {
  return values.reduce((total, v) => total + v, 0);
}
