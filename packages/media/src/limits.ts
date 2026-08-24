export type MediaLimits = {
  readonly image: {
    readonly maxBytes: number;
    readonly maxDimension: number;
    readonly maxFramePixels: number;
    readonly maxFrames: number;
    readonly maxCumulativePixels: number;
    readonly maxRgbaBytes: number;
    readonly maxRssBytes: number;
  };
  readonly video: {
    readonly maxWidth: number;
    readonly maxHeight: number;
    readonly maxDurationSeconds: number;
    readonly maxFps: number;
    readonly maxTracks: number;
  };
  readonly probe: {
    readonly maxReadBytes: number;
    readonly maxWallMilliseconds: number;
    readonly maxRssBytes: number;
    readonly maxSampledFrames: number;
    readonly maxSampledPixels: number;
    readonly maxConcurrent: number;
  };
};

const makeLimits = (hard: boolean): MediaLimits =>
  Object.freeze({
    image: Object.freeze({
      maxBytes: 50 * 1024 * 1024,
      maxDimension: hard ? 16_384 : 8_192,
      maxFramePixels: (hard ? 128 : 64) * 1_000_000,
      maxFrames: hard ? 1_000 : 300,
      maxCumulativePixels: (hard ? 1_000 : 256) * 1_000_000,
      maxRgbaBytes: (hard ? 4 : 1) * 1024 ** 3,
      maxRssBytes: (hard ? 512 : 256) * 1024 ** 2,
    }),
    video: Object.freeze({
      maxWidth: hard ? 7_680 : 3_840,
      maxHeight: hard ? 4_320 : 2_160,
      maxDurationSeconds: hard ? 6 * 60 * 60 : 2 * 60 * 60,
      maxFps: hard ? 120 : 60,
      maxTracks: hard ? 8 : 4,
    }),
    probe: Object.freeze({
      maxReadBytes: (hard ? 64 : 16) * 1024 * 1024,
      maxWallMilliseconds: (hard ? 10 : 2) * 1_000,
      maxRssBytes: (hard ? 512 : 256) * 1024 ** 2,
      maxSampledFrames: hard ? 32 : 8,
      maxSampledPixels: (hard ? 256 : 64) * 1_000_000,
      maxConcurrent: hard ? 8 : 2,
    }),
  });

export const DEFAULT_MEDIA_LIMITS = makeLimits(false);
export const HARD_MEDIA_LIMITS = makeLimits(true);
