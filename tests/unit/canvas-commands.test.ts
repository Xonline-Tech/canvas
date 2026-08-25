import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import {
  applyCanvasCommand,
  CanvasCommandError,
  parseCanvasCommand,
  validateCanvasCommand,
} from "../../packages/canvas-model/src/commands/index";
import {
  detectCanvasCycle,
  extractDirectParents,
} from "../../packages/canvas-model/src/graph";
import {
  canonicalCanvasJson,
  exportCanvasDocument,
  importCanvasDocument,
} from "../../packages/canvas-model/src/index";
import { baseCanvasExport, nodeIdA, nodeIdB } from "./canvas-fixtures";

const ids = {
  node: "0198bb0b-d192-7600-8000-000000000601",
  edge: "0198bb0b-d192-7600-8000-000000000602",
} as const;

const actor = {
  origin: "client",
  actorId: "0198bb0b-d192-7600-8000-000000000603",
  role: "Editor",
  aclVersion: 0,
} as const;

let nextCommandId = 604;
const command = (body: Record<string, unknown>): Record<string, unknown> => ({
  commandId: `0198bb0b-d192-7600-8000-${String(nextCommandId++).padStart(12, "0")}`,
  actor,
  expected: { schemaVersion: 1, minReaderVersion: 1, aclVersion: 0 },
  ...body,
});

const node = {
  id: ids.node,
  kind: "text",
  title: "New node",
  position: { x: 10, y: 20 },
  size: { width: 200, height: 120 },
  metadata: {},
} as const;

const edge = {
  id: ids.edge,
  sourceNodeId: nodeIdA,
  targetNodeId: nodeIdB,
  order: 2,
  metadata: {},
} as const;

