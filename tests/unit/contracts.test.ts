import { expect, test } from "bun:test";
import { inspect } from "node:util";
import { z } from "zod";
import type { OrgId, UserId } from "../../packages/contracts/src/index";
import {
  API_ERROR_CODES,
  ApiErrorSchema,
  AssetIdSchema,
  AuditIdSchema,
  apiErrorStatus,
  CanvasIdSchema,
  createFixedClock,
  createJsonValueSchema,
  createPageSchema,
  EventCursorSchema,
  EventIdSchema,
  EventSchema,
  GlobalRoleSchema,
  generateOpenApiSchema,
  JSON_MAX_CONTAINER_DEPTH,
  JSON_MAX_CONTAINER_ENTRIES,
  JSON_MAX_SERIALIZED_BYTES,
  JsonValueSchema,
  OPENAPI_COMPONENT_SCHEMAS,
  OrgIdSchema,
  PageRequestSchema,
  ProjectCapabilitySchema,
  ProjectRoleSchema,
  REDACTION_MARKER,
  SecretValue,
  systemClock,
  UploadIdSchema,
  UserIdSchema,
} from "../../packages/contracts/src/index";

const uuidV7 = "018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4";
type IsAssignable<From, To> = [From] extends [To] ? true : false;
const orgIdIsUserId: IsAssignable<OrgId, UserId> = false;

test("@canvas/contracts parses distinct UUIDv7 identities and rejects other versions", () => {
  // Given
  const uuidV4 = "550e8400-e29b-41d4-a716-446655440000";

  // When
  const organization = OrgIdSchema.safeParse(uuidV7);

  // Then
  expect(organization.success).toBe(true);
  expect(orgIdIsUserId).toBe(false);
  expect(UserIdSchema.safeParse(uuidV7).success).toBe(true);
  expect(OrgIdSchema.safeParse(uuidV4).success).toBe(false);
  expect(
    OrgIdSchema.safeParse("018f22e2-7c4f-6ccf-b8f2-f31d5c8498f4").success,
  ).toBe(false);
  for (const schema of [
    AssetIdSchema,
    AuditIdSchema,
    CanvasIdSchema,
    EventIdSchema,
    UploadIdSchema,
  ]) {
    expect(schema.safeParse(uuidV7).success).toBe(true);
  }
});

test("@canvas/contracts bounds JsonValue depth without mutating input", () => {
  // Given
  let atLimit: unknown = "leaf";
  for (let depth = 0; depth < JSON_MAX_CONTAINER_DEPTH; depth += 1)
    atLimit = [atLimit];
  const beyondLimit = [atLimit];
  const before = JSON.stringify(atLimit);

  // When
  const parsed = JsonValueSchema.safeParse(atLimit);

  // Then
  expect(parsed.success).toBe(true);
  expect(JsonValueSchema.safeParse(beyondLimit).success).toBe(false);
  expect(JSON.stringify(atLimit)).toBe(before);
});

test("@canvas/contracts rejects oversized, wide, cyclic, and non-JSON values", () => {
  // Given
  const sizeAtLimit = "x".repeat(JSON_MAX_SERIALIZED_BYTES - 2);
  const sizeBeyondLimit = `${sizeAtLimit}x`;
  const wide = Object.fromEntries(
    Array.from({ length: JSON_MAX_CONTAINER_ENTRIES + 1 }, (_, index) => [
      `k${index}`,
      index,
    ]),
  );
  const cyclic: { self?: unknown } = {};
  cyclic.self = cyclic;

  // When / Then
  expect(JsonValueSchema.safeParse(sizeAtLimit).success).toBe(true);
  expect(JsonValueSchema.safeParse(sizeBeyondLimit).success).toBe(false);
  expect(JsonValueSchema.safeParse(wide).success).toBe(false);
  expect(JsonValueSchema.safeParse(cyclic).success).toBe(false);
  expect(JsonValueSchema.safeParse(Number.POSITIVE_INFINITY).success).toBe(
    false,
  );
  expect(JsonValueSchema.safeParse(Symbol("not-json")).success).toBe(false);
  expect(createJsonValueSchema({ maxDepth: 2 }).safeParse([[[]]]).success).toBe(
    false,
  );
});

test("@canvas/contracts bounds pagination and uint64 event cursors", () => {
  // Given
  const maxUint64 = "18446744073709551615";

  // When
  const request = PageRequestSchema.parse({});
  const page = createPageSchema(OrgIdSchema).parse({
    items: [uuidV7],
    nextCursor: maxUint64,
  });

  // Then
  expect(request.limit).toBe(50);
  expect(PageRequestSchema.safeParse({ limit: 100 }).success).toBe(true);
  expect(PageRequestSchema.safeParse({ limit: 101 }).success).toBe(false);
  expect(EventCursorSchema.safeParse(maxUint64).success).toBe(true);
  expect(EventCursorSchema.safeParse("18446744073709551616").success).toBe(
    false,
  );
  expect(EventCursorSchema.safeParse("01").success).toBe(false);
  expect(page.items).toEqual([uuidV7]);
});

