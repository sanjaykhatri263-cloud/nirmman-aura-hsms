#!/usr/bin/env node
/**
 * Builds a sample-data copy of the app's screens as plain HTML, for GitHub Pages.
 *
 * A temporary database is seeded with made-up people and flats. Sample activity is added through
 * the app's own forms (billing, payments, a deposit, an agreement upload, a notice, a backup), and
 * every page a person can open is saved. The copy has no server, so its forms are shown and do
 * nothing. The temporary database is deleted at the end. Nothing real is read or copied.
 *
 * Usage: node scripts/build-demo.js [output-folder]      (default: demo-site)
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve, sep } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { appendAudit } from '../src/audit.js';
import { loadConfig } from '../src/config.js';
import { generateMasterKey } from '../src/crypto.js';
import { many, one, run } from '../src/db.js';
import { fyOf, istDate } from '../src/dates.js';
import { receiptToken } from '../src/ops.js';
import { AGREEMENT_LINES, makePdf } from '../tests/helpers.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = resolve(process.argv[2] || 'demo-site');
const SEED = join(ROOT, 'scripts', 'seed.js');
const CHAIRMAN = { name: 'Demo Chairman', contact: 'chairman@example.invalid' };
const MEMBER_CONTACT = 'demo.member@example.invalid';
const TREASURER = { name: 'Treasurer (sample)', contact: 'treasurer@example.invalid' };
const NOT_COPIED = /^\/(login|logout|healthz|static\/)/;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MAX_PAGES = 5000;

const DEMO_JS = `// Demo copy: forms are shown, but nothing is sent or saved.
document.addEventListener('submit', function (event) {
  event.preventDefault();
  event.stopImmediatePropagation();
  window.alert('Demo: this does not save anything. The copy uses sample data.');
}, true);
`;

function must(condition, message) {
  if (!condition) throw new Error(message);
}

function csrfOf(html) {
  const match = /name="_csrf" value="([^"]+)"/.exec(html);
  must(match, 'A page had no session token');
  return match[1];
}

function previousMonth(yyyyMm) {
  const [year, month] = yyyyMm.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function decodeEntities(text) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** The app's own path and query for a link, or null when the link points somewhere else. */
function internalPath(value, origin) {
  const text = decodeEntities(value).trim();
  if (!text || text.startsWith('#')) return null;
  let url;
  try {
    url = new URL(text, origin);
  } catch {
    return null;
  }
  return url.origin === origin ? `${url.pathname}${url.search}` : null;
}

/** Where a page is saved: its path under the session's folder. A query string gets a short tag. */
function dirFor(prefix, path) {
  const url = new URL(path, 'http://demo.invalid');
  const parts = [prefix, ...url.pathname.split('/').filter(Boolean).map((part) => part.replace(/[^A-Za-z0-9_-]/g, '_'))];
  if (url.search) parts.push(`q-${createHash('sha1').update(url.search).digest('hex').slice(0, 10)}`);
  return parts.join('/');
}

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const relDir = (from, to) => `${posix.relative(from, to) || '.'}/`;
const relFile = (from, to) => posix.relative(from, to);

/** A browser-like client with its own cookie jar. */
function makeClient(base) {
  const cookies = new Map();

  function remember(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';').map((part) => part.trim());
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq);
      const value = decodeURIComponent(pair.slice(eq + 1));
      if (value === '' || attributes.some((a) => /^max-age=0$/i.test(a))) cookies.delete(name);
      else cookies.set(name, value);
    }
  }

  async function send(method, path, { form, body } = {}) {
    const headers = { origin: base };
    if (cookies.size > 0) {
      headers.cookie = [...cookies].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ');
    }
    let payload;
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(form).toString();
    } else if (body) {
      payload = body;
    }
    let res;
    let raw;
    try {
      res = await fetch(`${base}${path}`, { method, headers, body: payload, redirect: 'manual' });
      remember(res);
      raw = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      throw new Error(`${method} ${path} failed: ${err.message}`);
    }
    return { status: res.status, location: res.headers.get('location'), headers: res.headers, text: raw.toString('utf8') };
  }

  return {
    get: (path) => send('GET', path),
    post: (path, form) => send('POST', path, { form }),
    upload: (path, formData) => send('POST', path, { body: formData }),
  };
}

/** Signs in the way a person does: asks for a code, then reads it from the notifier's record. */
async function signIn(app, client, identifier) {
  const codesSent = () => app.c.notifier.memory.filter((m) => m.template === 'login_code');
  const before = codesSent().length;
  const asked = await client.post('/login', { identifier });
  must(asked.location === '/login/code', `Sign-in was not started for ${identifier}`);
  must(codesSent().length === before + 1, `No sign-in code was sent to ${identifier}`);
  const code = /is (\d{6})\./.exec(codesSent().at(-1).body)?.[1];
  must(code, 'The sign-in code could not be read');
  const res = await client.post('/login/code', { code });
  must(res.status === 303 && res.location, 'The sign-in code was refused');
  return res.location;
}

/** Opens a form for its session token, sends it, and reads the page it leads to. */
async function submit(client, formPath, actionPath, fields) {
  const page = await client.get(formPath);
  must(page.status === 200, `${formPath} did not open (${page.status})`);
  const res = await client.post(actionPath, { ...fields, _csrf: csrfOf(page.text) });
  must(res.status === 303 && res.location, `${actionPath} was refused (${res.status})`);
  await client.get(res.location); // reading the next page clears its one-time message
  return res.location;
}

