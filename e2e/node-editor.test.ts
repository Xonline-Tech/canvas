import { expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";

const root = resolve(import.meta.dir, "..");
test("@node-editor drives modality shells, generation, ordering, and Viewer read-only controls", async () => {
  const environment = z
    .object({ NODE_EDITOR_BROWSER_WS_ENDPOINT: z.string().url() })
    .parse(process.env);
  const outputDirectory = resolve(root, ".omo/evidence/task16-node-editor");
  await mkdir(outputDirectory, { recursive: true });
  const web = Bun.serve({
    port: 0,
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      if (pathname.startsWith("/assets/"))
        return new Response(
          Bun.file(resolve(root, "apps/web/dist", pathname.slice(1))),
        );
      if (pathname === "/")
        return new Response(
          Bun.file(resolve(root, "apps/web/dist/index.html")),
        );
      return new Response(Bun.file(resolve(root, "apps/web/dist/index.html")));
    },
  });
  try {
    const child = Bun.spawn({
      cmd: [
        "node",
        "--no-warnings",
        "--experimental-strip-types",
        "e2e/node-editor-browser.ts",
      ],
      cwd: root,
      env: {
        ...process.env,
        NODE_EDITOR_BROWSER_WS_ENDPOINT:
          environment.NODE_EDITOR_BROWSER_WS_ENDPOINT,
        NODE_EDITOR_APP_URL: web.url.origin,
        NODE_EDITOR_SCREENSHOT_PATH: resolve(
          outputDirectory,
          "node-editor.png",
        ),
        NODE_EDITOR_TRACE_PATH: resolve(
          outputDirectory,
          "node-editor-trace.zip",
        ),
        NODE_EDITOR_RECEIPT_PATH: resolve(
          outputDirectory,
          "node-editor-receipt.json",
        ),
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
        modalityShellCount: z.literal(3),
        promptResultSeparate: z.literal(true),
        generatedThenRegenerated: z.literal(true),
        directInputOrder: z.array(z.string()).length(2),
        viewerReadOnly: z.literal(true),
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
