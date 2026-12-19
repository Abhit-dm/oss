import "dotenv/config";
import { loadConfig } from "./config.js";
import { PostgresDatabase } from "./database.js";
import { AuthService } from "./auth-service.js";
import { PostgresAuthRepository } from "./postgres-auth-repository.js";

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.environment !== "development" || process.env.OSS_BOOTSTRAP_CONFIRM !== "true") {
    throw new Error("Initial administrator bootstrap requires development mode and OSS_BOOTSTRAP_CONFIRM=true.");
  }
  const fullName = process.env.OSS_BOOTSTRAP_ADMIN_NAME?.trim();
  const phone = process.env.OSS_BOOTSTRAP_ADMIN_PHONE?.trim();
  if (!fullName || !phone) {
    throw new Error("Set OSS_BOOTSTRAP_ADMIN_NAME and OSS_BOOTSTRAP_ADMIN_PHONE for the one-time bootstrap.");
  }

  const database = new PostgresDatabase(config.databaseUrl);
  try {
    const repository = new PostgresAuthRepository(database);
    const auth = new AuthService(repository, config);
    const invitation = await auth.createBootstrapAdmin({
      fullName,
      phone,
      remoteAddress: "bootstrap-cli",
    });
    console.log(JSON.stringify({
      message: "Initial administrator invite created. Verify the OTP before the account becomes active.",
      challengeId: invitation.challengeId,
      ...(invitation.testCode ? { testCode: invitation.testCode } : {}),
      expiresAt: invitation.expiresAt,
    }, null, 2));
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error("Administrator bootstrap failed.", error);
  process.exitCode = 1;
});
