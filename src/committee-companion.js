import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { badge, html } from './html.js';
import { guidancePreferences, mentorGuidanceState } from './guidance-preferences.js';
import { flashRedirect, idParam, render, requireUser, text, UserError } from './pages/common.js';

const CATALOG = [
  ['HANDOVER','पहिले ७ दिवस','समितीची वैधता व कार्यकाळ तपासा','निवडणूक/नियुक्तीचा निकाल, पदाधिकारी निवड, कार्यकाळ आणि नोंदणी तपशील मूळ कागदपत्रांशी पडताळा.','/admin/committee-directory'],
  ['RECORDS','पहिले ७ दिवस','लेखी हस्तांतरण नोंद तयार करा','मिनिट बुक, ठराव, सभासद/शेअर/नामनिर्देशन नोंदी, करार, विमा, परवाने, चाव्या आणि प्रलंबित कामांची सूची घ्या.','/admin/documents'],
  ['BANK_ACCESS','पहिले ७ दिवस','बँक व डिजिटल प्रवेश सुरक्षित करा','अधिकृत स्वाक्षरीदार बदल, बँक मँडेट आणि पोर्टल प्रवेश नोंदवा. वैयक्तिक OTP/पासवर्ड कधीही शेअर करू नका.','/admin/bank-reconciliation'],
  ['BYLAWS','पहिले ३० दिवस','नोंदणीकृत उपविधी व दुरुस्त्या निश्चित करा','सोसायटीची प्रमाणित नोंदणीकृत प्रत आणि मंजूर दुरुस्त्या घ्या. मॉडेल उपविधी ही तुमच्या संस्थेची नोंदणीकृत प्रत असेलच असे नाही.','/admin/documents'],
  ['MEMBERS','पहिले ३० दिवस','सभासद व सदनिका नोंदी जुळवा','सभासद नोंदवही, शेअर प्रमाणपत्र, हस्तांतरण, संयुक्त सभासद व नामनिर्देशन स्वतंत्रपणे पडताळा.','/admin/ownership'],
  ['GOVERNANCE','पहिले ३० दिवस','बैठक व ठराव नियंत्रण सुरू करा','नोटीस, अजेंडा, उपस्थिती, लागू कोरम, मतदान, ठराव क्रमांक आणि कृती-मालक नोंदवा. आकडे उपविधी/कायद्यातूनच घ्या.','/admin/governance'],
  ['OPENING_BANK','पहिले ४५ दिवस','बँक शिल्लक व स्टेटमेंट ताळमेळ करा','प्रत्येक खात्याचा कालावधी, सुरुवातीची/अखेरची शिल्लक, व्याज, शुल्क आणि प्रलंबित व्यवहार जुळवा.','/admin/bank-reconciliation'],
  ['OPENING_MEMBER','पहिले ४५ दिवस','सदनिकानिहाय प्रारंभिक शिल्लक पडताळा','थकबाकी, आगाऊ रक्कम, डिपॉझिट देयता आणि क्रेडिट वेगळे ठेवा. पुरावा नसलेली रक्कम शून्य मानू नका.','/admin/member-ledger/opening-control'],
  ['PROCUREMENT','पहिले ४५ दिवस','खरेदी व खर्चासाठी पुरावा साखळी ठेवा','मागणी, मंजुरी, कोटेशन, प्रत्यक्ष काम/सेवा, बिल आणि व्हाउचर यांची परस्पर जोडणी करा.','/admin/procurement'],
  ['VENDOR_CONFLICT','पहिले ४५ दिवस','पुरवठादार व हितसंबंध तपासा','तुलनापत्र, ठराव, काम पूर्णतेचा पुरावा आणि संबंधित व्यक्तीचा हितसंबंध जाहीरनामा ठेवा.','/admin/vendors'],
  ['MONTHLY_FINANCE','दर महिन्याला','मासिक खर्च, वसुली व बँक आढावा','मंजूर बजेट, प्रत्यक्ष मंजूर खर्च, वसुली, थकबाकी आणि बँक ताळमेळ एकत्र तपासा.','/admin/finance'],
  ['MONTHLY_UTILITIES','दर महिन्याला','पाणी/वीज व सेवा पुरावे तपासा','मीटर रीडिंग, टँकर पावत्या, पुरवठादार, बिल कालावधी व मंजूर व्हाउचर जोडा.','/admin/utility-reconciliation'],
  ['MONTHLY_ACTIONS','दर महिन्याला','ठराव व तक्रारींच्या कृतींचा पाठपुरावा','प्रत्येक कृतीला जबाबदार व्यक्ती, तारीख, पुरावा आणि स्वतंत्र पूर्णता तपासणी द्या.','/admin/resolution-execution'],
  ['AUDIT_PREP','वर्षअखेर','ऑडिटसाठी वर्षअखेर बंद प्रक्रिया','बँक, सभासद खाते, ठेवी, आगाऊ रक्कम, देणी, मालमत्ता, कर व मागील वर्षाच्या शिल्लकींचा ताळमेळ करा.','/admin/financial-close'],
  ['AUDITOR','वर्षअखेर','लेखापरीक्षकाची पात्रता व नियुक्ती पडताळा','लागू पॅनेल, नियुक्तीचा सक्षम ठराव, संमती व वेळापत्रक CA/सहकार तज्ज्ञाकडून पडताळा. जुनी पॅनेल यादी वापरू नका.','/admin/compliance'],
  ['AUDIT_OBJECTIONS','वर्षअखेर','ऑडिट निरीक्षणांना कृती व पुरावा द्या','प्रत्येक आक्षेपासाठी मालक, मूळ पुरावा, सुधारणा, मंजुरी आणि स्वतंत्र बंद-पडताळणी नोंदवा.','/admin/assurance'],
  ['RETURNS_AGM','वर्षअखेर','वार्षिक रिटर्न व AGM पुरावे जतन करा','लागू रिटर्न, लेखापरीक्षित विवरणे, पोर्टल acknowledgement, सादर आवृत्ती, AGM तारीख व ठराव यांची स्थिती तपासा.','/admin/governance'],
];

