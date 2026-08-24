import {
  type ProjectId,
  ProjectIdSchema,
  type UploadId,
  UploadIdSchema,
} from "@canvas/contracts";
import { type ProjectActor, requireAccess } from "@canvas/projects";
import postgres, { type Sql } from "postgres";
import { z } from "zod";
import type { createMultipartService, MultipartPart } from "./multipart";

type MultipartService = ReturnType<typeof createMultipartService>;
const initiateSchema = z
  .object({
    projectId: ProjectIdSchema,
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/),
    expectedLength: z
      .number()
      .int()
      .nonnegative()
      .max(2 * 1024 ** 3),
    contentType: z.enum([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
      "video/mp4",
      "video/webm",
    ]),
  })
  .strict();
const partsSchema = z
  .array(
    z
      .object({
        partNumber: z.number().int().min(1).max(10_000),
        etag: z.string().min(1),
        checksumSha256: z.string().length(44),
      })
      .strict(),
  )
  .min(1)
  .max(10_000);

export type StorageObjectRecord = {
  readonly id: UploadId;
  readonly projectId: ProjectId;
  readonly objectKey: string;
  readonly objectSha256: string;
  readonly sizeBytes: number;
  readonly contentType: string;
  readonly encryption: string;
  readonly probeReceiptSha256: string | null;
  readonly multipartUploadId: string | null;
  readonly state: "initiated" | "finalized" | "orphaned" | "deleted";
  readonly finalizedAt: Date | null;
  readonly orphanedAt: Date | null;
};

const columns = `id, project_id as "projectId", object_key as "objectKey", object_sha256 as "objectSha256", size_bytes::float8 as "sizeBytes", content_type as "contentType", encryption, probe_receipt_sha256 as "probeReceiptSha256", multipart_upload_id as "multipartUploadId", state, finalized_at as "finalizedAt", orphaned_at as "orphanedAt"`;

export class StorageDomainError extends Error {
  readonly name = "StorageDomainError";
  constructor(
    readonly code: "not_found" | "conflict" | "invalid",
    readonly status: 400 | 404 | 409,
  ) {
    super(code);
  }
}

export type StorageRegistryOptions = {
  readonly sql: Sql;
  readonly multipart: MultipartService;
  readonly organizationId: string;
  readonly generateId: () => string;
  readonly now: () => string;
  readonly afterObjectFinalize?: () => Promise<void>;
};

