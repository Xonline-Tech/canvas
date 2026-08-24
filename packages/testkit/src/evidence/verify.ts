import { readFileSync } from "node:fs";
import { basename, dirname, isAbsolute } from "node:path";
import { z } from "zod";
import { verifyBrowserEvidenceArtifacts } from "./browser-artifacts";
import { EvidenceError } from "./errors";
import { type FileProof, fileProof } from "./files";
import { git } from "./git";
import { canonicalJson } from "./hash";
import { buildLegacyTaskOne } from "./legacy";
import { planDescriptor } from "./paths";
import { resolvePlanRevision } from "./plan-revision";
import { taskReceiptProofs } from "./receipt-proofs";
import {
  type FinalReceipt,
  finalReceiptSchema,
  legacyTaskOneSchema,
  type PreReceipt,
  preReceiptSchema,
} from "./receipt-types";
import { receiptSchemaError } from "./schema-diagnostics";
import { assertCommittedSource } from "./source";
import { verifyTaskReceipt } from "./task-receipt";

export { verifyBrowserEvidenceArtifacts } from "./browser-artifacts";

export type VerifyOptions = {
  readonly root: string;
  readonly prePath: string;
  readonly finalPath: string;
};

const sameProof = (expected: FileProof, actual: FileProof): boolean =>
  expected.path === actual.path &&
  expected.sha256 === actual.sha256 &&
  expected.size === actual.size;

const verifyProof = (root: string, proof: FileProof): void => {
  if (!sameProof(proof, fileProof(root, proof.path))) {
    throw new EvidenceError(
      "artifact",
      `artifact checksum or size mismatch: ${proof.path}`,
    );
  }
};

const milliseconds = (value: string): number => Date.parse(value);

const verifyTimestamps = (
  pre: PreReceipt,
  final: FinalReceipt,
  commitAtUtc: string,
): void => {
  const taskStart = milliseconds(pre.taskStartedAtUtc);
  const preCreated = milliseconds(pre.createdAtUtc);
  let previousEnd = taskStart;
  for (const command of pre.commands) {
    const start = milliseconds(command.startedAtUtc);
    const artifact = milliseconds(command.artifact.createdAtUtc);
    const end = milliseconds(command.endedAtUtc);
    if (
      start < previousEnd ||
      artifact < start ||
      artifact > end ||
      end < start ||
      end > preCreated
    ) {
      throw new EvidenceError(
        "receipt",
        "command or artifact timestamp is outside its producer interval",
      );
    }
    previousEnd = end;
  }
  for (const artifact of [pre.failingFirst, ...pre.artifacts]) {
    const created = milliseconds(artifact.createdAtUtc);
    if (created < taskStart || created > preCreated) {
      throw new EvidenceError(
        "receipt",
        `evidence artifact timestamp is outside task interval: ${artifact.path}`,
      );
    }
  }
  const commit = milliseconds(commitAtUtc);
  const finalized = milliseconds(final.finalizedAtUtc);
  if (
    Math.floor(preCreated / 1_000) > Math.floor(commit / 1_000) ||
    commit > finalized
  ) {
    throw new EvidenceError(
      "receipt",
      "pre, commit, and final timestamps are out of order",
    );
  }
};

const verifyUniqueProofs = (
  root: string,
  attemptDir: string,
  pre: PreReceipt,
): void => {
  const hashes = new Set<string>();
  const register = (proofRoot: string, proof: FileProof): void => {
    verifyProof(proofRoot, proof);
    if (hashes.has(proof.sha256)) {
      throw new EvidenceError("artifact", `duplicate proof: ${proof.path}`);
    }
    hashes.add(proof.sha256);
  };
  for (const command of pre.commands) register(attemptDir, command.artifact);
  register(attemptDir, pre.failingFirst);
  for (const entry of taskReceiptProofs(pre)) {
    register(entry.root === "attempt" ? attemptDir : root, entry.proof);
  }
  for (const artifact of pre.artifacts) register(attemptDir, artifact);
  for (const input of pre.frozenInputs) register(root, input);
};

const verifyCaches = (pre: PreReceipt): void => {
  const roots = new Set<string>();
  for (const command of pre.commands) {
    for (const cache of [
      command.cache.bun,
      command.cache.turbo,
      command.cache.browser,
      command.cache.test,
    ]) {
      if (!isAbsolute(cache)) {
        throw new EvidenceError("freshness", "cache root is not absolute");
      }
      if (roots.has(cache)) {
        throw new EvidenceError("freshness", "reused task cache root");
      }
      roots.add(cache);
    }
  }
};

