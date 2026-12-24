import { createHash } from 'node:crypto';
import { csvCell } from './pages/common.js';

export const FLAT_IMPORT_HEADERS = Object.freeze(['wing', 'number', 'floor', 'carpet_sqft', 'occupancy']);
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
const OCCUPANCIES = new Set(['OWNER_OCCUPIED', 'RENTED', 'VACANT']);
export const FLAT_HEADER_PROFILES = Object.freeze({
  canonical: Object.freeze({ label: 'ClearBlock template (canonical headings)', aliases: Object.freeze({}) }),
  india_register: Object.freeze({ label: 'Common Indian society register headings', aliases: Object.freeze({
    building: 'wing', block: 'wing', wing_name: 'wing', flat_no: 'number', flat_number: 'number',
    unit_no: 'number', unit_number: 'number', floor_no: 'floor', floor_number: 'floor',
    carpet_area: 'carpet_sqft', carpet_area_sqft: 'carpet_sqft', area_sqft: 'carpet_sqft',
    occupancy_status: 'occupancy', occupancy_type: 'occupancy'
  }) })
});

export function resolveFlatHeaderMapping(headers, profileId = 'canonical') {
  const profile = FLAT_HEADER_PROFILES[profileId];
  if (!profile) throw new ImportValidationError('Choose a supported flat column-mapping profile.', 'UNKNOWN_MAPPING_PROFILE');
  const mapping = {};
  const errors = [];
  const targets = new Map();
  for (const raw of headers) {
    const source = String(raw).trim().toLowerCase();
    const target = Object.hasOwn(profile.aliases, source) ? profile.aliases[source] : source;
    if (!FLAT_IMPORT_HEADERS.includes(target)) {
      errors.push({ row: 1, code: profileId === 'canonical' ? 'UNKNOWN_HEADER' : 'UNMAPPED_HEADER', message: 'Column "' + source + '" has no mapping in the selected profile.' });
      continue;
    }
    if (targets.has(target)) {
      errors.push({ row: 1, code: 'AMBIGUOUS_MAPPING', message: 'Both "' + targets.get(target) + '" and "' + source + '" map to "' + target + '". Keep only one source column.' });
      continue;
    }
    targets.set(target, source);
    mapping[source] = target;
  }
  const missing = ['wing', 'number'].filter((target) => !targets.has(target));
  if (missing.length) errors.push({ row: 1, code: 'MISSING_REQUIRED_HEADER', message: 'Missing required mapped columns: ' + missing.join(', ') });
  return Object.freeze({
    profileId,
    profileLabel: profile.label,
    mapping: Object.freeze(mapping),
    errors: Object.freeze(errors),
    mappedHeaders: Object.freeze(Object.values(mapping))
  });
}


export class ImportValidationError extends Error {
  constructor(message, code = 'INVALID_IMPORT') {
    super(message);
    this.name = 'ImportValidationError';
    this.code = code;
  }
}

