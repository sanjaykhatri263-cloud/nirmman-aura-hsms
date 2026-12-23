import { appendAudit } from './audit.js';
import { getMeta, setMeta } from './db.js';
import { html } from './html.js';
import { guidancePreferences, indiaDateString, mentorGuidanceState, setMentorGuidanceEnabled } from './guidance-preferences.js';
import { flashRedirect, render, requireUser, text, UserError } from './pages/common.js';

const KEY_ENABLED = 'committee_mentor_enabled';
const KEY_START = 'committee_mentor_start_date';

export function committeeMentorState(db, todayString = indiaDateString()) {
  let enabled = getMeta(db, KEY_ENABLED);
  let start = getMeta(db, KEY_START);
  if (enabled === null) {
    enabled = '1';
    setMeta(db, KEY_ENABLED, enabled);
  }
  if (start === null) {
    start = indiaDateString();
    setMeta(db, KEY_START, start);
  }
  const startDate = new Date(start + 'T00:00:00Z');
  const today = new Date(todayString + 'T00:00:00Z');
  const elapsed = Math.floor((today - startDate) / 86400000);
  const day = Number.isFinite(elapsed) ? elapsed + 1 : 1;
  return { enabled: enabled === '1', start, day, remaining: Math.max(0, 30 - day + 1), expired: day > 30 };
}

const JOURNEY = [
  {
    title: 'दिवस १–७ · नियंत्रण व सुरक्षित हस्तांतरण',
    goal: 'समितीची अधिकृत स्थिती, कागदपत्रे, बँक प्रवेश आणि तातडीचे धोके स्पष्ट करा.',
    steps: [
      ['समितीची वैधता व कार्यकाळ मूळ आदेशातून पडताळा','/admin/committee-directory','निवड/नियुक्तीचा आदेश, पदाधिकारी निवड व कार्यकाळाची तारीख स्वतःहून गृहीत धरू नका.'],
      ['लेखी हस्तांतरण व अपूर्ण कामांची यादी घ्या','/admin/documents','मिनिट बुक, ठराव, करार, विमा, परवाने, चाव्या, बँक नोंदी आणि प्रलंबित तक्रारींची पावतीसह यादी ठेवा.'],
      ['बँक मँडेट व डिजिटल प्रवेश सुरक्षित करा','/admin/bank-reconciliation','वैयक्तिक OTP/पासवर्ड शेअर करू नका. अधिकृत स्वाक्षरी अधिकार आणि बँक नोंदींचा पुरावा जतन करा.'],
      ['आजची तातडीची कामे व मदत पहा','/admin/today','पाणी, लिफ्ट, सुरक्षा, अग्निसुरक्षा, विमा, वीज आणि नागरिकांच्या तक्रारींना प्राधान्य द्या.'],
    ],
  },
  {
    title: 'दिवस ८–१५ · कायदेशीर पाया व सभासद नोंदी',
    goal: 'सोसायटीला नेमके कोणते नियम लागू होतात हे मूळ दस्तऐवजांवरून निश्चित करण्याची तयारी.',
    steps: [
      ['नोंदणी प्रमाणपत्र व नोंदणीकृत उपविधी मिळवा','/admin/statutory-library','मॉडेल उपविधी तुमच्या संस्थेचे उपविधी नाहीत. नोंदणी शिक्का, सर्व पाने आणि मंजूर दुरुस्त्या तपासा.'],
      ['कलमवार स्रोत व आवृत्ती नोंदवा','/admin/bylaw-navigator','मूळ मजकूर, दस्तऐवज संदर्भ आणि आवृत्ती जोडा. स्वतंत्र अधिकारी स्रोताशी तुलना करेल; अर्थ लावण्याचा प्रश्न असल्यास CA/वकील.'],
      ['सभासद, शेअर व नामनिर्देशन नोंदी जुळवा','/admin/ownership','फ्लॅट ताबा, मालकी, सभासदत्व, शेअरहोल्डिंग व नामनिर्देशन या वेगळ्या बाबी आहेत; एकावरून दुसरी गृहीत धरू नका.'],
      ['बैठक व ठराव नोंदींची शिस्त सुरू करा','/admin/governance','नोटीस, अजेंडा, उपस्थिती, लागू कोरम, मतदान व ठराव यासाठी नोंदणीकृत उपविधी आणि सध्याचा कायदा तपासा.'],
    ],
  },
  {
    title: 'दिवस १६–३० · आर्थिक नियंत्रण व ऑडिट पाया',
    goal: 'प्रारंभिक शिल्लक, खर्च, पुरावा आणि वार्षिक ऑडिटसाठी विश्वासार्ह नोंदी उभ्या करा.',
    steps: [
      ['बँक स्टेटमेंट व प्रारंभिक शिल्लक जुळवा','/admin/bank-reconciliation','प्रत्येक खात्याचा कालावधी, opening/closing, व्याज, शुल्क व unreconciled व्यवहार स्पष्ट करा.'],
      ['सदनिकानिहाय देणी, आगाऊ रक्कम व ठेवी वेगळ्या करा','/admin/member-ledger/opening-control','पुरावा नसलेली रक्कम शून्य समजू नका; ठेव ही उत्पन्न नाही आणि आगाऊ रक्कम थेट उत्पन्न नाही.'],
      ['खर्चासाठी पूर्ण पुरावा साखळी ठेवा','/admin/procurement','मागणी → मंजुरी → कोटेशन → प्रत्यक्ष काम/सेवा → बिल → व्हाउचर. बिल म्हणजे काम पूर्ण झाल्याचा पुरावा नाही.'],
      ['ऑडिट निरीक्षणे व वार्षिक रिटर्नची तयारी करा','/admin/assurance','मागील ऑडिट अहवाल, निरीक्षणे, सुधारणा, पुरावे, portal acknowledgement आणि लागूता नोंदवा. मुदती CA/सहकार तज्ज्ञाकडून पडताळा.'],
      ['समिती कृती साथीमध्ये मालक व पुरावा नोंदवा','/admin/committee-companion','काम पूर्ण म्हणण्यापूर्वी पुरावा द्या आणि वेगळ्या अधिकाऱ्याकडून स्वतंत्र पडताळणी करून घ्या.'],
    ],
  },
];


