import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const indexSrc = readFileSync(join(root, "src", "index.ts"), "utf8");
const readme = readFileSync(join(root, "README.md"), "utf8");

function toolSource(name: string, nextName: string): string {
  const start = indexSrc.indexOf(`"${name}"`);
  const end = indexSrc.indexOf(`"${nextName}"`, start + 1);
  assert.ok(start >= 0, `missing ${name}`);
  assert.ok(end > start, `missing ${nextName} after ${name}`);
  return indexSrc.slice(start, end);
}

const PROFILE_METRIC_KEYS = [
  "impressions_paid",
  "impressions_organic",
  "engagements_paid",
  "engagements_organic",
  "reactions_paid",
  "reactions_organic",
  "comments_paid",
  "comments_organic",
  "shares_paid",
  "shares_organic",
  "post_link_clicks_paid",
  "post_link_clicks_organic",
  "post_content_clicks_other_paid",
  "post_content_clicks_other_organic",
  "video_views_paid",
  "video_views_organic",
  "video_views_30s_complete_paid",
  "video_views_30s_complete_organic",
  "video_views_partial_paid",
  "video_views_partial_organic",
  "saves_paid",
  "saves_organic",
];

const POST_METRIC_KEYS = [
  "lifetime.impressions_paid",
  "lifetime.impressions_organic",
  "lifetime.video_views_paid",
  "lifetime.video_views_organic",
  "lifetime.video_views_30s_complete_paid",
  "lifetime.video_views_30s_complete_organic",
  "lifetime.video_views_partial_paid",
  "lifetime.video_views_partial_organic",
];

function assertIncludes(text: string, needles: string[], label: string) {
  for (const needle of needles) {
    assert.ok(text.includes(needle), `${label} is missing ${needle}`);
  }
}

test("get_profile_analytics documents paid vs organic metrics and ad-account limits", () => {
  const block = toolSource("get_profile_analytics", "get_post_analytics");
  assertIncludes(block, PROFILE_METRIC_KEYS, "get_profile_analytics");
  assert.match(block, /network_type 'facebook'/);
  assert.match(block, /not 'facebook_page'/);
  assert.match(block, /fb_instagram_account/);
  assert.match(block, /Paid Views/);
  assert.match(block, /dark-post/);
  assert.match(block, /ad spend/);
  assert.match(block, /CPC/);
  assert.match(block, /CPM/);
  assert.match(block, /CTR/);
  assert.match(block, /ROAS/);
  const metricsParam = block.slice(block.indexOf("metrics:"));
  assertIncludes(metricsParam, PROFILE_METRIC_KEYS, "get_profile_analytics metrics");
});

test("get_post_analytics documents Facebook paid metrics, is_boosted, and Instagram limits", () => {
  const block = toolSource("get_post_analytics", "get_tag_performance");
  assertIncludes(block, POST_METRIC_KEYS, "get_post_analytics");
  assert.match(block, /is_boosted/);
  assert.match(block, /Instagram posts do not return paid metrics/);
  assert.match(block, /Instagram posts do not return is_boosted/);
  assert.match(block, /ad-account spend/);
  assert.match(block, /ROAS/);
  assert.match(block, /CPC/);
  assert.match(block, /CPM/);
  assert.match(block, /CTR/);
  assert.match(block, /campaign\/dark-ad/);
  const metricsParam = block.slice(block.indexOf("metrics:"));
  assertIncludes(metricsParam, POST_METRIC_KEYS, "get_post_analytics metrics");
  const fieldsParam = block.slice(block.indexOf("fields:"));
  assert.match(fieldsParam, /is_boosted/);
  assert.match(fieldsParam, /Instagram posts do not return is_boosted/);
});

test("README paid vs organic section names the working keys and the Marketing API caveat", () => {
  assert.match(readme, /#### Paid vs organic performance/);
  assertIncludes(readme, PROFILE_METRIC_KEYS, "README profile metrics");
  assertIncludes(readme, POST_METRIC_KEYS, "README post metrics");
  assert.match(readme, /fb_instagram_account/);
  assert.match(readme, /not `facebook_page`/);
  assert.match(readme, /is_boosted/);
  assert.match(readme, /Instagram posts\*\* do not return paid metrics or `is_boosted`/);
  assert.match(readme, /Meta's Marketing API/);
  assert.match(readme, /ad spend, CPC, CPM, CTR, or ROAS/);
});