/** Gives the sample society some activity, through the same forms an office and a member use. */
async function addSampleActivity(app, base) {
  const { db } = app.c;
  const today = istDate();
  const thisMonth = today.slice(0, 7);
  const lastMonth = previousMonth(thisMonth);
  const olderMonth = previousMonth(lastMonth);
  const periods = [olderMonth, lastMonth, thisMonth];
  const chair = makeClient(base);
  const member = makeClient(base);

  must((await signIn(app, chair, CHAIRMAN.contact)) === '/admin', 'The chairman could not sign in');
  must((await signIn(app, member, MEMBER_CONTACT)) === '/me', 'The demo member could not sign in');

  // Every flat gets a carpet area (A-304 already has one from the seed), so billing can run.
  run(db, 'UPDATE flats SET carpet_sqft = 380 + (id * 37) % 320 WHERE carpet_sqft = 0');
  // Populate one clearly synthetic resident login per flat, so flat-linked workflows have real demo relationships.
  const demoFlats = many(db, 'SELECT id,wing,number FROM flats WHERE active=1 ORDER BY wing,length(number),number');
  const residentNow = new Date().toISOString();
  let residentsCreated = 0;
  for (const flat of demoFlats) {
    const existing = one(db, "SELECT id FROM users WHERE active=1 AND role='MEMBER' AND flat_id=? LIMIT 1", flat.id);
    if (existing) continue;
    const email = `resident.${flat.wing.toLowerCase()}-${flat.number.toLowerCase()}@example.invalid`;
    run(db, "INSERT INTO users (name,email,role,relation,flat_id,active,created_at) VALUES (?,?, 'MEMBER','OWNER',?,1,?)",
      `Sample Resident ${flat.wing}-${flat.number}`, email, flat.id, residentNow);
    residentsCreated += 1;
  }
  const demoChairId = one(db, 'SELECT id FROM users WHERE email=?', CHAIRMAN.contact).id;
  appendAudit(db, { actorId: demoChairId, action: 'SAMPLE_RESIDENT_ROSTER_GENERATED', entity: 'users',
    payload: { flats: demoFlats.length, residentAccountsCreated: residentsCreated, sampleOnly: true } });
  const sampleCommittee = [
    ['Sample President','PRESIDENT','OFFICE_BEARER'],
    ['Sample Secretary','SECRETARY','OFFICE_BEARER'],
    ['Sample Treasurer','TREASURER','OFFICE_BEARER'],
    ['Sample Committee Member 1','COMMITTEE_MEMBER','COMMITTEE_MEMBER'],
    ['Sample Committee Member 2','COMMITTEE_MEMBER','COMMITTEE_MEMBER'],
  ];
  for (const [personName, officeRole, membershipKind] of sampleCommittee) {
    run(db, "INSERT INTO committee_roster(person_name,office_role,membership_kind,term_start,term_end,source_reference,note,review_status,created_by,created_at) VALUES(?,?,?,NULL,NULL,'SYNTHETIC-DEMO-ROSTER','Fabricated public-demo record only; not evidence of an actual appointment.','PENDING',?,?)",
      personName, officeRole, membershipKind, demoChairId, residentNow);
  }
  appendAudit(db, { actorId: demoChairId, action: 'SAMPLE_COMMITTEE_ROSTER_GENERATED', entity: 'committee_roster',
    payload: { count: sampleCommittee.length, syntheticOnly: true } });
  await submit(chair, '/admin/users', '/admin/users', {
    name: TREASURER.name,
    contact: TREASURER.contact,
    role: 'TREASURER',
    relation: '',
    flat_id: '',
  });

  // Three consecutive monthly assessments for every flat: 450 linked bills, not disconnected demo totals.
  for (const period of periods) {
    await submit(chair, '/admin/billing', '/admin/billing/run', {
      period, run_on: period === thisMonth ? today : `${period}-05`,
    });
    must(one(db, 'SELECT COUNT(*) AS n FROM bills WHERE period = ?', period).n === 150,
      `Billing did not cover all 150 flats for ${period}`);
  }
  const flatId = one(db, "SELECT id FROM flats WHERE wing = 'A' AND number = '304'").id;
  const firstBill = one(db, 'SELECT id, total_paise AS total FROM bills WHERE flat_id = ? AND period = ?', flatId, olderMonth);

  const receiptAt = await submit(chair, '/admin/payments', '/admin/payments', {
    flat_id: String(flatId),
    amount: String(firstBill.total / 100),
    mode: 'UPI',
    received_on: today,
    purpose: 'MAINTENANCE',
    reference: 'DEMO-UPI-0001',
    notes: '',
  });
  const paymentId = Number(/^\/admin\/payments\/(\d+)\/receipt$/.exec(receiptAt)?.[1]);
  must(paymentId, 'The payment did not produce a receipt');
  const receiptNo = /RCP\/\d{4}-\d{2}\/\d+/.exec((await chair.get(receiptAt)).text)?.[0];
  must(receiptNo, 'The receipt has no number');
  must(one(db, 'SELECT status FROM bills WHERE id = ?', firstBill.id).status === 'PAID', 'The oldest sample assessment was not cleared by its receipt');

  await submit(chair, '/admin/payments', '/admin/payments', {
    flat_id: String(flatId),
    amount: '25000',
    mode: 'UPI',
    received_on: today,
    purpose: 'DEPOSIT',
    deposit_kind: 'MAINTENANCE_DEPOSIT',
    reference: 'DEMO-UPI-0002',
    notes: '',
  });
  await submit(chair, '/admin/payments', `/admin/payments/${paymentId}/reverse-request`, {
    reason: 'Bank returned the payment; needs checking',
  });

  // A balanced spread of full and half receipts gives the collection chart meaningful, traceable movement.
  const paymentFlats = demoFlats.filter(flat => flat.id !== flatId);
  for (let monthIndex = 0; monthIndex < periods.length; monthIndex += 1) {
    const period = periods[monthIndex];
    for (let slot = 0; slot < 4; slot += 1) {
      const flat = paymentFlats[monthIndex * 4 + slot];
      if (!flat) continue;
      const bill = one(db, 'SELECT total_paise FROM bills WHERE flat_id=? AND period=?', flat.id, period);
      const amount = bill.total_paise * (slot === 3 ? 0.5 : 1);
      await submit(chair, '/admin/payments', '/admin/payments', {
        flat_id: String(flat.id), amount: (amount / 100).toFixed(2), mode: 'UPI',
        received_on: period === thisMonth ? today : `${period}-20`,
        purpose: 'MAINTENANCE', reference: `DEMO-COLLECT-${period}-${flat.wing}-${flat.number}`, notes: 'Synthetic sample receipt linked to this flat.',
      });
    }
  }
  await submit(chair, '/admin/notices', '/admin/notices', {
    title: 'Water supply on Sunday',
    body: 'Water supply to all wings will stop from 10 am to 2 pm on Sunday for tank cleaning.',
    audience: 'ALL',
  });

  // The member uploads the agreement, then confirms the details the office reads back from it.
  const docsPage = await member.get('/me/documents');
  const upload = new FormData();
  upload.append('_csrf', csrfOf(docsPage.text));
  upload.append('doc_type', 'AGREEMENT_FOR_SALE');
  upload.append('title', 'Agreement for sale');
  upload.append('file', new Blob([makePdf(AGREEMENT_LINES)], { type: 'application/pdf' }), 'agreement.pdf');
  const up = await member.upload('/me/documents', upload);
  const docId = Number(/^\/me\/documents\/(\d+)\/review$/.exec(up.location ?? '')?.[1]);
  must(docId, `The agreement upload was refused (${up.status})`);
  const review = await member.get(`/me/documents/${docId}/review`);
  const pairs = [...review.text.matchAll(/<input[^>]*\bname="([^"]+)"[^>]*\bvalue="([^"]*)"/g)]
    .map(([, name, value]) => [name, value])
    .filter(([name]) => name !== '_csrf');
  const confirmed = await member.post(`/me/documents/${docId}/confirm`, { ...Object.fromEntries(pairs), _csrf: csrfOf(review.text) });
  must(confirmed.status === 303, 'The agreement details were not confirmed');
  await member.get(confirmed.location);

  await submit(member, '/me/requests', '/me/requests', {
    kind: 'CORRECTION',
    body: 'The carpet area on my flat record looks wrong.',
  });
  const resolvedSampleRequest = one(db, "SELECT id FROM member_requests WHERE body = 'The carpet area on my flat record looks wrong.'").id;
  const resolutionDesk = await chair.get('/admin/requests');
  const resolution = await chair.post(`/admin/requests/${resolvedSampleRequest}/done`, { _csrf: csrfOf(resolutionDesk.text) });
  must(resolution.status === 303, 'The sample member request was not resolved');
  const memberRequestsPage = await member.get('/me/requests');
  const feedback = await member.post(`/me/requests/${resolvedSampleRequest}/feedback`, {
    _csrf: csrfOf(memberRequestsPage.text),
    rating: '2',
    comment: 'Sample feedback: please explain the next step more clearly.',
  });
  must(feedback.status === 303, 'The sample member feedback was not recorded');

  await submit(member, '/me/requests', '/me/requests', {
    kind: 'MAINTENANCE',
    body: 'The A Wing water pump is making an unusual noise.',
  });
  const maintenanceRequestId = one(db, "SELECT id FROM member_requests WHERE body = 'The A Wing water pump is making an unusual noise.'").id;

  await submit(chair, '/admin/backup', '/admin/backup/run', {});
  const backups = readdirSync(app.c.config.backupDir).filter((name) => name.endsWith('.hsmsbak'));
  must(backups.length === 1, 'The sample backup was not made');
  await submit(chair, '/admin/backup', '/admin/backup/check', { name: backups[0] });

  // New operations and finance screens also receive realistic but entirely synthetic demo activity.
  const shiftDate = (date, days) => {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  };
  const serviceDate = shiftDate(today, 12);
  const actionDue = shiftDate(today, -2);
  await submit(chair, '/admin/vendors', '/admin/vendors', {
    name: 'Demo Lift & Pump Services',
    category: 'Lift AMC and pumps',
    contact_person: 'Sample Coordinator',
    phone: '',
    email: 'service@example.invalid',
    notes: 'Synthetic vendor record for demonstration only.',
  });
  const vendorId = one(db, "SELECT id FROM vendors WHERE name = 'Demo Lift & Pump Services'").id;
  await submit(chair, '/admin/assets', '/admin/assets', {
    name: 'A Wing Water Pump',
    category: 'Pump',
    location: 'A Wing',
    installed_on: shiftDate(today, -500),
    warranty_until: shiftDate(today, 180),
    service_interval_months: '1',
    next_service_on: serviceDate,
    vendor_id: String(vendorId),
    notes: 'Sample asset; service date is generated relative to demo build date.',
  });
  const assetId = one(db, "SELECT id FROM assets WHERE name = 'A Wing Water Pump'").id;
  const chairId = one(db, "SELECT id FROM users WHERE email = ?", CHAIRMAN.contact).id;

  // A separate tanker supplier and physical meter feed the same utility register and analytics.
  await submit(chair, '/admin/vendors', '/admin/vendors', {
    name: 'Demo Aqua Tanker Supply', category: 'Water tanker supplier',
    contact_person: 'Sample Dispatch Desk', phone: '', email: 'dispatch@example.invalid',
    notes: 'Synthetic water supplier. All delivery dockets below are fabricated for the public demo.',
  });
  const tankerVendorId = one(db, "SELECT id FROM vendors WHERE name='Demo Aqua Tanker Supply'").id;
  await submit(chair, '/admin/utility-register', '/admin/utility-register/meters', {
    meter_code: 'WTR-MAIN-01', utility_type: 'WATER', location: 'Main inlet · all wings',
    serial_number: 'DEMO-WTR-001', installed_on: shiftDate(today, -700),
    evidence_reference: 'DEMO-METER-COMMISSIONING-001', notes: 'Synthetic cumulative meter for the public sample workspace.',
  });
  const waterMeterId = one(db, "SELECT id FROM utility_meters WHERE meter_code='WTR-MAIN-01'").id;
  for (let monthIndex = 0; monthIndex < periods.length; monthIndex += 1) {
    const period = periods[monthIndex];
    for (let delivery = 0; delivery < 2; delivery += 1) {
      const day = delivery === 0 ? '08' : (period === thisMonth ? today.slice(8, 10) : '20');
      const recordOn = `${period}-${day}`;
      await submit(chair, '/admin/utility-register', '/admin/utility-register/records', {
        record_type: 'TANKER_DELIVERY', meter_id: '', record_on: recordOn,
        quantity: (12.5 + monthIndex * 0.8 + delivery * 1.25).toFixed(3),
        record_reference: `DEMO-TANKER-${period}-${delivery + 1}`, vendor_id: String(tankerVendorId), voucher_id: '',
        evidence_reference: `DEMO-CHALLAN-${period}-${delivery + 1}`,
        note: 'Synthetic tanker delivery linked to Demo Aqua Tanker Supply.',
      });
    }
    const readingDate = period === thisMonth ? today : `${period}-25`;
    await submit(chair, '/admin/utility-register', '/admin/utility-register/records', {
      record_type: 'METER_READING', meter_id: String(waterMeterId), record_on: readingDate,
      quantity: String(1250 + monthIndex * 78), record_reference: `DEMO-WTR-READING-${period}`,
      vendor_id: '', voucher_id: '', evidence_reference: `DEMO-METER-PHOTO-${period}`,
      note: 'Synthetic cumulative inlet meter reading. Use the difference between readings for interval usage.',
    });
  }
  await submit(chair, '/admin/requests', `/admin/requests/${maintenanceRequestId}/assign`, {
    assignee_user_id: String(chairId),
  });
  await submit(chair, '/admin/requests', `/admin/requests/${maintenanceRequestId}/update`, {
    progress_note: 'Technician visit is scheduled; the inspection job is linked below.',
  });
  await submit(chair, `/admin/work-orders?request_id=${maintenanceRequestId}`, '/admin/work-orders', {
    member_request_id: String(maintenanceRequestId),
    title: 'A Wing water pump inspection',
    description: 'Sample follow-up job. Inspect the water pump and record the service report.',
    asset_id: String(assetId),
    vendor_id: String(vendorId),
    priority: 'HIGH',
    due_on: shiftDate(today, 5),
    estimated_cost: '4500',
  });
  await submit(chair, '/admin/meetings', '/admin/meetings', {
    title: 'Committee review – sample minutes',
    meeting_type: 'COMMITTEE',
    meeting_on: today,
    minutes: 'Sample meeting record. Review lift AMC, water supply planning and monthly expense statements.',
  });
  const meetingId = one(db, "SELECT id FROM committee_meetings WHERE title = 'Committee review – sample minutes'").id;
  await submit(chair, '/admin/actions', '/admin/actions', {
    title: 'Collect monthly water tanker statements',
    details: 'Obtain supplier-wise bills and reconcile tanker quantities for the committee review.',
    assigned_to: 'Treasurer (sample)',
    due_on: actionDue,
    meeting_id: String(meetingId),
  });
  await submit(chair, '/admin/vouchers', '/admin/vouchers', {
    vendor_name: 'Demo Lift & Pump Services',
    payee_type: 'OTHER',
    tds_section: '',
    gross: '4500',
    expense_category: 'WATER',
    description: 'Sample common water supply and tanker expense',
    invoice_no: 'DEMO-INV-001',
    paid_on: today,
    mode: 'NEFT',
  });
  const financialYear = fyOf(today, app.c.rules.fy_start_month ?? 4);
  await submit(chair, '/admin/finance', '/admin/finance/budget', {
    category: 'WATER',
    budget: '120000',
    note: 'Illustrative sample budget only',
    financial_year: financialYear,
  });
  await submit(chair, '/admin/finance', '/admin/finance/budget', {
    category: 'LIFT',
    budget: '180000',
    note: 'Illustrative sample budget only',
    financial_year: financialYear,
  });

  const verifyPaths = many(db, 'SELECT receipt_no FROM payments ORDER BY id').map(
    ({ receipt_no: no }) => `/verify/receipt/${encodeURIComponent(no)}?t=${receiptToken(app.c.keys, no)}`,
  );
  return { chair, member, verifyPaths };
}

