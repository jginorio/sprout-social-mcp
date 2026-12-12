---
name: verify-sprout
description: "Drive the Sprout Social MCP server (@jginorio/sprout-social-mcp) over its stdio MCP surface. Use to prove the compiled server against a local mock Sprout HTTP API, including create_publishing_post and read tools (metadata, profiles, groups, tags, post analytics, tag performance), or for a read-only live check."
---

# Verify Sprout Social MCP

This skill drives the compiled `@jginorio/sprout-social-mcp` server the way an MCP client does: newline-delimited JSON-RPC on stdin/stdout. The default target is an isolated mock of the Sprout HTTP API bound to `127.0.0.1` on a random port. The server under test is `node dist/index.js`, pointed at that mock with `SPROUT_SOCIAL_API_BASE`. Two runs can proceed at once when they use different `--run-id` values. Do not attach to an MCP server this run did not start.

The helper is `.cursor/skills/verify-sprout/drive.mjs`. Run every command from the repository root. Evidence is stored outside the worktree at `/tmp/sprout-social-mcp-verify/<run-id>/` and is not deleted by cleanup.

## Launch

Install dependencies when `node_modules` is missing, then compile:

```bash
npm ci
npm run build
```

`npm run build` runs `tsc` and writes `dist/index.js`. Record the build and choose a run id:

```bash
export RUN_ID="verify-$(date +%Y%m%d%H%M%S)"
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch
```

Launch exits 0 when `dist/index.js` exists. It writes `/tmp/sprout-social-mcp-verify/$RUN_ID/launch/launch.json` with `packageVersion` (from `package.json`) and `distSha256`. It does not leave a server running. There is no shared database and no migration. The mock fixtures (customer `999001`, group `55667788` "Verify Group", profiles `2345` and `5678`, tag `321` "Social Support") are built into `drive.mjs`.

Doctor and drive each start their own mock and their own `node dist/index.js`. The server is ready when stderr contains:

```text
Sprout Social MCP server running on stdio
```

That line is written only after the stdio transport is listening. The harness waits for it before `initialize`. Each command stops the processes it started when it exits. `cleanup` is the backstop for a command that died first.

## Doctor

Doctor answers whether this build is worth driving. It is read-only.

```bash
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor
```

A healthy doctor exits 0 and writes `/tmp/sprout-social-mcp-verify/$RUN_ID/doctor/`. It checks all of the following:

- stderr contained `Sprout Social MCP server running on stdio`
- MCP `initialize` returned `serverInfo.name` `Sprout Social MCP` and `serverInfo.version` equal to `package.json`
- when `launch/launch.json` exists, `distSha256` still matches `dist/index.js`
- MCP `tools/list` contains exactly the 18 tools registered in `src/index.ts`, including `create_publishing_post`
- `get_profile_analytics` and `get_post_analytics` descriptions (and their `metrics` / `fields` schemas) document Facebook (`network_type` `facebook`) and Instagram (`fb_instagram_account`) paid vs organic metrics, Facebook `is_boosted`, the Instagram omission of paid post metrics and `is_boosted`, and the ad-account exclusion (no spend, CPC, CPM, CTR, or ROAS)
- the `create_publishing_post` input schema has `group_id`, `customer_profile_ids`, `is_draft`, `text`, `scheduled_times`, `media` (`media_id` plus `media_type` `PHOTO`, `VIDEO`, `DOCUMENT`), and `tag_ids`, and does not advertise `profile_ids`, `scheduled_time`, `media_ids`, or `tags`
- a read-only `get_groups` call hit `GET /v1/999001/metadata/customer/groups` on the mock and the MCP response includes `Verify Group`
- `doctor.json` records the mock `apiBase`, server pid, package version, and dist sha256

Live read-only doctor, using the environment's Sprout token (the token is not printed or written):

```bash
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor --live
```

`--live` requires `SPROUT_SOCIAL_API_KEY` and `SPROUT_SOCIAL_CUSTOMER_ID`. It does not capture the HTTP body Sprout received. Prefer the mock unless you specifically need the live account.

## Drive

Drive sends real `tools/call` JSON-RPC to the compiled server. Mock mode sets `SPROUT_SOCIAL_API_KEY` to the non-secret `verify-not-a-real-token`, `SPROUT_SOCIAL_CUSTOMER_ID` to `999001`, and `SPROUT_SOCIAL_API_BASE` to the mock. It does not forward a real token.

```bash
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive create-publishing-post
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive customer-metadata
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive tag-performance
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive post-analytics
```

`create-publishing-post` in one process with `SPROUT_SOCIAL_GROUP_ID=55667788` calls:

