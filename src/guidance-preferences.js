import { appendAudit } from './audit.js';
import { getMeta, setMeta } from './db.js';
import { html } from './html.js';
import { flashRedirect, render, requireUser, text, UserError } from './pages/common.js';

const SETTINGS = {
  handholding: { label: 'पाऊलोपाऊल handholding', detail: 'काम का करायचे, कुठे करायचे आणि पुढे काय करायचे हे सोप्या भाषेत दाखवा.' },
  tips: { label: 'Tips & practical hints', detail: 'उपयुक्त सूचना आणि काम करताना लक्षात ठेवण्याच्या गोष्टी दाखवा.' },
  traps: { label: 'Tricks, traps & common mistakes', detail: 'सामान्य चुका, जोखीम आणि टाळावयाचे सापळे दाखवा.' },
};

export function indiaDateString(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function userKey(userId, name) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new UserError('वापरकर्ता ओळख पडताळता आली नाही.');
  return `guidance_user_${id}_${name}`;
}

function validCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function mentorGuidanceState(db, userId, todayString = indiaDateString()) {
  if (!validCalendarDate(todayString)) throw new UserError('मार्गदर्शक दिनांक वैध नाही.');
  const enabledKey = userKey(userId, 'mentor_enabled');
  const startKey = userKey(userId, 'mentor_start_date');
  let enabled = getMeta(db, enabledKey);
  let start = getMeta(db, startKey);
  if (enabled === null) { enabled = '1'; setMeta(db, enabledKey, enabled); }
  if (start === null) { start = todayString; setMeta(db, startKey, start); }
  if (!validCalendarDate(start)) throw new UserError('Mentor चा प्रारंभ दिनांक तपासणे आवश्यक आहे.');
  const startDate = new Date(start + 'T00:00:00Z');
  const today = new Date(todayString + 'T00:00:00Z');
  const elapsed = Math.floor((today - startDate) / 86400000);
  const day = Number.isFinite(elapsed) ? elapsed + 1 : 1;
  return { enabled: enabled === '1', start, day, remaining: Math.max(0, 30 - day + 1), expired: day > 30 };
}

export function setMentorGuidanceEnabled(db, userId, enabled, todayString = indiaDateString()) {
  if (typeof enabled !== 'boolean') throw new UserError('Mentor सुरू किंवा बंद निवडा.');
  if (!validCalendarDate(todayString)) throw new UserError('मार्गदर्शक दिनांक वैध नाही.');
  const state = mentorGuidanceState(db, userId, todayString);
  setMeta(db, userKey(userId, 'mentor_enabled'), enabled ? '1' : '0');
  if (enabled && state.expired) setMeta(db, userKey(userId, 'mentor_start_date'), todayString);
  return mentorGuidanceState(db, userId, todayString);
}

export function guidancePreferences(db, userId) {
  const result = {};
  for (const [name] of Object.entries(SETTINGS)) {
    const key = userKey(userId, `${name}_enabled`);
    let value = getMeta(db, key);
    if (value === null) { value = '1'; setMeta(db, key, value); }
    result[name] = value === '1';
  }
  return result;
}

export function setGuidancePreference(db, name, enabled, userId) {
  if (!Object.hasOwn(SETTINGS, name) || typeof enabled !== 'boolean') throw new UserError('मार्गदर्शन सेटिंग निवडा.');
  setMeta(db, userKey(userId, `${name}_enabled`), enabled ? '1' : '0');
  return enabled;
}

/** One-click experience preset. It changes guidance visibility, never operational records or permissions. */
export function setGuidanceMode(db, mode, userId) {
  if (!['INDEPENDENT', 'GUIDED'].includes(mode)) throw new UserError('काम करण्याची पद्धत निवडा.');
  const enabled = mode === 'GUIDED';
  setMentorGuidanceEnabled(db, userId, enabled);
  for (const name of Object.keys(SETTINGS)) setGuidancePreference(db, name, enabled, userId);
  return { mode, enabled };
}

function update(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const key = text(r.fields.key, 24);
  const value = text(r.fields.value, 16);
  const enabled = value === 'ON';
  if (key === 'mode') {
    if (!['INDEPENDENT', 'GUIDED'].includes(value)) throw new UserError('काम करण्याची पद्धत निवडा.');
    setGuidanceMode(db, value, r.user.id);
  } else {
    if (!['ON', 'OFF'].includes(value)) throw new UserError('सुरू किंवा बंद यापैकी एक पर्याय निवडा.');
    if (key === 'mentor') setMentorGuidanceEnabled(db, r.user.id, enabled);
    else setGuidancePreference(db, key, enabled, r.user.id);
  }
  appendAudit(db, { actorId: r.user.id, action: 'GUIDANCE_PREFERENCE_CHANGED', entity: 'user_preferences', entityId: `user:${r.user.id}:${key}`, payload: { setting: key, enabled: key === 'mode' ? value === 'GUIDED' : enabled, mode: key === 'mode' ? value : null, scope: 'individual_user' } });
  flashRedirect(r, '/admin/guidance-settings', 'ok', 'तुमचे वैयक्तिक मार्गदर्शन प्राधान्य जतन केले. इतर सदस्यांच्या सेटिंग्ज बदललेल्या नाहीत.');
}

