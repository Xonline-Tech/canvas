import { expect, test } from "bun:test";
import type { FastifyInstance } from "fastify";
import {
  type AuthDatabaseHarness,
  authOrigin,
  createTestAuth,
  createTestAuthApi,
  rawPassword,
  setupInput,
} from "./auth-local-test-support";

const SESSION_INSERT_BARRIER_KEY = 74106835;
const DISABLE_UPDATE_BARRIER_KEY = 74106836;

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

const userId = async (harness: AuthDatabaseHarness): Promise<string> => {
  const rows = await harness.database.sql<readonly { readonly id: string }[]>`
    select id from "user" where email = 'admin@example.com'
  `;
  const id = rows[0]?.id;
  if (id === undefined) throw new TypeError("race user fixture missing");
  return id;
};

const sessionCount = async (
  harness: AuthDatabaseHarness,
  id: string,
): Promise<number> => {
  const rows = await harness.database.sql<
    readonly { readonly count: number }[]
  >`select count(*)::int as count from session where user_id = ${id}`;
  return rows[0]?.count ?? -1;
};

const waitForSequence = async (
  harness: AuthDatabaseHarness,
  sequence: string,
): Promise<void> => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const rows = await harness.database.sql<
      readonly { readonly isCalled: boolean }[]
    >`select is_called as "isCalled" from ${harness.database.sql(sequence)}`;
    if (rows[0]?.isCalled === true) return;
    await Bun.sleep(5);
  }
  throw new RangeError(`database barrier was not reached: ${sequence}`);
};

const waitForDisableBoundary = async (
  harness: AuthDatabaseHarness,
  id: string,
): Promise<void> => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const rows = await harness.database.sql<
      readonly { readonly disabled: boolean; readonly waiting: boolean }[]
    >`
      select
        (select disabled from "user" where id = ${id}) as disabled,
        exists (
          select 1 from pg_stat_activity
          where datname = current_database()
            and pid <> pg_backend_pid()
            and wait_event_type = 'Lock'
            and (
              query ilike '%update%"user"%'
              or query ilike '%select%from "user"%for update%'
            )
        ) as waiting
    `;
    if (rows[0]?.disabled === true || rows[0]?.waiting === true) return;
    await Bun.sleep(5);
  }
  throw new RangeError(
    "disable transaction did not reach its database boundary",
  );
};

const withAdvisoryBarrier = async (
  harness: AuthDatabaseHarness,
  key: number,
  run: (release: () => Promise<void>) => Promise<void>,
): Promise<void> => {
  const holder = await harness.database.sql.reserve();
  let locked = true;
  await holder`select pg_advisory_lock(${key})`;
  const release = async (): Promise<void> => {
    if (!locked) return;
    await holder`select pg_advisory_unlock(${key})`;
    locked = false;
  };
  try {
    await run(release);
  } finally {
    await release();
    holder.release();
  }
};

export const registerAuthLocalRaceCases = (
  getHarness: () => AuthDatabaseHarness,
): void => {
  test("normal disable removes every current session before returning", async () => {
    // Given
    const harness = getHarness();
    const auth = await createTestAuth(harness);
    await auth.setup(setupInput);
    const app = await createTestAuthApi(auth);
    const id = await userId(harness);
    await signIn(app);
    await signIn(app);

    // When
    await auth.disableUser(id);

    // Then
    expect(await sessionCount(harness, id)).toBe(0);
    await app.close();
  });

  test("disable deletes a session insert that reached PostgreSQL first", async () => {
    // Given
    const harness = getHarness();
    const auth = await createTestAuth(harness);
    await auth.setup(setupInput);
    const app = await createTestAuthApi(auth);
    const id = await userId(harness);
    await harness.database.sql.unsafe(`
      create sequence task4_session_insert_signal;
      create function task4_delay_session_insert() returns trigger
      language plpgsql as $$
      begin
        perform nextval('task4_session_insert_signal');
        perform pg_advisory_xact_lock(${SESSION_INSERT_BARRIER_KEY});
        return new;
      end;
      $$;
      create trigger zz_task4_delay_session_insert
      before insert on session for each row
      execute function task4_delay_session_insert();
    `);
    try {
      await withAdvisoryBarrier(
        harness,
        SESSION_INSERT_BARRIER_KEY,
        async (release) => {
          const signingIn = signIn(app);
          await waitForSequence(harness, "task4_session_insert_signal");
          const disabling = auth.disableUser(id);
          await waitForDisableBoundary(harness, id);
          await release();
          const login = await signingIn;
          await disabling;
          const countAfterDisable = await sessionCount(harness, id);
          const cookie =
            String(login.headers["set-cookie"]).split(";")[0] ?? "";
          const session = await app.inject({
            method: "GET",
            url: "/api/auth/get-session",
            headers: { cookie },
          });

          // Then
          expect(countAfterDisable).toBe(0);
          expect(session.statusCode).toBe(401);
        },
      );
    } finally {
      await harness.database.sql.unsafe(`
        drop trigger if exists zz_task4_delay_session_insert on session;
        drop function if exists task4_delay_session_insert();
        drop sequence if exists task4_session_insert_signal;
      `);
      await app.close();
    }
  });

  test("sign-in is generically rejected when disable locks PostgreSQL first", async () => {
    // Given
    const harness = getHarness();
    const auth = await createTestAuth(harness);
    await auth.setup(setupInput);
    const app = await createTestAuthApi(auth);
    const id = await userId(harness);
    await harness.database.sql.unsafe(`
      create sequence task4_disable_update_signal;
      create function task4_delay_disable_update() returns trigger
      language plpgsql as $$
      begin
        perform nextval('task4_disable_update_signal');
        perform pg_advisory_xact_lock(${DISABLE_UPDATE_BARRIER_KEY});
        return new;
      end;
      $$;
      create trigger zz_task4_delay_disable_update
      before update on "user" for each row
      when (new.disabled = true and old.disabled = false)
      execute function task4_delay_disable_update();
    `);
    try {
      await withAdvisoryBarrier(
        harness,
        DISABLE_UPDATE_BARRIER_KEY,
        async (release) => {
          const disabling = auth.disableUser(id);
          await waitForSequence(harness, "task4_disable_update_signal");
          const signingIn = signIn(app);
          await release();
          await disabling;
          const login = await signingIn;

          // Then
          expect(login.statusCode).toBe(401);
          expect(login.json()).toEqual({ code: "AUTHENTICATION_FAILED" });
          expect(login.headers["set-cookie"]).toBeUndefined();
          expect(login.body).not.toContain("session_user_state_fence");
          expect(await sessionCount(harness, id)).toBe(0);
        },
      );
    } finally {
      await harness.database.sql.unsafe(`
        drop trigger if exists zz_task4_delay_disable_update on "user";
        drop function if exists task4_delay_disable_update();
        drop sequence if exists task4_disable_update_signal;
      `);
      await app.close();
    }
  });
};
