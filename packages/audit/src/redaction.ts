import type { JsonValue } from "@canvas/contracts";
import {
  JsonValueSchema,
  REDACTION_MARKER,
  SecretValue,
} from "@canvas/contracts";

export const AUDIT_METADATA_MAX_BYTES = 8 * 1024;
const MAX_DEPTH = 8;
const MAX_ENTRIES = 64;
const FORBIDDEN_KEY =
  /(?:password|passcode|secret|credential|hash|token|cookie|authorization|auth[-_ ]?header|prompt|signed[-_ ]?url|api[-_ ]?key)/i;
const SIGNED_QUERY =
  /(?:x-amz-signature|x-amz-credential|signature|sig|token)=/i;
const SECRET_VALUE =
  /^(?:bearer|basic)\s+\S+|-----BEGIN [A-Z ]*PRIVATE KEY-----|^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i;

export class AuditInputError extends Error {
  readonly code = "AUDIT_INPUT_INVALID" as const;
  constructor(message: string) {
    super(message);
    this.name = "AuditInputError";
  }
}

const freezeValue = <Value>(value: Value): Value => {
  if (typeof value === "object" && value !== null) {
    Object.freeze(value);
    for (const child of Object.values(value)) freezeValue(child);
  }
  return value;
};

const redact = (value: unknown, depth: number): JsonValue => {
  if (value instanceof SecretValue) return REDACTION_MARKER;
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    if (typeof value === "string" && (isUrl(value) || SECRET_VALUE.test(value)))
      throw new AuditInputError("URL or credential material is forbidden");
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (
    depth >= MAX_DEPTH ||
    typeof value !== "object" ||
    (Object.getPrototypeOf(value) !== Object.prototype && !Array.isArray(value))
  ) {
    throw new AuditInputError("metadata is not a bounded JSON value");
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_ENTRIES)
      throw new AuditInputError("metadata has too many entries");
    return value.map((entry) => redact(entry, depth + 1));
  }
  const result: { [key: string]: JsonValue } = {};
  const keys = Object.keys(value);
  if (keys.length > MAX_ENTRIES)
    throw new AuditInputError("metadata has too many entries");
  for (const key of keys) {
    const child = Object.getOwnPropertyDescriptor(value, key)?.value;
    if (child instanceof SecretValue) {
      result[key] = REDACTION_MARKER;
      continue;
    }
    if (FORBIDDEN_KEY.test(key))
      throw new AuditInputError(`forbidden metadata key: ${key}`);
    result[key] = redact(child, depth + 1);
  }
  return result;
};

const isUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" ||
      url.protocol === "https:" ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      SIGNED_QUERY.test(url.search)
    );
  } catch {
    return false;
  }
};

export const redactMetadata = (value: unknown): Readonly<JsonValue> => {
  const redacted = redact(value, 0);
  const parsed = JsonValueSchema.safeParse(redacted);
  if (
    !parsed.success ||
    new TextEncoder().encode(JSON.stringify(redacted)).byteLength >
      AUDIT_METADATA_MAX_BYTES
  ) {
    throw new AuditInputError("metadata exceeds canonical JSON limits");
  }
  return freezeValue(redacted);
};

export const canonicalJson = (value: JsonValue): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};
