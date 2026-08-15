import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const sha256 = (path: string) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
const run = (
  command: string,
  arguments_: readonly string[],
  cwd: string,
  path: string,
) =>
  spawnSync(command, arguments_, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, PATH: path },
  });

test("rejects a mutable workspace dependency", () => {
  expect(
    spawnSync("node", [
      "scripts/check-workspace.mjs",
      "tests/tooling/fixtures/malformed-workspace",
    ]).status,
  ).toBe(1);
});

test("uses the verified Bun from nested workspaces despite PATH shadowing", () => {
  // Given
  const fixture = mkdtempSync(join(tmpdir(), "canvas-wrapper-"));
  const fakeBin = join(fixture, "bin");
  mkdirSync(fakeBin);
  writeFileSync(
    join(fakeBin, "bun"),
    "#!/bin/sh\nprintf '%s\\n' '0.0.0-fake'\n",
  );
  chmodSync(join(fakeBin, "bun"), 0o755);

  // When
  const result = run(
    "sh",
    [join(root, "scripts/with-verified-bun.sh"), "--version"],
    join(root, "apps/api"),
    `${fakeBin}:${process.env.PATH}`,
  );

  // Then
  expect(result.status).toBe(0);
  expect(result.stdout.trim()).toBe("1.2.21");
  rmSync(fixture, { force: true, recursive: true });
});

test("recovers corrupted archives and stale Bun binaries atomically", () => {
  // Given
  const fixture = mkdtempSync(join(tmpdir(), "canvas-bootstrap-"));
  const trustedArchive = join(root, ".toolchain/bun-linux-x64-baseline.zip");
  mkdirSync(join(fixture, "scripts"), { recursive: true });
  mkdirSync(join(fixture, ".toolchain"), { recursive: true });
  cpSync(
    join(root, "scripts/bootstrap-toolchain.sh"),
    join(fixture, "scripts/bootstrap-toolchain.sh"),
  );
  cpSync(
    join(root, "toolchain.lock.json"),
    join(fixture, "toolchain.lock.json"),
  );
  writeFileSync(
    join(fixture, ".toolchain/bun-linux-x64-baseline.zip"),
    "partial archive",
  );
  writeFileSync(
    join(fixture, ".toolchain/bun-linux-x64-baseline.zip.part"),
    "stale partial archive",
  );
  const fakeBin = join(fixture, "bin");
  mkdirSync(fakeBin);
  writeFileSync(
    join(fakeBin, "curl"),
    '#!/bin/sh\nfor argument do destination=$argument; done\ncp "$TASK1_TRUSTED_ARCHIVE" "$destination"\n',
  );
  chmodSync(join(fakeBin, "curl"), 0o755);
  const path = `${fakeBin}:${process.env.PATH}`;

  // When
  const recovered = spawnSync(
    "sh",
    ["scripts/bootstrap-toolchain.sh", "--verify-only"],
    {
      cwd: fixture,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: path,
        TASK1_TRUSTED_ARCHIVE: trustedArchive,
      },
    },
  );
  const binary = join(
    fixture,
    ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
  );
  writeFileSync(
    binary,
    `#!/bin/sh\ntouch ${join(fixture, "stale-binary-ran")}\nprintf '%s\\n' '1.2.21'\n`,
  );
  chmodSync(binary, 0o755);
  const replaced = spawnSync(
    "sh",
    ["scripts/bootstrap-toolchain.sh", "--verify-only"],
    {
      cwd: fixture,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: path,
        TASK1_TRUSTED_ARCHIVE: trustedArchive,
      },
    },
  );

  // Then
  expect(recovered.status).toBe(0);
  expect(replaced.status).toBe(0);
  expect(existsSync(join(fixture, "stale-binary-ran"))).toBe(false);
  expect(
    existsSync(join(fixture, ".toolchain/bun-linux-x64-baseline.zip.part")),
  ).toBe(false);
  expect(
    spawnSync(binary, ["--version"], { encoding: "utf8" }).stdout.trim(),
  ).toBe("1.2.21");
  expect(sha256(join(fixture, ".toolchain/bun-linux-x64-baseline.zip"))).toBe(
    sha256(trustedArchive),
  );
  expect(sha256(binary)).toBe(
    "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
  );
  rmSync(fixture, { force: true, recursive: true });
});
