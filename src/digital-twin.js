import { many, one } from './db.js';
import { badge, card, html, table } from './html.js';
import { render, requireUser } from './pages/common.js';

/**
 * Society Digital Twin: a read-only map of the society's connected operating records.
 * Counts and relationship coverage describe what is recorded, not real-world completeness.
 */
function digitalTwinPage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const count = (sql, ...args) => Number(one(db, sql, ...args)?.n ?? 0);
  const value = (sql, ...args) => one(db, sql, ...args) ?? {};

  const flats = count('SELECT COUNT(*) n FROM flats WHERE active=1');
  const inactiveFlats = count('SELECT COUNT(*) n FROM flats WHERE active=0');
  const members = count("SELECT COUNT(*) n FROM users WHERE active=1 AND role='MEMBER'");
  const linkedMembers = count("SELECT COUNT(*) n FROM users u JOIN flats f ON f.id=u.flat_id AND f.active=1 WHERE u.active=1 AND u.role='MEMBER'");
  const memberLinkGaps = count("SELECT COUNT(*) n FROM users u LEFT JOIN flats f ON f.id=u.flat_id WHERE u.active=1 AND u.role='MEMBER' AND (u.flat_id IS NULL OR f.active=0)");
  const currentOwnership = count('SELECT COUNT(DISTINCT flat_id) n FROM flat_ownership WHERE effective_to IS NULL');
  const billsOpen = count("SELECT COUNT(*) n FROM bills WHERE status IN ('OPEN','PARTIAL')");
  const billsOutstanding = Number(value("SELECT COALESCE(SUM(MAX(total_paise-paid_paise,0)),0) amount FROM bills WHERE status!='VOID'").amount ?? 0);
  const receiptsCleared = count("SELECT COUNT(*) n FROM payments WHERE status='CLEARED'");
  const depositsHeld = count("SELECT COUNT(*) n FROM deposits WHERE status IN ('HELD','REFUND_PENDING')");
  const assets = count("SELECT COUNT(*) n FROM assets WHERE status!='RETIRED'");
  const assetsLinked = count("SELECT COUNT(*) n FROM assets a JOIN vendors v ON v.id=a.vendor_id WHERE a.status!='RETIRED' AND v.active=1");
  const vendors = count('SELECT COUNT(*) n FROM vendors WHERE active=1');
  const contracts = count("SELECT COUNT(*) n FROM service_contracts WHERE status='ACTIVE'");
  const contractsLinked = count("SELECT COUNT(*) n FROM service_contracts c JOIN vendors v ON v.id=c.vendor_id WHERE c.status='ACTIVE' AND v.active=1");
  const workOrders = count("SELECT COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS')");
  const requests = count("SELECT COUNT(*) n FROM member_requests WHERE status='OPEN'");
  const actions = count("SELECT COUNT(*) n FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS')");
  const observations = count("SELECT COUNT(*) n FROM audit_observations WHERE status NOT IN ('CLOSED','REJECTED')");
  const urgentWork = count("SELECT COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND priority IN ('HIGH','URGENT')");
  const unassignedActions = count("SELECT COUNT(*) n FROM committee_actions WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NULL");
  const unassignedWork = count("SELECT COUNT(*) n FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') AND assignee_user_id IS NULL");

  const relationshipRows = [
    ['People → homes', 'Active member logins linked to active flats', `${linkedMembers} / ${members}`, memberLinkGaps ? badge(`${memberLinkGaps} need review`, 'warn') : badge('No recorded gaps', 'good'), '/admin/users'],
    ['Homes → ownership evidence', 'Active flats with a current ownership entry', `${currentOwnership} / ${flats}`, currentOwnership < flats ? badge(`${flats-currentOwnership} not captured`, 'warn') : badge('Coverage captured', 'good'), '/admin/ownership'],
    ['Assets → vendors', 'Active assets linked to an active vendor', `${assetsLinked} / ${assets}`, assetsLinked < assets ? badge(`${assets-assetsLinked} not linked`, 'warn') : badge('Linked', 'good'), '/admin/assets'],
    ['Contracts → vendors', 'Active contracts linked to an active vendor', `${contractsLinked} / ${contracts}`, contractsLinked < contracts ? badge(`${contracts-contractsLinked} not linked`, 'warn') : badge('Linked', 'good'), '/admin/contracts'],
  ];

  const priorities = [
    ['Unlinked member logins', memberLinkGaps, 'Review member-to-flat links; do not infer occupancy or ownership.', '/admin/users'],
    ['Open work orders without an assignee', unassignedWork, 'Assign an accountable officer; vendor and internal owner are different roles.', '/admin/work-orders'],
    ['Open committee actions without an assignee', unassignedActions, 'Assign a responsible officer and due date.', '/admin/actions'],
    ['High / urgent active work orders', urgentWork, 'Review safety, resident impact and vendor response.', '/admin/work-orders'],
    ['Open audit observations', observations, 'Review response, corrective action, evidence and independent closure.', '/admin/assurance'],
  ].filter(x => x[1] > 0).sort((a,b) => b[1]-a[1]);

  const pillars = [
    { title:'People & homes', subtitle:'Who is connected to which home?', stats:[['Active flats',flats],['Inactive flats',inactiveFlats],['Active member logins',members],['Current ownership coverage',currentOwnership]], href:'/admin/flats', links:[['Flat 360°','/admin/flats'],['Ownership evidence','/admin/ownership'],['Member accounts','/admin/users']] },
    { title:'Money & trust', subtitle:'What has been billed, received and held?', stats:[['Open / partial bills',billsOpen],['Recorded outstanding',billsOutstanding],['Cleared receipts',receiptsCleared],['Deposits held / refund pending',depositsHeld]], href:'/admin/member-ledger', links:[['Financial statements','/admin/member-ledger'],['Payments','/admin/payments'],['Deposits','/admin/deposits'],['Data Trust','/admin/data-trust']] },
    { title:'Buildings & services', subtitle:'What physical systems and service relationships are recorded?', stats:[['Active assets',assets],['Active vendors',vendors],['Active contracts',contracts],['Open work orders',workOrders]], href:'/admin/assets', links:[['Asset register','/admin/assets'],['Asset lifecycle','/admin/asset-lifecycle'],['Work orders','/admin/work-orders'],['Contracts','/admin/contracts']] },
    { title:'Governance & accountability', subtitle:'Who has committed to do what, and what remains open?', stats:[['Open member requests',requests],['Open committee actions',actions],['Open audit observations',observations],['Unassigned active actions',unassignedActions]], href:'/admin/control-room', links:[['Service desk','/admin/requests'],['Committee actions','/admin/actions'],['Audit assurance','/admin/assurance'],['Executive control room','/admin/control-room']] },
  ];

  render(r, {
    title:'Society Digital Twin',
    body:html`
      <header class="page-heading">
        <p class="eyebrow">AURA · CONNECTED SOCIETY OPERATING MODEL</p>
        <h1>Society Digital Twin</h1>
        <p class="muted">One place to understand how homes, people, money, infrastructure, vendors and decisions connect. Start with a pillar, then open the source register when you need to act.</p>
        <div class="actions">
          <a class="button" href="/admin/intelligence">What needs attention? · Intelligence Radar ↗</a>
          <a class="button secondary" href="/admin/control-room">Executive Control Room ↗</a>
        </div>
      </header>
      <section class="grid-cards" aria-label="Society at a glance">
        ${card('Active flats',String(flats),'Recorded active homes')}
        ${card('Active member logins',String(members),`${linkedMembers} linked to active flats`)}
        ${card('Recorded outstanding',`₹${(billsOutstanding/100).toLocaleString('en-IN',{maximumFractionDigits:2})}`,`${billsOpen} open / partial bills`,'warn')}
        ${card('Active assets & contracts',String(assets+ contracts),`${assets} assets · ${contracts} contracts`)}
        ${card('Open work & requests',String(workOrders+requests),`${workOrders} work orders · ${requests} member requests`,'warn')}
      </section>
      <section class="panel">
        <p class="eyebrow">THE CONNECTION MAP</p>
        <h2>Four connected operating pillars</h2>
        <p class="muted">Each tile is a doorway into the records behind the society. Counts are live from the current database; no inferred relationship is created automatically.</p>
        <div class="signal-grid">
          ${pillars.map(p=>html`
            <article class="signal-card">
              <span class="signal-domain">CONNECTED DOMAIN</span>
              <h3>${p.title}</h3><p>${p.subtitle}</p>
              <div class="twin-stat-grid">${p.stats.map(([label,n])=>html`<div class="twin-stat"><strong>${typeof n==='number' && n>9999 ? n.toLocaleString('en-IN') : n}</strong><span>${label}</span></div>`)}</div>
              <div class="twin-links">${p.links.map(([label,href])=>html`<a href="${href}">${label} ↗</a>`)}</div>
            </article>`)}
        </div>
      </section>
      <section class="panel">
        <p class="eyebrow">RELATIONSHIP COVERAGE</p>
        <h2>Are the records connected?</h2>
        <p class="muted">This checks database links only. A linked record is not proof that its details are correct, current or legally sufficient.</p>
        ${table([{label:'Connection'},{label:'What is measured'},{label:'Recorded links'},{label:'Coverage signal'},{label:'Review'}],relationshipRows.map(([name,desc,n,status,href])=>[html`<strong>${name}</strong>`,desc,n,status,html`<a href="${href}">Open ↗</a>`]))}
      </section>
      <section class="panel">
        <p class="eyebrow">NEXT BEST ACTIONS</p>
        <h2>Start with what is unassigned or needs review</h2>
        <p class="muted">These are simple, rule-based prompts—not AI predictions. Each action opens the register where an authorised officer can review and record the next step.</p>
        ${priorities.length ? table([{label:'What needs attention'},{label:'Records'},{label:'Suggested next step'},{label:'Open'}],priorities.map(([title,n,detail,href])=>[html`<strong>${title}</strong>`,badge(String(n), 'warn'),detail,html`<a href="${href}">Review ↗</a>`])) : html`<p class="empty-state">No unassigned work or open audit observations matched these checks. Continue with the Intelligence Radar for other rule-based signals.</p>`}
      </section>
      <section class="notice">
        <h2>How to use this page</h2>
        <ol>
          <li>Choose the area that matches your question.</li>
          <li>Open its source register and check the original evidence.</li>
          <li>Record the action in the correct workflow, with an owner and due date.</li>
          <li>Return to the Intelligence Radar to review unresolved exceptions.</li>
        </ol>
        <p class="muted">Important: this is an operational view of records entered in the system, not a complete legal, accounting or engineering digital twin. Missing data is not proof that a real-world record does not exist. Figures require reconciliation before official use.</p>
      </section>
    `,
  });
}

export function digitalTwinRoutes(router) {
  router.get('/admin/digital-twin', digitalTwinPage);
}
