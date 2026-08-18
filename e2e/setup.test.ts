import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { z } from "zod";
import { createAuthApi } from "../apps/api/src/app";
import { createLocalAuthService } from "../packages/auth/src/index";
import { createFixedClock, SecretValue } from "../packages/contracts/src/index";
import { createDatabase, runMigrations } from "../packages/db/src/index";
import { setupDomEvidenceSchema } from "../packages/testkit/src/evidence/browser-evidence";
import {
  type PostgresFixture,
  startPostgresFixture,
} from "../packages/testkit/src/index";

const root = resolve(import.meta.dir, "..");
const setupToken = "canvas-setup-token-with-at-least-thirty-two-bytes";
const environment = z
  .object({
    HOME: z.string().min(1).optional(),
    PATH: z.string().min(1),
    TASK4_BROWSER_WS_ENDPOINT: z.string().url(),
    TMPDIR: z.string().min(1).optional(),
  })
  .parse(process.env);

test("@setup initializes the workspace through the keyboard flow", async () => {
  // Given
  const fixture: PostgresFixture = await startPostgresFixture();
  const database = createDatabase({ databaseUrl: fixture.databaseUrl });
  const now = new Date("2026-08-18T06:00:00.000Z");
  await runMigrations({
    databaseUrl: fixture.databaseUrl,
    migrationsFolder: resolve(root, "packages/db/drizzle"),
  });
  let api: Awaited<ReturnType<typeof createAuthApi>> | undefined;
  const web = Bun.serve({
    hostname: "0.0.0.0",
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/api/")) {
        if (api === undefined)
          return new Response("API unavailable", { status: 503 });
        const response = await api.inject({
          method: request.method,
          url: `${url.pathname}${url.search}`,
          headers: Object.fromEntries(request.headers.entries()),
          payload: request.method === "GET" ? undefined : await request.text(),
        });
        return new Response(response.rawPayload, {
          status: response.statusCode,
          headers: response.headers,
        });
      }
      const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = Bun.file(resolve(root, "apps/web/dist", `.${pathname}`));
      return (await file.exists())
        ? new Response(file)
        : new Response(Bun.file(resolve(root, "apps/web/dist/index.html")));
    },
  });
  const auth = await createLocalAuthService({
    database: database.db,
    sql: database.sql,
    baseUrl: web.url.origin,
    trustedOrigins: [web.url.origin],
    sessionSecret: SecretValue.from(
      "canvas-session-secret-with-at-least-thirty-two-bytes",
    ),
    setupToken: SecretValue.from(setupToken),
    setupExpiresAt: new Date("2026-08-18T06:10:00.000Z"),
    clock: createFixedClock(now),
  });
  api = await createAuthApi({
    auth,
    baseUrl: web.url.origin,
    trustedOrigins: [web.url.origin],
  });
  try {
    const child = Bun.spawn({
      cmd: [
        "node",
        "--no-warnings",
        "--experimental-strip-types",
        "e2e/setup-browser.ts",
      ],
      cwd: root,
      env: {
        PATH: environment.PATH,
        ...(environment.HOME === undefined ? {} : { HOME: environment.HOME }),
        ...(environment.TMPDIR === undefined
          ? {}
          : { TMPDIR: environment.TMPDIR }),
        TASK4_BROWSER_WS_ENDPOINT: environment.TASK4_BROWSER_WS_ENDPOINT,
        TASK4_APP_URL: web.url.origin,
        TASK4_SETUP_TOKEN: setupToken,
        TASK4_SCREENSHOT_PATH: resolve(
          root,
          ".omo/evidence/task4-setup-success.png",
        ),
        TASK4_DESKTOP_SCREENSHOT_PATH: resolve(
          root,
          ".omo/evidence/task4-setup-desktop.png",
        ),
        TASK4_REFLOW_SCREENSHOT_PATH: resolve(
          root,
          ".omo/evidence/task4-setup-reflow200.png",
        ),
        TASK4_DOM_PATH: resolve(root, ".omo/evidence/task4-setup-dom.json"),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(stderr).toBe("");
    expect(exitCode).toBe(0);
    const result = setupDomEvidenceSchema.parse(JSON.parse(stdout));
    expect(result.browserVersion).toBe("140.0.7339.16");
    expect(result.postSetupUnavailable).toBe(true);
    expect(
      result.viewports.every((viewport) => !viewport.horizontalOverflow),
    ).toBe(true);
  } finally {
    await api?.close();
    web.stop();
    await database.close();
    await fixture.stop();
  }
});
