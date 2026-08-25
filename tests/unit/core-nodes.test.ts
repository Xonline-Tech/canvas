import { describe, expect, test } from "bun:test";
import {
  deserializeNodeShell,
  generationMode,
  NODE_EDITOR_LIMITS,
  type NodeShell,
  reorderDirectInputs,
  serializeNodeShell,
  validateNodeShell,
} from "../../apps/web/src/features/canvas/nodes/contract";

const shell = (kind: NodeShell["kind"]): NodeShell => ({
  id: `node-${kind}`,
  kind,
  title: `${kind} node`,
  prompt: `Make a ${kind}`,
  selection: {
    modelId: "model.task16",
    templateId: "template.default",
    parameters: { temperature: 0.7 },
  },
  currentContent:
    kind === "text"
      ? { kind: "text", value: "Existing copy" }
      : { kind: "asset", assetId: "asset-1", assetVersionId: "version-1" },
  status: "success",
  activeTask: null,
  pluginData: { opaque: ["preserved"] },
});

describe("core node shells", () => {
  test("supports the three modalities without merging prompt and result", () => {
    for (const kind of ["text", "image", "video"] as const) {
      const value = shell(kind);
      expect(value.kind).toBe(kind);
      expect(value.prompt).not.toBe(
        value.currentContent?.kind === "text" ? value.currentContent.value : "",
      );
      expect(validateNodeShell(value)).toEqual({ ok: true, value });
    }
  });

  test("chooses generate for empty content and regenerate in place for populated content", () => {
    expect(generationMode({ ...shell("text"), currentContent: null })).toBe(
      "generate",
    );
    expect(generationMode(shell("text"))).toBe("regenerate");
  });

  test("keeps direct inputs in explicit order while moving one item", () => {
    expect(reorderDirectInputs(["first", "second", "third"], 2, 0)).toEqual([
      "third",
      "first",
      "second",
    ]);
  });

  test("rejects unsupported and oversized parameters", () => {
    const unsupported = {
      ...shell("text"),
      selection: {
        ...shell("text").selection,
        parameters: { secretMode: true },
      },
    };
    expect(validateNodeShell(unsupported).ok).toBe(false);
    const oversized = {
      ...shell("text"),
      prompt: "x".repeat(NODE_EDITOR_LIMITS.promptBytes + 1),
    };
    expect(validateNodeShell(oversized).ok).toBe(false);
  });

  test("round-trips bounded opaque plugin data without media bytes or secrets", () => {
    const value = shell("image");
    const restored = deserializeNodeShell(serializeNodeShell(value));
    expect(restored).toEqual(value);
    expect(serializeNodeShell(value)).not.toContain("data:");
    expect(
      validateNodeShell({ ...value, pluginData: { channelToken: "hidden" } })
        .ok,
    ).toBe(false);
  });
});
