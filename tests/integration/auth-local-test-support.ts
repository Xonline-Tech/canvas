import { resolve } from "node:path";
import { createAuthApi } from "../../apps/api/src/app";
import {
  createLocalAuthService,
  type LocalAuthService,
  type PasswordHasher,
} from "../../packages/auth/src/index";
import {
  createFixedClock,
  SecretValue,
} from "../../packages/contracts/src/index";
import {
  createDatabase,
  type DatabaseClient,
  runMigrations,
} from "../../packages/db/src/index";
import {
  type PostgresFixture,
  startPostgresFixture,
} from "../../packages/testkit/src/index";

const root = resolve(import.meta.dir, "../..");

export const authNow = new Date("2026-08-18T06:00:00.000Z");
export const authBaseUrl = "https://api.canvas.test";
export const authOrigin = "https://canvas.test";
export const rawPassword = "correct horse battery staple";
export const rawSessionSecret =
  "canvas-session-secret-with-at-least-thirty-two-bytes";
export const rawSetupToken =
  "canvas-setup-token-with-at-least-thirty-two-bytes";
export const setupToken = SecretValue.from(rawSetupToken);
export const setupInput = {
  name: "Initial Admin",
  email: "ADMIN@Example.com",
  password: rawPassword,
  token: setupToken,
} as const;

export type AuthDatabaseHarness = {
  readonly database: DatabaseClient;
  readonly fixture: PostgresFixture;
};

export type TestAuthOptions = {
  readonly expiresAt?: Date;
  readonly passwordHasher?: PasswordHasher;
};

export const startAuthDatabase = async (): Promise<AuthDatabaseHarness> => {
  const fixture = await startPostgresFixture();
  await runMigrations({
    databaseUrl: fixture.databaseUrl,
    migrationsFolder: resolve(root, "packages/db/drizzle"),
  });
  return {
    database: createDatabase({ databaseUrl: fixture.databaseUrl }),
    fixture,
  };
};

export const resetAuthDatabase = async (
  harness: AuthDatabaseHarness,
): Promise<void> => {
  await harness.database.sql`
    truncate table account, session, verification, auth_setup_state, "user" cascade
  `;
};

export const stopAuthDatabase = async (
  harness: AuthDatabaseHarness,
): Promise<void> => {
  await harness.database.close();
  await harness.fixture.stop();
};

export const createTestAuth = (
  harness: AuthDatabaseHarness,
  options: TestAuthOptions = {},
): Promise<LocalAuthService> =>
  createLocalAuthService({
    database: harness.database.db,
    sql: harness.database.sql,
    baseUrl: authBaseUrl,
    trustedOrigins: [authOrigin],
    sessionSecret: SecretValue.from(rawSessionSecret),
    setupToken,
    setupExpiresAt: options.expiresAt ?? new Date("2026-08-18T06:10:00.000Z"),
    clock: createFixedClock(authNow),
    ...(options.passwordHasher === undefined
      ? {}
      : { passwordHasher: options.passwordHasher }),
  });

export const createTestAuthApi = (auth: LocalAuthService) =>
  createAuthApi({
    auth,
    baseUrl: authBaseUrl,
    trustedOrigins: [authOrigin],
  });

export const createCountingHasher = () => {
  const calls = { count: 0 };
  const passwordHasher: PasswordHasher = async () => {
    calls.count += 1;
    return "test-password-hash";
  };
  return { calls, passwordHasher } as const;
};
