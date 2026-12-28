/**
 * Read-only inventory of the live SQLite schema.
 * This deliberately reports database metadata only; it never changes schema or records.
 */
function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export function inspectSchema(db) {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const tables = db.prepare(`
    SELECT name, sql
    FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name COLLATE NOCASE
  `).all();

  const inventory = tables.map(({ name, sql }) => {
    const identifier = quoteIdentifier(name);
    const columns = db.prepare(`PRAGMA table_info(${identifier})`).all().map((column) => ({
      name: column.name,
      type: column.type,
      notNull: Boolean(column.notnull),
      defaultValue: column.dflt_value,
      primaryKeyPosition: column.pk,
    }));
    const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${identifier})`).all().map((key) => ({
      id: key.id,
      sequence: key.seq,
      referencedTable: key.table,
      fromColumn: key.from,
      toColumn: key.to,
      onUpdate: key.on_update,
      onDelete: key.on_delete,
      match: key.match,
    }));
    const indexes = db.prepare(`PRAGMA index_list(${identifier})`).all().map((index) => ({
      name: index.name,
      unique: Boolean(index.unique),
      origin: index.origin,
      partial: Boolean(index.partial),
      columns: db.prepare(`PRAGMA index_info(${quoteIdentifier(index.name)})`).all().map((column) => column.name),
    }));
    return { name, sql, columns, foreignKeys, indexes };
  });

  const triggers = db.prepare(`
    SELECT name, tbl_name AS tableName, sql
    FROM sqlite_master
    WHERE type = 'trigger'
    ORDER BY tbl_name COLLATE NOCASE, name COLLATE NOCASE
  `).all();

  return {
    engine: 'SQLite',
    schemaVersion: version,
    tableCount: inventory.length,
    tables: inventory,
    triggers,
    foreignKeyEnforcement: Boolean(db.prepare('PRAGMA foreign_keys').get().foreign_keys),
  };
}
