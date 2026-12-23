import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const encode = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase());

function objectPath(endpoint, bucket, key) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Off-site backup endpoint must be a clean HTTPS URL without embedded credentials, query or fragment.');
  }
  const base = url.pathname.replace(/\/+$/, '');
  const suffix = [bucket, ...key.split('/')].map(encode).join('/');
  url.pathname = `${base}/${suffix}`;
  return url;
}

function signedHeaders({ method, url, body, store, now = new Date(), checksum }) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '') ;
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const headers = {
    'content-type': 'application/octet-stream',
    'host': url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (method === 'PUT') headers['x-amz-meta-hsms-sha256'] = checksum;
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((name) => `${name}:${String(headers[name]).trim()}\n`).join('');
  const signed = names.join(';');
  const canonicalRequest = [method, url.pathname, '', canonicalHeaders, signed, payloadHash].join('\n');
  const scope = `${date}/${store.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  const kDate = hmac(Buffer.from('AWS4' + store.secretAccessKey, 'utf8'), date);
  const kRegion = hmac(kDate, store.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${store.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`;
  return headers;
}

function validateStore(store) {
  if (!store?.endpoint || !store?.bucket || !store?.region || !store?.accessKeyId || !store?.secretAccessKey) {
    throw new Error('Off-site S3 backup storage is not fully configured.');
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(store.bucket)) throw new Error('Off-site backup bucket name is invalid.');
  if (!/^[A-Za-z0-9-]+$/.test(store.region)) throw new Error('Off-site backup region is invalid.');
  const prefix = String(store.prefix || 'hsms').replace(/^\/+|\/+$/g, '');
  if (prefix.split('/').some((part) => !part || part === '.' || part === '..' || !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error('Off-site backup prefix may contain only letters, numbers, underscores, hyphens and path separators.');
  }
  return prefix;
}

/**
 * Uploads an already encrypted HSMS backup to a private S3-compatible bucket, then HEAD-checks
 * its size and SHA-256 metadata. No plaintext society data or encryption passphrase is sent.
 */
export async function uploadBackupToS3({ file, store, fetchImpl = globalThis.fetch, now = new Date() }) {
  const prefix = validateStore(store);
  const bytes = await readFile(file);
  const checksum = sha256(bytes);
  const key = `${prefix}/${basename(file)}`;
  const url = objectPath(store.endpoint, store.bucket, key);

  const putHeaders = signedHeaders({ method: 'PUT', url, body: bytes, store, now, checksum });
  const put = await fetchImpl(url, { method: 'PUT', headers: putHeaders, body: bytes });
  if (!put.ok) throw new Error(`Off-site backup upload failed with HTTP ${put.status}.`);

  const empty = Buffer.alloc(0);
  const headHeaders = signedHeaders({ method: 'HEAD', url, body: empty, store, now });
  const head = await fetchImpl(url, { method: 'HEAD', headers: headHeaders });
  if (!head.ok) throw new Error(`Off-site backup verification failed with HTTP ${head.status}.`);
  const remoteBytes = Number(head.headers.get('content-length'));
  const remoteChecksum = head.headers.get('x-amz-meta-hsms-sha256');
  if (remoteBytes !== bytes.length || remoteChecksum !== checksum) {
    throw new Error('Off-site backup verification failed: remote size or SHA-256 metadata does not match.');
  }
  return { key, bytes: bytes.length, sha256: checksum };
}
