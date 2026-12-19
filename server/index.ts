import "dotenv/config";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { PostgresDatabase } from "./database.js";
import { AuthService } from "./auth-service.js";
import { PostgresAuthRepository } from "./postgres-auth-repository.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const database = new PostgresDatabase(config.databaseUrl);
  await database.query("SELECT 1");
  const repository = new PostgresAuthRepository(database);
  const auth = new AuthService(repository, config);
  const app = createApp(config, auth, repository, database);
  const server = app.listen(config.port, config.host, () => {
    console.log(`OSS authentication API listening on port ${config.port}.`);
  });

  const shutdown = () => {
    server.close(() => {
      void database.close().finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  console.error("Authentication API failed to start.", error);
  process.exitCode = 1;
});
