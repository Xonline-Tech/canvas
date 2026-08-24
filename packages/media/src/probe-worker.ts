import { z } from "zod";

const inputSchema = z
  .object({
    objectSha256: z.string().regex(/^[a-f0-9]{64}$/),
    mimeType: z.string(),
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

let inputBytes = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) inputBytes += chunk;
const input = inputSchema.parse(JSON.parse(inputBytes));
const allocation = new Uint8Array(input.allocateBytes);
if (allocation.byteLength > 0) allocation.fill(1);
await new Promise((resolve) => setTimeout(resolve, input.delayMilliseconds));
process.stdout.write(
  JSON.stringify({ ...input, rssBytes: process.memoryUsage.rss() }),
);
