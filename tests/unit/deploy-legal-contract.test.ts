import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const read = (path: string): string =>
  readFileSync(resolve(root, path), "utf8");

test("root license is the unmodified full AGPL version 3 text", () => {
  // Given
  const referenceLicense = read("vendor/reference/infinite-canvas/LICENSE");

  // When
  const rootLicense = read("LICENSE");

  // Then
  expect(rootLicense).toBe(referenceLicense);
  expect(rootLicense).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
});

test("notice states modifications provenance and corresponding-source contract", () => {
  // Given
  const notice = read("NOTICE.md");

  // When / Then
  expect(notice).toContain("AGPL-3.0-only");
  expect(notice).toContain("modified");
  expect(notice).toContain(
    "https://github.com/Xonline-Tech/infinite-canvas.git",
  );
  expect(notice).toContain("d58b989c4f7e21a313e4eeddb93a9702c21520af");
  expect(notice).toContain("SOURCE_URL");
  expect(notice).toContain("SOURCE_REVISION");
  expect(notice).not.toMatch(
    /Copyright \(c\) (?!2007 Free Software Foundation)/,
  );
});

test("Caddy publishes machine-readable immutable legal endpoints", () => {
  // Given
  const caddy = read("deploy/caddy/Caddyfile");

  // When / Then
  expect(caddy).toContain("/legal/source");
  expect(caddy).toContain("/legal/notice");
  expect(caddy).toContain("Cache-Control");
  expect(caddy).toContain("application/json");
  expect(caddy).not.toContain("/run/secrets");
});
