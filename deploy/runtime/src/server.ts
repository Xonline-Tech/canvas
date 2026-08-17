import { createServer, type Server, type ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import type { RuntimeConfig } from "./config.ts";
import { dependencyReadiness } from "./dependencies.ts";

type RuntimeState = {
  draining: boolean;
  activeWork: number;
};

const json = (
  response: ServerResponse,
  status: number,
  body: Readonly<Record<string, boolean | number | string>>,
  immutable = false,
): void => {
  response.writeHead(status, {
    "Cache-Control": immutable
      ? "public, max-age=31536000, immutable"
      : "no-store",
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(`${JSON.stringify(body)}\n`);
};

const workDuration = (url: URL): number => {
  const raw = url.searchParams.get("ms") ?? "1000";
  return /^[1-9][0-9]*$/.test(raw) ? Math.min(Number(raw), 5000) : 1000;
};

const serve = (config: RuntimeConfig, state: RuntimeState): Server =>
  createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://runtime.invalid");
    if (url.pathname === "/health/live") {
      json(response, 200, { status: "live", role: config.role });
      return;
    }
    if (url.pathname === "/health/ready") {
      const dependencies = await dependencyReadiness(
        config.dependencies,
        config.dependencyTimeoutMs,
      );
      const ready =
        !state.draining && Object.values(dependencies).every(Boolean);
      json(response, ready ? 200 : 503, {
        status: state.draining ? "draining" : ready ? "ready" : "waiting",
        role: config.role,
        ...dependencies,
      });
      return;
    }
    if (url.pathname === "/legal/source") {
      json(
        response,
        200,
        {
          license: "AGPL-3.0-only",
          source: config.sourceUrl,
          revision: config.sourceRevision,
        },
        true,
      );
      return;
    }
    if (url.pathname === "/legal/notice") {
      json(
        response,
        200,
        {
          license: "AGPL-3.0-only",
          modified: true,
          revision: config.sourceRevision,
        },
        true,
      );
      return;
    }
    if (url.pathname === "/_test/work" && config.testWorkEnabled) {
      if (state.draining) {
        json(response, 503, { status: "draining" });
        return;
      }
      state.activeWork += 1;
      await delay(workDuration(url));
      state.activeWork -= 1;
      json(response, 200, { status: "finished" });
      return;
    }
    json(response, 404, { status: "not_found" });
  });

const waitForWork = async (
  state: RuntimeState,
  timeoutMs: number,
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (state.activeWork > 0 && Date.now() < deadline) await delay(25);
};

export const startRuntime = (config: RuntimeConfig): Server => {
  const state: RuntimeState = { draining: false, activeWork: 0 };
  const server = serve(config, state);
  const drain = (): void => {
    if (state.draining) return;
    state.draining = true;
    process.stdout.write(
      `${JSON.stringify({ event: "runtime.draining", role: config.role })}\n`,
    );
    void waitForWork(state, config.drainTimeoutMs).finally(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(1), config.drainTimeoutMs).unref();
    });
  };
  process.once("SIGTERM", drain);
  process.once("SIGINT", drain);
  server.listen(config.port, "0.0.0.0", () => {
    process.stdout.write(
      `${JSON.stringify({ event: "runtime.listening", role: config.role })}\n`,
    );
  });
  return server;
};
