export interface DirectoryItem {
  id: number;
  name: string;
  description: string;
  submission_link: string;
  domain_rating?: number | null;
  dr_last_updated?: string | null;
}

export type PlatformType = "web" | "reddit" | "x" | "facebook" | "github";
export type PlatformFilter = "all" | PlatformType;
export type DrFilter = "all" | "70plus" | "50plus" | "30plus" | "under30";
export type SortOption =
  | "curated"
  | "dr-desc"
  | "dr-asc"
  | "name-asc"
  | "name-desc"
  | "newest";

export const PLATFORM_FILTERS: readonly PlatformFilter[] = [
  "all",
  "web",
  "reddit",
  "x",
  "facebook",
  "github",
] as const;

export const DR_FILTER_OPTIONS: ReadonlyArray<{
  value: DrFilter;
  label: string;
  shortLabel: string;
}> = [
  { value: "all", label: "All DR", shortLabel: "All DR" },
  { value: "70plus", label: "DR 70+ (High Authority)", shortLabel: "DR 70+" },
  { value: "50plus", label: "DR 50+ (Strong)", shortLabel: "DR 50+" },
  { value: "30plus", label: "DR 30+ (Medium+)", shortLabel: "DR 30+" },
  { value: "under30", label: "DR < 30 (Emerging)", shortLabel: "DR < 30" },
];

export const SORT_OPTIONS: ReadonlyArray<{
  value: SortOption;
  label: string;
  shortLabel: string;
}> = [
  { value: "curated", label: "Curated (Default)", shortLabel: "Curated" },
  { value: "dr-desc", label: "Highest DR", shortLabel: "Highest DR" },
  { value: "dr-asc", label: "Lowest DR", shortLabel: "Lowest DR" },
  { value: "name-asc", label: "Name (A → Z)", shortLabel: "Name (A–Z)" },
  { value: "name-desc", label: "Name (Z → A)", shortLabel: "Name (Z–A)" },
  { value: "newest", label: "Newest Added", shortLabel: "Newest" },
];

/**
 * Classifies a directory into its platform category using name prefixes and URL patterns.
 */
export function getPlatformType(name: string, link: string): PlatformType {
  const nameLower = name.toLowerCase();
  const linkLower = link.toLowerCase();

  if (
    nameLower.startsWith("r/") ||
    /(?:^|[^a-z0-9-])reddit\.com(?:\/|\?|#|:|$)/i.test(linkLower)
  ) {
    return "reddit";
  }
  if (
    nameLower.startsWith("x/") ||
    /(?:^|[^a-z0-9-])(?:x|twitter)\.com(?:\/|\?|#|:|$)/i.test(linkLower)
  ) {
    return "x";
  }
  if (
    nameLower.startsWith("fb/") ||
    /(?:^|[^a-z0-9-])(?:facebook|fb)\.com(?:\/|\?|#|:|$)/i.test(linkLower)
  ) {
    return "facebook";
  }
  if (
    nameLower.startsWith("gh/") ||
    /(?:^|[^a-z0-9-])github\.com(?:\/|\?|#|:|$)/i.test(linkLower)
  ) {
    return "github";
  }
  return "web";
}

/**
 * Strips platform prefix markers (r/, fb/, gh/, x/) from a directory name for display and sorting.
 */
export function cleanDirectoryName(name: string): string {
  return name.replace(/^(r\/|fb\/|gh\/|x\/)/i, "");
}

/**
 * Checks whether a directory's domain rating matches the selected DR filter bucket.
 * Items with null/missing DR are only included when the filter is "all".
 */
export function matchesDrFilter(
  domainRating: number | null | undefined,
  drFilter: DrFilter
): boolean {
  if (drFilter === "all") return true;
  if (typeof domainRating !== "number" || Number.isNaN(domainRating)) {
    return false;
  }

  switch (drFilter) {
    case "70plus":
      return domainRating >= 70;
    case "50plus":
      return domainRating >= 50;
    case "30plus":
      return domainRating >= 30;
    case "under30":
      return domainRating < 30;
  }
}

/**
 * Returns a sorted copy of directory items according to the chosen sort order.
 * Numeric DR values (including 0) always rank ahead of null/missing DR values when sorting by DR.
 */
export function sortDirectories(
  items: DirectoryItem[],
  sortBy: SortOption
): DirectoryItem[] {
  const sorted = [...items];

  switch (sortBy) {
    case "curated":
      return sorted.sort((a, b) => a.id - b.id);
    case "newest":
      return sorted.sort((a, b) => b.id - a.id);
    case "name-asc":
      return sorted.sort((a, b) => {
        const cmp = cleanDirectoryName(a.name).localeCompare(
          cleanDirectoryName(b.name),
          undefined,
          { sensitivity: "base" }
        );
        return cmp !== 0 ? cmp : a.id - b.id;
      });
    case "name-desc":
      return sorted.sort((a, b) => {
        const cmp = cleanDirectoryName(b.name).localeCompare(
          cleanDirectoryName(a.name),
          undefined,
          { sensitivity: "base" }
        );
        return cmp !== 0 ? cmp : a.id - b.id;
      });
    case "dr-desc":
    case "dr-asc":
      return sorted.sort((a, b) => {
        const hasDrA =
          typeof a.domain_rating === "number" && !Number.isNaN(a.domain_rating);
        const hasDrB =
          typeof b.domain_rating === "number" && !Number.isNaN(b.domain_rating);

        if (hasDrA !== hasDrB) {
          return hasDrA ? -1 : 1;
        }
        if (hasDrA && hasDrB && a.domain_rating !== b.domain_rating) {
          return sortBy === "dr-desc"
            ? b.domain_rating! - a.domain_rating!
            : a.domain_rating! - b.domain_rating!;
        }
        return a.id - b.id;
      });
  }
}

export function isValidPlatformFilter(value: string | null): value is PlatformFilter {
  return value !== null && (PLATFORM_FILTERS as readonly string[]).includes(value);
}

export function isValidDrFilter(value: string | null): value is DrFilter {
  return (
    value !== null &&
    DR_FILTER_OPTIONS.some((option) => option.value === value)
  );
}

export function isValidSortOption(value: string | null): value is SortOption {
  return (
    value !== null && SORT_OPTIONS.some((option) => option.value === value)
  );
}
