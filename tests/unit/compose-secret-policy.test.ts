import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const verifiedBun = resolve(
  root,
  ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
);

const validateMutation = (value: string) =>
  spawnSync(
    verifiedBun,
    ["scripts/compose-validate.ts", "--inject-env", value],
    {
      cwd: root,
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin" },
    },
  );

test("Compose validation rejects injected non-file secret environment keys", () => {
  // Given
  const mutation = `SESSION_SECRET=\${SESSION_SECRET_INJECTED:-adversarial-secret}`;

  // When
  const result = validateMutation(mutation);

  // Then
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("secret-like environment key");
  expect(result.stderr).not.toContain("adversarial-secret");
});

for (const mutation of [
  "API_TOKEN=adversarial-token",
  "PROVIDER_API_KEY=adversarial-key",
  "MINIO_ROOT_USER=adversarial-user",
  "DATABASE_URL=postgres://user:password@postgres/canvas",
]) {
  test(`Compose validation rejects secret mutation ${mutation.split("=")[0]}`, () => {
    // Given / When
    const result = validateMutation(mutation);

    // Then
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("environment key");
  });
}

test("Compose validation rejects credentials in nonsecret endpoint keys", () => {
  // Given / When
  const result = validateMutation(
    "STORAGE_ENDPOINT=https://user:password@s3.example.invalid",
  );

  // Then
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("credential-bearing URL");
});

test("Compose validation rejects secret-file path traversal", () => {
  // Given
  const mutation = "SESSION_SECRET_FILE=../../etc/passwd";

  // When
  const result = validateMutation(mutation);

  // Then
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("secret file path");
});

for (const path of [
  "relative/secret",
  "/tmp/secret",
  "/run/secrets/../secret",
]) {
  test(`Compose validation rejects secret-file path ${path}`, () => {
    // Given / When
    const result = validateMutation(`SESSION_SECRET_FILE=${path}`);

    // Then
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("secret file path");
  });
}

test("Compose validation permits injected file-based secret configuration", () => {
  // Given
  const mutation = "SESSION_SECRET_FILE=/run/secrets/session_secret";

  // When
  const result = validateMutation(mutation);

  // Then
  expect(result.status).toBe(0);
});
