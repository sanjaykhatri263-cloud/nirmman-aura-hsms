import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Cryptographic helpers. The vault and the OTP/session secrets are all derived from one
 * 32-byte master key (HSMS_MASTER_KEY). Losing it makes the vault unreadable, so it must be
 * escrowed (see docs/operations.md).
 */

/**
 * Parses and checks the base64 master key from the environment.
 * @param {string|undefined} value
 * @returns {Buffer} 32-byte key
 */
export function parseMasterKey(value) {
  const key = Buffer.from(String(value ?? ''), 'base64');
  if (key.length !== 32) {
    throw new Error('HSMS_MASTER_KEY must be 32 random bytes encoded in base64. Generate one with: npm run keygen');
  }
  return key;
}

/** @returns {string} a new base64 master key */
export function generateMasterKey() {
  return randomBytes(32).toString('base64');
}

/**
 * Derives a purpose-specific 32-byte subkey so that one secret never serves two purposes.
 * @param {Buffer} master
 * @param {string} label e.g. 'vault', 'otp', 'receipt'
 * @returns {Buffer}
 */
export function deriveSubkey(master, label) {
  return createHmac('sha256', master).update(`hsms/v1/${label}`).digest();
}

/**
 * Short fingerprint stored in the database so a wrong master key is detected at startup.
 * @param {Buffer} master
 * @returns {string}
 */
export function keyFingerprint(master) {
  return deriveSubkey(master, 'fingerprint').subarray(0, 8).toString('hex');
}

/**
 * Encrypts a buffer with AES-256-GCM. Output layout: iv(12) | tag(16) | ciphertext.
 * @param {Buffer} key 32 bytes
 * @param {Buffer} plain
 * @returns {Buffer}
 */
export function encryptBuffer(key, plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

/**
 * Reverses encryptBuffer. Throws if the data was altered or the key is wrong.
 * @param {Buffer} key
 * @param {Buffer} blob
 * @returns {Buffer}
 */
export function decryptBuffer(key, blob) {
  if (blob.length < 28) throw new Error('Encrypted blob is too short');
  const decipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  decipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]);
}

/** @param {Buffer|string} data @returns {string} lowercase hex SHA-256 */
export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

/** @param {number} [bytes=32] @returns {string} URL-safe random token */
export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

/** @param {Buffer} key @param {string} message @returns {string} hex HMAC-SHA256 */
export function hmacHex(key, message) {
  return createHmac('sha256', key).update(message).digest('hex');
}

/**
 * Constant-time string comparison.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** @returns {string} six-digit numeric one-time code */
export function randomOtp() {
  return String(randomInt(0, 1000000)).padStart(6, '0');
}
