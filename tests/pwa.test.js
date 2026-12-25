import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { generateMasterKey } from '../src/crypto.js';
import { makeTempDir } from './helpers.js';

let app;
let server;
let base;

before(async () => {
  const dir = await makeTempDir('clearblock-pwa-');
  const env = {
    HSMS_DATA_DIR: dir,
    HSMS_MASTER_KEY: generateMasterKey(),
    BACKUP_PASSPHRASE: 'PWA test passphrase, long enough',
    NOTIFY_PROVIDER: 'memory',
    NOTIFY_DRY_RUN: '0',
  };
  app = createApp(loadConfig(env));
  server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  app.close();
});

describe('installable app delivery', () => {
  test('serves a standalone manifest with a correct manifest MIME type', async () => {
    const response = await fetch(`${base}/static/manifest.webmanifest`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/manifest\+json/);
    const manifest = await response.json();
    assert.equal(manifest.name, 'ClearBlock — Nirmman Aura');
    assert.equal(manifest.start_url, '/login');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.display, 'standalone');
    assert.deepEqual(manifest.icons.map((icon) => icon.sizes).sort(), ['192x192', '512x512']);
    assert.ok(manifest.icons.every((icon) => icon.type === 'image/svg+xml' && icon.purpose === 'any'));
    for (const icon of manifest.icons) {
      const asset = await fetch(new URL(icon.src, base));
      assert.equal(asset.status, 200, `icon should be served: ${icon.src}`);
      assert.match(asset.headers.get('content-type'), /image\/svg\+xml/);
      assert.match(await asset.text(), /<svg/);
    }
  });

  test('serves the worker at the origin root with an explicit root scope', async () => {
    const response = await fetch(`${base}/service-worker.js`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
    assert.equal(response.headers.get('service-worker-allowed'), '/');
    assert.match(response.headers.get('cache-control'), /no-cache/);
    const worker = await response.text();
    assert.match(worker, /STATIC_ASSETS/);
    assert.ok(worker.includes('/static/clearblock-icon-192.svg'));
    assert.ok(worker.includes('/static/clearblock-icon-512.svg'));
    for (const asset of ['/static/app.css', '/static/app.js', '/static/clearblock-mark.svg', '/static/clearblock-icon-192.svg', '/static/clearblock-icon-512.svg']) {
      const assetResponse = await fetch(new URL(asset, base));
      assert.equal(assetResponse.status, 200, `public cache asset should be served: ${asset}`);
    }
    assert.match(worker, /\/static\/app\.css/);
    assert.match(worker, /\/static\/app\.js/);
    assert.match(worker, /if \(url\.origin !== self\.location\.origin \|\| !STATIC_ASSETS\.has\(url\.pathname\)\) return/);
    assert.doesNotMatch(worker, /\/api\//);
    assert.doesNotMatch(worker, /caches\.match\(request\).*navigation/s);
  });

  test('keeps the worker outside the authenticated route and confirms CSP permits only same-origin workers', async () => {
    const response = await fetch(`${base}/login`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /worker-src 'self'/);
    assert.match(response.headers.get('content-security-policy'), /manifest-src 'self'/);
    const page = await response.text();
    assert.ok(page.includes('manifest.webmanifest'));
    assert.match(page, /data-pwa-install/);
    assert.match(page, /data-ios-install-hint/);
    assert.match(page, /data-android-install-hint/);
    const clientScript = await fetch(`${base}/static/app.js`);
    assert.equal(clientScript.status, 200);
    const clientCode = await clientScript.text();
    assert.match(clientCode, /beforeinstallprompt/);
    assert.match(clientCode, /data-android-install-hint/);
    assert.match(clientCode, /Install app or Add to Home screen/);
    assert.match(clientCode, /display-mode: standalone/);
    assert.ok(clientCode.includes('navigator.serviceWorker.register'));
  });
});
