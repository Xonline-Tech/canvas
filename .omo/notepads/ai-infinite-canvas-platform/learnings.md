# Learnings - ai-infinite-canvas-platform

- Task 13 keeps the canvas model package pure Yjs/Zod: one Y.Doc has root `meta`, `nodes`, `edges`, `nodeOrder`, and `edgeOrder`; node scalar patches mutate fields inside the existing Y.Map rather than replacing node maps.
- Yjs merge tests must encode deltas from a shared base state vector. Full updates from independently initialized documents include competing initial writes and do not model independent scalar edits.
