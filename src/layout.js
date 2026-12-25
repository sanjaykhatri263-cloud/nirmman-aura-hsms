import { can } from './auth.js';
import { flashBox, html, raw } from './html.js';

/** Shared, role-aware AURA shell. Navigation labels carry a lightweight Marathi translation. */
const MEMBER_NAV = [
  ['/me/action-center', 'My Action Center', 'माझी कृती केंद्र'],
  ['/me', 'Home', 'मुख्यपृष्ठ'],
  ['/me/statement', 'Statement', 'खाते विवरण'],
  ['/me/documents', 'Documents', 'कागदपत्रे'],
  ['/me/notices', 'Notices', 'सूचना'],
  ['/me/requests', 'Requests', 'विनंत्या'],
  ['/me/gate-alerts', 'Gate alerts', 'गेट सूचना'],
];
const ADMIN_NAV = [
  ['/admin', 'Overview', 'आढावा', 'admin.view'],
  ['/admin/today', 'Today · Guided operations', 'आजची कामे · मार्गदर्शित नियोजन', 'admin.view'],
  ['/admin/my-work', 'My work & reviews', 'माझी कामे व तपासणी', 'admin.view'],
  ['/admin/digital-twin', 'Society Digital Twin', 'सोसायटी डिजिटल ट्विन', 'admin.view'],
  ['/admin/intelligence', 'Intelligence radar', 'सोसायटी इंटेलिजन्स', 'admin.view'],
  ['/admin/society-brain', 'Society Intelligence Brain', 'सोसायटी इंटेलिजन्स ब्रेन', 'admin.view'],
  ['/admin/service-experience', 'Member Service Experience 360°', 'सभासद सेवा अनुभव 360°', 'admin.view'],
  ['/admin/scenario-lab', 'Maintenance Sustainability Lab', 'देखभाल खर्च शाश्वतता प्रयोगशाळा', 'admin.view'],
  ['/admin/data-trust', 'Society Data Trust', 'सोसायटी डेटा विश्वास', 'admin.view'],
  ['/admin/ownership', 'Flat ownership register', 'सदनिका मालकी नोंदवही', 'admin.view'],
  ['/admin/control-room', 'Executive control room', 'कार्यकारी नियंत्रण कक्ष', 'admin.view'],
  ['/admin/flats', 'Flats', 'सदनिका', 'admin.view'],
  ['/admin/users', 'Users', 'सभासद', 'user.manage'],
  ['/admin/billing', 'Billing', 'बिलिंग', 'admin.view'],
  ['/admin/payments', 'Payments', 'पेमेंट्स', 'admin.view'],
  ['/admin/member-ledger', 'Member Financial 360°', 'सभासद आर्थिक खाते 360°', 'admin.view'],
  ['/admin/member-ledger/opening-control', 'Society opening balance control', 'सोसायटी प्रारंभिक शिल्लक नियंत्रण', 'admin.view'],
  ['/admin/collections-ageing', 'Collections & ageing', 'वसुली व थकबाकी वयोमान', 'admin.view'],
  ['/admin/collection-performance', 'Collection performance', 'वसुली कामगिरी', 'admin.view'],
  ['/admin/receipt-control', 'Receipt allocation control', 'पावती वाटप व ताळमेळ नियंत्रण', 'admin.view'],
  ['/admin/cash-receipt-intelligence', 'Cash receipt timing', 'प्रत्यक्ष वसुलीची वेळ', 'admin.view'],
  ['/admin/deposits', 'Deposits', 'ठेवी', 'admin.view'],
  ['/admin/approvals', 'Approvals', 'मंजुरी', 'admin.view'],
  ['/admin/requests', 'Service desk', 'तक्रार निवारण', 'admin.view'],
  ['/admin/gate', 'ClearBlock Gate · Access setup', 'ClearBlock Gate · सुरक्षा प्रवेश', 'gate.configure'],
  ['/admin/work-orders', 'Work orders', 'दुरुस्ती कामे', 'admin.view'],
  ['/admin/assets', 'Assets & AMC', 'मालमत्ता व AMC', 'admin.view'],
  ['/admin/inventory', 'Stores & inventory', 'साठा व इन्व्हेंटरी', 'admin.view'],
  ['/admin/asset-intelligence', 'Asset cost intelligence', 'मालमत्ता खर्च बुद्धिमत्ता', 'admin.view'],
  ['/admin/vendor-intelligence', 'Vendor intelligence', 'पुरवठादार बुद्धिमत्ता', 'admin.view'],
  ['/admin/asset-lifecycle', 'Asset lifecycle intelligence', 'मालमत्ता जीवनचक्र बुद्धिमत्ता', 'admin.view'],
  ['/admin/vendors', 'Vendors', 'पुरवठादार', 'admin.view'],
  ['/admin/procurement', 'Procurement intelligence', 'खरेदी व पुरवठा बुद्धिमत्ता', 'admin.view'],
  ['/admin/contracts', 'Contract intelligence', 'करार व्यवस्थापन', 'admin.view'],
  ['/admin/po-fulfilment', 'Delivery & invoice assurance', 'डिलिव्हरी व बिल तपासणी', 'admin.view'],
  ['/admin/governance', 'AGM & governance', 'सभा व ठराव व्यवस्थापन', 'admin.view'],
  ['/admin/resolution-execution', 'Resolution execution assurance', 'ठराव अंमलबजावणी व आश्वासन', 'admin.view'],
  ['/admin/project-lifecycle', 'Project lifecycle intelligence', 'प्रकल्प जीवनचक्र बुद्धिमत्ता', 'admin.view'],
  ['/admin/committee-briefing', 'Committee briefing pack', 'समिती बैठक माहिती संच', 'admin.view'],
  ['/admin/committee-accountability', 'Committee accountability', 'समिती उत्तरदायित्व', 'admin.view'],
  ['/admin/committee-directory', 'Committee directory & terms', 'समिती सदस्य व कार्यकाळ', 'admin.view'],
  ['/admin/committee-identity', 'Committee identity links', 'समिती सदस्य खाते जोडणी', 'admin.view'],
  ['/admin/committee-mentor', 'First 30-day Mentor', 'पहिले ३० दिवस · Mentor', 'admin.view'],
  ['/admin/guidance-settings', 'Guidance preferences', 'मार्गदर्शन प्राधान्ये', 'admin.view'],
  ['/admin/committee-onboarding', 'New committee guide', 'नवीन समिती मार्गदर्शक', 'admin.view'],
  ['/admin/committee-companion', 'Committee Companion', 'समिती कृती साथी', 'admin.view'],
  ['/admin/bylaw-navigator', 'Registered bye-law navigator', 'नोंदणीकृत उपविधी मार्गदर्शक', 'admin.view'],
  ['/admin/statutory-library', 'Statutory reference library', 'कायदे व ऑडिट संदर्भ ग्रंथालय', 'admin.view'],
  ['/admin/facilities-reliability', 'Facilities reliability intelligence', 'सुविधा विश्वासार्हता बुद्धिमत्ता', 'admin.view'],
  ['/admin/utility-cost-intelligence', 'Water & common-area cost intelligence', 'पाणी व सामायिक खर्च बुद्धिमत्ता', 'admin.view'],
  ['/admin/utility-register', 'Utility readings & deliveries', 'मीटर रीडिंग व टँकर नोंदी', 'admin.view'],
  ['/admin/utility-reconciliation', 'Utility resource-to-cost reconciliation', 'उपयोगिता साधन ते खर्च ताळमेळ', 'admin.view'],
  ['/admin/utility-invoice-assurance', 'Utility invoice measurement assurance', 'युटिलिटी बिल मोजमाप पडताळणी', 'admin.view'],
  ['/admin/financial-close', 'Annual close & audit pack', 'वार्षिक आर्थिक क्लोजिंग', 'admin.view'],
  ['/admin/meetings', 'Meetings', 'बैठक नोंदी', 'admin.view'],
  ['/admin/actions', 'Action tracker', 'कार्यवाही ट्रॅकर', 'admin.view'],
  ['/admin/documents', 'Documents', 'कागदपत्रे', 'document.review'],
  ['/admin/compliance', 'Compliance', 'अनुपालन', 'admin.view'],
  ['/admin/notices', 'Notices', 'सूचना', 'admin.view'],
  ['/admin/finance-assurance', 'Financial control cockpit', 'आर्थिक नियंत्रण कक्ष', 'admin.view'],
  ['/admin/finance', 'Finance insights', 'आर्थिक विश्लेषण', 'admin.view'],
  ['/admin/vouchers', 'Vouchers', 'व्हाउचर्स', 'voucher.manage'],
  ['/admin/bank-reconciliation', 'Bank reconciliation', 'बँक ताळमेळ', 'admin.view'],
  ['/admin/exports', 'Exports & MIS', 'अहवाल व MIS', 'export.view'],
  ['/admin/data-import', 'Data import', 'डेटा अपलोड', 'maintenance.manage'],
  ['/admin/migration', 'Historical migration', 'ऐतिहासिक डेटा स्थलांतर', 'maintenance.manage'],
  ['/admin/backup', 'Backup', 'बॅकअप', 'backup.run'],
  ['/admin/audit-evidence', 'Audit evidence command centre', 'ऑडिट पुरावा नियंत्रण कक्ष', 'audit.view'],
  ['/admin/assurance', 'Audit assurance', 'ऑडिट निरीक्षणे', 'audit.view'],
  ['/admin/audit', 'Audit log', 'ऑडिट नोंद', 'audit.view'],
];
const ADVANCED_NAV = new Set(["/admin/gate", "/admin/scenario-lab", "/admin/digital-twin", "/admin/intelligence", "/admin/data-trust", "/admin/ownership", "/admin/control-room", "/admin/member-ledger", "/admin/collections-ageing", "/admin/collection-performance", "/admin/receipt-control", "/admin/cash-receipt-intelligence", "/admin/deposits", "/admin/approvals", "/admin/assets", "/admin/inventory", "/admin/asset-intelligence", "/admin/vendor-intelligence", "/admin/asset-lifecycle", "/admin/vendors", "/admin/procurement", "/admin/contracts", "/admin/po-fulfilment", "/admin/governance", "/admin/resolution-execution", "/admin/project-lifecycle", "/admin/committee-briefing", "/admin/committee-accountability", "/admin/committee-directory", "/admin/committee-identity", "/admin/committee-onboarding", "/admin/committee-companion", "/admin/bylaw-navigator", "/admin/facilities-reliability", "/admin/utility-cost-intelligence", "/admin/utility-register", "/admin/utility-reconciliation", "/admin/utility-invoice-assurance", "/admin/financial-close", "/admin/finance-assurance", "/admin/vouchers", "/admin/bank-reconciliation", "/admin/exports", "/admin/data-import", "/admin/migration", "/admin/backup", "/admin/audit-evidence", "/admin/assurance", "/admin/audit"]);
export function homeFor(user) { return user?.role === 'GATE' ? '/gate' : user && user.role !== 'MEMBER' ? '/admin' : '/me'; }
function isActive(path, href) {
  if (path === href) return true;
  return href !== '/me' && href !== '/admin' && path.startsWith(`${href}/`);
}
function navFor(user, path, csrf) {
  const gateNav = [['/gate', 'Gate desk', 'गेट डेस्क', 'gate.view']];
  const items = user.role === 'GATE' ? gateNav.filter(([, , , action]) => can(user, action)) : user.role === 'MEMBER' ? MEMBER_NAV : ADMIN_NAV.filter(([, , , action]) => can(user, action));
  return html`<nav class="nav" id="main-navigation" aria-label="Main navigation">
    ${items.map(([href, en, mr]) => html`<a href="${href}" data-nav-tier="${ADVANCED_NAV.has(href) ? 'advanced' : 'essential'}" data-en="${en}" data-mr="${mr}"${raw(isActive(path, href) ? ' aria-current="page"' : '')}>${en}</a>`)}
    <form class="signout" method="post" action="/logout"><input type="hidden" name="_csrf" value="${csrf}"><button type="submit" class="link" data-en="Sign out" data-mr="बाहेर पडा">Sign out</button></form>
  </nav>`;
}
export function layout({ title, society, user, csrf, path, flash, body }) {
  const home = user ? homeFor(user) : '/login';
  return html`<!doctype html>
<html lang="mr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#07111f">
<link rel="manifest" href="/static/manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">

<title>${title} · ${society.name}</title>
<link rel="stylesheet" href="/static/app.css">
<script src="/static/app.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="brand">
    <a class="brand-logo-link" href="${home}" aria-label="ClearBlock A-to-Z home"><img class="brand-mark" src="/static/clearblock-mark.svg" alt=""></a>
    <span class="brand-copy"><a href="${home}" class="brand-wordmark" data-brand-wave="ClearBlock A-to-Z">ClearBlock <span>A-to-Z</span></a><small>${society.name} · सोसायटी व्यवस्थापन</small><span class="brand-usp" data-en="One society. Every task. One clear evidence trail." data-mr="एक सोसायटी. प्रत्येक काम. पुराव्याची स्पष्ट साखळी.">एक सोसायटी. प्रत्येक काम. पुराव्याची स्पष्ट साखळी.</span></span>
    <button type="button" class="tool-btn" data-pwa-install hidden>Install app</button>
    <small data-ios-install-hint hidden>iPhone/iPad: Safari → Share → Add to Home Screen</small>
    <small data-android-install-hint hidden>Android: open the Chrome menu (⋮) and choose Install app or Add to Home screen</small>
  </div>
  ${user ? html`<div class="header-tools" aria-label="Display settings">
    <button type="button" class="tool-btn" data-language-toggle aria-label="भाषा बदला">English</button>
    <button type="button" class="tool-btn" data-theme-toggle aria-label="Switch colour theme">☼ Theme</button>
    <button type="button" class="tool-btn" data-sound-toggle aria-label="ध्वनी बंद करा" aria-pressed="true">♪ ध्वनी सुरू</button>
    ${user.role !== 'MEMBER' ? html`<button type="button" class="tool-btn" data-simple-toggle data-simple-en="All tools" data-expanded-en="Simple view" data-simple-mr="सर्व साधने" data-expanded-mr="सुलभ दृश्य" aria-controls="main-navigation" aria-pressed="true">All tools</button>` : ''}
  </div>` : ''}
  ${user ? navFor(user, path, csrf) : ''}
  ${user ? html`<div class="nav-search-wrap"><span class="command-search-icon" aria-hidden="true">⌕</span><input id="nav-search" type="search" placeholder="काहीही शोधा… ( / दाबा )" aria-label="पृष्ठ शोधा" autocomplete="off"><kbd>/</kbd><span class="nav-search-hint">सर्व साधने शोधा · उघडण्यासाठी Enter · पुसण्यासाठी Esc</span></div>` : ''}
  ${user ? html`<nav class="mobile-dock" aria-label="Quick navigation">
    ${(user.role === 'MEMBER'
      ? [['/me','⌂','Home'],['/me/statement','▤','Statement'],['/me/requests','＋','Requests'],['/me/notices','◉','Notices']]
      : [['/admin/today','☀','Today'],['/admin/my-work','✓','My work'],['/admin/society-brain','✧','Brain'],['/admin/requests','◌','Helpdesk'],['/admin/finance','₹','Finance'],['/admin/work-orders','⚙','Works']].filter(([href]) => href === '/admin' || can(user, 'admin.view')))
      .map(([href, icon, label]) => html`<a href="${href}" ${raw(isActive(path, href) ? 'aria-current="page"' : '')}><span aria-hidden="true">${icon}</span><small>${label}</small></a>`)}
  </nav>` : ''}
</header>
<main id="main">
  ${flashBox(flash)}
  ${body}
</main>
<footer class="foot">
  <p data-en="Your data stays on this society's own server. Figures tagged verify rely on rules that a chartered accountant or advocate must confirm before anyone acts on them." data-mr="आपला डेटा सोसायटीच्या सर्व्हरवर सुरक्षित राहतो. ‘तपासा’ अशी खूण असलेले नियम वापरण्यापूर्वी सनदी लेखापाल किंवा वकिलांकडून पडताळा.">Your data stays on this society's own server. Figures tagged <span class="badge tone-warn">verify</span> rely on rules that a chartered accountant or advocate must confirm before anyone acts on them.</p>
</footer>
</body>
</html>`;
}
