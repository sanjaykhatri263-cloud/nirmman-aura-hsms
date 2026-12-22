import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { istDate } from './dates.js';
import { badge, card, field, fmtDate, fmtPeriod, form, html, inr, table } from './html.js';
import { flashRedirect, idParam, parseRupees, render, requireUser, text, UserError, validDate } from './pages/common.js';

/**
 * Opening balances are historical evidence records, not cash receipts and not bill payments.
 * They remain separate from the operational payment/billing tables. A second officer must
 * review each record; approved records are immutable in this first release.
 */
function page(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const rows = many(db, `
    SELECT o.*, f.wing, f.number, maker.name AS maker_name, reviewer.name AS reviewer_name
      FROM opening_balance_records o
      JOIN flats f ON f.id = o.flat_id
      JOIN users maker ON maker.id = o.created_by
      LEFT JOIN users reviewer ON reviewer.id = o.reviewed_by
     ORDER BY CASE o.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
              o.as_of_date DESC, f.wing, f.number, o.id DESC
  `);
  const totals = many(db, `
    SELECT balance_type, status, COALESCE(SUM(amount_paise),0) AS amount, COUNT(*) AS count
      FROM opening_balance_records GROUP BY balance_type,status
  `);
  const sum = (type, status) => totals.find(x => x.balance_type === type && x.status === status)?.amount ?? 0;
  const pending = rows.filter(x => x.status === 'PENDING').length;
  const flats = many(db, 'SELECT id, wing, number FROM flats WHERE active=1 ORDER BY wing,length(number),number');
  const canCreate = can(r.user, 'ledger.manage');
  const canReview = can(r.user, 'ledger.review');

  render(r, {
    title: 'Member Financial 360°',
    body: html`
      <h1>Member Financial 360°</h1>
      <p class="muted">Historical opening balances are recorded separately from current bills and receipts. Nothing on this page creates a receipt, changes a bill, or moves money.</p>
      <section class="grid-cards" aria-label="Opening balance overview">
        ${card('Pending verification', String(pending), 'Awaiting an independent officer', pending ? 'warn' : 'good')}
        ${card('Approved receivables', inr(sum('RECEIVABLE','APPROVED')), 'Historical amount claimed due')}
        ${card('Approved advances', inr(sum('ADVANCE','APPROVED')), 'Member credit held')}
        ${card('Deposits held', inr(sum('DEPOSIT_LIABILITY','APPROVED')), 'Separate liability; never netted')}
      </section>
      <section class="notice">
        <h2>Important accounting boundary</h2>
        <p>Opening balances must be supported by a flat-wise statement and source evidence as at the stated date. Receivables, member advances, deposits and credits are shown separately. Do not treat an opening balance as fresh cash received, a legal ownership determination, or a CA-certified ledger.</p>
      </section>
      ${canCreate ? html`
        <h2>Register a historical opening balance</h2>
        ${form({
          action: '/admin/member-ledger/opening-balances',
          csrf: r.csrf,
          submit: 'Submit for independent review',
          body: html`
            ${field({label:'Flat',name:'flat_id',type:'select',required:true,options:[{value:'',label:'Choose a flat'},...flats.map(f=>({value:f.id,label:`${f.wing}-${f.number}`}))]})}
            ${field({label:'Balance category',name:'balance_type',type:'select',required:true,options:[
              {value:'RECEIVABLE',label:'Historical maintenance receivable (member owes society)'},
              {value:'ADVANCE',label:'Member advance / credit held by society'},
              {value:'DEPOSIT_LIABILITY',label:'Deposit liability held for member'},
              {value:'CREDIT',label:'Other approved member credit'},
            ]})}
            ${field({label:'Amount (₹)',name:'amount',required:true,placeholder:'e.g. 12500.00'})}
            ${field({label:'Balance as at',name:'as_of_date',type:'date',required:true})}
            ${field({label:'Source / evidence reference',name:'evidence_reference',required:true,placeholder:'Signed flat-wise statement, audited schedule, receipt bundle reference…'})}
            ${field({label:'Explanation',name:'note',type:'textarea',required:true,rows:3,help:'Explain the calculation and period covered. Do not enter Aadhaar, PAN, passwords or bank credentials.'})}
          `
        })}
      ` : ''}
      <h2>Historical balance register</h2>
      ${table(
        [{label:'Flat'},{label:'As at'},{label:'Category'},{label:'Amount',align:'right'},{label:'Status'},{label:'Evidence / explanation'},{label:'Entered by'},{label:'Reviewed by'}],
        rows.map(x=>[
          `${x.wing}-${x.number}`,fmtDate(x.as_of_date),
          ({RECEIVABLE:'Receivable',ADVANCE:'Advance / credit',DEPOSIT_LIABILITY:'Deposit liability',CREDIT:'Other credit'})[x.balance_type],
          inr(x.amount_paise),
          badge(x.status==='APPROVED'?'Approved':x.status==='PENDING'?'Pending':'Rejected',x.status==='APPROVED'?'good':x.status==='PENDING'?'warn':'muted'),
          html`<strong>${x.evidence_reference}</strong><br><span class="muted">${x.note}</span>`,
          x.maker_name,x.reviewer_name ?? '—'
        ]),
        {empty:'No historical opening balances have been entered. An empty register does not mean every flat has a zero balance.'}
      )}
      ${canReview ? html`
        <h2>Independent review queue</h2>
        ${rows.filter(x=>x.status==='PENDING').length ? html`
          ${rows.filter(x=>x.status==='PENDING').map(x=>html`
            <article class="action-card">
              <div><strong>${x.wing}-${x.number} · ${x.balance_type}</strong> · ${inr(x.amount_paise)}
                <p class="muted">As at ${fmtDate(x.as_of_date)} · entered by ${x.maker_name}</p>
                <p>${x.evidence_reference}<br>${x.note}</p>
              </div>
              <div class="stack">
                ${form({action:`/admin/member-ledger/opening-balances/${x.id}/review`,csrf:r.csrf,submit:'Approve record',body:html`
                  <input type="hidden" name="decision" value="APPROVED">
                  ${field({label:'Review note / evidence checked',name:'review_note',required:true,placeholder:'Checked against source schedule…'})}
                `})}
                ${form({action:`/admin/member-ledger/opening-balances/${x.id}/review`,csrf:r.csrf,submit:'Reject record',body:html`
                  <input type="hidden" name="decision" value="REJECTED">
                  ${field({label:'Reason for rejection',name:'review_note',required:true,placeholder:'Explain what is missing or incorrect…'})}
                `})}
              </div>
            </article>
          `)}
        ` : html`<p class="muted">No opening-balance records are waiting for review.</p>`}
      ` : ''}
      <p class="muted">Approved records are immutable. Corrections require a new, separately evidenced adjustment workflow. Independent approval is a system control, not a substitute for CA review or statutory accounting treatment.</p>
    `
  });
}

