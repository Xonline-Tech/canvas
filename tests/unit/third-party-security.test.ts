import { expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { ThirdPartyError } from "../../scripts/third-party/errors";
import { loadPinnedGitSource } from "../../scripts/third-party/git-source";
import { readManifest } from "../../scripts/third-party/manifest";
import { digestFile } from "../../scripts/third-party/vendor";
import { verifyThirdParty } from "../../scripts/third-party/verify";
import {
  createThirdPartyFixture,
  rewriteManifest,
  sourceAdapter,
  sourceSnapshot,
} from "./third-party-fixture";

test("manifest rejects path traversal", () => {
  // Given
  const fixture = createThirdPartyFixture();
  rewriteManifest(fixture.root, (text) =>
    text.replace(
      '"destination": "vendor/reference/infinite-canvas/LICENSE"',
      '"destination": "../LICENSE"',
    ),
  );

  // When / Then
  expect(() => readManifest(fixture.root)).toThrow();
  fixture.cleanup();
});

test("manifest rejects duplicate source and destination entries", () => {
  // Given
  const fixture = createThirdPartyFixture();
  rewriteManifest(fixture.root, (text) =>
    text
      .replace(
        '"source_path": "web/src/components/canvas/canvas-connections.tsx"',
        '"source_path": "LICENSE"',
      )
      .replace(
        '"destination": "vendor/reference/infinite-canvas/web/src/components/canvas/canvas-connections.tsx"',
        '"destination": "vendor/reference/infinite-canvas/LICENSE"',
      ),
  );

  // When / Then
  expect(() => readManifest(fixture.root)).toThrow("duplicate entries");
  fixture.cleanup();
});

test("manifest rejects a declared modification against the unmodified pin", () => {
  // Given
  const fixture = createThirdPartyFixture();
  rewriteManifest(fixture.root, (text) =>
    text.replace('"modification": "unmodified"', '"modification": "modified"'),
  );

  // When / Then
  expect(() => readManifest(fixture.root)).toThrow();
  fixture.cleanup();
});

test("vendor verifier rejects symlinks", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  const target = resolve(
    fixture.root,
    "vendor/reference/infinite-canvas/LICENSE",
  );
  rmSync(target);
  symlinkSync("../../../../THIRD_PARTY.yml", target);

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter(snapshot)),
  ).rejects.toThrow("symbolic link");
  fixture.cleanup();
});

test("vendor verifier rejects Git LFS pointers", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  writeFileSync(
    resolve(fixture.root, "vendor/reference/infinite-canvas/LICENSE"),
    "version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 1\n",
  );

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter(snapshot)),
  ).rejects.toThrow("Git LFS pointer rejected");
  fixture.cleanup();
});

test("Git source scrubs hostile environment and cleans after interruption", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const temporaryParent = mkdtempSync(resolve(tmpdir(), "canvas-git-cleanup-"));
  const hostile = {
    GIT_DIR: process.env.GIT_DIR,
    GIT_WORK_TREE: process.env.GIT_WORK_TREE,
    GIT_OBJECT_DIRECTORY: process.env.GIT_OBJECT_DIRECTORY,
    GIT_ALTERNATE_OBJECT_DIRECTORIES:
      process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES,
    HOME: process.env.HOME,
  };
  process.env.GIT_DIR = "/tmp/hostile.git";
  process.env.GIT_WORK_TREE = "/tmp/hostile-worktree";
  process.env.GIT_OBJECT_DIRECTORY = "/tmp/hostile-objects";
  process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES = "/tmp/sibling-objects";
  process.env.HOME = "/tmp/hostile-home";
  let captured: NodeJS.ProcessEnv | undefined;

  // When
  await expect(
    loadPinnedGitSource(readManifest(fixture.root), {
      temporaryParent,
      runner: (command) => {
        captured = command.environment;
        throw new ThirdPartyError("interrupted");
      },
    }),
  ).rejects.toThrow("interrupted");
  restoreEnvironment(hostile);

  // Then
  expect(captured?.GIT_DIR).toBeUndefined();
  expect(captured?.GIT_WORK_TREE).toBeUndefined();
  expect(captured?.GIT_OBJECT_DIRECTORY).toBeUndefined();
  expect(captured?.GIT_ALTERNATE_OBJECT_DIRECTORIES).toBeUndefined();
  expect(captured?.HOME).not.toBe("/tmp/hostile-home");
  expect(readdirSync(temporaryParent)).toEqual([]);
  rmSync(temporaryParent, { recursive: true });
  fixture.cleanup();
});

test("source timeout leaves vendored bytes unmodified", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const licensePath = "vendor/reference/infinite-canvas/LICENSE";
  const before = digestFile(fixture.root, licensePath);

  // When
  await expect(
    verifyThirdParty(fixture.root, {
      load: async () => {
        throw new ThirdPartyError("source fetch timed out");
      },
    }),
  ).rejects.toThrow("timed out");

  // Then
  expect(digestFile(fixture.root, licensePath)).toBe(before);
  fixture.cleanup();
});

const restoreEnvironment = (
  values: Readonly<Record<string, string | undefined>>,
): void => {
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
};
