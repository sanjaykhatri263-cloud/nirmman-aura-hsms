import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '../src/db.js';
import { inspectSchema, renderSchemaDictionary } from '../src/schema-inventory.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const db = openDatabase(':memory:');
try {
  migrate(db);
  const inventory = inspectSchema(db);
  const output = resolve(root, `docs/generated/CLEARBLOCK-SQLITE-SCHEMA-DICTIONARY-V${inventory.schemaVersion}.md`);
  const dictionary = renderSchemaDictionary(inventory);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, dictionary, 'utf8');
  process.stdout.write(`Generated schema v${inventory.schemaVersion}: ${inventory.tableCount} tables.`);
} finally {
  db.close();
}
