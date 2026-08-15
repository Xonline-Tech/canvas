import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";

const root = process.cwd();
const fixture = `${root}/.task1-tmp/validator-fixture`;
const bun = `${root}/.toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun`;
const treeHash = () =>
  createHash("sha256")
    .update(readFileSync(`${root}/toolchain-resolution-inputs/npm/react.json`))
    .update(readFileSync(`${root}/toolchain-resolution-inputs/oci/node.json`))
    .digest("hex");
const prepare = () => {
  rmSync(fixture, { force: true, recursive: true });
  mkdirSync(fixture, { recursive: true });
  for (const path of [
    "package.json",
    "bun.lock",
    "bunfig.toml",
    "toolchain.lock.json",
    "toolchain-resolution-inputs",
    "scripts",
  ])
    cpSync(`${root}/${path}`, `${fixture}/${path}`, { recursive: true });
};
const run = () =>
  spawnSync(bun, ["scripts/verify-toolchain.mjs"], {
    cwd: fixture,
    encoding: "utf8",
  });
const fail = (mutate: () => void, message: string) => {
  const source = treeHash();
  prepare();
  mutate();
  const result = run();
  expect(result.status).toBe(1);
  expect(`${result.stderr}${result.stdout}`).toContain(message);
  expect(treeHash()).toBe(source);
};
const npm = `${fixture}/toolchain-resolution-inputs/npm/react`;
const oci = `${fixture}/toolchain-resolution-inputs/oci/node`;
const syncDigest = (body: string) => {
  const digest = createHash("sha256").update(readFileSync(body)).digest("hex");
  const header = `${body.slice(0, -5)}.headers`;
  writeFileSync(
    header,
    readFileSync(header, "utf8").replace(
      /x-task1-body-sha256: .+/,
      `x-task1-body-sha256: ${digest}`,
    ),
  );
};
test("rejects complete adversarial snapshot table", () => {
  fail(() => rmSync(`${npm}.json`), "missing snapshot pair");
  fail(
    () =>
      writeFileSync(
        `${fixture}/toolchain-resolution-inputs/npm/extra.json`,
        "{}",
      ),
    "extra snapshot file",
  );
  fail(() => writeFileSync(`${npm}.json`, ""), "empty snapshot file");
  fail(() => writeFileSync(`${npm}.headers`, ""), "empty snapshot file");
  fail(() => writeFileSync(`${npm}.json`, "{"), "malformed JSON");
  fail(() => writeFileSync(`${oci}.json`, "{"), "malformed JSON");
  fail(
    () =>
      writeFileSync(
        `${npm}.headers`,
        readFileSync(`${npm}.headers`, "utf8").replace(
          ":status: 200",
          ":status: 500",
        ),
      ),
    "invalid npm status",
  );
  fail(
    () =>
      writeFileSync(
        `${npm}.headers`,
        readFileSync(`${npm}.headers`, "utf8").replace("date:", "date: bad"),
      ),
    "invalid npm date",
  );
  fail(
    () =>
      writeFileSync(
        `${npm}.headers`,
        readFileSync(`${npm}.headers`, "utf8").replace("etag:", "etag: bad"),
      ),
    "invalid npm etag",
  );
  fail(
    () =>
      writeFileSync(
        `${npm}.headers`,
        readFileSync(`${npm}.headers`, "utf8").replace(
          "https://registry.npmjs.org/react",
          "https://mirror.invalid/react",
        ),
      ),
    "invalid npm source",
  );
  fail(
    () =>
      writeFileSync(
        `${npm}.headers`,
        readFileSync(`${npm}.headers`, "utf8").replace(
          /x-task1-body-sha256: .+/,
          "x-task1-body-sha256: bad",
        ),
      ),
    "invalid npm body digest",
  );
  fail(() => {
    writeFileSync(
      `${npm}.json`,
      readFileSync(`${npm}.json`, "utf8").replace(
        '"name":"react"',
        '"name":"wrong"',
      ),
    );
    syncDigest(`${npm}.json`);
  }, "npm package identity mismatch");
  fail(() => {
    writeFileSync(
      `${npm}.json`,
      readFileSync(`${npm}.json`, "utf8").replace('"19.2.8":', '"19.2.7":'),
    );
    syncDigest(`${npm}.json`);
  }, "npm selected version mismatch");
  fail(() => {
    writeFileSync(
      `${npm}.json`,
      readFileSync(`${npm}.json`, "utf8").replace(
        "https://registry.npmjs.org/react/-/react-19.2.8.tgz",
        "https://mirror.invalid/react.tgz",
      ),
    );
    syncDigest(`${npm}.json`);
  }, "npm tarball authority mismatch");
  fail(
    () => writeFileSync(`${fixture}/package-lock.json`, "{}"),
    "competing lockfile",
  );
  fail(() => {
    mkdirSync(`${fixture}/nested`);
    writeFileSync(`${fixture}/nested/bun.lock`, "{}");
  }, "competing lockfile");
  fail(() => {
    mkdirSync(`${fixture}/nested`);
    writeFileSync(`${fixture}/nested/npm-shrinkwrap.json`, "{}");
  }, "competing lockfile");
  rmSync(fixture, { force: true, recursive: true });
}, 120000);
