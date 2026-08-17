import { expect, test } from "bun:test";
import { exerciseBundledProfile } from "./compose-smoke-bundled";
import { exerciseExternalS3Profile } from "./compose-smoke-external";
import {
  docker,
  removeSecretDirectory,
  removeTaskResources,
  snapshot,
} from "./compose-smoke-fixture";

test("compose-smoke boots bundled and external S3 with bounded failure and drain", () => {
  // Given
  const baseline = snapshot();
  let repoDigests: readonly string[] = [];
  let platforms: readonly string[] = [];
  let minioEvidence: Readonly<Record<string, string>> = {};
  try {
    // When
    const imageEvidence = exerciseBundledProfile();
    repoDigests = imageEvidence.repoDigests;
    platforms = imageEvidence.platforms;
    minioEvidence = {
      top: imageEvidence.minioTop,
      uid: imageEvidence.minioUid,
      gid: imageEvidence.minioGid,
      data: imageEvidence.minioData,
      initStatus: imageEvidence.initStatus,
      initExitCode: imageEvidence.initExitCode,
      initUser: imageEvidence.initUser,
    };
    exerciseExternalS3Profile();
  } finally {
    const final = removeTaskResources(baseline);
    removeSecretDirectory();

    // Then
    expect(final).toEqual(baseline);
    process.stdout.write(
      `TASK6_COMPOSE_EVIDENCE=${JSON.stringify({ dockerCli: docker, lifecycleMode: "explicit-label-reaper-v1", baseline, final, bundledProfile: "passed", externalS3Profile: "passed" })}\nTASK6_IMAGE_EVIDENCE=${JSON.stringify({ repoDigests, platforms })}\nTASK6_MINIO_EVIDENCE=${JSON.stringify(minioEvidence)}\n`,
    );
  }
}, 900_000);
