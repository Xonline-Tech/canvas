import { expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { ThirdPartyError } from "../../scripts/third-party/errors";
import { loadPinnedGitSource } from "../../scripts/third-party/git-source";
import { readManifest } from "../../scripts/third-party/manifest";
import { verifyThirdParty } from "../../scripts/third-party/verify";
import {
  createThirdPartyFixture,
  sourceAdapter,
  sourceSnapshot,
} from "./third-party-fixture";

const expectedConsumers = [
  7, 8, 9, 13, 14, 15, 16, 17, 18, 19, 25, 26, 27, 29, 30, 31, 32, 37, 38, 40,
  41, 42, 43, 44, 48, 52, 54, 55, 59, 65,
] as const;

test("Git source uses canonical git and a fixed minimal environment", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const temporaryParent = mkdtempSync(resolve(tmpdir(), "canonical-git-"));
  let executable = "";
  let environment: NodeJS.ProcessEnv = {};

  // When
  await expect(
    loadPinnedGitSource(readManifest(fixture.root), {
      temporaryParent,
      runner: (command) => {
        executable = command.executable;
        environment = command.environment;
        throw new ThirdPartyError("captured");
      },
    }),
  ).rejects.toThrow("captured");

  // Then
  const { PATH: executablePath, XDG_CONFIG_HOME: configHome } = environment;
  expect(executable).toBe("/usr/bin/git");
  expect(executablePath).toBe("/usr/bin:/bin");
  expect(configHome).toStartWith(temporaryParent);
  const proxyKeys = new Set([
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
    "NO_PROXY",
    "no_proxy",
  ]);
  const fixedKeys = Object.keys(environment).filter(
    (name) => !proxyKeys.has(name),
  );
  expect(fixedKeys.sort()).toEqual([
    "GIT_CONFIG_GLOBAL",
    "GIT_CONFIG_NOSYSTEM",
    "HOME",
    "LANG",
    "LC_ALL",
    "PATH",
    "XDG_CACHE_HOME",
    "XDG_CONFIG_HOME",
  ]);
  rmSync(temporaryParent, { recursive: true });
  fixture.cleanup();
});

test("verifier binds source authority to the contained hashed plan", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const snapshot = sourceSnapshot(fixture.root);
  const planPath = resolve(
    fixture.root,
    ".omo/plans/ai-infinite-canvas-platform.md",
  );
  writeFileSync(
    planPath,
    readFileSync(planPath, "utf8").replace(
      "https://github.com/Xonline-Tech/infinite-canvas.git",
      "https://example.invalid/drift.git",
    ),
  );

  // When / Then
  await expect(
    verifyThirdParty(fixture.root, sourceAdapter(snapshot)),
  ).rejects.toThrow("plan");
  fixture.cleanup();
});

test("manifest uses AGPL-3.0-only and the exact plan consumer union", () => {
  // Given
  const fixture = createThirdPartyFixture();

  // When
  const manifest = readManifest(fixture.root);
  const consumers = [
    ...new Set(manifest.entries.flatMap((entry) => entry.consumer_task_ids)),
  ].sort((left, right) => left - right);

  // Then
  expect(manifest.license_conclusion).toBe("AGPL-3.0-only");
  expect(consumers).toEqual(expectedConsumers);
  expect(consumers).not.toContain(77);
  fixture.cleanup();
});

for (const level of ["manifest", "vendor-root", "intermediate"] as const) {
  test(`verifier rejects ${level} symbolic links before reading bytes`, async () => {
    // Given
    const fixture = createThirdPartyFixture();
    const snapshot = sourceSnapshot(fixture.root);
    replaceWithSymlink(fixture.root, level);

    // When / Then
    await expect(
      verifyThirdParty(fixture.root, sourceAdapter(snapshot)),
    ).rejects.toThrow("symbolic link");
    fixture.cleanup();
  });
}

test("Git fetch retries transient TLS termination only", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const temporaryParent = mkdtempSync(resolve(tmpdir(), "git-retry-"));
  let fetches = 0;
  const delays: number[] = [];

  // When
  await expect(
    loadPinnedGitSource(readManifest(fixture.root), {
      temporaryParent,
      sleep: async (milliseconds) => {
        delays.push(milliseconds);
      },
      runner: async (command) => {
        if (command.arguments.includes("fetch")) {
          fetches += 1;
          throw new ThirdPartyError(
            fetches === 1 ? "GnuTLS connection terminated" : "post-retry stop",
          );
        }
        return {
          stdout: Buffer.alloc(0),
          stderr: "",
          exitCode: 0,
          signal: null,
          timedOut: false,
        };
      },
    }),
  ).rejects.toThrow("post-retry stop");

  // Then
  expect(fetches).toBe(2);
  expect(delays).toEqual([100]);
  rmSync(temporaryParent, { recursive: true });
  fixture.cleanup();
});

test("Git fetch does not retry identity or authentication failures", async () => {
  // Given
  const fixture = createThirdPartyFixture();
  const temporaryParent = mkdtempSync(resolve(tmpdir(), "git-no-retry-"));
  let fetches = 0;

  // When
  await expect(
    loadPinnedGitSource(readManifest(fixture.root), {
      temporaryParent,
      sleep: async () => undefined,
      runner: async (command) => {
        if (command.arguments.includes("fetch")) {
          fetches += 1;
          throw new ThirdPartyError("authentication failed");
        }
        return {
          stdout: Buffer.alloc(0),
          stderr: "",
          exitCode: 0,
          signal: null,
          timedOut: false,
        };
      },
    }),
  ).rejects.toThrow("authentication failed");

  // Then
  expect(fetches).toBe(1);
  rmSync(temporaryParent, { recursive: true });
  fixture.cleanup();
});

const replaceWithSymlink = (
  root: string,
  level: "manifest" | "vendor-root" | "intermediate",
): void => {
  const outside = mkdtempSync(resolve(tmpdir(), "third-party-outside-"));
  if (level === "manifest") {
    const path = resolve(root, "THIRD_PARTY.yml");
    cpSync(path, resolve(outside, "THIRD_PARTY.yml"));
    rmSync(path);
    symlinkSync(resolve(outside, "THIRD_PARTY.yml"), path);
    return;
  }
  const path =
    level === "vendor-root"
      ? resolve(root, "vendor/reference/infinite-canvas")
      : resolve(root, "vendor/reference/infinite-canvas/web/src/services");
  const moved = resolve(outside, "moved");
  mkdirSync(outside, { recursive: true });
  renameSync(path, moved);
  symlinkSync(moved, path);
};
