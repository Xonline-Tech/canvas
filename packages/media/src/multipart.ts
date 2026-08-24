import { createHash } from "node:crypto";
import type { SecretValue } from "@canvas/contracts";
import {
  assertProjectObjectKey,
  buildProjectObjectKey,
  type ProjectObjectKeyInput,
} from "./keys";
import { type ProbeReceipt, verifyProbeReceipt } from "./receipts";
import type { createS3Storage } from "./s3";

type Storage = ReturnType<typeof createS3Storage>;

export type MultipartPart = {
  readonly partNumber: number;
  readonly etag: string;
  readonly checksumSha256: string;
};
export type MultipartStart = {
  readonly keyInput: ProjectObjectKeyInput;
  readonly objectId: string;
  readonly expectedSha256: string;
  readonly expectedLength: number;
  readonly contentType: string;
};
export type MultipartFinalize = MultipartStart & {
  readonly uploadId: string;
  readonly parts: readonly MultipartPart[];
};
export type ObjectProbe = (input: {
  readonly key: string;
  readonly objectSha256: string;
  readonly sizeBytes: number;
  readonly contentType: string;
}) => Promise<ProbeReceipt>;

const digestSchema = /^[a-f0-9]{64}$/;

const validateCompletedObject = async (
  storage: Storage,
  receiptSigningKey: SecretValue,
  probeObject: ObjectProbe,
  input: MultipartStart,
  key: string,
  partChecksums: readonly string[] = [],
) => {
  const head = await storage.head(key);
  const metadataSha256 = head.metadata["object-sha256"];
  if (
    head.contentLength !== input.expectedLength ||
    head.contentType !== input.contentType ||
    metadataSha256 !== input.expectedSha256
  )
    throw new Error(
      `completed object metadata mismatch length=${head.contentLength} type=${head.contentType} digest=${metadataSha256 ?? "missing"}`,
    );
  if (head.checksumSha256 !== undefined && partChecksums.length > 0) {
    const expectedBase64 = Buffer.from(input.expectedSha256, "hex").toString(
      "base64",
    );
    const composite = `${createHash("sha256")
      .update(
        Buffer.concat(
          partChecksums.map((checksum) => Buffer.from(checksum, "base64")),
        ),
      )
      .digest("base64")}-${partChecksums.length}`;
    if (
      head.checksumSha256 !== expectedBase64 &&
      head.checksumSha256 !== composite
    )
      throw new Error(
        `completed object checksum mismatch actual=${head.checksumSha256}`,
      );
  }
  const receipt = await probeObject({
    key,
    objectSha256: input.expectedSha256,
    sizeBytes: head.contentLength,
    contentType: head.contentType,
  });
  if (!verifyProbeReceipt(receipt, input.expectedSha256, receiptSigningKey))
    throw new Error("probe receipt digest mismatch");
  if (receipt.sizeBytes !== input.expectedLength)
    throw new Error("probe receipt length mismatch");
  if (receipt.mimeType !== input.contentType)
    throw new Error("probe receipt MIME mismatch");
  return Object.freeze({
    key,
    objectSha256: input.expectedSha256,
    sizeBytes: head.contentLength,
    contentType: head.contentType,
    receiptSha256: receipt.receiptSha256,
  });
};

export const createMultipartService = (
  storage: Storage,
  receiptSigningKey: SecretValue,
  probeObject: ObjectProbe,
) =>
  Object.freeze({
    initiate: async (input: MultipartStart) => {
      if (!digestSchema.test(input.expectedSha256))
        throw new Error("invalid expected digest");
      const key = buildProjectObjectKey(input.keyInput);
      const response = await storage.create(key, input.contentType, {
        "object-sha256": input.expectedSha256,
        "object-length": String(input.expectedLength),
      });
      if (response.UploadId === undefined)
        throw new Error("storage did not return upload id");
      return Object.freeze({
        uploadId: response.UploadId,
        key,
        encryption: storage.encryption,
      });
    },
    presignPart: (
      keyInput: ProjectObjectKeyInput,
      uploadId: string,
      partNumber: number,
      checksumSha256: string,
    ) => {
      const key = buildProjectObjectKey(keyInput);
      if (
        !Number.isInteger(partNumber) ||
        partNumber < 1 ||
        partNumber > 10_000
      )
        throw new Error("invalid part number");
      return storage.presignPart(key, uploadId, partNumber, checksumSha256);
    },
    finalize: async (input: MultipartFinalize) => {
      const key = buildProjectObjectKey(input.keyInput);
      assertProjectObjectKey(key, input.keyInput);
      if (!digestSchema.test(input.expectedSha256))
        throw new Error("invalid expected digest");
      const parts = input.parts.map((part) => ({
        PartNumber: part.partNumber,
        ETag: part.etag,
        ChecksumSHA256: part.checksumSha256,
      }));
      try {
        await storage.complete(key, input.uploadId, parts);
      } catch (error) {
        try {
          return await validateCompletedObject(
            storage,
            receiptSigningKey,
            probeObject,
            input,
            key,
            input.parts.map((part) => part.checksumSha256),
          );
        } catch (headError) {
          throw error instanceof Error ? error : headError;
        }
      }
      try {
        return await validateCompletedObject(
          storage,
          receiptSigningKey,
          probeObject,
          input,
          key,
          input.parts.map((part) => part.checksumSha256),
        );
      } catch (error) {
        await storage.remove(key);
        throw error;
      }
    },
    recover: (input: MultipartStart) => {
      const key = buildProjectObjectKey(input.keyInput);
      return validateCompletedObject(
        storage,
        receiptSigningKey,
        probeObject,
        input,
        key,
      );
    },
    abort: (keyInput: ProjectObjectKeyInput, uploadId: string) =>
      storage.abort(buildProjectObjectKey(keyInput), uploadId),
    discard: (keyInput: ProjectObjectKeyInput) =>
      storage.remove(buildProjectObjectKey(keyInput)),
    listParts: (keyInput: ProjectObjectKeyInput, uploadId: string) =>
      storage.listParts(buildProjectObjectKey(keyInput), uploadId),
  });

export const sha256Hex = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");
