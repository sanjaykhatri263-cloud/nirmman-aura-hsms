import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import {
  getReportDefinition,
  listReportDefinitions,
  REPORT_CATALOGUE_VERSION,
  REPORT_DEFINITIONS,
  reportCatalogueSummary,
} from '../src/report-registry.js';

test('the canonical MIS catalogue has 24 unique, stable report identifiers', () => {
  assert.equal(REPORT_CATALOGUE_VERSION, 1);
  assert.equal(REPORT_DEFINITIONS.length, 24);
  assert.equal(new Set(REPORT_DEFINITIONS.map((report) => report.id)).size, 24);
  assert.deepEqual(REPORT_DEFINITIONS.map((report) => report.id), Array.from(
    { length: 24 }, (_, index) => 'MIS-' + String(index + 1).padStart(2, '0'),
  ));
});

test('every report has a complete metadata contract and is explicitly not certified', () => {
  for (const report of REPORT_DEFINITIONS) {
    assert.ok(report.title.length > 0);
    assert.ok(report.domain.length > 0);
    assert.ok(['P0', 'P1', 'P2'].includes(report.priority));
    assert.ok(report.audiences.length > 0);
    assert.ok(report.sourceModules.length > 0);
    assert.ok(report.sourceRegisters.length > 0);
    assert.equal(report.drillThrough.startsWith('/'), true);
    assert.equal(report.lifecycle, 'CATALOGUED_NOT_IMPLEMENTED');
    assert.equal(report.metricContract.formula, null);
    assert.equal(report.metricContract.completenessGate, 'REQUIRES_VALIDATION');
    assert.equal(report.metricContract.reconciliationGate, 'REQUIRES_VALIDATION');
  }
});

test('every declared source module exists in this repository revision', () => {
  for (const report of REPORT_DEFINITIONS) {
    for (const modulePath of report.sourceModules) {
      assert.equal(existsSync(new URL('../' + modulePath, import.meta.url)), true, modulePath);
    }
  }
});

test('lookup and filters return only canonical immutable definitions', () => {
  const report = getReportDefinition('MIS-06');
  assert.equal(report.title, 'Bank reconciliation');
  assert.equal(getReportDefinition('MIS-99'), null);
  assert.equal(getReportDefinition(null), null);
  assert.equal(listReportDefinitions({ priority: 'P0' }).length, 6);
  assert.ok(listReportDefinitions({ domain: 'FINANCE' }).every((item) => item.domain === 'FINANCE'));
  assert.equal(Object.isFrozen(REPORT_DEFINITIONS), true);
  assert.equal(Object.isFrozen(report), true);
  assert.equal(Object.isFrozen(report.sourceModules), true);
  assert.throws(() => { report.title = 'Changed'; }, TypeError);
});

test('catalogue summary describes metadata only, not operational readiness', () => {
  const summary = reportCatalogueSummary();
  assert.deepEqual(summary, {
    version: 1,
    total: 24,
    byPriority: { P0: 6, P1: 14, P2: 4 },
    lifecycle: 'CATALOGUE_ONLY_NO_REPORTS_CERTIFIED',
  });
  assert.equal(Object.isFrozen(summary.byPriority), true);
});
