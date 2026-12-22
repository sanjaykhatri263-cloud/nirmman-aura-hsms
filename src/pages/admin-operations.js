import { appendAudit } from '../audit.js';
import { can } from '../auth.js';
import { many, one, run, transaction } from '../db.js';
import { badge, card, field, fmtDate, form, html, rs, table, toneFor } from '../html.js';
import { HttpError } from '../http.js';
import {
  flashRedirect,
  idParam,
  optionalDate,
  parseCount,
  parseRupees,
  render,
  requireUser,
  text,
  UserError,
} from './common.js';

const ASSET_STATUSES = ['ACTIVE', 'UNDER_REPAIR', 'RETIRED'];
const WORK_STATUSES = ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const statusLabel = (s) => ({ ACTIVE: 'Active', UNDER_REPAIR: 'Under repair', RETIRED: 'Retired', OPEN: 'Open', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled' })[s] ?? s;
const priorityLabel = (s) => ({ LOW: 'Low', MEDIUM: 'Normal', HIGH: 'High', URGENT: 'Urgent' })[s] ?? s;

function optionalForeignId(value, label) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (!/^\\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) <= 0) throw new UserError(`Choose a valid ${label}.`);
  return Number(raw);
}

function vendorsPage(r) {
  requireUser(r, 'admin.view');
  const rows = many(r.c.db, 'SELECT * FROM vendors ORDER BY active DESC, name COLLATE NOCASE LIMIT 500');
  const editable = can(r.user, 'maintenance.manage');
  render(r, {
    title: 'Vendors',
    body: html`
      <h1>Vendor directory</h1>
      <p class="muted">Keep electrician, lift, plumbing, security, housekeeping and other service-provider contacts in one committee register. Do not store bank passwords or identity documents here.</p>
      ${card('Active vendors', String(rows.filter((v) => v.active).length), 'Registered service providers')}
      ${table(
        [{ label: 'Vendor' }, { label: 'Service' }, { label: 'Contact person' }, { label: 'Phone' }, { label: 'Email' }, { label: 'Status' }],
        rows.map((v) => [v.name, v.category, v.contact_person || '—', v.phone || '—', v.email || '—', badge(v.active ? 'Active' : 'Inactive', v.active ? 'good' : 'muted')]),
        { empty: 'No vendors registered yet.' },
      )}
      ${editable ? html`<h2>Add a vendor</h2>
        ${form({ action: '/admin/vendors', csrf: r.csrf, submit: 'Save vendor', body: html`
          ${field({ label: 'Vendor / business name', name: 'name', required: true })}
          ${field({ label: 'Service category', name: 'category', required: true, placeholder: 'e.g. Lift AMC, Plumbing, Security' })}
          ${field({ label: 'Contact person', name: 'contact_person' })}
          ${field({ label: 'Phone', name: 'phone', type: 'tel' })}
          ${field({ label: 'Email', name: 'email', type: 'email' })}
          ${field({ label: 'Notes', name: 'notes', type: 'textarea' })}
        `})}` : ''}
    `,
  });
}

