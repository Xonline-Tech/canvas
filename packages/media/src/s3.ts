import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { SecretValue } from "@canvas/contracts";
import { z } from "zod";

const endpointSchema = z.url().refine((value) => {
  const url = new URL(value);
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.origin === value
  );
});
const bucketSchema = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/);
const regionSchema = z.string().regex(/^[a-z0-9-]{1,32}$/);

export type S3Config = {
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: SecretValue;
  readonly secretAccessKey: SecretValue;
  readonly encryption?: "AES256" | "none";
};

export type StorageHead = {
  readonly contentLength: number;
  readonly contentType: string;
  readonly checksumSha256: string | undefined;
  readonly etag: string | undefined;
  readonly metadata: Readonly<Record<string, string>>;
};

export const createS3Storage = (config: S3Config) => {
  const endpoint = endpointSchema.parse(config.endpoint);
  const region = regionSchema.parse(config.region);
  const bucket = bucketSchema.parse(config.bucket);
  const encryption = config.encryption ?? "AES256";
  const client = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId.reveal(),
      secretAccessKey: config.secretAccessKey.reveal(),
    },
    maxAttempts: 3,
    requestHandler: { requestTimeout: 30_000, connectionTimeout: 5_000 },
  });

  return Object.freeze({
    bucket,
    encryption,
    client,
    create: (
      key: string,
      contentType: string,
      metadata: Readonly<Record<string, string>>,
    ) =>
      client.send(
        new CreateMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
          Metadata: metadata,
          ...(encryption === "AES256"
            ? { ServerSideEncryption: "AES256" as const }
            : {}),
          ChecksumAlgorithm: "SHA256",
        }),
      ),
    presignPart: (
      key: string,
      uploadId: string,
      partNumber: number,
      checksumSha256: string,
    ) =>
      getSignedUrl(
        client,
        new UploadPartCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
          PartNumber: partNumber,
          ChecksumSHA256: checksumSha256,
        }),
        { expiresIn: 900 },
      ),
    complete: (
      key: string,
      uploadId: string,
      parts: readonly {
        readonly PartNumber: number;
        readonly ETag: string;
        readonly ChecksumSHA256: string;
      }[],
    ) =>
      client.send(
        new CompleteMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: { Parts: [...parts] },
        }),
      ),
    abort: (key: string, uploadId: string) =>
      client.send(
        new AbortMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
        }),
      ),
    listParts: (key: string, uploadId: string) =>
      client.send(
        new ListPartsCommand({ Bucket: bucket, Key: key, UploadId: uploadId }),
      ),
    head: async (key: string): Promise<StorageHead> => {
      const response = await client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
          ChecksumMode: "ENABLED",
        }),
      );
      if (
        response.ContentLength === undefined ||
        response.ContentType === undefined
      )
        throw new Error("object head is incomplete");
      return {
        contentLength: response.ContentLength,
        contentType: response.ContentType,
        checksumSha256: response.ChecksumSHA256,
        etag: response.ETag,
        metadata: response.Metadata ?? {},
      };
    },
    remove: (key: string) =>
      client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })),
  });
};
