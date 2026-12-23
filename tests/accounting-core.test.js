import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertJournalDraftBalanced, inspectJournalDraft } from '../src/accounting-core.js';

const valid = () => ({
  entryDate: '2026-12-23',
  description: 'Record a verified maintenance receipt',
  sourceType: 'PAYMENT_RECEIPT',
  sourceRef: 'RCP/2026-27/00001',
  currency: 'INR',
  lines: [
    { accountCode: 'BANK_MAIN', side: 'DEBIT', amountPaise: 125050, memo: 'Bank receipt' },
    { accountCode: 'MEMBER_ADVANCE', side: 'CREDIT', amountPaise: 125050, memo: 'Member credit' },
  ],
});

test('accepts an exactly balanced INR journal draft and returns immutable normalized evidence', () => {
  const result = assertJournalDraftBalanced(valid());
  assert.equal(result.ok, true);
  assert.equal(result.debitPaise, 125050);
  assert.equal(result.creditPaise, 125050);
  assert.equal(result.differencePaise, 0);
  assert.equal(result.entryDate, '2026-12-23');
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.lines), true);
  assert.equal(Object.isFrozen(result.lines[0]), true);
});

test('rejects even a one-paisa imbalance', () => {
  const draft = valid();
  draft.lines[1].amountPaise -= 1;
  const result = inspectJournalDraft(draft);
  assert.equal(result.ok, false);
  assert.equal(result.differencePaise, 1);
  assert.match(result.errors.join(' '), /balance exactly to the paisa/);
  assert.throws(() => assertJournalDraftBalanced(draft), error => error.code === 'INVALID_JOURNAL_DRAFT' && error.errors.length > 0);
});

test('rejects malformed and impossible calendar dates', () => {
  for (const entryDate of ['2026-02-29', '2026-13-01', '23-12-2026', '2026-04-31']) {
    const result = inspectJournalDraft({ ...valid(), entryDate });
    assert.equal(result.ok, false, entryDate);
    assert.equal(result.entryDate, null);
  }
});

test('rejects duplicate account lines to keep one unambiguous line per account', () => {
  const draft = valid();
  draft.lines[1].accountCode = 'BANK_MAIN';
  const result = inspectJournalDraft(draft);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /appears more than once/);
});

test('rejects zero, negative, fractional, unsafe and string amounts', () => {
  for (const amountPaise of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '125050']) {
    const draft = valid();
    draft.lines[0].amountPaise = amountPaise;
    const result = inspectJournalDraft(draft);
    assert.equal(result.ok, false, String(amountPaise));
    assert.match(result.errors.join(' '), /positive safe integer/);
  }
});

test('rejects unsupported currency and invalid identifiers', () => {
  const draft = { ...valid(), currency: 'USD', sourceType: 'payment receipt' };
  const result = inspectJournalDraft(draft);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /only INR/);
  assert.match(result.errors.join(' '), /sourceType/);
  assert.equal(result.currency, 'USD', 'invalid input must not be reported as INR');
});

test('rejects missing, too few, and too many journal lines', () => {
  for (const lines of [undefined, [], [valid().lines[0]], Array.from({ length: 101 }, (_, i) => ({
    accountCode: 'ACCOUNT_' + i, side: i % 2 ? 'CREDIT' : 'DEBIT', amountPaise: 1,
  }))]) {
    const result = inspectJournalDraft({ ...valid(), lines });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(' '), /2 to 100 lines/);
    if (Array.isArray(lines) && lines.length > 100) assert.equal(result.lines.length, 100, 'validation work is bounded');
  }
});

test('rejects totals that overflow JavaScript safe integer precision', () => {
  const draft = valid();
  draft.lines = [
    { accountCode: 'ACCOUNT_A', side: 'DEBIT', amountPaise: Number.MAX_SAFE_INTEGER },
    { accountCode: 'ACCOUNT_B', side: 'DEBIT', amountPaise: 1 },
    { accountCode: 'ACCOUNT_C', side: 'CREDIT', amountPaise: 1 },
  ];
  const result = inspectJournalDraft(draft);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /safe integer range/);
});

test('does not mutate the caller draft', () => {
  const draft = valid();
  const before = structuredClone(draft);
  inspectJournalDraft(draft);
  assert.deepEqual(draft, before);
});
