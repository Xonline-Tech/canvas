import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  type BrowserEvidence,
  parseBrowserEvidence,
  setupDomEvidenceSchema,
} from "./browser-evidence";
import { EvidenceError } from "./errors";
import { artifactProof } from "./files";
import { readContainedText } from "./paths";
import { domSchemaError } from "./schema-diagnostics";

export const bindBrowserEvidenceArtifacts = (
  root: string,
  evidence: BrowserEvidence,
): BrowserEvidence =>
  parseBrowserEvidence({
    ...evidence,
    screenshot: {
      ...evidence.screenshot,
      ...artifactProof(root, evidence.screenshot.path),
    },
    viewportScreenshots: evidence.viewportScreenshots.map((screenshot) => ({
      ...screenshot,
      ...artifactProof(root, screenshot.path),
    })),
    dom: { ...evidence.dom, ...artifactProof(root, evidence.dom.path) },
  });

export const verifyBrowserEvidenceArtifacts = (
  root: string,
  evidence: BrowserEvidence,
): void => {
  for (const expected of [
    evidence.screenshot,
    ...evidence.viewportScreenshots,
    evidence.dom,
  ]) {
    const actual = artifactProof(root, expected.path);
    if (
      actual.path !== expected.path ||
      actual.sha256 !== expected.sha256 ||
      actual.size !== expected.size ||
      actual.createdAtUtc !== expected.createdAtUtc
    ) {
      throw new EvidenceError(
        "artifact",
        `artifact checksum, size, or timestamp mismatch: ${expected.path}`,
      );
    }
  }
  for (const proof of [evidence.screenshot, ...evidence.viewportScreenshots]) {
    const screenshot = readFileSync(resolve(root, proof.path));
    if (
      screenshot.length < 24 ||
      screenshot.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      screenshot.readUInt32BE(16) !== proof.width ||
      screenshot.readUInt32BE(20) !== proof.height
    ) {
      throw new EvidenceError("artifact", "Task 4 screenshot metadata drifted");
    }
  }
  const text = readContainedText(
    root,
    evidence.dom.path,
    "Task4 DOM evidence artifact",
  );
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (error) {
    throw new EvidenceError("boundary", "Task 4 DOM evidence JSON is invalid", {
      cause: error,
    });
  }
  const parsed = setupDomEvidenceSchema.safeParse(input);
  if (!parsed.success) throw domSchemaError(parsed.error);
};
