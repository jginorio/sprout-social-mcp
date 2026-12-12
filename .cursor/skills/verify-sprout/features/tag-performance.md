# Tag performance

Tag performance rolls tagged posts in a date range into one row per tag, with lifetime metrics and the tag's name. Callers use it instead of exporting Sprout's Tag Performance Report. A post that carries several tags contributes its full metrics to each of those tags.

## Sub-features

- `tag-rollup` resolves a tag id, fetches tagged posts, and returns the tag name with aggregated metrics.
- `tag-filter` limits the rollup to the requested tag ids.
- `tag-readback` shows the same tag name that metadata returned.

## How to get to it (user POV)

- Call `get_profiles` for the `customer_profile_id` values to include.
- Call `get_tags` for the `tag_id` values to include.
- Call `get_tag_performance` with `profile_ids`, `created_time_start`, `created_time_end`, and either `tag_ids` or `tag_names`.
- Omit both tag arguments only when every tagged post in the window should be rolled up.

## Driving it with verify-sprout

Preconditions:

- `npm run build` has produced `dist/index.js`.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch` exited 0.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor` exited 0.
- Mock mode is in use. Profile `2345` and active tag `321` "Social Support" exist. One tagged post, guid `p:verify-1`, falls in August 2026 and carries tag `321`.

- **Roll up one tag.** Run `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive tag-performance`. Exit code `0`. `tag-performance/get-tag-performance.mcp-response.json` includes `Social Support` and is not an error.
- **Metadata then posts.** `tag-performance/get-tag-performance.sprout-requests.json` starts with `GET /v1/999001/metadata/customer/tags` and then `POST /v1/999001/analytics/posts`. The posts body filters include `internal.tags.id.eq(321)` and `customer_profile_id.eq(2345)`.
- **Proof.** `tag-performance/exit-code.txt` is `0`. `session.jsonrpc.jsonl` contains the `tools/call` for `get_tag_performance`. Authorization on both Sprout requests is `Bearer <redacted>`.

## Gotchas

- The posts filter is `internal.tags.id.eq(...)`. `tag_id.eq(...)` is not valid on post analytics.
- This drive passes `tag_ids: [321]`. It does not exercise ambiguous `tag_names`. An ambiguous name is a failed resolution, and the recipe must not drop the tag id to make the call succeed.
- The mock has one posts page. `truncated` false here does not prove a multi-page walk.
- A post with multiple tags contributes its full metrics to each tag. This fixture has one tag, so it does not show that split.
- `--live` can read a real account and will not record the Sprout request bodies. Keep live tag rollups read-only; this feature does not create posts.
