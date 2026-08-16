import { randomBytes } from "node:crypto";
import {
  closeSync,
  constants,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { z } from "zod";

const PREFIX = "canvas-third-party-";
const MARKER = ".canvas-third-party-owner.json";
const markerSchema = z
  .object({
    version: z.literal(1),
    pid: z.number().int().positive(),
    uid: z.number().int().nonnegative(),
    token: z.string().regex(/^[a-f0-9]{32}$/),
    createdAtMs: z.number().int().positive(),
  })
  .strict();

export type GitWorkspace = {
  readonly root: string;
  readonly repository: string;
  readonly home: string;
  readonly config: string;
  readonly cache: string;
  readonly cleanup: () => void;
};

const processAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !(
      error instanceof Error &&
      "code" in error &&
      error.code === "ESRCH"
    );
  }
};

export const scavengeStaleWorkspaces = (
  parent = tmpdir(),
  nowMs = Date.now(),
): void => {
  const uid = process.getuid?.() ?? 0;
  for (const entry of readdirSync(parent, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(PREFIX)) continue;
    const root = resolve(parent, entry.name);
    const markerPath = resolve(root, MARKER);
    try {
      const rootStat = lstatSync(root);
      const markerStat = lstatSync(markerPath);
      if (
        rootStat.isSymbolicLink() ||
        markerStat.isSymbolicLink() ||
        rootStat.uid !== uid ||
        markerStat.uid !== uid
      ) {
        continue;
      }
      const descriptor = openSync(
        markerPath,
        constants.O_RDONLY | constants.O_NOFOLLOW,
      );
      let marker: z.infer<typeof markerSchema>;
      try {
        marker = markerSchema.parse(
          JSON.parse(readFileSync(descriptor, "utf8")),
        );
      } finally {
        closeSync(descriptor);
      }
      if (
        basename(root) !== `${PREFIX}${marker.token}` ||
        marker.uid !== uid ||
        nowMs - marker.createdAtMs < 60 * 60 * 1_000 ||
        processAlive(marker.pid)
      ) {
        continue;
      }
      rmSync(root, { force: true, recursive: true });
    } catch (error) {
      if (error instanceof z.ZodError || error instanceof SyntaxError) continue;
      if (
        error instanceof Error &&
        "code" in error &&
        (error.code === "ENOENT" ||
          error.code === "ENOTDIR" ||
          error.code === "EACCES")
      ) {
        continue;
      }
      throw error;
    }
  }
};

export const createGitWorkspace = (parent = tmpdir()): GitWorkspace => {
  scavengeStaleWorkspaces(parent);
  const token = randomBytes(16).toString("hex");
  const root = mkdtempSync(resolve(parent, PREFIX));
  const renamed = resolve(parent, `${PREFIX}${token}`);
  renameSync(root, renamed);
  const repository = resolve(renamed, "objects.git");
  const home = resolve(renamed, "home");
  const config = resolve(renamed, "xdg-config");
  const cache = resolve(renamed, "xdg-cache");
  for (const path of [repository, home, config, cache]) {
    mkdirSync(path, { mode: 0o700 });
  }
  writeFileSync(
    resolve(renamed, MARKER),
    `${JSON.stringify({
      version: 1,
      pid: process.pid,
      uid: process.getuid?.() ?? 0,
      token,
      createdAtMs: Date.now(),
    })}\n`,
    { flag: "wx", mode: 0o600 },
  );
  return {
    root: renamed,
    repository,
    home,
    config,
    cache,
    cleanup: () => rmSync(renamed, { force: true, recursive: true }),
  };
};
