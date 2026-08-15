import { readFileSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2];
if (directory === undefined) process.exit(2);
const manifest = JSON.parse(
  readFileSync(join(directory, "package.json"), "utf8"),
);
for (const section of [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]) {
  for (const version of Object.values(manifest[section] ?? {})) {
    if (
      typeof version === "string" &&
      (version.includes("github:") ||
        version.includes("#main") ||
        version.startsWith("git+"))
    ) {
      console.error("mutable or branch dependency rejected");
      process.exit(1);
    }
  }
}
