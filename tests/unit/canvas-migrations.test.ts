import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import {
  canonicalCanvasJson,
  exportCanvasDocument,
  importCanvasDocument,
} from "../../packages/canvas-model/src/index";
import {
  CanvasMigrationError,
  commitCanvasMigration,
  migrateCanvasDocument,
  migrateCanvasExport,
  migrationRegistry,
  recoverCanvasDocument,
} from "../../packages/canvas-model/src/migrations/index";
import { baseCanvasExport, nodeIdA, nodeIdB } from "./canvas-fixtures";

const legacyExport = {
  schemaVersion: 0,
  minReaderVersion: 0,
  nodes: [
    {
      id: baseCanvasExport.nodes[0].id,
      kind: baseCanvasExport.nodes[0].kind,
      title: baseCanvasExport.nodes[0].title,
      position: baseCanvasExport.nodes[0].position,
      size: baseCanvasExport.nodes[0].size,
      metadata: baseCanvasExport.nodes[0].metadata,
      plugin: baseCanvasExport.nodes[0].plugin,
      assetRefs: [],
      promptRefs: [],
    },
    {
      id: baseCanvasExport.nodes[1].id,
      kind: baseCanvasExport.nodes[1].kind,
      title: baseCanvasExport.nodes[1].title,
      position: baseCanvasExport.nodes[1].position,
      size: baseCanvasExport.nodes[1].size,
      metadata: baseCanvasExport.nodes[1].metadata,
      assetRefs: [baseCanvasExport.nodes[1].assetRef],
      promptRefs: [baseCanvasExport.nodes[1].promptRef],
    },
  ],
  edges: baseCanvasExport.edges,
} as const;

describe("canvas schema migrations", () => {
  test("Given a supported legacy schema, when migrated, then refs are deterministic and the candidate is current", () => {
    // Given / When
    const result = migrateCanvasExport(legacyExport);

    // Then
    expect(result.marker).toBe("canvas-schema:0/0->1/1");
    expect(result.snapshot).toContain('"schemaVersion":0');
    const candidate = exportCanvasDocument(result.candidate);
    expect(candidate.schemaVersion).toBe(1);
    const pluginNode = candidate.nodes.find((node) => node.id === nodeIdB);
    const assetNode = candidate.nodes.find((node) => node.id === nodeIdA);
    expect(pluginNode?.assetRef).toBeUndefined();
    expect(assetNode?.assetRef).toEqual(baseCanvasExport.nodes[1].assetRef);
    expect(assetNode?.promptRef).toEqual(baseCanvasExport.nodes[1].promptRef);
  });

  test("Given a current document, when migrated twice, then marker and canonical output are idempotent", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);

    // When
    const first = migrateCanvasDocument(document);
    const second = migrateCanvasDocument(first.candidate);

    // Then
    expect(second.marker).toBe(first.marker);
    expect(canonicalCanvasJson(exportCanvasDocument(second.candidate))).toBe(
      canonicalCanvasJson(exportCanvasDocument(first.candidate)),
    );
  });

  test("Given unknown plugin data, when migrated, then opaque data remains byte-equivalent", () => {
    // Given / When
    const result = migrateCanvasExport(legacyExport);

    // Then
    const pluginNode = exportCanvasDocument(result.candidate).nodes.find(
      (node) => node.id === nodeIdB,
    );
    expect(pluginNode?.plugin?.data).toEqual(
      baseCanvasExport.nodes[0].plugin.data,
    );
  });

  test("Given a future schema or incompatible reader, when migration is requested, then typed refusal leaves source unchanged", () => {
    // Given
    const future = {
      ...baseCanvasExport,
      schemaVersion: 99,
      minReaderVersion: 99,
    };
    const source = importCanvasDocument(baseCanvasExport);
    const before = canonicalCanvasJson(exportCanvasDocument(source));

    // When / Then
    expect(() => migrateCanvasExport(future)).toThrow(CanvasMigrationError);
    expect(canonicalCanvasJson(exportCanvasDocument(source))).toBe(before);
  });

  test("Given a migration callback failure, when commit is attempted, then source restores from the canonical snapshot", () => {
    // Given
    const source = importCanvasDocument(baseCanvasExport);
    const before = canonicalCanvasJson(exportCanvasDocument(source));
    const plan = migrateCanvasDocument(source);

    // When / Then
    expect(() =>
      commitCanvasMigration(source, plan, () => {
        throw new Error("simulated commit interruption");
      }),
    ).toThrow(CanvasMigrationError);
    expect(canonicalCanvasJson(exportCanvasDocument(source))).toBe(before);
  });

  test("Given a recovery snapshot, when restored, then the original canonical document returns", () => {
    // Given
    const source = importCanvasDocument(baseCanvasExport);
    const plan = migrateCanvasDocument(source);

    // When
    const recovered = recoverCanvasDocument(plan.snapshot);

    // Then
    expect(canonicalCanvasJson(exportCanvasDocument(recovered))).toBe(
      plan.snapshot,
    );
  });

  test("Given the registry, when inspected, then only the explicit core migration is registered", () => {
    // Given / When / Then
    expect(migrationRegistry.map((entry) => entry.key)).toEqual([
      "canvas-schema:0/0->1/1",
    ]);
  });

  test("Given deterministic legacy reference arrays, when reordered, then migration output is stable", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("asset", "prompt"), { maxLength: 4 }),
        (kinds) => {
          const refs = kinds.map((kind) =>
            kind === "asset"
              ? baseCanvasExport.nodes[1].assetRef
              : baseCanvasExport.nodes[1].promptRef,
          );
          const input = {
            ...legacyExport,
            nodes: [
              {
                ...legacyExport.nodes[0],
                assetRefs: refs.filter((ref) => "assetId" in ref),
                promptRefs: refs.filter((ref) => "promptId" in ref),
              },
              legacyExport.nodes[1],
            ],
          };
          const reversed = {
            ...input,
            nodes: [input.nodes[1], input.nodes[0]],
          };
          expect(
            canonicalCanvasJson(
              exportCanvasDocument(migrateCanvasExport(input).candidate),
            ),
          ).toBe(
            canonicalCanvasJson(
              exportCanvasDocument(migrateCanvasExport(reversed).candidate),
            ),
          );
        },
      ),
      { numRuns: 20 },
    );
  });

  test("Given migration result identity, when candidate is read, then original node IDs remain stable", () => {
    // Given / When
    const result = migrateCanvasExport(legacyExport);

    // Then
    expect(
      exportCanvasDocument(result.candidate).nodes.map((node) => node.id),
    ).toEqual([nodeIdA, nodeIdB]);
  });
});
