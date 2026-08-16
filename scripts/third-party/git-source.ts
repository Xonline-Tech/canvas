import { SOURCE_COMMIT, SOURCE_TREE, SOURCE_URL } from "./authority";
import { GitProcessError, ThirdPartyError } from "./errors";
import {
  type CommandRunner,
  runGitCommand,
  successfulOutput,
} from "./git-process";
import {
  CANONICAL_GIT,
  gitEnvironment,
  verifyCanonicalGit,
} from "./git-runtime";
import { createGitWorkspace } from "./git-workspace";
import type { ThirdPartyManifest } from "./manifest";

export type SourceObject = {
  readonly path: string;
  readonly mode: string;
  readonly blob: string;
  readonly bytes: Buffer;
};

export type SourceSnapshot = {
  readonly commit: string;
  readonly tree: string;
  readonly objects: ReadonlyMap<string, SourceObject>;
};

export interface SourceAdapter {
  load(manifest: ThirdPartyManifest): Promise<SourceSnapshot>;
}

export type GitSourceDependencies = {
  readonly temporaryParent?: string;
  readonly runner?: CommandRunner;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly signal?: AbortSignal;
};

const gitArguments = (repository: string, arguments_: readonly string[]) => [
  `--git-dir=${repository}`,
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "credential.interactive=never",
  "-c",
  "core.askPass=/bin/false",
  "-c",
  "protocol.file.allow=never",
  ...arguments_,
];

const text = (bytes: Buffer): string => bytes.toString("utf8").trim();

const transientMessage = (error: ThirdPartyError): boolean =>
  error instanceof GitProcessError
    ? error.transient
    : /(?:GnuTLS|TLS).*(?:terminated|reset)|connection reset|timed? out|early EOF|remote end hung up/i.test(
        error.message,
      );

export const loadPinnedGitSource = async (
  manifest: ThirdPartyManifest,
  dependencies: GitSourceDependencies = {},
): Promise<SourceSnapshot> => {
  verifyCanonicalGit();
  const workspace = createGitWorkspace(dependencies.temporaryParent);
  const runner = dependencies.runner ?? runGitCommand;
  const sleep =
    dependencies.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const environment = gitEnvironment({
    home: workspace.home,
    config: workspace.config,
    cache: workspace.cache,
  });
  const git = async (
    arguments_: readonly string[],
    timeoutMs = 15_000,
  ): Promise<Buffer> =>
    successfulOutput(
      await runner({
        executable: CANONICAL_GIT,
        arguments: gitArguments(workspace.repository, arguments_),
        cwd: workspace.root,
        environment,
        timeoutMs,
        ...(dependencies.signal === undefined
          ? {}
          : { signal: dependencies.signal }),
      }),
    );
  try {
    await git(["init", "--bare"]);
    const retryDelays = [100, 250] as const;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await git(
          [
            "-c",
            "fetch.fsckObjects=true",
            "fetch",
            "--no-tags",
            "--depth=1",
            SOURCE_URL,
            SOURCE_COMMIT,
          ],
          120_000,
        );
        break;
      } catch (error) {
        if (
          !(error instanceof ThirdPartyError) ||
          !transientMessage(error) ||
          attempt === 2
        ) {
          throw error;
        }
        await sleep(retryDelays[attempt] ?? retryDelays[1]);
      }
    }
    await git(["fsck", "--strict"]);
    const commit = text(await git(["rev-parse", "FETCH_HEAD^{commit}"]));
    const commitType = text(await git(["cat-file", "-t", commit]));
    const tree = text(await git(["show", "-s", "--format=%T", commit]));
    if (
      commit !== SOURCE_COMMIT ||
      commitType !== "commit" ||
      tree !== SOURCE_TREE
    ) {
      throw new ThirdPartyError("remote commit or root tree identity drifted");
    }
    const objects = new Map<string, SourceObject>();
    for (const entry of manifest.entries) {
      const listing = text(
        await git(["ls-tree", commit, "--", entry.source_path]),
      );
      const expected = `${entry.mode} blob ${entry.git_blob_sha1}\t${entry.source_path}`;
      if (listing !== expected) {
        throw new ThirdPartyError(
          `remote tree entry drifted: ${entry.source_path}`,
        );
      }
      if (text(await git(["cat-file", "-t", entry.git_blob_sha1])) !== "blob") {
        throw new ThirdPartyError(
          `remote object is not a blob: ${entry.source_path}`,
        );
      }
      objects.set(entry.source_path, {
        path: entry.source_path,
        mode: entry.mode,
        blob: entry.git_blob_sha1,
        bytes: await git(["cat-file", "blob", entry.git_blob_sha1]),
      });
    }
    return { commit, tree, objects };
  } finally {
    workspace.cleanup();
  }
};

export const createPinnedGitSource = (signal?: AbortSignal): SourceAdapter => ({
  load: (manifest) =>
    loadPinnedGitSource(manifest, signal === undefined ? {} : { signal }),
});

export const pinnedGitSource = createPinnedGitSource();
