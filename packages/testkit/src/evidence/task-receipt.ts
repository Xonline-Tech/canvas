import { EvidenceError } from "./errors";
import { verifyTask6FailingFirstTime } from "./failing-first-time";
import { canonicalJson } from "./hash";
import { readContainedText } from "./paths";
import { failingFirstCommandSchema, type PreReceipt } from "./receipt-types";
import { task4Argv, verifyTask4Policy } from "./task4-receipt";

// allow: SIZE_OK - task receipt policies stay centralized for cross-task auditability.

export { taskReceiptProofs } from "./receipt-proofs";
export { task4Argv } from "./task4-receipt";

const BUN_BINARY_SHA256 =
  "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0";
const task74Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
] as const;
export const task3Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "db:generate"],
  ["bun", "run", "db:migrate:test"],
  ["bun", "run", "test:integration", "--filter", "@canvas/db"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
export const task6Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "compose:validate"],
  ["bun", "run", "test:integration", "--filter", "compose-smoke"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
export const task7Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "db:generate"],
  ["bun", "run", "db:migrate:test"],
  ["bun", "run", "test:integration", "--filter", "projects"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
export const task8Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "db:generate"],
  ["bun", "run", "db:migrate:test"],
  ["bun", "run", "test:integration", "--filter", "storage-upload"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
export const task8FailingArgv = [
  "bun",
  "scripts/task8-failing-first.ts",
] as const;
export const task10Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "db:generate"],
  ["bun", "run", "db:migrate:test"],
  ["bun", "run", "test:integration", "--filter", "prompts"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
export const task10FailingArgv = [
  "bun",
  "test",
  "--timeout",
  "240000",
  "tests/integration/prompts.test.ts",
  "tests/integration/prompts-database.test.ts",
  "tests/unit/prompts-openapi.test.ts",
] as const;
export const task78Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "db:generate"],
  ["bun", "run", "db:migrate:test"],
  ["bun", "run", "test:integration", "--filter", "audit-writer"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
export const task78FailingArgv = [
  "bun",
  "scripts/task78-failing-first.ts",
] as const;
export const task7FailingArgv = [
  "bun",
  "test",
  "--timeout",
  "120000",
  "tests/unit/evidence-process.test.ts",
  "tests/unit/evidence-task7.test.ts",
] as const;
const task6FailingArgv = [
  "bun",
  "test",
  "--timeout",
  "120000",
  "tests/unit/deploy-compose-contract.test.ts",
  "tests/unit/deploy-runtime-contract.test.ts",
  "tests/unit/deploy-legal-contract.test.ts",
  "tests/unit/evidence-task6.test.ts",
] as const;
const task55Argv = [
  ["bun", "run", "third-party:verify"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "check"],
  ["bun", "run", "build"],
  ["bun", "run", "third-party:verify"],
] as const;
const task55FailingArgv = [
  "bun",
  "test",
  "--timeout",
  "120000",
  "tests/unit/evidence-task55.test.ts",
  "tests/unit/third-party-legal-contract.test.ts",
] as const;
export const task5Argv = [
  [
    "bun",
    "test",
    "--timeout",
    "120000",
    "tests/unit/authorization-contracts.test.ts",
    "tests/unit/authorization-matrix.test.ts",
    "tests/unit/authorization-policy.test.ts",
    "tests/unit/authorization-transitions.test.ts",
    "packages/audit/src/audit.test.ts",
    "packages/audit/src/transaction.test.ts",
  ],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
] as const;
const task5FailingArgv = task5Argv[0];

const verifyArgv = (
  pre: PreReceipt,
  expected: readonly (readonly string[])[],
  task: 3 | 4 | 5 | 6 | 7 | 8 | 10 | 55 | 74 | 78,
): void => {
  const actual = pre.commands.map((command) => command.argv);
  if (canonicalJson(actual) !== canonicalJson(expected)) {
    throw new EvidenceError(
      "receipt",
      `Task ${task} mandatory argv sequence is not exact`,
    );
  }
};

const verifyFailingFirst = (
  attemptDir: string,
  pre: PreReceipt,
  task: 3 | 4 | 5 | 6 | 7 | 8 | 10 | 78,
): void => {
  const command = pre.failingFirstCommand;
  if (command === undefined) {
    throw new EvidenceError(
      "receipt",
      `Task ${task} failing-first command is missing`,
    );
  }
  if (
    command.argv[0] !== "bun" ||
    command.exitCode === 0 ||
    command.bunVersion !== "1.2.21" ||
    command.bunBinarySha256 !== BUN_BINARY_SHA256 ||
    pre.tools.bunBinarySha256 !== BUN_BINARY_SHA256
  ) {
    throw new EvidenceError(
      "receipt",
      `Task ${task} failing-first runtime or result is invalid`,
    );
  }
  const artifact = failingFirstCommandSchema.parse(
    JSON.parse(
      readContainedText(
        attemptDir,
        pre.failingFirst.path,
        `Task${task} failing-first artifact`,
      ),
    ),
  );
  if (canonicalJson(artifact) !== canonicalJson(command)) {
    throw new EvidenceError(
      "receipt",
      `Task ${task} failing-first artifact drifted`,
    );
  }
};

const verifyTask6 = (attemptDir: string, pre: PreReceipt): void => {
  verifyArgv(pre, task6Argv, 6);
  verifyFailingFirst(attemptDir, pre, 6);
  verifyTask6FailingFirstTime(pre);
  if (
    pre.failingFirstCommand === undefined ||
    canonicalJson(pre.failingFirstCommand.argv) !==
      canonicalJson(task6FailingArgv)
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 6 failing-first argv is not exact",
    );
  }
  const compose = pre.composeEvidence;
  if (compose === undefined) {
    throw new EvidenceError("receipt", "Task 6 Compose evidence is missing");
  }
  if (canonicalJson(compose.baseline) !== canonicalJson(compose.final)) {
    throw new EvidenceError("receipt", "Task 6 Docker baseline drifted");
  }
};

