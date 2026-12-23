import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { badge, html } from './html.js';
import { flashRedirect, idParam, render, requireUser, text, UserError } from './pages/common.js';

const STATUS = {
  CAPTURED: ['मूळ मजकूर नोंदवला','info'],
  SOURCE_CHECKED: ['मूळ स्रोत स्वतंत्रपणे तपासला','good'],
  ADVICE_REQUIRED: ['तज्ज्ञांचा सल्ला आवश्यक','warn'],
};

function clauseRows(db) {
  return many(db,`SELECT c.*, maker.name AS maker_name, editor.name AS editor_name, verifier.name AS verifier_name
    FROM bylaw_clause_register c
    JOIN users maker ON maker.id=c.created_by
    LEFT JOIN users editor ON editor.id=c.updated_by
    LEFT JOIN users verifier ON verifier.id=c.verified_by
    ORDER BY CASE c.status WHEN 'ADVICE_REQUIRED' THEN 1 WHEN 'CAPTURED' THEN 2 ELSE 3 END,
      c.clause_ref COLLATE NOCASE, c.id DESC`);
}

function page(r) {
  requireUser(r,'admin.view');
  const clauses=clauseRows(r.c.db);
  const events=many(r.c.db,\`SELECT e.*,u.name AS actor_name FROM bylaw_clause_events e JOIN users u ON u.id=e.actor_id ORDER BY e.created_at DESC,e.id DESC\`);
  const canManage=can(r.user,'governance.manage');
  const users=many(r.c.db,"SELECT id,name,role FROM users WHERE active=1 AND role<>'MEMBER' ORDER BY name COLLATE NOCASE");
  const counts={
    total:clauses.length,
    captured:clauses.filter(x=>x.status==='CAPTURED').length,
    checked:clauses.filter(x=>x.status==='SOURCE_CHECKED').length,
    advice:clauses.filter(x=>x.status==='ADVICE_REQUIRED').length,
  };
  render(r,{title:'नोंदणीकृत उपविधी मार्गदर्शक',body:html`
    <header class="page-heading">
      <p class="eyebrow">AURA · REGISTERED BYE-LAW NAVIGATOR</p>
      <h1>नोंदणीकृत उपविधी मार्गदर्शक</h1>
      <p class="muted">आपल्या सोसायटीच्या नोंदणीकृत उपविधी व मंजूर दुरुस्त्यांचा संदर्भ-आधारित नकाशा तयार करा. प्रत्येक कलम संबंधित काम, जबाबदारी आणि पुराव्याशी जोडा.</p>
      <div class="actions">
        <a class="button-link" href="/admin/committee-onboarding">नवीन समिती मार्गदर्शक ↗</a>
        <a class="button-link" href="/admin/committee-companion">समिती कृती साथी ↗</a>
        <a class="button-link" href="/admin/assurance">ऑडिट निरीक्षणे ↗</a>
        <a class="button-link" href="/admin/documents">दस्तऐवज तिजोरी ↗</a>
      </div>
    </header>
    <section class="grid-cards">
      <article class="card"><p class="muted">एकूण कलम नोंदी</p><strong class="metric-value">${counts.total}</strong><small>फक्त प्रत्यक्ष नोंदवलेली कलमे</small></article>
      <article class="card"><p class="muted">मूळ स्रोत तपासले</p><strong class="metric-value">${counts.checked}</strong><small>स्वतंत्र स्रोत पडताळणी</small></article>
      <article class="card"><p class="muted">पडताळणी बाकी</p><strong class="metric-value">${counts.captured}</strong><small>मूळ दस्तऐवजाशी जुळवा</small></article>
      <article class="card"><p class="muted">तज्ज्ञ सल्ला आवश्यक</p><strong class="metric-value">${counts.advice}</strong><small>अर्थ / लागूता निश्चित करू नका</small></article>
    </section>
    <section class="panel">
      <h2>कसे वापरावे — सुरक्षित ५ पायऱ्या</h2>
      <ol>
        <li><strong>योग्य दस्तऐवज निवडा:</strong> नोंदणीकृत उपविधींची प्रमाणित प्रत आणि मंजूर दुरुस्त्या शोधा. दस्तऐवज तिजोरीतील संदर्भ लिहा.</li>
        <li><strong>मूळ मजकूर जतन करा:</strong> कलम क्रमांक व शब्दांकन शक्य तितके जसेच्या तसे नोंदवा. अर्थ लावून मूळ मजकूर बदलू नका.</li>
        <li><strong>कामाशी जोडा:</strong> संबंधित मॉड्यूलचा मार्ग आणि सोप्या भाषेतील अंतर्गत टिप लिहा. टिप ही कायदेशीर अर्थनिर्णय नाही.</li>
        <li><strong>दुसऱ्या अधिकाऱ्याकडून स्रोत तपासा:</strong> नोंद करणाऱ्यापेक्षा वेगळ्या अधिकाऱ्याने दस्तऐवजातील मजकूर जुळवूनच SOURCE CHECKED करावे.</li>
        <li><strong>शंका असल्यास थांबा:</strong> परस्परविरोधी आवृत्ती, दुरुस्ती, लागूता, कोरम, मतदान किंवा मुदत यासाठी सहकार तज्ज्ञ / वकील / CA कडून लेखी पुष्टी घ्या.</li>
      </ol>
      <p class="notice">महत्त्वाचे: SOURCE CHECKED म्हणजे फक्त मूळ दस्तऐवजाशी मजकूर जुळवला आहे. तो कायदेशीर अर्थ, लागूता किंवा अनुपालन प्रमाणपत्र नाही.</p>
    </section>
    ${canManage?html`
      <section class="panel">
        <h2>नोंदणीकृत उपविधीतील कलम जोडा</h2>
        <p class="muted">एकावेळी एक कलम नोंदवा. पूर्ण उपविधी PDF / प्रमाणित प्रत दस्तऐवज तिजोरीत ठेवा आणि खाली त्याचा अचूक संदर्भ द्या.</p>
        <form method="post" action="/admin/bylaw-navigator/add">
          <input type="hidden" name="_csrf" value="${r.csrf}">
          <div class="form-grid">
            <label>कलम / उपकलम क्रमांक<input name="clause_ref" required maxlength="60" placeholder="उदा. १३(अ) / १७.२"></label>
            <label>विषय / शीर्षक<input name="heading" required maxlength="180" placeholder="उदा. समिती बैठक"></label>
            <label>मूळ दस्तऐवज संदर्भ<input name="source_document_reference" required maxlength="180" placeholder="Vault ID / दस्तऐवज नाव / पृष्ठ"></label>
            <label>आवृत्ती / मंजूर दुरुस्ती<input name="source_version" maxlength="120" placeholder="नोंदणी शिक्का / दुरुस्ती दिनांक"></label>
          </div>
          <label>नोंदणीकृत दस्तऐवजातील मूळ शब्दांकन<textarea name="exact_wording" required minlength="8" maxlength="10000" rows="5" placeholder="मूळ मजकूर जसा आहे तसाच टाका; भाषांतर/सारांश येथे नको."></textarea></label>
          <div class="form-grid">
            <label>संबंधित मॉड्यूलचा मार्ग<input name="linked_module" maxlength="180" placeholder="/admin/governance"></label>
            <label>अंतर्गत कार्यसूचना (कायदेशीर अर्थ नाही)<textarea name="operational_note" maxlength="1200" rows="3" placeholder="समितीने कोणती नोंद/पुरावा ठेवावा? शंका असल्यास तज्ज्ञांकडे पाठवा."></textarea></label>
          </div>
          <button type="submit">कलम नोंदवा</button>
        </form>
      </section>`:''}
    <section class="panel">
      <h2>कलम नोंदवही</h2>
      <p class="muted">मूळ मजकूर, स्रोत आणि पडताळणी स्थिती एकाच ठिकाणी. नोंद नसलेले कलम प्रणाली स्वतःहून गृहीत धरत नाही.</p>
      ${clauses.length?clauses.map(c=>html`
        <article class="panel panel-nested">
          <div class="actions"><div><p class="eyebrow">कलम ${c.clause_ref}</p><h3>${c.heading}</h3></div>${badge(STATUS[c.status][0],STATUS[c.status][1])}</div>
          <p><strong>मूळ शब्दांकन</strong></p>
          <blockquote><p>${c.exact_wording}</p></blockquote>
          <dl class="kv">
            <dt>मूळ दस्तऐवज</dt><dd>${c.source_document_reference}</dd>
            <dt>आवृत्ती / दुरुस्ती</dt><dd>${c.source_version||'नोंद नाही'}</dd>
            <dt>संबंधित मॉड्यूल</dt><dd>${c.linked_module?html`<a href="${c.linked_module}">${c.linked_module}</a>`:'जोडलेले नाही'}</dd>
            <dt>नोंद करणारे</dt><dd>${c.maker_name}</dd>
            <dt>अंतिम बदल</dt><dd>${c.editor_name||c.maker_name} · ${c.updated_at}</dd>
            <dt>स्रोत पडताळणीकर्ता</dt><dd>${c.verifier_name||'अद्याप नाही'}</dd>
          </dl>
          ${c.operational_note?html`<p><strong>अंतर्गत कार्यसूचना:</strong> ${c.operational_note}</p>`:''}
          ${c.review_note?html`<p class="notice">पडताळणी / सल्ला नोंद: ${c.review_note}</p>`:''}
          <details><summary>नोंद व बदल इतिहास (${events.filter(e=>e.clause_id===c.id).length})</summary><ol class="timeline">${events.filter(e=>e.clause_id===c.id).map(e=>html`<li><strong>${e.event_type.replaceAll('_',' ')}</strong> · ${e.actor_name}<br><span class="muted">${e.created_at} · ${e.from_status||'—'} → ${e.to_status}</span><p>${e.note}</p></li>`)}</ol></details>
          ${c.status==='SOURCE_CHECKED'?html`<p class="notice">स्वतंत्र अधिकाऱ्याने मूळ दस्तऐवजाशी शब्दांकन जुळवले. याने कायदेशीर अर्थ किंवा लागूता प्रमाणित होत नाही.</p>`:''}
          ${canManage&&c.status!=='SOURCE_CHECKED'?html`
            <form method="post" action="/admin/bylaw-navigator/${c.id}/update">
              <input type="hidden" name="_csrf" value="${r.csrf}">
              <div class="form-grid">
                <label>स्थिती<select name="status"><option value="CAPTURED" ${c.status==='CAPTURED'?'selected':''}>मूळ मजकूर नोंदवला</option><option value="ADVICE_REQUIRED" ${c.status==='ADVICE_REQUIRED'?'selected':''}>तज्ज्ञांचा सल्ला आवश्यक</option></select></label>
                <label>पडताळणी / सल्ला टिप<input name="review_note" maxlength="600" value="${c.review_note||''}" placeholder="शंका, दुरुस्ती संदर्भ किंवा पुढील कृती"></label>
              </div>
              <button type="submit">नोंद अद्ययावत करा</button>
            </form>
            ${c.status==='CAPTURED'?html`
              <form method="post" action="/admin/bylaw-navigator/${c.id}/verify" class="form-grid">
                <input type="hidden" name="_csrf" value="${r.csrf}">
                <label>स्वतंत्र स्रोत पडताळणी नोंद<input name="review_note" required minlength="8" maxlength="600" placeholder="कोणत्या प्रमाणित प्रत / पृष्ठाशी जुळवले?"></label>
                <button type="submit">मूळ स्रोत जुळवून पडताळा</button>
              </form>`:''}
          `:''}
        </article>
      `):html`<p class="notice">अद्याप कोणतेही कलम नोंदवलेले नाही. प्रथम सोसायटीची नोंदणीकृत प्रत आणि मंजूर दुरुस्त्या दस्तऐवज तिजोरीत ठेवा. नमुना कलमे किंवा बनावट संदर्भ तयार केलेले नाहीत.</p>`}
    </section>
    <section class="panel">
      <h2>नवीन समितीसाठी महत्त्वाचे ट्रॅप</h2>
      <ul>
        <li>मॉडेल उपविधी आणि आपल्या सोसायटीची नोंदणीकृत प्रत एकच आहे असे समजू नका.</li>
        <li>दुरुस्तीचा ठराव झाला एवढ्याने ती नोंदणीकृत / मंजूर झाली असे गृहीत धरू नका.</li>
        <li>कोरम, मतदान, नोटीस कालावधी, खर्च मर्यादा किंवा वैधानिक अंतिम तारीख इंटरनेटवरील सामान्य नमुन्यावरून ठरवू नका.</li>
        <li>उपविधीतील तरतूद, कायदा/नियम आणि Registrar आदेश यांत फरक असल्यास स्वतः निर्णय न घेता लेखी व्यावसायिक मत घ्या.</li>
        <li>अॅपमधील स्रोत पडताळणी म्हणजे वकिलाने केलेली कायदेशीर पडताळणी नाही.</li>
      </ul>
      <p class="muted">अधिकृत संदर्भ: <a href="https://mahasahakar.maharashtra.gov.in/en/e-governance-and-it-systems/" target="_blank" rel="noopener">महाराष्ट्र सहकार विभाग — e-Governance</a> · <a href="https://mahasahakar.maharashtra.gov.in/en/online-audit-management-system/" target="_blank" rel="noopener">Online Audit Management System</a> · <a href="https://mahasahakar.maharashtra.gov.in/en/document-category/acts-rules/" target="_blank" rel="noopener">Acts &amp; Rules</a>.</p>
    </section>
  `});
}

function addClause(r) {
  requireUser(r,'governance.manage');
  const db=r.c.db;
  const clauseRef=text(r.fields.clause_ref,60);
  const heading=text(r.fields.heading,180);
  const exact=text(r.fields.exact_wording,10000);
  const source=text(r.fields.source_document_reference,180);
  const sourceVersion=text(r.fields.source_version,120)||null;
  const linked=text(r.fields.linked_module,180)||null;
  const note=text(r.fields.operational_note,1200)||'';
  if(clauseRef.length<1||heading.length<2||exact.length<8||source.length<3)throw new UserError('कलम क्रमांक, शीर्षक, मूळ शब्दांकन आणि दस्तऐवज संदर्भ तपासा.');
  if(linked&&(!linked.startsWith('/admin/')||linked.includes('..')||linked.includes('?')||linked.includes('#')))throw new UserError('संबंधित मॉड्यूलसाठी वैध अंतर्गत मार्ग द्या.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    const {lastId}=run(db,`INSERT INTO bylaw_clause_register
      (clause_ref,heading,exact_wording,source_document_reference,source_version,linked_module,operational_note,status,created_by,created_at,updated_by,updated_at)
      VALUES (?,?,?,?,?,?,?,'CAPTURED',?,?,?,?)`,
      clauseRef,heading,exact,source,sourceVersion,linked,note,r.user.id,now,r.user.id,now);
    run(db,`INSERT INTO bylaw_clause_events(clause_id,event_type,to_status,actor_id,note,created_at)
      VALUES (?,'CLAUSE_CAPTURED','CAPTURED',?,?,?)`,lastId,r.user.id,'मूळ मजकूर व स्रोत संदर्भ नोंदवला.',now);
    appendAudit(db,{actorId:r.user.id,action:'BYLAW_CLAUSE_CAPTURED',entity:'bylaw_clause_register',entityId:lastId,payload:{clauseRef,source,sourceVersion,linked}});
  });
  flashRedirect(r,'/admin/bylaw-navigator','ok','कलम नोंदवले. आता दुसऱ्या अधिकाऱ्याकडून मूळ स्रोत तपासा.');
}

function updateClause(r) {
  requireUser(r,'governance.manage');
  const id=idParam(r.params.id),db=r.c.db,clause=one(db,'SELECT * FROM bylaw_clause_register WHERE id=?',id);
  if(!clause)throw new UserError('कलम नोंद सापडली नाही.');
  if(clause.status==='SOURCE_CHECKED')throw new UserError('स्रोत पडताळलेली नोंद बदलता येत नाही. दुरुस्ती असल्यास नवीन आवृत्तीचे स्वतंत्र कलम नोंदवा.');
  const status=text(r.fields.status,32),note=text(r.fields.review_note,600);
  if(!['CAPTURED','ADVICE_REQUIRED'].includes(status))throw new UserError('अवैध स्थिती.');
  if(status==='ADVICE_REQUIRED'&&note.length<8)throw new UserError('तज्ज्ञांचा सल्ला का हवा आहे ते किमान ८ अक्षरांत लिहा.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    run(db,'UPDATE bylaw_clause_register SET status=?,review_note=?,updated_by=?,updated_at=? WHERE id=?',status,note||null,r.user.id,now,id);
    const event=status==='ADVICE_REQUIRED'?'ADVICE_FLAGGED':'CLAUSE_UPDATED';
    run(db,'INSERT INTO bylaw_clause_events(clause_id,event_type,from_status,to_status,actor_id,note,created_at) VALUES(?,?,?,?,?,?,?)',id,event,clause.status,status,r.user.id,note||'स्थिती अद्ययावत केली.',now);
    appendAudit(db,{actorId:r.user.id,action:'BYLAW_CLAUSE_UPDATED',entity:'bylaw_clause_register',entityId:id,payload:{status,note}});
  });
  flashRedirect(r,'/admin/bylaw-navigator','ok','कलमाची स्थिती अद्ययावत झाली.');
}

function verifySource(r) {
  requireUser(r,'governance.manage');
  const id=idParam(r.params.id),db=r.c.db,clause=one(db,'SELECT * FROM bylaw_clause_register WHERE id=?',id);
  if(!clause)throw new UserError('कलम नोंद सापडली नाही.');
  if(clause.status!=='CAPTURED')throw new UserError('फक्त नोंदवलेला मूळ मजकूर पडताळता येतो.');
  if(clause.created_by===r.user.id)throw new UserError('स्वतः नोंदवलेला मजकूर स्वतः पडताळता येत नाही.');
  const note=text(r.fields.review_note,600);
  if(note.length<8)throw new UserError('पडताळणीसाठी कोणत्या प्रमाणित प्रत / पृष्ठाशी जुळवले ते लिहा.');
  const now=new Date().toISOString();
  transaction(db,()=>{
    run(db,"UPDATE bylaw_clause_register SET status='SOURCE_CHECKED',verified_by=?,verified_at=?,review_note=?,updated_by=?,updated_at=? WHERE id=? AND status='CAPTURED'",r.user.id,now,note,r.user.id,now,id);
    run(db,"INSERT INTO bylaw_clause_events(clause_id,event_type,from_status,to_status,actor_id,note,created_at) VALUES(?,'SOURCE_VERIFIED','CAPTURED','SOURCE_CHECKED',?,?,?)",id,r.user.id,note,now);
    appendAudit(db,{actorId:r.user.id,action:'BYLAW_CLAUSE_SOURCE_VERIFIED',entity:'bylaw_clause_register',entityId:id,payload:{source:clause.source_document_reference,note}});
  });
  flashRedirect(r,'/admin/bylaw-navigator','ok','मूळ स्रोताची स्वतंत्र पडताळणी नोंदवली. कायदेशीर लागूता स्वतंत्रपणे तपासावी.');
}

export function bylawNavigatorRoutes(router) {
  router.get('/admin/bylaw-navigator',page);
  router.post('/admin/bylaw-navigator/add',addClause,{back:'/admin/bylaw-navigator'});
  router.post('/admin/bylaw-navigator/:id/update',updateClause,{back:'/admin/bylaw-navigator'});
  router.post('/admin/bylaw-navigator/:id/verify',verifySource,{back:'/admin/bylaw-navigator'});
}
