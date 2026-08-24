import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";

const inputSchema = z
  .object({
    endpoint: z.string().url(),
    region: z.string(),
    bucket: z.string(),
    key: z.string(),
    accessKeyId: z.string(),
    secretAccessKey: z.string(),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/),
    expectedMimeType: z.string(),
    expectedSizeBytes: z.number().int().nonnegative(),
    maxReadBytes: z.number().int().positive(),
  })
  .strict();
let inputBytes = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) inputBytes += chunk;
const input = inputSchema.parse(JSON.parse(inputBytes));
const client = new S3Client({
  endpoint: input.endpoint,
  region: input.region,
  forcePathStyle: true,
  credentials: {
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
  },
  maxAttempts: 1,
});
try {
  const response = await client.send(
    new GetObjectCommand({ Bucket: input.bucket, Key: input.key }),
  );
  if (!(response.Body instanceof Readable))
    throw new Error("S3 probe body is not a bounded Node stream");
  const hash = createHash("sha256");
  const header = Buffer.alloc(32);
  let headerBytes = 0;
  let readBytes = 0;
  for await (const chunk of response.Body) {
    if (!(chunk instanceof Uint8Array))
      throw new Error("S3 probe returned a non-byte chunk");
    readBytes += chunk.byteLength;
    if (readBytes > input.maxReadBytes)
      throw new Error("S3 probe read limit exceeded");
    hash.update(chunk);
    if (headerBytes < header.byteLength) {
      const copied = Math.min(
        chunk.byteLength,
        header.byteLength - headerBytes,
      );
      header.set(chunk.subarray(0, copied), headerBytes);
      headerBytes += copied;
    }
  }
  const objectSha256 = hash.digest("hex");
  if (
    readBytes !== input.expectedSizeBytes ||
    objectSha256 !== input.expectedSha256
  )
    throw new Error("S3 probe object digest or length mismatch");
  const png = header
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!png || input.expectedMimeType !== "image/png")
    throw new Error("decoder unavailable for measured MIME");
  process.stdout.write(
    JSON.stringify({
      objectSha256,
      mimeType: "image/png",
      sizeBytes: readBytes,
      dimensions: {
        width: header.readUInt32BE(16),
        height: header.readUInt32BE(20),
      },
      readBytes,
      sampledFrames: 1,
      sampledPixels: header.readUInt32BE(16) * header.readUInt32BE(20),
      rssBytes: process.memoryUsage.rss(),
    }),
  );
} finally {
  client.destroy();
}
