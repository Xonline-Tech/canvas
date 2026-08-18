import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  bindBrowserEvidenceArtifacts,
  verifyBrowserEvidenceArtifacts,
} from "../../packages/testkit/src/evidence/browser-artifacts";
import { artifactProof } from "../../packages/testkit/src/evidence/files";
import { canonicalJson } from "../../packages/testkit/src/evidence/hash";
import { browserEvidenceSchema } from "../../packages/testkit/src/evidence/receipt-types";
import { publishFreshArtifacts } from "../../scripts/evidence-operations";

const screenshotPath = ".omo/evidence/task4-setup-success.png";
const desktopScreenshotPath = ".omo/evidence/task4-setup-desktop.png";
const reflowScreenshotPath = ".omo/evidence/task4-setup-reflow200.png";
const domPath = ".omo/evidence/task4-setup-dom.json";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const focusOrder = [
  "Name",
  "Email",
  "Password",
  "Confirm password",
  "Setup token",
  "Initialize workspace",
] as const;

const viewportEvidence = (
  name: "desktop" | "mobile" | "reflow200",
  width: number,
  height: number,
  zoomPercent: 100 | 200,
) => ({
  name,
  width,
  height,
  captureWidth: width,
  captureHeight: height,
  zoomPercent,
  appliedZoom: zoomPercent / 100,
  effectiveCssWidth: width / (zoomPercent / 100),
  focusOrder,
  labeledControls: focusOrder,
  errorFocus: "Name",
  errorMessages: ["name", "email", "password", "confirmation", "token"],
  liveRegionCount: 5,
  reducedMotion: true,
  maxScrollWidth: width,
  maxClientWidth: width,
  horizontalOverflow: false,
  overlapCount: 0,
});

const domEvidence = () => ({
  schemaVersion: 1,
  browserVersion: "140.0.7339.16",
  viewports: [
    viewportEvidence("desktop", 1280, 800, 100),
    viewportEvidence("mobile", 375, 812, 100),
    viewportEvidence("reflow200", 640, 800, 200),
  ],
  consoleErrors: [],
  pageErrors: [],
  requestFailures: [],
  responseErrors: [],
  postSetupUnavailable: true,
});

const createBrowserArtifacts = () => {
  const root = mkdtempSync(join(tmpdir(), "canvas-task4-browser-"));
  mkdirSync(resolve(root, ".omo/evidence"), { recursive: true });
  writeFileSync(resolve(root, desktopScreenshotPath), png);
  writeFileSync(resolve(root, reflowScreenshotPath), png);
  writeFileSync(resolve(root, screenshotPath), png);
  writeFileSync(resolve(root, domPath), canonicalJson(domEvidence()));
  const screenshot = artifactProof(root, screenshotPath);
  const desktopScreenshot = artifactProof(root, desktopScreenshotPath);
  const reflowScreenshot = artifactProof(root, reflowScreenshotPath);
  const dom = artifactProof(root, domPath);
  const browser = browserEvidenceSchema.parse({
    image:
      "mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29",
    childDigest:
      "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
    containerId: "a".repeat(64),
    user: "pwuser",
    chromiumRevision: "1187",
    browserVersion: "140.0.7339.16",
    screenshot: { ...screenshot, format: "png", width: 1, height: 1 },
    viewportScreenshots: [
      {
        ...desktopScreenshot,
        name: "desktop",
        format: "png",
        width: 1,
        height: 1,
      },
      {
        ...reflowScreenshot,
        name: "reflow200",
        format: "png",
        width: 1,
        height: 1,
      },
    ],
    dom,
    startedAtUtc: new Date(
      Date.parse(desktopScreenshot.createdAtUtc) - 10,
    ).toISOString(),
    endedAtUtc: new Date(Date.parse(dom.createdAtUtc) + 10).toISOString(),
  });
  return { root, browser };
};

test("Task4 verifies current screenshot and DOM browser artifacts", () => {
  // Given
  const fixture = createBrowserArtifacts();
  try {
    // When / Then
    expect(() =>
      verifyBrowserEvidenceArtifacts(fixture.root, fixture.browser),
    ).not.toThrow();
  } finally {
    rmSync(fixture.root, { force: true, recursive: true });
  }
});

test.each([
  ["screenshot", screenshotPath],
  ["DOM", domPath],
] as const)("Task4 rejects a missing %s artifact", (_name, path) => {
  // Given
  const fixture = createBrowserArtifacts();
  try {
    rmSync(resolve(fixture.root, path));

    // When / Then
    expect(() =>
      verifyBrowserEvidenceArtifacts(fixture.root, fixture.browser),
    ).toThrow("artifact is missing or empty");
  } finally {
    rmSync(fixture.root, { force: true, recursive: true });
  }
});

