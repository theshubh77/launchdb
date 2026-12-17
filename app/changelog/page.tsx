"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CaretUp,
  ClockCounterClockwise,
  GitCommit,
  GitPullRequest,
  Sparkle,
  SquaresFour,
  TrendUp,
  Wrench,
} from "@phosphor-icons/react";
import ClickSpark from "../../components/ClickSpark";
import SiteNav from "../../components/SiteNav";
import SiteFooter from "../../components/SiteFooter";
import StarBorder from "../../components/StarBorder";
import initialChangelog from "../../public/changelog.json";
import {
  CHANGELOG_CATEGORIES,
  CHANGELOG_CATEGORY_META,
  type ChangelogCategory,
  type ChangelogData,
  type ChangelogEntry,
  filterChangelogEntries,
  formatChangelogDate,
  getCategoryCounts,
  getEntryCategories,
  getEntryPrNumbers,
  isValidChangelogCategory,
  shouldUseRemoteChangelog,
} from "../utils/changelog";
import { useTheme } from "../utils/useTheme";
import { useHeroScrollEffect } from "../utils/useHeroScrollEffect";
import { trackEvent } from "../utils/analytics";

type CategoryFilter = "all" | ChangelogCategory;

const REMOTE_CHANGELOG_URL =
  "https://raw.githubusercontent.com/theshubh77/launchdb/main/public/changelog.json";
const CATEGORY_CHANGE_EVENT = "launchdb-changelog-category";

const CATEGORY_ICONS: Record<ChangelogCategory, React.ReactNode> = {
  feature: <Sparkle size={14} weight="fill" />,
  improvement: <TrendUp size={14} weight="bold" />,
  fix: <Wrench size={14} weight="bold" />,
};

function subscribeCategoryQuery(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(CATEGORY_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(CATEGORY_CHANGE_EVENT, callback);
  };
}

function getClientCategoryFilter(): CategoryFilter {
  const param = new URLSearchParams(window.location.search).get("category");
  return isValidChangelogCategory(param) ? param : "all";
}

function getServerCategoryFilter(): CategoryFilter {
  return "all";
}

