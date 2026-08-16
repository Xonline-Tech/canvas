import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  SOURCE_COMMIT,
  SOURCE_TREE,
  SOURCE_URL,
} from "../../scripts/third-party/authority";
import { verifyPlanAuthority } from "../../scripts/third-party/plan-contract";
import { createThirdPartyFixture } from "./third-party-fixture";

const consumerTaskIds = [
  7, 8, 9, 13, 14, 15, 16, 17, 18, 19, 25, 26, 27, 29, 30, 31, 32, 37, 38, 40,
  41, 42, 43, 44, 48, 52, 54, 55, 59, 65,
] as const;
const copyrightObservation =
  "No project-level copyright, SPDX, license, or later-version notice was present in selected source blobs; FSF copyright belongs to the copied license text only";

test("plan rejects source authority and manifest drift together", () => {
  // Given
  const fixture = createThirdPartyFixture();
  const manifestPath = resolve(fixture.root, "THIRD_PARTY.yml");
  writeFileSync(
    manifestPath,
    readFileSync(manifestPath, "utf8").replace(
      SOURCE_URL,
      "https://example.invalid/drift.git",
    ),
  );

  // When / Then
  expect(() =>
    verifyPlanAuthority(fixture.root, {
      sourceUrl: "https://example.invalid/drift.git",
      sourceCommit: "0".repeat(40),
      sourceTree: SOURCE_TREE,
      licenseConclusion: "AGPL-3.0-only",
      copyrightObservation,
      consumerTaskIds,
    }),
  ).toThrow("plan machine source contract");
  fixture.cleanup();
});

for (const field of ["license", "copyright"] as const) {
  test(`plan machine contract rejects ${field}-only authority and manifest drift`, () => {
    // Given
    const fixture = createThirdPartyFixture();
    const manifestPath = resolve(fixture.root, "THIRD_PARTY.yml");
    const driftedLicense =
      field === "license" ? "AGPL-3.0-or-later" : "AGPL-3.0-only";
    const driftedCopyright =
      field === "copyright"
        ? "Invented project copyright"
        : copyrightObservation;
    writeFileSync(
      manifestPath,
      readFileSync(manifestPath, "utf8")
        .replaceAll("AGPL-3.0-only", driftedLicense)
        .replace(copyrightObservation, driftedCopyright),
    );
    const driftedAuthority = {
      sourceUrl: SOURCE_URL,
      sourceCommit: SOURCE_COMMIT,
      sourceTree: SOURCE_TREE,
      licenseConclusion: driftedLicense,
      copyrightObservation: driftedCopyright,
      consumerTaskIds,
    };

    // When / Then
    expect(() => verifyPlanAuthority(fixture.root, driftedAuthority)).toThrow(
      "legal contract",
    );
    fixture.cleanup();
  });
}
