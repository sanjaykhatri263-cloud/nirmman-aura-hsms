import test from 'node:test';
import assert from 'node:assert/strict';
import { ImportValidationError, buildCorrectionReport, buildMigrationReconciliation, buildWarningReport, flatImportApplyBlockers, parseImportCsv, previewFlatImport } from '../src/migration-core.js';

test('CSV parser handles BOM, CRLF, escaped quotes and quoted newlines', () => {
  const parsed = parseImportCsv('\uFEFFwing,number,note\r\nA,101,"Block ""A""\nNorth"\r\n');
  assert.deepEqual(parsed.headers, ['wing', 'number', 'note']);
  assert.equal(parsed.records[0].values.note, 'Block "A"\nNorth');
});

test('CSV parser rejects malformed quoting and duplicate headings', () => {
  assert.throws(() => parseImportCsv('wing,number\nA,"101'), ImportValidationError);
  assert.throws(() => parseImportCsv('wing,wing\nA,B'), /duplicate column/i);
  assert.throws(() => parseImportCsv('wing,number\nA,10"x'), /quote appears in the middle/);
});

test('CSV parser rejects empty, NUL, oversized and over-limit files', () => {
  assert.throws(() => parseImportCsv(''), /empty/i);
  assert.throws(() => parseImportCsv('wing,number\nA,\u0000101'), /NUL/i);
  assert.throws(() => parseImportCsv('x'.repeat(20), { maxBytes: 10 }), /byte import limit/);
  assert.throws(() => parseImportCsv('wing,number\n' + Array.from({ length: 3 }, (_, i) => `A,${i}`).join('\n'), { maxRows: 2 }), /more than 2 data rows/);
});

test('flat preview normalises unit keys and never writes or overwrites existing units', () => {
  const csv = 'wing,number,floor,carpet_sqft,occupancy\na,101,1,650.50,OWNER_OCCUPIED\nB,202,2,700,RENTED';
  const result = previewFlatImport(csv, [{ wing: 'A', number: '101' }]);
  assert.equal(result.ready, false);
  assert.equal(result.acceptedRows, 1);
  assert.equal(result.errors[0].code, 'ALREADY_EXISTS');
  assert.equal(result.policy, 'PREVIEW_ONLY_NO_DATABASE_WRITES');
  assert.equal(result.accepted[0].carpetSqft, 700);
});

test('flat preview detects duplicate rows, invalid keys, occupancy, floor and area', () => {
  const csv = [
    'wing,number,floor,carpet_sqft,occupancy',
    'A,101,1,650,OWNER_OCCUPIED',
    'A,101,1,650,OWNER_OCCUPIED',
    'A/2,102,999,0,UNKNOWN',
  ].join('\n');
  const result = previewFlatImport(csv);
  assert.equal(result.ready, false);
  assert.ok(result.errors.some((e) => e.code === 'DUPLICATE_IN_FILE'));
  assert.ok(result.errors.some((e) => e.code === 'INVALID_UNIT_KEY'));
});

test('flat preview requires the canonical headers and flags missing area without inventing a value', () => {
  const missing = previewFlatImport('wing,floor\nA,1');
  assert.equal(missing.ready, false);
  assert.ok(missing.errors.some((e) => e.code === 'MISSING_REQUIRED_HEADER'));
  const blankArea = previewFlatImport('wing,number,floor,carpet_sqft\nA,103,1,');
  assert.equal(blankArea.ready, true);
  assert.equal(blankArea.accepted[0].carpetSqft, null);
  assert.equal(blankArea.warnings[0].code, 'AREA_MISSING');
});

test('flat preview fingerprint is deterministic and accepted records are frozen', () => {
  const csv = 'wing,number,floor,carpet_sqft\nA,101,1,500';
  const a = previewFlatImport(csv);
  const b = previewFlatImport(csv);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal(a.ready, true);
  assert.ok(Object.isFrozen(a.accepted[0]));
  assert.throws(() => { a.accepted[0].wing = 'B'; }, TypeError);
});

test('flat preview treats unknown columns as a blocking mapping issue', () => {
  const result = previewFlatImport('wing,number,owner_name\nA,101,Example');
  assert.equal(result.ready, false);
  assert.ok(result.errors.some((e) => e.code === 'UNKNOWN_HEADER'));
});


test('flat apply gate requires a verified positive carpet area', () => {
  assert.equal(flatImportApplyBlockers([{ wing: 'A', number: '101', carpet_sqft: 650 }]).length, 0);
  assert.equal(flatImportApplyBlockers([{ wing: 'A', number: '102', carpet_sqft: null }])[0].code, 'AREA_REQUIRED');
  assert.equal(flatImportApplyBlockers([{ wing: 'A', number: '103', carpet_sqft: '' }])[0].code, 'AREA_REQUIRED');
  assert.equal(flatImportApplyBlockers([{ wing: 'A', number: '104', carpet_sqft: 0 }])[0].code, 'AREA_REQUIRED');
});


