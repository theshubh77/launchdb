/**
 * Utility function to dynamically append UTM parameters to an outbound link.
 * If the link is not absolute (does not start with http), it returns it unmodified.
 */
import type { PlatformType } from "./directory";

export const SUBMISSION_URL_REGEX =
  /^https?:\/\/(?:www\.)?(?!www\.)[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{2,63}\b(?:[-a-zA-Z0-9()@:%_\+.~#?&\/=]*)$/i;

const GH_NON_REPO_ROOTS = new Set([
  "explore",
  "topics",
  "trending",
  "collections",
  "sponsors",
  "features",
  "pricing",
  "enterprise",
  "login",
  "signup",
  "join",
  "settings",
  "notifications",
  "marketplace",
  "orgs",
  "about",
  "security",
  "team",
  "customer-stories",
]);

function validateSocialPlatformPath(parsed: URL): string | null {
  const platform = detectPlatformFromUrl(parsed.toString());
  if (platform === "web") return null;

  const segments = parsed.pathname.split("/").filter(Boolean);

  if (platform === "reddit") {
    const isValidSubreddit =
      segments.length >= 2 &&
      segments[0].toLowerCase() === "r" &&
      segments[1].trim().length >= 2;
    if (!isValidSubreddit) {
      return "Please enter a specific subreddit link (e.g. https://www.reddit.com/r/...)";
    }
    return null;
  }

  if (platform === "x") {
    const isValidCommunity =
      segments.length >= 3 &&
      segments[0].toLowerCase() === "i" &&
      segments[1].toLowerCase() === "communities" &&
      segments[2].trim().length >= 1;
    if (!isValidCommunity) {
      return "Please enter a specific X (Twitter) community link (e.g. https://x.com/i/communities/...)";
    }
    return null;
  }

  if (platform === "facebook") {
    const isValidGroup =
      segments.length >= 2 &&
      segments[0].toLowerCase() === "groups" &&
      segments[1].trim().length >= 1;
    if (!isValidGroup) {
      return "Please enter a specific Facebook group link (e.g. https://www.facebook.com/groups/...)";
    }
    return null;
  }

  if (platform === "github") {
    const owner = segments[0]?.toLowerCase() || "";
    if (segments.length < 2 || GH_NON_REPO_ROOTS.has(owner)) {
      return "Please enter a specific GitHub repository link (e.g. https://github.com/owner/...)";
    }
  }

  return null;
}

function hasValidDnsHostname(rawUrl: string, parsed: URL): boolean {
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  const afterScheme = rawUrl.slice(parsed.protocol.length + 2);
  const authorityEnd = afterScheme.search(/[/?#]/);
  const rawAuthority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  if (!rawAuthority || rawAuthority.includes("@")) return false;

  const rawHost = rawAuthority.replace(/:\d+$/, "").toLowerCase();
  const hostname = parsed.hostname.toLowerCase();
  if (!rawHost || rawHost !== hostname) return false;
  if (rawHost.startsWith(".") || rawHost.endsWith(".") || rawHost.includes("..")) return false;

  const labels = hostname.split(".");
  if (labels.length < 2) return false;
  if (labels[0] === "www" && labels.length < 3) return false;

  const labelRegex = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (!labels.every((label) => labelRegex.test(label))) return false;

  const tld = labels[labels.length - 1];
  return /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld);
}

/**
 * Validates a directory submission URL using LaunchDB's standard schema rules.
 * Returns a specific error message string, or null when valid.
 */
export function validateSubmissionUrl(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "Submission link is required";
  }

  const lower = trimmed.toLowerCase();
  if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
    return "URL must start with http:// or https://";
  }

  if (/\s/.test(trimmed)) {
    return "Please enter a valid URL format (e.g. https://example.com)";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Please enter a valid URL format (e.g. https://example.com)";
  }

  if (!hasValidDnsHostname(trimmed, parsed) || !SUBMISSION_URL_REGEX.test(trimmed)) {
    return "Please enter a valid URL format (e.g. https://example.com)";
  }

  return validateSocialPlatformPath(parsed);
}

export function addUtmToUrl(url: string, utmSource: string = "launchdb.vercel.app"): string {
  if (!url || !url.startsWith("http")) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("utm_source", utmSource);
    parsed.searchParams.set("via", "launchdb");
    return parsed.toString();
  } catch {
    return url;
  }
}

export function removeUtmFromUrl(url: string): string {
  if (!url || !url.startsWith("http")) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("utm_source");
    parsed.searchParams.delete("via");
    return parsed.toString();
  } catch {
    return url;
  }
}

const MULTI_TENANT_PATH_HOSTS = new Set([
  "airtable.com",
  "tally.so",
  "typeform.com",
  "forms.gle",
  "docs.google.com",
  "notion.so",
  "notion.site",
  "forms.office.com",
  "jotform.com",
  "paperform.co",
  "fillout.com",
  "coda.io",
]);

const TRACKING_QUERY_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "via",
  "ref",
  "fbclid",
  "gclid",
]);