function createVendor(r) {
  requireUser(r, 'maintenance.manage');
  const name = text(r.fields.name, 120);
  const category = text(r.fields.category, 80);
  const contact = text(r.fields.contact_person, 100);
  const phone = text(r.fields.phone, 30);
  const email = text(r.fields.email, 254).toLowerCase();
  const notes = text(r.fields.notes, 1000);
  if (!name || !category) throw new UserError('Enter the vendor name and service category.');
  if (email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new UserError('Enter a valid vendor email address.');
  transaction(r.c.db, () => {
    const saved = run(r.c.db, 'INSERT INTO vendors (name, category, contact_person, phone, email, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      name, category, contact || null, phone || null, email || null, notes || null, new Date().toISOString());
    appendAudit(r.c.db, { actorId: r.user.id, action: 'VENDOR_CREATED', entity: 'vendors', entityId: saved.lastId, payload: { category } });
  });
  flashRedirect(r, '/admin/vendors', 'ok', 'Vendor added to the directory.');
}

function assetsPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const rows = many(db, `SELECT a.*, v.name AS vendor_name FROM assets a LEFT JOIN vendors v ON v.id = a.vendor_id
    ORDER BY CASE a.status WHEN 'UNDER_REPAIR' THEN 0 WHEN 'ACTIVE' THEN 1 ELSE 2 END, a.next_service_on IS NULL, a.next_service_on LIMIT 500`);
  const vendors = many(db, 'SELECT id, name FROM vendors WHERE active = 1 ORDER BY name COLLATE NOCASE');
  const editable = can(r.user, 'maintenance.manage');
  const today = new Date().toISOString().slice(0, 10);
  const due = rows.filter((a) => a.status !== 'RETIRED' && a.next_service_on && a.next_service_on <= today).length;
  render(r, {
    title: 'Assets & AMC',
    body: html`
      <h1>Building assets & service calendar</h1>
      <p class="muted">Register shared building equipment and track warranty, AMC provider and next service. Add only common-property assets, not personal flat appliances.</p>
      <section class="cards">
        ${card('Assets registered', String(rows.length), 'Building equipment')}
        ${card('Service due', String(due), 'Due today or overdue', due ? 'warn' : '')}
        ${card('Under repair', String(rows.filter((a) => a.status === 'UNDER_REPAIR').length), 'Needs follow-up')}
      </section>
      ${table(
        [{ label: 'Asset / equipment' }, { label: 'Category' }, { label: 'Location' }, { label: 'Vendor / AMC' }, { label: 'Warranty until' }, { label: 'Next service' }, { label: 'Status' }, { label: 'Update' }],
        rows.map((a) => [
          a.name, a.category, a.location || '—', a.vendor_name || 'Not assigned',
          a.warranty_until ? fmtDate(a.warranty_until) : '—',
          a.next_service_on ? fmtDate(a.next_service_on) : 'Not scheduled',
          badge(statusLabel(a.status), toneFor(a.status)),
          editable && a.status !== 'RETIRED' ? form({ action: `/admin/assets/${a.id}/status`, csrf: r.csrf, submit: 'Update', body: field({ label: 'Status', name: 'status', type: 'select', value: a.status, options: ASSET_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })) }) }) : '—',
        ]),
        { empty: 'No building assets registered yet.' },
      )}
      ${editable ? html`<h2>Register an asset</h2>
        ${form({ action: '/admin/assets', csrf: r.csrf, submit: 'Save asset', body: html`
          ${field({ label: 'Asset name', name: 'name', required: true, placeholder: 'e.g. Passenger Lift 1' })}
          ${field({ label: 'Category', name: 'category', required: true, placeholder: 'Lift, pump, DG set, fire system, STP…' })}
          ${field({ label: 'Location', name: 'location', placeholder: 'e.g. A Wing machine room' })}
          ${field({ label: 'Installed on', name: 'installed_on', type: 'date' })}
          ${field({ label: 'Warranty until', name: 'warranty_until', type: 'date' })}
          ${field({ label: 'Service interval (months)', name: 'service_interval_months', type: 'number', min: '1', max: '120' })}
          ${field({ label: 'Next service due', name: 'next_service_on', type: 'date' })}
          ${field({ label: 'AMC / service vendor', name: 'vendor_id', type: 'select', options: [{ value: '', label: 'Not assigned' }, ...vendors.map((v) => ({ value: v.id, label: v.name }))] })}
          ${field({ label: 'Notes', name: 'notes', type: 'textarea' })}
        `})}` : ''}
    `,
  });
}

function createAsset(r) {
  requireUser(r, 'maintenance.manage');
  const name = text(r.fields.name, 120);
  const category = text(r.fields.category, 80);
  if (!name || !category) throw new UserError('Enter the asset name and category.');
  const location = text(r.fields.location, 120);
  const installed = optionalDate(r.fields.installed_on, 'Installation date');
  const warranty = optionalDate(r.fields.warranty_until, 'Warranty date');
  const nextService = optionalDate(r.fields.next_service_on, 'Next service date');
  const intervalRaw = String(r.fields.service_interval_months ?? '').trim();
  const interval = intervalRaw ? parseCount(intervalRaw) : null;
  if (intervalRaw && (!interval || interval > 120)) throw new UserError('Service interval must be between 1 and 120 months.');
  const vendorId = optionalForeignId(r.fields.vendor_id, 'vendor');
  if (vendorId && !one(r.c.db, 'SELECT id FROM vendors WHERE id = ? AND active = 1', vendorId)) throw new UserError('That vendor is not available.');
  const notes = text(r.fields.notes, 1000);
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO assets (name, category, location, installed_on, warranty_until, service_interval_months, next_service_on, vendor_id, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      name, category, location || null, installed, warranty, interval, nextService, vendorId, notes || null, now, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'ASSET_CREATED', entity: 'assets', entityId: saved.lastId, payload: { category } });
  });
  flashRedirect(r, '/admin/assets', 'ok', 'Building asset registered.');
}

