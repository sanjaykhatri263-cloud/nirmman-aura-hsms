import { appendAudit } from '../audit.js';
import { can } from '../auth.js';
import { addDays, istDate } from '../dates.js';
import { many, one, run, transaction } from '../db.js';
import { badge, card, field, fmtDate, form, html, rs, table, toneFor } from '../html.js';
import { HttpError } from '../http.js';
import { flashRedirect, idParam, optionalDate, parseCount, parseRupees, render, requireUser, text, UserError } from './common.js';

const ASSET_STATUSES = ['ACTIVE', 'UNDER_REPAIR', 'RETIRED'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const label = (s) => ({ ACTIVE: 'Active', UNDER_REPAIR: 'Under repair', RETIRED: 'Retired', OPEN: 'Open', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled', LOW: 'Low', MEDIUM: 'Normal', HIGH: 'High', URGENT: 'Urgent' })[s] ?? s;

function optionalId(value, kind) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s)) || Number(s) <= 0) throw new UserError(`Choose a valid ${kind}.`);
  return Number(s);
}

function vendorsPage(r) {
  requireUser(r, 'admin.view');
  const rows = many(r.c.db, 'SELECT * FROM vendors ORDER BY active DESC, name COLLATE NOCASE LIMIT 500');
  const editable = can(r.user, 'maintenance.manage');
  render(r, { title: 'Vendors', body: html`
    <h1>Vendor directory</h1>
    <p class="muted">One committee register for lift, pump, plumbing, electrical, security, housekeeping and other service providers. Do not store bank credentials or identity documents here.</p>
    <section class="panel vendor-onboarding-playbook" aria-labelledby="vendor-onboarding-title">
      <p class="eyebrow" data-en="FIRST TIME MANAGING A VENDOR? START HERE" data-mr="विक्रेता व्यवस्थापन प्रथमच करत आहात? येथून सुरुवात करा">FIRST TIME MANAGING A VENDOR? START HERE</p>
      <h2 id="vendor-onboarding-title" data-en="A vendor entry is a directory record — not an appointment or spending approval." data-mr="विक्रेत्याची नोंद म्हणजे फक्त निर्देशिकेतील नोंद — नियुक्ती किंवा खर्चाची मंजुरी नव्हे.">A vendor entry is a directory record — not an appointment or spending approval.</h2>
      <p class="muted" data-en="Use the same fair, documented process for every supplier. Follow the society's registered bye-laws, valid committee resolutions and applicable procurement policy; do not assume one universal quotation threshold." data-mr="प्रत्येक पुरवठादारासाठी समान आणि नोंदवलेली प्रक्रिया वापरा. संस्थेचे नोंदणीकृत उपविधी, वैध समिती ठराव आणि लागू खरेदी धोरण पाळा; सर्वांसाठी एकच कोटेशन मर्यादा आहे असे गृहीत धरू नका.">Use the same fair, documented process for every supplier. Follow the society's registered bye-laws, valid committee resolutions and applicable procurement policy; do not assume one universal quotation threshold.</p>
      <ol>
        <li><strong data-en="Identify the need" data-mr="गरज निश्चित करा">Identify the need</strong> — <span data-en="Describe the service, asset/location, urgency, expected outcome and who will coordinate." data-mr="सेवा, उपकरण/ठिकाण, तातडी, अपेक्षित परिणाम आणि समन्वय करणारी व्यक्ती स्पष्ट करा.">Describe the service, asset/location, urgency, expected outcome and who will coordinate.</span></li>
        <li><strong data-en="Check the supplier" data-mr="पुरवठादाराची पडताळणी करा">Check the supplier</strong> — <span data-en="Record relevant experience, references, service capability, insurance/licence details where applicable, and the source/date checked. Store document references in the approved document vault." data-mr="अनुभव, संदर्भ, सेवा क्षमता, लागू असल्यास विमा/परवाना तपशील आणि तपासणीचा स्रोत/तारीख नोंदवा. कागदपत्रांचे संदर्भ मंजूर दस्तऐवज भांडारात ठेवा.">Record relevant experience, references, service capability, insurance/licence details where applicable, and the source/date checked. Store document references in the approved document vault.</span></li>
        <li><strong data-en="Declare interests" data-mr="हितसंबंध जाहीर करा">Declare interests</strong> — <span data-en="Ask participating office-bearers to disclose any relationship or conflict and record how the committee handled it." data-mr="सहभागी पदाधिकाऱ्यांकडून संबंध किंवा हितसंबंधातील संघर्ष जाहीर करून घ्या आणि समितीने तो कसा हाताळला ते नोंदवा.">Ask participating office-bearers to disclose any relationship or conflict and record how the committee handled it.</span></li>
        <li><strong data-en="Compare like with like" data-mr="समान निकषांवर तुलना करा">Compare like with like</strong> — <span data-en="Issue the same written scope to eligible suppliers; compare taxes, exclusions, warranty, response time, parts, visit frequency and total cost — not only the headline price." data-mr="पात्र पुरवठादारांना समान लेखी कामाचा व्याप द्या; कर, वगळलेल्या बाबी, हमी, प्रतिसाद वेळ, सुटे भाग, भेटींची वारंवारता आणि एकूण खर्च तुलना करा — फक्त किंमत नाही.">Issue the same written scope to eligible suppliers; compare taxes, exclusions, warranty, response time, parts, visit frequency and total cost — not only the headline price.</span></li>
        <li><strong data-en="Approve before commitment" data-mr="बांधिलकीपूर्वी मंजुरी घ्या">Approve before commitment</strong> — <span data-en="Retain the comparative statement, recommendation, meeting/resolution reference, authorised approval and approved amount/limit before issuing a work order or purchase order." data-mr="कार्यादेश किंवा खरेदी आदेश देण्यापूर्वी तुलनात्मक पत्रक, शिफारस, बैठक/ठराव संदर्भ, अधिकृत मंजुरी आणि मंजूर रक्कम/मर्यादा जतन करा.">Retain the comparative statement, recommendation, meeting/resolution reference, authorised approval and approved amount/limit before issuing a work order or purchase order.</span></li>
        <li><strong data-en="Prove delivery, then review the invoice" data-mr="सेवेचा पुरावा घ्या, नंतर बिल तपासा">Prove delivery, then review the invoice</strong> — <span data-en="Keep dated service reports, inspection/acceptance, defects or rework, and an independent check that the invoice matches approved scope and accepted delivery. Payment still follows the separate voucher and approval process." data-mr="तारखेसह सेवा अहवाल, तपासणी/स्वीकृती, दोष किंवा पुन्हा केलेले काम आणि बिल मंजूर व्याप व स्वीकारलेल्या सेवेशी जुळते याची स्वतंत्र तपासणी ठेवा. देयक स्वतंत्र व्हाउचर व मंजुरी प्रक्रियेतूनच जाईल.">Keep dated service reports, inspection/acceptance, defects or rework, and an independent check that the invoice matches approved scope and accepted delivery. Payment still follows the separate voucher and approval process.</span></li>
      </ol>
      <p class="notice" data-en="Privacy and fairness: never store passwords, OTPs, bank login details, full account/card numbers or unnecessary identity documents in vendor notes. A missing document is a follow-up item, not proof of misconduct. Give the supplier a fair chance to clarify disputed facts." data-mr="गोपनीयता आणि निष्पक्षता: पासवर्ड, OTP, बँक लॉगिन, पूर्ण खाते/कार्ड क्रमांक किंवा अनावश्यक ओळखपत्रे विक्रेता नोंदीत साठवू नका. कागदपत्र नसणे म्हणजे गैरवर्तनाचा पुरावा नाही; ती पुढील कार्यवाहीची बाब आहे. वादग्रस्त तथ्ये स्पष्ट करण्याची योग्य संधी पुरवठादाराला द्या.">Privacy and fairness: never store passwords, OTPs, bank login details, full account/card numbers or unnecessary identity documents in vendor notes. A missing document is a follow-up item, not proof of misconduct. Give the supplier a fair chance to clarify disputed facts.</p>
    </section>
    ${card('Active vendors', String(rows.filter((v) => v.active).length), 'Registered service providers')}
    ${table([{ label: 'Vendor' }, { label: 'Service' }, { label: 'Contact person' }, { label: 'Phone' }, { label: 'Email' }, { label: 'Status' }],
      rows.map((v) => [v.name, v.category, v.contact_person || '—', v.phone || '—', v.email || '—', badge(v.active ? 'Active' : 'Inactive', v.active ? 'good' : 'muted')]),
      { empty: 'No vendors registered yet.' })}
    ${editable ? html`<h2>Add a vendor</h2>${form({ action: '/admin/vendors', csrf: r.csrf, submit: 'Save vendor', body: html`
      ${field({ label: 'Vendor / business name', name: 'name', required: true })}
      ${field({ label: 'Service category', name: 'category', required: true, placeholder: 'e.g. Lift AMC, Plumbing, Security' })}
      ${field({ label: 'Contact person', name: 'contact_person' })}
      ${field({ label: 'Phone', name: 'phone', type: 'tel' })}
      ${field({ label: 'Email', name: 'email', type: 'email' })}
      ${field({ label: 'Notes', name: 'notes', type: 'textarea' })}
    `})}` : ''}
  `});
}

