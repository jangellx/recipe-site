// Stands in for Cloudflare's D1, with SQLite compiled to WebAssembly. Only the parts this site uses.
type Sqlite = any;

export type Database = { d1: D1Database; bytes(): Uint8Array; changes(): number; close(): void };

class Statement {
  constructor(private db: any, private sql: string, private values: unknown[] = []) {}
  bind(...values: unknown[]) { return new Statement(this.db, this.sql, values); }
  now() {
    const results = this.db.exec({ sql: this.sql, bind: this.values.length ? this.values : undefined, rowMode: "object", returnValue: "resultRows" });
    return { success: true, results, meta: { changes: this.db.changes() } };
  }
  async all() { return this.now(); }
  async run() { return this.now(); }
  async first(column?: string) {
    const row = this.now().results[0] ?? null;
    return column && row ? row[column] : row;
  }
}

/** Opens a saved database, or a new one, and brings its tables up to date. */
export function openDatabase(sqlite3: Sqlite, migrations: string[], saved?: Uint8Array): Database {
  const { capi, wasm } = sqlite3;
  const db = new sqlite3.oo1.DB(":memory:");
  if (saved) {
    const at = wasm.allocFromTypedArray(saved);
    const flags = capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE;
    db.checkRc(capi.sqlite3_deserialize(db.pointer, "main", at, saved.byteLength, saved.byteLength, flags));
  }
  const done = db.selectValue("PRAGMA user_version");
  migrations.slice(done).forEach((sql, i) => db.transaction(() => db.exec(`${sql}; PRAGMA user_version = ${done + i + 1}`)));
  db.exec("PRAGMA foreign_keys = ON"); // As D1 has it
  const d1 = {
    prepare: (sql: string) => new Statement(db, sql),
    batch: async (statements: Statement[]) => db.transaction(() => statements.map((s) => s.now())),
  };
  return {
    d1: d1 as unknown as D1Database,
    bytes: () => capi.sqlite3_js_db_export(db),
    changes: () => db.changes(true),
    close: () => db.close(),
  };
}
