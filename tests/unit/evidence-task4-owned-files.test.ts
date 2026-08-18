import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { git } from "../../packages/testkit/src/evidence/git";
import {
  deriveOwnedFiles,
  prepareSource,
} from "../../packages/testkit/src/evidence/source";

test("Task4 source capture rejects incomplete owned-files coverage", () => {
  // Given
  const root = mkdtempSync(join(tmpdir(), "canvas-task4-owned-"));
  try {
    git(root, ["init", "-q"]);
    git(root, ["config", "user.email", "fixture@example.invalid"]);
    git(root, ["config", "user.name", "Task4 Fixture"]);
    writeFileSync(resolve(root, "browser.ts"), "export const browser = 1;\n");
    writeFileSync(resolve(root, "receipt.ts"), "export const receipt = 1;\n");
    git(root, ["add", "browser.ts", "receipt.ts"]);
    git(root, ["commit", "-q", "-m", "baseline"]);
    writeFileSync(resolve(root, "browser.ts"), "export const browser = 2;\n");
    writeFileSync(resolve(root, "receipt.ts"), "export const receipt = 2;\n");
    git(root, ["add", "browser.ts", "receipt.ts"]);

    // When / Then
    expect(() => prepareSource(root, ["browser.ts"])).toThrow(
      "staged files differ from task-owned files",
    );
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("Task4 mechanically derives the complete parent-to-working-tree diff", () => {
  // Given
  const root = mkdtempSync(join(tmpdir(), "canvas-task4-derived-"));
  try {
    git(root, ["init", "-q"]);
    git(root, ["config", "user.email", "fixture@example.invalid"]);
    git(root, ["config", "user.name", "Task4 Fixture"]);
    writeFileSync(resolve(root, "tracked.ts"), "export const tracked = 1;\n");
    git(root, ["add", "tracked.ts"]);
    git(root, ["commit", "-q", "-m", "baseline"]);
    const parent = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(resolve(root, "tracked.ts"), "export const tracked = 2;\n");
    writeFileSync(
      resolve(root, "untracked.ts"),
      "export const untracked = 1;\n",
    );

    // When
    const owned = deriveOwnedFiles(root, parent);

    // Then
    expect(owned).toEqual(["tracked.ts", "untracked.ts"]);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("Task4 owned-file derivation rejects symbolic links", () => {
  // Given
  const root = mkdtempSync(join(tmpdir(), "canvas-task4-symlink-"));
  try {
    git(root, ["init", "-q"]);
    git(root, ["config", "user.email", "fixture@example.invalid"]);
    git(root, ["config", "user.name", "Task4 Fixture"]);
    writeFileSync(resolve(root, "tracked.ts"), "export const tracked = 1;\n");
    git(root, ["add", "tracked.ts"]);
    git(root, ["commit", "-q", "-m", "baseline"]);
    const parent = git(root, ["rev-parse", "HEAD"]);
    symlinkSync("tracked.ts", resolve(root, "linked.ts"));

    // When / Then
    expect(() => deriveOwnedFiles(root, parent)).toThrow(
      "symbolic link in owned file path",
    );
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
