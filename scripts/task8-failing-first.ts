import { spawnSync } from "node:child_process";

const result = spawnSync(
  "git",
  [
    "show",
    "a584523515baa6f0ba462a00dcf7c96736457c6f:packages/media/src/index.ts",
  ],
  { encoding: "utf8" },
);
if (result.status !== 0 || result.stdout.includes("createS3Storage"))
  process.exit(0);
process.stderr.write("Task 7 parent has no private S3 lifecycle export\n");
process.exit(1);
