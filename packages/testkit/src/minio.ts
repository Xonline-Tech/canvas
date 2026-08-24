import { randomUUID } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { SecretValue } from "@canvas/contracts";
import type { StartedTestContainer } from "testcontainers";
import {
  cleanupFixtureRecords,
  fixtureLabels,
  prepareExplicitDockerLifecycle,
} from "./docker-lifecycle";

export const MINIO_TEST_IMAGE =
  "minio/minio:RELEASE.2025-07-23T15-54-02Z@sha256:d249d1fb6966de4d8ad26c04754b545205ff15a62e4fd19ebd0f26fa5baacbc0" as const;

export type MinioFixture = {
  readonly endpoint: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: SecretValue;
  readonly secretAccessKey: SecretValue;
  readonly containerId: string;
  readonly label: string;
  readonly stop: () => Promise<void>;
};

export const startMinioFixture = async (): Promise<MinioFixture> => {
  Object.assign(process.env, { TESTCONTAINERS_RYUK_DISABLED: "true" });
  prepareExplicitDockerLifecycle();
  const { GenericContainer, Wait } = await import("testcontainers");
  const token = randomUUID().replaceAll("-", "");
  const fixture = `canvas-task8-${process.pid}-${token}`;
  const accessKeyId = `canvas${token.slice(0, 16)}`;
  const secretAccessKey = `${token}${token}`;
  const bucket = `canvas-${token}`;
  let container: StartedTestContainer;
  try {
    container = await new GenericContainer(MINIO_TEST_IMAGE)
      .withCommand(["server", "/data"])
      .withCopyContentToContainer([
        { content: accessKeyId, target: "/tmp/storage_access_key_id" },
        { content: secretAccessKey, target: "/tmp/storage_secret_access_key" },
      ])
      .withEnvironment({
        MINIO_ROOT_USER_FILE: "/tmp/storage_access_key_id",
        MINIO_ROOT_PASSWORD_FILE: "/tmp/storage_secret_access_key",
      })
      .withLabels(fixtureLabels(fixture, process.pid, "8"))
      .withExposedPorts(9000)
      .withWaitStrategy(Wait.forHttp("/minio/health/ready", 9000))
      .withStartupTimeout(30_000)
      .start();
  } catch (error) {
    cleanupFixtureRecords(fixture);
    throw error;
  }
  const endpoint = `http://${container.getHost()}:${container.getMappedPort(9000)}`;
  const client = new S3Client({
    endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 3,
  });
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  return Object.freeze({
    endpoint,
    bucket,
    region: "us-east-1",
    accessKeyId: SecretValue.from(accessKeyId),
    secretAccessKey: SecretValue.from(secretAccessKey),
    containerId: container.getId(),
    label: fixture,
    stop: async () => {
      try {
        client.destroy();
        await container.stop({
          remove: true,
          removeVolumes: true,
          timeout: 5_000,
        });
      } finally {
        cleanupFixtureRecords(fixture);
      }
    },
  });
};