/** Strict RFC-4180-style CSV reader with explicit resource limits. */
export function parseImportCsv(input, options = {}) {
  const maxBytes = options.maxBytes ?? MAX_IMPORT_BYTES;
  const maxRows = options.maxRows ?? MAX_IMPORT_ROWS;
  if (Buffer.byteLength(String(input ?? ''), 'utf8') > maxBytes) {
    throw new ImportValidationError(`The CSV exceeds the configured ${maxBytes} byte import limit.`, 'FILE_TOO_LARGE');
  }
  const source = String(input ?? '').replace(/^\uFEFF/, '');
  if (source.includes('\u0000')) throw new ImportValidationError('The file contains a NUL character; save it again as UTF-8 CSV.', 'INVALID_ENCODING');
  const rows = [];
  let row = [], cell = '', quoted = false, afterQuote = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') { quoted = false; afterQuote = true; }
      else cell += ch;
      continue;
    }
    if (afterQuote && ch !== ',' && ch !== '\r' && ch !== '\n' && ch !== ' ' && ch !== '\t') {
      throw new ImportValidationError('Unexpected characters after a closing quote.', 'MALFORMED_CSV');
    }
    if (ch === '"') {
      if (!cell.length && !afterQuote) quoted = true;
      else throw new ImportValidationError('A quote appears in the middle of an unquoted field.', 'MALFORMED_CSV');
    }
    else if (ch === ',' ) { row.push(cell); cell = ''; afterQuote = false; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); cell = ''; afterQuote = false;
      if (row.some((v) => v.trim() !== '')) {
        rows.push(row);
        if (rows.length > maxRows + 1) throw new ImportValidationError(`The CSV contains more than ${maxRows.toLocaleString('en-US')} data rows.`, 'TOO_MANY_ROWS');
      }
      row = [];
    } else if (!afterQuote) cell += ch;
  }
  if (quoted) throw new ImportValidationError('The CSV has an unclosed quoted field.', 'MALFORMED_CSV');
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  if (!rows.length) throw new ImportValidationError('The CSV is empty.', 'EMPTY_FILE');
  const headers = rows.shift().map((v) => v.trim().toLowerCase());
  if (headers.some((v) => !v)) throw new ImportValidationError('Every column needs a heading.', 'EMPTY_HEADER');
  if (new Set(headers).size !== headers.length) throw new ImportValidationError('The CSV contains duplicate column headings.', 'DUPLICATE_HEADER');
  if (rows.length > maxRows) throw new ImportValidationError('The CSV contains more than ' + maxRows.toLocaleString('en-US') + ' data rows.', 'TOO_MANY_ROWS');
  const width = headers.length;
  const records = [];
  const rowErrors = [];
  rows.forEach((values, index) => {
    const sourceRow = index + 2;
    if (values.length !== width) {
      rowErrors.push({ row: sourceRow, code: 'COLUMN_COUNT', message: 'Column count does not match the header.' });
      return;
    }
    records.push({ sourceRow, values: Object.fromEntries(headers.map((h, i) => [h, values[i].trim()])) });
  });
  return Object.freeze({ headers: Object.freeze(headers), records: Object.freeze(records), rowErrors: Object.freeze(rowErrors) });
}

