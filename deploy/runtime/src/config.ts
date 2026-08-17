import { lstatSync, readFileSync } from "node:fs";

const roles = ["web", "api", "collab", "worker"] as const;
export type RuntimeRole = (typeof roles)[number];

export type DependencyTarget = {
  readonly name: "postgres" | "valkey" | "s3";
  readonly host: string;
  readonly port: number;
};

export type RuntimeConfig = {
  readonly role: RuntimeRole;
  readonly port: number;
  readonly drainTimeoutMs: number;
  readonly dependencyTimeoutMs: number;
  readonly dependencies: readonly DependencyTarget[];
  readonly sourceUrl: string;
  readonly sourceRevision: string;
  readonly testWorkEnabled: boolean;
};

export class RuntimeConfigError extends Error {
  readonly name = "RuntimeConfigError";
}

type Environment = Readonly<Record<string, string | undefined>>;

const required = (environment: Environment, name: string): string => {
  const value = environment[name];
  if (value === undefined || value.length === 0) {
    throw new RuntimeConfigError(`missing required environment: ${name}`);
  }
  return value;
};

const optional = (environment: Environment, name: string): string | undefined =>
  environment[name];

const positiveInteger = (
  environment: Environment,
  name: string,
  maximum: number,
): number => {
  const value = required(environment, name);
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new RuntimeConfigError(`invalid positive integer: ${name}`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > maximum) {
    throw new RuntimeConfigError(`positive integer exceeds limit: ${name}`);
  }
  return parsed;
};

const runtimeRole = (environment: Environment): RuntimeRole => {
  const value = required(environment, "CANVAS_ROLE");
  const role = roles.find((candidate) => candidate === value);
  if (role === undefined) throw new RuntimeConfigError("invalid CANVAS_ROLE");
  return role;
};

const secretFile = (environment: Environment, name: string): string => {
  const path = required(environment, name);
  const metadata = lstatSync(path);
  if (!metadata.isFile() || metadata.isSymbolicLink()) {
    throw new RuntimeConfigError(`secret path is not a regular file: ${name}`);
  }
  if ((metadata.mode & 0o077) !== 0) {
    throw new RuntimeConfigError(
      `secret file permissions are too broad: ${name}`,
    );
  }
  const value = readFileSync(path, "utf8").trim();
  if (value.length < 1 || value.length > 4096) {
    throw new RuntimeConfigError(`secret file length is invalid: ${name}`);
  }
  return value;
};

const endpointTarget = (environment: Environment): DependencyTarget => {
  const endpoint = new URL(required(environment, "STORAGE_ENDPOINT"));
  if (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") {
    throw new RuntimeConfigError("STORAGE_ENDPOINT protocol is invalid");
  }
  return {
    name: "s3",
    host: endpoint.hostname,
    port: Number(endpoint.port || (endpoint.protocol === "https:" ? 443 : 80)),
  };
};

export const parseRuntimeConfig = (environment: Environment): RuntimeConfig => {
  for (const name of [
    "POSTGRES_PASSWORD_FILE",
    "STORAGE_ACCESS_KEY_ID_FILE",
    "STORAGE_SECRET_ACCESS_KEY_FILE",
    "MASTER_KEY_FILE",
    "SESSION_SECRET_FILE",
  ]) {
    secretFile(environment, name);
  }
  const nodeEnvironment = required(environment, "NODE_ENV");
  const dependencies: readonly DependencyTarget[] = Object.freeze([
    {
      name: "postgres",
      host: required(environment, "POSTGRES_HOST"),
      port: positiveInteger(environment, "POSTGRES_PORT", 65_535),
    },
    {
      name: "valkey",
      host: required(environment, "VALKEY_HOST"),
      port: positiveInteger(environment, "VALKEY_PORT", 65_535),
    },
    endpointTarget(environment),
  ]);
  return Object.freeze({
    role: runtimeRole(environment),
    port: positiveInteger(environment, "PORT", 65_535),
    drainTimeoutMs: positiveInteger(environment, "DRAIN_TIMEOUT_MS", 60_000),
    dependencyTimeoutMs: positiveInteger(
      environment,
      "DEPENDENCY_TIMEOUT_MS",
      10_000,
    ),
    dependencies,
    sourceUrl: required(environment, "SOURCE_URL"),
    sourceRevision: required(environment, "SOURCE_REVISION"),
    testWorkEnabled:
      nodeEnvironment === "test" &&
      optional(environment, "TEST_WORK_ENABLED") === "1",
  });
};

export const loadRuntimeConfig = (): RuntimeConfig =>
  parseRuntimeConfig(process.env);
