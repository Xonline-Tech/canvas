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
const fixture = `${root}/.task1-tmp/validator-contract-fixture`;
const bun = `${root}/.toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun`;
const oci = `${fixture}/toolchain-resolution-inputs/oci/node`;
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
  const source = readFileSync(
    `${root}/toolchain-resolution-inputs/npm/react.json`,
  );
  prepare();
  mutate();
  const result = run();
  expect(result.status).toBe(1);
  expect(`${result.stderr}${result.stdout}`).toContain(message);
  expect(
    readFileSync(`${root}/toolchain-resolution-inputs/npm/react.json`),
  ).toEqual(source);
};
const syncOciDigest = (body: string) => {
  const digest = createHash("sha256").update(readFileSync(body)).digest("hex");
  const header = `${body.slice(0, -5)}.headers`;
  writeFileSync(
    header,
    readFileSync(header, "utf8")
      .replace(
        /docker-content-digest: .+/,
        `docker-content-digest: sha256:${digest}`,
      )
      .replace(/etag: .+/, `etag: "sha256:${digest}"`),
  );
};

test("rejects immutable dependency, OCI, lock, and OCI provenance contract drift", () => {
  fail(() => {
    writeFileSync(
      `${fixture}/package.json`,
      readFileSync(`${fixture}/package.json`, "utf8").replace(
        '    "react": "19.2.8",\n',
        "",
      ),
    );
    rmSync(`${fixture}/toolchain-resolution-inputs/npm/react.json`);
    rmSync(`${fixture}/toolchain-resolution-inputs/npm/react.headers`);
  }, "root dependency contract mismatch: react");
  fail(() => {
    writeFileSync(
      `${fixture}/toolchain.lock.json`,
      readFileSync(`${fixture}/toolchain.lock.json`, "utf8").replace(
        / {4}"valkey":.*\n/,
        "",
      ),
    );
    rmSync(`${fixture}/toolchain-resolution-inputs/oci/valkey.json`);
    rmSync(`${fixture}/toolchain-resolution-inputs/oci/valkey.headers`);
  }, "OCI image contract mismatch: valkey");
  fail(
    () =>
      writeFileSync(
        `${fixture}/bun.lock`,
        readFileSync(`${fixture}/bun.lock`, "utf8").replace(
          '["ansi-regex@5.0.1", ""',
          '["ansi-regex@5.0.1", "https://mirror.invalid/ansi-regex.tgz"',
        ),
      ),
    "bun lock tarball authority mismatch: ansi-regex",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/toolchain-resolution-inputs/oci/node.headers`,
        readFileSync(
          `${fixture}/toolchain-resolution-inputs/oci/node.headers`,
          "utf8",
        ).replace(
          /x-task1-source-url: .*/,
          "x-task1-source-url: https://mirror.invalid",
        ),
      ),
    "OCI source mismatch: node",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/toolchain-resolution-inputs/oci/node.headers`,
        readFileSync(
          `${fixture}/toolchain-resolution-inputs/oci/node.headers`,
          "utf8",
        ).replace(/etag: .*/, "etag: bad"),
      ),
    "OCI etag mismatch: node",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/toolchain-resolution-inputs/oci/node.headers`,
        readFileSync(
          `${fixture}/toolchain-resolution-inputs/oci/node.headers`,
          "utf8",
        ).replace(/date: .*/i, "date: bad"),
      ),
    "OCI date mismatch: node",
  );
  rmSync(fixture, { force: true, recursive: true });
}, 120000);

test("rejects OCI and direct lock drift", () => {
  fail(
    () =>
      writeFileSync(
        `${oci}.headers`,
        readFileSync(`${oci}.headers`, "utf8").replace(
          /content-type: .+/i,
          "content-type: application/json",
        ),
      ),
    "OCI media type mismatch",
  );
  fail(() => {
    writeFileSync(`${oci}.json`, "{}");
    syncOciDigest(`${oci}.json`);
  }, "OCI schema mismatch");
  fail(
    () =>
      writeFileSync(
        `${oci}.headers`,
        readFileSync(`${oci}.headers`, "utf8").replace(
          /docker-content-digest: .+/i,
          "docker-content-digest: sha256:bad",
        ),
      ),
    "OCI header digest mismatch",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/toolchain.lock.json`,
        readFileSync(`${fixture}/toolchain.lock.json`, "utf8").replace(
          "3638d9a6",
          "00000000",
        ),
      ),
    "OCI image contract mismatch: node",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/toolchain.lock.json`,
        readFileSync(`${fixture}/toolchain.lock.json`, "utf8").replace(
          '"version": "1.2.21"',
          '"version": "0.0.0"',
        ),
      ),
    "Bun toolchain mismatch",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/package.json`,
        readFileSync(`${fixture}/package.json`, "utf8").replace(
          "bun@1.2.21",
          "bun@0.0.0",
        ),
      ),
    "Bun toolchain mismatch",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/bun.lock`,
        readFileSync(`${fixture}/bun.lock`, "utf8").replace(
          '"react@19.2.8"',
          '"react@0.0.0"',
        ),
      ),
    "bun lock direct resolution mismatch",
  );
  fail(
    () =>
      writeFileSync(
        `${fixture}/bun.lock`,
        readFileSync(`${fixture}/bun.lock`, "utf8").replace(
          '["react@19.2.8", ""',
          '["react@19.2.8", "https://mirror.invalid/react.tgz"',
        ),
      ),
    "bun lock tarball authority mismatch",
  );
  for (const key of ["node", "postgres", "valkey", "caddy", "minio"])
    fail(
      () =>
        writeFileSync(
          `${fixture}/toolchain.lock.json`,
          readFileSync(`${fixture}/toolchain.lock.json`, "utf8").replace(
            new RegExp(`("${key}":\\s*)"[^"]+"`),
            '$1"wrong:tag@sha256:0000000000000000000000000000000000000000000000000000000000000000"',
          ),
        ),
      `OCI image contract mismatch: ${key}`,
    );
  rmSync(fixture, { force: true, recursive: true });
}, 120000);
