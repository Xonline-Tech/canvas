import { describe, expect, test } from "bun:test";
import {
  CANVAS_DOCUMENT_LIMITS,
  CanvasDocumentError,
  CanvasExportSchema,
  canonicalCanvasJson,
  exportCanvasDocument,
  importCanvasDocument,
  validateCanvasExport,
} from "../../packages/canvas-model/src/index";
import { baseCanvasExport } from "./canvas-fixtures";

describe("canvas document schema", () => {
  test("Given unordered canvas export, when canonicalized, then output is deterministic and sorted", () => {
    // Given / When
    const first = canonicalCanvasJson(baseCanvasExport);
    const second = canonicalCanvasJson({
      ...baseCanvasExport,
      edges: [...baseCanvasExport.edges].reverse(),
      nodes: [...baseCanvasExport.nodes].reverse(),
    });

    // Then
    expect(first).toBe(second);
    expect(JSON.parse(first)).toEqual({
      ...baseCanvasExport,
      nodes: [baseCanvasExport.nodes[1], baseCanvasExport.nodes[0]],
    });
  });

  test("Given nested metadata key insertion differences, when canonicalized, then JSON key order is stable", () => {
    // Given
    const left = {
      ...baseCanvasExport,
      nodes: [
        {
          ...baseCanvasExport.nodes[0],
          metadata: { b: 2, a: { d: 4, c: 3 } },
        },
      ],
      edges: [],
    };
    const right = {
      ...baseCanvasExport,
      nodes: [
        {
          ...baseCanvasExport.nodes[0],
          metadata: { a: { c: 3, d: 4 }, b: 2 },
        },
      ],
      edges: [],
    };

    // When / Then
    expect(canonicalCanvasJson(left)).toBe(canonicalCanvasJson(right));
  });

  test("Given a canonical export, when imported and exported, then Yjs bytes are stable", () => {
    // Given
    const doc = importCanvasDocument(baseCanvasExport);

    // When
    const exported = exportCanvasDocument(doc);
    const roundTrip = exportCanvasDocument(importCanvasDocument(exported));

    // Then
    expect(canonicalCanvasJson(exported)).toBe(canonicalCanvasJson(roundTrip));
  });

  test("Given unsupported future reader and forbidden payloads, when parsed, then validation rejects them", () => {
    // Given
    const forbiddenValues = [
      { metadata: { image: "data:image/png;base64,AAAA" } },
      { metadata: { url: "https://example.test/file.png?token=secret" } },
      { metadata: { callback: () => "no" } },
      { metadata: { date: new Date(0) } },
      { metadata: { bytes: new Uint8Array([1]) } },
    ] as const;

    // When / Then
    expect(
      CanvasExportSchema.safeParse({ ...baseCanvasExport, minReaderVersion: 2 })
        .success,
    ).toBe(false);
    for (const value of forbiddenValues) {
      expect(
        CanvasExportSchema.safeParse({
          ...baseCanvasExport,
          nodes: [{ ...baseCanvasExport.nodes[0], ...value }],
        }).success,
      ).toBe(false);
    }
  });

  test("Given bounded metadata and plugin data, when limits are exceeded, then validation rejects them", () => {
    // Given
    const metadata = "x".repeat(CANVAS_DOCUMENT_LIMITS.metadataBytes + 1);
    const pluginData = "x".repeat(CANVAS_DOCUMENT_LIMITS.pluginDataBytes + 1);

    // When / Then
    expect(
      validateCanvasExport({
        ...baseCanvasExport,
        nodes: [{ ...baseCanvasExport.nodes[0], metadata: { metadata } }],
      }).ok,
    ).toBe(false);
    expect(
      validateCanvasExport({
        ...baseCanvasExport,
        nodes: [
          {
            ...baseCanvasExport.nodes[0],
            plugin: {
              ...baseCanvasExport.nodes[0].plugin,
              data: { pluginData },
            },
          },
        ],
      }).ok,
    ).toBe(false);
  });

  test("Given invalid import input, when imported, then a typed canvas error is raised", () => {
    // Given / When / Then
    expect(() =>
      importCanvasDocument({ ...baseCanvasExport, nodes: [] }),
    ).toThrow(CanvasDocumentError);
  });
});
