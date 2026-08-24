import { spawnSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { z } from "zod";

export const DOCKER_CLI = "/usr/bin/docker" as const;
export const DOCKER_OWNER = "task3-testkit" as const;
const ownerLabel = "com.canvas.owner" as const;
const fixtureLabel = "com.canvas.fixture" as const;
const pidLabel = "com.canvas.pid" as const;

export type DockerResourceKind = "container" | "network" | "volume";
export type OwnedDockerRecord = {
  readonly kind: DockerResourceKind;
  readonly id: string;
  readonly labels: Readonly<Record<string, string>>;
};

export class DockerLifecycleError extends Error {
  readonly name = "DockerLifecycleError";
}

export const fixtureLabels = (
  fixture: string,
  pid: number,
  task = "3",
): Readonly<Record<string, string>> =>
  Object.freeze({
    [ownerLabel]: DOCKER_OWNER,
    [fixtureLabel]: fixture,
    [pidLabel]: String(pid),
    "com.canvas.task": task,
  });

const recordPid = (record: OwnedDockerRecord): number | undefined => {
  const value = record.labels[pidLabel];
  if (value === undefined || !/^[1-9][0-9]*$/.test(value)) return undefined;
  const pid = Number(value);
  return Number.isSafeInteger(pid) ? pid : undefined;
};

export const selectStaleOwnedRecords = (
  records: readonly OwnedDockerRecord[],
  isProcessAlive: (pid: number) => boolean,
): readonly OwnedDockerRecord[] =>
  records.filter((record) => {
    if (record.labels[ownerLabel] !== DOCKER_OWNER) return false;
    const pid = recordPid(record);
    return pid !== undefined && !isProcessAlive(pid);
  });

export const dockerRemovalArgv = (
  record: OwnedDockerRecord,
): readonly string[] => {
  if (record.kind === "volume") {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(record.id)) {
      throw new DockerLifecycleError("invalid Docker volume identifier");
    }
    return ["volume", "rm", record.id];
  }
  if (!/^[a-f0-9]{12,64}$/.test(record.id)) {
    throw new DockerLifecycleError(`invalid Docker ${record.kind} identifier`);
  }
  return record.kind === "container"
    ? ["rm", "-f", record.id]
    : ["network", "rm", record.id];
};

export const withFailureCleanup = async <Result>(
  start: () => Promise<Result>,
  cleanup: () => Promise<void>,
): Promise<Result> => {
  try {
    return await start();
  } catch (error) {
    await cleanup();
    throw error;
  }
};

export type SignalHooks = {
  readonly once: (signal: "SIGINT" | "SIGTERM", handler: () => void) => void;
  readonly removeListener: (
    signal: "SIGINT" | "SIGTERM",
    handler: () => void,
  ) => void;
  readonly exit: (code: number) => void;
};

export const installSignalCleanup = (
  hooks: SignalHooks,
  cleanup: () => Promise<void>,
): (() => void) => {
  const handler = (code: number) => (): void => {
    void cleanup().finally(() => hooks.exit(code));
  };
  const interruptHandler = handler(130);
  const terminateHandler = handler(143);
  hooks.once("SIGINT", interruptHandler);
  hooks.once("SIGTERM", terminateHandler);
  return () => {
    hooks.removeListener("SIGINT", interruptHandler);
    hooks.removeListener("SIGTERM", terminateHandler);
  };
};

const labelsSchema = z.record(z.string(), z.string());

const runDocker = (argv: readonly string[]): string => {
  accessSync(DOCKER_CLI, constants.X_OK);
  const result = spawnSync(DOCKER_CLI, [...argv], {
    encoding: "utf8",
    timeout: 15_000,
    env: { PATH: "/usr/bin:/bin" },
  });
  if (
    result.status !== 0 ||
    result.signal !== null ||
    result.error !== undefined
  ) {
    throw new DockerLifecycleError(`Docker command failed: ${argv.join(" ")}`, {
      cause: result.error,
    });
  }
  return result.stdout.trim();
};

const listArgv = (kind: DockerResourceKind): readonly string[] => {
  const filter = `label=${ownerLabel}=${DOCKER_OWNER}`;
  if (kind === "container") {
    return ["ps", "-aq", "--filter", filter];
  }
  return kind === "network"
    ? ["network", "ls", "-q", "--filter", filter]
    : ["volume", "ls", "-q", "--filter", filter];
};

const inspectArgv = (
  kind: DockerResourceKind,
  id: string,
): readonly string[] => {
  if (kind === "container") {
    return ["inspect", "--format", "{{json .Config.Labels}}", id];
  }
  return [kind, "inspect", "--format", "{{json .Labels}}", id];
};

export const discoverOwnedRecords = (): readonly OwnedDockerRecord[] =>
  (["container", "network", "volume"] as const).flatMap((kind) => {
    const output = runDocker(listArgv(kind));
    if (output.length === 0) return [];
    return output.split("\n").map((id) => ({
      kind,
      id,
      labels: labelsSchema.parse(JSON.parse(runDocker(inspectArgv(kind, id)))),
    }));
  });

const processIsAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") {
      return false;
    }
    return true;
  }
};

const cleanupRecords = (records: readonly OwnedDockerRecord[]): void => {
  for (const record of records) runDocker(dockerRemovalArgv(record));
};

export const scavengeStaleOwnedRecords = (): void => {
  cleanupRecords(
    selectStaleOwnedRecords(discoverOwnedRecords(), processIsAlive),
  );
};

export const cleanupFixtureRecords = (fixture: string): void => {
  cleanupRecords(
    discoverOwnedRecords().filter(
      (record) => record.labels[fixtureLabel] === fixture,
    ),
  );
};

export const cleanupCurrentProcessRecords = (): void => {
  const pid = String(process.pid);
  cleanupRecords(
    discoverOwnedRecords().filter((record) => record.labels[pidLabel] === pid),
  );
};

let startupScavenged = false;
let removeSignalHandlers: (() => void) | undefined;

export const prepareExplicitDockerLifecycle = (): void => {
  if (!startupScavenged) {
    scavengeStaleOwnedRecords();
    startupScavenged = true;
  }
  if (removeSignalHandlers === undefined) {
    removeSignalHandlers = installSignalCleanup(
      {
        once: (signal, handler) => process.once(signal, handler),
        removeListener: (signal, handler) =>
          process.removeListener(signal, handler),
        exit: (code) => process.exit(code),
      },
      async () => cleanupCurrentProcessRecords(),
    );
  }
};
