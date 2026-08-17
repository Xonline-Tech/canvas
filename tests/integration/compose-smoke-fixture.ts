import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
export const docker = "/usr/bin/docker" as const;
export const fixture = `task6-${process.pid}-${randomBytes(4).toString("hex")}`;
const project = `canvas-${fixture}`;
const secretDirectory = mkdtempSync(resolve(tmpdir(), `${fixture}-secrets-`));
const sourceRevision = spawnSync("git", ["write-tree"], {
  cwd: root,
  encoding: "utf8",
}).stdout.trim();
export const appImage = `canvas-app:${sourceRevision}`;
export const images = [
  "node:24-bookworm-slim@sha256:3638d9a6fe4030bd716be989438248074489337ba3275657f93595428be4fc03",
  "caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d",
  "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
  "valkey/valkey:8-bookworm@sha256:fea8b3e67b15729d4bb70589eb03367bab9ad1ee89c876f54327fc7c6e618571",
  "minio/minio:RELEASE.2025-07-23T15-54-02Z@sha256:d249d1fb6966de4d8ad26c04754b545205ff15a62e4fd19ebd0f26fa5baacbc0",
] as const;

export type Snapshot = {
  readonly containers: readonly string[];
  readonly images: readonly string[];
  readonly networks: readonly string[];
  readonly volumes: readonly string[];
};

chmodSync(secretDirectory, 0o700);
const createSecret = (name: string, bytes: number): string => {
  const path = resolve(secretDirectory, name);
  writeFileSync(path, randomBytes(bytes).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
  return path;
};
export const secretPaths = Object.freeze({
  postgres_password: createSecret("postgres_password", 32),
  storage_access_key_id: createSecret("storage_access_key_id", 10),
  storage_secret_access_key: createSecret("storage_secret_access_key", 20),
  master_key: createSecret("master_key", 32),
  session_secret: createSecret("session_secret", 32),
  minio_storage_access_key_id: createSecret("minio_storage_access_key_id", 10),
  minio_storage_secret_access_key: createSecret(
    "minio_storage_secret_access_key",
    20,
  ),
});

const composeEnvironment: Readonly<Record<string, string>> = {
  PATH: "/usr/bin:/bin",
  CANVAS_HTTP_BIND: "127.0.0.1",
  CANVAS_HTTP_PORT: "0",
  CANVAS_FIXTURE_LABEL: fixture,
  CANVAS_FIXTURE_PID: String(process.pid),
  CANVAS_RUNTIME_UID: String(process.getuid()),
  CANVAS_RUNTIME_GID: String(process.getgid()),
  SOURCE_URL: "https://github.com/Xonline-Tech/canvas.git",
  SOURCE_REVISION: sourceRevision,
  STORAGE_ENDPOINT: "http://minio:9000",
  POSTGRES_PASSWORD_FILE: secretPaths.postgres_password,
  STORAGE_ACCESS_KEY_ID_FILE: secretPaths.storage_access_key_id,
  STORAGE_SECRET_ACCESS_KEY_FILE: secretPaths.storage_secret_access_key,
  MASTER_KEY_FILE: secretPaths.master_key,
  SESSION_SECRET_FILE: secretPaths.session_secret,
  MINIO_STORAGE_ACCESS_KEY_ID_FILE: secretPaths.minio_storage_access_key_id,
  MINIO_STORAGE_SECRET_ACCESS_KEY_FILE:
    secretPaths.minio_storage_secret_access_key,
  NODE_ENV: "test",
  TEST_WORK_ENABLED: "1",
};

export const run = (
  argv: readonly string[],
  timeout = 600_000,
  environment: Readonly<Record<string, string>> = composeEnvironment,
): string => {
  const result = spawnSync(docker, [...argv], {
    cwd: root,
    encoding: "utf8",
    timeout,
    env: environment,
  });
  if (
    result.status !== 0 ||
    result.signal !== null ||
    result.error !== undefined
  ) {
    const containerIds = spawnSync(
      docker,
      ["ps", "-aq", "--filter", `label=com.canvas.fixture=${fixture}`],
      { encoding: "utf8", env: environment },
    ).stdout.trim();
    const diagnostics = containerIds
      .split("\n")
      .filter((id) => id.length > 0)
      .map(
        (id) =>
          spawnSync(docker, ["logs", id], {
            encoding: "utf8",
            env: environment,
          }).stderr,
      )
      .join("\n");
    throw new Error(
      `docker command failed: ${argv.join(" ")}\n${result.stdout}${result.stderr}${diagnostics}`,
    );
  }
  return result.stdout.trim();
};

export const list = (argv: readonly string[]): readonly string[] => {
  const output = run(argv, 30_000);
  return output.length === 0 ? [] : output.split("\n").sort();
};

export const snapshot = (): Snapshot => ({
  containers: list(["ps", "-aq"]),
  images: list(["image", "ls", "-q", "--no-trunc"]),
  networks: list(["network", "ls", "-q"]),
  volumes: list(["volume", "ls", "-q"]),
});

export const compose = (
  profile: "bundled-s3" | "external-s3",
  argv: readonly string[],
): string =>
  run(
    ["compose", "--project-name", project, "--profile", profile, ...argv],
    600_000,
    {
      ...composeEnvironment,
      STORAGE_ENDPOINT:
        profile === "bundled-s3"
          ? "http://minio:9000"
          : "http://external-s3:9000",
    },
  );

export const serviceId = (
  profile: "bundled-s3" | "external-s3",
  service: string,
): string => {
  const id = compose(profile, ["ps", "-q", service]);
  if (!/^[a-f0-9]{64}$/.test(id))
    throw new Error(`missing service: ${service}`);
  return id;
};

export const serviceIdAll = (
  profile: "bundled-s3" | "external-s3",
  service: string,
): string => {
  const id = compose(profile, ["ps", "-aq", service]);
  if (!/^[a-f0-9]{64}$/.test(id))
    throw new Error(`missing service: ${service}`);
  return id;
};

export const status = (container: string, path: string): number =>
  Number(
    run([
      "exec",
      container,
      "node",
      "-e",
      `require('node:http').get('http://127.0.0.1:8080${path}',r=>{process.stdout.write(String(r.statusCode));r.resume()}).on('error',()=>process.exit(2))`,
    ]),
  );

export const waitForStatus = (container: string, expected: number): void => {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (status(container, "/health/ready") === expected) return;
    Bun.sleepSync(250);
  }
  throw new Error(`readiness did not become ${expected}`);
};

export const removeTaskResources = (baseline: Snapshot): Snapshot => {
  const filter = `label=com.canvas.fixture=${fixture}`;
  for (const id of list(["ps", "-aq", "--filter", filter]))
    run(["rm", "-f", id]);
  for (const id of list(["network", "ls", "-q", "--filter", filter]))
    run(["network", "rm", id]);
  for (const name of list(["volume", "ls", "-q", "--filter", filter]))
    run(["volume", "rm", name]);
  const currentImages = new Set(snapshot().images);
  for (const image of [appImage, ...images]) {
    const inspected = spawnSync(
      docker,
      ["image", "inspect", image, "--format", "{{.Id}}"],
      { encoding: "utf8", env: composeEnvironment },
    );
    const id = inspected.status === 0 ? inspected.stdout.trim() : "";
    if (id.length > 0 && currentImages.has(id) && !baseline.images.includes(id))
      run(["image", "rm", image]);
  }
  return snapshot();
};

export const removeSecretDirectory = (): void => {
  rmSync(secretDirectory, { force: true, recursive: true });
};
