import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const sha256Bytes = (value: string | Uint8Array): string =>
  createHash("sha256").update(value).digest("hex");

export const sha256File = (path: string): string =>
  sha256Bytes(readFileSync(path));

export const sha256FileDescriptor = (fileDescriptor: number): string =>
  sha256Bytes(readFileSync(fileDescriptor));

export const canonicalJson = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)}\n`;
