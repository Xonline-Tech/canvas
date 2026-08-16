import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import { join, relative } from "node:path";
import { EvidenceError } from "./errors";
import {
  createEvidenceFixture,
  type EvidenceFixture,
  removeEvidenceFixture,
} from "./fixture-model";
import { type CommandOptions, git, runCommand } from "./git";

export type FixtureContext = {
  readonly fixture: EvidenceFixture;
  readonly cliPath: string;
  readonly programRoot: string;
};

export type Rejection = {
  readonly code: string;
  readonly message: string;
  readonly stdout?: string;
};

type Snapshot = {
  readonly status: string;
  readonly indexTree: string;
  readonly ownedBytes: string;
  readonly pre: string | null;
  readonly final: string | null;
  readonly topology: readonly string[];
  readonly worktrees: string;
};

const optionalBytes = (path: string): string | null =>
  existsSync(path) ? readFileSync(path, "utf8") : null;

const fixtureTopology = (fixture: EvidenceFixture): readonly string[] => {
  const entries: string[] = [];
  const visit = (path: string): void => {
    const fixturePath = relative(fixture.sandbox, path);
    if (fixturePath === "repo/.git") return;
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      entries.push(`directory:${fixturePath}`);
      for (const name of readdirSync(path).sort()) visit(join(path, name));
      return;
    }
    if (stat.isSymbolicLink()) {
      entries.push(`symlink:${fixturePath}:${readlinkSync(path)}`);
      return;
    }
    if (stat.isFile()) {
      entries.push(
        `file:${fixturePath}:${readFileSync(path).toString("base64")}`,
      );
      return;
    }
    entries.push(`other:${fixturePath}`);
  };
  visit(fixture.sandbox);
  return entries;
};

const snapshot = (fixture: EvidenceFixture): Snapshot => ({
  status: git(fixture.root, [
    "status",
    "--porcelain=v1",
    "--untracked-files=all",
  ]),
  indexTree: git(fixture.root, ["write-tree"]),
  ownedBytes: readFileSync(`${fixture.root}/owned.txt`, "utf8"),
  pre: optionalBytes(fixture.prePath),
  final: optionalBytes(fixture.finalPath),
  topology: fixtureTopology(fixture),
  worktrees: git(fixture.root, ["worktree", "list", "--porcelain"]),
});

const assertSameSnapshot = (
  label: string,
  expected: Snapshot,
  actual: Snapshot,
): void => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new EvidenceError("receipt", `CLI mutated fixture: ${label}`);
  }
};

export const invokeRejected = (
  context: FixtureContext,
  label: string,
  arguments_: readonly string[],
  expected: Rejection,
  options: CommandOptions = {},
): void => {
  const before = snapshot(context.fixture);
  const result = runCommand(
    context.programRoot,
    process.execPath,
    [context.cliPath, ...arguments_],
    { ...options, timeoutMs: 30_000 },
  );
  if (
    result.exitCode === 0 ||
    result.timedOut ||
    result.signal !== null ||
    !result.stderr.includes(`[EVIDENCE_${expected.code}]`) ||
    !result.stderr.includes(expected.message) ||
    (expected.stdout !== undefined && result.stdout !== expected.stdout)
  ) {
    throw new EvidenceError(
      "receipt",
      `mutation ${label} rejected incorrectly: exit=${result.exitCode} stderr=${result.stderr}`,
    );
  }
  assertSameSnapshot(label, before, snapshot(context.fixture));
};

export const invokeAccepted = (
  context: FixtureContext,
  label: string,
  arguments_: readonly string[],
): void => {
  const before = snapshot(context.fixture);
  const result = runCommand(
    context.programRoot,
    process.execPath,
    [context.cliPath, ...arguments_],
    { timeoutMs: 30_000 },
  );
  if (result.exitCode !== 0 || result.timedOut || result.signal !== null) {
    throw new EvidenceError(
      "receipt",
      `happy fixture failed: ${label}: ${result.stderr}`,
    );
  }
  assertSameSnapshot(label, before, snapshot(context.fixture));
};

export const withFixture = (
  cliPath: string,
  programRoot: string,
  run: (context: FixtureContext) => void,
): void => {
  const fixture = createEvidenceFixture(programRoot);
  try {
    run({ fixture, cliPath, programRoot });
  } finally {
    removeEvidenceFixture(fixture);
  }
};

export const verifyArguments = (
  fixture: EvidenceFixture,
): readonly string[] => [
  "verify",
  "--root",
  fixture.root,
  "--pre",
  fixture.prePath,
  "--final",
  fixture.finalPath,
];
