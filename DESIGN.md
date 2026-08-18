# Canvas Design System

## 0. Research Log
- Embedded refs: shortlisted `notion`, `linear.app`, and `miro` -> picked minimalist + Notion because this is a focused first-run workspace control, not a marketing surface.
- Lazyweb: skipped because the task has no external visual reference and the local app has no shipped screen to inspect.
- Imagen drafts: skipped because this task requires a functional setup form and no visual asset.

## 1. Atmosphere & Identity
The setup screen is a quiet threshold into a private workspace: warm paper tones, precise type, and enough breathing room to make a sensitive first action feel deliberate. Its signature is a narrow, centered form with a single blue action accent and visible state changes.

## 2. Color
| Role | Token | Value | Usage |
|------|-------|-------|-------|
| Surface/primary | `--surface-primary` | `#fbfbfa` | Page canvas |
| Surface/elevated | `--surface-elevated` | `#ffffff` | Form surface |
| Text/primary | `--text-primary` | `#31302e` | Headings and inputs |
| Text/secondary | `--text-secondary` | `#615d59` | Supporting copy |
| Border/default | `--border-default` | `#dedbd7` | Input and surface edges |
| Accent/primary | `--accent-primary` | `#0075de` | Submit and focus |
| Accent/hover | `--accent-hover` | `#005bab` | Hover and active |
| Status/success | `--status-success` | `#346538` | Completion |
| Status/error | `--status-error` | `#9f2f2d` | Validation and request errors |

## 3. Typography
| Level | Size | Weight | Line Height | Usage |
|-------|------|--------|-------------|-------|
| H1 | 36px | 700 | 1.2 | Setup heading |
| Body | 16px | 400 | 1.5 | Form and explanatory text |
| Body/sm | 14px | 400 | 1.5 | Errors and status |
| Label | 14px | 600 | 1.4 | Form labels |
| Button | 15px | 600 | 1.33 | Primary action |

Font stack: `Helvetica Neue`, `Arial`, `sans-serif`. Mono is reserved for no setup UI content.

## 4. Spacing & Layout
Base unit is 4px. Use 8px field gaps, 12px field padding, 16px form groups, 24px surface padding, and 48px page breathing room. The content column is `min(100% - 32px, 480px)` and reflows to one column below 640px. The form itself owns no scrolling; the document is the scroll owner.

## 5. Components
### Setup Form
- Structure: `main > section > form > label/input + error + button`.
- States: default, focus, disabled, loading, validation error, unavailable, success.
- Accessibility: explicit labels, `aria-invalid`, `aria-describedby`, live status, keyboard order, 44px controls.
- Motion: opacity/transform only on success transition; disabled under reduced motion.

## 6. Motion & Interaction
Controls transition color and opacity over 150ms ease-out. Success uses a 200ms opacity transition. `prefers-reduced-motion: reduce` removes transitions.

## 7. Depth & Surface
Use mixed depth: a 1px whisper border and a four-layer, low-opacity shadow on the form surface. No decorative gradients, illustrations, or nested cards.

## 8. Accessibility Constraints & Accepted Debt
Target WCAG 2.2 AA with 4.5:1 body contrast, visible focus rings, full keyboard access, 200% reflow, and reduced-motion support. No accepted Task4 visual debt.
