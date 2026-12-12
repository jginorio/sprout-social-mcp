import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CUSTOMER_PROFILE_IDS_REQUIRED_MESSAGE,
  DRAFT_ONLY_MESSAGE,
  GROUP_ID_REQUIRED_MESSAGE,
  createPublishingPostHttpRequest,
  sendCreatePublishingPost,
  type CreatePublishingPostInput,
  type PublishingPostHttpRequest,
} from "./publishing-post.js";

const CUSTOMER_ID = "999001";
const API_KEY = "test-token";
const URL = `https://api.sproutsocial.com/v1/${CUSTOMER_ID}/publishing/posts`;
const HEADERS = {
  Authorization: `Bearer ${API_KEY}`,
  Accept: "application/json",
  "Content-Type": "application/json",
} as const;

function requestFor(
  input: CreatePublishingPostInput,
  extra?: { groupIdEnv?: string; apiBase?: string }
): PublishingPostHttpRequest {
  return createPublishingPostHttpRequest({
    customerId: CUSTOMER_ID,
    apiKey: API_KEY,
    input,
    groupIdEnv: extra?.groupIdEnv,
    apiBase: extra?.apiBase,
  });
}

function assertEnvelope(request: PublishingPostHttpRequest): Record<string, unknown> {
  assert.equal(request.method, "POST");
  assert.equal(request.url, URL);
  assert.deepEqual(request.headers, HEADERS);
  const parsed = JSON.parse(request.body) as Record<string, unknown>;
  assert.equal(request.body, JSON.stringify(parsed));
  assert.equal(Object.hasOwn(parsed, "entries"), false);
  assert.equal(Object.hasOwn(parsed, "customer_profile_id"), false);
  assert.equal(Object.hasOwn(parsed, "tags"), false);
  assert.equal(Object.hasOwn(parsed, "scheduled_time"), false);
  return parsed;
}

test("minimal draft serializes a flat body with integer ids and required is_draft", () => {
  const request = requestFor(
    {
      group_id: "55667788",
      customer_profile_ids: ["2345"],
      is_draft: true,
      text: "Minimal draft",
    },
    { groupIdEnv: "111" }
  );
  const body = assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 55667788,
      customer_profile_ids: [2345],
      is_draft: true,
      text: "Minimal draft",
    })
  );
  assert.deepEqual(body, {
    group_id: 55667788,
    customer_profile_ids: [2345],
    is_draft: true,
    text: "Minimal draft",
  });
});

test("omitted is_draft still sends is_draft true and omits empty optional fields", () => {
  const request = requestFor({
    group_id: 7,
    customer_profile_ids: [9],
    text: "Default draft",
    scheduled_times: [],
    media: [],
    tag_ids: [],
  });
  assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 7,
      customer_profile_ids: [9],
      is_draft: true,
      text: "Default draft",
    })
  );
});

test("scheduled delivery is included only when scheduled_times are provided", () => {
  const request = requestFor({
    group_id: 1,
    customer_profile_ids: [2],
    text: "Later",
    scheduled_times: ["2026-12-31T18:20:00Z", "2027-01-01T15:00:00Z"],
  });
  assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 1,
      customer_profile_ids: [2],
      is_draft: true,
      text: "Later",
      delivery: {
        scheduled_times: ["2026-12-31T18:20:00Z", "2027-01-01T15:00:00Z"],
        type: "SCHEDULED",
      },
    })
  );
});

test("media serializes media_id and explicit media_type", () => {
  const request = requestFor({
    group_id: 1,
    customer_profile_ids: [2],
    media: [
      { media_id: "1234-abcd-7890", media_type: "PHOTO" },
      { media_id: "1234-wxyz-7890", media_type: "VIDEO" },
      { media_id: "1234-efgh-7890", media_type: "DOCUMENT" },
    ],
  });
  assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 1,
      customer_profile_ids: [2],
      is_draft: true,
      media: [
        { media_id: "1234-abcd-7890", media_type: "PHOTO" },
        { media_id: "1234-wxyz-7890", media_type: "VIDEO" },
        { media_id: "1234-efgh-7890", media_type: "DOCUMENT" },
      ],
    })
  );
});

test("tag_ids serializes as integers", () => {
  const request = requestFor({
    group_id: 1,
    customer_profile_ids: ["2"],
    text: "Tagged",
    tag_ids: ["123", 456],
  });
  assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 1,
      customer_profile_ids: [2],
      is_draft: true,
      text: "Tagged",
      tag_ids: [123, 456],
    })
  );
});

test("explicit group_id overrides SPROUT_SOCIAL_GROUP_ID", () => {
  const request = requestFor(
    {
      group_id: "424242",
      customer_profile_ids: [2345, "5678"],
      is_draft: true,
      text: "Explicit group",
    },
    { groupIdEnv: "55667788" }
  );
  const body = assertEnvelope(request);
  assert.equal(body.group_id, 424242);
});

