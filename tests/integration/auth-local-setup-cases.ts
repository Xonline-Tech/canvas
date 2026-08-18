import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { SecretValue } from "../../packages/contracts/src/index";
import {
  type AuthDatabaseHarness,
  authOrigin,
  createCountingHasher,
  createTestAuth,
  createTestAuthApi,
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

test("admits one concurrent Admin and hashes only for the winner", async () => {
  // Given
  const hasher = createCountingHasher();
  const first = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  const second = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });

  // When
  const results = await Promise.all([
    first.setup(setupInput),
    second.setup({ ...setupInput, email: "second@example.com" }),
  ]);

  // Then
  expect(results.filter((result) => result.kind === "created")).toHaveLength(1);
  expect(hasher.calls.count).toBe(1);
  const counts = await harness.database.sql<
    readonly { readonly admins: number; readonly users: number }[]
  >`
    select count(*)::int as users,
           count(*) filter (where role = 'Admin')::int as admins from "user"
  `;
  expect(counts).toEqual([{ users: 1, admins: 1 }]);
});

test("characterizes valid setup as one hash, one Admin, and consumed state", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });

  // When
  const result = await auth.setup(setupInput);

  // Then
  expect(result.kind).toBe("created");
  expect(hasher.calls.count).toBe(1);
  const users = await harness.database.sql<
    readonly { readonly email: string; readonly role: string }[]
  >`select email, role from "user"`;
  expect(users).toEqual([{ email: "admin@example.com", role: "Admin" }]);
  const states = await harness.database.sql<
    readonly { readonly consumed: boolean; readonly state: string }[]
  >`select consumed_at is not null as consumed, state from auth_setup_state`;
  expect(states).toEqual([{ consumed: true, state: "consumed" }]);
});

test("does no password hashing for a wrong setup token", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });

  // When
  const result = await auth.setup({
    ...setupInput,
    token: SecretValue.from("wrong-setup-token-with-at-least-thirty-two-bytes"),
  });

  // Then
  expect(result.kind).toBe("unavailable");
  expect(hasher.calls.count).toBe(0);
});

test("does no password hashing for expired setup state", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    expiresAt: new Date("2026-08-18T05:59:59.000Z"),
    passwordHasher: hasher.passwordHasher,
  });

  // When
  const result = await auth.setup(setupInput);

  // Then
  expect(result.kind).toBe("unavailable");
  expect(hasher.calls.count).toBe(0);
});

test("does no additional hashing for replay or restart", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  await auth.setup(setupInput);
  const restarted = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });

  // When
  const results = await Promise.all([
    auth.setup({ ...setupInput, email: "ADMIN@example.com" }),
    restarted.setup(setupInput),
  ]);

  // Then
  expect(results.map((result) => result.kind)).toEqual([
    "unavailable",
    "unavailable",
  ]);
  expect(hasher.calls.count).toBe(1);
  const emails = await harness.database.sql<
    readonly { readonly email: string }[]
  >`
    select email from "user"
  `;
  expect(emails).toEqual([{ email: "admin@example.com" }]);
});

test("does no password hashing when a user predates setup", async () => {
  // Given
  await harness.database.sql`
    insert into "user"
      (id, name, email, email_verified, role, disabled, session_version)
    values
      ('0198bb0b-d192-7000-8000-000000000099', 'Existing',
       'existing@example.com', true, 'Member', false, 1)
  `;
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });

  // When
  const result = await auth.setup(setupInput);

  // Then
  expect(result.kind).toBe("unavailable");
  expect(hasher.calls.count).toBe(0);
});

test("rejects password bounds before setup hashing", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  const app = await createTestAuthApi(auth);

  // When
  const responses = await Promise.all(
    ["x".repeat(11), "x".repeat(129)].map((password) =>
      app.inject({
        method: "POST",
        url: "/api/setup",
        headers: { origin: authOrigin, "content-type": "application/json" },
        payload: { ...setupInput, password, token: rawSetupToken },
      }),
    ),
  );

  // Then
  expect(responses.map((response) => response.statusCode)).toEqual([400, 400]);
  expect(hasher.calls.count).toBe(0);
  await app.close();
});

test("rejects cross-site setup with trusted Origin without hashing", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  const app = await createTestAuthApi(auth);

  // When
  const response = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers: {
      origin: authOrigin,
      "content-type": "application/json",
      "sec-fetch-site": "cross-site",
    },
    payload: { ...setupInput, token: rawSetupToken },
  });

  // Then
  expect(response.statusCode).toBe(403);
  expect(response.json()).toEqual({ code: "REQUEST_REJECTED" });
  expect(hasher.calls.count).toBe(0);
  await app.close();
});

test("accepts same-origin Fetch Metadata for valid setup", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  const app = await createTestAuthApi(auth);

  // When
  const response = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers: {
      origin: authOrigin,
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
    },
    payload: { ...setupInput, token: rawSetupToken },
  });

  // Then
  expect(response.statusCode).toBe(201);
  expect(hasher.calls.count).toBe(1);
  await app.close();
});

test("rejects malformed Fetch Metadata without hashing", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  const app = await createTestAuthApi(auth);

  // When
  const response = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers: {
      origin: authOrigin,
      "content-type": "application/json",
      "sec-fetch-site": "invalid-site",
    },
    payload: { ...setupInput, token: rawSetupToken },
  });

  // Then
  expect(response.statusCode).toBe(403);
  expect(response.json()).toEqual({ code: "REQUEST_REJECTED" });
  expect(hasher.calls.count).toBe(0);
  await app.close();
});

test("does no password hashing for an all-zero stored setup digest", async () => {
  // Given
  const hasher = createCountingHasher();
  const auth = await createTestAuth(harness, {
    passwordHasher: hasher.passwordHasher,
  });
  await harness.database.sql`
    update auth_setup_state set token_digest = ${"0".repeat(64)}
  `;

  // When
  const result = await auth.setup(setupInput);

  // Then
  expect(result.kind).toBe("unavailable");
  expect(hasher.calls.count).toBe(0);
});
