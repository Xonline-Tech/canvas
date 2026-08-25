import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import * as Y from "yjs";
import {
  applyNodePatch,
  canonicalCanvasJson,
  createCanvasDocument,
  exportCanvasDocument,
  importCanvasDocument,
} from "../../packages/canvas-model/src/index";
import { baseCanvasExport, nodeIdA, nodeIdB } from "./canvas-fixtures";

describe("canvas Yjs document behavior", () => {
  test("Given imported unknown plugin data, when exported after scalar edit, then opaque plugin data is preserved", () => {
    // Given
    const doc = importCanvasDocument(baseCanvasExport);

    // When
    applyNodePatch(doc, { id: nodeIdB, title: "Renamed plugin" });
    const exported = exportCanvasDocument(doc);

    // Then
    expect(exported.nodes[1]?.title).toBe("Renamed plugin");
    expect(exported.nodes[1]?.plugin?.data).toEqual({ opaque: ["preserved"] });
  });

  test("Given a Yjs canvas document, when scalar title changes, then the node map object is reused", () => {
    // Given
    const doc = importCanvasDocument(baseCanvasExport);
    const before = doc.nodes.get(nodeIdA);

    // When
    applyNodePatch(doc, { id: nodeIdA, title: "Updated image prompt" });

    // Then
    expect(doc.nodes.get(nodeIdA)).toBe(before);
    expect(exportCanvasDocument(doc).nodes[0]?.title).toBe(
      "Updated image prompt",
    );
  });

  test("Given independently encoded Yjs edits, when updates merge in either order, then canonical export converges", () => {
    // Given
    const base = importCanvasDocument(baseCanvasExport);
    const baseUpdate = Y.encodeStateAsUpdate(base.doc);
    const baseVector = Y.encodeStateVector(base.doc);
    const left = createCanvasDocument();
    const right = createCanvasDocument();
    Y.applyUpdate(left.doc, baseUpdate);
    Y.applyUpdate(right.doc, baseUpdate);
    applyNodePatch(left, { id: nodeIdA, title: "Left title" });
    applyNodePatch(right, { id: nodeIdB, title: "Right title" });
    const leftUpdate = Y.encodeStateAsUpdate(left.doc, baseVector);
    const rightUpdate = Y.encodeStateAsUpdate(right.doc, baseVector);

    // When
    const first = createCanvasDocument();
    Y.applyUpdate(first.doc, baseUpdate);
    Y.applyUpdate(first.doc, leftUpdate);
    Y.applyUpdate(first.doc, rightUpdate);
    Y.applyUpdate(first.doc, rightUpdate);
    const second = createCanvasDocument();
    Y.applyUpdate(second.doc, baseUpdate);
    Y.applyUpdate(second.doc, rightUpdate);
    Y.applyUpdate(second.doc, leftUpdate);

    // Then
    expect(canonicalCanvasJson(exportCanvasDocument(first))).toBe(
      canonicalCanvasJson(exportCanvasDocument(second)),
    );
  });

  test("Given generated valid documents, when imported and exported, then canonicalization is idempotent", () => {
    fc.assert(
      fc.property(
        fc.array(fc.uuid({ version: 7 }), { minLength: 1, maxLength: 5 }),
        fc.string({ minLength: 1, maxLength: 32 }),
        (ids, title) => {
          // Given
          const uniqueIds = [...new Set(ids)];
          const generated = {
            schemaVersion: 1,
            minReaderVersion: 1,
            nodes: uniqueIds.map((id, index) => ({
              id,
              kind: "text",
              title,
              position: { x: index, y: index + 1 },
              size: { width: 100, height: 80 },
              metadata: { index },
            })),
            edges: [],
          } as const;

          // When
          const once = canonicalCanvasJson(
            exportCanvasDocument(importCanvasDocument(generated)),
          );
          const twice = canonicalCanvasJson(
            exportCanvasDocument(importCanvasDocument(JSON.parse(once))),
          );

          // Then
          expect(twice).toBe(once);
        },
      ),
      { numRuns: 25 },
    );
  });

  test("Given a new document, when created, then schema fields and granular roots exist", () => {
    // Given / When
    const doc = createCanvasDocument();

    // Then
    expect(doc.meta.get("schemaVersion")).toBe(1);
    expect(doc.meta.get("minReaderVersion")).toBe(1);
    expect(doc.nodeOrder).toBeInstanceOf(Y.Array);
    expect(doc.edgeOrder).toBeInstanceOf(Y.Array);
    expect(doc.nodes).toBeInstanceOf(Y.Map);
    expect(doc.edges).toBeInstanceOf(Y.Map);
  });
});
