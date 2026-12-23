import { can } from './auth.js';
import { many, one } from './db.js';
import { istDate } from './dates.js';
import { badge, card, fmtDate, html, inr, table } from './html.js';
import { requireUser, render } from './pages/common.js';

/**
 * Cross-register integrity checks. Findings are deliberately advisory: the system never
 * changes a bill, receipt, allocation, deposit or member record automatically.
 */
export function dataTrustFindings(db, today) {
  const findings = [];
  const add = (severity, code, title, detail, href, count = 1) =>
    findings.push({ severity, code, title, detail, href, count });

  const unlinkedMembers = many(db, `
    SELECT u.id,u.name,u.flat_id,f.wing,f.number,f.active
      FROM users u LEFT JOIN flats f ON f.id=u.flat_id
     WHERE u.active=1 AND u.role='MEMBER' AND (u.flat_id IS NULL OR f.active=0)
     ORDER BY u.name LIMIT 100
  `);
  if (unlinkedMembers.length) add('HIGH','MEMBER_FLAT_LINK', 'Active member login is not linked to an active flat',
    unlinkedMembers.map(x => x.name).join(', '), '/admin/users', unlinkedMembers.length);

  const flatsWithoutLogin = many(db, `
    SELECT f.id,f.wing,f.number,f.occupancy FROM flats f
     WHERE f.active=1 AND NOT EXISTS (
       SELECT 1 FROM users u WHERE u.flat_id=f.id AND u.active=1 AND u.role='MEMBER'
     ) ORDER BY f.wing,f.number LIMIT 100
  `);
  if (flatsWithoutLogin.length) add('INFO','FLAT_NO_LOGIN','Active flats without a linked member login',
    flatsWithoutLogin.map(x => x.wing+'-'+x.number+' ('+x.occupancy+')').join(', '), '/admin/flats', flatsWithoutLogin.length);

  const overpaidBills = many(db, `
    SELECT b.id,b.bill_no,b.total_paise,b.paid_paise,f.wing,f.number
      FROM bills b JOIN flats f ON f.id=b.flat_id
     WHERE b.status!='VOID' AND (b.paid_paise<0 OR b.paid_paise>b.total_paise)
     ORDER BY b.id DESC LIMIT 100
  `);
  if (overpaidBills.length) add('HIGH','BILL_OVERPAID','Bill paid amount is outside its total',
    overpaidBills.map(x => x.bill_no+' · '+x.wing+'-'+x.number+' · paid '+inr(x.paid_paise)+' / total '+inr(x.total_paise)).join('; '),
    '/admin/billing', overpaidBills.length);

  const billAllocationGaps = many(db, `
    SELECT b.id,b.bill_no,b.paid_paise,COALESCE(SUM(a.amount_paise),0) allocated,
           f.wing,f.number
      FROM bills b JOIN flats f ON f.id=b.flat_id
      LEFT JOIN allocations a ON a.bill_id=b.id
     WHERE b.status!='VOID'
     GROUP BY b.id
    HAVING b.paid_paise != COALESCE(SUM(a.amount_paise),0)
     ORDER BY b.id DESC LIMIT 100
  `);
  if (billAllocationGaps.length) add('REVIEW','BILL_ALLOCATION_GAP','Bill balance and receipt allocations differ',
    billAllocationGaps.map(x => x.bill_no+' · '+x.wing+'-'+x.number+' · bill paid '+inr(x.paid_paise)+' / allocated '+inr(x.allocated)).join('; '),
    '/admin/billing', billAllocationGaps.length);

  const paymentGaps = many(db, `
    SELECT p.id,p.receipt_no,p.amount_paise,p.unallocated_paise,
           COALESCE(SUM(a.amount_paise),0) allocated,p.status
      FROM payments p LEFT JOIN allocations a ON a.payment_id=p.id
     GROUP BY p.id
    HAVING p.amount_paise != p.unallocated_paise + COALESCE(SUM(a.amount_paise),0)
     ORDER BY p.id DESC LIMIT 100
  `);
  if (paymentGaps.length) add('HIGH','PAYMENT_ALLOCATION_GAP','Receipt amount does not equal allocated plus unallocated',
    paymentGaps.map(x => x.receipt_no+' · receipt '+inr(x.amount_paise)+' / allocated '+inr(x.allocated)+' / unallocated '+inr(x.unallocated_paise)).join('; '),
    '/admin/payments', paymentGaps.length);

  const invalidAllocations = many(db, `
    SELECT p.receipt_no,b.bill_no,p.status
      FROM allocations a JOIN payments p ON p.id=a.payment_id
      JOIN bills b ON b.id=a.bill_id
     WHERE p.flat_id != b.flat_id OR p.status='BOUNCED'
     ORDER BY a.id DESC LIMIT 100
  `);
  if (invalidAllocations.length) add('HIGH','CROSS_FLAT_ALLOCATION','Receipt allocation is linked to another flat or a reversed receipt',
    invalidAllocations.map(x => x.receipt_no+' → '+x.bill_no+' ('+x.status+')').join('; '),
    '/admin/payments', invalidAllocations.length);

  const unmatchedBank = many(db, `
    SELECT l.id,l.transaction_on,l.description,l.debit_paise,l.credit_paise,l.reference
      FROM bank_statement_lines l WHERE l.match_type IS NULL AND l.transaction_on < ?
     ORDER BY l.transaction_on LIMIT 100
  `, today);
  if (unmatchedBank.length) add('REVIEW','BANK_UNMATCHED','Older bank statement lines still need a match',
    unmatchedBank.map(x => fmtDate(x.transaction_on)+' · '+x.description+' · '+inr(x.debit_paise||x.credit_paise)).join('; '),
    '/admin/bank-reconciliation', unmatchedBank.length);

  const orphanDeposits = many(db, `
    SELECT d.id,d.kind,d.amount_paise,d.received_on,f.wing,f.number
      FROM deposits d JOIN flats f ON f.id=d.flat_id
     WHERE d.payment_id IS NULL AND d.status IN ('HELD','REFUND_PENDING')
     ORDER BY d.received_on DESC LIMIT 100
  `);
  if (orphanDeposits.length) add('REVIEW','DEPOSIT_NO_RECEIPT_LINK','Held deposits have no linked receipt record',
    orphanDeposits.map(x => x.wing+'-'+x.number+' · '+x.kind+' · '+inr(x.amount_paise)+' · '+fmtDate(x.received_on)).join('; '),
    '/admin/deposits', orphanDeposits.length);

  const duplicateRefs = many(db, `
    SELECT reference,COUNT(*) AS n,GROUP_CONCAT(receipt_no,', ') AS receipts
      FROM payments WHERE reference IS NOT NULL AND TRIM(reference)!=''
     GROUP BY reference COLLATE NOCASE HAVING COUNT(*)>1
     ORDER BY n DESC LIMIT 50
  `);
  if (duplicateRefs.length) add('REVIEW','DUPLICATE_PAYMENT_REFERENCE','Bank or cheque reference appears on multiple receipts',
    duplicateRefs.map(x => x.reference+' · '+x.receipts).join('; '), '/admin/payments', duplicateRefs.length);

  const latestOpeningSnapshots = many(db, `
    SELECT f.id,f.wing,f.number,latest.as_of_date,
           GROUP_CONCAT(o.balance_type, ',') AS recorded_types,
           COUNT(*) AS record_count
      FROM flats f
      JOIN (
        SELECT flat_id,MAX(as_of_date) AS as_of_date
          FROM opening_balance_records WHERE status='APPROVED'
         GROUP BY flat_id
      ) latest ON latest.flat_id=f.id
      JOIN opening_balance_records o ON o.flat_id=f.id
       AND o.as_of_date=latest.as_of_date AND o.status='APPROVED'
     WHERE f.active=1
     GROUP BY f.id,f.wing,f.number,latest.as_of_date
     ORDER BY f.wing,f.number
  `);
  const expectedOpeningTypes = ['RECEIVABLE','ADVANCE','DEPOSIT_LIABILITY','CREDIT'];
  const incompleteOpeningSnapshots = latestOpeningSnapshots.map(x => ({
    ...x,
    missing: expectedOpeningTypes.filter(type => !x.recorded_types.split(',').includes(type)),
  })).filter(x => x.missing.length);
  if (incompleteOpeningSnapshots.length) add('REVIEW','OPENING_BALANCE_SNAPSHOT_INCOMPLETE',
    'Latest approved opening snapshot has unknown categories',
    incompleteOpeningSnapshots.map(x => x.wing+'-'+x.number+' · as at '+fmtDate(x.as_of_date)+' · not recorded: '+x.missing.join(', ')).join('; '),
    '/admin/member-ledger', incompleteOpeningSnapshots.length);

  const duplicateOpeningTypes = many(db, `
    SELECT f.wing,f.number,o.balance_type,o.as_of_date,COUNT(*) AS entries
      FROM opening_balance_records o JOIN flats f ON f.id=o.flat_id
     WHERE f.active=1 AND o.status='APPROVED'
       AND o.as_of_date=(
         SELECT MAX(x.as_of_date) FROM opening_balance_records x
          WHERE x.flat_id=o.flat_id AND x.status='APPROVED'
       )
     GROUP BY f.id,o.balance_type,o.as_of_date
    HAVING COUNT(*)>1
     ORDER BY f.wing,f.number,o.balance_type LIMIT 200
  `);
  if (duplicateOpeningTypes.length) add('REVIEW','OPENING_BALANCE_DUPLICATE_CATEGORY',
    'Latest approved opening snapshot has repeated categories',
    duplicateOpeningTypes.map(x => x.wing+'-'+x.number+' · '+x.balance_type+' · '+x.entries+' entries · '+fmtDate(x.as_of_date)).join('; '),
    '/admin/member-ledger', duplicateOpeningTypes.length);

  const pendingOpeningBalances = many(db, `
    SELECT f.wing,f.number,o.balance_type,o.amount_paise,o.as_of_date
      FROM opening_balance_records o JOIN flats f ON f.id=o.flat_id
     WHERE f.active=1 AND o.status='PENDING'
     ORDER BY o.as_of_date,f.wing,f.number LIMIT 200
  `);
  if (pendingOpeningBalances.length) add('REVIEW','OPENING_BALANCE_PENDING_REVIEW',
    'Historical opening entries await independent review',
    pendingOpeningBalances.map(x => x.wing+'-'+x.number+' · '+x.balance_type+' · '+inr(x.amount_paise)+' · '+fmtDate(x.as_of_date)).join('; '),
    '/admin/member-ledger', pendingOpeningBalances.length);

  // Ownership is a separate evidence register. These checks never infer legal title or
  // change billing/member access; they only surface records that need human source review.
  const ownershipShareOverages = many(db, `
    SELECT f.id,f.wing,f.number,ROUND(SUM(o.ownership_share_percent),2) AS recorded_share,
           COUNT(*) AS entries
      FROM flats f JOIN flat_ownership o ON o.flat_id=f.id
     WHERE f.active=1 AND o.effective_from<=?
       AND (o.effective_to IS NULL OR o.effective_to>=?)
       AND o.ownership_share_percent IS NOT NULL
     GROUP BY f.id
    HAVING SUM(o.ownership_share_percent)>100.0001
     ORDER BY recorded_share DESC LIMIT 100
  `, today, today);
  if (ownershipShareOverages.length) add('HIGH','OWNERSHIP_SHARE_OVER_100',
    'Recorded current ownership shares exceed 100%',
    ownershipShareOverages.map(x => x.wing+'-'+x.number+' · '+x.recorded_share+'% across '+x.entries+' entries').join('; '),
    '/admin/ownership', ownershipShareOverages.length);

  const ownershipEvidenceReview = many(db, `
    SELECT o.id,o.owner_name,o.verification_status,f.wing,f.number
      FROM flat_ownership o JOIN flats f ON f.id=o.flat_id
     WHERE f.active=1 AND o.effective_from<=?
       AND (o.effective_to IS NULL OR o.effective_to>=?)
       AND o.verification_status IN ('UNVERIFIED','REJECTED')
     ORDER BY CASE o.verification_status WHEN 'REJECTED' THEN 0 ELSE 1 END,
              f.wing,f.number,o.owner_name LIMIT 200
  `, today, today);
  if (ownershipEvidenceReview.length) add('REVIEW','OWNERSHIP_EVIDENCE_REVIEW',
    'Current ownership entries need source-evidence review',
    ownershipEvidenceReview.map(x => x.wing+'-'+x.number+' · '+x.owner_name+' ('+x.verification_status+')').join('; '),
    '/admin/ownership', ownershipEvidenceReview.length);

  const overlappingOwnership = many(db, `
    SELECT a.id AS first_id,b.id AS second_id,a.owner_name,f.wing,f.number
      FROM flat_ownership a
      JOIN flat_ownership b ON b.flat_id=a.flat_id AND b.id>a.id
       AND lower(trim(b.owner_name))=lower(trim(a.owner_name))
       AND b.relation=a.relation
       AND b.effective_from<=COALESCE(a.effective_to,'9999-12-31')
       AND a.effective_from<=COALESCE(b.effective_to,'9999-12-31')
      JOIN flats f ON f.id=a.flat_id
     WHERE f.active=1
     ORDER BY f.wing,f.number,a.owner_name LIMIT 100
  `);
  if (overlappingOwnership.length) add('REVIEW','OWNERSHIP_PERIOD_OVERLAP',
    'Same owner and interest have overlapping history periods',
    overlappingOwnership.map(x => x.wing+'-'+x.number+' · '+x.owner_name+' · records '+x.first_id+'/'+x.second_id).join('; '),
    '/admin/ownership', overlappingOwnership.length);

  const ownershipMissingEvidence = many(db, `
    SELECT o.id,o.owner_name,f.wing,f.number
      FROM flat_ownership o JOIN flats f ON f.id=o.flat_id
     WHERE f.active=1 AND o.effective_from<=?
       AND (o.effective_to IS NULL OR o.effective_to>=?)
       AND (o.evidence_reference IS NULL OR trim(o.evidence_reference)='')
     ORDER BY f.wing,f.number,o.owner_name LIMIT 200
  `, today, today);
  if (ownershipMissingEvidence.length) add('REVIEW','OWNERSHIP_EVIDENCE_REFERENCE_MISSING',
    'Current ownership entries have no source reference',
    ownershipMissingEvidence.map(x => x.wing+'-'+x.number+' · '+x.owner_name+' · record '+x.id).join('; '),
    '/admin/ownership', ownershipMissingEvidence.length);

  // Coverage is about records captured in this system, not a conclusion about legal title.
  const flatsWithoutOwnership = many(db, `
    SELECT f.id,f.wing,f.number,f.occupancy
      FROM flats f
     WHERE f.active=1 AND NOT EXISTS (
       SELECT 1 FROM flat_ownership o
        WHERE o.flat_id=f.id AND o.effective_from<=?
          AND (o.effective_to IS NULL OR o.effective_to>=?)
     )
     ORDER BY f.wing,f.number LIMIT 200
  `, today, today);
  if (flatsWithoutOwnership.length) add('INFO','OWNERSHIP_NOT_CAPTURED',
    'Current ownership information is not captured for these active flats',
    flatsWithoutOwnership.map(x => x.wing+'-'+x.number+' ('+x.occupancy+')').join('; '),
    '/admin/ownership', flatsWithoutOwnership.length);

  const rank = { HIGH: 0, REVIEW: 1, INFO: 2 };
  findings.sort((a,b) => rank[a.severity]-rank[b.severity] || a.title.localeCompare(b.title));
  return findings;
}

