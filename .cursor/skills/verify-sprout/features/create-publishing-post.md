# Create a publishing post

Create a publishing post saves a Sprout Social draft on the publishing calendar for one or more profiles in a group. The caller can attach text, future send times, uploaded media, and tags. Sprout only creates drafts, so the post is not published by this call.

## Sub-features

- `draft-minimal` creates a draft from profile IDs and text, taking `group_id` from `SPROUT_SOCIAL_GROUP_ID` when the argument is omitted.
- `draft-full` sends an explicit `group_id`, scheduled delivery, media with `media_type`, and `tag_ids` in one flat body.
- `draft-reject-false` refuses `is_draft: false` and does not call Sprout.
- `draft-missing-group` refuses a call that has neither `group_id` nor `SPROUT_SOCIAL_GROUP_ID` and does not call Sprout.

## How to get to it (user POV)

- Call `get_groups` and read `group_id`.
- Call `get_profiles` and read `customer_profile_id` values that belong to that group.
- Optionally call `get_tags` for `tag_id` values and `upload_media` for a `media_id`.
- Call `create_publishing_post` with `customer_profile_ids`, `is_draft: true`, text, and either `group_id` or a server that has `SPROUT_SOCIAL_GROUP_ID`.
- Add `scheduled_times`, `media` (`media_id` and `media_type`), or `tag_ids` only when those parts of the draft should be sent.

## Driving it with verify-sprout

Preconditions:

- `npm run build` has produced `dist/index.js`.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch` exited 0.
- `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor` exited 0.
- Mock mode is in use. The mock customer is `999001`, the fallback group is `55667788`, and profiles `2345` and `5678` exist.

- **Minimal draft.** Run `node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive create-publishing-post`. Exit code `0`. `create-publishing-post/minimal.sprout-requests.json` is one `POST` to `/v1/999001/publishing/posts` whose JSON body is `{"group_id":55667788,"customer_profile_ids":[2345],"is_draft":true,"text":"Minimal draft"}`. `minimal.mcp-response.json` is not an error and its text includes `4567890`.
- **Scheduled media and tags.** The same command's `create-publishing-post/full.sprout-requests.json` body has `group_id` `424242`, both profile ids, `is_draft` true, text `A draft post`, `delivery` with `scheduled_times` `["2027-01-15T18:00:00Z"]` and `type` `SCHEDULED`, photo and video `media`, and `tag_ids` `[123,456]`. The body has no `entries` array.
- **Reject a non-draft.** The same command's `create-publishing-post/reject-draft-false.mcp-response.json` has `isError` true and text containing `is_draft must be true`. `reject-draft-false.sprout-requests.json` is `[]`.
- **Missing group.** The same command's `create-publishing-post/missing-group.mcp-response.json` has `isError` true and text containing `group_id is required` and `SPROUT_SOCIAL_GROUP_ID`. `missing-group.sprout-requests.json` is `[]`.
- **Proof.** `create-publishing-post/exit-code.txt` is `0`. `with-group.jsonrpc.jsonl` contains the `tools/call` frames. Authorization on the Sprout requests is `Bearer <redacted>`.

## Gotchas

- Sprout creates drafts only. `is_draft: false` is a failed call, not a scheduled publish.
- `group_id` is required on the wire. The tool argument may be omitted only when `SPROUT_SOCIAL_GROUP_ID` is set. An explicit `group_id` overrides that variable. The minimal proof depends on the harness setting `55667788`; a live shell without the variable fails the minimal call.
- `customer_profile_ids`, `group_id`, and `tag_ids` are JSON integers. `media_id` stays a string. `media_type` is `PHOTO`, `VIDEO`, or `DOCUMENT`.
- `delivery` is present only when `scheduled_times` is non-empty, and `type` is `SCHEDULED`.
- A live `create_publishing_post` creates a real Sprout draft. `drive create-publishing-post --live` exits 1 unless the user has confirmed that and `VERIFY_ALLOW_LIVE_WRITE=1` is set. Do not set it to make the check pass.
- The mock returns `publishing_post_id` `4567890` for every successful create. That id proves the MCP response path. The Sprout request body is the proof of the payload.
- Cleanup must leave `/tmp/sprout-social-mcp-verify/$RUN_ID/create-publishing-post/` in place.
