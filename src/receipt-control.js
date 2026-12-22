import { many, one } from './db.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Read-only control totals for receipt allocation and bank evidence.
 * Unallocated maintenance receipts may be valid member advances; they are not automatically errors.
 * The report never changes payments, allocations, bills or bank statement lines.
 */
export function receiptControlSnapshot(db) {
  const summary = one(db, `
    SELECT COUNT(*) AS receipt_count,
           COALESCE(SUM(amount_paise),0) AS receipt_amount_paise,
           COALESCE(SUM((SELECT COALESCE(SUM(a.amount_paise),0) FROM allocations a WHERE a.payment_id=p.id)),0) AS allocated_paise,
           COALESCE(SUM(unallocated_paise),0) AS unallocated_paise,
           COALESCE(SUM(CASE WHEN unallocated_paise>0 THEN 1 ELSE 0 END),0) AS unallocated_count,
           COALESCE(SUM(CASE WHEN unallocated_paise>0 AND EXISTS(SELECT 1 FROM allocations a WHERE a.payment_id=p.id) THEN 1 ELSE 0 END),0) AS partial_count,
           COALESCE(SUM(CASE WHEN unallocated_paise>0 AND NOT EXISTS(SELECT 1 FROM allocations a WHERE a.payment_id=p.id) THEN 1 ELSE 0 END),0) AS untouched_count
      FROM payments p WHERE purpose='MAINTENANCE' AND status='CLEARED'
  `);
  const receipts = many(db, `
    SELECT p.id,p.receipt_no,p.flat_id,p.amount_paise,p.unallocated_paise,p.received_on,
           p.purpose,p.status,f.wing,f.number,
           COALESCE((SELECT SUM(a.amount_paise) FROM allocations a WHERE a.payment_id=p.id),0) AS allocated_paise,
           (SELECT COUNT(*) FROM allocations a WHERE a.payment_id=p.id) AS allocation_count,
           EXISTS(SELECT 1 FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id) AS bank_linked
      FROM payments p JOIN flats f ON f.id=p.flat_id
     WHERE p.purpose='MAINTENANCE'
     ORDER BY p.received_on DESC,p.id DESC
     LIMIT 2000
  `);
  const cleared = receipts.filter(x=>x.status==='CLEARED');
  const unallocated = cleared.filter(x=>x.unallocated_paise>0);
  const partial = unallocated.filter(x=>x.allocated_paise>0);
  const untouched = unallocated.filter(x=>x.allocated_paise===0);
  const receiptMismatches = receipts.filter(x=>
    (x.status==='CLEARED' && x.amount_paise!==x.allocated_paise+x.unallocated_paise) ||
    (x.status==='BOUNCED' && (x.allocated_paise!==0 || x.unallocated_paise!==0))
  );
  const billMismatches = many(db,`
    SELECT b.id,b.bill_no,b.flat_id,b.period,b.total_paise,b.paid_paise,f.wing,f.number,
           COALESCE((SELECT SUM(a.amount_paise) FROM allocations a WHERE a.bill_id=b.id),0) AS allocated_paise
      FROM bills b JOIN flats f ON f.id=b.flat_id
     WHERE b.status!='VOID'
       AND b.paid_paise != COALESCE((SELECT SUM(a.amount_paise) FROM allocations a WHERE a.bill_id=b.id),0)
     ORDER BY b.period DESC,f.wing,f.number LIMIT 500
  `);
  const crossFlat = many(db,`
    SELECT a.id,a.amount_paise,p.receipt_no,p.flat_id AS payment_flat_id,b.flat_id AS bill_flat_id,
           pf.wing AS payment_wing,pf.number AS payment_number,bf.wing AS bill_wing,bf.number AS bill_number
      FROM allocations a JOIN payments p ON p.id=a.payment_id JOIN bills b ON b.id=a.bill_id
      JOIN flats pf ON pf.id=p.flat_id JOIN flats bf ON bf.id=b.flat_id
     WHERE p.flat_id != b.flat_id ORDER BY a.id DESC LIMIT 200
  `);
  const unmatchedBankCredits = many(db,`
    SELECT l.id,l.transaction_on,l.description,l.reference,l.credit_paise,l.account_label,b.filename
      FROM bank_statement_lines l JOIN bank_statement_batches b ON b.id=l.batch_id
     WHERE l.credit_paise>0 AND l.match_type IS NULL
     ORDER BY l.transaction_on DESC,l.id DESC LIMIT 200
  `);
  const bankMatchedReversed = many(db,`
    SELECT l.id AS line_id,l.transaction_on,l.credit_paise,l.reference,p.id AS payment_id,p.receipt_no,p.status
      FROM bank_statement_lines l JOIN payments p ON l.match_type='PAYMENT' AND l.match_id=p.id
     WHERE p.status!='CLEARED' ORDER BY l.id DESC LIMIT 100
  `);
  const importedBankLines = one(db,'SELECT COUNT(*) AS n FROM bank_statement_lines')?.n ?? 0;
  const unmatchedReceipts = importedBankLines ? cleared.filter(x=>!x.bank_linked) : [];
  const sum = (rows,key)=>rows.reduce((n,x)=>n+(Number(x[key])||0),0);
  return {
    receipts: summary.receipt_count,
    receiptAmountPaise: summary.receipt_amount_paise,
    allocatedPaise: summary.allocated_paise,
    unallocatedPaise: summary.unallocated_paise,
    unallocatedCount: summary.unallocated_count,
    partialCount: summary.partial_count,
    untouchedCount: summary.untouched_count,
    partial,
    untouched,
    unallocated,
    receiptMismatches,
    billMismatches,
    crossFlat,
    unmatchedBankCredits,
    bankMatchedReversed,
    unmatchedReceipts,
    importedBankLines,
  };
}

