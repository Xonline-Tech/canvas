import { isAbsolute, posix } from "node:path";
import { z } from "zod";
import { readContainedText } from "../../packages/testkit/src/evidence/paths";
import {
  COPYRIGHT_OBSERVATION,
  LICENSE_ID,
  PINNED_ENTRIES,
  SOURCE_COMMIT,
  SOURCE_TREE,
  SOURCE_URL,
  VENDOR_ROOT,
} from "./authority";
import {
  CONSUMER_CONTRACT,
  CONSUMER_TASK_IDS,
  consumersFor,
} from "./consumer-contract";
import { ThirdPartyError } from "./errors";

const safePathSchema = z
  .string()
  .min(1)
  .superRefine((path, context) => {
    const valid =
      !isAbsolute(path) &&
      !path.includes("\\") &&
      !path.includes("\0") &&
      path === posix.normalize(path) &&
      !path.split("/").some((segment) => segment === "." || segment === "..");
    if (!valid) context.addIssue({ code: "custom", message: "unsafe path" });
  });
const sha1Schema = z.string().regex(/^[a-f0-9]{40}$/);
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const taskIdsSchema = z
  .array(z.number().int().min(1).max(83))
  .min(1)
  .refine(
    (ids) =>
      ids.every((id, index) => {
        const previous = ids[index - 1];
        return index === 0 || (previous !== undefined && previous < id);
      }),
    {
      message: "consumer task IDs must be sorted and unique",
    },
  );

const entrySchema = z
  .object({
    source_path: safePathSchema,
    git_blob_sha1: sha1Schema,
    byte_sha256: sha256Schema,
    size: z.number().int().positive(),
    mode: z.literal("100644"),
    license: z.literal(LICENSE_ID),
    observed_copyright_header_status: z.enum([
      "license-text-copyright-not-project-notice",
      "no-copyright-or-license-header-observed",
    ]),
    destination: safePathSchema,
    modification: z.literal("unmodified"),
    consumer_task_ids: taskIdsSchema,
  })
  .strict();

export const manifestSchema = z
  .object({
    schema_version: z.literal(1),
    serialization: z.literal("canonical JSON; YAML 1.2 subset"),
    source: z
      .object({
        url: z.literal(SOURCE_URL),
        commit: z.literal(SOURCE_COMMIT),
        root_tree: z.literal(SOURCE_TREE),
      })
      .strict(),
    license_conclusion: z.literal(LICENSE_ID),
    root_license: z
      .object({
        path: z.literal("LICENSE"),
        git_blob_sha1: z.literal(PINNED_ENTRIES[0].gitBlobSha1),
        byte_sha256: z.literal(PINNED_ENTRIES[0].byteSha256),
        size: z.literal(PINNED_ENTRIES[0].size),
        mode: z.literal("100644"),
      })
      .strict(),
    project_copyright: z
      .object({
        status: z.literal(COPYRIGHT_OBSERVATION.status),
        detail: z.literal(COPYRIGHT_OBSERVATION.detail),
      })
      .strict(),
    entries: z.array(entrySchema).length(PINNED_ENTRIES.length),
  })
  .strict();

export type ThirdPartyManifest = z.infer<typeof manifestSchema>;
export type ThirdPartyEntry = ThirdPartyManifest["entries"][number];

const expectedEntries = PINNED_ENTRIES.map((entry) => ({
  source_path: entry.sourcePath,
  git_blob_sha1: entry.gitBlobSha1,
  byte_sha256: entry.byteSha256,
  size: entry.size,
  mode: entry.mode,
  license: LICENSE_ID,
  observed_copyright_header_status: entry.headerStatus,
  destination: `${VENDOR_ROOT}/${entry.sourcePath}`,
  modification: "unmodified",
  consumer_task_ids: consumersFor(entry.sourcePath),
}));

export const canonicalManifest = (manifest: ThirdPartyManifest): string =>
  `${JSON.stringify(manifest, null, 2)}\n`;

export const readManifest = (root: string): ThirdPartyManifest => {
  const text = readContainedText(
    root,
    "THIRD_PARTY.yml",
    "third-party manifest",
  );
  const parsed: unknown = JSON.parse(text);
  const manifest = manifestSchema.parse(parsed);
  if (canonicalManifest(manifest) !== text) {
    throw new ThirdPartyError("THIRD_PARTY.yml is not canonical JSON");
  }
  const sourcePaths = manifest.entries.map((entry) => entry.source_path);
  const destinations = manifest.entries.map((entry) => entry.destination);
  if (
    new Set(sourcePaths).size !== sourcePaths.length ||
    new Set(destinations).size !== destinations.length
  ) {
    throw new ThirdPartyError("THIRD_PARTY.yml contains duplicate entries");
  }
  if (JSON.stringify(manifest.entries) !== JSON.stringify(expectedEntries)) {
    throw new ThirdPartyError(
      "THIRD_PARTY.yml differs from the pinned entry authority",
    );
  }
  const pinnedPaths = new Set(PINNED_ENTRIES.map((entry) => entry.sourcePath));
  if (
    CONSUMER_CONTRACT.some((consumer) =>
      consumer.sourcePaths.some((path) => !pinnedPaths.has(path)),
    )
  ) {
    throw new ThirdPartyError("consumer mapping references an unpinned file");
  }
  const consumers = [
    ...new Set(manifest.entries.flatMap((entry) => entry.consumer_task_ids)),
  ].sort((left, right) => left - right);
  if (JSON.stringify(consumers) !== JSON.stringify(CONSUMER_TASK_IDS)) {
    throw new ThirdPartyError(
      "manifest consumer union differs from plan contract",
    );
  }
  return manifest;
};
