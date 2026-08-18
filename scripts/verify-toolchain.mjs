import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expectedDependencies, expectedImages } from "./toolchain-contract.mjs";

const root = process.cwd();
const sha256 = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`malformed JSON: ${path}`);
  }
};
const readLock = (path) => {
  const source = readFileSync(path, "utf8");
  let quoted = false;
  let escaped = false;
  let output = "";
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      output += character;
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') quoted = true;
    if (character === ",") {
      const following = source.slice(index + 1).trimStart()[0];
      if (following === "}" || following === "]") continue;
    }
    output += character;
  }
  return JSON.parse(output);
};
const fileKey = (name) => name.replaceAll("/", "_");
const headers = (path) =>
  Object.fromEntries(
    readFileSync(path, "utf8")
      .split(/\r?\n/)
      .flatMap((line) => {
        if (line.startsWith(":status:"))
          return [[":status", line.slice(8).trim()]];
        const match = line.match(/^([^:]+):\s*(.+)$/);
        return match ? [[match[1].toLowerCase(), match[2]]] : [];
      }),
  );
const files = (directory) =>
  readdirSync(directory)
    .filter((name) => !name.startsWith("."))
    .sort();
const packageJson = readJson(join(root, "package.json"));
const lock = readLock(join(root, "bun.lock"));
const toolchain = readJson(join(root, "toolchain.lock.json"));
if (
  readFileSync(join(root, "bunfig.toml"), "utf8").trim() !==
  '[install]\nregistry = "https://registry.npmjs.org"'
)
  throw new Error("Bun registry authority mismatch");
const direct = { ...packageJson.dependencies, ...packageJson.devDependencies };
for (const [name, version] of Object.entries(expectedDependencies))
  if (direct[name] !== version)
    throw new Error(`root dependency contract mismatch: ${name}`);
for (const name of Object.keys(direct))
  if (!(name in expectedDependencies))
    throw new Error(`root dependency contract mismatch: unexpected ${name}`);
const npmDir = join(root, "toolchain-resolution-inputs/npm");
const ociDir = join(root, "toolchain-resolution-inputs/oci");
const expectedNpm = new Set(
  Object.keys(expectedDependencies).map((name) => `${fileKey(name)}.json`),
);
const expectedOci = new Set(
  Object.keys(expectedImages).map((key) => `${key}.json`),
);
for (const [key, expected] of Object.entries(expectedImages))
  if (
    toolchain.images?.[key] !==
    `${expected.reference}@sha256:${expected.digest}`
  )
    throw new Error(`OCI image contract mismatch: ${key}`);
for (const key of Object.keys(toolchain.images ?? {}))
  if (!(key in expectedImages))
    throw new Error(`OCI image contract mismatch: unexpected ${key}`);
