import { EvidenceError } from "./errors";
import type { PreReceipt } from "./receipt-types";

const timestamp = (value: string): number => Date.parse(value);

export const verifyTask6FailingFirstTime = (pre: PreReceipt): void => {
  const command = pre.failingFirstCommand;
  if (command === undefined) return;
  const taskStart = timestamp(pre.taskStartedAtUtc);
  const start = timestamp(command.startedAtUtc);
  const end = timestamp(command.endedAtUtc);
  const artifact = timestamp(pre.failingFirst.createdAtUtc);
  const firstCommand = timestamp(pre.commands[0]?.startedAtUtc ?? "");
  const receipt = timestamp(pre.createdAtUtc);
  if (
    ![taskStart, start, end, artifact, firstCommand, receipt].every(
      Number.isFinite,
    ) ||
    taskStart > start ||
    start > end ||
    end > artifact ||
    artifact > firstCommand ||
    firstCommand > receipt
  ) {
    throw new EvidenceError(
      "receipt",
      "Task 6 failing-first timestamp order is invalid",
    );
  }
};