function createOpeningBalance(r) {
  requireUser(r, 'ledger.manage');
  const db = r.c.db;
  const flatId = Number(r.fields.flat_id);
  const flat = Number.isSafeInteger(flatId) && flatId > 0 ? one(db,'SELECT id FROM flats WHERE id=? AND active=1',flatId) : null;
  if (!flat) throw new UserError('Choose an active flat.');
  const type = text(r.fields.balance_type,24);
  if (!['RECEIVABLE','ADVANCE','DEPOSIT_LIABILITY','CREDIT'].includes(type)) throw new UserError('Choose a valid balance category.');
  const amount = parseRupees(r.fields.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new UserError('Enter a positive amount in rupees.');
  const asOf = validDate(r.fields.as_of_date);
  if (!asOf || asOf > istDate()) throw new UserError('Choose a valid past or current as-of date.');
  const evidence = text(r.fields.evidence_reference,180).trim();
  const note = text(r.fields.note,1000).trim();
  if (evidence.length < 5 || note.length < 10) throw new UserError('Add a meaningful source reference and explanation.');
  const id = transaction(db,()=>{
    const {lastId} = run(db,`INSERT INTO opening_balance_records
      (flat_id,balance_type,amount_paise,as_of_date,evidence_reference,note,status,created_by,created_at)
      VALUES (?,?,?,?,?,?,'PENDING',?,?)`,
      flatId,type,amount,asOf,evidence,note,r.user.id,new Date().toISOString());
    appendAudit(db,{actorId:r.user.id,action:'OPENING_BALANCE_SUBMITTED',entity:'opening_balance_records',entityId:lastId,payload:{flatId,balanceType:type,amountPaise:amount,asOfDate:asOf,evidenceReference:evidence}});
    return lastId;
  });
  flashRedirect(r,'/admin/member-ledger','ok',`Opening balance #${id} submitted for independent review. It has not changed the member's live account.`);
}

function reviewOpeningBalance(r) {
  requireUser(r,'ledger.review');
  const db=r.c.db;
  const id=idParam(r.params.id);
  const decision=text(r.fields.decision,12);
  const note=text(r.fields.review_note,500).trim();
  if (!['APPROVED','REJECTED'].includes(decision)) throw new UserError('Choose approve or reject.');
  if (note.length < 5) throw new UserError('Enter a review note of at least 5 characters.');
  transaction(db,()=>{
    const row=one(db,'SELECT * FROM opening_balance_records WHERE id=?',id);
    if (!row) throw new UserError('Opening balance record not found.');
    if (row.status!=='PENDING') throw new UserError('This record has already been reviewed.');
    if (row.created_by===r.user.id) throw new UserError('A person cannot review their own opening-balance submission.');
    run(db,'UPDATE opening_balance_records SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=? AND status=?',decision,r.user.id,new Date().toISOString(),note,id,'PENDING');
    appendAudit(db,{actorId:r.user.id,action:decision==='APPROVED'?'OPENING_BALANCE_APPROVED':'OPENING_BALANCE_REJECTED',entity:'opening_balance_records',entityId:id,payload:{decision,reviewNote:note}});
  });
  flashRedirect(r,'/admin/member-ledger','ok',decision==='APPROVED'?'Opening balance approved as a historical evidence record. No receipt or bill was created.':'Opening balance rejected. No live financial record was changed.');
}


/**
 * Read-only collection ageing built from recorded bill balances. It deliberately does not
 * infer legal liability, add interest, send reminders, or mutate bills/payments.
 */
function collectionsAgeingPage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const today = istDate();
  const rows = many(db, `
    SELECT b.id,b.bill_no,b.period,b.issued_on,b.due_on,b.total_paise,b.paid_paise,f.id AS flat_id,
           (b.total_paise-b.paid_paise) AS outstanding_paise,
           f.wing,f.number,
           COALESCE((SELECT group_concat(u.name, ', ') FROM users u
                     WHERE u.flat_id=f.id AND u.active=1 AND u.role='MEMBER'),'—') AS member_names,
           CAST(julianday(?) - julianday(b.due_on) AS INTEGER) AS days_overdue
      FROM bills b JOIN flats f ON f.id=b.flat_id
     WHERE b.status!='VOID' AND b.total_paise>b.paid_paise
     ORDER BY days_overdue DESC,f.wing,f.number,b.due_on
     LIMIT 2000
  `, today);
  const buckets = [
    {key:'CURRENT',label:'Not yet due',test:x=>x.days_overdue<=0},
    {key:'D1_30',label:'1–30 days',test:x=>x.days_overdue>=1&&x.days_overdue<=30},
    {key:'D31_60',label:'31–60 days',test:x=>x.days_overdue>=31&&x.days_overdue<=60},
    {key:'D61_90',label:'61–90 days',test:x=>x.days_overdue>=61&&x.days_overdue<=90},
    {key:'D90_PLUS',label:'Over 90 days',test:x=>x.days_overdue>90},
  ];
  const totals = buckets.map(b=>({...b,count:0,amount:0,flats:new Set()}));
  for (const row of rows) {
    const bucket=totals.find(x=>x.test(row));
    if(bucket){bucket.count++;bucket.amount+=row.outstanding_paise;bucket.flats.add(row.wing+'-'+row.number);}
  }
  const totalOutstanding=rows.reduce((s,x)=>s+x.outstanding_paise,0);
  const overdue=rows.filter(x=>x.days_overdue>0);
  const overdueAmount=overdue.reduce((s,x)=>s+x.outstanding_paise,0);
  const flatCount=new Set(rows.map(x=>x.wing+'-'+x.number)).size;
  render(r,{
    title:'Collections & ageing intelligence',
    body:html`
      <header class="page-heading">
        <p class="eyebrow">MEMBER FINANCIAL 360° · COLLECTIONS CONTROL</p>
        <h1>Collections & ageing intelligence</h1>
        <p class="muted">A read-only view of recorded unpaid bill balances, grouped by due-date ageing. Start with the oldest exposure, open the source statement, then verify the receipt and bank evidence before contacting anyone.</p>
        <p><a class="button" href="/admin/member-ledger">← Member Financial 360°</a></p>
      </header>
      <section class="grid-cards">
        ${card('Recorded outstanding',inr(totalOutstanding),rows.length+' unpaid bill lines')}
        ${card('Past due',inr(overdueAmount),overdue.length+' overdue bill lines',overdue.length?'warn':'good')}
        ${card('Flats with unpaid bills',String(flatCount),'Based on recorded bills only')}
        ${card('Oldest overdue',overdue.length?Math.max(...overdue.map(x=>x.days_overdue))+' days':'—','Due-date age, not a legal notice')}
      </section>
      <section class="panel">
        <h2>Ageing distribution</h2>
        <p class="muted">Amounts are calculated as bill total less recorded paid amount. No additional interest or penalties are calculated here.</p>
        ${table([{label:'Age bucket'},{label:'Bill lines',align:'right'},{label:'Flats',align:'right'},{label:'Recorded balance',align:'right'}],
          totals.map(x=>[x.label,String(x.count),String(x.flats.size),inr(x.amount)]),
          {empty:'No outstanding bills are recorded.'})}
      </section>
      <section class="panel">
        <h2>Priority follow-up queue</h2>
        <p class="muted">Oldest due dates first. A member name is a linked login label, not proof of ownership or sole liability.</p>
        ${table([{label:'Flat'},{label:'Linked member login(s)'},{label:'Bill / period'},{label:'Due date'},{label:'Age'},{label:'Outstanding',align:'right'},{label:'Source'}],
          rows.map(x=>[
            x.wing+'-'+x.number,x.member_names,x.bill_no+' / '+x.period,fmtDate(x.due_on),
            x.days_overdue>0?x.days_overdue+' days overdue':'Not yet due',inr(x.outstanding_paise),
            html`<a href="/admin/member-ledger/flat/${x.flat_id}">Open statement</a>`
          ]),
          {empty:'No unpaid bill balances found in the recorded bill register.'})}
      </section>
      <section class="notice">
        <h2>Before taking collection action</h2>
        <ul>
          <li>Check whether a receipt is awaiting entry, allocation, bank clearance or reversal.</li>
          <li>Check approved opening balances separately; this report does not silently net historical snapshots.</li>
          <li>Review disputes, approved credits, applicable bye-laws and the society's CA-approved interest policy.</li>
          <li>Do not treat a linked login name or an ageing bucket as proof of legal ownership, demand validity or default.</li>
        </ul>
        <p class="muted">This is an operational prioritisation report, not a statutory demand notice, certified ledger or legal conclusion. No reminders are sent and no records are changed.</p>
      </section>
    `
  });
}


