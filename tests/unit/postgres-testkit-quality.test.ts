import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");

test("PostgreSQL testkit uses no owned-source suppression", () => {
  // Given
  const source = readFileSync(
    resolve(root, "packages/testkit/src/postgres.ts"),
    "utf8",
  );

  // When / Then
  expect(source).not.toContain("biome-ignore");
  expect(source).not.toContain("ts-ignore");
  expect(source).not.toContain("ts-expect-error");
});
