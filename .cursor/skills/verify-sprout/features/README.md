# Sprout Social MCP verification map

This directory is the maintained source for verifying the user-facing behavior of the Sprout Social MCP server (`@jginorio/sprout-social-mcp`). Read the index before driving the server, then use the matching feature file as the recipe.

## Baseline preconditions

- From the repository root, `npm run build` has produced `dist/index.js`.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch` exited 0 for this `RUN_ID`.
- Doctor has exited 0 for the same `RUN_ID`. The mock Sprout server is not shared across commands; each drive starts its own.
- Mock fixtures are customer `999001` ("Verify Customer"), group `55667788` ("Verify Group"), profiles `2345` ("Verify Profile") and `5678` ("Verify Instagram"), and tag `321` ("Social Support").
- The harness sets `SPROUT_SOCIAL_API_BASE` to that mock. It does not use a real Sprout token.
- Never drive an MCP process that was not started by this verification run.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Treat every command as literal. Keep tool names, arguments, and flags unchanged.
- Run harness commands from the repository root with `node .cursor/skills/verify-sprout/drive.mjs`.
- Prefer mock mode. `--live` is a read-only exception and still requires `SPROUT_SOCIAL_API_KEY` and `SPROUT_SOCIAL_CUSTOMER_ID`.
- Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the MCP `tools/call` and the resulting tool response, not only a summary line.
- In mock mode, also capture the HTTP request the mock received (method, URL, redacted headers, JSON body).
- Record exit codes in `exit-code.txt`.
- Evidence lives in `/tmp/sprout-social-mcp-verify/$RUN_ID/` and must still be there after cleanup.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with verify-sprout` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Create a publishing post](./create-publishing-post.md) covers draft creation, scheduled delivery, media, tags, the group id fallback, and rejected non-drafts.
- [Customer metadata](./customer-metadata.md) covers client, profiles, groups, and tags.
- [Tag performance](./tag-performance.md) covers the tag rollup over post analytics.
- [Post analytics](./post-analytics.md) covers a single page of post metrics.