test("@canvas/contracts maps every API error variant exhaustively", () => {
  // Given
  const expected = [400, 401, 403, 404, 409, 429, 413, 503, 500];

  // When
  const statuses = API_ERROR_CODES.map((code) =>
    apiErrorStatus(ApiErrorSchema.parse({ code, message: "bounded" })),
  );

  // Then
  expect(statuses).toEqual(expected);
  expect(
    ApiErrorSchema.safeParse({ code: "unknown", message: "no" }).success,
  ).toBe(false);
});

test("@canvas/contracts exposes stable roles, capabilities, clocks, and events", () => {
  // Given
  const source = new Date("2026-08-16T10:00:00.000Z");
  const fixed = createFixedClock(source);

  // When
  const first = fixed.now();
  first.setUTCFullYear(2000);
  source.setUTCFullYear(1999);
  const event = EventSchema.parse({
    id: uuidV7,
    cursor: "1",
    type: "canvas.node.created",
    occurredAt: "2026-08-16T10:00:00.000Z",
    payload: { nodeId: uuidV7 },
  });

  // Then
  expect(fixed.now().toISOString()).toBe("2026-08-16T10:00:00.000Z");
  expect(systemClock.now()).toBeInstanceOf(Date);
  expect(GlobalRoleSchema.safeParse("Admin").success).toBe(true);
  expect(ProjectRoleSchema.safeParse("Viewer").success).toBe(true);
  expect(ProjectRoleSchema.safeParse("Unknown").success).toBe(false);
  expect(ProjectCapabilitySchema.safeParse("canvas:write").success).toBe(true);
  expect(event.type).toBe("canvas.node.created");
});

test("@canvas/contracts redacts secrets on every implicit surface", () => {
  // Given
  const plaintext = "never-print-this-secret";
  const secret = SecretValue.from(plaintext);

  // When / Then
  expect(String(secret)).toBe(REDACTION_MARKER);
  expect(JSON.stringify({ secret })).toBe(`{"secret":"${REDACTION_MARKER}"}`);
  expect(inspect(secret)).toBe(REDACTION_MARKER);
  expect(secret.reveal()).toBe(plaintext);
});

test("@canvas/contracts emits deterministic draft-2020-12 OpenAPI components", () => {
  // Given / When
  const first = JSON.stringify(OPENAPI_COMPONENT_SCHEMAS);
  const second = JSON.stringify(generateOpenApiSchema(EventSchema));
  const third = JSON.stringify(generateOpenApiSchema(EventSchema));

  // Then
  expect(second).toBe(third);
  expect(JSON.parse(first)).toEqual(OPENAPI_COMPONENT_SCHEMAS);
  expect(OPENAPI_COMPONENT_SCHEMAS.OrgId.$schema).toBe(
    "https://json-schema.org/draft/2020-12/schema",
  );
  expect(OPENAPI_COMPONENT_SCHEMAS.OrgId.type).toBe("string");
  expect(OPENAPI_COMPONENT_SCHEMAS.OrgId.format).toBe("uuid");
  expect(OPENAPI_COMPONENT_SCHEMAS.OrgId.pattern).toContain("-7");
  expect(OPENAPI_COMPONENT_SCHEMAS.GlobalRole).toMatchObject({
    enum: ["Admin", "Member"],
  });
  expect(OPENAPI_COMPONENT_SCHEMAS.PageRequest).toMatchObject({
    properties: { limit: { default: 50, minimum: 1, maximum: 100 } },
    additionalProperties: false,
  });
  const errorSchema = JSON.stringify(
    OPENAPI_COMPONENT_SCHEMAS.ApiErrorEnvelope,
  );
  for (const code of API_ERROR_CODES) expect(errorSchema).toContain(code);
});

test("@canvas/contracts rejects unrepresentable and cyclic OpenAPI schemas", () => {
  // Given
  type CyclicValue = { readonly child?: CyclicValue };
  const CyclicSchema: z.ZodType<CyclicValue> = z.object({
    get child(): z.ZodOptional<z.ZodType<CyclicValue>> {
      return CyclicSchema.optional();
    },
  });

  // When / Then
  expect(() => generateOpenApiSchema(z.bigint())).toThrow(
    "unrepresentable or cyclic",
  );
  expect(() => generateOpenApiSchema(CyclicSchema)).toThrow(
    "unrepresentable or cyclic",
  );
});
