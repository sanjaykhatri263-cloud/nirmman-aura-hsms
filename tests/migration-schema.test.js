import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';

let db;
afterEach(()=>{if(db){db.close();db=null;}});

test('schema v48 adds member-safe request history and preserves existing records',()=>{
  db=openDatabase(':memory:');
  migrate(db);
  const userId=run(db,"INSERT INTO users (name,role,created_at) VALUES ('Migration Operator','SECRETARY','2026-01-01T00:00:00.000Z')").lastId;
  db.exec('DROP TABLE migration_batches');
  db.exec("CREATE TABLE migration_batches (id INTEGER PRIMARY KEY, batch_ref TEXT NOT NULL UNIQUE, entity TEXT NOT NULL CHECK (entity IN ('VENDORS','ASSETS')), filename TEXT NOT NULL, sha256 TEXT NOT NULL, payload_json TEXT NOT NULL, preview_json TEXT NOT NULL, created_ids_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'PREVIEWED' CHECK (status IN ('PREVIEWED','APPLIED','ROLLED_BACK')), created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, applied_at TEXT, rolled_back_at TEXT)");
  run(db,"INSERT INTO migration_batches (batch_ref,entity,filename,sha256,payload_json,preview_json,created_by,created_at) VALUES ('MIG-LEGACY','VENDORS','vendors.csv','abc','[]','{}',?,'2026-01-01T00:00:00.000Z')",userId);
  migrate(db);
  const legacy=one(db,"SELECT * FROM migration_batches WHERE batch_ref='MIG-LEGACY'");
  assert.equal(legacy.entity,'VENDORS');
  assert.equal(legacy.sha256,'abc');
  assert.equal(one(db,'PRAGMA user_version').user_version,48);
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='voucher_work_order_links'"));
  assert.ok(db.prepare('PRAGMA table_info(procurement_requests)').all().some(column=>column.name==='resolution_id'));
  assert.ok(db.prepare('PRAGMA index_list(procurement_requests)').all().some(index=>index.name==='procurement_requests_resolution_idx'));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='contract_service_visits'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='purchase_delivery_inventory_links'"));
  assert.ok(db.prepare('PRAGMA table_info(vouchers)').all().some(column=>column.name==='vendor_id'));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='vendor_invoice_voucher_links'"));
  assert.ok(db.prepare('PRAGMA table_info(member_requests)').all().some(column=>column.name==='resolved_at'));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='member_request_events'"));
  assert.ok(db.prepare('PRAGMA index_list(member_request_events)').all().some(index=>index.name==='member_request_events_history_idx'));
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='member_request_events_no_update'").get());
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='member_request_events_no_delete'").get());
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='member_request_feedback'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='notice_acknowledgements'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='utility_invoice_lines'"));
  assert.ok(db.prepare('PRAGMA table_info(committee_actions)').all().some(column=>column.name==='attention_source_key'));
  const actionColumns = db.prepare('PRAGMA table_info(committee_actions)').all().map(column=>column.name);
  for (const column of ['completed_by','closure_review_status','closure_review_note','closure_evidence_reference','closure_verified_by','closure_verified_at']) assert.ok(actionColumns.includes(column), column);
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='committee_action_events'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='committee_action_changes'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='audit_observation_events'"));
  const auditColumns = db.prepare('PRAGMA table_info(audit_observations)').all().map(column=>column.name);
  for (const column of ['financial_year','audit_report_reference','amount_paise','statutory_reference']) assert.ok(auditColumns.includes(column), column);
  assert.ok(db.prepare('PRAGMA index_list(audit_observation_events)').all().some(index=>index.name==='audit_observation_events_history_idx'));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='bylaw_clause_register'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='bylaw_clause_events'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='gate_operators'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='gate_visits'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='gate_visit_events'"));
  assert.ok(db.prepare('PRAGMA index_list(bylaw_clause_register)').all().some(index=>index.name==='bylaw_clause_register_source_clause_uq' && index.unique===1));
  assert.ok(db.prepare('PRAGMA index_list(bylaw_clause_events)').all().some(index=>index.name==='bylaw_clause_events_history_idx'));

  assert.ok(db.prepare('PRAGMA index_list(committee_actions)').all().some(index=>index.name==='committee_action_attention_active_idx' && index.unique===1));
  const action = run(db, "INSERT INTO committee_actions(title,details,assigned_to,assignee_user_id,due_on,created_by,created_at,updated_at,attention_source_key) VALUES('Review utility evidence','Check source records','Migration Operator',?,'2026-02-01',?,'2026-01-01','2026-01-01','attention:utility|missing voucher|/admin/utility')", userId, userId).lastId;
  assert.throws(() => run(db, "INSERT INTO committee_actions(title,details,assigned_to,assignee_user_id,due_on,created_by,created_at,updated_at,attention_source_key) VALUES('Duplicate review','Check source records','Migration Operator',?,'2026-02-01',?,'2026-01-01','2026-01-01','attention:utility|missing voucher|/admin/utility')", userId, userId), /UNIQUE constraint failed/);
  run(db, "UPDATE committee_actions SET status='DONE' WHERE id=?", action);
  assert.ok(run(db, "INSERT INTO committee_actions(title,details,assigned_to,assignee_user_id,due_on,created_by,created_at,updated_at,attention_source_key) VALUES('Review again','Recheck new occurrence','Migration Operator',?,'2026-02-01',?,'2026-01-02','2026-01-02','attention:utility|missing voucher|/admin/utility')", userId, userId).lastId);

  assert.ok(db.prepare('PRAGMA index_list(notice_acknowledgements)').all().some(index => index.unique === 1));
  const uniqueVendor=run(db,"INSERT INTO vendors(name,category,created_at) VALUES('Unique Legacy Supplier','Repairs','2026-01-01')").lastId;
  run(db,"INSERT INTO vendors(name,category,created_at) VALUES('Twin Legacy Supplier','Repairs','2026-01-01')");
  run(db,"INSERT INTO vendors(name,category,created_at) VALUES('Twin Legacy Supplier','Repairs','2026-01-01')");
  run(db,"INSERT INTO vouchers(voucher_no,vendor_name,payee_type,gross_paise,tds_paise,net_paise,description,paid_on,mode,status,created_at) VALUES('VCH-LEGACY-UNIQUE','Unique Legacy Supplier','OTHER',10000,0,10000,'Legacy exact unique vendor','2026-01-01','NEFT','APPROVED','2026-01-01')");
  run(db,"INSERT INTO vouchers(voucher_no,vendor_name,payee_type,gross_paise,tds_paise,net_paise,description,paid_on,mode,status,created_at) VALUES('VCH-LEGACY-AMBIG','Twin Legacy Supplier','OTHER',10000,0,10000,'Legacy ambiguous vendor','2026-01-01','NEFT','APPROVED','2026-01-01')");
  const legacyRequest = run(db, "INSERT INTO member_requests (user_id,kind,body,status,created_at) VALUES (?,'GRIEVANCE','Legacy request with no historical event rows','OPEN','2025-01-01T00:00:00.000Z')", userId).lastId;
  db.exec('PRAGMA user_version = 28');
  migrate(db);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM member_request_events WHERE request_id = ?', legacyRequest).n, 0, 'migration must not fabricate historical request events');
  assert.equal(one(db,"SELECT vendor_id FROM vouchers WHERE voucher_no='VCH-LEGACY-UNIQUE'").vendor_id,uniqueVendor);
  assert.equal(one(db,"SELECT vendor_id FROM vouchers WHERE voucher_no='VCH-LEGACY-AMBIG'").vendor_id,null);
  assert.equal(one(db,'PRAGMA user_version').user_version,48);
  run(db,"INSERT INTO migration_batches (batch_ref,entity,filename,sha256,payload_json,preview_json,created_by,created_at) VALUES ('MIG-FLAT','FLATS','flats.csv','def','[]','{}',?,'2026-01-02T00:00:00.000Z')",userId);
  assert.equal(one(db,"SELECT entity FROM migration_batches WHERE batch_ref='MIG-FLAT'").entity,'FLATS');
  run(db,"INSERT INTO migration_batches (batch_ref,entity,filename,sha256,payload_json,preview_json,created_by,created_at) VALUES ('MIG-MEMBER','MEMBERS','members.csv','ghi','[]','{}',?,'2026-01-03T00:00:00.000Z')",userId);
  assert.equal(one(db,"SELECT entity FROM migration_batches WHERE batch_ref='MIG-MEMBER'").entity,'MEMBERS');
});


