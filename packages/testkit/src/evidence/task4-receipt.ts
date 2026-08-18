import { EvidenceError } from "./errors";
import { canonicalJson } from "./hash";
import type { PreReceipt } from "./receipt-types";

export const task4Argv = [
  ["bun", "run", "plan:lint"],
  ["bun", "run", "evidence:verify", "--", "--fixtures"],
  ["bun", "run", "db:generate"],
  ["bun", "run", "db:migrate:test"],
  ["bun", "run", "test:integration", "--filter", "auth-local"],
  ["bun", "run", "test:e2e", "--", "--grep", "@setup"],
  ["bun", "run", "check"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "build"],
  ["bun", "run", "check"],
] as const;
const task4FailingArgv = [
  "bun",
  "scripts/task4-browser-failing-first.ts",
] as const;

export const verifyTask4Policy = (pre: PreReceipt): void => {
  if (
    pre.failingFirstCommand === undefined ||
    canonicalJson(pre.failingFirstCommand.argv) !==
      canonicalJson(task4FailingArgv)
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 4 failing-first argv is not exact",
    );
  }
  const failingFirst = pre.failingFirstCommand;
  const firstCommand = pre.commands[0];
  if (failingFirst === undefined || firstCommand === undefined) {
    throw new EvidenceError("receipt", "Task 4 chronology evidence is missing");
  }
  const taskStarted = Date.parse(pre.taskStartedAtUtc);
  const failingStarted = Date.parse(failingFirst.startedAtUtc);
  const failingEnded = Date.parse(failingFirst.endedAtUtc);
  const failingArtifactCreated = Date.parse(pre.failingFirst.createdAtUtc);
  const mandatoryStarted = Date.parse(firstCommand.startedAtUtc);
  if (failingStarted < taskStarted) {
    throw new EvidenceError(
      "receipt",
      "Task 4 failing-first started before task",
    );
  }
  if (failingEnded < failingStarted) {
    throw new EvidenceError(
      "receipt",
      "Task 4 failing-first ended before it started",
    );
  }
  if (failingArtifactCreated < failingEnded) {
    throw new EvidenceError(
      "receipt",
      "Task 4 failing-first artifact predates command completion",
    );
  }
  if (mandatoryStarted < failingArtifactCreated) {
    throw new EvidenceError(
      "receipt",
      "Task 4 mandatory commands started before failing-first artifact",
    );
  }
  const browser = pre.browserEvidence;
  if (browser === undefined) {
    throw new EvidenceError("receipt", "Task 4 browser evidence is missing");
  }
  const e2eCommand = pre.commands[5];
  if (
    e2eCommand === undefined ||
    Date.parse(browser.startedAtUtc) < Date.parse(pre.taskStartedAtUtc) ||
    Date.parse(browser.startedAtUtc) < Date.parse(e2eCommand.startedAtUtc) ||
    Date.parse(browser.endedAtUtc) > Date.parse(e2eCommand.endedAtUtc) ||
    Date.parse(browser.endedAtUtc) > Date.parse(pre.createdAtUtc)
  ) {
    throw new EvidenceError("receipt", "Task 4 browser timestamps drifted");
  }
};
