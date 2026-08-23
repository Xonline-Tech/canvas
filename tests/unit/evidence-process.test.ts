import { expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { withDetachedSource } from "../../packages/testkit/src/evidence/checkout";
import { runFresh } from "../../packages/testkit/src/evidence/fresh";
import { git, runCommand } from "../../packages/testkit/src/evidence/git";
import { assertCommittedSource } from "../../packages/testkit/src/evidence/source";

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

test("fresh runner pins top-level and nested Bun commands when host PATH is hostile", () => {
  // Given
  const root = resolve(import.meta.dir, "../..");
  const temporaryRoot = mkdtempSync(
    join(tmpdir(), "canvas-fresh-hostile-bun-"),
  );
  const hostileBin = resolve(temporaryRoot, "hostile-bin");
  mkdirSync(hostileBin);
  for (const name of ["bun", "bunx"]) {
    const path = resolve(hostileBin, name);
    writeFileSync(path, "#!/bin/sh\nprintf 'host-bun-9.9.9\\n'\n");
    chmodSync(path, 0o755);
  }

  try {
    // When
    const evidence = runFresh({
      executionRoot: root,
      toolRoot: root,
      attemptDir: resolve(temporaryRoot, "attempt"),
      cacheRoot: resolve(temporaryRoot, "caches"),
      homeRoot: resolve(temporaryRoot, "home"),
      commandIndex: 0,
      argv: [
        "bun",
        "-e",
        'const nestedBun = Bun.spawnSync(["bun", "--version"]); const nestedBunx = Bun.spawnSync(["bunx", "--version"]); console.log(JSON.stringify({ execPath: process.execPath, version: Bun.version, nestedBun: nestedBun.stdout.toString().trim(), nestedBunx: nestedBunx.stdout.toString().trim() }))',
      ],
      taskStartedAtUtc: new Date(Date.now() - 1_000).toISOString(),
      inheritedPath: hostileBin,
      timeoutMs: 5_000,
    });
    const artifact = readFileSync(
      resolve(temporaryRoot, "attempt", evidence.artifact.path),
      "utf8",
    );

    // Then
    expect(evidence.exitCode).toBe(0);
    expect(artifact).toContain(
      `[evidence] bunPath=${resolve(root, ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun")} bunVersion=1.2.21`,
    );
    expect(artifact).toContain('"version":"1.2.21"');
    expect(artifact).toContain('"nestedBun":"1.2.21"');
    expect(artifact).toContain('"nestedBunx":"1.2.21"');
    expect(artifact).not.toContain("host-bun-9.9.9");
  } finally {
    rmSync(temporaryRoot, { force: true, recursive: true });
  }
});

test("detached source resolves workspace packages from its tested tree", () => {
  // Given
  const root = resolve(import.meta.dir, "../..");
  const temporaryRoot = mkdtempSync(
    join(tmpdir(), "canvas-detached-workspace-"),
  );

  try {
    // When
    const resolvedProjectPackage = withDetachedSource(
      {
        root,
        sourceTree: git(root, ["write-tree"]),
        runtimeRoot: resolve(temporaryRoot, "runtime"),
        toolRoot: root,
      },
      (source) =>
        realpathSync(
          resolve(source.checkoutRoot, "node_modules/@canvas/projects"),
        ),
    );

    // Then
    expect(resolvedProjectPackage).toStartWith(
      resolve(temporaryRoot, "runtime/checkout/packages/projects"),
    );
  } finally {
    rmSync(temporaryRoot, { force: true, recursive: true });
  }
});

test("committed source accepts schema-normalized dirty exclusions", () => {
  // Given
  const root = mkdtempSync(join(tmpdir(), "canvas-source-status-"));
  try {
    git(root, ["init"]);
    git(root, ["config", "user.email", "evidence@example.invalid"]);
    git(root, ["config", "user.name", "Evidence Test"]);
    writeFileSync(join(root, "owned.txt"), "owned\n");
    writeFileSync(join(root, "preserved.txt"), "before\n");
    git(root, ["add", "owned.txt", "preserved.txt"]);
    git(root, ["commit", "-m", "fixture"]);
    writeFileSync(join(root, "preserved.txt"), "after\n");

    // When / Then
    expect(() =>
      assertCommittedSource(root, {
        sourceTree: git(root, ["rev-parse", "HEAD^{tree}"]),
        ownedFiles: ["owned.txt"],
        dirtyExclusions: [{ path: "preserved.txt", status: " M" }],
      }),
    ).not.toThrow();
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
