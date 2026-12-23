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
    title: 'A-to-Z सोसायटी व्यवस्थापन · सुरक्षित लॉगिन',
    body: html`<section class="page-heading">
      <p class="eyebrow">NIRMMAN AURA · A-TO-Z HOUSING SOCIETY MANAGEMENT</p>
      <h1 data-en="Every society task. Clear from start to evidence." data-mr="सोसायटीचे प्रत्येक काम — सुरुवातीपासून पुराव्यापर्यंत स्पष्ट.">सोसायटीचे प्रत्येक काम — सुरुवातीपासून पुराव्यापर्यंत स्पष्ट.</h1>
      <p class="muted" data-en="A Marathi-first society operations platform that connects people, money, decisions and evidence—from daily requests to year-end review." data-mr="लोक, आर्थिक व्यवहार, निर्णय आणि पुरावे यांना जोडणारे मराठी-प्रथम सोसायटी व्यवस्थापन — दैनंदिन विनंत्यांपासून वर्षअखेरच्या तपासणीपर्यंत.">A-to-Z सोसायटी व्यवस्थापन—मराठीमध्ये, तुमच्या स्वतःच्या डिजिटल मेंटॉरसह. दैनंदिन कामकाज आणि मेंटेनन्स बिलिंगपासून नोंदी, प्रशासन आणि वार्षिक ऑडिटच्या तयारीपर्यंत.</p>
      <p class="muted" data-en="A practical workspace for first-time committee members and experienced professionals alike." data-mr="पहिल्यांदा समितीत आलेल्या सदस्यांपासून अनुभवी पदाधिकाऱ्यांपर्यंत—प्रत्येकासाठी सोपे आणि स्पष्ट कामकाज.">पहिल्यांदा समितीत आलेल्या सदस्यांपासून अनुभवी पदाधिकाऱ्यांपर्यंत—प्रत्येकासाठी सोपे आणि स्पष्ट कामकाज.</p>
    </section>
    <section class="grid-cards" aria-label="Platform pillars">
      <article class="card">
        <h2 data-en="One connected evidence trail" data-mr="पुराव्यांची एकसंध साखळी">पुराव्यांची एकसंध साखळी</h2>
        <p data-en="Keep vouchers, bills, approvals, reconciliations, supporting evidence and open exceptions connected—so year-end is a review, not a rescue mission." data-mr="व्हाउचर, बिले, मंजुरी, ताळमेळ, आधारभूत पुरावे आणि प्रलंबित अपवाद यांची जोडलेली नोंद ठेवा—म्हणजे वर्षअखेरची तयारी शेवटच्या क्षणाची धावपळ ठरणार नाही.">व्हाउचर, बिले, मंजुरी, ताळमेळ, आधारभूत पुरावे आणि प्रलंबित अपवाद यांची जोडलेली नोंद ठेवा—म्हणजे वर्षअखेरची तयारी शेवटच्या क्षणाची धावपळ ठरणार नाही.</p>
      </article>
      <article class="card">
        <h2 data-en="Confident, even on day one" data-mr="पहिल्या दिवसापासून आत्मविश्वास">पहिल्या दिवसापासून आत्मविश्वास</h2>
        <p data-en="Clear work queues, simple language, named owners, next steps and evidence prompts help people act confidently without needing an accounting background." data-mr="सोप्या सूचना, कामांची स्पष्ट यादी, जबाबदार व्यक्ती, पुढची कृती आणि पुराव्याची आठवण—अकाउंटिंगचा पूर्वानुभव नसतानाही काम पुढे नेता येते.">सोप्या सूचना, कामांची स्पष्ट यादी, जबाबदार व्यक्ती, पुढची कृती आणि पुराव्याची आठवण—अकाउंटिंगचा पूर्वानुभव नसतानाही काम पुढे नेता येते.</p>
      </article>
      <article class="card">
        <h2 data-en="A guide when you need one" data-mr="गरजेनुसार वैयक्तिक मार्गदर्शन">गरजेनुसार वैयक्तिक मार्गदर्शन</h2>
        <p data-en="A Marathi 30-day journey, step-by-step handholding, practical tips and common-mistake alerts. Each member can switch guidance layers on or off for their own account." data-mr="मराठीतील ३० दिवसांचा मार्गदर्शित प्रवास, पाऊलोपाऊल मदत, उपयुक्त टिप्स आणि सामान्य चुकांबाबत सूचना. प्रत्येक सदस्य स्वतःच्या खात्यात हे मार्गदर्शन स्वतंत्रपणे सुरू किंवा बंद करू शकतो.">मराठीतील ३० दिवसांचा मार्गदर्शित प्रवास, पाऊलोपाऊल मदत, उपयुक्त टिप्स आणि सामान्य चुकांबाबत सूचना. प्रत्येक सदस्य स्वतःच्या खात्यात हे मार्गदर्शन स्वतंत्रपणे सुरू किंवा बंद करू शकतो.</p>
      </article>
    </section>
    <section class="narrow panel">
      <h2 data-en="Secure society sign-in" data-mr="सोसायटीचे सुरक्षित लॉगिन">सोसायटीचे सुरक्षित लॉगिन</h2>
      <p class="muted" data-en="Use the email address or 10-digit mobile number registered with the society office. We will send a one-time code." data-mr="सोसायटी कार्यालयात नोंदवलेला ईमेल पत्ता किंवा १० अंकी मोबाईल नंबर टाका. तुम्हाला एकदाच वापरता येणारा कोड पाठवला जाईल.">सोसायटी कार्यालयात नोंदवलेला ईमेल पत्ता किंवा १० अंकी मोबाईल नंबर टाका. तुम्हाला एकदाच वापरता येणारा कोड पाठवला जाईल.</p>
      <form class="form" method="post" action="/login">
        ${field({ label: 'ईमेल किंवा नोंदणीकृत १० अंकी मोबाईल नंबर', name: 'identifier', required: true, autocomplete: 'username', placeholder: 'you@example.com किंवा 9876543210' })}
        <div class="actions"><button type="submit">सुरक्षित लॉगिन कोड पाठवा</button></div>
      </form>
      <p class="muted" data-en="Your data remains within the society's own system. Access depends on your assigned role." data-mr="तुमच्या नोंदी सोसायटीच्या स्वतःच्या प्रणालीत राहतात. उपलब्ध सुविधा तुमच्या अधिकृत भूमिकेनुसार असतात.">तुमच्या नोंदी सोसायटीच्या स्वतःच्या प्रणालीत राहतात. उपलब्ध सुविधा तुमच्या अधिकृत भूमिकेनुसार असतात.</p>
    </section>
    <section class="panel">
      <h2 data-en="A promise built on evidence, not slogans" data-mr="घोषणांपेक्षा पुराव्यावर आधारलेले कामकाज">घोषणांपेक्षा पुराव्यावर आधारलेले कामकाज</h2>
      <p data-en="The system helps maintain audit discipline through linked records, reconciliations, approvals, evidence and independent review. Statutory applicability, legal interpretation and filing deadlines still require confirmation by the society's qualified CA or co-operative-law professional. No software can promise a 100% audit outcome." data-mr="जोडलेल्या नोंदी, ताळमेळ, मंजुरी, पुरावे आणि स्वतंत्र तपासणी यांच्या मदतीने प्रणाली ऑडिट शिस्त राखण्यास मदत करते. कायद्याची लागूता, अर्थ लावणे आणि वैधानिक मुदती यांची सोसायटीच्या पात्र CA किंवा सहकार-कायदा तज्ज्ञाकडून पुष्टी आवश्यक आहे. कोणतेही सॉफ्टवेअर १००% ऑडिट निकालाची हमी देऊ शकत नाही.">जोडलेल्या नोंदी, ताळमेळ, मंजुरी, पुरावे आणि स्वतंत्र तपासणी यांच्या मदतीने प्रणाली ऑडिट शिस्त राखण्यास मदत करते. कायद्याची लागूता, अर्थ लावणे आणि वैधानिक मुदती यांची सोसायटीच्या पात्र CA किंवा सहकार-कायदा तज्ज्ञाकडून पुष्टी आवश्यक आहे. कोणतेही सॉफ्टवेअर १००% ऑडिट निकालाची हमी देऊ शकत नाही.</p>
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