test.each([
  ["screenshot", screenshotPath, Buffer.concat([png, Buffer.from("drift")])],
  ["DOM", domPath, Buffer.from('{"drift":true}\n')],
] as const)(
  "Task4 rejects a mismatched %s hash or size",
  (_name, path, bytes) => {
    // Given
    const fixture = createBrowserArtifacts();
    try {
      writeFileSync(resolve(fixture.root, path), bytes);

      // When / Then
      expect(() =>
        verifyBrowserEvidenceArtifacts(fixture.root, fixture.browser),
      ).toThrow("artifact checksum, size, or timestamp mismatch");
    } finally {
      rmSync(fixture.root, { force: true, recursive: true });
    }
  },
);

test("Task4 rejects a stale DOM artifact timestamp", () => {
  // Given
  const fixture = createBrowserArtifacts();
  try {
    const future = new Date(
      Date.parse(fixture.browser.dom.createdAtUtc) + 1_000,
    );
    utimesSync(resolve(fixture.root, domPath), future, future);

    // When / Then
    expect(() =>
      verifyBrowserEvidenceArtifacts(fixture.root, fixture.browser),
    ).toThrow("artifact checksum, size, or timestamp mismatch");
  } finally {
    rmSync(fixture.root, { force: true, recursive: true });
  }
});

test("Task4 binds receipt timestamps to published browser artifacts", () => {
  // Given
  const fixture = createBrowserArtifacts();
  try {
    const published = new Date(Date.parse(fixture.browser.endedAtUtc) - 1);
    for (const path of [
      desktopScreenshotPath,
      reflowScreenshotPath,
      screenshotPath,
      domPath,
    ]) {
      utimesSync(resolve(fixture.root, path), published, published);
    }

    // When
    const rebound = bindBrowserEvidenceArtifacts(fixture.root, fixture.browser);

    // Then
    expect(rebound.screenshot.createdAtUtc).toBe(published.toISOString());
    expect(() =>
      verifyBrowserEvidenceArtifacts(fixture.root, rebound),
    ).not.toThrow();
  } finally {
    rmSync(fixture.root, { force: true, recursive: true });
  }
});

test("Task4 rejects incomplete machine-readable DOM evidence", () => {
  // Given
  const fixture = createBrowserArtifacts();
  try {
    writeFileSync(resolve(fixture.root, domPath), '{"schemaVersion":1}\n');
    const created = new Date(fixture.browser.dom.createdAtUtc);
    utimesSync(resolve(fixture.root, domPath), created, created);
    const browser = browserEvidenceSchema.parse({
      ...fixture.browser,
      dom: artifactProof(fixture.root, domPath),
    });

    // When / Then
    expect(() => verifyBrowserEvidenceArtifacts(fixture.root, browser)).toThrow(
      "Task 4 DOM evidence schema is invalid",
    );
  } finally {
    rmSync(fixture.root, { force: true, recursive: true });
  }
});

test("Task4 rejects mismatched screenshot dimensions", () => {
  // Given
  const fixture = createBrowserArtifacts();
  try {
    const browser = browserEvidenceSchema.parse({
      ...fixture.browser,
      screenshot: { ...fixture.browser.screenshot, width: 2 },
    });

    // When / Then
    expect(() => verifyBrowserEvidenceArtifacts(fixture.root, browser)).toThrow(
      "Task 4 screenshot metadata drifted",
    );
  } finally {
    rmSync(fixture.root, { force: true, recursive: true });
  }
});

test("Task4 publishes fresh detached browser artifacts with producer mtimes", () => {
  // Given
  const source = mkdtempSync(join(tmpdir(), "canvas-task4-source-"));
  const destination = mkdtempSync(join(tmpdir(), "canvas-task4-destination-"));
  const path = ".omo/evidence/task4-setup-dom.json";
  const producedAt = new Date("2026-08-23T08:00:00.123Z");
  try {
    mkdirSync(resolve(source, ".omo/evidence"), { recursive: true });
    mkdirSync(resolve(destination, ".omo/evidence"), { recursive: true });
    writeFileSync(resolve(source, path), '{"fresh":true}\n');
    utimesSync(resolve(source, path), producedAt, producedAt);

    // When
    publishFreshArtifacts(source, destination, [path]);

    // Then
    expect(readFileSync(resolve(destination, path), "utf8")).toBe(
      '{"fresh":true}\n',
    );
    expect(artifactProof(destination, path).createdAtUtc).toBe(
      producedAt.toISOString(),
    );
  } finally {
    rmSync(source, { force: true, recursive: true });
    rmSync(destination, { force: true, recursive: true });
  }
});
