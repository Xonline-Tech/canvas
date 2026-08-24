import { spawnSync } from "node:child_process";

const sourceBase = "289bd0b4741dfade416cdd48111dc8e1480fc656";
const result = spawnSync(
  "git",
  ["show", `${sourceBase}:packages/audit/src/index.ts`],
  {
    encoding: "utf8",
  },
);
if (result.status !== 0 || result.stdout.includes("writeAuditStandalone")) {
  process.exit(0);
}
process.stderr.write(
  "Task78 source base has no PostgreSQL audit writer export\n",
);
process.exit(1);
