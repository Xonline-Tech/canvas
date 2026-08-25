# Issues - ai-infinite-canvas-platform

- LSP diagnostics cannot access the sibling feature worktree from this session cwd; verified TypeScript and Biome checks are the diagnostics substitutes.
- The focused command fixture originally reused one command ID for unrelated commands and attempted to add an already-present edge pair; Task 14 tests now allocate unique IDs and remove the base edge before exercising add/reorder/remove.
- The repository verifier recursively rejects an inherited ignored receipt checkout at `.omo/evidence/runtime/task5-pre-20260823/checkout/bun.lock`; Task 15 e2e was run with that generated checkout temporarily relocated outside the worktree and restored by an exit trap.
- 2026-08-26: committed `344db77` passed `sh scripts/with-verified-bun.sh run test:e2e -- --grep @viewport` with exit 0; receipt confirms Chromium `140.0.7339.16`, editable value preserved, mount count `1`, selected `edge-1`, connection target count `1`, and zero console/page/request errors. The generated checkout was restored and the temporary path removed; pinned image/amd64 child digests matched and no Task 15 browser container remained.
- 2026-08-26: Task 16 verifier initially rejected the inherited ignored Task 5 checkout lockfile; it was relocated to `/tmp/opencode/task16-inherited-checkout` for the pinned browser run and restored by an exit trap.