test("group_id falls back to SPROUT_SOCIAL_GROUP_ID when the argument is omitted", () => {
  const request = requestFor(
    {
      customer_profile_ids: ["2345"],
      text: "Env group",
    },
    { groupIdEnv: " 55667788 " }
  );
  assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 55667788,
      customer_profile_ids: [2345],
      is_draft: true,
      text: "Env group",
    })
  );
});

test("full draft combines delivery, media, and tag_ids", () => {
  const request = requestFor(
    {
      group_id: 424242,
      customer_profile_ids: ["2345", "5678"],
      is_draft: true,
      text: "A draft post",
      scheduled_times: ["2026-12-31T18:20:00Z"],
      media: [
        { media_id: "1234-abcd-7890", media_type: "PHOTO" },
        { media_id: "1234-wxyz-7890", media_type: "VIDEO" },
      ],
      tag_ids: [123, "456"],
    },
    { groupIdEnv: "55667788" }
  );
  assertEnvelope(request);
  assert.equal(
    request.body,
    JSON.stringify({
      group_id: 424242,
      customer_profile_ids: [2345, 5678],
      is_draft: true,
      text: "A draft post",
      delivery: {
        scheduled_times: ["2026-12-31T18:20:00Z"],
        type: "SCHEDULED",
      },
      media: [
        { media_id: "1234-abcd-7890", media_type: "PHOTO" },
        { media_id: "1234-wxyz-7890", media_type: "VIDEO" },
      ],
      tag_ids: [123, 456],
    })
  );
});

test("api base override is used in the request URL", () => {
  const request = requestFor(
    { group_id: 5, customer_profile_ids: [1], text: "Local" },
    { apiBase: "http://127.0.0.1:4010/" }
  );
  assert.equal(request.method, "POST");
  assert.equal(request.url, "http://127.0.0.1:4010/v1/999001/publishing/posts");
  assert.deepEqual(request.headers, HEADERS);
});

test("missing group_id throws before a request exists", () => {
  assert.throws(
    () => requestFor({ customer_profile_ids: [1], text: "No group", is_draft: true }, {}),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, GROUP_ID_REQUIRED_MESSAGE);
      assert.match(error.message, /SPROUT_SOCIAL_GROUP_ID/);
      return true;
    }
  );
});

test("is_draft false is rejected", () => {
  assert.throws(
    () =>
      requestFor({
        group_id: 1,
        customer_profile_ids: [2],
        is_draft: false,
        text: "Not a draft",
      }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, DRAFT_ONLY_MESSAGE);
      return true;
    }
  );
});

test("customer_profile_ids is required", () => {
  assert.throws(
    () => requestFor({ group_id: 1, customer_profile_ids: [] }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, CUSTOMER_PROFILE_IDS_REQUIRED_MESSAGE);
      return true;
    }
  );
});

test("sendCreatePublishingPost posts the exact body, headers, and URL", async () => {
  const original = globalThis.fetch;
  let captured: { url: string; init: RequestInit } | undefined;
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    captured = { url: String(url), init: init ?? {} };
    return new Response(JSON.stringify({ data: [{ ok: true }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await sendCreatePublishingPost({
      customerId: CUSTOMER_ID,
      apiKey: API_KEY,
      groupIdEnv: "111",
      input: {
        group_id: 424242,
        customer_profile_ids: ["2345", "5678"],
        is_draft: true,
        text: "A draft post",
        scheduled_times: ["2026-12-31T18:20:00Z"],
        media: [{ media_id: "1234-abcd-7890", media_type: "PHOTO" }],
        tag_ids: ["123"],
      },
    });
    assert.deepEqual(result, { data: [{ ok: true }] });
  } finally {
    globalThis.fetch = original;
  }

  assert.ok(captured);
  assert.equal(captured.url, URL);
  assert.equal(captured.init.method, "POST");
  assert.deepEqual(captured.init.headers, HEADERS);
  assert.equal(
    captured.init.body,
    JSON.stringify({
      group_id: 424242,
      customer_profile_ids: [2345, 5678],
      is_draft: true,
      text: "A draft post",
      delivery: {
        scheduled_times: ["2026-12-31T18:20:00Z"],
        type: "SCHEDULED",
      },
      media: [{ media_id: "1234-abcd-7890", media_type: "PHOTO" }],
      tag_ids: [123],
    })
  );
});

test("sendCreatePublishingPost does not call fetch when group_id is missing", async () => {
  const original = globalThis.fetch;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    throw new Error("fetch should not be called");
  }) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        sendCreatePublishingPost({
          customerId: CUSTOMER_ID,
          apiKey: API_KEY,
          input: { customer_profile_ids: [1], text: "No group" },
        }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, GROUP_ID_REQUIRED_MESSAGE);
        return true;
      }
    );
  } finally {
    globalThis.fetch = original;
  }

  assert.equal(called, false);
});
