import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { getMeta, setMeta } from './db.js';
import { html } from './html.js';
import { flashRedirect, render, requireUser, text, UserError } from './pages/common.js';
import { committeeMentorState } from './committee-mentor.js';

const SETTINGS = {
  handholding: { key: 'guidance_handholding_enabled', label: 'पाऊलोपाऊल handholding', detail: 'काम का करायचे, कुठे करायचे आणि पुढे काय करायचे हे सोप्या भाषेत दाखवा.' },
  tips: { key: 'guidance_tips_enabled', label: 'Tips & practical hints', detail: 'उपयुक्त सूचना आणि काम करताना लक्षात ठेवण्याच्या गोष्टी दाखवा.' },
  traps: { key: 'guidance_traps_enabled', label: 'Tricks, traps & common mistakes', detail: 'सामान्य चुका, जोखीम आणि टाळावयाचे सापळे दाखवा.' },
};

export function guidancePreferences(db) {
  const result = {};
  for (const [name, setting] of Object.entries(SETTINGS)) {
    let value = getMeta(db, setting.key);
    if (value === null) { value = '1'; setMeta(db, setting.key, value); }
    result[name] = value === '1';
  }
  return result;
}

export function setGuidancePreference(db, name, enabled) {
  const setting = SETTINGS[name];
  if (!setting || typeof enabled !== 'boolean') throw new UserError('मार्गदर्शन सेटिंग निवडा.');
  setMeta(db, setting.key, enabled ? '1' : '0');
  return enabled;
}

function update(r) {
  requireUser(r, 'governance.manage');
  const db = r.c.db;
  const key = text(r.fields.key, 24);
  const value = text(r.fields.value, 8);
  if (!['ON', 'OFF'].includes(value)) throw new UserError('सुरू किंवा बंद यापैकी एक पर्याय निवडा.');
  const enabled = value === 'ON';
  if (key === 'mentor') {
    const state = committeeMentorState(db);
    setMeta(db, 'committee_mentor_enabled', enabled ? '1' : '0');
    if (enabled && state.expired) setMeta(db, 'committee_mentor_start_date', new Date().toISOString().slice(0, 10));
  } else {
    if (!SETTINGS[key]) throw new UserError('ही मार्गदर्शन सेटिंग उपलब्ध नाही.');
    setGuidancePreference(db, key, enabled);
  }
  appendAudit(db, { actorId: r.user.id, action: 'GUIDANCE_PREFERENCE_CHANGED', entity: 'system_settings', entityId: key === 'mentor' ? 'committee_mentor_enabled' : SETTINGS[key].key, payload: { setting: key, enabled } });
  flashRedirect(r, '/admin/guidance-settings', 'ok', 'मार्गदर्शन प्राधान्य जतन केले. कोणतीही नोंद किंवा पुरावा बदललेला नाही.');
}

function page(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const preferences = guidancePreferences(db);
  const mentor = committeeMentorState(db);
  const editable = can(r.user, 'governance.manage');
  const rows = [
    { key: 'mentor', label: 'वैयक्तिक समिती Mentor', detail: 'पहिल्या ३० दिवसांचा मराठी मार्गदर्शित प्रवास आणि आजचा फोकस.', enabled: mentor.enabled },
    ...Object.entries(SETTINGS).map(([key, setting]) => ({ key, ...setting, enabled: preferences[key] })),
  ];
  render(r, { title: 'मार्गदर्शन प्राधान्ये', body: html`
    <header class="page-heading"><p class="eyebrow">AURA · YOUR EXPERIENCE, YOUR CHOICE</p><h1>मार्गदर्शन प्राधान्ये</h1>
      <p class="muted">नवीन सदस्यांसाठी सोपे मार्गदर्शन; अनुभवी सदस्यांसाठी स्वच्छ, कमी गोंधळाचा workspace. प्रत्येक स्तर स्वतंत्रपणे सुरू किंवा बंद करा.</p>
      <div class="actions"><a class="button-link" href="/admin/committee-mentor">Mentor उघडा ↗</a><a class="button-link" href="/admin/committee-companion">समिती कृती साथी ↗</a></div></header>
    <section class="panel"><h2>तुमचा काम करण्याचा अनुभव निवडा</h2><p>ही सेटिंग फक्त मार्गदर्शन किती दिसेल ते नियंत्रित करते. आर्थिक नोंदी, कागदपत्रे, audit trail, जबाबदाऱ्या आणि पुरावे delete होत नाहीत.</p>
      ${rows.map(item => html`<article class="panel panel-nested"><div class="actions"><div><h3>${item.label}</h3><p class="muted">${item.detail}</p></div><span class="badge ${item.enabled ? 'tone-good' : 'tone-muted'}">${item.enabled ? 'सुरू' : 'बंद'}</span></div>
        ${editable ? html`<form method="post" action="/admin/guidance-settings/update" class="actions"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="key" value="${item.key}"><input type="hidden" name="value" value="${item.enabled ? 'OFF' : 'ON'}"><button type="submit" class="${item.enabled ? 'button-secondary' : ''}">${item.enabled ? 'बंद करा' : 'सुरू करा'}</button></form>` : html`<p class="notice">बदल करण्यासाठी governance.manage परवानगी आवश्यक आहे.</p>`}
      </article>`)}</section>
    <section class="panel"><h2>अनुभवी सदस्यांसाठी</h2><p>Mentor, handholding आणि tips/traps बंद करूनही नियमित कामकाज सुरू राहते. सदस्यांना आवश्यक कार्यसूची, स्थिती, पुरावा व अपवाद उपलब्ध राहतात.</p><h2>नवीन सदस्यांसाठी</h2><p>Mentor, handholding, tips आणि traps सुरू ठेवा. प्रत्येक कृती संबंधित मूळ मॉड्यूलमध्येच नोंदवा.</p></section>
    <section class="panel"><p class="muted">प्रत्येक बदल केंद्रीय audit log मध्ये नोंदवला जातो. ही मार्गदर्शनाची निवड आहे; कायदेशीर अनुपालनाचे प्रमाणपत्र नाही.</p></section>
  ` });
}

export function guidancePreferenceRoutes(router) {
  router.get('/admin/guidance-settings', page);
  router.post('/admin/guidance-settings/update', update, { back: '/admin/guidance-settings' });
}