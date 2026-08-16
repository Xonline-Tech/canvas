import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EvidenceError } from "../packages/testkit/src/evidence/errors";
import { git, runCommand } from "../packages/testkit/src/evidence/git";

const programRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const cliPath = resolve(programRoot, "scripts/evidence.ts");

const invoke = (arguments_: readonly string[]): string => {
  const result = runCommand(
    programRoot,
    process.execPath,
    [cliPath, ...arguments_],
    { timeoutMs: 120_000 },
  );
  if (result.exitCode !== 0 || result.timedOut || result.signal !== null) {
    throw new EvidenceError(
      "receipt",
      `CI evidence command failed: ${result.stderr}`,
    );
  }
  return result.stdout.trim();
};

const initialize = (root: string): void => {
  mkdirSync(resolve(root, ".omo/plans"), { recursive: true });
  mkdirSync(resolve(root, "toolchain-resolution-inputs"));
  writeFileSync(resolve(root, ".gitignore"), ".omo/evidence/\n");
  writeFileSync(
    resolve(root, ".omo/plans/ai-infinite-canvas-platform.md"),
    readFileSync(
      resolve(programRoot, ".omo/plans/ai-infinite-canvas-platform.md"),
      "utf8",
    ),
  );
  writeFileSync(
    resolve(root, "toolchain-resolution-inputs/input.json"),
    '{"fixture":true}\n',
  );
  writeFileSync(resolve(root, "owned.txt"), "baseline\n");
  git(root, ["init", "-q"]);
  git(root, ["config", "user.email", "ci@example.invalid"]);
  git(root, ["config", "user.name", "Evidence CI"]);
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "baseline"]);
};

const main = (): void => {
  const parent = resolve(programRoot, ".omo/evidence/ci-flow");
  mkdirSync(parent, { recursive: true });
  const sandbox = mkdtempSync(join(parent, "run-"));
  const root = resolve(sandbox, "repo");
  const attemptDir = resolve(sandbox, "attempt");
  mkdirSync(root);
  mkdirSync(attemptDir);
  try {
    initialize(root);
    writeFileSync(resolve(root, "owned.txt"), "tested change\n");
    writeFileSync(resolve(attemptDir, "failing-first.log"), "failing first\n");
    const taskStartedAtUtc = new Date(Date.now() - 1_000).toISOString();
    const prePath = invoke([
      "pre",
      "--root",
      root,
      "--attempt-dir",
      attemptDir,
      "--attempt-id",
      "ci-flow",
      "--task",
      "2",
      "--task-started-at",
      taskStartedAtUtc,
      "--owned",
      "owned.txt",
      "--command-json",
      JSON.stringify([
        process.execPath,
        "-e",
        "process.stdout.write('ci flow command\\n')",
      ]),
      "--failing-first",
      "failing-first.log",
    ]);
    git(root, ["commit", "-q", "-m", "tested tree"]);
    const commit = git(root, ["rev-parse", "HEAD"]);
    const finalPath = invoke([
      "finalize",
      "--root",
      root,
      "--pre",
      prePath,
      "--commit",
      commit,
    ]);
    invoke(["verify", "--root", root, "--pre", prePath, "--final", finalPath]);
    process.stdout.write("evidence CI flow: passed\n");
  } finally {
    rmSync(sandbox, { force: true, recursive: true });
  }
};

main();