const verifyTask3 = (attemptDir: string, pre: PreReceipt): void => {
  verifyArgv(pre, task3Argv, 3);
  verifyFailingFirst(attemptDir, pre, 3);
  if (pre.databaseEvidence === undefined) {
    throw new EvidenceError("receipt", "Task 3 database evidence is missing");
  }
  if (
    pre.databaseEvidence.lifecycleMode !== "explicit-label-reaper-v1" ||
    pre.databaseEvidence.ryukDisabled !== true ||
    pre.databaseEvidence.dockerCli !== "/usr/bin/docker"
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 3 explicit Docker lifecycle evidence is missing",
    );
  }
};

const verifyTask10Database = (pre: PreReceipt): void => {
  if (
    pre.databaseEvidence === undefined ||
    pre.databaseEvidence.lifecycleMode !== "explicit-label-reaper-v1" ||
    pre.databaseEvidence.ryukDisabled !== true ||
    pre.databaseEvidence.dockerCli !== "/usr/bin/docker"
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 10 explicit Docker lifecycle evidence is missing",
    );
  }
};

const verifyTask78 = (attemptDir: string, pre: PreReceipt): void => {
  verifyArgv(pre, task78Argv, 78);
  verifyFailingFirst(attemptDir, pre, 78);
  if (
    pre.failingFirstCommand === undefined ||
    canonicalJson(pre.failingFirstCommand.argv) !==
      canonicalJson(task78FailingArgv)
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 78 failing-first argv is not exact",
    );
  }
  if (pre.sourceBase === undefined) {
    throw new EvidenceError("receipt", "Task 78 sourceBase is required");
  }
  if (
    pre.databaseEvidence === undefined ||
    pre.databaseEvidence.lifecycleMode !== "explicit-label-reaper-v1" ||
    pre.databaseEvidence.ryukDisabled !== true ||
    pre.databaseEvidence.dockerCli !== "/usr/bin/docker"
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 78 explicit Docker lifecycle evidence is missing",
    );
  }
};

const verifyTask4 = (attemptDir: string, pre: PreReceipt): void => {
  verifyArgv(pre, task4Argv, 4);
  verifyTask4Policy(pre);
  verifyFailingFirst(attemptDir, pre, 4);
};