const COACH = {
  HANDOVER: ['समितीची वैधता व कार्यकाळ मूळ निकाल/नोंदणी कागदपत्रांशी जुळवा.', 'निवड/नियुक्तीचा निकाल, पदाधिकारी निवडीचा ठराव, कार्यकाळ आणि हस्तांतरण सूची.', 'फक्त WhatsApp संदेश किंवा तोंडी माहितीवर पद/कार्यकाळ अंतिम करू नका.'],
  RECORDS: ['मागील समितीकडून कागदपत्रांची यादी तयार करून प्रत्येक वस्तूची प्राप्ती नोंदवा.', 'मिनिट बुक, ठराव, सभासद/शेअर नोंदी, करार, विमा, परवाने आणि चाव्यांची हस्तांतरण पावती.', 'मूळ नोंद न मिळाल्यास स्वतःहून नवीन प्रत तयार करून मूळ असल्याचे दाखवू नका.'],
  BANK_ACCESS: ['बँकेकडून विद्यमान mandate व अधिकृत signatory यांची लेखी स्थिती घ्या.', 'बँक अर्ज, सक्षम ठराव, mandate acknowledgement आणि प्रवेश बदलाची पुष्टी.', 'OTP, पासवर्ड किंवा वैयक्तिक लॉगिन एकमेकांत शेअर करू नका.'],
  BYLAWS: ['सोसायटीची प्रमाणित नोंदणीकृत उपविधी प्रत आणि मंजूर दुरुस्त्या मागवा.', 'नोंदणी शिक्का/प्रमाणित प्रत, दुरुस्ती मंजुरी आदेश आणि स्रोत आवृत्ती.', 'मॉडेल उपविधीला संस्थेची नोंदणीकृत प्रत समजू नका.'],
  MEMBERS: ['सदनिकानिहाय सभासद नोंदवही आणि शेअर नोंदी यांची तुलना करा.', 'सभासद अर्ज/मंजुरी, शेअर प्रमाणपत्र, हस्तांतरण नोंद आणि नामनिर्देशन नोंद.', 'मालकी कागदपत्र आणि सोसायटी सभासदत्व हे एकच असल्याचा निष्कर्ष काढू नका.'],
  GOVERNANCE: ['बैठकीपूर्वी नोटीस, अजेंडा व लागू कोरमचा अधिकृत आधार निश्चित करा.', 'नोटीस सेवा पुरावा, उपस्थिती, मिनिट्स, मतदान/ठराव आणि कृती-मालक.', 'कोरम किंवा बहुमताचा आकडा अंदाजाने भरू नका.'],
  OPENING_BANK: ['प्रत्येक बँक खात्यासाठी एकाच तारखेचा opening balance आणि statement period निश्चित करा.', 'बँक स्टेटमेंट, व्याज/शुल्क, जमा/डेबिट, outstanding items आणि reviewer sign-off.', 'बँक बॅलन्सला उपलब्ध surplus समजू नका; अपूर्ण कालावधी शून्य धरू नका.'],
  OPENING_MEMBER: ['प्रत्येक सदनिकेचा cutoff date ठरवून देणी, advance, deposit आणि credit वेगळे मोजा.', 'मागील ledger, receipts, demand notices, deposit receipts आणि member confirmation.', 'पुरावा नसलेली रक्कम शून्य किंवा उत्पन्न म्हणून नोंदवू नका.'],
  PROCUREMENT: ['मागणीपासून मंजुरी, quotation, प्रत्यक्ष सेवा आणि बिलापर्यंत एकाच संदर्भ क्रमांकाने जोडणी करा.', 'मागणी, तुलना पत्र, मंजुरी ठराव, delivery/work proof, invoice आणि voucher.', 'फक्त invoice किंवा quotation वरून काम पूर्ण झाले असे मानू नका.'],
  VENDOR_CONFLICT: ['पुरवठादार निवडीपूर्वी संबंधित व्यक्तींचे हितसंबंध जाहीर करून नोंदवा.', 'Quotation comparison, vendor declaration, मंजुरी आणि कामाची स्वतंत्र तपासणी.', 'हितसंबंध लपवू नका किंवा संबंधित व्यक्तीकडूनच स्वतंत्र पडताळणी करून घेऊ नका.'],
  MONTHLY_FINANCE: ['एकाच महिन्याचा billing, collection, approved spend आणि bank reconciliation एकत्र तपासा.', 'मंजूर बजेट, बिल/व्हाउचर, पावत्या, बँक स्टेटमेंट आणि month-close review.', 'Pending/rejected vouchers ला मंजूर खर्चात धरू नका; TDS gross/net वेगळे ठेवा.'],
  MONTHLY_UTILITIES: ['मीटर/टँकर नोंदींचे बिल कालावधीशी जुळणारे सुरुवात-अखेरचे पुरावे घ्या.', 'मीटर फोटो/reading, tanker receipt, supplier invoice, delivery log आणि voucher link.', 'अंदाजे वापर किंवा अपूर्ण reading ला verified quantity म्हणून दाखवू नका.'],
  MONTHLY_ACTIONS: ['प्रत्येक ठराव/तक्रारीला एक जबाबदार अधिकारी आणि अपेक्षित तारीख द्या.', 'Action owner, due date, progress note, कामाचा पुरावा आणि स्वतंत्र closure review.', 'WhatsApp संदेशाला औपचारिक ठराव किंवा vendor bill ला closure proof समजू नका.'],
  AUDIT_PREP: ['वर्षअखेर cutoff date ठरवून सर्व नियंत्रण नोंदींची completeness तपासा.', 'Bank reconciliation, member balances, deposits, advances, payables, assets, taxes आणि prior-year carry forward.', 'फक्त डॅशबोर्डवरील हिरवा status म्हणजे CA-प्रमाणित खाते असे समजू नका.'],
  AUDITOR: ['सध्याची अधिकृत auditor panel यादी व लागू नियुक्ती प्रक्रिया पात्र तज्ज्ञांकडून तपासा.', 'अद्ययावत panel source, सक्षम ठराव, auditor consent आणि appointment acknowledgement.', 'जुनी panel यादी किंवा अॅपमधील सूचना अंतिम कायदेशीर मत समजू नका.'],
  AUDIT_OBJECTIONS: ['प्रत्येक निरीक्षणाला स्वतंत्र owner, कारण, सुधारणा आणि due date द्या.', 'मूळ audit observation, management reply, correction evidence आणि independent closure note.', 'पुरावा किंवा स्वतंत्र verifier शिवाय निरीक्षण बंद करू नका.'],
  RETURNS_AGM: ['लागू वार्षिक रिटर्न/AGM बाबींची यादी CA/Registrar कडून पडताळून मग calendar तयार करा.', 'Audited statements, annual report, AGM notice/minutes, portal submission receipt आणि acknowledgement.', 'Excel तयार असणे म्हणजे portal filing झाले असे नाही; जुनी statutory deadline वापरू नका.'],
};

