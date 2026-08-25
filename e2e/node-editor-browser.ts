import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { z } from "zod";

const environment = z
  .object({
    NODE_EDITOR_BROWSER_WS_ENDPOINT: z.string().url(),
    NODE_EDITOR_APP_URL: z.string().url(),
    NODE_EDITOR_SCREENSHOT_PATH: z.string().min(1),
    NODE_EDITOR_TRACE_PATH: z.string().min(1),
    NODE_EDITOR_RECEIPT_PATH: z.string().min(1),
  })
  .parse(process.env);

const browser = await chromium.connect(
  environment.NODE_EDITOR_BROWSER_WS_ENDPOINT,
);
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const consoleErrors: string[] = [];
const pageErrors: string[] = [];
const requestFailures: string[] = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("requestfailed", (request) =>
  requestFailures.push(`${request.method()} ${request.url()}`),
);
await context.tracing.start({ screenshots: true, snapshots: true });
try {
  await page.goto(`${environment.NODE_EDITOR_APP_URL}/canvas`, {
    waitUntil: "networkidle",
  });
  await page.getByRole("heading", { name: "Node studio" }).waitFor();
  const nodeCount = await page.locator("[data-node-id]").count();
  if (nodeCount !== 3)
    throw new Error(`expected three modality shells, got ${nodeCount}`);
  await page.getByRole("button", { name: "Edit Launch note" }).click();
  await page.getByRole("heading", { name: "Launch note" }).waitFor();
  const prompt = page.getByLabel("Prompt");
  const content = page.getByLabel("Current content");
  await prompt.fill("Write a revised launch note");
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  await page.getByRole("button", { name: "Regenerate", exact: true }).waitFor();
  await content.fill("A separate generated result");
  if ((await prompt.inputValue()) === (await content.inputValue()))
    throw new Error("prompt and result were merged");
  await page.getByRole("button", { name: "Move Cover image down" }).click();
  const orderedInputs = await page
    .locator(".canvas-direct-inputs li strong")
    .allTextContents();
  if (orderedInputs.join(",") !== "Launch note,Cover image")
    throw new Error(
      `direct inputs were not reordered: ${orderedInputs.join(",")}`,
    );
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Edit Cover image" }).click();
  await page.getByRole("button", { name: "Regenerate", exact: true }).waitFor();
  await page.goto(`${environment.NODE_EDITOR_APP_URL}/canvas?role=Viewer`, {
    waitUntil: "networkidle",
  });
  await page.getByRole("button", { name: "Edit Launch note" }).click();
  const viewerPrompt = page.getByLabel("Prompt");
  if (!(await viewerPrompt.isDisabled()))
    throw new Error("Viewer prompt is editable");
  if (
    !(await page
      .getByRole("button", { name: "Generate", exact: true })
      .isDisabled())
  )
    throw new Error("Viewer generate action is enabled");
  await page.screenshot({
    path: environment.NODE_EDITOR_SCREENSHOT_PATH,
    fullPage: true,
  });
  const receipt = {
    schemaVersion: 1,
    browserVersion: browser.version(),
    modalityShellCount: nodeCount,
    promptResultSeparate: true,
    generatedThenRegenerated: true,
    directInputOrder: orderedInputs,
    viewerReadOnly: true,
    consoleErrors,
    pageErrors,
    requestFailures,
  };
  await writeFile(
    environment.NODE_EDITOR_RECEIPT_PATH,
    `${JSON.stringify(receipt, null, 2)}\n`,
  );
  process.stdout.write(JSON.stringify(receipt));
} finally {
  await context.tracing.stop({ path: environment.NODE_EDITOR_TRACE_PATH });
  await context.close();
  await browser.close();
}
