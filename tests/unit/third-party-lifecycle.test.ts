import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { gitEnvironment } from "../../scripts/third-party/git-runtime";
import {
  createGitWorkspace,
  scavengeStaleWorkspaces,
} from "../../scripts/third-party/git-workspace";

const root = resolve(import.meta.dir, "../..");
const verifiedBun = resolve(
  root,
  ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
);

test("Git environment rejects invalid inherited proxy values", () => {
  // Given
  const previous = process.env.HTTPS_PROXY;
  process.env.HTTPS_PROXY = "file:///tmp/proxy";

  // When / Then
  expect(() =>
    gitEnvironment({
      home: "/tmp/home",
      config: "/tmp/config",
      cache: "/tmp/cache",
    }),
  ).toThrow("invalid HTTPS_PROXY");
  restore("HTTPS_PROXY", previous);
});

test("workspace scavenger removes only stale marked dead owners", () => {
  // Given
  const parent = mkdtempSync(resolve(tmpdir(), "workspace-scavenge-"));
  const unmarked = resolve(parent, "canvas-third-party-unmarked");
  mkdirSync(unmarked);
  const workspace = createGitWorkspace(parent);
  const markerName = readdirSync(workspace.root).find((name) =>
    name.startsWith(".canvas"),
  );
  if (markerName === undefined) throw new Error("workspace marker missing");
  const markerPath = resolve(workspace.root, markerName);
  const marker = JSON.parse(readFileSync(markerPath, "utf8"));
  writeFileSync(
    markerPath,
    `${JSON.stringify({ ...marker, pid: 2_147_483_647, createdAtMs: 1 })}\n`,
  );

  // When
  scavengeStaleWorkspaces(parent, Date.now());

  // Then
  expect(existsSync(workspace.root)).toBe(false);
  expect(existsSync(unmarked)).toBe(true);
  rmSync(parent, { force: true, recursive: true });
});

for (const [signal, exitCode] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const) {
  test(`production CLI ${signal} kills stalled Git and removes its workspace`, async () => {
    // Given
    const fixture = mkdtempSync(resolve(tmpdir(), "third-party-signal-"));
    const temporaryParent = resolve(fixture, "tmp");
    const fakeBin = resolve(fixture, "fake-bin");
    const marker = resolve(fixture, "fake-git-ran");
    mkdirSync(temporaryParent);
    mkdirSync(fakeBin);
    const fakeGit = resolve(fakeBin, "git");
    writeFileSync(fakeGit, `#!/bin/sh\ntouch '${marker}'\nexit 99\n`);
    chmodSync(fakeGit, 0o755);
    const sockets = new Set<import("node:net").Socket>();
    const connected = Promise.withResolvers<void>();
    const proxy = createServer((socket) => {
      sockets.add(socket);
      connected.resolve();
      socket.once("close", () => sockets.delete(socket));
    });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const address = proxy.address();
    if (address === null || typeof address === "string") {
      throw new Error("proxy address missing");
    }
    const proxyUrl = `http://127.0.0.1:${address.port}`;
    const child = spawn(verifiedBun, ["run", "third-party:verify"], {
      cwd: root,
      env: {
        PATH: `${fakeBin}:/usr/bin:/bin`,
        TMPDIR: temporaryParent,
        HTTP_PROXY: proxyUrl,
        HTTPS_PROXY: proxyUrl,
        http_proxy: proxyUrl,
        https_proxy: proxyUrl,
      },
      stdio: "ignore",
    });
    await connected.promise;

    // When
    child.kill(signal);
    const [code, closedSignal] = await once(child, "close");

    // Then
    expect(code).toBe(exitCode);
    expect(closedSignal).toBeNull();
    expect(existsSync(marker)).toBe(false);
    expect(
      readdirSync(temporaryParent).filter((name) =>
        name.startsWith("canvas-third-party-"),
      ),
    ).toEqual([]);
    expect(sockets.size).toBe(0);
    proxy.close();
    rmSync(fixture, { force: true, recursive: true });
  });
}

const restore = (name: string, value: string | undefined): void => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};
