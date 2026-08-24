import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SecretValue } from "@canvas/contracts";
import { z } from "zod";
import type { MediaLimits } from "./limits";

const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const limitsSchema = z.object({
  image: z.object({
    maxBytes: z.number().int().positive(),
    maxDimension: z.number().int().positive(),
    maxFramePixels: z.number().int().positive(),
    maxFrames: z.number().int().positive(),
    maxCumulativePixels: z.number().int().positive(),
    maxRgbaBytes: z.number().int().positive(),
    maxRssBytes: z.number().int().positive(),
  }),
  video: z.object({
    maxWidth: z.number().int().positive(),
    maxHeight: z.number().int().positive(),
    maxDurationSeconds: z.number().positive(),
    maxFps: z.number().positive(),
    maxTracks: z.number().int().positive(),
  }),
  probe: z.object({
    maxReadBytes: z.number().int().positive(),
    maxWallMilliseconds: z.number().int().positive(),
    maxRssBytes: z.number().int().positive(),
    maxSampledFrames: z.number().int().positive(),
    maxSampledPixels: z.number().int().positive(),
    maxConcurrent: z.number().int().positive(),
  }),
});

const receiptSchema = z
  .object({
    version: z.literal(1),
    objectSha256: digestSchema,
    mimeType: z.string().min(1).max(128),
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
    measured: z.object({
      readBytes: z.number().int().nonnegative(),
      wallMilliseconds: z.number().int().nonnegative(),
      rssBytes: z.number().int().nonnegative(),
      sampledFrames: z.number().int().nonnegative(),
      sampledPixels: z.number().int().nonnegative(),
      frameCount: z.number().int().nonnegative(),
      cumulativePixels: z.number().int().nonnegative(),
      rgbaBytes: z.number().int().nonnegative(),
      concurrency: z.number().int().positive(),
    }),
    limits: limitsSchema,
    receiptSha256: digestSchema,
    signatureSha256: digestSchema,
  })
  .strict();

export type ProbeReceipt = z.infer<typeof receiptSchema>;
type ReceiptInput = Omit<
  ProbeReceipt,
  "version" | "receiptSha256" | "signatureSha256"
>;

const digestReceipt = (
  input: Omit<ProbeReceipt, "receiptSha256" | "signatureSha256">,
): string => createHash("sha256").update(JSON.stringify(input)).digest("hex");

export const createProbeReceipt = (
  input: ReceiptInput,
  signingKey: SecretValue,
): ProbeReceipt => {
  const unsigned = { version: 1 as const, ...input };
  const receiptSha256 = digestReceipt(unsigned);
  return receiptSchema.parse({
    ...unsigned,
    receiptSha256,
    signatureSha256: createHmac("sha256", signingKey.reveal())
      .update(receiptSha256)
      .digest("hex"),
  });
};

export const verifyProbeReceipt = (
  receipt: ProbeReceipt,
  objectSha256: string,
  signingKey: SecretValue,
): boolean => {
  const parsed = receiptSchema.safeParse(receipt);
  if (!parsed.success || parsed.data.objectSha256 !== objectSha256)
    return false;
  const { receiptSha256, signatureSha256, ...unsigned } = parsed.data;
  const measured = parsed.data.measured;
  const limits = parsed.data.limits.probe;
  return (
    receiptSha256 === digestReceipt(unsigned) &&
    timingSafeEqual(
      Buffer.from(signatureSha256, "hex"),
      Buffer.from(
        createHmac("sha256", signingKey.reveal())
          .update(receiptSha256)
          .digest("hex"),
        "hex",
      ),
    ) &&
    measured.readBytes <= limits.maxReadBytes &&
    measured.wallMilliseconds <= limits.maxWallMilliseconds &&
    measured.rssBytes <= limits.maxRssBytes &&
    measured.sampledFrames <= limits.maxSampledFrames &&
    measured.sampledPixels <= limits.maxSampledPixels &&
    measured.frameCount <= parsed.data.limits.image.maxFrames &&
    measured.cumulativePixels <= parsed.data.limits.image.maxCumulativePixels &&
    measured.rgbaBytes <= parsed.data.limits.image.maxRgbaBytes &&
    measured.concurrency <= limits.maxConcurrent
  );
};

export const receiptLimits = (receipt: ProbeReceipt): MediaLimits =>
  receipt.limits;