- minimal draft (`customer_profile_ids`, `is_draft: true`, `text`) and expects the Sprout body `group_id` 55667788 from the environment, integer profile ids, `is_draft: true`, and no `delivery`, `media`, or `tag_ids`
- full draft (`group_id` 424242, two profiles, text, `scheduled_times`, photo and video `media`, `tag_ids`) and expects `delivery.type` `SCHEDULED` plus those fields, with explicit `group_id` winning over the environment
- `is_draft: false`, which must return an MCP tool error containing `is_draft must be true` and must not POST to Sprout

It then starts a second server without `SPROUT_SOCIAL_GROUP_ID`, calls `create_publishing_post` without `group_id`, and expects an MCP tool error containing `group_id is required` and `SPROUT_SOCIAL_GROUP_ID`, with no Sprout request.

Read drives:

- `customer-metadata` calls `get_client`, `get_profiles`, `get_groups`, and `get_tags` (`active_only: true`, `search: "support"`)
- `tag-performance` calls `get_tag_performance` for profile `2345` and tag `321` over August 2026
- `post-analytics` calls `get_post_analytics` for profile `2345` over that same window

Exit code 0 means the assertions in `drive.mjs` passed. The feature files under `features/` are the map of user-facing behavior and the exact commands.

Live read drives use `--live` and the same feature names except publishing:

```bash
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive customer-metadata --live
```

`drive create-publishing-post --live` exits 1 unless `VERIFY_ALLOW_LIVE_WRITE=1`. That variable means the user has explicitly confirmed a real Sprout draft may be created. Do not set it on your own. Mock mode never needs it.

## Evidence

Each command writes under `/tmp/sprout-social-mcp-verify/$RUN_ID/<command-or-feature>/`. That directory is outside the git worktree, so it survives cleanup and is not committed.

Captured for a proof:

- `*.ready.json` — ready line, mock or live API base, customer id, server pid
- `*.jsonrpc.jsonl` — every JSON-RPC frame, client and server, including `initialize`, `notifications/initialized`, `tools/list`, and `tools/call`
- `*.mcp-request.json` and `*.mcp-response.json` — the tool call and the MCP response
- `*.sprout-requests.json` — method, full URL, redacted headers, and parsed JSON body received by the mock
- `*.stderr.log` — server stderr
- `exit-code.txt` — `0` or `1`
- `error.txt` — stack trace when the command failed
- `doctor/doctor.json`, `doctor/initialize.json`, `doctor/tools-list.json`, `launch/launch.json`

`Authorization` is stored as `Bearer <redacted>` with `authorizationPresent: true`. The harness never writes the token. Mock mode uses a fake token. Live mode still redacts, and it does not record Sprout's HTTP request because that request does not pass through the mock.

A passing `create-publishing-post` proof includes `minimal.sprout-requests.json` whose body is the flat draft, `full.sprout-requests.json` whose body includes `delivery`, `media`, and `tag_ids`, and `missing-group.mcp-response.json` whose tool result is an error. The MCP response text for a successful mock create contains `publishing_post_id` `4567890`.

## Cleanup

```bash
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" cleanup
```

Cleanup reads `/tmp/sprout-social-mcp-verify/$RUN_ID/pids.json` and signals only those PIDs. It never kills by process name. Doctor and drive already stop their own mock and MCP child in a `finally` block; cleanup is the backstop when a process is still alive. It then checks that every file present before the signal step is still present. It writes `cleanup/exit-code.txt` and does not delete evidence, `dist/`, or source files.

Confirm the proof is still there after cleanup:

```bash
find "/tmp/sprout-social-mcp-verify/$RUN_ID" -type f | sort
```

`doctor/exit-code.txt`, `create-publishing-post/minimal.sprout-requests.json`, and the read-feature response files must still be listed.

## Helpers

The only helper is the executable script `.cursor/skills/verify-sprout/drive.mjs` (`#!/usr/bin/env node`). Invoke it with `node` so the path is explicit:

```bash
node .cursor/skills/verify-sprout/drive.mjs --help
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" launch
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" doctor
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive create-publishing-post
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive customer-metadata
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive tag-performance
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" drive post-analytics
node .cursor/skills/verify-sprout/drive.mjs --run-id "$RUN_ID" cleanup
```

`--run-id` is one path segment. The evidence root can be moved with `VERIFY_EVIDENCE_ROOT` (default `/tmp/sprout-social-mcp-verify`). Unknown flags exit 2.

## Maintenance

When tools or the publishing payload change, update this skill and the feature map together, then re-run launch, doctor, the affected drive, and cleanup. Use `/maintain-verification-skill` to keep the map aligned with the server.
