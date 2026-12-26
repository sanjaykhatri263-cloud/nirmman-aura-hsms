import { appendAudit } from './audit.js';
import { many, one } from './db.js';
import { istDate } from './dates.js';
import { badge, card, fmtDate, fmtPeriod, html, inr, table } from './html.js';
import { HttpError, sendDownload } from './http.js';
import { render, requireUser, idParam, toCsv } from './pages/common.js';
import { statementFor } from './payments.js';

function buildStatement(db, flatId) {
  const flat=one(db,'SELECT * FROM flats WHERE id=?',flatId);
  if(!flat) throw new HttpError(404,'Flat not found');
  const openingRows=many(db,`SELECT o.*,maker.name AS maker_name,reviewer.name AS reviewer_name
    FROM opening_balance_records o JOIN users maker ON maker.id=o.created_by
    LEFT JOIN users reviewer ON reviewer.id=o.reviewed_by
    WHERE o.flat_id=? AND o.status='APPROVED' ORDER BY o.as_of_date DESC,o.id DESC`,flatId);
  const cutoff=openingRows[0]?.as_of_date??null;
  const snapshot=cutoff?openingRows.filter(x=>x.as_of_date===cutoff):[];
  const types=['RECEIVABLE','ADVANCE','CREDIT','DEPOSIT_LIABILITY'];
  const opening=Object.fromEntries(types.map(type=>[type,snapshot.filter(x=>x.balance_type===type).reduce((n,x)=>n+x.amount_paise,0)]));
  const missing=types.filter(type=>!snapshot.some(x=>x.balance_type===type));
  const openingEvidence=snapshot.map(x=>[x.balance_type,inr(x.amount_paise),x.evidence_reference+' · '+x.note+' · record #'+x.id+' · submitted by '+x.maker_name+' on '+x.created_at+' · independently reviewed by '+(x.reviewer_name||'not recorded')+' on '+(x.reviewed_at||'not recorded')+' · review: '+(x.review_note||'not recorded')]);
  const duplicate=types.filter(type=>snapshot.filter(x=>x.balance_type===type).length>1);
  const openingNet=opening.RECEIVABLE-opening.ADVANCE-opening.CREDIT;
  const rows=[];
  if(snapshot.length) rows.push({date:cutoff,order:0,id:0,type:'OPENING',reference:'Approved opening snapshot',description:'Receivable '+inr(opening.RECEIVABLE)+'; advance '+inr(opening.ADVANCE)+'; other credit '+inr(opening.CREDIT),debit:Math.max(openingNet,0),credit:Math.max(-openingNet,0),status:'APPROVED',evidence:snapshot.map(x=>x.evidence_reference+' · opening record #'+x.id+' · submitted by '+x.maker_name+' on '+x.created_at+' · reviewed by '+(x.reviewer_name||'not recorded')+' on '+(x.reviewed_at||'not recorded')+' · review: '+(x.review_note||'not recorded')).join('; ')});
  const bills=many(db,`SELECT b.*,COALESCE((SELECT SUM(a.amount_paise) FROM allocations a WHERE a.bill_id=b.id),0) allocated_paise,
    COALESCE((SELECT GROUP_CONCAT(bl.code || ': ' || bl.label || ' (' || printf('%.2f',bl.amount_paise/100.0) || ')','; ') FROM bill_lines bl WHERE bl.bill_id=b.id),'') line_evidence
    FROM bills b WHERE b.flat_id=? AND b.status!='VOID' AND (? IS NULL OR b.issued_on>?) ORDER BY b.issued_on,b.id`,flatId,cutoff,cutoff);
  for(const b of bills) rows.push({date:b.issued_on,order:1,id:b.id,type:'BILL',reference:b.bill_no,description:'Maintenance bill · '+fmtPeriod(b.period)+' · issued '+b.issued_on+' · due '+b.due_on+' · paid '+inr(b.paid_paise)+' of '+inr(b.total_paise),debit:b.total_paise,credit:0,status:b.status,evidence:'Bill record #'+b.id+' · lines: '+(b.line_evidence||'No bill-line breakdown recorded'),allocated:b.allocated_paise,paid:b.paid_paise});
  const payments=many(db,`SELECT p.*,COALESCE((SELECT SUM(a.amount_paise) FROM allocations a WHERE a.payment_id=p.id),0) allocated_paise,
    (SELECT COUNT(*) FROM allocations a WHERE a.payment_id=p.id) allocation_count,
    COALESCE((SELECT GROUP_CONCAT(b.bill_no || ' (' || printf('%.2f',a.amount_paise/100.0) || ')', '; ') FROM allocations a JOIN bills b ON b.id=a.bill_id WHERE a.payment_id=p.id),'') allocation_refs,
    (SELECT l.id FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_line_id,
    (SELECT l.reference FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_reference,
    (SELECT l.transaction_on FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_date,
    (SELECT l.account_label FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_account,
    (SELECT l.description FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_description,
    (SELECT l.credit_paise FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_amount_paise,
    (SELECT l.matched_at FROM bank_statement_lines l WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_matched_at,
    (SELECT u.name FROM bank_statement_lines l JOIN users u ON u.id=l.matched_by WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_matched_by,
    (SELECT b.filename FROM bank_statement_lines l JOIN bank_statement_batches b ON b.id=l.batch_id WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_filename,
    (SELECT b.sha256 FROM bank_statement_lines l JOIN bank_statement_batches b ON b.id=l.batch_id WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_file_sha256,
    (SELECT b.imported_at FROM bank_statement_lines l JOIN bank_statement_batches b ON b.id=l.batch_id WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_imported_at,
    (SELECT u.name FROM bank_statement_lines l JOIN bank_statement_batches b ON b.id=l.batch_id JOIN users u ON u.id=b.imported_by WHERE l.match_type='PAYMENT' AND l.match_id=p.id LIMIT 1) bank_imported_by,
    (SELECT u.name FROM users u WHERE u.id=p.recorded_by) receipt_recorded_by,
    (SELECT GROUP_CONCAT('Allocation #'||a.id||' → '||b.bill_no||' · '||printf('%.2f',a.amount_paise/100.0)||' on '||a.allocated_on,'; ') FROM allocations a JOIN bills b ON b.id=a.bill_id WHERE a.payment_id=p.id) allocation_evidence
    FROM payments p WHERE p.flat_id=? AND p.purpose='MAINTENANCE' AND (? IS NULL OR p.received_on>?) ORDER BY p.received_on,p.id`,flatId,cutoff,cutoff);
  for(const p of payments) rows.push({date:p.received_on,order:2,id:p.id,type:p.status==='BOUNCED'?'REVERSAL':'RECEIPT',reference:p.receipt_no,description:'Maintenance receipt · '+p.mode+' · UTR '+(p.reference||'not supplied')+' · applied '+(p.allocation_refs||'not allocated')+' · advance '+inr(p.unallocated_paise)+' · bank statement '+(p.bank_reference?('matched '+p.bank_reference+' on '+p.bank_date):'not matched'),debit:0,credit:p.status==='CLEARED'?p.amount_paise:0,status:p.status,evidence:'Receipt #'+p.id+' · entered by '+(p.receipt_recorded_by||'not recorded')+' at '+p.created_at+' · '+(p.notes||'no receipt note')+' · allocations: '+(p.allocation_evidence||'none')+' · bank line: '+(p.bank_line_id?'#'+p.bank_line_id+' / '+p.bank_account+' / '+p.bank_date+' / '+p.bank_reference+' / '+inr(p.bank_amount_paise)+' / '+p.bank_filename+' / SHA-256 '+p.bank_file_sha256+' / imported by '+p.bank_imported_by+' on '+p.bank_imported_at+' / matched by '+p.bank_matched_by+' on '+p.bank_matched_at:'no linked bank line'),allocated:p.allocated_paise,unallocated:p.unallocated_paise,amount:p.amount_paise});
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order||a.id-b.id);
  let running=0;
  for(const row of rows){running+=row.debit-row.credit;row.running=running;}
  const issues=[];
  for(const b of bills) if(b.paid_paise!==b.allocated_paise) issues.push('Bill '+b.bill_no+' paid amount differs from its allocation total.');
  for(const p of payments) {
    if(p.status==='CLEARED'&&p.amount_paise!==p.allocated_paise+p.unallocated_paise) issues.push('Receipt '+p.receipt_no+' does not reconcile to allocations plus advance.');
    if(p.status==='BOUNCED'&&(p.allocated_paise!==0||p.unallocated_paise!==0)) issues.push('Reversed receipt '+p.receipt_no+' still has an allocation or advance.');
  }
  if(duplicate.length) issues.push('Multiple approved opening entries exist for '+duplicate.join(', ')+'. Confirm they are distinct components.');
  if(missing.length) issues.push('The latest opening snapshot omits '+missing.join(', ')+'. Missing categories are unknown, not zero.');
  const st=statementFor(db,flatId,istDate());
  const currentAdvance=payments.filter(p=>p.status==='CLEARED').reduce((sum,p)=>sum+p.unallocated_paise,0);
  const deposits=many(db,'SELECT * FROM deposits WHERE flat_id=? ORDER BY received_on DESC,id DESC',flatId);
  const other=many(db,"SELECT * FROM payments WHERE flat_id=? AND purpose='OTHER' AND status='CLEARED' ORDER BY received_on DESC,id DESC",flatId);
  return {flat,cutoff,opening,openingNet,missing,rows,issues,st,deposits,other,running,openingEvidence,currentAdvance};
}