function validFloor(value) {
  if (value === '') return null;
  if (!/^-?\d{1,3}$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= -2 && n <= 200 ? n : undefined;
}

function validArea(value) {
  if (value === '') return null;
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 100000 ? n : undefined;
}

/**
 * Produces a non-mutating flat-register preview. Existing units and duplicate
 * rows are reported as conflicts; nothing is silently overwritten or skipped.
 */
export function previewFlatImport(csvText, existingFlats = [], options = {}) {
  const parsed = parseImportCsv(csvText);
  const headerMapping = resolveFlatHeaderMapping(parsed.headers, options.profileId || 'canonical');
  const headerErrors = [...headerMapping.errors];
  const mappedRecords = parsed.records.map((record) => ({
    sourceRow: record.sourceRow,
    values: Object.fromEntries(Object.entries(headerMapping.mapping).map(([source, target]) => [target, record.values[source]])),
  }));
  const known = new Set(existingFlats.map((f) => String(f.wing).trim().toLocaleUpperCase('en') + '|' + String(f.number).trim().toLocaleUpperCase('en')));
  const seen = new Set();
  const accepted = [];
  const errors = [...parsed.rowErrors, ...headerErrors];
  const warnings = [];
  for (const record of mappedRecords) {
    const v = record.values;
    const wing = String(v.wing ?? '').trim().toLocaleUpperCase('en');
    const number = String(v.number ?? '').trim().toLocaleUpperCase('en');
    if (!wing || !number) {
      errors.push({ row: record.sourceRow, code: 'REQUIRED_VALUE', message: 'Wing and flat number are required.' });
      continue;
    }
    if (!/^[A-Z0-9][A-Z0-9 ._-]{0,19}$/.test(wing) || !/^[A-Z0-9][A-Z0-9 ._-]{0,19}$/.test(number)) {
      errors.push({ row: record.sourceRow, code: 'INVALID_UNIT_KEY', message: 'Wing and flat number may contain letters, numbers, spaces, dot, underscore or hyphen only (20 characters max).' });
      continue;
    }
    const key = wing + '|' + number;
    if (seen.has(key)) {
      errors.push({ row: record.sourceRow, code: 'DUPLICATE_IN_FILE', message: `Flat ${wing}-${number} appears more than once in this file.` });
      continue;
    }
    seen.add(key);
    if (known.has(key)) {
      errors.push({ row: record.sourceRow, code: 'ALREADY_EXISTS', message: `Flat ${wing}-${number} already exists. Existing records are never overwritten.` });
      continue;
    }
    const floor = validFloor(v.floor ?? '');
    const area = validArea(v.carpet_sqft ?? '');
    const occupancy = String(v.occupancy ?? '').trim().toUpperCase() || 'OWNER_OCCUPIED';
    if (floor === undefined) errors.push({ row: record.sourceRow, code: 'INVALID_FLOOR', message: 'Floor must be a whole number from -2 to 200.' });
    if (area === undefined) errors.push({ row: record.sourceRow, code: 'INVALID_AREA', message: 'Carpet area must be greater than 0 and no more than 100,000 sq ft (up to 2 decimals).' });
    if (!OCCUPANCIES.has(occupancy)) errors.push({ row: record.sourceRow, code: 'INVALID_OCCUPANCY', message: 'Occupancy must be OWNER_OCCUPIED, RENTED or VACANT.' });
    if (floor === undefined || area === undefined || !OCCUPANCIES.has(occupancy)) continue;
    if (area === null) warnings.push({ row: record.sourceRow, code: 'AREA_MISSING', message: 'Carpet area is blank; billing cannot proceed for this flat until the area is verified.' });
    accepted.push(Object.freeze({ sourceRow: record.sourceRow, wing, number, floor, carpetSqft: area, occupancy }));
  }
  const fatalHeader = headerErrors.length > 0;
  const ready = !fatalHeader && errors.length === 0 && accepted.length > 0;
  const fingerprint = createHash('sha256').update(String(csvText), 'utf8').digest('hex');
  return Object.freeze({
    entity: 'FLATS',
    headerProfile: headerMapping.profileId,
    headerProfileLabel: headerMapping.profileLabel,
    columnMapping: headerMapping.mapping,
    fingerprint,
    totalRows: parsed.records.length + parsed.rowErrors.length,
    acceptedRows: accepted.length,
    errorCount: errors.length,
    warningCount: warnings.length,
    ready,
    accepted: Object.freeze(accepted),
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
    existingCount: existingFlats.length,
    policy: 'PREVIEW_ONLY_NO_DATABASE_WRITES',
  });
}

/** Blocks flat creation when the required billable carpet area is absent or invalid. */
export function flatImportApplyBlockers(items) {
  return items.flatMap((item, index) => {
    const area = item.carpet_sqft ?? item.carpetSqft;
    if (area === null || area === undefined || area === '' || !Number.isFinite(Number(area)) || Number(area) <= 0) {
      return [{ row: item._row ?? item.sourceRow ?? index + 2, code: 'AREA_REQUIRED', message: 'A verified carpet area is required before a flat can be created for billing.' }];
    }
    return [];
  });
}


/** Build a spreadsheet-safe, downloadable correction report without mutating source data. */
export function buildCorrectionReport(issues) {
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const headers = ['source_row', 'issue_code', 'issue', 'next_step'];
  const rows = (Array.isArray(issues) ? issues : []).map((issue) => [
    issue.row ?? '', issue.code ?? 'VALIDATION', issue.message ?? 'Review this row',
    'Correct the source CSV using the supplied template, then upload a fresh dry run.',
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}


/**
 * Creates an auditable row-accounting summary for a staged migration preview.
 * Warning rows may overlap accepted rows; the other four counts partition source rows.
 */
export function buildMigrationReconciliation({ sourceRows, acceptedRows, duplicateRows, rejectedRows, warningRows = 0 }) {
  const counts = { sourceRows, acceptedRows, duplicateRows, rejectedRows, warningRows };
  for (const [key, value] of Object.entries(counts)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new ImportValidationError('Reconciliation counts must be non-negative whole numbers.', 'INVALID_RECONCILIATION');
    }
  }
  const accountedRows = acceptedRows + duplicateRows + rejectedRows;
  if (accountedRows !== sourceRows) {
    throw new ImportValidationError('Every source row must be accounted for exactly once before reconciliation can be marked complete.', 'INCOMPLETE_RECONCILIATION');
  }
  if (warningRows > sourceRows) {
    throw new ImportValidationError('Warning row count cannot exceed source row count.', 'INVALID_RECONCILIATION');
  }
  return Object.freeze({
    status: 'RECONCILED',
    sourceRows,
    acceptedRows,
    duplicateRows,
    warningRows,
    rejectedRows,
    accountedRows,
    policy: 'ROW_COUNTS_ONLY_NO_SOURCE_RECORDS_CHANGED',
  });
}


/** Build a spreadsheet-safe warning report for non-blocking preview issues. */
export function buildWarningReport(warnings) {
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const headers = ['source_row', 'warning_code', 'warning', 'recommended_action'];
  const rows = (Array.isArray(warnings) ? warnings : []).map((warning) => [
    warning.row ?? '', warning.code ?? 'REVIEW', warning.message ?? 'Review this value',
    'Verify the source record, update the CSV if needed, and run a fresh dry-run before applying.',
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
