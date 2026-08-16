import { readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileProof } from "./files";
import { type LegacyTaskOne, legacyTaskOneSchema } from "./receipt-types";

const collectFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? collectFiles(path) : [path];
  });

export const frozenInputPaths = (root: string): readonly string[] =>
  collectFiles(resolve(root, "toolchain-resolution-inputs"))
    .filter((path) => statSync(path).isFile())
    .map((path) => relative(root, path))
    .sort();

export const buildLegacyTaskOne = (root: string): LegacyTaskOne =>
  legacyTaskOneSchema.parse({
    schemaVersion: 1,
    phase: "bootstrap-legacy",
    exceptionTask: 1,
    reusable: false,
    plan: "ai-infinite-canvas-platform",
    planSha256: fileProof(root, ".omo/plans/ai-infinite-canvas-platform.md")
      .sha256,
    historicalStatus: ["BLOCKED", "PASSED_PENDING_COMMIT"],
    log: fileProof(
      root,
      ".omo/evidence/task-1-ai-infinite-canvas-platform.log",
    ),
    manifest: fileProof(
      root,
      ".omo/evidence/task-1-ai-infinite-canvas-platform.manifest.json",
    ),
    finalCommitId: "ccdd8d80711e09d7853fcd9805171317c56fe7e8",
    finalTree: "d30360add47c828c9567829427eba6755b11fbd8",
    bun: {
      archiveSha256:
        "b7bf4b53a57c8dc3d1589222ce0a2af90210f720d2a8a79512a3e601b793590a",
      binarySha256:
        "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
    },
    frozenInputs: frozenInputPaths(root).map((path) => fileProof(root, path)),
  });
