import { expect } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  appImage,
  compose,
  docker,
  images,
  run,
  serviceId,
  serviceIdAll,
  status,
  waitForStatus,
} from "./compose-smoke-fixture";

export type ImageEvidence = {
  readonly repoDigests: readonly string[];
  readonly platforms: readonly string[];
  readonly minioTop: string;
  readonly minioUid: string;
  readonly minioGid: string;
  readonly minioData: string;
  readonly initStatus: string;
  readonly initExitCode: string;
  readonly initUser: string;
};

export const exerciseBundledProfile = (): ImageEvidence => {
  compose("bundled-s3", [
    "up",
    "-d",
    "--build",
    "--wait",
    "--wait-timeout",
    "360",
  ]);
  const web = serviceId("bundled-s3", "web");
  const caddy = serviceId("bundled-s3", "caddy");
  const minio = serviceId("bundled-s3", "minio");
  const minioInit = serviceIdAll("bundled-s3", "minio-init");
  expect(status(web, "/health/live")).toBe(200);
  expect(status(web, "/health/ready")).toBe(200);
  expect(status(web, "/legal/source")).toBe(200);
  expect(status(web, "/legal/notice")).toBe(200);
  expect(run(["inspect", "--format", "{{.Config.User}}", minio])).toBe(
    "1000:1000",
  );
  const minioTop = run(["top", minio]);
  expect(minioTop).toMatch(/\ncode\s+\d+.*minio server \/data/);
  expect(minioTop).not.toMatch(/root.*minio/);
  const minioUid = run(["exec", minio, "id", "-u"]);
  const minioGid = run(["exec", minio, "id", "-g"]);
  const minioData = run(["exec", minio, "stat", "-c", "%u:%g:%a", "/data"]);
  const initStatus = run([
    "inspect",
    "--format",
    "{{.State.Status}}",
    minioInit,
  ]);
  const initExitCode = run([
    "inspect",
    "--format",
    "{{.State.ExitCode}}",
    minioInit,
  ]);
  const initUser = run(["inspect", "--format", "{{.Config.User}}", minioInit]);
  expect(minioUid).toBe("1000");
  expect(minioGid).toBe("1000");
  expect(minioData).toMatch(/^1000:1000:(?!777$)/);
  expect(initStatus).toBe("exited");
  expect(initExitCode).toBe("0");
  expect(initUser).toBe("0:0");
  expect(
    run(["exec", caddy, "wget", "-qO-", "http://127.0.0.1:8080/legal/source"]),
  ).toContain('"license":"AGPL-3.0-only"');
  expect(
    run(["exec", caddy, "wget", "-qO-", "http://127.0.0.1:8080/legal/notice"]),
  ).toContain('"modified":true');
  for (const service of [
    "web",
    "api",
    "collab",
    "worker",
    "postgres",
    "valkey",
    "minio",
  ]) {
    expect(
      run([
        "inspect",
        "--format",
        "{{json .NetworkSettings.Ports}}",
        serviceId("bundled-s3", service),
      ]),
    ).not.toContain("HostPort");
  }
  expect(
    run(["inspect", "--format", "{{.HostConfig.ReadonlyRootfs}}", web]),
  ).toBe("true");
  expect(
    spawnSync(docker, ["exec", web, "touch", "/etc/task6-probe"]).status,
  ).not.toBe(0);
  const missingSecret = spawnSync(
    docker,
    [
      "run",
      "--rm",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--env",
      "CANVAS_ROLE=web",
      "--env",
      "PORT=8080",
      "--env",
      "DRAIN_TIMEOUT_MS=1000",
      "--env",
      "DEPENDENCY_TIMEOUT_MS=100",
      "--env",
      "POSTGRES_HOST=postgres",
      "--env",
      "POSTGRES_PORT=5432",
      "--env",
      "POSTGRES_PASSWORD_FILE=/run/secrets/missing",
      appImage,
    ],
    { encoding: "utf8" },
  );
  expect(missingSecret.status).not.toBe(0);

  run([
    "exec",
    serviceId("bundled-s3", "postgres"),
    "psql",
    "-U",
    "canvas",
    "-d",
    "canvas",
    "-c",
    "create table if not exists task6_probe(value text); insert into task6_probe values ('preserved');",
  ]);
  run([
    "exec",
    serviceId("bundled-s3", "valkey"),
    "valkey-cli",
    "set",
    "task6-probe",
    "preserved",
  ]);
  compose("bundled-s3", ["stop", "postgres"]);
  waitForStatus(web, 503);
  compose("bundled-s3", ["start", "postgres"]);
  waitForStatus(web, 200);
  compose("bundled-s3", ["stop", "valkey"]);
  waitForStatus(web, 503);
  compose("bundled-s3", ["start", "valkey"]);
  waitForStatus(web, 200);

  run([
    "exec",
    "-d",
    serviceId("bundled-s3", "api"),
    "node",
    "-e",
    "require('node:http').get('http://web:8080/_test/work?ms=2000',r=>r.resume())",
  ]);
  Bun.sleepSync(200);
  const drainStarted = Date.now();
  compose("bundled-s3", ["stop", "web"]);
  expect(Date.now() - drainStarted).toBeGreaterThanOrEqual(1500);
  compose("bundled-s3", ["start", "web"]);
  waitForStatus(serviceId("bundled-s3", "web"), 200);
  expect(
    run([
      "exec",
      serviceId("bundled-s3", "valkey"),
      "valkey-cli",
      "get",
      "task6-probe",
    ]),
  ).toBe("preserved");
  expect(
    run([
      "exec",
      serviceId("bundled-s3", "postgres"),
      "psql",
      "-U",
      "canvas",
      "-d",
      "canvas",
      "-Atc",
      "select count(*) from task6_probe where value='preserved'",
    ]),
  ).toBe("1");

  run(["pull", images[0]]);
  const repoDigests: string[] = [];
  const platforms: string[] = [];
  for (const image of images) {
    const [digestJson, platform] = run([
      "image",
      "inspect",
      image,
      "--format",
      "{{json .RepoDigests}}|{{.Os}}/{{.Architecture}}",
    ]).split("|");
    const parsed: unknown = JSON.parse(digestJson ?? "null");
    if (
      !Array.isArray(parsed) ||
      !parsed.every((value) => typeof value === "string") ||
      platform === undefined
    ) {
      throw new Error("image provenance inspection failed");
    }
    repoDigests.push(...parsed);
    platforms.push(platform);
  }
  expect(repoDigests).toHaveLength(5);
  expect(platforms.every((platform) => platform === "linux/amd64")).toBe(true);
  expect(
    run([
      "image",
      "inspect",
      appImage,
      "--format",
      '{{index .Config.Labels "org.opencontainers.image.source"}}|{{index .Config.Labels "org.opencontainers.image.revision"}}|{{index .Config.Labels "org.opencontainers.image.licenses"}}',
    ]),
  ).toContain("https://github.com/Xonline-Tech/canvas.git");
  return {
    repoDigests,
    platforms,
    minioTop,
    minioUid,
    minioGid,
    minioData,
    initStatus,
    initExitCode,
    initUser,
  };
};
