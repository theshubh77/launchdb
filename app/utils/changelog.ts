export type ChangelogCategory = "feature" | "improvement" | "fix";

export interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  summary: string;
  categories?: ChangelogCategory[];
  category?: ChangelogCategory;
  highlights: string[];
  commits: string[];
  prNumber?: number;
  prNumbers?: number[];
}

export interface ChangelogData {
  lastProcessedCommit: string;
  updatedAt: string;
  entries: ChangelogEntry[];
}

export const CHANGELOG_CATEGORIES: readonly ChangelogCategory[] = [
  "feature",
  "improvement",
  "fix",
] as const;

export const CHANGELOG_CATEGORY_META: Record<
  ChangelogCategory,
  { label: string; pluralLabel: string }
> = {
  feature: { label: "Feature", pluralLabel: "Features" },
  improvement: { label: "Improvement", pluralLabel: "Improvements" },
  fix: { label: "Fix", pluralLabel: "Fixes" },
};

export function isValidChangelogCategory(
  value: string | null | undefined
): value is ChangelogCategory {
  return (
    typeof value === "string" &&
    (CHANGELOG_CATEGORIES as readonly string[]).includes(value)
  );
}

/**
 * Normalizes an entry's categories list, supporting both multi-category arrays
 * and legacy single-category objects.
 */
export function getEntryCategories(entry: ChangelogEntry): ChangelogCategory[] {
  if (Array.isArray(entry.categories) && entry.categories.length > 0) {
    const valid = entry.categories.filter((cat): cat is ChangelogCategory =>
      isValidChangelogCategory(cat)
    );
    if (valid.length > 0) {
      return Array.from(new Set(valid));
    }
  }

  if (isValidChangelogCategory(entry.category)) {
    return [entry.category];
  }

  return ["improvement"];
}

/**
 * Normalizes an entry's associated PR numbers, supporting both single `prNumber`
 * and multi-PR `prNumbers` arrays.
 */
export function getEntryPrNumbers(entry: ChangelogEntry): number[] {
  const prs = new Set<number>();

  if (Array.isArray(entry.prNumbers)) {
    for (const pr of entry.prNumbers) {
      if (Number.isInteger(pr) && pr > 0) {
        prs.add(pr);
      }
    }
  }

  if (Number.isInteger(entry.prNumber) && (entry.prNumber as number) > 0) {
    prs.add(entry.prNumber as number);
  }

  return Array.from(prs).sort((a, b) => a - b);
}

/**
 * Formats an ISO YYYY-MM-DD date string into a readable display date (e.g. "Nov 30, 2026").
 */
export function formatChangelogDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;

  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return isoDate;
  }

  const date = new Date(Date.UTC(year, month, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    return isoDate;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Counts total entries and entries matching each changelog category.
 */
export function getCategoryCounts(entries: ChangelogEntry[]) {
  const counts: Record<"all" | ChangelogCategory, number> = {
    all: entries.length,
    feature: 0,
    improvement: 0,
    fix: 0,
  };

  for (const entry of entries) {
    for (const cat of getEntryCategories(entry)) {
      counts[cat]++;
    }
  }

  return counts;
}

/**
 * Filters changelog entries by category, matching entries that include the category.
 */
export function filterChangelogEntries(
  entries: ChangelogEntry[],
  categoryFilter: "all" | ChangelogCategory
): ChangelogEntry[] {
  if (categoryFilter === "all") return entries;
  return entries.filter((entry) =>
    getEntryCategories(entry).includes(categoryFilter)
  );
}

/**
 * Determines whether a fetched remote changelog payload is strictly newer than the bundled snapshot.
 */
export function shouldUseRemoteChangelog(
  remote: Partial<ChangelogData> | null | undefined,
  local: ChangelogData
): remote is ChangelogData {
  if (!remote || !Array.isArray(remote.entries) || remote.entries.length === 0) {
    return false;
  }

  const parsedRemote = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
  const parsedLocal = local.updatedAt ? Date.parse(local.updatedAt) : 0;
  const remoteTime = Number.isFinite(parsedRemote) ? parsedRemote : 0;
  const localTime = Number.isFinite(parsedLocal) ? parsedLocal : 0;

  return (
    remoteTime > localTime ||
    (remoteTime === localTime && remote.entries.length > local.entries.length)
  );
}
