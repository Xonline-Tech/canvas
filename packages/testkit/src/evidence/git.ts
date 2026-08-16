import { spawnSync } from "node:child_process";
import { EvidenceError } from "./errors";

export type CommandResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly signal: string | null;
};

export type CommandOptions = {
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
};

export type StatusEntry = {
  readonly path: string;
  readonly status: string;
};

const commandTimeoutMs = 900_000;
const gitTimeoutMs = 30_000;

const isTimeoutError = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ETIMEDOUT";

export const runCommand = (
  cwd: string,
  command: string,
  arguments_: readonly string[],
  options: CommandOptions = {},
): CommandResult => {
  const timeoutMs = options.timeoutMs ?? commandTimeoutMs;
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > commandTimeoutMs
  ) {
    throw new EvidenceError(
      "boundary",
      `invalid command timeout: ${timeoutMs}`,
    );
  }
  const result = spawnSync(command, arguments_, {
    cwd,
    encoding: "utf8",
    env:
      options.env === undefined
        ? process.env
        : { ...process.env, ...options.env },
    killSignal: "SIGTERM",
    timeout: timeoutMs,
  });
  const timedOut = isTimeoutError(result.error);
  if (result.error !== undefined && !timedOut) {
    throw new EvidenceError("git", `failed to start ${command}`, {
      cause: result.error,
    });
  }
  return {
    exitCode: result.status ?? 124,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    timedOut,
    signal: result.signal,
  };
};

export const git = (cwd: string, arguments_: readonly string[]): string => {
  const result = runCommand(cwd, "git", arguments_, {
    env: { GIT_OPTIONAL_LOCKS: "0" },
    timeoutMs: gitTimeoutMs,
  });
  if (result.timedOut || result.signal !== null || result.exitCode !== 0) {
    throw new EvidenceError(
      "git",
      `git ${arguments_.join(" ")} failed: timeout=${result.timedOut} signal=${result.signal ?? "none"} ${result.stderr.trim()}`,
    );
  }
  return result.stdout.trim();
};

export const statusEntries = (cwd: string): readonly StatusEntry[] => {
  const result = runCommand(
    cwd,
    "git",
    ["status", "--porcelain=v1", "--untracked-files=all"],
    {
      env: { GIT_OPTIONAL_LOCKS: "0" },
      timeoutMs: gitTimeoutMs,
    },
  );
  if (result.timedOut || result.signal !== null || result.exitCode !== 0) {
    throw new EvidenceError(
      "git",
      `git status failed: ${result.stderr.trim()}`,
    );
  }
  return result.stdout
    .trimEnd()
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => ({ status: line.slice(0, 2), path: line.slice(3) }));
};
