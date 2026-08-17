import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const read = (path: string): string =>
  readFileSync(resolve(root, path), "utf8");

const images = [
  "node:24-bookworm-slim@sha256:3638d9a6fe4030bd716be989438248074489337ba3275657f93595428be4fc03",
  "caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d",
  "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
  "valkey/valkey:8-bookworm@sha256:fea8b3e67b15729d4bb70589eb03367bab9ad1ee89c876f54327fc7c6e618571",
  "minio/minio:RELEASE.2025-07-23T15-54-02Z@sha256:d249d1fb6966de4d8ad26c04754b545205ff15a62e4fd19ebd0f26fa5baacbc0",
] as const;

test("deployment artifacts use every toolchain-locked image", () => {
  // Given
  const deployment = `${read("Dockerfile")}\n${read("compose.yaml")}`;

  // When / Then
  for (const image of images) expect(deployment).toContain(image);
  const remoteReferences = deployment
    .split("\n")
    .filter((line) => /^(?:FROM|\s+image:) /.test(line))
    .filter((line) => !line.includes("canvas-app:${SOURCE_REVISION"));
  expect(remoteReferences.every((line) => line.includes("@sha256:"))).toBe(
    true,
  );
});

test("Compose declares the private service topology and storage profiles", () => {
  // Given
  const compose = read("compose.yaml");

  // When / Then
  for (const service of [
    "caddy",
    "web",
    "api",
    "collab",
    "worker",
    "postgres",
    "valkey",
    "minio",
    "minio-init",
  ]) {
    expect(compose).toContain(`  ${service}:`);
  }
  expect(compose).toContain("bundled-s3");
  expect(compose).toContain("external-s3");
  expect(compose.match(/\n\s+ports:/g)).toHaveLength(1);
  expect(compose).toContain('"--appendonly", "yes"');
  expect(compose).toContain("noeviction");
});

test("every long-running service has bounded health and security policy", () => {
  // Given
  const compose = read("compose.yaml");

  // When / Then
  expect(compose.match(/\n {4}read_only: true/g)).toHaveLength(9);
  expect(compose.match(/no-new-privileges:true/g)).toHaveLength(9);
  expect(compose.match(/\n {4}healthcheck:/g)).toHaveLength(9);
  expect(compose.match(/\n {4}init: true/g)).toHaveLength(9);
  expect(compose.match(/\n {4}pids_limit:/g)).toHaveLength(9);
  expect(compose.match(/\n {4}mem_limit:/g)).toHaveLength(9);
  expect(compose.match(/\n {4}cpus:/g)).toHaveLength(9);
  expect(compose.match(/\n {4}stop_grace_period:/g)).toHaveLength(9);
  expect(compose).not.toContain("privileged:");
  expect(compose).not.toContain("/var/run/docker.sock");
  expect(compose).toContain('user: "1000:1000"');
  expect(compose).toContain('command: ["chown", "-R", "1000:1000", "/data"]');
});

test("Compose uses required file secrets and persistent dependency volumes", () => {
  // Given
  const compose = read("compose.yaml");

  // When / Then
  for (const variable of [
    "POSTGRES_PASSWORD_FILE",
    "STORAGE_ACCESS_KEY_ID_FILE",
    "STORAGE_SECRET_ACCESS_KEY_FILE",
    "MASTER_KEY_FILE",
    "SESSION_SECRET_FILE",
    "MINIO_STORAGE_ACCESS_KEY_ID_FILE",
    "MINIO_STORAGE_SECRET_ACCESS_KEY_FILE",
  ]) {
    expect(compose).toContain(variable);
  }
  for (const volume of ["postgres-data", "valkey-data", "minio-data"]) {
    expect(compose).toContain(`${volume}:`);
  }
  expect(compose).not.toMatch(/(?:PASSWORD|SECRET|MASTER_KEY):\s*[^$\s]/);
});
