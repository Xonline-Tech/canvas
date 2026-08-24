import { describe, expect, test } from "bun:test";
import { SecretValue } from "../../packages/contracts/src/index";
import {
  DEFAULT_MEDIA_LIMITS,
  ProbeLimitError,
  runFixtureProbe,
  verifyProbeReceipt,
} from "../../packages/media/src/index";

const signingKey = SecretValue.from(
  "task8-probe-receipt-signing-key-32-bytes-minimum",
);
const fixture = {
  objectSha256: "a".repeat(64),
  mimeType: "image/png",
  sizeBytes: 67,
  dimensions: { width: 1, height: 1 },
  readBytes: 67,
  sampledFrames: 1,
  sampledPixels: 1,
  frameCount: 1,
  cumulativePixels: 1,
  rgbaBytes: 4,
  allocateBytes: 0,
  delayMilliseconds: 0,
} as const;

describe("bounded media probe", () => {
  test("returns a signed digest-bound receipt from a subprocess", async () => {
    const receipt = await runFixtureProbe({
      fixture,
      limits: DEFAULT_MEDIA_LIMITS,
      signingKey,
    });
    expect(verifyProbeReceipt(receipt, fixture.objectSha256, signingKey)).toBe(
      true,
    );
  });

  test("kills probes that exceed wall time", async () => {
    await expect(
      runFixtureProbe({
        fixture: {
          ...fixture,
          delayMilliseconds:
            DEFAULT_MEDIA_LIMITS.probe.maxWallMilliseconds + 500,
        },
        limits: DEFAULT_MEDIA_LIMITS,
        signingKey,
      }),
    ).rejects.toBeInstanceOf(ProbeLimitError);
    await expect(
      runFixtureProbe({
        fixture,
        limits: {
          ...DEFAULT_MEDIA_LIMITS,
          probe: { ...DEFAULT_MEDIA_LIMITS.probe, maxRssBytes: 1 },
        },
        signingKey,
      }),
    ).rejects.toBeInstanceOf(ProbeLimitError);
  });

  test("rejects sampled pixel and read limits before receipt publication", async () => {
    await expect(
      runFixtureProbe({
        fixture: {
          ...fixture,
          readBytes: DEFAULT_MEDIA_LIMITS.probe.maxReadBytes + 1,
        },
        limits: DEFAULT_MEDIA_LIMITS,
        signingKey,
      }),
    ).rejects.toBeInstanceOf(ProbeLimitError);
    await expect(
      runFixtureProbe({
        fixture: {
          ...fixture,
          sampledPixels: DEFAULT_MEDIA_LIMITS.probe.maxSampledPixels + 1,
        },
        limits: DEFAULT_MEDIA_LIMITS,
        signingKey,
      }),
    ).rejects.toBeInstanceOf(ProbeLimitError);
  });

  test("rejects image decode, video and concurrency hard boundaries", async () => {
    for (const changed of [
      {
        dimensions: {
          width: DEFAULT_MEDIA_LIMITS.image.maxDimension + 1,
          height: 1,
        },
      },
      { frameCount: DEFAULT_MEDIA_LIMITS.image.maxFrames + 1 },
      { cumulativePixels: DEFAULT_MEDIA_LIMITS.image.maxCumulativePixels + 1 },
      { rgbaBytes: DEFAULT_MEDIA_LIMITS.image.maxRgbaBytes + 1 },
    ]) {
      await expect(
        runFixtureProbe({
          fixture: { ...fixture, ...changed },
          limits: DEFAULT_MEDIA_LIMITS,
          signingKey,
        }),
      ).rejects.toBeInstanceOf(ProbeLimitError);
    }
    await expect(
      runFixtureProbe({
        fixture: {
          ...fixture,
          mimeType: "video/mp4",
          dimensions: {
            width: DEFAULT_MEDIA_LIMITS.video.maxWidth + 1,
            height: 1,
          },
          durationSeconds: DEFAULT_MEDIA_LIMITS.video.maxDurationSeconds + 1,
          fps: DEFAULT_MEDIA_LIMITS.video.maxFps + 1,
          tracks: DEFAULT_MEDIA_LIMITS.video.maxTracks + 1,
        },
        limits: DEFAULT_MEDIA_LIMITS,
        signingKey,
      }),
    ).rejects.toBeInstanceOf(ProbeLimitError);
    const slow = { ...fixture, delayMilliseconds: 100 };
    const first = runFixtureProbe({
      fixture: slow,
      limits: DEFAULT_MEDIA_LIMITS,
      signingKey,
    });
    const second = runFixtureProbe({
      fixture: slow,
      limits: DEFAULT_MEDIA_LIMITS,
      signingKey,
    });
    await expect(
      runFixtureProbe({
        fixture: slow,
        limits: DEFAULT_MEDIA_LIMITS,
        signingKey,
      }),
    ).rejects.toBeInstanceOf(ProbeLimitError);
    await Promise.all([first, second]);
  });
});