export function mentorStepState(db, userId, stageIndex, stepIndex) {
  if (!Number.isSafeInteger(stageIndex) || stageIndex < 0 || stageIndex >= JOURNEY.length || !Number.isSafeInteger(stepIndex) || stepIndex < 0 || stepIndex >= JOURNEY[stageIndex].steps.length) throw new UserError('मार्गदर्शक कृती ओळखता आली नाही.');
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new UserError('वापरकर्ता ओळख पडताळता आली नाही.');
  return getMeta(db, 'guidance_user_' + id + '_mentor_step_' + stageIndex + '_' + stepIndex) === '1';
}
export function setMentorStepComplete(db, userId, stageIndex, stepIndex, complete) {
  if (typeof complete !== 'boolean') throw new UserError('कृतीची स्थिती वैध नाही.');
  const previous = mentorStepState(db, userId, stageIndex, stepIndex);
  setMeta(db, 'guidance_user_' + Number(userId) + '_mentor_step_' + stageIndex + '_' + stepIndex, complete ? '1' : '0');
  return { previous, complete };
}
function updateStep(r) {
  requireUser(r, 'admin.view');
  const stageText = text(r.fields.stage, 4), stepText = text(r.fields.step, 4), value = text(r.fields.value, 8);
  if (!/^\d+$/.test(stageText) || !/^\d+$/.test(stepText)) throw new UserError('मार्गदर्शक कृती ओळखता आली नाही.');
  const stage = Number(stageText), step = Number(stepText);
  if (!['DONE', 'REOPEN'].includes(value)) throw new UserError('कृतीची स्थिती निवडा.');
  const result = setMentorStepComplete(r.c.db, r.user.id, stage, step, value === 'DONE');
  if (result.previous !== result.complete) appendAudit(r.c.db, { actorId: r.user.id, action: result.complete ? 'MENTOR_STEP_COMPLETED' : 'MENTOR_STEP_REOPENED', entity: 'user_preferences', entityId: 'user:' + r.user.id + ':mentor_step:' + stage + ':' + step, payload: { scope: 'individual_user', stage_index: stage, step_index: step, complete: result.complete } });
  flashRedirect(r, '/admin/committee-mentor', 'ok', result.complete ? 'कृती तुमच्या वैयक्तिक प्रवासात पूर्ण म्हणून नोंदवली. मूळ नोंदी व पुरावे संबंधित मॉड्यूलमध्ये जतन करा.' : 'कृती पुन्हा प्रलंबित केली. मूळ नोंदी किंवा पुरावे बदललेले नाहीत.');
}

