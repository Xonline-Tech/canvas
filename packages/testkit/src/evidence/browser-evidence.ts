import { z } from "zod";
import { browserSchemaError } from "./schema-diagnostics";

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const utcSchema = z.string().datetime({ offset: true });
const browserArtifactProofSchema = z
  .object({
    path: z.string().min(1),
    sha256: sha256Schema,
    size: z.number().int().positive(),
    createdAtUtc: utcSchema,
  })
  .strict();
const focusOrderSchema = z.tuple([
  z.literal("Name"),
  z.literal("Email"),
  z.literal("Password"),
  z.literal("Confirm password"),
  z.literal("Setup token"),
  z.literal("Initialize workspace"),
]);
const viewportEvidenceSchema = z
  .object({
    name: z.union([
      z.literal("desktop"),
      z.literal("mobile"),
      z.literal("reflow200"),
    ]),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    captureWidth: z.number().int().positive(),
    captureHeight: z.number().int().positive(),
    zoomPercent: z.union([z.literal(100), z.literal(200)]),
    appliedZoom: z.union([z.literal(1), z.literal(2)]),
    effectiveCssWidth: z.number().int().positive(),
    focusOrder: focusOrderSchema,
    labeledControls: focusOrderSchema,
    errorFocus: z.literal("Name"),
    errorMessages: z.array(z.string().min(1)).length(5),
    liveRegionCount: z.literal(5),
    reducedMotion: z.literal(true),
    maxScrollWidth: z.number().int().positive(),
    maxClientWidth: z.number().int().positive(),
    horizontalOverflow: z.literal(false),
    overlapCount: z.literal(0),
  })
  .strict()
  .superRefine((viewport, context) => {
    if (viewport.maxScrollWidth > viewport.maxClientWidth) {
      context.addIssue({
        code: "custom",
        message: "browser viewport has horizontal overflow",
      });
    }
  });

export const setupDomEvidenceSchema = z
  .object({
    schemaVersion: z.literal(1),
    browserVersion: z.literal("140.0.7339.16"),
    viewports: z.tuple([
      viewportEvidenceSchema.safeExtend({
        name: z.literal("desktop"),
        width: z.literal(1280),
        height: z.literal(800),
        zoomPercent: z.literal(100),
        appliedZoom: z.literal(1),
        effectiveCssWidth: z.literal(1280),
      }),
      viewportEvidenceSchema.safeExtend({
        name: z.literal("mobile"),
        width: z.literal(375),
        height: z.literal(812),
        zoomPercent: z.literal(100),
        appliedZoom: z.literal(1),
        effectiveCssWidth: z.literal(375),
      }),
      viewportEvidenceSchema.safeExtend({
        name: z.literal("reflow200"),
        width: z.literal(640),
        height: z.literal(800),
        zoomPercent: z.literal(200),
        appliedZoom: z.literal(2),
        effectiveCssWidth: z.literal(320),
      }),
    ]),
    consoleErrors: z.array(z.string()).length(0),
    pageErrors: z.array(z.string()).length(0),
    requestFailures: z.array(z.string()).length(0),
    responseErrors: z.array(z.string()).length(0),
    postSetupUnavailable: z.literal(true),
  })
  .strict();

const pngProofSchema = browserArtifactProofSchema.extend({
  format: z.literal("png"),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
const browserScreenshotProofSchema = pngProofSchema
  .extend({
    path: z.literal(".omo/evidence/task4-setup-success.png"),
  })
  .strict();
const desktopScreenshotProofSchema = pngProofSchema
  .extend({
    name: z.literal("desktop"),
    path: z.literal(".omo/evidence/task4-setup-desktop.png"),
  })
  .strict();
const reflowScreenshotProofSchema = pngProofSchema
  .extend({
    name: z.literal("reflow200"),
    path: z.literal(".omo/evidence/task4-setup-reflow200.png"),
  })
  .strict();
const browserDomProofSchema = browserArtifactProofSchema
  .extend({ path: z.literal(".omo/evidence/task4-setup-dom.json") })
  .strict();

export const browserEvidenceSchema = z
  .object({
    image: z.literal(
      "mcr.microsoft.com/playwright:v1.55.0-noble@sha256:b27e719ecbfef153e13fd24e8341736733bf2658b229677eb21ff57ff5d7fb29",
    ),
    childDigest: z.literal(
      "sha256:ffc33305f7b4b04057ae4a0caa70aad4fde87454fb403a1a22e7f931707dfcf9",
    ),
    containerId: z.string().regex(/^[a-f0-9]{64}$/),
    user: z.literal("pwuser"),
    chromiumRevision: z.literal("1187"),
    browserVersion: z.literal("140.0.7339.16"),
    screenshot: browserScreenshotProofSchema,
    viewportScreenshots: z.tuple([
      desktopScreenshotProofSchema,
      reflowScreenshotProofSchema,
    ]),
    dom: browserDomProofSchema,
    startedAtUtc: utcSchema,
    endedAtUtc: utcSchema,
  })
  .strict()
  .superRefine((evidence, context) => {
    const started = Date.parse(evidence.startedAtUtc);
    const desktop = Date.parse(evidence.viewportScreenshots[0].createdAtUtc);
    const reflow = Date.parse(evidence.viewportScreenshots[1].createdAtUtc);
    const screenshot = Date.parse(evidence.screenshot.createdAtUtc);
    const dom = Date.parse(evidence.dom.createdAtUtc);
    const ended = Date.parse(evidence.endedAtUtc);
    if (
      started > desktop ||
      desktop > reflow ||
      reflow > screenshot ||
      screenshot > dom ||
      dom > ended
    ) {
      context.addIssue({
        code: "custom",
        message: "browser artifact timestamps are not monotonic",
      });
    }
  });
export type BrowserEvidence = z.infer<typeof browserEvidenceSchema>;

export const parseBrowserEvidence = (input: unknown): BrowserEvidence => {
  const result = browserEvidenceSchema.safeParse(input);
  if (!result.success) throw browserSchemaError(result.error, false);
  return result.data;
};
