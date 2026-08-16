import { createHash } from "node:crypto";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { posix, resolve, sep } from "node:path";
import {
  containedPath,
  readContainedBytes,
} from "../../packages/testkit/src/evidence/paths";
import { VENDOR_ROOT } from "./authority";
import { ThirdPartyError } from "./errors";
import type { ThirdPartyManifest } from "./manifest";

const sha256 = (bytes: Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");

const listFiles = (
  root: string,
  vendorRoot: string,
  relative = "",
): readonly string[] => {
  const repositoryPath =
    relative === "" ? VENDOR_ROOT : posix.join(VENDOR_ROOT, relative);
  const directory = containedPath(root, repositoryPath, "vendor tree path");
  const canonical = realpathSync(directory);
  if (
    canonical !== vendorRoot &&
    !canonical.startsWith(`${vendorRoot}${sep}`)
  ) {
    throw new ThirdPartyError(`vendor path escapes root: ${repositoryPath}`);
  }
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path =
      relative === "" ? entry.name : posix.join(relative, entry.name);
    const stat = lstatSync(resolve(directory, entry.name));
    if (stat.isSymbolicLink())
      throw new ThirdPartyError(`vendored symbolic link rejected: ${path}`);
    if (stat.isDirectory()) return listFiles(root, vendorRoot, path);
    if (!stat.isFile())
      throw new ThirdPartyError(`nonregular vendor entry rejected: ${path}`);
    return [path];
  });
};

export const readRegularFile = (root: string, path: string): Buffer =>
  readContainedBytes(root, path, "vendor file");

export const verifyVendorTree = (
  root: string,
  manifest: ThirdPartyManifest,
): ReadonlyMap<string, Buffer> => {
  const vendorRoot = containedPath(root, VENDOR_ROOT, "vendor root");
  const actual = [...listFiles(root, vendorRoot)].sort();
  const expected = manifest.entries.map((entry) => entry.source_path).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new ThirdPartyError("vendored file set differs from THIRD_PARTY.yml");
  }
  const bytes = new Map<string, Buffer>();
  for (const entry of manifest.entries) {
    const body = readRegularFile(root, entry.destination);
    if (
      body
        .subarray(0, 42)
        .toString("utf8")
        .startsWith("version https://git-lfs")
    ) {
      throw new ThirdPartyError(
        `Git LFS pointer rejected: ${entry.destination}`,
      );
    }
    if (body.byteLength !== entry.size || sha256(body) !== entry.byte_sha256) {
      throw new ThirdPartyError(`vendored bytes differ: ${entry.destination}`);
    }
    bytes.set(entry.source_path, body);
  }
  return bytes;
};

export const digestFile = (root: string, path: string): string =>
  sha256(readRegularFile(root, path));
