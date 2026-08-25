import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { z } from "zod";

const environment = z
  .object({
    TASK15_APP_URL: z.string().url(),
    TASK15_BROWSER_WS_ENDPOINT: z.string().url(),
    TASK15_SCREENSHOT_PATH: z.string().min(1),
    TASK15_TRACE_PATH: z.string().min(1),
    TASK15_RECEIPT_PATH: z.string().min(1),
  })
  .parse(process.env);

const browser = await chromium.connect(environment.TASK15_BROWSER_WS_ENDPOINT, {
  timeout: 10_000,
});
const failures = {
  consoleErrors: [] as string[],
  pageErrors: [] as string[],
  requestFailures: [] as string[],
};
try {
  const context = await browser.newContext({
    viewport: { width: 900, height: 600 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  await context.tracing.start({ screenshots: true, snapshots: true });
  try {
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error")
        failures.consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => failures.pageErrors.push(error.message));
    page.on("requestfailed", (request) => {
      failures.requestFailures.push(`${request.method()} ${request.url()}`);
    });
    await page.goto(environment.TASK15_APP_URL, { waitUntil: "networkidle" });
    const world = page.locator('[data-canvas-world="true"]');
    const editable = page.getByRole("textbox", { name: "Editable node" });
    await world.waitFor();
    const before = await world.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    await page.mouse.move(500, 420);
    await page.mouse.wheel(0, -100);
    const afterWheel = await world.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    if (before === afterWheel)
      throw new Error("wheel did not change world transform");
    await editable.fill("editable survives viewport changes");
    await editable.hover();
    const beforeInputWheel = await world.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    await page.mouse.wheel(0, -100);
    const afterInputWheel = await world.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    if (beforeInputWheel !== afterInputWheel)
      throw new Error("editable input received viewport zoom");
    await page.mouse.move(740, 500);
    await page.mouse.down();
    await page.mouse.move(780, 530);
    await page.mouse.up();
    const afterPan = await world.evaluate(
      (element) => getComputedStyle(element).transform,
    );
    if (afterPan === afterInputWheel)
      throw new Error("pan did not change world transform");
    await page.getByRole("link", { name: "Connection edge-1" }).press("Enter");
    const selected = await page.getByTestId("selection-status").textContent();
    if (selected !== "edge-1")
      throw new Error("connection keyboard activation failed");
    const mountCount = await page
      .locator('[data-node-id="source"]')
      .getAttribute("data-mount-count");
    if (mountCount !== "1")
      throw new Error(`editable node remounted: ${mountCount}`);
    await page.screenshot({
      path: environment.TASK15_SCREENSHOT_PATH,
      fullPage: true,
    });
    const receipt = {
      schemaVersion: 1,
      browserVersion: browser.version(),
      worldTransformBefore: before,
      worldTransformAfterWheel: afterWheel,
      worldTransformAfterPan: afterPan,
      editableValue: await editable.inputValue(),
      mountCount,
      selectedConnection: selected,
      connectionTargetCount: await page
        .locator('[data-connection-id="edge-1"]')
        .count(),
      ...failures,
    };
    await writeFile(
      environment.TASK15_RECEIPT_PATH,
      `${JSON.stringify(receipt, null, 2)}\n`,
    );
    process.stdout.write(JSON.stringify(receipt));
  } finally {
    await context.tracing.stop({ path: environment.TASK15_TRACE_PATH });
    await context.close();
  }
} finally {
  await browser.close();
}
