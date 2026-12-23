const ACCOUNT_CODE = /^[A-Z][A-Z0-9_-]{1,31}$/;
const SOURCE_TYPE = /^[A-Z][A-Z0-9_]{1,39}$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Side-effect-free validation boundary for a proposed INR journal entry. */
export function inspectJournalDraft(draft) {
  const errors = [];
  const input = draft && typeof draft === 'object' && !Array.isArray(draft) ? draft : {};
  const entryDate = typeof input.entryDate === 'string' ? input.entryDate.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const sourceType = typeof input.sourceType === 'string' ? input.sourceType.trim() : '';
  const sourceRef = typeof input.sourceRef === 'string' ? input.sourceRef.trim() : '';
  const currency = input.currency ?? 'INR';

  if (!ISO_DAY.test(entryDate) || !isRealIsoDay(entryDate)) errors.push('entryDate must be a real YYYY-MM-DD calendar date');
  if (description.length < 5 || description.length > 500) errors.push('description must contain 5 to 500 characters');
  if (!SOURCE_TYPE.test(sourceType)) errors.push('sourceType must be a stable uppercase identifier');
  if (!sourceRef || sourceRef.length > 120) errors.push('sourceRef must contain 1 to 120 characters');
  if (currency !== 'INR') errors.push('only INR journals are supported by this accounting foundation');

  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (!Array.isArray(input.lines) || rawLines.length < 2 || rawLines.length > 100) errors.push('a journal must contain 2 to 100 lines');

  let debitPaise = 0;
  let creditPaise = 0;
  const seenAccounts = new Set();
  const lines = [];

  for (let index = 0; index < Math.min(rawLines.length, 100); index += 1) {
    const raw = rawLines[index] && typeof rawLines[index] === 'object' && !Array.isArray(rawLines[index]) ? rawLines[index] : {};
    const accountCode = typeof raw.accountCode === 'string' ? raw.accountCode.trim() : '';
    const side = raw.side;
    const amountPaise = raw.amountPaise;
    const memo = typeof raw.memo === 'string' ? raw.memo.trim() : '';

    if (!ACCOUNT_CODE.test(accountCode)) errors.push('line ' + (index + 1) + ': invalid accountCode');
    if (side !== 'DEBIT' && side !== 'CREDIT') errors.push('line ' + (index + 1) + ': side must be DEBIT or CREDIT');
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) errors.push('line ' + (index + 1) + ': amountPaise must be a positive safe integer');
    if (memo.length > 200) errors.push('line ' + (index + 1) + ': memo must be at most 200 characters');
    if (accountCode && ACCOUNT_CODE.test(accountCode)) {
      if (seenAccounts.has(accountCode)) errors.push('line ' + (index + 1) + ': accountCode appears more than once in this entry');
      seenAccounts.add(accountCode);
    }

    if (Number.isSafeInteger(amountPaise) && amountPaise > 0) {
      if (side === 'DEBIT') debitPaise += amountPaise;
      if (side === 'CREDIT') creditPaise += amountPaise;
      if (!Number.isSafeInteger(debitPaise) || !Number.isSafeInteger(creditPaise)) errors.push('journal totals exceed the safe integer range');
    }
    lines.push(Object.freeze({ accountCode, side, amountPaise, memo }));
  }

  if (debitPaise !== creditPaise) errors.push('debits and credits must balance exactly to the paisa');
  const uniqueErrors = [...new Set(errors)];
  return Object.freeze({
    ok: uniqueErrors.length === 0,
    errors: Object.freeze(uniqueErrors),
    debitPaise,
    creditPaise,
    differencePaise: debitPaise - creditPaise,
    lines: Object.freeze(lines),
    entryDate: ISO_DAY.test(entryDate) && isRealIsoDay(entryDate) ? entryDate : null,
    description,
    sourceType,
    sourceRef,
    currency: typeof currency === 'string' ? currency : null,
  });
}

export function assertJournalDraftBalanced(draft) {
  const result = inspectJournalDraft(draft);
  if (!result.ok) {
    const error = new TypeError('Invalid journal draft: ' + result.errors.join('; '));
    error.code = 'INVALID_JOURNAL_DRAFT';
    error.errors = result.errors;
    throw error;
  }
  return result;
}

function isRealIsoDay(value) {
  const parts = value.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
}
