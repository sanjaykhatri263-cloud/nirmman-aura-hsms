import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openDatabase, migrate, one, run } from '../src/db.js';

let db;
afterEach(()=>{if(db){db.close();db=null;}});

test('schema v28 adds work-order voucher and AMC service visit traceability while preserving legacy migration history',()=>{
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
  assert.equal(one(db,'PRAGMA user_version').user_version,28);
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='voucher_work_order_links'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='contract_service_visits'"));
  assert.ok(one(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='purchase_delivery_inventory_links'"));
  run(db,"INSERT INTO migration_batches (batch_ref,entity,filename,sha256,payload_json,preview_json,created_by,created_at) VALUES ('MIG-FLAT','FLATS','flats.csv','def','[]','{}',?,'2026-01-02T00:00:00.000Z')",userId);
  assert.equal(one(db,"SELECT entity FROM migration_batches WHERE batch_ref='MIG-FLAT'").entity,'FLATS');
  run(db,"INSERT INTO migration_batches (batch_ref,entity,filename,sha256,payload_json,preview_json,created_by,created_at) VALUES ('MIG-MEMBER','MEMBERS','members.csv','ghi','[]','{}',?,'2026-01-03T00:00:00.000Z')",userId);
  assert.equal(one(db,"SELECT entity FROM migration_batches WHERE batch_ref='MIG-MEMBER'").entity,'MEMBERS');
});
