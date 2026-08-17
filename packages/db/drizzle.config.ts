import { defineConfig } from "drizzle-kit";
import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE } from "./src/migration-config";

export default defineConfig({
  dialect: "postgresql",
  schema: "./packages/db/src/schema/index.ts",
  out: "./packages/db/drizzle",
  strict: true,
  verbose: true,
  migrations: {
    table: MIGRATIONS_TABLE,
    schema: MIGRATIONS_SCHEMA,
  },
});
