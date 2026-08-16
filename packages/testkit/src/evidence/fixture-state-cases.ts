import {
  existsSync,
  mkdirSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { EvidenceError } from "./errors";
import type { FixtureProgram } from "./fixture-receipt-cases";
import { invokeRejected, withFixture } from "./fixture-runner";
import { git } from "./git";

const stateArguments = (root: string): readonly string[] => [
  "state",
  "--root",
  root,
  "--state",
  "state.json",
];

const writeState = (root: string, value: unknown): void => {
  writeFileSync(resolve(root, "state.json"), `${JSON.stringify(value)}\n`);
};

export const runStateMutationCases = (program: FixtureProgram): number => {
  const cases: readonly (() => void)[] = [
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        writeState(context.fixture.root, {
          plan: "ai-infinite-canvas-platform",
          tasks: Array.from({ length: 83 }, () => ({
            id: 1,
            status: "passed",
          })),
          dispatch: [],
        });
        invokeRejected(
          context,
          "all 83 passed duplicate bypass",
          stateArguments(context.fixture.root),
          { code: "DAG", message: "execution state has duplicate tasks" },
        );
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        writeState(context.fixture.root, {
          plan: "ai-infinite-canvas-platform",
          tasks: Array.from({ length: 83 }, (_, index) => ({
            id: index + 1,
            status: index === 0 ? "ready" : "pending",
          })),
          dispatch: [1, 1],
        });
        invokeRejected(
          context,
          "duplicate dispatch",
          stateArguments(context.fixture.root),
          { code: "DAG", message: "duplicate dispatched task 1" },
        );
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        writeState(context.fixture.root, {
          plan: "ai-infinite-canvas-platform",
          tasks: Array.from({ length: 83 }, (_, index) => {
            const id = index + 1;
            const passed =
              id === 7 || id === 74 || (id >= 1 && id <= 6 && id !== 5);
            return { id, status: passed ? "passed" : "pending" };
          }),
          dispatch: [],
        });
        invokeRejected(
          context,
          "phase bypass",
          stateArguments(context.fixture.root),
          { code: "DAG", message: "earlier phase is incomplete" },
        );
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        const timeoutAttempt = resolve(
          context.fixture.sandbox,
          "timeout-attempt",
        );
        mkdirSync(timeoutAttempt);
        const taskStartedAtUtc = new Date(Date.now() - 1_000).toISOString();
        const failingPath = resolve(timeoutAttempt, "failing-first.log");
        writeFileSync(failingPath, "timeout failing first\n");
        utimesSync(failingPath, new Date(), new Date());
        writeFileSync(
          resolve(context.fixture.root, "owned.txt"),
          "timeout tree\n",
        );
        git(context.fixture.root, ["add", "owned.txt"]);
        invokeRejected(
          context,
          "bounded command timeout",
          [
            "pre",
            "--root",
            context.fixture.root,
            "--attempt-dir",
            timeoutAttempt,
            "--attempt-id",
            "timeout-fixture",
            "--task",
            "2",
            "--task-started-at",
            taskStartedAtUtc,
            "--owned",
            "owned.txt",
            "--command-json",
            JSON.stringify([process.execPath, "-e", "await Bun.sleep(1_000)"]),
            "--failing-first",
            "failing-first.log",
            "--timeout-ms",
            "20",
          ],
          { code: "FRESHNESS", message: "timeout=true" },
        );
        const runtimeRoot = resolve(
          context.fixture.root,
          ".omo/evidence/runtime/timeout-fixture",
        );
        if (existsSync(runtimeRoot)) {
          throw new EvidenceError(
            "freshness",
            `timeout runtime root remains: ${runtimeRoot}`,
          );
        }
      }),
    () =>
      withFixture(program.cliPath, program.programRoot, (context) => {
        const outsideState = resolve(
          context.fixture.sandbox,
          "outside-state.json",
        );
        writeFileSync(
          outsideState,
          `${JSON.stringify({
            plan: "ai-infinite-canvas-platform",
            tasks: Array.from({ length: 83 }, (_, index) => ({
              id: index + 1,
              status: "pending",
            })),
            dispatch: [],
          })}\n`,
        );
        symlinkSync(
          outsideState,
          resolve(context.fixture.root, "state-link.json"),
        );
        invokeRejected(
          context,
          "state path symlink escape",
          [
            "state",
            "--root",
            context.fixture.root,
            "--state",
            "state-link.json",
          ],
          {
            code: "BOUNDARY",
            message: "symbolic link in execution state path",
          },
        );
      }),
  ];
  for (const run of cases) run();
  return cases.length;
};