export const verifyReceiptData = (
  root: string,
  attemptDir: string,
  pre: PreReceipt,
  final: FinalReceipt,
): void => {
  if (
    pre.plan !== final.plan ||
    pre.task !== final.task ||
    pre.sourceTree !== final.sourceTree
  ) {
    throw new EvidenceError(
      "receipt",
      "pre/final plan, task, or sourceTree mismatch",
    );
  }
  const commitTree = git(root, ["show", "-s", "--format=%T", final.commitId]);
  if (commitTree !== pre.sourceTree) {
    throw new EvidenceError("receipt", "sourceTree/commit mismatch");
  }
  if (
    pre.sourceBase !== undefined &&
    git(root, ["rev-parse", `${final.commitId}^`]) !== pre.sourceBase
  ) {
    throw new EvidenceError(
      "receipt",
      "amended commit parent differs from sourceBase",
    );
  }
  if (
    (pre.task === 7 || pre.task === 10 || pre.task === 78) &&
    pre.sourceBase === undefined
  ) {
    throw new EvidenceError(
      "receipt",
      `Task ${pre.task} sourceBase is required`,
    );
  }
  if (pre.sourceBase !== undefined) {
    const committed = git(root, [
      "diff",
      "--name-only",
      "--diff-filter=ACDMRTUXB",
      pre.sourceBase,
      final.commitId,
    ])
      .split("\n")
      .filter((path) => path.length > 0)
      .sort();
    if (
      canonicalJson(committed) !== canonicalJson([...pre.ownedFiles].sort())
    ) {
      throw new EvidenceError(
        "receipt",
        "owned files differ from amended parent diff",
      );
    }
  }
  planDescriptor(root, pre.plan);
  resolvePlanRevision(root, pre.plan, pre.planSha256);
  const commitAtUtc = git(root, ["show", "-s", "--format=%cI", final.commitId]);
  verifyTimestamps(pre, final, commitAtUtc);
  verifyTaskReceipt(attemptDir, pre);
  if (pre.task === 4 && pre.browserEvidence !== undefined) {
    verifyBrowserEvidenceArtifacts(root, pre.browserEvidence);
  }
  verifyUniqueProofs(root, attemptDir, pre);
  verifyCaches(pre);
  assertCommittedSource(root, {
    sourceTree: pre.sourceTree,
    ...(pre.sourceBase === undefined ? {} : { sourceBase: pre.sourceBase }),
    ownedFiles: pre.ownedFiles,
    dirtyExclusions: pre.dirtyExclusions,
  });
};

const parseJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new EvidenceError("boundary", `invalid JSON file: ${path}`, {
      cause: error,
    });
  }
};

export const verifyReceipts = (options: VerifyOptions): void => {
  fileProof(dirname(options.prePath), basename(options.prePath));
  fileProof(dirname(options.finalPath), basename(options.finalPath));
  try {
    const pre = preReceiptSchema.parse(parseJson(options.prePath));
    const final = finalReceiptSchema.parse(parseJson(options.finalPath));
    const attemptDir = dirname(options.prePath);
    verifyProof(attemptDir, final.preReceipt);
    if (final.preReceipt.path !== basename(options.prePath)) {
      throw new EvidenceError(
        "receipt",
        "final receipt points to wrong pre phase",
      );
    }
    verifyReceiptData(options.root, attemptDir, pre, final);
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    if (error instanceof z.ZodError) {
      throw receiptSchemaError(error);
    }
    throw error;
  }
};

export const verifyLegacyTaskOne = (root: string, path: string): void => {
  fileProof(dirname(path), basename(path));
  const actual = legacyTaskOneSchema.parse(parseJson(path));
  resolvePlanRevision(root, actual.plan, actual.planSha256);
  const expected = buildLegacyTaskOne(root);
  if (actual.exceptionTask !== 1 || actual.reusable) {
    throw new EvidenceError(
      "receipt",
      "legacy import is not standalone Task 1",
    );
  }
  if (canonicalJson(actual) !== canonicalJson(expected)) {
    throw new EvidenceError("receipt", "Task 1 legacy bootstrap import drift");
  }
};
