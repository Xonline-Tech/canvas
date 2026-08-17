import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  cleanupFixtureRecords,
  DOCKER_CLI,
  discoverOwnedRecords,
  scavengeStaleOwnedRecords,
} from "../../packages/testkit/src/docker-lifecycle";
import {
  POSTGRES_TEST_IMAGE,
  startPostgresFixture,
} from "../../packages/testkit/src/postgres";

const docker = (argv: readonly string[]): string => {
  const result = spawnSync(DOCKER_CLI, [...argv], {
    encoding: "utf8",
    timeout: 15_000,
    env: { PATH: "/usr/bin:/bin" },
  });
  expect(result.status).toBe(0);
  return result.stdout.trim();
};

const createOwnedContainer = (fixture: string, pid: number): string =>
  docker([
    "create",
    "--label",
    "com.canvas.owner=task3-testkit",
    "--label",
    `com.canvas.fixture=${fixture}`,
    "--label",
    `com.canvas.pid=${pid}`,
    "--label",
    "com.canvas.task=3",
    "--tmpfs",
    "/var/lib/postgresql/data:rw",
    POSTGRES_TEST_IMAGE,
  ]);

test("startup scavenging removes stale owned records only", () => {
  // Given
  const staleFixture = `stale-${process.pid}`;
  const liveFixture = `live-${process.pid}`;
  const staleId = createOwnedContainer(staleFixture, 999_999_999);
  const liveId = createOwnedContainer(liveFixture, process.pid);

  try {
    // When
    scavengeStaleOwnedRecords();

    // Then
    expect(
      discoverOwnedRecords().some((record) => staleId.startsWith(record.id)),
    ).toBe(false);
    expect(
      discoverOwnedRecords().some((record) => liveId.startsWith(record.id)),
    ).toBe(true);
  } finally {
    cleanupFixtureRecords(staleFixture);
    cleanupFixtureRecords(liveFixture);
  }
});

test("concurrent fixtures preserve live siblings and start no Ryuk", async () => {
  // Given
  expect(
    docker(["ps", "-aq", "--filter", "label=org.testcontainers.ryuk=true"]),
  ).toBe("");
  const [first, second] = await Promise.all([
    startPostgresFixture(),
    startPostgresFixture(),
  ]);

  try {
    // When
    const active = discoverOwnedRecords();

    // Then
    expect(
      active.some((record) => first.containerId.startsWith(record.id)),
    ).toBe(true);
    expect(
      active.some((record) => second.containerId.startsWith(record.id)),
    ).toBe(true);
    expect(active.filter((record) => record.kind !== "container")).toEqual([]);
    expect(
      docker(["ps", "-aq", "--filter", "label=org.testcontainers.ryuk=true"]),
    ).toBe("");

    await first.stop();
    expect(
      discoverOwnedRecords().some((record) =>
        second.containerId.startsWith(record.id),
      ),
    ).toBe(true);
  } finally {
    await first.stop();
    await second.stop();
  }
  expect(
    discoverOwnedRecords().some(
      (record) =>
        first.containerId.startsWith(record.id) ||
        second.containerId.startsWith(record.id),
    ),
  ).toBe(false);
});