function createVendor(r) {
  requireUser(r, 'maintenance.manage');
  const name = text(r.fields.name, 120), category = text(r.fields.category, 80);
  const contact = text(r.fields.contact_person, 100), phone = text(r.fields.phone, 30);
  const email = text(r.fields.email, 254).toLowerCase(), notes = text(r.fields.notes, 1000);
  if (!name || !category) throw new UserError('Enter the vendor name and service category.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError('Enter a valid vendor email address.');
  transaction(r.c.db, () => {
    const saved = run(r.c.db, 'INSERT INTO vendors (name, category, contact_person, phone, email, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      name, category, contact || null, phone || null, email || null, notes || null, new Date().toISOString());
    appendAudit(r.c.db, { actorId: r.user.id, action: 'VENDOR_CREATED', entity: 'vendors', entityId: saved.lastId, payload: { category } });
  });
  flashRedirect(r, '/admin/vendors', 'ok', 'Vendor added to the directory.');
}

function assetsPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const rows = many(db, `SELECT a.*, v.name AS vendor_name FROM assets a LEFT JOIN vendors v ON v.id = a.vendor_id
    ORDER BY CASE a.status WHEN 'UNDER_REPAIR' THEN 0 WHEN 'ACTIVE' THEN 1 ELSE 2 END, a.next_service_on IS NULL, a.next_service_on LIMIT 500`);
  const vendors = many(db, 'SELECT id, name FROM vendors WHERE active = 1 ORDER BY name COLLATE NOCASE');
  const editable = can(r.user, 'maintenance.manage');
  const today = istDate();
  const due = rows.filter((a) => a.status !== 'RETIRED' && a.next_service_on && a.next_service_on <= today).length;
  render(r, { title: 'Assets & AMC', body: html`
    <h1>Building assets & service calendar</h1>
    <p class="muted">Register shared building equipment and track warranty, AMC provider and next service. Add common-property assets, not personal flat appliances.</p>
    <section class="cards">
      ${card('Assets registered', String(rows.length), 'Building equipment')}
      ${card('Service due', String(due), 'Due today or overdue', due ? 'warn' : '')}
      ${card('Under repair', String(rows.filter((a) => a.status === 'UNDER_REPAIR').length), 'Needs follow-up')}
    </section>
    ${table([{ label: 'Asset / equipment' }, { label: 'Category' }, { label: 'Location' }, { label: 'Vendor / AMC' }, { label: 'Warranty until' }, { label: 'Next service' }, { label: 'Status' }, { label: 'Update' }],
      rows.map((a) => [a.name, a.category, a.location || '—', a.vendor_name || 'Not assigned', a.warranty_until ? fmtDate(a.warranty_until) : '—',
        a.next_service_on ? fmtDate(a.next_service_on) : 'Not scheduled', badge(label(a.status), toneFor(a.status)),
        editable && a.status !== 'RETIRED' ? form({ action: `/admin/assets/${a.id}/status`, csrf: r.csrf, submit: 'Update', body: field({ label: 'Status', name: 'status', type: 'select', value: a.status, options: ASSET_STATUSES.map((s) => ({ value: s, label: label(s) })) }) }) : '—']),
      { empty: 'No building assets registered yet.' })}
    ${editable ? html`<h2>Register an asset</h2>${form({ action: '/admin/assets', csrf: r.csrf, submit: 'Save asset', body: html`
      ${field({ label: 'Asset name', name: 'name', required: true, placeholder: 'e.g. Passenger Lift 1' })}
      ${field({ label: 'Category', name: 'category', required: true, placeholder: 'Lift, pump, DG set, fire system, STP…' })}
      ${field({ label: 'Location', name: 'location' })}
      ${field({ label: 'Installed on', name: 'installed_on', type: 'date' })}
      ${field({ label: 'Warranty until', name: 'warranty_until', type: 'date' })}
      ${field({ label: 'Service interval (months)', name: 'service_interval_months', type: 'number', min: '1', max: '120' })}
      ${field({ label: 'Next service due', name: 'next_service_on', type: 'date' })}
      ${field({ label: 'AMC / service vendor', name: 'vendor_id', type: 'select', options: [{ value: '', label: 'Not assigned' }, ...vendors.map((v) => ({ value: v.id, label: v.name }))] })}
      ${field({ label: 'Notes', name: 'notes', type: 'textarea' })}
    `})}` : ''}
  `});
}

function createAsset(r) {
  requireUser(r, 'maintenance.manage');
  const name = text(r.fields.name, 120), category = text(r.fields.category, 80);
  if (!name || !category) throw new UserError('Enter the asset name and category.');
  const location = text(r.fields.location, 120);
  const installed = optionalDate(r.fields.installed_on, 'Installation date');
  const warranty = optionalDate(r.fields.warranty_until, 'Warranty date');
  const nextService = optionalDate(r.fields.next_service_on, 'Next service date');
  const intervalRaw = String(r.fields.service_interval_months ?? '').trim();
  const interval = intervalRaw ? parseCount(intervalRaw) : null;
  if (intervalRaw && (!interval || interval > 120)) throw new UserError('Service interval must be between 1 and 120 months.');
  const vendorId = optionalId(r.fields.vendor_id, 'vendor');
  if (vendorId && !one(r.c.db, 'SELECT id FROM vendors WHERE id = ? AND active = 1', vendorId)) throw new UserError('That vendor is not available.');
  const notes = text(r.fields.notes, 1000), now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO assets (name, category, location, installed_on, warranty_until, service_interval_months, next_service_on, vendor_id, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      name, category, location || null, installed, warranty, interval, nextService, vendorId, notes || null, now, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'ASSET_CREATED', entity: 'assets', entityId: saved.lastId, payload: { category } });
  });
  flashRedirect(r, '/admin/assets', 'ok', 'Building asset registered.');
}

function updateAssetStatus(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id), status = text(r.fields.status, 30);
  if (!ASSET_STATUSES.includes(status)) throw new UserError('Choose a valid asset status.');
  const asset = one(r.c.db, 'SELECT id, status FROM assets WHERE id = ?', id);
  if (!asset) throw new HttpError(404, 'Asset not found.');
  if (asset.status === 'RETIRED' && status !== 'RETIRED') throw new UserError('A retired asset cannot be reactivated in this register. Add a new record if it is replaced.');
  transaction(r.c.db, () => {
    run(r.c.db, 'UPDATE assets SET status = ?, updated_at = ? WHERE id = ?', status, new Date().toISOString(), id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'ASSET_STATUS_CHANGED', entity: 'assets', entityId: id, payload: { from: asset.status, to: status } });
  });
  flashRedirect(r, '/admin/assets', 'ok', 'Asset status updated.');
}

function workOrdersPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const rows = many(db, `SELECT w.*, a.name AS asset_name, v.name AS vendor_name, u.name AS assignee_name,
      q.id AS source_request_id, q.flat_id AS source_request_flat_id,
      e.id AS service_event_id, e.cost_paise AS recorded_service_cost, e.evidence_reference AS service_evidence_reference,
      (SELECT COUNT(*) FROM voucher_work_order_links l JOIN vouchers v ON v.id=l.voucher_id WHERE l.work_order_id=w.id) AS linked_voucher_count,
      (SELECT COALESCE(SUM(v.gross_paise),0) FROM voucher_work_order_links l JOIN vouchers v ON v.id=l.voucher_id WHERE l.work_order_id=w.id AND v.status='APPROVED') AS approved_voucher_total,
      (SELECT GROUP_CONCAT(v.voucher_no || ' · ' || v.status, ', ') FROM voucher_work_order_links l JOIN vouchers v ON v.id=l.voucher_id WHERE l.work_order_id=w.id) AS linked_voucher_refs
    FROM work_orders w
    LEFT JOIN assets a ON a.id = w.asset_id LEFT JOIN vendors v ON v.id = w.vendor_id LEFT JOIN users u ON u.id = w.assignee_user_id
    LEFT JOIN member_requests q ON q.id = w.member_request_id
    LEFT JOIN asset_service_events e ON e.work_order_id = w.id
    ORDER BY CASE w.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END, w.due_on IS NULL, w.due_on, w.id DESC LIMIT 500`);
  const requestedIdRaw = r.url.searchParams.get('request_id') ?? '';
  const requestedId = requestedIdRaw ? optionalId(requestedIdRaw, 'member request') : null;
  const linkedRequest = requestedId ? one(db, 'SELECT id, kind, body, status FROM member_requests WHERE id = ?', requestedId) : null;
  if (requestedId && (!linkedRequest || linkedRequest.kind !== 'MAINTENANCE')) throw new HttpError(404, 'Maintenance request not found.');
  const assets = many(db, "SELECT id, name FROM assets WHERE status <> 'RETIRED' ORDER BY name");
  const vendors = many(db, 'SELECT id, name FROM vendors WHERE active = 1 ORDER BY name');
  const officers = many(db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name");
  const editable = can(r.user, 'maintenance.manage'), today = istDate();
  const open = rows.filter((w) => ['OPEN', 'IN_PROGRESS'].includes(w.status));
  const overdue = open.filter((w) => w.due_on && w.due_on < today).length;
  render(r, { title: 'Work orders', body: html`
    <h1>Repairs & work orders</h1>
    <p class="muted">Log the issue, assign a vendor, set a target date and track completion. Payments are not posted here; record approved invoices through vouchers and the approval process.</p>
    <section class="panel work-order-playbook" aria-labelledby="work-order-playbook-title">
      <p class="eyebrow" data-en="NEW TO REPAIRS? FOLLOW THIS SIMPLE JOB FILE" data-mr="दुरुस्तीचे काम प्रथमच हाताळत आहात? ही सोपी कार्यपद्धती वापरा">NEW TO REPAIRS? FOLLOW THIS SIMPLE JOB FILE</p>
      <h2 id="work-order-playbook-title" data-en="A good work order protects residents, the committee and the vendor." data-mr="चांगली कार्यादेश नोंद रहिवासी, समिती आणि विक्रेता तिघांचेही संरक्षण करते.">A good work order protects residents, the committee and the vendor.</h2>
      <p class="muted" data-en="You do not need engineering or procurement experience. Record what is known, label estimates as estimates, and leave unknown items open for follow-up." data-mr="अभियांत्रिकी किंवा खरेदीचा अनुभव आवश्यक नाही. उपलब्ध माहिती नोंदवा, अंदाजाला अंदाज म्हणूनच नमूद करा आणि अज्ञात बाबी पुढील तपासणीसाठी खुल्या ठेवा.">You do not need engineering or procurement experience. Record what is known, label estimates as estimates, and leave unknown items open for follow-up.</p>
      <ol>
        <li><strong data-en="Describe the problem" data-mr="समस्या स्पष्ट लिहा">Describe the problem</strong> — <span data-en="Exact wing/floor/asset, symptoms, date noticed, photos or resident request reference." data-mr="अचूक विंग/मजला/उपकरण, लक्षणे, लक्षात आलेली तारीख, फोटो किंवा रहिवासी विनंती क्रमांक.">Exact wing/floor/asset, symptoms, date noticed, photos or resident request reference.</span></li>
        <li><strong data-en="Assign accountability" data-mr="जबाबदारी निश्चित करा">Assign accountability</strong> — <span data-en="Name one internal officer to coordinate; record the vendor only after the committee's applicable approval." data-mr="समन्वयासाठी एक अंतर्गत पदाधिकारी निश्चित करा; लागू समिती मान्यतेनंतरच विक्रेत्याची नोंद करा.">Name one internal officer to coordinate; record the vendor only after the committee's applicable approval.</span></li>
        <li><strong data-en="Define scope before work" data-mr="कामापूर्वी व्याप्ती निश्चित करा">Define scope before work</strong> — <span data-en="Capture inspection findings, written scope, comparable quotations and approval/resolution reference where required. An estimate is not spending approval." data-mr="तपासणी निष्कर्ष, लेखी कामाची व्याप्ती, तुलनात्मक कोटेशन्स आणि आवश्यकतेनुसार मान्यता/ठरावाचा संदर्भ जतन करा. अंदाज म्हणजे खर्चाची मंजुरी नाही.">Capture inspection findings, written scope, comparable quotations and approval/resolution reference where required. An estimate is not spending approval.</span></li>
        <li><strong data-en="Prove delivery" data-mr="काम पूर्ण झाल्याचा पुरावा ठेवा">Prove delivery</strong> — <span data-en="Keep dated before/after photos, service report, replaced-parts details, test results and recipient/inspector identity." data-mr="तारीख असलेले आधी/नंतरचे फोटो, सेवा अहवाल, बदललेल्या भागांचा तपशील, चाचणी निष्कर्ष आणि स्वीकारकर्ता/तपासकाची ओळख जतन करा.">Keep dated before/after photos, service report, replaced-parts details, test results and recipient/inspector identity.</span></li>
        <li><strong data-en="Independent check and invoice match" data-mr="स्वतंत्र तपासणी आणि बिल जुळवा">Independent check and invoice match</strong> — <span data-en="A person other than the submitter checks the result. Match invoice to approved scope, measured delivery and evidence; payment follows the separate voucher/approval process." data-mr="नोंद करणाऱ्याव्यतिरिक्त दुसरी व्यक्ती काम तपासते. बिल मंजूर व्याप्ती, प्रत्यक्ष काम आणि पुराव्याशी जुळवा; देयक स्वतंत्र व्हाउचर/मान्यता प्रक्रियेतूनच जाते.">A person other than the submitter checks the result. Match invoice to approved scope, measured delivery and evidence; payment follows the separate voucher/approval process.</span></li>
      </ol>
      <p class="notice" data-en="Safety first: isolate the area and contact qualified emergency/technical help for exposed wiring, fire, lift entrapment, structural danger or other immediate risk. Do not wait for an app update. Never mark a job complete just because a vendor says it is done." data-mr="सुरक्षा प्रथम: उघडी विद्युत तार, आग, लिफ्टमध्ये अडकणे, संरचनात्मक धोका किंवा तातडीचा धोका असल्यास जागा सुरक्षित करून पात्र आपत्कालीन/तांत्रिक मदत घ्या. अॅपवरील नोंदीची वाट पाहू नका. विक्रेत्याने काम पूर्ण सांगितले म्हणूनच काम पूर्ण म्हणून नोंदवू नका.">Safety first: isolate the area and contact qualified emergency/technical help for immediate risks. Never mark a job complete just because a vendor says it is done.</p>
    </section>
    <section class="cards">
      ${card('Open work', String(open.length), 'Awaiting action')}
      ${card('Overdue', String(overdue), 'Past target date', overdue ? 'warn' : '')}
      ${card('Completed', String(rows.filter((w) => w.status === 'COMPLETED').length), 'In this register')}
    </section>
    ${table([{ label: 'Issue / job' }, { label: 'Member request' }, { label: 'Asset' }, { label: 'Internal owner / vendor' }, { label: 'Priority' }, { label: 'Due' }, { label: 'Estimate' }, { label: 'Status' }, { label: 'Asset service history' }, { label: 'Voucher trace' }, { label: 'Action' }],
      rows.map((w) => [html`<a href="/admin/work-orders/${w.id}"><strong>${w.title}</strong></a><br><small>${w.description}</small>${w.closure_note ? html`<br><small class="evidence-note">Closure evidence: ${w.closure_note}</small>` : ''}`, w.source_request_id ? html`<a href="/admin/requests">Request #${w.source_request_id}</a>` : 'Standalone job', w.asset_name || 'General', html`<strong>${w.assignee_name || 'Unassigned'}</strong><br><small>${w.vendor_name || 'No vendor'}</small>`,
        badge(label(w.priority), w.priority === 'URGENT' ? 'bad' : w.priority === 'HIGH' ? 'warn' : 'muted'),
        w.due_on ? fmtDate(w.due_on) : '—', w.estimated_cost_paise === null ? '—' : rs(w.estimated_cost_paise),
        badge(label(w.status), toneFor(w.status)),
        w.service_event_id
          ? html`<a href="/admin/asset-lifecycle">Recorded · #${w.service_event_id}</a><br><small>${rs(w.recorded_service_cost || 0)} · ${w.service_evidence_reference}</small>`
          : w.status === 'COMPLETED' && w.asset_id
            ? html`<a class="button small" href="/admin/asset-lifecycle?work_order_id=${w.id}">Record service history</a>`
            : w.asset_id ? 'Awaiting job completion' : 'No asset linked',
        w.linked_voucher_count > 0
          ? html`<a href="/admin/vouchers">${w.linked_voucher_count} voucher(s)</a><br><small>Approved total: ${rs(w.approved_voucher_total || 0)}</small><br><small>${w.linked_voucher_refs}</small>`
          : can(r.user, 'voucher.manage') && w.status !== 'CANCELLED' ? html`<a class="button small" href="/admin/vouchers?work_order_id=${w.id}">Link payment voucher</a>` : 'No voucher linked',
        editable && ['OPEN', 'IN_PROGRESS'].includes(w.status)
          ? form({ action: `/admin/work-orders/${w.id}/status`, csrf: r.csrf, submit: 'Update', body: html`${field({ label: 'Move to', name: 'status', type: 'select', value: w.status, options: (w.status === 'OPEN' ? ['IN_PROGRESS', 'CANCELLED'] : ['COMPLETED', 'CANCELLED']).map((s) => ({ value: s, label: label(s) })) })}${field({ label: 'Completion evidence / service report (required to complete)', name: 'closure_note', type: 'textarea', rows: 2, placeholder: 'What was checked, repaired or verified?' })}` })
          : '—']),
      { empty: 'No work orders yet. Record the first repair or maintenance task below.' })}
    ${editable ? html`<h2>${linkedRequest ? `Create work order for member request #${linkedRequest.id}` : 'Log a repair / work order'}</h2>
      ${linkedRequest ? html`<p class="notice">Member request: ${linkedRequest.body}<br><span class="muted">The work order will remain linked to this request. Internal notes and financial estimates are not shown to the member.</span></p>` : ''}
      ${linkedRequest && linkedRequest.status !== 'OPEN' ? html`<p class="muted">This request is already closed. A new linked work order cannot be created.</p>` : form({ action: '/admin/work-orders', csrf: r.csrf, submit: 'Create work order', body: html`
      ${requestedId ? html`<input type="hidden" name="member_request_id" value="${requestedId}">` : ''}
      ${field({ label: 'Issue / job title', name: 'title', required: true, value: linkedRequest ? `Request #${linkedRequest.id} · Maintenance follow-up` : '', placeholder: 'e.g. A Wing overhead pump vibration' })}
      ${field({ label: 'Description and location', name: 'description', required: true, type: 'textarea', value: linkedRequest?.body ?? '' })}
      ${field({ label: 'Related asset', name: 'asset_id', type: 'select', options: [{ value: '', label: 'General / not linked' }, ...assets.map((a) => ({ value: a.id, label: a.name }))] })}
      ${field({ label: 'Assigned vendor', name: 'vendor_id', type: 'select', options: [{ value: '', label: 'Not assigned yet' }, ...vendors.map((v) => ({ value: v.id, label: v.name }))] })}
      ${field({ label: 'Internal owner (registered committee officer)', name: 'assignee_user_id', type: 'select', options: [{ value: '', label: 'Not assigned' }, ...officers.map((u) => ({ value: u.id, label: `${u.name} · ${u.role}` }))] })}
      ${field({ label: 'Priority', name: 'priority', type: 'select', value: 'MEDIUM', options: PRIORITIES.map((p) => ({ value: p, label: label(p) })) })}
      ${field({ label: 'Target completion date', name: 'due_on', type: 'date' })}
      ${field({ label: 'Estimated cost (₹, optional)', name: 'estimated_cost', placeholder: 'Estimate only; no payment is recorded' })}
    `})}` : ''}
  `});
}

function createWorkOrder(r) {
  requireUser(r, 'maintenance.manage');
  const title = text(r.fields.title, 140), description = text(r.fields.description, 2000);
  if (!title || !description) throw new UserError('Enter the work title and describe the issue.');
  const assetId = optionalId(r.fields.asset_id, 'asset'), vendorId = optionalId(r.fields.vendor_id, 'vendor');
  const assigneeUserId = optionalId(r.fields.assignee_user_id, 'assignee');
  const memberRequestId = optionalId(r.fields.member_request_id, 'member request');
  if (memberRequestId) {
    const request = one(r.c.db, 'SELECT id, kind, status FROM member_requests WHERE id = ?', memberRequestId);
    if (!request || request.kind !== 'MAINTENANCE' || request.status !== 'OPEN') throw new UserError('Choose an open maintenance request from the service desk.');
    const activeLinked = one(r.c.db, "SELECT COUNT(*) AS n FROM work_orders WHERE member_request_id = ? AND status IN ('OPEN','IN_PROGRESS')", memberRequestId).n;
    if (activeLinked > 0) throw new UserError('This request already has an active work order. Update that job instead of creating a duplicate.');
  }
  if (assigneeUserId && !one(r.c.db, "SELECT id FROM users WHERE id = ? AND active = 1 AND role <> 'MEMBER'", assigneeUserId)) throw new UserError('Choose an active committee officer as the internal owner.');
  if (assetId && !one(r.c.db, "SELECT id FROM assets WHERE id = ? AND status <> 'RETIRED'", assetId)) throw new UserError('Choose an active building asset.');
  if (vendorId && !one(r.c.db, 'SELECT id FROM vendors WHERE id = ? AND active = 1', vendorId)) throw new UserError('Choose an active vendor.');
  const priority = text(r.fields.priority, 20);
  if (!PRIORITIES.includes(priority)) throw new UserError('Choose a valid priority.');
  const dueOn = optionalDate(r.fields.due_on, 'Target completion date');
  const estimateRaw = String(r.fields.estimated_cost ?? '').trim(), estimate = estimateRaw ? parseRupees(estimateRaw) : null;
  if (estimateRaw && (estimate === null || estimate <= 0)) throw new UserError('Enter a valid estimated cost in rupees, up to two decimal places.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO work_orders (asset_id, member_request_id, vendor_id, assignee_user_id, title, description, priority, estimated_cost_paise, opened_on, due_on, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      assetId, memberRequestId, vendorId, assigneeUserId, title, description, priority, estimate, istDate(), dueOn, r.user.id, now, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'WORK_ORDER_CREATED', entity: 'work_orders', entityId: saved.lastId, payload: { priority, assetId, vendorId, assigneeUserId, memberRequestId } });
  });
  flashRedirect(r, '/admin/work-orders', 'ok', 'Work order created and added to the follow-up list.');
}

function updateWorkOrderStatus(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id), next = text(r.fields.status, 30);
  const work = one(r.c.db, 'SELECT id, status FROM work_orders WHERE id = ?', id);
  const closureNote = text(r.fields.closure_note, 1500);
  if (next === 'COMPLETED' && !closureNote) throw new UserError('Add a short service report or completion evidence before closing this work order.');
  if (!work) throw new HttpError(404, 'Work order not found.');
  const allowed = work.status === 'OPEN' ? ['IN_PROGRESS', 'CANCELLED'] : work.status === 'IN_PROGRESS' ? ['COMPLETED', 'CANCELLED'] : [];
  if (!allowed.includes(next)) throw new UserError('That status change is not allowed. Refresh the page and choose the next available step.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    run(r.c.db, 'UPDATE work_orders SET status = ?, completed_on = ?, closure_note = CASE WHEN ? = \'COMPLETED\' THEN ? ELSE closure_note END, updated_at = ? WHERE id = ?', next, next === 'COMPLETED' ? istDate() : null, next, closureNote || null, now, id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'WORK_ORDER_STATUS_CHANGED', entity: 'work_orders', entityId: id, payload: { from: work.status, to: next, hasClosureEvidence: Boolean(closureNote) } });
  });
  flashRedirect(r, '/admin/work-orders', 'ok', `Work order moved to ${label(next)}.`);
}



function workOrderDetailPage(r) {
  requireUser(r, 'admin.view');
  const id = idParam(r.params.id), db = r.c.db;
  const work = one(db, 'SELECT w.*, a.name AS asset_name, v.name AS vendor_name, u.name AS assignee_name, maker.name AS creator_name FROM work_orders w LEFT JOIN assets a ON a.id=w.asset_id LEFT JOIN vendors v ON v.id=w.vendor_id LEFT JOIN users u ON u.id=w.assignee_user_id LEFT JOIN users maker ON maker.id=w.created_by WHERE w.id=?', id);
  if (!work) throw new HttpError(404, 'Work order not found.');
  const events = many(db, "SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.entity='work_orders' AND a.entity_id=? AND a.action IN ('WORK_ORDER_STAGE_RECORDED','WORK_ORDER_INDEPENDENT_REVIEW') ORDER BY a.seq DESC LIMIT 100", String(id));
  const serviceHistory = work.asset_id ? many(db, "SELECT e.*,u.name AS recorder FROM asset_service_events e LEFT JOIN users u ON u.id=e.recorded_by WHERE e.work_order_id=? ORDER BY e.service_on DESC,e.id DESC", id) : [];
  const linkedVouchers = many(db, "SELECT v.*,u.name AS maker FROM voucher_work_order_links l JOIN vouchers v ON v.id=l.voucher_id LEFT JOIN users u ON u.id=v.created_by WHERE l.work_order_id=? ORDER BY v.id DESC", id);
  const vendorContext = work.vendor_id ? many(db, `SELECT po.id,po.po_no,po.status,po.approved_amount_paise,po.issued_at,p.request_no,p.title,
      (SELECT COALESCE(SUM(d.accepted_paise),0) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id) accepted_paise,
      (SELECT COUNT(*) FROM purchase_order_deliveries d WHERE d.purchase_order_id=po.id AND d.status='RECEIVED') pending_inspections,
      (SELECT COALESCE(SUM(i.total_paise),0) FROM vendor_invoices i WHERE i.purchase_order_id=po.id) invoice_total,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='PENDING_REVIEW') pending_invoices,
      (SELECT COUNT(*) FROM vendor_invoices i WHERE i.purchase_order_id=po.id AND i.status='DISPUTED') disputed_invoices
    FROM purchase_orders po JOIN procurement_requests p ON p.id=po.request_id
    WHERE po.vendor_id=? AND po.status!='CANCELLED' ORDER BY po.issued_at DESC LIMIT 20`, work.vendor_id) : [];
  const editable = can(r.user, 'maintenance.manage');
  const reviewable = can(r.user, 'governance.manage');
  const completion = events.find(e => e.action === 'WORK_ORDER_STAGE_RECORDED' && JSON.parse(e.payload).stage === 'COMPLETION');
  const priorReview = events.find(e => e.action === 'WORK_ORDER_INDEPENDENT_REVIEW');
  const mayReview = reviewable && work.status === 'COMPLETED' && completion && completion.actor_id !== r.user.id && work.created_by !== r.user.id && !priorReview;
  render(r, { title: 'Work order #' + id, body: html`
    <p><a href="/admin/work-orders">← Work orders</a></p>
    <h1>Work order #${id} · ${work.title}</h1>
    <p class="muted">A single job file for inspection, scope, progress, completion evidence and independent review. This does not approve expenditure or certify an invoice.</p>
    <section class="panel">
      <h2>Job brief</h2><p>${work.description}</p>
      <p><strong>Asset:</strong> ${work.asset_name || 'General'} · <strong>Vendor:</strong> ${work.vendor_name || 'Not assigned'}</p>
      <p><strong>Internal owner:</strong> ${work.assignee_name || 'Unassigned'} · <strong>Priority:</strong> ${label(work.priority)}</p>
      <p><strong>Status:</strong> ${label(work.status)} · <strong>Opened:</strong> ${fmtDate(work.opened_on)} · <strong>Due:</strong> ${work.due_on ? fmtDate(work.due_on) : 'Not set'}</p>
      <p><strong>Estimate:</strong> ${work.estimated_cost_paise == null ? 'Not recorded' : rs(work.estimated_cost_paise)} (estimate only)</p>
      <p><strong>Created by:</strong> ${work.creator_name || '—'}</p>
      ${work.closure_note ? html`<p><strong>Completion note:</strong> ${work.closure_note}</p>` : ''}
    </section>
    <section class="panel">
      <h2>Connected evidence & financial trace</h2>
      <p class="muted">This section joins only records that have an explicit work-order or asset link. Vendor purchase-order history is shown separately as context and is not represented as a commitment for this job.</p>
      <h3>Asset service history linked to this work order</h3>
      ${serviceHistory.length ? html`<ul>${serviceHistory.map(e=>html`<li><strong>${e.service_type}</strong> · ${fmtDate(e.service_on)} · ${rs(e.cost_paise)} · ${e.downtime_hours} downtime hours<p>${e.notes || 'No service note recorded.'}</p><small>Evidence: ${e.evidence_reference} · Recorded by ${e.recorder || 'Officer'}</small></li>`)}</ul>` : '<p class="muted">No asset service event is explicitly linked to this job yet.</p>'}
      <p><a href="/admin/asset-lifecycle${work.id ? '?work_order_id='+id : ''}">Open asset service register →</a></p>
      <h3>Explicitly linked payment vouchers</h3>
      ${linkedVouchers.length ? table([{label:'Voucher'},{label:'Payee / purpose'},{label:'Gross'},{label:'Status'},{label:'Recorded by'}],linkedVouchers.map(v=>[html`<a href="/admin/vouchers">${v.voucher_no}</a>`,v.vendor_name+' · '+v.description,rs(v.gross_paise),badge(label(v.status),toneFor(v.status)),v.maker || '—']),{empty:'No linked vouchers.'}) : '<p class="muted">No voucher is explicitly linked to this work order. A vendor invoice or approval does not itself establish payment.</p>'}
      <h3>Other purchase orders for the same vendor (context only)</h3>
      ${vendorContext.length ? table([{label:'PO / requirement'},{label:'Committed'},{label:'Accepted'},{label:'Pending inspection'},{label:'Invoice captured'},{label:'Invoice exceptions'}],vendorContext.map(p=>[html`<a href="/admin/po-fulfilment">${p.po_no} · ${p.request_no}</a><br><small>${p.title}</small>`,rs(p.approved_amount_paise),rs(p.accepted_paise),p.pending_inspections,p.invoice_total ? rs(p.invoice_total) : '—',(p.pending_invoices ? p.pending_invoices+' pending' : '')+(p.disputed_invoices ? ' · '+p.disputed_invoices+' disputed' : '') || 'None recorded']),{empty:'No vendor PO history.'}) : '<p class="muted">No purchase-order history for an assigned vendor.</p>'}
      <p class="notice">Vendor-level purchase orders above are not linked to this work order. Do not allocate their value, delivery, invoices or payments to this job without an explicit approved source relationship. Invoice review and payment approval remain separate controls.</p>
    </section>
    <section class="panel">
      <h2>Record an operational stage</h2>
      ${editable && work.status !== 'CANCELLED' ? form({ action: '/admin/work-orders/' + id + '/stage', csrf: r.csrf, submit: 'Save stage evidence', body: html`
        ${field({label:'Stage',name:'stage',type:'select',required:true,options:[{value:'INSPECTION',label:'Inspection / findings'},{value:'SCOPE',label:'Scope / approval reference'},{value:'PROGRESS',label:'Work progress'},{value:'COMPLETION',label:'Completion evidence'}]})}
        ${field({label:'What was observed or done?',name:'note',type:'textarea',required:true,rows:3})}
        ${field({label:'Evidence reference (document / photo / report ID)',name:'evidence_reference',required:true})}
      `}) : '<p class="muted">Read-only access or cancelled job.</p>'}
      <p class="muted">Stage entries are appended to the hash-chained audit log. Store evidence in the approved document vault and enter its reference here.</p>
    </section>
    <section class="panel">
      <h2>Independent completion review</h2>
      ${priorReview ? html`<p><strong>${JSON.parse(priorReview.payload).decision === 'VERIFIED' ? 'Independently checked' : 'Returned for more work'}</strong></p><p>${JSON.parse(priorReview.payload).note}</p><small>Reviewed by ${priorReview.actor_name || 'Officer'} · ${fmtDate(priorReview.ts.slice(0,10))}</small>` : mayReview ? form({action:'/admin/work-orders/' + id + '/review',csrf:r.csrf,submit:'Record independent review',body:html`
        ${field({label:'Decision',name:'decision',type:'select',required:true,options:[{value:'VERIFIED',label:'Verified — evidence reviewed'},{value:'RETURNED',label:'Return for more work'}]})}
        ${field({label:'What did you independently inspect?',name:'note',type:'textarea',required:true,rows:3})}
        ${field({label:'Evidence reference checked',name:'evidence_reference',required:true})}
      `}) : '<p class="muted">Available only after completion evidence is recorded, and only to a different authorised governance reviewer. Legacy completion is not independent verification.</p>'}
      <p class="notice">A review records that the stated evidence was checked. It does not certify workmanship, statutory compliance, invoice accuracy or authorise payment.</p>
    </section>
    <section class="panel"><h2>Evidence & audit timeline</h2>
      ${events.length ? html`<ol>${events.map(e => { const p=JSON.parse(e.payload); return html`<li><strong>${p.stage || ('Independent review · ' + p.decision)}</strong> · ${e.actor_name || 'Officer'} · ${fmtDate(e.ts.slice(0,10))}<p>${p.note || '—'}</p><small>Evidence: ${p.evidence_reference || '—'} · Audit #${e.seq} · ${e.hash.slice(0,16)}…</small></li>`; })}</ol>` : '<p class="muted">No stage records yet. Add the first inspection finding above.</p>'}
    </section>
  `});
}

function recordWorkOrderStage(r) {
  requireUser(r, 'maintenance.manage');
  const id=idParam(r.params.id), stage=text(r.fields.stage,30), note=text(r.fields.note,1500), evidence=text(r.fields.evidence_reference,180);
  const work=one(r.c.db,'SELECT id,status FROM work_orders WHERE id=?',id);
  if(!work) throw new HttpError(404,'Work order not found.');
  if(work.status==='CANCELLED') throw new UserError('A cancelled work order cannot receive new stage records.');
  if(!['INSPECTION','SCOPE','PROGRESS','COMPLETION'].includes(stage) || !note || !evidence) throw new UserError('Choose a stage and enter the note and evidence reference.');
  if(stage==='COMPLETION' && work.status!=='COMPLETED') throw new UserError('Move the work order to Completed with a service report first.');
  transaction(r.c.db,()=>appendAudit(r.c.db,{actorId:r.user.id,action:'WORK_ORDER_STAGE_RECORDED',entity:'work_orders',entityId:id,payload:{stage,note,evidence_reference:evidence}}));
  flashRedirect(r,'/admin/work-orders/' + id,'ok','Stage evidence added to the job file.');
}

function reviewWorkOrder(r) {
  requireUser(r, 'admin.view');
  if(!can(r.user,'governance.manage')) throw new HttpError(403,'Independent governance review permission is required.');
  const id=idParam(r.params.id), decision=text(r.fields.decision,20), note=text(r.fields.note,1500), evidence=text(r.fields.evidence_reference,180);
  const work=one(r.c.db,'SELECT id,status,created_by FROM work_orders WHERE id=?',id);
  if(!work) throw new HttpError(404,'Work order not found.');
  const completion=one(r.c.db,"SELECT actor_id FROM audit_log WHERE entity='work_orders' AND entity_id=? AND action='WORK_ORDER_STAGE_RECORDED' AND json_extract(payload,'$.stage')='COMPLETION' ORDER BY seq DESC LIMIT 1",String(id));
  const prior=one(r.c.db,"SELECT seq FROM audit_log WHERE entity='work_orders' AND entity_id=? AND action='WORK_ORDER_INDEPENDENT_REVIEW' LIMIT 1",String(id));
  if(work.status!=='COMPLETED' || !completion || completion.actor_id===r.user.id || work.created_by===r.user.id || prior) throw new UserError('Independent review requires a completed job, recorded completion evidence, a different reviewer, and no prior review.');
  if(!['VERIFIED','RETURNED'].includes(decision)||!note||!evidence) throw new UserError('Enter a valid review decision, note and evidence reference.');
  transaction(r.c.db,()=>appendAudit(r.c.db,{actorId:r.user.id,action:'WORK_ORDER_INDEPENDENT_REVIEW',entity:'work_orders',entityId:id,payload:{decision,note,evidence_reference:evidence}}));
  flashRedirect(r,'/admin/work-orders/' + id,'ok',decision==='VERIFIED'?'Independent check recorded.':'Job returned for more work.');
}


const MEETING_TYPES = ['COMMITTEE', 'AGM', 'SGM', 'OTHER'];
const ACTION_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

function meetingsPage(r) {
  requireUser(r, 'admin.view');
  const rows = many(r.c.db, `SELECT m.*, u.name AS creator,
    (SELECT COUNT(*) FROM committee_actions a WHERE a.meeting_id = m.id) AS action_count
    FROM committee_meetings m LEFT JOIN users u ON u.id = m.created_by
    ORDER BY m.meeting_on DESC, m.id DESC LIMIT 200`);
  const editable = can(r.user, 'maintenance.manage');
  render(r, { title: 'Committee meetings', body: html`
    <h1>Meeting register & minutes</h1>
    <p class="muted">Keep a dated record of committee meetings, AGM/SGM discussions, minutes and decisions. This register helps organise records; it does not replace statutory notices, quorum checks, signatures or legally required minute books.</p>
    ${table([{ label: 'Date' }, { label: 'Meeting' }, { label: 'Type' }, { label: 'Minutes / decisions' }, { label: 'Actions' }, { label: 'Recorded by' }],
      rows.map((m) => [fmtDate(m.meeting_on), m.title, label(m.meeting_type), m.minutes || '—', String(m.action_count), m.creator || '—']),
      { empty: 'No meetings recorded yet.' })}
    ${editable ? html`<h2>Record a meeting</h2>${form({ action: '/admin/meetings', csrf: r.csrf, submit: 'Save meeting record', body: html`
      ${field({ label: 'Meeting title', name: 'title', required: true, placeholder: 'e.g. Committee meeting – December 2026' })}
      ${field({ label: 'Meeting type', name: 'meeting_type', type: 'select', value: 'COMMITTEE', options: MEETING_TYPES.map((t) => ({ value: t, label: label(t) })) })}
      ${field({ label: 'Meeting date', name: 'meeting_on', type: 'date', required: true })}
      ${field({ label: 'Minutes, decisions and important notes', name: 'minutes', type: 'textarea', rows: 6, placeholder: 'Record agenda points, decisions, dissent, and follow-up items. Do not enter passwords or bank credentials.' })}
    `})}` : ''}
  `});
}

function createMeeting(r) {
  requireUser(r, 'maintenance.manage');
  const title = text(r.fields.title, 160);
  const type = text(r.fields.meeting_type, 30);
  const meetingOn = optionalDate(r.fields.meeting_on, 'Meeting date');
  const minutes = text(r.fields.minutes, 8000);
  if (!title || !meetingOn || !MEETING_TYPES.includes(type)) throw new UserError('Enter a meeting title, valid type and date.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, 'INSERT INTO committee_meetings (meeting_type, title, meeting_on, minutes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      type, title, meetingOn, minutes, r.user.id, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'COMMITTEE_MEETING_RECORDED', entity: 'committee_meetings', entityId: saved.lastId, payload: { meeting_type: type, meeting_on: meetingOn } });
  });
  flashRedirect(r, '/admin/meetings', 'ok', 'Meeting record saved. Add any follow-up decisions in the action tracker.');
}

function actionsPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const rows = many(db, `SELECT a.*, m.title AS meeting_title, u.name AS assignee_name, maker.name AS completion_maker,
      reviewer.name AS closure_reviewer
    FROM committee_actions a
    LEFT JOIN committee_meetings m ON m.id = a.meeting_id
    LEFT JOIN users u ON u.id = a.assignee_user_id
    LEFT JOIN users maker ON maker.id = a.completed_by
    LEFT JOIN users reviewer ON reviewer.id = a.closure_verified_by
    ORDER BY CASE a.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END,
    a.due_on IS NULL, a.due_on, a.id DESC LIMIT 500`);
  const meetings = many(db, 'SELECT id, title, meeting_on FROM committee_meetings ORDER BY meeting_on DESC, id DESC LIMIT 200');
  const officers = many(db, "SELECT id, name, role FROM users WHERE active = 1 AND role <> 'MEMBER' ORDER BY name");
  const editable = can(r.user, 'maintenance.manage'), canVerify = can(r.user, 'governance.manage'), today = istDate();
  const events = many(db, `SELECT * FROM (
      SELECT e.id,e.action_id,e.event_type,e.note,e.evidence_reference,e.actor_id,e.created_at,u.name AS actor_name
      FROM committee_action_events e JOIN users u ON u.id = e.actor_id
      UNION ALL
      SELECT c.id,c.action_id,'ACCOUNTABILITY_UPDATED' AS event_type,
        c.reason AS note,
        'Owner: ' || c.previous_owner || ' → ' || c.new_owner || '; due: ' || COALESCE(c.previous_due_on,'—') || ' → ' || COALESCE(c.new_due_on,'—') AS evidence_reference,
        c.actor_id,c.created_at,u.name AS actor_name
      FROM committee_action_changes c JOIN users u ON u.id = c.actor_id
    ) ORDER BY created_at DESC,id DESC LIMIT 1500`);
  const eventsByAction = new Map();
  for (const event of events) {
    if (!eventsByAction.has(event.action_id)) eventsByAction.set(event.action_id, []);
    eventsByAction.get(event.action_id).push(event);
  }
  const open = rows.filter((a) => ['OPEN', 'IN_PROGRESS'].includes(a.status));
  const overdue = open.filter((a) => a.due_on && a.due_on < today).length;
  const pendingReview = rows.filter((a) => a.status === 'DONE' && a.closure_review_status === 'PENDING').length;
  const verified = rows.filter((a) => a.status === 'DONE' && a.closure_review_status === 'VERIFIED').length;
  render(r, { title: 'Committee action tracker', body: html`
    <h1>Committee action tracker</h1>
    <p class="muted">Turn meeting decisions and society tasks into owned actions with a due date. Update progress as work moves forward.</p>
    <section class="cards">
      ${card('Open actions', String(open.length), 'Needs follow-up')}
      ${card('Overdue actions', String(overdue), 'Past due date', overdue ? 'warn' : '')}
      ${card('Awaiting independent review', String(pendingReview), 'Completed by owner; checker still needed', pendingReview ? 'warn' : '')}
      ${card('Independently verified', String(verified), 'Closure checked by another authorised officer')}
    </section>
    <p class="muted">A completed action is not treated as independently verified until a different authorised office-bearer reviews its outcome and records a decision. Older completed records are labelled as legacy where no independent review was captured.</p>
    ${table([{ label: 'Action / task & history' }, { label: 'Assigned to' }, { label: 'Meeting / source' }, { label: 'Due date' }, { label: 'Status' }, { label: 'Next step' }],
      rows.map((a) => {
        const history = eventsByAction.get(a.id) || [];
        const reviewLabel = a.status !== 'DONE' ? null : a.closure_review_status === 'PENDING' ? 'Awaiting independent review' : a.closure_review_status === 'VERIFIED' ? 'Independently verified' : a.closure_review_status === 'RETURNED' ? 'Returned for more work' : 'Legacy closure · not independently verified';
        const statusCell = html`${badge(label(a.status), toneFor(a.status))}
          ${reviewLabel ? html`<br>${badge(reviewLabel, a.closure_review_status === 'VERIFIED' ? 'good' : 'warn')}` : ''}
          ${a.closure_reviewer ? html`<br><small>Reviewed by ${a.closure_reviewer} · ${fmtDate(a.closure_verified_at?.slice(0,10))}</small>` : ''}`;
        const timeline = html`<details class="action-history"><summary>History · ${history.length} event(s)</summary>
          ${history.length ? html`<ol>${history.map(e => html`<li><strong>${e.event_type.replaceAll('_',' ')}</strong> · ${e.actor_name} · ${fmtDate(e.created_at.slice(0,10))}${e.note ? html`<br>${e.note}` : ''}${e.evidence_reference ? html`<br><small>Evidence: ${e.evidence_reference}</small>` : ''}</li>`)}</ol>` : '<p class="muted">No digital event history was captured before this history feature was introduced.</p>'}
        </details>`;
        const reviewForm = canVerify && a.status === 'DONE' && a.closure_review_status === 'PENDING' && a.completed_by !== r.user.id
          ? form({ action: `/admin/actions/${a.id}/review`, csrf: r.csrf, submit: 'Record independent review', body: html`
              ${field({ label: 'Review decision', name: 'decision', type: 'select', options: [{value:'VERIFIED',label:'Verify closure'},{value:'RETURNED',label:'Return for more work'}], required:true })}
              ${field({ label: 'Independent review note', name: 'review_note', type: 'textarea', required:true, rows:2, placeholder:'Explain what was checked and why this decision is appropriate.' })}
            ` })
          : canVerify && a.status === 'DONE' && a.closure_review_status === 'PENDING' && a.completed_by === r.user.id
            ? '<small>Independent review must be completed by a different authorised officer.</small>' : '';
        const updateForm = editable && ['OPEN', 'IN_PROGRESS'].includes(a.status)
          ? html`
              ${form({ action: `/admin/actions/${a.id}/status`, csrf: r.csrf, submit: 'Update progress', body: html`
                ${field({ label: 'Move to', name: 'status', type: 'select', value: a.status, options: (a.status === 'OPEN' ? ['IN_PROGRESS', 'DONE', 'CANCELLED'] : ['DONE', 'CANCELLED']).map((v) => ({ value: v, label: label(v) })) })}
                ${field({ label: 'What was completed?', name: 'closure_note', type: 'textarea', rows: 2, placeholder: 'Describe the result and outcome.' })}
                ${field({ label: 'Evidence reference (required for completion)', name: 'closure_evidence_reference', required: false, placeholder: 'Document vault ID, invoice, work order, photo reference or minutes reference' })}
              ` })}
              <details class="action-accountability"><summary>Change owner or target date</summary>
                ${form({ action: `/admin/actions/${a.id}/accountability`, csrf: r.csrf, submit: 'Save accountability change', body: html`
                  ${field({ label: 'Registered officer', name: 'assignee_user_id', type: 'select', value: a.assignee_user_id ? String(a.assignee_user_id) : '', options: [{value:'',label:'Use named person / external group below'}, ...officers.map(u=>({value:String(u.id),label:u.name+' · '+u.role}))] })}
                  ${field({ label: 'Named person / external group', name: 'assigned_to', value: a.assignee_user_id ? '' : a.assigned_to, placeholder: 'Required if no registered officer is selected' })}
                  ${field({ label: 'New target date', name: 'due_on', type: 'date', value: a.due_on || '' })}
                  ${field({ label: 'Reason for change', name: 'reason', type: 'textarea', required:true, rows:2, placeholder:'Record the decision or practical reason for the change.' })}
                ` })}
              </details>
            ` : '';
        return [
          html`<strong>${a.title}</strong><br><small>${a.details}</small>${a.closure_note ? html`<br><small class="evidence-note">Completion outcome: ${a.closure_note}</small>` : ''}${a.closure_evidence_reference ? html`<br><small class="evidence-note">Evidence reference: ${a.closure_evidence_reference}</small>` : ''}${a.closure_review_note ? html`<br><small class="evidence-note">Independent review: ${a.closure_review_note}</small>` : ''}${timeline}`,
          html`<strong>${a.assignee_name || a.assigned_to}</strong><br><small>${a.assignee_name ? a.assigned_to : 'Text owner / role'}</small>`,
          a.meeting_title || 'General committee task',
          a.due_on ? fmtDate(a.due_on) : '—',
          statusCell,
          updateForm || reviewForm || '—',
        ];
      }),
      { empty: 'No committee actions recorded yet.' })}
    ${editable ? html`<h2>Add an action</h2>${form({ action: '/admin/actions', csrf: r.csrf, submit: 'Add action', body: html`
      ${field({ label: 'Action / task title', name: 'title', required: true })}
      ${field({ label: 'What needs to be done?', name: 'details', type: 'textarea', required: true })}
      ${field({ label: 'Registered officer (recommended)', name: 'assignee_user_id', type: 'select', options: [{ value: '', label: 'Choose later / use text owner' }, ...officers.map((u) => ({ value: u.id, label: `${u.name} · ${u.role}` }))] })}
      ${field({ label: 'Assigned person / role (external group or legacy owner)', name: 'assigned_to', placeholder: 'e.g. Lift sub-committee or external agency' })}
      ${field({ label: 'Due date', name: 'due_on', type: 'date' })}
      ${field({ label: 'Linked meeting (optional)', name: 'meeting_id', type: 'select', options: [{ value: '', label: 'General / not linked' }, ...meetings.map((m) => ({ value: m.id, label: `${fmtDate(m.meeting_on)} · ${m.title}` }))] })}
    `})}` : ''}
  `});
}

function createCommitteeAction(r) {
  requireUser(r, 'maintenance.manage');
  const title = text(r.fields.title, 160), details = text(r.fields.details, 2000);
  let assignedTo = text(r.fields.assigned_to, 120);
  const dueOn = optionalDate(r.fields.due_on, 'Due date');
  const assigneeUserId = optionalId(r.fields.assignee_user_id, 'assignee');
  const meetingId = optionalId(r.fields.meeting_id, 'meeting');
  const officer = assigneeUserId ? one(r.c.db, "SELECT id, name FROM users WHERE id = ? AND active = 1 AND role <> 'MEMBER'", assigneeUserId) : null;
  if (assigneeUserId && !officer) throw new UserError('Choose an active committee officer as the owner.');
  if (officer) assignedTo = officer.name;
  if (!title || !details || !assignedTo) throw new UserError('Choose a registered officer or enter the person / role responsible.');
  if (meetingId && !one(r.c.db, 'SELECT id FROM committee_meetings WHERE id = ?', meetingId)) throw new UserError('Choose a meeting in this register.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO committee_actions (meeting_id, title, details, assigned_to, assignee_user_id, due_on, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, meetingId, title, details, assignedTo, assigneeUserId, dueOn, r.user.id, now, now);
    run(r.c.db, `INSERT INTO committee_action_events(action_id,event_type,to_status,note,actor_id,created_at)
      VALUES(?,'CREATED','OPEN',?, ?, ?)`, saved.lastId, details, r.user.id, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'COMMITTEE_ACTION_CREATED', entity: 'committee_actions', entityId: saved.lastId, payload: { meetingId, dueOn, assigneeUserId } });
  });
  flashRedirect(r, '/admin/actions', 'ok', 'Action added to the committee follow-up tracker.');
}

function updateCommitteeActionAccountability(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id);
  const action = one(r.c.db, 'SELECT * FROM committee_actions WHERE id = ?', id);
  if (!action) throw new HttpError(404, 'Committee action not found.');
  if (!['OPEN', 'IN_PROGRESS'].includes(action.status)) throw new UserError('Only open actions can have their owner or target date changed.');
  const assigneeUserId = optionalId(r.fields.assignee_user_id, 'assignee');
  let assignedTo = text(r.fields.assigned_to, 120);
  const dueOn = optionalDate(r.fields.due_on, 'Target date');
  const reason = text(r.fields.reason, 1000);
  const officer = assigneeUserId ? one(r.c.db, "SELECT id,name FROM users WHERE id=? AND active=1 AND role<>'MEMBER'", assigneeUserId) : null;
  if (assigneeUserId && !officer) throw new UserError('Choose an active committee officer.');
  if (officer) assignedTo = officer.name;
  if (!assignedTo || !reason) throw new UserError('Enter the accountable person / group and explain why the change is needed.');
  if (assignedTo === action.assigned_to && (assigneeUserId ?? null) === (action.assignee_user_id ?? null) && dueOn === action.due_on) {
    throw new UserError('No change was made. Update the owner or target date before saving.');
  }
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    run(r.c.db, 'UPDATE committee_actions SET assigned_to=?,assignee_user_id=?,due_on=?,updated_at=? WHERE id=?',
      assignedTo, assigneeUserId, dueOn, now, id);
    run(r.c.db, `INSERT INTO committee_action_changes(action_id,previous_owner,new_owner,previous_due_on,new_due_on,reason,actor_id,created_at)
      VALUES(?,?,?,?,?,?,?,?)`, id, action.assigned_to, assignedTo, action.due_on, dueOn, reason, r.user.id, now);
    appendAudit(r.c.db, { actorId:r.user.id, action:'COMMITTEE_ACTION_ACCOUNTABILITY_CHANGED', entity:'committee_actions', entityId:id,
      payload:{ previousOwner:action.assigned_to, newOwner:assignedTo, previousAssigneeId:action.assignee_user_id, newAssigneeId:assigneeUserId,
        previousDueOn:action.due_on, newDueOn:dueOn, reason } });
  });
  flashRedirect(r, '/admin/actions', 'ok', 'Owner / target date updated. The reason is recorded in the action history.');
}

function updateCommitteeAction(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id), next = text(r.fields.status, 30);
  if (!ACTION_STATUSES.includes(next)) throw new UserError('Choose a valid action status.');
  const action = one(r.c.db, 'SELECT id, status FROM committee_actions WHERE id = ?', id);
  const closureNote = text(r.fields.closure_note, 1500), closureEvidence = text(r.fields.closure_evidence_reference, 240);
  if (next === 'DONE' && (!closureNote || !closureEvidence)) throw new UserError('Add both a completion outcome and an evidence reference before submitting completion.');
  if (!action) throw new HttpError(404, 'Committee action not found.');
  const allowed = action.status === 'OPEN' ? ['IN_PROGRESS', 'DONE', 'CANCELLED'] : action.status === 'IN_PROGRESS' ? ['DONE', 'CANCELLED'] : [];
  if (!allowed.includes(next)) throw new UserError('That status change is not allowed. Refresh and choose the next available step.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    run(r.c.db, `UPDATE committee_actions SET status = ?, completed_on = ?, completed_by = CASE WHEN ? = 'DONE' THEN ? ELSE completed_by END,
      closure_review_status = CASE WHEN ? = 'DONE' THEN 'PENDING' ELSE closure_review_status END,
      closure_review_note = CASE WHEN ? = 'DONE' THEN NULL ELSE closure_review_note END,
      closure_verified_by = CASE WHEN ? = 'DONE' THEN NULL ELSE closure_verified_by END,
      closure_verified_at = CASE WHEN ? = 'DONE' THEN NULL ELSE closure_verified_at END,
      closure_note = CASE WHEN ? = 'DONE' THEN ? ELSE closure_note END, closure_evidence_reference = CASE WHEN ? = 'DONE' THEN ? ELSE closure_evidence_reference END, updated_at = ? WHERE id = ?`,
      next, next === 'DONE' ? istDate() : null, next, r.user.id, next, next, next, next, next, closureNote || null, next, closureEvidence || null, now, id);
    run(r.c.db, `INSERT INTO committee_action_events(action_id,event_type,from_status,to_status,note,evidence_reference,actor_id,created_at)
      VALUES(?,?,?,?,?,?,?,?)`, id, next === 'DONE' ? 'CLOSURE_SUBMITTED' : 'STATUS_CHANGED', action.status, next, closureNote || null, closureEvidence || null, r.user.id, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'COMMITTEE_ACTION_STATUS_CHANGED', entity: 'committee_actions', entityId: id, payload: { from: action.status, to: next, hasClosureEvidence: Boolean(closureNote) } });
  });
  flashRedirect(r, '/admin/actions', 'ok', next === 'DONE' ? 'Completion submitted. It is now waiting for independent review.' : `Action moved to ${label(next)}.`);
}

function reviewCommitteeAction(r) {
  requireUser(r, 'governance.manage');
  const id = idParam(r.params.id), decision = text(r.fields.decision, 20), note = text(r.fields.review_note, 1500);
  if (!['VERIFIED', 'RETURNED'].includes(decision) || !note) throw new UserError('Choose a review decision and explain the independent check.');
  const action = one(r.c.db, 'SELECT * FROM committee_actions WHERE id = ?', id);
  if (!action) throw new HttpError(404, 'Committee action not found.');
  if (action.status !== 'DONE' || action.closure_review_status !== 'PENDING') throw new UserError('This action is not awaiting independent closure review.');
  if (action.completed_by === r.user.id) throw new UserError('The person who submitted completion cannot independently verify the same action.');
  const now = new Date().toISOString();
  const nextStatus = decision === 'RETURNED' ? 'IN_PROGRESS' : 'DONE';
  transaction(r.c.db, () => {
    run(r.c.db, `UPDATE committee_actions SET status = ?, closure_review_status = ?, closure_review_note = ?,
      closure_verified_by = ?, closure_verified_at = ?, completed_on = CASE WHEN ? = 'RETURNED' THEN NULL ELSE completed_on END, updated_at = ?
      WHERE id = ?`, nextStatus, decision, note, r.user.id, now, decision, now, id);
    run(r.c.db, `INSERT INTO committee_action_events(action_id,event_type,from_status,to_status,note,actor_id,created_at)
      VALUES(?,?,?,?,?,?,?)`, id, decision === 'VERIFIED' ? 'CLOSURE_VERIFIED' : 'CLOSURE_RETURNED', 'DONE', nextStatus, note, r.user.id, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: decision === 'VERIFIED' ? 'COMMITTEE_ACTION_CLOSURE_VERIFIED' : 'COMMITTEE_ACTION_CLOSURE_RETURNED',
      entity: 'committee_actions', entityId: id, payload: { decision, completedBy: action.completed_by, independentReviewer: r.user.id } });
  });
  flashRedirect(r, '/admin/actions', 'ok', decision === 'VERIFIED' ? 'Closure independently verified.' : 'Action returned to the owner for further work.');
}


function taskRecordHref(item) {
  if (item.kind === 'Work order') return `/admin/work-orders/${item.id}`;
  if (item.kind === 'Member request') return `/admin/service-cases/${item.id}`;
  if (item.kind === 'Committee action') return '/admin/actions';
  if (item.kind === 'Contract obligation') return '/admin/contracts';
  return '/admin/tasks';
}

function tasksCommandPage(r) {
  requireUser(r, 'admin.view');
  const today = istDate();
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + 7);
  const soonOn = soon.toISOString().slice(0, 10);
  const actions = many(r.c.db, `SELECT a.id, a.title, COALESCE(u.name, a.assigned_to) AS owner, a.assignee_user_id, a.due_on, a.status, 'Committee action' AS kind
    FROM committee_actions a LEFT JOIN users u ON u.id = a.assignee_user_id WHERE a.status IN ('OPEN','IN_PROGRESS') ORDER BY a.due_on IS NULL, a.due_on LIMIT 300`);
  const closureReviews = many(r.c.db, `SELECT a.id,a.title,a.assigned_to,a.updated_at,a.closure_note,a.closure_evidence_reference,
      maker.name AS submitted_by
    FROM committee_actions a LEFT JOIN users maker ON maker.id=a.completed_by
    WHERE a.status='DONE' AND a.closure_review_status='PENDING'
    ORDER BY a.updated_at,a.id LIMIT 200`);

  const jobs = many(r.c.db, `SELECT w.id, w.title, COALESCE(u.name, v.name, 'Unassigned') AS owner, w.assignee_user_id, w.due_on, w.status, 'Work order' AS kind
    FROM work_orders w LEFT JOIN vendors v ON v.id = w.vendor_id LEFT JOIN users u ON u.id = w.assignee_user_id WHERE w.status IN ('OPEN','IN_PROGRESS') ORDER BY w.due_on IS NULL, w.due_on LIMIT 300`);
  const obligations = many(r.c.db, `SELECT o.id, o.title, COALESCE(u.name, 'Unassigned') AS owner,
      o.owner_user_id AS assignee_user_id, o.due_on, o.status, 'Contract obligation' AS kind
    FROM contract_obligations o LEFT JOIN users u ON u.id = o.owner_user_id
    WHERE o.status IN ('OPEN','IN_PROGRESS') ORDER BY o.due_on IS NULL, o.due_on LIMIT 300`);
  const requests = many(r.c.db, `SELECT q.id, q.body AS title, COALESCE(u.name, 'Needs triage') AS owner,
      q.assignee_user_id, NULL AS due_on, q.status, q.created_at, 'Member request' AS kind
    FROM member_requests q LEFT JOIN users u ON u.id = q.assignee_user_id WHERE q.status = 'OPEN'`).map((q) => ({
      ...q, age_days: Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${q.created_at.slice(0, 10)}T00:00:00Z`)) / 86400000)),
    }));
  const all = [...actions, ...jobs, ...obligations, ...requests].sort((a,b) => {
    const triageRank = (x) => x.kind === 'Member request' && !x.assignee_user_id ? 0 : 1;
    return triageRank(a) - triageRank(b) || (b.age_days ?? 0) - (a.age_days ?? 0) || (a.due_on || '9999').localeCompare(b.due_on || '9999');
  });
  const overdue = all.filter((x) => x.due_on && x.due_on < today);
  const dueSoon = all.filter((x) => x.due_on && x.due_on >= today && x.due_on <= soonOn);
  render(r, { title: 'Task command centre', body: html`
    <h1>Task command centre</h1>
    <p class="muted">One view of committee decisions, building maintenance and vendor-contract obligations. Overdue work is surfaced first; every closure should leave a useful evidence note.</p>
    <section class="grid-cards task-kpis" aria-label="Task health">
      ${card('Open tasks', String(all.length), 'Member requests + committee actions + work orders + contract obligations')}
      ${card('Overdue', String(overdue.length), 'Past the target date', overdue.length ? 'bad' : 'good')}
      ${card('Due in 7 days', String(dueSoon.length), 'Needs near-term attention', dueSoon.length ? 'warn' : 'good')}
      ${card('Unscheduled', String(all.filter((x) => !x.due_on && x.kind !== 'Member request').length), 'Tasks without a target date (requests have no invented due date)')}
      ${card('Closure reviews', String(closureReviews.length), 'Completed work awaiting independent check', closureReviews.length ? 'warn' : 'good')}
    </section>
    <section class="panel">
      <h2>Independent closure review queue</h2>
      <p class="muted">These actions have been marked complete by their submitter but still need a different authorised office-bearer to check the outcome and evidence.</p>
      ${closureReviews.length ? table([{label:'Action'},{label:'Submitted by'},{label:'Evidence reference'},{label:'Submitted'},{label:'Open'}],
        closureReviews.map(a=>[a.title,a.submitted_by||'Office bearer',a.closure_evidence_reference||'Missing reference',fmtDate(a.updated_at.slice(0,10)),html`<a href="/admin/actions">Review in Action Tracker ↗</a>`]),
        {empty:'No closure reviews pending.'}) : '<p class="muted">No action closures are currently waiting for independent review. This is not a certification that all work has been completed.</p>'}
    </section>
    <h2>Priority follow-up queue</h2>
    ${table([{ label: 'Task' }, { label: 'Type' }, { label: 'Owner / vendor' }, { label: 'Due / received' }, { label: 'Signal' }], all.map((x) => [html`<a href="${taskRecordHref(x)}">${x.title}</a>`, x.kind, x.owner || 'Unassigned', x.kind === 'Member request' ? `Received ${x.age_days} days ago` : x.due_on ? fmtDate(x.due_on) : 'No date', x.kind === 'Member request' && !x.assignee_user_id ? badge('Needs triage', 'warn') : x.kind === 'Member request' && x.age_days >= 14 ? badge('Open 14+ days', 'bad') : x.kind === 'Member request' && x.age_days >= 7 ? badge('Open 7+ days', 'warn') : x.due_on && x.due_on < today ? badge('Overdue', 'bad') : x.due_on && x.due_on <= soonOn ? badge('Due soon', 'warn') : badge('On track', 'good')]), { empty: 'No open tasks. Great work — keep preventive maintenance scheduled.' })}
    <p><a href="/admin/my-work">My assigned work queue</a> · <a href="/admin/actions">Committee action tracker</a> · <a href="/admin/work-orders">Work orders & repairs</a> · <a href="/admin/meetings">Meeting register</a></p>
    <p class="muted">Assignments are linked to registered active committee officers. Vendors remain separate from internal accountability. Automatic reminders and escalation delivery are a later phase.</p>
  `});
}


