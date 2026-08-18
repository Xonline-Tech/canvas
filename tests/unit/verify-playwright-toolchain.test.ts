import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const fixture = resolve(root, ".task1-tmp/playwright-validator-fixture");
const bun = resolve(
  root,
  ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
);

test("offline toolchain rejects a wrong Playwright amd64 child digest", () => {
  // Given
  rmSync(fixture, { force: true, recursive: true });
  mkdirSync(fixture, { recursive: true });
  for (const path of [
    "package.json",
    "bun.lock",
    "bunfig.toml",
    "toolchain.lock.json",
    "toolchain-resolution-inputs",
    "scripts",
  ]) {
    cpSync(resolve(root, path), resolve(fixture, path), { recursive: true });
  }
  const contractPath = resolve(fixture, "scripts/toolchain-contract.mjs");
  writeFileSync(
    contractPath,
    readFileSync(contractPath, "utf8").replace(
      "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
      `sha256:${"d".repeat(64)}`,
    ),
  );

  // When
  const result = spawnSync(bun, ["scripts/verify-toolchain.mjs"], {
    cwd: fixture,
    encoding: "utf8",
  });

  // Then
  expect(result.status).toBe(1);
  expect(`${result.stderr}${result.stdout}`).toContain(
    "OCI amd64 child digest mismatch: playwright",
  );
  rmSync(fixture, { force: true, recursive: true });
});