export default function ChangelogPage() {
  const { theme, mounted, toggleTheme } = useTheme();
  const initialData = initialChangelog as ChangelogData;
  const [changelog, setChangelog] = useState<ChangelogData>(initialData);
  const categoryFilter = useSyncExternalStore(
    subscribeCategoryQuery,
    getClientCategoryFilter,
    getServerCategoryFilter
  );
  const [isSticky, setIsSticky] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { heroRef, showBackToTop } = useHeroScrollEffect<HTMLElement>();

  // Detect when the changelog filter bar becomes sticky (matching homepage)
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsSticky(!entry.isIntersecting);
      },
      {
        threshold: [0],
        rootMargin: "-1px 0px 0px 0px",
      }
    );

    observer.observe(sentinel);
    return () => {
      observer.unobserve(sentinel);
    };
  }, []);

  // Fetch freshest changelog.json from GitHub while never downgrading a newer bundled snapshot
  useEffect(() => {
    let active = true;

    async function fetchLatestChangelog() {
      try {
        const res = await fetch(REMOTE_CHANGELOG_URL);
        if (!res.ok) return;
        const data = (await res.json()) as Partial<ChangelogData>;
        if (!active || !shouldUseRemoteChangelog(data, initialData)) {
          return;
        }

        setChangelog({
          lastProcessedCommit: data.lastProcessedCommit || "",
          updatedAt: data.updatedAt || "",
          entries: data.entries as ChangelogEntry[],
        });
      } catch {
        // Keep bundled static snapshot on offline or rate-limited fetch
      }
    }

    fetchLatestChangelog();
    return () => {
      active = false;
    };
  }, [initialData]);

  const handleSelectCategory = useCallback((nextCategory: CategoryFilter) => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextCategory === "all") {
        url.searchParams.delete("category");
      } else {
        url.searchParams.set("category", nextCategory);
      }
      window.history.replaceState(
        {},
        "",
        url.pathname + url.search + url.hash
      );
      window.dispatchEvent(new Event(CATEGORY_CHANGE_EVENT));
      trackEvent("changelog_filtered", { category: nextCategory });

      if (window.scrollY > 300 && sentinelRef.current) {
        sentinelRef.current.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, []);

  const categoryCounts = useMemo(
    () => getCategoryCounts(changelog.entries),
    [changelog.entries]
  );

  const filteredEntries = useMemo(
    () => filterChangelogEntries(changelog.entries, categoryFilter),
    [changelog.entries, categoryFilter]
  );

  const jsonLdSchema = useMemo(
    () => ({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "ImageObject",
          "@id": "https://launchdb.vercel.app/#og-image",
          url: "https://launchdb.vercel.app/api/og",
          contentUrl: "https://launchdb.vercel.app/api/og",
          width: 1200,
          height: 630,
          encodingFormat: "image/png",
        },
        {
          "@type": "WebPage",
          "@id": "https://launchdb.vercel.app/changelog#webpage",
          url: "https://launchdb.vercel.app/changelog",
          name: "LaunchDB Changelog",
          description:
            "Timeline of features, improvements, and fixes shipped throughout the LaunchDB journey.",
          primaryImageOfPage: {
            "@id": "https://launchdb.vercel.app/#og-image",
          },
          image: {
            "@id": "https://launchdb.vercel.app/#og-image",
          },
          isPartOf: {
            "@id": "https://launchdb.vercel.app/#website",
          },
        },
        {
          "@type": "ItemList",
          "@id": "https://launchdb.vercel.app/changelog#timeline",
          name: "LaunchDB Changelog Timeline",
          numberOfItems: changelog.entries.length,
          itemListElement: changelog.entries.map((entry, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: `${entry.date}: ${entry.title}`,
            description: entry.summary,
          })),
        },
      ],
    }),
    [changelog.entries]
  );

  return (
    <div className="page-dark-bg">
      <ClickSpark
        sparkColor={theme === "light" ? "rgba(0, 0, 0, 0.4)" : "#ffffff"}
        sparkSize={10}
        sparkRadius={20}
        sparkCount={8}
        duration={400}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }}
        />

        <div className="top-header-group">
          <SiteNav
            theme={theme}
            mounted={mounted}
            onToggleTheme={toggleTheme}
            activePath="/changelog"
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
                <ClockCounterClockwise size={16} weight="bold" />
                <span>Product Journey &amp; Release Timeline</span>
              </StarBorder>
              <h1 className="hero-title">
                <span>📜</span>
                <span className="hero-title-text">Changelog</span>
              </h1>
              <p className="hero-desc">
                Every feature, design polish, and bug fix shipped throughout the
                LaunchDB journey, automatically summarized from GitHub commits.
              </p>
              <div className="changelog-hero-actions">
                <Link
                  href="/"
                  className="changelog-action-btn primary changelog-browse-hero-btn"
                >
                  <ArrowLeft size={16} weight="bold" />
                  <span>Browse Directories</span>
                </Link>
              </div>
            </div>
          </header>
        </div>

        <main className="container changelog-main">
          <div ref={sentinelRef} className="scroll-sentinel" />
          <div
            className={`controls-wrapper changelog-controls-wrapper ${
              isSticky ? "is-sticky" : ""
            }`}
          >
            <section
              className="controls-panel changelog-controls-panel"
              aria-label="Filter updates by category"
            >
              <div className="filter-group">
                <button
                  type="button"
                  onClick={() => handleSelectCategory("all")}
                  className={`filter-chip ${categoryFilter === "all" ? "active" : ""}`}
                >
                  <SquaresFour size={16} />
                  All Updates{" "}
                  <span className="filter-count">{categoryCounts.all}</span>
                </button>
                {CHANGELOG_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`filter-chip ${categoryFilter === cat ? "active" : ""}`}
                  >
                    {CATEGORY_ICONS[cat]}
                    {CHANGELOG_CATEGORY_META[cat].pluralLabel}{" "}
                    <span className="filter-count">{categoryCounts[cat]}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {filteredEntries.length > 0 ? (
            <section
              className="changelog-timeline"
              aria-label="Changelog Timeline"
            >
              {filteredEntries.map((entry) => {
                const entryCategories = getEntryCategories(entry);
                const entryPrNumbers = getEntryPrNumbers(entry);

                return (
                  <article
                    key={entry.id}
                    id={entry.id}
                    className="changelog-entry"
                  >
                    <div className="changelog-rail" aria-hidden="true">
                      <div className="changelog-node-stack">
                        {entryCategories.map((cat) => (
                          <div
                            key={cat}
                            className={`changelog-node ${cat}`}
                            title={CHANGELOG_CATEGORY_META[cat].label}
                          >
                            {CATEGORY_ICONS[cat]}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="changelog-card">
                      <div className="changelog-card-meta">
                        <time
                          dateTime={entry.date}
                          className="changelog-date"
                        >
                          {formatChangelogDate(entry.date)}
                        </time>
                        {entryCategories.map((cat) => (
                          <span
                            key={cat}
                            className={`changelog-badge ${cat}`}
                          >
                            {CATEGORY_ICONS[cat]}
                            <span>{CHANGELOG_CATEGORY_META[cat].label}</span>
                          </span>
                        ))}
                        {entryPrNumbers.map((prNum) => (
                          <a
                            key={prNum}
                            href={`https://github.com/theshubh77/launchdb/pull/${prNum}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="changelog-pr-pill"
                          >
                            <GitPullRequest size={13} weight="bold" />
                            <span>PR #{prNum}</span>
                          </a>
                        ))}
                      </div>

                      <h2 className="changelog-card-title">{entry.title}</h2>
                      <p className="changelog-card-summary">{entry.summary}</p>

                      {entry.highlights.length > 0 && (
                        <ul className="changelog-highlights">
                          {entry.highlights.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}

                      {entry.commits.length > 0 && (
                        <div className="changelog-commits">
                          {entry.commits.map((sha) => (
                            <a
                              key={sha}
                              href={`https://github.com/theshubh77/launchdb/commit/${sha}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="changelog-commit-pill"
                              title={`View commit ${sha} on GitHub`}
                            >
                              <GitCommit size={13} />
                              <span>{sha}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          ) : (
            <div className="empty-state">
              <ClockCounterClockwise size={48} className="empty-icon" />
              <h3 className="empty-title">No updates in this category</h3>
              <p className="empty-desc">
                Try switching back to All Updates to see the full LaunchDB journey.
              </p>
              <button
                type="button"
                className="empty-reset-btn"
                onClick={() => handleSelectCategory("all")}
              >
                <span>Show all updates</span>
              </button>
            </div>
          )}
        </main>

        <SiteFooter />

        <button
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className={`back-to-top-btn ${showBackToTop ? "visible" : ""}`}
          aria-label="Back to top"
          title="Back to top"
        >
          <CaretUp size={24} weight="bold" />
        </button>
      </ClickSpark>
    </div>
  );
}
