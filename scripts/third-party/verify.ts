import { createHash } from "node:crypto";
import { EXCLUDED_SOURCE_PATHS, SOURCE_COMMIT, SOURCE_TREE } from "./authority";
import { ThirdPartyError } from "./errors";
import type { SourceAdapter, SourceSnapshot } from "./git-source";
import { readManifest, type ThirdPartyManifest } from "./manifest";
import { verifyPlanContract } from "./plan-contract";
import { verifyVendorTree } from "./vendor";

const sha256 = (bytes: Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");

export const verifySnapshot = (
  manifest: ThirdPartyManifest,
  vendored: ReadonlyMap<string, Buffer>,
  snapshot: SourceSnapshot,
): void => {
  if (snapshot.commit !== SOURCE_COMMIT || snapshot.tree !== SOURCE_TREE) {
    throw new ThirdPartyError("source commit or tree drifted");
  }
  if (snapshot.objects.size !== manifest.entries.length) {
    throw new ThirdPartyError("source object count differs from manifest");
  }
  for (const entry of manifest.entries) {
    const source = snapshot.objects.get(entry.source_path);
    const local = vendored.get(entry.source_path);
    if (source === undefined || local === undefined) {
      throw new ThirdPartyError(`missing source object: ${entry.source_path}`);
    }
    if (
      source.path !== entry.source_path ||
      source.mode !== entry.mode ||
      source.blob !== entry.git_blob_sha1 ||
      source.bytes.byteLength !== entry.size ||
      sha256(source.bytes) !== entry.byte_sha256
    ) {
      throw new ThirdPartyError(`source object drifted: ${entry.source_path}`);
    }
    if (!source.bytes.equals(local)) {
      throw new ThirdPartyError(
        `vendored body differs from source: ${entry.source_path}`,
      );
    }
  }
  for (const excluded of EXCLUDED_SOURCE_PATHS) {
    if (snapshot.objects.has(excluded)) {
      throw new ThirdPartyError(
        `excluded source entered snapshot: ${excluded}`,
      );
    }
  }
};

export const verifyThirdParty = async (
  root: string,
  source: SourceAdapter,
): Promise<void> => {
  verifyPlanContract(root);
  const manifest = readManifest(root);
  const vendored = verifyVendorTree(root, manifest);
  const snapshot = await source.load(manifest);
  verifySnapshot(manifest, vendored, snapshot);
};
