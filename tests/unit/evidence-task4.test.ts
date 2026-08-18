import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { browserEvidenceSchema } from "../../packages/testkit/src/evidence/receipt-types";
import {
  taskReceiptProofs,
  verifyTaskReceipt,
} from "../../packages/testkit/src/evidence/task-receipt";
import { createTask4ReceiptFixture } from "./task4-receipt-fixture";

const root = resolve(import.meta.dir, "../..");

const validBrowserEvidence = () =>
  ({
    image:
      "mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29",
    childDigest:
      "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
    containerId: "a".repeat(64),
    user: "pwuser",
    chromiumRevision: "1187",
    browserVersion: "140.0.7339.16",
    screenshot: {
      path: ".omo/evidence/task4-setup-success.png",
      sha256: "b".repeat(64),
      size: 20_097,
      createdAtUtc: "2026-08-23T06:17:45.555Z",
      format: "png",
      width: 375,
      height: 812,
    },
    viewportScreenshots: [
      {
        name: "desktop",
        path: ".omo/evidence/task4-setup-desktop.png",
        sha256: "d".repeat(64),
        size: 30_000,
        createdAtUtc: "2026-08-23T06:17:40.000Z",
        format: "png",
        width: 1280,
        height: 900,
      },
      {
        name: "reflow200",
        path: ".omo/evidence/task4-setup-reflow200.png",
        sha256: "e".repeat(64),
        size: 25_000,
        createdAtUtc: "2026-08-23T06:17:42.000Z",
        format: "png",
        width: 640,
        height: 900,
      },
    ],
    dom: {
      path: ".omo/evidence/task4-setup-dom.json",
      sha256: "c".repeat(64),
      size: 4_096,
      createdAtUtc: "2026-08-23T06:17:46.000Z",
    },
    startedAtUtc: "2026-08-23T06:17:34.000Z",
    endedAtUtc: "2026-08-23T06:17:48.000Z",
  }) as const;

test("Task4 browser evidence accepts screenshot and DOM artifact proofs", () => {
  // Given
  const browserEvidence = validBrowserEvidence();

  // When
  const parsed = browserEvidenceSchema.safeParse(browserEvidence);

  // Then
  expect(parsed.success).toBe(true);
});

test("Task4 browser evidence rejects a missing DOM artifact proof", () => {
  // Given
  const { dom: omitted, ...browserEvidence } = validBrowserEvidence();
  expect(omitted.path).toBe(".omo/evidence/task4-setup-dom.json");

  // When
  const parsed = browserEvidenceSchema.safeParse(browserEvidence);

  // Then
  expect(parsed.success).toBe(false);
});

test.each([
  ["image", "mcr.microsoft.com/playwright:v1.55.0-noble"],
  ["childDigest", `sha256:${"d".repeat(64)}`],
  ["user", "root"],
  ["chromiumRevision", "1188"],
  ["browserVersion", "140.0.7339.17"],
] as const)(
  "Task4 browser evidence rejects wrong %s identity",
  (field, value) => {
    // Given
    const browserEvidence = { ...validBrowserEvidence(), [field]: value };

    // When
    const parsed = browserEvidenceSchema.safeParse(browserEvidence);

    // Then
    expect(parsed.success).toBe(false);
  },
);

test("Task4 browser evidence rejects nonmonotonic artifact timestamps", () => {
  // Given
  const valid = validBrowserEvidence();
  const browserEvidence = {
    ...valid,
    dom: { ...valid.dom, createdAtUtc: "2026-08-23T06:17:33.000Z" },
  };

  // When
  const parsed = browserEvidenceSchema.safeParse(browserEvidence);

  // Then
  expect(parsed.success).toBe(false);
});

test("Task4 receipt accepts its exact commands and failing-first evidence", () => {
  // Given
  const fixture = createTask4ReceiptFixture(root);

  // When / Then
  expect(() =>
    verifyTaskReceipt(fixture.evidence.attemptDir, fixture.pre),
  ).not.toThrow();
  rmSync(fixture.evidence.sandbox, { force: true, recursive: true });
});

test("Task4 receipt proofs include the red log, every screenshot, and DOM evidence", () => {
  // Given
  const fixture = createTask4ReceiptFixture(root);

  // When
  const paths = taskReceiptProofs(fixture.pre).map((entry) => entry.proof.path);

  // Then
  expect(paths).toEqual([
    "task4-red.log",
    ".omo/evidence/task4-setup-success.png",
    ".omo/evidence/task4-setup-desktop.png",
    ".omo/evidence/task4-setup-reflow200.png",
    ".omo/evidence/task4-setup-dom.json",
  ]);
  rmSync(fixture.evidence.sandbox, { force: true, recursive: true });
});
