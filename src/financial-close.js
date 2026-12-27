import { createHash } from 'node:crypto';
import { appendAudit, verifyAuditChain } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table } from './html.js';
import { HttpError, sendDownload } from './http.js';
import { flashRedirect, idParam, optionalDate, parseCount, render, requireUser, text, UserError } from './pages/common.js';

const TASKS=[
  ['BANK_STATEMENTS','Collect bank statements','List every in-scope account nickname in the completion note as: Accounts: Current account; Reserve account. Include zero-activity accounts. Attach the signed account inventory / bank mandate source reference.'],
  ['BANK_RECON','Complete bank-to-ledger matching','Review unmatched lines, references, dates, payees and supporting documents.'],
  ['RECEIPTS','Review receipts and member allocations','Confirm cleared receipts, unallocated advances and member-level allocation schedules.'],
  ['BILLS','Review billing and outstanding balances','Confirm bills, reversals, credit notes and receivable ageing.'],
  ['VOUCHERS','Review expense vouchers and approvals','Confirm invoice evidence, maker-checker decisions, TDS coding and vendor mapping.'],
  ['DEPOSITS','Review deposits and liabilities','Confirm member deposits, refunds, interest and supporting agreements.'],
  ['ASSETS','Review fixed/common assets and commitments','Confirm asset register, additions, disposals, warranties, AMC and PO commitments.'],
  ['COMPLIANCE','Review statutory and tax evidence','Have CA/advocate verify applicability, filings, challans and due-date evidence.'],
  ['GOVERNANCE','Review AGM/committee approvals','Link minutes, resolutions, budgets and decisions relevant to the year.'],
  ['AUDIT','Prepare audit evidence index','Resolve observations or document responses, schedules and source references.'],
  ['MEMBER_BALANCES','Prepare member-wise balance confirmation','Reconcile opening, billed, paid, adjustments and closing balances.'],
  ['MANAGEMENT_SIGNOFF','Management representation and handover','Record open issues, estimates, contingencies and handover notes.'],
];
const today=()=>new Date().toISOString().slice(0,10);
function periodDates(raw,startMonth){
  const m=/^(\d{4})-(\d{2})$/.exec(String(raw||'').trim());
  if(!m)return null;
  const y=Number(m[1]),yy=Number(m[2]);
  if(yy!==(y+1)%100||y<2000||y>2100)return null;
  const from=new Date(Date.UTC(y,startMonth-1,1));
  const to=new Date(Date.UTC(y+1,startMonth-1,1)-86400000);
  return {from:from.toISOString().slice(0,10),to:to.toISOString().slice(0,10)};
}
export function parseDeclaredBankAccounts(note) {
  const declarations = [...String(note || '').matchAll(/^[ \t]*Accounts:[ \t]*(.*)$/gim)];
  return [...new Set(declarations.flatMap(([, value]) =>
    value.split(';').map(item => item.trim().replace(/\s+/g, ' ')).filter(Boolean)
  ))];
}

