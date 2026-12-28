/**
 * Canonical, read-only catalogue for ClearBlock MIS/report contracts.
 *
 * This module describes report intent and source candidates only. It deliberately contains
 * no SQL, financial formulas, permissions enforcement, or claims that a report is reconciled.
 * Runtime report handlers must independently enforce authorization and metric prerequisites.
 */
const freezeDeep = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
};

const definitions = [
  ['MIS-01','Executive society health','EXECUTIVE','P1',['CHAIRMAN','COMMITTEE','ADMIN'],['src/society-brain.js','src/intelligence.js','src/financial-close.js','src/service-experience.js','src/facilities-reliability.js'],['financial_close_periods','member_requests','work_orders','audit_observations'],'/admin/committee-briefing','SOCIAL_AND_FINANCIAL_SUMMARY','Cross-domain metrics must share one period and expose source freshness and unresolved exceptions.'],
  ['MIS-02','Demand and billing','FINANCE','P1',['TREASURER','ADMIN','AUDITOR'],['src/pages/admin-money.js','src/billing.js'],['bills','flats'],'/admin/billing','FINANCIAL','Use issued bill records and versioned approved rates; include voids and adjustments explicitly.'],
  ['MIS-03','Collection performance','FINANCE','P1',['TREASURER','ADMIN','AUDITOR'],['src/pages/admin.js','src/pages/admin-money.js','src/payments.js'],['bills','payments','allocations'],'/admin/collection-performance','FINANCIAL','Separate cleared receipts, advances, reversals and bill allocations; define denominator and cutoff.'],
  ['MIS-04','Arrears and recovery','FINANCE','P1',['TREASURER','ADMIN','AUDITOR'],['src/member-ledger.js','src/member-ledger-statements.js'],['bills','payments','allocations','flats'],'/admin/member-ledger','PERSONAL_FINANCIAL','As-of ageing must use authorized member scope and explicit follow-up evidence.'],
  ['MIS-05','Member ledger and statement','FINANCE','P0',['TREASURER','ADMIN','AUDITOR','MEMBER_OWN_SCOPE'],['src/member-ledger-statements.js','src/member-ledger.js','src/opening-balance-control.js'],['opening_balance_records','bills','payments','allocations','deposits'],'/admin/member-ledger','PERSONAL_FINANCIAL','Missing or duplicate opening categories are unknown/exception states, never silently zero.'],
  ['MIS-06','Bank reconciliation','FINANCE','P0',['TREASURER','ADMIN','AUDITOR'],['src/bank-reconciliation.js','src/financial-close.js'],['bank_statement_periods','bank_statement_lines','bank_statement_batches','payments','vouchers'],'/admin/bank-reconciliation','FINANCIAL','Preserve source file provenance, account/date/reference corroboration, corrections and independent review.'],
  ['MIS-07','Income and expenditure','FINANCE','P0',['TREASURER','ADMIN','AUDITOR','COMMITTEE'],['src/pages/admin-money.js','src/financial-close.js','src/accounting-core.js'],['vouchers','expense_categories','expense_budgets','vendor_invoices'],'/admin/finance','FINANCIAL_POLICY_GATED','Do not publish formal financial statements until ledger basis, account mapping and period rules are approved.'],
  ['MIS-08','Cash, bank and fund position','FINANCE','P0',['TREASURER','ADMIN','AUDITOR','COMMITTEE'],['src/bank-reconciliation.js','src/financial-close.js','src/finance-assurance.js'],['bank_statement_periods','bank_statement_lines','payments','vouchers','deposits'],'/admin/finance','FINANCIAL_POLICY_GATED','Only reconciled accounts and approved fund classifications may contribute to definitive totals.'],
  ['MIS-09','Deposits and liabilities','FINANCE','P0',['TREASURER','ADMIN','AUDITOR'],['src/approvals.js','src/pages/admin-money.js','src/member-ledger-statements.js'],['deposits','approvals','opening_balance_records'],'/admin/deposits','FINANCIAL_POLICY_GATED','Deposit, advance, credit and liability classification requires approved policy and evidence.'],
  ['MIS-10','Vendor and procurement','PROCUREMENT','P1',['COMMITTEE','ADMIN','AUDITOR','MAINTENANCE'],['src/procurement.js','src/procurement-assurance.js','src/po-fulfilment.js','src/vendor-intelligence.js'],['procurement_requests','procurement_quotes','procurement_declarations','purchase_orders','vendors','vendor_invoices'],'/admin/procurement','PROCUREMENT','Connect request, quote comparison, conflict declaration, approval, PO, delivery and invoice.'],
  ['MIS-11','Work-order operations','OPERATIONS','P1',['COMMITTEE','ADMIN','MAINTENANCE','AUDITOR'],['src/pages/admin-operations.js','src/service-experience.js','src/facilities-reliability.js'],['work_orders','member_requests','asset_service_events','audit_log'],'/admin/work-orders','OPERATIONAL','Show ownership, ageing, stages, completion evidence and independent review separately.'],
  ['MIS-12','Asset lifecycle','OPERATIONS','P1',['COMMITTEE','ADMIN','MAINTENANCE','AUDITOR'],['src/asset-lifecycle.js','src/asset-cost-reliability.js'],['assets','asset_service_events','service_contracts'],'/admin/assets','OPERATIONAL','Asset condition and lifecycle costs require complete source history and consistent asset identity.'],
  ['MIS-13','Preventive maintenance','OPERATIONS','P2',['COMMITTEE','ADMIN','MAINTENANCE'],['src/asset-lifecycle.js','src/facilities-reliability.js','src/contracts.js'],['assets','service_contracts','contract_obligations','contract_service_visits','work_orders'],'/admin/facilities-reliability','OPERATIONAL','Verify scheduled maintenance model, due generation, missed work and repeat-failure definitions.'],
  ['MIS-14','Resident requests and grievances','SERVICE','P1',['COMMITTEE','ADMIN','MAINTENANCE','MEMBER_OWN_SCOPE'],['src/service-experience.js','src/pages/member.js','src/service-experience.js'],['member_requests','member_request_feedback','work_orders','audit_log'],'/admin/service-experience','PERSONAL_SERVICE','Keep member-visible progress separate from internal notes and staff-only evidence.'],
  ['MIS-15','Staff and service workload','SERVICE','P2',['COMMITTEE','ADMIN'],['src/committee-accountability.js','src/service-experience.js','src/pages/admin-operations.js'],['member_requests','work_orders','committee_actions','committee_action_events'],'/admin/committee-accountability','WORKFORCE','Normalize workload and context; do not create punitive rankings from raw counts.'],
  ['MIS-16','Compliance calendar','GOVERNANCE','P1',['COMMITTEE','ADMIN','AUDITOR'],['src/compliance.js','src/statutory-library.js'],['compliance_items','documents'],'/admin/compliance','COMPLIANCE','Applicability and statutory interpretation require qualified review; track source/version and filing evidence.'],
  ['MIS-17','Governance and decisions','GOVERNANCE','P1',['COMMITTEE','ADMIN','AUDITOR'],['src/governance.js','src/meeting-decision-readiness.js','src/committee-accountability.js'],['committee_meetings','meeting_resolutions','committee_actions','committee_action_events','committee_action_changes'],'/admin/committee-briefing','GOVERNANCE','Link agenda, meeting evidence, resolution authority, action owner, due date and delivery proof.'],
  ['MIS-18','Audit and assurance','ASSURANCE','P1',['AUDITOR','COMMITTEE','ADMIN'],['src/audit.js','src/assurance.js','src/finance-assurance.js','src/outcome-assurance.js'],['audit_log','audit_observations'],'/admin/audit-evidence','AUDIT','A valid hash chain is not proof of source truth, completeness or independent audit.'],
  ['MIS-19','Document custody','GOVERNANCE','P1',['ADMIN','AUDITOR','MEMBER_OWN_SCOPE'],['src/documents.js','src/pages/admin-docs.js','src/pages/member.js'],['documents','document_versions'],'/admin/documents','PERSONAL_DOCUMENT','Enforce owner/scope, version, integrity metadata, retention and relationship-change privacy tests.'],
  ['MIS-20','Annual society report','EXECUTIVE','P0',['COMMITTEE','TREASURER','ADMIN','AUDITOR'],['src/financial-close.js','src/member-ledger-statements.js','src/bank-reconciliation.js','src/asset-lifecycle.js','src/compliance.js'],['financial_close_periods','vouchers','payments','bills','deposits','assets','audit_observations'],'/admin/financial-close','FINANCIAL_POLICY_GATED','Publish only statements supported by complete period data, approved accounting policy and review status.'],
  ['MIS-21','Water and utility cost','OPERATIONS','P1',['TREASURER','ADMIN','MAINTENANCE','AUDITOR'],['src/utility-register.js','src/utility-reconciliation.js','src/utility-cost-intelligence.js','src/utility-invoice-assurance.js'],['utility_register','utility_readings','utility_invoices','vouchers'],'/admin/utility-cost-intelligence','OPERATIONAL_FINANCIAL','Normalize units and reconcile month-wise source invoices, deliveries/readings and vouchers.'],
  ['MIS-22','Budget and forecast','FINANCE','P2',['COMMITTEE','TREASURER','ADMIN','AUDITOR'],['src/pages/admin-money.js','src/decision-scenario-studio.js','src/financial-close.js'],['expense_budgets','expense_categories','vouchers','purchase_orders'],'/admin/finance/budget','FINANCIAL_POLICY_GATED','Separate approved budget, commitments, actuals and scenario assumptions.'],
  ['MIS-23','Resident experience','SERVICE','P2',['COMMITTEE','ADMIN'],['src/service-experience.js','src/pages/member.js'],['member_request_feedback','member_requests'],'/admin/service-experience','AGGREGATED_PERSONAL','Aggregate only where cohort size and privacy rules protect individual residents.'],
  ['MIS-24','Data quality and migration','DATA_TRUST','P1',['ADMIN','AUDITOR','COMMITTEE'],['src/data-trust.js','src/migration.js','src/opening-balance-control.js'],['opening_balance_records','documents','flats','users'],'/admin/data-trust','SENSITIVE_DATA','Expose rejected, duplicate, missing and unresolved mappings; retain source-to-correction lineage.'],
];

