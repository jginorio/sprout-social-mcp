# Post analytics

Post analytics returns lifetime metrics for posts published in a date range for selected profiles. Callers use it to inspect individual posts, including tag ids, before or instead of a tag rollup.

## Sub-features

- `posts-page` returns one page of posts for a profile and a created-time window.
- `posts-filters` sends the profile and created-time filters in the JSON body.
- `posts-identity` returns the post guid from that page.

## How to get to it (user POV)

- Call `get_profiles` for the `customer_profile_id` values.
- Call `get_post_analytics` with `profile_ids`, `metrics`, `created_time_start`, and `created_time_end`.
- Pass `page` in the tool arguments when another page is needed. The page travels in the JSON body.
- Pass `all_pages` or `guid_cursor` only when the recipe is walking more than one page.

## Driving it with verify-sprout

Preconditions:

- `npm run build` has produced `dist/index.js`.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch` exited 0.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor` exited 0.
- Mock mode is in use. Profile `2345` has one August 2026 post whose guid is `p:verify-1`.

- **One page.** Run `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive post-analytics`. Exit code `0`. `post-analytics/get-post-analytics.mcp-response.json` includes `p:verify-1` and is not an error.
- **Filters on the wire.** `post-analytics/get-post-analytics.sprout-requests.json` is one `POST` to `/v1/999001/analytics/posts`. The body filters include `customer_profile_id.eq(2345)` and `created_time.in(2026-08-01T00:00:00..2026-08-31T23:59:59)`.
- **Proof.** `post-analytics/exit-code.txt` is `0`. `session.jsonrpc.jsonl` contains the `tools/call` for `get_post_analytics`. Authorization is `Bearer <redacted>`.

## Gotchas

- This drive requests a single page. It does not pass `all_pages` or `guid_cursor`. Do not describe pagination as verified from this result.
- `page` belongs in the JSON body. A URL query `?page=` is not this tool's contract.
- Metrics such as `lifetime.reach` are invalid at post level. This recipe asks for `lifetime.impressions` and `lifetime.engagements` only.
- Paid vs organic keys and `is_boosted` are documented on the tool. This drive does not request them, so a passing post-analytics drive does not prove those metric values. Doctor checks that the tool descriptions expose the guidance.
- The mock ignores the metrics list and returns a fixed post. The proof that the server asked for the right window is the captured filter body, not the metric numbers in the response.
- `--live` reads the real account and does not capture the outbound HTTP body.
