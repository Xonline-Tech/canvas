import {
  accessSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  realpathSync,
} from "node:fs";
import { GitProcessError } from "./errors";

export const CANONICAL_GIT = "/usr/bin/git" as const;
const proxyNames = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "http_proxy",
  "https_proxy",
  "NO_PROXY",
  "no_proxy",
] as const;

export type GitHomes = {
  readonly home: string;
  readonly config: string;
  readonly cache: string;
};

export const verifyCanonicalGit = (): void => {
  const pathStat = lstatSync(CANONICAL_GIT);
  if (!pathStat.isFile() || realpathSync(CANONICAL_GIT) !== CANONICAL_GIT) {
    throw new GitProcessError(
      "canonical /usr/bin/git is not a regular file",
      false,
    );
  }
  accessSync(CANONICAL_GIT, constants.X_OK);
  const descriptor = openSync(
    CANONICAL_GIT,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const opened = fstatSync(descriptor);
    if (
      !opened.isFile() ||
      opened.dev !== pathStat.dev ||
      opened.ino !== pathStat.ino
    ) {
      throw new GitProcessError("canonical git changed while opened", false);
    }
  } finally {
    closeSync(descriptor);
  }
};

const validatedProxy = (name: string, value: string): string => {
  if (name === "NO_PROXY" || name === "no_proxy") {
    if (!/^[A-Za-z0-9.*,:_[\]-]+$/.test(value)) {
      throw new GitProcessError(`invalid ${name}`, false);
    }
    return value;
  }
  const url = new URL(value);
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.hostname.length === 0 ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.hash.length > 0
  ) {
    throw new GitProcessError(`invalid ${name}`, false);
  }
  return url.href;
};

export const gitEnvironment = (homes: GitHomes): NodeJS.ProcessEnv => {
  const environment: NodeJS.ProcessEnv = {
    PATH: "/usr/bin:/bin",
    HOME: homes.home,
    XDG_CONFIG_HOME: homes.config,
    XDG_CACHE_HOME: homes.cache,
    LANG: "C",
    LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
  };
  for (const name of proxyNames) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = validatedProxy(name, value);
  }
  return environment;
};