const STATUS = {
  OPEN: ['सुरू केलेले नाही','muted'],
  IN_PROGRESS: ['काम सुरू आहे','warn'],
  READY_FOR_REVIEW: ['तपासणीसाठी सादर','info'],
  VERIFIED: ['स्वतंत्र पडताळणी पूर्ण','good'],
  NEEDS_HELP: ['मदत आवश्यक','warn'],
};

export function seedCommitteeCompanionTasks(db, now = new Date().toISOString()) {
  const insert = db.prepare(`INSERT OR IGNORE INTO committee_onboarding_tasks
    (task_key,stage,title,guidance,module_path,status,note,updated_at)
    VALUES(?,?,?,?,?,'OPEN','',?)`);
  for (const [key,stage,title,guidance,path] of CATALOG) insert.run(key,stage,title,guidance,path,now);
}

export function committeeCompanionSnapshot(db, today = new Date().toISOString().slice(0,10)) {
  seedCommitteeCompanionTasks(db);
  const tasks = many(db,`SELECT t.*,u.name owner_name,a.name updated_by_name,v.name verified_by_name
    FROM committee_onboarding_tasks t
    LEFT JOIN users u ON u.id=t.owner_user_id
    LEFT JOIN users a ON a.id=t.updated_by
    LEFT JOIN users v ON v.id=t.verified_by
    ORDER BY CASE t.stage WHEN 'पहिले ७ दिवस' THEN 1 WHEN 'पहिले ३० दिवस' THEN 2 WHEN 'पहिले ४५ दिवस' THEN 3 WHEN 'दर महिन्याला' THEN 4 ELSE 5 END,t.id`);
  const users = many(db,`SELECT id,name,role FROM users WHERE active=1 AND role<>'MEMBER' ORDER BY name COLLATE NOCASE`);
  const verified = tasks.filter(t=>t.status==='VERIFIED').length;
  const ready = tasks.filter(t=>t.status==='READY_FOR_REVIEW').length;
  const help = tasks.filter(t=>t.status==='NEEDS_HELP').length;
  const overdue = tasks.filter(t=>t.due_on && t.due_on<today && t.status!=='VERIFIED').length;
  return {tasks,users,verified,ready,help,overdue,total:tasks.length,percent:tasks.length?Math.round(verified/tasks.length*100):0,today};
}

