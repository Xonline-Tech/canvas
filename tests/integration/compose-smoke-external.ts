import { expect } from "bun:test";
import {
  compose,
  fixture,
  images,
  list,
  run,
  secretPaths,
  serviceId,
  status,
  waitForStatus,
} from "./compose-smoke-fixture";

export const exerciseExternalS3Profile = (): void => {
  compose("bundled-s3", ["down", "--remove-orphans"]);
  compose("external-s3", ["up", "-d", "postgres", "valkey"]);
  const network = list([
    "network",
    "ls",
    "-q",
    "--filter",
    `label=com.canvas.fixture=${fixture}`,
  ]).find(
    (id) =>
      run([
        "network",
        "inspect",
        "--format",
        '{{index .Labels "com.docker.compose.network"}}',
        id,
      ]) === "dependencies",
  );
  if (network === undefined) throw new Error("dependency network missing");
  run([
    "run",
    "-d",
    "--name",
    `${fixture}-external-s3`,
    "--label",
    "com.canvas.owner=task6-compose",
    "--label",
    "com.canvas.task=6",
    "--label",
    `com.canvas.fixture=${fixture}`,
    "--label",
    `com.canvas.pid=${process.pid}`,
    "--network",
    network,
    "--network-alias",
    "external-s3",
    "--user",
    "1000:1000",
    "--read-only",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--tmpfs",
    "/tmp:rw,uid=1000,gid=1000",
    "--tmpfs",
    "/data:rw,uid=1000,gid=1000",
    "--mount",
    `type=bind,src=${secretPaths.minio_storage_access_key_id},dst=/run/secrets/storage_access_key_id,readonly`,
    "--mount",
    `type=bind,src=${secretPaths.minio_storage_secret_access_key},dst=/run/secrets/storage_secret_access_key,readonly`,
    "--env",
    "MINIO_ROOT_USER_FILE=/run/secrets/storage_access_key_id",
    "--env",
    "MINIO_ROOT_PASSWORD_FILE=/run/secrets/storage_secret_access_key",
    images[4],
    "server",
    "/data",
  ]);
  compose("external-s3", ["up", "-d", "--wait", "--wait-timeout", "360"]);
  expect(compose("external-s3", ["ps", "-q", "minio"])).toBe("");
  expect(compose("external-s3", ["ps", "-q", "minio-init"])).toBe("");
  const externalWeb = serviceId("external-s3", "web");
  expect(status(externalWeb, "/health/ready")).toBe(200);
  run(["stop", `${fixture}-external-s3`]);
  waitForStatus(externalWeb, 503);
};
