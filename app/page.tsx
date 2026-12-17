"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from "react";
import Script from "next/script";
import { z } from "zod";
import { 
  MagnifyingGlass, 
  GithubLogo, 
  RedditLogo, 
  XLogo, 
  FacebookLogo, 
  Globe, 
  RocketLaunch,
  ListPlus,
  SmileyXEyes,
  Lightning,
  X,
  Plus,
  CaretUp,
  CaretDown,
  Spinner,
  Bug,
  CheckCircle,
  Sparkle,
  Funnel,
  ArrowsDownUp,
  Check,
  ArrowCounterClockwise,
  SlidersHorizontal,
  SquaresFour
} from "@phosphor-icons/react";
import DirectoryCard from "../components/DirectoryCard";
import SiteNav from "../components/SiteNav";
import SiteFooter from "../components/SiteFooter";
import GenerateDescriptionModal, {
  type RejectedLinkEntry,
} from "../components/GenerateDescriptionModal";
import VerificationStepper, {
  createVerificationSteps,
  createStepsForFailedStep,
  findRejectedEntry,
  getRejectionBlockKey,
  type VerificationStepKey,
  type VerificationStepState,
  type StepStatus,
} from "../components/VerificationStepper";
import StarBorder from "../components/StarBorder";
import GlareEffect from "../components/GlareEffect";
import ClickSpark from "../components/ClickSpark";
import fallbackData from "../public/launchdb-fallback.json";
import { addUtmToUrl, removeUtmFromUrl, validateSubmissionUrl } from "./utils/url";
import { readNdjsonStream } from "./utils/ndjson";
import { useTheme } from "./utils/useTheme";
import { useHeroScrollEffect } from "./utils/useHeroScrollEffect";
import { trackEvent } from "./utils/analytics";
import {
  type DirectoryItem,
  type PlatformType,
  type PlatformFilter,
  type DrFilter,
  type SortOption,
  DR_FILTER_OPTIONS,
  SORT_OPTIONS,
  getPlatformType,
  cleanDirectoryName,
  matchesDrFilter,
  sortDirectories,
  isValidPlatformFilter,
  isValidDrFilter,
  isValidSortOption,
} from "./utils/directory";

const processedFallbackData: DirectoryItem[] = (fallbackData as DirectoryItem[]).map((item) => ({
  ...item,
  submission_link: addUtmToUrl(item.submission_link),
}));

const AUTOMATE_LAUNCH_URL = "https://www.aidirectori.es/pricing?tab=directory-submissions&via=launchdb";

const setCookie = (name: string, value: string, hours: number) => {
  if (typeof window === "undefined") return;
  const date = new Date();
  date.setTime(date.getTime() + hours * 60 * 60 * 1000);
  const expires = "; expires=" + date.toUTCString();
  document.cookie = name + "=" + (value || "") + expires + "; path=/; SameSite=Lax";
};

const getCookie = (name: string): string | null => {
  if (typeof window === "undefined") return null;
  const nameEQ = name + "=";
  const ca = document.cookie.split(";");
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i];
    while (c.charAt(0) === " ") c = c.substring(1, c.length);
    if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
  }
  return null;
};

const SUBMIT_BLOCKING_ERRORS = new Set(["duplicate", "low_dr"]);

const submitDirectorySchema = z.object({
  name: z.string()
    .trim()
    .min(1, "Directory name is required")
    .max(30, "Directory name must be 30 characters or less")
    .refine((val) => !/[\r\n\t]/.test(val), "Directory name must be a single line"),
  description: z.string()
    .trim()
    .min(1, "Description is required")
    .max(140, "Description must be 140 characters or less")
    .refine((val) => !/[\r\n\t]/.test(val), "Description must be a single line"),
  link: z.string()
    .trim()
    .min(1, "Submission link is required")
    .superRefine((val, ctx) => {
      const trimmed = val.trim();
      if (trimmed.length === 0) return; // Skip format validation if empty (handled by min(1))

      const errorMsg = validateSubmissionUrl(trimmed);
      if (errorMsg) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: errorMsg
        });
      }
    }),
  platform: z.enum(["web", "reddit", "x", "facebook", "github"], {
    message: "Invalid platform selected",
  }),
  turnstileToken: z.string().min(1, "Please complete the security check"),
});

const reportBrokenLinkBaseSchema = z.object({
  directoryName: z.string().trim().min(1, "Please select a directory"),
  reason: z.enum(["down_404", "submit_changed", "other"], {
    message: "Invalid reason selected",
  }),
  otherDescription: z.string().trim().max(200, "Description must be 200 characters or less").optional(),
  newSubmitLink: z.string().trim().optional().superRefine((val, ctx) => {
    if (!val) return;
    const errorMsg = validateSubmissionUrl(val);
    if (errorMsg) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: errorMsg
      });
    }
  }),
  turnstileToken: z.string().min(1, "Please complete the security check"),
});

const reportBrokenLinkSchema = reportBrokenLinkBaseSchema.refine((data) => {
  if (data.reason === "other" && (!data.otherDescription || data.otherDescription.trim() === "")) {
    return false;
  }
  return true;
}, {
  message: "Please specify the other reason",
  path: ["otherDescription"],
});

const HINT_NAMES = [
  "Product Hunt",
  "BetaList",
  "SaaSHub",
  "AlternativeTo",
  "Uneed",
  "Indie Hackers",
  "Peerlist Launchpad",
  "DEV Community",
  "Hacker News",
  "There's An AI For That"
];

const PLATFORM_SEARCH_LABELS: Record<PlatformType, string> = {
  web: "web directories",
  reddit: "subreddits",
  x: "X (Twitter) communities",
  facebook: "Facebook groups",
  github: "GitHub repositories",
};

const SEARCH_PLACEHOLDER_ITEMS = [
  PLATFORM_SEARCH_LABELS.web,
  PLATFORM_SEARCH_LABELS.reddit,
  PLATFORM_SEARCH_LABELS.x,
  PLATFORM_SEARCH_LABELS.facebook,
  PLATFORM_SEARCH_LABELS.github,
];

const AI_CALLOUT_STORAGE_KEY = "launchdb_ai_callout_dismissed";
const AI_CALLOUT_CHANGE_EVENT = "launchdb-ai-callout-change";

function subscribeAiCallout(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(AI_CALLOUT_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(AI_CALLOUT_CHANGE_EVENT, callback);
  };
}

