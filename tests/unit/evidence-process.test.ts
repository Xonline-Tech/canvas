import { expect, test } from "bun:test";
import { runCommand } from "../../packages/testkit/src/evidence/git";

test("command runner records and bounds a timed out process", () => {
  // Given
  const argv = ["-e", "await Bun.sleep(1_000)"];

  // When
  const result = runCommand(process.cwd(), process.execPath, argv, {
    timeoutMs: 20,
  });

  // Then
  expect(result.exitCode).not.toBe(0);
  expect(result.timedOut).toBe(true);
  expect(result.signal).not.toBeNull();
});
