import { can } from './auth.js';
import { flashBox, html, raw } from './html.js';

/** Page frame: header, navigation filtered by role, flash message, and footer. */

const MEMBER_NAV = [
  ['/me', 'Home'],
  ['/me/statement', 'Statement'],
  ['/me/documents', 'Documents'],
  ['/me/notices', 'Notices'],
  ['/me/requests', 'Requests'],
];

const ADMIN_NAV = [
  ['/admin', 'Overview', 'admin.view'],
  ['/admin/flats', 'Flats', 'admin.view'],
  ['/admin/users', 'Users', 'user.manage'],
  ['/admin/billing', 'Billing', 'admin.view'],
  ['/admin/payments', 'Payments', 'admin.view'],
  ['/admin/deposits', 'Deposits', 'admin.view'],
  ['/admin/approvals', 'Approvals', 'admin.view'],
  ['/admin/documents', 'Documents', 'document.review'],
  ['/admin/compliance', 'Compliance', 'admin.view'],
  ['/admin/notices', 'Notices', 'admin.view'],
  ['/admin/vouchers', 'Vouchers', 'voucher.manage'],
  ['/admin/exports', 'Exports', 'export.view'],
  ['/admin/backup', 'Backup', 'backup.run'],
  ['/admin/audit', 'Audit log', 'audit.view'],
];

/** Where a signed-in user lands. */
export function homeFor(user) {
  return user && user.role !== 'MEMBER' ? '/admin' : '/me';
}

function isActive(path, href) {
  if (path === href) return true;
  return href !== '/me' && href !== '/admin' && path.startsWith(`${href}/`);
}

function navFor(user, path, csrf) {
  const items = user.role === 'MEMBER' ? MEMBER_NAV : ADMIN_NAV.filter(([, , action]) => can(user, action)).map(([href, label]) => [href, label]);
  return html`<nav class="nav" aria-label="Main">
    ${items.map(([href, label]) => html`<a href="${href}"${raw(isActive(path, href) ? ' aria-current="page"' : '')}>${label}</a>`)}
    <form class="signout" method="post" action="/logout"><input type="hidden" name="_csrf" value="${csrf}"><button type="submit" class="link">Sign out</button></form>
  </nav>`;
}

/**
 * @param {{ title: string, society: { name: string }, user: object|null, csrf: string, path: string, flash: object|null, body: unknown }} args
 */
export function layout({ title, society, user, csrf, path, flash, body }) {
  const home = user ? homeFor(user) : '/login';
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>${title} · ${society.name}</title>
<link rel="stylesheet" href="/static/app.css">
<script src="/static/app.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="brand"><a href="${home}">${society.name}</a></div>
  ${user ? navFor(user, path, csrf) : ''}
</header>
<main id="main">
  ${flashBox(flash)}
  ${body}
</main>
<footer class="foot">
  <p>Your data stays on this society's own server. Figures tagged <span class="badge tone-warn">verify</span> rely on rules that a chartered accountant or advocate must confirm before anyone acts on them.</p>
</footer>
</body>
</html>`;
}
