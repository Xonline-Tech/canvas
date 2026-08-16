import { spawn } from "node:child_process";
import { GitProcessError, ThirdPartySignalError } from "./errors";

export type GitCommand = {
  readonly executable: string;
  readonly arguments: readonly string[];
  readonly cwd: string;
  readonly environment: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
};

export type GitCommandResult = {
  readonly stdout: Buffer;
  readonly stderr: string;
  readonly exitCode: number;
  readonly signal: NodeJS.Signals | null;
  readonly timedOut: boolean;
};

export type CommandRunner = (command: GitCommand) => Promise<GitCommandResult>;

const killGroup = (pid: number, signal: NodeJS.Signals): void => {
  try {
    process.kill(-pid, signal);
  } catch (error) {
    if (
      !(error instanceof Error && "code" in error && error.code === "ESRCH")
    ) {
      throw error;
    }
  }
};

const MAX_OUTPUT = 2 * 1024 * 1024;

export const runGitCommand: CommandRunner = (command) =>
  new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.arguments, {
      cwd: command.cwd,
      detached: true,
      env: command.environment,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let outputSize = 0;
    let timedOut = false;
    let aborted = false;
    let escalation: ReturnType<typeof setTimeout> | undefined;
    const terminate = (): void => {
      if (child.pid === undefined) return;
      killGroup(child.pid, "SIGTERM");
      escalation = setTimeout(() => killGroup(child.pid ?? 0, "SIGKILL"), 500);
    };
    const collect = (target: Buffer[], chunk: Buffer): void => {
      outputSize += chunk.byteLength;
      if (outputSize > MAX_OUTPUT) {
        if (child.pid !== undefined) killGroup(child.pid, "SIGKILL");
        reject(new GitProcessError("Git command output exceeded limit", false));
        return;
      }
      target.push(chunk);
    };
    child.stdout.on("data", (chunk: Buffer) => collect(stdout, chunk));
    child.stderr.on("data", (chunk: Buffer) => collect(stderr, chunk));
    const timeout = setTimeout(() => {
      timedOut = true;
      terminate();
    }, command.timeoutMs);
    const abort = (): void => {
      aborted = true;
      terminate();
    };
    command.signal?.addEventListener("abort", abort, { once: true });
    child.once("error", (error) => {
      clearTimeout(timeout);
      if (escalation !== undefined) clearTimeout(escalation);
      reject(
        new GitProcessError(
          `cannot start canonical Git: ${error.message}`,
          false,
        ),
      );
    });
    child.once("close", (exitCode, signal) => {
      clearTimeout(timeout);
      if (escalation !== undefined) clearTimeout(escalation);
      command.signal?.removeEventListener("abort", abort);
      if (aborted) {
        const reason = command.signal?.reason;
        reject(
          reason instanceof ThirdPartySignalError
            ? reason
            : new GitProcessError("Git command aborted", false),
        );
        return;
      }
      resolve({
        stdout: Buffer.concat(stdout),
        stderr: Buffer.concat(stderr).toString("utf8"),
        exitCode: exitCode ?? 1,
        signal,
        timedOut,
      });
    });
  });

export const successfulOutput = (result: GitCommandResult): Buffer => {
  if (result.exitCode === 0 && result.signal === null && !result.timedOut) {
    return result.stdout;
  }
  const transient =
    result.timedOut ||
    /(?:GnuTLS|TLS).*(?:terminated|reset)|connection reset|timed? out|early EOF|remote end hung up/i.test(
      result.stderr,
    );
  throw new GitProcessError(
    `Git command failed: exit=${result.exitCode} signal=${result.signal ?? "none"} ${result.stderr.trim()}`.trim(),
    transient,
  );
};
