# Coding Agent Instructions - LaunchDB

Welcome, AI Coding Agent! This document acts as your reference guide for understanding the LaunchDB codebase, conventions, and implementation guidelines.

---

## 1. Directory Structure

```
launchdb/
├── .github/workflows/
│   ├── update-changelog.yml # Changelog generator (main code push, 02:17 UTC cron, workflow_dispatch)
│   └── update-counts.yml    # Daily directory counts & fallback JSON sync
├── api/                     # Serverless API endpoints (report-broken-link.js, submit-directory.js)
├── app/
│   ├── changelog/
│   │   ├── layout.tsx       # Static metadata, canonical, OG/Twitter tags for /changelog
│   │   └── page.tsx         # Client-rendered release timeline with category filters & JSON-LD
│   ├── utils/
│   │   ├── changelog.ts     # Taxonomy, formatting, category counts/filtering & freshness guard
│   │   ├── directory.ts     # Directory platform classification & helpers
│   │   ├── url.ts           # URL & UTM helpers
│   │   ├── useHeroScrollEffect.ts # Shared hero blur/fade scroll & back-to-top hook
│   │   └── useTheme.ts      # Shared light/dark theme hook via useSyncExternalStore
│   ├── globals.css          # Core Vanilla CSS design system and components styling
│   ├── layout.tsx           # Root layout, Google Fonts config, and global SEO meta
│   ├── not-found.tsx        # Root fallback redirect
│   ├── page.tsx             # Main directory page (search, filters, cards grid, FAQ, JSON-LD)
│   ├── robots.ts            # Robots metadata route
│   └── sitemap.ts           # Static sitemap outputting / and /changelog
├── components/
│   ├── DirectoryCard.tsx    # Reusable card component displaying favicons and platform badges
│   ├── SiteFooter.tsx       # Shared footer (spotlight badges, author tooltip, socials, disclosure)
│   └── SiteNav.tsx          # Shared sticky navbar (context-aware Changelog icon / Browse CTA, GitHub, theme)
├── public/
│   ├── changelog.json       # Bundled AI-generated changelog timeline & lastProcessedCommit watermark
│   └── launchdb-fallback.json # Snapshot copy of the directory JSON source of truth
├── scripts/
│   ├── update-changelog.mjs # Git commit/PR collector + Gemini AI & fallback changelog generator
│   └── update-counts.js     # Daily directory counter & fallback snapshot sync script
├── next.config.ts           # Next.js configurations set up for static exports
└── package.json             # Package configuration and script definitions
```

---

## 2. Core Architectural & Code Conventions

### Client-Side State & Dynamic Fetching
- The application uses client-side rendering for its core interfaces (`use client` is declared in `page.tsx`, `app/changelog/page.tsx`, and shared UI components).
- **Hydration & URL State**: Avoid calling `setState` synchronously inside `useEffect` (React 19 `react-hooks/set-state-in-effect`). Use `useSyncExternalStore` for client-synced stores like theme (`app/utils/useTheme.ts`) and URL query filters (`?category=` on `/changelog`).
- **Directories Source URL**: `https://raw.githubusercontent.com/theshubh77/awesome-saas-directories/master/launchdb.json`
- **Directories Fallback URL**: `/launchdb-fallback.json` (Keep this updated in sync with the source repository).
- **Changelog Source & Freshness**: `/changelog` bundles [public/changelog.json](public/changelog.json) statically and checks `https://raw.githubusercontent.com/theshubh77/launchdb/main/public/changelog.json` at runtime, applying remote updates only when `shouldUseRemoteChangelog` verifies the remote payload is newer than the bundled snapshot.

### Shared Shell & Changelog System
- Header and footer chrome live in [SiteNav.tsx](components/SiteNav.tsx) and [SiteFooter.tsx](components/SiteFooter.tsx).
  - On `/`, `SiteNav` shows the icon-only Changelog link (`ClockCounterClockwise`) matching the icon styling and hover cadence of GitHub/Theme controls, plus `Submit Directory`.
  - On `/changelog`, `SiteNav` hides the Changelog icon, switches the desktop navbar CTA to `Browse Directories` (hidden on mobile `<= 640px`), and moves `Browse Directories` into the hero CTA row on mobile (`<= 640px`).
