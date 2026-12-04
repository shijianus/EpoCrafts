import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";

/** Actual SQLite transactions with the D1 API shape. No network or mock game
 * outcomes: storage tests execute the generated production SQL unchanged. */
export function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../drizzle/", import.meta.url)).filter((x) => x.endsWith(".sql")).sort()) sqlite.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  const statement = (sql, bindings = []) => ({
    bind(...args) { return statement(sql, args); },
    execute() {
      const stmt = sqlite.prepare(sql);
      if (/^\s*(SELECT|WITH)\b/i.test(sql)) return { results: stmt.all(...bindings), success: true, meta: { changes: 0 } };
      const result = stmt.run(...bindings);
      return { results: [], success: true, meta: { changes: Number(result.changes) } };
    },
    async first() { return this.execute().results[0] || null; },
    async all() { return this.execute(); },
    async run() { return this.execute(); },
  });
  return {
    prepare: statement,
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try { const results = statements.map((s) => s.execute()); sqlite.exec("COMMIT"); return results; }
      catch (e) { sqlite.exec("ROLLBACK"); throw e; }
    },
    close() { sqlite.close(); },
  };
}
