# Sprout Social MCP Server

> **Note:** This is an unofficial, community-built MCP server to use while Sprout Social works on releasing their official one.

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server for the [Sprout Social API](https://api.sproutsocial.com/docs/). It lets AI assistants (Claude, Cursor, Devin, etc.) access your Sprout Social data — analytics, publishing, messages, listening, and more — through a standardized interface.

## Quick Start

### Prerequisites

- Node.js 18+
- A Sprout Social API token ([how to create one](https://api.sproutsocial.com/docs/#using-api-tokens))
- Your Sprout Social Customer ID ([how to find it](https://api.sproutsocial.com/docs/#get-client-customer-id))

### Running via npx

No installation required:

```bash
SPROUT_SOCIAL_API_KEY=your-token \
SPROUT_SOCIAL_CUSTOMER_ID=your-customer-id \
npx @jginorio/sprout-social-mcp
```

### Configuration with Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "sprout-social": {
      "command": "npx",
      "args": ["-y", "@jginorio/sprout-social-mcp"],
      "env": {
        "SPROUT_SOCIAL_API_KEY": "your-api-token",
        "SPROUT_SOCIAL_CUSTOMER_ID": "your-customer-id"
      }
    }
  }
}
```

### Configuration with Cursor

Add to your `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "sprout-social": {
      "command": "npx",
      "args": ["-y", "@jginorio/sprout-social-mcp"],
      "env": {
        "SPROUT_SOCIAL_API_KEY": "your-api-token",
        "SPROUT_SOCIAL_CUSTOMER_ID": "your-customer-id"
      }
    }
  }
}
```

### Configuration with VS Code (GitHub Copilot)

Add to your `.vscode/mcp.json`:

```json
{
  "servers": {
    "sprout-social": {
      "command": "npx",
      "args": ["-y", "@jginorio/sprout-social-mcp"],
      "env": {
        "SPROUT_SOCIAL_API_KEY": "your-api-token",
        "SPROUT_SOCIAL_CUSTOMER_ID": "your-customer-id"
      }
    }
  }
}
```

### Configuration with Devin

In Devin's MCP settings, add a new server:

- **Name:** `sprout-social`
- **Command:** `npx -y @jginorio/sprout-social-mcp`
- **Environment Variables:**
  - `SPROUT_SOCIAL_API_KEY` → your API token
  - `SPROUT_SOCIAL_CUSTOMER_ID` → your customer ID

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `SPROUT_SOCIAL_API_KEY` | Yes | Your Sprout Social API token |
| `SPROUT_SOCIAL_CUSTOMER_ID` | If the token sees more than one customer | Your Sprout Social customer ID. Optional when the token has access to exactly one customer — the server reads it from `/metadata/client`. |
| `SPROUT_SOCIAL_GROUP_ID` | For `create_publishing_post` when `group_id` is omitted | Sprout group ID used as the fallback for draft creation. Use `get_groups` to find it. An explicit `group_id` argument wins. |
| `SPROUT_SOCIAL_API_BASE` | No | API origin. Defaults to `https://api.sproutsocial.com`. Set it only to point this server at another host, including the local mock used by `.cursor/skills/verify-sprout`. |

## Available Tools

### Customer Metadata

| Tool | Description |
|---|---|
| `get_client` | Get your Sprout Social customer IDs and names |
| `get_profiles` | List all connected social profiles |
| `get_groups` | List all groups |
| `get_tags` | List tags, with optional filters for active status, group, type, or name |
| `get_users` | List all users |
| `get_topics` | List all listening topics |
| `get_teams` | List all teams |
| `get_case_queues` | List all case queues |

### Analytics

| Tool | Description |
|---|---|
| `get_profile_analytics` | Profile analytics for a date range, including Facebook and Instagram paid vs organic metrics. No ad spend, CPC, CPM, CTR, or ROAS |
| `get_post_analytics` | Post analytics with pagination. Facebook posts support paid/organic impressions and video views plus `is_boosted`. Instagram posts do not return paid metrics |
| `get_tag_performance` | Tag Performance Report-style rollup: automatically pull tagged posts and aggregate lifetime metrics by tag |

#### Paid vs organic performance

`get_profile_analytics` and `get_post_analytics` can split some owned activity into paid and organic. Sprout's Public API still excludes ad-account data: there are no campaign, ad, or dark-post endpoints, and no ad spend, CPC, CPM, CTR, or ROAS. Those require Meta's Marketing API.

Profile metrics use `POST /v1/{customer_id}/analytics/profiles`. Pick keys from the `network_type` returned by `get_profiles`:

