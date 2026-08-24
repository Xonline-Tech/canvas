import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { z } from "zod";
import { EvidenceError } from "./errors";
import { artifactProof, fileProof } from "./files";
import { git, runCommand } from "./git";
import { canonicalJson } from "./hash";
import { frozenInputPaths } from "./legacy";
import { planDescriptor, readContainedText } from "./paths";
import {
  type FinalReceipt,
  failingFirstCommandSchema,
  finalReceiptSchema,
  type PreReceipt,
  preReceiptSchema,
} from "./receipt-types";
import { assertPreparedSource, type SourceCapture } from "./source";

export type PreReceiptOptions = {
  readonly root: string;
  readonly toolRoot: string;
  readonly attemptDir: string;
  readonly attemptId: string;
  readonly task: number;
  readonly taskStartedAtUtc: string;
  readonly source: SourceCapture;
  readonly commands: PreReceipt["commands"];
  readonly failingFirstPath: string;
  readonly artifactPaths: readonly string[];
  readonly databaseEvidence?: PreReceipt["databaseEvidence"];
  readonly browserEvidence?: PreReceipt["browserEvidence"];
  readonly composeEvidence?: PreReceipt["composeEvidence"];
};

const version = (
  root: string,
  command: string,
  arguments_: readonly string[],
): string => {
  try {
    const result = runCommand(root, command, arguments_);
    return !result.timedOut && result.signal === null && result.exitCode === 0
      ? result.stdout.trim()
      : "unavailable";
  } catch (error) {
    if (error instanceof EvidenceError) return "unavailable";
    throw error;
  }
};

export const createPreReceipt = (options: PreReceiptOptions): string => {
  const receipt = buildPreReceipt(options);
  mkdirSync(options.attemptDir, { recursive: true });
  const path = resolve(
    options.attemptDir,
    `task-${options.task}-ai-infinite-canvas-platform.pre.json`,
  );
  writeFileSync(path, canonicalJson(receipt), { flag: "wx" });
  return path;
};

export const buildPreReceipt = (options: PreReceiptOptions): PreReceipt => {
  planDescriptor(options.root, "ai-infinite-canvas-platform");
  assertPreparedSource(options.root, options.source);
  if (
    options.commands.some(
      (command) =>
        command.exitCode !== 0 || command.timedOut || command.signal !== null,
    )
  ) {
    throw new EvidenceError("receipt", "mandatory command failed");
  }
  const createdAtUtc = new Date().toISOString();
  const failingFirst = artifactProof(
    options.attemptDir,
    options.failingFirstPath,
  );
  const failingFirstCommand =
    options.task === 55 ||
    options.task === 5 ||
    options.task === 3 ||
    options.task === 4 ||
    options.task === 6 ||
    options.task === 7 ||
    options.task === 8 ||
    options.task === 10 ||
    options.task === 78
      ? failingFirstCommandSchema.parse(
          JSON.parse(
            readContainedText(
              options.attemptDir,
              options.failingFirstPath,
              "failing-first command artifact",
            ),
          ),
        )
      : undefined;
  const bunBinary = fileProof(
    options.toolRoot,
    ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
  );
  return preReceiptSchema.parse({
    schemaVersion: 1,
    phase: "pre",
    plan: "ai-infinite-canvas-platform",
    planSha256: fileProof(
      options.root,
      ".omo/plans/ai-infinite-canvas-platform.md",
    ).sha256,
    task: options.task,
    attemptId: options.attemptId,
    taskStartedAtUtc: options.taskStartedAtUtc,
    sourceTree: options.source.sourceTree,
    ...(options.source.sourceBase === undefined
      ? {}
      : { sourceBase: options.source.sourceBase }),
    ownedFiles: options.source.ownedFiles,
    dirtyExclusions: options.source.dirtyExclusions,
    commands: options.commands,
    tools: {
      bun: version(
        options.toolRoot,
        resolve(
          options.toolRoot,
          ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
        ),
        ["--version"],
      ),
      bunBinarySha256: bunBinary.sha256,
      node: version(options.root, "node", ["--version"]),
      turbo: version(
        options.toolRoot,
        resolve(options.toolRoot, "node_modules/.bin/turbo"),
        ["--version"],
      ),
      typescript: version(
        options.toolRoot,
        resolve(options.toolRoot, "node_modules/.bin/tsc"),
        ["--version"],
      ),
      git: version(options.root, "git", ["--version"]),
      containerRuntime: version(options.root, "docker", ["--version"]),
    },
    compose: {
      project: `canvas-task-${options.task}-${options.attemptId}`,
      ports: [],
      volumes: [],
    },
    frozenInputs: frozenInputPaths(options.root).map((path) =>
      fileProof(options.root, path),
    ),
    artifacts: options.artifactPaths.map((path) =>
      artifactProof(options.attemptDir, path),
    ),
    failingFirst,
    ...(failingFirstCommand === undefined ? {} : { failingFirstCommand }),
    ...(options.databaseEvidence === undefined
      ? {}
      : { databaseEvidence: options.databaseEvidence }),
    ...(options.browserEvidence === undefined
      ? {}
      : { browserEvidence: options.browserEvidence }),
    ...(options.composeEvidence === undefined
      ? {}
      : { composeEvidence: options.composeEvidence }),
    createdAtUtc,
  });
};

export const finalizeReceipt = (
  root: string,
  prePath: string,
  commitId: string,
): string => {
  const pre = preReceiptSchema.parse(JSON.parse(readFileSync(prePath, "utf8")));
  const commitTree = git(root, ["show", "-s", "--format=%T", commitId]);
  if (commitTree !== pre.sourceTree) {
    throw new EvidenceError(
      "receipt",
      "commit tree does not equal tested sourceTree",
    );
  }
  const final: FinalReceipt = finalReceiptSchema.parse({
    schemaVersion: 1,
    phase: "final",
    plan: pre.plan,
    task: pre.task,
    preReceipt: fileProof(dirname(prePath), basename(prePath)),
    sourceTree: pre.sourceTree,
    commitId,
    finalizedAtUtc: new Date().toISOString(),
  });
  const finalPath = resolve(
    dirname(prePath),
    `task-${pre.task}-ai-infinite-canvas-platform.json`,
  );
  writeFileSync(finalPath, canonicalJson(final), {
    flag: "wx",
  });
  return finalPath;
};

export const parseCommandJson = (value: string): readonly string[] =>
  z.array(z.string()).min(1).parse(JSON.parse(value));
