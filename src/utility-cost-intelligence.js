import { many, one } from './db.js';
import { badge, card, fmtDate, fmtPeriod, html, inr, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Cost intelligence built from approved voucher evidence only.
 * Payment date is a timing proxy, not proof of the month a utility was consumed.
 * No consumption, leakage, occupancy or liability is inferred from rupee values.
 */
export function utilityCostSnapshot(db, asOf = new Date().toISOString().slice(0, 10)) {
  const [year, month] = asOf.slice(0, 7).split('-').map(Number);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthKeys = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - offset, 1));
    monthKeys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const since = `${monthKeys[0]}-01`;
  const rows = many(db, `SELECT substr(v.paid_on,1,7) AS month, v.expense_category AS category,
      COUNT(*) AS voucher_count, COALESCE(SUM(v.gross_paise),0) AS gross_paise,
      COALESCE(SUM(v.net_paise),0) AS net_paise, COALESCE(SUM(v.tds_paise),0) AS tds_paise
    FROM vouchers v
    WHERE v.status='APPROVED' AND v.paid_on>=? AND v.paid_on<=?
    GROUP BY substr(v.paid_on,1,7),v.expense_category
    ORDER BY month,category COLLATE NOCASE`, since, asOf);
  const labels = new Map(many(db, 'SELECT code,label FROM expense_categories').map(x => [x.code, x.label]));
  const categoryLabel = (code) => labels.get(code) || ({
    SECURITY:'Security', HOUSEKEEPING:'Housekeeping', ELECTRICITY:'Common electricity',
    WATER:'Water and tankers', LIFT:'Lift and AMC', REPAIRS:'Repairs and plumbing',
    GARDEN:'Garden and amenities', DIESEL:'DG and diesel', ADMIN:'Administration',
    INSURANCE:'Insurance and taxes', OTHER:'Other expenses'
  })[code] || code.replaceAll('_',' ').toLowerCase().replace(/\\b\\w/g, c => c.toUpperCase());
  const monthMap = new Map(monthKeys.map(key => [key, { month:key, gross_paise:0, voucher_count:0 }]));
  const categoryMap = new Map();
  const byCategoryMonth = new Map();
  for (const row of rows) {
    const monthRow = monthMap.get(row.month);
    if (monthRow) {
      monthRow.gross_paise += row.gross_paise;
      monthRow.voucher_count += row.voucher_count;
    }
    const item = categoryMap.get(row.category) || { category:row.category, label:categoryLabel(row.category), gross_paise:0, net_paise:0, tds_paise:0, voucher_count:0 };
    item.gross_paise += row.gross_paise;
    item.net_paise += row.net_paise;
    item.tds_paise += row.tds_paise;
    item.voucher_count += row.voucher_count;
    categoryMap.set(row.category,item);
    byCategoryMonth.set(`${row.category}|${row.month}`,row.gross_paise);
  }
  const categories = [...categoryMap.values()].sort((a,b)=>b.gross_paise-a.gross_paise);
  const monthly = [...monthMap.values()];
  const totalGross = monthly.reduce((n,x)=>n+x.gross_paise,0);
  const totalVouchers = monthly.reduce((n,x)=>n+x.voucher_count,0);
  const fyStartYear = month >= 4 ? year : year - 1;
  const financialYear = `${fyStartYear}-${String((fyStartYear+1)%100).padStart(2,'0')}`;
  const fyStart = `${fyStartYear}-04-01`;
  const fyRows = many(db,`SELECT v.expense_category AS category,COUNT(*) AS voucher_count,
      COALESCE(SUM(v.gross_paise),0) AS gross_paise
    FROM vouchers v WHERE v.status='APPROVED' AND v.paid_on>=? AND v.paid_on<=?
    GROUP BY v.expense_category ORDER BY v.expense_category`,fyStart,asOf);
  const budgets = many(db,'SELECT category,budget_paise FROM expense_budgets WHERE financial_year=?',financialYear);
  const budgetMap = new Map(budgets.map(x=>[x.category,x.budget_paise]));
  const fySpend = new Map(fyRows.map(x=>[x.category,x]));
  const budgetRows = [...new Set([...fySpend.keys(),...budgetMap.keys()])].map(category=>{
    const spend=fySpend.get(category);
    const budget=budgetMap.get(category);
    return {category,label:categoryLabel(category),spend:spend?.gross_paise||0,budget:budget??null,count:spend?.voucher_count||0};
  }).sort((a,b)=>((b.budget===null?0:b.spend-b.budget)-(a.budget===null?0:a.spend-a.budget)) || b.spend-a.spend);
  const activeFlats = one(db,'SELECT COUNT(*) AS n FROM flats WHERE active=1')?.n || 0;
  const vendorRows = many(db,`SELECT vendor_name,COUNT(*) AS voucher_count,COALESCE(SUM(gross_paise),0) AS gross_paise
    FROM vouchers WHERE status='APPROVED' AND paid_on>=? AND paid_on<=?
    GROUP BY vendor_name ORDER BY gross_paise DESC,vendor_name COLLATE NOCASE LIMIT 8`,since,asOf);
  const previousCompletedMonth = monthKeys[10];
  const priorMonths = monthKeys.slice(7,10);
  const signals=[];
  for(const category of categories){
    const current=byCategoryMonth.get(`${category.category}|${previousCompletedMonth}`)||0;
    const prior=priorMonths.map(key=>byCategoryMonth.get(`${category.category}|${key}`)||0);
    const average=prior.reduce((n,x)=>n+x,0)/prior.length;
    if(average>0 && current>=average*1.5 && current-average>=500000){
      signals.push({level:'Review',title:`${category.label} cost is above its recent baseline`,
        detail:`${fmtPeriod(previousCompletedMonth)}: ${inr(current)} vs prior three-month average ${inr(average)}.`,
        action:'Compare source bills, dates, quantities printed on invoices (if any), tariff changes and approvals. This is a spend signal, not proof of higher consumption or leakage.',
        href:'/admin/vouchers'});
    }
  }
  for(const item of budgetRows){
    if(item.budget!==null && item.spend>item.budget){
      signals.push({level:'Budget',title:`${item.label} is above its entered FY budget`,
        detail:`${inr(item.spend)} recorded vs ${inr(item.budget)} budget for FY ${financialYear}.`,
        action:'Review budget approval, timing, invoice evidence and any authorised revision. The comparison uses approved voucher gross.',
        href:'/admin/finance'});
    }
  }
  if(rows.some(x=>x.category==='OTHER')){
    signals.push({level:'Data quality',title:'Some approved spend is classified as Other',
      detail:`${inr(categoryMap.get('OTHER')?.gross_paise||0)} across ${categoryMap.get('OTHER')?.voucher_count||0} voucher(s) in the 12-month view.`,
      action:'Review whether a more specific expense category is appropriate. Do not recode historical vouchers without the approved correction process.',
      href:'/admin/vouchers'});
  }
  const signalRank={Budget:0,Review:1,'Data quality':2};
  signals.sort((a,b)=>(signalRank[a.level]??9)-(signalRank[b.level]??9));
  return {asOf,since,monthKeys,monthly,categories,budgetRows,financialYear,fyStart,totalGross,totalVouchers,activeFlats,
    costPerActiveFlat:activeFlats?Math.round(totalGross/activeFlats):null,vendorRows,signals,previousCompletedMonth};
}

