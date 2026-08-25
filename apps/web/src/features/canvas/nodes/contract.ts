export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export type NodeModality = "text" | "image" | "video";
export type NodeStatus = "idle" | "success" | "loading" | "error";
export type GenerationMode = "generate" | "regenerate";

export type NodeAssetContent = Readonly<{
  kind: "asset";
  assetId: string;
  assetVersionId: string;
}>;
export type NodeContent =
  | Readonly<{ kind: "text"; value: string }>
  | NodeAssetContent
  | null;

export type NodeParameter = string | number | boolean;
export type NodeSelection = Readonly<{
  modelId: string;
  templateId: string;
  parameters: Readonly<Record<string, NodeParameter>>;
}>;
export type NodeActiveTask = Readonly<{
  id: string;
  label: string;
}>;

export type NodeShell = Readonly<{
  id: string;
  kind: NodeModality;
  title: string;
  prompt: string;
  selection: NodeSelection;
  currentContent: NodeContent;
  status: NodeStatus;
  activeTask: NodeActiveTask | null;
  pluginData: JsonValue;
}>;

export const NODE_EDITOR_LIMITS = Object.freeze({
  promptBytes: 64 * 1024,
  titleBytes: 64 * 1024,
  contentBytes: 64 * 1024,
  pluginDataBytes: 256 * 1024,
  maxParameters: 32,
  maxParameterStringBytes: 4096,
  maxDirectInputs: 64,
} as const);

const supportedParameterKeys = new Set([
  "temperature",
  "steps",
  "durationSeconds",
  "aspectRatio",
]);
const forbiddenPattern = /(?:^data:|;base64,|\bsecret\b|\btoken=)/iu;
const forbiddenKeyPattern = /(?:secret|token|channel|credential)/iu;
const encoder = new TextEncoder();

const bytes = (value: string): number => encoder.encode(value).byteLength;
type ContentRecord = Readonly<{
  kind?: unknown;
  value?: unknown;
  assetId?: unknown;
  assetVersionId?: unknown;
}>;
type NodeRecord = Readonly<{
  id?: unknown;
  kind?: unknown;
  title?: unknown;
  prompt?: unknown;
  currentContent?: unknown;
  pluginData?: unknown;
  status?: unknown;
  activeTask?: unknown;
  selection?: unknown;
}>;

const isJsonValue = (
  value: unknown,
  active = new WeakSet<object>(),
): value is JsonValue => {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return typeof value !== "string" || !forbiddenPattern.test(value);
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || active.has(value)) return false;
  active.add(value);
  const valid = Array.isArray(value)
    ? value.length <= 256 && value.every((entry) => isJsonValue(entry, active))
    : Object.getPrototypeOf(value) === Object.prototype &&
      Object.entries(value).length <= 256 &&
      Object.entries(value).every(
        ([key, entry]) =>
          !forbiddenKeyPattern.test(key) &&
          !forbiddenPattern.test(key) &&
          isJsonValue(entry, active),
      );
  active.delete(value);
  return valid;
};

const validContent = (value: unknown): value is NodeContent => {
  if (value === null) return true;
  if (typeof value !== "object" || value === null) return false;
  const content = value as ContentRecord;
  if (content.kind === "text")
    return (
      typeof content.value === "string" &&
      bytes(content.value) <= NODE_EDITOR_LIMITS.contentBytes &&
      !forbiddenPattern.test(content.value)
    );
  return (
    content.kind === "asset" &&
    typeof content.assetId === "string" &&
    typeof content.assetVersionId === "string" &&
    !forbiddenPattern.test(content.assetId) &&
    !forbiddenPattern.test(content.assetVersionId)
  );
};

export type NodeValidationResult =
  | Readonly<{ ok: true; value: NodeShell }>
  | Readonly<{ ok: false; issues: readonly string[] }>;

