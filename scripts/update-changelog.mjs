import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const CHANGELOG_PATH = path.join(ROOT_DIR, "public", "changelog.json");

const PROVIDER_DEFAULTS = {
  gemini: {
    apiUrl:
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    model: "gemini-2.5-flash",
  },
  groq: {
    apiUrl: "https://api.groq.com/openai/v1/chat/completions",
    model: "llama-3.3-70b-versatile",
  },
  openai: {
    apiUrl: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
  },
};
const VALID_CATEGORIES = new Set(["feature", "improvement", "fix"]);

const IGNORED_FILES = new Set([
  "public/changelog.json",
  "public/launchdb-fallback.json",
  "README.md",
  "DESIGN.md",
  "AGENTS.md",
  "CLAUDE.md",
  "LICENSE",
  ".gitignore",
]);

function runGit(args) {
  return execFileSync("git", args, {
    cwd: ROOT_DIR,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  }).trim();
}

function commitExists(sha) {
  if (!sha) return false;
  try {
    execFileSync("git", ["cat-file", "-e", `${sha}^{commit}`], {
      cwd: ROOT_DIR,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function getChangedFiles(sha) {
  const output = runGit([
    "diff-tree",
    "--root",
    "--no-commit-id",
    "--name-only",
    "-r",
    sha,
  ]);
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function getCommitStat(sha) {
  return runGit(["show", "--stat", "--format=", sha])
    .split(/\r?\n/)
    .slice(0, 12)
    .join("\n");
}

function getPrCommitShas(mergeSha) {
  try {
    const out = runGit(["log", `${mergeSha}^1..${mergeSha}^2`, "--format=%h"]);
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function isAutomatedOrNoisyCommit(commit, changedFiles = []) {
  const authorLower = (commit.author || "").toLowerCase();
  const subjectLower = (commit.subject || "").toLowerCase();

  if (
    authorLower.includes("github-actions[bot]") ||
    authorLower.includes("dependabot[bot]") ||
    subjectLower.includes("[skip ci]") ||
    /^chore:\s*(update directory count|update fallback|update changelog)/i.test(
      commit.subject || ""
    )
  ) {
    return true;
  }

  if (
    changedFiles.length > 0 &&
    changedFiles.every(
      (file) =>
        IGNORED_FILES.has(file) || file.startsWith(".github/workflows/")
    )
  ) {
    return true;
  }

  return false;
}

export function collectNewCommits(lastProcessedCommit) {
  let range = "HEAD";
  if (commitExists(lastProcessedCommit)) {
    range = `${lastProcessedCommit}..HEAD`;
  } else if (commitExists("HEAD~10")) {
    range = "HEAD~10..HEAD";
  }

  const rawLog = runGit([
    "log",
    range,
    "--reverse",
    "--format=%H%x1f%h%x1f%ad%x1f%an%x1f%s%x1f%b%x1e",
    "--date=short",
  ]);

  if (!rawLog) {
    return { prMap: new Map(), commits: [] };
  }

  const records = rawLog
    .split("\x1e")
    .map((r) => r.trim())
    .filter(Boolean);

  const prMap = new Map();
  const commits = [];

  for (const record of records) {
    const [fullSha, shortSha, date, author, subject, body = ""] =
      record.split("\x1f");

    const prMatch = subject?.match(/^Merge pull request #(\d+)\b/i);
    if (prMatch) {
      const prNumber = Number(prMatch[1]);
      prMap.set(prNumber, new Set(getPrCommitShas(fullSha)));
      continue;
    }

    const commit = {
      fullSha,
      shortSha,
      date,
      author: author || "",
      subject: subject || "",
      body: body.trim(),
    };

    const changedFiles = getChangedFiles(fullSha);
    if (!isAutomatedOrNoisyCommit(commit, changedFiles)) {
      const squashPrMatch = subject?.match(/\(#(\d+)\)\s*$/);
      if (squashPrMatch) {
        const prNum = Number(squashPrMatch[1]);
        if (!prMap.has(prNum)) {
          prMap.set(prNum, new Set());
        }
        prMap.get(prNum).add(shortSha);
      }

      commits.push({
        ...commit,
        stat: getCommitStat(fullSha),
      });
    }
  }

  return { prMap, commits };
}

function extractBalancedJsonObject(candidate) {
  const start = candidate.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return candidate.slice(start, i + 1);
      }
    }
  }

  return null;
}

export function extractJsonObject(text) {
  const trimmed = String(text || "").trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const balanced = extractBalancedJsonObject(candidate);
    if (balanced) {
      try {
        return JSON.parse(balanced);
      } catch {
        // Fall through to outermost brace scan / descriptive error
      }
    }

    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        // Fall through to descriptive error
      }
    }
    throw new Error("Could not extract valid JSON object from AI output.");
  }
}

function normalizeCategories(rawEntry) {
  const list = [];

  if (Array.isArray(rawEntry.categories)) {
    for (const item of rawEntry.categories) {
      const normalized = String(item || "").trim().toLowerCase();
      if (VALID_CATEGORIES.has(normalized)) {
        list.push(normalized);
      }
    }
  }

  if (list.length === 0) {
    const fallbackCat = String(rawEntry.category || "").trim().toLowerCase();
    if (VALID_CATEGORIES.has(fallbackCat)) {
      list.push(fallbackCat);
    }
  }

  return list.length > 0 ? Array.from(new Set(list)) : ["improvement"];
}

function resolvePrNumbers(rawEntry, entryCommits, prMap) {
  if (prMap.size === 0) {
    return [];
  }

  const matched = new Set();

  const rawList = [];
  if (Array.isArray(rawEntry.prNumbers)) {
    rawList.push(...rawEntry.prNumbers);
  }
  if (rawEntry.prNumber !== undefined) {
    rawList.push(rawEntry.prNumber);
  }

  for (const candidate of rawList) {
    const prNum = Number(candidate);
    if (Number.isInteger(prNum) && prNum > 0 && prMap.has(prNum)) {
      const mappedShas = prMap.get(prNum);
      if (mappedShas && entryCommits.some((sha) => mappedShas.has(sha))) {
        matched.add(prNum);
      }
    }
  }

  // Always infer every PR in this batch whose commits overlap this entry
  for (const [prNum, shaSet] of prMap.entries()) {
    if (entryCommits.some((sha) => shaSet.has(sha))) {
      matched.add(prNum);
    }
  }

  return Array.from(matched).sort((a, b) => a - b);
}

function dedupeHighlights(items, max = 6) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  const result = [];

  for (const raw of items) {
    const text = String(raw || "").trim();
    if (!text) continue;
    const key = text
      .toLowerCase()
      .replace(/[.!?]+$/, "")
      .replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length >= max) break;
  }

  return result;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export function sanitizeEntries(
  rawEntries,
  sourceCommits,
  prMap = new Map(),
  existingIds = new Set()
) {
  if (!Array.isArray(rawEntries)) {
    throw new Error("AI response did not return an entries array.");
  }

  const validShaSet = new Set(sourceCommits.map((c) => c.shortSha));
  const fallbackShas = sourceCommits.map((c) => c.shortSha);
  const shaDateMap = new Map(sourceCommits.map((c) => [c.shortSha, c.date]));
  const fallbackDate =
    sourceCommits[sourceCommits.length - 1]?.date ||
    new Date().toISOString().slice(0, 10);

  const sanitized = [];

  for (const rawEntry of rawEntries) {
    if (!rawEntry || typeof rawEntry !== "object") continue;

    const title = String(rawEntry.title || "").trim();
    const summary = String(rawEntry.summary || "").trim();
    if (!title || !summary) continue;

    const rawCommits = Array.isArray(rawEntry.commits)
      ? rawEntry.commits.map((sha) => String(sha).trim()).filter(Boolean)
      : [];
    const verifiedCommits =
      validShaSet.size > 0
        ? rawCommits.filter((sha) => validShaSet.has(sha))
        : rawCommits;
    const commits = Array.from(
      new Set(verifiedCommits.length > 0 ? verifiedCommits : fallbackShas)
    );

    const inferredDate = shaDateMap.get(commits[commits.length - 1]);
    const rawDate = String(rawEntry.date || "");
    const date = isValidIsoDate(rawDate)
      ? rawDate
      : inferredDate || fallbackDate;

    const categories = normalizeCategories(rawEntry);

    const highlights = dedupeHighlights(rawEntry.highlights, 6);

    const baseSlug = String(rawEntry.id || `${date}-${title}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);

    let uniqueId = baseSlug || `${date}-update`;
    let suffix = 2;
    while (existingIds.has(uniqueId)) {
      uniqueId = `${baseSlug}-${suffix++}`;
    }
    existingIds.add(uniqueId);

    const normalizedEntry = {
      id: uniqueId,
      date,
      title,
      summary,
      categories,
      highlights: highlights.length > 0 ? highlights : [summary],
      commits,
    };

    const resolvedPrs = resolvePrNumbers(rawEntry, commits, prMap);
    if (resolvedPrs.length === 1) {
      normalizedEntry.prNumber = resolvedPrs[0];
    } else if (resolvedPrs.length > 1) {
      normalizedEntry.prNumbers = resolvedPrs;
    }

    sanitized.push(normalizedEntry);
  }

  if (sanitized.length === 0) {
    throw new Error("No valid changelog entries could be parsed from AI output.");
  }

  // Strictly enforce at most one changelog card per calendar date, newest-first
  return mergeChangelogEntries(sanitized, [], { preferIncomingCopy: false });
}

function extractPrsFromEntry(entry) {
  const prs = new Set();
  if (Array.isArray(entry.prNumbers)) {
    for (const n of entry.prNumbers) {
      if (Number.isInteger(n) && n > 0) prs.add(n);
    }
  }
  if (Number.isInteger(entry.prNumber) && entry.prNumber > 0) {
    prs.add(entry.prNumber);
  }
  return prs;
}

function combineSameDateEntries(existing, incoming, preferIncomingCopy = false) {
  const mergedPrs = Array.from(
    new Set([...extractPrsFromEntry(existing), ...extractPrsFromEntry(incoming)])
  ).sort((a, b) => a - b);

  const existingCats = Array.isArray(existing.categories)
    ? existing.categories
    : existing.category
      ? [existing.category]
      : [];
  const incomingCats = Array.isArray(incoming.categories)
    ? incoming.categories
    : incoming.category
      ? [incoming.category]
      : [];
  const mergedCategories = Array.from(new Set([...existingCats, ...incomingCats]));

  const mergedCommits = Array.from(
    new Set([...(existing.commits || []), ...(incoming.commits || [])])
  );

  const existingHighlights = Array.isArray(existing.highlights)
    ? existing.highlights
    : [];
  const incomingHighlights = Array.isArray(incoming.highlights)
    ? incoming.highlights
    : [];
  const mergedHighlights =
    preferIncomingCopy &&
    incomingHighlights.length > 0 &&
    incomingHighlights.length >= existingHighlights.length
      ? dedupeHighlights(incomingHighlights, 6)
      : dedupeHighlights([...incomingHighlights, ...existingHighlights], 6);

  const combined = {
    id: existing.id || incoming.id,
    date: existing.date,
    title:
      preferIncomingCopy && incoming.title
        ? incoming.title
        : existing.title || incoming.title,
    summary:
      preferIncomingCopy && incoming.summary
        ? incoming.summary
        : existing.summary || incoming.summary,
    categories:
      mergedCategories.length > 0 ? mergedCategories : ["improvement"],
    highlights: mergedHighlights,
    commits: mergedCommits,
  };

  if (mergedPrs.length === 1) {
    combined.prNumber = mergedPrs[0];
  } else if (mergedPrs.length > 1) {
    combined.prNumbers = mergedPrs;
  }

  return combined;
}

export function mergeChangelogEntries(
  newEntries,
  existingEntries,
  options = {}
) {
  const preferIncomingCopy = options.preferIncomingCopy === true;
  const byDate = new Map();

  for (const entry of existingEntries) {
    if (!byDate.has(entry.date)) {
      byDate.set(entry.date, entry);
    } else {
      byDate.set(
        entry.date,
        combineSameDateEntries(byDate.get(entry.date), entry, false)
      );
    }
  }

  for (const incoming of newEntries) {
    if (!byDate.has(incoming.date)) {
      byDate.set(incoming.date, incoming);
    } else {
      byDate.set(
        incoming.date,
        combineSameDateEntries(
          byDate.get(incoming.date),
          incoming,
          preferIncomingCopy
        )
      );
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
}

export async function fetchWithRetry(
  url,
  options,
  maxRetries = 1,
  fetchImpl = globalThis.fetch,
  retryDelayMs = 3000
) {
  let attempt = 0;
  while (true) {
    const response = await fetchImpl(url, options);
    if (
      attempt < maxRetries &&
      (response.status === 429 || response.status >= 500)
    ) {
      attempt++;
      if (retryDelayMs > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelayMs * attempt)
        );
      }
      continue;
    }
    return response;
  }
}

export function buildBoundedCommitText(commits, maxChars = 12000) {
  const blocks = [];
  let usedChars = 0;
  const separator = "\n\n---\n\n";

  // Walk newest-to-oldest so large batches keep the latest commits intact
  for (let i = commits.length - 1; i >= 0; i--) {
    const c = commits[i];
    const bodyText = c.body ? `\nBody: ${c.body.slice(0, 400)}` : "";
    const block = `Commit ${c.shortSha} (${c.date}): ${c.subject}${bodyText}\nFiles:\n${c.stat || "(no diff stat)"}`;
    const addedLen = block.length + (blocks.length > 0 ? separator.length : 0);

    if (usedChars + addedLen > maxChars) {
      if (blocks.length === 0) {
        blocks.unshift(block.slice(0, maxChars));
      }
      break;
    }

    blocks.unshift(block);
    usedChars += addedLen;
  }

  return blocks.join(separator);
}

const PAST_TENSE_VERBS = {
  add: "Added",
  align: "Aligned",
  build: "Built",
  cache: "Cached",
  clean: "Cleaned",
  create: "Created",
  dedupe: "Deduplicated",
  deduplicate: "Deduplicated",
  enable: "Enabled",
  enforce: "Enforced",
  extract: "Extracted",
  fix: "Fixed",
  group: "Grouped",
  harden: "Hardened",
  hide: "Hid",
  improve: "Improved",
  introduce: "Introduced",
  launch: "Launched",
  merge: "Merged",
  move: "Moved",
  prevent: "Prevented",
  reduce: "Reduced",
  refactor: "Refactored",
  refine: "Refined",
  remove: "Removed",
  replace: "Replaced",
  resolve: "Resolved",
  simplify: "Simplified",
  support: "Added support for",
  swap: "Swapped",
  switch: "Switched",
  tighten: "Tightened",
  update: "Updated",
  upgrade: "Upgraded",
  use: "Used",
};

function cleanCommitSubject(subject) {
  const withoutPr = String(subject || "")
    .replace(/\s*\(#\d+\)\s*$/, "")
    .trim();
  const stripped = withoutPr
    .replace(
      /^(?:feat|fix|perf|refactor|style|ui|docs|chore|build|ci|test|improve)(?:\([^)]*\))?!?:\s*/i,
      ""
    )
    .trim();
  const base = stripped || withoutPr || "Updated product features";
  const match = base.match(/^([a-z]+)\b(.*)$/i);
  if (match) {
    const replacement = PAST_TENSE_VERBS[match[1].toLowerCase()];
    if (replacement) {
      return `${replacement}${match[2]}`;
    }
  }
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function classifyCommitCategory(subject) {
  const lower = String(subject || "").toLowerCase();
  if (/^feat(?:\([^)]*\))?!?:/.test(lower)) return "feature";
  if (/^fix(?:\([^)]*\))?!?:/.test(lower)) return "fix";
  if (/^(?:perf|refactor|style|ui|improve|docs)(?:\([^)]*\))?!?:/.test(lower)) {
    return "improvement";
  }
  if (/\b(?:fix|bug|error|crash|prevent|resolve|broken|align)\b/.test(lower)) {
    return "fix";
  }
  if (/\b(?:add|introduce|launch|support|new|create)\b/.test(lower)) {
    return "feature";
  }
  return "improvement";
}

function findCommitPrNumber(shortSha, prMap) {
  for (const [prNum, shaSet] of prMap.entries()) {
    if (shaSet.has(shortSha)) return prNum;
  }
  return undefined;
}

export function generateFallbackEntries(
  commits,
  prMap = new Map(),
  existingIds = new Set()
) {
  if (!Array.isArray(commits) || commits.length === 0) {
    return [];
  }

  // Group strictly 1 entry per calendar date (combines multiple same-day PRs/commits into one card)
  const groups = new Map();
  for (const commit of commits) {
    const prNumber = findCommitPrNumber(commit.shortSha, prMap);
    const groupKey = commit.date;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        date: commit.date,
        prNumbers: new Set(),
        items: [],
      });
    }
    const group = groups.get(groupKey);
    if (prNumber !== undefined) {
      group.prNumbers.add(prNumber);
    }
    group.items.push(commit);
  }

  const rawEntries = [];
  for (const group of groups.values()) {
    const categories = [];
    const highlights = [];
    const commitShas = [];

    for (const c of group.items) {
      categories.push(classifyCommitCategory(c.subject));
      const clean = cleanCommitSubject(c.subject);
      if (clean && !highlights.includes(clean)) {
        highlights.push(clean);
      }
      commitShas.push(c.shortSha);
    }

    const uniqueCats = Array.from(new Set(categories));
    const sortedPrs = Array.from(group.prNumbers).sort((a, b) => a - b);
    const leadHighlight = highlights[0].replace(/\.+$/, "");
    const title =
      highlights.length === 1
        ? leadHighlight.slice(0, 72)
        : sortedPrs.length > 0
          ? leadHighlight.slice(0, 64)
          : `Product Updates (${group.date})`;

    const summary =
      highlights.length === 1
        ? `${leadHighlight}.`
        : highlights.length === 2
          ? `${leadHighlight} and ${highlights[1].charAt(0).toLowerCase()}${highlights[1].slice(1).replace(/\.+$/, "")}.`
          : `${leadHighlight}, plus ${highlights.length - 1} additional updates.`;

    rawEntries.push({
      id: `${group.date}-${title}`,
      date: group.date,
      title,
      summary,
      categories: uniqueCats,
      highlights: highlights.slice(0, 6),
      commits: commitShas,
      ...(sortedPrs.length === 1
        ? { prNumber: sortedPrs[0] }
        : sortedPrs.length > 1
          ? { prNumbers: sortedPrs }
          : {}),
    });
  }

  return sanitizeEntries(rawEntries, commits, prMap, existingIds);
}

export function resolveAiConfig(options = {}) {
  if (options.apiKey !== undefined) {
    const key = String(options.apiKey || "").trim();
    if (!key) return null;
    const model =
      options.model ??
      (process.env.CHANGELOG_MODEL || PROVIDER_DEFAULTS.gemini.model);
    const inferredProvider = /^gemini-/i.test(model)
      ? "gemini"
      : /^(?:llama|mixtral|qwen|deepseek)/i.test(model)
        ? "groq"
        : "openai";
    return {
      provider: inferredProvider,
      apiKey: key,
      apiUrl:
        options.apiUrl ??
        (process.env.CHANGELOG_API_URL ||
          PROVIDER_DEFAULTS[inferredProvider].apiUrl),
      model,
    };
  }

  const customKey = process.env.CHANGELOG_AI_KEY?.trim();
  if (customKey) {
    const model =
      options.model ??
      (process.env.CHANGELOG_MODEL || PROVIDER_DEFAULTS.openai.model);
    const inferredProvider = /^gemini-/i.test(model) ? "gemini" : "openai";
    return {
      provider: inferredProvider,
      apiKey: customKey,
      apiUrl:
        options.apiUrl ??
        (process.env.CHANGELOG_API_URL ||
          PROVIDER_DEFAULTS[inferredProvider].apiUrl),
      model,
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: "gemini",
      apiKey: geminiKey,
      apiUrl:
        options.apiUrl ??
        (process.env.CHANGELOG_API_URL || PROVIDER_DEFAULTS.gemini.apiUrl),
      model:
        options.model ??
        (process.env.CHANGELOG_MODEL || PROVIDER_DEFAULTS.gemini.model),
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      provider: "groq",
      apiKey: groqKey,
      apiUrl:
        options.apiUrl ??
        (process.env.CHANGELOG_API_URL || PROVIDER_DEFAULTS.groq.apiUrl),
      model:
        options.model ??
        (process.env.CHANGELOG_MODEL || PROVIDER_DEFAULTS.groq.model),
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    return {
      provider: "openai",
      apiKey: openaiKey,
      apiUrl:
        options.apiUrl ??
        (process.env.CHANGELOG_API_URL || PROVIDER_DEFAULTS.openai.apiUrl),
      model:
        options.model ??
        (process.env.CHANGELOG_MODEL || PROVIDER_DEFAULTS.openai.model),
    };
  }

  return null;
}

export async function generateAiEntries(commits, prMap, options = {}) {
  const resolved = resolveAiConfig(options);
  if (!resolved) {
    throw new Error(
      "Missing AI API key (set GEMINI_API_KEY, GROQ_API_KEY, OPENAI_API_KEY, or CHANGELOG_AI_KEY)."
    );
  }

  const { apiKey, apiUrl, model } = resolved;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const retryDelayMs = options.retryDelayMs ?? 3000;
  const maxRetries = options.maxRetries ?? 1;

  const commitText = buildBoundedCommitText(commits, 12000);

  const prContextLines = [];
  for (const [prNum, shas] of prMap.entries()) {
    prContextLines.push(`PR #${prNum}: commits [${[...shas].join(", ")}]`);
  }

  const commitDates = new Set(commits.map((c) => c.date));
  const sameDayExisting = Array.isArray(options.existingEntries)
    ? options.existingEntries.filter((entry) => commitDates.has(entry.date))
    : [];

  const systemPrompt = [
    "You write concise, factual product changelog entries for LaunchDB (a SaaS launchpad and directory explorer).",
    "Group commits strictly by calendar date into AT MOST ONE unified entry per date (YYYY-MM-DD), ordered newest-first. Never output two entries with the same date.",
    "If existing changelog entries are provided for a date below, write ONE refreshed entry that cohesively merges the earlier same-day highlights with the new commits cleanly without duplicate bullets.",
    "Write strictly in factual past-tense release-note style (start summaries and bullets with concrete past-tense verbs like Added, Fixed, Updated, Improved, Launched, Removed, Built, Displayed).",
    'NEVER use marketing hype, exclamation marks, emojis, first-person promos ("We are excited", "Introducing"), or imperative CTA openers ("Explore...", "Enjoy...", "View...", "Try..."). Use clean noun-phrase titles (e.g. "Changelog Timeline & Filtering").',
    'Valid category strings are ONLY "feature", "improvement", and "fix" (never invent other category names, and omit singular "category").',
    'If a day combines features, improvements, and/or fixes, include all applicable values in "categories" (e.g. ["feature", "fix"]).',
    "Translate developer jargon and file edits into plain English focused on what users experience.",
    "Avoid internal file paths, variable names, and em-dashes.",
    'If all commits in the batch are strictly internal refactors, linting, tests, or repo maintenance with zero user-visible impact, return { "entries": [] }.',
    "Return ONLY valid JSON matching this exact schema:",
    '{ "entries": [ { "id": "YYYY-MM-DD-short-slug", "date": "YYYY-MM-DD", "title": "Changelog Timeline & Category Filters", "summary": "Launched the changelog timeline page with category filtering, automated updates, and multi-PR support.", "categories": ["feature", "fix"], "highlights": ["Added a dedicated changelog page with feature, improvement, and fix filters.", "Fixed mobile header spacing and badge alignment."], "commits": ["abc1234"], "prNumbers": [16] } ] }',
    "Copy short commit SHAs verbatim from the prompt and never invent SHAs. Include prNumbers ONLY for matching PR numbers listed in the prompt for those commits; otherwise omit prNumber/prNumbers.",
  ].join("\n");

  const userPrompt = [
    prContextLines.length > 0
      ? `Associated merged PRs:\n${prContextLines.join("\n")}`
      : "No merged PR numbers detected.",
    ...(sameDayExisting.length > 0
      ? [
          "",
          "Existing same-day entries to merge into (preserve cohesive earlier highlights alongside new changes):",
          JSON.stringify(
            sameDayExisting.map((e) => ({
              date: e.date,
              title: e.title,
              summary: e.summary,
              categories: e.categories,
              highlights: e.highlights,
            }))
          ),
        ]
      : []),
    "",
    "Commits to summarize:",
    commitText,
  ].join("\n");

  const useJsonMode = /(?:^gemini-|^openai\/|gpt-)/i.test(model);
  const makeRequestBody = (withJsonFormat) =>
    JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.3,
      max_tokens: 4096,
      ...(withJsonFormat ? { response_format: { type: "json_object" } } : {}),
    });

  let response = await fetchWithRetry(
    apiUrl,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: makeRequestBody(useJsonMode),
    },
    maxRetries,
    fetchImpl,
    retryDelayMs
  );

  if (!response.ok) {
    const errText = await response.text();
    if (
      useJsonMode &&
      response.status === 400 &&
      /response_format/i.test(errText)
    ) {
      response = await fetchWithRetry(
        apiUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: makeRequestBody(false),
        },
        maxRetries,
        fetchImpl,
        retryDelayMs
      );
      if (!response.ok) {
        const retryErrText = await response.text();
        throw new Error(`AI API error (${response.status}): ${retryErrText}`);
      }
    } else {
      throw new Error(`AI API error (${response.status}): ${errText}`);
    }
  }

  const rawResponseText = await response.text();
  let payload;
  try {
    payload = JSON.parse(rawResponseText);
  } catch {
    throw new Error(
      `AI API returned non-JSON response (${response.status}): ${rawResponseText.slice(0, 160)}`
    );
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("AI API returned an empty message.");
  }

  return extractJsonObject(content);
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  const fromFlagIndex = process.argv.indexOf("--from");
  const fromOverride =
    fromFlagIndex !== -1 ? process.argv[fromFlagIndex + 1] : null;
  const changelog = JSON.parse(fs.readFileSync(CHANGELOG_PATH, "utf8"));
  const headSha = runGit(["rev-parse", "HEAD"]);
  const baseCommit = fromOverride || changelog.lastProcessedCommit;

  if (!fromOverride && headSha === baseCommit) {
    console.log("HEAD matches lastProcessedCommit. Nothing to update.");
    return;
  }

  const { prMap, commits } = collectNewCommits(baseCommit);

  if (commits.length === 0) {
    console.log("No new user-facing commits found. Skipping changelog update.");
    return;
  }

  console.log(`Found ${commits.length} commit(s) to summarize:`);
  for (const c of commits) {
    console.log(`- ${c.shortSha} (${c.date}): ${c.subject}`);
  }
  if (prMap.size > 0) {
    console.log("Detected PRs:", [...prMap.keys()].join(", "));
  }

  const aiConfig = resolveAiConfig();

  if (isDryRun) {
    console.log(
      aiConfig
        ? `Dry run complete (${aiConfig.provider}: ${aiConfig.model}); skipping AI call and file write.`
        : "Dry run complete (no AI key configured; would use deterministic fallback)."
    );
    return;
  }

  const existingIds = new Set(changelog.entries.map((entry) => entry.id));
  let newEntries;
  let usedAiWithSameDayContext = false;

  if (!aiConfig) {
    console.log(
      "No AI API key configured; generating changelog entries from commit & PR metadata."
    );
    newEntries = generateFallbackEntries(commits, prMap, existingIds);
  } else {
    try {
      const aiResult = await generateAiEntries(commits, prMap, {
        ...aiConfig,
        existingEntries: changelog.entries,
      });
      const rawEntries = Array.isArray(aiResult) ? aiResult : aiResult?.entries;

      if (Array.isArray(rawEntries) && rawEntries.length === 0) {
        const advanced = {
          lastProcessedCommit: headSha,
          updatedAt: new Date().toISOString(),
          entries: changelog.entries,
        };
        fs.writeFileSync(
          CHANGELOG_PATH,
          JSON.stringify(advanced, null, 2) + "\n",
          "utf8"
        );
        console.log(
          `AI found no user-facing changes; advanced lastProcessedCommit to ${headSha}.`
        );
        return;
      }

      newEntries = sanitizeEntries(
        rawEntries,
        commits,
        prMap,
        existingIds
      );
      usedAiWithSameDayContext = true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const isAuthFailure = /AI API error \((401|403)\)/.test(msg);
      if (process.env.CHANGELOG_ALLOW_FALLBACK === "true" && !isAuthFailure) {
        console.warn(
          `AI generation failed (${msg}); falling back to deterministic commit summary.`
        );
        newEntries = generateFallbackEntries(commits, prMap, existingIds);
      } else {
        throw error;
      }
    }
  }

  const updated = {
    lastProcessedCommit: headSha,
    updatedAt: new Date().toISOString(),
    entries: mergeChangelogEntries(newEntries, changelog.entries, {
      preferIncomingCopy: usedAiWithSameDayContext,
    }),
  };

  fs.writeFileSync(
    CHANGELOG_PATH,
    JSON.stringify(updated, null, 2) + "\n",
    "utf8"
  );
  console.log(
    `Processed ${newEntries.length} date update(s) and updated lastProcessedCommit to ${headSha}.`
  );
}

const isMainModule =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMainModule) {
  main().catch((error) => {
    console.error("Failed to update changelog:", error);
    process.exit(1);
  });
}