- **Facebook pages** (`facebook`, not `facebook_page`): `impressions_paid`, `impressions_organic`, `engagements_paid`, `engagements_organic`, `reactions_paid`, `reactions_organic`, `comments_paid`, `comments_organic`, `shares_paid`, `shares_organic`, `post_link_clicks_paid`, `post_link_clicks_organic`, `post_content_clicks_other_paid`, `post_content_clicks_other_organic`, `video_views_paid`, `video_views_organic`. Premium Analytics adds `video_views_30s_complete_paid`, `video_views_30s_complete_organic`, `video_views_partial_paid`, and `video_views_partial_organic`.
- **Instagram** (`fb_instagram_account`): `impressions_paid` (Paid Views), `impressions_organic`, `engagements_paid`, `engagements_organic`, `reactions_paid`, `reactions_organic`, `comments_paid`, `comments_organic`, `saves_paid`, `saves_organic`, `shares_paid`, `shares_organic`.

Post metrics:

- **Facebook posts** support `lifetime.impressions_paid`, `lifetime.impressions_organic`, `lifetime.video_views_paid`, and `lifetime.video_views_organic`. Premium Analytics adds `lifetime.video_views_30s_complete_paid`, `lifetime.video_views_30s_complete_organic`, `lifetime.video_views_partial_paid`, and `lifetime.video_views_partial_organic`. Pass `is_boosted` in `fields` to see whether an organic post was boosted. It is a field, not a metric.
- **Instagram posts** do not return paid metrics or `is_boosted`. Sprout omits those keys and still returns a successful response. Ad spend, ROAS, CPC, CPM, CTR, and campaign or dark-ad data are not in this API.

### Messages

| Tool | Description |
|---|---|
| `get_messages` | Retrieve inbox messages with filtering and cursor-based pagination |

### Listening

| Tool | Description |
|---|---|
| `get_listening_topic_metrics` | Get metrics for a listening topic |
| `get_listening_topic_messages` | Get messages from a listening topic |

### Publishing

| Tool | Description |
|---|---|
| `create_publishing_post` | Create a draft on the publishing calendar. Sprout only accepts drafts (`is_draft: true`). Requires `customer_profile_ids` and `group_id` (or `SPROUT_SOCIAL_GROUP_ID`). |
| `get_publishing_post` | Retrieve details of a specific publishing post |

### Media

| Tool | Description |
|---|---|
| `upload_media` | Upload media via URL for use in publishing posts |

### Cases

| Tool | Description |
|---|---|
| `get_cases` | Retrieve customer cases/inquiries with filters for priority, time range, etc. |

## Usage Tips

### Post Analytics Pagination

The Sprout Social API paginates post analytics (50 posts per page). `get_post_analytics` can follow that for you:

- `all_pages: true` — fetch pages automatically (default cap `max_pages: 40`) and return one combined `data` array. `paging.truncated` is true if more pages remain.
- `page` — fetch a single page yourself.
- `guid_cursor` — walk past the ~10k page-number cap. Pass the last `guid` (or `paging.next_guid_cursor`) and keep going until a page is empty. Combine with `all_pages` to follow the cursor automatically.

`sort` (e.g. `['lifetime.impressions:desc']`) and `timezone` (ICANN name for the date filter; response times stay UTC) are also supported. Cursor mode always sorts by `guid:asc`. Requests retry on 429/5xx and pause briefly between pages.

```
Ask: "Get all Instagram post analytics for last week"
→ get_post_analytics with all_pages=true

Ask: "Top posts by impressions last month"
→ get_post_analytics with sort=['lifetime.impressions:desc']
```

### Valid Post-Level Metrics

**All platforms (Instagram, Facebook, LinkedIn, TikTok, etc.):**

- `lifetime.impressions` — total views
- `lifetime.engagements` — total engagement (likes, comments, shares, saves)
- `lifetime.reactions` — reactions only
- `lifetime.video_views` — video view count
- `lifetime.saves` — saves/bookmarks
- `lifetime.comments_count` — comment count
- `lifetime.post_shares_count` — share count

**Facebook only:**

- `lifetime.post_link_clicks` — clicks on links in the post
- `lifetime.post_content_clicks` — total clicks on post content
- `lifetime.post_content_clicks_other` — other content clicks
- `lifetime.impressions_paid` / `lifetime.impressions_organic` — paid vs organic impressions
- `lifetime.video_views_paid` / `lifetime.video_views_organic` — paid vs organic video views
- `is_boosted` — field (not a metric) that flags a boosted organic post. Request it in `fields`

