import { randomUUID } from "node:crypto";
import { SecretValue } from "@canvas/contracts";
import type { StartedTestContainer } from "testcontainers";
import {
  cleanupFixtureRecords,
  fixtureLabels,
  prepareExplicitDockerLifecycle,
} from "./docker-lifecycle";
import {
  classifyStartupFailure,
  PostgresFixtureStartupError,
} from "./postgres-startup";

export const POSTGRES_TEST_IMAGE =
  "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad" as const;
export const RYUK_TEST_IMAGE =
  "testcontainers/ryuk:0.12.0@sha256:dd3f023a6ed7015b3f95a49ccd65a2daf0c56e681422c12952b19a810dfa6298" as const;
export const DOCKER_LIFECYCLE_MODE = "explicit-label-reaper-v1" as const;

export type PostgresFixture = {
  readonly databaseUrl: SecretValue;
  readonly containerId: string;
  readonly database: string;
  readonly username: string;
  readonly label: string;
  readonly stop: () => Promise<void>;
};

const stopContainer = async (
  container: StartedTestContainer,
  fixture: string,
): Promise<void> => {
  try {
    await container.stop({ remove: true, removeVolumes: true, timeout: 5_000 });
  } finally {
    cleanupFixtureRecords(fixture);
  }
};

export const startPostgresFixture = async (): Promise<PostgresFixture> => {
  Object.assign(process.env, { TESTCONTAINERS_RYUK_DISABLED: "true" });
  prepareExplicitDockerLifecycle();
  const { GenericContainer, Wait } = await import("testcontainers");
  const identifier = randomUUID().replaceAll("-", "");
  const fixture = `canvas-task3-${process.pid}-${identifier}`;
  const database = `canvas_${identifier}`;
  const username = `canvas_${identifier}`;
  const password = randomUUID().replaceAll("-", "");
  let container: StartedTestContainer;
  try {
    container = await new GenericContainer(POSTGRES_TEST_IMAGE)
      .withTmpFs({ "/var/lib/postgresql/data": "rw" })
      .withEnvironment({
        POSTGRES_DB: database,
        POSTGRES_PASSWORD: password,
        POSTGRES_USER: username,
      })
      .withLabels(fixtureLabels(fixture, process.pid))
      .withExposedPorts(5432)
      .withWaitStrategy(
        Wait.forLogMessage(/database system is ready to accept connections/, 2),
      )
      .withStartupTimeout(30_000)
      .start();
  } catch (error) {
    cleanupFixtureRecords(fixture);
    throw new PostgresFixtureStartupError(classifyStartupFailure(error), {
      cause: error,
    });
  }
  const url = `postgresql://${username}:${password}@${container.getHost()}:${container.getMappedPort(5432)}/${database}`;
  return Object.freeze({
    databaseUrl: SecretValue.from(url),
    containerId: container.getId(),
    database,
    username,
    label: fixture,
    stop: () => stopContainer(container, fixture),
  });
};
