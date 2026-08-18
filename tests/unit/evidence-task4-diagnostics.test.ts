import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { EvidenceError } from "../../packages/testkit/src/evidence/errors";
import {
  createEvidenceFixture,
  removeEvidenceFixture,
  writeRawFixtureReceipts,
} from "../../packages/testkit/src/evidence/fixture-model";
import { verifyReceipts } from "../../packages/testkit/src/evidence/verify";
import { createTask4ReceiptFixture } from "./task4-receipt-fixture";

const root = resolve(import.meta.dir, "../..");

test.each([
  ["image", "untrusted-image", "Task 4 browser image identity is invalid"],
  ["user", "untrusted-user", "Task 4 browser user identity is invalid"],
  [
    "browserVersion",
    "untrusted-version",
    "Task 4 browser version identity is invalid",
  ],
] as const)(
  "Task4 receipt reports a field-specific %s diagnostic",
  (field, value, diagnostic) => {
    // Given
    const fixture = createEvidenceFixture(root);
    const task4 = createTask4ReceiptFixture(root);
    try {
      const browser = task4.pre.browserEvidence;
      if (browser === undefined) throw new TypeError("browser fixture missing");
      writeRawFixtureReceipts(fixture, {
        ...fixture.pre,
        browserEvidence: { ...browser, [field]: value },
      });

      // When
      let failure: unknown;
      try {
        verifyReceipts({
          root: fixture.root,
          prePath: fixture.prePath,
          finalPath: fixture.finalPath,
        });
      } catch (error) {
        failure = error;
      }

      // Then
      expect(failure).toBeInstanceOf(EvidenceError);
      expect(String(failure)).toContain(diagnostic);
      expect(String(failure)).not.toContain(value);
    } finally {
      removeEvidenceFixture(fixture);
      rmSync(task4.evidence.sandbox, { force: true, recursive: true });
    }
  },
);