Premium paid/organic video view metrics, and the profile-level paid/organic keys, are listed under [Paid vs organic performance](#paid-vs-organic-performance).

> **Platform limitations:**
> - **Reach** (`lifetime.reach`) is NOT available at the post level — only at the profile level via `get_profile_analytics`. This is a Sprout Social API limitation.
> - **Click metrics** are only available for Facebook posts. For Instagram, the API silently ignores them (no error, but no data returned).
> - **Instagram posts** do not return paid metrics or `is_boosted`. Sprout omits those keys. Ad-account spend, ROAS, CPC, CPM, CTR, and campaign or dark-ad data require Meta's Marketing API, not Sprout's Public API.

**Invalid metrics** (will cause errors): `lifetime.comments`, `lifetime.shares`, `lifetime.reach`

### Tag Performance (replaces exporting a tag report)

Sprout has no dedicated tag-analytics endpoint. Tag data lives on posts (`internal.tags.id`) and can be combined with post metrics to reproduce the Tag Performance Report.

`get_tag_performance` does that automatically:

1. Resolves tag names/IDs via `get_tags` metadata
2. Pages through tagged posts in the date range
3. Aggregates lifetime metrics per tag (impressions, engagements, engagement rate, reactions, comments, shares, saves, video views, Facebook link clicks)
4. Returns top posts for each tag, and optionally a per-network breakdown

```
Ask: "How did the campaign and launch tags perform on Instagram last month?"
→ get_profiles (for Instagram customer_profile_id)
→ get_tag_performance with tag_names ["campaign", "launch"]
```

**Behavior notes:**

- A post with multiple tags contributes its **full** lifetime metrics to each tag — the same method Sprout uses in the Tag Performance Report.
- If `tag_ids` / `tag_names` are omitted, every tagged post in the window is rolled up.
- Ambiguous tag names return candidate IDs instead of guessing. Use `get_tags` (`search`, `active_only`, `group_id`) to pick the right ID.
- Stories often inflate post counts and dilute engagement rate. Pass `exclude_post_types: ["INSTAGRAM_STORY"]` when you want feed/reel performance only.
- Responses set `truncated: true` if `max_pages` stopped before all post pages were fetched (50 posts per page).

You can also filter raw posts without aggregating:

```
get_post_analytics(..., tag_ids: ["12345"], tagged_only: true)
```

The filter uses `internal.tags.id.eq(...)` / `internal.tags.id.exists(true)` on the Posts Analytics API. `tag_id.eq(...)` is **not** valid on that endpoint.

### Creating a draft post

`create_publishing_post` calls `POST /v1/{customer_id}/publishing/posts` with one flat JSON object. Sprout's Publishing Posts API creates drafts only, so the tool always sends `is_draft: true` and rejects `false` before any request.

```
{
  "group_id": 55667788,
  "customer_profile_ids": [2345, 5678],
  "is_draft": true,
  "text": "A draft post",
  "delivery": {
    "scheduled_times": ["2026-12-31T18:20:00Z"],
    "type": "SCHEDULED"
  },
  "media": [
    { "media_id": "1234-abcd-7890", "media_type": "PHOTO" }
  ],
  "tag_ids": [123, 456]
}
```

- `group_id` is required. Pass it, or set `SPROUT_SOCIAL_GROUP_ID`. `get_groups` lists IDs. An explicit argument overrides the environment variable.
- `customer_profile_ids` is a required array of profile IDs from `get_profiles`. Every profile must belong to that group.
- `text` is optional per network and is sent only when provided.
- `scheduled_times` is optional. When you pass one or more ISO 8601 UTC timestamps, the body includes `delivery` with `type: "SCHEDULED"`. With no times, `delivery` is omitted.
- `media` is an optional array of `{ media_id, media_type }`. `media_type` is `PHOTO`, `VIDEO`, or `DOCUMENT`. `media_id` comes from `upload_media` and stays a string.
- `tag_ids` is an optional array of tag IDs from `get_tags`.

`group_id`, `customer_profile_ids`, and `tag_ids` are sent as JSON integers. Numeric strings are accepted and converted. `media_id` stays a string.

```
Ask: "Save a draft to the Facebook and Instagram profiles next Friday"
→ get_groups (for group_id)
→ get_profiles (for customer_profile_id values in that group)
→ create_publishing_post with customer_profile_ids, text, scheduled_times, and is_draft true
```

### Finding Profile IDs

Use `get_profiles` first to discover your `customer_profile_id` values, then pass them to analytics or publishing tools. Use `get_groups` before creating a draft so the post has a `group_id`.

## Development

```bash
git clone https://github.com/jginorio/sprout-social-mcp.git
cd sprout-social-mcp
npm install
npm run build
npm test
```

To test locally:

```bash
SPROUT_SOCIAL_API_KEY=your-token \
SPROUT_SOCIAL_CUSTOMER_ID=your-customer-id \
node dist/index.js
```

## License

MIT
