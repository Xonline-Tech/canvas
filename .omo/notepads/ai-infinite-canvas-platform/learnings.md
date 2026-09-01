# Learnings - ai-infinite-canvas-platform

- Task 13 keeps the canvas model package pure Yjs/Zod: one Y.Doc has root `meta`, `nodes`, `edges`, `nodeOrder`, and `edgeOrder`; node scalar patches mutate fields inside the existing Y.Map rather than replacing node maps.
- Yjs merge tests must encode deltas from a shared base state vector. Full updates from independently initialized documents include competing initial writes and do not model independent scalar edits.
- Task 58 remediation keeps current snapshots canonical through `canonicalCanvasJson`, while legacy snapshots sort only their top-level node/edge arrays by stable ID and recover through the registered `0/0 -> 1/1` migration.
- Task 14 command IDs are tracked in a non-exported Y.Map under `meta.appliedCommands`; canonical semantic exports therefore remain unchanged for duplicate no-op delivery while accepted mutations remain idempotent.
- Task 15 viewport math clamps non-finite and extreme transform values before DOM/SVG styles are emitted; zoom anchoring is calculated in world coordinates before the new scale is applied.
- The pinned reference's SVG connection geometry maps node right-center to target left-center with deterministic cubic controls; invalid endpoint geometry is omitted rather than emitting malformed SVG.
- Task 16 browser evidence validated that an empty text shell transitions to populated content and exposes regenerate in place while prompt and result fields remain separate.
- A tar archive hash before and after relocating the inherited verifier checkout provides a byte/path-equivalence check while allowing the exact pinned Docker flow to run without changing the committed product tree.
- Task 19 uses y-indexeddb database names scoped as `canvas-yjs:<canvasId>` and Dexie metadata/content tables separately; fake IndexedDB must be installed as an apps/web test dependency because the root verifier rejects unexpected root dependencies.
- Browser leadership uses a BroadcastChannel claim window with deterministic tab-ID tie-breaking, heartbeat expiry, release, and token rotation; the pinned Chromium fixture observed one active owner before and after takeover.
