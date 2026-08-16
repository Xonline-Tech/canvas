import { expect, test } from "bun:test";
import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EXCLUDED_SOURCE_PATHS,
  SOURCE_TREE,
} from "../../scripts/third-party/authority";
import { ThirdPartyError } from "../../scripts/third-party/errors";
import type { SourceSnapshot } from "../../scripts/third-party/git-source";
import { readManifest } from "../../scripts/third-party/manifest";
import { verifyThirdParty } from "../../scripts/third-party/verify";
import {
  createThirdPartyFixture,
  sourceAdapter,
  sourceSnapshot,
} from "./third-party-fixture";

test("verifier accepts the exact manifest, source, and vendor bytes", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const source = sourceAdapter(sourceSnapshot(fixture.root));

  // When / Then
  await expect(verifyThirdParty(fixture.root, source)).resolves.toBeUndefined();
  fixture.cleanup();
});

for (const mutation of ["commit", "tree"] as const) {
  test(`verifier rejects changed source ${mutation}`, async () => {
    // Given
    const fixture = createThirdPartyFixture();
    const snapshot = sourceSnapshot(fixture.root);
    const changed: SourceSnapshot = {
      ...snapshot,
      [mutation]: mutation === "tree" ? "0".repeat(40) : "1".repeat(40),
    };

    // When / Then
    await expect(
      verifyThirdParty(fixture.root, sourceAdapter(changed)),
    ).rejects.toThrow("source commit or tree drifted");
    fixture.cleanup();
  });
}

test("verifier rejects changed source blob identity", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  const objects = new Map(snapshot.objects);
  const license = objects.get("LICENSE");
  if (license === undefined)
    throw new ThirdPartyError("fixture license missing");
  objects.set("LICENSE", { ...license, blob: "0".repeat(40) });

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter({ ...snapshot, objects })),
  ).rejects.toThrow("source object drifted: LICENSE");
  fixture.cleanup();
});

test("verifier rejects changed source body without a modification declaration", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  const objects = new Map(snapshot.objects);
  const license = objects.get("LICENSE");
  if (license === undefined)
    throw new ThirdPartyError("fixture license missing");
  objects.set("LICENSE", { ...license, bytes: Buffer.from("changed") });

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter({ ...snapshot, objects })),
  ).rejects.toThrow("source object drifted: LICENSE");
  fixture.cleanup();
});

test("verifier rejects a missing full AGPL license", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  rmSync(resolve(fixture.root, "vendor/reference/infinite-canvas/LICENSE"));

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter(snapshot)),
  ).rejects.toThrow();
  fixture.cleanup();
});

test("verifier rejects an unexpected vendored file", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  writeFileSync(
    resolve(fixture.root, "vendor/reference/infinite-canvas/unlisted.ts"),
    "export {};\n",
  );

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter(snapshot)),
  ).rejects.toThrow("vendored file set differs");
  fixture.cleanup();
});

test("vendor set contains exactly eleven files and excludes zero-consumer files", () => {
  // Given
  const fixture = createThirdPartyFixture();

  // When
  const manifest = readManifest(fixture.root);

  // Then
  expect(manifest.entries).toHaveLength(11);
  expect(manifest.source.root_tree).toBe(SOURCE_TREE);
  for (const excluded of EXCLUDED_SOURCE_PATHS) {
    expect(
      manifest.entries.some((entry) => entry.source_path === excluded),
    ).toBe(false);
  }
  fixture.cleanup();
});
