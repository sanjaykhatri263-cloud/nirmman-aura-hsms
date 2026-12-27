#!/usr/bin/env node
/**
 * Audits the generated public static demo after build-demo.js.
 * Checks local navigation/assets, demo safety markers and non-submitting forms.
 * This is a deterministic smoke audit, not a browser visual test or security certification.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] || 'demo-site');
const failures = [];
const files = readdirSync(root, { recursive: true })
  .map((name) => String(name))
  .filter((name) => name.endsWith('.html'))
  .map((name) => join(root, name));

function fail(file, message) {
  failures.push(`${relative(root, file)}: ${message}`);
}

function localTarget(file, raw) {
  const value = raw.trim().replace(/&amp;/g, '&');
  if (!value || /^(#|mailto:|tel:|javascript:|data:|blob:)/i.test(value)) return null;
  let url;
  try {
    url = new URL(value, 'https://demo.invalid/' + relative(root, dirname(file)).split(sep).join('/') + '/');
  } catch {
    return null;
  }
  if (url.origin !== 'https://demo.invalid') return null;
  let target = resolve(root, '.' + decodeURIComponent(url.pathname).replace(/^\//, '/'));
  if (target !== root && !target.startsWith(root + sep)) {
    fail(file, `path escapes demo root: ${raw}`);
    return null;
  }
  if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
  if (!existsSync(target) && !extname(target)) target = join(target, 'index.html');
  return target;
}

if (!existsSync(root) || !statSync(root).isDirectory()) {
  console.error(`Demo output folder not found: ${root}`);
  process.exit(1);
}
if (!existsSync(join(root, 'index.html'))) {
  console.error('Demo landing page is missing.');
  process.exit(1);
}
if (!files.length) {
  console.error('No generated HTML pages were found.');
  process.exit(1);
}

const manifestPath = join(root, 'manifest.webmanifest');
const workerPath = join(root, 'service-worker.js');
if (!existsSync(manifestPath) || !existsSync(workerPath)) {
  console.error('Installable demo manifest or service worker is missing.');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.start_url !== '/' || manifest.scope !== '/' || manifest.display !== 'standalone') {
  failures.push('manifest.webmanifest: invalid start_url, scope or display mode');
}
for (const [size, filename] of [['192x192', 'icon-192.png'], ['512x512', 'icon-512.png']]) {
  const icon = manifest.icons?.find((item) => item.sizes === size && item.type === 'image/png');
  const iconPath = join(root, filename);
  if (!icon || icon.src !== '/' + filename || !existsSync(iconPath)) failures.push('manifest.webmanifest: missing ' + size + ' PNG icon');
  else if (!readFileSync(iconPath).subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) failures.push(filename + ': invalid PNG signature');
}
if (!/addEventListener\(["']fetch["']/.test(readFileSync(workerPath, 'utf8'))) failures.push('service-worker.js: fetch handler is missing');
const landingHtml = readFileSync(join(root, 'index.html'), 'utf8');
if (!/rel=["']manifest["']/.test(landingHtml) || !/data-install-app/.test(landingHtml) || !/demo-pwa\.js/.test(landingHtml)) {
  failures.push('index.html: manifest, install control or PWA script is missing');
}

let checkedLinks = 0;
for (const file of files) {
  const html = readFileSync(file, 'utf8');
  const isLanding = file === join(root, 'index.html');
  if (!/name=["']robots["'] content=["']noindex,nofollow["']/i.test(html)) fail(file, 'missing noindex/nofollow marker');
  if (isLanding) {
    if (!/Demo only:/.test(html)) fail(file, 'landing page does not identify itself as a sample demo');
  } else if (/name=["']clearblock-sandbox["'] content=["']synthetic-local-only["']/i.test(html)) {
    if (!/Sample workspace\./.test(html) || !/No real data or external messages/.test(html)) fail(file, 'interactive sandbox is missing its synthetic-only notice');
    if (!/sandbox\/app\.js/.test(html)) fail(file, 'interactive sandbox application script is missing');
    if (!/browser only/.test(html)) fail(file, 'interactive sandbox storage boundary is missing');
  } else {
    if (!/Sample workspace\./.test(html)) fail(file, 'missing synthetic-data notice');
    if (!/demo\.js/.test(html)) fail(file, 'missing static demo interaction guard');
  }
  if (/<form\b[^>]*\baction=["']https?:/i.test(html)) fail(file, 'form posts to an external URL');
  if (/<form\b[^>]*\baction=["'](?!#)/i.test(html)) fail(file, 'form action is not disabled in the static demo');

  for (const match of html.matchAll(/\b(href|src)=["']([^"']+)["']/gi)) {
    const [, attr, raw] = match;
    const target = localTarget(file, raw);
    if (!target) continue;
    checkedLinks += 1;
    if (!existsSync(target) || !statSync(target).isFile()) {
      fail(file, `broken local ${attr}: ${raw}`);
    }
  }
}

if (failures.length) {
  console.error(`Public demo audit failed: ${failures.length} issue(s) across ${files.length} HTML pages.`);
  for (const issue of failures.slice(0, 100)) console.error(`- ${issue}`);
  if (failures.length > 100) console.error(`... and ${failures.length - 100} more`);
  process.exit(1);
}
console.log(`Public demo audit passed: ${files.length} HTML pages and ${checkedLinks} local links/assets checked; safety markers present and forms disabled.`);
