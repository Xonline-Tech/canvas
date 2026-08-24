import { describe, expect, test } from "bun:test";
import { SecretValue } from "../../packages/contracts/src/index";
import {
  buildProjectObjectKey,
  createProbeReceipt,
  DEFAULT_MEDIA_LIMITS,
  HARD_MEDIA_LIMITS,
  verifyProbeReceipt,
} from "../../packages/media/src/index";

describe("media storage contracts", () => {
  const signingKey = SecretValue.from(
    "task8-media-unit-signing-key-at-least-32-bytes",
  );
  test("builds a project-scoped key and rejects traversal", () => {
    expect(
      buildProjectObjectKey({
        organizationId: "org-1",
        projectId: "project-1",
        objectId: "object-1",
      }),
    ).toBe("org-1/project-1/object-1");
    expect(() =>
      buildProjectObjectKey({
        organizationId: "org-1",
        projectId: "../project-1",
        objectId: "object-1",
      }),
    ).toThrow();
  });

  test("freezes the required media and probe limits", () => {
    expect(DEFAULT_MEDIA_LIMITS.image.maxBytes).toBe(50 * 1024 * 1024);
    expect(HARD_MEDIA_LIMITS.image.maxDimension).toBe(16_384);
    expect(DEFAULT_MEDIA_LIMITS.probe.maxConcurrent).toBe(2);
    expect(HARD_MEDIA_LIMITS.probe.maxConcurrent).toBe(8);
  });

  test("binds a receipt to the exact object digest", () => {
    const receipt = createProbeReceipt(
      {
        objectSha256: "a".repeat(64),
        mimeType: "image/png",
        sizeBytes: 4,
        dimensions: { width: 1, height: 1 },
        measured: {
          readBytes: 4,
          wallMilliseconds: 1,
          rssBytes: 1,
          sampledFrames: 0,
          sampledPixels: 1,
          frameCount: 1,
          cumulativePixels: 1,
          rgbaBytes: 4,
          concurrency: 1,
        },
        limits: DEFAULT_MEDIA_LIMITS,
      },
      signingKey,
    );
    expect(verifyProbeReceipt(receipt, "a".repeat(64), signingKey)).toBe(true);
    expect(verifyProbeReceipt(receipt, "b".repeat(64), signingKey)).toBe(false);
    const overLimit = createProbeReceipt(
      {
        ...receipt,
        measured: {
          ...receipt.measured,
          readBytes: DEFAULT_MEDIA_LIMITS.probe.maxReadBytes + 1,
        },
      },
      signingKey,
    );
    expect(verifyProbeReceipt(overLimit, "a".repeat(64), signingKey)).toBe(
      false,
    );
  });
});
