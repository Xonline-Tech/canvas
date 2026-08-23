import { lstatSync } from "node:fs";
import { resolve } from "node:path";
import { EvidenceError } from "./errors";
import { git, type StatusEntry, statusEntries } from "./git";
import { canonicalJson } from "./hash";
import { relativeSegments } from "./paths";

export type SourceCapture = {
  readonly sourceTree: string;
  readonly sourceBase?: string;
  readonly ownedFiles: readonly string[];
  readonly dirtyExclusions: readonly StatusEntry[];
};

const stagedPaths = (root: string, sourceBase?: string): readonly string[] =>
  git(root, [
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=ACDMRTUXB",
    ...(sourceBase === undefined ? [] : [sourceBase]),
  ])
    .split("\n")
    .filter((path) => path.length > 0)
    .sort();

const sameStrings = (
  left: readonly string[],
  right: readonly string[],
): boolean => canonicalJson(left) === canonicalJson(right);

const assertOwnedPath = (root: string, path: string): void => {
  relativeSegments(path, "owned file path");
  try {
    if (lstatSync(resolve(root, path)).isSymbolicLink()) {
      throw new EvidenceError(
        "boundary",
        `symbolic link in owned file path: ${path}`,
      );
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  }
};

export const deriveOwnedFiles = (
  root: string,
  requestedBase: string,
): readonly string[] => {
  const sourceBase = git(root, ["rev-parse", `${requestedBase}^{commit}`]);
  const changed = git(root, [
    "diff",
    "--name-only",
    "--diff-filter=ACDMRTUXB",
    sourceBase,
  ])
    .split("\n")
    .filter((path) => path.length > 0);
  const untracked = statusEntries(root)
    .filter((entry) => entry.status === "??")
    .map((entry) => entry.path);
  const owned = [...new Set([...changed, ...untracked])].sort();
  if (owned.length === 0) {
    throw new EvidenceError("boundary", "derived owned files are empty");
  }
  for (const path of owned) assertOwnedPath(root, path);
  return owned;
};

export const deriveCommittedOwnedFiles = (
  root: string,
  requestedBase: string,
): readonly string[] => {
  const sourceBase = git(root, ["rev-parse", `${requestedBase}^{commit}`]);
  const changed = git(root, [
    "diff",
    "--name-only",
    "--diff-filter=ACDMRTUXB",
    sourceBase,
    "HEAD",
  ])
    .split("\n")
    .filter((path) => path.length > 0);
  const owned = [...new Set([...changed, ...stagedPaths(root)])].sort();
  if (owned.length === 0) {
    throw new EvidenceError("boundary", "derived owned files are empty");
  }
  for (const path of owned) assertOwnedPath(root, path);
  return owned;
};

const sortedStatus = (
  entries: readonly StatusEntry[],
): readonly StatusEntry[] =>
  [...entries].sort((left, right) =>
    `${left.path}\0${left.status}`.localeCompare(
      `${right.path}\0${right.status}`,
    ),
  );

const assertDirtyExclusions = (root: string, capture: SourceCapture): void => {
  const actual = sortedStatus(
    statusEntries(root).filter(
      (entry) => !capture.ownedFiles.includes(entry.path),
    ),
  );
  const expected = sortedStatus(capture.dirtyExclusions);
  if (
    actual.length !== expected.length ||
    actual.some(
      (entry, index) =>
        entry.path !== expected[index]?.path ||
        entry.status !== expected[index]?.status,
    )
  ) {
    throw new EvidenceError("receipt", "non-owned working state drifted");
  }
};

export const prepareSource = (
  root: string,
  ownedFiles: readonly string[],
  requestedBase?: string,
): SourceCapture => {
  for (const path of ownedFiles) assertOwnedPath(root, path);
  const owned = [...new Set(ownedFiles)].sort();
  if (owned.length === 0 || owned.length !== ownedFiles.length) {
    throw new EvidenceError(
      "boundary",
      "owned files must be nonempty and unique",
    );
  }
  git(root, ["add", "--", ...owned]);
  const sourceBase =
    requestedBase === undefined
      ? undefined
      : git(root, ["rev-parse", `${requestedBase}^{commit}`]);
  const staged = stagedPaths(root, sourceBase);
  if (!sameStrings(staged, owned)) {
    throw new EvidenceError("git", "staged files differ from task-owned files");
  }
  const status = statusEntries(root);
  if (
    status.some(
      (entry) => owned.includes(entry.path) && entry.status.slice(1, 2) !== " ",
    )
  ) {
    throw new EvidenceError("git", "owned working file differs from the index");
  }
  return {
    sourceTree: git(root, ["write-tree"]),
    ...(sourceBase === undefined ? {} : { sourceBase }),
    ownedFiles: owned,
    dirtyExclusions: sortedStatus(
      status.filter((entry) => !owned.includes(entry.path)),
    ),
  };
};

export const assertPreparedSource = (
  root: string,
  capture: SourceCapture,
): void => {
  if (git(root, ["write-tree"]) !== capture.sourceTree) {
    throw new EvidenceError("receipt", "index changed after source capture");
  }
  if (!sameStrings(stagedPaths(root, capture.sourceBase), capture.ownedFiles)) {
    throw new EvidenceError("receipt", "owned staged files drifted after test");
  }
  const ownedStatus = statusEntries(root).filter((entry) =>
    capture.ownedFiles.includes(entry.path),
  );
  if (ownedStatus.some((entry) => entry.status.slice(1, 2) !== " ")) {
    throw new EvidenceError(
      "receipt",
      "owned working files drifted after test",
    );
  }
  assertDirtyExclusions(root, capture);
};

export const assertCommittedSource = (
  root: string,
  capture: SourceCapture,
): void => {
  if (git(root, ["write-tree"]) !== capture.sourceTree) {
    throw new EvidenceError("receipt", "index differs from tested sourceTree");
  }
  if (
    statusEntries(root).some((entry) => capture.ownedFiles.includes(entry.path))
  ) {
    throw new EvidenceError("receipt", "owned files drifted after commit");
  }
  assertDirtyExclusions(root, capture);
};