describe("typed canvas command bus", () => {
  test("Given every command family, when parsed, then a typed command is returned", () => {
    // Given / When
    const commands = [
      command({ kind: "createNode", node }),
      command({
        kind: "updateNode",
        nodeId: nodeIdA,
        patch: { title: "Updated" },
      }),
      command({ kind: "deleteNode", nodeId: nodeIdA }),
      command({ kind: "moveNode", nodeId: nodeIdA, position: { x: 1, y: 2 } }),
      command({
        kind: "resizeNode",
        nodeId: nodeIdA,
        size: { width: 300, height: 150 },
      }),
      command({ kind: "addEdge", edge }),
      command({ kind: "removeEdge", edgeId: edge.id }),
      command({ kind: "reorderEdge", edgeId: edge.id, order: 1 }),
      command({ kind: "setResult", nodeId: nodeIdA, result: null }),
      command({ kind: "setReference", nodeId: nodeIdA, reference: null }),
    ];

    // Then
    expect(commands.map((value) => parseCanvasCommand(value).kind)).toEqual([
      "createNode",
      "updateNode",
      "deleteNode",
      "moveNode",
      "resizeNode",
      "addEdge",
      "removeEdge",
      "reorderEdge",
      "setResult",
      "setReference",
    ]);
  });

  test("Given an unknown command, when parsed, then a typed rejection is returned", () => {
    // Given / When / Then
    expect(() => parseCanvasCommand(command({ kind: "unknown" }))).toThrow(
      CanvasCommandError,
    );
  });

  test("Given a valid create command, when applied, then the node is created transactionally", () => {
    // Given / When
    const document = importCanvasDocument(baseCanvasExport);
    const result = applyCanvasCommand(
      document,
      parseCanvasCommand(command({ kind: "createNode", node })),
    );

    // Then
    expect(result.kind).toBe("applied");
    expect(
      exportCanvasDocument(document).nodes.some(
        (value) => value.id === node.id,
      ),
    ).toBe(true);
  });

  test("Given update/move/resize commands, when applied, then scalar fields change without replacing the node", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);
    const before = document.nodes.get(nodeIdA);

    // When
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({
          kind: "updateNode",
          nodeId: nodeIdA,
          patch: { title: "Updated" },
        }),
      ),
    );
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({
          kind: "moveNode",
          nodeId: nodeIdA,
          position: { x: 3, y: 4 },
        }),
      ),
    );
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({
          kind: "resizeNode",
          nodeId: nodeIdA,
          size: { width: 400, height: 250 },
        }),
      ),
    );

    // Then
    expect(document.nodes.get(nodeIdA)).toBe(before);
    const updated = exportCanvasDocument(document).nodes.find(
      (value) => value.id === nodeIdA,
    );
    expect(updated?.title).toBe("Updated");
    expect(updated?.position).toEqual({ x: 3, y: 4 });
    expect(updated?.size).toEqual({ width: 400, height: 250 });
  });

  test("Given result and reference commands, when applied, then bounded metadata is updated", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);
    const before = document.nodes.get(nodeIdA);

    // When
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({
          kind: "setResult",
          nodeId: nodeIdA,
          result: { status: "done" },
        }),
      ),
    );
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({
          kind: "setReference",
          nodeId: nodeIdA,
          reference: nodeIdB,
        }),
      ),
    );

    // Then
    const updated = exportCanvasDocument(document).nodes.find(
      (value) => value.id === nodeIdA,
    );
    expect(document.nodes.get(nodeIdA)).toBe(before);
    expect(updated?.metadata).toMatchObject({
      result: { status: "done" },
      reference: nodeIdB,
    });
  });

  test("Given a node with connected edges, when deleted, then its edges and order entries are removed", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);

    // When
    applyCanvasCommand(
      document,
      parseCanvasCommand(command({ kind: "deleteNode", nodeId: nodeIdA })),
    );

    // Then
    const exported = exportCanvasDocument(document);
    expect(exported.nodes.some((value) => value.id === nodeIdA)).toBe(false);
    expect(exported.edges).toHaveLength(0);
  });

  test("Given an edge, when added/reordered/removed, then ordered direct parents are deterministic", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({ kind: "removeEdge", edgeId: baseCanvasExport.edges[0].id }),
      ),
    );

    // When
    applyCanvasCommand(
      document,
      parseCanvasCommand(command({ kind: "addEdge", edge })),
    );
    applyCanvasCommand(
      document,
      parseCanvasCommand(
        command({ kind: "reorderEdge", edgeId: edge.id, order: 0 }),
      ),
    );

    // Then
    expect(
      extractDirectParents(exportCanvasDocument(document), nodeIdB),
    ).toEqual([nodeIdA]);
    applyCanvasCommand(
      document,
      parseCanvasCommand(command({ kind: "removeEdge", edgeId: edge.id })),
    );
    expect(
      extractDirectParents(exportCanvasDocument(document), nodeIdB),
    ).toEqual([]);
  });

  test("Given a duplicate/self/cycle edge, when validated, then the command is rejected and bytes remain unchanged", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);
    const before = canonicalCanvasJson(exportCanvasDocument(document));
    const invalid = [
      command({ kind: "addEdge", edge: baseCanvasExport.edges[0] }),
      command({
        kind: "addEdge",
        edge: {
          ...edge,
          id: "0198bb0b-d192-7600-8000-000000000605",
          sourceNodeId: nodeIdA,
          targetNodeId: nodeIdA,
        },
      }),
      command({
        kind: "addEdge",
        edge: {
          ...edge,
          id: "0198bb0b-d192-7600-8000-000000000606",
          sourceNodeId: nodeIdB,
          targetNodeId: nodeIdA,
        },
      }),
    ];

    // When / Then
    for (const value of invalid) {
      expect(() =>
        applyCanvasCommand(document, parseCanvasCommand(value)),
      ).toThrow(CanvasCommandError);
      expect(canonicalCanvasJson(exportCanvasDocument(document))).toBe(before);
    }
    expect(
      detectCanvasCycle({
        ...baseCanvasExport,
        edges: [
          baseCanvasExport.edges[0],
          { ...edge, sourceNodeId: nodeIdB, targetNodeId: nodeIdA },
        ],
      }),
    ).toBe(true);
  });

  test("Given a duplicate command ID, when applied twice, then the second application is an idempotent no-op", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);
    const parsed = parseCanvasCommand(command({ kind: "createNode", node }));

    // When
    const first = applyCanvasCommand(document, parsed);
    const beforeSecond = canonicalCanvasJson(exportCanvasDocument(document));
    const second = applyCanvasCommand(document, parsed);

    // Then
    expect(first.kind).toBe("applied");
    expect(second.kind).toBe("duplicate");
    expect(canonicalCanvasJson(exportCanvasDocument(document))).toBe(
      beforeSecond,
    );
  });

  test("Given a Viewer or stale version, when validated, then the command is rejected without mutation", () => {
    // Given
    const document = importCanvasDocument(baseCanvasExport);
    const before = canonicalCanvasJson(exportCanvasDocument(document));
    const viewer = command({
      kind: "moveNode",
      nodeId: nodeIdA,
      position: { x: 1, y: 2 },
      actor: { ...actor, role: "Viewer" },
    });
    const stale = command({
      kind: "moveNode",
      nodeId: nodeIdA,
      position: { x: 1, y: 2 },
      expected: { schemaVersion: 1, minReaderVersion: 1, aclVersion: 1 },
    });

    // When / Then
    expect(validateCanvasCommand(document, parseCanvasCommand(viewer)).ok).toBe(
      false,
    );
    expect(() =>
      applyCanvasCommand(document, parseCanvasCommand(stale)),
    ).toThrow(CanvasCommandError);
    expect(canonicalCanvasJson(exportCanvasDocument(document))).toBe(before);
  });

  test("Given command decisions, when client and server validators receive the same command, then decisions match", () => {
    fc.assert(
      fc.property(fc.boolean(), (valid) => {
        const document = importCanvasDocument(baseCanvasExport);
        const value = command({
          kind: "moveNode",
          nodeId: valid ? nodeIdA : ids.node,
          position: { x: 1, y: 2 },
        });
        const parsed = parseCanvasCommand(value);
        const clientDocument = importCanvasDocument(
          JSON.parse(canonicalCanvasJson(exportCanvasDocument(document))),
        );
        expect(validateCanvasCommand(document, parsed)).toEqual(
          validateCanvasCommand(clientDocument, parsed),
        );
      }),
      { numRuns: 20 },
    );
  });
});
