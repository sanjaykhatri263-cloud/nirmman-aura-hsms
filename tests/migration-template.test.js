import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { rm } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { generateMasterKey } from '../src/crypto.js';
import { run } from '../src/db.js';
import { parseImportCsv, previewFlatImport } from '../src/migration-core.js';
import { makeTempDir } from './helpers.js';

let dir;
let app;
let server;
let base;

async function signIn(identifier) {
  const cookies = new Map();
  const send = async (method, path, form) => {
    const headers = { origin: base };
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
    let body;
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(`${base}${path}`, { method, headers, body, redirect: 'manual' });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';').map((p) => p.trim());
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq);
      const value = decodeURIComponent(pair.slice(eq + 1));
      if (!value || attrs.some((a) => /^max-age=0$/i.test(a))) cookies.delete(name);
      else cookies.set(name, value);
    }
    const raw = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, raw, text: raw.toString('utf8') };
  };
  const beforeCount = app.c.notifier.memory.length;
  await send('POST', '/login', { identifier });
  const msg = app.c.notifier.memory[beforeCount];
  const code = /is (\d{6})\./.exec(msg.body)[1];
  const verified = await send('POST', '/login/code', { code });
  assert.equal(verified.status, 303);
  return { get: (path) => send('GET', path) };
}

before(async () => {
  dir = await makeTempDir('hsms-migration-tpl-');
  const config = loadConfig({
    NODE_ENV: 'test',
    HSMS_MASTER_KEY: generateMasterKey(),
    HSMS_DATA_DIR: dir,
    HSMS_PUBLIC_URL: 'http://127.0.0.1:0',
    NOTIFY_PROVIDER: 'memory',
    NOTIFY_DRY_RUN: '1',
  });
  app = createApp(config);
  run(
    app.c.db,
    "INSERT INTO users (name, email, role, active, created_at) VALUES ('Chair Sample', 'chair-tpl@example.test', 'CHAIRMAN', 1, '2026-01-01T00:00:00.000Z')",
  );
  run(
    app.c.db,
    "INSERT INTO users (name, email, role, active, created_at) VALUES ('Member Sample', 'member-tpl@example.test', 'MEMBER', 1, '2026-01-01T00:00:00.000Z')",
  );
  server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  app?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

test('migration CSV templates emit real UTF-8 BOM and CRLF line breaks and parse cleanly', async () => {
  const chair = await signIn('chair-tpl@example.test');
  const cases = [
    { path: '/admin/migration/template?entity=FLATS', headers: ['wing', 'number', 'floor', 'carpet_sqft', 'occupancy'] },
    {
      path: '/admin/migration/template?entity=FLATS&profile=india_register',
      headers: ['building', 'flat_no', 'floor_no', 'carpet_area_sqft', 'occupancy_status'],
    },
    { path: '/admin/migration/template?entity=MEMBERS', headers: ['wing', 'number', 'name', 'email', 'phone', 'relation'] },
    { path: '/admin/migration/template?entity=VENDORS', headers: ['name', 'category', 'contact_person', 'phone', 'email', 'notes'] },
    {
      path: '/admin/migration/template?entity=ASSETS',
      headers: ['name', 'category', 'location', 'installed_on', 'warranty_until', 'service_interval_months', 'vendor_name', 'notes'],
    },
  ];

  for (const item of cases) {
    const res = await chair.get(item.path);
    assert.equal(res.status, 200, item.path);
    assert.match(res.headers.get('content-type') ?? '', /^text\/csv; charset=utf-8/i);
    assert.equal(res.text.startsWith('\uFEFF'), true, `${item.path} must start with a real UTF-8 BOM`);
    assert.equal(res.text.includes('\\uFEFF'), false, `${item.path} must not contain literal \\uFEFF`);
    assert.equal(res.text.includes('\\r\\n'), false, `${item.path} must not contain literal \\r\\n`);
    assert.equal(res.text.includes('\r\n'), true, `${item.path} must contain real CRLF separator`);

    const parsed = parseImportCsv(res.text);
    assert.deepEqual(parsed.headers, item.headers, item.path);
    assert.equal(parsed.rowErrors.length, 0, item.path);
    assert.equal(parsed.records.length, 1, item.path);
  }

  const canonicalFlats = await chair.get('/admin/migration/template?entity=FLATS');
  assert.equal(previewFlatImport(canonicalFlats.text, []).ready, true);

  const indiaFlats = await chair.get('/admin/migration/template?entity=FLATS&profile=india_register');
  assert.equal(previewFlatImport(indiaFlats.text, [], { profileId: 'india_register' }).ready, true);
});

test('migration CSV templates enforce maintenance.manage permission', async () => {
  const member = await signIn('member-tpl@example.test');
  const res = await member.get('/admin/migration/template?entity=FLATS');
  assert.equal(res.status, 403);
});