function page(r) {
  requireUser(r,'admin.view');
  const sum=(rows,key)=>rows.reduce((n,x)=>n+(Number(x[key])||0),0);
  const s=receiptControlSnapshot(r.c.db);
  const exceptionCount=s.receiptMismatches.length+s.billMismatches.length+s.crossFlat.length+s.bankMatchedReversed.length;
  render(r,{title:'Receipt allocation control',body:html`
    <header class="page-heading">
      <p class="eyebrow">FINANCIAL CONTROL · RECEIPTS → ALLOCATIONS → BILLS → BANK</p>
      <h1>Receipt allocation & reconciliation control</h1>
      <p class="muted">One place to see how recorded maintenance receipts flow into bills, what remains as a member advance, and which bank statement credits still need officer review. This page is read-only.</p>
      <p><a class="button" href="/admin/member-ledger">Member Financial 360°</a> <a href="/admin/bank-reconciliation">Open bank reconciliation →</a></p>
    </header>
    <section class="grid-cards">
      ${card('Cleared maintenance receipts',String(s.receipts),inr(s.receiptAmountPaise)+' recorded')}
      ${card('Allocated to bills',inr(s.allocatedPaise),'Sum of recorded allocation rows')}
      ${card('Unallocated / advance',inr(s.unallocatedPaise),s.unallocatedCount+' receipts with balance',s.unallocatedPaise?'warn':'good')}
      ${card('Control exceptions',String(exceptionCount),'Arithmetic, bill or cross-flat checks',exceptionCount?'warn':'good')}
      ${card('Unmatched bank credits',String(s.unmatchedBankCredits.length),inr(sum(s.unmatchedBankCredits,'credit_paise'))+' awaiting a ledger link',s.unmatchedBankCredits.length?'warn':'good')}
    </section>
    <section class="notice">
      <h2>Start here · what needs attention?</h2>
      <ol>
        <li>Resolve control exceptions first. Open the source flat statement and verify the original receipt and bill.</li>
        <li>Review unallocated receipts. These can be valid advances where no bill was open; do not force an allocation.</li>
        <li>Match bank statement credits only after checking date, UTR/reference, account and supporting evidence.</li>
      </ol>
      <p class="muted">A receipt without a linked imported bank line is not proof that money is missing: the uploaded statement may cover only part of the period or account.</p>
    </section>
    <section class="panel">
      <h2>Unallocated maintenance receipts</h2>
      <p class="muted">The balance remains a member credit/advance until a valid bill is available. No automatic adjustment is made by this report.</p>
      ${table([{label:'Receipt'},{label:'Flat'},{label:'Received'},{label:'Amount',align:'right'},{label:'Allocated',align:'right'},{label:'Remaining advance',align:'right'},{label:'Bank evidence'},{label:'Statement'}],
        s.unallocated.slice(0,100).map(x=>[
          x.receipt_no,x.wing+'-'+x.number,fmtDate(x.received_on),inr(x.amount_paise),inr(x.allocated_paise),inr(x.unallocated_paise),
          x.bank_linked?badge('Linked','good'):badge('Not linked','warn'),
          html`<a href="/admin/member-ledger/flat/${x.flat_id}">Open 360°</a>`
        ]),{empty:'No cleared maintenance receipts have an unallocated balance.'})}
      <p class="muted">${s.partialCount} partially allocated receipt(s); ${s.untouchedCount} receipt(s) have not yet been allocated to a bill. The table shows the latest 100 outstanding receipts.</p>
    </section>
    <section class="panel">
      <h2>Receipt arithmetic exceptions</h2>
      <p class="muted">For a cleared maintenance receipt, amount should equal allocations plus unallocated balance. Bounced receipts should have no live allocation.</p>
      ${table([{label:'Receipt'},{label:'Flat'},{label:'Status'},{label:'Receipt amount',align:'right'},{label:'Allocated',align:'right'},{label:'Unallocated',align:'right'},{label:'Difference',align:'right'}],
        s.receiptMismatches.map(x=>[
          x.receipt_no,x.wing+'-'+x.number,x.status,inr(x.amount_paise),inr(x.allocated_paise),inr(x.unallocated_paise),
          inr(x.amount_paise-x.allocated_paise-x.unallocated_paise)
        ]),{empty:'No receipt arithmetic exceptions found.'})}
    </section>
    <section class="panel">
      <h2>Bill paid-total vs allocation check</h2>
      <p class="muted">The recorded bill paid amount is compared with the sum of its allocation rows. Historical opening balances are intentionally not included.</p>
      ${table([{label:'Bill'},{label:'Flat'},{label:'Period'},{label:'Paid on bill',align:'right'},{label:'Allocation sum',align:'right'},{label:'Difference',align:'right'},{label:'Statement'}],
        s.billMismatches.map(x=>[
          x.bill_no,x.wing+'-'+x.number,x.period,inr(x.paid_paise),inr(x.allocated_paise),inr(x.paid_paise-x.allocated_paise),
          html`<a href="/admin/member-ledger/flat/${x.flat_id}">Open 360°</a>`
        ]),{empty:'All non-void bills agree with their recorded allocation totals.'})}
    </section>
    <section class="panel">
      <h2>Cross-flat allocation integrity</h2>
      <p class="muted">A maintenance receipt must be allocated only to a bill belonging to the same flat.</p>
      ${table([{label:'Receipt'},{label:'Receipt flat'},{label:'Bill flat'},{label:'Amount',align:'right'}],
        s.crossFlat.map(x=>[x.receipt_no,x.payment_wing+'-'+x.payment_number,x.bill_wing+'-'+x.bill_number,inr(x.amount_paise)]),
        {empty:'No cross-flat allocations found.'})}
    </section>
    <section class="panel">
      <h2>Unmatched bank statement credits</h2>
      <p class="muted">These are imported bank credits without a manual match to a cleared receipt. Exact amount alone is not enough; verify transaction date, UTR/reference and account before matching.</p>
      ${table([{label:'Date'},{label:'Bank description / reference'},{label:'Account / file'},{label:'Credit',align:'right'}],
        s.unmatchedBankCredits.map(x=>[fmtDate(x.transaction_on),html`<strong>${x.description}</strong><br><span class="muted">${x.reference||'No reference'}</span>`,x.account_label+' / '+x.filename,inr(x.credit_paise)]),
        {empty:'No unmatched bank statement credits.'})}
      <p><a href="/admin/bank-reconciliation">Go to the manual bank matching workbench →</a></p>
    </section>
    ${s.bankMatchedReversed.length?html`
      <section class="notice">
        <h2>Review bank links to reversed receipts</h2>
        ${table([{label:'Bank date'},{label:'Receipt'},{label:'Status'},{label:'Credit',align:'right'}],
          s.bankMatchedReversed.map(x=>[fmtDate(x.transaction_on),x.receipt_no,x.status,inr(x.credit_paise)]),{empty:'None'})}
        <p>These links need an officer's review; this report does not remove or rewrite bank evidence.</p>
      </section>
    `:''}
    ${s.importedBankLines?html`
      <section class="panel">
        <h2>Receipts without a link to imported bank lines</h2>
        <p class="muted">This is an evidence-link gap only. Imported statements may be incomplete; do not infer that a receipt is missing from the bank.</p>
        ${table([{label:'Receipt'},{label:'Flat'},{label:'Received'},{label:'Amount',align:'right'},{label:'Statement'}],
          s.unmatchedReceipts.slice(0,100).map(x=>[x.receipt_no,x.wing+'-'+x.number,fmtDate(x.received_on),inr(x.amount_paise),html`<a href="/admin/member-ledger/flat/${x.flat_id}">Open 360°</a>`]),
          {empty:'All displayed cleared receipts have a linked imported bank line.'})}
      </section>
    `:''}
    <p class="muted">No receipt, allocation, bill, opening balance or bank statement row is created, changed, reversed or matched here. This is a reconciliation aid, not a bank certificate, statutory audit or proof of a member's legal liability.</p>
  `});
}

export function receiptControlRoutes(router) {
  router.get('/admin/receipt-control',page);
}
