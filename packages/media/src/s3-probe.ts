import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import type { SecretValue } from "@canvas/contracts";
import { z } from "zod";
import type { MediaLimits } from "./limits";
import type { ObjectProbe } from "./multipart";
import { ProbeExecutionError, ProbeLimitError } from "./probe";
import { createProbeReceipt } from "./receipts";

export type S3ProbeConfig = {
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: SecretValue;
  readonly secretAccessKey: SecretValue;
  readonly limits: MediaLimits;
  readonly signingKey: SecretValue;
};
const outputSchema = z
  .object({
    objectSha256: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number().int(),
    dimensions: z.object({ width: z.number().int(), height: z.number().int() }),
    readBytes: z.number().int(),
    sampledFrames: z.number().int(),
    sampledPixels: z.number().int(),
    rssBytes: z.number().int(),
  })
  .strict();
let activeS3Probes = 0;

const rssFor = (pid: number): number => {
  const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(
    readFileSync(`/proc/${pid}/status`, "utf8"),
  );
  return Number(match?.[1] ?? 0) * 1024;
};

export const createS3ObjectProbe =
  (config: S3ProbeConfig): ObjectProbe =>
  async (object) => {
    if (activeS3Probes >= config.limits.probe.maxConcurrent)
      throw new ProbeLimitError("S3 probe concurrency exceeded");
    activeS3Probes += 1;
    const started = performance.now();
    const child = spawn(
      process.execPath,
      [new URL("./s3-probe-worker.ts", import.meta.url).pathname],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    child.stdin.end(
      JSON.stringify({
        endpoint: config.endpoint,
        region: config.region,
        bucket: config.bucket,
        key: object.key,
        accessKeyId: config.accessKeyId.reveal(),
        secretAccessKey: config.secretAccessKey.reveal(),
        expectedSha256: object.objectSha256,
        expectedMimeType: object.contentType,
        expectedSizeBytes: object.sizeBytes,
        maxReadBytes: config.limits.probe.maxReadBytes,
      }),
    );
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
          !(
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          )
        )
          child.kill("SIGKILL");
      }
      if (peakRss > config.limits.probe.maxRssBytes) child.kill("SIGKILL");
    }, 10);
    const timeout = setTimeout(
      () => child.kill("SIGKILL"),
      config.limits.probe.maxWallMilliseconds,
    );
    try {
      const exit = await new Promise<{
        readonly code: number | null;
        readonly signal: NodeJS.Signals | null;
      }>((resolve) =>
        child.once("exit", (code, signal) => resolve({ code, signal })),
      );
      const wallMilliseconds = Math.ceil(performance.now() - started);
      if (
        exit.signal === "SIGKILL" ||
        wallMilliseconds > config.limits.probe.maxWallMilliseconds ||
        peakRss > config.limits.probe.maxRssBytes
      )
        throw new ProbeLimitError("S3 probe killed on resource limit");
      if (exit.code !== 0)
        throw new ProbeExecutionError(`S3 probe failed: ${stderr}`);
      const measured = outputSchema.parse(JSON.parse(stdout));
      return createProbeReceipt(
        {
          objectSha256: measured.objectSha256,
          mimeType: measured.mimeType,
          sizeBytes: measured.sizeBytes,
          dimensions: measured.dimensions,
          measured: {
            readBytes: measured.readBytes,
            wallMilliseconds,
            rssBytes: Math.max(peakRss, measured.rssBytes),
            sampledFrames: measured.sampledFrames,
            sampledPixels: measured.sampledPixels,
            frameCount: 1,
            cumulativePixels: measured.sampledPixels,
            rgbaBytes: measured.sampledPixels * 4,
            concurrency: activeS3Probes,
          },
          limits: config.limits,
        },
        config.signingKey,
      );
    } finally {
      clearInterval(monitor);
      clearTimeout(timeout);
      activeS3Probes -= 1;
    }
  };