function statementPage(r){
  requireUser(r,'admin.view');
  const d=buildStatement(r.c.db,idParam(r.params.id));
  render(r,{title:'Member financial statement · '+d.flat.wing+'-'+d.flat.number,body:html`
    <p><a href="/admin/member-ledger">← Member Financial 360°</a> · <a href="/admin/flats/${d.flat.id}">Flat 360° dossier</a></p>
    <h1>Financial statement · ${d.flat.wing}-${d.flat.number}</h1>
    <p class="muted">As on ${fmtDate(istDate())} · Read-only · Amounts in INR</p>
    <section class="grid-cards">
      ${card(d.cutoff?'Net maintenance position since approved snapshot':'Recorded maintenance position',inr(d.running),d.cutoff?'Opening date: '+fmtDate(d.cutoff):'No approved historical starting balance',d.running>0?'warn':'good')}
      ${card('Outstanding bills',inr(d.st.totals.outstandingPaise),'Open and part-paid bills')}
      ${card('Unallocated maintenance advance',inr(d.currentAdvance),'New credit since the opening snapshot')}
      ${card('Deposits currently held',inr(d.st.totals.depositsHeldPaise),'Separate liability; never offset')}
    </section>
    <section class="notice">
      <h2>How the balance works</h2>
      <p>Opening receivable + bills raised after the opening date − cleared maintenance receipts after that date. Each receipt is counted once; allocations explain which bills it settled. Deposits and other-purpose receipts are excluded from the maintenance balance.</p>
      <p class="muted">${d.cutoff?'Latest approved opening snapshot: '+fmtDate(d.cutoff)+'.':'No approved opening snapshot exists. Only transactions entered in this system are shown; this is not a complete historical balance.'} Missing categories are unknown, not assumed to be zero. Older snapshots are not added again.</p>
      <p><a class="button" href="/admin/member-ledger/flat/${d.flat.id}/export">Download CSV statement ↗</a></p>
    </section>
    <h2>Opening snapshot breakdown & approval provenance</h2>
    ${table([{label:'Category'},{label:'Amount',align:'right'},{label:'Source, preparer and independent review'}],d.openingEvidence||[],{empty:'No approved opening snapshot evidence.'})}
    ${table([{label:'Category'},{label:'Amount',align:'right'},{label:'Treatment'}],[
      ['Historical receivable',inr(d.opening.RECEIVABLE),'Increases maintenance balance'],
      ['Member advance',inr(d.opening.ADVANCE),'Reduces maintenance balance'],
      ['Other member credit',inr(d.opening.CREDIT),'Reduces maintenance balance'],
      ['Deposit liability',inr(d.opening.DEPOSIT_LIABILITY),'Separate; never offsets maintenance'],
    ])}
    <h2>Running maintenance statement & source trail</h2>
    ${table([{label:'Date'},{label:'Entry'},{label:'Reference'},{label:'Description'},{label:'Debit',align:'right'},{label:'Credit',align:'right'},{label:'Running balance',align:'right'},{label:'Status'},{label:'Source evidence / allocation / bank import'}],
      d.rows.map(x=>[fmtDate(x.date),x.type,x.reference,x.description,inr(x.debit),inr(x.credit),inr(x.running),badge(x.status,x.status==='CLEARED'||x.status==='APPROVED'||x.status==='PAID'?'good':x.status==='BOUNCED'?'bad':'muted'),x.evidence||'—']),
      {empty:'No bills or maintenance receipts are recorded after the approved opening snapshot.'})}
    <h2>Deposit liability register</h2>
    <p class="muted">Deposits are not maintenance receipts. Current held total above comes from the deposit register and is not offset against maintenance dues.</p>
    ${table([{label:'Deposit type'},{label:'Received'},{label:'Amount',align:'right'},{label:'Status'},{label:'Receipt'}],d.deposits.map(x=>[x.kind.replaceAll('_',' '),fmtDate(x.received_on),inr(x.amount_paise),badge(x.status,x.status==='HELD'||x.status==='REFUND_PENDING'?'warn':x.status==='REFUNDED'?'good':'muted'),x.payment_id?'Receipt #'+x.payment_id:'—']),{empty:'No deposit records.'})}
    <h2>Other-purpose receipts (excluded from maintenance)</h2>
    ${table([{label:'Receipt'},{label:'Date'},{label:'Amount',align:'right'},{label:'Reference'}],d.other.map(x=>[x.receipt_no,fmtDate(x.received_on),inr(x.amount_paise),x.reference||'—']),{empty:'No other-purpose receipts.'})}
    <h2>Reconciliation checks</h2>
    ${d.issues.length?html`<section class="notice"><h3>Review required · ${d.issues.length}</h3><ul>${d.issues.map(x=>html`<li>${x}</li>`)}</ul><p class="muted">No records have been changed. Investigate source evidence before correcting anything.</p></section>`:html`<p>${badge('Selected checks pass','good')} Selected bill allocations and receipt balances reconcile. This does not certify source completeness or the account.</p>`}
    <p class="muted">Internal operational statement only; not a statutory ledger, audited account, legal demand or CA certification. Verify opening schedules, bank evidence and accounting treatment with the society's CA/auditor.</p>
  `});
}

function exportStatement(r){
  requireUser(r,'admin.view');
  const d=buildStatement(r.c.db,idParam(r.params.id));
  const csv=toCsv(['Date','Entry type','Reference','Description','Debit INR','Credit INR','Running balance INR','Status','Source evidence / allocation / bank import'],d.rows.map(x=>[x.date,x.type,x.reference,x.description,(x.debit/100).toFixed(2),(x.credit/100).toFixed(2),(x.running/100).toFixed(2),x.status,x.evidence||'']));
  appendAudit(r.c.db,{actorId:r.user.id,action:'MEMBER_LEDGER_EXPORTED',entity:'flats',entityId:d.flat.id,payload:{rows:d.rows.length,asOf:istDate(),snapshotDate:d.cutoff}});
  sendDownload(r.res,{buffer:Buffer.from('\uFEFF'+csv,'utf8'),contentType:'text/csv; charset=utf-8',filename:'member-ledger-'+d.flat.wing+'-'+d.flat.number+'-'+istDate()+'.csv'});
}

export function memberLedgerStatementRoutes(router){
  router.get('/admin/member-ledger/flat/:id',statementPage)
    .get('/admin/member-ledger/flat/:id/export',exportStatement);
}