test('schema v48 composes after the reserved v47 security migration and is idempotent', () => {
  db = openDatabase(':memory:');
  db.exec('PRAGMA user_version = 47');
  migrate(db);
  assert.equal(one(db, 'PRAGMA user_version').user_version, 48);
  assert.ok(db.prepare('PRAGMA table_info(documents)').all().some(column => column.name === 'uploader_relation_at_upload'), 'v47 document uploader snapshot migration must be present');
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='member_request_events'"));
  assert.ok(db.prepare('PRAGMA index_list(member_request_events)').all().some(index => index.name === 'member_request_events_history_idx'));
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name='member_request_events_no_update'").get());
  migrate(db);
  assert.equal(one(db, 'PRAGMA user_version').user_version, 48);
  assert.equal(one(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='member_request_events'").n, 1);
});


test('v46-shaped database upgrades the v47 document snapshot and v48 request history in sequence', () => {
  db = openDatabase(':memory:');
  migrate(db);
  const flatId = run(db, "INSERT INTO flats (wing, number) VALUES ('M', '601')").lastId;
  const uploaderId = run(db, "INSERT INTO users (name, role, relation, flat_id, created_at) VALUES ('Legacy Tenant', 'MEMBER', 'TENANT', ?, '2025-01-01T00:00:00.000Z')", flatId).lastId;
  const documentId = run(db, "INSERT INTO documents (flat_id, scope, doc_type, title, uploaded_by, created_at) VALUES (?, 'FLAT', 'OTHER', 'Legacy tenant document', ?, '2025-01-02T00:00:00.000Z')", flatId, uploaderId).lastId;
  // The uploader's current relation changes after upload; v46 has no upload-time snapshot evidence.
  run(db, "UPDATE users SET relation = 'OWNER' WHERE id = ?", uploaderId);

  // Recreate the two schema surfaces that did not exist in a v46 database.
  db.exec('ALTER TABLE documents DROP COLUMN uploader_relation_at_upload');
  db.exec('DROP TABLE member_request_events');
  db.exec('PRAGMA user_version = 46');

  migrate(db);
  assert.equal(one(db, 'PRAGMA user_version').user_version, 48);
  assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', documentId).uploader_relation_at_upload, null, 'legacy upload-time relationship must remain unknown after TENANT → OWNER change');
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='member_request_events'"));
  assert.ok(db.prepare('PRAGMA index_list(member_request_events)').all().some(index => index.name === 'member_request_events_history_idx'));

  migrate(db);
  assert.equal(one(db, 'PRAGMA user_version').user_version, 48);
  assert.equal(one(db, 'SELECT uploader_relation_at_upload FROM documents WHERE id = ?', documentId).uploader_relation_at_upload, null, 'legacy upload-time relationship must remain unknown after TENANT → OWNER change');
  assert.equal(one(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='member_request_events'").n, 1);
});
