import { EXPECTED_MIGRATION_MANIFEST_SHA256 } from "./migration-config";
import {
  type MigrationOptions,
  runCheckedMigrations,
} from "./migration-runner";

export {
  InvalidMigrationOptionsError,
  MIGRATION_ADVISORY_LOCK_ID,
  MigrationLockTimeoutError,
  type MigrationOptions,
  MigrationStatementTimeoutError,
} from "./migration-runner";

export const runMigrations = (options: MigrationOptions): Promise<void> =>
  runCheckedMigrations(options, EXPECTED_MIGRATION_MANIFEST_SHA256);