/** Creates fabricated Gate users and resident decisions for the public demo. */
async function addGateDemoActivity(app, base, member) {
  const db = app.c.db;
  const now = new Date().toISOString();
  const gateUser = run(db,
    "INSERT INTO users (name, phone, email, role, active, created_at) VALUES ('Sample Gate Operator', '9000000004', 'gate.operator@example.invalid', 'MEMBER', 1, ?)",
    now);
  const chairId = one(db, 'SELECT id FROM users WHERE email=?', CHAIRMAN.contact).id;
  run(db, 'INSERT INTO gate_operators (user_id,gate_label,created_by,created_at) VALUES (?,?,?,?)',
    gateUser.lastId, 'Main Gate · Demo Shift', chairId, now);
  const gate = makeClient(base);
  must((await signIn(app, gate, 'gate.operator@example.invalid')) === '/gate', 'The sample gate operator could not sign in');
  const flatId = one(db, "SELECT id FROM flats WHERE wing='A' AND number='304'").id;
  await submit(gate, '/gate', '/gate/visits', {
    category: 'FOOD_DELIVERY', provider: 'Zomato', flat_id: String(flatId),
    person_name: 'Sample Delivery Partner', phone: '9000000005', vehicle: '',
    package_ref: 'DEMO-ORDER-001', purpose_note: 'Lunch delivery · sample only',
  });
  const approvedId = one(db, "SELECT id FROM gate_visits WHERE package_ref='DEMO-ORDER-001'").id;
  const alerts = await member.get('/me/gate-alerts');
  const approved = await member.post('/me/gate-alerts/' + approvedId + '/respond', {
    _csrf: csrfOf(alerts.text), decision: 'APPROVED',
  });
  must(approved.status === 303, 'The sample member could not approve the gate request');
  await member.get(approved.location);
  await submit(gate, '/gate', '/gate/visits', {
    category: 'COURIER', provider: 'Amazon', flat_id: String(flatId),
    person_name: 'Sample Courier Agent', phone: '9000000006', vehicle: '',
    package_ref: 'DEMO-AWB-002', purpose_note: 'Parcel awaiting resident response · sample only',
  });

  // Historical Gate activity is tied to actual demo flats and their resident accounts.
  // The first two live-form journeys above exercise the real workflow; these older sample journeys
  // are inserted with append-only event history so the three-month timeline remains chronologically true.
  const periods = [previousMonth(previousMonth(istDate().slice(0, 7))), previousMonth(istDate().slice(0, 7)), istDate().slice(0, 7)];
  const sampleFlats = many(db, "SELECT id,wing,number FROM flats WHERE active=1 AND NOT (wing='A' AND number='304') ORDER BY wing,length(number),number").slice(0, 12);
  const categories = ['VISITOR', 'FOOD_DELIVERY', 'COURIER', 'CAB', 'SERVICE_TECHNICIAN', 'FOOD_DELIVERY'];
  const providers = ['Visitor / Personal', 'Swiggy', 'Amazon', 'Uber', 'Urban Company', 'Zomato'];
  for (let i = 0; i < sampleFlats.length; i += 1) {
    const flat = sampleFlats[i];
    const period = periods[Math.floor(i / 4)];
    const day = ['06', '12', '18', '22'][i % 4];
    const stamp = `${period}-${day}T${String(9 + (i % 7)).padStart(2, '0')}:15:00+05:30`;
    const reference = `DEMO-GATE-${period}-${flat.wing}-${flat.number}`;
    const resident = one(db, "SELECT id FROM users WHERE active=1 AND role='MEMBER' AND flat_id=? ORDER BY id LIMIT 1", flat.id);
    must(resident, `No sample resident is linked to ${flat.wing}-${flat.number}`);
    const outcome = i % 4;
    const status = outcome === 0 ? 'DENIED' : outcome === 1 ? 'AWAITING_MEMBER' : outcome === 2 ? 'EXITED' : 'ADMITTED';
    const decision = outcome === 0 ? 'DENIED' : outcome === 1 ? null : 'APPROVED';
    const minute = (n) => new Date(Date.parse(stamp) + n * 60000).toISOString();
    const requestedAt = minute(0);
    const respondedAt = decision ? minute(3) : null;
    const admittedAt = ['ADMITTED','EXITED'].includes(status) ? minute(5) : null;
    const exitedAt = status === 'EXITED' ? minute(32) : null;
    const latestAt = exitedAt || admittedAt || respondedAt || requestedAt;
    const visitRef = `CBG-DEMO-${period.replace('-', '')}-${String(i + 1).padStart(5, '0')}`;
    const saved = run(db, `INSERT INTO gate_visits
      (visit_ref,category,provider,person_name,phone,flat_id,vehicle,package_ref,purpose_note,status,
       member_response,member_responded_by,member_responded_at,admitted_at,exited_at,created_by,created_at,updated_at)
      VALUES(?,?,?,?,NULL,?,NULL,?,?,?, ?,?,?,?,?,?,?,?)`,
      visitRef, categories[i % categories.length], providers[i % providers.length],
      `Sample visitor ${String(i + 1).padStart(2, '0')}`, flat.id, reference,
      'Synthetic historical Gate journey linked to this flat and resident.', status,
      decision, decision ? resident.id : null, respondedAt, admittedAt, exitedAt,
      gateUser.lastId, requestedAt, latestAt);
    const events = [{ type: 'REQUESTED', actor: gateUser.lastId, at: requestedAt, note: 'Sample visit request created.' }];
    if (decision) events.push({ type: decision === 'APPROVED' ? 'MEMBER_APPROVED' : 'MEMBER_DENIED',
      actor: resident.id, at: respondedAt, note: 'Sample resident decision.' });
    if (admittedAt) events.push({ type: 'ADMITTED', actor: gateUser.lastId, at: admittedAt, note: 'Sample visitor admitted at gate.' });
    if (exitedAt) events.push({ type: 'EXITED', actor: gateUser.lastId, at: exitedAt, note: 'Sample visitor exit recorded.' });
    for (const event of events) run(db,
      'INSERT INTO gate_visit_events (visit_id,event_type,actor_id,note,created_at) VALUES (?,?,?,?,?)',
      saved.lastId, event.type, event.actor, event.note, event.at);
    appendAudit(db, { actorId: gateUser.lastId, action: 'SAMPLE_GATE_JOURNEY_GENERATED',
      entity: 'gate_visits', entityId: saved.lastId,
      payload: { visitRef, flatId: flat.id, status, syntheticOnly: true } });
  }
  must(one(db, 'SELECT COUNT(*) AS n FROM gate_visits WHERE substr(created_at,1,7) IN (?,?,?)', ...periods).n >= 14,
    'Three-month Gate sample activity was not generated.');
  return gate;
}