function toggle(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const state = mentorGuidanceState(db, r.user.id);
  const action = text(r.fields.action, 16);
  const today = indiaDateString();
  if (action === 'DISABLE') {
    setMentorGuidanceEnabled(db, r.user.id, false);
  } else if (action === 'ENABLE') {
    setMentorGuidanceEnabled(db, r.user.id, true, today);
  } else {
    throw new UserError('मार्गदर्शक सुरू/बंद करण्याचा पर्याय निवडा.');
  }
  appendAudit(db, {
    actorId: r.user.id,
    action: action === 'DISABLE' ? 'COMMITTEE_MENTOR_DISABLED' : 'COMMITTEE_MENTOR_ENABLED',
    entity: 'user_preferences',
    entityId: `user:${r.user.id}:${KEY_ENABLED}`,
    payload: { scope: 'individual_user', user_id: r.user.id, previous_enabled: state.enabled, enabled: action === 'ENABLE', start_date: mentorGuidanceState(db, r.user.id).start },
  });
  flashRedirect(r, '/admin/committee-mentor', 'ok', action === 'DISABLE'
    ? 'पहिल्या ३० दिवसांचा Mentor सध्या बंद केला आहे. सर्व नोंदी व प्रगती सुरक्षित आहेत.'
    : 'पहिल्या ३० दिवसांचा Mentor सुरू केला आहे. आधीची प्रगती सुरक्षित आहे.');
}

