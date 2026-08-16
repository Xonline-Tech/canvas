import { expect, test } from "bun:test";
import {
  API_ERROR_CODES,
  AssetIdSchema,
  AssetVersionIdSchema,
  AuditIdSchema,
  CanvasIdSchema,
  createOpenApiComponents,
  EVENT_CURSOR_MAX,
  EVENT_CURSOR_MAX_EXTENSION,
  EVENT_PAGE_MAX_LIMIT,
  EventIdSchema,
  InvitationIdSchema,
  JobIdSchema,
  JSON_MAX_CONTAINER_DEPTH,
  JSON_MAX_CONTAINER_ENTRIES,
  JSON_MAX_KEY_BYTES,
  JSON_MAX_SERIALIZED_BYTES,
  JSON_SCHEMA_EXTENSIONS,
  JsonValueSchema,
  NodeIdSchema,
  OPENAPI_COMPONENT_SCHEMAS,
  OrgIdSchema,
  PluginIdSchema,
  PluginVersionIdSchema,
  ProjectIdSchema,
  PromptIdSchema,
  PromptVersionIdSchema,
  ProviderChannelIdSchema,
  PublicationIdSchema,
  SessionIdSchema,
  TemplateIdSchema,
  TemplateVersionIdSchema,
  UploadIdSchema,
  UserIdSchema,
} from "../../packages/contracts/src/index";

const lowercaseUuidV7 = "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4";
const identitySchemas = [
  ["OrgId", OrgIdSchema],
  ["UserId", UserIdSchema],
  ["SessionId", SessionIdSchema],
  ["ProjectId", ProjectIdSchema],
  ["CanvasId", CanvasIdSchema],
  ["NodeId", NodeIdSchema],
  ["AssetId", AssetIdSchema],
  ["AssetVersionId", AssetVersionIdSchema],
  ["PromptId", PromptIdSchema],
  ["PromptVersionId", PromptVersionIdSchema],
  ["JobId", JobIdSchema],
  ["ProviderChannelId", ProviderChannelIdSchema],
  ["TemplateId", TemplateIdSchema],
  ["TemplateVersionId", TemplateVersionIdSchema],
  ["PluginId", PluginIdSchema],
  ["PluginVersionId", PluginVersionIdSchema],
  ["PublicationId", PublicationIdSchema],
  ["EventId", EventIdSchema],
  ["AuditId", AuditIdSchema],
  ["InvitationId", InvitationIdSchema],
  ["UploadId", UploadIdSchema],
] as const;

test("@canvas/contracts remediation requires lowercase UUIDv7 for all branded identities", () => {
  // Given
  const uppercaseUuidV7 = lowercaseUuidV7.toUpperCase();

  // When / Then
  expect(identitySchemas).toHaveLength(21);
  for (const [, schema] of identitySchemas) {
    expect(schema.safeParse(lowercaseUuidV7).success).toBe(true);
    expect(schema.safeParse(uppercaseUuidV7).success).toBe(false);
  }
});

test("@canvas/contracts remediation publishes 21 distinguishable identity signatures", () => {
  // Given
  const signatures = new Set<string>();

  // When
  for (const [name] of identitySchemas) {
    const component = OPENAPI_COMPONENT_SCHEMAS[name];
    expect(component).toMatchObject({
      title: name,
      "x-canvas-id-brand": name,
      type: "string",
      format: "uuid",
    });
    const bytes = JSON.stringify(component);
    expect(bytes).not.toContain("A-F");
    signatures.add(bytes);
  }

  // Then
  expect(signatures.size).toBe(21);
});

