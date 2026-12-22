import { many, one } from './db.js';
import { card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Cash timing view based on the recorded receipt date, not bill period or bank posting date.
 * Deposits are reported separately from maintenance receipts. This page is read-only.
 */
export function cashReceiptSnapshot(db) {
  const totals = one(db,`
    SELECT
      COALESCE(SUM(CASE WHEN purpose='MAINTENANCE' THEN amount_paise ELSE 0 END),0) AS maintenance_paise,
      COALESCE(SUM(CASE WHEN purpose='DEPOSIT' THEN amount_paise ELSE 0 END),0) AS deposit_paise,
      COALESCE(SUM(CASE WHEN purpose='OTHER' THEN amount_paise ELSE 0 END),0) AS other_paise,
      COALESCE(SUM(CASE WHEN purpose='MAINTENANCE' THEN 1 ELSE 0 END),0) AS maintenance_count,
      COALESCE(SUM(CASE WHEN purpose='DEPOSIT' THEN 1 ELSE 0 END),0) AS deposit_count,
      COALESCE(SUM(CASE WHEN purpose='MAINTENANCE' THEN unallocated_paise ELSE 0 END),0) AS maintenance_advance_paise
    FROM payments WHERE status='CLEARED'
  `);
  const monthly = many(db,`
    WITH periods AS (
      SELECT DISTINCT substr(received_on,1,7) AS period
        FROM payments WHERE status='CLEARED'
       ORDER BY period DESC LIMIT 18
    )
    SELECT substr(p.received_on,1,7) AS period,p.purpose,
           COUNT(*) AS receipt_count,COALESCE(SUM(p.amount_paise),0) AS received_paise,
           COALESCE(SUM(p.unallocated_paise),0) AS unallocated_paise,
           SUM(CASE WHEN EXISTS(SELECT 1 FROM bank_statement_lines l
             WHERE l.match_type='PAYMENT' AND l.match_id=p.id) THEN 1 ELSE 0 END) AS bank_linked_count,
           COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM bank_statement_lines l
             WHERE l.match_type='PAYMENT' AND l.match_id=p.id) THEN p.amount_paise ELSE 0 END),0) AS bank_linked_paise
      FROM payments p JOIN periods x ON x.period=substr(p.received_on,1,7)
     WHERE p.status='CLEARED'
     GROUP BY substr(p.received_on,1,7),p.purpose
     ORDER BY period DESC,p.purpose
  `);
  const bankCoverage = one(db,'SELECT COUNT(*) AS imported_lines FROM bank_statement_lines')?.imported_lines ?? 0;
  const receiptsWithoutBankLink = bankCoverage ? many(db,`
    SELECT p.receipt_no,p.flat_id,p.received_on,p.amount_paise,p.purpose,f.wing,f.number
      FROM payments p JOIN flats f ON f.id=p.flat_id
     WHERE p.status='CLEARED' AND p.purpose='MAINTENANCE'
       AND NOT EXISTS(SELECT 1 FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id)
     ORDER BY p.received_on DESC,p.id DESC LIMIT 100
  `) : [];
  return { totals, monthly, bankCoverage, receiptsWithoutBankLink };
}

function page(r) {
  requireUser(r,'admin.view');
  const s=cashReceiptSnapshot(r.c.db);
  const maintenanceMonths=s.monthly.filter(x=>x.purpose==='MAINTENANCE');
  const depositMonths=s.monthly.filter(x=>x.purpose==='DEPOSIT');
  const linkedCount=maintenanceMonths.reduce((n,x)=>n+x.bank_linked_count,0);
  const receiptCount=maintenanceMonths.reduce((n,x)=>n+x.receipt_count,0);
  render(r,{title:'Cash receipt timing intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">FINANCIAL INTELLIGENCE · ACTUAL CASH RECEIPT TIMING</p>
      <h1>Cash receipt timing intelligence</h1>
      <p class="muted">See when maintenance money was recorded as received, separate from the month in which a bill was raised. Deposits are kept separate. No future cash is forecast and no ledger entries are changed.</p>
      <p><a class="button" href="/admin/collection-performance">Billing-period realisation</a> <a href="/admin/receipt-control">Receipt allocation control →</a></p>
    </header>
    <section class="grid-cards">
      ${card('Maintenance receipts recorded',inr(s.totals.maintenance_paise),s.totals.maintenance_count+' cleared receipts')}
      ${card('Deposit receipts (separate)',inr(s.totals.deposit_paise),s.totals.deposit_count+' cleared deposit receipts')}
      ${card('Maintenance advances held',inr(s.totals.maintenance_advance_paise),'Unallocated member credit; not cash outstanding')}
      ${card('Bank-linked receipts',linkedCount+' / '+receiptCount,s.bankCoverage?'Among the latest 18 receipt months':'No statement lines imported')}
    </section>
    <section class="panel">
      <h2>Monthly maintenance cash receipts</h2>
      <p class="muted">Latest 18 months with recorded receipts. Grouped by the payment record's received_on date. This is not the bank statement value date, settlement date or bill-period collection rate.</p>
      ${table([{label:'Receipt month'},{label:'Receipts',align:'right'},{label:'Cash recorded',align:'right'},{label:'Unallocated advance',align:'right'},{label:'Bank-linked receipts',align:'right'},{label:'Bank-linked amount',align:'right'}],
        maintenanceMonths.map(x=>[x.period,String(x.receipt_count),inr(x.received_paise),inr(x.unallocated_paise),String(x.bank_linked_count),inr(x.bank_linked_paise)]),
        {empty:'No cleared maintenance receipts are recorded.'})}
    </section>
    <section class="panel">
      <h2>Deposit cash receipts · shown separately</h2>
      <p class="muted">Deposits are liabilities/held funds and are not maintenance income or maintenance bill payments.</p>
      ${table([{label:'Receipt month'},{label:'Deposit receipts',align:'right'},{label:'Amount received',align:'right'}],
        depositMonths.map(x=>[x.period,String(x.receipt_count),inr(x.received_paise)]),
        {empty:'No cleared deposit receipts are recorded.'})}
    </section>
    ${s.bankCoverage?html`
      <section class="panel">
        <h2>Maintenance receipts without a linked imported bank line</h2>
        <p class="muted">This is an evidence-link gap only. Imported statements may be partial, so it does not mean that cash is missing or that a receipt is invalid.</p>
        ${table([{label:'Receipt'},{label:'Flat'},{label:'Recorded date'},{label:'Amount',align:'right'},{label:'Statement'}],
          s.receiptsWithoutBankLink.map(x=>[x.receipt_no,x.wing+'-'+x.number,fmtDate(x.received_on),inr(x.amount_paise),html`<a href="/admin/member-ledger/flat/${x.flat_id}">Open Financial 360°</a>`]),
          {empty:'All listed maintenance receipts have a link to an imported bank statement line.'})}
      </section>
    `:''}
    <section class="notice">
      <h2>What this view does not claim</h2>
      <ul>
        <li>Receipt date is the date entered in the society ledger, not independently verified bank settlement timing.</li>
        <li>Bank-linked means an officer linked a statement line; exact amount alone is not sufficient evidence.</li>
        <li>Statement coverage may be incomplete. A missing link is not proof of missing money.</li>
        <li>Historical opening balances and future forecasts are excluded.</li>
        <li>Use billing-period realisation for bill trends and bank reconciliation for statement-to-ledger checks; do not combine these measures into one ratio.</li>
      </ul>
      <p class="muted">Read-only operational insight, not a certified cash-flow statement, bank reconciliation certificate, statutory audit or forecast.</p>
    </section>
  `});
}

export function cashReceiptRoutes(router) {
  router.get('/admin/cash-receipt-intelligence',page);
}
