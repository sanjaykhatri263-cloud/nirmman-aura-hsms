import { appendAudit } from '../audit.js';
import { APP_VERSION } from '../config.js';
import { OTP_COOKIE, SESSION_COOKIE, endSession, isValidIdentifier, normalizeIdentifier, startLogin, verifyLoginCode } from '../auth.js';
import { one } from '../db.js';
import { badge, field, fmtDate, html, inr } from '../html.js';
import { HttpError, clearCookie, redirect, sendJson, setCookie } from '../http.js';
import { homeFor } from '../layout.js';
import { verifyReceiptToken } from '../ops.js';
import { UserError, flashRedirect, purposeLabel, render, text } from './common.js';

/** Public pages: sign-in by one-time code, sign-out, receipt verification and the health check. */

const LIMITS = new Map();
const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** Counts attempts per connection in a rolling window. Returns true once the limit is passed. */
function limited(ip, scope, max) {
  const now = Date.now();
  if (LIMITS.size > 5000) {
    for (const [key, entry] of LIMITS) if (entry.resetAt < now) LIMITS.delete(key);
  }
  const key = `${scope}:${ip}`;
  const entry = LIMITS.get(key);
  if (!entry || entry.resetAt < now) {
    LIMITS.set(key, { count: 1, resetAt: now + FIFTEEN_MINUTES });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

const ipOf = (r) => r.req.socket.remoteAddress || 'unknown';

function loginPage(r) {
  if (r.user) return redirect(r.res, homeFor(r.user));
  render(r, {
    title: 'Sign in',
    body: html`<section class="narrow">
      <h1>Sign in</h1>
      <p class="muted">Enter the email address or 10-digit mobile number the society office has on record. We will send a one-time code. If the contact is not registered, no code is sent.</p>
      <form class="form" method="post" action="/login">
        ${field({ label: 'Email address or mobile number', name: 'identifier', required: true, autocomplete: 'username', placeholder: 'you@example.com or 9876543210' })}
        <div class="actions"><button type="submit">Send login code</button></div>
      </form>
    </section>`,
  });
}

async function postLogin(r) {
  if (limited(ipOf(r), 'login', 20)) {
    throw new UserError('Too many attempts from this connection. Wait 15 minutes and try again.');
  }
  const identifier = text(r.fields.identifier, 254);
  if (!isValidIdentifier(normalizeIdentifier(identifier))) {
    throw new UserError('Enter the email address or the 10-digit mobile number the office has on record.');
  }
  const { challengeId } = await startLogin(
    { db: r.c.db, otpKey: r.c.keys.otp, notifier: r.c.notifier, societyName: r.c.society.name, now: Date.now() },
    identifier,
  );
  // The same message whether or not a code was sent, so the form cannot reveal who is registered.
  if (challengeId) setCookie(r.res, OTP_COOKIE, challengeId, { maxAge: 600, secure: r.c.config.cookieSecure });
  flashRedirect(r, '/login/code', 'info', 'If that contact is registered, a 6-digit code has been sent. It expires in 10 minutes.');
}

function codePage(r) {
  if (r.user) return redirect(r.res, homeFor(r.user));
  const pending = Boolean(r.cookies[OTP_COOKIE]);
  render(r, {
    title: 'Enter your code',
    body: html`<section class="narrow">
      <h1>Enter your code</h1>
      ${pending
        ? html`<p class="muted">Enter the 6-digit code we sent. It expires 10 minutes after it was sent, and you get five tries.</p>
          <form class="form" method="post" action="/login/code">
            <div class="field">
              <label for="f-code">6-digit code</label>
              <input id="f-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,8}" maxlength="8" required>
            </div>
            <div class="actions"><button type="submit">Sign in</button></div>
          </form>
          <p><a href="/login">Send a new code</a></p>`
        : html`<p>There is no code waiting for you. <a href="/login">Start again</a>.</p>`}
    </section>`,
  });
}

function postCode(r) {
  if (limited(ipOf(r), 'code', 30)) {
    throw new UserError('Too many attempts from this connection. Wait 15 minutes and try again.');
  }
  const challengeId = r.cookies[OTP_COOKIE];
  if (!challengeId) throw new UserError('Your login code is no longer valid. Request a new one.');
  const result = verifyLoginCode({ db: r.c.db, otpKey: r.c.keys.otp, now: Date.now() }, challengeId, r.fields.code);
  if (!result.ok) {
    if (result.reason === 'wrong') throw new UserError('That code is not right. Check it and try again.');
    clearCookie(r.res, OTP_COOKIE, { secure: r.c.config.cookieSecure });
    throw new UserError(result.reason === 'too_many' ? 'Too many wrong attempts. Request a new code.' : 'That code has expired. Request a new code.');
  }
  clearCookie(r.res, OTP_COOKIE, { secure: r.c.config.cookieSecure });
  setCookie(r.res, SESSION_COOKIE, result.token, { maxAge: 12 * 60 * 60, secure: r.c.config.cookieSecure });
  redirect(r.res, homeFor(result.user));
}

function postLogout(r) {
  endSession(r.c.db, r.cookies[SESSION_COOKIE]);
  appendAudit(r.c.db, { actorId: r.user.id, action: 'LOGOUT', entity: 'users', entityId: r.user.id });
  clearCookie(r.res, SESSION_COOKIE, { secure: r.c.config.cookieSecure });
  flashRedirect(r, '/login', 'info', 'You have signed out.');
}

/**
 * Anyone with a printed receipt can check it. Only the receipt number, date, amount and status are
 * shown. The member's name and flat are never shown here.
 */
function verifyReceipt(r) {
  if (limited(ipOf(r), 'verify', 60)) {
    throw new HttpError(429, 'Too many checks from this connection. Wait 15 minutes and try again.');
  }
  const no = r.params.no;
  const token = r.url.searchParams.get('t') ?? '';
  const p = one(r.c.db, 'SELECT receipt_no, amount_paise, received_on, mode, purpose, status FROM payments WHERE receipt_no = ?', no);
  const genuine = Boolean(p) && verifyReceiptToken(r.c.keys, no, token);
  const body = genuine
    ? html`<section class="narrow">
        <h1>Receipt verified ${badge('Genuine', 'good')}</h1>
        <dl class="kv">
          <dt>Society</dt><dd>${r.c.society.name}</dd>
          <dt>Receipt number</dt><dd>${p.receipt_no}</dd>
          <dt>Date received</dt><dd>${fmtDate(p.received_on)}</dd>
          <dt>Amount</dt><dd>${inr(p.amount_paise)}</dd>
          <dt>Mode</dt><dd>${p.mode}</dd>
          <dt>For</dt><dd>${purposeLabel(p.purpose)}</dd>
          <dt>Status</dt><dd>${p.status === 'BOUNCED'
            ? html`${badge('Reversed', 'bad')} The payment bounced after this receipt was issued. Do not treat it as paid.`
            : badge('Recorded and not reversed', 'good')}</dd>
        </dl>
        <p class="muted">This page shows no member details. It checks the receipt number, date, amount and status only.</p>
      </section>`
    : html`<section class="narrow">
        <h1>Receipt not verified</h1>
        <p>We could not match this receipt. Check that you opened the full link printed on the receipt. If it still does not match, contact the society office.</p>
      </section>`;
  render(r, { title: 'Receipt check', body });
}

function health(r) {
  one(r.c.db, 'SELECT 1 AS ok');
  sendJson(r.res, 200, { ok: true, version: APP_VERSION });
}

export function publicRoutes(router) {
  router
    .get('/', (r) => redirect(r.res, r.user ? homeFor(r.user) : '/login'), { public: true })
    .get('/login', loginPage, { public: true })
    .post('/login', postLogin, { public: true, back: '/login' })
    .get('/login/code', codePage, { public: true })
    .post('/login/code', postCode, { public: true, back: '/login/code' })
    .post('/logout', postLogout)
    .get('/verify/receipt/:no', verifyReceipt, { public: true })
    .get('/healthz', health, { public: true });
}
