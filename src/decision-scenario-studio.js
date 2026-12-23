import { html, inr } from './html.js';
import { render, requireUser } from './pages/common.js';

const OPTION_KEYS = Object.freeze(['repair','replace','defer']);
const OPTION_LABELS = Object.freeze({
  repair: { en:'Repair / continue', mr:'दुरुस्ती / सुरू ठेवणे' },
  replace: { en:'Replace / modernise', mr:'बदलणे / आधुनिक करणे' },
  defer: { en:'Defer / temporary stabilisation', mr:'निर्णय पुढे ढकलणे / तात्पुरती उपाययोजना' },
});

function safePaise(value, label) {
  const raw=String(value ?? '').trim();
  if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(raw)) throw new Error(label+' must be a non-negative amount with up to two decimal places.');
  const [whole,fraction='']=raw.split('.');
  const paise=Number(whole)*100+Number((fraction+'00').slice(0,2));
  if(!Number.isSafeInteger(paise)) throw new Error(label+' is too large.');
  return paise;
}

function safeHours(value,label) {
  const raw=String(value ?? '').trim();
  if(!/^\d{1,6}$/.test(raw)) throw new Error(label+' must be a whole number of hours.');
  const hours=Number(raw);
  if(!Number.isSafeInteger(hours)) throw new Error(label+' is too large.');
  return hours;
}

/**
 * Deterministic lifecycle-cost comparison. Amounts are integer paise.
 * Missing inputs stay missing; no option is ranked when its inputs are incomplete.
 */
export function calculateDecisionScenarios({ options, horizonYears=3, uncertaintyPct=0 }) {
  if(!Number.isInteger(horizonYears)||![1,3,5,10].includes(horizonYears)) throw new Error('Choose a supported horizon: 1, 3, 5 or 10 years.');
  if(!Number.isInteger(uncertaintyPct)||uncertaintyPct<0||uncertaintyPct>50) throw new Error('Uncertainty must be between 0 and 50 percent.');
  const results=OPTION_KEYS.map(key=>{
    const option=options?.[key];
    if(!option||![option.upfrontPaise,option.annualRecurringPaise,option.downtimeHoursPerYear,option.impactPerHourPaise].every(Number.isSafeInteger)) {
      return Object.freeze({key,complete:false,totalPaise:null,lowPaise:null,highPaise:null,annualPaise:null,breakdown:null});
    }
    if([option.upfrontPaise,option.annualRecurringPaise,option.downtimeHoursPerYear,option.impactPerHourPaise].some(x=>x<0)) throw new Error('Scenario inputs cannot be negative.');
    const downtimePaise=option.downtimeHoursPerYear*option.impactPerHourPaise;
    const annualPaise=option.annualRecurringPaise+downtimePaise;
    const variablePaise=annualPaise*horizonYears;
    const totalPaise=option.upfrontPaise+variablePaise;
    const uncertaintyPaise=Math.round(variablePaise*uncertaintyPct/100);
    const lowPaise=option.upfrontPaise+variablePaise-uncertaintyPaise;
    const highPaise=option.upfrontPaise+variablePaise+uncertaintyPaise;
    if(![downtimePaise,annualPaise,variablePaise,totalPaise,uncertaintyPaise,lowPaise,highPaise].every(Number.isSafeInteger)) throw new Error('The scenario total exceeds the safe calculation range. Reduce the inputs or horizon.');
    return Object.freeze({
      key,complete:true,totalPaise,
      lowPaise,
      highPaise,
      annualPaise,
      breakdown:Object.freeze({upfrontPaise:option.upfrontPaise,recurringPaise:option.annualRecurringPaise*horizonYears,downtimePaise:downtimePaise*horizonYears})
    });
  });
  const complete=results.filter(x=>x.complete);
  const comparable=complete.length===OPTION_KEYS.length;
  const lowest=comparable?Math.min(...complete.map(x=>x.totalPaise)):null;
  return Object.freeze({
    horizonYears,uncertaintyPct,
    results:Object.freeze(results),
    comparable,
    lowestRecordedTotalPaise:lowest,
    lowestOptionKeys:Object.freeze(lowest===null?[]:complete.filter(x=>x.totalPaise===lowest).map(x=>x.key))
  });
}

