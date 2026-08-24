import { expect, test } from "bun:test";
import {
  assertSchemaCompatible,
  assertSchemaHead,
  CURRENT_SCHEMA_VERSION,
  MINIMUM_READER_VERSION,
  SchemaHeadMismatchError,
  SchemaReaderTooOldError,
  SchemaVersionTooNewError,
} from "../../packages/db/src/index";

test("schema compatibility accepts the current reader and schema", () => {
  // Given
  const version = {
    migrationId: "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4",
    version: CURRENT_SCHEMA_VERSION,
    minimumReaderVersion: MINIMUM_READER_VERSION,
  };

  // When / Then
  expect(() =>
    assertSchemaCompatible(version, CURRENT_SCHEMA_VERSION),
  ).not.toThrow();
});

test("schema compatibility refuses a future schema version", () => {
  // Given
  const version = {
    migrationId: "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4",
    version: CURRENT_SCHEMA_VERSION + 1,
    minimumReaderVersion: MINIMUM_READER_VERSION,
  };

  // When
  const action = () => assertSchemaCompatible(version, CURRENT_SCHEMA_VERSION);

  // Then
  expect(action).toThrow(SchemaVersionTooNewError);
  expect(action).toThrow(
    `database schema version ${CURRENT_SCHEMA_VERSION + 1} exceeds supported version ${CURRENT_SCHEMA_VERSION}`,
  );
});

test("schema compatibility refuses a reader below the database minimum", () => {
  // Given
  const version = {
    migrationId: "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4",
    version: CURRENT_SCHEMA_VERSION + 1,
    minimumReaderVersion: CURRENT_SCHEMA_VERSION + 1,
  };

  // When
  const action = () => assertSchemaCompatible(version, CURRENT_SCHEMA_VERSION);

  // Then
  expect(action).toThrow(SchemaReaderTooOldError);
  expect(action).toThrow(
    `database requires reader version ${CURRENT_SCHEMA_VERSION + 1} but application is ${CURRENT_SCHEMA_VERSION}`,
  );
});

test("schema migration completion rejects an older database head", () => {
  // Given
  const version = {
    migrationId: "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4",
    version: CURRENT_SCHEMA_VERSION - 1,
    minimumReaderVersion: MINIMUM_READER_VERSION,
  };

  // When
  const action = () => assertSchemaHead(version, CURRENT_SCHEMA_VERSION);

  // Then
  expect(action).toThrow(SchemaHeadMismatchError);
  expect(action).toThrow(
    `database schema head ${CURRENT_SCHEMA_VERSION - 1} does not equal expected version ${CURRENT_SCHEMA_VERSION}`,
  );
});
