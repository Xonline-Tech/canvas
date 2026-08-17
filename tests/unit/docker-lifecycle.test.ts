import { expect, test } from "bun:test";
import {
  dockerRemovalArgv,
  fixtureLabels,
  installSignalCleanup,
  type OwnedDockerRecord,
  selectStaleOwnedRecords,
  withFailureCleanup,
} from "../../packages/testkit/src/docker-lifecycle";

const record = (
  id: string,
  pid: number,
  fixture: string,
): OwnedDockerRecord => ({
  kind: "container",
  id,
  labels: fixtureLabels(fixture, pid),
});

test("stale selection preserves concurrent live siblings and unrelated records", () => {
  // Given
  const records = [
    record("a".repeat(12), 101, "stale"),
    record("b".repeat(12), 202, "live-sibling"),
    {
      kind: "container" as const,
      id: "c".repeat(12),
      labels: { "com.canvas.owner": "other" },
    },
  ];

  // When
  const stale = selectStaleOwnedRecords(records, (pid) => pid === 202);

  // Then
  expect(stale).toEqual([records[0]]);
});

test("removal argv is fixed by resource kind and validated identifier", () => {
  // Given / When / Then
  expect(dockerRemovalArgv(record("a".repeat(12), 101, "fixture"))).toEqual([
    "rm",
    "-f",
    "a".repeat(12),
  ]);
  expect(() =>
    dockerRemovalArgv({
      kind: "container",
      id: "$(docker ps)",
      labels: fixtureLabels("fixture", 101),
    }),
  ).toThrow("invalid Docker container identifier");
});

test("ordinary startup failure runs explicit cleanup before rethrow", async () => {
  // Given
  const cleaned: string[] = [];

  // When / Then
  await expect(
    withFailureCleanup(
      async () => {
        throw new Error("ordinary startup failure");
      },
      async () => {
        cleaned.push("cleaned");
      },
    ),
  ).rejects.toThrow("ordinary startup failure");
  expect(cleaned).toEqual(["cleaned"]);
});

test("SIGTERM handler cleans current process resources", async () => {
  // Given
  const handlers = new Map<string, () => void>();
  const cleaned: string[] = [];
  const exited: number[] = [];
  const remove = installSignalCleanup(
    {
      once: (signal, handler) => handlers.set(signal, handler),
      removeListener: (signal) => handlers.delete(signal),
      exit: (code) => exited.push(code),
    },
    async () => {
      cleaned.push("cleaned");
    },
  );

  // When
  handlers.get("SIGTERM")?.();
  await Promise.resolve();
  await Promise.resolve();

  // Then
  expect(cleaned).toEqual(["cleaned"]);
  expect(exited).toEqual([143]);
  remove();
});
