import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import type { SecretValue } from "@canvas/contracts";
import { z } from "zod";
import type { MediaLimits } from "./limits";
import { createProbeReceipt, type ProbeReceipt } from "./receipts";

const fixtureSchema = z
  .object({
    objectSha256: z.string().regex(/^[a-f0-9]{64}$/),
    mimeType: z.string().min(1),
    sizeBytes: z.number().int().nonnegative(),
    dimensions: z
      .object({
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      })
      .optional(),
    durationSeconds: z.number().nonnegative().optional(),
    fps: z.number().nonnegative().optional(),
    tracks: z.number().int().nonnegative().optional(),
    readBytes: z.number().int().nonnegative(),
    sampledFrames: z.number().int().nonnegative(),
    sampledPixels: z.number().int().nonnegative(),
    frameCount: z.number().int().nonnegative(),
    cumulativePixels: z.number().int().nonnegative(),
    rgbaBytes: z.number().int().nonnegative(),
    allocateBytes: z.number().int().nonnegative(),
    delayMilliseconds: z.number().int().nonnegative(),
  })
  .strict();
export type ProbeFixture = z.infer<typeof fixtureSchema>;
export type ProbeOptions = {
  readonly fixture: ProbeFixture;
  readonly limits: MediaLimits;
  readonly signingKey: SecretValue;
};

export class ProbeLimitError extends Error {
  readonly name = "ProbeLimitError";
}
export class ProbeExecutionError extends Error {
  readonly name = "ProbeExecutionError";
}

let activeProbes = 0;

const assertFixtureLimits = (
  fixture: ProbeFixture,
  limits: MediaLimits,
): void => {
  if (
    fixture.readBytes > limits.probe.maxReadBytes ||
    fixture.sampledFrames > limits.probe.maxSampledFrames ||
    fixture.sampledPixels > limits.probe.maxSampledPixels
  )
    throw new ProbeLimitError("probe fixture exceeds read or sample budget");
  if (fixture.mimeType.startsWith("image/")) {
    const dimensions = fixture.dimensions;
    if (
      dimensions === undefined ||
      fixture.sizeBytes > limits.image.maxBytes ||
      dimensions.width > limits.image.maxDimension ||
      dimensions.height > limits.image.maxDimension ||
      dimensions.width * dimensions.height > limits.image.maxFramePixels ||
      fixture.frameCount > limits.image.maxFrames ||
      fixture.cumulativePixels > limits.image.maxCumulativePixels ||
      fixture.rgbaBytes > limits.image.maxRgbaBytes
    )
      throw new ProbeLimitError("image exceeds media limits");
  }
  if (fixture.mimeType.startsWith("video/")) {
    const dimensions = fixture.dimensions;
    if (
      dimensions === undefined ||
      dimensions.width > limits.video.maxWidth ||
      dimensions.height > limits.video.maxHeight ||
      (fixture.durationSeconds ?? 0) > limits.video.maxDurationSeconds ||
      (fixture.fps ?? 0) > limits.video.maxFps ||
      (fixture.tracks ?? 0) > limits.video.maxTracks
    )
      throw new ProbeLimitError("video exceeds media limits");
  }
};

const rssFor = (pid: number): number => {
  const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(
    readFileSync(`/proc/${pid}/status`, "utf8"),
  );
  return Number(match?.[1] ?? 0) * 1024;
};

export const runFixtureProbe = async (
  options: ProbeOptions,
): Promise<ProbeReceipt> => {
  const fixture = fixtureSchema.parse(options.fixture);
  assertFixtureLimits(fixture, options.limits);
  if (activeProbes >= options.limits.probe.maxConcurrent)
    throw new ProbeLimitError("probe concurrency exceeded");
  activeProbes += 1;
  const started = performance.now();
  const child = spawn(
    process.execPath,
    [new URL("./probe-worker.ts", import.meta.url).pathname],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  child.stdin.end(JSON.stringify(fixture));
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
  });
  let peakRss = 0;
  const monitor = setInterval(() => {
    if (child.pid === undefined) return;
    try {
      peakRss = Math.max(peakRss, rssFor(child.pid));
    } catch (error) {
      if (
        !(error instanceof Error && "code" in error && error.code === "ENOENT")
      )
        throw error;
    }
    if (peakRss > options.limits.probe.maxRssBytes) child.kill("SIGKILL");
  }, 10);
  const timeout = setTimeout(
    () => child.kill("SIGKILL"),
    options.limits.probe.maxWallMilliseconds,
  );
  try {
    const result = await new Promise<{
      readonly code: number | null;
      readonly signal: NodeJS.Signals | null;
    }>((resolve) =>
      child.once("exit", (code, signal) => resolve({ code, signal })),
    );
    const wallMilliseconds = Math.ceil(performance.now() - started);
    if (
      result.signal === "SIGKILL" ||
      wallMilliseconds > options.limits.probe.maxWallMilliseconds ||
      peakRss > options.limits.probe.maxRssBytes
    )
      throw new ProbeLimitError("probe killed on resource limit");
    if (result.code !== 0)
      throw new ProbeExecutionError(`probe subprocess failed: ${stderr}`);
    const output = fixtureSchema
      .extend({ rssBytes: z.number().int().nonnegative() })
      .parse(JSON.parse(stdout));
    return createProbeReceipt(
      {
        objectSha256: output.objectSha256,
        mimeType: output.mimeType,
        sizeBytes: output.sizeBytes,
        ...(output.dimensions === undefined
          ? {}
          : { dimensions: output.dimensions }),
        ...(output.durationSeconds === undefined
          ? {}
          : { durationSeconds: output.durationSeconds }),
        ...(output.fps === undefined ? {} : { fps: output.fps }),
        ...(output.tracks === undefined ? {} : { tracks: output.tracks }),
        measured: {
          readBytes: output.readBytes,
          wallMilliseconds,
          rssBytes: Math.max(peakRss, output.rssBytes),
          sampledFrames: output.sampledFrames,
          sampledPixels: output.sampledPixels,
          frameCount: output.frameCount,
          cumulativePixels: output.cumulativePixels,
          rgbaBytes: output.rgbaBytes,
          concurrency: activeProbes,
        },
        limits: options.limits,
      },
      options.signingKey,
    );
  } finally {
    clearInterval(monitor);
    clearTimeout(timeout);
    activeProbes -= 1;
  }
};