export const validateNodeShell = (value: unknown): NodeValidationResult => {
  if (typeof value !== "object" || value === null)
    return { ok: false, issues: ["node shell must be an object"] };
  const candidate = value as NodeRecord;
  const selection = candidate.selection;
  const issues: string[] = [];
  if (typeof candidate.id !== "string" || candidate.id.length === 0)
    issues.push("node id is required");
  if (
    candidate.kind !== "text" &&
    candidate.kind !== "image" &&
    candidate.kind !== "video"
  )
    issues.push("unsupported modality");
  if (
    typeof candidate.title !== "string" ||
    bytes(candidate.title) > NODE_EDITOR_LIMITS.titleBytes
  )
    issues.push("title exceeds bounds");
  if (
    typeof candidate.prompt !== "string" ||
    bytes(candidate.prompt) > NODE_EDITOR_LIMITS.promptBytes ||
    forbiddenPattern.test(candidate.prompt)
  )
    issues.push("prompt exceeds bounds");
  if (!validContent(candidate.currentContent))
    issues.push("content is invalid or exceeds bounds");
  if (
    !isJsonValue(candidate.pluginData) ||
    bytes(JSON.stringify(candidate.pluginData)) >
      NODE_EDITOR_LIMITS.pluginDataBytes
  )
    issues.push("plugin data exceeds bounds");
  if (
    candidate.status !== "idle" &&
    candidate.status !== "success" &&
    candidate.status !== "loading" &&
    candidate.status !== "error"
  )
    issues.push("status is invalid");
  if (
    candidate.activeTask !== null &&
    (typeof candidate.activeTask !== "object" ||
      candidate.activeTask === undefined)
  )
    issues.push("active task is invalid");
  if (typeof selection !== "object" || selection === null)
    issues.push("selection is required");
  else {
    const selected = selection as Readonly<{
      modelId?: unknown;
      templateId?: unknown;
      parameters?: unknown;
    }>;
    if (
      typeof selected.modelId !== "string" ||
      typeof selected.templateId !== "string"
    )
      issues.push("model and template are required");
    const parameters = selected.parameters;
    if (
      typeof parameters !== "object" ||
      parameters === null ||
      Array.isArray(parameters)
    )
      issues.push("parameters are invalid");
    else {
      const entries = Object.entries(parameters);
      if (entries.length > NODE_EDITOR_LIMITS.maxParameters)
        issues.push("too many parameters");
      for (const [key, parameter] of entries) {
        if (!supportedParameterKeys.has(key))
          issues.push(`unsupported parameter: ${key}`);
        if (
          typeof parameter !== "string" &&
          typeof parameter !== "number" &&
          typeof parameter !== "boolean"
        )
          issues.push(`invalid parameter: ${key}`);
        if (
          typeof parameter === "string" &&
          bytes(parameter) > NODE_EDITOR_LIMITS.maxParameterStringBytes
        )
          issues.push(`parameter exceeds bounds: ${key}`);
        if (typeof parameter === "number" && !Number.isFinite(parameter))
          issues.push(`parameter is not finite: ${key}`);
      }
    }
  }
  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, value: value as NodeShell };
};

export const generationMode = (
  node: Pick<NodeShell, "currentContent">,
): GenerationMode => (node.currentContent === null ? "generate" : "regenerate");

export const reorderDirectInputs = <Input>(
  inputs: readonly Input[],
  from: number,
  to: number,
): readonly Input[] => {
  if (from < 0 || from >= inputs.length || to < 0 || to >= inputs.length)
    return inputs;
  const next = [...inputs];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return inputs;
  next.splice(to, 0, moved);
  return next;
};

type SerializedNodeShell = Readonly<{ task16: NodeShell }>;

export const serializeNodeShell = (node: NodeShell): string => {
  const checked = validateNodeShell(node);
  if (!checked.ok)
    throw new Error(`invalid node shell: ${checked.issues.join(", ")}`);
  return JSON.stringify({ task16: node } satisfies SerializedNodeShell);
};

export const deserializeNodeShell = (input: string): NodeShell => {
  const parsed: unknown = JSON.parse(input);
  if (typeof parsed !== "object" || parsed === null || !("task16" in parsed))
    throw new Error("invalid node shell payload");
  const checked = validateNodeShell(
    (parsed as { readonly task16: unknown }).task16,
  );
  if (!checked.ok)
    throw new Error(`invalid node shell: ${checked.issues.join(", ")}`);
  return checked.value;
};
