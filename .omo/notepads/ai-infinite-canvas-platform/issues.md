# Issues - ai-infinite-canvas-platform

- LSP diagnostics cannot access the sibling feature worktree from this session cwd; verified TypeScript and Biome checks are the diagnostics substitutes.
- The focused command fixture originally reused one command ID for unrelated commands and attempted to add an already-present edge pair; Task 14 tests now allocate unique IDs and remove the base edge before exercising add/reorder/remove.
