import { z } from "zod";

export const JSON_MAX_CONTAINER_DEPTH = 16;
export const JSON_MAX_SERIALIZED_BYTES = 64 * 1024;
export const JSON_MAX_CONTAINER_ENTRIES = 256;
export const JSON_MAX_KEY_BYTES = 256;

export const JSON_SCHEMA_EXTENSIONS = Object.freeze({
  maxContainerDepth: "x-canvas-max-container-depth",
  maxSerializedUtf8Bytes: "x-canvas-max-serialized-utf8-bytes",
  maxKeyUtf8Bytes: "x-canvas-max-key-utf8-bytes",
});

export const JSON_VALUE_DEFAULTS = Object.freeze({
  maxDepth: JSON_MAX_CONTAINER_DEPTH,
  maxSerializedBytes: JSON_MAX_SERIALIZED_BYTES,
  maxContainerEntries: JSON_MAX_CONTAINER_ENTRIES,
  maxKeyBytes: JSON_MAX_KEY_BYTES,
});

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

const jsonLimitsSchema = z
  .object({
    maxDepth: z
      .number()
      .int()
      .min(0)
      .max(JSON_MAX_CONTAINER_DEPTH)
      .default(JSON_MAX_CONTAINER_DEPTH),
    maxSerializedBytes: z
      .number()
      .int()
      .positive()
      .max(JSON_MAX_SERIALIZED_BYTES)
      .default(JSON_MAX_SERIALIZED_BYTES),
    maxContainerEntries: z
      .number()
      .int()
      .positive()
      .max(JSON_MAX_CONTAINER_ENTRIES)
      .default(JSON_MAX_CONTAINER_ENTRIES),
    maxKeyBytes: z
      .number()
      .int()
      .positive()
      .max(JSON_MAX_KEY_BYTES)
      .default(JSON_MAX_KEY_BYTES),
  })
  .strict();

export type JsonValueLimits = z.input<typeof jsonLimitsSchema>;

const utf8Size = (value: string): number =>
  new TextEncoder().encode(value).byteLength;

type ParsedJsonLimits = z.output<typeof jsonLimitsSchema>;
type GraphState = {
  readonly limits: ParsedJsonLimits;
  readonly active: WeakSet<object>;
};
type EnumerableDataProperty = PropertyDescriptor & {
  readonly enumerable: true;
  readonly value: unknown;
};

const dangerousJsonKeys = new Set(["__proto__", "constructor", "prototype"]);

const isDataProperty = (
  descriptor: PropertyDescriptor | undefined,
): descriptor is EnumerableDataProperty =>
  descriptor !== undefined &&
  descriptor.enumerable === true &&
  "value" in descriptor;

const isSafeJsonGraph = (
  value: unknown,
  depth: number,
  state: GraphState,
): boolean => {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || depth >= state.limits.maxDepth) return false;
  if (state.active.has(value)) return false;

  state.active.add(value);
  const safe = Array.isArray(value)
    ? isSafeJsonArray(value, depth, state)
    : isSafeJsonObject(value, depth, state);
  state.active.delete(value);
  return safe;
};

const isSafeJsonArray = (
  value: readonly unknown[],
  depth: number,
  state: GraphState,
): boolean => {
  if (
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length > state.limits.maxContainerEntries ||
    Reflect.ownKeys(value).length !== value.length + 1
  ) {
    return false;
  }
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (
      !isDataProperty(descriptor) ||
      !isSafeJsonGraph(descriptor.value, depth + 1, state)
    ) {
      return false;
    }
  }
  return true;
};

const isSafeJsonObject = (
  value: object,
  depth: number,
  state: GraphState,
): boolean => {
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Reflect.ownKeys(value);
  if (keys.length > state.limits.maxContainerEntries) return false;
  for (const key of keys) {
    if (
      typeof key !== "string" ||
      dangerousJsonKeys.has(key) ||
      utf8Size(key) > state.limits.maxKeyBytes
    ) {
      return false;
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (
      !isDataProperty(descriptor) ||
      !isSafeJsonGraph(descriptor.value, depth + 1, state)
    ) {
      return false;
    }
  }
  return true;
};

const createStructuralSchema = (
  limits: ParsedJsonLimits,
): z.ZodType<JsonValue> => {
  const keySchema = z
    .string()
    .max(limits.maxKeyBytes)
    .refine((key) => utf8Size(key) <= limits.maxKeyBytes)
    .meta({ [JSON_SCHEMA_EXTENSIONS.maxKeyUtf8Bytes]: limits.maxKeyBytes });
  const primitiveSchema: z.ZodType<JsonValue> = z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
  ]);
  let schema = primitiveSchema;
  for (let depth = 0; depth < limits.maxDepth; depth += 1) {
    const childSchema = schema;
    schema = z.union([
      primitiveSchema,
      z.array(childSchema).max(limits.maxContainerEntries),
      z
        .record(keySchema, childSchema)
        .refine(
          (value) => Object.keys(value).length <= limits.maxContainerEntries,
        )
        .meta({ maxProperties: limits.maxContainerEntries }),
    ]);
  }
  return schema.meta({
    [JSON_SCHEMA_EXTENSIONS.maxContainerDepth]: limits.maxDepth,
    [JSON_SCHEMA_EXTENSIONS.maxSerializedUtf8Bytes]: limits.maxSerializedBytes,
    [JSON_SCHEMA_EXTENSIONS.maxKeyUtf8Bytes]: limits.maxKeyBytes,
  });
};

export const createJsonValueSchema = (
  limitsInput: JsonValueLimits = JSON_VALUE_DEFAULTS,
): z.ZodType<JsonValue> => {
  const limits = jsonLimitsSchema.parse(limitsInput);
  const structuralSchema = createStructuralSchema(limits).refine(
    (value) => utf8Size(JSON.stringify(value)) <= limits.maxSerializedBytes,
  );
  const graphSchema = z
    .unknown()
    .refine((value) =>
      isSafeJsonGraph(value, 0, { limits, active: new WeakSet() }),
    );
  return graphSchema.pipe(structuralSchema);
};

export const JsonValueSchema = createJsonValueSchema();
export const JsonValueOpenApiSchema = createStructuralSchema(
  jsonLimitsSchema.parse(JSON_VALUE_DEFAULTS),
);
