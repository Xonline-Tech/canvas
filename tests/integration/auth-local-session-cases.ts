import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import type { FastifyInstance } from "fastify";
import { registerAuthLocalRaceCases } from "./auth-local-race-cases";
import {
  type AuthDatabaseHarness,
  authOrigin,
  createTestAuth,
  createTestAuthApi,
  rawPassword,
  rawSessionSecret,
  rawSetupToken,
  resetAuthDatabase,
  setupInput,
  startAuthDatabase,
  stopAuthDatabase,
} from "./auth-local-test-support";

let harness: AuthDatabaseHarness;

beforeAll(async () => {
  harness = await startAuthDatabase();
});

beforeEach(async () => {
  await resetAuthDatabase(harness);
});

afterAll(async () => {
  await stopAuthDatabase(harness);
});

registerAuthLocalRaceCases(() => harness);

const signIn = (app: FastifyInstance) =>
  app.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    headers: {
      origin: authOrigin,
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
    },
    payload: { email: "admin@example.com", password: rawPassword },
  });

const sessionCookie = (response: Awaited<ReturnType<typeof signIn>>): string =>
  String(response.headers["set-cookie"]).split(";")[0] ?? "";

test("rotates login sessions and revokes only the selected session", async () => {
  // Given
  const auth = await createTestAuth(harness);
  await auth.setup(setupInput);
  const app = await createTestAuthApi(auth);

  // When
  const first = await signIn(app);
  const second = await signIn(app);
  const firstCookie = sessionCookie(first);
  const secondCookie = sessionCookie(second);
  const sessions = await harness.database.sql<
    readonly { readonly id: string }[]
  >`
    select id from session order by created_at, id
  `;
  const sessionId = sessions[0]?.id;
  if (sessionId === undefined) throw new Error("session fixture missing");
  await auth.revokeSession(sessionId);
  const afterRevoke = await Promise.all(
    [firstCookie, secondCookie].map((cookie) =>
      app.inject({
        method: "GET",
        url: "/api/auth/get-session",
        headers: { cookie },
      }),
    ),
  );

  // Then
  expect(firstCookie).not.toBe(secondCookie);
  expect(afterRevoke.map((response) => response.statusCode).sort()).toEqual([
    200, 401,
  ]);
  await app.close();
});

test("rejects and removes a cookie with a stale user session version", async () => {
  // Given
  const auth = await createTestAuth(harness);
  await auth.setup(setupInput);
  const app = await createTestAuthApi(auth);
  const cookie = sessionCookie(await signIn(app));
  await harness.database.sql`
    update "user" set session_version = session_version + 1
  `;

  // When
  const response = await app.inject({
    method: "GET",
    url: "/api/auth/get-session",
    headers: { cookie },
  });

  // Then
  expect(response.statusCode).toBe(401);
  const sessions = await harness.database.sql<
    readonly { readonly count: number }[]
  >`
    select count(*)::int as count from session
  `;
  expect(sessions).toEqual([{ count: 0 }]);
  await app.close();
});

test("rejects an expired database session cookie", async () => {
  // Given
  const auth = await createTestAuth(harness);
  await auth.setup(setupInput);
  const app = await createTestAuthApi(auth);
  const cookie = sessionCookie(await signIn(app));
  await harness.database.sql`
    update session set expires_at = '2020-01-01T00:00:00.000Z'
  `;

  // When
  const response = await app.inject({
    method: "GET",
    url: "/api/auth/get-session",
    headers: { cookie },
  });

  // Then
  expect(response.statusCode).toBe(401);
  await app.close();
});

test("rejects login and existing cookies after the user is disabled", async () => {
  // Given
  const auth = await createTestAuth(harness);
  await auth.setup(setupInput);
  const app = await createTestAuthApi(auth);
  const cookie = sessionCookie(await signIn(app));
  const users = await harness.database.sql<readonly { readonly id: string }[]>`
    select id from "user"
  `;
  const userId = users[0]?.id;
  if (userId === undefined) throw new Error("user fixture missing");
  await auth.disableUser(userId);

  // When
  const [session, login] = await Promise.all([
    app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie },
    }),
    signIn(app),
  ]);

  // Then
  expect([session.statusCode, login.statusCode]).toEqual([401, 401]);
  await app.close();
});

test("redacts setup, password, hash, and session secrets from public surfaces", async () => {
  // Given
  const auth = await createTestAuth(harness);
  const app = await createTestAuthApi(auth);
  const logs: string[] = [];
  const originalConsole = {
    error: console.error,
    info: console.info,
    log: console.log,
    warn: console.warn,
  };
  const capture = (...values: unknown[]): void => {
    logs.push(values.map(String).join(" "));
  };
  console.error = capture;
  console.info = capture;
  console.log = capture;
  console.warn = capture;

  // When
  let bodies: readonly string[];
  try {
    const setup = await app.inject({
      method: "POST",
      url: "/api/setup",
      headers: {
        origin: authOrigin,
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
      },
      payload: { ...setupInput, token: rawSetupToken },
    });
    const login = await signIn(app);
    const session = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie: sessionCookie(login) },
    });
    const rejected = await app.inject({
      method: "POST",
      url: "/api/setup",
      headers: { origin: authOrigin, "content-type": "application/json" },
      payload: { ...setupInput, token: rawSetupToken },
    });
    bodies = [setup.body, login.body, session.body, rejected.body];
  } finally {
    console.error = originalConsole.error;
    console.info = originalConsole.info;
    console.log = originalConsole.log;
    console.warn = originalConsole.warn;
  }
  const secretColumns = await harness.database.sql<
    readonly { readonly password: string; readonly token: string }[]
  >`select account.password, session.token from account cross join session`;
  const passwordHash = secretColumns[0]?.password ?? "missing-password-hash";
  const sessionToken = secretColumns[0]?.token ?? "missing-session-token";
  const nonSecretColumns = await harness.database.sql<
    readonly { readonly surface: string }[]
  >`
    select concat_ws('|', "user".id, "user".name, "user".email, "user".role,
                     account.id, account.account_id, account.provider_id,
                     session.id, session.user_id) as surface
    from "user" join account on account.user_id = "user".id
    join session on session.user_id = "user".id
  `;
  const surfaces = [
    ...bodies,
    ...logs,
    JSON.stringify(auth),
    JSON.stringify(nonSecretColumns),
  ];

  // Then
  for (const surface of surfaces) {
    expect(surface).not.toContain(rawSetupToken);
    expect(surface).not.toContain(rawSessionSecret);
    expect(surface).not.toContain(rawPassword);
    expect(surface).not.toContain(passwordHash);
    expect(surface).not.toContain(sessionToken);
  }
  await app.close();
});
