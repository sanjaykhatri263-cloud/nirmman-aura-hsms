import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, inr, table } from './html.js';
import { flashRedirect, idParam, parseRupees, render, requireUser, text, UserError, validDate } from './pages/common.js';

/**
 * Opening balances are historical evidence records, not cash receipts and not bill payments.
 * They remain separate from the operational payment/billing tables. A second officer must
 * review each record; approved records are immutable in this first release.
 */
function page(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const rows = many(db, \`
    SELECT o.*, f.wing, f.number, maker.name AS maker_name, reviewer.name AS reviewer_name
      FROM opening_balance_records o
      JOIN flats f ON f.id = o.flat_id
      JOIN users maker ON maker.id = o.created_by
      LEFT JOIN users reviewer ON reviewer.id = o.reviewed_by
     ORDER BY CASE o.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
              o.as_of_date DESC, f.wing, f.number, o.id DESC
  \`);
  const totals = many(db, \`
    SELECT balance_type, status, COALESCE(SUM(amount_paise),0) AS amount, COUNT(*) AS count
      FROM opening_balance_records GROUP BY balance_type,status
  \`);
  const sum = (type, status) => totals.find(x => x.balance_type === type && x.status === status)?.amount ?? 0;
  const pending = rows.filter(x => x.status === 'PENDING').length;
  const flats = many(db, 'SELECT id, wing, number FROM flats WHERE active=1 ORDER BY wing,length(number),number');
  const canCreate = can(r.user, 'ledger.manage');
  const canReview = can(r.user, 'ledger.review');

  render(r, {
    title: 'Member Financial 360°',
    body: html\`
      <h1>Member Financial 360°</h1>
      <p class="muted">Historical opening balances are recorded separately from current bills and receipts. Nothing on this page creates a receipt, changes a bill, or moves money.</p>
      <section class="grid-cards" aria-label="Opening balance overview">
        \${card('Pending verification', String(pending), 'Awaiting an independent officer', pending ? 'warn' : 'good')}
        \${card('Approved receivables', inr(sum('RECEIVABLE','APPROVED')), 'Historical amount claimed due')}
        \${card('Approved advances', inr(sum('ADVANCE','APPROVED')), 'Member credit held')}
        \${card('Deposits held', inr(sum('DEPOSIT_LIABILITY','APPROVED')), 'Separate liability; never netted')}
      </section>
      <section class="notice">
        <h2>Important accounting boundary</h2>
        <p>Opening balances must be supported by a flat-wise statement and source evidence as at the stated date. Receivables, member advances, deposits and credits are shown separately. Do not treat an opening balance as fresh cash received, a legal ownership determination, or a CA-certified ledger.</p>
      </section>
      \${canCreate ? html\`
        <h2>Register a historical opening balance</h2>
        \${form({
          action: '/admin/member-ledger/opening-balances',
          csrf: r.csrf,
          submit: 'Submit for independent review',
          body: html\`
            \${field({label:'Flat',name:'flat_id',type:'select',required:true,options:[{value:'',label:'Choose a flat'},...flats.map(f=>({value:f.id,label:\`\${f.wing}-\${f.number}\`}))]})}
            \${field({label:'Balance category',name:'balance_type',type:'select',required:true,options:[
              {value:'RECEIVABLE',label:'Historical maintenance receivable (member owes society)'},
              {value:'ADVANCE',label:'Member advance / credit held by society'},
              {value:'DEPOSIT_LIABILITY',label:'Deposit liability held for member'},
              {value:'CREDIT',label:'Other approved member credit'},
            ]})}
            \${field({label:'Amount (₹)',name:'amount',required:true,placeholder:'e.g. 12500.00'})}
            \${field({label:'Balance as at',name:'as_of_date',type:'date',required:true})}
            \${field({label:'Source / evidence reference',name:'evidence_reference',required:true,placeholder:'Signed flat-wise statement, audited schedule, receipt bundle reference…'})}
            \${field({label:'Explanation',name:'note',type:'textarea',required:true,rows:3,help:'Explain the calculation and period covered. Do not enter Aadhaar, PAN, passwords or bank credentials.'})}
          \`
        })}
      \` : ''}
      <h2>Historical balance register</h2>
      \${table(
        [{label:'Flat'},{label:'As at'},{label:'Category'},{label:'Amount',align:'right'},{label:'Status'},{label:'Evidence / explanation'},{label:'Entered by'},{label:'Reviewed by'}],
        rows.map(x=>[
          \`\${x.wing}-\${x.number}\`,fmtDate(x.as_of_date),
          ({RECEIVABLE:'Receivable',ADVANCE:'Advance / credit',DEPOSIT_LIABILITY:'Deposit liability',CREDIT:'Other credit'})[x.balance_type],
          inr(x.amount_paise),
          badge(x.status==='APPROVED'?'Approved':x.status==='PENDING'?'Pending':'Rejected',x.status==='APPROVED'?'good':x.status==='PENDING'?'warn':'muted'),
          html\`<strong>\${x.evidence_reference}</strong><br><span class="muted">\${x.note}</span>\`,
          x.maker_name,x.reviewer_name ?? '—'
        ]),
        {empty:'No historical opening balances have been entered. An empty register does not mean every flat has a zero balance.'}
      )}
      \${canReview ? html\`
        <h2>Independent review queue</h2>
        \${rows.filter(x=>x.status==='PENDING').length ? html\`
          \${rows.filter(x=>x.status==='PENDING').map(x=>html\`
            <article class="action-card">
              <div><strong>\${x.wing}-\${x.number} · \${x.balance_type}</strong> · \${inr(x.amount_paise)}
                <p class="muted">As at \${fmtDate(x.as_of_date)} · entered by \${x.maker_name}</p>
                <p>\${x.evidence_reference}<br>\${x.note}</p>
              </div>
              <div class="stack">
                \${form({action:\`/admin/member-ledger/opening-balances/\${x.id}/review\`,csrf:r.csrf,submit:'Approve record',body:html\`
                  <input type="hidden" name="decision" value="APPROVED">
                  \${field({label:'Review note / evidence checked',name:'review_note',required:true,placeholder:'Checked against source schedule…'})}
                \`})}
                \${form({action:\`/admin/member-ledger/opening-balances/\${x.id}/review\`,csrf:r.csrf,submit:'Reject record',body:html\`
                  <input type="hidden" name="decision" value="REJECTED">
                  \${field({label:'Reason for rejection',name:'review_note',required:true,placeholder:'Explain what is missing or incorrect…'})}
                \`})}
              </div>
            </article>
          \`)}
        \` : html\`<p class="muted">No opening-balance records are waiting for review.</p>\`}
      \` : ''}
      <p class="muted">Approved records are immutable. Corrections require a new, separately evidenced adjustment workflow. Independent approval is a system control, not a substitute for CA review or statutory accounting treatment.</p>
    \`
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
  if (!asOf || asOf > new Date().toISOString().slice(0,10)) throw new UserError('Choose a valid past or current as-of date.');
  const evidence = text(r.fields.evidence_reference,180).trim();
  const note = text(r.fields.note,1000).trim();
  if (evidence.length < 5 || note.length < 10) throw new UserError('Add a meaningful source reference and explanation.');
  const id = transaction(db,()=>{
    const {lastId} = run(db,\`INSERT INTO opening_balance_records
      (flat_id,balance_type,amount_paise,as_of_date,evidence_reference,note,status,created_by,created_at)
      VALUES (?,?,?,?,?,?,'PENDING',?,?)\`,
      flatId,type,amount,asOf,evidence,note,r.user.id,new Date().toISOString());
    appendAudit(db,{actorId:r.user.id,action:'OPENING_BALANCE_SUBMITTED',entity:'opening_balance_records',entityId:lastId,payload:{flatId,balanceType:type,amountPaise:amount,asOfDate:asOf,evidenceReference:evidence}});
    return lastId;
  });
  flashRedirect(r,'/admin/member-ledger','ok',\`Opening balance #\${id} submitted for independent review. It has not changed the member's live account.\`);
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
    run(db,'UPDATE opening_balance_records SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=? AND status=\\'PENDING\\'',decision,r.user.id,new Date().toISOString(),note,id);
    appendAudit(db,{actorId:r.user.id,action:decision==='APPROVED'?'OPENING_BALANCE_APPROVED':'OPENING_BALANCE_REJECTED',entity:'opening_balance_records',entityId:id,payload:{decision,reviewNote:note}});
  });
  flashRedirect(r,'/admin/member-ledger','ok',decision==='APPROVED'?'Opening balance approved as a historical evidence record. No receipt or bill was created.':'Opening balance rejected. No live financial record was changed.');
}

export function memberLedgerRoutes(router) {
  router
    .get('/admin/member-ledger',page)
    .post('/admin/member-ledger/opening-balances',createOpeningBalance,{back:'/admin/member-ledger'})
    .post('/admin/member-ledger/opening-balances/:id/review',reviewOpeningBalance,{back:'/admin/member-ledger'});
}
