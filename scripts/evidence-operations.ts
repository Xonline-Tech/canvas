import { realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { withDetachedSource } from "../packages/testkit/src/evidence/checkout";
import {
  buildDag,
  validateExecutionState,
} from "../packages/testkit/src/evidence/dag";
import { EvidenceError } from "../packages/testkit/src/evidence/errors";
import { artifactProof } from "../packages/testkit/src/evidence/files";
import {
  type CommandEvidence,
  runFresh,
} from "../packages/testkit/src/evidence/fresh";
import { git } from "../packages/testkit/src/evidence/git";
import {
  containedOutputPath,
  containedPath,
  planDescriptor,
  readContainedBytes,
  readContainedText,
  safeOutputPath,
} from "../packages/testkit/src/evidence/paths";
import { parsePlan } from "../packages/testkit/src/evidence/plan-parser";
import { executionStateSchema } from "../packages/testkit/src/evidence/plan-types";
import {
  cleanupRuntimeLease,
  createRuntimeLease,
} from "../packages/testkit/src/evidence/runtime";

export const cliOption = (
  arguments_: readonly string[],
  name: string,
): string | undefined => {
  const index = arguments_.indexOf(name);
  return index < 0 ? undefined : arguments_[index + 1];
};

export const cliRequired = (
  arguments_: readonly string[],
  name: string,
): string => {
  const value = cliOption(arguments_, name);
  if (value === undefined) {
    throw new EvidenceError("boundary", `missing ${name}`);
  }
  return value;
};

export const values = (
  arguments_: readonly string[],
  name: string,
): readonly string[] =>
  arguments_.flatMap((value, index) => {
    const following = arguments_[index + 1];
    return value === name && following !== undefined ? [following] : [];
  });

export const cliRoot = (
  arguments_: readonly string[],
  programRoot: string,
): string =>
  realpathSync(resolve(cliOption(arguments_, "--root") ?? programRoot));

export const runtimeRoot = (root: string, attemptId: string): string => {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(attemptId)) {
    throw new EvidenceError("boundary", `invalid attempt id: ${attemptId}`);
  }
  return containedOutputPath(
    root,
    `.omo/evidence/runtime/${attemptId}`,
    "runtime path",
  );
};

type FreshSequence = {
  readonly root: string;
  readonly programRoot: string;
  readonly sourceTree: string;
  readonly attemptDir: string;
  readonly attemptId: string;
  readonly commands: readonly (readonly string[])[];
  readonly taskStartedAtUtc: string;
  readonly publishedArtifacts?: readonly string[];
  readonly timeoutMs?: number;
};

export const publishFreshArtifacts = (
  sourceRoot: string,
  destinationRoot: string,
  paths: readonly string[],
): void => {
  for (const path of paths) {
    const proof = artifactProof(sourceRoot, path);
    const destination = containedOutputPath(
      destinationRoot,
      path,
      "fresh artifact destination",
    );
    writeFileSync(
      destination,
      readContainedBytes(sourceRoot, path, "fresh artifact source"),
      { flag: "w" },
    );
    const created = new Date(proof.createdAtUtc);
    utimesSync(destination, created, created);
  }
};

export const runFreshSequence = (options: FreshSequence): CommandEvidence[] =>
  withDetachedSource(
    {
      root: options.root,
      sourceTree: options.sourceTree,
      runtimeRoot: runtimeRoot(options.root, options.attemptId),
      toolRoot: options.programRoot,
    },
    (source) => {
      const commands = options.commands.map((argv, commandIndex) => {
        process.stderr.write(
          `[evidence:fresh] starting command ${commandIndex}: ${JSON.stringify(argv)}\n`,
        );
        const evidence = runFresh({
          executionRoot: source.checkoutRoot,
          toolRoot: options.programRoot,
          attemptDir: options.attemptDir,
          cacheRoot: source.cacheRoot,
          homeRoot: source.homeRoot,
          commandIndex,
          argv,
          taskStartedAtUtc: options.taskStartedAtUtc,
          ...(options.timeoutMs === undefined
            ? {}
            : { timeoutMs: options.timeoutMs }),
        });
        if (
          evidence.exitCode !== 0 ||
          evidence.timedOut ||
          evidence.signal !== null
        ) {
          throw new EvidenceError(
            "freshness",
            `mandatory command ${commandIndex} failed: exit=${evidence.exitCode} timeout=${evidence.timedOut} signal=${evidence.signal ?? "none"}`,
          );
        }
        process.stderr.write(
          `[evidence:fresh] passed command ${commandIndex}\n`,
        );
        return evidence;
      });
      if (options.publishedArtifacts !== undefined) {
        publishFreshArtifacts(
          source.checkoutRoot,
          options.root,
          options.publishedArtifacts,
        );
      }
      return commands;
    },
  );

const task74Commands = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
] as const;

export const runFreshOperation = (
  arguments_: readonly string[],
  programRoot: string,
): void => {
  const root = cliRoot(arguments_, programRoot);
  const attemptId = `fresh-${process.pid}-${Date.now()}`;
  const explicitAttempt = cliOption(arguments_, "--attempt-dir");
  const attemptDir = safeOutputPath(
    explicitAttempt ??
      containedOutputPath(root, `.omo/evidence/${attemptId}`, "attempt path"),
    "attempt path",
  );
  const lease = createRuntimeLease(root, runtimeRoot(root, attemptId));
  try {
    runFreshSequence({
      root,
      programRoot,
      sourceTree: git(root, ["rev-parse", "HEAD^{tree}"]),
      attemptDir,
      attemptId,
      commands: task74Commands,
      taskStartedAtUtc: new Date().toISOString(),
    });
    process.stdout.write("verify:fresh passed\n");
  } finally {
    try {
      cleanupRuntimeLease(lease);
    } finally {
      if (explicitAttempt === undefined) {
        rmSync(attemptDir, { force: true, recursive: true });
      }
    }
  }
};

export const runStateOperation = (
  arguments_: readonly string[],
  programRoot: string,
): void => {
  const root = cliRoot(arguments_, programRoot);
  const statePath = cliRequired(arguments_, "--state");
  containedPath(root, statePath, "execution state path");
  const dag = buildDag(
    parsePlan(planDescriptor(root, "ai-infinite-canvas-platform")),
  );
  validateExecutionState(
    dag,
    executionStateSchema.parse(
      JSON.parse(readContainedText(root, statePath, "execution state")),
    ),
  );
  process.stdout.write("execution state: passed\n");
};
