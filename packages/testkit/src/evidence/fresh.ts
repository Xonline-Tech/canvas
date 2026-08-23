import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { z } from "zod";
import { EvidenceError } from "./errors";
import { artifactProof } from "./files";
import { runCommand } from "./git";
import type { commandEvidenceSchema } from "./receipt-types";

export type CommandEvidence = z.infer<typeof commandEvidenceSchema>;

export type FreshOptions = {
  readonly executionRoot: string;
  readonly toolRoot: string;
  readonly attemptDir: string;
  readonly cacheRoot: string;
  readonly homeRoot: string;
  readonly commandIndex: number;
  readonly argv: readonly string[];
  readonly taskStartedAtUtc: string;
  readonly inheritedPath?: string;
  readonly timeoutMs?: number;
};

const cacheNames = ["bun", "turbo", "browser", "test"] as const;

const processProxy = (): NodeJS.ProcessEnv => {
  const environment: NodeJS.ProcessEnv = {};
  for (const name of [
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "http_proxy",
    "https_proxy",
  ]) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = value;
  }
  return environment;
};

export const runFresh = (options: FreshOptions): CommandEvidence => {
  const cacheRoot = resolve(options.cacheRoot, String(options.commandIndex));
  rmSync(cacheRoot, { force: true, recursive: true });
  const parsedCaches = {
    bun: join(cacheRoot, "bun"),
    turbo: join(cacheRoot, "turbo"),
    browser: join(cacheRoot, "browser"),
    test: join(cacheRoot, "test"),
  };
  for (const name of cacheNames)
    mkdirSync(parsedCaches[name], { recursive: true });
  const startedAtUtc = new Date().toISOString();
  if (Date.parse(startedAtUtc) < Date.parse(options.taskStartedAtUtc)) {
    throw new EvidenceError("freshness", "command started before the task");
  }
  const command = options.argv[0];
  if (command === undefined)
    throw new EvidenceError("boundary", "mandatory argv is empty");
  const verifiedBunDirectory = resolve(
    options.toolRoot,
    ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline",
  );
  const verifiedBun = resolve(verifiedBunDirectory, "bun");
  const verifiedBinDirectory = join(cacheRoot, "verified-bin");
  mkdirSync(verifiedBinDirectory, { recursive: true });
  const wrappers = {
    bun: '#!/bin/sh\nexec "$BUN_EXE" "$@"\n',
    bunx: '#!/bin/sh\nexec "$BUN_EXE" x "$@"\n',
  } as const;
  for (const [name, contents] of Object.entries(wrappers)) {
    const path = join(verifiedBinDirectory, name);
    writeFileSync(path, contents, { flag: "wx" });
    chmodSync(path, 0o755);
  }
  const { PATH: processPath = "" } = process.env;
  const inheritedPath = options.inheritedPath ?? processPath;
  const commandOptions = {
    env: {
      BUN_EXE: verifiedBun,
      BUN_INSTALL_CACHE_DIR: parsedCaches.bun,
      TURBO_CACHE_DIR: parsedCaches.turbo,
      PLAYWRIGHT_BROWSERS_PATH: parsedCaches.browser,
      TEST_CACHE_DIR: parsedCaches.test,
      TESTCONTAINERS_RYUK_DISABLED: "true",
      TESTCONTAINERS_REUSE_ENABLE: "false",
      TASK3_DOCKER_LIFECYCLE: "explicit-label-reaper-v1",
      RYUK_CONTAINER_IMAGE:
        "testcontainers/ryuk:0.12.0@sha256:dd3f023a6ed7015b3f95a49ccd65a2daf0c56e681422c12952b19a810dfa6298",
      TURBO_FORCE: "true",
      TURBO_TOKEN: "",
      TURBO_TEAM: "",
      HOME: options.homeRoot,
      PATH: `${verifiedBinDirectory}:${verifiedBunDirectory}:${inheritedPath}`,
      GIT_CONFIG_COUNT: "4",
      GIT_CONFIG_KEY_0: "protocol.file.allow",
      GIT_CONFIG_VALUE_0: "never",
      GIT_CONFIG_KEY_1: "protocol.http.allow",
      GIT_CONFIG_VALUE_1: "never",
      GIT_CONFIG_KEY_2: "protocol.https.allow",
      GIT_CONFIG_VALUE_2: "never",
      GIT_CONFIG_KEY_3: "protocol.ssh.allow",
      GIT_CONFIG_VALUE_3: "never",
      ...processProxy(),
    },
    ...(options.timeoutMs === undefined
      ? {}
      : { timeoutMs: options.timeoutMs }),
  };
  const runtime = runCommand(
    options.executionRoot,
    verifiedBun,
    ["--version"],
    commandOptions,
  );
  if (
    runtime.exitCode !== 0 ||
    runtime.timedOut ||
    runtime.signal !== null ||
    runtime.stdout.trim() !== "1.2.21"
  ) {
    throw new EvidenceError("freshness", "verified Bun runtime drifted");
  }
  const result = runCommand(
    options.executionRoot,
    command === "bun" ? verifiedBun : command,
    options.argv.slice(1),
    commandOptions,
  );
  const output = `${result.stdout}${result.stderr}`;
  const artifactName = `command-${options.commandIndex}.log`;
  const artifactPath = resolve(options.attemptDir, artifactName);
  mkdirSync(options.attemptDir, { recursive: true });
  writeFileSync(
    artifactPath,
    `${output}\n[evidence] bunPath=${verifiedBun} bunVersion=${runtime.stdout.trim()}\n[evidence] command=${options.commandIndex} exit=${result.exitCode} timeout=${result.timedOut} signal=${result.signal ?? "none"}\n`,
    { flag: "wx" },
  );
  const artifact = artifactProof(options.attemptDir, artifactName);
  const endedAtUtc = new Date().toISOString();
  if (/cache hit|remote cache|FULL TURBO/i.test(output)) {
    throw new EvidenceError(
      "freshness",
      "cache hit detected in mandatory command output",
    );
  }
  return {
    argv: [...options.argv],
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    signal: result.signal,
    startedAtUtc,
    endedAtUtc,
    artifact,
    cache: {
      ...parsedCaches,
      remoteDisabled: true,
      forceExecution: true,
      localHits: [],
      remoteHits: [],
    },
  };
};
