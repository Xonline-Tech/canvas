import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { HeadObjectCommand, ListPartsCommand } from "@aws-sdk/client-s3";
import { SecretValue } from "../../packages/contracts/src/index";
import {
  createMultipartService,
  createS3ObjectProbe,
  createS3Storage,
  createStorageRegistry,
  DEFAULT_MEDIA_LIMITS,
} from "../../packages/media/src/index";
import { startMinioFixture } from "../../packages/testkit/src/index";
import {
  projectFixtureIds,
  startProjectsAcceptanceFixture,
} from "./projects-fixture";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const sha256Hex = createHash("sha256").update(png).digest("hex");
const checksumSha256 = createHash("sha256").update(png).digest("base64");
const signingKey = SecretValue.from(
  "task8-integration-probe-signing-key-32-bytes-minimum",
);

let context: Awaited<ReturnType<typeof startProjectsAcceptanceFixture>>;
let minio: Awaited<ReturnType<typeof startMinioFixture>>;
let storage: ReturnType<typeof createS3Storage>;
let registry: ReturnType<typeof createStorageRegistry>;
let crashAfterFinalize = false;
let uploadSequence = 0;
let dockerBaseline: Readonly<Record<string, readonly string[]>>;
let qaObservations: Readonly<Record<string, unknown>> = {};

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

