import { expect, test } from "bun:test";
import { inspect } from "node:util";
import {
  MasterKeyInputSchema,
  parseApiConfig,
  parseCollabConfig,
  parseWebConfig,
  parseWorkerConfig,
} from "../../packages/config/src/index";
import { REDACTION_MARKER } from "../../packages/contracts/src/index";

const plaintextMasterKey = Buffer.alloc(32, 7).toString("base64");
const plaintextSessionSecret = "session-secret-that-is-at-least-32-bytes";
const plaintextStorageSecret = "storage-secret-that-is-at-least-32-bytes";

const serverInput = {
  NODE_ENV: "production",
  LOG_LEVEL: "info",
  PORT: "4100",
  PUBLIC_ORIGIN: "https://api.canvas.example",
  DATABASE_URL: "postgresql://canvas:password@db:5432/canvas",
  VALKEY_URL: "rediss://cache:6379",
  STORAGE_ENDPOINT: "https://storage.canvas.example",
  STORAGE_REGION: "us-east-1",
  STORAGE_BUCKET: "canvas-assets",
  STORAGE_ACCESS_KEY_ID: "canvas-access-key-id-0123456789abcdef",
  STORAGE_SECRET_ACCESS_KEY: plaintextStorageSecret,
  MASTER_KEY: plaintextMasterKey,
  SESSION_SECRET: plaintextSessionSecret,
  WORKER_CONCURRENCY: "8",
  UNRELATED_HOST_VALUE: "discard-me",
} as const;

test("@canvas/config parses production-like web, api, collab, and worker records", () => {
  // Given
  const webInput = {
    APP_ENV: "production",
    APP_ORIGIN: "https://canvas.example",
    API_ORIGIN: "https://api.canvas.example",
    COLLAB_ORIGIN: "wss://collab.canvas.example",
    UNRELATED_HOST_VALUE: "discard-me",
  };

  // When
  const web = parseWebConfig(webInput);
  const api = parseApiConfig(serverInput);
  const collab = parseCollabConfig({
    ...serverInput,
    PUBLIC_ORIGIN: "wss://collab.canvas.example",
  });
  const worker = parseWorkerConfig(serverInput);

  // Then
  expect(web.ok && web.value.kind).toBe("web");
  expect(api.ok && api.value.kind).toBe("api");
  expect(collab.ok && collab.value.kind).toBe("collab");
  expect(worker.ok && worker.value.kind).toBe("worker");
  expect(web.ok && "UNRELATED_HOST_VALUE" in web.value).toBe(false);
  expect(worker.ok && worker.value.workerConcurrency).toBe(8);
  expect(web.ok && Object.isFrozen(web.value)).toBe(true);
  expect(api.ok && Object.isFrozen(api.value)).toBe(true);
});

test("@canvas/config returns typed redacted issues for missing and invalid values", () => {
  // Given
  const { MASTER_KEY: _, ...withoutMasterKey } = serverInput;

  // When
  const missing = parseApiConfig(withoutMasterKey);
  const invalidDatabase = parseApiConfig({
    ...serverInput,
    DATABASE_URL: "https://db.example",
  });
  const unknownRole = parseApiConfig({ ...serverInput, LOG_LEVEL: "verbose" });

  // Then
  expect(missing).toEqual({
    ok: false,
    error: {
      kind: "invalid_config",
      issues: [{ path: ["MASTER_KEY"], code: "missing" }],
    },
  });
  expect(invalidDatabase.ok).toBe(false);
  expect(unknownRole.ok).toBe(false);
  expect(JSON.stringify([missing, invalidDatabase, unknownRole])).not.toContain(
    plaintextMasterKey,
  );
});

test("@canvas/config permits localhost insecure URLs only outside production", () => {
  // Given
  const local = {
    APP_ENV: "development",
    APP_ORIGIN: "http://localhost:5173",
    API_ORIGIN: "http://localhost:4100",
    COLLAB_ORIGIN: "ws://localhost:4101",
  };

  // When / Then
  expect(parseWebConfig(local).ok).toBe(true);
  expect(parseWebConfig({ ...local, APP_ENV: "production" }).ok).toBe(false);
  expect(
    parseWebConfig({ ...local, API_ORIGIN: "http://api.example" }).ok,
  ).toBe(false);
  expect(
    parseApiConfig({
      ...serverInput,
      PUBLIC_ORIGIN: "http://api.canvas.example",
    }).ok,
  ).toBe(false);
  expect(
    parseApiConfig({
      ...serverInput,
      STORAGE_ENDPOINT: "http://storage.canvas.example",
    }).ok,
  ).toBe(false);
  expect(
    parseApiConfig({
      ...serverInput,
      NODE_ENV: "development",
      PUBLIC_ORIGIN: "http://localhost:4100",
      STORAGE_ENDPOINT: "http://localhost:9000",
    }).ok,
  ).toBe(true);
});

test("@canvas/config redacts transformed secrets and preserves input", () => {
  // Given
  const input = { ...serverInput };
  const before = JSON.stringify(input);

  // When
  const result = parseApiConfig(input);

  // Then
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(String(result.value.masterKey)).toBe(REDACTION_MARKER);
    expect(JSON.stringify(result.value)).not.toContain(plaintextMasterKey);
    expect(JSON.stringify(result.value)).not.toContain(plaintextSessionSecret);
    expect(JSON.stringify(result.value)).not.toContain(plaintextStorageSecret);
    expect(inspect(result.value)).not.toContain(plaintextMasterKey);
    expect(result.value.masterKey.reveal()).toBe(plaintextMasterKey);
  }
  expect(JSON.stringify(input)).toBe(before);
});

test("@canvas/config never leaks invalid secret bytes through errors or unknown keys", () => {
  // Given
  const invalidSecret = "super-sensitive-but-invalid-master-key";
  const input = {
    ...serverInput,
    MASTER_KEY: invalidSecret,
    UNKNOWN_SECRET: invalidSecret,
  };

  // When
  const result = parseWorkerConfig(input);
  const secretError = MasterKeyInputSchema.safeParse(invalidSecret);
  const surfaces = [
    String(result),
    JSON.stringify(result),
    inspect(result),
    String(secretError.success ? "unexpected success" : secretError.error),
  ];

  // Then
  expect(result.ok).toBe(false);
  for (const surface of surfaces) expect(surface).not.toContain(invalidSecret);
});
