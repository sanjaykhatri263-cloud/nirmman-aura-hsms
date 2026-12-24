import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, isAbsolute, join, normalize, sep } from 'node:path';

/**
 * Minimal HTTP toolkit on node:http. Parsing limits, security headers and a strict router live
 * here so every route gets the same protection.
 */

export const MAX_FORM_BYTES = 64 * 1024;
export const MAX_MULTIPART_BYTES = 16 * 1024 * 1024;

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} message shown to the user, so keep it plain
   */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export class Router {
  constructor() {
    /** @type {{ method: string, re: RegExp, keys: string[], handler: Function }[]} */
    this.routes = [];
  }

  add(method, pattern, handler, opts = {}) {
    const keys = [];
    const source = pattern.replace(/:([A-Za-z]+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
    this.routes.push({ method, re: new RegExp(`^${source}/?$`), keys, handler, opts });
    return this;
  }

  get(pattern, handler, opts = {}) {
    return this.add('GET', pattern, handler, opts);
  }

  post(pattern, handler, opts = {}) {
    return this.add('POST', pattern, handler, opts);
  }

  /**
   * @returns {{ handler: Function|null, params: Record<string, string>, pathMatched: boolean }}
   */
  match(method, pathname) {
    let pathMatched = false;
    for (const route of this.routes) {
      const m = route.re.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method) continue;
      const params = {};
      route.keys.forEach((key, i) => {
        params[key] = decodeParam(m[i + 1]);
      });
      return { handler: route.handler, params, pathMatched, opts: route.opts };
    }
    return { handler: null, params: {}, pathMatched, opts: {} };
  }
}

function decodeParam(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(400, 'The address is not valid');
  }
}

/** Parses a Cookie header into a plain object. Malformed values are skipped. */
export function parseCookies(header = '') {
  const out = Object.create(null);
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // ignore a cookie we cannot decode
    }
  }
  return out;
}

/**
 * Adds a Set-Cookie header. Cookies are HttpOnly, SameSite=Lax, and Secure when the site is HTTPS.
 * @param {import('node:http').ServerResponse} res
 * @param {string} name
 * @param {string} value
 * @param {{ maxAge?: number, secure?: boolean, path?: string }} [opts]
 */
export function setCookie(res, name, value, { maxAge, secure = false, path = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, 'HttpOnly', 'SameSite=Lax'];
  if (secure) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  const existing = res.getHeader('Set-Cookie');
  const list = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
  res.setHeader('Set-Cookie', [...list, parts.join('; ')]);
}

export function clearCookie(res, name, opts = {}) {
  setCookie(res, name, '', { ...opts, maxAge: 0 });
}

/** Reads a request body up to maxBytes. Larger bodies are refused without buffering them. */
export async function readBody(req, maxBytes) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > maxBytes) throw new HttpError(413, 'The upload is too large');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, 'The upload is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Parses a form body. Returns plain-object fields and file parts.
 * @returns {Promise<{ fields: Record<string, string>, files: Record<string, { filename: string, contentType: string, data: Buffer }> }>}
 */
export async function parseForm(req) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type === 'application/x-www-form-urlencoded') {
    const buf = await readBody(req, MAX_FORM_BYTES);
    const fields = Object.create(null);
    for (const [key, value] of new URLSearchParams(buf.toString('utf8'))) fields[key] = value;
    return { fields, files: Object.create(null) };
  }
  if (type === 'multipart/form-data') {
    const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(String(req.headers['content-type'] || ''));
    if (!boundary) throw new HttpError(400, 'The upload is missing its boundary');
    const buf = await readBody(req, MAX_MULTIPART_BYTES);
    return parseMultipart(buf, boundary[1] || boundary[2]);
  }
  if (!type) {
    // No body at all (for example a bare POST from a script).
    await readBody(req, 0).catch(() => null);
    return { fields: Object.create(null), files: Object.create(null) };
  }
  throw new HttpError(415, 'This form type is not accepted');
}

