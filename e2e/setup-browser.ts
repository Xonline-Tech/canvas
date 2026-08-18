import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { z } from "zod";
import {
  type BrowserFailures,
  fillSetupByKeyboard,
  inspectSetupViewport,
  observeBrowserFailures,
  type ViewportSpec,
} from "./setup-browser-evidence.ts";

const environment = z
  .object({
    TASK4_BROWSER_WS_ENDPOINT: z.string().url(),
    TASK4_APP_URL: z.string().url(),
    TASK4_SETUP_TOKEN: z.string().min(32).max(256),
    TASK4_SCREENSHOT_PATH: z.string().min(1),
    TASK4_DESKTOP_SCREENSHOT_PATH: z.string().min(1),
    TASK4_REFLOW_SCREENSHOT_PATH: z.string().min(1),
    TASK4_DOM_PATH: z.string().min(1),
  })
  .parse(process.env);
z.string().regex(/^24\./).parse(process.versions.node);
const endpoint = environment.TASK4_BROWSER_WS_ENDPOINT;
const appUrl = environment.TASK4_APP_URL;
const setupToken = environment.TASK4_SETUP_TOKEN;
const screenshotPath = environment.TASK4_SCREENSHOT_PATH;
const desktopScreenshotPath = environment.TASK4_DESKTOP_SCREENSHOT_PATH;
const reflowScreenshotPath = environment.TASK4_REFLOW_SCREENSHOT_PATH;
const domPath = environment.TASK4_DOM_PATH;

const desktop = {
  name: "desktop",
  width: 1280,
  height: 800,
  zoomPercent: 100,
} satisfies ViewportSpec;
const mobile = {
  name: "mobile",
  width: 375,
  height: 812,
  zoomPercent: 100,
} satisfies ViewportSpec;
const reflow200 = {
  name: "reflow200",
  width: 640,
  height: 800,
  zoomPercent: 200,
} satisfies ViewportSpec;
const failures: BrowserFailures = {
  consoleErrors: [],
  pageErrors: [],
  requestFailures: [],
  responseErrors: [],
};
class BrowserLifecycleError extends Error {
  readonly name = "BrowserLifecycleError";
}
const withLifecycleTimeout = async <Result>(
  operation: Promise<Result>,
  label: string,
): Promise<Result> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new BrowserLifecycleError(`${label} timed out`)),
          10_000,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};
const pngDimensions = (
  bytes: Buffer,
): { readonly width: number; readonly height: number } => ({
  width: bytes.readUInt32BE(16),
  height: bytes.readUInt32BE(20),
});

const browser = await chromium.connect(endpoint, { timeout: 10_000 });
try {
  const inspect = async (spec: ViewportSpec, submit: boolean) => {
    const context = await browser.newContext({
      viewport: { width: spec.width, height: spec.height },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.setDefaultNavigationTimeout(15_000);
      observeBrowserFailures(page, failures);
      await page.goto(appUrl, { waitUntil: "networkidle" });
      if (spec.name === "reflow200") {
        await page.evaluate(() => {
          document.documentElement.style.setProperty("zoom", "2");
        });
      }
      await page
        .getByRole("heading", { name: "Create the first administrator" })
        .waitFor();
      const evidence = await inspectSetupViewport(page, spec);
      await page.locator("form input").evaluateAll((inputs) => {
        for (const input of inputs) {
          if (input instanceof HTMLInputElement) input.readOnly = true;
        }
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolveFrame) => {
            requestAnimationFrame(() => requestAnimationFrame(resolveFrame));
          }),
      );
      const restoreInputs = async (): Promise<void> => {
        await page.locator("form input").evaluateAll((inputs) => {
          for (const input of inputs) {
            if (input instanceof HTMLInputElement) input.readOnly = false;
          }
        });
      };
      let capture: Buffer | undefined;
      if (spec.name === "desktop") {
        capture = await page.screenshot({
          path: desktopScreenshotPath,
          fullPage: true,
          scale: "css",
        });
      }
      if (spec.name === "reflow200") {
        capture = await page.screenshot({
          path: reflowScreenshotPath,
          fullPage: true,
          scale: "css",
        });
      }
      await restoreInputs();
      await fillSetupByKeyboard(page, setupToken, submit);
      if (submit) {
        await page
          .getByRole("heading", { name: "Workspace initialized" })
          .waitFor();
        capture = await page.screenshot({
          path: screenshotPath,
          fullPage: true,
        });
        await page.reload({ waitUntil: "networkidle" });
        await page
          .getByRole("heading", { name: "Setup is unavailable" })
          .waitFor();
      }
      if (capture === undefined) {
        throw new BrowserLifecycleError(`${spec.name} screenshot is missing`);
      }
      const dimensions = pngDimensions(capture);
      return {
        ...evidence,
        captureWidth: dimensions.width,
        captureHeight: dimensions.height,
      };
    } finally {
      await withLifecycleTimeout(context.close(), `${spec.name} context close`);
    }
  };

  const desktopEvidence = await inspect(desktop, false);
  const reflowEvidence = await inspect(reflow200, false);
  const mobileEvidence = await inspect(mobile, true);
  const domEvidence = {
    schemaVersion: 1,
    browserVersion: browser.version(),
    viewports: [desktopEvidence, mobileEvidence, reflowEvidence],
    ...failures,
    postSetupUnavailable: true,
  };
  await writeFile(domPath, `${JSON.stringify(domEvidence, null, 2)}\n`, {
    flag: "w",
  });
  process.stdout.write(JSON.stringify(domEvidence));
} finally {
  await withLifecycleTimeout(browser.close(), "browser close");
}
