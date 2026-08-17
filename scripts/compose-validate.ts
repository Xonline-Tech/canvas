import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type EnvironmentInjection,
  injectRenderedEnvironment,
  validateRendered,
} from "./compose-policy";

const docker = "/usr/bin/docker" as const;
const profiles = ["bundled-s3", "external-s3"] as const;
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const sourceRevision = "a".repeat(40);
const remoteImages = new Set([
  "caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d",
  "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
  "valkey/valkey:8-bookworm@sha256:fea8b3e67b15729d4bb70589eb03367bab9ad1ee89c876f54327fc7c6e618571",
  "minio/minio:RELEASE.2025-07-23T15-54-02Z@sha256:d249d1fb6966de4d8ad26c04754b545205ff15a62e4fd19ebd0f26fa5baacbc0",
]);
class ComposeValidationError extends Error {
  readonly name = "ComposeValidationError";
}

const makeSecrets = (): {
  readonly directory: string;
  readonly values: readonly string[];
} => {
  const directory = mkdtempSync(resolve(tmpdir(), "canvas-compose-secrets-"));
  chmodSync(directory, 0o700);
  const values: string[] = [];
  for (const [name, bytes] of [
    ["postgres-password", 32],
    ["storage-access-key-id", 10],
    ["storage-secret-access-key", 20],
    ["master-key", 32],
    ["session-secret", 32],
    ["minio-storage-access-key-id", 10],
    ["minio-storage-secret-access-key", 20],
  ] as const) {
    const value = randomBytes(bytes).toString("hex");
    const path = resolve(directory, name);
    writeFileSync(path, value, { mode: 0o600, flag: "wx" });
    const metadata = lstatSync(path);
    if (
      !metadata.isFile() ||
      metadata.isSymbolicLink() ||
      (metadata.mode & 0o077) !== 0
    ) {
      throw new ComposeValidationError("generated secret path failed policy");
    }
    values.push(value);
  }
  return { directory, values };
};

const environment = (
  directory: string,
  profile: (typeof profiles)[number],
): Readonly<Record<string, string>> => ({
  PATH: "/usr/bin:/bin",
  CANVAS_HTTP_BIND: "127.0.0.1",
  CANVAS_HTTP_PORT: "18080",
  SOURCE_URL: "https://example.invalid/canvas.git",
  SOURCE_REVISION: sourceRevision,
  STORAGE_ENDPOINT:
    profile === "bundled-s3"
      ? "http://minio:9000"
      : "https://s3.example.invalid",
  POSTGRES_PASSWORD_FILE: resolve(directory, "postgres-password"),
  STORAGE_ACCESS_KEY_ID_FILE: resolve(directory, "storage-access-key-id"),
  STORAGE_SECRET_ACCESS_KEY_FILE: resolve(
    directory,
    "storage-secret-access-key",
  ),
  MASTER_KEY_FILE: resolve(directory, "master-key"),
  SESSION_SECRET_FILE: resolve(directory, "session-secret"),
  MINIO_STORAGE_ACCESS_KEY_ID_FILE: resolve(
    directory,
    "minio-storage-access-key-id",
  ),
  MINIO_STORAGE_SECRET_ACCESS_KEY_FILE: resolve(
    directory,
    "minio-storage-secret-access-key",
  ),
});

const render = (
  directory: string,
  profile: (typeof profiles)[number],
  injection: EnvironmentInjection | undefined,
): string => {
  const result = spawnSync(
    docker,
    [
      "compose",
      "--project-directory",
      root,
      "--file",
      resolve(root, "compose.yaml"),
      "--profile",
      profile,
      "config",
      "--format",
      "json",
    ],
    { cwd: root, encoding: "utf8", env: environment(directory, profile) },
  );
  if (
    result.status !== 0 ||
    result.signal !== null ||
    result.error !== undefined
  ) {
    throw new ComposeValidationError(
      `canonical Compose config failed for ${profile}: ${result.stderr.trim()}`,
    );
  }
  return injectRenderedEnvironment(result.stdout, injection);
};

const validateStaticFiles = (): void => {
  const dockerfile = readFileSync(resolve(root, "Dockerfile"), "utf8");
  const caddyfile = readFileSync(
    resolve(root, "deploy/caddy/Caddyfile"),
    "utf8",
  );
  if (!dockerfile.includes("node:24-bookworm-slim@sha256:3638d9a6")) {
    throw new ComposeValidationError("Node base image digest is missing");
  }
  if (
    !["/legal/source", "/legal/notice"].every((route) =>
      caddyfile.includes(route),
    )
  ) {
    throw new ComposeValidationError("Caddy legal routes are incomplete");
  }
};

const parseInjection = (
  arguments_: readonly string[],
): EnvironmentInjection | undefined => {
  if (arguments_.length === 0) return undefined;
  if (arguments_.length !== 2 || arguments_[0] !== "--inject-env") {
    throw new ComposeValidationError("unsupported Compose validation argument");
  }
  const value = arguments_[1];
  const separator = value?.indexOf("=") ?? -1;
  if (value === undefined || separator < 1) {
    throw new ComposeValidationError("invalid environment injection syntax");
  }
  return { key: value.slice(0, separator), value: value.slice(separator + 1) };
};

const main = (arguments_: readonly string[]): void => {
  const secrets = makeSecrets();
  try {
    const injection = parseInjection(arguments_);
    validateStaticFiles();
    for (const profile of profiles) {
      const first = render(secrets.directory, profile, injection);
      const second = render(secrets.directory, profile, injection);
      if (first !== second)
        throw new ComposeValidationError("Compose config is nondeterministic");
      validateRendered({
        output: first,
        profile,
        secretValues: secrets.values,
        sourceRevision,
        remoteImages,
      });
    }
    process.stdout.write("compose validation: passed\n");
  } finally {
    rmSync(secrets.directory, { force: true, recursive: true });
  }
};

try {
  main(process.argv.slice(2));
} catch (error) {
  const message =
    error instanceof Error ? error.message : "compose validation failed";
  process.stderr.write(`[COMPOSE_VALIDATION] ${message}\n`);
  process.exitCode = 1;
}