function page(r) {
  requireUser(r, 'admin.view');
  const state = mentorGuidanceState(r.c.db, r.user.id);
  const preferences = guidancePreferences(r.c.db, r.user.id);
  const editable = true;
  const activeStage = state.day <= 7 ? 0 : state.day <= 15 ? 1 : 2;
  render(r, { title: 'पहिले ३० दिवस — समिती Mentor', body: html`
    <header class="page-heading">
      <p class="eyebrow">AURA · ZERO-EXPERIENCE COMMITTEE MENTOR</p>
      <h1>पहिले ३० दिवस — तुमचा समिती Mentor</h1>
      <p class="muted">नवीन समितीसाठी सोप्या मराठीत पाऊलोपाऊल मार्गदर्शन. काय करायचे, का करायचे, कुठे नोंदवायचे आणि कोणता पुरावा ठेवायचा — एकाच प्रवासात.</p>
      <div class="actions"><a class="button-link" href="/admin/committee-companion">समिती कृती साथी ↗</a><a class="button-link" href="/admin/statutory-library">कायदे व ऑडिट संदर्भ ↗</a><a class="button-link" href="/admin/today">आजची कामे ↗</a><a class="button-link" href="/admin/guidance-settings">मार्गदर्शन सेटिंग्ज ↗</a></div>
    </header>
    <section class="panel">
      <div class="actions"><div><p class="eyebrow">३० दिवसांचा मार्गदर्शित प्रवास</p><h2>${state.enabled ? (state.expired ? '३० दिवसांचा Mentor कालावधी पूर्ण' : 'Mentor सुरू आहे') : 'Mentor सध्या बंद आहे'}</h2></div>
        <span class="badge tone-${state.enabled && !state.expired ? 'good' : 'warn'}">${state.enabled ? (state.expired ? 'कालावधी पूर्ण' : 'सक्रिय') : 'बंद'}</span></div>
      <p>प्रारंभ दिनांक: <strong>${state.start}</strong> · ${state.day > 0 ? 'आजचा दिवस: ' + Math.min(state.day,30) + ' / ३०' : 'प्रारंभ दिनांक तपासा'}</p>
      <progress max="30" value="${Math.min(30, Math.max(0,state.day))}" aria-label="३० दिवसांचा कालावधी">${Math.min(30,Math.max(0,state.day))}/30</progress>
      <p class="muted">${state.enabled ? (state.expired ? 'प्रारंभिक handholding कालावधी पूर्ण झाला. मार्गदर्शक पुन्हा सुरू केल्यास नवीन ३० दिवसांचा प्रवास सुरू होईल.' : 'उर्वरित दिवस: ' + state.remaining + '. मार्गदर्शक बंद केला तरी आधीच्या नोंदी, पुरावे व कामांची स्थिती पुसली जाणार नाही.') : 'Mentor बंद आहे. सर्व कामे, पुरावे, उपविधी नोंदी व audit trail जतन आहेत. पुन्हा सुरू केल्यावर प्रवास पुढे चालू राहील.'}</p>
      ${editable ? html`<form method="post" action="/admin/committee-mentor/toggle" class="actions"><input type="hidden" name="_csrf" value="${r.csrf}">${state.enabled ? html`<input type="hidden" name="action" value="DISABLE"><button type="submit" class="button-secondary">Mentor तात्पुरता बंद करा</button>` : html`<input type="hidden" name="action" value="ENABLE"><button type="submit">Mentor पुन्हा सुरू करा</button>`}</form>` : html`<p class="notice">तुमची वैयक्तिक Mentor सेटिंग बदलण्यासाठी मार्गदर्शन प्राधान्ये उघडा.</p>`}
    </section>
    ${!state.enabled ? html`<section class="panel"><h2>Mentor बंद असताना</h2><p>मार्गदर्शन स्क्रीनवर दाखवले जाणार नाही; मात्र सोसायटीची नियमित कामे, नोंदी, पुरावे, reminders आणि इतर मॉड्यूल्स सुरू राहतात. Mentor बंद केल्याने कोणताही डेटा delete किंवा reset होत नाही.</p></section>` : html`
      <section class="panel"><h2>आजचा फोकस</h2>${preferences.tips ? html`<p class="mentor-note mentor-note-focus">${JOURNEY[activeStage].goal}</p>` : ""}<p class="muted">ही वेळापत्रकातील अंतर्गत शिकण्याची रूपरेषा आहे; कायद्यातील वैधानिक मुदत नाही. एखादे काम आधी/नंतर करणे आवश्यक असल्यास प्रत्यक्ष परिस्थितीनुसार प्राधान्य बदला.</p></section>
      ${JOURNEY.map((stage, index) => html`<section class="panel"><div class="actions"><h2>${stage.title}</h2>${index === activeStage ? html`<span class="badge tone-good">सध्याचा टप्पा</span>` : ''}</div>${preferences.tips ? html`<p class="mentor-note mentor-note-stage">${stage.goal}</p>` : ""}${preferences.handholding ? stage.steps.map(([title, href, tip], stepIndex) => { const complete = mentorStepState(r.c.db, r.user.id, index, stepIndex); return html`<article class="panel panel-nested"><div class="actions"><h3>${title}</h3><span class="badge ${complete ? "tone-good" : "tone-muted"}">${complete ? "नोंदवले" : "प्रलंबित"}</span></div>${preferences.tips ? html`<p class="mentor-note mentor-note-tip">${tip}</p>` : ""}<div class="actions"><a href="${href}">मूळ काम उघडा ↗</a><form method="post" action="/admin/committee-mentor/step"><input type="hidden" name="_csrf" value="${r.csrf}"><input type="hidden" name="stage" value="${index}"><input type="hidden" name="step" value="${stepIndex}"><input type="hidden" name="value" value="${complete ? "REOPEN" : "DONE"}"><button type="submit" class="${complete ? "button-secondary" : ""}">${complete ? "पुन्हा प्रलंबित" : "माझ्यासाठी पूर्ण नोंदवा"}</button></form></div></article>`; }) : html`<p class="muted">पाऊलोपाऊल handholding बंद आहे. टप्प्याचे तपशील पुन्हा पाहण्यासाठी मार्गदर्शन प्राधान्ये बदला.</p>`}</section>`)}
      ${preferences.traps ? html`      <section class="panel mentor-note mentor-note-traps"><h2>नवीन समितीचे ७ महत्त्वाचे ट्रॅप</h2><ul>
        <li>मॉडेल उपविधी म्हणजे नोंदणीकृत उपविधी नाहीत.</li>
        <li>WhatsApp चर्चा म्हणजे आवश्यकतेनुसार नोंदवलेला औपचारिक ठराव नाही.</li>
        <li>बँक शिल्लक म्हणजे खर्चासाठी मोकळा निधी नाही; ठेवी म्हणजे उत्पन्न नाहीत.</li>
        <li>बिल म्हणजे प्रत्यक्ष काम/सेवा पूर्ण झाल्याचा पुरावा नाही.</li>
        <li>Excel तयार करणे म्हणजे वैधानिक रिटर्न दाखल करणे नाही; acknowledgement जतन करा.</li>
        <li>ज्याने काम केले/सादर केले त्यानेच स्वतःची अंतिम पडताळणी करू नये.</li>
        <li>पुरावा उपलब्ध नाही म्हणजे व्यवहार शून्य किंवा काम पूर्ण असे होत नाही.</li>
      </ul></section>` : ""}
    `}
    <section class="panel"><h2>Mentor चे स्पष्ट बंधन</h2><p>हे मार्गदर्शन व अंतर्गत नियंत्रण साधन आहे; कायदेशीर मत, CA प्रमाणपत्र, statutory filing किंवा compliance guarantee नाही. कोरम, नोटीस कालावधी, मतदान, शुल्क, दंड, नियुक्तीची पात्रता व वैधानिक अंतिम तारखा संस्थेचे नोंदणीकृत उपविधी, सध्याचा कायदा/आदेश आणि तज्ज्ञांच्या पुष्टीशिवाय निश्चित करू नका.</p></section>
  `});
}

export function committeeMentorRoutes(router) {
  router.get('/admin/committee-mentor', page);
  router.post('/admin/committee-mentor/toggle', toggle, { back: '/admin/committee-mentor' });
  router.post('/admin/committee-mentor/step', updateStep, { back: '/admin/committee-mentor' });
}
