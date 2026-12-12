# Customer metadata

Customer metadata lists the Sprout customer on the token, the connected social profiles, the groups those profiles belong to, and the tags that can be applied to posts. These reads are how a caller discovers the ids used by analytics and draft creation.

## Sub-features

- `metadata-client` returns the customer id and name from the token.
- `metadata-profiles` returns connected profiles, including `customer_profile_id` and group membership.
- `metadata-groups` returns `group_id` values for draft creation.
- `metadata-tags` returns tags and can narrow them by active status and name.

## How to get to it (user POV)

- Call `get_client` to see which customer the token can access.
- Call `get_profiles` to list `customer_profile_id` values.
- Call `get_groups` to list `group_id` values.
- Call `get_tags` to list `tag_id` values. Optional arguments are `active_only`, `group_id`, `type` (`LABEL` or `CAMPAIGN`), and `search`.

## Driving it with verify-sprout

Preconditions:

- `npm run build` has produced `dist/index.js`.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch` exited 0.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor` exited 0.
- Mock mode is in use. Customer `999001` is "Verify Customer". Group `55667788` is "Verify Group". Profile `2345` is "Verify Profile". Tag `321` is "Social Support".

- **Client.** Run `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive customer-metadata`. Exit code `0`. `customer-metadata/get-client.mcp-response.json` includes `Verify Customer`. `get-client.sprout-requests.json` is one `GET` whose URL path is `/v1/metadata/client`.
- **Profiles.** The same command's `customer-metadata/get-profiles.mcp-response.json` includes `Verify Profile`. `get-profiles.sprout-requests.json` is one `GET` to `/v1/999001/metadata/customer`.
- **Groups.** The same command's `customer-metadata/get-groups.mcp-response.json` includes `Verify Group`. `get-groups.sprout-requests.json` is one `GET` to `/v1/999001/metadata/customer/groups`.
- **Tags.** The same command calls `get_tags` with `active_only` true and `search` `support`. `get-tags.mcp-response.json` includes `Social Support`. `get-tags.sprout-requests.json` is one `GET` to `/v1/999001/metadata/customer/tags`.
- **Proof.** `customer-metadata/exit-code.txt` is `0`. Each Sprout request has `authorizationPresent` true and `Authorization` stored as `Bearer <redacted>`. `session.jsonrpc.jsonl` contains all four `tools/call` frames.

## Gotchas

- `get_client` does not put the customer id in the path. A URL that contains `/v1/999001/metadata/client` is the wrong route.
- `get_profiles` is `GET /v1/{customer_id}/metadata/customer`, not a `/profiles` path.
- `get_tags` filters `active_only`, `group_id`, `type`, and `search` after the full tag list is fetched. The Sprout request itself has no query string. Assert the filtered MCP text, not a query on the URL.
- Profile and group ids in metadata JSON are numbers. Publishing sends those same integers.
- `--live` uses the real token and does not record the HTTP body Sprout received. Do not treat a live MCP response as proof of the request body.
- An empty tag search is not a failed server. This recipe's search is `support`, which matches "Social Support" in the mock.
