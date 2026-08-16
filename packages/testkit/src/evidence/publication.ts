import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { EvidenceError } from "./errors";
import type { CommandEvidence } from "./fresh";
import { canonicalJson } from "./hash";
import { relativeSegments } from "./paths";
import type { PreReceipt } from "./receipt-types";

export type PublicationArtifact = {
  readonly name: string;
  readonly bytes: Buffer;
};

export type PrePublication = {
  readonly attemptDir: string;
  readonly task: number;
  readonly receipt: PreReceipt;
  readonly artifacts: readonly PublicationArtifact[];
};

export const readCommandArtifacts = (
  stagingDir: string,
  commands: readonly CommandEvidence[],
): readonly PublicationArtifact[] =>
  commands.map((command) => {
    relativeSegments(command.artifact.path, "command artifact path");
    return {
      name: command.artifact.path,
      bytes: readFileSync(resolve(stagingDir, command.artifact.path)),
    };
  });

export const publishPreEvidence = (options: PrePublication): string => {
  const receiptName = `task-${options.task}-ai-infinite-canvas-platform.pre.json`;
  const names = [
    ...options.artifacts.map((artifact) => artifact.name),
    receiptName,
  ];
  for (const name of names) {
    relativeSegments(name, "publication path");
    if (existsSync(resolve(options.attemptDir, name))) {
      throw new EvidenceError(
        "artifact",
        `publication path already exists: ${name}`,
      );
    }
  }
  mkdirSync(options.attemptDir, { recursive: true });
  const transactionRoot = mkdtempSync(
    join(options.attemptDir, ".evidence-publish-"),
  );
  const published: string[] = [];
  try {
    const staged = [
      ...options.artifacts,
      { name: receiptName, bytes: Buffer.from(canonicalJson(options.receipt)) },
    ];
    for (const artifact of staged) {
      const stagedPath = resolve(transactionRoot, basename(artifact.name));
      const publishedPath = resolve(options.attemptDir, artifact.name);
      writeFileSync(stagedPath, artifact.bytes, { flag: "wx" });
      linkSync(stagedPath, publishedPath);
      published.push(publishedPath);
    }
    return resolve(options.attemptDir, receiptName);
  } catch (error) {
    for (const path of published) rmSync(path, { force: true });
    throw error;
  } finally {
    rmSync(transactionRoot, { force: true, recursive: true });
  }
};