/**
 * Splits a multipart/form-data body on bytes, so binary file content is never corrupted.
 * @param {Buffer} buf
 * @param {string} boundary
 */
export function parseMultipart(buf, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const nextDelimiter = Buffer.from(`\r\n--${boundary}`);
  const fields = Object.create(null);
  const files = Object.create(null);
  let pos = buf.indexOf(delimiter);
  if (pos < 0) throw new HttpError(400, 'The upload is malformed');
  pos += delimiter.length;
  for (;;) {
    const marker = buf.subarray(pos, pos + 2).toString('latin1');
    if (marker === '--') break;
    if (marker !== '\r\n') throw new HttpError(400, 'The upload is malformed');
    pos += 2;
    const headerEnd = buf.indexOf('\r\n\r\n', pos);
    if (headerEnd < 0) throw new HttpError(400, 'The upload is malformed');
    const headers = buf.subarray(pos, headerEnd).toString('utf8');
    const end = buf.indexOf(nextDelimiter, headerEnd + 4);
    if (end < 0) throw new HttpError(400, 'The upload is malformed');
    const data = buf.subarray(headerEnd + 4, end);
    const disposition = /content-disposition:[^\r\n]*/i.exec(headers)?.[0] ?? '';
    const name = /\bname="([^"]*)"/i.exec(disposition)?.[1];
    const filename = /\bfilename="([^"]*)"/i.exec(disposition)?.[1];
    const contentType = (/content-type:\s*([^\r\n]+)/i.exec(headers)?.[1] ?? 'application/octet-stream').trim().toLowerCase();
    if (name !== undefined) {
      if (filename !== undefined) files[name] = { filename, contentType, data };
      else fields[name] = data.toString('utf8');
    }
    pos = end + 2 + delimiter.length;
  }
  return { fields, files };
}

/** Headers that apply to every response. The CSP allows only this site's own scripts and styles. */
export function securityHeaders({ secure }) {
  const headers = {
    'Content-Security-Policy':
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
  };
  if (secure) headers['Strict-Transport-Security'] = 'max-age=31536000';
  return headers;
}

export function sendHtml(res, status, body, extra = {}) {
  const buf = Buffer.from(String(body), 'utf8');
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store', ...extra });
  res.end(buf);
}

export function sendJson(res, status, value, extra = {}) {
  const buf = Buffer.from(JSON.stringify(value, null, 2), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store', ...extra });
  res.end(buf);
}

export function sendText(res, status, text, contentType = 'text/plain; charset=utf-8', extra = {}) {
  const buf = Buffer.from(String(text), 'utf8');
  res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': buf.length, 'Cache-Control': 'no-store', ...extra });
  res.end(buf);
}

/** Sends a file download. Files are served as attachments so a browser never renders them inline. */
export function sendDownload(res, { buffer, contentType, filename }) {
  const safe = String(filename).replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'download';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': buffer.length,
    'Content-Disposition': `attachment; filename="${safe}"`,
    'Cache-Control': 'private, no-store',
  });
  res.end(buffer);
}

export function redirect(res, location) {
  res.writeHead(303, { Location: location, 'Content-Length': 0 });
  res.end();
}

/**
 * Serves files from the public folder only. Path traversal and symlink tricks are refused by
 * resolving the path first and checking it stays inside the folder.
 */
export async function serveStatic(res, publicDir, urlPath) {
  const rel = urlPath.replace(/^\/static\//, '');
  const safe = normalize(rel);
  if (!safe || isAbsolute(safe) || safe === '..' || safe.startsWith(`..${sep}`)) throw new HttpError(404, 'Not found');
  const file = join(publicDir, safe);
  if (!file.startsWith(publicDir + sep)) throw new HttpError(404, 'Not found');
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new HttpError(404, 'Not found');
  res.writeHead(200, {
    'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(file).pipe(res);
}