function updateAssetStatus(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id);
  const status = text(r.fields.status, 30);
  if (!ASSET_STATUSES.includes(status)) throw new UserError('Choose a valid asset status.');
  const asset = one(r.c.db, 'SELECT id, status FROM assets WHERE id = ?', id);
  if (!asset) throw new HttpError(404, 'Asset not found.');
  if (asset.status === 'RETIRED' && status !== 'RETIRED') throw new UserError('A retired asset cannot be reactivated in this register. Add a new record if it is replaced.');
  transaction(r.c.db, () => {
    run(r.c.db, 'UPDATE assets SET status = ?, updated_at = ? WHERE id = ?', status, new Date().toISOString(), id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'ASSET_STATUS_CHANGED', entity: 'assets', entityId: id, payload: { from: asset.status, to: status } });
  });
  flashRedirect(r, '/admin/assets', 'ok', 'Asset status updated.');
}

function workOrdersPage(r) {
  requireUser(r, 'admin.view');
  const { db } = r.c;
  const rows = many(db, `SELECT w.*, a.name AS asset_name, v.name AS vendor_name, u.name AS creator
    FROM work_orders w LEFT JOIN assets a ON a.id = w.asset_id LEFT JOIN vendors v ON v.id = w.vendor_id
    LEFT JOIN users u ON u.id = w.created_by ORDER BY CASE w.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END,
    w.due_on IS NULL, w.due_on, w.id DESC LIMIT 500`);
  const assets = many(db, "SELECT id, name FROM assets WHERE status <> 'RETIRED' ORDER BY name");
  const vendors = many(db, 'SELECT id, name FROM vendors WHERE active = 1 ORDER BY name');
  const editable = can(r.user, 'maintenance.manage');
  const today = new Date().toISOString().slice(0, 10);
  const open = rows.filter((w) => ['OPEN', 'IN_PROGRESS'].includes(w.status));
  const overdue = open.filter((w) => w.due_on && w.due_on < today).length;
  render(r, {
    title: 'Work orders',
    body: html`
      <h1>Repairs & work orders</h1>
      <p class="muted">Record the issue, assign a vendor, set a due date and track completion. Financial payments are not posted here; record approved invoices through the society voucher and approval process.</p>
      <section class="cards">
        ${card('Open work', String(open.length), 'Awaiting action')}
        ${card('Overdue', String(overdue), 'Past due date', overdue ? 'warn' : '')}
        ${card('Completed', String(rows.filter((w) => w.status === 'COMPLETED').length), 'In this register')}
      </section>
      ${table(
        [{ label: 'Issue / job' }, { label: 'Asset' }, { label: 'Vendor' }, { label: 'Priority' }, { label: 'Due' }, { label: 'Estimate' }, { label: 'Status' }, { label: 'Action' }],
        rows.map((w) => [
          html`<strong>${w.title}</strong><br><small>${w.description}</small>`,
          w.asset_name || 'General',
          w.vendor_name || 'Unassigned',
          badge(priorityLabel(w.priority), w.priority === 'URGENT' ? 'bad' : w.priority === 'HIGH' ? 'warn' : 'muted'),
          w.due_on ? fmtDate(w.due_on) : '—',
          w.estimated_cost_paise === null ? '—' : rs(w.estimated_cost_paise),
          badge(statusLabel(w.status), toneFor(w.status)),
          editable && ['OPEN', 'IN_PROGRESS'].includes(w.status)
            ? form({ action: `/admin/work-orders/${w.id}/status`, csrf: r.csrf, submit: 'Update', body: field({ label: 'Move to', name: 'status', type: 'select', value: w.status, options: (w.status === 'OPEN' ? ['IN_PROGRESS', 'CANCELLED'] : ['COMPLETED', 'CANCELLED']).map((s) => ({ value: s, label: statusLabel(s) })) }) })
            : '—',
        ]),
        { empty: 'No work orders yet. Record the first repair or maintenance task below.' },
      )}
      ${editable ? html`<h2>Log a repair / work order</h2>
        ${form({ action: '/admin/work-orders', csrf: r.csrf, submit: 'Create work order', body: html`
          ${field({ label: 'Issue / job title', name: 'title', required: true, placeholder: 'e.g. A Wing overhead pump vibration' })}
          ${field({ label: 'Description and location', name: 'description', required: true, type: 'textarea' })}
          ${field({ label: 'Related asset', name: 'asset_id', type: 'select', options: [{ value: '', label: 'General / not linked' }, ...assets.map((a) => ({ value: a.id, label: a.name }))] })}
          ${field({ label: 'Assigned vendor', name: 'vendor_id', type: 'select', options: [{ value: '', label: 'Not assigned yet' }, ...vendors.map((v) => ({ value: v.id, label: v.name }))] })}
          ${field({ label: 'Priority', name: 'priority', type: 'select', value: 'MEDIUM', options: PRIORITIES.map((p) => ({ value: p, label: priorityLabel(p) })) })}
          ${field({ label: 'Target completion date', name: 'due_on', type: 'date' })}
          ${field({ label: 'Estimated cost (₹, optional)', name: 'estimated_cost', placeholder: 'Estimate only; no payment is recorded' })}
        `})}` : ''}
    `,
  });
}

