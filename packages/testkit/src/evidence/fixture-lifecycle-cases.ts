import { chmodSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { EvidenceError } from "./errors";
import type { FixtureProgram } from "./fixture-receipt-cases";
import { invokeRejected, withFixture } from "./fixture-runner";
import { git, runCommand } from "./git";

type PreCase = {
  readonly attemptId: string;
  readonly command: readonly string[];
  readonly timeoutMs?: number;
};

const preArguments = (
  root: string,
  attemptDir: string,
  failingFirstPath: string,
  options: PreCase,
): readonly string[] => [
  "pre",
  "--root",
  root,
  "--attempt-dir",
  attemptDir,
  "--attempt-id",
  options.attemptId,
  "--task",
  "2",
  "--task-started-at",
  new Date(Date.now() - 1_000).toISOString(),
  "--owned",
  "owned.txt",
  "--command-json",
  JSON.stringify(options.command),
  "--failing-first",
  failingFirstPath,
  ...(options.timeoutMs === undefined
    ? []
    : ["--timeout-ms", String(options.timeoutMs)]),
];

const prepareAttempt = (
  sandbox: string,
  name: string,
): { readonly attemptDir: string; readonly failingFirstPath: string } => {
  const attemptDir = resolve(sandbox, name);
  mkdirSync(attemptDir);
  const failingFirstPath = resolve(attemptDir, "failing-first.log");
  writeFileSync(failingFirstPath, `${name} failing first\n`);
  utimesSync(failingFirstPath, new Date(), new Date());
  return { attemptDir, failingFirstPath };
};

const stageOwnedChange = (root: string, contents: string): void => {
  writeFileSync(resolve(root, "owned.txt"), contents);
  git(root, ["add", "owned.txt"]);
};

export const runLifecycleCases = (program: FixtureProgram): number => {
  const cases: readonly (() => void)[] = [
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        const attempt = prepareAttempt(
          context.fixture.sandbox,
          "timeout-attempt",
        );
        stageOwnedChange(context.fixture.root, "timeout tree\n");
        invokeRejected(
          context,
          "bounded command timeout preserves topology",
          preArguments(
            context.fixture.root,
            attempt.attemptDir,
            attempt.failingFirstPath,
            {
              attemptId: "timeout-fixture",
              command: [process.execPath, "-e", "await Bun.sleep(1_000)"],
              timeoutMs: 20,
            },
          ),
          { code: "FRESHNESS", message: "timeout=true", stdout: "" },
        );
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        const attempt = prepareAttempt(
          context.fixture.sandbox,
          "failure-attempt",
        );
        mkdirSync(resolve(context.fixture.root, ".omo/evidence/runtime"), {
          recursive: true,
        });
        stageOwnedChange(context.fixture.root, "ordinary failure tree\n");
        invokeRejected(
          context,
          "ordinary failure preserves preexisting runtime parent",
          preArguments(
            context.fixture.root,
            attempt.attemptDir,
            attempt.failingFirstPath,
            {
              attemptId: "failure-fixture",
              command: [process.execPath, "-e", "process.exit(9)"],
            },
          ),
          {
            code: "FRESHNESS",
            message: "mandatory command 0 failed",
            stdout: "",
          },
        );
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        const attempt = prepareAttempt(
          context.fixture.sandbox,
          "mutation-attempt",
        );
        stageOwnedChange(context.fixture.root, "detached mutation tree\n");
        invokeRejected(
          context,
          "detached mutation preserves topology",
          preArguments(
            context.fixture.root,
            attempt.attemptDir,
            attempt.failingFirstPath,
            {
              attemptId: "mutation-fixture",
              command: [
                process.execPath,
                "-e",
                "await Bun.write('owned.txt', 'mutated detached tree\\n')",
              ],
            },
          ),
          {
            code: "FRESHNESS",
            message: "mandatory command mutated the detached source tree",
            stdout: "",
          },
        );
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        const attempt = prepareAttempt(
          context.fixture.sandbox,
          "prune-attempt",
        );
        mkdirSync(resolve(context.fixture.root, "toolchain-resolution-inputs"));
        const shimRoot = resolve(context.fixture.sandbox, "git-shim");
        mkdirSync(shimRoot);
        const realGit = runCommand(program.programRoot, "sh", [
          "-c",
          "command -v git",
        ]).stdout.trim();
        if (realGit.length === 0) {
          throw new EvidenceError("git", "cannot resolve real git for fixture");
        }
        const shimPath = resolve(shimRoot, "git");
        writeFileSync(
          shimPath,
          '#!/bin/sh\nif [ "$1" = "worktree" ] && [ "$2" = "prune" ]; then exit 77; fi\nexec "$REAL_GIT" "$@"\n',
        );
        chmodSync(shimPath, 0o755);
        stageOwnedChange(context.fixture.root, "prune failure tree\n");
        const { PATH: inheritedPath = "" } = process.env;
        invokeRejected(
          context,
          "worktree prune failure publishes no evidence",
          preArguments(
            context.fixture.root,
            attempt.attemptDir,
            attempt.failingFirstPath,
            {
              attemptId: "prune-fixture",
              command: [process.execPath, "-e", "process.exit(0)"],
            },
          ),
          {
            code: "FRESHNESS",
            message: "failed to prune detached worktrees",
            stdout: "",
          },
          {
            env: {
              PATH: `${shimRoot}${delimiter}${inheritedPath}`,
              REAL_GIT: realGit,
            },
          },
        );
      }),
  ];
  for (const run of cases) run();
  return cases.length;
};
