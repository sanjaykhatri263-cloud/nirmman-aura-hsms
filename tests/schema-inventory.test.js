import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase, migrate, SCHEMA_VERSION } from '../src/db.js';
import { inspectSchema, renderSchemaDictionary } from '../src/schema-inventory.js';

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
    for (const name of ['users', 'bills', 'payments', 'member_requests', 'work_orders', 'committee_actions', 'gate_visits']) {
      assert.ok(byName.has(name), `inventory includes ${name}`);
    }

    const bills = byName.get('bills');
    assert.ok(bills.columns.some((column) => column.name === 'total_paise' && column.type === 'INTEGER'));
    assert.ok(bills.columns.some((column) => column.name === 'id' && column.primaryKeyPosition === 1));
    assert.ok(byName.get('payments').foreignKeys.some((key) => key.referencedTable === 'flats'));
    assert.ok(byName.get('bank_statement_lines').indexes.some((index) => index.unique));
    assert.ok(inventory.triggers.some((trigger) => trigger.tableName === 'gate_visit_events'));
    assert.equal(inventory.foreignKeyEnforcement, true);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, beforeVersion, 'inspection does not migrate or mutate schema');

    const dictionary = renderSchemaDictionary(inventory);
    assert.ok(dictionary.includes('ClearBlock SQLite Schema Data Dictionary'));
    assert.ok(dictionary.includes('Schema version: **46**'));
    for (const table of inventory.tables) {
      assert.ok(dictionary.includes(`## \`${table.name}\``), `dictionary includes ${table.name}`);
      for (const column of table.columns) {
        assert.ok(dictionary.includes(`\`${column.name}\``), `dictionary includes ${table.name}.${column.name}`);
      }
    }
    assert.ok(dictionary.includes('Declared table SQL'));
    assert.ok(dictionary.includes('Review notes'));
  } finally {
    db.close();
  }
});