const verifyTask55 = (attemptDir: string, pre: PreReceipt): void => {
  verifyArgv(pre, task55Argv, 55);
  if (pre.sourceBase === undefined) {
    throw new EvidenceError(
      "receipt",
      "Task 55 amendment sourceBase is missing",
    );
  }
  const command = pre.failingFirstCommand;
  if (command === undefined) {
    throw new EvidenceError(
      "receipt",
      "Task 55 failing-first command is missing",
    );
  }
  if (
    canonicalJson(command.argv) !== canonicalJson(task55FailingArgv) ||
    command.exitCode === 0 ||
    (command.signal === null && command.timedOut && command.exitCode === 0) ||
    command.bunVersion !== "1.2.21" ||
    command.bunBinarySha256 !== BUN_BINARY_SHA256 ||
    pre.tools.bunBinarySha256 !== BUN_BINARY_SHA256
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 55 failing-first runtime or result is invalid",
    );
  }
  const artifact = failingFirstCommandSchema.parse(
    JSON.parse(
      readContainedText(
        attemptDir,
        pre.failingFirst.path,
        "Task55 failing-first artifact",
      ),
    ),
  );
  if (canonicalJson(artifact) !== canonicalJson(command)) {
    throw new EvidenceError(
      "receipt",
      "Task 55 failing-first artifact drifted",
    );
  }
  const start = Date.parse(command.startedAtUtc);
  const end = Date.parse(command.endedAtUtc);
  const taskStart = Date.parse(pre.taskStartedAtUtc);
  const firstCommandStart = Date.parse(pre.commands[0]?.startedAtUtc ?? "");
  if (start < taskStart || end < start || end > firstCommandStart) {
    throw new EvidenceError(
      "receipt",
      "Task 55 failing-first timestamps drifted",
    );
  }
};

const verifyTask5 = (attemptDir: string, pre: PreReceipt): void => {
  verifyArgv(pre, task5Argv, 5);
  verifyFailingFirst(attemptDir, pre, 5);
  const command = pre.failingFirstCommand;
  if (
    command === undefined ||
    canonicalJson(command.argv) !== canonicalJson(task5FailingArgv)
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 5 failing-first command is missing",
    );
  }
  const start = Date.parse(command.startedAtUtc);
  const end = Date.parse(command.endedAtUtc);
  const taskStart = Date.parse(pre.taskStartedAtUtc);
  const firstCommandStart = Date.parse(pre.commands[0]?.startedAtUtc ?? "");
  if (start < taskStart || end < start || end > firstCommandStart) {
    throw new EvidenceError(
      "receipt",
      "Task 5 failing-first timestamps drifted",
    );
  }
};

export const verifyTaskReceipt = (
  attemptDir: string,
  pre: PreReceipt,
): void => {
  if (
    pre.commands.some(
      (command) =>
        command.exitCode !== 0 || command.timedOut || command.signal !== null,
    )
  ) {
    throw new EvidenceError(
      "receipt",
      "recorded mandatory command did not pass",
    );
  }
  if (pre.task === 74) verifyArgv(pre, task74Argv, 74);
  if (pre.task === 3) verifyTask3(attemptDir, pre);
  if (pre.task === 4) verifyTask4(attemptDir, pre);
  if (pre.task === 5) verifyTask5(attemptDir, pre);
  if (pre.task === 6) verifyTask6(attemptDir, pre);
  if (pre.task === 55) verifyTask55(attemptDir, pre);
  if (pre.task === 7) {
    verifyArgv(pre, task7Argv, 7);
    verifyFailingFirst(attemptDir, pre, 7);
    if (
      pre.failingFirstCommand === undefined ||
      canonicalJson(pre.failingFirstCommand.argv) !==
        canonicalJson(task7FailingArgv)
    ) {
      throw new EvidenceError(
        "receipt",
        "Task 7 failing-first argv is not exact",
      );
    }
    if (pre.sourceBase === undefined) {
      throw new EvidenceError("receipt", "Task 7 sourceBase is required");
    }
  }
  if (pre.task === 8) {
    verifyArgv(pre, task8Argv, 8);
    verifyFailingFirst(attemptDir, pre, 8);
    if (
      pre.failingFirstCommand === undefined ||
      canonicalJson(pre.failingFirstCommand.argv) !==
        canonicalJson(task8FailingArgv)
    )
      throw new EvidenceError(
        "receipt",
        "Task 8 failing-first argv is not exact",
      );
    if (pre.sourceBase === undefined)
      throw new EvidenceError("receipt", "Task 8 sourceBase is required");
  }
  if (pre.task === 10) {
    verifyArgv(pre, task10Argv, 10);
    verifyFailingFirst(attemptDir, pre, 10);
    if (
      pre.failingFirstCommand === undefined ||
      canonicalJson(pre.failingFirstCommand.argv) !==
        canonicalJson(task10FailingArgv)
    )
      throw new EvidenceError(
        "receipt",
        "Task 10 failing-first argv is not exact",
      );
    if (pre.sourceBase === undefined)
      throw new EvidenceError("receipt", "Task 10 sourceBase is required");
    verifyTask10Database(pre);
  }
  if (pre.task === 78) verifyTask78(attemptDir, pre);
};
