import { expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";

const root = resolve(import.meta.dir, "..");

test("@multitab keeps one active leader and takes over after leader close", async () => {
  const environment = z
    .object({ TASK19_BROWSER_WS_ENDPOINT: z.string().url() })
    .parse(process.env);
  const outputDirectory = resolve(root, ".omo/evidence/task19-multitab");
  await mkdir(outputDirectory, { recursive: true });
  const bundleDirectory = resolve(outputDirectory, "bundle");
  const built = await Bun.build({
    entrypoints: [resolve(root, "e2e/multitab-fixture.ts")],
    outdir: bundleDirectory,
    target: "browser",
  });
  if (!built.success) throw new Error("multitab fixture bundle failed");
  const bundle = Bun.file(resolve(bundleDirectory, "multitab-fixture.js"));
  const html = `<!doctype html><html><body><main><output data-testid="leader-status"></output><output data-testid="connection-status"></output><script type="module" src="/multitab-fixture.js"></script></main></body></html>`;
  const web = Bun.serve({
    port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname === "/multitab-fixture.js")
        return new Response(bundle, {
          headers: { "content-type": "application/javascript" },
        });
      return new Response(html, { headers: { "content-type": "text/html" } });
    },
  });
  try {
    const child = Bun.spawn({
      cmd: [
        "node",
        "--no-warnings",
        "--experimental-strip-types",
        "e2e/multitab-browser.ts",
      ],
      cwd: root,
      env: {
        ...process.env,
        TASK19_APP_URL: web.url.origin,
        TASK19_BROWSER_WS_ENDPOINT: environment.TASK19_BROWSER_WS_ENDPOINT,
        TASK19_SCREENSHOT_PATH: resolve(outputDirectory, "multitab.png"),
        TASK19_TRACE_PATH: resolve(outputDirectory, "multitab-trace.zip"),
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
    const receipt = z
      .object({
        schemaVersion: z.literal(1),
        browserVersion: z.string(),
        initialLeaders: z.literal(1),
        initialOpenConnections: z.literal(1),
        takeoverLeaders: z.literal(1),
        takeoverOpenConnections: z.literal(1),
        consoleErrors: z.array(z.string()).max(0),
        pageErrors: z.array(z.string()).max(0),
        requestFailures: z.array(z.string()).max(0),
      })
      .parse(JSON.parse(stdout));
    expect(receipt.browserVersion).toBe("140.0.7339.16");
  } finally {
    web.stop();
  }
});
