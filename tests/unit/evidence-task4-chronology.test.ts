import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import {
  type PreReceipt,
  preReceiptSchema,
} from "../../packages/testkit/src/evidence/receipt-types";
import { verifyTaskReceipt } from "../../packages/testkit/src/evidence/task-receipt";
import {
  createTask4ReceiptFixture,
  type Task4ReceiptFixture,
} from "./task4-receipt-fixture";

const root = resolve(import.meta.dir, "../..");

const withTask4Fixture = (
  run: (fixture: Task4ReceiptFixture) => void,
): void => {
  const fixture = createTask4ReceiptFixture(root);
  try {
    run(fixture);
  } finally {
    rmSync(fixture.evidence.sandbox, { force: true, recursive: true });
  }
};

const withBrowserTimes = (
  pre: PreReceipt,
  times: {
    readonly startedAtUtc: string;
    readonly screenshotAtUtc: string;
    readonly domAtUtc: string;
    readonly endedAtUtc: string;
  },
): PreReceipt => {
  const browser = pre.browserEvidence;
  if (browser === undefined) throw new TypeError("browser evidence missing");
  const started = Date.parse(times.startedAtUtc);
  const screenshot = Date.parse(times.screenshotAtUtc);
  const step = (screenshot - started) / 3;
  return preReceiptSchema.parse({
    ...pre,
    browserEvidence: {
      ...browser,
      screenshot: {
        ...browser.screenshot,
        createdAtUtc: times.screenshotAtUtc,
      },
      dom: { ...browser.dom, createdAtUtc: times.domAtUtc },
      viewportScreenshots: browser.viewportScreenshots.map((proof, index) => ({
        ...proof,
        createdAtUtc: new Date(started + step * (index + 1)).toISOString(),
      })),
      startedAtUtc: times.startedAtUtc,
      endedAtUtc: times.endedAtUtc,
    },
  });
};

test("Task4 receipt rejects browser evidence from before the task", () => {
  withTask4Fixture((fixture) => {
    // Given
    const taskStart = Date.parse(fixture.pre.taskStartedAtUtc);
    const pre = withBrowserTimes(fixture.pre, {
      startedAtUtc: new Date(taskStart - 100).toISOString(),
      screenshotAtUtc: new Date(taskStart - 80).toISOString(),
      domAtUtc: new Date(taskStart - 60).toISOString(),
      endedAtUtc: new Date(taskStart - 40).toISOString(),
    });

    // When / Then
    expect(() => verifyTaskReceipt(fixture.evidence.attemptDir, pre)).toThrow(
      "Task 4 browser timestamps drifted",
    );
  });
});

test("Task4 receipt rejects browser evidence outside its E2E command", () => {
  withTask4Fixture((fixture) => {
    // Given
    const taskStart = Date.parse(fixture.pre.taskStartedAtUtc);
    const pre = withBrowserTimes(fixture.pre, {
      startedAtUtc: new Date(taskStart + 1_000).toISOString(),
      screenshotAtUtc: new Date(taskStart + 1_020).toISOString(),
      domAtUtc: new Date(taskStart + 1_040).toISOString(),
      endedAtUtc: new Date(taskStart + 1_060).toISOString(),
    });

    // When / Then
    expect(() => verifyTaskReceipt(fixture.evidence.attemptDir, pre)).toThrow(
      "Task 4 browser timestamps drifted",
    );
  });
});

test("Task4 receipt rejects future browser evidence", () => {
  withTask4Fixture((fixture) => {
    // Given
    const receiptCreated = Date.parse(fixture.pre.createdAtUtc);
    const pre = withBrowserTimes(fixture.pre, {
      startedAtUtc: new Date(receiptCreated + 100).toISOString(),
      screenshotAtUtc: new Date(receiptCreated + 120).toISOString(),
      domAtUtc: new Date(receiptCreated + 140).toISOString(),
      endedAtUtc: new Date(receiptCreated + 160).toISOString(),
    });

    // When / Then
    expect(() => verifyTaskReceipt(fixture.evidence.attemptDir, pre)).toThrow(
      "Task 4 browser timestamps drifted",
    );
  });
});

test.each([
  [
    "a failing-first start before the task",
    (pre: PreReceipt): PreReceipt => ({
      ...pre,
      taskStartedAtUtc: new Date(
        Date.parse(pre.failingFirstCommand?.startedAtUtc ?? "") + 1,
      ).toISOString(),
    }),
    "Task 4 failing-first started before task",
  ],
  [
    "a failing-first end before its start",
    (pre: PreReceipt): PreReceipt => ({
      ...pre,
      failingFirstCommand: {
        ...pre.failingFirstCommand,
        endedAtUtc: new Date(
          Date.parse(pre.failingFirstCommand?.startedAtUtc ?? "") - 1,
        ).toISOString(),
      },
    }),
    "Task 4 failing-first ended before it started",
  ],
  [
    "a failing-first artifact before command completion",
    (pre: PreReceipt): PreReceipt => ({
      ...pre,
      failingFirst: {
        ...pre.failingFirst,
        createdAtUtc: new Date(
          Date.parse(pre.failingFirstCommand?.endedAtUtc ?? "") - 1,
        ).toISOString(),
      },
    }),
    "Task 4 failing-first artifact predates command completion",
  ],
  [
    "a mandatory command before the failing-first artifact",
    (pre: PreReceipt): PreReceipt => ({
      ...pre,
      commands: pre.commands.map((command, index) =>
        index === 0
          ? {
              ...command,
              startedAtUtc: new Date(
                Date.parse(pre.failingFirst.createdAtUtc) - 1,
              ).toISOString(),
            }
          : command,
      ),
    }),
    "Task 4 mandatory commands started before failing-first artifact",
  ],
] as const)("Task4 receipt rejects %s", (_name, mutate, diagnostic) => {
  withTask4Fixture((fixture) => {
    // Given
    const pre = preReceiptSchema.parse(mutate(fixture.pre));

    // When / Then
    expect(() => verifyTaskReceipt(fixture.evidence.attemptDir, pre)).toThrow(
      diagnostic,
    );
  });
});
