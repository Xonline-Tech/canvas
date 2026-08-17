import { connect } from "node:net";
import type { DependencyTarget } from "./config.ts";

const reachable = (
  target: DependencyTarget,
  timeoutMs: number,
): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host: target.host, port: target.port });
    const finish = (result: boolean): void => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });

export const dependencyReadiness = async (
  dependencies: readonly DependencyTarget[],
  timeoutMs: number,
): Promise<Readonly<Record<DependencyTarget["name"], boolean>>> => {
  const results = await Promise.all(
    dependencies.map(async (target) => [
      target.name,
      await reachable(target, timeoutMs),
    ]),
  );
  return Object.freeze(Object.fromEntries(results));
};
