import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { SecretValue } from "../../packages/contracts/src/index";
import {
  createMultipartService,
  createS3ObjectProbe,
  createS3Storage,
  createStorageRegistry,
  DEFAULT_MEDIA_LIMITS,
} from "../../packages/media/src/index";
import { startMinioFixture } from "../../packages/testkit/src/index";
import { startProjectsAcceptanceFixture } from "./projects-fixture";

export const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
export const sha256Hex = createHash("sha256").update(png).digest("hex");
export const checksumSha256 = createHash("sha256").update(png).digest("base64");
const signingKey = SecretValue.from(
  "task8-integration-probe-signing-key-32-bytes-minimum",
);

const dockerInventory = (): Readonly<Record<string, readonly string[]>> => {
  const run = (argv: readonly string[]): readonly string[] => {
    const result = spawnSync("/usr/bin/docker", [...argv], {
      encoding: "utf8",
      timeout: 15_000,
    });
    if (result.status !== 0)
      throw new Error(`Docker inventory failed: ${argv.join(" ")}`);
    return result.stdout.trim().length === 0
      ? []
      : result.stdout.trim().split("\n").sort();
  };
  return {
    containers: run(["ps", "-aq"]),
    networks: run(["network", "ls", "-q"]),
    volumes: run(["volume", "ls", "-q"]),
  };
};

export const startStorageUploadFixture = async () => {
  const dockerBaseline = dockerInventory();
  const minio = await startMinioFixture();
  const storage = createS3Storage({ ...minio, encryption: "none" });
  const multipart = createMultipartService(
    storage,
    signingKey,
    createS3ObjectProbe({ ...minio, limits: DEFAULT_MEDIA_LIMITS, signingKey }),
  );
  let registry: ReturnType<typeof createStorageRegistry>;
  let crashAfterFinalize = false;
  let uploadSequence = 0;
  let qaObservations: Readonly<Record<string, unknown>> = {};
  const context = await startProjectsAcceptanceFixture({
    storageRegistryFactory: ({ sql, organizationId }) => {
      registry = createStorageRegistry({
        sql,
        multipart,
        organizationId,
        generateId: () =>
          `0198bb0b-d192-78${String(uploadSequence++).padStart(2, "0")}-8000-000000000008`,
        now: () => "2026-08-24T06:00:00Z",
        afterObjectFinalize: async () => {
          if (crashAfterFinalize) {
            crashAfterFinalize = false;
            throw new Error("injected DB crash after object completion");
          }
        },
      });
      return registry;
    },
  });
  const initiate = async (
    projectId: string,
    overrides: Partial<{
      readonly expectedSha256: string;
      readonly expectedLength: number;
      readonly contentType: string;
    }> = {},
  ) =>
    context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${projectId}/storage/uploads`,
      {
        expectedSha256: overrides.expectedSha256 ?? sha256Hex,
        expectedLength: overrides.expectedLength ?? png.byteLength,
        contentType: overrides.contentType ?? "image/png",
      },
    );
  const uploadPart = async (
    projectId: string,
    objectId: string,
    bytes = png,
    checksum = createHash("sha256").update(bytes).digest("base64"),
  ) => {
    const signed = await context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${projectId}/storage/uploads/${objectId}/parts`,
      { partNumber: 1, checksumSha256: checksum },
    );
    if (signed.statusCode !== 200)
      throw new Error(`part presign failed: ${signed.body}`);
    const response = await fetch(signed.json().url, {
      method: "PUT",
      headers: { "x-amz-checksum-sha256": checksum },
      body: bytes,
    });
    return { response, etag: response.headers.get("etag") };
  };
  const finalize = (
    projectId: string,
    objectId: string,
    etag: string,
    checksum = checksumSha256,
  ) =>
    context.request(
      context.ownerCookie,
      "POST",
      `/api/projects/${projectId}/storage/uploads/${objectId}/finalize`,
      {
        parts: [{ partNumber: 1, etag, checksumSha256: checksum }],
      },
    );
  return {
    context,
    minio,
    storage,
    registry,
    initiate,
    uploadPart,
    finalize,
    injectFinalizeCrash: () => {
      crashAfterFinalize = true;
    },
    recordQa: (observations: Readonly<Record<string, unknown>>) => {
      qaObservations = observations;
    },
    stop: async () => {
      storage.client.destroy();
      await context.stop();
      await minio.stop();
      mkdirSync("/tmp/opencode/task8-storage", { recursive: true });
      writeFileSync(
        "/tmp/opencode/task8-storage/qa.json",
        `${JSON.stringify(
          {
            schemaVersion: 1,
            bunVersion: "1.2.21",
            minioImage:
              "minio/minio:RELEASE.2025-07-23T15-54-02Z@sha256:d249d1fb6966de4d8ad26c04754b545205ff15a62e4fd19ebd0f26fa5baacbc0",
            postgresImage:
              "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
            dockerBaseline,
            dockerFinal: dockerInventory(),
            observations: qaObservations,
          },
          null,
          2,
        )}\n`,
      );
    },
  };
};
