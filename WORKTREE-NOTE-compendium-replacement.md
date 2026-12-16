# Note: compendium replacement is being built in a worktree

Written 2026-12-14 by the session building Foundry compendium replacement.

- Worktree: `C:\code\worktrees\hbm-compendium-replacement`
- Branch: `foundry-compendium-replacement`, off `main` at 9662177.
- Its first commit, 19111f2, is a byte-for-byte snapshot of everything
  uncommitted in this working copy at the time (46 modified files, 13
  untracked paths: the Browse Foundry catalog, pack write, the json-renderer
  Foundry writer, intake). Nothing here was changed or removed.

What this means for work continuing in this copy:

- The snapshot is a copy, not a move. Changes made here after it are not in
  the branch, and the branch's later commits are not here.
- When you commit this work on `main`, the branch's snapshot commit will
  overlap with it. Rebasing the branch onto `main` then should drop the
  snapshot as already applied, apart from anything you changed afterwards.
- The branch will also touch these shared files: `foundry-homebrew-bridge/
  scripts/bridge.js`, `scripts/settings.js`, `scripts/constants.js`,
  `scripts/compendium.js`, `scripts/intercept.js`, `scripts/scan.js`,
  `scripts/lib/replacements.js`, `scripts/lib/catalog.js` (adds a folder
  path to each source), `src/lib/engine/foundry/types.ts`,
  `src/lib/api/foundry.ts`, `src/lib/state/foundry.svelte.ts`,
  `src/routes/replacement/`, and `docs/FOUNDRY-BRIDGE.md`. Edits to those
  files here are the ones likely to conflict.

Delete this file once you've read it.
