import { writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { z } from "zod";

const environment = z
  .object({
    TASK19_APP_URL: z.string().url(),
    TASK19_BROWSER_WS_ENDPOINT: z.string().url(),
    TASK19_SCREENSHOT_PATH: z.string().min(1),
    TASK19_TRACE_PATH: z.string().min(1),
  })
  .parse(process.env);
const browser = await chromium.connect(environment.TASK19_BROWSER_WS_ENDPOINT, {
  timeout: 10_000,
});
const failures = {
  consoleErrors: [] as string[],
  pageErrors: [] as string[],
  requestFailures: [] as string[],
};
const context = await browser.newContext({
  viewport: { width: 900, height: 500 },
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
});
await context.tracing.start({ screenshots: true, snapshots: true });
try {
  const first = await context.newPage();
  const second = await context.newPage();
  for (const page of [first, second]) {
    page.on("console", (message) => {
      if (message.type() === "error")
        failures.consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => failures.pageErrors.push(error.message));
    page.on("requestfailed", (request) =>
      failures.requestFailures.push(`${request.method()} ${request.url()}`),
    );
  }
  await Promise.all([
    first.goto(`${environment.TASK19_APP_URL}/?tab=tab-a`, {
      waitUntil: "networkidle",
    }),
    second.goto(`${environment.TASK19_APP_URL}/?tab=tab-b`, {
      waitUntil: "networkidle",
    }),
  ]);
  await first.getByTestId("leader-status").waitFor({ state: "attached" });
  await second.getByTestId("leader-status").waitFor({ state: "attached" });
  await first.waitForTimeout(1_000);
  const firstStatus = await first.getByTestId("leader-status").textContent();
  const secondStatus = await second.getByTestId("leader-status").textContent();
  if (firstStatus !== "leader" && firstStatus !== "follower") {
    throw new Error(`multitab fixture did not execute: ${JSON.stringify({ firstStatus, secondStatus, failures })}`);
  }
  await first.waitForTimeout(100);
  const countLeaders = async (): Promise<number> =>
    (
      await Promise.all(
        [first, second].map(
          async (page) =>
            (await page.getByTestId("leader-status").textContent()) ===
            "leader",
        ),
      )
    ).filter(Boolean).length;
  const countOpen = async (): Promise<number> =>
    (
      await Promise.all(
        [first, second].map(
          async (page) =>
            (await page.getByTestId("connection-status").textContent()) ===
            "open",
        ),
      )
    ).filter(Boolean).length;
  const initialLeaders = await countLeaders();
  const initialOpenConnections = await countOpen();
  await (initialLeaders === 1 ? first : second).close();
  const remaining =
    initialLeaders === 1 &&
    ((await first.isClosed()) || (await second.isClosed()))
      ? first.isClosed()
        ? second
        : first
      : second;
  await remaining.waitForTimeout(250);
  const takeoverLeaders =
    (await remaining.getByTestId("leader-status").textContent()) === "leader"
      ? 1
      : 0;
  const takeoverOpenConnections =
    (await remaining.getByTestId("connection-status").textContent()) === "open"
      ? 1
      : 0;
  await remaining.screenshot({
    path: environment.TASK19_SCREENSHOT_PATH,
    fullPage: true,
  });
  const receipt = {
    schemaVersion: 1,
    browserVersion: browser.version(),
    initialLeaders,
    initialOpenConnections,
    takeoverLeaders,
    takeoverOpenConnections,
    ...failures,
  };
  await writeFile(
    `${environment.TASK19_SCREENSHOT_PATH}.json`,
    `${JSON.stringify(receipt, null, 2)}\n`,
  );
  process.stdout.write(JSON.stringify(receipt));
} finally {
  await context.tracing.stop({ path: environment.TASK19_TRACE_PATH });
  await context.close();
  await browser.close();
}
