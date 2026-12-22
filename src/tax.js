import { percentOf } from './money.js';

/**
 * TDS on payments the society makes to contractors, professionals and landlords, plus a
 * quarterly summary for the return. Rates and thresholds come from config/rules.json, which
 * marks them UNVERIFIED for the Income-tax Act 2025. Do not rely on them without a CA check.
 */

/**
 * Quarter label for an ISO payment date, using the Indian financial year (April start).
 * @param {string} iso
 * @returns {'Q1'|'Q2'|'Q3'|'Q4'}
 */
export function quarterOf(iso) {
  const month = Number(iso.slice(5, 7));
  if (month >= 4 && month <= 6) return 'Q1';
  if (month >= 7 && month <= 9) return 'Q2';
  if (month >= 10 && month <= 12) return 'Q3';
  return 'Q4';
}

/**
 * Computes TDS for one payment.
 * @param {{ section: string, grossPaise: number, payeeType: 'INDIVIDUAL_HUF'|'OTHER', cumulativeBeforePaise?: number, tdsRules: object }} args
 *   cumulativeBeforePaise is what the same payee was already paid this financial year, in the same section.
 * @returns {{ section: string, applicable: boolean, ratePct: number, tdsPaise: number, netPaise: number, reason: string }}
 */
export function computeTds({ section, grossPaise, payeeType, cumulativeBeforePaise = 0, tdsRules }) {
  const def = tdsRules.sections[section];
  if (!def) throw new Error(`TDS section ${section} is not configured in config/rules.json`);
  const cumulative = cumulativeBeforePaise + grossPaise;
  let applicable;
  let ratePct;
  let reason;
  if (section === '194C') {
    ratePct = payeeType === 'INDIVIDUAL_HUF' ? def.rate_pct_individual_or_huf_payee : def.rate_pct_other_payee;
    applicable = grossPaise > def.single_payment_threshold_paise || cumulative > def.annual_threshold_paise;
    reason = applicable ? 'Single or annual threshold crossed' : 'Below single and annual thresholds';
  } else {
    ratePct = def.rate_pct;
    applicable = cumulative > def.annual_threshold_paise;
    reason = applicable ? 'Annual threshold crossed' : 'Below annual threshold';
  }
  const tdsPaise = applicable ? percentOf(grossPaise, ratePct) : 0;
  return { section, applicable, ratePct, tdsPaise, netPaise: grossPaise - tdsPaise, reason };
}

/**
 * Quarterly totals by section, for preparing the TDS return.
 * @param {{ tds_section: string|null, gross_paise: number, tds_paise: number, paid_on: string }[]} vouchers
 * @param {string} fy e.g. '2026-27'
 * @returns {{ quarters: Record<string, Record<string, { count: number, grossPaise: number, tdsPaise: number }>>, totalTdsPaise: number }}
 */
export function quarterlySummary(vouchers, fy) {
  const startYear = Number(fy.slice(0, 4));
  const quarters = { Q1: {}, Q2: {}, Q3: {}, Q4: {} };
  let totalTdsPaise = 0;
  for (const v of vouchers) {
    if (!v.tds_section || v.tds_paise <= 0) continue;
    const year = Number(v.paid_on.slice(0, 4));
    const month = Number(v.paid_on.slice(5, 7));
    const inFy = (month >= 4 && year === startYear) || (month < 4 && year === startYear + 1);
    if (!inFy) continue;
    const q = quarterOf(v.paid_on);
    const bucket = (quarters[q][v.tds_section] ??= { count: 0, grossPaise: 0, tdsPaise: 0 });
    bucket.count += 1;
    bucket.grossPaise += v.gross_paise;
    bucket.tdsPaise += v.tds_paise;
    totalTdsPaise += v.tds_paise;
  }
  return { quarters, totalTdsPaise };
}
