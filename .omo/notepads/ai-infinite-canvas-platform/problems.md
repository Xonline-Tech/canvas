# Problems - ai-infinite-canvas-platform

- The rejected implementation's tests incorrectly assumed node array positions despite Task 13 canonical ID sorting; migration tests now select nodes by stable ID.
- Sibling-worktree LSP diagnostics remain unavailable; every changed TypeScript file was instead covered by strict project-reference `tsc` and Biome checks.