/**
 * Classifies a submission URL into LaunchDB's platform categories from its hostname.
 */
export function detectPlatformFromUrl(rawUrl: string): PlatformType {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "reddit.com" || host.endsWith(".reddit.com")) return "reddit";
    if (
      host === "x.com" ||
      host.endsWith(".x.com") ||
      host === "twitter.com" ||
      host.endsWith(".twitter.com")
    ) {
      return "x";
    }
    if (
      host === "facebook.com" ||
      host.endsWith(".facebook.com") ||
      host === "fb.com" ||
      host.endsWith(".fb.com")
    ) {
      return "facebook";
    }
    if (host === "github.com" || host.endsWith(".github.com")) {
      return "github";
    }
    return "web";
  } catch {
    return "web";
  }
}

/**
 * Computes canonical duplicate and domain keys matching backend duplicate and DR guards.
 */
export function getSubmissionIdentityKeys(rawUrl: string): {
  platform: PlatformType;
  host: string;
  duplicateKey: string;
  domainKey: string | null;
  exactUrlKey: string;
} | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const platform = detectPlatformFromUrl(parsed.toString());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const cleanPath = parsed.pathname.toLowerCase().replace(/\/+$/, "").replace(/^\/+/, "");

    const keptParams: string[] = [];
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!TRACKING_QUERY_PARAMS.has(k.toLowerCase())) {
        keptParams.push(`${k.toLowerCase()}=${v.toLowerCase()}`);
      }
    }
    keptParams.sort();
    const cleanSearch = keptParams.length > 0 ? `?${keptParams.join("&")}` : "";
    const normalizedPath = cleanPath ? `/${cleanPath}` : "";
    const exactUrlKey = `url:${parsed.protocol.toLowerCase()}//${host}${normalizedPath}${cleanSearch}`;

    if (platform === "reddit") {
      const subMatch = cleanPath.match(/^r\/([^/]+)/i);
      const duplicateKey = subMatch
        ? `reddit:r/${subMatch[1].toLowerCase()}`
        : `reddit:${cleanPath.replace(/\/submit$/i, "")}`;
      return { platform, host, duplicateKey, domainKey: null, exactUrlKey };
    }

    if (platform === "x") {
      const pathNoSubmit = cleanPath.replace(/\/submit$/i, "");
      return {
        platform,
        host: "x.com",
        duplicateKey: `x:${pathNoSubmit || "/"}`,
        domainKey: null,
        exactUrlKey,
      };
    }

    if (platform === "facebook") {
      const groupMatch = cleanPath.match(/^groups\/([^/]+)/i);
      const duplicateKey = groupMatch
        ? `facebook:groups/${groupMatch[1].toLowerCase()}`
        : `facebook:${cleanPath || "/"}`;
      return { platform, host: "facebook.com", duplicateKey, domainKey: null, exactUrlKey };
    }

    if (platform === "github") {
      const segments = cleanPath.split("/").filter(Boolean);
      const duplicateKey =
        segments.length >= 2
          ? `github:${segments[0]}/${segments[1].replace(/\.git$/i, "")}`
          : `github:${segments[0] || ""}`;
      return { platform, host: "github.com", duplicateKey, domainKey: null, exactUrlKey };
    }

    const duplicateKey = MULTI_TENANT_PATH_HOSTS.has(host)
      ? `web:${host}/${cleanPath}${cleanSearch}`
      : `web:${host}`;

    return {
      platform,
      host,
      duplicateKey,
      domainKey: `dr:${host}`,
      exactUrlKey,
    };
  } catch {
    return null;
  }
}