test("@canvas/contracts remediation preserves complete OpenAPI runtime constraints", () => {
  // Given
  const jsonSchema = OPENAPI_COMPONENT_SCHEMAS.JsonValue;
  const jsonBytes = JSON.stringify(jsonSchema);
  const errorBytes = JSON.stringify(OPENAPI_COMPONENT_SCHEMAS.ApiError);

  // When / Then
  expect(jsonBytes).toContain(`"maxItems":${JSON_MAX_CONTAINER_ENTRIES}`);
  expect(jsonBytes).toContain(`"maxProperties":${JSON_MAX_CONTAINER_ENTRIES}`);
  expect(jsonSchema).toMatchObject({
    [JSON_SCHEMA_EXTENSIONS.maxContainerDepth]: JSON_MAX_CONTAINER_DEPTH,
    [JSON_SCHEMA_EXTENSIONS.maxSerializedUtf8Bytes]: JSON_MAX_SERIALIZED_BYTES,
    [JSON_SCHEMA_EXTENSIONS.maxKeyUtf8Bytes]: JSON_MAX_KEY_BYTES,
  });
  expect(OPENAPI_COMPONENT_SCHEMAS.ApiError).toMatchObject({
    discriminator: { propertyName: "code" },
  });
  for (const code of API_ERROR_CODES) expect(errorBytes).toContain(code);
  expect(OPENAPI_COMPONENT_SCHEMAS.EventCursor).toMatchObject({
    type: "string",
    [EVENT_CURSOR_MAX_EXTENSION]: EVENT_CURSOR_MAX,
  });
  expect(OPENAPI_COMPONENT_SCHEMAS.EventPage.additionalProperties).toBe(false);
  expect(
    typeof OPENAPI_COMPONENT_SCHEMAS.EventPage.properties?.items?.$ref,
  ).toBe("string");
  expect(JSON.stringify(OPENAPI_COMPONENT_SCHEMAS.EventPage)).toContain(
    `"maxItems":${EVENT_PAGE_MAX_LIMIT}`,
  );
  expect(Object.keys(OPENAPI_COMPONENT_SCHEMAS)).toEqual([
    "ApiError",
    "ApiErrorEnvelope",
    "AssetId",
    "AssetVersionId",
    "AuditId",
    "CanvasId",
    "Capability",
    "Event",
    "EventCursor",
    "EventId",
    "EventPage",
    "GlobalRole",
    "InvitationId",
    "JobId",
    "JsonValue",
    "NodeId",
    "OrgId",
    "PageRequest",
    "PluginId",
    "PluginVersionId",
    "ProjectId",
    "ProjectRole",
    "PromptId",
    "PromptVersionId",
    "ProviderChannelId",
    "PublicationId",
    "SessionId",
    "TemplateId",
    "TemplateVersionId",
    "UploadId",
    "UserId",
  ]);
  expect(JSON.stringify(createOpenApiComponents())).toBe(
    JSON.stringify(createOpenApiComponents()),
  );
});

test("@canvas/contracts remediation rejects unsafe JSON object graphs before normalization", () => {
  // Given
  class JsonLikeClass {
    readonly value = 1;
  }
  const dangerous: unknown = JSON.parse(
    '{"safe":1,"__proto__":{"polluted":true}}',
  );
  const inheritedEnumerable = { own: 1 };
  Object.setPrototypeOf(inheritedEnumerable, { inherited: 2 });
  const hiddenPrototype = {};
  Object.defineProperty(hiddenPrototype, "hidden", {
    value: 2,
    enumerable: false,
  });
  const inheritedNonEnumerable = { own: 1 };
  Object.setPrototypeOf(inheritedNonEnumerable, hiddenPrototype);
  const nullPrototype: Record<string, unknown> = Object.create(null);
  nullPrototype.value = 1;
  const hiddenOwn = { visible: 1 };
  Object.defineProperty(hiddenOwn, "hidden", { value: 2, enumerable: false });
  const symbolKeyed = { visible: 1 };
  Object.defineProperty(symbolKeyed, Symbol("hidden"), { value: 2 });
  const accessor = {};
  Object.defineProperty(accessor, "value", {
    enumerable: true,
    get: () => 1,
  });
  const sparse: unknown[] = new Array(2);
  sparse[1] = "value";
  const cyclic: { self?: unknown } = {};
  cyclic.self = cyclic;
  const dangerousKeysBefore = Reflect.ownKeys(Object(dangerous));

  // When / Then
  for (const value of [
    dangerous,
    inheritedEnumerable,
    inheritedNonEnumerable,
    nullPrototype,
    hiddenOwn,
    symbolKeyed,
    accessor,
    sparse,
    cyclic,
    new JsonLikeClass(),
    new Date(),
  ]) {
    expect(JsonValueSchema.safeParse(value).success).toBe(false);
  }
  expect(Reflect.ownKeys(Object(dangerous))).toEqual(dangerousKeysBefore);
  expect(JsonValueSchema.parse({ safe: [1, true, null] })).toEqual({
    safe: [1, true, null],
  });
});

test("@canvas/contracts remediation enforces UTF-8 key and serialized byte limits", () => {
  // Given
  const keyAtLimit = "😀".repeat(JSON_MAX_KEY_BYTES / 4);
  const keyBeyondLimit = `${keyAtLimit}a`;
  const valueAtLimit = "é".repeat((JSON_MAX_SERIALIZED_BYTES - 2) / 2);
  const valueBeyondLimit = `${valueAtLimit}a`;

  // When / Then
  expect(JsonValueSchema.safeParse({ [keyAtLimit]: true }).success).toBe(true);
  expect(JsonValueSchema.safeParse({ [keyBeyondLimit]: true }).success).toBe(
    false,
  );
  expect(JsonValueSchema.safeParse(valueAtLimit).success).toBe(true);
  expect(JsonValueSchema.safeParse(valueBeyondLimit).success).toBe(false);
});
