import { mkdirSync, readdirSync, realpathSync, symlinkSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { EvidenceError } from "./errors";
import { git, runCommand } from "./git";

export type DetachedSource = {
  readonly checkoutRoot: string;
  readonly cacheRoot: string;
  readonly homeRoot: string;
};

export type DetachedSourceOptions = {
  readonly root: string;
  readonly sourceTree: string;
  readonly runtimeRoot: string;
  readonly toolRoot: string;
};

const assertCheckoutClean = (root: string): void => {
  for (const arguments_ of [
    ["diff", "--quiet", "--no-ext-diff"],
    ["diff", "--cached", "--quiet", "--no-ext-diff"],
  ] as const) {
    const result = runCommand(root, "git", arguments_, { timeoutMs: 30_000 });
    if (result.timedOut || result.signal !== null || result.exitCode !== 0) {
      throw new EvidenceError(
        "freshness",
        "mandatory command mutated the detached source tree",
      );
    }
  }
};

const linkDependencies = (toolRoot: string, checkoutRoot: string): void => {
  const toolModules = join(toolRoot, "node_modules");
  const checkoutModules = join(checkoutRoot, "node_modules");
  mkdirSync(checkoutModules);
  for (const name of readdirSync(toolModules)) {
    if (name !== "@canvas") {
      symlinkSync(join(toolModules, name), join(checkoutModules, name));
    }
  }
  const toolWorkspaces = join(toolModules, "@canvas");
  const checkoutWorkspaces = join(checkoutModules, "@canvas");
  mkdirSync(checkoutWorkspaces);
  for (const name of readdirSync(toolWorkspaces)) {
    const workspace = relative(
      toolRoot,
      realpathSync(join(toolWorkspaces, name)),
    );
    if (
      workspace === ".." ||
      workspace.startsWith(`..${sep}`) ||
      isAbsolute(workspace)
    ) {
      throw new EvidenceError("freshness", "workspace dependency escaped root");
    }
    symlinkSync(
      join(checkoutRoot, workspace),
      join(checkoutWorkspaces, name),
      "dir",
    );
  }
};

export const withDetachedSource = <Result>(
  options: DetachedSourceOptions,
  run: (source: DetachedSource) => Result,
): Result => {
  const checkoutRoot = join(options.runtimeRoot, "checkout");
  const cacheRoot = join(options.runtimeRoot, "caches");
  const homeRoot = join(options.runtimeRoot, "home");
  mkdirSync(cacheRoot, { recursive: true });
  mkdirSync(homeRoot, { recursive: true });
  let registered = false;
  let outcome:
    | { readonly ok: true; readonly value: Result }
    | { readonly ok: false; readonly error: unknown } = {
    ok: false,
    error: new EvidenceError("freshness", "detached source did not run"),
  };
  let cleanupError: unknown;
  try {
    const commit = git(options.root, [
      "-c",
      "user.name=Canvas Evidence",
      "-c",
      "user.email=evidence@canvas.invalid",
      "commit-tree",
      options.sourceTree,
      "-p",
      "HEAD",
      "-m",
      "evidence detached source",
    ]);
    git(options.root, [
      "worktree",
      "add",
      "--quiet",
      "--detach",
      checkoutRoot,
      commit,
    ]);
    registered = true;
    symlinkSync(
      join(options.toolRoot, ".toolchain"),
      join(checkoutRoot, ".toolchain"),
      "dir",
    );
    linkDependencies(options.toolRoot, checkoutRoot);
    const result = run({ checkoutRoot, cacheRoot, homeRoot });
    assertCheckoutClean(checkoutRoot);
    outcome = { ok: true, value: result };
  } catch (error) {
    outcome = { ok: false, error };
  } finally {
    if (registered) {
      try {
        git(options.root, ["worktree", "remove", "--force", checkoutRoot]);
      } catch (error) {
        cleanupError = error;
      }
    }
  }
  if (!outcome.ok) throw outcome.error;
  if (cleanupError !== undefined) throw cleanupError;
  return outcome.value;
};