function getClientAiCalloutDismissed(): boolean {
  try {
    return localStorage.getItem(AI_CALLOUT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getServerAiCalloutDismissed(): boolean {
  return true;
}

export default function Home() {
  const [allData, setAllData] = useState<DirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [search, setSearch] = useState("");
  const [searchPlaceholderState, setSearchPlaceholderState] = useState<{
    currentText: string;
    previousText: string | null;
    tick: number;
    allIndex: number;
  }>({
    currentText: SEARCH_PLACEHOLDER_ITEMS[0],
    previousText: null,
    tick: 0,
    allIndex: 0,
  });
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>("all");
  const [drFilter, setDrFilter] = useState<DrFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("curated");
  const [isDrDropdownOpen, setIsDrDropdownOpen] = useState(false);
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState(false);
  const [isMobileFilterModalOpen, setIsMobileFilterModalOpen] = useState(false);
  const drDropdownRef = useRef<HTMLDivElement>(null);
  const sortDropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const hasHydratedQueryRef = useRef(false);
  const [visibleCount, setVisibleCount] = useState(24);
  const { theme, mounted, toggleTheme } = useTheme();
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isForceMobile, setIsForceMobile] = useState(false);
  const desktopMinWidthRef = useRef<number>(0);
  const { heroRef, showBackToTop } = useHeroScrollEffect<HTMLElement>();
  const [isSticky, setIsSticky] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const modalContentRef = useRef<HTMLDivElement>(null);

  // Promo popup states
  const [showPromoPopup, setShowPromoPopup] = useState(false);
  const [hasPromoTriggered, setHasPromoTriggered] = useState(false);

  // Time fallback: show after 45 seconds of page explore time
  useEffect(() => {
    const isDismissed = getCookie("launchdb_promo_dismissed");
    if (isDismissed || hasPromoTriggered) return;

    const timer = setTimeout(() => {
      setShowPromoPopup(true);
      setHasPromoTriggered(true);
    }, 45000);

    return () => clearTimeout(timer);
  }, [hasPromoTriggered]);

  const handleClosePromo = () => {
    setCookie("launchdb_promo_dismissed", "true", 5);
    setShowPromoPopup(false);
  };

  const handleCtaPromo = () => {
    setCookie("launchdb_promo_dismissed", "true", 5);
    setShowPromoPopup(false);
    window.open(AUTOMATE_LAUNCH_URL, "_blank", "noopener,noreferrer");
  };

  // Bottom-Left Affiliate Strip states
  const [showBottomStrip, setShowBottomStrip] = useState(false);
  const stripTimerRef = useRef<NodeJS.Timeout | null>(null);

  const startStripTimer = (delayMs: number) => {
    if (stripTimerRef.current) clearTimeout(stripTimerRef.current);
    stripTimerRef.current = setTimeout(() => {
      setShowBottomStrip(true);
    }, delayMs);
  };

  useEffect(() => {
    // Start initial timer: show after 20 seconds
    startStripTimer(20000);

    return () => {
      if (stripTimerRef.current) clearTimeout(stripTimerRef.current);
    };
  }, []);

  const handleCloseBottomStrip = () => {
    setShowBottomStrip(false);
    // Re-trigger/show again after 60 seconds
    startStripTimer(60000);
  };

  const handleCtaBottomStrip = () => {
    setShowBottomStrip(false);
    window.open(AUTOMATE_LAUNCH_URL, "_blank", "noopener,noreferrer");
    // Re-trigger/show again after 120 seconds since they already interacted
    startStripTimer(120000);
  };

  // IntersectionObserver to detect when the controls wrapper becomes sticky
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsSticky(!entry.isIntersecting);
      },
      {
        threshold: [0],
        rootMargin: "-1px 0px 0px 0px", // triggers exactly when sentinel scrolls out of view at top of viewport
      }
    );

    observer.observe(sentinel);
    return () => {
      observer.unobserve(sentinel);
    };
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  // Dynamic count formatting
  const formattedCount = useMemo(() => {
    const count = allData.length > 0 ? allData.length : processedFallbackData.length;
    if (count < 50) return `${count}`;
    return `${Math.floor(count / 50) * 50}+`;
  }, [allData]);

  // Resolve placeholders/hints from the JSON dataset in real-time by matching name
  const hintData = useMemo(() => {
    const dataset = allData.length > 0 ? allData : processedFallbackData;
    return HINT_NAMES.map((name) => {
      const matched = dataset.find((item) => item.name.toLowerCase() === name.toLowerCase());
      return {
        name: matched?.name || name,
        description: matched?.description || "Suggest a new directory tool...",
        link: matched?.submission_link ? removeUtmFromUrl(matched.submission_link) : "https://example.com"
      };
    });
  }, [allData]);

  // Submit Directory Modal State
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const aiCalloutDismissed = useSyncExternalStore(
    subscribeAiCallout,
    getClientAiCalloutDismissed,
    getServerAiCalloutDismissed
  );
  const [sessionAiCalloutDismissed, setSessionAiCalloutDismissed] = useState(false);
  const [rejectedAiLinks, setRejectedAiLinks] = useState<Record<string, RejectedLinkEntry>>({});

  const dismissAiCallout = useCallback((notifyAnalytics = true) => {
    setSessionAiCalloutDismissed(true);
    try {
      localStorage.setItem(AI_CALLOUT_STORAGE_KEY, "1");
    } catch {
      // Ignore storage restrictions cleanly
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(AI_CALLOUT_CHANGE_EVENT));
    }
    if (notifyAnalytics) {
      trackEvent("ai_callout_dismissed");
    }
  }, []);
  
  // Form type: submit directory vs report broken link
  const [formType, setFormType] = useState<"submit" | "report">("submit");

  // Submit form fields
  const [newDirName, setNewDirName] = useState("");
  const [newDirDesc, setNewDirDesc] = useState("");
  const [newDirLink, setNewDirLink] = useState("");
  const [newDirPlatform, setNewDirPlatform] = useState<"web" | "reddit" | "x" | "facebook" | "github">("web");

  // Report form fields
  const [reportDirName, setReportDirName] = useState("");
  const [reportReason, setReportReason] = useState<"down_404" | "submit_changed" | "other">("down_404");
  const [reportOtherText, setReportOtherText] = useState("");
  const [reportNewLink, setReportNewLink] = useState("");

  const [formErrors, setFormErrors] = useState<{ 
    name?: string; 
    description?: string; 
    link?: string; 
    directoryName?: string;
    otherDescription?: string;
    newSubmitLink?: string;
    turnstile?: string 
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const showAiCallout =
    !aiCalloutDismissed &&
    !sessionAiCalloutDismissed &&
    formType === "submit" &&
    !isSubmitting;
  const [hasSubmitVerificationStarted, setHasSubmitVerificationStarted] = useState(false);
  const [submitVerificationSteps, setSubmitVerificationSteps] = useState<VerificationStepState[]>(
    () => createVerificationSteps("submitting_directory")
  );
  const [submitStepperError, setSubmitStepperError] = useState<string | null>(null);
  const submitAbortRef = useRef<AbortController | null>(null);
  const submitSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitMountedRef = useRef(true);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [isTurnstileLoading, setIsTurnstileLoading] = useState(true);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const [submitStatus, setSubmitStatus] = useState<{
    success: boolean | null;
    message: string;
    issueUrl?: string;
    issueNumber?: number;
  }>({
    success: null,
    message: "",
  });

  const currentSubmitRejectedMatch = useMemo(() => {
    const trimmed = newDirLink.trim();
    if (!trimmed) return null;
    return findRejectedEntry(trimmed, rejectedAiLinks, SUBMIT_BLOCKING_ERRORS);
  }, [newDirLink, rejectedAiLinks]);

  const displayedSubmitSteps = useMemo(() => {
    if (hasSubmitVerificationStarted) return submitVerificationSteps;
    if (currentSubmitRejectedMatch) {
      return createStepsForFailedStep("submitting_directory", currentSubmitRejectedMatch.step);
    }
    return createVerificationSteps("submitting_directory");
  }, [hasSubmitVerificationStarted, submitVerificationSteps, currentSubmitRejectedMatch]);

  const displayedSubmitShowStepper =
    hasSubmitVerificationStarted || Boolean(currentSubmitRejectedMatch);
  const displayedSubmitError = submitStepperError || currentSubmitRejectedMatch?.message || null;

  useEffect(() => {
    submitMountedRef.current = true;
    return () => {
      submitMountedRef.current = false;
      submitAbortRef.current?.abort();
      if (submitSuccessTimerRef.current) {
        clearTimeout(submitSuccessTimerRef.current);
      }
    };
  }, []);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [dropdownSearch, setDropdownSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Sorted list of directory names for report broken link dropdown
  const sortedDirectories = useMemo(() => {
    const dataset = allData.length > 0 ? allData : processedFallbackData;
    return sortDirectories(dataset, "name-asc");
  }, [allData]);

  // Filtered directories for dropdown search
  const filteredDropdownDirs = useMemo(() => {
    if (!dropdownSearch.trim()) return sortedDirectories;
    const searchLower = dropdownSearch.trim().toLowerCase();
    return sortedDirectories.filter((dir) => {
      const cleanName = cleanDirectoryName(dir.name).toLowerCase();
      return cleanName.includes(searchLower);
    });
  }, [sortedDirectories, dropdownSearch]);

  const [currentHintIndex, setCurrentHintIndex] = useState(0);
  const [isPlaceholderFaded, setIsPlaceholderFaded] = useState(false);

  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Hydrate modal & filter/sort state from URL query parameters on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.has("submit")) {
        setIsSubmitModalOpen(true);
        setFormType("submit");
      } else if (params.has("report")) {
        setIsSubmitModalOpen(true);
        setFormType("report");
      }

      const querySearch = params.get("q");
      if (querySearch) {
        setSearch(querySearch);
        setIsMobileSearchOpen(true);
      }

      const queryPlatform = params.get("platform");
      if (isValidPlatformFilter(queryPlatform)) {
        setPlatformFilter(queryPlatform);
        if (queryPlatform !== "all") {
          setSearchPlaceholderState({
            currentText: PLATFORM_SEARCH_LABELS[queryPlatform],
            previousText: null,
            tick: 0,
            allIndex: 0,
          });
        }
      }

      const queryDr = params.get("dr");
      if (isValidDrFilter(queryDr)) {
        setDrFilter(queryDr);
      }

      const querySort = params.get("sort");
      if (isValidSortOption(querySort)) {
        setSortBy(querySort);
      }

      hasHydratedQueryRef.current = true;
    }
  }, []);

  // Sync active search, filters, and sort order to URL query parameters
  useEffect(() => {
    if (typeof window === "undefined" || !hasHydratedQueryRef.current) return;

    const url = new URL(window.location.href);
    const trimmedSearch = search.trim();

    if (trimmedSearch) {
      url.searchParams.set("q", trimmedSearch);
    } else {
      url.searchParams.delete("q");
    }

    if (platformFilter !== "all") {
      url.searchParams.set("platform", platformFilter);
    } else {
      url.searchParams.delete("platform");
    }

    if (drFilter !== "all") {
      url.searchParams.set("dr", drFilter);
    } else {
      url.searchParams.delete("dr");
    }

    if (sortBy !== "curated") {
      url.searchParams.set("sort", sortBy);
    } else {
      url.searchParams.delete("sort");
    }

    const nextRelativeUrl = url.pathname + url.search + url.hash;
    const currentRelativeUrl =
      window.location.pathname + window.location.search + window.location.hash;
    if (nextRelativeUrl !== currentRelativeUrl) {
      window.history.replaceState({}, "", nextRelativeUrl);
    }
  }, [search, platformFilter, drFilter, sortBy]);

  const isSearchEmpty = search.length === 0;

  // Cycle search bar placeholder text with a swipe-up transition on a fixed interval when "All" is selected
  useEffect(() => {
    if (!isSearchEmpty || platformFilter !== "all") return;

    const interval = setInterval(() => {
      setSearchPlaceholderState((prev) => {
        const nextIndex = (prev.allIndex + 1) % SEARCH_PLACEHOLDER_ITEMS.length;
        return {
          previousText: prev.currentText,
          currentText: SEARCH_PLACEHOLDER_ITEMS[nextIndex],
          tick: prev.tick + 1,
          allIndex: nextIndex,
        };
      });
    }, 2500);

    return () => clearInterval(interval);
  }, [isSearchEmpty, platformFilter]);

  // Placeholders hint rotation interval
  useEffect(() => {
    if (!isSubmitModalOpen) return;

    // Pick a random initial index when modal opens
    const initialIndex = Math.floor(Math.random() * HINT_NAMES.length);
    setCurrentHintIndex(initialIndex);

    const interval = setInterval(() => {
      // 1. Fade out placeholder opacity
      setIsPlaceholderFaded(true);

      // 2. Wait for transition (500ms), then swap and fade back in
      setTimeout(() => {
        setCurrentHintIndex((prev) => {
          let nextIndex = prev;
          while (nextIndex === prev) {
            nextIndex = Math.floor(Math.random() * HINT_NAMES.length);
          }
          return nextIndex;
        });
        setIsPlaceholderFaded(false);
      }, 500);
    }, 5000);

    return () => clearInterval(interval);
  }, [isSubmitModalOpen]);

  // Fetch data on mount
  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        setLoading(true);
        // Try fetching live data from github
        const res = await fetch(
          "https://raw.githubusercontent.com/theshubh77/awesome-saas-directories/master/launchdb.json"
        );
        if (!res.ok) throw new Error("Failed to fetch live repo data");
        const json = await res.json();
        if (active) {
          const processed = json.map((item: DirectoryItem) => ({
            ...item,
            submission_link: addUtmToUrl(item.submission_link)
          }));
          setAllData(processed);
          setFetchError(false);
        }
      } catch (err) {
        console.warn("Live fetch failed, trying local fallback...", err);
        // Fallback to local copy
        try {
          const resFallback = await fetch("/launchdb-fallback.json");
          if (!resFallback.ok) throw new Error("Fallback file fetch failed");
          const jsonFallback = await resFallback.json();
          if (active) {
            const processed = jsonFallback.map((item: DirectoryItem) => ({
              ...item,
              submission_link: addUtmToUrl(item.submission_link)
            }));
            setAllData(processed);
            setFetchError(true);
          }
        } catch (fallbackErr) {
          console.error("Critical: Fallback data failed to load", fallbackErr);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => {
      active = false;
    };
  }, []);

  // Helper to get React Phosphor icon element dynamically
  const getPlatformIcon = (name: string, link: string, size = 16) => {
    const platform = getPlatformType(name, link);
    switch (platform) {
      case "reddit":
        return <RedditLogo size={size} weight="fill" className="custom-select-option-icon reddit" />;
      case "x":
        return <XLogo size={size} weight="bold" className="custom-select-option-icon x" />;
      case "facebook":
        return <FacebookLogo size={size} weight="fill" className="custom-select-option-icon facebook" />;
      case "github":
        return <GithubLogo size={size} weight="fill" className="custom-select-option-icon github" />;
      default:
        return <Globe size={size} weight="bold" className="custom-select-option-icon web" />;
    }
  };

  // Filter by search and platform first so DR counts reflect active search/platform context
  const searchAndPlatformFilteredData = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return allData.filter((item) => {
      const matchSearch =
        !searchLower ||
        item.name.toLowerCase().includes(searchLower) ||
        item.description.toLowerCase().includes(searchLower);

      if (!matchSearch) return false;
      if (platformFilter === "all") return true;

      return getPlatformType(item.name, item.submission_link) === platformFilter;
    });
  }, [allData, search, platformFilter]);

  const drCounts = useMemo(() => {
    const counts: Record<DrFilter, number> = {
      all: searchAndPlatformFilteredData.length,
      "70plus": 0,
      "50plus": 0,
      "30plus": 0,
      under30: 0,
    };

    for (const item of searchAndPlatformFilteredData) {
      if (typeof item.domain_rating !== "number" || Number.isNaN(item.domain_rating)) {
        continue;
      }
      if (item.domain_rating >= 70) counts["70plus"]++;
      if (item.domain_rating >= 50) counts["50plus"]++;
      if (item.domain_rating >= 30) counts["30plus"]++;
      if (item.domain_rating < 30) counts.under30++;
    }

    return counts;
  }, [searchAndPlatformFilteredData]);

  // Apply DR filter and sorting
  const filteredData = useMemo(() => {
    const drFiltered =
      drFilter === "all"
        ? searchAndPlatformFilteredData
        : searchAndPlatformFilteredData.filter((item) =>
            matchesDrFilter(item.domain_rating, drFilter)
          );
    return sortDirectories(drFiltered, sortBy);
  }, [searchAndPlatformFilteredData, drFilter, sortBy]);

  const activeDrOption = useMemo(
    () => DR_FILTER_OPTIONS.find((opt) => opt.value === drFilter) ?? DR_FILTER_OPTIONS[0],
    [drFilter]
  );

  const activeSortOption = useMemo(
    () => SORT_OPTIONS.find((opt) => opt.value === sortBy) ?? SORT_OPTIONS[0],
    [sortBy]
  );

  const activeMobileFilterCount =
    (drFilter !== "all" ? 1 : 0) + (sortBy !== "curated" ? 1 : 0);

  const hasActiveFilters =
    search.trim() !== "" ||
    platformFilter !== "all" ||
    drFilter !== "all" ||
    sortBy !== "curated";

  const transitionPlaceholder = useCallback(
    (
      prev: {
        currentText: string;
        previousText: string | null;
        tick: number;
        allIndex: number;
      },
      nextText: string,
      nextAllIndex: number,
      shouldAnimate: boolean
    ) => {
      if (!shouldAnimate || prev.currentText === nextText) {
        return {
          currentText: nextText,
          previousText: null,
          tick: prev.tick,
          allIndex: nextAllIndex,
        };
      }
      return {
        previousText: prev.currentText,
        currentText: nextText,
        tick: prev.tick + 1,
        allIndex: nextAllIndex,
      };
    },
    []
  );

  const handleSelectPlatform = useCallback(
    (platform: PlatformFilter) => {
      if (platform === platformFilter) return;
      setPlatformFilter(platform);
      trackEvent("filter_changed", { filter_type: "platform", value: platform });
      const nextText =
        platform === "all"
          ? SEARCH_PLACEHOLDER_ITEMS[0]
          : PLATFORM_SEARCH_LABELS[platform];

      setSearchPlaceholderState((prev) =>
        transitionPlaceholder(prev, nextText, 0, isSearchEmpty)
      );
    },
    [platformFilter, isSearchEmpty, transitionPlaceholder]
  );

  const handleSelectDrFilter = useCallback(
    (nextDr: DrFilter) => {
      if (nextDr === drFilter) return;
      setDrFilter(nextDr);
      trackEvent("filter_changed", { filter_type: "dr", value: nextDr });
    },
    [drFilter]
  );

  const handleSelectSort = useCallback(
    (nextSort: SortOption) => {
      if (nextSort === sortBy) return;
      setSortBy(nextSort);
      trackEvent("sort_changed", { value: nextSort });
    },
    [sortBy]
  );

  const openSubmitModal = useCallback(
    (targetFormType: "submit" | "report", source: string) => {
      setIsSubmitModalOpen(true);
      setFormType(targetFormType);
      trackEvent("submission_modal_opened", { form_type: targetFormType, source });
    },
    []
  );

  const openAiModal = useCallback(
    (source: "sparkle_button" | "feature_callout") => {
      setIsAiModalOpen(true);
      trackEvent("ai_generator_opened", {
        source,
        has_directory_name: newDirName.trim() !== "",
      });
    },
    [newDirName]
  );

  const handleResetFilters = useCallback(() => {
    setSearch("");
    setPlatformFilter("all");
    setDrFilter("all");
    setSortBy("curated");
    trackEvent("filters_reset");
    setSearchPlaceholderState((prev) =>
      transitionPlaceholder(prev, SEARCH_PLACEHOLDER_ITEMS[0], 0, isSearchEmpty)
    );
    setIsMobileSearchOpen(false);
    setIsDrDropdownOpen(false);
    setIsSortDropdownOpen(false);
  }, [isSearchEmpty, transitionPlaceholder]);

  // Reset items count when filters/sort change and scroll to top of directory grid if scrolled down
  useEffect(() => {
    setVisibleCount(24);
    if (typeof window !== "undefined" && window.scrollY > 300 && sentinelRef.current) {
      sentinelRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [search, platformFilter, drFilter, sortBy]);

  // Auto-detect platform from submission link
  const detectPlatformFromLink = (link: string): "web" | "reddit" | "x" | "facebook" | "github" => {
    const linkLower = link.trim().toLowerCase();
    if (!linkLower) return "web";
    
    if (/(?:^|[^a-z0-9-])reddit\.com(?:\/|\?|#|:|$)/i.test(linkLower)) return "reddit";
    if (/(?:^|[^a-z0-9-])(?:x|twitter)\.com(?:\/|\?|#|:|$)/i.test(linkLower)) return "x";
    if (/(?:^|[^a-z0-9-])(?:facebook|fb)\.com(?:\/|\?|#|:|$)/i.test(linkLower)) return "facebook";
    if (/(?:^|[^a-z0-9-])github\.com(?:\/|\?|#|:|$)/i.test(linkLower)) return "github";
    
    return "web";
  };

  const resetSubmitVerificationState = useCallback(() => {
    submitAbortRef.current?.abort();
    submitAbortRef.current = null;
    if (submitSuccessTimerRef.current) {
      clearTimeout(submitSuccessTimerRef.current);
      submitSuccessTimerRef.current = null;
    }
    setHasSubmitVerificationStarted(false);
    setSubmitVerificationSteps(createVerificationSteps("submitting_directory"));
    setSubmitStepperError(null);
  }, []);

  const resetModalTurnstileWidget = useCallback(() => {
    setTurnstileToken(null);
    const turnstile = (window as { turnstile?: { reset?: (id: string) => void } }).turnstile;
    if (turnstile && typeof turnstile.reset === "function" && turnstileWidgetIdRef.current) {
      try {
        turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // Ignore reset failures if widget is unmounted
      }
    }
  }, []);

  // Handle link change with auto platform detection and real-time URL validation
  const handleLinkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setNewDirLink(value);
    resetSubmitVerificationState();
    
    const detected = detectPlatformFromLink(value);
    setNewDirPlatform(detected);

    const trimmed = value.trim();
    if (!trimmed) {
      setFormErrors((prev) => ({ ...prev, link: undefined }));
    } else {
      const linkResult = submitDirectorySchema.shape.link.safeParse(trimmed);
      if (!linkResult.success) {
        setFormErrors((prev) => ({
          ...prev,
          link: linkResult.error.issues[0].message
        }));
      } else {
        setFormErrors((prev) => ({ ...prev, link: undefined }));
      }
    }
  };

  // Handle manual platform chip click
  const handlePlatformSelect = (platform: "web" | "reddit" | "x" | "facebook" | "github") => {
    setNewDirPlatform(platform);
  };

  // Handle report link change with real-time URL validation
  const handleReportLinkChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setReportNewLink(value);

    const trimmed = value.trim();
    if (!trimmed) {
      setFormErrors((prev) => ({ ...prev, newSubmitLink: undefined }));
    } else {
      const linkResult = reportBrokenLinkBaseSchema.shape.newSubmitLink.safeParse(trimmed);
      if (!linkResult.success) {
        setFormErrors((prev) => ({
          ...prev,
          newSubmitLink: linkResult.error.issues[0].message
        }));
      } else {
        setFormErrors((prev) => ({ ...prev, newSubmitLink: undefined }));
      }
    }
  };

  // Switch between Submit Directory and Report Broken Link forms
  const handleSwitchFormType = (type: "submit" | "report") => {
    setFormType(type);
    setIsAiModalOpen(false);
    setRejectedAiLinks({});
    resetSubmitVerificationState();
    setFormErrors({});
    setSubmitStatus({ success: null, message: "" });
    setIsDropdownOpen(false);
    setDropdownSearch("");
    setTurnstileToken(null);
    setIsTurnstileLoading(true);
    
    // Reset fields
    setNewDirName("");
    setNewDirDesc("");
    setNewDirLink("");
    setNewDirPlatform("web");
    setReportDirName("");
    setReportReason("down_404");
    setReportOtherText("");
    setReportNewLink("");

    // Update URL query params if present
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("submit") || url.searchParams.has("report")) {
        url.searchParams.delete("submit");
        url.searchParams.delete("report");
        url.searchParams.set(type, "");
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    }

    // Scroll the modal content back to the top
    requestAnimationFrame(() => {
      if (modalContentRef.current) {
        modalContentRef.current.scrollTop = 0;
      }
    });
  };

  // Report form submit handler
  const handleReportBrokenLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const result = reportBrokenLinkSchema.safeParse({
      directoryName: reportDirName,
      reason: reportReason,
      otherDescription: reportOtherText,
      newSubmitLink: reportNewLink,
      turnstileToken: turnstileToken || "",
    });

    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((err) => {
        if (err.path[0]) {
          errors[err.path[0] as string] = err.message;
        }
      });
      setFormErrors(errors);
      return;
    }

    const { directoryName, reason, otherDescription, newSubmitLink, turnstileToken: validatedToken } = result.data;

    setIsSubmitting(true);
    setSubmitStatus({ success: null, message: "" });

    let userValidationError: string | null = null;

      let didSucceed = false;
      try {
        const res = await fetch("/api/report-broken-link", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            directoryName,
            reason,
            otherDescription,
            newSubmitLink,
            turnstileToken: validatedToken,
          }),
        });

        let data: { error?: string; issueUrl?: string; issueNumber?: number } = {};
        try {
          data = await res.json();
        } catch {
          // Fallback for non-JSON responses
        }

        if (!res.ok || !data.issueNumber || !data.issueUrl) {
          if ((res.status === 400 || res.status === 403 || res.status === 429) && data.error) {
            userValidationError = data.error;
          }
          throw new Error(userValidationError || "Something went wrong. Please try again later.");
        }

        didSucceed = true;
        trackEvent("broken_link_reported", {
          directory_name: directoryName,
          reason,
        });
        setSubmitStatus({
          success: true,
          message: "Your report has been submitted successfully!",
          issueUrl: data.issueUrl,
          issueNumber: data.issueNumber,
        });

        // Clear inputs
        setReportDirName("");
        setReportReason("down_404");
        setReportOtherText("");
        setReportNewLink("");
        setFormErrors({});
      } catch (err) {
        console.error("Report error:", err);
        const displayMessage = userValidationError || "Something went wrong. Please try again later.";
        setSubmitStatus({
          success: false,
          message: displayMessage,
        });
      } finally {
        setIsSubmitting(false);
        if (!didSucceed) {
          resetModalTurnstileWidget();
        }
      }
    };

  // Reset form status to submit/report another
  const handleResetForm = () => {
    resetSubmitVerificationState();
    setSubmitStatus({ success: null, message: "" });
    setTurnstileToken(null);
    setIsTurnstileLoading(true);
  };

  // Handle modal close
  const handleCloseModal = () => {
    setIsAiModalOpen(false);
    setRejectedAiLinks({});
    resetSubmitVerificationState();
    setIsSubmitModalOpen(false);
    setFormType("submit");
    setIsDropdownOpen(false);
    setDropdownSearch("");
    setNewDirName("");
    setNewDirDesc("");
    setNewDirLink("");
    setNewDirPlatform("web");
    setReportDirName("");
    setReportReason("down_404");
    setReportOtherText("");
    setReportNewLink("");
    setFormErrors({});
    setIsSubmitting(false);
    setSubmitStatus({ success: null, message: "" });
    setIsTurnstileLoading(true);

    // Remove ?submit or ?report from URL search params if present
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      let updated = false;
      if (url.searchParams.has("submit")) {
        url.searchParams.delete("submit");
        updated = true;
      }
      if (url.searchParams.has("report")) {
        url.searchParams.delete("report");
        updated = true;
      }
      if (updated) {
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    }
  };

  // Prevent page unload/refresh during active submission
  useEffect(() => {
    if (!isSubmitting) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
      return "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isSubmitting]);

  // Scroll lock when modal is open
  useEffect(() => {
    if (isSubmitModalOpen || isMobileFilterModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isSubmitModalOpen, isMobileFilterModalOpen]);

  // Click outside or press Escape to close custom dropdowns and filter popup
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setIsDropdownOpen(false);
      }
      if (drDropdownRef.current && !drDropdownRef.current.contains(target)) {
        setIsDrDropdownOpen(false);
      }
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(target)) {
        setIsSortDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsDropdownOpen(false);
        setIsDrDropdownOpen(false);
        setIsSortDropdownOpen(false);
        setIsMobileFilterModalOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Dynamic wrap detection for the controls panel
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleResize = () => {
      const width = window.innerWidth;

      // If screen width is naturally below 1024px, let standard CSS media queries handle mobile layout
      if (width < 1024) {
        setIsForceMobile(false);
        desktopMinWidthRef.current = 0;
        return;
      }

      // If we are currently forcing mobile layout, check if window width has grown past the overflow point + buffer
      if (isForceMobile) {
        if (desktopMinWidthRef.current > 0 && width > desktopMinWidthRef.current + 30) {
          setIsForceMobile(false);
          setIsMobileSearchOpen(false); // Reset mobile search state when going back to desktop
        }
        return;
      }

      // Detect wrap in desktop layout by measuring child offsets
      const searchBox = document.querySelector(".controls-panel .search-box") as HTMLElement;
      const filterGroup = document.querySelector(".controls-panel .filter-group") as HTMLElement;

      if (searchBox && filterGroup) {
        const searchTop = searchBox.offsetTop;
        const filterTop = filterGroup.offsetTop;

        // If searchBox and filterGroup wrap onto different lines, their top offsets will differ
        if (Math.abs(searchTop - filterTop) > 5) {
          setIsForceMobile(true);
          desktopMinWidthRef.current = width;
        }
      }
    };

    // Run measurement on layout render
    const animId = requestAnimationFrame(handleResize);
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
    };
  }, [isForceMobile]);

  // Turnstile Widget lifecycle management
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    let observer: MutationObserver;

    if (isSubmitModalOpen && typeof window !== "undefined") {
      setIsTurnstileLoading(true);
      setTurnstileToken(null);

      const renderTurnstile = () => {
        const turnstile = (window as any).turnstile;
        if (turnstile && turnstileContainerRef.current) {
          if (turnstileWidgetIdRef.current) {
            try {
              turnstile.remove(turnstileWidgetIdRef.current);
            } catch (e) {
              // Ignore
            }
            turnstileWidgetIdRef.current = null;
          }

          // Setup observer before render to catch the iframe insertion
          observer = new MutationObserver((mutations) => {
            const iframe = turnstileContainerRef.current?.querySelector("iframe");
            if (iframe) {
              iframe.onload = () => {
                setIsTurnstileLoading(false);
                clearTimeout(timeoutId);
              };
              observer.disconnect();
            }
          });
          observer.observe(turnstileContainerRef.current, { childList: true, subtree: true });

          // Fallback timeout in case iframe onload doesn't fire or CORS limits it
          timeoutId = setTimeout(() => {
            setIsTurnstileLoading(false);
            if (observer) observer.disconnect();
          }, 5000);

          try {
            const widgetId = turnstile.render(turnstileContainerRef.current, {
              sitekey: "0x4AAAAAADfY5f5eyqmjXZrK",
              theme: theme === "dark" ? "dark" : "light",
              callback: (token: string) => {
                setTurnstileToken(token);
                setFormErrors((prev) => ({ ...prev, turnstile: undefined }));
                setIsTurnstileLoading(false);
                clearTimeout(timeoutId);
              },
              "expired-callback": () => {
                setTurnstileToken(null);
              },
              "error-callback": () => {
                setTurnstileToken(null);
                setIsTurnstileLoading(false);
                clearTimeout(timeoutId);
              }
            });
            turnstileWidgetIdRef.current = widgetId;
          } catch (e) {
            console.error("Failed to render Turnstile widget:", e);
            setIsTurnstileLoading(false);
          }
        }
      };

      const turnstile = (window as any).turnstile;
      if (turnstile) {
        renderTurnstile();
      } else {
        const interval = setInterval(() => {
          const t = (window as any).turnstile;
          if (t) {
            renderTurnstile();
            clearInterval(interval);
          }
        }, 100);
        return () => {
          clearInterval(interval);
          clearTimeout(timeoutId);
          if (observer) observer.disconnect();
          
          // Clean up widget on switch/unmount
          const turnstileObj = (window as any).turnstile;
          if (turnstileObj && turnstileWidgetIdRef.current) {
            try {
              turnstileObj.remove(turnstileWidgetIdRef.current);
            } catch (e) {
              // Ignore
            }
            turnstileWidgetIdRef.current = null;
          }
        };
      }
    } else {
      const turnstile = (window as any).turnstile;
      if (turnstile && turnstileWidgetIdRef.current) {
        try {
          turnstile.remove(turnstileWidgetIdRef.current);
        } catch (e) {
          // Ignore
        }
        turnstileWidgetIdRef.current = null;
      }
      setTurnstileToken(null);
      setIsTurnstileLoading(false);
    }

    return () => {
      clearTimeout(timeoutId);
      if (observer) observer.disconnect();

      // Clean up widget on switch/unmount
      const turnstile = (window as any).turnstile;
      if (turnstile && turnstileWidgetIdRef.current) {
        try {
          turnstile.remove(turnstileWidgetIdRef.current);
        } catch (e) {
          // Ignore
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [isSubmitModalOpen, theme, formType, submitStatus.success]);

  // Form submit handler
  const handleSubmitDirectory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || currentSubmitRejectedMatch) return;

    const result = submitDirectorySchema.safeParse({
      name: newDirName,
      description: newDirDesc,
      link: newDirLink,
      platform: newDirPlatform,
      turnstileToken: turnstileToken || "",
    });

    if (!result.success) {
      const errors: Record<string, string> = {};
      result.error.issues.forEach((err) => {
        if (err.path[0]) {
          errors[err.path[0] as string] = err.message;
        }
      });
      setFormErrors(errors);
      return;
    }

    const {
      name: validatedName,
      description: validatedDesc,
      link: validatedLink,
      platform: validatedPlatform,
      turnstileToken: validatedToken,
    } = result.data;

    setFormErrors({});
    setSubmitStatus({ success: null, message: "" });
    setSubmitStepperError(null);
    setSubmitVerificationSteps(createVerificationSteps("submitting_directory"));
    setHasSubmitVerificationStarted(true);
    setIsSubmitting(true);

    const controller = new AbortController();
    submitAbortRef.current = controller;

    interface SubmitStreamEvent {
      type: "step" | "error" | "success";
      step?: VerificationStepKey;
      status?: StepStatus;
      errorCode?: string;
      message?: string;
      issueUrl?: string;
      issueNumber?: number;
    }

    let completedSuccess: { issueUrl: string; issueNumber: number } | null = null;
    let receivedError = false;

    try {
      const res = await fetch("/api/submit-directory", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          name: validatedName,
          description: validatedDesc,
          link: validatedLink,
          platform: validatedPlatform,
          turnstileToken: validatedToken,
        }),
      });

      if (!res.ok) {
        let data: { error?: string } = {};
        try {
          data = await res.json();
        } catch {
          // Ignore non-JSON error responses
        }
        setHasSubmitVerificationStarted(false);
        setSubmitStepperError(data.error || "Something went wrong. Please try again later.");
        return;
      }

      const streamed = await readNdjsonStream<SubmitStreamEvent>(res, (event) => {
        if (event.type === "step" && event.step && event.status) {
          const targetStep = event.step;
          const targetStatus = event.status;
          setSubmitVerificationSteps((prev) =>
            prev.map((item) => (item.key === targetStep ? { ...item, status: targetStatus } : item))
          );
          return;
        }

        if (event.type === "error") {
          receivedError = true;
          const failedStep: VerificationStepKey = event.step ?? "submitting_directory";
          const displayError =
            event.message || "Something went wrong. Please try again later.";
          setSubmitVerificationSteps((prev) =>
            prev.map((item) => (item.key === failedStep ? { ...item, status: "error" } : item))
          );
          setSubmitStepperError(displayError);

          if (event.errorCode === "duplicate" || event.errorCode === "low_dr") {
            const blockKey = getRejectionBlockKey(validatedLink, event.errorCode);
            if (blockKey) {
              setRejectedAiLinks((prev) => ({
                ...prev,
                [blockKey]: {
                  step: failedStep,
                  errorCode: event.errorCode,
                  message: displayError,
                },
              }));
            }
          }
          return;
        }

        if (event.type === "success" && event.issueNumber && event.issueUrl) {
          completedSuccess = {
            issueNumber: event.issueNumber,
            issueUrl: event.issueUrl,
          };
          setSubmitVerificationSteps((prev) =>
            prev.map((item) =>
              item.key === "submitting_directory" ? { ...item, status: "completed" } : item
            )
          );
        }
      });

      if (completedSuccess) {
        const finalIssue = completedSuccess as { issueUrl: string; issueNumber: number };
        trackEvent("directory_submitted", {
          platform: validatedPlatform,
          issue_number: finalIssue.issueNumber,
        });
        submitSuccessTimerRef.current = setTimeout(() => {
          if (!submitMountedRef.current) return;
          setSubmitStatus({
            success: true,
            message: "Your submission has been created successfully!",
            issueUrl: finalIssue.issueUrl,
            issueNumber: finalIssue.issueNumber,
          });
          setNewDirName("");
          setNewDirDesc("");
          setNewDirLink("");
          setNewDirPlatform("web");
          setFormErrors({});
          setHasSubmitVerificationStarted(false);
          setSubmitVerificationSteps(createVerificationSteps("submitting_directory"));
          setSubmitStepperError(null);
          setIsSubmitting(false);
        }, 350);
        return;
      }

      if (!streamed || !receivedError) {
        setSubmitVerificationSteps((prev) =>
          prev.map((item) =>
            item.status === "in_progress" ? { ...item, status: "error" } : item
          )
        );
        setSubmitStepperError("Something went wrong. Please try again later.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      console.error("Submission error:", err);
      setSubmitVerificationSteps((prev) =>
        prev.map((item) =>
          item.status === "in_progress" ? { ...item, status: "error" } : item
        )
      );
      setSubmitStepperError("Something went wrong. Please try again later.");
    } finally {
      if (submitMountedRef.current && !completedSuccess) {
        setIsSubmitting(false);
        resetModalTurnstileWidget();
      }
    }
  };

  // Intersection Observer for lazy loading items
  useEffect(() => {
    if (loading || filteredData.length <= visibleCount) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + 24, filteredData.length));
        }
      },
      { threshold: 0.1, rootMargin: "100px" }
    );

    const currentTrigger = loadMoreRef.current;
    if (currentTrigger) {
      observer.observe(currentTrigger);
    }

    return () => {
      if (currentTrigger) {
        observer.unobserve(currentTrigger);
      }
    };
  }, [loading, filteredData.length, visibleCount]);

  // Calculate stats for badges
  const stats = useMemo(() => {
    const counts = { all: allData.length, reddit: 0, x: 0, facebook: 0, github: 0, web: 0 };
    allData.forEach((item) => {
      const type = getPlatformType(item.name, item.submission_link);
      if (type in counts) {
        counts[type as keyof typeof counts]++;
      }
    });
    return counts;
  }, [allData]);

  // Render cards currently visible
  const visibleItems = useMemo(() => {
    return filteredData.slice(0, visibleCount);
  }, [filteredData, visibleCount]);

  // Monitor scroll to trigger promo popup (Client-side only)
  useEffect(() => {
    if (loading || hasPromoTriggered) return;

    const isDismissed = getCookie("launchdb_promo_dismissed");
    if (isDismissed) return;

    const cards = document.querySelectorAll(".directory-grid > *");
    if (cards.length === 0) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        // Trigger if target card is inside viewport or has been scrolled past
        if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
          const width = window.innerWidth;
          let targetIndex = 8; // mobile: 9th card (index 8)
          if (width >= 1024) {
            targetIndex = 35; // desktop: 36th card (index 35)
          } else if (width >= 640) {
            targetIndex = 17; // tablet: 18th card (index 17)
          }

          if (entry.target === cards[targetIndex]) {
            setShowPromoPopup(true);
            setHasPromoTriggered(true);
            observer.disconnect();
          }
        }
      });
    }, {
      rootMargin: "0px 0px -50px 0px"
    });

    // Observe potential trigger cards to handle resize or responsive layouts dynamically
    const cardMobile = cards[8];
    const cardTablet = cards[17];
    const cardDesktop = cards[35];

    if (cardMobile) observer.observe(cardMobile);
    if (cardTablet) observer.observe(cardTablet);
    if (cardDesktop) observer.observe(cardDesktop);

    return () => observer.disconnect();
  }, [loading, hasPromoTriggered, visibleItems]);

  // Structured Data Schema for SEO/AIO/AEO/GEO
  const jsonLdSchema = useMemo(() => {
    const activeDataset = allData.length > 0 ? allData : processedFallbackData;
    return {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "ImageObject",
          "@id": "https://launchdb.vercel.app/#og-image",
          "url": "https://launchdb.vercel.app/api/og",
          "contentUrl": "https://launchdb.vercel.app/api/og",
          "width": 1200,
          "height": 630,
          "encodingFormat": "image/png",
          "caption": `LaunchDB - ${formattedCount} SaaS directories & launchpads`
        },
        {
          "@type": "WebSite",
          "@id": "https://launchdb.vercel.app/#website",
          "url": "https://launchdb.vercel.app/",
          "name": "LaunchDB",
          "description": `Find the best SaaS directories and product launchpads to launch your SaaS, build SEO backlinks, and reach early adopters. Discover ${formattedCount} platforms.`,
          "image": {
            "@id": "https://launchdb.vercel.app/#og-image"
          },
          "publisher": {
            "@id": "https://launchdb.vercel.app/#person"
          },
          "author": {
            "@id": "https://launchdb.vercel.app/#person"
          }
        },
        {
          "@type": "WebApplication",
          "@id": "https://launchdb.vercel.app/#application",
          "name": "LaunchDB",
          "url": "https://launchdb.vercel.app/",
          "applicationCategory": "BusinessApplication",
          "operatingSystem": "All",
          "browserRequirements": "Requires JavaScript. Requires HTML5.",
          "isAccessibleForFree": true,
          "image": {
            "@id": "https://launchdb.vercel.app/#og-image"
          },
          "screenshot": {
            "@id": "https://launchdb.vercel.app/#og-image"
          },
          "author": {
            "@id": "https://launchdb.vercel.app/#person"
          },
          "creator": {
            "@id": "https://launchdb.vercel.app/#person"
          }
        },
        {
          "@type": "Person",
          "@id": "https://launchdb.vercel.app/#person",
          "name": "Shubham Bhamare",
          "image": {
            "@type": "ImageObject",
            "url": "https://launchdb.vercel.app/assets/shubham-bhamare.webp"
          },
          "jobTitle": "Founder & Software Engineer",
          "url": "https://linktr.ee/theshubh77",
          "sameAs": [
            "https://github.com/theshubh77",
            "https://x.com/theshubh77",
            "https://linkedin.com/in/theshubh77",
            "https://facebook.com/theshubh77",
            "https://instagram.com/theshubh77",
            "https://medium.com/@theshubh77"
          ]
        },
        {
          "@type": "FAQPage",
          "@id": "https://launchdb.vercel.app/#faq",
          "mainEntity": [
            {
              "@type": "Question",
              "name": "What is LaunchDB?",
              "acceptedAnswer": {
                "@type": "Answer",
                "text": `LaunchDB is a list of active websites and platforms where you can launch your SaaS. We organize ${formattedCount} web directories, subreddits (Reddit), X (Twitter) communities, Facebook groups, and GitHub repositories in one place. Founders use this list to find early users and grow their audience.`
              }
            },
            {
              "@type": "Question",
              "name": "Why should I list my SaaS in directories?",
              "acceptedAnswer": {
                "@type": "Answer",
                "text": "Listing your SaaS in directories helps you get valuable backlinks that improve your website's search rankings (SEO). It also makes it easier for AI search tools like ChatGPT, Gemini, and Claude to discover your product. This helps you get your first users and gather early feedback."
              }
            },
            {
              "@type": "Question",
              "name": "How can I submit my own directory?",
              "acceptedAnswer": {
                "@type": "Answer",
                "text": "You can suggest a new directory using our submit directory form or by contributing directly to our open-source GitHub repository. After you submit the form and pass our security check, we automatically create an issue. Once reviewed, it will go live in real-time."
              }
            },
            {
              "@type": "Question",
              "name": "How can I report a broken link?",
              "acceptedAnswer": {
                "@type": "Answer",
                "text": "If you find a website that is down or inactive, click on our report a broken link form. Simply select the directory name from our dropdown list, choose the problem reason, and submit the form. Our team will verify the report and update the directory details accordingly."
              }
            }
          ]
        },
        {
          "@type": "ItemList",
          "@id": "https://launchdb.vercel.app/#itemlist",
          "name": `LaunchDB - ${formattedCount} SaaS Directories & Product Launchpads`,
          "description": `A curated directory database of ${formattedCount} platforms and directories to launch your SaaS product, get backlinks, and reach early users.`,
          "numberOfItems": activeDataset.length,
          "itemListElement": activeDataset.slice(0, 50).map((item, index) => ({
            "@type": "ListItem",
            "position": index + 1,
            "item": {
              "@type": "WebSite",
              "name": cleanDirectoryName(item.name),
              "description": item.description,
              "url": item.submission_link
            }
          }))
        }
      ]
    };
  }, [allData, formattedCount]);

  return (
    <div className="page-dark-bg">
      <ClickSpark
        sparkColor={theme === "light" ? "rgba(0, 0, 0, 0.4)" : "#ffffff"}
        sparkSize={10}
        sparkRadius={20}
        sparkCount={8}
        duration={400}
      >
        {/* Schema injection for search engines & AI crawlers */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }}
        />

      <div className="top-header-group">
        <SiteNav
          theme={theme}
          mounted={mounted}
          onToggleTheme={toggleTheme}
          onOpenSubmitModal={() => openSubmitModal("submit", "nav")}
          activePath="/"
        />

        <header ref={heroRef} className="hero-section">
          <div className="container">
            <StarBorder
              as="div"
              className="hero-tag-wrapper"
              color="magenta"
              speed="5s"
              thickness={1}
            >
              <Lightning size={16} weight="fill" />
              <span>{formattedCount} Active Directories & Launchpads</span>
            </StarBorder>
            <h1 className="hero-title">
              <span>🚀</span>
              <span className="hero-title-text">LaunchDB</span>
            </h1>
            <p className="hero-desc">
              Discover {formattedCount} platforms, subreddits, communities, and directories to submit your SaaS, build backlinks, and find early adopters.
            </p>
          </div>
        </header>
      </div>

      <main className="container">
        {/* Sentinel to detect when controls become sticky */}
        <div ref={sentinelRef} className="scroll-sentinel" />
        {/* Controls Grid */}
        <div className={`controls-wrapper ${isSticky ? "is-sticky" : ""}`}>
          <section className={`controls-panel ${isMobileSearchOpen ? "search-open" : ""} ${isForceMobile ? "force-mobile" : ""}`}>
            <button 
              type="button"
              className="mobile-search-toggle" 
              onClick={() => setIsMobileSearchOpen(true)}
              aria-label="Open search"
            >
              <MagnifyingGlass size={20} />
            </button>

            <div className={`search-box ${search ? "has-search" : ""}`}>
              <MagnifyingGlass size={20} className="search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                aria-label={
                  platformFilter === "all"
                    ? "Search directories, communities"
                    : `Search ${PLATFORM_SEARCH_LABELS[platformFilter]}`
                }
                value={search}
                onChange={(e) => {
                  const nextValue = e.target.value;
                  if (nextValue.length > 0 && searchPlaceholderState.previousText !== null) {
                    setSearchPlaceholderState((prev) => ({ ...prev, previousText: null }));
                  }
                  setSearch(nextValue);
                }}
                className="search-input"
              />
              {!search && (
                <div className="search-placeholder-overlay" aria-hidden="true">
                  <span className="search-placeholder-static">Search&nbsp;</span>
                  <span className="search-placeholder-viewport">
                    {searchPlaceholderState.previousText !== null && (
                      <span
                        key={`exit-${searchPlaceholderState.tick}`}
                        className="search-placeholder-item exit"
                      >
                        {searchPlaceholderState.previousText}
                      </span>
                    )}
                    <span
                      key={`enter-${searchPlaceholderState.tick}`}
                      className={`search-placeholder-item ${
                        searchPlaceholderState.previousText !== null ? "enter" : ""
                      }`}
                    >
                      {searchPlaceholderState.currentText}
                    </span>
                  </span>
                </div>
              )}
              {search && (
                <button
                  type="button"
                  className="desktop-search-clear"
                  onClick={() => {
                    setSearch("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  title="Clear search"
                >
                  <X size={18} />
                </button>
              )}
              <button 
                type="button"
                className="mobile-search-close" 
                onClick={() => {
                  setSearch(""); // clear search on close
                  setIsMobileSearchOpen(false);
                }}
                aria-label="Close search"
              >
                <X size={20} />
              </button>
            </div>

            <div className="filter-group">
              <button
                type="button"
                onClick={() => setIsMobileFilterModalOpen(true)}
                className={`filter-chip mobile-filter-chip ${activeMobileFilterCount > 0 ? "active" : ""}`}
                aria-haspopup="dialog"
                aria-expanded={isMobileFilterModalOpen}
                aria-label="Open filter and sort options"
              >
                <SlidersHorizontal size={16} weight="bold" />
                <span>Filter</span>
                {activeMobileFilterCount > 0 && (
                  <span className="filter-count">{activeMobileFilterCount}</span>
                )}
              </button>
              <button
                onClick={() => handleSelectPlatform("all")}
                className={`filter-chip ${platformFilter === "all" ? "active" : ""}`}
              >
                <SquaresFour size={16} />
                All <span className="filter-count">{stats.all}</span>
              </button>
              <button
                onClick={() => handleSelectPlatform("web")}
                className={`filter-chip ${platformFilter === "web" ? "active" : ""}`}
              >
                <Globe size={16} />
                Web Directory <span className="filter-count">{stats.web}</span>
              </button>
              <button
                onClick={() => handleSelectPlatform("reddit")}
                className={`filter-chip ${platformFilter === "reddit" ? "active" : ""}`}
              >
                <RedditLogo size={16} />
                Reddit <span className="filter-count">{stats.reddit}</span>
              </button>
              <button
                onClick={() => handleSelectPlatform("x")}
                className={`filter-chip ${platformFilter === "x" ? "active" : ""}`}
              >
                <XLogo size={16} />
                X (Twitter) <span className="filter-count">{stats.x}</span>
              </button>
              <button
                onClick={() => handleSelectPlatform("facebook")}
                className={`filter-chip ${platformFilter === "facebook" ? "active" : ""}`}
              >
                <FacebookLogo size={16} />
                Facebook <span className="filter-count">{stats.facebook}</span>
              </button>
              <button
                onClick={() => handleSelectPlatform("github")}
                className={`filter-chip ${platformFilter === "github" ? "active" : ""}`}
              >
                <GithubLogo size={16} />
                GitHub <span className="filter-count">{stats.github}</span>
              </button>
            </div>
          </section>
        </div>

        {/* Directory Stats & Filter/Sort Toolbar */}
        <div className="stats-bar">
          <div className="stats-summary">
            <span>
              Showing <span className="highlight">{filteredData.length}</span> of {allData.length} directories
            </span>
            {fetchError && <span style={{ color: "var(--reddit-text)" }}>(Fallback Mode)</span>}
          </div>

          {loading && (
            <div className="toolbar-loading">
              <Spinner size={18} className="animate-spin" />
              <span>Loading...</span>
            </div>
          )}

          <div className="toolbar-actions">
            {!loading && hasActiveFilters && (
              <button
                type="button"
                className="toolbar-reset-btn"
                onClick={handleResetFilters}
                aria-label="Reset search, filters, and sort"
              >
                <ArrowCounterClockwise size={15} weight="bold" />
                <span>Reset</span>
              </button>
            )}

            {/* Domain Rating Filter Dropdown */}
            <div className="toolbar-dropdown" ref={drDropdownRef}>
              <button
                type="button"
                className={`toolbar-btn ${drFilter !== "all" ? "active" : ""}`}
                onClick={() => {
                  setIsDrDropdownOpen((prev) => !prev);
                  setIsSortDropdownOpen(false);
                }}
                aria-haspopup="listbox"
                aria-expanded={isDrDropdownOpen}
                aria-label={`Filter by Domain Rating: ${activeDrOption.label}`}
              >
                <Funnel size={15} weight={drFilter !== "all" ? "fill" : "regular"} />
                <span>{activeDrOption.shortLabel}</span>
                <span className={`toolbar-caret ${isDrDropdownOpen ? "open" : ""}`}>
                  <CaretDown size={13} weight="bold" />
                </span>
              </button>

              {isDrDropdownOpen && (
                <div className="toolbar-menu" role="listbox" aria-label="Filter by Domain Rating">
                  {platformFilter !== "all" && platformFilter !== "web" && (
                    <div className="toolbar-menu-hint">
                      Domain Rating applies to Web Directories only.
                    </div>
                  )}
                  {DR_FILTER_OPTIONS.map((option) => {
                    const isSelected = option.value === drFilter;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`toolbar-option ${isSelected ? "selected" : ""}`}
                        onClick={() => {
                          handleSelectDrFilter(option.value);
                          setIsDrDropdownOpen(false);
                        }}
                      >
                        <span>{option.label}</span>
                        <span className="toolbar-option-meta">
                          <span className="toolbar-option-count">{drCounts[option.value]}</span>
                          {isSelected && (
                            <span className="toolbar-option-check">
                              <Check size={14} weight="bold" />
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sort Order Dropdown */}
            <div className="toolbar-dropdown" ref={sortDropdownRef}>
              <button
                type="button"
                className={`toolbar-btn ${sortBy !== "curated" ? "active" : ""}`}
                onClick={() => {
                  setIsSortDropdownOpen((prev) => !prev);
                  setIsDrDropdownOpen(false);
                }}
                aria-haspopup="listbox"
                aria-expanded={isSortDropdownOpen}
                aria-label={`Sort directories: ${activeSortOption.label}`}
              >
                <ArrowsDownUp size={15} weight={sortBy !== "curated" ? "bold" : "regular"} />
                <span>Sort: {activeSortOption.shortLabel}</span>
                <span className={`toolbar-caret ${isSortDropdownOpen ? "open" : ""}`}>
                  <CaretDown size={13} weight="bold" />
                </span>
              </button>

              {isSortDropdownOpen && (
                <div className="toolbar-menu" role="listbox" aria-label="Sort directories">
                  {SORT_OPTIONS.map((option) => {
                    const isSelected = option.value === sortBy;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`toolbar-option ${isSelected ? "selected" : ""}`}
                        onClick={() => {
                          handleSelectSort(option.value);
                          setIsSortDropdownOpen(false);
                        }}
                      >
                        <span>{option.label}</span>
                        {isSelected && (
                          <span className="toolbar-option-check">
                            <Check size={14} weight="bold" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Cards Grid */}
        {loading && allData.length === 0 ? (
          <section className="directory-grid">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="skeleton-card">
                <div className="card-header">
                  <div className="shimmer shimmer-favicon" />
                  <div className="shimmer shimmer-badge" />
                </div>
                <div className="card-body">
                  <div className="shimmer shimmer-title" />
                  <div className="shimmer shimmer-text" />
                  <div className="shimmer shimmer-text" />
                  <div className="shimmer shimmer-text short" />
                </div>
                <div className="shimmer shimmer-btn" />
              </div>
            ))}
          </section>
        ) : filteredData.length > 0 ? (
          <section className="directory-grid">
            {visibleItems.map((item) => (
              <DirectoryCard key={item.id} item={item} theme={theme} />
            ))}
          </section>
        ) : (
          <div className="empty-state">
            <SmileyXEyes size={48} className="empty-icon" />
            <h3 className="empty-title">No directories found</h3>
            <p className="empty-desc">
              {search.trim()
                ? `We couldn't find anything matching "${search.trim()}". Try adjusting your filters or search keywords.`
                : "No directories match your selected filters. Try widening or resetting your filters."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                className="empty-reset-btn"
                onClick={handleResetFilters}
              >
                <ArrowCounterClockwise size={16} weight="bold" />
                <span>Reset all filters</span>
              </button>
            )}
          </div>
        )}

        {/* Trigger element for IntersectionObserver lazy load */}
        {!loading && filteredData.length > visibleCount && (
          <div ref={loadMoreRef} className="load-more-trigger">
            <Spinner size={20} className="animate-spin" style={{ marginRight: "0.5rem" }} />
            Loading more directories...
          </div>
        )}

        {/* FAQ Section - SEO, AEO, and GEO Optimization */}
        <section className="faq-section" id="faq">
          <h2 className="faq-title">Frequently Asked Questions</h2>
          <div className="faq-grid">
            <div className="faq-item">
              <h3 className="faq-question">
                <RocketLaunch size={22} /> What is LaunchDB?
              </h3>
              <p className="faq-answer">
                LaunchDB is a list of active websites and platforms where you can launch your SaaS. We organize {formattedCount} web directories, subreddits (Reddit), X (Twitter) communities, Facebook groups, and GitHub repositories in one place. Founders use this list to find early users and grow their audience.
              </p>
            </div>
            
            <div className="faq-item">
              <h3 className="faq-question">
                <ListPlus size={22} /> Why should I list my SaaS in directories?
              </h3>
              <p className="faq-answer">
                Listing your SaaS in directories helps you get valuable backlinks that improve your website's search rankings (SEO). It also makes it easier for AI search tools like ChatGPT, Gemini, and Claude to discover your product. This helps you get your first users and gather early feedback.
              </p>
            </div>

            <div className="faq-item">
              <h3 className="faq-question">
                <Plus size={22} weight="bold" /> How can I submit my own directory?
              </h3>
              <p className="faq-answer">
                You can suggest a new directory using our{" "}
                <a 
                  href="?submit" 
                  onClick={(e) => { 
                    e.preventDefault(); 
                    openSubmitModal("submit", "faq");
                  }} 
                  className="modal-link"
                >
                  submit directory
                </a>{" "}
                form or by contributing directly to our open-source{" "}
                <a 
                  href="https://github.com/theshubh77/awesome-saas-directories" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="modal-link"
                >
                  GitHub
                </a>{" "}
                repository. After you submit the form and pass our security check, we automatically create an issue. Once reviewed, it will go live in real-time.
              </p>
            </div>

            <div className="faq-item">
              <h3 className="faq-question">
                <Bug size={22} /> How can I report a broken link?
              </h3>
              <p className="faq-answer">
                If you find a website that is down or inactive, click on our{" "}
                <a 
                  href="?report" 
                  onClick={(e) => { 
                    e.preventDefault(); 
                    openSubmitModal("report", "faq");
                  }} 
                  className="modal-link"
                >
                  report a broken link
                </a>{" "}
                form. Simply select the directory name from our dropdown list, choose the problem reason, and submit the form. Our team will verify the report and update the directory details accordingly.
              </p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />

      {/* Mobile Filter & Sort Popup Modal */}
      {isMobileFilterModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => setIsMobileFilterModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobileFilterModalTitle"
        >
          <div
            className="modal-content mobile-filter-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="mobileFilterModalTitle" className="modal-title">
                <SlidersHorizontal size={20} weight="bold" />
                <span>Filter &amp; Sort</span>
              </h2>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setIsMobileFilterModalOpen(false)}
                aria-label="Close"
                title="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mobile-filter-modal-body">
              <div className="mobile-filter-section">
                <div className="mobile-filter-section-header">
                  <ArrowsDownUp size={15} weight="bold" />
                  <span>Sort By</span>
                </div>
                <div className="mobile-sort-grid" role="listbox" aria-label="Sort directories">
                  {SORT_OPTIONS.map((option) => {
                    const isSelected = option.value === sortBy;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`mobile-sort-option ${isSelected ? "selected" : ""}`}
                        onClick={() => handleSelectSort(option.value)}
                      >
                        <span>{option.label}</span>
                        {isSelected && <Check size={14} weight="bold" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mobile-filter-section">
                <div className="mobile-filter-section-header">
                  <Funnel size={15} weight="bold" />
                  <span>Domain Rating</span>
                </div>
                {platformFilter !== "all" && platformFilter !== "web" && (
                  <p className="mobile-filter-hint">
                    Domain Rating applies to Web Directories only.
                  </p>
                )}
                <div className="mobile-dr-list" role="listbox" aria-label="Filter by Domain Rating">
                  {DR_FILTER_OPTIONS.map((option) => {
                    const isSelected = option.value === drFilter;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`mobile-dr-option ${isSelected ? "selected" : ""}`}
                        onClick={() => handleSelectDrFilter(option.value)}
                      >
                        <span>{option.label}</span>
                        <span className="toolbar-option-meta">
                          <span className="toolbar-option-count">{drCounts[option.value]}</span>
                          {isSelected && (
                            <span className="toolbar-option-check">
                              <Check size={14} weight="bold" />
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mobile-filter-footer">
              <button
                type="button"
                className="mobile-filter-reset-btn"
                onClick={handleResetFilters}
                disabled={!hasActiveFilters}
              >
                <ArrowCounterClockwise size={15} weight="bold" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                className="mobile-filter-apply-btn"
                onClick={() => setIsMobileFilterModalOpen(false)}
              >
                <span>Show {filteredData.length} {filteredData.length === 1 ? "Directory" : "Directories"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit Directory Popup Modal */}
      {isSubmitModalOpen && (
        <div className="modal-overlay">
          <div 
            ref={modalContentRef}
            className="modal-content" 
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title">
                {formType === "submit" ? (
                  <>
                    <Plus size={20} weight="bold" />
                    <span>Submit Directory</span>
                  </>
                ) : (
                  <>
                    <Bug size={20} weight="bold" />
                    <span>Report Broken Link</span>
                  </>
                )}
              </h2>
              <button 
                type="button" 
                className="modal-close-btn" 
                onClick={handleCloseModal} 
                aria-label="Close"
                title="Close"
                disabled={isSubmitting}
              >
                <X size={20} />
              </button>
            </div>
            
            {submitStatus.success ? (
              <div className="modal-success-state form-fade-in">
                <div className="success-icon-wrapper">
                  <CheckCircle size={56} weight="fill" className="success-icon" />
                </div>
                <h3 className="success-title">
                  {formType === "submit" ? "Submission Received!" : "Report Received!"}
                </h3>
                <p className="success-message">
                  {submitStatus.message}
                </p>
                {submitStatus.issueUrl && submitStatus.issueNumber && (
                  <p className="success-issue-link">
                    Track progress on GitHub:{" "}
                    <a 
                      href={submitStatus.issueUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="issue-link"
                    >
                      Issue #{submitStatus.issueNumber}
                    </a>
                  </p>
                )}
                
                <div className="success-divider" />

                <div className="success-actions">
                  {formType === "submit" ? (
                    <>
                      <button 
                        type="button" 
                        onClick={handleResetForm} 
                        className="success-link"
                      >
                        Submit Another Directory
                      </button>
                      <span className="success-or">OR</span>
                      <button 
                        type="button" 
                        onClick={() => handleSwitchFormType("report")} 
                        className="success-link"
                      >
                        Report a Broken Link
                      </button>
                    </>
                  ) : (
                    <>
                      <button 
                        type="button" 
                        onClick={handleResetForm} 
                        className="success-link"
                      >
                        Report Another Broken Link
                      </button>
                      <span className="success-or">OR</span>
                      <button 
                        type="button" 
                        onClick={() => handleSwitchFormType("submit")} 
                        className="success-link"
                      >
                        Submit a Directory
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <form 
                key={formType}
                onSubmit={formType === "submit" ? handleSubmitDirectory : handleReportBrokenLink} 
                className="modal-form form-fade-in" 
                noValidate
              >
              {submitStatus.message && (
                <div className={`status-banner ${submitStatus.success ? "success" : "error"}`}>
                  <span>{submitStatus.success ? "✓" : "⚠"} {submitStatus.message}</span>
                </div>
              )}

              {formType === "submit" ? (
                <>
                  <p className="modal-description">
                    If you want to add a new directory, please submit it below. Before submitting, please check the{" "}
                    <a 
                      href="https://github.com/theshubh77/awesome-saas-directories/blob/master/CONTRIBUTING.md"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="modal-link"
                    >
                      Contribution Guidelines
                    </a>{" "}
                    to ensure your submission meets our criteria.
                  </p>

                  <div className="form-group">
                    <div className="form-label-row">
                      <label htmlFor="dirName" className="form-label">Directory Name</label>
                      <span className={`char-counter ${newDirName.length > 25 ? "warning" : ""}`}>
                        {newDirName.length}/30
                      </span>
                    </div>
                    <input
                      id="dirName"
                      type="text"
                      placeholder={`e.g. ${hintData[currentHintIndex]?.name || ""}`}
                      value={newDirName}
                      onChange={(e) => {
                        setNewDirName(e.target.value.slice(0, 30));
                        if (formErrors.name) setFormErrors(prev => ({ ...prev, name: undefined }));
                      }}
                      className={`form-input ${formErrors.name ? "input-error" : ""} ${isPlaceholderFaded ? "placeholder-fade" : ""}`}
                      maxLength={30}
                      disabled={isSubmitting}
                      required
                    />
                    {formErrors.name && <span className="error-message">{formErrors.name}</span>}
                  </div>

                  <div className="form-group">
                    <div className="form-label-row">
                      <label htmlFor="dirDesc" className="form-label">Description</label>
                      <span className={`char-counter ${newDirDesc.length > 120 ? "warning" : ""}`}>
                        {newDirDesc.length}/140
                      </span>
                    </div>
                    <div className="form-textarea-wrapper">
                      <textarea
                        id="dirDesc"
                        placeholder={`e.g. ${hintData[currentHintIndex]?.description || ""}`}
                        value={newDirDesc}
                        onChange={(e) => {
                          setNewDirDesc(e.target.value.slice(0, 140));
                          if (formErrors.description) setFormErrors(prev => ({ ...prev, description: undefined }));
                        }}
                        className={`form-textarea ${formErrors.description ? "input-error" : ""} ${isPlaceholderFaded ? "placeholder-fade" : ""}`}
                        maxLength={140}
                        rows={3}
                        disabled={isSubmitting}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => openAiModal("sparkle_button")}
                        className={`description-ai-btn ${showAiCallout ? "is-highlighted" : ""}`}
                        title="Generate with AI"
                        aria-label="Generate with AI"
                        aria-describedby={showAiCallout ? "aiFeatureCalloutDesc" : undefined}
                        disabled={isSubmitting}
                      >
                        <Sparkle size={16} weight="fill" />
                        {showAiCallout && <span className="description-ai-beacon" aria-hidden="true" />}
                      </button>
                    </div>
                    {showAiCallout && (
                      <div className="ai-feature-callout" role="note" aria-label="AI generator feature callout">
                        <span className="ai-feature-callout-arrow" aria-hidden="true" />
                        <div className="ai-feature-callout-content">
                          <span className="ai-feature-callout-badge">
                            <Sparkle size={11} weight="fill" aria-hidden="true" />
                            <span>NEW</span>
                          </span>
                          <div id="aiFeatureCalloutDesc" className="ai-feature-callout-text">
                            <strong>Generate with AI</strong>{" "}
                            <span>Auto-fill name &amp; description from your link.</span>
                          </div>
                        </div>
                        <div className="ai-feature-callout-actions">
                          <button
                            type="button"
                            className="ai-feature-callout-try"
                            onClick={() => openAiModal("feature_callout")}
                            disabled={isSubmitting}
                          >
                            Try AI
                          </button>
                          <button
                            type="button"
                            className="ai-feature-callout-close"
                            onClick={() => dismissAiCallout(true)}
                            aria-label="Dismiss AI feature callout"
                            title="Dismiss"
                          >
                            <X size={13} weight="bold" />
                          </button>
                        </div>
                      </div>
                    )}
                    {formErrors.description && <span className="error-message">{formErrors.description}</span>}
                  </div>

                  <div className="form-group">
                    <label htmlFor="dirLink" className="form-label">Submission Link</label>
                    <input
                      id="dirLink"
                      type="url"
                      placeholder={`e.g. ${hintData[currentHintIndex]?.link || ""}`}
                      value={newDirLink}
                      onChange={handleLinkChange}
                      className={`form-input ${formErrors.link ? "input-error" : ""} ${isPlaceholderFaded ? "placeholder-fade" : ""}`}
                      disabled={isSubmitting}
                      required
                    />
                    {formErrors.link && <span className="error-message">{formErrors.link}</span>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">Platform Category</label>
                    <div className="platform-select-chips">
                      <button
                        type="button"
                        onClick={() => handlePlatformSelect("web")}
                        className={`platform-select-chip web ${newDirPlatform === "web" ? "active" : ""}`}
                        disabled={isSubmitting || newDirLink.trim() !== ""}
                      >
                        <Globe size={14} weight="bold" />
                        <span>Web Directory</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlatformSelect("reddit")}
                        className={`platform-select-chip reddit ${newDirPlatform === "reddit" ? "active" : ""}`}
                        disabled={isSubmitting || newDirLink.trim() !== ""}
                      >
                        <RedditLogo size={14} weight="fill" />
                        <span>Reddit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlatformSelect("x")}
                        className={`platform-select-chip x ${newDirPlatform === "x" ? "active" : ""}`}
                        disabled={isSubmitting || newDirLink.trim() !== ""}
                      >
                        <XLogo size={14} weight="bold" />
                        <span>X (Twitter)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlatformSelect("facebook")}
                        className={`platform-select-chip facebook ${newDirPlatform === "facebook" ? "active" : ""}`}
                        disabled={isSubmitting || newDirLink.trim() !== ""}
                      >
                        <FacebookLogo size={14} weight="fill" />
                        <span>Facebook</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePlatformSelect("github")}
                        className={`platform-select-chip github ${newDirPlatform === "github" ? "active" : ""}`}
                        disabled={isSubmitting || newDirLink.trim() !== ""}
                      >
                        <GithubLogo size={14} weight="fill" />
                        <span>GitHub</span>
                      </button>
                    </div>
                  </div>

                  <VerificationStepper
                    steps={displayedSubmitSteps}
                    showStepper={displayedSubmitShowStepper}
                    errorMessage={displayedSubmitError}
                  />
                </>
              ) : (
                <>
                  <p className="modal-description">
                    If you have found a broken link or directory which is not active anymore, please report it below. We will investigate and update the directory details.
                  </p>

                  <div className="form-group" ref={dropdownRef}>
                    <label className="form-label">Which directory has a broken link?</label>
                    <div className="custom-select-container">
                      <button
                        type="button"
                        className={`custom-select-trigger ${formErrors.directoryName ? "input-error" : ""}`}
                        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                        aria-expanded={isDropdownOpen}
                        aria-haspopup="listbox"
                      >
                        {reportDirName ? (
                          <span className="custom-select-value">
                            {(() => {
                              const matched = sortedDirectories.find(d => d.name === reportDirName);
                              if (matched) {
                                return (
                                  <>
                                    {getPlatformIcon(matched.name, matched.submission_link, 16)}
                                    <span>{cleanDirectoryName(matched.name)}</span>
                                  </>
                                );
                              }
                              return <span>{reportDirName}</span>;
                            })()}
                          </span>
                        ) : (
                          <span className="custom-select-value placeholder">Select a directory...</span>
                        )}
                        <span className={`custom-select-arrow ${isDropdownOpen ? "open" : ""}`}>
                          <CaretDown size={16} weight="bold" />
                        </span>
                      </button>

                      {isDropdownOpen && (
                        <div className="custom-select-options" role="listbox">
                          <div className="custom-select-search-wrapper">
                            <MagnifyingGlass size={14} className="custom-select-search-icon" />
                            <input
                              type="text"
                              className="custom-select-search-input"
                              placeholder="Search directory..."
                              value={dropdownSearch}
                              onChange={(e) => setDropdownSearch(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              autoFocus
                            />
                          </div>
                          <div className="custom-select-options-list">
                            {filteredDropdownDirs.length > 0 ? (
                              filteredDropdownDirs.map((dir) => {
                                const isSelected = dir.name === reportDirName;
                                const cleanName = cleanDirectoryName(dir.name);
                                return (
                                  <button
                                    key={dir.id}
                                    type="button"
                                    className={`custom-select-option ${isSelected ? "selected" : ""}`}
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                      setReportDirName(dir.name);
                                      setIsDropdownOpen(false);
                                      if (formErrors.directoryName) {
                                        setFormErrors(prev => ({ ...prev, directoryName: undefined }));
                                      }
                                    }}
                                  >
                                    {getPlatformIcon(dir.name, dir.submission_link, 16)}
                                    <span>{cleanName}</span>
                                  </button>
                                );
                              })
                            ) : (
                              <div className="custom-select-no-results">No directories found</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    {formErrors.directoryName && <span className="error-message">{formErrors.directoryName}</span>}
                  </div>

                  <div className="form-group">
                    <label className="form-label">What is wrong with the link?</label>
                    <div className="radio-group">
                      <label className={`radio-label ${reportReason === "down_404" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="reportReason"
                          value="down_404"
                          checked={reportReason === "down_404"}
                          onChange={() => {
                            setReportReason("down_404");
                            setFormErrors(prev => ({ ...prev, otherDescription: undefined }));
                          }}
                          className="radio-input"
                        />
                        <span>The website is down / returns a 404</span>
                      </label>
                      <label className={`radio-label ${reportReason === "submit_changed" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="reportReason"
                          value="submit_changed"
                          checked={reportReason === "submit_changed"}
                          onChange={() => {
                            setReportReason("submit_changed");
                            setFormErrors(prev => ({ ...prev, otherDescription: undefined }));
                          }}
                          className="radio-input"
                        />
                        <span>The submit link has changed</span>
                      </label>
                      <label className={`radio-label ${reportReason === "other" ? "selected" : ""}`}>
                        <input
                          type="radio"
                          name="reportReason"
                          value="other"
                          checked={reportReason === "other"}
                          onChange={() => setReportReason("other")}
                          className="radio-input"
                        />
                        <span>Other (please specify)</span>
                      </label>
                    </div>
                  </div>

                  {reportReason === "other" && (
                    <div className="form-group fade-in-field">
                      <label htmlFor="reportOther" className="form-label">Specify Reason</label>
                      <input
                        id="reportOther"
                        type="text"
                        placeholder="e.g. Redirects to wrong site, domain expired"
                        value={reportOtherText}
                        onChange={(e) => {
                          setReportOtherText(e.target.value);
                          if (formErrors.otherDescription) setFormErrors(prev => ({ ...prev, otherDescription: undefined }));
                        }}
                        className={`form-input ${formErrors.otherDescription ? "input-error" : ""}`}
                        maxLength={200}
                        required
                      />
                      {formErrors.otherDescription && <span className="error-message">{formErrors.otherDescription}</span>}
                    </div>
                  )}

                  <div className="form-group">
                    <label htmlFor="reportNewLink" className="form-label">
                      New Submit Link <span className="label-optional">(optional)</span>
                    </label>
                    <input
                      id="reportNewLink"
                      type="url"
                      placeholder="e.g. https://example.com/submit"
                      value={reportNewLink}
                      onChange={handleReportLinkChange}
                      className={`form-input ${formErrors.newSubmitLink ? "input-error" : ""}`}
                    />
                    {formErrors.newSubmitLink && <span className="error-message">{formErrors.newSubmitLink}</span>}
                  </div>
                </>
              )}

              {/* Cloudflare Turnstile CAPTCHA */}
              <div className="turnstile-wrapper">
                {isTurnstileLoading && (
                  <div className="turnstile-loading">
                    <Spinner size={16} className="animate-spin" />
                    <span>Loading security check...</span>
                  </div>
                )}
                <div 
                  ref={turnstileContainerRef} 
                  style={{ 
                    visibility: isTurnstileLoading ? "hidden" : "visible", 
                    position: isTurnstileLoading ? "absolute" : "static" 
                  }} 
                />
              </div>
              {formErrors.turnstile && (
                <span className="error-message turnstile-error">
                  {formErrors.turnstile}
                </span>
              )}

              <button
                type="submit"
                className="modal-submit-btn"
                disabled={
                  isSubmitting ||
                  !turnstileToken ||
                  (formType === "submit" && Boolean(currentSubmitRejectedMatch))
                }
              >
                {isSubmitting ? (
                  <>
                    <Spinner size={16} className="animate-spin" style={{ marginRight: "0.5rem" }} />
                    <span>{formType === "submit" ? "Submitting..." : "Reporting..."}</span>
                  </>
                ) : (
                  <>
                    {formType === "submit" ? (
                      <>
                        <Plus size={16} weight="bold" />
                        <span>Submit Directory</span>
                      </>
                    ) : (
                      <>
                        <Bug size={16} weight="bold" />
                        <span>Report Broken Link</span>
                      </>
                    )}
                  </>
                )}
              </button>

              {/* Switch form link */}
              <div className="form-switch-footer">
                {formType === "submit" ? (
                  <button 
                    type="button" 
                    className="form-switch-btn" 
                    onClick={() => handleSwitchFormType("report")}
                    disabled={isSubmitting}
                  >
                    <Bug size={16} weight="bold" />
                    <span>Report a Broken Link</span>
                  </button>
                ) : (
                  <button 
                    type="button" 
                    className="form-switch-btn" 
                    onClick={() => handleSwitchFormType("submit")}
                    disabled={isSubmitting}
                  >
                    <Plus size={16} weight="bold" />
                    <span>Submit a Directory</span>
                  </button>
                )}
              </div>
            </form>
          )}
          </div>
        </div>
      )}

      {isSubmitModalOpen && isAiModalOpen && (
        <GenerateDescriptionModal
          initialLink={newDirLink}
          hasDirectoryName={newDirName.trim() !== ""}
          linkPlaceholder={`e.g. ${hintData[currentHintIndex]?.link || "https://example.com"}`}
          isPlaceholderFaded={isPlaceholderFaded}
          theme={theme}
          rejectedLinks={rejectedAiLinks}
          onRecordRejection={(blockKey, entry) =>
            setRejectedAiLinks((prev) => ({ ...prev, [blockKey]: entry }))
          }
          onClose={() => setIsAiModalOpen(false)}
          onApplyGenerated={({ name, description, link, platform }) => {
            dismissAiCallout(false);
            resetSubmitVerificationState();
            const shouldFillName = newDirName.trim() === "" && Boolean(name);
            trackEvent("ai_description_applied", {
              platform,
              generated_name: shouldFillName,
            });
            if (shouldFillName && name) {
              setNewDirName((prev) => (prev.trim() ? prev : name.slice(0, 30)));
            }
            setNewDirDesc(description);
            setNewDirLink(link);
            setNewDirPlatform(platform);
            setFormErrors((prev) => ({
              ...prev,
              ...(shouldFillName ? { name: undefined } : {}),
              description: undefined,
              link: undefined,
            }));
            setIsAiModalOpen(false);
          }}
        />
      )}

      {/* Promo Popup Card */}
      {showPromoPopup && (
        <div className="promo-overlay">
          <div 
            className="promo-popup-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button 
              type="button" 
              className="modal-close-btn" 
              onClick={handleClosePromo}
              aria-label="Close promotion"
              title="Close"
            >
              <X size={20} />
            </button>
            
            <div className="promo-content">
              <div className="promo-header">
                <span className="promo-sponsored">Launch Partner</span>
              </div>
              
              <h3 className="promo-title">
                Wait! You're a <span className="highlight-gradient">Founder</span>, Not a Data Entry Clerk.
              </h3>
              
              <p className="promo-subtitle">
                Stop wasting your weekends filling out the same forms over and over. Let us do it for you.
              </p>
              
              <p className="promo-body">
                We manually submit your startup to 100+ high-impact directories, delivering the backlinks, SEO, and traffic you need to grow.
              </p>
              
              <button 
                type="button" 
                onClick={handleCtaPromo}
                className="promo-cta-btn"
              >
                <span>🚀</span>
                <span>Automate My Launch</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left Affiliate Strip */}
      <div className={`bottom-left-strip ${showBottomStrip ? "visible" : ""}`}>
        <GlareEffect
          width="100%"
          height="auto"
          background="transparent"
          borderColor="transparent"
          borderRadius="var(--border-radius-md)"
          glareColor={theme === "dark" ? "#ffffff" : "#6366f1"}
          glareOpacity={theme === "dark" ? 0.3 : 0.15}
          glareAngle={-30}
          glareSize={300}
        >
          <div className="strip-inner">
            <button 
              type="button" 
              className="strip-close-btn" 
              onClick={handleCloseBottomStrip}
              aria-label="Close message"
              title="Close"
            >
              <X size={16} />
            </button>
            <div className="strip-header" style={{ marginBottom: "0.5rem" }}>
              <span className="promo-sponsored">Launch Partner</span>
            </div>
            <div className="strip-content">
              <div>Stop wasting your weekends filling out the same forms over and over to submit your startup.</div>
              <div 
                className="strip-link" 
                onClick={handleCtaBottomStrip}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    handleCtaBottomStrip();
                  }
                }}
              >
                LET US DO IT FOR YOU ↗
              </div>
            </div>
          </div>
        </GlareEffect>
      </div>

      <button
        onClick={scrollToTop}
        className={`back-to-top-btn ${showBackToTop ? "visible" : ""}`}
        aria-label="Back to top"
        title="Back to top"
      >
        <CaretUp size={24} weight="bold" />
      </button>

      {/* Load Cloudflare Turnstile script dynamically */}
      <Script 
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" 
        strategy="afterInteractive" 
      />
      </ClickSpark>
    </div>
  );
}