test('flat preview refuses a header-only file as a ready batch', () => {
  const result = previewFlatImport('wing,number,floor,carpet_sqft,occupancy');
  assert.equal(result.ready, false);
  assert.equal(result.acceptedRows, 0);
});


test('correction report is downloadable CSV with row references and spreadsheet formula protection', () => {
  const report = buildCorrectionReport([
    { row: 7, code: 'INVALID_AREA', message: '=HYPERLINK("https://example.invalid")' },
    { row: 9, code: 'DUPLICATE_IN_FILE', message: 'Flat A-101 appears more than once.' },
  ]);
  assert.ok(report.startsWith('\uFEFFsource_row,issue_code,issue,next_step'));
  assert.match(report, /7,INVALID_AREA,"'=HYPERLINK\(""https:\/\/example\.invalid""\)"/);
  assert.match(report, /9,DUPLICATE_IN_FILE/);
  assert.match(report, /Correct the source CSV/);
});


test('migration reconciliation accounts for every source row exactly once', () => {
  const summary = buildMigrationReconciliation({
    sourceRows: 12, acceptedRows: 8, duplicateRows: 3, rejectedRows: 1, warningRows: 2,
  });
  assert.deepEqual(summary, {
    status: 'RECONCILED', sourceRows: 12, acceptedRows: 8, duplicateRows: 3,
    warningRows: 2, rejectedRows: 1, accountedRows: 12,
    policy: 'ROW_COUNTS_ONLY_NO_SOURCE_RECORDS_CHANGED',
  });
  assert.throws(() => buildMigrationReconciliation({
    sourceRows: 12, acceptedRows: 8, duplicateRows: 2, rejectedRows: 1,
  }), /Every source row must be accounted for exactly once/);
  assert.throws(() => buildMigrationReconciliation({
    sourceRows: 2, acceptedRows: -1, duplicateRows: 2, rejectedRows: 1,
  }), /non-negative whole numbers/);
});


test('warning report is downloadable CSV with formula-safe cells and explicit next action', () => {
  const report = buildWarningReport([{ row: 4, code: 'AREA_MISSING', message: '=Review this value' }]);
  assert.ok(report.startsWith('\uFEFFsource_row,warning_code,warning,recommended_action'));
  assert.match(report, /4,AREA_MISSING,'=Review this value/);
  assert.match(report, /run a fresh dry-run before applying/);
});


test('Indian society flat profile maps only explicit aliases and retains a reviewable mapping', () => {
  const csv = `building,flat_no,floor_no,carpet_area_sqft,occupancy_status\nA,101,2,720,RENTED`;
  const result = previewFlatImport(csv, [], { profileId: 'india_register' });
  assert.equal(result.ready, true);
  assert.equal(result.accepted[0].wing, 'A');
  assert.equal(result.accepted[0].number, '101');
  assert.equal(result.accepted[0].carpetSqft, 720);
  assert.equal(result.headerProfile, 'india_register');
  assert.equal(result.columnMapping.building, 'wing');
});

test('flat mapping profile blocks unknown columns and ambiguous aliases instead of dropping data', () => {
  const unknown = previewFlatImport(`building,flat_no,owner_name\nA,101,Someone`, [], { profileId: 'india_register' });
  assert.equal(unknown.ready, false);
  assert.ok(unknown.errors.some((issue) => issue.code === 'UNMAPPED_HEADER'));
  const ambiguous = previewFlatImport(`building,wing,flat_no\nA,A,101`, [], { profileId: 'india_register' });
  assert.equal(ambiguous.ready, false);
  assert.ok(ambiguous.errors.some((issue) => issue.code === 'AMBIGUOUS_MAPPING'));
});

test('flat mapping profile rejects unknown profile ids', () => {
  assert.throws(() => previewFlatImport('wing,number\\nA,101', [], { profileId: 'guess' }), /supported flat column-mapping profile/);
});


test('correction and warning CSV reports neutralize formulas after leading whitespace and control characters', () => {
  const payloads = [' =1+1', '\t=1+1', '\r@SUM(1,1)', '\n+1+1'];
  const correction = buildCorrectionReport(payloads.map((message, index) => ({
    row: index + 1, code: 'UNTRUSTED', message,
  })));
  const warning = buildWarningReport(payloads.map((message, index) => ({
    row: index + 1, code: 'UNTRUSTED', message,
  })));
  for (const payload of payloads) {
    assert.ok(correction.includes("'" + payload), 'correction report must prefix ' + JSON.stringify(payload));
    assert.ok(warning.includes("'" + payload), 'warning report must prefix ' + JSON.stringify(payload));
  }
});
