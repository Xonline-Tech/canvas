import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { EvidenceError } from "./errors";
import { sha256FileDescriptor } from "./hash";
import { relativeSegments } from "./paths";

export type FileProof = {
  readonly path: string;
  readonly sha256: string;
  readonly size: number;
};

export type ArtifactProof = FileProof & { readonly createdAtUtc: string };

type OpenedProof = {
  readonly proof: FileProof;
  readonly createdAtUtc: string;
};

const openProof = (root: string, path: string): OpenedProof => {
  const rootPath = realpathSync(root);
  const segments = relativeSegments(path, "proof path");
  let current = rootPath;
  for (const [index, segment] of segments.entries()) {
    current = join(current, segment);
    const segmentStat = lstatSync(current);
    if (segmentStat.isSymbolicLink()) {
      throw new EvidenceError(
        "artifact",
        `symbolic link in proof path: ${path}`,
      );
    }
    if (index < segments.length - 1 && !segmentStat.isDirectory()) {
      throw new EvidenceError(
        "artifact",
        `invalid proof path segment: ${path}`,
      );
    }
  }
  if (realpathSync(current) !== current) {
    throw new EvidenceError("artifact", `proof path escapes root: ${path}`);
  }
  const fileDescriptor = openSync(
    current,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const stat = fstatSync(fileDescriptor);
    if (!stat.isFile() || stat.size === 0) {
      throw new EvidenceError(
        "artifact",
        `artifact is missing or empty: ${path}`,
      );
    }
    return {
      proof: {
        path,
        sha256: sha256FileDescriptor(fileDescriptor),
        size: stat.size,
      },
      createdAtUtc: stat.mtime.toISOString(),
    };
  } finally {
    closeSync(fileDescriptor);
  }
};

export const fileProof = (root: string, path: string): FileProof => {
  try {
    return openProof(root, path).proof;
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    throw new EvidenceError(
      "artifact",
      `artifact is missing or empty: ${path}`,
      { cause: error },
    );
  }
};

export const artifactProof = (root: string, path: string): ArtifactProof => {
  try {
    const opened = openProof(root, path);
    return { ...opened.proof, createdAtUtc: opened.createdAtUtc };
  } catch (error) {
    if (error instanceof EvidenceError) throw error;
    throw new EvidenceError(
      "artifact",
      `artifact is missing or empty: ${path}`,
      { cause: error },
    );
  }
};