function createWorkOrder(r) {
  requireUser(r, 'maintenance.manage');
  const title = text(r.fields.title, 140);
  const description = text(r.fields.description, 2000);
  if (!title || !description) throw new UserError('Enter the work title and describe the issue.');
  const assetId = optionalForeignId(r.fields.asset_id, 'asset');
  const vendorId = optionalForeignId(r.fields.vendor_id, 'vendor');
  if (assetId && !one(r.c.db, "SELECT id FROM assets WHERE id = ? AND status <> 'RETIRED'", assetId)) throw new UserError('Choose an active building asset.');
  if (vendorId && !one(r.c.db, 'SELECT id FROM vendors WHERE id = ? AND active = 1', vendorId)) throw new UserError('Choose an active vendor.');
  const priority = text(r.fields.priority, 20);
  if (!PRIORITIES.includes(priority)) throw new UserError('Choose a valid priority.');
  const dueOn = optionalDate(r.fields.due_on, 'Target completion date');
  const estimateRaw = String(r.fields.estimated_cost ?? '').trim();
  const estimate = estimateRaw ? parseRupees(estimateRaw) : null;
  if (estimateRaw && (estimate === null || estimate <= 0)) throw new UserError('Enter a valid estimated cost in rupees, up to two decimal places.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    const saved = run(r.c.db, `INSERT INTO work_orders (asset_id, vendor_id, title, description, priority, estimated_cost_paise, opened_on, due_on, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      assetId, vendorId, title, description, priority, estimate, now.slice(0, 10), dueOn, r.user.id, now, now);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'WORK_ORDER_CREATED', entity: 'work_orders', entityId: saved.lastId, payload: { priority, assetId, vendorId } });
  });
  flashRedirect(r, '/admin/work-orders', 'ok', 'Work order created and added to the follow-up list.');
}

function updateWorkOrderStatus(r) {
  requireUser(r, 'maintenance.manage');
  const id = idParam(r.params.id);
  const next = text(r.fields.status, 30);
  if (!WORK_STATUSES.includes(next)) throw new UserError('Choose a valid work-order status.');
  const work = one(r.c.db, 'SELECT id, status FROM work_orders WHERE id = ?', id);
  if (!work) throw new HttpError(404, 'Work order not found.');
  const allowed = work.status === 'OPEN' ? ['IN_PROGRESS', 'CANCELLED'] : work.status === 'IN_PROGRESS' ? ['COMPLETED', 'CANCELLED'] : [];
  if (!allowed.includes(next)) throw new UserError('That status change is not allowed. Refresh the page and choose the next available step.');
  const now = new Date().toISOString();
  transaction(r.c.db, () => {
    run(r.c.db, 'UPDATE work_orders SET status = ?, completed_on = ?, updated_at = ? WHERE id = ?',
      next, next === 'COMPLETED' ? now.slice(0, 10) : null, now, id);
    appendAudit(r.c.db, { actorId: r.user.id, action: 'WORK_ORDER_STATUS_CHANGED', entity: 'work_orders', entityId: id, payload: { from: work.status, to: next } });
  });
  flashRedirect(r, '/admin/work-orders', 'ok', `Work order moved to ${statusLabel(next)}.`);
}

export function adminOperationsRoutes(router) {
  router
    .get('/admin/vendors', vendorsPage)
    .post('/admin/vendors', createVendor, { back: '/admin/vendors' })
    .get('/admin/assets', assetsPage)
    .post('/admin/assets', createAsset, { back: '/admin/assets' })
    .post('/admin/assets/:id/status', updateAssetStatus, { back: '/admin/assets' })
    .get('/admin/work-orders', workOrdersPage)
    .post('/admin/work-orders', createWorkOrder, { back: '/admin/work-orders' })
    .post('/admin/work-orders/:id/status', updateWorkOrderStatus, { back: '/admin/work-orders' });
}
