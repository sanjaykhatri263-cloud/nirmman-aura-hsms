/**
 * Render a human-reviewable dictionary from inspectSchema() metadata.
 * This describes physical SQLite structure; business meaning must be reviewed separately.
 */
function markdownCell(value) {
  if (value === null || value === undefined || value === '') return '—';
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

export function renderSchemaDictionary(inventory) {
  const lines = [
    '# ClearBlock SQLite Schema Data Dictionary',
    '',
    '> Generated from the application schema using an isolated in-memory database. This is a physical schema inventory, not an approved business data dictionary, accounting policy, privacy classification or production-readiness certification.',
    '',
    `- Schema version: **${inventory.schemaVersion}**`,
    `- Tables: **${inventory.tableCount}**`,
    `- Foreign-key enforcement: **${inventory.foreignKeyEnforcement ? 'enabled' : 'disabled'}**`,
    `- Triggers: **${inventory.triggers.length}**`,
    '',
    '## Table index',
    '',
    '| Table | Columns | Foreign keys | Indexes |',
    '|---|---:|---:|---:|',
  ];
  for (const table of inventory.tables) {
    lines.push(`| \`${markdownCell(table.name)}\` | ${table.columns.length} | ${table.foreignKeys.length} | ${table.indexes.length} |`);
  }
  for (const table of inventory.tables) {
    lines.push('', `## \`${table.name}\``, '');
    lines.push('| Column | Declared type | Required | Default | PK position |', '|---|---|---:|---|---:|');
    for (const column of table.columns) {
      lines.push(`| \`${markdownCell(column.name)}\` | ${markdownCell(column.type)} | ${column.notNull ? 'Yes' : 'No'} | ${markdownCell(column.defaultValue)} | ${column.primaryKeyPosition || '—'} |`);
    }
    lines.push('', '### Foreign keys', '');
    if (table.foreignKeys.length) {
      lines.push('| Column | References | On update | On delete |', '|---|---|---|---|');
      for (const key of table.foreignKeys) {
        lines.push(`| \`${markdownCell(key.fromColumn)}\` | \`${markdownCell(key.referencedTable)}.${markdownCell(key.toColumn)}\` | ${markdownCell(key.onUpdate)} | ${markdownCell(key.onDelete)} |`);
      }
    } else lines.push('None declared.');
    lines.push('', '### Indexes', '');
    if (table.indexes.length) {
      lines.push('| Name | Unique | Partial | Columns |', '|---|---:|---:|---|');
      for (const index of table.indexes) {
        lines.push(`| \`${markdownCell(index.name)}\` | ${index.unique ? 'Yes' : 'No'} | ${index.partial ? 'Yes' : 'No'} | ${index.columns.map(markdownCell).join(', ') || '—'} |`);
      }
    } else lines.push('No explicit indexes (the table may still have a primary-key index).');
    lines.push('', '### Declared table SQL', '', '```sql', table.sql || '-- SQL definition unavailable', '```');
  }
  lines.push('', '## Triggers', '');
  if (inventory.triggers.length) {
    for (const trigger of inventory.triggers) {
      lines.push(`### \`${trigger.name}\` on \`${trigger.tableName}\``, '', '```sql', trigger.sql || '-- SQL definition unavailable', '```');
    }
  } else lines.push('No triggers declared.');
  lines.push('', '## Review notes', '',
    '- Column names and SQL types are copied from SQLite metadata; they do not define business meaning, units or legal classification.',
    '- Foreign keys shown here are declared relationships only. Data quality and orphan checks require separate validation.',
    '- Application migrations and version-specific behaviour must be reviewed alongside this snapshot.',
    '- Do not use this generated document as authority to change accounting, access, retention or statutory treatment.',
    '');
  return lines.join(String.fromCharCode(10));
}
