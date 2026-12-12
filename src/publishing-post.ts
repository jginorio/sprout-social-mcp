import { fetchWithRetry } from "./sprout-http.js";

export const PUBLISHING_MEDIA_TYPES = ["PHOTO", "VIDEO", "DOCUMENT"] as const;

export type PublishingMediaType = (typeof PUBLISHING_MEDIA_TYPES)[number];

export const GROUP_ID_REQUIRED_MESSAGE =
  "group_id is required. Pass group_id to create_publishing_post or set SPROUT_SOCIAL_GROUP_ID. Use get_groups to list group IDs.";

export const DRAFT_ONLY_MESSAGE =
  "Sprout Social's Publishing Posts API only creates drafts. is_draft must be true.";

export const CUSTOMER_PROFILE_IDS_REQUIRED_MESSAGE =
  "customer_profile_ids is required and must contain at least one profile ID. Use get_profiles to list customer_profile_id values.";

const MEDIA_TYPES = new Set<string>(PUBLISHING_MEDIA_TYPES);

export type PublishingMediaInput = {
  media_id: string;
  media_type: string;
};

export type CreatePublishingPostInput = {
  group_id?: string | number;
  customer_profile_ids?: Array<string | number>;
  is_draft?: boolean;
  text?: string;
  scheduled_times?: string[];
  media?: PublishingMediaInput[];
  tag_ids?: Array<string | number>;
};

export type PublishingPostHttpRequest = {
  url: string;
  method: "POST";
  headers: {
    Authorization: string;
    Accept: "application/json";
    "Content-Type": "application/json";
  };
  body: string;
};

export function parseIntegerId(value: string | number, label: string): number {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Invalid ${label}: ${value}. Expected an integer.`);
    }
    return value;
  }

  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(`Invalid ${label}: ${value}. Expected an integer.`);
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Invalid ${label}: ${value}. Expected an integer.`);
  }
  return parsed;
}

function resolveGroupId(
  explicit: string | number | undefined,
  groupIdEnv: string | undefined
): number {
  const explicitMissing =
    explicit === undefined || explicit === null || String(explicit).trim() === "";
  const raw = explicitMissing ? groupIdEnv : explicit;
  if (raw === undefined || String(raw).trim() === "") {
    throw new Error(GROUP_ID_REQUIRED_MESSAGE);
  }
  return parseIntegerId(raw, "group_id");
}

export function buildCreatePublishingPostBody(
  input: CreatePublishingPostInput,
  options?: { groupIdEnv?: string }
): Record<string, unknown> {
  const groupId = resolveGroupId(input.group_id, options?.groupIdEnv);

  if (!input.customer_profile_ids || input.customer_profile_ids.length === 0) {
    throw new Error(CUSTOMER_PROFILE_IDS_REQUIRED_MESSAGE);
  }

  if (input.is_draft === false) {
    throw new Error(DRAFT_ONLY_MESSAGE);
  }

  const customerProfileIds = input.customer_profile_ids.map((value, index) =>
    parseIntegerId(value, `customer_profile_ids[${index}]`)
  );

  const body: Record<string, unknown> = {
    group_id: groupId,
    customer_profile_ids: customerProfileIds,
    is_draft: true,
  };

  if (input.text !== undefined) {
    body.text = input.text;
  }

  if (input.scheduled_times && input.scheduled_times.length > 0) {
    const scheduledTimes = input.scheduled_times.map((value, index) => {
      if (typeof value !== "string" || value.trim() === "") {
        throw new Error(
          `scheduled_times[${index}] must be a non-empty ISO 8601 UTC timestamp.`
        );
      }
      return value;
    });
    body.delivery = {
      scheduled_times: scheduledTimes,
      type: "SCHEDULED",
    };
  }

  if (input.media && input.media.length > 0) {
    body.media = input.media.map((item, index) => {
      if (!item || typeof item.media_id !== "string" || item.media_id.trim() === "") {
        throw new Error(`media[${index}].media_id is required.`);
      }
      if (!MEDIA_TYPES.has(item.media_type)) {
        throw new Error(
          `media[${index}].media_type must be one of ${PUBLISHING_MEDIA_TYPES.join(", ")}.`
        );
      }
      return {
        media_id: item.media_id,
        media_type: item.media_type,
      };
    });
  }

  if (input.tag_ids && input.tag_ids.length > 0) {
    body.tag_ids = input.tag_ids.map((value, index) =>
      parseIntegerId(value, `tag_ids[${index}]`)
    );
  }

  return body;
}

export function createPublishingPostHttpRequest(options: {
  customerId: string;
  apiKey: string;
  input: CreatePublishingPostInput;
  apiBase?: string;
  groupIdEnv?: string;
}): PublishingPostHttpRequest {
  const payload = buildCreatePublishingPostBody(options.input, {
    groupIdEnv: options.groupIdEnv,
  });
  const apiBase = (options.apiBase ?? "https://api.sproutsocial.com").replace(/\/+$/, "");

  return {
    url: `${apiBase}/v1/${options.customerId}/publishing/posts`,
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  };
}

export async function sendCreatePublishingPost(options: {
  customerId: string;
  apiKey: string;
  input: CreatePublishingPostInput;
  apiBase?: string;
  groupIdEnv?: string;
}): Promise<unknown> {
  const request = createPublishingPostHttpRequest(options);
  const response = await fetchWithRetry(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Sprout Social API error (${response.status}): ${errorText}`);
  }

  return response.json();
}
