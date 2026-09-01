# Decisions - ai-infinite-canvas-platform

- Task 13 uses the hard plan ceilings for document schema validation: 25,000 nodes, 100,000 edges, 64 KiB metadata, 256 KiB plugin data, 64 KiB strings, and current schema/minReader version 1.
- Task 13 rejects runtime payload classes and forbidden inline/secret-bearing strings at the JSON boundary, while preserving unknown plugin node `data` as bounded opaque JSON for later plugin tasks.
- Task 58 markers are stable machine identifiers in the form `canvas-schema:<source-schema>/<source-reader>-><target-schema>/<target-reader>`; the current no-op path uses `canvas-schema:1/1->1/1`.
- Task 14 keeps result/reference command payloads inside bounded node metadata because Task 13 owns the strict node shape; command application preserves the node Y.Map identity while updating those metadata values.
- Task 15 keeps the renderer free of Yjs/model imports: viewport state is caller-owned, world children remain React children, and no renderer path mutates document state.
- SVG hit targets use focusable anchors with deterministic path data and keyboard activation; the visible curve remains a separate non-interactive path beneath the hit target.
- Task 16 keeps its richer shell contract in `apps/web` over the existing bounded metadata boundary; content mutations map to typed Task 14 `setResult`, while prompt/model/template/parameter mutations map to typed `setReference`, preserving prompt/result separation without Yjs access in components.
- Task 19 keeps Yjs persistence and application cache storage in separate IndexedDB namespaces: y-indexeddb owns per-canvas document deltas, while Dexie owns summaries, outbox/tasks, and content-addressed Blob/thumbnail metadata and bytes.
- Task 19 treats `navigator.storage.persist()` and `estimate()` as advisory typed outcomes; quota failures remain observable and eviction is deterministic LRU over entries that are neither unsynced nor referenced.
