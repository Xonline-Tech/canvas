# Problems - ai-infinite-canvas-platform

- The rejected implementation's tests incorrectly assumed node array positions despite Task 13 canonical ID sorting; migration tests now select nodes by stable ID.
- Sibling-worktree LSP diagnostics remain unavailable; every changed TypeScript file was instead covered by strict project-reference `tsc` and Biome checks.
- The same sibling-worktree LSP limitation applied to Task 15 renderer and e2e files; strict project-reference `tsc`, Biome, focused unit tests, and pinned browser evidence were used as diagnostics substitutes.
- The requested vendor TSX files `canvas-node-prompt-panel.tsx` and `canvas-node.tsx` were absent; Task 16 used the available pinned generation-context module and current local design system instead.
- Task 19 LSP diagnostics were unavailable for the sibling worktree, matching prior tasks; strict project-reference TypeScript and Biome checks were clean, with real pinned Chromium coverage used for browser behavior.
