import { expect, test } from "bun:test";
import {
  classifyStartupFailure,
  PostgresFixtureStartupError,
} from "../../packages/testkit/src/postgres-startup";

test("startup failures remain explicit after deterministic cleanup", () => {
  // Given / When / Then
  expect(
    classifyStartupFailure(
      new Error('Log message "/.*Started.*/" not received after 60000ms'),
    ),
  ).toBe("ryuk");
  expect(
    classifyStartupFailure(
      new Error(
        'Log stream ended and message "/database system is ready to accept connections/" was not received',
      ),
    ),
  ).toBe("postgres_wait");
  expect(classifyStartupFailure(new Error("schema assertion failed"))).toBe(
    "unclassified",
  );
  expect(
    new PostgresFixtureStartupError("unclassified", {
      cause: new Error("startup failed"),
    }),
  ).toBeInstanceOf(PostgresFixtureStartupError);
});