/**
 * Period-based billing realization, using the bill register's recorded paid_paise.
 * This is not cash-receipt timing, bank reconciliation, or a collection forecast.
 */
function collectionPerformancePage(r) {
  requireUser(r,'admin.view');
  const db=r.c.db;
  const months=many(db,`
    SELECT period,COUNT(*) AS bill_count,COUNT(DISTINCT flat_id) AS flat_count,
           COALESCE(SUM(total_paise),0) AS billed_paise,
           COALESCE(SUM(paid_paise),0) AS recorded_paid_paise,
           COALESCE(SUM(total_paise-paid_paise),0) AS outstanding_paise
      FROM bills WHERE status!='VOID'
     GROUP BY period ORDER BY period DESC LIMIT 18
  `).reverse();
  const totalBilled=months.reduce((s,x)=>s+x.billed_paise,0);
  const totalPaid=months.reduce((s,x)=>s+x.recorded_paid_paise,0);
  const totalOutstanding=months.reduce((s,x)=>s+x.outstanding_paise,0);
  const rate=totalBilled>0?Math.round(totalPaid*100/totalBilled):0;
  const due=one(db,`SELECT COALESCE(SUM(total_paise-paid_paise),0) AS amount,COUNT(*) AS n
    FROM bills WHERE status!='VOID' AND due_on<? AND total_paise>paid_paise`,istDate());
  render(r,{title:'Collection performance intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">FINANCIAL INTELLIGENCE · BILLING REALISATION</p>
      <h1>Collection performance intelligence</h1>
      <p class="muted">A period-by-period view of billed value and the amount recorded as paid against those bills. It helps the committee spot trends; it does not predict future collections.</p>
      <p><a class="button" href="/admin/collections-ageing">Open ageing & follow-up queue →</a> <a href="/admin/member-ledger">Member Financial 360°</a></p>
    </header>
    <section class="grid-cards">
      ${card('Billed in displayed periods',inr(totalBilled),months.length+' billing periods')}
      ${card('Recorded as paid',inr(totalPaid),rate+'% of billed value',rate>=90?'good':rate>=70?'warn':'bad')}
      ${card('Recorded unpaid balance',inr(totalOutstanding),'Across displayed billing periods',totalOutstanding?'warn':'good')}
      ${card('Past-due bill exposure',inr(due.amount),due.n+' overdue bill lines','warn')}
    </section>
    <section class="panel">
      <h2>Monthly realisation trend</h2>
      <p class="muted">Paid percentage = sum of bill paid_paise ÷ sum of bill total_paise for that billing month. The displayed period range is the latest 18 periods with bills.</p>
      ${table([{label:'Billing month'},{label:'Bills',align:'right'},{label:'Flats',align:'right'},{label:'Billed',align:'right'},{label:'Recorded paid',align:'right'},{label:'Outstanding',align:'right'},{label:'Realisation',align:'right'}],
        months.map(x=>[fmtPeriod(x.period),String(x.bill_count),String(x.flat_count),inr(x.billed_paise),inr(x.recorded_paid_paise),inr(x.outstanding_paise),x.billed_paise?Math.round(x.recorded_paid_paise*100/x.billed_paise)+'%':'—']),
        {empty:'No billing periods found. Add verified rates and create bills before using this report.'})}
    </section>
    <section class="notice">
      <h2>How to interpret this safely</h2>
      <ul>
        <li>This is bill-period realisation, not the month in which cash arrived.</li>
        <li>It uses the existing bill register's paid amount; inspect the flat statement and receipt allocations for individual differences.</li>
        <li>A recorded receipt is not necessarily matched to the bank statement.</li>
        <li>Approved historical opening balances are not included in this period trend.</li>
        <li>Do not use this ratio alone to declare a member in default or issue a legal demand.</li>
      </ul>
      <p class="muted">Read-only report. No ledger, bill, receipt, allocation, opening balance or member record is changed.</p>
    </section>
  `});
}

export function memberLedgerRoutes(router) {
  router
    .get('/admin/member-ledger',page)
    .get('/admin/collections-ageing',collectionsAgeingPage)
    .get('/admin/collection-performance',collectionPerformancePage)
    .post('/admin/member-ledger/opening-balances',createOpeningBalance,{back:'/admin/member-ledger'})
    .post('/admin/member-ledger/opening-balances/:id/review',reviewOpeningBalance,{back:'/admin/member-ledger'});
}