- **Changelog Taxonomy** ([changelog.ts](app/utils/changelog.ts)): Entries use `categories: ChangelogCategory[]` (`"feature" | "improvement" | "fix"`) and `prNumbers?: number[]` / `prNumber?: number` (normalized via `getEntryPrNumbers`) so same-day mixed or multi-PR milestones render stacked sticky timeline icons (`changelog-node-stack`), a neutral `var(--border-hover)` timeline rail line, and every linked PR badge.
- **Automated Changelog Pipeline** ([update-changelog.mjs](scripts/update-changelog.mjs) & [update-changelog.yml](.github/workflows/update-changelog.yml)):
  - Runs automatically on code/PR pushes to `main` (ignoring docs/workflow/data-sync files and bot commits), on an off-peak daily schedule (`cron: '17 2 * * *'` / `02:17 UTC` / `07:47 IST`), and manually via `workflow_dispatch`.
  - Uses free Google Gemini API (`GEMINI_API_KEY` secret -> `gemini-2.5-flash` via Google's OpenAI-compatible endpoint; also supports `GROQ_API_KEY`, `OPENAI_API_KEY`, or custom `CHANGELOG_AI_KEY`) and falls back automatically to deterministic commit/PR summarization when no AI key is configured or when a transient AI failure occurs (`CHANGELOG_ALLOW_FALLBACK=true`).
  - Filters out automated commits (`github-actions[bot]`, `dependabot[bot]`, `[skip ci]`, `chore: update ...`) and non-product files (`README.md`, `DESIGN.md`, `AGENTS.md`, `CLAUDE.md`, `LICENSE`, `.gitignore`, `.github/workflows/*`, `public/changelog.json`, `public/launchdb-fallback.json`).
  - Enforces **strictly 1 card per calendar date** (`mergeChangelogEntries`, preserving anchor `id` while merging categories, commits, PR numbers, and deduplicated highlights), passes existing same-day card context to Gemini with highlight rescue if bullets are omitted, enforces past-tense changelog copy in both AI prompts and fallback verb mapping, validates AI JSON against real SHAs/PRs/calendar dates/non-JSON replies, and supports `--dry-run` / `--from <sha>` locally.

### Styling Guidelines (Vanilla CSS)
- **Do NOT install Tailwind CSS** or write Tailwind class names unless explicitly requested. All styling must reside inside [globals.css](app/globals.css).
- Design system colors, border-radii, transitions, and layout widths are defined as root CSS custom properties. Use these variables (`var(--variable-name)`) to ensure color consistency.
- Keep hover transitions clean and swift using standard CSS parameters. Avoid massive animations or dynamic page shifts that degrade core web vitals.

### Icons System
- LaunchDB utilizes the **Phosphor Icon Set** for all layout indicators and CTA buttons.
- Import icons from `@phosphor-icons/react` dynamically.
- Prefer explicit size parameters on icon objects (e.g. `<Globe size={16} />`) to maintain consistent line alignment.

### Platform Categorization Logic
If adding or modifying directory metadata, ensure platform classifiers inside [page.tsx](app/page.tsx) and [DirectoryCard.tsx](components/DirectoryCard.tsx) stay aligned:
- **Reddit**: Starts with `r/` or link contains `reddit.com`
- **X (Twitter)**: Starts with `x/` or link contains `x.com`/`twitter.com`
- **Facebook**: Starts with `fb/` or link contains `facebook.com`
- **GitHub**: Starts with `gh/` or link contains `github.com`
- **Web Directory**: Standard default websites

---

## 3. SEO, AIO, AEO, and GEO Guidance
- When modifying the codebase, preserve semantic HTML structures:
  - `<header>` for navigation and branding.
  - `<main>` for primary workspace interfaces.
  - `<section>` for panels and directory lists.
  - `<article>` for individual directory cards.
- **Metadata**: Root static metadata values must be declared in [layout.tsx](app/layout.tsx), and `/changelog` metadata/canonical tags in [app/changelog/layout.tsx](app/changelog/layout.tsx). Both routes must remain listed in [sitemap.ts](app/sitemap.ts).
- **AIO/GEO Schema Graph**: Ensure the JSON-LD schema generated dynamically in `page.tsx` maintains a connected Schema Graph consisting of:
  - `WebSite`: Points to LaunchDB.
  - `WebApplication`: Explains application category and operating system.
  - `Person`: Shubham Bhamare, founder and creator, linked to his social accounts (`sameAs`) and avatar (`public/assets/shubham-bhamare.webp`).
  - `FAQPage`: Schema mapping HTML FAQs for Answer Engine scraping.
  - `ItemList`: The directory items list containing up to 50 active items.
  - Note: [app/changelog/page.tsx](app/changelog/page.tsx) separately emits a connected `WebPage` + `ItemList` JSON-LD graph referencing `#website`.
- **Dynamic Count Formatting**: Any SEO-related directories count must remain fully dynamic using the rounding formula (`Math.floor(count / 50) * 50` plus `+` when `>= 50`), ensuring consistency between page headers, HTML FAQs, metadata, and JSON-LD schema properties.
- **AEO (Answer Engine Optimization)**: Maintain the HTML FAQ layout at the bottom of the page, ensuring questions use proper `h3` tags with descriptive responses to let search scrapers index them for answers.

