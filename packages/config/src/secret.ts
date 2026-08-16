import { SecretValue } from "@canvas/contracts";
import { z } from "zod";

const canonicalBase64Bytes = (value: string): Buffer =>
  Buffer.from(value, "base64");

const PrintableSecretInputSchema = z
  .string()
  .regex(/^[!-~]{32,256}$/)
  .transform(SecretValue.from);

export const MasterKeyInputSchema = z
  .string()
  .length(44)
  .regex(/^[A-Za-z0-9+/]{43}=$/)
  .refine((value) => {
    const bytes = canonicalBase64Bytes(value);
    return bytes.byteLength === 32 && bytes.toString("base64") === value;
  })
  .transform(SecretValue.from);

export const SessionSecretInputSchema = PrintableSecretInputSchema;

export const StorageSecretInputSchema = PrintableSecretInputSchema;

export const StorageAccessKeyIdInputSchema = z
  .string()
  .regex(/^[!-~]{1,256}$/)
  .transform(SecretValue.from);
