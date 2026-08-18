import type { Page } from "@playwright/test";

export type ViewportSpec = {
  readonly name: "desktop" | "mobile" | "reflow200";
  readonly width: 1280 | 375 | 640;
  readonly height: 800 | 812;
  readonly zoomPercent: 100 | 200;
};

export type BrowserFailures = {
  consoleErrors: string[];
  pageErrors: string[];
  requestFailures: string[];
  responseErrors: string[];
};

const focusedControlName = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement) {
      return active.labels?.[0]?.textContent?.trim() ?? "";
    }
    if (active instanceof HTMLButtonElement) {
      return active.textContent?.trim() ?? "";
    }
    return "";
  });

export const observeBrowserFailures = (
  page: Page,
  failures: BrowserFailures,
): void => {
  page.on("console", (message) => {
    if (message.type() === "error") failures.consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => failures.pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    failures.requestFailures.push(
      `${request.method()} ${request.url()} ${request.failure()?.errorText ?? "unknown"}`,
    );
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      failures.responseErrors.push(`${response.status()} ${response.url()}`);
    }
  });
};

export const inspectSetupViewport = async (
  page: Page,
  spec: ViewportSpec,
): Promise<{
  readonly name: ViewportSpec["name"];
  readonly width: ViewportSpec["width"];
  readonly height: ViewportSpec["height"];
  readonly zoomPercent: ViewportSpec["zoomPercent"];
  readonly focusOrder: readonly string[];
  readonly labeledControls: readonly string[];
  readonly errorFocus: string;
  readonly errorMessages: readonly string[];
  readonly liveRegionCount: number;
  readonly reducedMotion: boolean;
  readonly maxScrollWidth: number;
  readonly maxClientWidth: number;
  readonly horizontalOverflow: boolean;
  readonly overlapCount: number;
}> => {
  const focusOrder: string[] = [];
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press("Tab");
    focusOrder.push(await focusedControlName(page));
  }
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("mismatch");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[role="alert"]').length === 5 &&
      document.activeElement instanceof HTMLInputElement &&
      document.activeElement.name === "name",
  );
  const labeledControls = await page
    .locator("form input, form button")
    .evaluateAll((elements) =>
      elements.map((element) => {
        if (element instanceof HTMLInputElement) {
          return element.labels?.[0]?.textContent?.trim() ?? "";
        }
        return element.textContent?.trim() ?? "";
      }),
    );
  const errorFocus = await focusedControlName(page);
  const errorMessages = await page.locator('[role="alert"]').allTextContents();
  const appliedZoom = await page.evaluate(() =>
    Number.parseFloat(getComputedStyle(document.documentElement).zoom),
  );
  const layout = await page.evaluate(() => {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>("h1, p, label, input, button"),
    ).filter((element) => element.getClientRects().length > 0);
    const boxes = elements.map((element) => element.getBoundingClientRect());
    let overlapCount = 0;
    for (let left = 0; left < boxes.length; left += 1) {
      const first = boxes[left];
      if (first === undefined) continue;
      for (let right = left + 1; right < boxes.length; right += 1) {
        const second = boxes[right];
        if (second === undefined) continue;
        const overlapWidth =
          Math.min(first.right, second.right) -
          Math.max(first.left, second.left);
        const overlapHeight =
          Math.min(first.bottom, second.bottom) -
          Math.max(first.top, second.top);
        if (overlapWidth > 1 && overlapHeight > 1) overlapCount += 1;
      }
    }
    const measured = [document.documentElement, document.body, ...elements];
    const maxScrollWidth = Math.max(
      ...measured.map((element) => element.scrollWidth),
    );
    const maxClientWidth = Math.max(
      ...measured.map((element) => element.clientWidth),
    );
    return { maxScrollWidth, maxClientWidth, overlapCount };
  });
  return {
    ...spec,
    focusOrder,
    labeledControls,
    errorFocus,
    errorMessages: errorMessages.map((message) => message.trim()),
    liveRegionCount: errorMessages.length,
    appliedZoom,
    effectiveCssWidth: Math.round(spec.width / appliedZoom),
    reducedMotion: await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    ...layout,
    horizontalOverflow: layout.maxScrollWidth > layout.maxClientWidth,
  };
};

export const fillSetupByKeyboard = async (
  page: Page,
  setupToken: string,
  submit: boolean,
): Promise<void> => {
  for (const value of [
    "First Admin",
    "admin@example.com",
    "correct horse battery staple",
    "correct horse battery staple",
    setupToken,
  ]) {
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(value);
    await page.keyboard.press("Tab");
  }
  if (submit) await page.keyboard.press("Enter");
};