function page(r) {
  requireUser(r,'admin.view');
  const s=committeeCompanionSnapshot(r.c.db);
  const guidance=guidancePreferences(r.c.db, r.user.id);
  const mentor=mentorGuidanceState(r.c.db, r.user.id);
  const editable=can(r.user,'governance.manage');
  const groups=[...new Set(s.tasks.map(t=>t.stage))];
  render(r,{title:'समिती कृती साथी',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA · COMMITTEE COMPANION</p>
      <h1>समिती कृती साथी</h1>
      <p class="muted">फक्त वाचण्याचा मार्गदर्शक नाही — प्रत्येक कामाची जबाबदारी, मुदत, पुरावा आणि स्वतंत्र पडताळणी येथे नोंदवा.</p>
      <div class="actions"><a class="button-link" href="/admin/committee-onboarding">संपूर्ण मराठी मार्गदर्शक ↗</a><a class="button-link" href="/admin/bylaw-navigator">नोंदणीकृत उपविधी मार्गदर्शक ↗</a><a class="button-link" href="/admin/today">आजची प्राधान्याची कामे ↗</a><a class="button-link" href="/admin/guidance-settings">मार्गदर्शन सेटिंग्ज ↗</a></div>
    </header>
    <section class="grid-cards">
      <article class="card"><p class="muted">एकूण कृती</p><strong class="metric-value">${s.total}</strong><small>नवीन समितीची मानक सुरुवात</small></article>
      <article class="card"><p class="muted">स्वतंत्र पडताळणी पूर्ण</p><strong class="metric-value">${s.verified}</strong><small>${s.percent}% पूर्णता — कायदेशीर प्रमाणपत्र नाही</small></article>
      <article class="card"><p class="muted">तपासणीसाठी प्रतीक्षा</p><strong class="metric-value">${s.ready}</strong><small>वेगळ्या अधिकाऱ्याची कृती आवश्यक</small></article>
      <article class="card"><p class="muted">मदत / मुदत लक्ष</p><strong class="metric-value">${s.help+s.overdue}</strong><small>${s.help} मदत · ${s.overdue} मुदत ओलांडली</small></article>
    </section>
    <section class="panel"><h2>प्रगती</h2><progress max="100" value="${s.percent}" aria-label="स्वतंत्र पडताळणी प्रगती">${s.percent}%</progress><p class="muted">पूर्णता फक्त स्वतंत्र पडताळणी झालेल्या कृतींवर मोजली आहे. प्रलंबित किंवा पुरावा नसलेली कामे पूर्ण समजली जात नाहीत.</p></section>
    ${groups.map(stage=>html`
      <section class="panel"><h2>${stage}</h2>
        ${s.tasks.filter(t=>t.stage===stage).map(t=>html`
          <article class="panel panel-nested">
            <div class="actions"><h3>${t.title}</h3>${badge(STATUS[t.status][0],STATUS[t.status][1])}</div>
            ${guidance.handholding ? html`<p>${t.guidance}</p>` : ""}
            ${mentor.enabled || guidance.handholding || guidance.tips || guidance.traps ? html`<details class="mentor-coach"><summary>हे काम कसे करायचे? · Step-by-step coach</summary><div class="panel panel-nested">${mentor.enabled || guidance.handholding ? html`<p><strong>१. पहिली कृती</strong><br>${(COACH[t.task_key] || ['मूळ नोंदी तपासा आणि स्रोताशी तुलना करा.','काम पूर्ण झाल्याचा मूळ पुरावा व स्वतंत्र तपासणी नोंद ठेवा.','पुरावा नसताना काम verified करू नका.'])[0]}</p>` : ''}${guidance.tips ? html`<p><strong>२. कोणता पुरावा जतन करायचा?</strong><br>${(COACH[t.task_key] || [])[1] || 'मूळ दस्तऐवज, संदर्भ क्रमांक आणि पडताळणीची नोंद.'}</p>` : ''}${guidance.traps ? html`<p><strong>३. ही चूक टाळा</strong><br>${(COACH[t.task_key] || [])[2] || 'पुरावा नसताना काम पूर्ण समजू नका.'}</p>` : ''}<p class="muted">मार्गदर्शन वैयक्तिक सेटिंगनुसार दाखवले जाते. कायदेशीर/लेखापरीक्षण निर्णयासाठी पात्र तज्ज्ञांची पडताळणी आवश्यक आहे.</p></div></details>` : ''}
            <p><a href="${t.module_path}">संबंधित मॉड्यूल उघडा ↗</a></p>
            <p class="muted">जबाबदार: ${t.owner_name||'नियुक्त नाही'} · अंतिम तारीख: ${t.due_on||'निश्चित नाही'} · नोंद: ${t.updated_by_name||'अद्याप नाही'}</p>
            ${t.evidence_reference?html`<p class="muted">पुरावा संदर्भ: ${t.evidence_reference}</p>`:html`<p class="notice">पुरावा अद्याप नोंदलेला नाही. पडताळणीपूर्वी पुरावा संदर्भ आवश्यक आहे.</p>`}
            ${t.note?html`<p>${t.note}</p>`:''}
            ${t.status==='VERIFIED'?html`<p class="notice">पडताळणी: ${t.verified_by_name} · ${t.review_note||'नोंद उपलब्ध'}</p>`:editable?html`
              <form method="post" action="/admin/committee-companion/${t.id}/update">
                <input type="hidden" name="_csrf" value="${r.csrf}">
                <div class="form-grid">
                  <label>जबाबदार अधिकारी<select name="owner_user_id"><option value="">नियुक्त नाही</option>${s.users.map(u=>html`<option value="${u.id}" ${t.owner_user_id===u.id?'selected':''}>${u.name} · ${u.role}</option>`)}</select></label>
                  <label>अंतिम तारीख<input type="date" name="due_on" value="${t.due_on||''}"></label>
                  <label>स्थिती<select name="status">${['OPEN','IN_PROGRESS','READY_FOR_REVIEW','NEEDS_HELP'].map(x=>html`<option value="${x}" ${t.status===x?'selected':''}>${STATUS[x][0]}</option>`)}</select></label>
                  <label>पुरावा संदर्भ<input name="evidence_reference" maxlength="180" value="${t.evidence_reference||''}" placeholder="उदा. ठराव क्र. १२ / दस्तऐवज ID"></label>
                </div>
                <label>नोंद / मदत का हवी आहे?<textarea name="note" maxlength="1200" required minlength="4">${t.note||''}</textarea></label>
                <button type="submit">बदल जतन करा</button>
              </form>`:html`<p class="notice">नोंद अद्ययावत करण्यासाठी governance.manage परवानगी आवश्यक आहे.</p>`}
            ${t.status==='READY_FOR_REVIEW'&&editable&&t.updated_by!==r.user.id?html`
              <form method="post" action="/admin/committee-companion/${t.id}/review" class="form-grid">
                <input type="hidden" name="_csrf" value="${r.csrf}">
                <label>स्वतंत्र तपासणी नोंद<input name="review_note" required minlength="8" maxlength="500"></label>
                <label>निर्णय<select name="decision"><option value="VERIFIED">पुरावा तपासून पडताळणी पूर्ण</option><option value="RETURNED">दुरुस्तीसाठी परत पाठवा</option></select></label>
                <button type="submit">तपासणी नोंदवा</button>
              </form>`:t.status==='READY_FOR_REVIEW'?html`<p class="notice">स्वतंत्र पडताळणीसाठी दुसऱ्या अधिकाऱ्याची प्रतीक्षा.</p>`:''}
          </article>
        `)}
      </section>
    `)}
    <section class="panel"><h2>महत्त्वाचे ट्रॅप — लक्षात ठेवा</h2><ul>
      <li>मॉडेल उपविधीऐवजी संस्थेची नोंदणीकृत प्रत व मंजूर दुरुस्त्या वापरा.</li>
      <li>कोरम, मतदान, मंजुरी मर्यादा किंवा वैधानिक तारीख अंदाजाने ठरवू नका.</li>
      <li>बँक शिल्लक म्हणजे उपलब्ध नफा नाही; डिपॉझिट म्हणजे उत्पन्न नाही.</li>
      <li>बिल म्हणजे काम पूर्ण झाल्याचा पुरावा नाही; प्रत्यक्ष सेवा/काम स्वतंत्रपणे तपासा.</li>
      <li>Excel तयार करणे म्हणजे वैधानिक रिटर्न दाखल करणे नाही; पोर्टल acknowledgement जतन करा.</li>
      <li>ज्याने काम सादर केले त्यानेच स्वतःची पडताळणी करू नये.</li>
    </ul><p class="muted">ही कार्यप्रणाली अंतर्गत handholding व पुरावा नियंत्रणासाठी आहे. वैधानिक अनुपालन, लागू मुदती, उपविधींचा अर्थ आणि लेखापरीक्षणासाठी CA/वकील/सहकार तज्ज्ञाची पडताळणी आवश्यक आहे.</p></section>
  `});
}

function updateTask(r) {
  requireUser(r,'governance.manage');
  const id=idParam(r.params.id),db=r.c.db,task=one(db,'SELECT * FROM committee_onboarding_tasks WHERE id=?',id);
  if(!task)throw new UserError('ही कृती सापडली नाही.');
  if(task.status==='VERIFIED')throw new UserError('पडताळलेली कृती बदलता येत नाही. आवश्यक असल्यास स्वतंत्र पुनरावलोकन प्रक्रिया वापरा.');
  const status=text(r.fields.status,32),evidence=String(r.fields.evidence_reference||'').trim(),note=text(r.fields.note,1200);
  const ownerRaw=String(r.fields.owner_user_id||'').trim(),owner=ownerRaw?Number(ownerRaw):null;
  const due=String(r.fields.due_on||'').trim()||null;
  if(!['OPEN','IN_PROGRESS','READY_FOR_REVIEW','NEEDS_HELP'].includes(status))throw new UserError('अवैध स्थिती.');
  if(owner!==null&&(!Number.isSafeInteger(owner)||!one(db,'SELECT id FROM users WHERE id=? AND active=1 AND role<>\'MEMBER\'',owner)))throw new UserError('सक्रिय समिती अधिकारी निवडा.');
  if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||Number.isNaN(Date.parse(due+'T00:00:00Z'))||new Date(due+'T00:00:00Z').toISOString().slice(0,10)!==due))throw new UserError('वैध अंतिम तारीख निवडा.');
  if(note.length<4)throw new UserError('किमान ४ अक्षरांची नोंद लिहा.');
  if(status==='READY_FOR_REVIEW'&&evidence.length<4)throw new UserError('तपासणीसाठी सादर करताना पुरावा संदर्भ आवश्यक आहे.');
  if(status==='NEEDS_HELP'&&note.length<8)throw new UserError('मदत का आवश्यक आहे ते किमान ८ अक्षरांत लिहा.');
  const now=new Date().toISOString(),event=status==='READY_FOR_REVIEW'?'SUBMITTED_FOR_REVIEW':status==='NEEDS_HELP'?'HELP_REQUESTED':'TASK_UPDATED';
  transaction(db,()=>{
    run(db,`UPDATE committee_onboarding_tasks SET status=?,owner_user_id=?,due_on=?,evidence_reference=?,note=?,updated_by=?,updated_at=?,verified_by=NULL,verified_at=NULL,review_note=NULL WHERE id=?`,status,owner,due,evidence||null,note,r.user.id,now,id);
    run(db,`INSERT INTO committee_onboarding_task_events(task_id,event_type,from_status,to_status,actor_id,note,evidence_reference,created_at) VALUES(?,?,?,?,?,?,?,?)`,id,event,task.status,status,r.user.id,note,evidence||null,now);
    appendAudit(db,{actorId:r.user.id,action:'COMMITTEE_ONBOARDING_TASK_UPDATED',entity:'committee_onboarding_tasks',entityId:id,payload:{task_key:task.task_key,status,owner_user_id:owner,due_on:due,evidence_reference:evidence||null}});
  });
  flashRedirect(r,'/admin/committee-companion','ok','कृतीची नोंद जतन झाली.');
}

function reviewTask(r) {
  requireUser(r,'governance.manage');
  const id=idParam(r.params.id),db=r.c.db,task=one(db,'SELECT * FROM committee_onboarding_tasks WHERE id=?',id);
  if(!task)throw new UserError('ही कृती सापडली नाही.');
  if(task.status!=='READY_FOR_REVIEW')throw new UserError('फक्त तपासणीसाठी सादर केलेली कृती तपासता येते.');
  if(task.updated_by===r.user.id)throw new UserError('स्वतः सादर केलेली कृती स्वतः पडताळता येत नाही.');
  if(!task.evidence_reference)throw new UserError('पुरावा संदर्भ नसताना पडताळणी शक्य नाही.');
  const decision=text(r.fields.decision,20),note=text(r.fields.review_note,500);
  if(!['VERIFIED','RETURNED'].includes(decision)||note.length<8)throw new UserError('निर्णय आणि तपासणी नोंद तपासा.');
  const now=new Date().toISOString(),status=decision==='VERIFIED'?'VERIFIED':'IN_PROGRESS',event=decision==='VERIFIED'?'VERIFIED':'RETURNED';
  transaction(db,()=>{
    run(db,`UPDATE committee_onboarding_tasks SET status=?,verified_by=?,verified_at=?,review_note=?,updated_at=? WHERE id=?`,status,decision==='VERIFIED'?r.user.id:null,decision==='VERIFIED'?now:null,note,now,id);
    run(db,`INSERT INTO committee_onboarding_task_events(task_id,event_type,from_status,to_status,actor_id,note,evidence_reference,created_at) VALUES(?,?,?,?,?,?,?,?)`,id,event,task.status,status,r.user.id,note,task.evidence_reference,now);
    appendAudit(db,{actorId:r.user.id,action:'COMMITTEE_ONBOARDING_TASK_REVIEWED',entity:'committee_onboarding_tasks',entityId:id,payload:{decision,status,evidence_reference:task.evidence_reference}});
  });
  flashRedirect(r,'/admin/committee-companion','ok',decision==='VERIFIED'?'स्वतंत्र पडताळणी नोंदवली.':'कृती दुरुस्तीसाठी परत पाठवली.');
}

export function committeeCompanionRoutes(router) {
  router.get('/admin/committee-companion',page);
  router.post('/admin/committee-companion/:id/update',updateTask,{back:'/admin/committee-companion'});
  router.post('/admin/committee-companion/:id/review',reviewTask,{back:'/admin/committee-companion'});
}
