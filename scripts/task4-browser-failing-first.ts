import { spawnSync } from "node:child_process";

const expectedHead = "9fadf2d8f39fdc05d4ed978e9d4ff183019867d3";
const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
if (head.status !== 0 || head.stdout.trim() !== expectedHead) {
  process.stderr.write(
    "Task4 failing-first did not run against the rejected Task4 commit\n",
  );
  process.exit(1);
}

const committed = (path: string): string =>
  spawnSync("git", ["show", `HEAD:${path}`], { encoding: "utf8" }).stdout;
const migration = committed(
  "packages/db/drizzle/0003_session_disable_fence.sql",
);
const postgresTestkit = committed("packages/testkit/src/postgres.ts");
const diagnostics = committed(
  "packages/testkit/src/evidence/schema-diagnostics.ts",
);
const remediationContract =
  migration.includes('CREATE TRIGGER "session_user_state_fence"') &&
  migration.includes("FOR UPDATE") &&
  !postgresTestkit.includes("biome-ignore") &&
  diagnostics.includes("Task 4 browser image identity is invalid") &&
  diagnostics.includes("Task 4 DOM evidence schema is invalid");
if (!remediationContract) {
  process.stderr.write(
    "Task4 rejected commit lacks the verifier remediation contract\n",
  );
}
process.exit(remediationContract ? 0 : 1);
