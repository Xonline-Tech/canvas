import { EvidenceError } from "./errors";
import {
  type EvidenceFixture,
  writeFixtureReceipts,
  writeRawFixtureReceipts,
} from "./fixture-model";
import {
  invokeRejected,
  type Rejection,
  verifyArguments,
  withFixture,
} from "./fixture-runner";
import type { PreReceipt } from "./receipt-types";

export type FixtureProgram = {
  readonly cliPath: string;
  readonly programRoot: string;
};

export const commandAt = (pre: PreReceipt, index: number) => {
  const command = pre.commands[index];
  if (command === undefined) {
    throw new EvidenceError("receipt", `fixture command missing: ${index}`);
  }
  return command;
};

export const rejectedReceipt = (
  program: FixtureProgram,
  label: string,
  mutate: (fixture: EvidenceFixture) => void,
  expected: Rejection,
  argumentsFor: (
    fixture: EvidenceFixture,
  ) => readonly string[] = verifyArguments,
): void =>
  withFixture(program.cliPath, program.programRoot, (context) => {
    mutate(context.fixture);
    invokeRejected(context, label, argumentsFor(context.fixture), expected);
  });

export const runLegacyReceiptMutationCases = (
  program: FixtureProgram,
): number => {
  const cases: readonly (() => void)[] = [
    () =>
      rejectedReceipt(
        program,
        "missing pre phase",
        () => undefined,
        { code: "ARTIFACT", message: "artifact is missing or empty" },
        (fixture) => [
          "verify",
          "--root",
          fixture.root,
          "--pre",
          `${fixture.prePath}.missing`,
          "--final",
          fixture.finalPath,
        ],
      ),
    () =>
      rejectedReceipt(
        program,
        "missing final phase",
        () => undefined,
        { code: "ARTIFACT", message: "artifact is missing or empty" },
        (fixture) => [
          "verify",
          "--root",
          fixture.root,
          "--pre",
          fixture.prePath,
          "--final",
          `${fixture.finalPath}.missing`,
        ],
      ),
    () =>
      rejectedReceipt(
        program,
        "tree mismatch",
        (fixture) =>
          writeFixtureReceipts(fixture, fixture.pre, {
            ...fixture.final,
            sourceTree: "0".repeat(40),
          }),
        {
          code: "RECEIPT",
          message: "pre/final plan, task, or sourceTree mismatch",
        },
      ),
    () =>
      rejectedReceipt(
        program,
        "cache hit",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeRawFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              { ...first, cache: { ...first.cache, localHits: ["hit"] } },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "BOUNDARY", message: "receipt schema rejected input" },
      ),
    () =>
      rejectedReceipt(
        program,
        "stale timestamp",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            taskStartedAtUtc: new Date(Date.now() + 60_000).toISOString(),
          }),
        { code: "RECEIPT", message: "producer interval" },
      ),
    () =>
      rejectedReceipt(
        program,
        "wrong plan and task",
        (fixture) =>
          writeRawFixtureReceipts(fixture, {
            ...fixture.pre,
            plan: "wrong-plan",
            task: 99,
          }),
        { code: "BOUNDARY", message: "receipt schema rejected input" },
      ),
    () =>
      rejectedReceipt(
        program,
        "altered argv",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              { ...first, argv: ["false"] },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "RECEIPT", message: "mandatory argv sequence is not exact" },
      ),
    () =>
      rejectedReceipt(
        program,
        "altered tool version",
        (fixture) =>
          writeRawFixtureReceipts(fixture, {
            ...fixture.pre,
            tools: { ...fixture.pre.tools, bun: "9.9.9" },
          }),
        { code: "BOUNDARY", message: "receipt schema rejected input" },
      ),
    () =>
      rejectedReceipt(
        program,
        "altered exit",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              { ...first, exitCode: 1 },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "RECEIPT", message: "mandatory command did not pass" },
      ),
    () =>
      rejectedReceipt(
        program,
        "checksum",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              {
                ...first,
                artifact: { ...first.artifact, sha256: "0".repeat(64) },
              },
              ...fixture.pre.commands.slice(1),
            ],
          });
        },
        { code: "ARTIFACT", message: "checksum or size mismatch" },
      ),
    () =>
      rejectedReceipt(
        program,
        "dirty mismatch",
        (fixture) =>
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            dirtyExclusions: [{ path: "unrecorded.txt", status: "??" }],
          }),
        { code: "RECEIPT", message: "non-owned working state drifted" },
      ),
    () =>
      rejectedReceipt(
        program,
        "reused command artifact",
        (fixture) => {
          const first = commandAt(fixture.pre, 0);
          const second = commandAt(fixture.pre, 1);
          writeFixtureReceipts(fixture, {
            ...fixture.pre,
            commands: [
              first,
              {
                ...second,
                artifact: {
                  ...first.artifact,
                  createdAtUtc: second.artifact.createdAtUtc,
                },
              },
              ...fixture.pre.commands.slice(2),
            ],
          });
        },
        { code: "ARTIFACT", message: "duplicate proof" },
      ),
  ];
  for (const run of cases) run();
  return cases.length;
};
