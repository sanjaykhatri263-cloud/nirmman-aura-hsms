import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { buildEvidenceIndex } from '../src/financial-close.js';
import { verifyAuditChain } from '../src/audit.js';
import { loadConfig } from '../src/config.js';
import { generateMasterKey } from '../src/crypto.js';
import { one, run } from '../src/db.js';
import { fyOf, istDate } from '../src/dates.js';
import { receiptToken } from '../src/ops.js';
import { AGREEMENT_LINES, makePdf, makeTempDir } from './helpers.js';

/**
 * End-to-end checks through HTTP. The society is created by the real seed script, then every
 * step runs as a person would: sign-in by one-time code, upload, review, billing, payment,
 * receipt check, approval, backup and sign-out. The tests share state and run in order.
 */

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SEED = join(ROOT, 'scripts', 'seed.js');
const PASSPHRASE = 'integration test passphrase, long enough';

let app;
let server;
let base;
let key;

function csrfOf(html) {
  const match = /name="_csrf" value="([^"]+)"/.exec(html);
  assert.ok(match, 'the page carries a CSRF token');
  return match[1];
}

/** A browser-like client with its own cookie jar. */
function makeClient() {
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

  async function send(method, path, { form, body, headers = {} } = {}) {
    const requestHeaders = { origin: base, ...headers };
    if (cookies.size > 0) {
      requestHeaders.cookie = [...cookies].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ');
    }
    let payload;
    if (form) {
      requestHeaders['content-type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(form).toString();
    } else if (body) {
      payload = body;
    }
    const res = await fetch(`${base}${path}`, { method, headers: requestHeaders, body: payload, redirect: 'manual' });
    remember(res);
    const raw = Buffer.from(await res.arrayBuffer());
    return { status: res.status, location: res.headers.get('location'), headers: res.headers, raw, text: raw.toString('utf8') };
  }

  return {
    cookies,
    get: (path, opts) => send('GET', path, opts),
    post: (path, form, opts = {}) => send('POST', path, { form, ...opts }),
    upload: (path, formData) => send('POST', path, { body: formData }),
  };
}

function codesSent() {
  return app.c.notifier.memory.filter((m) => m.template === 'login_code');
}

/** Asks for a code and returns it from the notifier's record, as the person would read it from their inbox. */
async function requestCode(client, identifier) {
  const before = codesSent().length;
  const res = await client.post('/login', { identifier });
  assert.equal(res.location, '/login/code');
  assert.equal(codesSent().length, before + 1, `a login code was sent for ${identifier}`);
  return /is (\d{6})\./.exec(codesSent().at(-1).body)[1];
}

async function signIn(client, identifier) {
  const code = await requestCode(client, identifier);
  const res = await client.post('/login/code', { code });
  assert.equal(res.status, 303);
  return res.location;
}

function flatId(wing, number) {
  return one(app.c.db, 'SELECT id FROM flats WHERE wing = ? AND number = ?', wing, number).id;
}

before(async () => {
  const dir = await makeTempDir('hsms-app-');
  key = generateMasterKey();
  const env = {
    HSMS_DATA_DIR: dir,
    HSMS_MASTER_KEY: key,
    BACKUP_PASSPHRASE: PASSPHRASE,
    NOTIFY_PROVIDER: 'memory',
    NOTIFY_DRY_RUN: '0',
  };
  const seeded = spawnSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', SEED, '--demo', '--chairman-name', 'Test Chairman', '--chairman-contact', 'chair@example.invalid'],
    { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' },
  );
  assert.equal(seeded.status, 0, seeded.stderr || seeded.stdout);

  app = createApp(loadConfig(env));
  server = createServer(app.handler);
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolveClose) => server.close(resolveClose));
  app.close();
});

