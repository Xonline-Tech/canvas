import {
  mkdirSync,
  renameSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { writeFixtureReceipts, writeRawFixtureReceipts } from "./fixture-model";
import {
  commandAt,
  type FixtureProgram,
  rejectedReceipt,
} from "./fixture-receipt-cases";
import { verifyArguments } from "./fixture-runner";

export const runSecurityReceiptCases = (program: FixtureProgram): number => {
  const cases: readonly (() => void)[] = [
    () =>
      rejectedReceipt(
        program,
        "proof traversal",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            failingFirst: {
              ...fixture.pre.failingFirst,
              path: "../outside.log",
            },
          }),
        { code: "BOUNDARY", message: "invalid relative proof path" },
      ),
    () =>
      rejectedReceipt(
        program,
        "absolute proof",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            failingFirst: { ...fixture.pre.failingFirst, path: "/etc/passwd" },
          }),
        { code: "BOUNDARY", message: "invalid relative proof path" },
      ),
    () =>
      rejectedReceipt(
        program,
        "NUL proof",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            failingFirst: { ...fixture.pre.failingFirst, path: "evil\0.log" },
          }),
        { code: "BOUNDARY", message: "invalid relative proof path" },
      ),
    () =>
      rejectedReceipt(
        program,
        "final symlink",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          const path = resolve(fixture.attemptDir, first.artifact.path);
          const target = resolve(fixture.attemptDir, "real-command.log");
          renameSync(path, target);
          symlinkSync(target, path);
        },
        { code: "ARTIFACT", message: "symbolic link in proof path" },
      ),
    () =>
      rejectedReceipt(
        program,
        "intermediate symlink",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          const real = resolve(fixture.attemptDir, "real");
          mkdirSync(real);
          const path = resolve(real, "command.log");
          writeFileSync(path, "fixture command 0\n");
          utimesSync(
            path,
            new Date(first.artifact.createdAtUtc),
            new Date(first.artifact.createdAtUtc),
          );
          symlinkSync(real, resolve(fixture.attemptDir, "linked"));
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              {
                ...first,
                artifact: { ...first.artifact, path: "linked/command.log" },
              },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "ARTIFACT", message: "symbolic link in proof path" },
      ),
    () =>
      rejectedReceipt(
        program,
        "empty proof",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeFileSync(resolve(fixture.attemptDir, first.artifact.path), "");
        },
        { code: "ARTIFACT", message: "artifact is missing or empty" },
      ),
    () =>
      rejectedReceipt(
        program,
        "zero plan hash",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            planSha256: "0".repeat(64),
          }),
        { code: "PLAN", message: "plan SHA does not match descriptor" },
      ),
    () =>
      rejectedReceipt(
        program,
        "evil argv zero",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              { ...first, argv: ["evil-bun", ...first.argv.slice(1)] },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "RECEIPT", message: "mandatory argv sequence is not exact" },
      ),
    () =>
      rejectedReceipt(
        program,
        "post-test owned edit",
        (fixture) =>
          writeFileSync(
            resolve(fixture.root, "owned.txt"),
            "edited after test\n",
          ),
        { code: "RECEIPT", message: "owned files drifted after commit" },
      ),
    () =>
      rejectedReceipt(
        program,
        "failing first duplicated in artifacts",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            artifacts: [fixture.pre.failingFirst],
          }),
        { code: "ARTIFACT", message: "duplicate proof" },
      ),
    () =>
      rejectedReceipt(
        program,
        "Task 74 with legacy attachment",
        () => undefined,
        { code: "RECEIPT", message: "legacy import cannot attach" },
        (fixture) => [...verifyArguments(fixture), "--legacy", "unused.json"],
      ),
    () =>
      rejectedReceipt(
        program,
        "plan id traversal",
        (fixture) =>
          writeRawFixtureReceipts(fixture, { ...fixture.pre, plan: "../evil" }),
        { code: "BOUNDARY", message: "receipt schema rejected input" },
      ),
    () =>
      rejectedReceipt(
        program,
        "producer timestamp",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              {
                ...first,
                artifact: {
                  ...first.artifact,
                  createdAtUtc: fixture.pre.taskStartedAtUtc,
                },
              },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "RECEIPT", message: "producer interval" },
      ),
    () =>
      rejectedReceipt(
        program,
        "final timestamp",
        (fixture) =>
          writeFixtureReceipts(fixture, fixture.pre, {
            ...fixture.final,
            finalizedAtUtc: fixture.pre.taskStartedAtUtc,
          }),
        { code: "RECEIPT", message: "timestamps are out of order" },
      ),
  ];
  for (const run of cases) run();
  return cases.length;
};
