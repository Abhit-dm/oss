import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { loadConfig } from "./config.js";
import { PostgresDatabase } from "./database.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const database = new PostgresDatabase(config.databaseUrl);
  const migrationsPath = fileURLToPath(new URL("./migrations/", import.meta.url));

  try {
    const migrations = (await readdir(migrationsPath))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const migrationName of migrations) {
      const applied = await database.query<{ exists: boolean }>(
        "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists",
      );
      if (applied.rows[0]?.exists) {
        const alreadyApplied = await database.query(
          "SELECT 1 FROM schema_migrations WHERE migration_name = $1",
          [migrationName],
        );
        if (alreadyApplied.rowCount) continue;
      }

      const sql = await readFile(path.join(migrationsPath, migrationName), "utf8");
      await database.transaction(async (connection) => {
        await connection.query(sql);
        await connection.query(
          "INSERT INTO schema_migrations (migration_name) VALUES ($1) ON CONFLICT DO NOTHING",
          [migrationName],
        );
      });
      console.log(`Applied migration ${migrationName}`);
    }
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Database migration failed.", error);
  process.exitCode = 1;
});