function nextIsoDate(value) {
  const date = new Date(value + 'T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/**
 * A bank control passes only when the declared statement scope is evidenced,
 * every observed account has continuous full-year periods, each period balances,
 * and every period has an independent reviewer. This does not prove the source
 * statement itself is complete; the signed account inventory remains human evidence.
 */
export function assessBankYearCoverage({ from_on, to_on, accounts, observedAccounts = accounts, periods, scopeEvidenceRecorded, unmatchedCount = 0 }) {
  const issues = [];
  if (!scopeEvidenceRecorded) issues.push('The signed account-inventory evidence reference or declared account list is missing.');
  if (!accounts.length) issues.push('List every in-scope bank account nickname in the close checklist before year-end bank coverage can pass.');
  for (const observed of observedAccounts) {
    if (!accounts.includes(observed)) issues.push(observed + ': recorded bank activity is not included in the declared account inventory.');
  }
  for (const account of accounts) {
    const rows = periods.filter(item => item.account_label === account && item.to_on >= from_on && item.from_on <= to_on)
      .sort((a,b) => a.from_on.localeCompare(b.from_on));
    if (!rows.length) { issues.push(account + ': no statement periods recorded.'); continue; }
    for (let index = 1; index < rows.length; index += 1) {
      if (rows[index].from_on <= rows[index - 1].to_on) {
        issues.push(account + ': overlapping statement periods.');
        break;
      }
    }
    let cursor = from_on, covered = false;
    for (const row of rows) {
      if (row.from_on > cursor) { issues.push(account + ': statement coverage gap ' + cursor + ' to ' + row.from_on + '.'); break; }
      const balanced = row.line_count === 0
        ? row.opening_paise === row.closing_paise
        : row.opening_paise + row.credits_paise - row.debits_paise === row.closing_paise;
      if (!balanced) issues.push(account + ' ' + row.from_on + ' to ' + row.to_on + ': opening, transactions and closing balance do not agree.');
      if (!row.reviewed_by || row.reviewed_by === row.created_by) {
        issues.push(account + ' ' + row.from_on + ' to ' + row.to_on + ': independent review is pending or was performed by the period maker.');
      }
      if ((row.unmatched_count || 0) > 0) issues.push(account + ' ' + row.from_on + ' to ' + row.to_on + ': unmatched bank lines remain.');
      cursor = nextIsoDate(row.to_on);
      if (row.to_on >= to_on) { covered = true; break; }
    }
    if (!covered && cursor <= to_on && !issues.some(issue => issue.startsWith(account + ': statement coverage gap'))) {
      issues.push(account + ': statement coverage does not reach ' + to_on + '.');
    }
  }
  if (unmatchedCount > 0 && !issues.some(issue => issue.includes('unmatched bank lines'))) {
    issues.push(unmatchedCount + ' unmatched bank transaction(s) remain in the financial year.');
  }
  return { status: issues.length ? (accounts.length ? 'EXCEPTION' : 'NOT_STARTED') : 'PASS', issues, accountCount: accounts.length };
}

function controls(db,period){
  const audit=verifyAuditChain(db);
  const receipts=one(db,"SELECT COUNT(*) n FROM payments WHERE status='CLEARED' AND received_on BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const receiptDrift=many(db,`SELECT p.id FROM payments p LEFT JOIN allocations a ON a.payment_id=p.id
    WHERE p.status='CLEARED' AND p.received_on BETWEEN ? AND ? GROUP BY p.id
    HAVING p.amount_paise != p.unallocated_paise + COALESCE(SUM(a.amount_paise),0)`,period.from_on,period.to_on).length;
  const bills=one(db,"SELECT COUNT(*) n FROM bills WHERE status!='VOID' AND issued_on BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const billDrift=many(db,`SELECT b.id FROM bills b LEFT JOIN allocations a ON a.bill_id=b.id
    WHERE b.status!='VOID' AND b.issued_on BETWEEN ? AND ? GROUP BY b.id
    HAVING b.paid_paise != COALESCE(SUM(a.amount_paise),0)`,period.from_on,period.to_on).length;
  const bankRows=one(db,'SELECT COUNT(*) n FROM bank_statement_lines WHERE transaction_on BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const unmatched=one(db,'SELECT COUNT(*) n FROM bank_statement_lines WHERE match_type IS NULL AND transaction_on BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const bankAccounts=many(db, `SELECT account_label FROM bank_statement_periods WHERE from_on <= ? AND to_on >= ?
    UNION SELECT account_label FROM bank_statement_lines WHERE transaction_on BETWEEN ? AND ? ORDER BY account_label`,
    period.to_on,period.from_on,period.from_on,period.to_on).map(row=>row.account_label);
  const bankPeriods=many(db, `SELECT p.account_label,p.from_on,p.to_on,p.opening_paise,p.closing_paise,p.created_by,p.reviewed_by,
    COUNT(l.id) line_count,COALESCE(SUM(l.debit_paise),0) debits_paise,COALESCE(SUM(l.credit_paise),0) credits_paise,
    COALESCE(SUM(CASE WHEN l.match_type IS NULL THEN 1 ELSE 0 END),0) unmatched_count
    FROM bank_statement_periods p LEFT JOIN bank_statement_lines l
      ON l.account_label=p.account_label AND l.transaction_on>=p.from_on AND l.transaction_on<=p.to_on
    WHERE p.from_on <= ? AND p.to_on >= ?
    GROUP BY p.id ORDER BY p.account_label,p.from_on`,period.to_on,period.from_on);
  const bankScopeTask=one(db,`SELECT status,evidence_reference,completion_note FROM financial_close_tasks
    WHERE period_id=? AND task_code='BANK_STATEMENTS'`,period.id);
  const declaredBankAccounts=parseDeclaredBankAccounts(bankScopeTask?.completion_note);
  const bankCoverage=assessBankYearCoverage({
    from_on:period.from_on,to_on:period.to_on,accounts:declaredBankAccounts,observedAccounts:bankAccounts,periods:bankPeriods,
    scopeEvidenceRecorded:bankScopeTask?.status==='COMPLETED'&&Boolean(bankScopeTask.evidence_reference)&&declaredBankAccounts.length>0,
    unmatchedCount:unmatched
  });
  const voucherCount=one(db,'SELECT COUNT(*) n FROM vouchers WHERE date(created_at) BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const pendingVouchers=one(db,"SELECT COUNT(*) n FROM vouchers WHERE status='PENDING_APPROVAL' AND date(created_at) BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const complianceCount=one(db,'SELECT COUNT(*) n FROM compliance_items WHERE due_on BETWEEN ? AND ?',period.from_on,period.to_on).n;
  const openCompliance=one(db,"SELECT COUNT(*) n FROM compliance_items WHERE status='OPEN' AND due_on BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const observationCount=one(db,"SELECT COUNT(*) n FROM audit_observations WHERE date(created_at) BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const openObservations=one(db,"SELECT COUNT(*) n FROM audit_observations WHERE status NOT IN ('CLOSED','REJECTED') AND date(created_at) BETWEEN ? AND ?",period.from_on,period.to_on).n;
  const activeCategories=one(db,'SELECT COUNT(*) n FROM expense_categories WHERE active=1').n;
  const budgetCategories=one(db,'SELECT COUNT(DISTINCT category) n FROM expense_budgets WHERE financial_year=?',period.financial_year).n;
  const result=[
    {code:'AUDIT_CHAIN',title:'Audit hash-chain integrity',status:audit.ok?'PASS':'EXCEPTION',count:audit.rows,detail:audit.ok?'Recorded audit chain recomputes successfully.':`Integrity issue at sequence ${audit.brokenAt}: ${audit.reason}`,href:'/admin/audit'},
    {code:'RECEIPT_ALLOCATIONS',title:'Receipt allocation equation',status:receiptDrift?'EXCEPTION':receipts?'PASS':'NOT_STARTED',count:receiptDrift||receipts,detail:`${receipts} cleared receipts; ${receiptDrift} allocation mismatches.`,href:'/admin/finance'},
    {code:'BILL_ALLOCATIONS',title:'Bill allocation equation',status:billDrift?'EXCEPTION':bills?'PASS':'NOT_STARTED',count:billDrift||bills,detail:`${bills} non-void bills; ${billDrift} allocation mismatches.`,href:'/admin/finance'},
    {code:'BANK_MATCHING',title:'Bank statement matching and coverage',status:bankCoverage.status,count:bankCoverage.issues.length||bankRows,detail:`${bankCoverage.accountCount} account(s); ${bankRows} transaction line(s); ${unmatched} unmatched. ${bankCoverage.issues.join(' ')}`,href:'/admin/bank-reconciliation'},
    {code:'VOUCHER_APPROVALS',title:'Voucher maker-checker queue',status:pendingVouchers?'EXCEPTION':voucherCount?'PASS':'NOT_STARTED',count:pendingVouchers||voucherCount,detail:`${voucherCount} vouchers; ${pendingVouchers} awaiting approval.`,href:'/admin/approvals'},
    {code:'COMPLIANCE_EVIDENCE',title:'Compliance due-date evidence',status:openCompliance?'EXCEPTION':complianceCount?'PASS':'NOT_STARTED',count:openCompliance||complianceCount,detail:`${complianceCount} compliance items due in period; ${openCompliance} still open.`,href:'/admin/compliance'},
    {code:'AUDIT_OBSERVATIONS',title:'Audit observation closure',status:openObservations?'EXCEPTION':observationCount?'PASS':'NOT_STARTED',count:openObservations||observationCount,detail:`${observationCount} observations created in period; ${openObservations} remain open.`,href:'/admin/assurance'},
    {code:'BUDGET_COVERAGE',title:'Expense budget coverage',status:budgetCategories>=activeCategories&&activeCategories>0?'PASS':budgetCategories?'EXCEPTION':'NOT_STARTED',count:budgetCategories,detail:`${budgetCategories} budget categories configured for ${period.financial_year}; ${activeCategories} active categories in master.`,href:'/admin/finance'},
  ];
  return {controls:result,summary:{receipts,bills,bankRows,unmatched,bankAccounts:bankCoverage.accountCount,bankCoverageIssues:bankCoverage.issues,voucherCount,pendingVouchers,complianceCount,openCompliance,observationCount,openObservations,budgetCategories,activeCategories,auditRows:audit.rows,auditHead:audit.head,auditOk:audit.ok}};
}

/**
 * Build a traceability index from the close checklist and live control counts.
 * A reference being recorded does not mean that its document contents, legal effect,
 * completeness or accounting treatment have been independently verified.
 */
export function buildEvidenceIndex(tasks,summary){
  const byCode=new Map(tasks.map(task=>[task.task_code,task]));
  const taskRow=(code,title,sourceRoute,recordCount=null,exceptionCount=null)=> {
    const task=byCode.get(code);
    const status=task?.status==='NOT_APPLICABLE'?'NOT_APPLICABLE_RECORDED':task?.evidence_reference?'REFERENCE_RECORDED':'SOURCE_REQUIRED';
    return {
      code,title,status,task_status:task?.status||'NOT_STARTED',
      evidence_reference:task?.evidence_reference||null,
      completion_note:task?.completion_note||null,
      record_count:recordCount,exception_count:exceptionCount,source_route:sourceRoute,
      interpretation:status==='REFERENCE_RECORDED'
        ?'A reference was entered in the checklist; the source document and its contents are not verified by this index.'
        :status==='NOT_APPLICABLE_RECORDED'
          ?'A not-applicable decision was recorded by the checklist owner; obtain professional confirmation where legal or statutory applicability is involved.'
          :'No evidence reference is recorded for this area in this close checklist.'
    };
  };
  return [
    taskRow('BANK_STATEMENTS','Bank statements','/admin/bank-reconciliation',summary.bankRows,null),
    taskRow('BANK_RECON','Bank-to-ledger matching','/admin/bank-reconciliation',summary.bankRows,summary.unmatched),
    taskRow('RECEIPTS','Receipts and member allocations','/admin/finance',summary.receipts,null),
    taskRow('BILLS','Bills and receivable balances','/admin/finance',summary.bills,null),
    taskRow('VOUCHERS','Vendor vouchers and approvals','/admin/approvals',summary.voucherCount,summary.pendingVouchers),
    taskRow('DEPOSITS','Member deposits and liabilities','/admin/deposits',null,null),
    taskRow('ASSETS','Common assets and commitments','/admin/assets',null,null),
    taskRow('COMPLIANCE','Statutory and tax filing evidence','/admin/compliance',summary.complianceCount,summary.openCompliance),
    taskRow('GOVERNANCE','AGM and committee minutes/resolutions','/admin/governance',null,null),
    taskRow('AUDIT','Audit observations and responses','/admin/assurance',summary.observationCount,summary.openObservations),
    taskRow('MEMBER_BALANCES','Member-wise balance confirmations','/admin/member-ledger',null,null),
    taskRow('MANAGEMENT_SIGNOFF','Management representation and handover','/admin/financial-close',null,null),
    {
      code:'REGISTERED_BYLAWS',title:'Society registered bye-laws and amendments',status:'SOURCE_REQUIRED',
      task_status:'NOT_ESTABLISHED',evidence_reference:null,completion_note:null,record_count:null,exception_count:null,
      source_route:'/admin/documents',
      interpretation:'The society-registered copy and amendment history have not been established by this index. A model bye-law or reference-library link is not a substitute.'
    },
    {
      code:'STATUTORY_APPLICABILITY',title:'Statutory applicability, filing forms and due dates',status:'EXPERT_CONFIRMATION_REQUIRED',
      task_status:'NOT_ESTABLISHED',evidence_reference:null,completion_note:null,record_count:null,exception_count:null,
      source_route:'/admin/statutory-library',
      interpretation:'The reference library is informational. Current applicability, amendments, Registrar directions and due dates require written CA/Registrar confirmation; no date is inferred here.'
    },
    {
      code:'AGM_VALIDITY',title:'AGM notice, quorum, voting and resolution validity',status:'EXPERT_CONFIRMATION_REQUIRED',
      task_status:'NOT_ESTABLISHED',evidence_reference:null,completion_note:null,record_count:null,exception_count:null,
      source_route:'/admin/governance',
      interpretation:'Meeting records may be linked in the governance register; legal validity and compliance have not been independently established by this index.'
    }
  ];
}
function closePage(r){
  requireUser(r,'admin.view');
  const db=r.c.db,periods=many(db,`SELECT p.*,u.name creator,ru.name reviewer,
    (SELECT COUNT(*) FROM financial_close_tasks t WHERE t.period_id=p.id AND t.status IN ('OPEN','IN_PROGRESS')) open_tasks
    FROM financial_close_periods p JOIN users u ON u.id=p.created_by LEFT JOIN users ru ON ru.id=p.reviewed_by
    ORDER BY p.financial_year DESC LIMIT 20`);
  const tasks=many(db,`SELECT t.*,u.name owner_name,p.financial_year FROM financial_close_tasks t
    JOIN financial_close_periods p ON p.id=t.period_id LEFT JOIN users u ON u.id=t.owner_user_id
    ORDER BY p.financial_year DESC,t.id LIMIT 500`);
  const officers=many(db,"SELECT id,name,role FROM users WHERE active=1 AND role!='MEMBER' ORDER BY name");
  const editable=can(r.user,'financial.close.manage'),reviewer=can(r.user,'financial.close.review');
  const selectedId=r.url.searchParams.get('period');
  const selected=periods.find(p=>String(p.id)===String(selectedId))||periods[0]||null;
  const computed=selected?controls(db,selected):null;
  const selectedTasks=selected?tasks.filter(t=>t.period_id===selected.id):[];
  const evidenceIndex=selected?buildEvidenceIndex(selectedTasks,computed.summary):[];
  const allTasksDone=selectedTasks.length>0&&selectedTasks.every(t=>['COMPLETED','NOT_APPLICABLE'].includes(t.status));
  const allControlsPass=computed?.controls.every(c=>c.status==='PASS')??false;
  render(r,{title:'Annual financial close & audit pack',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA FINANCE GOVERNANCE · YEAR-END ASSURANCE</p>
      <h1>Annual Financial Close & Audit Pack</h1>
      <p class="muted">A controlled year-end readiness workspace linking recorded ledgers, bank matching, approvals, compliance evidence, audit observations, governance records and management sign-off.</p>
    </header>
    <section class="panel financial-close-mentor" aria-labelledby="close-mentor-title">
      <p class="eyebrow" data-en="YOUR YEAR-END CLOSE MENTOR · START HERE" data-mr="वर्षअखेर हिशेब मार्गदर्शक · येथून सुरुवात करा">YOUR YEAR-END CLOSE MENTOR · START HERE</p>
      <h2 id="close-mentor-title" data-en="You do not need to be an accountant to coordinate a disciplined close." data-mr="शिस्तबद्ध वर्षअखेर प्रक्रिया समन्वयित करण्यासाठी तुम्ही लेखापाल असणे आवश्यक नाही.">You do not need to be an accountant to coordinate a disciplined close.</h2>
      <p class="muted" data-en="Your job is to make sure the right source records are collected, assigned, reconciled and independently checked. Do not guess accounting or legal treatment; route those decisions to the CA, appointed auditor or qualified adviser." data-mr="योग्य मूळ नोंदी गोळा करणे, जबाबदारी देणे, ताळमेळ करणे आणि स्वतंत्र तपासणी करून घेणे ही तुमची भूमिका आहे. लेखा किंवा कायदेशीर बाबींचा अंदाज बांधू नका; त्या निर्णयांसाठी CA, नियुक्त लेखापरीक्षक किंवा पात्र सल्लागारांची मदत घ्या.">Your job is to make sure the right source records are collected, assigned, reconciled and independently checked. Do not guess accounting or legal treatment; route those decisions to the CA, appointed auditor or qualified adviser.</p>
      <ol>
        <li><strong data-en="Choose the correct financial year" data-mr="योग्य आर्थिक वर्ष निवडा">Choose the correct financial year</strong> — <span data-en="Confirm the society's financial-year start rule and the period shown. Create one close workspace for that year; do not create duplicates." data-mr="संस्थेचा आर्थिक वर्षाचा प्रारंभ नियम आणि दाखवलेला कालावधी तपासा. त्या वर्षासाठी एकच कार्यक्षेत्र तयार करा; दुबार नोंदी करू नका.">Confirm the society's financial-year start rule and the period shown. Create one close workspace for that year; do not create duplicates.</span></li>
        <li><strong data-en="Collect original records first" data-mr="प्रथम मूळ कागदपत्रे गोळा करा">Collect original records first</strong> — <span data-en="Bank statements for every account, receipt and allocation schedules, bills and credit notes, approved vouchers, deposit records, asset/contract records, minutes/resolutions and statutory filing acknowledgements. Keep source references in the approved document store." data-mr="प्रत्येक बँक खात्याची विवरणपत्रे, पावत्या व वाटप पत्रके, बिले व क्रेडिट नोट्स, मंजूर व्हाउचर्स, ठेवींच्या नोंदी, मालमत्ता/करार नोंदी, इतिवृत्त/ठराव आणि वैधानिक दाखल्यांच्या पावत्या गोळा करा. मंजूर दस्तऐवज भांडारात मूळ कागदपत्रांचे संदर्भ ठेवा.">Bank statements for every account, receipt and allocation schedules, bills and credit notes, approved vouchers, deposit records, asset/contract records, minutes/resolutions and statutory filing acknowledgements. Keep source references in the approved document store.</span></li>
        <li><strong data-en="Work through every control" data-mr="प्रत्येक नियंत्रण तपासा">Work through every control</strong> — <span data-en="Open the linked source register, investigate unmatched or inconsistent entries, record the correction trail and ask a different authorised person to review material reconciliations." data-mr="जोडलेली मूळ नोंदवही उघडा, न जुळलेल्या किंवा विसंगत नोंदी तपासा, दुरुस्तीचा मागोवा नोंदवा आणि महत्त्वाच्या ताळमेळाची तपासणी वेगळ्या अधिकृत व्यक्तीकडून करून घ्या.">Open the linked source register, investigate unmatched or inconsistent entries, record the correction trail and ask a different authorised person to review material reconciliations.</span></li>
        <li><strong data-en="Give every checklist item an owner" data-mr="प्रत्येक तपासणी मुद्द्याला जबाबदार व्यक्ती द्या">Give every checklist item an owner</strong> — <span data-en="Set a realistic due date, update progress, attach a traceable evidence reference and explain the result. Mark Not Applicable only with a specific, defensible reason — never to make the dashboard look complete." data-mr="वास्तववादी अंतिम तारीख द्या, प्रगती अद्ययावत करा, शोधता येणारा पुरावा संदर्भ जोडा आणि निष्कर्ष स्पष्ट करा. लागू नाही असे फक्त ठोस कारणासह नोंदवा — डॅशबोर्ड पूर्ण दिसावा म्हणून कधीही नाही.">Set a realistic due date, update progress, attach a traceable evidence reference and explain the result. Mark Not Applicable only with a specific, defensible reason — never to make the dashboard look complete.</span></li>
        <li><strong data-en="Prepare, then obtain an independent review" data-mr="तयारी करा आणि स्वतंत्र पुनरावलोकन घ्या">Prepare, then obtain an independent review</strong> — <span data-en="The snapshot is blocked while tasks or automated controls remain unresolved. A reviewer other than the preparer must examine the exact snapshot and record a reasoned decision. A returned close needs correction and a fresh snapshot." data-mr="कामे किंवा स्वयंचलित नियंत्रणे प्रलंबित असताना स्नॅपशॉट तयार होऊ शकत नाही. तयारी करणाऱ्याव्यतिरिक्त दुसऱ्या पुनरावलोककाने तोच स्नॅपशॉट तपासून कारणासह निर्णय नोंदवावा. परत केलेल्या प्रक्रियेत दुरुस्ती करून नवीन स्नॅपशॉट तयार करावा.">The snapshot is blocked while tasks or automated controls remain unresolved. A reviewer other than the preparer must examine the exact snapshot and record a reasoned decision. A returned close needs correction and a fresh snapshot.</span></li>
      </ol>
      <div class="notice">
        <strong data-en="Read the status correctly" data-mr="स्थितीचा योग्य अर्थ समजून घ्या">Read the status correctly</strong>
        <p data-en="PASS = this specific automated rule passed on records currently entered. EXCEPTION = investigate the displayed difference or pending item. NOT STARTED = required source data is absent or the check has not begun; it is not a pass. A clean dashboard cannot prove that records never entered are complete." data-mr="PASS = सध्या नोंदवलेल्या माहितीवर ही विशिष्ट स्वयंचलित तपासणी उत्तीर्ण झाली. EXCEPTION = दाखवलेली तफावत किंवा प्रलंबित बाब तपासा. NOT STARTED = आवश्यक मूळ माहिती उपलब्ध नाही किंवा तपासणी सुरू झालेली नाही; ही उत्तीर्ण स्थिती नाही. स्वच्छ डॅशबोर्डमुळे नोंद न झालेली माहिती पूर्ण आहे हे सिद्ध होत नाही.">PASS = this specific automated rule passed on records currently entered. EXCEPTION = investigate the displayed difference or pending item. NOT STARTED = required source data is absent or the check has not begun; it is not a pass. A clean dashboard cannot prove that records never entered are complete.</p>
      </div>
      <p class="muted" data-en="Keep a simple handover note: what is complete, what is still open, who owns it, the next action and where the evidence lives. This workspace supports preparation and traceability; it is not a statutory audit, accounting certification or legal opinion." data-mr="सोपे हस्तांतरण टिपण ठेवा: काय पूर्ण झाले, काय प्रलंबित आहे, जबाबदार कोण, पुढील कृती काय आणि पुरावा कुठे आहे. हे कार्यक्षेत्र तयारी व मागोवा ठेवण्यास मदत करते; हा वैधानिक लेखापरीक्षण, लेखा प्रमाणपत्र किंवा कायदेशीर अभिप्राय नाही.">Keep a simple handover note: what is complete, what is still open, who owns it, the next action and where the evidence lives. This workspace supports preparation and traceability; it is not a statutory audit, accounting certification or legal opinion.</p>
    </section>
    <section class="grid-cards">
      ${card('Close periods',String(periods.length),'Financial years in workflow')}
      ${card('Selected period',selected?.financial_year||'—',selected?.status||'No period selected')}
      ${card('Open checklist items',String(selectedTasks.filter(t=>!['COMPLETED','NOT_APPLICABLE'].includes(t.status)).length),'Evidence or decision required',selectedTasks.some(t=>!['COMPLETED','NOT_APPLICABLE'].includes(t.status))?'warn':'good')}
      ${card('Automated controls',computed?String(computed.controls.filter(c=>c.status==='PASS').length)+' / '+computed.controls.length:'—','PASS checks only',allControlsPass?'good':'warn')}
    </section>
    <section class="panel">
      <h2>Financial year close register</h2>
      ${table([{label:'Financial year'},{label:'Period'},{label:'Status'},{label:'Open tasks'},{label:'Prepared by'},{label:'Reviewed by'},{label:'Snapshot'}],
        periods.map(p=>[html`<a href="/admin/financial-close?period=${p.id}"><strong>${p.financial_year}</strong></a>`,fmtDate(p.from_on)+' – '+fmtDate(p.to_on),badge(p.status,p.status==='REVIEWED'?'good':p.status==='READY_FOR_REVIEW'?'warn':'muted'),String(p.open_tasks),p.creator,p.reviewer||'—',p.snapshot_hash?p.snapshot_hash.slice(0,12)+'…':'Not prepared']),
        {empty:'No financial close periods yet.'})}
      ${editable?form({action:'/admin/financial-close',csrf:r.csrf,submit:'Create financial year close',body:html`
        ${field({label:'Financial year (example 2026-27)',name:'financial_year',required:true,placeholder:'2026-27'})}
      `}) : ''}
    </section>
    ${selected?html`
      <section class="panel">
        <h2>Selected close · ${selected.financial_year}</h2>
        <p class="muted">Prepared by ${selected.creator} · Status ${selected.status}${selected.reviewed_at?' · Reviewed '+fmtDate(selected.reviewed_at.slice(0,10)) : ''}</p>
        <h3>Automated reconciliation & readiness controls</h3>
        <p class="muted">These are rule-based checks on records currently entered. NOT STARTED means source data is absent, not that the control passed.</p>
        ${table([{label:'Control'},{label:'Result'},{label:'Records / exceptions'},{label:'Interpretation'},{label:'Source'}],
          computed.controls.map(c=>[c.title,badge(c.status,c.status==='PASS'?'good':c.status==='EXCEPTION'?'bad':'muted'),String(c.count),c.detail,html`<a href="${c.href}">Open source ↗</a>`]),
          {empty:'No controls configured.'})}
        <h3>Audit & AGM evidence index</h3>
        <p class="muted">This index separates recorded references from missing sources and matters requiring professional confirmation. A recorded reference is not proof that a document is authentic, complete or legally applicable.</p>
        ${table([{label:'Evidence area'},{label:'Index status'},{label:'Records'},{label:'Exceptions'},{label:'Evidence reference'},{label:'Source'}],
          evidenceIndex.map(item=>[html`<strong>${item.title}</strong><br><small>${item.interpretation}</small>`,badge(item.status,item.status==='REFERENCE_RECORDED'?'good':item.status==='NOT_APPLICABLE_RECORDED'?'muted':'warn'),item.record_count===null?'Not established':String(item.record_count),item.exception_count===null?'—':String(item.exception_count),item.evidence_reference||'Not recorded',html`<a href="${item.source_route}">Open source ↗</a>`]),
          {empty:'No evidence index is available.'})}
        <h3>Manual close checklist</h3>
        ${table([{label:'Task'},{label:'Owner'},{label:'Due'},{label:'Status'},{label:'Evidence / note'},{label:'Update'}],
          selectedTasks.map(t=>[html`<strong>${t.title}</strong><br><small>${t.description}</small>`,t.owner_name||'Unassigned',t.due_on?fmtDate(t.due_on):'—',badge(t.status,t.status==='COMPLETED'?'good':t.status==='NOT_APPLICABLE'?'muted':'warn'),(t.evidence_reference||'—')+' · '+(t.completion_note||''),editable&&!['REVIEWED','READY_FOR_REVIEW'].includes(selected.status)?form({action:`/admin/financial-close/tasks/${t.id}`,csrf:r.csrf,submit:'Save',body:html`
            ${field({label:'Owner',name:'owner_user_id',type:'select',value:t.owner_user_id||'',options:[{value:'',label:'Unassigned'},...officers.map(o=>({value:o.id,label:o.name+' · '+o.role}))]})}
            ${field({label:'Due date',name:'due_on',type:'date',value:t.due_on||''})}
            ${field({label:'Status',name:'status',type:'select',value:t.status,options:['OPEN','IN_PROGRESS','COMPLETED','NOT_APPLICABLE'].map(x=>({value:x,label:x.replaceAll('_',' ')}))})}
            ${field({label:'Evidence reference',name:'evidence_reference',value:t.evidence_reference||''})}
            ${field({label:'Completion note / N.A. reason',name:'completion_note',type:'textarea',value:t.completion_note||''})}
          ` }):'—']),
          {empty:'No checklist items.'})}
        ${editable&&['IN_PROGRESS','REOPENED'].includes(selected.status)?html`
          <form class="form" method="post" action="/admin/financial-close/${selected.id}/snapshot"><input type="hidden" name="_csrf" value="${r.csrf}"><button type="submit">Prepare immutable readiness snapshot</button></form>
        `:''}
        ${selected.snapshot_hash?html`<p class="notice">Snapshot hash: <code>${selected.snapshot_hash}</code> · Captured ${fmtDate(selected.snapshot_at.slice(0,10))}. Any new review must refer to this exact snapshot.</p><p><a class="button" href="/admin/financial-close/${selected.id}/export">Download immutable evidence snapshot (JSON) ↗</a> <a class="button secondary" href="/admin/financial-close/${selected.id}/report">Download printable evidence pack (HTML) ↗</a></p>`:''}
        ${reviewer&&selected.status==='READY_FOR_REVIEW'&&selected.created_by!==r.user.id?form({action:`/admin/financial-close/${selected.id}/review`,csrf:r.csrf,submit:'Record independent close review',body:html`
          ${field({label:'Decision',name:'decision',type:'select',options:[{value:'REVIEWED',label:'Reviewed — controls and evidence reviewed'},{value:'RETURNED',label:'Return for correction / further evidence'}]})}
          ${field({label:'Review note',name:'review_note',type:'textarea',required:true})}
        ` }):''}
        ${selected.status==='REVIEWED'&&can(r.user,'financial.close.reopen')?form({action:`/admin/financial-close/${selected.id}/reopen`,csrf:r.csrf,submit:'Reopen close workflow',body:html`
          ${field({label:'Reason for reopening',name:'reason',type:'textarea',required:true})}
        ` }):''}
      </section>
    `:''}
    <p class="notice">This is a year-end readiness and evidence-pack workflow, not a ledger lock, accounting close entry, statutory audit, tax return or certification. It does not prove source completeness, opening/closing bank balances, GST/TDS correctness or legal compliance. A CA / appointed auditor must independently validate schedules and sign their own reports.</p>
  `});
}
function createPeriod(r){
  requireUser(r,'financial.close.manage');
  const fy=text(r.fields.financial_year,7),startMonth=Number(r.c.rules.fy_start_month||4),dates=periodDates(fy,startMonth);
  if(!dates)throw new UserError('Enter a valid financial year such as 2026-27.');
  if(one(r.c.db,'SELECT id FROM financial_close_periods WHERE financial_year=?',fy))throw new UserError('This financial year already has a close workflow.');
  const now=new Date().toISOString();
  transaction(r.c.db,()=>{
    const saved=run(r.c.db,'INSERT INTO financial_close_periods(financial_year,from_on,to_on,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?)',fy,dates.from,dates.to,r.user.id,now,now);
    for(const [code,title,description] of TASKS)run(r.c.db,'INSERT INTO financial_close_tasks(period_id,task_code,title,description,updated_at) VALUES(?,?,?,?,?)',saved.lastId,code,title,description,now);
    appendAudit(r.c.db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_PERIOD_CREATED',entity:'financial_close_periods',entityId:saved.lastId,payload:{financial_year:fy,from_on:dates.from,to_on:dates.to,task_count:TASKS.length}});
  });
  flashRedirect(r,'/admin/financial-close','ok','Financial year close workspace created with a 12-point checklist.');
}
function updateTask(r){
  requireUser(r,'financial.close.manage');
  const db=r.c.db,id=idParam(r.params.id),task=one(db,'SELECT t.*,p.status period_status FROM financial_close_tasks t JOIN financial_close_periods p ON p.id=t.period_id WHERE t.id=?',id);
  if(!task||!['IN_PROGRESS','REOPENED'].includes(task.period_status))throw new UserError('This close task is not editable in the current period status.');
  const ownerId=r.fields.owner_user_id?idParam(r.fields.owner_user_id):null,due=optionalDate(r.fields.due_on,'Task due date'),status=text(r.fields.status,20),evidence=text(r.fields.evidence_reference,240),note=text(r.fields.completion_note,1200);
  if(!['OPEN','IN_PROGRESS','COMPLETED','NOT_APPLICABLE'].includes(status))throw new UserError('Choose a valid task status.');
  if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))throw new UserError('Enter a valid due date.');
  if(ownerId&&!one(db,"SELECT id FROM users WHERE id=? AND active=1 AND role!='MEMBER'",ownerId))throw new UserError('Choose an active committee officer.');
  if(['COMPLETED','NOT_APPLICABLE'].includes(status)&&!note)throw new UserError('A completion note or not-applicable reason is required.');
  if(status==='COMPLETED'&&!evidence)throw new UserError('A document or ledger evidence reference is required to complete this task.');
  transaction(db,()=>{
    run(db,'UPDATE financial_close_tasks SET owner_user_id=?,due_on=?,status=?,evidence_reference=?,completion_note=?,updated_by=?,updated_at=? WHERE id=?',ownerId,due||null,status,evidence||null,note||null,r.user.id,new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_TASK_UPDATED',entity:'financial_close_tasks',entityId:id,payload:{period_id:task.period_id,status,owner_user_id:ownerId,evidence_reference:evidence}});
  });
  flashRedirect(r,'/admin/financial-close?period='+task.period_id,'ok','Close checklist item updated.');
}
function prepareSnapshot(r){
  requireUser(r,'financial.close.manage');
  const db=r.c.db,id=idParam(r.params.id),period=one(db,'SELECT * FROM financial_close_periods WHERE id=?',id);
  if(!period||!['IN_PROGRESS','REOPENED'].includes(period.status))throw new UserError('This close period is not open for snapshot preparation.');
  const taskRows=many(db,'SELECT task_code,status,evidence_reference,completion_note,owner_user_id,due_on FROM financial_close_tasks WHERE period_id=?',id);
  if(!taskRows.length||taskRows.some(t=>!['COMPLETED','NOT_APPLICABLE'].includes(t.status)))throw new UserError('Complete or document every checklist item before preparing the snapshot.');
  const result=controls(db,period);
  const blockers=result.controls.filter(c=>c.status!=='PASS');
  if(blockers.length)throw new UserError('Snapshot blocked by '+blockers.length+' automated control(s): '+blockers.map(x=>x.title+' ['+x.status+']').join('; '));
  const evidenceIndex=buildEvidenceIndex(taskRows,result.summary);
  const payload={financial_year:period.financial_year,from_on:period.from_on,to_on:period.to_on,captured_at:new Date().toISOString(),summary:result.summary,controls:result.controls,tasks:taskRows,evidence_index:evidenceIndex};
  const json=JSON.stringify(payload),hash=createHash('sha256').update(json).digest('hex');
  transaction(db,()=>{
    run(db,"UPDATE financial_close_periods SET status='READY_FOR_REVIEW',snapshot_json=?,snapshot_hash=?,snapshot_at=?,updated_at=? WHERE id=?",json,hash,payload.captured_at,payload.captured_at,id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_SNAPSHOT_PREPARED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,snapshot_hash:hash,control_count:result.controls.length}});
  });
  flashRedirect(r,'/admin/financial-close?period='+id,'ok','Readiness snapshot prepared. It is awaiting an independent reviewer.');
}
function reviewSnapshot(r){
  requireUser(r,'financial.close.review');
  const db=r.c.db,id=idParam(r.params.id),decision=text(r.fields.decision,20),note=text(r.fields.review_note,2000);
  const period=one(db,'SELECT * FROM financial_close_periods WHERE id=?',id);
  if(!period||period.status!=='READY_FOR_REVIEW'||!period.snapshot_hash)throw new UserError('This period is not awaiting review.');
  if(period.created_by===r.user.id)throw new UserError('The period maker cannot review their own close snapshot.');
  const actualHash=createHash('sha256').update(period.snapshot_json||'').digest('hex');
  if(actualHash!==period.snapshot_hash)throw new UserError('Snapshot integrity check failed. Do not approve; reopen the record for technical investigation.');
  if(!['REVIEWED','RETURNED'].includes(decision)||!note)throw new UserError('Choose a review decision and enter the review note.');
  transaction(db,()=>{
    const now=new Date().toISOString();
    run(db,'INSERT INTO financial_close_reviews(period_id,snapshot_hash,reviewer_id,decision,review_note,created_at) VALUES(?,?,?,?,?,?)',id,period.snapshot_hash,r.user.id,decision,note,now);
    run(db,'UPDATE financial_close_periods SET status=?,reviewed_by=?,reviewed_at=?,review_note=?,updated_at=? WHERE id=?',decision==='REVIEWED'?'REVIEWED':'REOPENED',r.user.id,now,note,now,id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_REVIEW_RECORDED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,decision,snapshot_hash:period.snapshot_hash}});
  });
  flashRedirect(r,'/admin/financial-close?period='+id,'ok',decision==='REVIEWED'?'Independent review recorded. This is not a statutory audit opinion.':'Close returned for correction; the previous snapshot remains in the review history.');
}
function exportSnapshot(r){
  requireUser(r,'admin.view');
  const db=r.c.db,id=idParam(r.params.id);
  const period=one(db,'SELECT * FROM financial_close_periods WHERE id=?',id);
  if(!period||!period.snapshot_json||!period.snapshot_hash)throw new HttpError(404,'Readiness snapshot not found.');
  const actualHash=createHash('sha256').update(period.snapshot_json).digest('hex');
  if(actualHash!==period.snapshot_hash)throw new HttpError(409,'Snapshot integrity check failed. Do not export this record; ask the technical operator to investigate.');
  let snapshot;
  try{snapshot=JSON.parse(period.snapshot_json);}catch{throw new HttpError(409,'Snapshot content is not valid JSON. Do not export this record.');}
  const payload=JSON.stringify({snapshot_hash:period.snapshot_hash,snapshot},null,2);
  appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_SNAPSHOT_EXPORTED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,snapshot_hash:period.snapshot_hash,format:'JSON'}});
  sendDownload(r.res,{buffer:Buffer.from(payload,'utf8'),contentType:'application/json; charset=utf-8',filename:'clearblock-financial-close-'+period.financial_year+'.json'});
}
function exportEvidenceReport(r){
  requireUser(r,'admin.view');
  const db=r.c.db,id=idParam(r.params.id);
  const period=one(db,'SELECT * FROM financial_close_periods WHERE id=?',id);
  if(!period||!period.snapshot_json||!period.snapshot_hash)throw new HttpError(404,'Readiness snapshot not found.');
  const actualHash=createHash('sha256').update(period.snapshot_json).digest('hex');
  if(actualHash!==period.snapshot_hash)throw new HttpError(409,'Snapshot integrity check failed. Do not export this record; ask the technical operator to investigate.');
  let snapshot;
  try{snapshot=JSON.parse(period.snapshot_json);}catch{throw new HttpError(409,'Snapshot content is not valid JSON. Do not export this record.');}
  const controlsTable=table([{label:'Control'},{label:'Result'},{label:'Records / exceptions'},{label:'Interpretation'}],
    (snapshot.controls||[]).map(item=>[item.title||item.code,badge(item.status,item.status==='PASS'?'good':item.status==='EXCEPTION'?'bad':'muted'),String(item.count??'—'),item.detail||'—']),
    {empty:'No controls were captured.'});
  const evidenceTable=table([{label:'Evidence area'},{label:'Index status / checklist'},{label:'Records'},{label:'Exceptions'},{label:'Reference'},{label:'Application source'},{label:'Interpretation'}],
    (snapshot.evidence_index||[]).map(item=>[item.title,html`${badge(item.status,item.status==='REFERENCE_RECORDED'?'good':item.status==='NOT_APPLICABLE_RECORDED'?'muted':'warn')}<br><small>Checklist: ${item.task_status||'Not established'}</small>`,item.record_count===null||item.record_count===undefined?'Not established':String(item.record_count),item.exception_count===null||item.exception_count===undefined?'—':String(item.exception_count),item.evidence_reference||'Not recorded',item.source_route||'—',item.interpretation||'—']),
    {empty:'No evidence index was captured.'});
  const taskTable=table([{label:'Checklist item'},{label:'Status'},{label:'Owner ID'},{label:'Due'},{label:'Evidence reference'},{label:'Completion note'}],
    (snapshot.tasks||[]).map(item=>[item.task_code,badge(item.status,item.status==='COMPLETED'?'good':item.status==='NOT_APPLICABLE'?'muted':'warn'),item.owner_user_id||'Unassigned',item.due_on||'—',item.evidence_reference||'Not recorded',item.completion_note||'—']),
    {empty:'No checklist tasks were captured.'});
  const report=html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ClearBlock financial close evidence pack · ${period.financial_year}</title>
<style>
:root{color-scheme:light}body{font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:#17202a;margin:32px auto;padding:0 20px;max-width:1200px}
h1,h2{line-height:1.2}h1{font-size:28px}h2{font-size:20px;margin-top:30px}.muted{color:#586574}
.notice{border:1px solid #b8c4d1;padding:12px;border-radius:6px;background:#f6f8fa;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;margin:12px 0 24px;font-size:13px}th,td{border:1px solid #d7dde4;padding:8px;text-align:left;vertical-align:top}th{background:#f0f3f6}
code{overflow-wrap:anywhere}.disclaimer{border-top:2px solid #d7dde4;padding-top:14px;margin-top:28px}
@media print{body{margin:0;max-width:none;padding:0 8mm}h2{break-after:avoid}tr{break-inside:avoid}a{color:inherit;text-decoration:none}}
</style></head><body>
<header><p class="muted">CLEARBLOCK · SOCIETY FINANCIAL GOVERNANCE</p><h1>Annual financial close evidence pack</h1>
<p><strong>Financial year:</strong> ${period.financial_year} · <strong>Period:</strong> ${period.from_on} to ${period.to_on}</p>
<p><strong>Captured:</strong> ${snapshot.captured_at||period.snapshot_at||'Not recorded'}</p></header>
<p class="notice"><strong>Integrity:</strong> SHA-256 ${period.snapshot_hash}<br>Export verifies that the stored snapshot bytes match this hash before generating this report. This report is a rendering of the immutable JSON snapshot; it does not independently verify source documents.</p>
<h2>Automated controls</h2>${controlsTable}
<h2>Audit & AGM evidence index</h2>${evidenceTable}
<h2>Close checklist</h2>${taskTable}
<h2>Control summary</h2><pre>${JSON.stringify(snapshot.summary||{},null,2)}</pre>
<section class="disclaimer"><strong>Important limitations</strong>
<p>This is a readiness and evidence index, not a statutory audit, accounting certification, tax return, legal opinion, ledger lock or proof of source completeness. A recorded reference does not establish authenticity, completeness, legal effect or accounting treatment. Statutory applicability, filing forms, due dates, registered bye-laws and AGM validity require the appropriate source records and qualified professional confirmation. Unknown or unavailable fields have not been inferred.</p>
<p>Generated by ClearBlock from the saved financial-close snapshot. Snapshot hash: <code>${period.snapshot_hash}</code>.</p></section>
</body></html>`;
  appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_SNAPSHOT_EXPORTED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,snapshot_hash:period.snapshot_hash,format:'HTML'}});
  sendDownload(r.res,{buffer:Buffer.from(report.toString(),'utf8'),contentType:'text/html; charset=utf-8',filename:'clearblock-financial-close-'+period.financial_year+'.html'});
}
function reopenPeriod(r){
  requireUser(r,'financial.close.reopen');
  const db=r.c.db,id=idParam(r.params.id),reason=text(r.fields.reason,1500);
  const period=one(db,'SELECT * FROM financial_close_periods WHERE id=? AND status=\'REVIEWED\'',id);
  if(!period||!reason)throw new UserError('Choose a reviewed period and provide a reopening reason.');
  transaction(db,()=>{
    run(db,"UPDATE financial_close_periods SET status='REOPENED',reopen_reason=?,updated_at=? WHERE id=?",reason,new Date().toISOString(),id);
    appendAudit(db,{actorId:r.user.id,action:'FINANCIAL_CLOSE_REOPENED',entity:'financial_close_periods',entityId:id,payload:{financial_year:period.financial_year,reason}});
  });
  flashRedirect(r,'/admin/financial-close?period='+id,'ok','Close workflow reopened with a recorded reason.');
}
export function financialCloseRoutes(router){
  router.get('/admin/financial-close',closePage)
    .get('/admin/financial-close/:id/export',exportSnapshot)
    .get('/admin/financial-close/:id/report',exportEvidenceReport)
    .post('/admin/financial-close',createPeriod,{back:'/admin/financial-close'})
    .post('/admin/financial-close/tasks/:id',updateTask,{back:'/admin/financial-close'})
    .post('/admin/financial-close/:id/snapshot',prepareSnapshot,{back:'/admin/financial-close'})
    .post('/admin/financial-close/:id/review',reviewSnapshot,{back:'/admin/financial-close'})
    .post('/admin/financial-close/:id/reopen',reopenPeriod,{back:'/admin/financial-close'});
}
