import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase, migrate, SCHEMA_VERSION } from '../src/db.js';
import { inspectSchema } from '../src/schema-inventory.js';

test('schema inventory reports live tables, columns, constraints, indexes and triggers without changing data', () => {
  const db = openDatabase(':memory:');
  try {
    migrate(db);
    const beforeVersion = db.prepare('PRAGMA user_version').get().user_version;
    const inventory = inspectSchema(db);
    const byName = new Map(inventory.tables.map((table) => [table.name, table]));

    assert.equal(inventory.engine, 'SQLite');
    assert.equal(inventory.schemaVersion, SCHEMA_VERSION);
    assert.equal(inventory.schemaVersion, beforeVersion);
    assert.ok(inventory.tableCount >= 70, 'the current domain schema is represented');
    assert.ok(byName.has('users'));
    assert.ok(byName.has('bills'));
    assert.ok(byName.has('payments'));
    assert.ok(byName.has('member_requests'));
    assert.ok(byName.has('work_orders'));
    assert.ok(byName.has('committee_actions'));
    assert.ok(byName.has('gate_visits'));

    const bills = byName.get('bills');
    assert.ok(bills.columns.some((column) => column.name === 'total_paise' && column.type === 'INTEGER'));
    assert.ok(bills.columns.some((column) => column.name === 'id' && column.primaryKeyPosition === 1));
    assert.ok(byName.get('payments').foreignKeys.some((key) => key.referencedTable === 'flats'));
    assert.ok(byName.get('bank_statement_lines').indexes.some((index) => index.unique));
    assert.ok(inventory.triggers.some((trigger) => trigger.tableName === 'gate_visit_events'));
    assert.equal(inventory.foreignKeyEnforcement, true);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, beforeVersion, 'inspection does not migrate or mutate schema');
  } finally {
    db.close();
  }
});