const reports = definitions.map(([id,title,domain,priority,audiences,sourceModules,sourceRegisters,drillThrough,classification,controlNote]) => ({
  id, title, domain, priority, audiences, sourceModules, sourceRegisters, drillThrough,
  classification,
  lifecycle: 'CATALOGUED_NOT_IMPLEMENTED',
  metricContract: Object.freeze({
    formula: null,
    unit: null,
    periodBasis: 'REQUIRES_REPORT_SPECIFICATION',
    freshness: 'REQUIRES_RUNTIME_SOURCE_CHECK',
    completenessGate: 'REQUIRES_VALIDATION',
    reconciliationGate: 'REQUIRES_VALIDATION',
    definitionVersion: 1,
  }),
  controlNote,
}));

export const REPORT_CATALOGUE_VERSION = 1;
export const REPORT_DEFINITIONS = freezeDeep(reports);

const byId = new Map(REPORT_DEFINITIONS.map((report) => [report.id, report]));

/** Returns the immutable definition, or null when the ID is not in the catalogue. */
export function getReportDefinition(id) {
  return typeof id === 'string' ? byId.get(id) ?? null : null;
}

/** Returns an immutable copy of the catalogue, optionally filtered by domain or priority. */
export function listReportDefinitions({ domain, priority } = {}) {
  return REPORT_DEFINITIONS.filter((report) =>
    (!domain || report.domain === domain) && (!priority || report.priority === priority));
}

/** Summarizes catalogue metadata only; it does not imply report readiness or data quality. */
export function reportCatalogueSummary() {
  const byPriority = Object.fromEntries(['P0', 'P1', 'P2'].map((priority) => [
    priority, REPORT_DEFINITIONS.filter((report) => report.priority === priority).length,
  ]));
  return Object.freeze({
    version: REPORT_CATALOGUE_VERSION,
    total: REPORT_DEFINITIONS.length,
    byPriority: Object.freeze(byPriority),
    lifecycle: 'CATALOGUE_ONLY_NO_REPORTS_CERTIFIED',
  });
}
