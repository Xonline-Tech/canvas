import { expect, test } from "bun:test";
import {
  PromptCreateSchema,
  PromptReferenceCreateSchema,
  PromptVersionCreateSchema,
} from "../../packages/contracts/src/prompt";

const validVersion = {
  body: "Summarize {{document}} for {{audience}}.",
  variables: [
    {
      name: "document",
      type: "string",
      required: true,
      minLength: 1,
      maxLength: 20_000,
    },
    {
      name: "audience",
      type: "string",
      required: false,
      default: "general",
      maxLength: 120,
    },
    {
      name: "temperature",
      type: "number",
      required: false,
      default: 0.5,
      minimum: 0,
      maximum: 1,
    },
    {
      name: "includeSources",
      type: "boolean",
      required: false,
      default: true,
    },
  ],
  metadata: { category: "summarization", tags: ["project", "review"] },
} as const;

test("Given a typed prompt contract, when parsed, then strict variables and metadata are preserved", () => {
  // Given / When
  const parsed = PromptCreateSchema.parse({
    name: "Project summary",
    slug: "project-summary",
    ...validVersion,
  });

  // Then
  expect(parsed.variables.map((variable) => variable.type)).toEqual([
    "string",
    "string",
    "number",
    "boolean",
  ]);
  expect(parsed.metadata).toEqual(validVersion.metadata);
});

test("Given prompt input, when unknown keys or malformed variable definitions are parsed, then validation rejects them", () => {
  // Given
  const invalidInputs = [
    { ...validVersion, unexpected: true },
    {
      ...validVersion,
      variables: [
        { name: "duplicate", type: "string", required: true },
        { name: "duplicate", type: "boolean", required: true },
      ],
    },
    {
      ...validVersion,
      variables: [
        {
          name: "count",
          type: "number",
          required: false,
          default: "wrong-type",
        },
      ],
    },
    {
      ...validVersion,
      variables: [
        {
          name: "range",
          type: "number",
          required: true,
          minimum: 10,
          maximum: 1,
        },
      ],
    },
  ];

  // When / Then
  for (const input of invalidInputs) {
    expect(PromptVersionCreateSchema.safeParse(input).success).toBe(false);
  }
});

test("Given prompt body and metadata bounds, when UTF-8 bytes exceed limits, then validation rejects them", () => {
  // Given
  const exactBody = `${"界".repeat(21_845)}a`;
  const oversizedBody = `${exactBody}b`;

  // When / Then
  expect(
    PromptVersionCreateSchema.safeParse({ ...validVersion, body: exactBody })
      .success,
  ).toBe(true);
  expect(
    PromptVersionCreateSchema.safeParse({
      ...validVersion,
      body: oversizedBody,
    }).success,
  ).toBe(false);
  expect(
    PromptVersionCreateSchema.safeParse({
      ...validVersion,
      metadata: { large: "x".repeat(16 * 1024) },
    }).success,
  ).toBe(false);
});

test("Given a future canvas pin, when parsed, then the reference requires branded version and canvas IDs", () => {
  // Given / When
  const parsed = PromptReferenceCreateSchema.parse({
    id: "0198bb0b-d192-7600-8000-000000000001",
    canvasId: "0198bb0b-d192-7600-8000-000000000002",
    promptVersionId: "0198bb0b-d192-7600-8000-000000000003",
    referenceKey: "node:summary-prompt",
  });

  // Then
  expect(parsed.promptVersionId).toBe("0198bb0b-d192-7600-8000-000000000003");
});