beforeAll(async () => {
  dockerBaseline = dockerInventory();
  minio = await startMinioFixture();
  storage = createS3Storage({ ...minio, encryption: "none" });
  const multipart = createMultipartService(
    storage,
    signingKey,
    createS3ObjectProbe({
      ...minio,
      limits: DEFAULT_MEDIA_LIMITS,
      signingKey,
    }),
  );
  context = await startProjectsAcceptanceFixture({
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
});

afterAll(async () => {
  storage.client.destroy();
  await context.stop();
  await minio.stop();
  const output = "/tmp/opencode/task8-storage";
  mkdirSync(output, { recursive: true });
  writeFileSync(
    `${output}/qa.json`,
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
  expect(signed.statusCode).toBe(200);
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
    { parts: [{ partNumber: 1, etag, checksumSha256: checksum }] },
  );

test("private multipart lifecycle validates and reconciles against real MinIO and PostgreSQL", async () => {
  const projectResponse = await context.request(
    context.ownerCookie,
    "POST",
    "/api/projects",
    { name: "Storage", slug: "storage" },
  );
  expect(projectResponse.statusCode).toBe(201);
  const projectId = projectResponse.json().id;
  expect(
    (
      await context.request(
        context.viewerCookie,
        "POST",
        `/api/projects/${projectId}/storage/uploads`,
        {
          expectedSha256: sha256Hex,
          expectedLength: png.byteLength,
          contentType: "image/png",
        },
      )
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await context.request(
        context.ownerCookie,
        "POST",
        `/api/projects/${projectId}/storage/uploads/not-an-id/parts`,
        { partNumber: 1, checksumSha256 },
      )
    ).statusCode,
  ).toBe(400);

  const started = await initiate(projectId);
  if (started.statusCode !== 201)
    throw new Error(
      `storage initiation failed: ${started.statusCode} ${started.body}`,
    );
  const objectId = started.json().id;
  const uploaded = await uploadPart(projectId, objectId);
  expect(uploaded.response.status).toBe(200);
  if (uploaded.etag === null) throw new Error("MinIO omitted part ETag");
  const completed = await finalize(projectId, objectId, uploaded.etag);
  if (completed.statusCode !== 200)
    throw new Error(
      `storage finalize failed: ${completed.statusCode} ${completed.body}`,
    );
  expect(completed.json().state).toBe("finalized");
  expect(
    (await finalize(projectId, objectId, uploaded.etag)).json().state,
  ).toBe("finalized");

  const key = `${projectFixtureIds.org}/${projectId}/${objectId}`;
  const head = await storage.client.send(
    new HeadObjectCommand({
      Bucket: minio.bucket,
      Key: key,
      ChecksumMode: "ENABLED",
    }),
  );
  expect(head.ContentLength).toBe(png.byteLength);
  expect(head.ContentType).toBe("image/png");
  expect(head.Metadata?.["object-sha256"]).toBe(sha256Hex);

  const incomplete = await initiate(projectId, {
    expectedSha256: "c".repeat(64),
  });
  const incompleteFinalize = await context.request(
    context.ownerCookie,
    "POST",
    `/api/projects/${projectId}/storage/uploads/${incomplete.json().id}/finalize`,
    { parts: [] },
  );
  if (incompleteFinalize.statusCode !== 400)
    throw new Error(
      `incomplete finalize mismatch: ${incompleteFinalize.statusCode} ${incompleteFinalize.body}`,
    );

  const wrongChecksum = await initiate(projectId, {
    expectedSha256: "b".repeat(64),
  });
  const wrongUpload = await uploadPart(
    projectId,
    wrongChecksum.json().id,
    png,
    Buffer.alloc(32, 1).toString("base64"),
  );
  expect(wrongUpload.response.status).toBeGreaterThanOrEqual(400);

  const lengthBytes = Buffer.concat([png, Buffer.from([2])]);
  const lengthDigest = createHash("sha256").update(lengthBytes).digest("hex");
  const lengthChecksum = createHash("sha256")
    .update(lengthBytes)
    .digest("base64");
  const wrongLength = await initiate(projectId, {
    expectedSha256: lengthDigest,
    expectedLength: lengthBytes.byteLength + 1,
  });
  const wrongLengthPart = await uploadPart(
    projectId,
    wrongLength.json().id,
    lengthBytes,
    lengthChecksum,
  );
  if (wrongLengthPart.etag === null) throw new Error("MinIO omitted part ETag");
  expect(
    (
      await finalize(
        projectId,
        wrongLength.json().id,
        wrongLengthPart.etag,
        lengthChecksum,
      )
    ).statusCode,
  ).toBeGreaterThanOrEqual(400);

  const mimeBytes = Buffer.concat([png, Buffer.from([4])]);
  const mimeDigest = createHash("sha256").update(mimeBytes).digest("hex");
  const mimeChecksum = createHash("sha256").update(mimeBytes).digest("base64");
  const wrongMime = await initiate(projectId, {
    expectedSha256: mimeDigest,
    expectedLength: mimeBytes.byteLength,
    contentType: "image/jpeg",
  });
  const wrongMimePart = await uploadPart(
    projectId,
    wrongMime.json().id,
    mimeBytes,
    mimeChecksum,
  );
  if (wrongMimePart.etag === null) throw new Error("MinIO omitted part ETag");
  expect(
    (
      await finalize(
        projectId,
        wrongMime.json().id,
        wrongMimePart.etag,
        mimeChecksum,
      )
    ).statusCode,
  ).toBeGreaterThanOrEqual(400);

  const crossProject = "0198bb0b-d192-7900-8000-000000000008";
  await context.database
    .sql`insert into projects (id, organization_id, name, slug) values (${crossProject}, ${projectFixtureIds.org}, 'Other', 'other')`;
  expect(
    (
      await context.request(
        context.ownerCookie,
        "POST",
        `/api/projects/${crossProject}/storage/uploads/${objectId}/parts`,
        { partNumber: 1, checksumSha256 },
      )
    ).statusCode,
  ).toBe(404);

  const crashBytes = Buffer.concat([png, Buffer.from([3])]);
  const crashDigest = createHash("sha256").update(crashBytes).digest("hex");
  const crashChecksum = createHash("sha256")
    .update(crashBytes)
    .digest("base64");
  const crash = await initiate(projectId, {
    expectedSha256: crashDigest,
    expectedLength: crashBytes.byteLength,
  });
  const crashPart = await uploadPart(
    projectId,
    crash.json().id,
    crashBytes,
    crashChecksum,
  );
  if (crashPart.etag === null) throw new Error("MinIO omitted part ETag");
  crashAfterFinalize = true;
  expect(
    (await finalize(projectId, crash.json().id, crashPart.etag, crashChecksum))
      .statusCode,
  ).toBe(500);
  expect(
    (
      await finalize(projectId, crash.json().id, crashPart.etag, crashChecksum)
    ).json().state,
  ).toBe("finalized");

  const orphan = await initiate(projectId, { expectedSha256: "f".repeat(64) });
  const orphanRow = orphan.json();
  await context.database
    .sql`update storage_objects set created_at = '2026-08-20T00:00:00Z' where id = ${orphanRow.id}`;
  expect(
    await registry.reconcileOrphans("2026-08-24T00:00:00Z"),
  ).toBeGreaterThanOrEqual(1);
  expect(await registry.reconcileOrphans("2026-08-24T00:00:00Z")).toBe(0);
  const rows = await context.database
    .sql`select state, probe_receipt_sha256 as "receipt" from storage_objects where id in (${objectId}, ${orphanRow.id}) order by id`;
  expect(rows.map((row) => row.state)).toContain("finalized");
  expect(JSON.stringify(completed.json())).not.toContain("url");

  const parts = await storage.client
    .send(
      new ListPartsCommand({
        Bucket: minio.bucket,
        Key: orphanRow.objectKey,
        UploadId: orphanRow.multipartUploadId,
      }),
    )
    .catch((error: unknown) => error);
  expect(parts).toBeInstanceOf(Error);
  qaObservations = {
    initiated: 201,
    uploadedPart: 200,
    finalizedState: completed.json().state,
    duplicateFinalizeState: "finalized",
    head: {
      key,
      contentLength: head.ContentLength,
      contentType: head.ContentType,
      checksumSha256: head.ChecksumSHA256,
      metadataDigest: head.Metadata?.["object-sha256"],
    },
    failures: {
      malformedKey: 400,
      crossProject: 404,
      wrongChecksum: wrongUpload.response.status,
      wrongLength: "rejected",
      wrongMime: "rejected",
      incompleteMultipart: 400,
    },
    crashRetry: "finalized",
    orphanReconciliation: {
      first: "positive",
      second: 0,
      listParts: "missing",
    },
    databaseRows: rows,
    deliveryUrlObservable: false,
  };
});
