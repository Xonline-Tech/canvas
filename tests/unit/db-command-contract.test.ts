import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");

test("migrations-only integration command selects migration cases only", () => {
  // Given
  const temporaryRoot = mkdtempSync(join(tmpdir(), "canvas-migrations-only-"));
  const binaryDirectory = resolve(temporaryRoot, "bin");
  const argvPath = resolve(temporaryRoot, "argv.txt");
  mkdirSync(binaryDirectory);
  writeFileSync(
    resolve(binaryDirectory, "bun"),
    `#!/bin/sh\nprintf '%s\\n' "$*" > "${argvPath}"\n`,
  );
  chmodSync(resolve(binaryDirectory, "bun"), 0o755);

  try {
    // When
    const result = spawnSync(
      "sh",
      [
        "scripts/test-integration.sh",
        "--filter",
        "@canvas/db",
        "--migrations-only",
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { PATH: `${binaryDirectory}:/usr/bin:/bin` },
      },
    );

    // Then
    expect(result.status).toBe(0);
    const argv = readFileSync(argvPath, "utf8");
    expect(argv).toContain("--test-name-pattern");
    expect(argv).toContain("failed migration");
    expect(argv).not.toContain("db-boundaries.test.ts");
  } finally {
    rmSync(temporaryRoot, { force: true, recursive: true });
  }
});
