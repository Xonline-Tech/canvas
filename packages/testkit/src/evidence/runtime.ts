import {
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmdirSync,
  rmSync,
} from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { EvidenceError } from "./errors";
import { runCommand } from "./git";

export type RuntimeLease = {
  readonly root: string;
  readonly runtimeRoot: string;
  readonly createdDirectories: readonly string[];
};

const errorCode = (error: unknown): string | undefined =>
  error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;

const removeCreatedDirectories = (
  directories: readonly string[],
): unknown | undefined => {
  let cleanupError: unknown;
  for (const directory of [...directories].reverse()) {
    try {
      rmdirSync(directory);
    } catch (error) {
      const code = errorCode(error);
      if (
        code !== "ENOENT" &&
        code !== "ENOTEMPTY" &&
        cleanupError === undefined
      ) {
        cleanupError = error;
      }
    }
  }
  return cleanupError;
};

export const createRuntimeLease = (
  root: string,
  runtimeRoot: string,
): RuntimeLease => {
  const canonicalRoot = realpathSync(root);
  const normalizedRuntimeRoot = resolve(runtimeRoot);
  if (
    normalizedRuntimeRoot === canonicalRoot ||
    !normalizedRuntimeRoot.startsWith(`${canonicalRoot}${sep}`)
  ) {
    throw new EvidenceError("boundary", "runtime root escapes repository");
  }
  rmSync(normalizedRuntimeRoot, { force: true, recursive: true });
  const missing: string[] = [];
  let current = normalizedRuntimeRoot;
  while (!existsSync(current)) {
    missing.push(current);
    const parent = dirname(current);
    if (parent === current || !parent.startsWith(canonicalRoot)) {
      throw new EvidenceError(
        "boundary",
        "runtime ancestor escapes repository",
      );
    }
    current = parent;
  }
  const createdDirectories: string[] = [];
  try {
    for (const directory of [...missing].reverse()) {
      try {
        mkdirSync(directory);
        createdDirectories.push(directory);
      } catch (error) {
        if (
          errorCode(error) === "EEXIST" &&
          directory !== normalizedRuntimeRoot &&
          lstatSync(directory).isDirectory()
        ) {
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    removeCreatedDirectories(createdDirectories);
    throw new EvidenceError("freshness", "failed to create runtime root", {
      cause: error,
    });
  }
  return {
    root: canonicalRoot,
    runtimeRoot: normalizedRuntimeRoot,
    createdDirectories,
  };
};

export const cleanupRuntimeLease = (lease: RuntimeLease): void => {
  let cleanupError: unknown;
  try {
    rmSync(lease.runtimeRoot, { force: true, recursive: true });
  } catch (error) {
    cleanupError = error;
  }
  try {
    const prune = runCommand(lease.root, "git", ["worktree", "prune"], {
      timeoutMs: 30_000,
    });
    if (prune.timedOut || prune.signal !== null || prune.exitCode !== 0) {
      cleanupError ??= new EvidenceError(
        "freshness",
        "failed to prune detached worktrees",
      );
    }
  } catch (error) {
    cleanupError ??= new EvidenceError(
      "freshness",
      "failed to prune detached worktrees",
      { cause: error },
    );
  }
  if (existsSync(lease.runtimeRoot)) {
    cleanupError ??= new EvidenceError(
      "freshness",
      "runtime root remains after cleanup",
    );
  }
  try {
    const worktrees = runCommand(
      lease.root,
      "git",
      ["worktree", "list", "--porcelain"],
      { timeoutMs: 30_000 },
    );
    if (
      worktrees.timedOut ||
      worktrees.signal !== null ||
      worktrees.exitCode !== 0 ||
      worktrees.stdout.includes(lease.runtimeRoot)
    ) {
      cleanupError ??= new EvidenceError(
        "freshness",
        "detached worktree remains after cleanup",
      );
    }
  } catch (error) {
    cleanupError ??= new EvidenceError(
      "freshness",
      "detached worktree remains after cleanup",
      { cause: error },
    );
  }
  const ancestorError = removeCreatedDirectories(
    lease.createdDirectories.filter(
      (directory) => directory !== lease.runtimeRoot,
    ),
  );
  cleanupError ??= ancestorError;
  if (cleanupError !== undefined) {
    if (cleanupError instanceof EvidenceError) throw cleanupError;
    throw new EvidenceError("freshness", "failed to clean runtime root", {
      cause: cleanupError,
    });
  }
};