function page(r) {
  requireUser(r, 'admin.view');
  const preferences = guidancePreferences(r.c.db, r.user.id);
  const mentor = mentorGuidanceState(r.c.db, r.user.id);
  const rows = [
    { key: 'mentor', label: 'वैयक्तिक समिती Mentor', detail: 'पहिल्या ३० दिवसांचा मराठी मार्गदर्शित प्रवास आणि आजचा फोकस.', enabled: mentor.enabled },
    ...Object.entries(SETTINGS).map(([key, setting]) => ({ key, ...setting, enabled: preferences[key] })),
  ];
  const independent = !mentor.enabled && Object.values(preferences).every(value => !value);\n  render(r, { title: 'मार्गदर्शन प्राधान्ये', body: html`
    <header class="page-heading"><p class="eyebrow">AURA · YOUR EXPERIENCE, YOUR CHOICE</p><h1>माझी मार्गदर्शन प्राधान्ये</h1>
      <p class="muted">ही सेटिंग फक्त तुमच्या खात्यास लागू आहे. नवीन सदस्यांसाठी सोपे मार्गदर्शन; अनुभवी सदस्यांसाठी स्वच्छ, कमी गोंधळाचा workspace. प्रत्येक स्तर स्वतंत्रपणे सुरू किंवा बंद करा.</p>
      <div class="actions"><a class="button-link" href="/admin/committee-mentor">Mentor उघडा ↗</a><a class="button-link" href="/admin/committee-companion">समिती कृती साथी ↗</a></div></header>
    <section class="panel guidance-mode-panel"><p class="eyebrow">YOUR WORK STYLE · तुमची कामाची पद्धत</p><h2>Choose your working mode</h2><p>तुम्हाला हवे तेवढे मार्गदर्शन निवडा. अनुभवी वापरकर्ते सर्व prompts बंद करून थेट काम करू शकतात; गरज पडल्यास पुन्हा मार्गदर्शन सुरू करता येते.</p><div class="guidance-mode-grid">
      <article class="guidance-mode-card"><h3>Independent Mode</h3><p><strong>All guidance off.</strong> Mentor, step-by-step handholding, tips and common-trap prompts are hidden. Core workspaces, records, alerts, approvals and audit trails remain available.</p><form method="post" action="/admin/guidance-settings/update"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="key" value="mode"><input type="hidden" name="value" value="INDEPENDENT"><button type="submit" class="${independent ? 'button-secondary' : ''}" ${independent ? 'disabled' : ''}>${independent ? 'Independent Mode is on' : 'Switch to Independent Mode'}</button></form></article>
      <article class="guidance-mode-card"><h3>Guided Mode</h3><p>Restore the personal Mentor, step-by-step help, practical tips and common-mistake prompts for a more supported experience.</p><form method="post" action="/admin/guidance-settings/update"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="key" value="mode"><input type="hidden" name="value" value="GUIDED"><button type="submit" class="${!independent ? 'button-secondary' : ''}" ${!independent ? 'disabled' : ''}>Restore Guided Mode</button></form></article>
    </div><p class="muted">This is a personal display preference. It does not change permissions, remove records or disable audit controls.</p></section>
    <section class="panel"><h2>Fine-tune individual guidance</h2><p>ही सेटिंग फक्त मार्गदर्शन किती दिसेल ते नियंत्रित करते. आर्थिक नोंदी, कागदपत्रे, audit trail, जबाबदाऱ्या आणि पुरावे delete होत नाहीत.</p>
      ${rows.map(item => html`<article class="panel panel-nested"><div class="actions"><div><h3>${item.label}</h3><p class="muted">${item.detail}</p></div><span class="badge ${item.enabled ? 'tone-good' : 'tone-muted'}">${item.enabled ? 'सुरू' : 'बंद'}</span></div>
        <form method="post" action="/admin/guidance-settings/update" class="actions"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="key" value="${item.key}"><input type="hidden" name="value" value="${item.enabled ? 'OFF' : 'ON'}"><button type="submit" class="${item.enabled ? 'button-secondary' : ''}">${item.enabled ? 'बंद करा' : 'सुरू करा'}</button></form>
      </article>`)}</section>
    <section class="panel"><h2>अनुभवी सदस्यांसाठी</h2><p>Mentor, handholding आणि tips/traps बंद करूनही नियमित कामकाज सुरू राहते. तुम्हाला आवश्यक कार्यसूची, स्थिती, पुरावा व अपवाद उपलब्ध राहतात.</p><h2>नवीन सदस्यांसाठी</h2><p>Mentor, handholding, tips आणि traps सुरू ठेवा. प्रत्येक कृती संबंधित मूळ मॉड्यूलमध्येच नोंदवा.</p></section>
    <section class="panel"><p class="muted">तुमच्या प्रत्येक बदलाची नोंद केंद्रीय audit log मध्ये राहते; इतर सदस्यांच्या मार्गदर्शन सेटिंग्जवर परिणाम होत नाही. ही मार्गदर्शनाची निवड आहे; कायदेशीर अनुपालनाचे प्रमाणपत्र नाही.</p></section>
  ` });
}

export function guidancePreferenceRoutes(router) {
  router.get('/admin/guidance-settings', page);
  router.post('/admin/guidance-settings/update', update, { back: '/admin/guidance-settings' });
}
