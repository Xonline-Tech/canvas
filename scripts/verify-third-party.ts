import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ThirdPartyError, ThirdPartySignalError } from "./third-party/errors";
import { createPinnedGitSource } from "./third-party/git-source";
import { verifyThirdParty } from "./third-party/verify";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const controller = new AbortController();
const interrupt = (signal: "SIGINT" | "SIGTERM"): void => {
  controller.abort(
    new ThirdPartySignalError(signal, signal === "SIGINT" ? 130 : 143),
  );
};
process.once("SIGINT", interrupt);
process.once("SIGTERM", interrupt);

try {
  if (process.argv.length !== 2) {
    throw new ThirdPartyError("third-party verifier accepts no arguments");
  }
  await verifyThirdParty(root, createPinnedGitSource(controller.signal));
  process.stdout.write("third-party provenance: passed\n");
} catch (error) {
  if (error instanceof ThirdPartySignalError) {
    process.exitCode = error.exitCode;
  } else if (error instanceof ThirdPartyError) {
    process.stderr.write(`[THIRD_PARTY] ${error.message}\n`);
  } else if (error instanceof z.ZodError) {
    process.stderr.write("[THIRD_PARTY] manifest schema rejected input\n");
  } else {
    process.stderr.write(
      `[THIRD_PARTY] ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
  if (!(error instanceof ThirdPartySignalError)) process.exitCode = 1;
} finally {
  process.removeListener("SIGINT", interrupt);
  process.removeListener("SIGTERM", interrupt);
}
