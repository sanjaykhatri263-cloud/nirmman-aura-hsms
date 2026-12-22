import { appendAudit } from './audit.js';
import { can } from './auth.js';
import { many, one, run, transaction } from './db.js';
import { badge, card, field, fmtDate, form, html, table } from './html.js';
import { HttpError } from './http.js';
import { flashRedirect, idParam, render, requireUser, text, UserError } from './pages/common.js';

function milli(value, { signed = false } = {}) {
  const raw = String(value ?? '').trim();
  const pattern = signed ? /^-?\\d{1,7}(\\.\\d{1,3})?$/ : /^\\d{1,7}(\\.\\d{1,3})?$/;
  if (!pattern.test(raw) || raw === '' || raw === '-0' || raw === '-0.000') return null;
  const result = Math.round(Number(raw) * 1000);
  return Number.isSafeInteger(result) ? result : null;
}

function qty(value) {
  const n = Number(value || 0) / 1000;
  return n.toFixed(3).replace(/\\.?0+$/, '');
}

function inventoryPage(r) {
  requireUser(r, 'admin.view');
  const db = r.c.db;
  const items = many(db, `SELECT i.*,
      COALESCE((SELECT SUM(m.quantity_delta_milli) FROM inventory_movements m WHERE m.item_id=i.id),0) AS on_hand_milli,
      (SELECT COUNT(*) FROM inventory_movements m WHERE m.item_id=i.id) AS movement_count
    FROM inventory_items i ORDER BY i.active DESC,i.category COLLATE NOCASE,i.name COLLATE NOCASE LIMIT 500`);
  const movements = many(db, `SELECT m.*,i.item_code,i.name AS item_name,i.unit,v.name AS vendor_name,w.title AS work_order_title,u.name AS recorder
    FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id
    LEFT JOIN vendors v ON v.id=m.vendor_id LEFT JOIN work_orders w ON w.id=m.work_order_id
    LEFT JOIN users u ON u.id=m.recorded_by ORDER BY m.created_at DESC,m.id DESC LIMIT 100`);
  const vendors = many(db, 'SELECT id,name FROM vendors WHERE active=1 ORDER BY name COLLATE NOCASE');
  const jobs = many(db, "SELECT id,title FROM work_orders WHERE status IN ('OPEN','IN_PROGRESS') ORDER BY id DESC LIMIT 200");
  const editable = can(r.user, 'maintenance.manage');
  const active = items.filter(x => x.active);
  const low = active.filter(x => x.on_hand_milli <= x.minimum_stock_milli);
  const totalUnits = active.reduce((n,x)=>n+x.on_hand_milli,0);
  render(r, { title: 'Stores & inventory control', body: html`
    <header class="page-heading">
      <p class="eyebrow">FACILITIES ERP · STOCK CONTROL</p>
      <h1>Stores & inventory control</h1>
      <p class="muted">Track common-area spares and consumables with an append-only stock ledger. Every receipt, issue and adjustment has a reference, evidence and accountable recorder.</p>
      <p><a href="/admin/work-orders">Work orders</a> · <a href="/admin/procurement">Procurement</a> · <a href="/admin/po-fulfilment">Purchase orders & invoices</a> · <a href="/admin/asset-lifecycle">Asset lifecycle</a></p>
    </header>
    <section class="grid-cards">
      ${card('Active stock items',String(active.length),'Registered store items')}
      ${card('Reorder attention',String(low.length),'At or below minimum level',low.length?'warn':'good')}
      ${card('Recorded stock units',qty(totalUnits),'Mixed units; not a monetary valuation')}
      ${card('Movements recorded',String(movements.length),'Latest 100 shown')}
    </section>
    <section class="panel">
      <h2>Stock register</h2>
      <p class="muted">Available quantity is calculated from the movement ledger, not manually overwritten. Set a minimum stock level to surface replenishment needs. No monetary value is inferred.</p>
      ${table([{label:'Item / code'},{label:'Category'},{label:'Available',align:'right'},{label:'Minimum',align:'right'},{label:'Movement history'},{label:'Status'}],
        items.map(i=>[html`<strong>${i.name}</strong><small class="muted"> · ${i.item_code} · ${i.unit}</small>`,i.category,qty(i.on_hand_milli)+' '+i.unit,qty(i.minimum_stock_milli)+' '+i.unit,String(i.movement_count),i.active?(i.on_hand_milli<=i.minimum_stock_milli?badge('REORDER','warn'):badge('IN STOCK','good')):badge('INACTIVE','muted')]),
        {empty:'No inventory items yet. Add common spares or consumables to start the stock register.'})}
    </section>
    <section class="panel">
      <h2>Recent stock movements</h2>
      <p class="muted">Entries are immutable. Correct a mistake with a new, referenced adjustment rather than editing history.</p>
      ${table([{label:'Date / item'},{label:'Movement'},{label:'Quantity',align:'right'},{label:'Reference / evidence'},{label:'Linked work / vendor'},{label:'Recorded by'}],
        movements.map(m=>[html`<strong>${fmtDate(m.created_at.slice(0,10))}</strong><small class="muted"> · ${m.item_code} · ${m.item_name}</small>`,badge(m.movement_type,m.movement_type==='ISSUE'?'warn':m.movement_type==='RECEIVE'?'good':'muted'),(m.quantity_delta_milli>0?'+':'')+qty(m.quantity_delta_milli)+' '+m.unit,html`${m.movement_reference}<small class="muted">${m.evidence_reference}</small>`,html`${m.work_order_title||'—'}<small class="muted">${m.vendor_name||''}</small>`,m.recorder||'—']),
        {empty:'No stock movements recorded yet.'})}
    </section>
    ${editable?html`
      <section class="panel">
        <h2>Register a stock item</h2>
        ${form({action:'/admin/inventory/items',csrf:r.csrf,submit:'Add inventory item',body:html`
          ${field({label:'Item code / SKU',name:'item_code',required:true,placeholder:'e.g. ELEC-MCB-32A'})}
          ${field({label:'Item name',name:'name',required:true,placeholder:'e.g. 32A MCB, pump seal, LED tube'})}
          ${field({label:'Category',name:'category',required:true,placeholder:'Electrical, plumbing, safety, housekeeping…'})}
          ${field({label:'Unit of measure',name:'unit',required:true,placeholder:'pcs, litre, kg, metre, box…'})}
          ${field({label:'Minimum stock level',name:'minimum_stock',value:'0',required:true,placeholder:'Use the same unit; up to 3 decimals'})}
          ${field({label:'Notes',name:'notes',type:'textarea'})}
        `})}
      </section>
      <section class="panel">
        <h2>Record stock movement</h2>
        <p class="muted">Receive adds stock; issue consumes stock; adjustment records a signed correction. Issues can be tied to an active work order. Each entry requires a unique reference for that item and a supporting evidence reference.</p>
        ${form({action:'/admin/inventory/movements',csrf:r.csrf,submit:'Record movement',body:html`
          ${field({label:'Inventory item',name:'item_id',type:'select',required:true,options:[{value:'',label:'Choose item'},...active.map(i=>({value:i.id,label:`${i.item_code} · ${i.name} (${qty(i.on_hand_milli)} ${i.unit} available)`}))]})}
          ${field({label:'Movement type',name:'movement_type',type:'select',value:'RECEIVE',options:[{value:'RECEIVE',label:'Receive stock (+)'},{value:'ISSUE',label:'Issue stock (−)'},{value:'ADJUSTMENT',label:'Adjustment (+ / −)'}]})}
          ${field({label:'Quantity',name:'quantity',required:true,placeholder:'e.g. 5 or -2.5 for adjustment only'})}
          ${field({label:'Movement reference',name:'movement_reference',required:true,placeholder:'Invoice / issue slip / stock count reference'})}
          ${field({label:'Evidence reference',name:'evidence_reference',required:true,placeholder:'Document vault ID or physical record reference'})}
          ${field({label:'Vendor (for receipts, optional)',name:'vendor_id',type:'select',options:[{value:'',label:'Not linked'},...vendors.map(v=>({value:v.id,label:v.name}))]})}
          ${field({label:'Work order (for issues, optional)',name:'work_order_id',type:'select',options:[{value:'',label:'Not linked'},...jobs.map(w=>({value:w.id,label:`#${w.id} · ${w.title}`}))]})}
          ${field({label:'Reason / usage note',name:'note',type:'textarea',required:true,placeholder:'Why was stock received, issued or adjusted?'})}
        `})}
      </section>
    `:html`<p class="notice">You have read-only access to inventory. A maintenance officer can record stock movements.</p>`}
    <p class="muted">Control boundary: this first release tracks quantities and references only. It does not book accounting expenses, create purchase orders, value inventory, certify invoices or automatically receive goods from a delivery.</p>
  `});
}

function createItem(r) {
  requireUser(r,'maintenance.manage');
  const itemCode=text(r.fields.item_code,40).toUpperCase();
  const name=text(r.fields.name,120), category=text(r.fields.category,80), unit=text(r.fields.unit,20);
  const minimumRaw=String(r.fields.minimum_stock??'').trim();
  const minimum=milli(minimumRaw);
  const notes=text(r.fields.notes,1000);
  if(!/^[A-Z0-9][A-Z0-9._/-]{1,39}$/.test(itemCode)||!name||!category||!unit) throw new UserError('Enter a valid item code, name, category and unit.');
  if(minimum===null) throw new UserError('Minimum stock must be zero or a positive quantity with up to three decimals.');
  const now=new Date().toISOString();
  transaction(r.c.db,()=>{
    const saved=run(r.c.db,`INSERT INTO inventory_items (item_code,name,category,unit,minimum_stock_milli,notes,created_by,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`,itemCode,name,category,unit,minimum,notes||null,r.user.id,now,now);
    appendAudit(r.c.db,{actorId:r.user.id,action:'INVENTORY_ITEM_CREATED',entity:'inventory_items',entityId:saved.lastId,payload:{itemCode,category,unit}});
  });
  flashRedirect(r,'/admin/inventory','ok','Inventory item registered. Record an opening receipt with its source evidence.');
}

function recordMovement(r) {
  requireUser(r,'maintenance.manage');
  const itemId=Number(r.fields.item_id);
  if(!Number.isSafeInteger(itemId)||itemId<=0) throw new UserError('Choose a valid inventory item.');
  const item=one(r.c.db,'SELECT * FROM inventory_items WHERE id=? AND active=1',itemId);
  if(!item) throw new HttpError(404,'Active inventory item not found.');
  const kind=text(r.fields.movement_type,20);
  if(!['RECEIVE','ISSUE','ADJUSTMENT'].includes(kind)) throw new UserError('Choose a valid movement type.');
  const raw=String(r.fields.quantity??'').trim();
  const parsed=milli(raw,{signed:kind==='ADJUSTMENT'});
  if(parsed===null||parsed===0||(kind!=='ADJUSTMENT'&&parsed<0)||(kind==='ADJUSTMENT'&&parsed===0)) throw new UserError('Enter a non-zero quantity; only adjustments may use a negative quantity.');
  const delta=kind==='ISSUE'?-parsed:parsed;
  const reference=text(r.fields.movement_reference,100);
  const evidence=text(r.fields.evidence_reference,160);
  const note=text(r.fields.note,1000);
  if(reference.length<3||evidence.length<3||note.length<5) throw new UserError('Enter a meaningful movement reference, evidence reference and reason.');
  const vendorRaw=String(r.fields.vendor_id??'').trim(), workRaw=String(r.fields.work_order_id??'').trim();
  const vendorId=vendorRaw?Number(vendorRaw):null, workOrderId=workRaw?Number(workRaw):null;
  if(vendorRaw&&(!Number.isSafeInteger(vendorId)||!one(r.c.db,'SELECT id FROM vendors WHERE id=? AND active=1',vendorId))) throw new UserError('Choose an active vendor.');
  if(workRaw&&(!Number.isSafeInteger(workOrderId)||!one(r.c.db,"SELECT id FROM work_orders WHERE id=? AND status IN ('OPEN','IN_PROGRESS')",workOrderId))) throw new UserError('Choose an open or in-progress work order.');
  if(kind==='RECEIVE'&&workOrderId) throw new UserError('Link stock receipts to their vendor and source document; link consumption to a work order.');
  if(kind==='ISSUE'&&vendorId) throw new UserError('Vendor linkage is for receipts; issue stock to the responsible work order.');
  const now=new Date().toISOString();
  transaction(r.c.db,()=>{
    const current=one(r.c.db,'SELECT COALESCE(SUM(quantity_delta_milli),0) AS balance FROM inventory_movements WHERE item_id=?',itemId).balance;
    if(current+delta<0) throw new UserError(`Insufficient stock. Available: ${qty(current)} ${item.unit}.`);
    run(r.c.db,`INSERT INTO inventory_movements (item_id,movement_type,quantity_delta_milli,movement_reference,evidence_reference,vendor_id,work_order_id,note,recorded_by,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,itemId,kind,delta,reference,evidence,vendorId,workOrderId,note,r.user.id,now);
    appendAudit(r.c.db,{actorId:r.user.id,action:'INVENTORY_STOCK_MOVEMENT_RECORDED',entity:'inventory_items',entityId:itemId,payload:{movementType:kind,quantityDeltaMilli:delta,reference,workOrderId,vendorId}});
  });
  flashRedirect(r,'/admin/inventory','ok','Stock movement recorded. The stock balance has been recalculated from the ledger.');
}

export function inventoryRoutes(router) {
  router
    .get('/admin/inventory',inventoryPage)
    .post('/admin/inventory/items',createItem,{back:'/admin/inventory'})
    .post('/admin/inventory/movements',recordMovement,{back:'/admin/inventory'});
}
