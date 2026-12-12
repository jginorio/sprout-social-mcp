import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractCustomerIds,
  parseRetryAfterMs,
  resolveApiBase,
} from "./sprout-http.js";

test("parseRetryAfterMs prefers Retry-After seconds and caps at 30s", () => {
  assert.equal(parseRetryAfterMs("2", 0), 2000);
  assert.equal(parseRetryAfterMs("120", 0), 30_000);
  assert.equal(parseRetryAfterMs(null, 0), 1000);
  assert.equal(parseRetryAfterMs(null, 3), 8000);
});

test("resolveApiBase defaults to the Sprout API and strips trailing slashes", () => {
  assert.equal(resolveApiBase({}), "https://api.sproutsocial.com");
  assert.equal(resolveApiBase({ SPROUT_SOCIAL_API_BASE: " " }), "https://api.sproutsocial.com");
  assert.equal(
    resolveApiBase({ SPROUT_SOCIAL_API_BASE: " http://127.0.0.1:4010/ " }),
    "http://127.0.0.1:4010"
  );
});

test("extractCustomerIds reads metadata/client payloads", () => {
  assert.deepEqual(
    extractCustomerIds({ data: [{ customer_id: 111, name: "Acme" }] }),
    [{ id: "111", name: "Acme" }]
  );
  assert.deepEqual(extractCustomerIds({ data: [] }), []);
  assert.deepEqual(extractCustomerIds({}), []);
});
