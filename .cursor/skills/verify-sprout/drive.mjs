#!/usr/bin/env node
/**
 * Drive the compiled Sprout Social MCP server over stdio against a local mock
 * Sprout HTTP API. Evidence is written under /tmp/sprout-social-mcp-verify/<run-id>/.
 * Cleanup kills PIDs this run recorded and does not delete that directory.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const READY_LINE = "Sprout Social MCP server running on stdio";
const CUSTOMER_ID = "999001";
const DEFAULT_GROUP_ID = "55667788";
const EVIDENCE_ROOT = process.env.VERIFY_EVIDENCE_ROOT || "/tmp/sprout-social-mcp-verify";
const PROTOCOL_VERSION = "2025-11-25";
const SKILL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SKILL_DIR, "../../..");
const DIST_INDEX = path.join(REPO_ROOT, "dist/index.js");

const EXPECTED_TOOLS = [
  "get_client",
  "get_profiles",
  "get_groups",
  "get_tags",
  "get_users",
  "get_topics",
  "get_teams",
  "get_case_queues",
  "get_profile_analytics",
  "get_post_analytics",
  "get_tag_performance",
  "get_messages",
  "get_listening_topic_metrics",
  "get_listening_topic_messages",
  "create_publishing_post",
  "get_publishing_post",
  "upload_media",
  "get_cases",
];

const CLIENT_FIXTURE = {
  data: [{ customer_id: 999001, name: "Verify Customer" }],
};

const PROFILES_FIXTURE = {
  data: [
    {
      customer_profile_id: 2345,
      network_type: "facebook",
      name: "Verify Profile",
      native_name: "verify",
      native_id: "111",
      groups: [55667788],
    },
    {
      customer_profile_id: 5678,
      network_type: "instagram",
      name: "Verify Instagram",
      native_name: "verifyig",
      native_id: "222",
      groups: [55667788],
    },
  ],
};

const GROUPS_FIXTURE = {
  data: [{ group_id: 55667788, name: "Verify Group" }],
};

const TAGS_FIXTURE = {
  data: [
    {
      tag_id: 321,
      any_group: false,
      active: true,
      text: "Social Support",
      type: "LABEL",
      groups: [55667788],
    },
  ],
};

const ANALYTICS_FIXTURE = {
  data: [
    {
      created_time: "2026-08-02T12:00:00Z",
      perma_link: "https://example.test/post/1",
      text: "tagged verify post",
      post_type: "FACEBOOK_POST",
      network: "FACEBOOK",
      customer_profile_id: "2345",
      guid: "p:verify-1",
      metrics: {
        "lifetime.impressions": 100,
        "lifetime.engagements": 10,
        "lifetime.reactions": 4,
        "lifetime.video_views": 0,
        "lifetime.saves": 1,
        "lifetime.comments_count": 2,
        "lifetime.post_shares_count": 3,
        "lifetime.post_link_clicks": 5,
      },
      internal: { tags: [{ id: 321 }] },
    },
  ],
  paging: { current_page: 1, total_pages: 1 },
};

const PUBLISHING_FIXTURE = {
  data: [
    {
      post_category: "POST",
      post_type: "FACEBOOK_POST",
      customer_profile_id: "2345",
      internal: {
        publishing: {
          publishing_post_id: 4567890,
          group_id: 55667788,
          is_draft: true,
          text: "draft",
        },
      },
    },
  ],
};

const ROUTES = {
  "GET /v1/metadata/client": CLIENT_FIXTURE,
  [`GET /v1/${CUSTOMER_ID}/metadata/customer`]: PROFILES_FIXTURE,
  [`GET /v1/${CUSTOMER_ID}/metadata/customer/groups`]: GROUPS_FIXTURE,
  [`GET /v1/${CUSTOMER_ID}/metadata/customer/tags`]: TAGS_FIXTURE,
  [`POST /v1/${CUSTOMER_ID}/analytics/posts`]: ANALYTICS_FIXTURE,
  [`POST /v1/${CUSTOMER_ID}/publishing/posts`]: PUBLISHING_FIXTURE,
};

const USAGE = `Usage:
  node .cursor/skills/verify-sprout/drive.mjs --run-id <run-id> launch
  node .cursor/skills/verify-sprout/drive.mjs --run-id <run-id> doctor [--live]
  node .cursor/skills/verify-sprout/drive.mjs --run-id <run-id> drive <feature> [--live]
  node .cursor/skills/verify-sprout/drive.mjs --run-id <run-id> cleanup

Features:
  create-publishing-post
  customer-metadata
  tag-performance
  post-analytics

Evidence directory: ${EVIDENCE_ROOT}/<run-id>/
Mock mode is the default. --live talks to Sprout with the environment's
SPROUT_SOCIAL_API_KEY and SPROUT_SOCIAL_CUSTOMER_ID.
create-publishing-post --live also requires VERIFY_ALLOW_LIVE_WRITE=1.
`;

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function readPackageVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  return pkg.version;
}

function distSha256() {
  if (!fs.existsSync(DIST_INDEX)) {
    throw new Error("dist/index.js is missing. Run npm run build from the repository root.");
  }
  return crypto.createHash("sha256").update(fs.readFileSync(DIST_INDEX)).digest("hex");
}

function assertEqual(actual, expected, label) {
  const actualJson = JSON.stringify(actual);
  const expectedJson = JSON.stringify(expected);
  if (actualJson !== expectedJson) {
    throw new Error(`${label}\n actual: ${actualJson}\n expected: ${expectedJson}`);
  }
}

function assertMatch(value, pattern, label) {
  if (!pattern.test(value)) {
    throw new Error(`${label}\n value: ${value}`);
  }
}

function pidsPath(runDir) {
  return path.join(runDir, "pids.json");
}

function readPids(runDir) {
  const file = pidsPath(runDir);
  if (!fs.existsSync(file)) return { pids: [] };
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writePids(runDir, state) {
  writeJson(pidsPath(runDir), state);
}

function recordPid(runDir, entry) {
  const state = readPids(runDir);
  state.pids.push(entry);
  writePids(runDir, state);
}

function markStopped(runDir, pid) {
  const state = readPids(runDir);
  for (const entry of state.pids) {
    if (entry.pid === pid) entry.stopped = true;
  }
  writePids(runDir, state);
}

function isAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function walkFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(full));
    else files.push(full);
  }
  return files;
}

function startMock() {
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body = null;
      if (raw.length > 0) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
      }
      const headers = { ...req.headers };
      const authorizationPresent = Boolean(headers.authorization);
      if (headers.authorization) headers.authorization = "Bearer <redacted>";
      const pathOnly = (req.url || "/").split("?")[0];
      requests.push({
        method: req.method,
        url: `http://${req.headers.host}${req.url}`,
        headers,
        authorizationPresent,
        body,
      });
      const payload = ROUTES[`${req.method} ${pathOnly}`];
      if (!payload) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "no mock route", method: req.method, url: pathOnly }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    });
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        drain() {
          return requests.splice(0, requests.length);
        },
        close() {
          return new Promise((closeResolve, closeReject) => {
            server.close((error) => (error ? closeReject(error) : closeResolve()));
          });
        },
      });
    });
  });
}

class StdioRpc {
  constructor(child, frameLogPath) {
    this.child = child;
    this.frameLogPath = frameLogPath;
    this.buffer = "";
    this.nextId = 1;
    this.waiters = new Map();
    this.stderr = "";
    this.ready = false;
    this.readyPromise = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.readyTimer = setTimeout(() => {
      if (!this.ready) {
        this.rejectReady(new Error(`Timed out waiting for "${READY_LINE}".\n${this.stderr}`));
      }
    }, 15000);
    child.stdout.on("data", (chunk) => this.onStdout(chunk));
    child.stderr.on("data", (chunk) => this.onStderr(chunk));
    child.on("exit", (code, signal) => {
      if (!this.ready) {
        this.rejectReady(
          new Error(`MCP server exited before ready (${code ?? signal}).\n${this.stderr}`)
        );
      }
      for (const [id, waiter] of this.waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`MCP server exited while waiting for id ${id}`));
      }
      this.waiters.clear();
    });
  }

  onStderr(chunk) {
    this.stderr += chunk.toString("utf8");
    if (!this.ready && this.stderr.includes(READY_LINE)) {
      this.ready = true;
      clearTimeout(this.readyTimer);
      this.resolveReady();
    }
  }

  onStdout(chunk) {
    this.buffer += chunk.toString("utf8");
    let newline = this.buffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, "");
      this.buffer = this.buffer.slice(newline + 1);
      newline = this.buffer.indexOf("\n");
      if (!line.trim()) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch (error) {
        throw new Error(`Invalid JSON-RPC line: ${line}\n${error}`);
      }
      this.logFrame("server", message);
      if (message.id !== undefined && this.waiters.has(message.id)) {
        const waiter = this.waiters.get(message.id);
        this.waiters.delete(message.id);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      }
    }
  }

  logFrame(direction, message) {
    fs.appendFileSync(this.frameLogPath, `${JSON.stringify({ direction, message })}\n`);
  }

  request(method, params) {
    const id = this.nextId++;
    const message = { jsonrpc: "2.0", id, method, params };
    this.logFrame("client", message);
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(id);
        reject(new Error(`Timed out waiting for ${method} id ${id}`));
      }, 20000);
      this.waiters.set(id, { resolve, reject, timer });
    });
  }

  notify(method, params) {
    const message = { jsonrpc: "2.0", method, params };
    this.logFrame("client", message);
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }
}

function stopChild(child) {
  if (!child || !child.pid || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // The process already exited.
      }
      resolve();
    }, 1000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function mockChildEnv(baseUrl, groupIdEnv) {
  const env = { ...process.env };
  env.SPROUT_SOCIAL_API_KEY = "verify-not-a-real-token";
  env.SPROUT_SOCIAL_CUSTOMER_ID = CUSTOMER_ID;
  env.SPROUT_SOCIAL_API_BASE = baseUrl;
  if (groupIdEnv === null) delete env.SPROUT_SOCIAL_GROUP_ID;
  else env.SPROUT_SOCIAL_GROUP_ID = groupIdEnv ?? DEFAULT_GROUP_ID;
  return env;
}

function liveChildEnv() {
  if (!process.env.SPROUT_SOCIAL_API_KEY) {
    throw new Error("SPROUT_SOCIAL_API_KEY is required for --live. The value is not printed.");
  }
  if (!process.env.SPROUT_SOCIAL_CUSTOMER_ID) {
    throw new Error("SPROUT_SOCIAL_CUSTOMER_ID is required for --live.");
  }
  return { ...process.env };
}

async function withSession({ runDir, evidenceDir, label, live, groupIdEnv }, fn) {
  fs.mkdirSync(evidenceDir, { recursive: true });
  const mock = live ? null : await startMock();
  const frameLog = path.join(evidenceDir, `${label}.jsonrpc.jsonl`);
  const childEnv = live ? liveChildEnv() : mockChildEnv(mock.baseUrl, groupIdEnv);
  const child = spawn(process.execPath, [DIST_INDEX], {
    cwd: REPO_ROOT,
    env: childEnv,
    stdio: ["pipe", "pipe", "pipe"],
  });
  recordPid(runDir, { pid: child.pid, role: "mcp", label, stopped: false });
  const rpc = new StdioRpc(child, frameLog);
  try {
    await rpc.readyPromise;
    const apiBase = live
      ? (process.env.SPROUT_SOCIAL_API_BASE || "https://api.sproutsocial.com").replace(/\/+$/, "")
      : mock.baseUrl;
    writeJson(path.join(evidenceDir, `${label}.ready.json`), {
      readyLine: READY_LINE,
      apiBase,
      customerId: live ? process.env.SPROUT_SOCIAL_CUSTOMER_ID : CUSTOMER_ID,
      pid: child.pid,
      live: Boolean(live),
    });
    const initialize = await rpc.request("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "verify-sprout", version: "1.0.0" },
    });
    rpc.notify("notifications/initialized", {});
    return await fn({ rpc, mock, initialize, apiBase, pid: child.pid });
  } finally {
    await stopChild(child);
    markStopped(runDir, child.pid);
    fs.writeFileSync(path.join(evidenceDir, `${label}.stderr.log`), rpc.stderr);
    if (mock) await mock.close();
  }
}

function toolOutcome(message) {
  if (message.error) {
    return {
      isError: true,
      text: message.error.message || JSON.stringify(message.error),
      message,
    };
  }
  const content = message.result?.content || [];
  const text = content.map((block) => block.text || "").join("\n");
  return { isError: Boolean(message.result?.isError), text, message };
}

async function callTool(rpc, mock, evidenceDir, stem, name, args) {
  const response = await rpc.request("tools/call", { name, arguments: args });
  const sproutRequests = mock ? mock.drain() : [];
  writeJson(path.join(evidenceDir, `${stem}.mcp-request.json`), {
    jsonrpc: "2.0",
    id: response.id,
    method: "tools/call",
    params: { name, arguments: args },
  });
  writeJson(path.join(evidenceDir, `${stem}.mcp-response.json`), response);
  writeJson(path.join(evidenceDir, `${stem}.sprout-requests.json`), sproutRequests);
  return { response, sproutRequests, ...toolOutcome(response) };
}

function assertSproutJson(request, method, urlSuffix) {
  if (!request) throw new Error(`Missing Sprout request for ${method} ${urlSuffix}`);
  if (request.method !== method) {
    throw new Error(`Expected ${method} but the mock received ${request.method} ${request.url}`);
  }
  if (!request.url.includes(urlSuffix)) {
    throw new Error(`Expected URL containing ${urlSuffix} but received ${request.url}`);
  }
  if (!request.authorizationPresent) {
    throw new Error(`Sprout request ${request.url} was missing Authorization`);
  }
  if (request.headers.authorization !== "Bearer <redacted>") {
    throw new Error("Authorization was stored without redaction");
  }
  if (request.headers.accept !== "application/json") {
    throw new Error(`Accept header was ${request.headers.accept}`);
  }
}

function enumValues(schema) {
  if (!schema) return [];
  if (Array.isArray(schema.enum)) return schema.enum;
  if (Array.isArray(schema.anyOf)) return schema.anyOf.flatMap((entry) => enumValues(entry));
  return [];
}

function assertPublishingToolSchema(tool) {
  const props = tool.inputSchema?.properties || {};
  for (const key of [
    "group_id",
    "customer_profile_ids",
    "is_draft",
    "text",
    "scheduled_times",
    "media",
    "tag_ids",
  ]) {
    if (!props[key]) throw new Error(`create_publishing_post input schema is missing ${key}`);
  }
  for (const legacy of ["profile_ids", "scheduled_time", "media_ids", "tags", "customer_profile_id"]) {
    if (props[legacy]) {
      throw new Error(`create_publishing_post input schema still advertises ${legacy}`);
    }
  }
  const required = tool.inputSchema.required || [];
  if (!required.includes("customer_profile_ids")) {
    throw new Error("customer_profile_ids must be required");
  }
  if (required.includes("group_id")) {
    throw new Error("group_id stays optional so SPROUT_SOCIAL_GROUP_ID can fill it in");
  }
  const description = tool.description || "";
  if (!description.includes("SPROUT_SOCIAL_GROUP_ID")) {
    throw new Error("create_publishing_post description does not mention SPROUT_SOCIAL_GROUP_ID");
  }
  if (!/draft/i.test(description)) {
    throw new Error("create_publishing_post description does not say Sprout creates drafts");
  }
  const mediaType = props.media?.items?.properties?.media_type;
  const values = enumValues(mediaType);
  for (const value of ["PHOTO", "VIDEO", "DOCUMENT"]) {
    if (!values.includes(value)) {
      throw new Error(`media_type enum missing ${value}: ${JSON.stringify(props.media)}`);
    }
  }
  if (!props.media?.items?.properties?.media_id) {
    throw new Error(`media items are missing media_id: ${JSON.stringify(props.media)}`);
  }
}

function assertIncludes(text, needles, label) {
  for (const needle of needles) {
    if (!text.includes(needle)) {
      throw new Error(`${label} is missing ${JSON.stringify(needle)}`);
    }
  }
}

function assertPaidOrganicGuidance(tools) {
  const profile = tools.find((tool) => tool.name === "get_profile_analytics");
  const posts = tools.find((tool) => tool.name === "get_post_analytics");
  if (!profile) throw new Error("get_profile_analytics was not listed");
  if (!posts) throw new Error("get_post_analytics was not listed");

  const profileMetrics = profile.inputSchema?.properties?.metrics?.description || "";
  const profileText = `${profile.description || ""}\n${profileMetrics}`;
  assertIncludes(
    profileText,
    [
      "network_type 'facebook'",
      "not 'facebook_page'",
      "fb_instagram_account",
      "Paid Views",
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
      "dark-post",
      "ad spend",
      "CPC",
      "CPM",
      "CTR",
      "ROAS",
    ],
    "get_profile_analytics paid vs organic guidance"
  );
  assertIncludes(
    profileMetrics,
    ["impressions_paid", "saves_paid", "video_views_30s_complete_organic", "dark-post"],
    "get_profile_analytics metrics description"
  );

  const postMetrics = posts.inputSchema?.properties?.metrics?.description || "";
  const postFields = posts.inputSchema?.properties?.fields?.description || "";
  const postText = `${posts.description || ""}\n${postMetrics}\n${postFields}`;
  assertIncludes(
    postText,
    [
      "lifetime.impressions_paid",
      "lifetime.impressions_organic",
      "lifetime.video_views_paid",
      "lifetime.video_views_organic",
      "lifetime.video_views_30s_complete_paid",
      "lifetime.video_views_30s_complete_organic",
      "lifetime.video_views_partial_paid",
      "lifetime.video_views_partial_organic",
      "is_boosted",
      "Instagram posts do not return paid metrics",
      "Instagram posts do not return is_boosted",
      "ad-account spend",
      "ROAS",
      "CPC",
      "CPM",
      "CTR",
      "campaign/dark-ad",
    ],
    "get_post_analytics paid vs organic guidance"
  );
  assertIncludes(
    postMetrics,
    ["lifetime.impressions_paid", "lifetime.video_views_organic", "Instagram posts do not return paid metrics"],
    "get_post_analytics metrics description"
  );
  assertIncludes(
    postFields,
    ["is_boosted", "Instagram posts do not return is_boosted"],
    "get_post_analytics fields description"
  );
}

async function listTools(rpc, evidenceDir) {
  const response = await rpc.request("tools/list", {});
  writeJson(path.join(evidenceDir, "tools-list.json"), response);
  if (response.error) throw new Error(`tools/list failed: ${JSON.stringify(response.error)}`);
  const names = (response.result?.tools || []).map((tool) => tool.name).sort();
  assertEqual(names, [...EXPECTED_TOOLS].sort(), "tools/list names");
  const publishing = response.result.tools.find((tool) => tool.name === "create_publishing_post");
  if (!publishing) throw new Error("create_publishing_post was not listed");
  writeJson(path.join(evidenceDir, "create-publishing-post.schema.json"), {
    description: publishing.description,
    inputSchema: publishing.inputSchema,
  });
  assertPublishingToolSchema(publishing);
  assertPaidOrganicGuidance(response.result.tools);
  return response;
}

async function runLaunch(runDir) {
  const dir = path.join(runDir, "launch");
  const payload = {
    packageVersion: readPackageVersion(),
    distPath: DIST_INDEX,
    distSha256: distSha256(),
    node: process.version,
    readyLine: READY_LINE,
    evidenceRoot: EVIDENCE_ROOT,
  };
  writeJson(path.join(dir, "launch.json"), payload);
  console.log(`Launch recorded ${payload.packageVersion} ${payload.distSha256}`);
  console.log(`Ready line during doctor/drive: ${READY_LINE}`);
}

async function runDoctor(runDir, live) {
  const dir = path.join(runDir, "doctor");
  const packageVersion = readPackageVersion();
  const sha = distSha256();
  const launchFile = path.join(runDir, "launch/launch.json");
  if (fs.existsSync(launchFile)) {
    const launch = JSON.parse(fs.readFileSync(launchFile, "utf8"));
    if (launch.distSha256 !== sha) {
      throw new Error("dist/index.js changed after launch. Run launch again before doctor.");
    }
    if (launch.packageVersion !== packageVersion) {
      throw new Error("package.json version changed after launch.");
    }
  }

  await withSession(
    { runDir, evidenceDir: dir, label: "session", live, groupIdEnv: DEFAULT_GROUP_ID },
    async ({ rpc, mock, initialize, apiBase, pid }) => {
      writeJson(path.join(dir, "initialize.json"), initialize);
      if (initialize.error) throw new Error(`initialize failed: ${JSON.stringify(initialize.error)}`);
      const info = initialize.result?.serverInfo;
      if (!info) throw new Error("initialize response has no serverInfo");
      if (info.name !== "Sprout Social MCP") {
        throw new Error(`Unexpected server name ${info.name}`);
      }
      if (info.version !== packageVersion) {
        throw new Error(`Server version ${info.version} does not match package.json ${packageVersion}`);
      }
      await listTools(rpc, dir);
      const groups = await callTool(rpc, mock, dir, "get-groups", "get_groups", {});
      if (groups.isError) throw new Error(`get_groups failed: ${groups.text}`);
      assertMatch(groups.text, /Verify Group|group_id/, "get_groups response");
      if (!live) {
        assertEqual(groups.sproutRequests.length, 1, "doctor get_groups request count");
        assertSproutJson(
          groups.sproutRequests[0],
          "GET",
          `/v1/${CUSTOMER_ID}/metadata/customer/groups`
        );
      }
      writeJson(path.join(dir, "doctor.json"), {
        packageVersion,
        serverName: info.name,
        serverVersion: info.version,
        protocolVersion: initialize.result.protocolVersion,
        distSha256: sha,
        apiBase,
        pid,
        live: Boolean(live),
        toolCount: EXPECTED_TOOLS.length,
        endpointCheck: live
          ? "get_groups MCP response (live HTTP body is not captured)"
          : groups.sproutRequests[0].url,
      });
      console.log(`Doctor ok ${info.name} ${info.version} at ${apiBase}`);
    }
  );
}

function assertPublishingRequest(request, expectedBody) {
  assertSproutJson(request, "POST", `/v1/${CUSTOMER_ID}/publishing/posts`);
  if (request.headers["content-type"] !== "application/json") {
    throw new Error(`Content-Type was ${request.headers["content-type"]}`);
  }
  assertEqual(request.body, expectedBody, "publishing post body");
  if (request.body && Object.hasOwn(request.body, "entries")) {
    throw new Error("publishing body still wraps entries");
  }
}

async function driveCreatePublishingPost(runDir, live) {
  if (live && process.env.VERIFY_ALLOW_LIVE_WRITE !== "1") {
    throw new Error(
      "Refusing live create_publishing_post. It would create a real Sprout draft. " +
        "Run it only after explicit user confirmation, with VERIFY_ALLOW_LIVE_WRITE=1."
    );
  }
  const dir = path.join(runDir, "create-publishing-post");
  const minimalArgs = {
    customer_profile_ids: ["2345"],
    is_draft: true,
    text: "Minimal draft",
  };
  const minimalBody = {
    group_id: 55667788,
    customer_profile_ids: [2345],
    is_draft: true,
    text: "Minimal draft",
  };
  const fullArgs = {
    group_id: 424242,
    customer_profile_ids: ["2345", "5678"],
    is_draft: true,
    text: "A draft post",
    scheduled_times: ["2027-01-15T18:00:00Z"],
    media: [
      { media_id: "1234-abcd-7890", media_type: "PHOTO" },
      { media_id: "1234-wxyz-7890", media_type: "VIDEO" },
    ],
    tag_ids: [123, "456"],
  };
  const fullBody = {
    group_id: 424242,
    customer_profile_ids: [2345, 5678],
    is_draft: true,
    text: "A draft post",
    delivery: {
      scheduled_times: ["2027-01-15T18:00:00Z"],
      type: "SCHEDULED",
    },
    media: [
      { media_id: "1234-abcd-7890", media_type: "PHOTO" },
      { media_id: "1234-wxyz-7890", media_type: "VIDEO" },
    ],
    tag_ids: [123, 456],
  };

  await withSession(
    { runDir, evidenceDir: dir, label: "with-group", live, groupIdEnv: DEFAULT_GROUP_ID },
    async ({ rpc, mock }) => {
      const minimal = await callTool(
        rpc,
        mock,
        dir,
        "minimal",
        "create_publishing_post",
        minimalArgs
      );
      if (minimal.isError) throw new Error(`minimal draft failed: ${minimal.text}`);
      assertMatch(minimal.text, /4567890/, "minimal publishing_post_id");
      if (!live) {
        assertEqual(minimal.sproutRequests.length, 1, "minimal sprout request count");
        assertPublishingRequest(minimal.sproutRequests[0], minimalBody);
      }

      const full = await callTool(rpc, mock, dir, "full", "create_publishing_post", fullArgs);
      if (full.isError) throw new Error(`full draft failed: ${full.text}`);
      assertMatch(full.text, /4567890/, "full publishing_post_id");
      if (!live) {
        assertEqual(full.sproutRequests.length, 1, "full sprout request count");
        assertPublishingRequest(full.sproutRequests[0], fullBody);
      }

      const rejected = await callTool(rpc, mock, dir, "reject-draft-false", "create_publishing_post", {
        group_id: 55667788,
        customer_profile_ids: ["2345"],
        is_draft: false,
        text: "Not a draft",
      });
      if (!rejected.isError) throw new Error("is_draft false was accepted");
      assertMatch(rejected.text, /is_draft must be true/, "is_draft false error");
      if (!live && rejected.sproutRequests.length !== 0) {
        throw new Error("is_draft false still called Sprout");
      }
    }
  );

  if (live) return;

  await withSession(
    { runDir, evidenceDir: dir, label: "missing-group", live: false, groupIdEnv: null },
    async ({ rpc, mock }) => {
      const missing = await callTool(rpc, mock, dir, "missing-group", "create_publishing_post", {
        customer_profile_ids: ["2345"],
        is_draft: true,
        text: "No group",
      });
      if (!missing.isError) throw new Error("missing group_id was accepted");
      assertMatch(missing.text, /group_id is required/, "missing group_id error");
      assertMatch(missing.text, /SPROUT_SOCIAL_GROUP_ID/, "missing group_id env hint");
      assertEqual(missing.sproutRequests, [], "missing group_id sprout requests");
    }
  );
  console.log("create-publishing-post drive ok");
}

async function driveCustomerMetadata(runDir, live) {
  const dir = path.join(runDir, "customer-metadata");
  await withSession(
    { runDir, evidenceDir: dir, label: "session", live, groupIdEnv: DEFAULT_GROUP_ID },
    async ({ rpc, mock }) => {
      const client = await callTool(rpc, mock, dir, "get-client", "get_client", {});
      if (client.isError) throw new Error(`get_client failed: ${client.text}`);
      assertMatch(client.text, /Verify Customer|customer_id/, "get_client response");
      if (!live) {
        assertSproutJson(client.sproutRequests[0], "GET", "/v1/metadata/client");
        if (client.sproutRequests[0].url.includes(`/v1/${CUSTOMER_ID}/metadata/client`)) {
          throw new Error("get_client URL incorrectly included the customer id");
        }
      }

      const profiles = await callTool(rpc, mock, dir, "get-profiles", "get_profiles", {});
      if (profiles.isError) throw new Error(`get_profiles failed: ${profiles.text}`);
      assertMatch(profiles.text, /Verify Profile/, "get_profiles response");
      if (!live) {
        assertSproutJson(profiles.sproutRequests[0], "GET", `/v1/${CUSTOMER_ID}/metadata/customer`);
      }

      const groups = await callTool(rpc, mock, dir, "get-groups", "get_groups", {});
      if (groups.isError) throw new Error(`get_groups failed: ${groups.text}`);
      assertMatch(groups.text, /Verify Group/, "get_groups response");
      if (!live) {
        assertSproutJson(groups.sproutRequests[0], "GET", `/v1/${CUSTOMER_ID}/metadata/customer/groups`);
      }

      const tags = await callTool(rpc, mock, dir, "get-tags", "get_tags", {
        active_only: true,
        search: "support",
      });
      if (tags.isError) throw new Error(`get_tags failed: ${tags.text}`);
      assertMatch(tags.text, /Social Support/, "get_tags response");
      if (!live) {
        assertSproutJson(tags.sproutRequests[0], "GET", `/v1/${CUSTOMER_ID}/metadata/customer/tags`);
      }
    }
  );
  console.log("customer-metadata drive ok");
}

async function drivePostAnalytics(runDir, live) {
  const dir = path.join(runDir, "post-analytics");
  const args = {
    profile_ids: ["2345"],
    metrics: ["lifetime.impressions", "lifetime.engagements"],
    created_time_start: "2026-08-01T00:00:00",
    created_time_end: "2026-08-31T23:59:59",
  };
  await withSession(
    { runDir, evidenceDir: dir, label: "session", live, groupIdEnv: DEFAULT_GROUP_ID },
    async ({ rpc, mock }) => {
      const posts = await callTool(rpc, mock, dir, "get-post-analytics", "get_post_analytics", args);
      if (posts.isError) throw new Error(`get_post_analytics failed: ${posts.text}`);
      assertMatch(posts.text, /p:verify-1/, "post analytics guid");
      if (!live) {
        assertEqual(posts.sproutRequests.length, 1, "post analytics request count");
        assertSproutJson(posts.sproutRequests[0], "POST", `/v1/${CUSTOMER_ID}/analytics/posts`);
        const filters = posts.sproutRequests[0].body?.filters || [];
        if (!filters.includes("customer_profile_id.eq(2345)")) {
          throw new Error(`missing profile filter: ${JSON.stringify(filters)}`);
        }
        if (!filters.includes("created_time.in(2026-08-01T00:00:00..2026-08-31T23:59:59)")) {
          throw new Error(`missing created_time filter: ${JSON.stringify(filters)}`);
        }
      }
    }
  );
  console.log("post-analytics drive ok");
}

async function driveTagPerformance(runDir, live) {
  const dir = path.join(runDir, "tag-performance");
  const args = {
    profile_ids: ["2345"],
    created_time_start: "2026-08-01T00:00:00",
    created_time_end: "2026-08-31T23:59:59",
    tag_ids: [321],
  };
  await withSession(
    { runDir, evidenceDir: dir, label: "session", live, groupIdEnv: DEFAULT_GROUP_ID },
    async ({ rpc, mock }) => {
      const report = await callTool(
        rpc,
        mock,
        dir,
        "get-tag-performance",
        "get_tag_performance",
        args
      );
      if (report.isError) throw new Error(`get_tag_performance failed: ${report.text}`);
      assertMatch(report.text, /Social Support/, "tag performance name");
      if (!live) {
        if (report.sproutRequests.length < 2) {
          throw new Error(`expected tag metadata and posts requests, got ${report.sproutRequests.length}`);
        }
        assertSproutJson(
          report.sproutRequests[0],
          "GET",
          `/v1/${CUSTOMER_ID}/metadata/customer/tags`
        );
        assertSproutJson(report.sproutRequests[1], "POST", `/v1/${CUSTOMER_ID}/analytics/posts`);
        const filters = report.sproutRequests[1].body?.filters || [];
        if (!filters.includes("internal.tags.id.eq(321)")) {
          throw new Error(`missing tag filter: ${JSON.stringify(filters)}`);
        }
      }
    }
  );
  console.log("tag-performance drive ok");
}

function runCleanup(runDir) {
  if (!fs.existsSync(runDir)) {
    throw new Error(`No evidence directory at ${runDir}. Nothing was deleted.`);
  }
  const before = walkFiles(runDir).sort();
  const state = readPids(runDir);
  for (const entry of state.pids) {
    if (!entry.pid || entry.pid === process.pid) continue;
    if (!isAlive(entry.pid)) {
      entry.stopped = true;
      continue;
    }
    try {
      process.kill(entry.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
  for (const entry of state.pids) {
    if (!entry.pid || entry.pid === process.pid) continue;
    if (isAlive(entry.pid)) {
      try {
        process.kill(entry.pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    }
    entry.stopped = true;
  }
  writePids(runDir, state);
  const after = walkFiles(runDir).sort();
  const removed = before.filter((file) => !after.includes(file));
  if (removed.length > 0) {
    throw new Error(`cleanup removed evidence files: ${removed.join(", ")}`);
  }
  console.log(`Cleanup left ${after.length} evidence files in ${runDir}`);
}

function parseArgs(argv) {
  const positional = [];
  let runId = process.env.VERIFY_RUN_ID || "";
  let live = false;
  let help = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--run-id") {
      runId = argv[index + 1] || "";
      index += 1;
    } else if (arg === "--live") {
      live = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown argument ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { positional, runId, live, help };
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help || parsed.positional.length === 0) {
    console.log(USAGE);
    process.exit(parsed.help ? 0 : 2);
  }
  if (!parsed.runId || parsed.runId.includes("/") || parsed.runId.includes("..")) {
    console.error("Pass --run-id <id> using a single path segment. Evidence goes to " + EVIDENCE_ROOT);
    process.exit(2);
  }

  const command = parsed.positional[0];
  const feature = parsed.positional[1];
  const runDir = path.join(EVIDENCE_ROOT, parsed.runId);
  if (command === "drive" && !feature) {
    console.error(`drive requires a feature name\n${USAGE}`);
    process.exit(2);
  }
  const featureDirName = {
    launch: "launch",
    doctor: "doctor",
    drive: feature,
    cleanup: "cleanup",
  }[command];
  if (!featureDirName) {
    console.error(`Unknown command ${command}\n${USAGE}`);
    process.exit(2);
  }
  if (command !== "cleanup") fs.mkdirSync(runDir, { recursive: true });

  const evidenceDir = path.join(runDir, featureDirName);
  let code = 1;
  try {
    if (command === "launch") await runLaunch(runDir);
    else if (command === "doctor") await runDoctor(runDir, parsed.live);
    else if (command === "drive" && feature === "create-publishing-post") {
      await driveCreatePublishingPost(runDir, parsed.live);
    } else if (command === "drive" && feature === "customer-metadata") {
      await driveCustomerMetadata(runDir, parsed.live);
    } else if (command === "drive" && feature === "tag-performance") {
      await driveTagPerformance(runDir, parsed.live);
    } else if (command === "drive" && feature === "post-analytics") {
      await drivePostAnalytics(runDir, parsed.live);
    } else if (command === "drive") {
      throw new Error(`Unknown feature ${feature}\n${USAGE}`);
    } else if (command === "cleanup") {
      runCleanup(runDir);
    }
    code = 0;
  } catch (error) {
    const text = error instanceof Error ? error.stack || error.message : String(error);
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(path.join(evidenceDir, "error.txt"), `${text}\n`);
    console.error(text);
  } finally {
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(path.join(evidenceDir, "exit-code.txt"), `${code}\n`);
  }
  process.exit(code);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
