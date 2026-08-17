import { loadRuntimeConfig, RuntimeConfigError } from "./config.ts";
import { startRuntime } from "./server.ts";

try {
  startRuntime(loadRuntimeConfig());
} catch (error) {
  const message =
    error instanceof RuntimeConfigError
      ? error.message
      : "runtime startup failed";
  process.stderr.write(
    `${JSON.stringify({ event: "runtime.startup_failed", message })}\n`,
  );
  process.exitCode = 1;
}
