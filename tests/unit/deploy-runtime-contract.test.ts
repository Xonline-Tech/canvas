import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");

test("operational runtime separates process liveness from dependency readiness", () => {
  // Given
  const serverPath = resolve(root, "deploy/runtime/src/server.ts");

  // When / Then
  expect(existsSync(serverPath)).toBe(true);
  const server = readFileSync(serverPath, "utf8");
  expect(server).toContain('"/health/live"');
  expect(server).toContain('"/health/ready"');
  expect(server).toContain('status: "draining"');
  expect(server).toContain("activeWork");
});

test("runtime config is the only deployment process environment reader", () => {
  // Given
  const configPath = resolve(root, "deploy/runtime/src/config.ts");
  const files = [
    configPath,
    resolve(root, "deploy/runtime/src/dependencies.ts"),
    resolve(root, "deploy/runtime/src/server.ts"),
    resolve(root, "deploy/runtime/src/main.ts"),
  ];

  // When / Then
  expect(files.every(existsSync)).toBe(true);
  expect(readFileSync(configPath, "utf8")).toContain("process.env");
  for (const path of files.slice(1)) {
    expect(readFileSync(path, "utf8")).not.toContain("process.env");
  }
});

test("runtime exposes only operations legal and guarded test work routes", () => {
  // Given
  const server = readFileSync(
    resolve(root, "deploy/runtime/src/server.ts"),
    "utf8",
  );

  // When / Then
  for (const route of [
    "/health/live",
    "/health/ready",
    "/legal/notice",
    "/legal/source",
    "/_test/work",
  ]) {
    expect(server).toContain(`"${route}"`);
  }
  expect(server).not.toMatch(/\/auth|\/projects|\/canvas|\/jobs/);
});
