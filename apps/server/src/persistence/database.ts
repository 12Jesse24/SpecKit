import Database from "better-sqlite3";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type SqliteDatabase = InstanceType<typeof Database>;

const migrationsDirectory = fileURLToPath(
  new URL("./migrations/", import.meta.url),
);

export function openDatabase(databasePath: string): SqliteDatabase {
  if (databasePath !== ":memory:") {
    mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  return new Database(databasePath);
}

export function runMigrations(
  database: SqliteDatabase,
  directory = migrationsDirectory,
): void {
  database.pragma("foreign_keys = ON");
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      appliedAt TEXT NOT NULL
    )
  `);

  const applied = new Set(
    (database.prepare("SELECT version FROM schema_migrations").all() as Array<{
      version: string;
    }>).map(({ version }) => version),
  );

  for (const filename of readdirSync(directory).filter((entry) =>
    entry.endsWith(".sql"),
  ).sort()) {
    if (applied.has(filename)) {
      continue;
    }

    const sql = readFileSync(path.join(directory, filename), "utf8");
    const applyMigration = database.transaction(() => {
      database.exec(sql);
      database
        .prepare("INSERT INTO schema_migrations (version, appliedAt) VALUES (?, ?)")
        .run(filename, new Date().toISOString());
    });
    applyMigration();
  }
}
