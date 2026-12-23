import { html } from './html.js';
import { render, requireUser } from './pages/common.js';

const sources = [
  ['कायदा व नियम', [
    ['महाराष्ट्र सहकारी संस्था अधिनियम, १९६०','२० जुलै २०१६ पर्यंत सुधारित अधिकृत पोर्टल प्रत — आजचा consolidated law नाही.','आवृत्ती तपासा','warn','https://cdnbbsr.s3waas.gov.in/s392c5ad73d34a8c18d276a0f0b60ea745/uploads/2025/04/202504241793532905.pdf'],
    ['महाराष्ट्र सहकारी संस्था नियम, १९६१','अधिकृत मूलभूत नियम; २०२५ सुधारणा व पुढील अधिसूचना सोबत तपासा.','सुधारणांसह वाचा','warn','https://cdnbbsr.s3waas.gov.in/s392c5ad73d34a8c18d276a0f0b60ea745/uploads/2025/04/20250424318315897.pdf'],
    ['महाराष्ट्र सहकारी संस्था (सुधारणा) नियम, २०२५','अधिकृत सुधारणा नियम; मूळ नियमांसोबत वाचा.','अधिकृत दस्तऐवज','good','https://cdnbbsr.s3waas.gov.in/s392c5ad73d34a8c18d276a0f0b60ea745/uploads/2025/04/202504271040806114.pdf'],
    ['समिती निवडणूक नियम, २०१४','अधिकृत निवडणूक नियम; संस्थेचा वर्ग व पुढील सुधारणा तपासा.','अधिकृत दस्तऐवज','good','https://cdnbbsr.s3waas.gov.in/s392c5ad73d34a8c18d276a0f0b60ea745/uploads/2025/04/202504241686281365.pdf']
  ]],
  ['ऑडिट व वार्षिक अनुपालन', [
    ['कलम ८१ — स्वतंत्र विभागीय उतारा','जुन्या उताऱ्यात सहा महिने; ६ जून २०२५ पर्यंतच्या एकत्रित अधिनियमातील चार महिन्यांच्या मजकुराशी विसंगती. due date साठी हा उतारा एकटाच वापरू नका.','स्रोत-विसंगती','warn','https://sahakarayukta.maharashtra.gov.in/site/upload/documents/Relevant%20extract%20of%20section%2081.pdf'],
    ['२०२६–२०२८ लेखापरीक्षक पॅनेल','१३ ऑक्टोबर २०२६ रोजी प्रकाशित; पात्रता, वर्ग, संमती व ठराव स्वतंत्रपणे तपासा.','आवृत्ती तपासा','good','https://cdnbbsr.s3waas.gov.in/s392c5ad73d34a8c18d276a0f0b60ea745/uploads/2026/10/20261015982418496.pdf'],
    ['ऑनलाइन ऑडिट व्यवस्थापन प्रणाली','अधिकृत शासकीय ऑडिट प्रक्रिया पोर्टल.','अधिकृत पोर्टल','good','https://mahasahakar.maharashtra.gov.in/en/online-audit-management-system/'],
    ['ऑनलाइन सोसायटी रिटर्न्स मॉड्यूल','प्रत्येक return ची लागूता, फॉर्म, मुदत व acknowledgement तपासा.','अधिकृत पोर्टल','good','https://mahasahakar.maharashtra.gov.in/en/online-society-returns-modules/']
  ]],
  ['पूरक संदर्भ — लागू कायदा समजू नका', [
    ['गृहनिर्माण संस्था मार्गदर्शिका, २०१२','ऐतिहासिक मार्गदर्शक; नंतरच्या कायद्यावर/नियमांवर मात करू शकत नाही.','ऐतिहासिक संदर्भ','warn','https://sahakarayukta.maharashtra.gov.in/site/upload/documents/Housing%20Manual%202012%20English.pdf'],
    ['गृहनिर्माण संस्थांचे मॉडेल उपविधी — जुनी प्रस्तावित प्रत','तुलनात्मक नमुना; AURA चे नोंदणीकृत उपविधी नाहीत.','फक्त संदर्भासाठी','warn','https://sahakarayukta.maharashtra.gov.in/SITE/PDF/Rules_Acts_Bylaws/Model_ByeLaws_of_Housing_Cooperative_societies.pdf']
  ]]
];