export const createStorageRegistry = (options: StorageRegistryOptions) =>
  Object.freeze({
    initiate: async (actor: ProjectActor, raw: unknown) => {
      const input = initiateSchema.parse(raw);
      await requireAccess(options.sql, actor, input.projectId, "canvas:write");
      const id = UploadIdSchema.parse(options.generateId());
      const keyInput = {
        organizationId: options.organizationId,
        projectId: input.projectId,
        objectId: id,
      };
      const started = await options.multipart.initiate({
        keyInput,
        objectId: id,
        expectedSha256: input.expectedSha256,
        expectedLength: input.expectedLength,
        contentType: input.contentType,
      });
      try {
        const rows = await options.sql<readonly StorageObjectRecord[]>`
          insert into storage_objects (id, project_id, object_key, object_sha256, size_bytes, content_type, encryption, multipart_upload_id, state)
          values (${id}, ${input.projectId}, ${started.key}, ${input.expectedSha256}, ${input.expectedLength}, ${input.contentType}, ${started.encryption}, ${started.uploadId}, 'initiated')
          returning ${options.sql.unsafe(columns)}
        `;
        const row = rows[0];
        if (row === undefined) throw new StorageDomainError("conflict", 409);
        return row;
      } catch (error) {
        await options.multipart.abort(keyInput, started.uploadId);
        if (error instanceof postgres.PostgresError && error.code === "23505")
          throw new StorageDomainError("conflict", 409);
        throw error;
      }
    },
    presignPart: async (
      actor: ProjectActor,
      projectId: ProjectId,
      objectId: UploadId,
      partNumber: number,
      checksumSha256: string,
    ) => {
      await requireAccess(options.sql, actor, projectId, "canvas:write");
      const rows = await options.sql<readonly StorageObjectRecord[]>`
        select ${options.sql.unsafe(columns)} from storage_objects
        where id = ${objectId} and project_id = ${projectId} and state = 'initiated'
      `;
      const row = rows[0];
      if (row === undefined || row.multipartUploadId === null)
        throw new StorageDomainError("not_found", 404);
      return {
        url: await options.multipart.presignPart(
          { organizationId: options.organizationId, projectId, objectId },
          row.multipartUploadId,
          partNumber,
          checksumSha256,
        ),
      };
    },
    finalize: async (
      actor: ProjectActor,
      projectId: ProjectId,
      objectId: UploadId,
      rawParts: unknown,
    ) => {
      await requireAccess(options.sql, actor, projectId, "canvas:write");
      const parts: readonly MultipartPart[] = partsSchema.parse(rawParts);
      const rows = await options.sql<readonly StorageObjectRecord[]>`
        select ${options.sql.unsafe(columns)} from storage_objects where id = ${objectId} and project_id = ${projectId}
      `;
      const row = rows[0];
      if (row === undefined) throw new StorageDomainError("not_found", 404);
      if (row.state === "finalized") return row;
      if (row.state !== "initiated" || row.multipartUploadId === null)
        throw new StorageDomainError("conflict", 409);
      const finalized = await options.multipart.finalize({
        keyInput: {
          organizationId: options.organizationId,
          projectId,
          objectId,
        },
        objectId,
        expectedSha256: row.objectSha256,
        expectedLength: row.sizeBytes,
        contentType: row.contentType,
        uploadId: row.multipartUploadId,
        parts,
      });
      await options.afterObjectFinalize?.();
      const updated = await options.sql<readonly StorageObjectRecord[]>`
        update storage_objects set state = 'finalized', probe_receipt_sha256 = ${finalized.receiptSha256}, finalized_at = ${options.now()}, multipart_upload_id = null
        where id = ${objectId} and project_id = ${projectId} and state = 'initiated'
        returning ${options.sql.unsafe(columns)}
      `;
      const result = updated[0];
      if (result !== undefined) return result;
      const retry = await options.sql<readonly StorageObjectRecord[]>`
        select ${options.sql.unsafe(columns)} from storage_objects where id = ${objectId} and project_id = ${projectId} and state = 'finalized'
      `;
      const retryRow = retry[0];
      if (retryRow === undefined) throw new StorageDomainError("conflict", 409);
      return retryRow;
    },
    abort: async (
      actor: ProjectActor,
      projectId: ProjectId,
      objectId: UploadId,
    ) => {
      await requireAccess(options.sql, actor, projectId, "canvas:write");
      const rows = await options.sql<readonly StorageObjectRecord[]>`
        select ${options.sql.unsafe(columns)} from storage_objects where id = ${objectId} and project_id = ${projectId} and state = 'initiated'
      `;
      const row = rows[0];
      if (row === undefined || row.multipartUploadId === null) return;
      await options.multipart.abort(
        { organizationId: options.organizationId, projectId, objectId },
        row.multipartUploadId,
      );
      await options.sql`
        update storage_objects set state = 'deleted', multipart_upload_id = null where id = ${objectId} and state = 'initiated'
      `;
    },
    reconcileOrphans: async (olderThan: string) => {
      const rows = await options.sql<readonly StorageObjectRecord[]>`
        select ${options.sql.unsafe(columns)} from storage_objects
        where state = 'initiated' and created_at < ${olderThan} order by id for update skip locked
      `;
      for (const row of rows) {
        const keyInput = {
          organizationId: options.organizationId,
          projectId: row.projectId,
          objectId: row.id,
        };
        try {
          const recovered = await options.multipart.recover({
            keyInput,
            objectId: row.id,
            expectedSha256: row.objectSha256,
            expectedLength: row.sizeBytes,
            contentType: row.contentType,
          });
          await options.sql`
            update storage_objects set state = 'finalized', finalized_at = ${options.now()}, probe_receipt_sha256 = ${recovered.receiptSha256}, multipart_upload_id = null
            where id = ${row.id} and state = 'initiated'
          `;
          continue;
        } catch (error) {
          if (row.multipartUploadId === null) throw error;
          try {
            await options.multipart.abort(keyInput, row.multipartUploadId);
          } catch (abortError) {
            await options.multipart.discard(keyInput);
            if (!(abortError instanceof Error)) throw abortError;
          }
        }
        await options.sql`
          update storage_objects set state = 'orphaned', orphaned_at = ${options.now()}, multipart_upload_id = null
          where id = ${row.id} and state = 'initiated'
        `;
      }
      return rows.length;
    },
  });