function utilityCostPage(r){
  requireUser(r,'admin.view');
  const s=utilityCostSnapshot(r.c.db);
  const latest=s.monthly.at(-2);
  const monthRows=s.monthly.map(x=>[fmtPeriod(x.month),inr(x.gross_paise),String(x.voucher_count),
    x.month===s.monthKeys.at(-1)?badge('Month in progress','info'):'Completed calendar month']);
  const budgetRows=s.budgetRows.map(x=>[html`<strong>${x.label}</strong><small class="muted">${x.category}</small>`,
    inr(x.spend),x.budget===null?badge('No budget entered','muted'):inr(x.budget),
    x.budget===null?'Not comparable':x.spend>x.budget?badge('Above budget','warn'):badge('Within entered budget','good'),
    String(x.count)]);
  const signalRows=s.signals.map(x=>[badge(x.level,x.level==='Budget'?'warn':x.level==='Review'?'info':'muted'),
    html`<strong>${x.title}</strong><small class="muted">${x.detail}</small>`,x.action,html`<a href="${x.href}">Open source</a>`]);
  render(r,{title:'Water, electricity & common-area cost intelligence',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA INTELLIGENCE · COMMON-AREA ECONOMICS</p>
      <h1>Water, electricity & common-area cost intelligence</h1>
      <p class="muted">A clear view of approved common-area expenses, month-to-month movement, entered budgets and evidence gaps. Start with the amount, inspect the source voucher, then decide whether a human follow-up is needed.</p>
      <p><a href="/admin/finance">Finance insights</a> · <a href="/admin/vouchers">Vouchers & source bills</a> · <a href="/admin/bank-reconciliation">Bank evidence</a> · <a href="/admin/scenario-lab">Maintenance scenario lab</a> · <a href="/admin/facilities-reliability">Facilities reliability</a> · <a href="/admin/asset-intelligence">Asset cost intelligence</a></p>
    </header>
    <section class="grid-cards">
      ${card('Approved spend · 12 months',inr(s.totalGross),'Voucher gross before TDS; approved only')}
      ${card('Approved vouchers',String(s.totalVouchers),'Paid-date window · source ledger')}
      ${card('Latest completed month',inr(latest?.gross_paise||0),fmtPeriod(latest?.month),'info')}
      ${card('Current FY',s.financialYear,inr(s.budgetRows.reduce((n,x)=>n+x.spend,0))+' approved voucher gross')}
      ${card('Recorded spend per active flat',s.costPerActiveFlat===null?'—':inr(s.costPerActiveFlat),'12-month gross ÷ active flat count; not a liability or occupancy measure')}
      ${card('Review signals',String(s.signals.length),'Budget, cost movement and classification prompts',s.signals.length?'warn':'good')}
    </section>
    <section class="panel">
      <h2>Monthly common-area spend</h2>
      <p class="muted">Last 12 calendar months through ${fmtDate(s.asOf)}. Month allocation uses voucher paid_on, not a separately recorded service/consumption month. The current month is incomplete.</p>
      ${table([{label:'Month'},{label:'Approved gross',align:'right'},{label:'Vouchers',align:'right'},{label:'Period'}],monthRows,{empty:'No approved vouchers in this period.'})}
    </section>
    <section class="panel">
      <h2>Where the money is going</h2>
      <p class="muted">All active expense categories with approved voucher activity in the 12-month window. Gross amounts include recorded TDS before deduction; do not add gross and net.</p>
      ${table([{label:'Expense head'},{label:'Gross',align:'right'},{label:'Net',align:'right'},{label:'TDS',align:'right'},{label:'Vouchers',align:'right'}],
        s.categories.map(x=>[html`<strong>${x.label}</strong><small class="muted">${x.category}</small>`,inr(x.gross_paise),inr(x.net_paise),inr(x.tds_paise),String(x.voucher_count)]),
        {empty:'No approved common-area expenses are recorded in this period.'})}
    </section>
    <section class="panel">
      <h2>Budget guardrail · FY ${s.financialYear}</h2>
      <p class="muted">Only entered budgets are comparable. Actual is approved voucher gross by paid date from 1 April through ${fmtDate(s.asOf)}. Missing budgets are shown explicitly, never treated as zero.</p>
      ${table([{label:'Expense head'},{label:'Actual gross',align:'right'},{label:'Entered budget',align:'right'},{label:'Position'},{label:'Vouchers',align:'right'}],budgetRows,{empty:'No budgets or approved voucher activity for this financial year.'})}
      <p><a href="/admin/finance">Review the finance budget register</a></p>
    </section>
    <section class="panel">
      <h2>Committee review radar</h2>
      <p class="muted">Signals are deliberately conservative. A cost increase is not a finding of excess consumption, leakage, overcharging or misconduct.</p>
      ${table([{label:'Signal'},{label:'What the records show'},{label:'Suggested human check'},{label:'Source'}],signalRows,{empty:'No budget overrun or material spend-movement signal was detected from the currently recorded data.'})}
    </section>
    <section class="panel">
      <h2>Largest recorded vendors</h2>
      <p class="muted">Approved voucher gross by the vendor name stored on each voucher; names may vary for the same supplier if entered differently.</p>
      ${table([{label:'Vendor as recorded'},{label:'Gross',align:'right'},{label:'Vouchers',align:'right'}],
        s.vendorRows.map(x=>[x.vendor_name,inr(x.gross_paise),String(x.voucher_count)]),{empty:'No approved vendor vouchers are recorded.'})}
    </section>
    <section class="panel">
      <h2>What this view can—and cannot—tell you</h2>
      <ul>
        <li><strong>It can:</strong> summarise approved voucher costs, compare paid-date months, compare entered FY budgets and surface review prompts.</li>
        <li><strong>It cannot yet:</strong> measure tanker litres, meter units, per-unit tariffs, common-area kWh, water yield, occupancy-adjusted consumption, leakage, tariff slabs or service-month accruals. Those require actual meter readings, tanker receipts, bills and a controlled evidence register.</li>
        <li><strong>Cost per active flat:</strong> a simple denominator for context only. Active flats are not necessarily occupied flats or legally liable flats.</li>
        <li><strong>Completeness:</strong> unrecorded, unpaid, pending or incorrectly classified costs may be absent. Missing data is not proof that no expense occurred.</li>
      </ul>
    </section>
    <p class="notice">Read-only intelligence. No vouchers, budgets, payments, meter readings or consumption values are created or changed. Not a bank reconciliation, statutory audit, tariff verification, consumption audit or engineering diagnosis. Verify source bills and society approvals before acting.</p>
  `});
}

export function utilityCostIntelligenceRoutes(router){
  router.get('/admin/utility-cost-intelligence',utilityCostPage);
}
