import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { z } from "zod";

const [screenshotPath, domPath, desktopScreenshotPath, reflowScreenshotPath] =
  process.argv.slice(2);
if (
  screenshotPath === undefined ||
  domPath === undefined ||
  desktopScreenshotPath === undefined ||
  reflowScreenshotPath === undefined
)
  throw new TypeError("Task4 browser artifact paths are missing");
const environment = z
  .object({
    TASK4_IMAGE: z.literal(
      "mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29",
    ),
    TASK4_CHILD_DIGEST: z.literal(
      "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
    ),
    TASK4_CONTAINER_ID: z.string().regex(/^[a-f0-9]{64}$/),
    TASK4_CONTAINER_USER: z.literal("pwuser"),
    TASK4_CHROMIUM_REVISION: z.literal("1187"),
    TASK4_BROWSER_VERSION: z.literal("140.0.7339.16"),
    TASK4_STARTED_AT: z.string().datetime({ offset: true }),
    TASK4_ENDED_AT: z.string().datetime({ offset: true }),
  })
  .parse(process.env);
z.string().regex(/^24\./).parse(process.versions.node);

const proof = (path) => {
  const bytes = readFileSync(path);
  return {
    path,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
    createdAtUtc: statSync(path).mtime.toISOString(),
  };
};
const pngProof = (path) => {
  const bytes = readFileSync(path);
  if (
    bytes.length < 24 ||
    bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
  ) {
    throw new TypeError("Task4 screenshot is not a PNG");
  }
  return {
    ...proof(path),
    format: "png",
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
};
const evidence = {
  image: environment.TASK4_IMAGE,
  childDigest: environment.TASK4_CHILD_DIGEST,
  containerId: environment.TASK4_CONTAINER_ID,
  user: environment.TASK4_CONTAINER_USER,
  chromiumRevision: environment.TASK4_CHROMIUM_REVISION,
  browserVersion: environment.TASK4_BROWSER_VERSION,
  screenshot: pngProof(screenshotPath),
  viewportScreenshots: [
    { ...pngProof(desktopScreenshotPath), name: "desktop" },
    { ...pngProof(reflowScreenshotPath), name: "reflow200" },
  ],
  dom: proof(domPath),
  startedAtUtc: environment.TASK4_STARTED_AT,
  endedAtUtc: environment.TASK4_ENDED_AT,
};
process.stdout.write(`TASK4_BROWSER_EVIDENCE=${JSON.stringify(evidence)}\n`);
