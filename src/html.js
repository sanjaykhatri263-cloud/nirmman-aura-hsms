import { formatINR } from './money.js';

/**
 * Templating. html`...` escapes every interpolated value unless it is wrapped in raw(). That makes
 * the safe choice the default, so a forgotten escape cannot become a stored-XSS bug.
 */

export class Raw {
  /** @param {string} value */
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

export const raw = (value) => new Raw(String(value ?? ''));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function render(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  if (value instanceof Raw) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return esc(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i += 1) out += render(values[i]) + strings[i + 1];
  return new Raw(out);
}

/** Money in paise, shown in Indian format. */
export const inr = (paise) => formatINR(Number(paise) || 0);

/** Money in whole rupees (document values), shown in Indian format. */
export const rs = (rupees) => formatINR(Math.round((Number(rupees) || 0) * 100), { decimals: false });

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-12-10' -> '10 Dec 2026' */
export function fmtDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

/** '2026-12' -> 'Dec 2026' */
export function fmtPeriod(period) {
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return period || '—';
  const [y, m] = period.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** An ISO timestamp shown in Indian Standard Time. */
export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${parts} IST`;
}

const TONES = {
  good: 'tone-good',
  warn: 'tone-warn',
  bad: 'tone-bad',
  info: 'tone-info',
  muted: 'tone-muted',
};

export function badge(text, tone = 'muted') {
  return html`<span class="badge ${TONES[tone] ?? TONES.muted}">${text}</span>`;
}

export function toneFor(status) {
  if (['PAID', 'VERIFIED', 'CLEARED', 'DONE', 'REFUNDED', 'APPROVED', 'OK'].includes(status)) return 'good';
  if (['PARTIAL', 'UPLOADED', 'OPEN', 'PENDING', 'REFUND_PENDING', 'WARNING', 'HELD', 'NO_TEXT'].includes(status)) return 'warn';
  if (['REJECTED', 'BOUNCED', 'VOID', 'CRITICAL', 'FAILED'].includes(status)) return 'bad';
  return 'muted';
}

/**
 * A plain table. Cells may be strings (escaped) or Raw (trusted markup from this file).
 * @param {{ label: string, align?: 'right'|'left' }[]} columns
 * @param {unknown[][]} rows
 * @param {{ empty?: string }} [opts]
 */
export function table(columns, rows, { empty = 'Nothing to show yet.' } = {}) {
  if (!rows.length) return html`<p class="muted">${empty}</p>`;
  return html`<div class="scroll"><table>
    <thead><tr>${columns.map((c) => html`<th class="${c.align === 'right' ? 'num' : ''}">${c.label}</th>`)}</tr></thead>
    <tbody>${rows.map((row) => html`<tr>${row.map((cell, i) => html`<td class="${columns[i]?.align === 'right' ? 'num' : ''}">${cell}</td>`)}</tr>`)}</tbody>
  </table></div>`;
}

/** A labelled input. type: text, number, date, email, tel, password, select, textarea, file, checkbox. */
export function field({ label, name, type = 'text', value = '', required = false, options = [], help = '', accept, step, min, max, placeholder = '', autocomplete = 'off', rows = 3 }) {
  const id = `f-${name}`;
  const req = required ? 'required' : '';
  let control;
  if (type === 'select') {
    control = html`<select id="${id}" name="${name}" ${raw(req)}>${options.map((o) => html`<option value="${o.value}" ${raw(String(o.value) === String(value) ? 'selected' : '')}>${o.label}</option>`)}</select>`;
  } else if (type === 'textarea') {
    control = html`<textarea id="${id}" name="${name}" rows="${rows}" ${raw(req)}>${value}</textarea>`;
  } else if (type === 'checkbox') {
    return html`<label class="check"><input type="checkbox" name="${name}" value="1" ${raw(value ? 'checked' : '')}> ${label}</label>`;
  } else {
    control = html`<input id="${id}" type="${type}" name="${name}" value="${type === 'file' ? '' : value}" ${raw(req)}
      ${raw(accept ? `accept="${esc(accept)}"` : '')} ${raw(step ? `step="${esc(step)}"` : '')} ${raw(min !== undefined ? `min="${esc(min)}"` : '')} ${raw(max !== undefined ? `max="${esc(max)}"` : '')}
      placeholder="${placeholder}" autocomplete="${autocomplete}">`;
  }
  return html`<div class="field"><label for="${id}">${label}${required ? raw(' <span class="req" aria-hidden="true">*</span>') : ''}</label>${control}${help ? html`<small class="help">${help}</small>` : ''}</div>`;
}

/** A form that posts to a path with the CSRF token already included. */
export function form({ action, csrf, method = 'post', enctype, confirm, className = 'form', body, submit = 'Save' }) {
  const enc = enctype ? raw(` enctype="${esc(enctype)}"`) : '';
  const conf = confirm ? raw(` data-confirm="${esc(confirm)}"`) : '';
  return html`<form class="${className}" method="${method}" action="${action}"${enc}${conf}>
    <input type="hidden" name="_csrf" value="${csrf}">
    ${body}
    ${submit ? html`<div class="actions"><button type="submit">${submit}</button></div>` : ''}
  </form>`;
}

export function card(label, value, note = '', tone = '') {
  return html`<div class="card ${tone}"><span class="card-label">${label}</span><strong class="card-value">${value}</strong>${note ? html`<small>${note}</small>` : ''}</div>`;
}

export function flashBox(flash) {
  if (!flash) return '';
  return html`<div class="flash flash-${flash.kind}" role="${flash.kind === 'error' ? 'alert' : 'status'}">${flash.text}</div>`;
}