const assertExactPairs = (directory, expected) => {
  const actual = new Set(files(directory));
  for (const name of expected) {
    if (!actual.has(name) || !actual.has(name.replace(/\.json$/, ".headers")))
      throw new Error(`missing snapshot pair: ${name}`);
  }
  for (const name of actual)
    if (
      !expected.has(name) &&
      !expected.has(name.replace(/\.headers$/, ".json"))
    )
      throw new Error(`extra snapshot file: ${name}`);
  for (const name of actual)
    if (statSync(join(directory, name)).size === 0)
      throw new Error(`empty snapshot file: ${name}`);
};
assertExactPairs(npmDir, expectedNpm);
assertExactPairs(ociDir, expectedOci);
for (const [name, version] of Object.entries(expectedDependencies)) {
  const body = join(npmDir, `${fileKey(name)}.json`);
  const header = headers(body.replace(/\.json$/, ".headers"));
  const packument = readJson(body);
  if (header[":status"] !== "200")
    throw new Error(`invalid npm status: ${name}`);
  if (
    !/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(
      header.date ?? "",
    )
  )
    throw new Error(`invalid npm date: ${name}`);
  if (!/^"?[a-f0-9]{16,}"?$/i.test(header.etag ?? ""))
    throw new Error(`invalid npm etag: ${name}`);
  if (header["x-task1-source-url"] !== `https://registry.npmjs.org/${name}`)
    throw new Error(`invalid npm source: ${name}`);
  if (
    !/^[a-f0-9]{64}$/i.test(header["x-task1-body-sha256"] ?? "") ||
    header["x-task1-body-sha256"] !== sha256(body)
  )
    throw new Error(`invalid npm body digest: ${name}`);
  const selected = packument.versions?.[version];
  if (packument.name !== name)
    throw new Error(`npm package identity mismatch: ${name}`);
  if (!selected) throw new Error(`npm selected version mismatch: ${name}`);
  if (!selected.dist?.integrity)
    throw new Error(`npm integrity missing: ${name}`);
  if (!selected.dist.tarball?.startsWith("https://registry.npmjs.org/"))
    throw new Error(`npm tarball authority mismatch: ${name}`);
  if (
    lock.workspaces?.[""]?.dependencies?.[name] !== version &&
    lock.workspaces?.[""]?.devDependencies?.[name] !== version
  )
    throw new Error(`bun lock version mismatch: ${name}`);
  const resolution = lock.packages?.[name];
  if (!Array.isArray(resolution) || resolution[0] !== `${name}@${version}`)
    throw new Error(`bun lock direct resolution mismatch: ${name}`);
  if (
    typeof resolution[1] !== "string" ||
    (resolution[1] !== "" &&
      !resolution[1].startsWith("https://registry.npmjs.org/"))
  )
    throw new Error(`bun lock tarball authority mismatch: ${name}`);
}
for (const [key, expected] of Object.entries(expectedImages)) {
  const body = join(ociDir, `${key}.json`);
  const header = headers(body.replace(/\.json$/, ".headers"));
  const value = readJson(body);
  if (header[":status"] !== "200")
    throw new Error(`OCI status mismatch: ${key}`);
  if (
    !/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(
      header.date ?? "",
    )
  )
    throw new Error(`OCI date mismatch: ${key}`);
  if (header["docker-content-digest"] !== `sha256:${sha256(body)}`)
    throw new Error(`OCI header digest mismatch: ${key}`);
  if (header.etag !== `"${header["docker-content-digest"]}"`)
    throw new Error(`OCI etag mismatch: ${key}`);
  if (header["x-task1-source-url"] !== expected.source)
    throw new Error(`OCI source mismatch: ${key}`);
  if (
    ![
      "application/vnd.oci.image.index.v1+json",
      "application/vnd.docker.distribution.manifest.list.v2+json",
    ].includes(header["content-type"])
  )
    throw new Error(`OCI media type mismatch: ${key}`);
  if (!Array.isArray(value.manifests))
    throw new Error(`OCI schema mismatch: ${key}`);
  if (expected.digest !== sha256(body))
    throw new Error(`OCI toolchain digest mismatch: ${key}`);
  if (expected.childDigest !== undefined) {
    const selected = value.manifests.filter(
      (manifest) =>
        manifest.platform?.os === "linux" &&
        manifest.platform?.architecture === "amd64",
    );
    if (selected.length !== 1 || selected[0]?.digest !== expected.childDigest)
      throw new Error(`OCI amd64 child digest mismatch: ${key}`);
  }
}
for (const [name, resolution] of Object.entries(lock.packages ?? {}))
  if (
    Array.isArray(resolution) &&
    typeof resolution[1] === "string" &&
    resolution[1] !== "" &&
    !resolution[1].startsWith("https://registry.npmjs.org/")
  )
    throw new Error(`bun lock tarball authority mismatch: ${name}`);
if (
  packageJson.packageManager !== `bun@${toolchain.bun.version}` ||
  toolchain.bun.version !== "1.2.21" ||
  toolchain.bun.archive !== "bun-linux-x64-baseline.zip" ||
  !/^[a-f0-9]{64}$/.test(toolchain.bun.sha256) ||
  !/^[a-f0-9]{64}$/.test(toolchain.bun.binarySha256)
)
  throw new Error("Bun toolchain mismatch");
for (const forbidden of [
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "npm-shrinkwrap.json",
]) {
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (
        [
          ".git",
          "node_modules",
          ".toolchain",
          ".task1-tmp",
          ".turbo",
          "dist",
          "build",
        ].includes(entry.name)
      )
        continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (
        entry.name === forbidden ||
        (entry.name === "bun.lock" && relative(root, path) !== "bun.lock")
      )
        throw new Error(`competing lockfile: ${relative(root, path)}`);
    }
  };
  visit(root);
}
console.log("frozen inputs verified offline");
