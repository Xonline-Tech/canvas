import { afterAll, beforeAll, expect, test } from "bun:test";
import { resolve } from "node:path";
import { createAuthApi } from "../../apps/api/src/app";
import { createLocalAuthService } from "../../packages/auth/src/index";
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
const now = new Date("2026-08-18T06:00:00.000Z");
const setupToken = SecretValue.from(
  "canvas-setup-token-with-at-least-thirty-two-bytes",
);

let fixture: PostgresFixture;
let database: DatabaseClient;
let auth: Awaited<ReturnType<typeof createLocalAuthService>>;

beforeAll(async () => {
  fixture = await startPostgresFixture();
  await runMigrations({
    databaseUrl: fixture.databaseUrl,
    migrationsFolder: resolve(root, "packages/db/drizzle"),
  });
  database = createDatabase({ databaseUrl: fixture.databaseUrl });
});

afterAll(async () => {
  await database.close();
  await fixture.stop();
});

test("creates exactly one initial Admin when the setup token is valid", async () => {
  // Given
  auth = await createLocalAuthService({
    database: database.db,
    sql: database.sql,
    baseUrl: "https://api.canvas.test",
    trustedOrigins: ["https://canvas.test"],
    sessionSecret: SecretValue.from(
      "canvas-session-secret-with-at-least-thirty-two-bytes",
    ),
    setupToken,
    setupExpiresAt: new Date("2026-08-18T06:10:00.000Z"),
    clock: createFixedClock(now),
  });

  // When
  const app = await createAuthApi({
    auth,
    baseUrl: "https://api.canvas.test",
    trustedOrigins: ["https://canvas.test"],
  });
  const result = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers: {
      origin: "https://canvas.test",
      "content-type": "application/json",
    },
    payload: {
      name: "Initial Admin",
      email: "ADMIN@Example.com",
      password: "correct horse battery staple",
      token: setupToken.reveal(),
    },
  });

  // Then
  expect(result.statusCode).toBe(201);
  const users = await database.sql<
    readonly { readonly email: string; readonly role: string }[]
  >`select email, role from "user"`;
  expect(users).toEqual([{ email: "admin@example.com", role: "Admin" }]);
  const signIn = await app.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    headers: {
      origin: "https://canvas.test",
      "content-type": "application/json",
    },
    payload: {
      email: "admin@example.com",
      password: "correct horse battery staple",
    },
  });
  expect(signIn.statusCode).toBe(200);
  expect(signIn.json()).not.toHaveProperty("token");
  const cookies = signIn.headers["set-cookie"];
  expect(cookies).toBeDefined();
  const cookieHeader = Array.isArray(cookies) ? cookies[0] : cookies;
  expect(cookieHeader).toContain("__Secure-canvas.session=");
  expect(cookieHeader).toContain("HttpOnly");
  expect(cookieHeader).toContain("Secure");
  expect(cookieHeader).toContain("SameSite=Lax");
  expect(cookieHeader).toContain("Path=/");
  const session = await app.inject({
    method: "GET",
    url: "/api/auth/get-session",
    headers: { cookie: cookieHeader?.split(";")[0] ?? "" },
  });
  expect(session.statusCode).toBe(200);
  expect(session.json().session).not.toHaveProperty("token");
  const sessionUsers = await database.sql<readonly { readonly id: string }[]>`
    select id from "user" where email = 'admin@example.com'
  `;
  const sessionUserId = sessionUsers[0]?.id;
  if (sessionUserId === undefined)
    throw new Error("session user fixture missing");
  await auth.disableUser(sessionUserId);
  const disabledSession = await app.inject({
    method: "GET",
    url: "/api/auth/get-session",
    headers: { cookie: cookieHeader?.split(";")[0] ?? "" },
  });
  expect(disabledSession.statusCode).toBe(401);
  const missingOrigin = await app.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    headers: { "content-type": "application/json" },
    payload: {
      email: "admin@example.com",
      password: "correct horse battery staple",
    },
  });
  expect(missingOrigin.statusCode).toBe(403);
  const untrustedOrigin = await app.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    headers: {
      origin: "https://canvas.test.attacker.example",
      "content-type": "application/json",
    },
    payload: {
      email: "admin@example.com",
      password: "correct horse battery staple",
    },
  });
  expect(untrustedOrigin.statusCode).toBe(403);
  const replay = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers: {
      origin: "https://canvas.test",
      "content-type": "application/json",
    },
    payload: {
      name: "Replay",
      email: "replay@example.com",
      password: "correct horse battery staple",
      token: setupToken.reveal(),
    },
  });
  expect(replay.statusCode).toBe(409);
  const publicSignup = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: {
      origin: "https://canvas.test",
      "content-type": "application/json",
    },
    payload: {
      name: "Other",
      email: "other@example.com",
      password: "long enough password",
    },
  });
  expect(publicSignup.statusCode).toBe(404);
  await app.close();
});

test("normalizes failed sign-in and rejects duplicate setup attempts", async () => {
  // Given
  const signIn = await auth.handler(
    new Request("https://api.canvas.test/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin: "https://canvas.test",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        email: "missing@example.com",
        password: "incorrect password with enough length",
      }),
    }),
  );

  // When
  const body = await signIn.json();

  // Then
  expect(signIn.status).toBe(401);
  expect(body).toEqual({ code: "AUTHENTICATION_FAILED" });
  expect(JSON.stringify(body)).not.toContain("missing@example.com");
});
