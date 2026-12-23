import { appendAudit } from './audit.js';
import { hmacHex, randomOtp, randomToken, safeEqual, sha256Hex } from './crypto.js';
import { many, one, run, transaction } from './db.js';

/**
 * Passwordless login by one-time code (email or mobile), sessions, CSRF and role policy.
 * Codes are stored only as HMACs. Sessions are stored only as SHA-256 hashes of random tokens.
 */

export const SESSION_COOKIE = 'hsms_session';
export const OTP_COOKIE = 'hsms_otp';
export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_WINDOW_MS = 15 * 60 * 1000;
export const OTP_MAX_PER_WINDOW = 5;

export const ADMIN_ROLES = ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR'];

/** Who may do what. Every privileged route checks one of these names. */
export const POLICY = {
  'admin.view': ADMIN_ROLES,
  'gate.view': ['GATE', ...ADMIN_ROLES],
  'gate.manage': ['GATE', ...ADMIN_ROLES],
  'gate.configure': ['CHAIRMAN', 'SECRETARY'],
  'billing.run': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'payment.record': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'approval.request': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'approval.decide': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'document.review': ['CHAIRMAN', 'SECRETARY'],
  'document.upload_society': ['CHAIRMAN', 'SECRETARY'],
  'flat.edit': ['CHAIRMAN', 'SECRETARY'],
  'user.manage': ['CHAIRMAN', 'SECRETARY'],
  'compliance.update': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'notice.publish': ['CHAIRMAN', 'SECRETARY'],
  'backup.run': ['CHAIRMAN', 'SECRETARY'],
  'backup.download': ['CHAIRMAN'],
  'audit.view': ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR'],
  'audit.observe': ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR'],
  'audit.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'audit.verify': ['CHAIRMAN', 'AUDITOR'],
  'export.view': ['CHAIRMAN', 'TREASURER', 'AUDITOR'],
  'voucher.manage': ['CHAIRMAN', 'TREASURER'],
  'bank.reconcile': ['CHAIRMAN', 'TREASURER'],
  'maintenance.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'utility.invoice.verify': ['CHAIRMAN', 'TREASURER'],
  'procurement.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'procurement.award': ['CHAIRMAN', 'TREASURER'],
  'procurement.declare': ['CHAIRMAN', 'SECRETARY', 'TREASURER', 'AUDITOR'],
  'contract.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'procurement.delivery.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'procurement.delivery.verify': ['CHAIRMAN', 'TREASURER'],
  'governance.manage': ['CHAIRMAN', 'SECRETARY'],
  'financial.close.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'financial.close.review': ['CHAIRMAN', 'AUDITOR'],
  'financial.close.reopen': ['CHAIRMAN'],
  'ledger.manage': ['CHAIRMAN', 'SECRETARY', 'TREASURER'],
  'ledger.review': ['CHAIRMAN', 'AUDITOR'],
};

// Permission policy is application security configuration, not mutable request state.
// Freeze both the map and every role list to prevent accidental runtime privilege changes.
for (const roles of Object.values(POLICY)) Object.freeze(roles);
Object.freeze(POLICY);

export function can(user, action) {
  return Boolean(user) && (POLICY[action] ?? []).includes(user.role);
}