function readInputs(searchParams) {
  const values={};
  let any=false;
  for(const key of OPTION_KEYS){
    const fields={};
    for(const name of ['upfront','annual','hours','impact']){
      const param=key+'_'+name;
      const raw=searchParams.get(param);
      if(raw!==null) any=true;
      fields[name]=raw??'';
    }
    values[key]=fields;
  }
  return {values,any};
}

function parseOptions(values) {
  const options={};
  for(const key of OPTION_KEYS){
    const v=values[key];
    options[key]={
      upfrontPaise:safePaise(v.upfront,OPTION_LABELS[key].en+' upfront cost'),
      annualRecurringPaise:safePaise(v.annual,OPTION_LABELS[key].en+' annual recurring cost'),
      downtimeHoursPerYear:safeHours(v.hours,OPTION_LABELS[key].en+' annual downtime'),
      impactPerHourPaise:safePaise(v.impact,OPTION_LABELS[key].en+' impact per downtime hour')
    };
  }
  return options;
}

function field(name,label,value,step='0.01',help='') {
  return html`<label class="scenario-field"><span>${label}</span>
    <input type="number" name="${name}" min="0" max="1000000000" step="${step}" value="${value}" required>
    ${help?html`<small class="muted">${help}</small>`:''}
  </label>`;
}

