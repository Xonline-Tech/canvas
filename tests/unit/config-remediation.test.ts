import { expect, test } from "bun:test";
import { format, inspect } from "node:util";
import { SecretValue } from "@canvas/contracts";
import {
  MasterKeyInputSchema,
  parseApiConfig,
  parseWebConfig,
  parseWorkerConfig,
  SessionSecretInputSchema,
  StorageSecretInputSchema,
} from "../../packages/config/src/index";
import { REDACTION_MARKER } from "../../packages/contracts/src/index";

const databaseUrl = "postgresql://db-user:db-password@db:5432/canvas";
const valkeyUrl = "rediss://cache-user:cache-password@cache:6379";
const storageAccessKeyId = "AKIA0123456789ABCDEF";
const storageSecret = "storage-secret-0123456789abcdefghijklmnop";
const sessionSecret = "session-secret-0123456789abcdefghijklmnop";
const masterKey = Buffer.alloc(32, 11).toString("base64");

const validServerInput = {
  NODE_ENV: "production",
  LOG_LEVEL: "info",
  PORT: "4100",
  PUBLIC_ORIGIN: "https://api.canvas.example",
  DATABASE_URL: databaseUrl,
  VALKEY_URL: valkeyUrl,
  STORAGE_ENDPOINT: "https://storage.canvas.example",
  STORAGE_REGION: "us-east-1",
  STORAGE_BUCKET: "canvas-assets",
  STORAGE_ACCESS_KEY_ID: storageAccessKeyId,
  STORAGE_SECRET_ACCESS_KEY: storageSecret,
  MASTER_KEY: masterKey,
  SESSION_SECRET: sessionSecret,
  WORKER_CONCURRENCY: "8",
} as const;

test("@canvas/config remediation redacts every credential-bearing output surface", () => {
  // Given
  const result = parseApiConfig(validServerInput);

  // When
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const error = new Error("config failed", { cause: result.value.databaseUrl });
  const surfaces = [
    JSON.stringify(result.value),
    String(result.value.databaseUrl),
    `${result.value.valkeyUrl}`,
    inspect(result.value),
    Bun.inspect(result.value),
    format("%o", result.value),
    JSON.stringify({ ...result.value }),
    inspect(Object.getOwnPropertyDescriptors(result.value)),
    inspect(error),
    JSON.stringify(error),
    inspect({ ...result.value.databaseUrl }),
  ];

  // Then
  expect(result.value.databaseUrl).toBeInstanceOf(SecretValue);
  expect(result.value.valkeyUrl).toBeInstanceOf(SecretValue);
  expect(result.value.storageAccessKeyId).toBeInstanceOf(SecretValue);
  expect(result.value.databaseUrl.reveal()).toBe(databaseUrl);
  expect(result.value.valkeyUrl.reveal()).toBe(valkeyUrl);
  expect(result.value.storageAccessKeyId.reveal()).toBe(storageAccessKeyId);
  for (const surface of surfaces) {
    expect(surface).not.toContain("db-password");
    expect(surface).not.toContain("cache-password");
    expect(surface).not.toContain(storageAccessKeyId);
  }
  expect(surfaces.some((surface) => surface.includes(REDACTION_MARKER))).toBe(
    true,
  );
});

test("@canvas/config remediation keeps typed errors and public URLs credential-free", () => {
  // Given
  const credentialedPublic = "https://user:password@api.canvas.example";
  const invalidDatabase = "https://db-user:db-password@db.example/canvas";

  // When
  const server = parseApiConfig({
    ...validServerInput,
    DATABASE_URL: invalidDatabase,
  });
  const publicServer = parseApiConfig({
    ...validServerInput,
    PUBLIC_ORIGIN: credentialedPublic,
  });
  const storageServer = parseApiConfig({
    ...validServerInput,
    STORAGE_ENDPOINT: "https://user:password@storage.canvas.example",
  });
  const web = parseWebConfig({
    APP_ENV: "production",
    APP_ORIGIN: credentialedPublic,
    API_ORIGIN: "https://api.canvas.example",
    COLLAB_ORIGIN: "wss://collab.canvas.example",
  });

  // Then
  expect(server.ok).toBe(false);
  expect(publicServer.ok).toBe(false);
  expect(storageServer.ok).toBe(false);
  expect(web.ok).toBe(false);
  for (const surface of [
    JSON.stringify(server),
    inspect(server),
    JSON.stringify(publicServer),
    JSON.stringify(storageServer),
    JSON.stringify(web),
  ]) {
    expect(surface).not.toContain("db-password");
    expect(surface).not.toContain("password@api");
  }
});

test("@canvas/config remediation enforces printable ASCII secret byte bounds", () => {
  // Given
  const invalidSecrets = [
    "x".repeat(31),
    "x".repeat(257),
    `${"x".repeat(31)} `,
    `${"x".repeat(31)}\n`,
    `${"x".repeat(31)}é`,
    `${"x".repeat(31)}\u007f`,
  ];

  // When / Then
  for (const secret of invalidSecrets) {
    expect(SessionSecretInputSchema.safeParse(secret).success).toBe(false);
    expect(StorageSecretInputSchema.safeParse(secret).success).toBe(false);
  }
  expect(SessionSecretInputSchema.safeParse("!".repeat(32)).success).toBe(true);
  expect(SessionSecretInputSchema.safeParse("~".repeat(256)).success).toBe(
    true,
  );
  expect(MasterKeyInputSchema.safeParse(masterKey).success).toBe(true);
  expect(
    MasterKeyInputSchema.safeParse(masterKey.replaceAll("=", "")).success,
  ).toBe(false);
});

test("@canvas/config remediation parses only canonical decimal port and concurrency strings", () => {
  // Given
  const invalidNumbers = [" 8", "+8", "8.0", "8e0", "08", "-8", "0"];

  // When / Then
  for (const value of invalidNumbers) {
    expect(
      parseWorkerConfig({ ...validServerInput, WORKER_CONCURRENCY: value }).ok,
    ).toBe(false);
    expect(parseApiConfig({ ...validServerInput, PORT: value }).ok).toBe(false);
  }
  expect(parseApiConfig({ ...validServerInput, PORT: "65535" }).ok).toBe(true);
  expect(
    parseWorkerConfig({ ...validServerInput, WORKER_CONCURRENCY: "128" }).ok,
  ).toBe(true);
  expect(parseApiConfig({ ...validServerInput, PORT: "65536" }).ok).toBe(false);
  expect(
    parseWorkerConfig({ ...validServerInput, WORKER_CONCURRENCY: "129" }).ok,
  ).toBe(false);
});

test("@canvas/config remediation permits insecure localhost only in development", () => {
  // Given
  const localWeb = {
    APP_ORIGIN: "http://localhost:5173",
    API_ORIGIN: "http://localhost:4100",
    COLLAB_ORIGIN: "ws://localhost:4101",
  } as const;
  const localServer = {
    ...validServerInput,
    PUBLIC_ORIGIN: "http://localhost:4100",
    STORAGE_ENDPOINT: "http://localhost:9000",
  } as const;

  // When / Then
  expect(parseWebConfig({ ...localWeb, APP_ENV: "development" }).ok).toBe(true);
  expect(parseWebConfig({ ...localWeb, APP_ENV: "test" }).ok).toBe(false);
  expect(parseWebConfig({ ...localWeb, APP_ENV: "production" }).ok).toBe(false);
  expect(parseApiConfig({ ...localServer, NODE_ENV: "development" }).ok).toBe(
    true,
  );
  expect(parseApiConfig({ ...localServer, NODE_ENV: "test" }).ok).toBe(false);
});