function myWorkPage(r) {
  requireUser(r, 'admin.view');
  const today = istDate();
  const soon = addDays(today, 7);
  const actions = many(r.c.db, `SELECT a.id, a.title, a.assigned_to AS owner, a.due_on, a.status, 'Committee action' AS kind
    FROM committee_actions a WHERE a.assignee_user_id = ? AND a.status IN ('OPEN','IN_PROGRESS')`, r.user.id);
  const jobs = many(r.c.db, `SELECT w.id, w.title, COALESCE(v.name, 'Internal team') AS vendor, w.due_on, w.status, 'Work order' AS kind
    FROM work_orders w LEFT JOIN vendors v ON v.id = w.vendor_id WHERE w.assignee_user_id = ? AND w.status IN ('OPEN','IN_PROGRESS')`, r.user.id);
  const obligations = many(r.c.db, `SELECT o.id, o.title, COALESCE(v.name, 'Contract obligation') AS vendor, o.due_on, o.status, 'Contract obligation' AS kind
    FROM contract_obligations o JOIN service_contracts c ON c.id = o.contract_id
    LEFT JOIN vendors v ON v.id = c.vendor_id
    WHERE o.owner_user_id = ? AND o.status IN ('OPEN','IN_PROGRESS')`, r.user.id);
  const requests = many(r.c.db, `SELECT id, body AS title, 'Member service desk' AS vendor, NULL AS due_on, status, created_at, 'Member request' AS kind
    FROM member_requests WHERE assignee_user_id = ? AND status = 'OPEN'`, r.user.id).map((x) => ({
      ...x, age_days: Math.max(0, Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${x.created_at.slice(0, 10)}T00:00:00Z`)) / 86400000)),
    }));
  const all = [...actions, ...jobs, ...obligations, ...requests].sort((a,b) => {
    const rank = (x) => x.due_on && x.due_on < today ? 0 : x.kind === 'Member request' && x.age_days >= 14 ? 1 : x.due_on && x.due_on <= soon ? 2 : 3;
    return rank(a) - rank(b) || (a.due_on || '9999').localeCompare(b.due_on || '9999') || (b.age_days || 0) - (a.age_days || 0);
  });
  const overdue = all.filter((x) => x.due_on && x.due_on < today);
  const dueSoon = all.filter((x) => x.due_on && x.due_on >= today && x.due_on <= soon);
  const canReview = can(r.user, 'governance.manage');
  const reviews = canReview ? many(r.c.db, `SELECT a.id, a.title, a.assigned_to, a.updated_at, a.closure_note,
      a.closure_evidence_reference, maker.name AS submitted_by
    FROM committee_actions a LEFT JOIN users maker ON maker.id = a.completed_by
    WHERE a.status = 'DONE' AND a.closure_review_status = 'PENDING' AND (a.completed_by IS NULL OR a.completed_by <> ?)
    ORDER BY a.updated_at, a.id LIMIT 200`, r.user.id) : [];
  render(r, { title: 'My work & review inbox', body: html`
    <h1>My work & review inbox</h1>
    <p class="muted">One personal place for work assigned to you. If you are authorised to independently review committee action closures, those checks appear separately so approval work is not confused with delivery work.</p>
    <section class="grid-cards task-kpis">
      ${card('Assigned to me', String(all.length), 'Open and in progress')}
      ${card('Overdue', String(overdue.length), 'Needs immediate attention', overdue.length ? 'bad' : 'good')}
      ${card('Due in 7 days', String(dueSoon.length), 'Target dates approaching', dueSoon.length ? 'warn' : 'good')}
      ${canReview ? card('Reviews awaiting me', String(reviews.length), 'Independent closure checks', reviews.length ? 'warn' : 'good') : ''}
    </section>
    <section class="panel">
      <h2>My delivery work</h2>
      <p class="muted">Work is prioritised by overdue target dates, aged resident requests and upcoming deadlines. Requests have no invented due date; their age is shown instead.</p>
      ${table([{label:'Task'},{label:'Type'},{label:'Vendor / owner'},{label:'Due / received'},{label:'Priority signal'}], all.map(x => [
        html`<a href="${taskRecordHref(x)}">${x.title}</a>`, x.kind, x.vendor || x.owner || 'Committee',
        x.kind === 'Member request' ? `Received ${x.age_days} days ago` : x.due_on ? fmtDate(x.due_on) : 'No target date',
        x.due_on && x.due_on < today ? badge('Overdue','bad') : x.kind === 'Member request' && x.age_days >= 14 ? badge('Open 14+ days','bad') : x.kind === 'Member request' && x.age_days >= 7 ? badge('Open 7+ days','warn') : x.due_on && x.due_on <= soon ? badge('Due soon','warn') : badge('On track','good')
      ]), {empty:'Nothing is assigned to you right now. New assignments will appear here.'})}
    </section>
    ${canReview ? html`<section class="panel">
      <h2>Independent closure reviews</h2>
      <p class="muted">These actions were submitted as complete by another person. Check the outcome and source evidence before verifying or returning them. The submitter cannot review their own completion.</p>
      ${reviews.length ? table([{label:'Action'},{label:'Submitted by'},{label:'Outcome recorded'},{label:'Evidence reference'},{label:'Submitted'},{label:'Next step'}],
        reviews.map(a => [a.title,a.submitted_by || 'Office bearer',a.closure_note || 'No outcome note',a.closure_evidence_reference || 'Missing reference',fmtDate(a.updated_at.slice(0,10)),html`<a class="button small" href="/admin/actions">Open action tracker</a>`]),
        {empty:'No independent closure reviews are waiting for you.'}) : '<p class="muted">No independent closure reviews are currently waiting for you. This is not a certification that all work has been completed.</p>'}
    </section>` : ''}
    <p><a href="/admin/tasks">All society tasks</a> · <a href="/admin/actions">Committee action tracker</a> · <a href="/admin/work-orders">Work orders & repairs</a> · <a href="/admin/contracts">Contract obligations</a></p>
  `});
}

export function adminOperationsRoutes(router) {
  router
    .get('/admin/tasks', tasksCommandPage)
    .get('/admin/my-work', myWorkPage)
    .get('/admin/vendors', vendorsPage)
    .post('/admin/vendors', createVendor, { back: '/admin/vendors' })
    .get('/admin/assets', assetsPage)
    .post('/admin/assets', createAsset, { back: '/admin/assets' })
    .post('/admin/assets/:id/status', updateAssetStatus, { back: '/admin/assets' })
    .get('/admin/meetings', meetingsPage)
    .post('/admin/meetings', createMeeting, { back: '/admin/meetings' })
    .get('/admin/actions', actionsPage)
    .post('/admin/actions', createCommitteeAction, { back: '/admin/actions' })
    .post('/admin/actions/:id/status', updateCommitteeAction, { back: '/admin/actions' })
    .post('/admin/actions/:id/accountability', updateCommitteeActionAccountability, { back: '/admin/actions' })
    .post('/admin/actions/:id/review', reviewCommitteeAction, { back: '/admin/actions' })
    .get('/admin/work-orders', workOrdersPage)
    .get('/admin/work-orders/:id', workOrderDetailPage)
    .post('/admin/work-orders', createWorkOrder, { back: '/admin/work-orders' })
    .post('/admin/work-orders/:id/status', updateWorkOrderStatus, { back: '/admin/work-orders' })
    .post('/admin/work-orders/:id/stage', recordWorkOrderStage, { back: '/admin/work-orders' })
    .post('/admin/work-orders/:id/review', reviewWorkOrder, { back: '/admin/work-orders' });
}
