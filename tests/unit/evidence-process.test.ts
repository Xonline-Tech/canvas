import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runFresh } from "../../packages/testkit/src/evidence/fresh";
import { runCommand } from "../../packages/testkit/src/evidence/git";

test("command runner records and bounds a timed out process", () => {
  // Given
  const argv = ["-e", "await Bun.sleep(1_000)"];

  // When
  const result = runCommand(process.cwd(), process.execPath, argv, {
    timeoutMs: 20,
  });

  // Then
  expect(result.exitCode).not.toBe(0);
  expect(result.timedOut).toBe(true);
  expect(result.signal).not.toBeNull();
});

test("fresh runner exposes the verified Bun binary to workspace builds", () => {
  // Given
  const root = resolve(import.meta.dir, "../..");
  const temporaryRoot = mkdtempSync(join(tmpdir(), "canvas-fresh-bun-"));
  const expected = resolve(
    root,
    ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
  );

  try {
    // When
    const evidence = runFresh({
      executionRoot: root,
      toolRoot: root,
      attemptDir: resolve(temporaryRoot, "attempt"),
      cacheRoot: resolve(temporaryRoot, "caches"),
      homeRoot: resolve(temporaryRoot, "home"),
      commandIndex: 0,
      argv: ["sh", "-c", `test "$BUN_EXE" = "${expected}"`],
      taskStartedAtUtc: new Date(Date.now() - 1_000).toISOString(),
      timeoutMs: 5_000,
    });

    // Then
    expect(evidence.exitCode).toBe(0);
  } finally {
    rmSync(temporaryRoot, { force: true, recursive: true });
  }
});