describe('society app', () => {
  const anon = makeClient();
  const chair = makeClient();
  const member = makeClient();
  const b101 = makeClient();
  const treasurer = makeClient();
  const auditor = makeClient();
  const secretary = makeClient();
  const gate = makeClient();

  let docId;
  let otherDocId;
  let billId;
  let paymentId;
  let receiptNo;
  let approvalId;

  test('signed-out visitors are sent to sign in; the health check answers', async () => {
    const home = await anon.get('/me');
    assert.equal(home.status, 303);
    assert.equal(home.location, '/login');
    const health = await anon.get('/healthz');
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.text).ok, true);
  });

  test('an unknown contact gets the same answer and no code', async () => {
    const before = codesSent().length;
    const res = await anon.post('/login', { identifier: 'nobody@example.invalid' });
    assert.equal(res.status, 303);
    assert.equal(res.location, '/login/code');
    assert.equal(codesSent().length, before);
    const page = await anon.get('/login/code');
    assert.match(page.text, /There is no code waiting for you/);
  });

  test('a wrong code is refused; the right code signs the chairman in', async () => {
    const code = await requestCode(chair, 'chair@example.invalid');
    const wrong = await chair.post('/login/code', { code: code === '000000' ? '111111' : '000000' });
    assert.equal(wrong.status, 303);
    assert.equal(wrong.location, '/login/code');
    assert.match((await chair.get('/login/code')).text, /That code is not right/);

    const ok = await chair.post('/login/code', { code });
    assert.equal(ok.status, 303);
    assert.equal(ok.location, '/admin');
    const admin = await chair.get('/admin');
    assert.equal(admin.status, 200);
    assert.match(admin.text, /Overview/);
    assert.match(admin.text, /href="\/admin\/my-work"[^>]*data-nav-tier="essential"|href="\/admin\/my-work"/,
      'officers should find their personal work inbox without searching advanced tools');
    assert.match(admin.text, /YOUR WORKSPACE/);
    assert.match(admin.text, /data-simple-toggle/);
    assert.match(admin.text, /data-nav-tier="advanced"/);
    const scenarioPage = await chair.get('/admin/scenario-lab');
    assert.equal(scenarioPage.status, 200);
    assert.match(scenarioPage.text, /Maintenance Sustainability Lab/);
    assert.match(scenarioPage.text, /data-scenario-lab/);
    assert.match(scenarioPage.text, /data-scenario-input="charge"/);
    assert.match(admin.text, /Chairman · Governance &amp; oversight|Chairman · Governance/);
    assert.match(admin.text, /newcomer-launchpad/);
    assert.match(admin.text, /data-en="New to society work\? Start here\."/);
    assert.match(admin.text, /href="\/admin\/committee-onboarding"/);
    assert.match(admin.text, /href="\/admin\/committee-companion"/);
    assert.match(admin.text, /href="\/admin\/guidance-settings"/);
    assert.match(admin.text, /task is not complete just because a form was submitted/);
  });

  test('committee companion offers per-task Marathi mentor steps, evidence and traps', async () => {
    const page = await chair.get('/admin/committee-companion');
    assert.equal(page.status, 200);
    assert.match(page.text, /समिती कृती साथी/);
    assert.match(page.text, /हे काम कसे करायचे\?/);
    assert.match(page.text, /कोणता पुरावा जतन करायचा/);
    assert.match(page.text, /ही चूक टाळा/);
    assert.match(page.text, /मॉडेल उपविधीला संस्थेची नोंदणीकृत प्रत समजू नका/);
  });

  test('project lifecycle intelligence connects procurement, delivery, invoice and contract stages', async () => {
    const page = await chair.get('/admin/project-lifecycle');
    assert.equal(page.status, 200);
    assert.match(page.text, /Society Project &amp; Lifecycle Intelligence|Society Project & Lifecycle Intelligence/);
    assert.match(page.text, /Project attention radar/);
    assert.match(page.text, /Project portfolio/);
    assert.match(page.text, /Approved commitments/);
    assert.match(page.text, /Accepted delivery/);
    assert.match(page.text, /Verified invoices/);
    assert.equal((await member.get('/admin/project-lifecycle')).status, 303);
  });

  test('facilities reliability intelligence connects assets, work orders, contracts and stores', async () => {
    const page = await chair.get('/admin/facilities-reliability');
    assert.equal(page.status, 200);
    assert.match(page.text, /Facilities Reliability Intelligence/);
    assert.match(page.text, /Asset-to-service continuity map/);
    assert.match(page.text, /Stores watchlist/);
    assert.match(page.text, /Overdue contract obligations/);
    assert.equal((await member.get('/admin/facilities-reliability')).status, 303);
  });

  test('committee briefing pack joins governance, service, finance and contract queues', async () => {
    const page = await chair.get('/admin/committee-briefing');
    assert.equal(page.status, 200);
    assert.match(page.text, /Committee Briefing Pack/);
    assert.match(page.text, /Decision and attention queue/);
    assert.match(page.text, /Upcoming committee meetings/);
    assert.match(page.text, /Print briefing pack/);
    assert.equal((await member.get('/admin/committee-briefing')).status, 303);
  });

  test('committee accountability snapshot is factual, linked and role protected', async () => {
    const page = await chair.get('/admin/committee-accountability');
    assert.equal(page.status, 200);
    assert.match(page.text, /Committee Accountability Snapshot/);
    assert.match(page.text, /Officer workload &amp; assurance activity|Officer workload & assurance activity/);
    assert.match(page.text, /not an employee appraisal/);
    assert.equal((await member.get('/admin/committee-accountability')).status, 303);
  });

  test('the chairman creates a flat-B owner and a treasurer', async () => {
    const page = await chair.get('/admin/users');
    const token = csrfOf(page.text);
    const owner = await chair.post('/admin/users', {
      _csrf: token,
      name: 'Flat B-101 Owner',
      contact: 'b101@example.invalid',
      role: 'MEMBER',
      relation: 'OWNER',
      flat_id: String(flatId('B', '101')),
    });
    assert.equal(owner.status, 303);
    const officer = await chair.post('/admin/users', {
      _csrf: token,
      name: 'Treasurer Test',
      contact: 'treasurer@example.invalid',
      role: 'TREASURER',
      relation: '',
      flat_id: '',
    });
    assert.equal(officer.status, 303);
    const auditor = await chair.post('/admin/users', {
      _csrf: token,
      name: 'Auditor Test',
      contact: 'auditor@example.invalid',
      role: 'AUDITOR',
      relation: '',
      flat_id: '',
    });
    assert.equal(auditor.status, 303);
    assert.equal(one(app.c.db, "SELECT COUNT(*) AS n FROM users WHERE email IN ('b101@example.invalid', 'treasurer@example.invalid', 'auditor@example.invalid')").n, 3);
  });

  test('treasurer and auditor receive distinct role-first workspaces', async () => {
    assert.equal(await signIn(treasurer, 'treasurer@example.invalid'), '/admin');
    const finance = await treasurer.get('/admin');
    assert.equal(finance.status, 200);
    assert.match(finance.text, /Treasurer · Finance &amp; controls|Treasurer · Finance/);
    assert.match(finance.text, /Expense vouchers/);
    assert.match(finance.text, /More tools for your role/);
    assert.match(finance.text, /Additional role tools/);
    assert.doesNotMatch(finance.text, /Backup health/);

    assert.equal(await signIn(auditor, 'auditor@example.invalid'), '/admin');
    const review = await auditor.get('/admin');
    assert.equal(review.status, 200);
    assert.match(review.text, /Auditor · Independent review/);
    assert.match(review.text, /Audit trail integrity/);
    assert.doesNotMatch(review.text, /Expense vouchers/);
    assert.equal((await auditor.post('/admin/vouchers', { description: 'Not allowed', amount: '100', _csrf: csrfOf(review.text) })).status, 403);
  });


  test('audit evidence command centre joins document, invoice, voucher, bank and observation controls read-only', async () => {
    const page = await auditor.get('/admin/audit-evidence');
    assert.equal(page.status, 200);
    assert.match(page.text, /ऑडिट पुरावा नियंत्रण कक्ष/);
    assert.match(page.text, /Evidence journey/);
    assert.match(page.text, /कागदपत्र अपलोड झाले म्हणजे ते verified झाले असे नाही/);
    assert.match(page.text, /बँक ताळमेळ/);
    const denied = await member.get('/admin/audit-evidence');
    assert.equal(denied.status, 303, 'a member without the office permission is redirected away');
  });

  test('audit observation flows from finding to management remediation and independent closure', async () => {
    const page = await auditor.get('/admin/assurance');
    assert.equal(page.status, 200);
    const created = await auditor.post('/admin/assurance', {
      _csrf: csrfOf(page.text),
      title: 'Missing lift AMC evidence',
      finding: 'The committee file does not contain the current lift maintenance contract and supporting renewal evidence.',
      severity: 'HIGH',
      area: 'FACILITIES',
      source_reference: 'Asset register - Lift A',
      owner_user_id: '',
      due_on: '2027-01-15',
    });
    assert.equal(created.status, 303);
    const observation = one(app.c.db, 'SELECT * FROM audit_observations WHERE title = ?', 'Missing lift AMC evidence');
    assert.ok(observation);
    assert.match(observation.reference_no, /^OBS\/\d{4}\/\d{4}$/);
    assert.equal(observation.status, 'OPEN');

    const detail = await chair.get('/admin/assurance/' + observation.id);
    const response = await chair.post('/admin/assurance/' + observation.id + '/respond', {
      _csrf: csrfOf(detail.text),
      management_response: 'The contract renewal was completed and the signed copy is now filed.',
      corrective_action: 'Upload the signed AMC contract to the society document vault and update the asset record.',
      evidence_reference: 'Document vault - AMC contract v2',
      owner_user_id: '',
      due_on: '2027-01-10',
    });
    assert.equal(response.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM audit_observations WHERE id = ?', observation.id).status, 'REMEDIATION');

    const verifyPage = await chair.get('/admin/assurance/' + observation.id);
    const verify = await chair.post('/admin/assurance/' + observation.id + '/verify', {
      _csrf: csrfOf(verifyPage.text),
      closure_note: 'Checked the signed contract in the document vault and confirmed the asset register reference.',
    });
    assert.equal(verify.status, 303);
    const closed = one(app.c.db, 'SELECT status, verified_by FROM audit_observations WHERE id = ?', observation.id);
    assert.equal(closed.status, 'CLOSED');
    assert.equal(closed.verified_by, one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id);
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('the demo member signs in and sees their own flat', async () => {
    assert.equal(await signIn(member, 'demo.member@example.invalid'), '/me');
    const home = await member.get('/me');
    assert.equal(home.status, 200);
    assert.match(home.text, /A-304/);
  });

  test('member action center joins only the signed-in member\'s own next steps', async () => {
    await signIn(member, 'demo.member@example.invalid');
    const page = await member.get('/me/action-center');
    assert.equal(page.status, 200);
    assert.match(page.text, /My Society Action Center/);
    assert.match(page.text, /Your next steps/);
    assert.match(page.text, /Outstanding/);
    assert.match(page.text, /Open requests/);
    assert.match(page.text, /तुमच्या विनंत्यांचा प्रवास/);
    assert.match(page.text, /अद्याप कोणतीही विनंती नाही/);
    assert.match(page.text, /\/me\/statement/);
    assert.equal((await chair.get('/me/action-center')).status, 403);
  });

  test('a former tenant upload stays private after their current relation changes to owner', async () => {
    const flat = flatId('A', '304');
    const tenantId = run(app.c.db,
      "INSERT INTO users (name,email,role,relation,flat_id,active,created_at) VALUES ('Former Tenant','tenant.visibility@example.invalid','MEMBER','TENANT',?,1,?)",
      flat, new Date().toISOString()).lastId;
    const tenant = makeClient();
    assert.equal(await signIn(tenant, 'tenant.visibility@example.invalid'), '/me');
    const page = await tenant.get('/me/documents');
    const form = new FormData();
    form.append('_csrf', csrfOf(page.text));
    form.append('doc_type', 'NOMINATION_FORM');
    form.append('title', 'Private tenant nomination evidence');
    form.append('file', new Blob([makePdf(AGREEMENT_LINES)], { type: 'application/pdf' }), 'tenant-nomination.pdf');
    const upload = await tenant.upload('/me/documents', form);
    assert.equal(upload.status, 303);
    const tenantDocId = Number(/^\/me\/documents\/(\d+)\//.exec(upload.location)[1]);

    run(app.c.db, "UPDATE users SET relation='OWNER' WHERE id=?", tenantId);
    const ownerList = await member.get('/me/documents');
    assert.equal(ownerList.status, 200);
    assert.doesNotMatch(ownerList.text, /Private tenant nomination evidence/);
    assert.equal((await member.get(`/me/documents/${tenantDocId}`)).status, 404);
    assert.equal((await member.get(`/me/documents/${tenantDocId}/file/1`)).status, 404);
    const ownerExport = JSON.parse((await member.get('/me/export.json')).text);
    assert.ok(!ownerExport.documents.some((document) => document.id === tenantDocId));

    assert.equal((await tenant.get(`/me/documents/${tenantDocId}`)).status, 200,
      'the original uploader retains personal access after their relation changes');
    assert.equal((await tenant.get(`/me/documents/${tenantDocId}/file/1`)).status, 200);
    assert.equal(one(app.c.db, 'SELECT uploader_relation_at_upload FROM documents WHERE id=?', tenantDocId).uploader_relation_at_upload, 'TENANT');
  });

  test('the member uploads the agreement for sale and the office reads it back', async () => {
    const page = await member.get('/me/documents');
    assert.equal(page.status, 200);
    const form = new FormData();
    form.append('_csrf', csrfOf(page.text));
    form.append('doc_type', 'AGREEMENT_FOR_SALE');
    form.append('title', 'Agreement for sale');
    form.append('file', new Blob([makePdf(AGREEMENT_LINES)], { type: 'application/pdf' }), 'agreement.pdf');
    const up = await member.upload('/me/documents', form);
    assert.equal(up.status, 303);
    const match = /^\/me\/documents\/(\d+)\/review$/.exec(up.location);
    assert.ok(match, `redirected to the review page, got ${up.location}`);
    docId = Number(match[1]);

    const review = await member.get(up.location);
    assert.equal(review.status, 200);
    assert.match(review.text, /confirm/i);
  });

  test('a value the office cannot read is refused; the corrected details are confirmed', async () => {
    const review = await member.get(`/me/documents/${docId}/review`);
    const token = csrfOf(review.text);
    const pairs = [...review.text.matchAll(/<input[^>]*\bname="([^"]+)"[^>]*\bvalue="([^"]*)"/g)]
      .map(([, name, value]) => [name, value])
      .filter(([name]) => name !== '_csrf');
    const money = pairs.find(([name]) => name.endsWith('_rs'));
    assert.ok(money, 'the review shows a money field');

    const bad = Object.fromEntries(pairs.map(([name, value]) => [name, name === money[0] ? '1O,000' : value]));
    const refused = await member.post(`/me/documents/${docId}/confirm`, { ...bad, _csrf: token });
    assert.equal(refused.status, 303);
    assert.equal(refused.location, `/me/documents/${docId}/review`);
    assert.match((await member.get(refused.location)).text, /flash-error/);

    const confirmed = await member.post(`/me/documents/${docId}/confirm`, { ...Object.fromEntries(pairs), _csrf: token });
    assert.equal(confirmed.status, 303);
    assert.equal(confirmed.location, `/me/documents/${docId}`);
    assert.match((await member.get(confirmed.location)).text, /Waiting for check/);
  });

  test('a file that is not a PDF, JPEG or PNG is refused', async () => {
    const page = await member.get('/me/documents');
    const form = new FormData();
    form.append('_csrf', csrfOf(page.text));
    form.append('doc_type', 'MAINTENANCE_RECEIPT');
    form.append('file', new Blob([Buffer.from('plain text, not a document')], { type: 'text/plain' }), 'notes.txt');
    const res = await member.upload('/me/documents', form);
    assert.equal(res.status, 303);
    assert.equal(res.location, '/me/documents');
    assert.match((await member.get('/me/documents')).text, /flash-error/);
  });

  test("another flat's document is not visible to this member", async () => {
    assert.equal(await signIn(b101, 'b101@example.invalid'), '/me');
    const page = await b101.get('/me/documents');
    const form = new FormData();
    form.append('_csrf', csrfOf(page.text));
    form.append('doc_type', 'POSSESSION_LETTER');
    form.append('file', new Blob([makePdf(AGREEMENT_LINES)], { type: 'application/pdf' }), 'possession.pdf');
    const up = await b101.upload('/me/documents', form);
    assert.equal(up.status, 303);
    otherDocId = Number(/^\/me\/documents\/(\d+)\//.exec(up.location)[1]);

    assert.equal((await member.get(`/me/documents/${otherDocId}`)).status, 404);
    assert.equal((await member.get(`/me/documents/${otherDocId}/file/1`)).status, 404);
  });

  test("a member cannot see or decide another flat's Gate alert", async () => {
    const actorId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid'").id;
    const created = run(app.c.db,
      "INSERT INTO gate_visits (visit_ref,category,provider,person_name,flat_id,status,created_by,created_at,updated_at) VALUES ('CBG-PRIVACY-TEST-0001','VISITOR','Visitor / Personal','Private B101 Visitor',?,'AWAITING_MEMBER',?,?,?)",
      flatId('B', '101'), actorId, new Date().toISOString(), new Date().toISOString(),
    );
    const page = await member.get('/me/gate-alerts');
    assert.equal(page.status, 200);
    assert.doesNotMatch(page.text, /Private B101 Visitor/);
    const refused = await member.post(`/me/gate-alerts/${created.lastId}/respond`, {
      _csrf: csrfOf(page.text), decision: 'APPROVED',
    });
    assert.equal(refused.status, 404);
    assert.equal(one(app.c.db, 'SELECT status FROM gate_visits WHERE id=?', created.lastId).status, 'AWAITING_MEMBER');
  });

  test('a member cannot open office pages', async () => {
    assert.equal((await member.get('/admin')).status, 403);
    assert.equal((await member.get('/admin/payments')).status, 403);
    assert.equal((await member.get('/admin/backup')).status, 403);
  });

  test('a dedicated Gate operator can use the Gate desk but cannot enter office, finance or Gate configuration', async () => {
    const created = run(app.c.db,
      "INSERT INTO users (name,email,role,active,created_at) VALUES ('Gate Test Operator','gate.operator@example.invalid','MEMBER',1,?)",
      new Date().toISOString(),
    );
    const chairId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid' AND active=1").id;
    run(app.c.db,
      'INSERT INTO gate_operators (user_id,gate_label,created_by,created_at) VALUES (?,?,?,?)',
      created.lastId, 'Main Gate · Test', chairId, new Date().toISOString(),
    );

    assert.equal(await signIn(gate, 'gate.operator@example.invalid'), '/gate');
    assert.equal((await gate.get('/gate')).status, 200);
    for (const path of ['/admin', '/admin/payments', '/admin/backup', '/admin/gate', '/admin/users', '/admin/bank-reconciliation']) {
      assert.equal((await gate.get(path)).status, 403, `Gate operator must not access ${path}`);
    }
  });

  test('a member form without the session token is refused; with it, the request is sent', async () => {
    const body = 'The carpet area on my flat record looks wrong.';
    const missing = await member.post('/me/requests', { kind: 'CORRECTION', body });
    assert.equal(missing.status, 403);

    const page = await member.get('/me/requests');
    assert.equal(page.status, 200);
    assert.match(page.text, /A LITTLE HELP BEFORE YOU SEND/);
    assert.match(page.text, /request-coach-title/);
    assert.match(page.text, /Maintenance problem/);
    assert.match(page.text, /Correction to my flat or account details/);
    assert.match(page.text, /Grievance or concern/);
    assert.match(page.text, /Request about personal data/);
    assert.match(page.text, /Do not include Aadhaar, PAN, full bank or card numbers/);
    assert.match(page.text, /contact emergency services\/building security directly/);
    const sent = await member.post('/me/requests', { _csrf: csrfOf(page.text), kind: 'CORRECTION', body });
    assert.equal(sent.status, 303);
    assert.equal(sent.location, '/me/requests');
  });

  test('flat 360 view connects ownership, logins, documents and service history without changing records', async () => {
    const id = flatId('A', '304');
    const chairmanId = one(app.c.db, "SELECT id FROM users WHERE role = 'CHAIRMAN' AND active = 1").id;
    run(app.c.db, "INSERT INTO flat_ownership (flat_id,owner_name,relation,effective_from,evidence_reference,created_by,created_at) VALUES (?,'Demo Owner A304','OWNER','2020-04-01','Agreement A304, page 2',?,?)", id, chairmanId, new Date().toISOString());
    const page = await chair.get('/admin/flats/' + id);
    assert.equal(page.status, 200);
    assert.match(page.text, /Flat 360°/);
    assert.match(page.text, /Demo Owner A304/);
    assert.match(page.text, /Agreement A304, page 2/);
    assert.match(page.text, /Members and logins/);
    assert.match(page.text, /Documents linked to this flat/);
    assert.match(page.text, /Member service history/);
    assert.match(page.text, /Bank statement evidence linked to receipts/);
    assert.match(page.text, /Ownership evidence remains separate from login access and billing/);
  });

  test('the committee service desk lists a member request and closes it with an audit entry', async () => {
    const request = one(app.c.db, "SELECT id, status, kind FROM member_requests WHERE body = ?", 'The carpet area on my flat record looks wrong.');
    assert.ok(request, 'the member request was saved');
    assert.equal(request.status, 'OPEN');
    run(app.c.db, 'UPDATE member_requests SET created_at = ? WHERE id = ?', new Date(Date.now() - 10 * 86400000).toISOString(), request.id);
    const page = await chair.get('/admin/requests');
    assert.equal(page.status, 200);
    assert.match(page.text, /Society service desk/);
    assert.match(page.text, /The carpet area on my flat record looks wrong/);
    assert.match(page.text, /Needs triage/);
    assert.match(page.text, /Open 7\+ days/);
    const chairId = one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id;
    const memberPage = await member.get('/me/requests');
    const forbidden = await member.post(`/admin/requests/${request.id}/assign`, { _csrf: csrfOf(memberPage.text), assignee_user_id: String(chairId) });
    assert.equal(forbidden.status, 403, 'members cannot assign internal owners');
    const assigned = await chair.post(`/admin/requests/${request.id}/assign`, { _csrf: csrfOf(page.text), assignee_user_id: String(chairId) });
    assert.equal(assigned.status, 303);
    assert.equal(one(app.c.db, 'SELECT assignee_user_id FROM member_requests WHERE id = ?', request.id).assignee_user_id, chairId);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'MEMBER_REQUEST_ASSIGNED' AND entity_id = ?", String(request.id)));
    const personalQueue = await chair.get('/admin/my-work');
    assert.match(personalQueue.text, /The carpet area on my flat record looks wrong/);
    const taskBoard = await chair.get('/admin/tasks');
    assert.match(taskBoard.text, /The carpet area on my flat record looks wrong/);
    assert.match(taskBoard.text, /Received \d+ days ago/);
    const dailyBrief = await chair.get('/admin/today');
    assert.match(dailyBrief.text, /Requests 7\+ days/);
    const closed = await chair.post(`/admin/requests/${request.id}/done`, { _csrf: csrfOf(page.text) });
    assert.equal(closed.status, 303);
    assert.equal(closed.location, '/admin/requests');
    assert.equal(one(app.c.db, 'SELECT status FROM member_requests WHERE id = ?', request.id).status, 'DONE');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'MEMBER_REQUEST_RESOLVED' AND entity_id = ?", String(request.id)));
    assert.ok(one(app.c.db, 'SELECT resolved_at FROM member_requests WHERE id = ?', request.id).resolved_at, 'resolution time is recorded');
    const feedbackPage = await member.get('/me/requests');
    assert.match(feedbackPage.text, /How was the resolution/);
    const otherMemberPage = await b101.get('/me/requests');
    const otherMemberFeedback = await b101.post(`/me/requests/${request.id}/feedback`, {
      _csrf: csrfOf(otherMemberPage.text), rating: '5', comment: 'Not my request.',
    });
    assert.equal(otherMemberFeedback.status, 404, 'another member cannot rate this request');
    const feedbackSave = await member.post(`/me/requests/${request.id}/feedback`, {
      _csrf: csrfOf(feedbackPage.text), rating: '2', comment: 'The correction still needs a clear explanation.',
    });
    assert.equal(feedbackSave.status, 303);
    const savedFeedback = one(app.c.db, 'SELECT rating,comment FROM member_request_feedback WHERE request_id = ?', request.id);
    assert.equal(savedFeedback.rating, 2);
    assert.equal(savedFeedback.comment, 'The correction still needs a clear explanation.');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'MEMBER_REQUEST_FEEDBACK_SUBMITTED' AND entity_id = (SELECT id FROM member_request_feedback WHERE request_id = ?)", request.id));
    const feedbackSummary = await chair.get('/admin/service-experience');
    assert.match(feedbackSummary.text, /Member feedback follow-up/);
    assert.match(feedbackSummary.text, /2\/5/);
    const submittedPage = await member.get('/me/requests');
    assert.match(submittedPage.text, /Feedback submitted/);
    assert.match(submittedPage.text, /The correction still needs a clear explanation/);
    const duplicateFeedback = await member.post(`/me/requests/${request.id}/feedback`, {
      _csrf: csrfOf(submittedPage.text), rating: '4', comment: 'Second response should not replace the first.',
    });
    assert.equal(duplicateFeedback.status, 303, 'duplicate feedback is handled with a clear form message');
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM member_request_feedback WHERE request_id = ?', request.id).n, 1);
    const progressRequest = one(app.c.db, "SELECT id FROM member_requests WHERE body = ?", 'The carpet area on my flat record looks wrong.');
    run(app.c.db, "UPDATE member_requests SET status = 'OPEN', resolved_at = NULL WHERE id = ?", progressRequest.id);
    const progressPage = await chair.get('/admin/requests');
    const progressSave = await chair.post(`/admin/requests/${progressRequest.id}/update`, {
      _csrf: csrfOf(progressPage.text),
      progress_note: 'The ownership and area records are being checked against the filed agreement.',
    });
    assert.equal(progressSave.status, 303);
    assert.equal(one(app.c.db, 'SELECT progress_note FROM member_requests WHERE id = ?', progressRequest.id).progress_note,
      'The ownership and area records are being checked against the filed agreement.');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'MEMBER_REQUEST_PROGRESS_UPDATED' AND entity_id = ?", String(progressRequest.id)));
    const memberStatus = await member.get('/me/requests');
    assert.match(memberStatus.text, /The ownership and area records are being checked/);
    assert.match(memberStatus.text, /Latest office update/);
    const memberExport = await member.get('/me/export.json');
    assert.match(memberExport.text, /progress_note/);
    const closeAgain = await chair.post(`/admin/requests/${progressRequest.id}/done`, { _csrf: csrfOf(progressPage.text) });
    assert.equal(closeAgain.status, 303);
    assert.match((await chair.get('/admin/requests')).text, /Closed/);

    // A maintenance request can deliberately spawn one linked work order.
    const maintenanceSubmit = await member.post('/me/requests', {
      _csrf: csrfOf(memberStatus.text),
      kind: 'MAINTENANCE',
      body: 'The A Wing water pump is making an unusual noise.',
    });
    assert.equal(maintenanceSubmit.status, 303);
    const maintenanceRequest = one(app.c.db, "SELECT id FROM member_requests WHERE body = ?", 'The A Wing water pump is making an unusual noise.');
    assert.ok(maintenanceRequest);
    const linkedForm = await chair.get(`/admin/work-orders?request_id=${maintenanceRequest.id}`);
    assert.equal(linkedForm.status, 200);
    assert.match(linkedForm.text, new RegExp(`Create work order for member request #${maintenanceRequest.id}`));
    const linkedCreate = await chair.post('/admin/work-orders', {
      _csrf: csrfOf(linkedForm.text),
      member_request_id: String(maintenanceRequest.id),
      title: `Request #${maintenanceRequest.id} · Water pump inspection`,
      description: 'Inspect the A Wing water pump and identify the source of unusual noise.',
      asset_id: '',
      vendor_id: '',
      assignee_user_id: String(chairId),
      priority: 'HIGH',
      due_on: '',
      estimated_cost: '',
    });
    assert.equal(linkedCreate.status, 303);
    const linkedJob = one(app.c.db, 'SELECT id, status, member_request_id FROM work_orders WHERE member_request_id = ?', maintenanceRequest.id);
    assert.ok(linkedJob);
    assert.equal(linkedJob.status, 'OPEN');
    const requestDesk = await chair.get('/admin/requests');
    assert.match(requestDesk.text, /Create linked work order|1 job\(s\)/);
    assert.match(requestDesk.text, new RegExp(`${linkedJob.id}:OPEN`));
    const memberLinked = await member.get('/me/requests');
    assert.match(memberLinked.text, /1 linked · OPEN/);

    const blockedResolve = await chair.post(`/admin/requests/${maintenanceRequest.id}/done`, { _csrf: csrfOf(requestDesk.text) });
    assert.equal(blockedResolve.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM member_requests WHERE id = ?', maintenanceRequest.id).status, 'OPEN');
    assert.match((await chair.get('/admin/requests')).text, /Complete or cancel the linked maintenance work order/);

    const linkedWorkPage = await chair.get('/admin/work-orders');
    const startedLinked = await chair.post(`/admin/work-orders/${linkedJob.id}/status`, { _csrf: csrfOf(linkedWorkPage.text), status: 'IN_PROGRESS' });
    assert.equal(startedLinked.status, 303);
    const inProgressLinked = await chair.get('/admin/work-orders');
    const completedLinked = await chair.post(`/admin/work-orders/${linkedJob.id}/status`, {
      _csrf: csrfOf(inProgressLinked.text),
      status: 'COMPLETED',
      closure_note: 'Technician inspected the pump, tightened the mounting and confirmed normal operation.',
    });
    assert.equal(completedLinked.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM work_orders WHERE id = ?', linkedJob.id).status, 'COMPLETED');
    const resolvedAfterJob = await chair.get('/admin/requests');
    const requestResolved = await chair.post(`/admin/requests/${maintenanceRequest.id}/done`, { _csrf: csrfOf(resolvedAfterJob.text) });
    assert.equal(requestResolved.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM member_requests WHERE id = ?', maintenanceRequest.id).status, 'DONE');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'WORK_ORDER_CREATED' AND entity_id = ?", String(linkedJob.id)));
  });

  test('the committee manages vendors, building assets and repair work orders end to end', async () => {
    const vendorsPage = await chair.get('/admin/vendors');
    assert.equal(vendorsPage.status, 200);
    const vendorSave = await chair.post('/admin/vendors', {
      _csrf: csrfOf(vendorsPage.text), name: 'Sample Lift Services', category: 'Lift AMC',
      contact_person: 'Service Desk', phone: '9000000099', email: 'lift@example.invalid', notes: 'Demo vendor record',
    });
    assert.equal(vendorSave.status, 303);
    const vendor = one(app.c.db, 'SELECT id FROM vendors WHERE name = ?', 'Sample Lift Services');
    assert.ok(vendor);

    const assetsPage = await chair.get('/admin/assets');
    assert.equal(assetsPage.status, 200);
    const assetSave = await chair.post('/admin/assets', {
      _csrf: csrfOf(assetsPage.text), name: 'A Wing Lift 1', category: 'Lift', location: 'A Wing',
      installed_on: '2020-01-15', warranty_until: '2027-01-15', service_interval_months: '3',
      next_service_on: '2026-12-31', vendor_id: String(vendor.id), notes: 'Demo asset',
    });
    assert.equal(assetSave.status, 303);
    const asset = one(app.c.db, 'SELECT id, vendor_id FROM assets WHERE name = ?', 'A Wing Lift 1');
    assert.equal(asset.vendor_id, vendor.id);

    const jobsPage = await chair.get('/admin/work-orders');
    assert.equal(jobsPage.status, 200);
    assert.match(jobsPage.text, /work-order-playbook-title/);
    assert.match(jobsPage.text, /A good work order protects residents, the committee and the vendor/);
    assert.match(jobsPage.text, /Define scope before work/);
    assert.match(jobsPage.text, /Independent check and invoice match/);
    assert.match(jobsPage.text, /An estimate is not spending approval/);
    assert.match(jobsPage.text, /Never mark a job complete just because a vendor says it is done/);
    const jobSave = await chair.post('/admin/work-orders', {
      _csrf: csrfOf(jobsPage.text), title: 'Inspect lift vibration',
      description: 'Check unusual vibration during travel in A Wing.',
      asset_id: String(asset.id), vendor_id: String(vendor.id), assignee_user_id: String(one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id), priority: 'HIGH',
      due_on: '2026-12-29', estimated_cost: '4500',
    });
    assert.equal(jobSave.status, 303);
    const job = one(app.c.db, 'SELECT id, status, estimated_cost_paise FROM work_orders WHERE title = ?', 'Inspect lift vibration');
    assert.equal(job.status, 'OPEN');
    assert.equal(job.estimated_cost_paise, 450000);
    assert.equal(one(app.c.db, 'SELECT assignee_user_id FROM work_orders WHERE id = ?', job.id).assignee_user_id, one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id);

    const personalQueue = await chair.get('/admin/my-work');
    assert.equal(personalQueue.status, 200);
    assert.match(personalQueue.text, /Inspect lift vibration/);
    assert.equal((await member.get('/admin/my-work')).status, 403);

    const taskBoard = await chair.get('/admin/tasks');
    assert.equal(taskBoard.status, 200);
    assert.match(taskBoard.text, /Task command centre/);
    assert.match(taskBoard.text, /Inspect lift vibration/);
    const refreshed = await chair.get('/admin/work-orders');
    const started = await chair.post(`/admin/work-orders/${job.id}/status`, { _csrf: csrfOf(refreshed.text), status: 'IN_PROGRESS' });
    assert.equal(started.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM work_orders WHERE id = ?', job.id).status, 'IN_PROGRESS');
    const inProgress = await chair.get('/admin/work-orders');
    const noEvidence = await chair.post(`/admin/work-orders/${job.id}/status`, { _csrf: csrfOf(inProgress.text), status: 'COMPLETED' });
    assert.equal(noEvidence.status, 303);
    assert.match((await chair.get('/admin/work-orders')).text, /service report or completion evidence/i);
    const evidencePage = await chair.get('/admin/work-orders');
    const completed = await chair.post(`/admin/work-orders/${job.id}/status`, { _csrf: csrfOf(evidencePage.text), status: 'COMPLETED', closure_note: 'Technician inspected the motor mount and confirmed vibration is within normal limits.' });
    assert.equal(completed.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM work_orders WHERE id = ?', job.id).status, 'COMPLETED');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'WORK_ORDER_STATUS_CHANGED' AND entity_id = ?", String(job.id)));

    const servicePrefill = await chair.get(`/admin/asset-lifecycle?work_order_id=${job.id}`);
    assert.equal(servicePrefill.status, 200);
    assert.match(servicePrefill.text, new RegExp(`Record service history for work order #${job.id}`));
    assert.match(servicePrefill.text, /Repair \/ maintenance: Inspect lift vibration/);
    const serviceSave = await chair.post('/admin/asset-lifecycle/events', {
      _csrf: csrfOf(servicePrefill.text),
      asset_id: String(asset.id),
      service_on: '2026-12-22',
      service_type: 'Repair / maintenance: Inspect lift vibration',
      cost_rupees: '4250',
      downtime_hours: '1.5',
      next_service_on: '2027-03-22',
      work_order_id: String(job.id),
      evidence_reference: 'DEMO-SERVICE-REPORT-001',
      notes: 'Motor mount adjusted and vibration checked.',
    });
    assert.equal(serviceSave.status, 303);
    const serviceEvent = one(app.c.db, 'SELECT id,asset_id,work_order_id,cost_paise FROM asset_service_events WHERE work_order_id=?', job.id);
    assert.equal(serviceEvent.asset_id, asset.id);
    assert.equal(serviceEvent.cost_paise, 425000);
    const duplicateService = await chair.post('/admin/asset-lifecycle/events', {
      _csrf: csrfOf((await chair.get('/admin/asset-lifecycle')).text),
      asset_id: String(asset.id),
      service_on: '2026-12-22',
      service_type: 'Duplicate entry',
      cost_rupees: '4250',
      downtime_hours: '0',
      next_service_on: '',
      work_order_id: String(job.id),
      evidence_reference: 'DEMO-SERVICE-REPORT-001',
      notes: '',
    });
    assert.equal(duplicateService.status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM asset_service_events WHERE work_order_id=?', job.id).n, 1);
    const linkedJobHistory = await chair.get('/admin/work-orders');
    assert.match(linkedJobHistory.text, new RegExp(`Recorded · #${serviceEvent.id}`));
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='ASSET_SERVICE_EVENT_RECORDED' AND entity_id=?", String(serviceEvent.id)));
  });

  test('members cannot access committee vendor and maintenance registers', async () => {
    assert.equal((await member.get('/admin/vendors')).status, 403);
    assert.equal((await member.get('/admin/assets')).status, 403);
    assert.equal((await member.get('/admin/work-orders')).status, 403);
  });

  test('committee meeting minutes create accountable actions with deadlines', async () => {
    const meetings = await chair.get('/admin/meetings');
    assert.equal(meetings.status, 200);
    const savedMeeting = await chair.post('/admin/meetings', {
      _csrf: csrfOf(meetings.text), title: 'December committee meeting',
      meeting_type: 'COMMITTEE', meeting_on: '2026-12-20',
      notice_reference: 'NOTICE-AURA-2026-12', quorum_required: '5',
      minutes: 'Discussed lift AMC renewal and water tanker monitoring.',
    });
    assert.equal(savedMeeting.status, 303);
    const meeting = one(app.c.db, 'SELECT id, notice_reference, quorum_required FROM committee_meetings WHERE title = ?', 'December committee meeting');
    assert.ok(meeting);
    assert.equal(meeting.notice_reference, 'NOTICE-AURA-2026-12');
    assert.equal(meeting.quorum_required, 5);
    const meetingRegister = await chair.get('/admin/meetings');
    assert.match(meetingRegister.text, /NOTICE-AURA-2026-12/);
    assert.match(meetingRegister.text, /Entered threshold: 5/);

    const actions = await chair.get('/admin/actions');
    assert.equal(actions.status, 200);
    const savedAction = await chair.post('/admin/actions', {
      _csrf: csrfOf(actions.text), title: 'Collect lift AMC quotations',
      details: 'Obtain at least three comparable quotations and present them to the committee.',
      assigned_to: '', assignee_user_id: String(one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id), due_on: '2026-12-30', meeting_id: String(meeting.id),
    });
    assert.equal(savedAction.status, 303);
    const action = one(app.c.db, 'SELECT id, meeting_id, status, assigned_to, assignee_user_id FROM committee_actions WHERE title = ?', 'Collect lift AMC quotations');
    assert.equal(action.meeting_id, meeting.id);
    assert.equal(action.status, 'OPEN');
    assert.equal(action.assignee_user_id, one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id);
    assert.equal(action.assigned_to, 'Test Chairman');

    const ownerDatePage = await chair.get('/admin/actions');
    const changed = await chair.post(`/admin/actions/${action.id}/accountability`, {
      _csrf: csrfOf(ownerDatePage.text), assignee_user_id: String(action.assignee_user_id),
      assigned_to: '', due_on: '2027-01-05', reason: 'Committee agreed to allow time for comparable quotations and vendor site visits.',
    });
    assert.equal(changed.status, 303);
    const updatedAction = one(app.c.db, 'SELECT due_on,assignee_user_id FROM committee_actions WHERE id=?', action.id);
    assert.equal(updatedAction.due_on, '2027-01-05');
    assert.equal(updatedAction.assignee_user_id, action.assignee_user_id);
    assert.ok(one(app.c.db, 'SELECT id FROM committee_action_changes WHERE action_id=? AND reason LIKE ?', action.id, 'Committee agreed%'));
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='COMMITTEE_ACTION_ACCOUNTABILITY_CHANGED' AND entity_id=?", String(action.id)));

    const actionPage = await chair.get('/admin/actions');
    const noEvidence = await chair.post(`/admin/actions/${action.id}/status`, { _csrf: csrfOf(actionPage.text), status: 'DONE' });
    assert.equal(noEvidence.status, 303);
    assert.match((await chair.get('/admin/actions')).text, /completion outcome and an evidence reference/i);
    const noEvidenceRef = await chair.post(`/admin/actions/${action.id}/status`, {
      _csrf: csrfOf((await chair.get('/admin/actions')).text), status: 'DONE',
      closure_note: 'The quotations were collected and compared.',
    });
    assert.equal(noEvidenceRef.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM committee_actions WHERE id = ?', action.id).status, 'OPEN');
    const evidencePage = await chair.get('/admin/actions');
    const completed = await chair.post(`/admin/actions/${action.id}/status`, {
      _csrf: csrfOf(evidencePage.text), status: 'DONE',
      closure_note: 'Three vendor quotations received and submitted to the committee for comparison.',
      closure_evidence_reference: 'DOC-VAULT-QUOTES-001',
    });
    assert.equal(completed.status, 303);
    let saved = one(app.c.db, 'SELECT status, completed_by, closure_review_status, closure_evidence_reference FROM committee_actions WHERE id = ?', action.id);
    assert.equal(saved.status, 'DONE');
    assert.equal(saved.completed_by, one(app.c.db, "SELECT id FROM users WHERE email = 'chair@example.invalid'").id);
    assert.equal(saved.closure_review_status, 'PENDING');
    assert.equal(saved.closure_evidence_reference, 'DOC-VAULT-QUOTES-001');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'COMMITTEE_ACTION_STATUS_CHANGED' AND entity_id = ?", String(action.id)));
    const centralTasks = await chair.get('/admin/tasks');
    assert.match(centralTasks.text, /Independent closure review queue/);
    assert.match(centralTasks.text, /Collect lift AMC quotations/);
    const committeePack = await chair.get('/admin/committee-briefing');
    assert.match(committeePack.text, /Closure reviews/);
    assert.match(committeePack.text, /Collect lift AMC quotations/);
    assert.ok(one(app.c.db, "SELECT id FROM committee_action_events WHERE action_id = ? AND event_type = 'CLOSURE_SUBMITTED' AND evidence_reference = 'DOC-VAULT-QUOTES-001'", action.id));
    const makerPage = await chair.get('/admin/actions');
    assert.match(makerPage.text, /Awaiting independent review/);
    const selfReview = await chair.post(`/admin/actions/${action.id}/review`, {
      _csrf: csrfOf(makerPage.text), decision: 'VERIFIED', review_note: 'Self review should not be permitted.',
    });
    assert.equal(selfReview.status, 303);
    assert.equal(one(app.c.db, 'SELECT closure_review_status FROM committee_actions WHERE id = ?', action.id).closure_review_status, 'PENDING');

    const secretaryId = run(app.c.db, "INSERT INTO users(name,email,role,active,created_at) VALUES('Test Secretary','secretary@example.invalid','SECRETARY',1,?)", new Date().toISOString()).lastId;
    assert.equal(await signIn(secretary, 'secretary@example.invalid'), '/admin');
    const secretaryPage = await secretary.get('/admin/actions');
    assert.match(secretaryPage.text, /Record independent review/);
    const returned = await secretary.post(`/admin/actions/${action.id}/review`, {
      _csrf: csrfOf(secretaryPage.text), decision: 'RETURNED', review_note: 'The comparison sheet is missing the validity dates; please attach the complete version.',
    });
    assert.equal(returned.status, 303);
    saved = one(app.c.db, 'SELECT status, closure_review_status, closure_verified_by FROM committee_actions WHERE id = ?', action.id);
    assert.equal(saved.status, 'IN_PROGRESS');
    assert.equal(saved.closure_review_status, 'RETURNED');
    assert.equal(saved.closure_verified_by, secretaryId);

    const ownerUpdatePage = await chair.get('/admin/actions');
    const resubmitted = await chair.post(`/admin/actions/${action.id}/status`, {
      _csrf: csrfOf(ownerUpdatePage.text), status: 'DONE',
      closure_note: 'Complete quotation comparison sheet with validity dates attached and presented.',
      closure_evidence_reference: 'DOC-VAULT-QUOTES-002',
    });
    assert.equal(resubmitted.status, 303);
    const secretaryReviewPage = await secretary.get('/admin/actions');
    const verified = await secretary.post(`/admin/actions/${action.id}/review`, {
      _csrf: csrfOf(secretaryReviewPage.text), decision: 'VERIFIED', review_note: 'Checked all three comparable quotations and their validity dates against the committee pack.',
    });
    assert.equal(verified.status, 303);
    saved = one(app.c.db, 'SELECT status, closure_review_status, closure_verified_by, closure_verified_at FROM committee_actions WHERE id = ?', action.id);
    assert.equal(saved.status, 'DONE');
    assert.equal(saved.closure_review_status, 'VERIFIED');
    assert.equal(saved.closure_verified_by, secretaryId);
    assert.ok(saved.closure_verified_at);
    const finalPage = await secretary.get('/admin/actions');
    assert.match(finalPage.text, /Independently verified/);
    assert.match(finalPage.text, /History · 6 event\(s\)/);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'COMMITTEE_ACTION_CLOSURE_VERIFIED' AND entity_id = ?", String(action.id)));
    run(app.c.db, 'UPDATE users SET active = 0 WHERE id = ?', secretaryId);

  });

  test('members cannot access committee meeting minutes or action tracking', async () => {
    assert.equal((await member.get('/admin/meetings')).status, 403);
    assert.equal((await member.get('/admin/actions')).status, 403);
  });

  test('a form posted from another website is refused', async () => {
    const res = await anon.post('/login', { identifier: 'chair@example.invalid' }, { headers: { origin: 'https://evil.example' } });
    assert.equal(res.status, 403);
  });

  test('a signed-out form post is redirected before its body is read', async () => {
    const res = await anon.post('/me/requests', { kind: 'CORRECTION', body: 'Hello there, this is a request.' });
    assert.equal(res.status, 303);
    assert.equal(res.location, '/login');
  });

  test('wrong methods and unknown addresses get clear answers', async () => {
    assert.equal((await anon.get('/logout')).status, 405);
    assert.equal((await anon.get('/no-such-page')).status, 404);
  });

  test('billing refuses to run while a flat has no carpet area, and bills nothing', async () => {
    const page = await chair.get('/admin/billing');
    const res = await chair.post('/admin/billing/run', { _csrf: csrfOf(page.text), period: '2026-12', run_on: istDate() });
    assert.equal(res.status, 303);
    assert.equal(res.location, '/admin/billing');
    assert.match((await chair.get('/admin/billing')).text, /has no carpet area/);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM bills').n, 0);
  });

  test('with carpet areas entered, billing charges the demo rates to the rupee', async () => {
    run(app.c.db, 'UPDATE flats SET carpet_sqft = 500 WHERE carpet_sqft = 0');
    run(app.c.db, "UPDATE flats SET carpet_sqft = 512 WHERE wing = 'A' AND number = '304'");
    const page = await chair.get('/admin/billing');
    const res = await chair.post('/admin/billing/run', { _csrf: csrfOf(page.text), period: '2026-12', run_on: istDate() });
    assert.equal(res.status, 303);
    assert.equal(one(app.c.db, "SELECT COUNT(*) AS n FROM bills WHERE period = '2026-12'").n, 150);
    const bill = one(
      app.c.db,
      "SELECT b.id, b.total_paise AS total FROM bills b JOIN flats f ON f.id = b.flat_id WHERE f.wing = 'A' AND f.number = '304' AND b.period = '2026-12'",
    );
    // 512 sq ft at 250 paise per sq ft, plus the 300 rupee sinking fund.
    assert.equal(bill.total, 158000);
    billId = bill.id;
  });

  test('the member sees the amount due on their statement', async () => {
    const page = await member.get('/me/statement');
    assert.equal(page.status, 200);
    assert.match(page.text, /1,580\.00/);
  });

  test('the chairman records a payment and gets a numbered receipt that clears the bill', async () => {
    const page = await chair.get('/admin/payments');
    const res = await chair.post('/admin/payments', {
      _csrf: csrfOf(page.text),
      flat_id: String(flatId('A', '304')),
      amount: '1580',
      mode: 'UPI',
      received_on: istDate(),
      purpose: 'MAINTENANCE',
      reference: 'UPI-TEST-0001',
      notes: '',
    });
    assert.equal(res.status, 303);
    const match = /^\/admin\/payments\/(\d+)\/receipt$/.exec(res.location);
    assert.ok(match, `redirected to the receipt, got ${res.location}`);
    paymentId = Number(match[1]);
    receiptNo = /RCP\/2026-27\/\d+/.exec((await chair.get(res.location)).text)?.[0];
    assert.ok(receiptNo, 'the receipt shows its number');
    assert.equal(one(app.c.db, 'SELECT status FROM bills WHERE id = ?', billId).status, 'PAID');
  });

  test('the member sees the payment on their statement', async () => {
    const page = await member.get('/me/statement');
    assert.ok(page.text.includes(receiptNo), 'the statement lists the receipt number');
  });

  test('a printed receipt is checked with its token, and shows no member details', async () => {
    const token = receiptToken(app.c.keys, receiptNo);
    const ok = await anon.get(`/verify/receipt/${encodeURIComponent(receiptNo)}?t=${token}`);
    assert.equal(ok.status, 200);
    assert.match(ok.text, /Receipt verified/);
    assert.doesNotMatch(ok.text, /A-304|Demo Member/);

    const wrong = await anon.get(`/verify/receipt/${encodeURIComponent(receiptNo)}?t=0000000000000000`);
    assert.match(wrong.text, /Receipt not verified/);
  });

  test('a reversal needs a second officer: the officer who asked cannot approve it', async () => {
    const page = await chair.get('/admin/payments');
    const asked = await chair.post(`/admin/payments/${paymentId}/reverse-request`, {
      _csrf: csrfOf(page.text),
      reason: 'Cheque bounced at the bank on clearance',
    });
    assert.equal(asked.status, 303);
    assert.equal(asked.location, '/admin/approvals');
    approvalId = one(app.c.db, "SELECT id FROM approvals WHERE kind = 'PAYMENT_REVERSAL' AND ref_id = ? AND status = 'PENDING'", paymentId).id;

    const approvals = await chair.get('/admin/approvals');
    const self = await chair.post(`/admin/approvals/${approvalId}/decide`, {
      _csrf: csrfOf(approvals.text),
      decision: 'APPROVED',
      note: 'approving my own request',
    });
    assert.equal(self.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM approvals WHERE id = ?', approvalId).status, 'PENDING');
    assert.equal(one(app.c.db, 'SELECT status FROM payments WHERE id = ?', paymentId).status, 'CLEARED');
  });

  test('a treasurer approves the reversal, and the payment is marked bounced', async () => {
    assert.equal(await signIn(treasurer, 'treasurer@example.invalid'), '/admin');
    const approvals = await treasurer.get('/admin/approvals');
    const res = await treasurer.post(`/admin/approvals/${approvalId}/decide`, {
      _csrf: csrfOf(approvals.text),
      decision: 'APPROVED',
      note: 'Confirmed against the bank statement',
    });
    assert.equal(res.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM approvals WHERE id = ?', approvalId).status, 'APPROVED');
    assert.equal(one(app.c.db, 'SELECT status FROM payments WHERE id = ?', paymentId).status, 'BOUNCED');
    assert.notEqual(one(app.c.db, 'SELECT status FROM bills WHERE id = ?', billId).status, 'PAID');
  });

  test('a backup is made, and the check on it passes', async () => {
    const page = await chair.get('/admin/backup');
    const res = await chair.post('/admin/backup/run', { _csrf: csrfOf(page.text) });
    assert.equal(res.status, 303);
    assert.equal(res.location, '/admin/backup');

    const files = readdirSync(app.c.config.backupDir).filter((name) => name.endsWith('.hsmsbak'));
    assert.equal(files.length, 1);
    const check = await chair.post('/admin/backup/check', { _csrf: csrfOf((await chair.get('/admin/backup')).text), name: files[0] });
    assert.equal(check.status, 303);
    assert.match((await chair.get('/admin/backup')).text, /passed the check/);
  });

  test('a backup downloads whole, as an attachment', async () => {
    const name = readdirSync(app.c.config.backupDir).find((file) => file.endsWith('.hsmsbak'));
    const res = await chair.get(`/admin/backup/file/${name}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /attachment/);
    assert.equal(res.raw.length, Number(res.headers.get('content-length')));
  });

  test('the audit chain is intact and every office page loads for the chairman', async () => {
    assert.equal(verifyAuditChain(app.c.db).ok, true);
    const pages = [
      '/admin', '/admin/flats', '/admin/users', '/admin/billing', '/admin/payments', '/admin/deposits',
      '/admin/approvals', '/admin/documents', '/admin/compliance', '/admin/notices', '/admin/vouchers',
      '/admin/vendors', '/admin/assets', '/admin/work-orders', '/admin/meetings', '/admin/actions',
      '/admin/finance', '/admin/member-ledger', '/admin/exports', '/admin/backup', '/admin/audit', '/admin/intelligence', '/admin/bank-reconciliation',
    ];
    for (const path of pages) {
      assert.equal((await chair.get(path)).status, 200, path);
    }
  });

  test('committee adds custom compliance obligations with validation and an audit event', async () => {
    const page = await chair.get('/admin/compliance');
    assert.equal(page.status, 200);
    assert.match(page.text, /Add a society-specific obligation/);
    const fy = fyOf(istDate(), app.c.rules.fy_start_month ?? 4);
    const saved = await chair.post('/admin/compliance/custom', {
      _csrf: csrfOf(page.text), title: 'Annual fire equipment inspection', category: 'Fire safety',
      fy, due_on: '2027-01-15', source: 'Sample committee action; verify with fire consultant',
    });
    assert.equal(saved.status, 303);
    const obligation = one(app.c.db, "SELECT * FROM compliance_items WHERE title = ?", 'Annual fire equipment inspection');
    assert.ok(obligation);
    assert.equal(obligation.fy, fy);
    assert.equal(obligation.status, 'OPEN');
    assert.equal(obligation.source, 'Sample committee action; verify with fire consultant');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'COMPLIANCE_OBLIGATION_CREATED' AND entity_id = ?", String(obligation.id)));
    const invalid = await chair.post('/admin/compliance/custom', {
      _csrf: csrfOf((await chair.get('/admin/compliance')).text), title: 'Invalid year item', category: 'Governance',
      fy: '2026-28', due_on: '2027-01-20', source: 'Test',
    });
    assert.equal(invalid.status, 303);
    assert.match((await chair.get('/admin/compliance')).text, /financial year in YYYY-YY format/i);
    assert.equal((await member.post('/admin/compliance/custom', { title: 'Member task', category: 'Other', fy, due_on: '2027-01-01' })).status, 403);
  });
  test('finance dashboard uses vouchers and saves category budgets with an audit event', async () => {
    const page = await chair.get('/admin/finance');
    assert.equal(page.status, 200);
    assert.match(page.text, /Budget versus actual/);
    const fy = fyOf(istDate(), app.c.rules.fy_start_month ?? 4);
    const saved = await chair.post('/admin/finance/budget', {
      _csrf: csrfOf(page.text), financial_year: fy, category: 'WATER', budget: '120000', note: 'AGM approved',
    });
    assert.equal(saved.status, 303);
    assert.equal(one(app.c.db, 'SELECT budget_paise FROM expense_budgets WHERE financial_year = ? AND category = ?', fy, 'WATER').budget_paise, 12000000);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'EXPENSE_BUDGET_UPDATED'"));
    const custom = await chair.post('/admin/finance/budget', {
      _csrf: csrfOf(page.text), financial_year: fy, category: '', new_category: 'Fire safety inspection',
      budget: '25000', note: 'Committee approved',
    });
    assert.equal(custom.status, 303);
    assert.equal(one(app.c.db, "SELECT label FROM expense_categories WHERE code = 'FIRE_SAFETY_INSPECTION'").label, 'Fire safety inspection');
    assert.equal(one(app.c.db, 'SELECT budget_paise FROM expense_budgets WHERE financial_year = ? AND category = ?', fy, 'FIRE_SAFETY_INSPECTION').budget_paise, 2500000);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'EXPENSE_CATEGORY_CREATED' AND entity_id = 'FIRE_SAFETY_INSPECTION'"));
    assert.equal((await member.get('/admin/finance')).status, 403);
  });

  test('vendor vouchers require independent approval and stay out of approved spend until decided', async () => {
    assert.equal(await signIn(chair, 'chair@example.invalid'), '/admin');
    const jobsPage = await chair.get('/admin/work-orders');
    const jobCreate = await chair.post('/admin/work-orders', {
      _csrf: csrfOf(jobsPage.text),
      title: 'Repair society water pump',
      description: 'Replace the worn pump coupling and test operation.',
      asset_id: '',
      vendor_id: '',
      assignee_user_id: '',
      priority: 'HIGH',
      due_on: '',
      estimated_cost: '5000',
    });
    assert.equal(jobCreate.status, 303);
    const job = one(app.c.db, "SELECT id FROM work_orders WHERE title='Repair society water pump'");

    const registeredVendorId = run(app.c.db, "INSERT INTO vendors(name,category,created_at) VALUES(?,?,?)", 'Demo Security Services', 'Security', new Date().toISOString()).lastId;
    const chairId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid'").id;
    const treasurerId = one(app.c.db, "SELECT id FROM users WHERE email='treasurer@example.invalid'").id;
    const requestId = run(app.c.db, "INSERT INTO procurement_requests(request_no,title,scope,budget_paise,created_by,created_at) VALUES(?,?,?,?,?,?)",
      'REQ-VOUCHER-INVOICE-01','Pump repair invoice','Verified pump repair service scope',300000,chairId,new Date().toISOString()).lastId;
    const quoteId = run(app.c.db, "INSERT INTO procurement_quotes(request_id,vendor_id,quote_ref,amount_paise,submitted_by,created_at) VALUES(?,?,?,?,?,?)",
      requestId,registeredVendorId,'QUOTE-VOUCHER-INVOICE-01',236000,chairId,new Date().toISOString()).lastId;
    const poId = run(app.c.db, "INSERT INTO purchase_orders(po_no,request_id,quote_id,vendor_id,approved_amount_paise,issued_by,issued_at) VALUES(?,?,?,?,?,?,?)",
      'PO-VOUCHER-INVOICE-01',requestId,quoteId,registeredVendorId,236000,chairId,new Date().toISOString()).lastId;
    const verifiedInvoiceId = run(app.c.db, "INSERT INTO vendor_invoices(purchase_order_id,vendor_id,invoice_ref,invoice_date,base_paise,tax_paise,total_paise,evidence_reference,status,created_by,created_at,reviewed_by,reviewed_at,review_note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      poId,registeredVendorId,'INV-2026-001',istDate(),200000,36000,236000,'DOC-VERIFIED-INV-001','VERIFIED',chairId,new Date().toISOString(),treasurerId,new Date().toISOString(),'Checked against PO and accepted work.').lastId;
    const page = await chair.get(`/admin/vouchers?work_order_id=${job.id}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /second-officer approval/i);
    assert.match(page.text, new RegExp(`Creating a voucher linked to work order #${job.id}`));
    const submitted = await chair.post('/admin/vouchers', {
      _csrf: csrfOf(page.text),
      vendor_invoice_id: String(verifiedInvoiceId),
      vendor_id: '',
      vendor_name: '',
      payee_type: 'OTHER',
      tds_section: '',
      gross: '1234.56',
      expense_category: 'SECURITY',
      new_expense_category: '',
      work_order_id: String(job.id),
      description: 'Monthly security service invoice',
      invoice_no: 'THIS-MUST-BE-OVERRIDDEN',
      paid_on: istDate(),
      mode: 'NEFT',
    });
    assert.equal(submitted.status, 303);
    const voucher = one(app.c.db, "SELECT * FROM vouchers WHERE vendor_name = 'Demo Security Services' ORDER BY id DESC LIMIT 1");
    assert.ok(voucher);
    assert.equal(voucher.status, 'PENDING_APPROVAL');
    assert.equal(voucher.vendor_id, registeredVendorId);
    assert.equal(voucher.invoice_no, 'INV-2026-001');
    const invoiceAllocation = one(app.c.db,'SELECT * FROM vendor_invoice_voucher_links WHERE vendor_invoice_id=? AND voucher_id=?',verifiedInvoiceId,voucher.id);
    assert.equal(invoiceAllocation.allocated_paise,123456);
    const overAllocationPage = await chair.get('/admin/vouchers');
    const overAllocation = await chair.post('/admin/vouchers', {
      _csrf: csrfOf(overAllocationPage.text), vendor_invoice_id: String(verifiedInvoiceId),
      vendor_id: '', vendor_name: '', payee_type: 'OTHER', tds_section: '',
      gross: '1125.45', expense_category: 'SECURITY', new_expense_category: '',
      work_order_id: '', description: 'Attempt to exceed verified invoice balance',
      invoice_no: '', paid_on: istDate(), mode: 'NEFT',
    });
    assert.equal(overAllocation.status,303);
    assert.equal(one(app.c.db,'SELECT COUNT(*) n FROM vendor_invoice_voucher_links WHERE vendor_invoice_id=?',verifiedInvoiceId).n,1);
    assert.equal(one(app.c.db,"SELECT COUNT(*) n FROM vouchers WHERE invoice_no='INV-2026-001'").n,1);
    const voucherLink = one(app.c.db, 'SELECT work_order_id FROM voucher_work_order_links WHERE voucher_id=?', voucher.id);
    assert.equal(voucherLink.work_order_id, job.id);
    const linkedJobPage = await chair.get('/admin/work-orders');
    assert.match(linkedJobPage.text, new RegExp(`1 voucher\\(s\\)`));
    assert.match(linkedJobPage.text, new RegExp(voucher.voucher_no));
    const approval = one(app.c.db, "SELECT * FROM approvals WHERE kind = 'VOUCHER_PAYMENT' AND ref_id = ?", voucher.id);
    assert.ok(approval);
    assert.equal(approval.status, 'PENDING');
    assert.equal(approval.maker_id, voucher.created_by);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'VOUCHER_SUBMITTED_FOR_APPROVAL' AND entity_id = ?", String(voucher.id)));

    const before = one(app.c.db, "SELECT COALESCE(SUM(gross_paise),0) AS total FROM vouchers WHERE status = 'APPROVED'").total;
    assert.equal(one(app.c.db, "SELECT status FROM vouchers WHERE id = ?", voucher.id).status, 'PENDING_APPROVAL');
    const queue = await chair.get('/admin/approvals');
    assert.match(queue.text, /Demo Security Services/);
    const selfDecision = await chair.post(`/admin/approvals/${approval.id}/decide`, {
      _csrf: csrfOf(queue.text), decision: 'APPROVED', note: 'Self approval attempt',
    });
    assert.equal(selfDecision.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM approvals WHERE id = ?', approval.id).status, 'PENDING');
    assert.equal(one(app.c.db, 'SELECT status FROM vouchers WHERE id = ?', voucher.id).status, 'PENDING_APPROVAL');
    assert.equal(one(app.c.db, "SELECT COALESCE(SUM(gross_paise),0) AS total FROM vouchers WHERE status = 'APPROVED'").total, before);

    assert.equal(await signIn(treasurer, 'treasurer@example.invalid'), '/admin');
    const review = await treasurer.get('/admin/approvals');
    assert.match(review.text, /Demo Security Services/);
    const approved = await treasurer.post(`/admin/approvals/${approval.id}/decide`, {
      _csrf: csrfOf(review.text), decision: 'APPROVED', note: 'Invoice and amount reviewed',
    });
    assert.equal(approved.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM approvals WHERE id = ?', approval.id).status, 'APPROVED');
    const finalVoucher = one(app.c.db, 'SELECT status FROM vouchers WHERE id = ?', voucher.id);
    assert.equal(finalVoucher.status, 'APPROVED');
    assert.equal(one(app.c.db, 'SELECT checker_id FROM approvals WHERE id = ?', approval.id).checker_id, one(app.c.db, "SELECT id FROM users WHERE email = 'treasurer@example.invalid'").id);
    assert.equal(one(app.c.db, "SELECT COALESCE(SUM(gross_paise),0) AS total FROM vouchers WHERE status = 'APPROVED'").total, before + voucher.gross_paise);
    const rejectedDraft = await chair.post('/admin/vouchers', {
      _csrf: csrfOf((await chair.get('/admin/vouchers')).text),
      vendor_name: 'Demo Unapproved Contractor',
      payee_type: 'OTHER',
      tds_section: '',
      gross: '250.00',
      expense_category: 'REPAIRS',
      description: 'Unapproved repair work',
      invoice_no: 'REP-2026-002',
      paid_on: istDate(),
      mode: 'NEFT',
    });
    assert.equal(rejectedDraft.status, 303);
    const rejectedVoucher = one(app.c.db, "SELECT * FROM vouchers WHERE vendor_name = 'Demo Unapproved Contractor'");
    const rejectedApproval = one(app.c.db, "SELECT * FROM approvals WHERE kind = 'VOUCHER_PAYMENT' AND ref_id = ?", rejectedVoucher.id);
    const rejectQueue = await treasurer.get('/admin/approvals');
    const rejected = await treasurer.post(`/admin/approvals/${rejectedApproval.id}/decide`, {
      _csrf: csrfOf(rejectQueue.text), decision: 'REJECTED', note: 'Invoice details were not sufficient',
    });
    assert.equal(rejected.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM approvals WHERE id = ?', rejectedApproval.id).status, 'REJECTED');
    assert.equal(one(app.c.db, 'SELECT status FROM vouchers WHERE id = ?', rejectedVoucher.id).status, 'REJECTED');
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('bank statement imports are fingerprinted and reconcile exact one-to-one receipt and voucher amounts', async () => {
    assert.equal(await signIn(chair, 'chair@example.invalid'), '/admin');
    const paymentPage = await chair.get('/admin/payments');
    const paymentSaved = await chair.post('/admin/payments', {
      _csrf: csrfOf(paymentPage.text), flat_id: String(flatId('B', '101')), amount: '2000',
      mode: 'NEFT', received_on: istDate(), purpose: 'MAINTENANCE', reference: 'BANK-RECON-RECEIPT-01', notes: '',
    });
    assert.equal(paymentSaved.status, 303);
    const payment = one(app.c.db, "SELECT * FROM payments WHERE reference = 'BANK-RECON-RECEIPT-01'");
    assert.ok(payment);
    assert.equal(payment.status, 'CLEARED');

    const voucher = one(app.c.db, "SELECT * FROM vouchers WHERE vendor_name = 'Demo Security Services' AND status = 'APPROVED'");
    assert.ok(voucher);
    const debit = (voucher.net_paise / 100).toFixed(2);
    const csv = [
      'date,description,reference,debit,credit',
      `${istDate()},Member UPI collection,BANK-RECON-CREDIT-01,,2000.00`,
      `${istDate()},Security services payment,BANK-RECON-DEBIT-01,${debit},`,
      `${istDate()},Unidentified bank credit,BANK-RECON-UNKNOWN-01,,999.99`,
    ].join('\n');
    const page = await chair.get('/admin/bank-reconciliation');
    assert.equal(page.status, 200);

    // A quote must terminate a field; stray text after it is malformed and must not be imported.
    const malformedUpload = new FormData();
    malformedUpload.append('_csrf', csrfOf(page.text));
    malformedUpload.append('account_label', 'Demo society current account');
    malformedUpload.append('csv', new Blob([
      'date,description,reference,debit,credit\\n' +
      istDate() + ',"Member UPI collection"x,BANK-RECON-BAD-QUOTE,,2000.00',
    ], { type: 'text/csv' }), 'malformed-bank-statement.csv');
    assert.equal((await chair.upload('/admin/bank-reconciliation/import', malformedUpload)).status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM bank_statement_batches').n, 0);

    const invalidUtf8Upload = new FormData();
    invalidUtf8Upload.append('_csrf', csrfOf(page.text));
    invalidUtf8Upload.append('account_label', 'Demo society current account');
    invalidUtf8Upload.append('csv', new Blob([Buffer.from([
      ...Buffer.from('date,description,reference,debit,credit\\n' + istDate() + ',Member UPI collection,BANK-RECON-INVALID-UTF8,,2000.00'),
      0xff,
    ])], { type: 'text/csv' }), 'invalid-utf8-bank-statement.csv');
    assert.equal((await chair.upload('/admin/bank-reconciliation/import', invalidUtf8Upload)).status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM bank_statement_batches').n, 0);

    const oversizedUpload = new FormData();
    oversizedUpload.append('_csrf', csrfOf(page.text));
    oversizedUpload.append('account_label', 'Demo society current account');
    oversizedUpload.append('csv', new Blob([Buffer.alloc(2 * 1024 * 1024 + 1)], { type: 'text/csv' }), 'oversized-bank-statement.csv');
    assert.equal((await chair.upload('/admin/bank-reconciliation/import', oversizedUpload)).status, 413);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM bank_statement_batches').n, 0);

    const unsupportedTypeUpload = new FormData();
    unsupportedTypeUpload.append('_csrf', csrfOf(page.text));
    unsupportedTypeUpload.append('account_label', 'Demo society current account');
    unsupportedTypeUpload.append('csv', new Blob([csv], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'excel-export.csv');
    assert.equal((await chair.upload('/admin/bank-reconciliation/import', unsupportedTypeUpload)).status, 415);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM bank_statement_batches').n, 0);

    const upload = new FormData();
    upload.append('_csrf', csrfOf(page.text));
    upload.append('account_label', 'Demo society current account');
    upload.append('csv', new Blob([csv], { type: 'text/csv' }), 'bank-statement.csv');
    const imported = await chair.upload('/admin/bank-reconciliation/import', upload);
    assert.equal(imported.status, 303);
    const batch = one(app.c.db, 'SELECT * FROM bank_statement_batches WHERE filename = ?', 'bank-statement.csv');
    assert.ok(batch);
    assert.equal(batch.row_count, 3);
    assert.equal(batch.inserted_count, 3);

    const creditLine = one(app.c.db, "SELECT * FROM bank_statement_lines WHERE reference = 'BANK-RECON-CREDIT-01'");
    const debitLine = one(app.c.db, "SELECT * FROM bank_statement_lines WHERE reference = 'BANK-RECON-DEBIT-01'");
    const unknownLine = one(app.c.db, "SELECT * FROM bank_statement_lines WHERE reference = 'BANK-RECON-UNKNOWN-01'");
    assert.ok(creditLine && debitLine && unknownLine);

    const wrong = await chair.post(`/admin/bank-reconciliation/${unknownLine.id}/match`, {
      _csrf: csrfOf((await chair.get('/admin/bank-reconciliation')).text), match_type: 'PAYMENT', match_id: String(payment.id),
    });
    assert.equal(wrong.status, 303);
    assert.equal(one(app.c.db, 'SELECT match_type FROM bank_statement_lines WHERE id = ?', unknownLine.id).match_type, null);

    const matchedCredit = await chair.post(`/admin/bank-reconciliation/${creditLine.id}/match`, {
      _csrf: csrfOf((await chair.get('/admin/bank-reconciliation')).text), match_type: 'PAYMENT', match_id: String(payment.id),
    });
    assert.equal(matchedCredit.status, 303);
    assert.equal(one(app.c.db, 'SELECT match_type, match_id FROM bank_statement_lines WHERE id = ?', creditLine.id).match_type, 'PAYMENT');

    const matchedDebit = await chair.post(`/admin/bank-reconciliation/${debitLine.id}/match`, {
      _csrf: csrfOf((await chair.get('/admin/bank-reconciliation')).text), match_type: 'VOUCHER', match_id: String(voucher.id),
    });
    assert.equal(matchedDebit.status, 303);
    assert.equal(one(app.c.db, 'SELECT match_type, match_id FROM bank_statement_lines WHERE id = ?', debitLine.id).match_type, 'VOUCHER');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'BANK_STATEMENT_IMPORTED' AND entity_id = ?", String(batch.id)));
    assert.equal(one(app.c.db, "SELECT COUNT(*) AS n FROM bank_statement_lines WHERE match_type IS NOT NULL").n >= 2, true);

    const duplicateUpload = new FormData();
    duplicateUpload.append('_csrf', csrfOf((await chair.get('/admin/bank-reconciliation')).text));
    duplicateUpload.append('account_label', 'Demo society current account');
    duplicateUpload.append('csv', new Blob([csv], { type: 'text/csv' }), 'bank-statement.csv');
    assert.equal((await chair.upload('/admin/bank-reconciliation/import', duplicateUpload)).status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM bank_statement_batches').n, 1);

    // Complete the pilot-critical chain: statement import -> exact receipt/voucher matches
    // -> independently reviewed statement-period control -> member statement evidence.
    const periodPage = await chair.get('/admin/bank-reconciliation');
    const openingBalance = ((voucher.net_paise + 5000000) / 100).toFixed(2);
    const periodCreated = await chair.post('/admin/bank-reconciliation/periods', {
      _csrf: csrfOf(periodPage.text), account_label: 'Demo society current account',
      from_on: istDate(), to_on: istDate(), opening_balance: openingBalance,
      closing_balance: '52999.99', evidence_reference: 'BANK-PERIOD-DEMO-01',
      note: 'Synthetic bank statement opening and closing balance control.',
    });
    assert.equal(periodCreated.status, 303);
    const period = one(app.c.db, 'SELECT * FROM bank_statement_periods WHERE evidence_reference = ?', 'BANK-PERIOD-DEMO-01');
    assert.ok(period);
    const treasurerPeriodPage = await treasurer.get('/admin/bank-reconciliation');
    const periodReview = await treasurer.post('/admin/bank-reconciliation/periods/' + period.id + '/review', {
      _csrf: csrfOf(treasurerPeriodPage.text), review_note: 'Compared statement totals and exact calculated closing balance.',
    });
    assert.equal(periodReview.status, 303);
    const reviewedPeriod = one(app.c.db, 'SELECT * FROM bank_statement_periods WHERE id = ?', period.id);
    assert.notEqual(reviewedPeriod.created_by, reviewedPeriod.reviewed_by);
    assert.equal(reviewedPeriod.reviewed_by, one(app.c.db, "SELECT id FROM users WHERE email = 'treasurer@example.invalid'").id);

    const memberStatement = await chair.get('/admin/member-ledger/flat/' + flatId('B', '101'));
    assert.equal(memberStatement.status, 200);
    assert.match(memberStatement.text, /BANK-RECON-CREDIT-01/);
    assert.match(memberStatement.text, /matched/);
    assert.match(memberStatement.text, /bank-statement\.csv/);
    assert.match(memberStatement.text, /SHA-256/);
    assert.match(memberStatement.text, /matched by/);
    const bankCsv = await chair.get('/admin/member-ledger/flat/' + flatId('B', '101') + '/export');
    assert.equal(bankCsv.status, 200);
    assert.match(bankCsv.text, /bank-statement\.csv/);
    assert.match(bankCsv.text, /SHA-256/);
    assert.match(bankCsv.text, /bank line/i);
    const memberSelfStatement = await b101.get('/me/statement');
    assert.equal(memberSelfStatement.status, 200);
    assert.match(memberSelfStatement.text, /bank-statement\.csv/);
    assert.match(memberSelfStatement.text, /SHA-256/);
    assert.match(memberSelfStatement.text, /Imported by/);
    assert.match(memberSelfStatement.text, /matched by/i);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'BANK_STATEMENT_PERIOD_INDEPENDENTLY_REVIEWED' AND entity_id = ?", String(period.id)));

    assert.equal(await signIn(auditor, 'auditor@example.invalid'), '/admin');
    assert.equal((await auditor.get('/admin/bank-reconciliation')).status, 200);
    assert.equal((await auditor.post(`/admin/bank-reconciliation/${unknownLine.id}/match`, {})).status, 403);
    assert.equal(await signIn(chair, 'chair@example.invalid'), '/admin');
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('vendor CSV imports are permissioned, deduplicated and audited', async () => {
    const page = await chair.get('/admin/data-import');
    assert.equal(page.status, 200);
    assert.match(page.text, /Download vendor CSV template/);
    const upload = new FormData();
    upload.append('_csrf', csrfOf(page.text));
    upload.append('csv', new Blob([
      'name,category,contact_person,phone,email,notes\r\n' +
      'Demo Import Vendor,Electrical,Test Contact,9000000002,test@example.invalid,Imported row\r\n' +
      'Demo Import Vendor,Electrical,,,,Duplicate in same file\r\n' +
      'Demo Plumbing,Plumbing,,,,Second vendor\r\n',
    ], { type: 'text/csv' }), 'vendors.csv');
    const result = await chair.upload('/admin/data-import/vendors', upload);
    assert.equal(result.status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM vendors WHERE name IN (?, ?)', 'Demo Import Vendor', 'Demo Plumbing').n, 2);
    const event = one(app.c.db, "SELECT payload FROM audit_log WHERE action = 'VENDOR_CSV_IMPORTED'");
    assert.ok(event);
    assert.match(event.payload, /"inserted":2/);
    assert.match(event.payload, /"duplicates":1/);
    assert.equal((await member.get('/admin/data-import')).status, 403);
  });

  test('monthly MIS includes approved vendor spend only, excluding pending and rejected vouchers', async () => {
    const before = await chair.get('/admin/exports/monthly_mis');
    assert.equal(before.status, 200);
    const beforeCsv = before.raw.toString('utf8');
    const beforeRow = beforeCsv.split(/\r?\n/).find((line) => line.startsWith('2026-12,'));
    assert.ok(beforeRow, 'December sample-data row should exist');
    const beforeSpend = Number(beforeRow.split(',')[5]);

    const createdAt = new Date().toISOString();
    const entries = [
      ['VCH/MIS-APPROVED', 123456789, 'APPROVED'],
      ['VCH/MIS-PENDING', 234567891, 'PENDING_APPROVAL'],
      ['VCH/MIS-REJECTED', 345678912, 'REJECTED'],
    ];
    for (const [voucherNo, grossPaise, status] of entries) {
      run(app.c.db, `INSERT INTO vouchers
        (voucher_no,vendor_name,payee_type,gross_paise,tds_paise,net_paise,description,paid_on,mode,expense_category,status,created_by,created_at)
        VALUES (?, 'MIS test vendor', 'OTHER', ?, 0, ?, 'MIS status test', '2026-12-22', 'NEFT', 'OTHER', ?, 1, ?)`,
      voucherNo, grossPaise, grossPaise, status, createdAt);
    }
    const after = await chair.get('/admin/exports/monthly_mis');
    assert.equal(after.status, 200);
    const afterCsv = after.raw.toString('utf8');
    const afterRow = afterCsv.split(/\r?\n/).find((line) => line.startsWith('2026-12,'));
    assert.ok(afterRow, 'December sample-data row should remain present');
    const afterSpend = Number(afterRow.split(',')[5]);
    assert.equal(Math.round((afterSpend - beforeSpend) * 100), 123456789);
  });

  test('monthly MIS separates maintenance, deposit and other-purpose receipts', async () => {
    const flatId = one(app.c.db, 'SELECT id FROM flats WHERE active = 1 ORDER BY id LIMIT 1').id;
    const before = await chair.get('/admin/exports/monthly_mis');
    assert.equal(before.status, 200);
    const beforeRow = before.raw.toString('utf8').split(/\r?\n/).find((line) => line.startsWith('2026-12,'));
    assert.ok(beforeRow, 'December sample-data row should exist');
    const beforeValues = beforeRow.split(',').map(Number);

    const paymentIds = [];
    try {
      for (const [amountPaise, purpose] of [
        [10101, 'MAINTENANCE'],
        [20202, 'DEPOSIT'],
        [30303, 'OTHER'],
      ]) {
        const { lastId } = run(app.c.db, `
          INSERT INTO payments
            (receipt_no,flat_id,amount_paise,unallocated_paise,mode,received_on,purpose,status,created_at)
          VALUES (?, ?, ?, ?, 'NEFT', '2026-12-22', ?, 'CLEARED', ?)
        `, `RCP/MIS-${purpose}`, flatId, amountPaise, purpose === 'MAINTENANCE' ? amountPaise : 0, purpose, new Date().toISOString());
        paymentIds.push(lastId);
        if (purpose === 'DEPOSIT') {
          run(app.c.db, `
            INSERT INTO deposits (flat_id,kind,amount_paise,received_on,payment_id,status,created_at)
            VALUES (?, 'OTHER', ?, '2026-12-22', ?, 'HELD', ?)
          `, flatId, amountPaise, lastId, new Date().toISOString());
        }
      }

      const after = await chair.get('/admin/exports/monthly_mis');
      assert.equal(after.status, 200);
      const afterRow = after.raw.toString('utf8').split(/\r?\n/).find((line) => line.startsWith('2026-12,'));
      assert.ok(afterRow, 'December sample-data row should remain present');
      const afterValues = afterRow.split(',').map(Number);
      assert.equal(Math.round((afterValues[2] - beforeValues[2]) * 100), 10101);
      assert.equal(Math.round((afterValues[3] - beforeValues[3]) * 100), 20202);
      assert.equal(Math.round((afterValues[4] - beforeValues[4]) * 100), 30303);
      assert.equal(afterValues[7] - beforeValues[7], 1);
      assert.equal(afterValues[8] - beforeValues[8], 1);
      assert.equal(afterValues[9] - beforeValues[9], 1);
    } finally {
      for (const id of paymentIds) {
        run(app.c.db, 'DELETE FROM deposits WHERE payment_id = ?', id);
        run(app.c.db, 'DELETE FROM payments WHERE id = ?', id);
      }
    }
  });

  test('an export downloads as CSV with a byte-order mark for spreadsheets', async () => {
    const res = await chair.get('/admin/exports/payments');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /attachment/);
    assert.deepEqual([...res.raw.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  });

  test('a document the member owns can be downloaded as an attachment', async () => {
    const res = await member.get(`/me/documents/${docId}/file/1`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /attachment/);
    assert.equal(res.raw.subarray(0, 4).toString('latin1'), '%PDF');
  });

  test('procurement requires comparable quotes, officer declarations and independent award', async () => {
    const page = await chair.get('/admin/procurement');
    assert.equal(page.status, 200);
    assert.match(page.text, /Procurement & Contract Intelligence/);
    const now = new Date().toISOString();
    const v1 = run(app.c.db, "INSERT INTO vendors (name,category,active,created_at) VALUES (?,?,1,?)", 'Procurement Vendor Alpha', 'Electrical', now).lastId;
    const v2 = run(app.c.db, "INSERT INTO vendors (name,category,active,created_at) VALUES (?,?,1,?)", 'Procurement Vendor Beta', 'Electrical', now).lastId;
    const created = await chair.post('/admin/procurement/requests', {
      _csrf: csrfOf(page.text), title: 'Demo fire pump AMC', scope: 'Annual preventive maintenance and emergency response', budget: '50000',
    });
    assert.equal(created.status, 303);
    const request = one(app.c.db, "SELECT * FROM procurement_requests WHERE title = ?", 'Demo fire pump AMC');
    assert.ok(request);
    const quotePage = await chair.get('/admin/procurement');
    for (const [vendorId, quoteRef, amount] of [[v1,'ALPHA-2026','30000'],[v2,'BETA-2026','32000']]) {
      const added = await chair.post('/admin/procurement/quotes', {
        _csrf: csrfOf(quotePage.text), request_id: String(request.id), vendor_id: String(vendorId),
        quote_ref: quoteRef, amount, tax: '0', delivery_days: '15', terms: 'Demo quote', evidence_reference: 'DOC-DEMO',
      });
      assert.equal(added.status, 303);
    }
    const quoteRows = one(app.c.db, 'SELECT COUNT(*) AS n FROM procurement_quotes WHERE request_id = ?', request.id);
    assert.equal(quoteRows.n, 2);
    const officers = [
      ['chair', 'chair@example.invalid'],
      ['treasurer', 'treasurer@example.invalid'],
      ['auditor', 'auditor@example.invalid'],
    ];
    for (const [client, email] of officers) {
      const officerClient = client === 'chair' ? chair : client === 'treasurer' ? treasurer : auditor;
      const current = await officerClient.get('/admin/procurement');
      const declared = await officerClient.post(`/admin/procurement/${request.id}/declaration`, {
        _csrf: csrfOf(current.text), has_conflict: '0', declaration_note: 'No actual, potential or perceived conflict for this requirement.',
      });
      assert.equal(declared.status, 303, email);
    }
    const treasurerPage = await treasurer.get('/admin/procurement');
    const winner = one(app.c.db, "SELECT id FROM procurement_quotes WHERE request_id = ? AND quote_ref = 'ALPHA-2026'", request.id);
    const award = await treasurer.post(`/admin/procurement/${request.id}/award`, {
      _csrf: csrfOf(treasurerPage.text), quote_id: String(winner.id),
      award_note: 'Lowest compliant total offer in the demo comparison.',
      resolution_reference: 'Demo committee minutes 2026/01',
    });
    assert.equal(award.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM procurement_requests WHERE id = ?', request.id).status, 'AWARDED');
    const po = one(app.c.db, 'SELECT * FROM purchase_orders WHERE request_id = ?', request.id);
    assert.ok(po);
    assert.equal(po.vendor_id, v1);
    assert.equal(po.approved_amount_paise, 3000000);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action = 'PROCUREMENT_AWARD_APPROVED' AND entity_id = ?", String(po.id)));
    assert.equal(verifyAuditChain(app.c.db).ok, true);
    assert.equal((await member.get('/admin/procurement')).status, 403);
  });

  test('contract lifecycle connects vendor, asset, obligations and evidence controls', async () => {
    const page = await chair.get('/admin/contracts');
    assert.equal(page.status, 200);
    assert.match(page.text, /Contract Lifecycle Intelligence/);
    const vendorId = run(app.c.db, "INSERT INTO vendors (name,category,active,created_at) VALUES (?,?,1,?)", 'Contract Demo Vendor', 'Lift AMC', new Date().toISOString()).lastId;
    const assetId = run(app.c.db, "INSERT INTO assets (name,category,created_at,updated_at) VALUES (?,?,?,?)", 'Demo Lift 1', 'Lift', new Date().toISOString(), new Date().toISOString()).lastId;
    const created = await chair.post('/admin/contracts', {
      _csrf: csrfOf(page.text), title: 'Demo Lift Annual Maintenance', vendor_id: String(vendorId), asset_id: String(assetId),
      contract_type: 'AMC', start_on: '2026-01-01', end_on: '2027-01-31', notice_days: '45', value: '48000',
      payment_frequency: 'ANNUAL', renewal_mode: 'MANUAL', document_reference: 'DOC-DEMO-CONTRACT-01',
      service_scope: 'Quarterly preventive visits, breakdown response and service reports.', performance_terms: 'Demo terms only', status: 'ACTIVE',
    });
    assert.equal(created.status, 303);
    const contract = one(app.c.db, 'SELECT * FROM service_contracts WHERE title = ?', 'Demo Lift Annual Maintenance');
    assert.ok(contract);
    assert.equal(contract.status, 'ACTIVE');
    assert.equal(contract.value_paise, 4800000);
    assert.equal(contract.asset_id, assetId);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='SERVICE_CONTRACT_CREATED' AND entity_id=?", String(contract.id)));

    const obligationsPage = await chair.get('/admin/contracts');
    const scheduled = await chair.post('/admin/contracts/obligations', {
      _csrf: csrfOf(obligationsPage.text), contract_id: String(contract.id), title: 'Quarterly lift inspection',
      description: 'Record inspection report and defects, if any.', due_on: '2026-12-31', owner_user_id: '',
    });
    assert.equal(scheduled.status, 303);
    const obligation = one(app.c.db, 'SELECT * FROM contract_obligations WHERE contract_id=?', contract.id);
    assert.ok(obligation);
    const visitPage = await chair.get('/admin/contracts');
    assert.match(visitPage.text, /Actual AMC &amp; contract service visits|Actual AMC & contract service visits/);
    const visit = await chair.post('/admin/contracts/service-visits', {
      _csrf: csrfOf(visitPage.text), contract_id: String(contract.id), obligation_id: String(obligation.id),
      service_on: '2026-12-20', visit_type: 'PREVENTIVE', result: 'COMPLETED',
      engineer_name: 'Demo engineer', work_order_id: '', outcome_note: 'Quarterly lift inspection completed; brake and door interlocks checked.',
      recommendation: 'Review door roller wear during next preventive visit.', evidence_reference: 'DOC-DEMO-INSPECTION-01',
      obligation_decision: 'FULFILLED',
    });
    assert.equal(visit.status, 303);
    const savedVisit = one(app.c.db, 'SELECT * FROM contract_service_visits WHERE contract_id=?', contract.id);
    assert.ok(savedVisit);
    assert.equal(savedVisit.obligation_id, obligation.id);
    assert.equal(savedVisit.result, 'COMPLETED');
    assert.equal(one(app.c.db, 'SELECT status FROM contract_obligations WHERE id=?', obligation.id).status, 'FULFILLED');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='CONTRACT_SERVICE_VISIT_RECORDED' AND entity_id=?", String(savedVisit.id)));
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='CONTRACT_OBLIGATION_UPDATED' AND entity_id=?", String(obligation.id)));
    const visitsPage = await chair.get('/admin/contracts');
    assert.match(visitsPage.text, /Quarterly lift inspection completed/);
    const rejectedVisit = await chair.post('/admin/contracts/service-visits', {
      _csrf: csrfOf(visitsPage.text), contract_id: String(contract.id), obligation_id: '', service_on: '2026-12-21',
      visit_type: 'BREAKDOWN', result: 'PARTIAL', outcome_note: 'Partial visit, pump still leaking.', evidence_reference: 'DOC-DEMO-PARTIAL',
      obligation_decision: 'FULFILLED',
    });
    assert.equal(rejectedVisit.status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) n FROM contract_service_visits WHERE contract_id=?', contract.id).n, 1);
    const statusPage = await chair.get('/admin/contracts');
    const statusChanged = await chair.post('/admin/contracts/' + contract.id + '/status', {
      _csrf: csrfOf(statusPage.text), status: 'TERMINATED', decision_reference: 'MINUTES-DEMO-2026-12',
      reason: 'Demo contract close-out after service review.',
    });
    assert.equal(statusChanged.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM service_contracts WHERE id=?', contract.id).status, 'TERMINATED');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='SERVICE_CONTRACT_STATUS_CHANGED' AND entity_id=?", String(contract.id)));
    assert.equal((await member.get('/admin/contracts')).status, 403);
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('purchase order delivery, independent inspection and invoice verification are linked', async () => {
    const po = one(app.c.db, 'SELECT * FROM purchase_orders ORDER BY id DESC LIMIT 1');
    assert.ok(po);
    const page = await chair.get('/admin/po-fulfilment');
    assert.equal(page.status, 200);
    assert.match(page.text, /Delivery, Quality & Invoice Assurance/);
    const received = await chair.post('/admin/po-fulfilment/deliveries', {
      _csrf: csrfOf(page.text), purchase_order_id: String(po.id), delivered_on: '2026-12-22',
      received: '30000', delivery_note: 'Demo lift maintenance milestone', evidence_reference: 'DOC-DEMO-DELIVERY-01',
    });
    assert.equal(received.status, 303);
    const delivery = one(app.c.db, 'SELECT * FROM purchase_order_deliveries WHERE purchase_order_id=?', po.id);
    assert.ok(delivery);
    assert.equal(delivery.status, 'RECEIVED');
    const checkerPage = await treasurer.get('/admin/po-fulfilment');
    const inspected = await treasurer.post('/admin/po-fulfilment/deliveries/' + delivery.id + '/inspect', {
      _csrf: csrfOf(checkerPage.text), decision: 'ACCEPTED', accepted: '30000', rejected: '0',
      inspection_note: 'Demo inspection passed against scope.', inspection_evidence: 'DOC-DEMO-INSPECTION-01',
    });
    assert.equal(inspected.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM purchase_order_deliveries WHERE id=?', delivery.id).status, 'ACCEPTED');
    assert.equal(one(app.c.db, 'SELECT status FROM purchase_orders WHERE id=?', po.id).status, 'COMPLETED');
    const stockPage = await chair.get('/admin/inventory');
    const stockItemCreated = await chair.post('/admin/inventory/items', {
      _csrf: csrfOf(stockPage.text), item_code: 'PO-LIFT-BELT-01', name: 'Lift drive belt',
      category: 'Lift', unit: 'pcs', minimum_stock: '1', notes: 'Goods accepted through PO inspection.',
    });
    assert.equal(stockItemCreated.status, 303);
    const stockItem = one(app.c.db, 'SELECT * FROM inventory_items WHERE item_code=?', 'PO-LIFT-BELT-01');
    const receiptPage = await chair.get('/admin/inventory');
    const postedToStock = await chair.post('/admin/inventory/accepted-delivery-receipts', {
      _csrf: csrfOf(receiptPage.text), delivery_id: String(delivery.id), item_id: String(stockItem.id),
      quantity: '4', movement_reference: 'DLV-PO-TEST-LIFT-BELT-01',
      evidence_reference: 'DOC-DEMO-INSPECTION-01', note: 'Four accepted lift belts received into the society store.',
    });
    assert.equal(postedToStock.status, 303);
    const stockLink = one(app.c.db, 'SELECT * FROM purchase_delivery_inventory_links WHERE purchase_order_delivery_id=? AND item_id=?', delivery.id, stockItem.id);
    assert.ok(stockLink);
    assert.equal(one(app.c.db, 'SELECT quantity_delta_milli FROM inventory_movements WHERE id=?', stockLink.movement_id).quantity_delta_milli, 4000);
    const duplicateReceiptPage = await chair.get('/admin/inventory');
    const duplicateReceipt = await chair.post('/admin/inventory/accepted-delivery-receipts', {
      _csrf: csrfOf(duplicateReceiptPage.text), delivery_id: String(delivery.id), item_id: String(stockItem.id),
      quantity: '4', movement_reference: 'DLV-PO-TEST-LIFT-BELT-02',
      evidence_reference: 'DOC-DEMO-INSPECTION-01', note: 'Duplicate delivery and item pair must be rejected.',
    });
    assert.equal(duplicateReceipt.status, 303);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) n FROM purchase_delivery_inventory_links WHERE purchase_order_delivery_id=? AND item_id=?', delivery.id, stockItem.id).n, 1);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) n FROM inventory_movements WHERE item_id=?', stockItem.id).n, 1);
    const invoicePage = await chair.get('/admin/po-fulfilment');
    const captured = await chair.post('/admin/po-fulfilment/invoices', {
      _csrf: csrfOf(invoicePage.text), purchase_order_id: String(po.id), invoice_ref: 'DEMO-INV-PO-001',
      invoice_date: '2026-12-22', base: '25000', tax: '5000', evidence_reference: 'DOC-DEMO-INVOICE-01',
    });
    assert.equal(captured.status, 303);
    const invoice = one(app.c.db, 'SELECT * FROM vendor_invoices WHERE invoice_ref=?', 'DEMO-INV-PO-001');
    assert.ok(invoice);
    assert.equal(invoice.total_paise, 3000000);
    const reviewPage = await treasurer.get('/admin/po-fulfilment');
    const reviewed = await treasurer.post('/admin/po-fulfilment/invoices/' + invoice.id + '/review', {
      _csrf: csrfOf(reviewPage.text), decision: 'VERIFIED', review_note: 'Invoice matched the accepted delivery and supporting document.',
    });
    assert.equal(reviewed.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM vendor_invoices WHERE id=?', invoice.id).status, 'VERIFIED');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='PO_DELIVERY_INSPECTED' AND entity_id=?", String(delivery.id)));
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='VENDOR_INVOICE_REVIEWED' AND entity_id=?", String(invoice.id)));
    assert.equal((await member.get('/admin/po-fulfilment')).status, 403);
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('inventory stock ledger supports referenced receipts, work-order issues and no-negative-stock control', async () => {
    const page = await chair.get('/admin/inventory');
    assert.equal(page.status, 200);
    assert.match(page.text, /Stores & inventory control/);
    const created = await chair.post('/admin/inventory/items', {
      _csrf: csrfOf(page.text), item_code: 'PUMP-SEAL-01', name: 'Pump mechanical seal',
      category: 'Plumbing', unit: 'pcs', minimum_stock: '2', notes: 'Synthetic test item',
    });
    assert.equal(created.status, 303);
    const item = one(app.c.db, 'SELECT * FROM inventory_items WHERE item_code=?', 'PUMP-SEAL-01');
    assert.ok(item);
    let current = await chair.get('/admin/inventory');
    const received = await chair.post('/admin/inventory/movements', {
      _csrf: csrfOf(current.text), item_id: String(item.id), movement_type: 'RECEIVE', quantity: '8.5',
      movement_reference: 'GRN-TEST-001', evidence_reference: 'DOC-TEST-GRN-001',
      vendor_id: '', work_order_id: '', note: 'Opening stock from a test goods receipt.',
    });
    assert.equal(received.status, 303);
    const now = new Date().toISOString();
    const chairmanId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid'").id;
    const work = run(app.c.db, `INSERT INTO work_orders (title,description,priority,status,opened_on,created_by,created_at,updated_at)
      VALUES (?,?,?,'OPEN',?,?,?,?)`, 'Test pump seal replacement', 'Synthetic inventory issue linkage', 'MEDIUM', '2026-12-22', chairmanId, now, now);
    current = await chair.get('/admin/inventory');
    const issued = await chair.post('/admin/inventory/movements', {
      _csrf: csrfOf(current.text), item_id: String(item.id), movement_type: 'ISSUE', quantity: '3.25',
      movement_reference: 'ISSUE-TEST-001', evidence_reference: 'DOC-TEST-ISSUE-001',
      vendor_id: '', work_order_id: String(work.lastId), note: 'Issued for the linked pump maintenance job.',
    });
    assert.equal(issued.status, 303);
    const balance = one(app.c.db, 'SELECT SUM(quantity_delta_milli) AS n FROM inventory_movements WHERE item_id=?', item.id).n;
    assert.equal(balance, 5250);
    assert.equal(one(app.c.db, 'SELECT work_order_id FROM inventory_movements WHERE movement_reference=?', 'ISSUE-TEST-001').work_order_id, work.lastId);
    current = await chair.get('/admin/inventory');
    const overspend = await chair.post('/admin/inventory/movements', {
      _csrf: csrfOf(current.text), item_id: String(item.id), movement_type: 'ISSUE', quantity: '6',
      movement_reference: 'ISSUE-TEST-002', evidence_reference: 'DOC-TEST-ISSUE-002',
      vendor_id: '', work_order_id: String(work.lastId), note: 'This issue must be rejected because stock is insufficient.',
    });
    assert.equal(overspend.status, 303);
    assert.equal(one(app.c.db, 'SELECT SUM(quantity_delta_milli) AS n FROM inventory_movements WHERE item_id=?', item.id).n, 5250);
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM inventory_movements WHERE item_id=?', item.id).n, 2);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='INVENTORY_STOCK_MOVEMENT_RECORDED' AND entity_id=?", String(item.id)));
    assert.equal((await member.get('/admin/inventory')).status, 403);
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('executive control room is read-only and role protected', async () => {
    const page = await chair.get('/admin/control-room');
    assert.equal(page.status, 200);
    assert.match(page.text, /Executive Control Room/);
    assert.match(page.text, /Audit hash chain/);
    assert.equal((await member.get('/admin/control-room')).status, 403);
  });

  test('AGM governance records agenda, attendance, quorum, votes and linked follow-up', async () => {
    const meetingsPage = await chair.get('/admin/meetings');
    const created = await chair.post('/admin/meetings', {
      _csrf: csrfOf(meetingsPage.text), title: 'Demo AGM Governance Test', meeting_type: 'AGM',
      meeting_on: '2026-12-20', minutes: 'Synthetic meeting record for integration testing.',
    });
    assert.equal(created.status, 303);
    const meeting = one(app.c.db, 'SELECT * FROM committee_meetings WHERE title=?', 'Demo AGM Governance Test');
    assert.ok(meeting);
    const chairmanId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid'").id;
    const treasurerId = one(app.c.db, "SELECT id FROM users WHERE email='treasurer@example.invalid'").id;
    const actionOwnerId = treasurerId;

    let page = await chair.get('/admin/governance');
    const configured = await chair.post('/admin/governance/meeting-settings', {
      _csrf: csrfOf(page.text), meeting_id: String(meeting.id), quorum_required: '2',
      notice_reference: 'DOC-DEMO-AGM-NOTICE-01',
    });
    assert.equal(configured.status, 303);
    for (const userId of [chairmanId, treasurerId]) {
      page = await chair.get('/admin/governance');
      const attendance = await chair.post('/admin/governance/attendance', {
        _csrf: csrfOf(page.text), meeting_id: String(meeting.id), user_id: String(userId), attendance_status: 'PRESENT',
      });
      assert.equal(attendance.status, 303);
    }
    page = await chair.get('/admin/governance');
    const agendaCreated = await chair.post('/admin/governance/agenda', {
      _csrf: csrfOf(page.text), meeting_id: String(meeting.id), title: 'Approve annual lift AMC',
      presenter: 'Secretary', allotted_minutes: '15',
    });
    assert.equal(agendaCreated.status, 303);
    const agenda = one(app.c.db, 'SELECT * FROM meeting_agenda_items WHERE meeting_id=?', meeting.id);
    assert.ok(agenda);
    page = await chair.get('/admin/governance');
    const agendaUpdated = await chair.post('/admin/governance/agenda/' + agenda.id, {
      _csrf: csrfOf(page.text), status: 'COMPLETED', discussion_note: 'Proposal discussed and put to vote.',
    });
    assert.equal(agendaUpdated.status, 303);

    page = await chair.get('/admin/governance');
    const resolution = await chair.post('/admin/governance/resolutions', {
      _csrf: csrfOf(page.text), meeting_id: String(meeting.id), agenda_item_id: String(agenda.id),
      title: 'Lift AMC approval', motion_text: 'Approve the annual lift AMC as per the comparative statement.',
      decision_type: 'VOTE', proposer_user_id: String(chairmanId), seconder_user_id: String(treasurerId),
      votes_for: '2', votes_against: '0', abstentions: '0', evidence_reference: 'DOC-DEMO-AGM-MINUTES-01',
      action_title: 'Issue signed lift AMC', action_details: 'Complete execution and file the signed copy.',
      action_owner_id: String(actionOwnerId), action_due_on: '2027-01-15',
    });
    assert.equal(resolution.status, 303);
    const record = one(app.c.db, 'SELECT * FROM meeting_resolutions WHERE meeting_id=?', meeting.id);
    assert.ok(record);
    assert.equal(record.outcome, 'PASSED');
    const linkedAction = one(app.c.db, 'SELECT * FROM committee_actions WHERE resolution_id=?', record.id);
    assert.ok(linkedAction);
    assert.equal(linkedAction.assignee_user_id, actionOwnerId);
    const governanceRegister = await chair.get('/admin/governance');
    assert.equal(governanceRegister.status, 200);
    assert.match(governanceRegister.text, /Recorded decision/);
    assert.match(governanceRegister.text, new RegExp(record.resolution_no.replaceAll('/', '\\/')));
    assert.match(governanceRegister.text, /Lift AMC approval/);
    const actionRegister = await chair.get('/admin/actions');
    assert.match(actionRegister.text, new RegExp(record.resolution_no.replaceAll('/', '\\/')));
    assert.match(actionRegister.text, /Lift AMC approval/);
    assert.match(actionRegister.text, /Decision evidence: DOC-DEMO-AGM-MINUTES-01/);
    const briefingPack = await chair.get('/admin/committee-briefing');
    assert.equal(briefingPack.status, 200);
    assert.match(briefingPack.text, /Decision-to-action follow-up/);
    assert.match(briefingPack.text, new RegExp(record.resolution_no.replaceAll('/', '\\/')));
    assert.match(briefingPack.text, /Issue signed lift AMC/);
    assert.match(briefingPack.text, /DOC-DEMO-AGM-MINUTES-01/);
    assert.match(briefingPack.text, /15 Jan 2027|Jan 15, 2027|15\/01\/2027/);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='MEETING_RESOLUTION_RECORDED' AND entity_id=?", String(record.id)));
    assert.equal(verifyAuditChain(app.c.db).ok, true);
    assert.equal((await member.get('/admin/governance')).status, 403);

    const deferred = await chair.post('/admin/meetings', {
      _csrf: csrfOf((await chair.get('/admin/meetings')).text), title: 'Demo Deferred Meeting',
      meeting_type: 'SGM', meeting_on: '2026-12-21', minutes: 'No quorum synthetic example.',
    });
    assert.equal(deferred.status, 303);
    const deferredMeeting = one(app.c.db, 'SELECT * FROM committee_meetings WHERE title=?', 'Demo Deferred Meeting');
    page = await chair.get('/admin/governance');
    await chair.post('/admin/governance/meeting-settings', {
      _csrf: csrfOf(page.text), meeting_id: String(deferredMeeting.id), quorum_required: '3',
      notice_reference: 'DOC-DEMO-SGM-NOTICE-01',
    });
    const deferredPage = await chair.get('/admin/governance');
    const deferredRecord = await chair.post('/admin/governance/resolutions', {
      _csrf: csrfOf(deferredPage.text), meeting_id: String(deferredMeeting.id), title: 'Deferred item',
      motion_text: 'Item could not be put to a formal vote because the entered quorum was not reached.',
      decision_type: 'DEFERRED', proposer_user_id: '', seconder_user_id: '',
      votes_for: '0', votes_against: '0', abstentions: '0', evidence_reference: 'DOC-DEMO-SGM-MINUTES-01',
    });
    assert.equal(deferredRecord.status, 303);
    assert.equal(one(app.c.db, 'SELECT outcome FROM meeting_resolutions WHERE meeting_id=?', deferredMeeting.id).outcome, 'DEFERRED');
  });

  test('AGM governance records agenda, attendance, quorum, votes and linked follow-up', async () => {
    const meetingsPage = await chair.get('/admin/meetings');
    const created = await chair.post('/admin/meetings', {
      _csrf: csrfOf(meetingsPage.text), title: 'Demo AGM Governance Test', meeting_type: 'AGM',
      meeting_on: '2026-12-20', minutes: 'Synthetic meeting record for integration testing.',
    });
    assert.equal(created.status, 303);
    const meeting = one(app.c.db, 'SELECT * FROM committee_meetings WHERE title=?', 'Demo AGM Governance Test');
    assert.ok(meeting);
    const chairmanId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid'").id;
    const treasurerId = one(app.c.db, "SELECT id FROM users WHERE email='treasurer@example.invalid'").id;

    let page = await chair.get('/admin/governance');
    const configured = await chair.post('/admin/governance/meeting-settings', {
      _csrf: csrfOf(page.text), meeting_id: String(meeting.id), quorum_required: '2',
      notice_reference: 'DOC-DEMO-AGM-NOTICE-01',
    });
    assert.equal(configured.status, 303);
    for (const userId of [chairmanId, treasurerId]) {
      page = await chair.get('/admin/governance');
      const attendance = await chair.post('/admin/governance/attendance', {
        _csrf: csrfOf(page.text), meeting_id: String(meeting.id), user_id: String(userId), attendance_status: 'PRESENT',
      });
      assert.equal(attendance.status, 303);
    }
    page = await chair.get('/admin/governance');
    const agendaCreated = await chair.post('/admin/governance/agenda', {
      _csrf: csrfOf(page.text), meeting_id: String(meeting.id), title: 'Approve annual lift AMC',
      presenter: 'Secretary', allotted_minutes: '15',
    });
    assert.equal(agendaCreated.status, 303);
    const agenda = one(app.c.db, 'SELECT * FROM meeting_agenda_items WHERE meeting_id=?', meeting.id);
    assert.ok(agenda);
    page = await chair.get('/admin/governance');
    const agendaUpdated = await chair.post('/admin/governance/agenda/' + agenda.id, {
      _csrf: csrfOf(page.text), status: 'COMPLETED', discussion_note: 'Proposal discussed and put to vote.',
    });
    assert.equal(agendaUpdated.status, 303);

    page = await chair.get('/admin/governance');
    const resolution = await chair.post('/admin/governance/resolutions', {
      _csrf: csrfOf(page.text), meeting_id: String(meeting.id), agenda_item_id: String(agenda.id),
      title: 'Lift AMC approval', motion_text: 'Approve the annual lift AMC as per the comparative statement.',
      decision_type: 'VOTE', proposer_user_id: String(chairmanId), seconder_user_id: String(treasurerId),
      votes_for: '2', votes_against: '0', abstentions: '0', evidence_reference: 'DOC-DEMO-AGM-MINUTES-01',
      action_title: 'Issue signed lift AMC', action_details: 'Complete execution and file the signed copy.',
      action_owner_id: String(treasurerId), action_due_on: '2027-01-15',
    });
    assert.equal(resolution.status, 303);
    const record = one(app.c.db, 'SELECT * FROM meeting_resolutions WHERE meeting_id=?', meeting.id);
    assert.ok(record);
    assert.equal(record.outcome, 'PASSED');
    const linkedAction = one(app.c.db, 'SELECT * FROM committee_actions WHERE resolution_id=?', record.id);
    assert.ok(linkedAction);
    assert.equal(linkedAction.assignee_user_id, treasurerId);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='MEETING_RESOLUTION_RECORDED' AND entity_id=?", String(record.id)));
    assert.equal(verifyAuditChain(app.c.db).ok, true);
    assert.equal((await member.get('/admin/governance')).status, 403);

    const deferred = await chair.post('/admin/meetings', {
      _csrf: csrfOf((await chair.get('/admin/meetings')).text), title: 'Demo Deferred Meeting',
      meeting_type: 'SGM', meeting_on: '2026-12-21', minutes: 'No quorum synthetic example.',
    });
    assert.equal(deferred.status, 303);
    const deferredMeeting = one(app.c.db, 'SELECT * FROM committee_meetings WHERE title=?', 'Demo Deferred Meeting');
    page = await chair.get('/admin/governance');
    await chair.post('/admin/governance/meeting-settings', {
      _csrf: csrfOf(page.text), meeting_id: String(deferredMeeting.id), quorum_required: '3',
      notice_reference: 'DOC-DEMO-SGM-NOTICE-01',
    });
    const deferredPage = await chair.get('/admin/governance');
    const deferredRecord = await chair.post('/admin/governance/resolutions', {
      _csrf: csrfOf(deferredPage.text), meeting_id: String(deferredMeeting.id), title: 'Deferred item',
      motion_text: 'Item could not be put to a formal vote because the entered quorum was not reached.',
      decision_type: 'DEFERRED', proposer_user_id: '', seconder_user_id: '',
      votes_for: '0', votes_against: '0', abstentions: '0', evidence_reference: 'DOC-DEMO-SGM-MINUTES-01',
    });
    assert.equal(deferredRecord.status, 303);
    assert.equal(one(app.c.db, 'SELECT outcome FROM meeting_resolutions WHERE meeting_id=?', deferredMeeting.id).outcome, 'DEFERRED');
  });

  test('annual financial close creates evidence checklist and blocks incomplete snapshots', async () => {
    const page = await chair.get('/admin/financial-close');
    assert.equal(page.status, 200);
    assert.match(page.text, /Annual Financial Close & Audit Pack/);
    assert.match(page.text, /YOUR YEAR-END CLOSE MENTOR/);
    assert.match(page.text, /वर्षअखेर हिशेब मार्गदर्शक/);
    assert.match(page.text, /You do not need to be an accountant/);
    assert.match(page.text, /मूळ कागदपत्रे गोळा करा/);
    assert.match(page.text, /Not Applicable only with a specific, defensible reason/);
    assert.match(page.text, /NOT STARTED.*it is not a pass/i);
    assert.match(page.text, /independent review/i);
    assert.match(page.text, /not a statutory audit, accounting certification or legal opinion/i);
    const created = await chair.post('/admin/financial-close', {
      _csrf: csrfOf(page.text), financial_year: '2026-27',
    });
    assert.equal(created.status, 303);
    const period = one(app.c.db, 'SELECT * FROM financial_close_periods WHERE financial_year=?', '2026-27');
    assert.ok(period);
    assert.equal(period.from_on, '2026-04-01');
    assert.equal(period.to_on, '2027-03-31');
    assert.equal(one(app.c.db, 'SELECT COUNT(*) AS n FROM financial_close_tasks WHERE period_id=?', period.id).n, 12);
    const tasksPage = await chair.get('/admin/financial-close?period=' + period.id);
    assert.match(tasksPage.text, /Automated reconciliation & readiness controls/);
    assert.match(tasksPage.text, /Bank statement matching/);
    assert.match(tasksPage.text, /1 unmatched/);
    assert.match(tasksPage.text, /EXCEPTION/);
    assert.match(tasksPage.text, /NOT_STARTED|EXCEPTION/);
    assert.match(tasksPage.text, /Audit & AGM evidence index/);
    assert.match(tasksPage.text, /EXPERT_CONFIRMATION_REQUIRED/);
    assert.match(tasksPage.text, /Society registered bye-laws and amendments/);
    const evidenceIndex = buildEvidenceIndex([
      { task_code: 'GOVERNANCE', status: 'COMPLETED', evidence_reference: 'DOC-DEMO-AGM-01', completion_note: 'Synthetic minutes reference recorded.' },
      { task_code: 'COMPLIANCE', status: 'NOT_APPLICABLE', evidence_reference: null, completion_note: 'CA confirmed no filing for this example.' },
    ], { bankRows: 4, unmatched: 1, receipts: 2, bills: 3, voucherCount: 1, pendingVouchers: 0, complianceCount: 0, openCompliance: 0, observationCount: 1, openObservations: 1 });
    const governanceIndex = evidenceIndex.find(item => item.code === 'GOVERNANCE');
    assert.equal(governanceIndex.status, 'REFERENCE_RECORDED');
    assert.equal(governanceIndex.evidence_reference, 'DOC-DEMO-AGM-01');
    assert.match(governanceIndex.interpretation, /not verified by this index/);
    assert.equal(evidenceIndex.find(item => item.code === 'COMPLIANCE').status, 'NOT_APPLICABLE_RECORDED');
    assert.equal(evidenceIndex.find(item => item.code === 'REGISTERED_BYLAWS').status, 'SOURCE_REQUIRED');
    assert.equal(evidenceIndex.find(item => item.code === 'STATUTORY_APPLICABILITY').status, 'EXPERT_CONFIRMATION_REQUIRED');
    assert.equal(evidenceIndex.find(item => item.code === 'AGM_VALIDITY').status, 'EXPERT_CONFIRMATION_REQUIRED');
    for (const route of new Set(evidenceIndex.map(item => item.source_route))) {
      const sourcePage = await chair.get(route);
      assert.equal(sourcePage.status, 200, `evidence index source route ${route} is reachable to an admin viewer`);
    }
    const task = one(app.c.db, 'SELECT * FROM financial_close_tasks WHERE period_id=? ORDER BY id LIMIT 1', period.id);
    const taskUpdate = await chair.post('/admin/financial-close/tasks/' + task.id, {
      _csrf: csrfOf(tasksPage.text), owner_user_id: '', due_on: '', status: 'COMPLETED',
      evidence_reference: 'DOC-DEMO-CLOSE-BANK-01', completion_note: 'Synthetic evidence index reviewed.',
    });
    assert.equal(taskUpdate.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM financial_close_tasks WHERE id=?', task.id).status, 'COMPLETED');
    const snapshotPage = await chair.get('/admin/financial-close?period=' + period.id);
    const blocked = await chair.post('/admin/financial-close/' + period.id + '/snapshot', {
      _csrf: csrfOf(snapshotPage.text),
    });
    assert.equal(blocked.status, 303);
    assert.equal(one(app.c.db, 'SELECT snapshot_hash FROM financial_close_periods WHERE id=?', period.id).snapshot_hash, null);

    const snapshotJson = JSON.stringify({ financial_year: '2026-27', controls: [{ code: 'SYNTHETIC_TEST', status: 'PASS' }], evidence_index: evidenceIndex, tasks: [{ task_code: 'XSS_TEST', status: 'COMPLETED', completion_note: '<script>alert(1)</script>' }] });
    const snapshotHash = createHash('sha256').update(snapshotJson).digest('hex');
    run(app.c.db, "UPDATE financial_close_periods SET status='READY_FOR_REVIEW',snapshot_json=?,snapshot_hash=?,snapshot_at=? WHERE id=?",
      snapshotJson, snapshotHash, new Date().toISOString(), period.id);
    const exportPage = await chair.get('/admin/financial-close?period=' + period.id);
    assert.match(exportPage.text, /Download immutable evidence snapshot/);
    assert.match(exportPage.text, /Download printable evidence pack/);
    const exported = await chair.get('/admin/financial-close/' + period.id + '/export');
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get('content-type'), /application\/json/);
    const exportPayload = JSON.parse(exported.text);
    assert.equal(exportPayload.snapshot_hash, snapshotHash);
    assert.deepEqual(exportPayload.snapshot, JSON.parse(snapshotJson));
    assert.equal(exportPayload.snapshot.evidence_index.find(item => item.code === 'STATUTORY_APPLICABILITY').status, 'EXPERT_CONFIRMATION_REQUIRED');
    assert.equal(exportPayload.snapshot.evidence_index.find(item => item.code === 'GOVERNANCE').evidence_reference, 'DOC-DEMO-AGM-01');
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='FINANCIAL_CLOSE_SNAPSHOT_EXPORTED' AND entity_id=?", String(period.id)));

    const report = await chair.get('/admin/financial-close/' + period.id + '/report');
    assert.equal(report.status, 200);
    assert.match(report.headers.get('content-type'), /text\/html/);
    assert.match(report.text, /Annual financial close evidence pack/);
    assert.match(report.text, /Audit &amp; AGM evidence index|Audit & AGM evidence index/);
    assert.match(report.text, /EXPERT_CONFIRMATION_REQUIRED/);
    assert.match(report.text, /DOC-DEMO-AGM-01/);
    assert.match(report.text, /Checklist: COMPLETED/);
    assert.match(report.text, /\/admin\/governance/);
    assert.match(report.text, /Application source/);
    assert.match(report.text, /not a statutory audit/i);
    assert.match(report.text, new RegExp(snapshotHash));
    assert.doesNotMatch(report.text, /<script\b/i);
    assert.match(report.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    const htmlExportEvent = one(app.c.db, "SELECT payload FROM audit_log WHERE action='FINANCIAL_CLOSE_SNAPSHOT_EXPORTED' AND entity_id=? ORDER BY seq DESC LIMIT 1", String(period.id));
    assert.equal(JSON.parse(htmlExportEvent.payload).format, 'HTML');
    assert.equal((await member.get('/admin/financial-close/' + period.id + '/report')).status, 403);


    run(app.c.db, 'UPDATE financial_close_periods SET snapshot_json=? WHERE id=?', snapshotJson + ' ', period.id);
    const tamperedExport = await chair.get('/admin/financial-close/' + period.id + '/export');
    assert.equal(tamperedExport.status, 409);
    assert.equal((await member.get('/admin/financial-close')).status, 403);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='FINANCIAL_CLOSE_PERIOD_CREATED' AND entity_id=?", String(period.id)));
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('member migration stages verified-flat contacts as inactive accounts only', async () => {
    const flat = run(app.c.db, "INSERT INTO flats (wing,number,active) VALUES ('Z','901',1)").lastId;
    const page = await chair.get('/admin/migration');
    const form = new FormData();
    form.append('_csrf', csrfOf(page.text));
    form.append('entity', 'MEMBERS');
    form.append('csv', new Blob(['wing,number,name,email,phone,relation\r\nZ,901,Demo Imported Member,imported.member@example.invalid,9000000099,OWNER\r\n'], { type: 'text/csv' }), 'members.csv');
    const staged = await chair.upload('/admin/migration/stage', form);
    assert.equal(staged.status, 303);
    const batch = one(app.c.db, "SELECT * FROM migration_batches WHERE entity='MEMBERS' ORDER BY id DESC LIMIT 1");
    const stagePage = await chair.get('/admin/migration');
    assert.ok(batch, stagePage.text);
    assert.equal(JSON.parse(batch.preview_json).newRows, 1);
    const preview = await chair.get('/admin/migration');
    const applied = await chair.post('/admin/migration/' + batch.id + '/apply', { _csrf: csrfOf(preview.text) });
    assert.equal(applied.status, 303);
    const account = one(app.c.db, "SELECT * FROM users WHERE email='imported.member@example.invalid'");
    assert.ok(account);
    assert.equal(account.role, 'MEMBER');
    assert.equal(account.active, 0);
    assert.equal(account.flat_id, flat);
    assert.equal(account.relation, 'OWNER');
    assert.equal(one(app.c.db, 'SELECT COUNT(*) n FROM sessions WHERE user_id=?', account.id).n, 0);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='MIGRATION_BATCH_APPLIED' AND entity_id=?", batch.batch_ref));
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('asset migration rejects impossible calendar dates but accepts valid leap days', async () => {
    const page = await chair.get('/admin/migration');
    const invalidForm = new FormData();
    invalidForm.append('_csrf', csrfOf(page.text));
    invalidForm.append('entity', 'ASSETS');
    invalidForm.append('csv', new Blob([
      'name,category,location,installed_on,warranty_until,service_interval_months,vendor_name,notes\r\n' +
      'Impossible Date Pump,Fire safety,Basement,2026-02-31,,12,,Synthetic validation test\r\n'
    ], { type: 'text/csv' }), 'invalid-asset-date.csv');
    const invalid = await chair.upload('/admin/migration/stage', invalidForm);
    assert.equal(invalid.status, 200);
    assert.match(invalid.text, /installed_on must be YYYY-MM-DD/);
    assert.equal(one(app.c.db, "SELECT COUNT(*) n FROM migration_batches WHERE filename='invalid-asset-date.csv'").n, 0);

    const validForm = new FormData();
    validForm.append('_csrf', csrfOf(page.text));
    validForm.append('entity', 'ASSETS');
    validForm.append('csv', new Blob([
      'name,category,location,installed_on,warranty_until,service_interval_months,vendor_name,notes\r\n' +
      'Leap Day Pump,Fire safety,Basement,2024-02-29,,12,,Synthetic validation test\r\n'
    ], { type: 'text/csv' }), 'valid-leap-day-asset.csv');
    const valid = await chair.upload('/admin/migration/stage', validForm);
    assert.equal(valid.status, 303);
    const batch = one(app.c.db, "SELECT * FROM migration_batches WHERE filename='valid-leap-day-asset.csv'");
    assert.ok(batch);
    assert.equal(JSON.parse(batch.preview_json).newRows, 1);
    assert.equal(JSON.parse(batch.payload_json)[0].installed_on, '2024-02-29');
  });

  test('asset migration rejects zero service intervals and accepts one month', async () => {
    const page = await chair.get('/admin/migration');
    const invalidForm = new FormData();
    invalidForm.append('_csrf', csrfOf(page.text));
    invalidForm.append('entity', 'ASSETS');
    invalidForm.append('csv', new Blob([
      'name,category,location,installed_on,warranty_until,service_interval_months,vendor_name,notes\r\n' +
      'Zero Interval Pump,Fire safety,Basement,,,0,,Synthetic validation test\r\n'
    ], { type: 'text/csv' }), 'zero-service-interval.csv');
    const invalid = await chair.upload('/admin/migration/stage', invalidForm);
    assert.equal(invalid.status, 200);
    assert.match(invalid.text, /service interval must be 1–120 months/);
    assert.equal(one(app.c.db, "SELECT COUNT(*) n FROM migration_batches WHERE filename='zero-service-interval.csv'").n, 0);

    const validForm = new FormData();
    validForm.append('_csrf', csrfOf(page.text));
    validForm.append('entity', 'ASSETS');
    validForm.append('csv', new Blob([
      'name,category,location,installed_on,warranty_until,service_interval_months,vendor_name,notes\r\n' +
      'One Month Pump,Fire safety,Basement,,,1,,Synthetic validation test\r\n'
    ], { type: 'text/csv' }), 'one-month-service-interval.csv');
    const valid = await chair.upload('/admin/migration/stage', validForm);
    assert.equal(valid.status, 303);
    const batch = one(app.c.db, "SELECT * FROM migration_batches WHERE filename='one-month-service-interval.csv'");
    assert.ok(batch);
    assert.equal(JSON.parse(batch.preview_json).newRows, 1);
    assert.equal(JSON.parse(batch.payload_json)[0].service_interval_months, '1');
  });

  test('opening balances are evidence-only and require independent review', async () => {
    assert.equal(await signIn(chair, 'chair@example.invalid'), '/admin');
    const page = await chair.get('/admin/member-ledger');
    assert.equal(page.status, 200);
    assert.match(page.text, /Historical opening balances/);
    const saved = await chair.post('/admin/member-ledger/opening-balances', {
      _csrf: csrfOf(page.text), flat_id: String(flatId('A','304')), balance_type: 'RECEIVABLE',
      amount: '12500.00', as_of_date: '2026-03-31',
      evidence_reference: 'FY2025-26 signed flat-wise schedule',
      note: 'Historical maintenance balance as per the signed closing schedule.',
    });
    assert.equal(saved.status, 303);
    const record = one(app.c.db, "SELECT * FROM opening_balance_records WHERE evidence_reference='FY2025-26 signed flat-wise schedule'");
    assert.ok(record);
    assert.equal(record.status, 'PENDING');
    assert.equal(one(app.c.db, 'SELECT COUNT(*) n FROM payments WHERE flat_id=? AND amount_paise=1250000', flatId('A','304')).n, 0);
    assert.equal(one(app.c.db, "SELECT COUNT(*) n FROM bills WHERE flat_id=? AND period='2026-03'", flatId('A','304')).n, 0);
    const selfPage = await chair.get('/admin/member-ledger');
    const self = await chair.post('/admin/member-ledger/opening-balances/' + record.id + '/review', {
      _csrf: csrfOf(selfPage.text), decision: 'APPROVED', review_note: 'Self review attempt',
    });
    assert.equal(self.status, 303);
    assert.equal(one(app.c.db, 'SELECT status FROM opening_balance_records WHERE id=?', record.id).status, 'PENDING');

    assert.equal(await signIn(auditor, 'auditor@example.invalid'), '/admin');
    const reviewPage = await auditor.get('/admin/member-ledger');
    const approved = await auditor.post('/admin/member-ledger/opening-balances/' + record.id + '/review', {
      _csrf: csrfOf(reviewPage.text), decision: 'APPROVED', review_note: 'Compared with signed year-end schedule.',
    });
    assert.equal(approved.status, 303);
    const final = one(app.c.db, 'SELECT * FROM opening_balance_records WHERE id=?', record.id);
    assert.equal(final.status, 'APPROVED');
    assert.notEqual(final.created_by, final.reviewed_by);
    assert.ok(one(app.c.db, "SELECT seq FROM audit_log WHERE action='OPENING_BALANCE_APPROVED' AND entity_id=?", String(record.id)));
    assert.equal(one(app.c.db, 'SELECT COUNT(*) n FROM payments WHERE flat_id=? AND amount_paise=1250000', flatId('A','304')).n, 0);
    assert.equal((await member.get('/admin/member-ledger')).status, 403);
    assert.equal(verifyAuditChain(app.c.db).ok, true);
    const dossier = await chair.get('/admin/flats/' + flatId('A','304'));
    assert.equal(dossier.status, 200);
    assert.match(dossier.text, /Verified historical opening balances/);
    assert.match(dossier.text, /12,500\.00/);
    const memberStatement = await member.get('/me/statement');
    assert.equal(memberStatement.status, 200);
    assert.match(memberStatement.text, /Historical opening balance/);
    assert.match(memberStatement.text, /12,500\.00/);
    assert.match(memberStatement.text, /Approval trail/);
    assert.match(memberStatement.text, /Auditor Test/);
    assert.match(memberStatement.text, /Compared with signed year-end schedule/);
    assert.doesNotMatch(memberStatement.text, /B-101 Owner/);
    const statement = await chair.get('/admin/member-ledger/flat/' + flatId('A','304'));
    assert.equal(statement.status, 200);
    assert.match(statement.text, /Running maintenance statement/);
    assert.match(statement.text, /Historical receivable/);
    assert.match(statement.text, /12,500\.00/);
    const csv = await chair.get('/admin/member-ledger/flat/' + flatId('A','304') + '/export');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    assert.match(csv.text, /opening snapshot/i);
    assert.match(csv.text, /opening record/i);
    assert.match(csv.text, /submitted by/i);
    assert.match(csv.text, /reviewed by/i);

    // A later approved snapshot replaces the earlier as-at position; it is not added to it.
    run(app.c.db, `INSERT INTO opening_balance_records
      (flat_id,balance_type,amount_paise,as_of_date,evidence_reference,note,status,created_by,created_at,reviewed_by,reviewed_at)
      VALUES (?,'RECEIVABLE',2000000,'2026-12-01','FY2026-27 interim signed schedule','Replacement historical receivable snapshot for regression test.','APPROVED',?,? ,?,?)`,
      flatId('A','304'), record.created_by, new Date().toISOString(), final.reviewed_by, new Date().toISOString());
    const latestDossier = await chair.get('/admin/flats/' + flatId('A','304'));
    assert.equal(latestDossier.status, 200);
    assert.match(latestDossier.text, /Latest approved snapshot/);
    assert.match(latestDossier.text, /₹20,000\.00/);
    assert.match(latestDossier.text, /₹12,500\.00/);
    assert.doesNotMatch(latestDossier.text, /₹32,500\.00/);
    assert.equal(verifyAuditChain(app.c.db).ok, true);
  });

  test('asset cost intelligence separates approved vouchers, service-event cost and stock quantities', async () => {
    const now = new Date().toISOString();
    const chairId = one(app.c.db, "SELECT id FROM users WHERE email='chair@example.invalid'").id;
    const assetId = run(app.c.db, "INSERT INTO assets (name,category,next_service_on,created_at,updated_at) VALUES (?,?,?,?,?)",
      'Intelligence Test Lift', 'Lift', '2026-12-01', now, now).lastId;
    const workId = run(app.c.db, "INSERT INTO work_orders (asset_id,title,description,priority,status,opened_on,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
      assetId, 'Repeat lift door repair', 'Test linked asset work order', 'HIGH', 'OPEN', '2026-12-10', chairId, now, now).lastId;
    const voucherId = run(app.c.db, "INSERT INTO vouchers (voucher_no,vendor_name,payee_type,gross_paise,tds_paise,net_paise,description,invoice_no,paid_on,mode,expense_category,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      'VCH-ASSET-INT-01', 'Lift Test Vendor', 'OTHER', 2500000, 0, 2500000, 'Lift repair invoice', 'INV-ASSET-01', '2026-12-12', 'BANK', 'REPAIRS', 'APPROVED', chairId, now).lastId;
    run(app.c.db, "INSERT INTO voucher_work_order_links (voucher_id,work_order_id,linked_by,created_at) VALUES (?,?,?,?)", voucherId, workId, chairId, now);
    for (const [day,kind] of [['2026-12-11','Breakdown repair'],['2026-12-18','Breakdown repair']]) {
      run(app.c.db, "INSERT INTO asset_service_events (asset_id,work_order_id,service_on,service_type,cost_paise,downtime_hours,evidence_reference,recorded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        assetId, workId, day, kind, 1000000, 2.5, 'DOC-ASSET-INT-'+day, chairId, now);
    }
    const itemId = run(app.c.db, "INSERT INTO inventory_items (item_code,name,category,unit,minimum_stock_milli,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
      'INT-TEST-BELT', 'Lift drive belt', 'Lift', 'pcs', 1, chairId, now, now).lastId;
    run(app.c.db, "INSERT INTO inventory_movements (item_id,movement_type,quantity_delta_milli,movement_reference,evidence_reference,work_order_id,note,recorded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      itemId, 'ISSUE', -1500, 'INT-ISSUE-01', 'DOC-INT-ISSUE-01', workId, 'Issued to test lift repair', chairId, now);
    const page = await chair.get('/admin/asset-intelligence');
    assert.equal(page.status, 200);
    assert.match(page.text, /Asset cost &amp; reliability intelligence|Asset cost & reliability intelligence/);
    assert.match(page.text, /Intelligence Test Lift/);
    assert.match(page.text, /Repeat breakdown/);
    assert.match(page.text, /25,000/);
    assert.match(page.text, /20,000/);
    assert.match(page.text, /1\.5 units/);
    assert.equal((await member.get('/admin/asset-intelligence')).status, 403);
  });

  test('vendor register gives newcomers a fair, Marathi-first onboarding and audit-evidence playbook', async () => {
    const page = await chair.get('/admin/vendors');
    assert.equal(page.status, 200);
    assert.match(page.text, /FIRST TIME MANAGING A VENDOR\? START HERE/);
    assert.match(page.text, /विक्रेता व्यवस्थापन प्रथमच करत आहात/);
    assert.match(page.text, /not an appointment or spending approval/i);
    assert.match(page.text, /Declare interests/);
    assert.match(page.text, /Compare like with like/);
    assert.match(page.text, /Approve before commitment/);
    assert.match(page.text, /independent check/i);
    assert.match(page.text, /never store passwords, OTPs, bank login details/i);
    assert.match(page.text, /missing document is a follow-up item/i);
    assert.equal((await member.get('/admin/vendors')).status, 403);
  });

  test('vendor intelligence joins procurement, inspection, invoice, contract and voucher history without issuing an opaque score', async () => {
    const page = await chair.get('/admin/vendor-intelligence');
    assert.equal(page.status, 200);
    assert.match(page.text, /Vendor intelligence &amp; assurance|Vendor intelligence & assurance/);
    assert.match(page.text, /PO commitments/);
    assert.match(page.text, /Awaiting inspection/);
    assert.match(page.text, /Verified invoices/);
    assert.match(page.text, /Approved voucher history/);
    assert.match(page.text, /legacy name-match/i);
    assert.equal((await member.get('/admin/vendor-intelligence')).status, 403);
  });

  test('Society Intelligence Brain joins member requests, work orders, assets, inventory and contract actions with role protection', async () => {
    const page = await chair.get('/admin/society-brain');
    assert.equal(page.status, 200);
    assert.match(page.text, /Society Intelligence Brain/);
    assert.match(page.text, /Member-to-resolution journey/);
    assert.match(page.text, /Work delivery and resource trail/);
    assert.match(page.text, /Inventory below minimum/);
    assert.match(page.text, /Priority action queue/);
    assert.match(page.text, /never silently changes records/);
    assert.match(page.text, /<small>Brain<\/small>/);
    assert.match(page.text, /<small>My work<\/small>/);
    assert.equal((await member.get('/admin/society-brain')).status, 403);
  });
  test('financial control cockpit connects PO, accepted delivery, invoice, voucher and bank evidence without double counting', async () => {
    const page = await chair.get('/admin/finance-assurance');
    assert.equal(page.status, 200);
    assert.match(page.text, /Financial control cockpit/);
    assert.match(page.text, /PO commitments/);
    assert.match(page.text, /Accepted work/);
    assert.match(page.text, /Verified invoice settlement bridge/);
    assert.match(page.text, /Bank-matched voucher debits/);
    assert.match(page.text, /never add these columns together/);
    assert.match(page.text, /Committee action queue/);
    assert.equal((await member.get('/admin/finance-assurance')).status, 403);
  });
  test('signing out ends the session', async () => {
    const page = await chair.get('/admin');
    const res = await chair.post('/logout', { _csrf: csrfOf(page.text) });
    assert.equal(res.status, 303);
    assert.equal(res.location, '/login');
    const after = await chair.get('/admin');
    assert.equal(after.status, 303);
    assert.equal(after.location, '/login');
  });

  test('every signed-in route checks who may use it', () => {
    const unguarded = app.router.routes
      .filter((route) => !route.opts.public && route.handler.name !== 'postLogout')
      .filter((route) => !/requireUser\(|needFlat\(|ownDocument\(|readableDocument\(/.test(route.handler.toString()))
      .map((route) => `${route.method} ${route.re.source} (${route.handler.name || 'anonymous'})`);
    assert.deepEqual(unguarded, []);
  });
});
