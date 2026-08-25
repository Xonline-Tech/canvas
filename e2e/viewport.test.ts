import { expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";

const root = resolve(import.meta.dir, "..");
test("@viewport preserves DOM content while panning, zooming, and targeting SVG connections", async () => {
  const environment = z
    .object({ TASK15_BROWSER_WS_ENDPOINT: z.string().url() })
    .parse(process.env);
  const outputDirectory = resolve(root, ".omo/evidence/task15-viewport");
  await mkdir(outputDirectory, { recursive: true });
  const bundleDirectory = resolve(outputDirectory, "bundle");
  const built = await Bun.build({
    entrypoints: [resolve(root, "e2e/viewport-fixture.tsx")],
    outdir: bundleDirectory,
    target: "browser",
  });
  if (!built.success) throw new Error("viewport fixture bundle failed");
  const bundle = Bun.file(resolve(bundleDirectory, "viewport-fixture.js"));
  const html = `<!doctype html><html><body style="margin:0"><div id="root"></div><script type="module" src="/viewport-fixture.js"></script></body></html>`;
  const web = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/viewport-fixture.js") return new Response(bundle);
      return new Response(html, { headers: { "content-type": "text/html" } });
    },
  });
  try {
    const child = Bun.spawn({
      cmd: [
        "node",
        "--no-warnings",
        "--experimental-strip-types",
        "e2e/viewport-browser.ts",
      ],
      cwd: root,
      env: {
        ...process.env,
        TASK15_APP_URL: web.url.origin,
        TASK15_BROWSER_WS_ENDPOINT: environment.TASK15_BROWSER_WS_ENDPOINT,
        TASK15_SCREENSHOT_PATH: resolve(outputDirectory, "viewport.png"),
        TASK15_TRACE_PATH: resolve(outputDirectory, "viewport-trace.zip"),
        TASK15_RECEIPT_PATH: resolve(outputDirectory, "viewport-receipt.json"),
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
        editableValue: z.literal("editable survives viewport changes"),
        mountCount: z.literal("1"),
        selectedConnection: z.literal("edge-1"),
        connectionTargetCount: z.literal(1),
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