function decisionScenarioStudioPage(r) {
  requireUser(r,'admin.view');
  const params=r.url.searchParams;
  const {values,any}=readInputs(params);
  const horizonRaw=params.get('years')||'3';
  const uncertaintyRaw=params.get('uncertainty')||'10';
  let model=null;
  let error='';
  if(any){
    try{
      const years=Number(horizonRaw);
      const uncertainty=Number(uncertaintyRaw);
      model=calculateDecisionScenarios({options:parseOptions(values),horizonYears:years,uncertaintyPct:uncertainty});
    }catch(e){error=e.message||'Please check the scenario inputs.';}
  }
  const resultByKey=Object.fromEntries((model?.results||[]).map(x=>[x.key,x]));
  const cards=OPTION_KEYS.map(key=>{
    const result=resultByKey[key];
    const label=OPTION_LABELS[key];
    return html`<article class="panel">
      <p class="eyebrow">${label.mr}</p><h2>${label.en}</h2>
      ${result?.complete?html`
        <p><strong>Estimated lifecycle cost</strong></p>
        <p><strong>${inr(result.totalPaise)}</strong></p>
        <p class="muted">Sensitivity range: ${inr(result.lowPaise)} – ${inr(result.highPaise)}</p>
        <ul>
          <li>One-time cost: ${inr(result.breakdown.upfrontPaise)}</li>
          <li>Recurring cost over ${model.horizonYears} years: ${inr(result.breakdown.recurringPaise)}</li>
          <li>Downtime impact assumption: ${inr(result.breakdown.downtimePaise)}</li>
        </ul>` : html`<p class="notice">Not calculated. Complete all four inputs for this option.</p>`}
    </article>`;
  });
  const winner=model?.comparable&&model.lowestOptionKeys.length===1?OPTION_LABELS[model.lowestOptionKeys[0]].en:null;
  render(r,{title:'Decision Scenario Studio',body:html`
    <header class="page-heading">
      <p class="eyebrow">CLEARBLOCK · DECISION INTELLIGENCE · WHAT-IF STUDIO</p>
      <h1>Decision Scenario Studio</h1>
      <p class="muted">Compare repair, replacement and deferral using explicit assumptions. मराठी: दुरुस्ती, बदलणे आणि निर्णय पुढे ढकलणे — प्रत्येक पर्यायाचा खर्च आणि परिणाम पारदर्शकपणे तपासा.</p>
      <p><a href="/admin/lifecycle-assurance">Lifecycle Assurance Radar ↗</a> · <a href="/admin/decision-dossiers">Evidence-led decision dossiers ↗</a> · <a href="/admin/asset-intelligence">Asset cost & reliability ↗</a> · <a href="/admin/procurement">Procurement source register ↗</a></p>
    </header>
    <section class="notice">
      <h2>Before you compare</h2>
      <p>This studio deliberately does not guess asset life, failure probability, warranty value, energy savings, residual value, tax treatment or future inflation. Enter evidence-backed estimates from quotations, work orders, service records and committee-approved assumptions. Unknown is not zero.</p>
      <p>Downtime impact is an assumption supplied by the user, not an automatically verified loss. The calculation is a simple undiscounted cash-cost comparison, not a valuation, forecast, procurement recommendation or approval.</p>
    </section>
    <section class="panel">
      <h2>Build three alternatives</h2>
      <p class="muted">Enter amounts in rupees. Downtime must be whole hours per year. If an item is genuinely not applicable, enter zero and retain the reason in the committee's source notes.</p>
      <form method="get" action="/admin/decision-scenario-studio">
        <div class="scenario-input-grid">
          <label class="scenario-field"><span>Comparison horizon</span><select name="years">
            ${[1,3,5,10].map(y=>html`<option value="${y}" ${Number(horizonRaw)===y?'selected':''}>${y} years</option>`)}
          </select></label>
          <label class="scenario-field"><span>Uncertainty range on recurring + downtime costs (%)</span>
            <input type="number" name="uncertainty" min="0" max="50" step="1" value="${uncertaintyRaw}" required>
          </label>
        </div>
        <div class="scenario-input-grid">
          ${OPTION_KEYS.map(key=>html`
            <fieldset class="panel">
              <legend><strong>${OPTION_LABELS[key].en}</strong> · ${OPTION_LABELS[key].mr}</legend>
              ${field(key+'_upfront','One-time cost (₹)',values[key].upfront)}
              ${field(key+'_annual','Annual recurring cost (₹)',values[key].annual)}
              ${field(key+'_hours','Downtime hours per year',values[key].hours,'1','Use recorded downtime or a documented estimate.')}
              ${field(key+'_impact','Impact per downtime hour (₹)',values[key].impact)}
            </fieldset>`)}
        </div>
        <div class="actions"><button type="submit">Compare scenarios / पर्यायांची तुलना करा</button>
          <a class="button secondary" href="/admin/decision-scenario-studio">Clear assumptions</a></div>
      </form>
    </section>
    ${error?html`<section class="notice" role="alert"><strong>Input check:</strong> ${error}</section>`:''}
    ${model?html`
      <section class="panel">
        <h2>Results · ${model.horizonYears}-year horizon</h2>
        <p class="muted">Uncertainty band: ±${model.uncertaintyPct}% on recurring and downtime assumptions only. One-time cost is held constant. Amounts are undiscounted and do not include inflation or financing cost.</p>
        ${model.comparable?html`
          <p><strong>Lowest recorded base total: ${inr(model.lowestRecordedTotalPaise)}</strong></p>
          <p class="muted">${winner?'Lowest calculated cost: '+winner+'. This is not an endorsement or award recommendation.':'Two or more options tie at the lowest calculated total. No winner is declared.'}</p>`:html`<p class="notice">Comparison incomplete. Complete all three options before any lowest-cost statement. Partial totals are shown only to help review each option.</p>`}
        <div class="grid-cards">${cards}</div>
        <p class="muted">The uncertainty ranges may overlap. If they do, the apparent base-case difference may not be robust. Review scope, safety, service life, warranty, compliance, vendor capacity and disruption separately.</p>
      </section>`:''}
    <section class="notice">
      <h2>Decision quality checklist · निर्णय घेण्यापूर्वी</h2>
      <ul>
        <li>Are all alternatives based on the same scope, service level and time horizon?</li>
        <li>Are quotations current, valid and supported by source evidence?</li>
        <li>Have taxes, exclusions, warranty, maintenance, energy use and disposal costs been checked separately?</li>
        <li>Is downtime impact evidenced and approved as an assumption?</li>
        <li>Have safety, statutory obligations, accessibility and resident disruption been considered?</li>
        <li>Has the committee recorded conflicts, rationale, authority and unresolved questions?</li>
      </ul>
      <p>Save the assumptions, source references and human rationale in the decision dossier or committee minutes. This page is read-only: it stores no scenario, changes no source record and authorises no purchase or payment.</p>
    </section>
  `});
}

export function decisionScenarioStudioRoutes(router) {
  router.get('/admin/decision-scenario-studio',decisionScenarioStudioPage);
}
