<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Crossword Adventure

Read **[AGENT_SPEC.md](AGENT_SPEC.md)** before changing anything under
`src/game/`. It is the full build specification for this game — constants, tile
ids, the access mechanic, the fixed-timestep requirement, and the four Java
collision bugs this port deliberately fixes.

Two rules that are easy to break by accident:

- `src/game/data/` is **generated** by `scripts/extract-data.mjs` from the
  sibling `../JAVAPuzzGame` project. Never hand-edit it; run `npm run extract`.
- `src/game/` must stay free of React imports. React owns no per-frame state —
  the engine pushes a snapshot only when something changes.

Run `npm run verify` after any change to the game rules. It exercises movement,
collision, gate clearing and word tracking headlessly in Node.