function libraryPage(r) {
  requireUser(r, 'admin.view');
  render(r, { title: 'कायदे व ऑडिट संदर्भ ग्रंथालय', body: html`
    <header class="page-heading"><p class="eyebrow">AURA · STATUTORY REFERENCE LIBRARY</p><h1>कायदे, उपविधी व ऑडिट संदर्भ ग्रंथालय</h1>
      <p class="muted">नवीन समितीसाठी अधिकृत स्रोत, आवृत्तीची मर्यादा, पुरावा आणि तज्ज्ञ पुष्टी — सर्व एका ठिकाणी.</p>
      <div class="actions"><a class="button-link" href="/admin/committee-onboarding">नवीन समिती मार्गदर्शक ↗</a><a class="button-link" href="/admin/bylaw-navigator">उपविधी नकाशा ↗</a><a class="button-link" href="/admin/documents">दस्तऐवज तिजोरी ↗</a><a class="button-link" href="/admin/assurance">ऑडिट निरीक्षणे ↗</a></div>
    </header>
    <section class="panel"><h2>सर्वप्रथम — AURA ची स्वतःची प्रमाणित कागदपत्रे</h2>
      <p><strong>शासकीय मॉडेल उपविधी म्हणजे आपल्या सोसायटीचे नोंदणीकृत उपविधी नव्हेत.</strong> नोंदणी शिक्क्यासह संपूर्ण उपविधी, सर्व नोंदणीकृत दुरुस्त्या, नोंदणी प्रमाणपत्र आणि संस्थेला दिलेले विशेष आदेश मिळवा.</p>
      <ol><li>मूळ नोंदणीकृत उपविधींची संपूर्ण प्रत मिळवा.</li><li>प्रत्येक दुरुस्तीचा ठराव, मंजुरी/नोंदणी शिक्का व प्रभावी दिनांक जोडा.</li><li>पृष्ठे/कलमे गहाळ नाहीत याची स्वतंत्र तपासणी करा.</li><li>प्रत दस्तऐवज तिजोरीत अपलोड करा; नंतर उपविधी नकाशात कलमवार नोंदवा.</li><li>विरोधाभास असल्यास तज्ज्ञ सल्ल्याशिवाय नियम ठरवू नका.</li></ol>
      <p class="notice">ही सोसायटी-विशिष्ट कागदपत्रे सार्वजनिक वेबसाइटवरून प्रणाली स्वतःहून मिळवू शकत नाही. ती बिल्डर/प्रवर्तक, निबंधक कार्यालय किंवा सोसायटीच्या अधिकृत नोंदीतून मिळवून अधिकृत व्यक्तीने अपलोड करावी.</p>
    </section>
    <section class="panel"><h2>ऑडिट मुदत — अधिकृत स्रोतांतील महत्त्वाची विसंगती</h2><p>विभागाच्या एकत्रित अधिनियमाच्या मुखपृष्ठावर मजकूर ६ जून २०२५ पर्यंतचा असल्याचे नमूद आहे. त्या मजकुरातील कलम ७५(१) आणि ८१ मध्ये ऑडिट चार महिन्यांत पूर्ण करण्याचा उल्लेख आहे; कलम ७५(१) मध्ये AGM सहा महिन्यांत घेण्याचा उल्लेख स्वतंत्र आहे. वेबसाइटवरील स्वतंत्र जुना कलम ८१ उतारा सहा महिने सांगतो. हे स्रोत परस्पर विसंगत आहेत.</p><p><strong>सुरक्षित नियम:</strong> एकत्रित अधिनियमाला अधिक पूर्ण प्राथमिक संदर्भ माना; पण नंतरच्या सुधारणा, लागू तरतुदी, Registrar आदेश/मुदतवाढ आणि AURA चे नोंदणीकृत उपविधी CA/Registrar कडून लेखी पडताळल्याशिवाय वैधानिक due date ठरवू नका. प्रणाली कोणतीही स्वयंचलित तारीख निर्माण करत नाही.</p><p><a href="https://cdnbbs.s3waas.gov.in/s36a4cbdaedcbda0fa8ddc7ea32073c475/uploads/2026/03/20260302791643950.pdf" target="_blank" rel="noopener">एकत्रित अधिनियमाचा अधिकृत PDF ↗</a></p></section>
    ${sources.map(([group, items]) => html`<section class="panel"><h2>${group}</h2>${items.map(([title, note, status, tone, url]) => html`
      <article class="panel panel-nested"><div class="actions"><h3>${title}</h3><span class="badge tone-${tone}">${status}</span></div><p>${note}</p><p><a class="button-link" href="${url}" target="_blank" rel="noopener">अधिकृत स्रोतावरून PDF / पोर्टल उघडा ↗</a></p></article>`)}</section>`)}
    <section class="panel"><h2>डाउनलोडनंतरची सुरक्षित प्रक्रिया</h2>
      <ol><li>अधिकृत स्रोतावरून PDF डाउनलोड करा.</li><li>स्रोत URL, प्रकाशित/प्रभावी दिनांक, डाउनलोड दिनांक व आवृत्ती नोंदवा.</li><li>दस्तऐवज तिजोरीत अपलोड करून प्रवेश मर्यादित ठेवा.</li><li>दुसऱ्या अधिकाऱ्याकडून पूर्णता व स्रोत पडताळणी करून घ्या.</li><li>जुनी प्रत पुसू नका; नवीन आवृत्ती स्वतंत्र ठेवा.</li><li>लागू कलम, काम, पुरावा व स्वतंत्र तपासणी जोडा.</li></ol>
      <p class="notice">या पानावरील दुवे अधिकृत सरकारी स्रोतांकडे जातात. PDF उघडून डाउनलोड करावी लागेल; या आवृत्तीत फाईल्स आपोआप खाजगी सर्व्हरवर कॉपी होत नाहीत. डाउनलोड केलेली प्रत दस्तऐवज तिजोरीत अपलोड केल्यावरच सोसायटीच्या स्वतःच्या नोंदीत उपलब्ध होईल.</p>
    </section>
    <section class="panel"><h2>कायदेशीर अचूकतेचे नियम</h2><ul>
      <li>Draft, proposed model bye-laws किंवा consultation paper यांना लागू कायदा म्हणून दाखवू नका.</li>
      <li>२०१६ पर्यंत सुधारित Act PDF ला आजचा consolidated current law समजू नका.</li>
      <li>कोरम, नोटीस, मतदान, दंड, व्याज, कर, auditor eligibility किंवा due date फक्त मॉडेल उपविधीवर ठरवू नका.</li>
      <li>कायद्यातील बदल, शासन निर्णय, Registrar directions, न्यायनिर्णय व नोंदणीकृत उपविधी एकत्र तपासा.</li>
      <li>CA/वकील/सहकार तज्ज्ञाचे लिखित मत, दिनांक व scope जतन करा.</li>
    </ul></section>
  `});
}

export function statutoryLibraryRoutes(router) {
  router.get('/admin/statutory-library', libraryPage);
}