function dataTrustPage(r) {
  requireUser(r,'admin.view');
  const db=r.c.db;
  const today=istDate();
  const findings=dataTrustFindings(db,today);
  const counts={
    flats:one(db,'SELECT COUNT(*) n FROM flats WHERE active=1').n,
    members:one(db,"SELECT COUNT(*) n FROM users WHERE active=1 AND role='MEMBER'").n,
    bills:one(db,"SELECT COUNT(*) n FROM bills WHERE status!='VOID'").n,
    receipts:one(db,'SELECT COUNT(*) n FROM payments').n,
    ownershipCovered:one(db,`SELECT COUNT(DISTINCT f.id) n FROM flats f JOIN flat_ownership o ON o.flat_id=f.id
      WHERE f.active=1 AND o.effective_from<=? AND (o.effective_to IS NULL OR o.effective_to>=?)`,today,today).n,
  };
  const high=findings.filter(x=>x.severity==='HIGH').reduce((s,x)=>s+x.count,0);
  const review=findings.filter(x=>x.severity==='REVIEW').reduce((s,x)=>s+x.count,0);
  const info=findings.filter(x=>x.severity==='INFO').reduce((s,x)=>s+x.count,0);
  const rows=findings.map(x=>[
    badge(x.severity==='HIGH'?'Action required':x.severity==='REVIEW'?'Review':'Information',x.severity==='HIGH'?'bad':x.severity==='REVIEW'?'warn':'info'),
    html`<strong>${x.title}</strong><p class="muted">${x.detail}</p><small>${x.count} record(s) flagged · ${x.code}</small>`,
    html`<a href="${x.href}">Open records ↗</a>${can(r.user,'audit.observe')?html`<a class="small" href="/admin/assurance?title=${encodeURIComponent('Data Trust: '+x.title)}&finding=${encodeURIComponent('System signal: '+x.title+'. '+x.detail+'. '+x.count+' record(s) flagged. Compare the original source records and document the verified correction before closing this observation. This is an advisory signal, not proof of error or misconduct.')}&severity=${x.severity==='HIGH'?'HIGH':x.severity==='REVIEW'?'MEDIUM':'LOW'}&area=${x.code.startsWith('OWNERSHIP')?'GOVERNANCE':x.code.startsWith('MEMBER')||x.code.startsWith('FLAT')?'MEMBER_SERVICES':x.code.startsWith('BANK')||x.code.startsWith('BILL')||x.code.startsWith('PAYMENT')||x.code.startsWith('DEPOSIT')?'FINANCE':'OTHER'}&source_reference=${encodeURIComponent('DATA-TRUST:'+x.code)}">Create accountable action ↗</a>`:''}`,
  ]);
  render(r,{title:'Society data trust',body:html`
    <section class="page-heading">
      <p class="eyebrow" data-en="DATA QUALITY · RECONCILIATION · EVIDENCE" data-mr="डेटा गुणवत्ता · ताळमेळ · पुरावे">DATA QUALITY · RECONCILIATION · EVIDENCE</p>
      <h1 data-en="Society Data Trust" data-mr="सोसायटी डेटा विश्वास">Society Data Trust</h1>
      <p class="muted" data-en="One place to spot records that do not agree across flats, members, bills, receipts, deposits and bank statements." data-mr="सदनिका, सभासद, बिले, पावत्या, ठेवी आणि बँक स्टेटमेंटमधील विसंगती एकाच ठिकाणी पाहा.">One place to spot records that do not agree across flats, members, bills, receipts, deposits and bank statements.</p>
    </section>
    <section class="grid-cards" aria-label="Data trust summary">
      ${card('Active flats',String(counts.flats),'Home register')}
      ${card('Active member logins',String(counts.members),'Linked people')}
      ${card('Bills reviewed',String(counts.bills),'Non-void bills')}
      ${card('Receipts reviewed',String(counts.receipts),'All recorded receipts')}
      ${card('Flats with ownership records',String(counts.ownershipCovered),'Current records captured · not title verification')}
      ${card('Action required',String(high),'High-risk integrity checks',high?'bad':'good')}
      ${card('Review signals',String(review),'Needs human verification',review?'warn':'good')}
    </section>
    <section class="notice">
      <h2>How to use this page</h2>
      <p>Start with <strong>Action required</strong>, open the source register, compare the original document and bank evidence, then correct the source record through its normal workflow. Do not create a balancing entry just to clear an alert.</p>
      <p class="muted">The checks are conservative signals, not proof of fraud or accounting error. Historical opening balances may not have matching allocation rows. Confirm every exception before changing records.</p>
    </section>
    <h2>Exceptions and next actions</h2>
    ${table([{label:'Priority'},{label:'What needs attention'},{label:'Next step'}],rows,{empty:'No exceptions were found by the current checks. This is not a certification that all source records are complete.'})}
    <h2>Coverage</h2>
    <p class="muted">Current checks cover member-to-flat links, bill totals and allocations, receipt allocation arithmetic, cross-flat/reversed receipt allocations, older unmatched bank lines, deposit-to-receipt links and repeated payment references. Current ownership share totals, overlapping periods, missing evidence references and flats without a current ownership record are included. A missing record means only that information is not captured in this system; it is not a title defect. Latest approved opening snapshots are checked for missing categories, repeated categories and pending independent review; these checks do not prove that the source schedule or historical total is complete.</p>
    <p><a href="/admin/flats">Flats</a> · <a href="/admin/users">Members</a> · <a href="/admin/billing">Bills</a> · <a href="/admin/payments">Receipts</a> · <a href="/admin/bank-reconciliation">Bank reconciliation</a></p>
  `});
}

export function dataTrustRoutes(router) {
  router.get('/admin/data-trust',dataTrustPage);
}