/** Phone numbers become 10 digits; emails become lower case. Matches how users are stored. */
export function normalizeIdentifier(raw) {
  const s = String(raw ?? '').trim();
  if (s.includes('@')) return s.toLowerCase();
  let digits = s.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function isValidIdentifier(id) {
  if (id.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id) && id.length <= 254;
  return /^\d{10}$/.test(id);
}

const codeHash = (key, challengeId, identifier, code) => hmacHex(key, `${challengeId}|${identifier}|${code}`);

/**
 * Starts a login. The reply is the same whether or not the contact is registered, so the form
 * cannot be used to discover who is a member.
 * @param {{ db: object, otpKey: Buffer, notifier: object, societyName: string, now: number }} ctx
 * @param {string} identifierRaw
 * @returns {Promise<{ challengeId: string|null }>}
 */
export async function startLogin(ctx, identifierRaw) {
  const { db, otpKey, notifier, societyName, now } = ctx;
  const identifier = normalizeIdentifier(identifierRaw);
  if (!isValidIdentifier(identifier)) return { challengeId: null };
  const user = one(db, 'SELECT id FROM users WHERE active = 1 AND (phone = ? OR email = ?)', identifier, identifier);
  const recent = one(db, 'SELECT COUNT(*) AS n FROM otp_challenges WHERE identifier = ? AND created_at > ?', identifier, now - OTP_WINDOW_MS).n;
  if (!user || recent >= OTP_MAX_PER_WINDOW) return { challengeId: null };

  const challengeId = randomToken(16);
  const code = randomOtp();
  run(
    db,
    'INSERT INTO otp_challenges (id, identifier, code_hash, expires_at, attempts, consumed, created_at) VALUES (?, ?, ?, ?, 0, 0, ?)',
    challengeId,
    identifier,
    codeHash(otpKey, challengeId, identifier, code),
    now + OTP_TTL_MS,
    now,
  );
  const isEmail = identifier.includes('@');
  await notifier.send({
    key: `otp:${challengeId}`,
    channel: isEmail ? 'email' : 'sms',
    to: identifier,
    template: 'login_code',
    subject: `Your ${societyName} login code`,
    body: `Your login code for ${societyName} is ${code}. It expires in 10 minutes. Never share this code.`,
    transactional: true,
  });
  return { challengeId };
}

/**
 * Checks a code. On success the challenge is used up, a session is created and the user is returned.
 * @returns {{ ok: true, user: object, token: string, csrf: string } | { ok: false, reason: 'expired'|'wrong'|'too_many' }}
 */
export function verifyLoginCode(ctx, challengeId, codeRaw) {
  const { db, otpKey, now } = ctx;
  const code = String(codeRaw ?? '').replace(/\s/g, '');
  return transaction(db, () => {
    const ch = one(db, 'SELECT * FROM otp_challenges WHERE id = ?', challengeId);
    if (!ch || ch.consumed || ch.expires_at < now) return { ok: false, reason: 'expired' };
    if (ch.attempts >= OTP_MAX_ATTEMPTS) {
      run(db, 'UPDATE otp_challenges SET consumed = 1 WHERE id = ?', challengeId);
      return { ok: false, reason: 'too_many' };
    }
    run(db, 'UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?', challengeId);
    const expected = codeHash(otpKey, challengeId, ch.identifier, code);
    if (!safeEqual(expected, ch.code_hash)) return { ok: false, reason: 'wrong' };

    const user = one(db, "SELECT id, name, CASE WHEN EXISTS (SELECT 1 FROM gate_operators go WHERE go.user_id = users.id AND go.active = 1) THEN 'GATE' ELSE users.role END AS role, flat_id FROM users WHERE active = 1 AND (phone = ? OR email = ?)", ch.identifier, ch.identifier);
    if (!user) return { ok: false, reason: 'expired' };
    run(db, 'UPDATE otp_challenges SET consumed = 1 WHERE id = ?', challengeId);
    run(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', new Date(now).toISOString(), user.id);
    const session = createSession(db, user.id, now);
    appendAudit(db, { actorId: user.id, action: 'LOGIN', entity: 'users', entityId: user.id, payload: { role: user.role }, ts: new Date(now).toISOString() });
    return { ok: true, user, ...session };
  });
}

export function createSession(db, userId, now) {
  const token = randomToken(32);
  const csrf = randomToken(24);
  run(
    db,
    'INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    sha256Hex(token),
    userId,
    csrf,
    now,
    now + SESSION_IDLE_MS,
  );
  return { token, csrf };
}

/**
 * Looks up the session for a cookie token. Slides the expiry when the session is in use.
 * @returns {{ user: { id: number, name: string, role: string, flat_id: number|null }, csrf: string }|null}
 */
export function loadSession(db, token, now) {
  if (!token) return null;
  const row = one(
    db,
    `SELECT s.token_hash, s.csrf, s.expires_at, u.id, u.name,
            CASE WHEN EXISTS (SELECT 1 FROM gate_operators go WHERE go.user_id = u.id AND go.active = 1) THEN 'GATE' ELSE u.role END AS role,
            u.flat_id, u.active
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    sha256Hex(token),
  );
  if (!row) return null;
  if (row.expires_at < now || !row.active) {
    run(db, 'DELETE FROM sessions WHERE token_hash = ?', row.token_hash);
    return null;
  }
  if (row.expires_at - now < SESSION_IDLE_MS / 2) {
    run(db, 'UPDATE sessions SET expires_at = ? WHERE token_hash = ?', now + SESSION_IDLE_MS, row.token_hash);
  }
  return { user: { id: row.id, name: row.name, role: row.role, flat_id: row.flat_id }, csrf: row.csrf };
}

export function endSession(db, token) {
  if (token) run(db, 'DELETE FROM sessions WHERE token_hash = ?', sha256Hex(token));
}

/** Removes expired sessions and old login challenges. Run daily. */
export function cleanupAuth(db, now) {
  const sessions = run(db, 'DELETE FROM sessions WHERE expires_at < ?', now).changes;
  const challenges = run(db, 'DELETE FROM otp_challenges WHERE created_at < ?', now - 24 * 60 * 60 * 1000).changes;
  return { sessions, challenges };
}

export function activeRoles(db) {
  return many(db, 'SELECT role, COUNT(*) AS n FROM users WHERE active = 1 GROUP BY role');
}
