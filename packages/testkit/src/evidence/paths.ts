import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { isAbsolute, join, resolve, sep } from "node:path";
import { EvidenceError } from "./errors";

export const relativeSegments = (
  path: string,
  description: string,
): readonly string[] => {
  const segments = path.split("/");
  const hasControlCharacter = [...path].some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
  if (
    path.length === 0 ||
    hasControlCharacter ||
    path.includes("\\") ||
    isAbsolute(path) ||
    segments.some(
      (segment) => segment.length === 0 || segment === "." || segment === "..",
    )
  ) {
    throw new EvidenceError(
      "boundary",
      `invalid relative ${description}: ${path}`,
    );
  }
  return segments;
};

const contained = (
  root: string,
  path: string,
  description: string,
  allowMissing: boolean,
): string => {
  let rootPath: string;
  try {
    rootPath = realpathSync(root);
  } catch (error) {
    throw new EvidenceError("boundary", `invalid containment root: ${root}`, {
      cause: error,
    });
  }
  const segments = relativeSegments(path, description);
  let current = rootPath;
  let missing = false;
  let missingParent = rootPath;
  let missingIndex = segments.length;
  for (const [index, segment] of segments.entries()) {
    const parent = current;
    current = join(current, segment);
    if (missing) continue;
    try {
      const stat = lstatSync(current);
      if (stat.isSymbolicLink()) {
        throw new EvidenceError(
          "boundary",
          `symbolic link in ${description}: ${path}`,
        );
      }
      if (index < segments.length - 1 && !stat.isDirectory()) {
        throw new EvidenceError(
          "boundary",
          `non-directory component in ${description}: ${path}`,
        );
      }
    } catch (error) {
      if (error instanceof EvidenceError) throw error;
      if (
        allowMissing &&
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        missing = true;
        missingParent = parent;
        missingIndex = index;
        continue;
      }
      throw new EvidenceError(
        "boundary",
        `cannot inspect ${description}: ${path}`,
        {
          cause: error,
        },
      );
    }
  }
  const existingParent = missing ? realpathSync(missingParent) : current;
  const canonical = missing ? existingParent : realpathSync(current);
  if (canonical !== rootPath && !canonical.startsWith(`${rootPath}${sep}`)) {
    throw new EvidenceError("boundary", `${description} escapes root: ${path}`);
  }
  return missing ? join(canonical, ...segments.slice(missingIndex)) : canonical;
};

const descriptorRealpath = (descriptor: number): string | undefined => {
  for (const root of ["/proc/self/fd", "/dev/fd"] as const) {
    if (!existsSync(root)) continue;
    try {
      return realpathSync(join(root, String(descriptor)));
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        (error.code === "ENOENT" || error.code === "ENOTDIR")
      ) {
        continue;
      }
      throw new EvidenceError(
        "boundary",
        "cannot verify opened file descriptor",
        { cause: error },
      );
    }
  }
  return undefined;
};

const assertOpenedFile = (
  descriptor: number,
  candidate: string,
  description: string,
): void => {
  const descriptorStat = fstatSync(descriptor);
  const candidateStat = lstatSync(candidate);
  const openedPath = descriptorRealpath(descriptor);
  if (
    !descriptorStat.isFile() ||
    !candidateStat.isFile() ||
    descriptorStat.dev !== candidateStat.dev ||
    descriptorStat.ino !== candidateStat.ino ||
    (openedPath !== undefined && openedPath !== realpathSync(candidate))
  ) {
    throw new EvidenceError(
      "boundary",
      `${description} changed while it was opened`,
    );
  }
};

export const containedPath = (
  root: string,
  path: string,
  description: string,
): string => contained(root, path, description, false);

export const containedOutputPath = (
  root: string,
  path: string,
  description: string,
): string => contained(root, path, description, true);

export const readContainedText = (
  root: string,
  path: string,
  description: string,
): string => {
  const candidate = containedPath(root, path, description);
  const descriptor = openSync(
    candidate,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const rechecked = containedPath(root, path, description);
    assertOpenedFile(descriptor, rechecked, description);
    return readFileSync(descriptor, "utf8");
  } finally {
    closeSync(descriptor);
  }
};

export const readContainedBytes = (
  root: string,
  path: string,
  description: string,
): Buffer => {
  const candidate = containedPath(root, path, description);
  const descriptor = openSync(
    candidate,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const rechecked = containedPath(root, path, description);
    assertOpenedFile(descriptor, rechecked, description);
    return readFileSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
};

export const readNoFollowText = (path: string, description: string): string => {
  const candidate = safeOutputPath(path, description);
  const descriptor = openSync(
    candidate,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const rechecked = safeOutputPath(path, description);
    assertOpenedFile(descriptor, rechecked, description);
    return readFileSync(descriptor, "utf8");
  } finally {
    closeSync(descriptor);
  }
};

export const safeOutputPath = (path: string, description: string): string => {
  if (!isAbsolute(path)) {
    throw new EvidenceError(
      "boundary",
      `${description} must be absolute: ${path}`,
    );
  }
  const normalized = resolve(path);
  let current = normalized;
  while (true) {
    try {
      const stat = lstatSync(current);
      if (stat.isSymbolicLink()) {
        throw new EvidenceError(
          "boundary",
          `symbolic link in ${description}: ${path}`,
        );
      }
      if (current === "/") return normalized;
      current = resolve(current, "..");
    } catch (error) {
      if (error instanceof EvidenceError) throw error;
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        current = resolve(current, "..");
        continue;
      }
      throw new EvidenceError(
        "boundary",
        `cannot inspect ${description}: ${path}`,
        {
          cause: error,
        },
      );
    }
  }
};

export const planDescriptor = (root: string, plan: string): string => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plan)) {
    throw new EvidenceError("plan", `invalid plan id: ${plan}`);
  }
  return containedPath(root, `.omo/plans/${plan}.md`, "plan descriptor");
};