/** Opens every page a session can reach by following the app's own links. Forms and downloads are not followed. */
async function crawl(sessions, origin) {
  const results = new Map();
  const queue = [];
  const queued = new Set();
  const enqueue = (session, path) => {
    if (!path || NOT_COPIED.test(path)) return;
    const key = `${session.name} ${path}`;
    if (queued.has(key)) return;
    queued.add(key);
    queue.push({ session, path });
  };
  for (const session of sessions) {
    for (const start of session.starts) enqueue(session, internalPath(start, origin));
  }

  while (queue.length > 0) {
    must(queued.size <= MAX_PAGES, 'The copy grew past the page limit. Check the app for a loop.');
    const { session, path } = queue.shift();
    const key = `${session.name} ${path}`;
    const res = await session.client.get(path);
    const type = res.headers.get('content-type') ?? '';
    if (REDIRECTS.has(res.status) && res.location) {
      const target = internalPath(res.location, origin);
      if (target) {
        results.set(key, { session: session.name, path, redirect: target });
        enqueue(session, target);
      } else {
        results.set(key, { session: session.name, path, unavailable: res.status });
      }
    } else if (res.status === 200 && /text\/html/i.test(type)) {
      results.set(key, { session: session.name, path, html: res.text });
      for (const match of res.text.matchAll(/<a\b[^>]*?\shref=(["'])(.*?)\1/gi)) {
        enqueue(session, internalPath(match[2], origin));
      }
    } else if (res.status === 200) {
      results.set(key, { session: session.name, path, download: true });
    } else {
      results.set(key, { session: session.name, path, unavailable: res.status });
    }
  }
  return results;
}

/** The saved page a path leads to, following redirects, or null when no page was saved. */
function resolveTarget(results, session, path, depth = 0) {
  const entry = results.get(`${session.name} ${path}`);
  if (!entry || depth > 5) return null;
  if (entry.redirect) return resolveTarget(results, session, entry.redirect, depth + 1);
  return entry.html === undefined ? null : dirFor(session.prefix, path);
}

function rewriteValue(value, pageDir, session, ctx) {
  const text = decodeEntities(value).trim();
  if (text === '' || /^(mailto:|tel:|javascript:|data:|#)/i.test(text)) return value;
  const path = internalPath(text, ctx.origin);
  if (path === null) return /^https?:\/\//i.test(text) ? value : '#';
  if (path.startsWith('/static/')) {
    const file = path.slice('/static/'.length).split('?')[0];
    return existsSync(join(ctx.out, 'static', file)) ? relFile(pageDir, `static/${file}`) : '#';
  }
  const target = resolveTarget(ctx.results, session, path);
  return target === null ? '#' : relDir(pageDir, target);
}

/** Points links at the saved copies, turns forms off, and leaves external links alone. */
function rewriteTags(html, pageDir, session, ctx) {
  return html.replace(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g, (_, name, attrs) => {
    const tag = name.toLowerCase();
    const next = attrs.replace(/(\s)(href|src|action|formaction)=(["'])(.*?)\3/gi, (match, space, attr, quote, value) => {
      const which = attr.toLowerCase();
      if (which === 'action' || which === 'formaction') return `${space}${attr}=${quote}#${quote}`;
      const isLink = (which === 'href' && (tag === 'a' || tag === 'link')) || (which === 'src' && (tag === 'script' || tag === 'img'));
      return isLink ? `${space}${attr}=${quote}${rewriteValue(value, pageDir, session, ctx)}${quote}` : match;
    });
    return `<${name}${next}>`;
  });
}

function decoratePage(html, pageDir, session, ctx) {
  const banner =
    '<div class="demo-banner" data-demo-banner role="note" style="background:#fff4c2;color:#2b2100;border-bottom:1px solid #e5c76b;padding:8px 16px;font:14px/1.4 system-ui,sans-serif">' +
    `<strong>Sample workspace.</strong> All resident, committee and activity records are synthetic. This read-only preview does not save changes. <a href="${relDir(pageDir, '')}" style="color:#2b2100">Demo home</a></div>`;
  const script = `<script src="${relFile(pageDir, 'static/demo.js')}" defer></script>`;
  let out = rewriteTags(html, pageDir, session, ctx);
  // A static preview is not a stakeholder app: remove install/share controls and its PWA manifest.
  out = out.replace(/<link\b(?=[^>]*\brel=["']manifest["'])[^>]*>/gi, '');
  out = out.replace(/<button\b[^>]*\bdata-(?:install|share)-app[^>]*>[\s\S]*?<\/button>/gi, '');
  // Receipts print their verification address as text. Link it to the copied check page when there is one.
  const verifyText = new RegExp(escapeRe(ctx.origin) + '(/verify/receipt/[^\\s<"\']+)', 'g');
  out = out.replace(verifyText, (whole, path) => {
    const target = ctx.sessions.map((s) => resolveTarget(ctx.results, s, path)).find(Boolean);
    return target
      ? `<a href="${relDir(pageDir, target)}">the receipt check page in this demo</a>`
      : 'the receipt check page (not in this demo)';
  });
  out = out.replace(/<head(\s[^>]*)?>/i, (tag) => `${tag}\n<meta name="robots" content="noindex,nofollow">`);
  out = out.replace(/<title>([\s\S]*?)<\/title>/i, '<title>Demo: $1</title>');
  out = out.replace(/<body(\s[^>]*)?>/i, (tag) => `${tag}\n${banner}`);
  return /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${script}\n</body>`) : `${out}\n${script}`;
}

function landingPage({ office, member, gate, receipt }) {
  return `<!doctype html>
<html lang="mr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#0b1b3a">
<meta name="description" content="Installable ClearBlock society operations demo with fabricated sample records.">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="ClearBlock Demo">
<link rel="icon" href="/static/clearblock-mark.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png">
<link rel="manifest" href="/manifest.webmanifest">
<title>ClearBlock A-to-Z · Installable Society Operations Demo</title>
<link rel="stylesheet" href="static/app.css">
<style>
.cb-landing{max-width:920px;margin:32px auto;padding:clamp(20px,5vw,48px);background:#fff;border:1px solid #dce5f0;border-radius:26px;box-shadow:0 18px 55px #0b1b3a14;color:#0b1b3a}
.cb-brand{display:flex;align-items:center;gap:18px;margin-bottom:22px}.cb-brand img{width:82px;height:92px;object-fit:contain}.cb-word{font-size:clamp(2rem,6vw,3.8rem);font-weight:850;letter-spacing:-.055em;line-height:1}.cb-word span{display:inline-block;background:#19b98a;color:#0b1b3a;border-radius:999px;padding:5px 13px;font-size:.48em;letter-spacing:0;vertical-align:middle}
.cb-kicker{display:inline-block;border-radius:999px;background:#1769e8;color:white;padding:7px 15px;font-weight:700}.cb-usp{font-size:clamp(1.2rem,3vw,1.8rem);font-weight:750;line-height:1.5;margin:18px 0}.cb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:24px 0}.cb-card{border:1px solid #dce5f0;border-left:4px solid #19b98a;border-radius:14px;padding:16px;background:#f7f9fc}.cb-card b{display:block;margin-bottom:5px}.cb-actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}.cb-actions a,.cb-actions button{display:inline-block;padding:13px 18px;border-radius:12px;background:#1769e8;color:white;text-decoration:none;font-weight:750;border:0;font:inherit;cursor:pointer}.cb-actions a.secondary,.cb-actions button.secondary{background:#e9f7f3;color:#0b1b3a;border:1px solid #19b98a}.cb-note{border-radius:12px;background:#fff7e6;border:1px solid #f2d18a;padding:14px;font-size:.94rem}.cb-footer{color:#52627a;font-size:.88rem;margin-top:24px}
</style>
</head>
<body>
<main class="cb-landing">
<div class="cb-brand"><img src="static/clearblock-mark.svg" alt="ClearBlock shield, building and verification mark"><div><div class="cb-word">ClearBlock <span>A-to-Z</span></div><p>स्पष्ट नोंदी. विश्वासपूर्ण निर्णय.</p></div></div>
<span class="cb-kicker">A-to-Z Society Operations Platform</span>
<p class="cb-usp">सोसायटीचे प्रत्येक काम स्पष्ट, सोपे आणि पुराव्यासह.</p>
<p>Marathi-first society operations for residents, committee members, office teams, vendors and reviewers — with personal guidance for newcomers and evidence connected to the work.</p>
<div class="cb-grid">
<div class="cb-card"><b>नवीन सदस्यांसाठी सोपे</b>एकावेळी एक पुढचे पाऊल, मार्गदर्शन आणि सामान्य चुका टाळण्यासाठी सूचना.</div>
<div class="cb-card"><b>पुराव्यासह कामकाज</b>निर्णय, मंजुरी, कागदपत्रे, जबाबदारी आणि तपासणी यांची जोडलेली नोंद.</div>
<div class="cb-card"><b>आर्थिक स्पष्टता</b>देयके, पावत्या, ताळमेळ आणि अपवाद सहज समजणाऱ्या पद्धतीने.</div>
<div class="cb-card"><b>सर्व भागधारकांसाठी</b>रहिवासी, समिती, कार्यालय, पुरवठादार आणि स्वतंत्र पुनरावलोककांसाठी भूमिका-आधारित अनुभव.</div>
</div>
<h2>Explore the sample experience · नमुना अनुभव पाहा</h2>
<div class="cb-actions">
<button type="button" data-install-app>Install ClearBlock Demo</button>
<button type="button" class="secondary" data-share-app>Share demo link</button>
<a href="${relDir('', office)}">Committee / Office view</a>
<a class="secondary" href="${relDir('', member)}">Resident / Member view</a>
<a class="secondary" href="${relDir('', gate)}">Security / Gate view</a>
<a class="secondary" href="${relDir('', receipt)}">Receipt verification</a>
<a href="/sandbox/" style="background:#16865f">Open interactive product sandbox</a>
</div>
<div class="cb-note"><b>Demo only:</b> The original sample pages are read-only. The interactive product sandbox lets you create and change synthetic records in this browser. No real data or external messages are used.</div>
<div class="cb-footer">Built for continuous audit discipline — not a guarantee of legal compliance or audit certification. Professional validation remains essential.</div>
</main>
<script src="/demo-pwa.js" defer></script>
</body>
</html>
`;
}

const DEMO_PWA_JS = `(() => {
  let installPrompt = null;
  const install = document.querySelector("[data-install-app]");
  const share = document.querySelector("[data-share-app]");
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); installPrompt = event; });
  window.addEventListener("appinstalled", () => { installPrompt = null; if (install) install.textContent = "ClearBlock Demo installed"; });
  install?.addEventListener("click", async () => {
    if (!installPrompt) { window.alert("Android: open the browser menu and choose Install app or Add to Home screen. iPhone/iPad: open this page in Safari, tap Share, then Add to Home Screen."); return; }
    installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null;
  });
  if ("serviceWorker" in navigator && location.protocol === "https:") {\n    window.addEventListener("load", () => navigator.serviceWorker.register("/service-worker.js", { scope: "/" }).catch(() => {}));\n  }\n  share?.addEventListener("click", async () => {
    const data = { title: "ClearBlock Demo", text: "Try the installable ClearBlock society operations demo.", url: location.origin + "/" };
    try { if (navigator.share) await navigator.share(data); else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(data.url); share.textContent = "Link copied"; } else window.prompt("Copy this demo link", data.url); }
    catch (error) { if (error?.name !== "AbortError") window.prompt("Copy this demo link", data.url); }
  });
})();
`;

const DEMO_SERVICE_WORKER = `const CACHE_NAME = "clearblock-demo-shell-v2";
const SHELL = ["/", "/manifest.webmanifest", "/demo-pwa.js", "/icon-192.png", "/icon-512.png", "/static/app.css", "/static/app.js", "/static/clearblock-mark.svg", "/sandbox/", "/sandbox/index.html", "/sandbox/sandbox.css", "/sandbox/app.js"];
self.addEventListener("install", (event) => { event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("clearblock-demo-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (event) => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const allowed = url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/manifest.webmanifest" || url.pathname === "/demo-pwa.js" || url.pathname === "/icon-192.png" || url.pathname === "/icon-512.png" || url.pathname.startsWith("/static/") || url.pathname === "/sandbox/" || url.pathname.startsWith("/sandbox/");
  if (!allowed) return;
  event.respondWith(fetch(request).then((response) => { if (response.ok && response.type === "basic") caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone())); return response; }).catch(async () => (await caches.match(request)) || Response.error()));
});
`;

const PNG_CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  return crc >>> 0;
});

function pngCrc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = PNG_CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type);
  const body = Buffer.concat([typeBytes, data]);
  const length = Buffer.alloc(4);
  const checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(pngCrc32(body));
  return Buffer.concat([length, body, checksum]);
}

function createDemoIcon(size) {
  const pixels = Buffer.alloc((size * 4 + 1) * size);
  const shield = [[.5,.07],[.88,.23],[.88,.56],[.80,.76],[.5,.93],[.20,.76],[.12,.56],[.12,.23]];
  const inside = (x, y, polygon) => {
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
      if (((yi > y) !== (yj > y)) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const segmentDistance = (x, y, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  };
  const background = [11, 27, 58, 255], white = [255, 255, 255, 255];
  const blue = [23, 105, 232, 255], green = [25, 185, 138, 255];
  const check = [[.32,.63,.46,.77],[.46,.77,.77,.43]];
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    pixels[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const nx = (x + .5) / size, ny = (y + .5) / size;
      let color = background;
      if (inside(nx, ny, shield)) color = white;
      if (nx > .31 && nx < .69 && ny > .29 && ny < .71) color = blue;
      if (((nx > .36 && nx < .42) || (nx > .49 && nx < .55)) && ((ny > .36 && ny < .43) || (ny > .48 && ny < .55))) color = white;
      if (((nx > .58 && nx < .64) || (nx > .48 && nx < .54)) && ((ny > .37 && ny < .44) || (ny > .50 && ny < .57))) color = green;
      if (check.some(([ax, ay, bx, by]) => segmentDistance(nx, ny, ax, ay, bx, by) < .025)) color = green;
      const offset = row + 1 + x * 4;
      pixels[offset] = color[0]; pixels[offset + 1] = color[1]; pixels[offset + 2] = color[2]; pixels[offset + 3] = color[3];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(pixels)), pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function writeDemoPwaFiles() {
  const manifest = {
    id: "/", name: "ClearBlock — Society Operations Demo", short_name: "ClearBlock Demo",
    description: "Installable, read-only ClearBlock demonstration with synthetic society records.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#0b1b3a",
    theme_color: "#0b1b3a", lang: "mr", categories: ["business", "productivity"],
    prefer_related_applications: false,
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }]
  };
  writeFileSync(join(OUT, "manifest.webmanifest"), JSON.stringify(manifest, null, 2) + "\n");
  writeFileSync(join(OUT, "service-worker.js"), DEMO_SERVICE_WORKER);
  writeFileSync(join(OUT, "demo-pwa.js"), DEMO_PWA_JS);
  writeFileSync(join(OUT, "icon-192.png"), createDemoIcon(192));
  writeFileSync(join(OUT, "icon-512.png"), createDemoIcon(512));
}

/** Saves the copy: static files, one folder per page, and a landing page. Returns counts for the log. */
function writeSite(ctx, landing) {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  cpSync(join(ROOT, 'public'), join(OUT, 'static'), { recursive: true });
  cpSync(join(ROOT, 'public', 'sandbox'), join(OUT, 'sandbox'), { recursive: true });
  writeFileSync(join(OUT, 'static', 'demo.js'), DEMO_JS);
  writeFileSync(join(OUT, '.nojekyll'), '');

  const sessionByName = new Map(ctx.sessions.map((session) => [session.name, session]));
  const counts = { pages: new Map(), downloads: 0, unavailable: 0 };
  for (const entry of ctx.results.values()) {
    if (entry.download) counts.downloads += 1;
    else if (entry.unavailable) counts.unavailable += 1;
    if (entry.html === undefined) continue;
    const session = sessionByName.get(entry.session);
    const dir = dirFor(session.prefix, entry.path);
    const file = join(OUT, dir, 'index.html');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, decoratePage(entry.html, dir, session, ctx));
    counts.pages.set(session.name, (counts.pages.get(session.name) ?? 0) + 1);
  }
  writeFileSync(join(OUT, 'index.html'), landingPage(landing));
  writeDemoPwaFiles();
  return counts;
}

/** Reserved domains for examples and tests (RFC 2606). Any other address could be a real one. */
const SAMPLE_DOMAIN = /(\.invalid|\.test|(^|\.)example\.(com|org|net))$/i;

/** Refuses to publish if any saved page shows an address on a domain that is not reserved for samples. */
function assertSampleAddressesOnly(dir) {
  let other = 0;
  for (const name of readdirSync(dir, { recursive: true })) {
    if (!String(name).endsWith('.html')) continue;
    const text = readFileSync(join(dir, name), 'utf8');
    for (const [address] of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
      if (!SAMPLE_DOMAIN.test(address.split('@')[1])) other += 1;
    }
  }
  must(other === 0, `Not publishing: ${other} address(es) in the copy are not on a sample (reserved) domain.`);
}

async function main() {
  must(ROOT !== OUT && !ROOT.startsWith(OUT + sep), `Refusing to clear ${OUT}, because it contains this project.`);
  const dataDir = mkdtempSync(join(tmpdir(), 'hsms-demo-'));
  const env = {
    HSMS_DATA_DIR: dataDir,
    HSMS_MASTER_KEY: generateMasterKey(),
    BACKUP_PASSPHRASE: randomBytes(24).toString('hex'),
    NOTIFY_PROVIDER: 'memory',
    NOTIFY_DRY_RUN: '0',
  };
  let app = null;
  let server = null;
  try {
    const seeded = spawnSync(
      process.execPath,
      ['--disable-warning=ExperimentalWarning', SEED, '--demo', '--no-source-roster', '--chairman-name', CHAIRMAN.name, '--chairman-contact', CHAIRMAN.contact],
      { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' },
    );
    must(seeded.status === 0, `Seeding the sample society failed: ${seeded.stderr.trim()}`);

    app = createApp(loadConfig(env));
    server = createServer(app.handler);
    await new Promise((listening) => server.listen(0, '127.0.0.1', listening));
    const base = `http://127.0.0.1:${server.address().port}`;
    const origin = new URL(app.c.config.publicUrl).origin;

    const { chair, member, verifyPaths } = await addSampleActivity(app, base);
    const gate = await addGateDemoActivity(app, base, member);
    const sessions = [
      { name: 'office', prefix: 'office', client: chair, starts: ['/admin', '/admin/gate'] },
      { name: 'member', prefix: 'member', client: member, starts: ['/me', '/me/gate-alerts'] },
      { name: 'gate', prefix: 'gate', client: gate, starts: ['/gate'] },
      { name: 'public', prefix: 'public', client: makeClient(base), starts: verifyPaths },
    ];
    const results = await crawl(sessions, origin);
    const ctx = { results, origin, out: OUT, sessions };
    const landing = {
      office: resolveTarget(results, sessions[0], '/admin'),
      member: resolveTarget(results, sessions[1], '/me'),
      gate: resolveTarget(results, sessions[2], '/gate'),
      receipt: resolveTarget(results, sessions[3], internalPath(verifyPaths[0], origin)),
    };
    must(Object.values(landing).every(Boolean), 'A starting page did not open, so the copy would be incomplete.');

    const counts = writeSite(ctx, landing);
    assertSampleAddressesOnly(OUT);
    const pages = [...counts.pages].map(([name, n]) => `${name} ${n}`).join(', ');
    console.log(
      `Demo copy written to ${OUT}: pages ${pages}. Not copied: ${counts.downloads} downloads and ${counts.unavailable} pages the sample person cannot open.`,
    );
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((closed) => server.close(closed));
    }
    if (app) app.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
