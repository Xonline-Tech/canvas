import { resolve } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { createProjectsApi } from "../../apps/api/src/projects-app";
import { createLocalAuthService } from "../../packages/auth/src/index";
import {
  createFixedClock,
  SecretValue,
} from "../../packages/contracts/src/index";
import { createDatabase, runMigrations } from "../../packages/db/src/index";
import type { createStorageRegistry } from "../../packages/media/src/index";
import { createProjectService } from "../../packages/projects/src/index";
import { startPostgresFixture } from "../../packages/testkit/src/index";

const root = resolve(import.meta.dir, "../..");
const baseUrl = "https://api.canvas.test";
const origin = "https://canvas.test";
const password = "correct horse battery staple";
const setupToken = SecretValue.from(
  "canvas-task7-setup-token-with-at-least-thirty-two-bytes",
);

export const projectFixtureIds = {
  org: "0198bb0b-d192-7000-8000-000000000201",
  editor: "0198bb0b-d192-7000-8000-000000000203",
  viewer: "0198bb0b-d192-7000-8000-000000000204",
  editorAccount: "0198bb0b-d192-7000-8000-000000000205",
  viewerAccount: "0198bb0b-d192-7000-8000-000000000206",
} as const;

export type ProjectsFixtureOptions = {
  readonly storageRegistryFactory?: (input: {
    readonly sql: ReturnType<typeof createDatabase>["sql"];
    readonly organizationId: string;
  }) => ReturnType<typeof createStorageRegistry>;
};

export const startProjectsAcceptanceFixture = async (
  options: ProjectsFixtureOptions = {},
) => {
  const fixture = await startPostgresFixture();
  await runMigrations({
    databaseUrl: fixture.databaseUrl,
    migrationsFolder: resolve(root, "packages/db/drizzle"),
  });
  const database = createDatabase({ databaseUrl: fixture.databaseUrl });
  let sequence = 0;
  const initialCanvasId = "0198bb0b-d192-7301-8000-000000000001";
  const forcedIds = [
    "0198bb0b-d192-7300-8000-000000000001",
    initialCanvasId,
    "0198bb0b-d192-7999-8000-000000000001",
    initialCanvasId,
  ];
  const service = createProjectService({
    sql: database.sql,
    clock: createFixedClock(new Date("2026-08-23T15:00:00Z")),
    generateId: () =>
      forcedIds.shift() ??
      `0198bb0b-d192-7${(400 + sequence++).toString().padStart(3, "0")}-8000-000000000001`,
  });
  const auth = await createLocalAuthService({
    database: database.db,
    sql: database.sql,
    baseUrl,
    trustedOrigins: [origin],
    sessionSecret: SecretValue.from(
      "canvas-task7-session-secret-with-at-least-thirty-two-bytes",
    ),
    setupToken,
    setupExpiresAt: new Date("2026-08-23T15:10:00Z"),
    clock: createFixedClock(new Date("2026-08-23T15:00:00Z")),
  });
  const app = await createProjectsApi({
    auth,
    service,
    sql: database.sql,
    orgId: projectFixtureIds.org,
    baseUrl,
    trustedOrigins: [origin],
    ...(options.storageRegistryFactory === undefined
      ? {}
      : {
          storageRegistry: options.storageRegistryFactory({
            sql: database.sql,
            organizationId: projectFixtureIds.org,
          }),
        }),
  });
  const setup = await app.inject({
    method: "POST",
    url: "/api/setup",
    headers: { origin, "content-type": "application/json" },
    payload: {
      name: "Project Owner",
      email: "owner@example.test",
      password,
      token: setupToken.reveal(),
    },
  });
  if (setup.statusCode !== 201) throw new Error("owner setup failed");
  const signIn = async (email: string) => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers: { origin, "content-type": "application/json" },
      payload: { email, password },
    });
    const cookies = response.headers["set-cookie"];
    const value = Array.isArray(cookies) ? cookies[0] : cookies;
    if (response.statusCode !== 200 || value === undefined)
      throw new Error("fixture sign-in failed");
    return { cookie: value.split(";")[0] ?? "", status: response.statusCode };
  };
  const owner = await signIn("owner@example.test");
  const ownerRows = await database.sql<
    readonly { readonly id: string }[]
  >`select id from "user" where email = 'owner@example.test'`;
  const ownerId = ownerRows[0]?.id;
  if (ownerId === undefined) throw new Error("owner fixture missing");
  await database.sql`insert into organizations (id, name) values (${projectFixtureIds.org}, 'Canvas')`;
  const passwordHash = await hashPassword(password);
  for (const [id, accountId, email] of [
    [
      projectFixtureIds.editor,
      projectFixtureIds.editorAccount,
      "editor@example.test",
    ],
    [
      projectFixtureIds.viewer,
      projectFixtureIds.viewerAccount,
      "viewer@example.test",
    ],
  ] as const) {
    await database.sql`insert into "user" (id,name,email,email_verified,role,disabled,session_version,created_at,updated_at) values (${id},${email},${email},true,'Member',false,1,now(),now())`;
    await database.sql`insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at) values (${accountId}, ${email}, 'credential', ${id}, ${passwordHash}, now(), now())`;
  }
  const editor = await signIn("editor@example.test");
  const viewer = await signIn("viewer@example.test");
  const request = (
    cookie: string,
    method: string,
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      headers: { cookie, origin },
      ...(payload === undefined ? {} : { payload }),
    });
  return {
    app,
    database,
    ownerId,
    ownerCookie: owner.cookie,
    editorCookie: editor.cookie,
    viewerCookie: viewer.cookie,
    authObservations: {
      setup: setup.statusCode,
      signIns: [owner.status, editor.status, viewer.status],
      cookieName: owner.cookie.split("=")[0],
    },
    request,
    stop: async () => {
      await app.close();
      await database.close();
      await fixture.stop();
    },
  };
};
