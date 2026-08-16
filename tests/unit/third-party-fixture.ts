import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import {
  SOURCE_COMMIT,
  SOURCE_TREE,
  VENDOR_ROOT,
} from "../../scripts/third-party/authority";
import { ThirdPartyError } from "../../scripts/third-party/errors";
import type {
  SourceAdapter,
  SourceObject,
  SourceSnapshot,
} from "../../scripts/third-party/git-source";
import {
  canonicalManifest,
  readManifest,
  type ThirdPartyManifest,
} from "../../scripts/third-party/manifest";
import { verifyVendorTree } from "../../scripts/third-party/vendor";

export const projectRoot = resolve(import.meta.dir, "../..");

export type Fixture = {
  readonly root: string;
  readonly cleanup: () => void;
};

export const createThirdPartyFixture = (): Fixture => {
  const root = mkdtempSync(resolve(tmpdir(), "canvas-third-party-fixture-"));
  mkdirSync(resolve(root, ".omo/plans"), { recursive: true });
  cpSync(
    resolve(projectRoot, ".omo/plans/ai-infinite-canvas-platform.md"),
    resolve(root, ".omo/plans/ai-infinite-canvas-platform.md"),
    { recursive: true },
  );
  cpSync(
    resolve(projectRoot, "THIRD_PARTY.yml"),
    resolve(root, "THIRD_PARTY.yml"),
  );
  cpSync(resolve(projectRoot, VENDOR_ROOT), resolve(root, VENDOR_ROOT), {
    recursive: true,
  });
  return {
    root,
    cleanup: () => rmSync(root, { force: true, recursive: true }),
  };
};

export const sourceSnapshot = (root: string): SourceSnapshot => {
  const manifest = readManifest(root);
  const vendored = verifyVendorTree(root, manifest);
  const objects = new Map<string, SourceObject>();
  for (const entry of manifest.entries) {
    const bytes = vendored.get(entry.source_path);
    if (bytes === undefined)
      throw new ThirdPartyError("fixture source bytes missing");
    objects.set(entry.source_path, {
      path: entry.source_path,
      mode: entry.mode,
      blob: entry.git_blob_sha1,
      bytes,
    });
  }
  return { commit: SOURCE_COMMIT, tree: SOURCE_TREE, objects };
};

export const sourceAdapter = (snapshot: SourceSnapshot): SourceAdapter => ({
  load: async () => snapshot,
});

export const rewriteManifest = (
  root: string,
  rewrite: (text: string) => string,
): void => {
  const path = resolve(root, "THIRD_PARTY.yml");
  writeFileSync(path, rewrite(readFileSync(path, "utf8")));
};

export const writeManifest = (
  root: string,
  manifest: ThirdPartyManifest,
): void => {
  writeFileSync(resolve(root, "THIRD_PARTY.yml"), canonicalManifest(manifest));
};
