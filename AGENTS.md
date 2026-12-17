# Coding Agent Instructions - LaunchDB

Welcome, AI Coding Agent! This document acts as your reference guide for understanding the LaunchDB codebase, conventions, and implementation guidelines.

---

## 1. Directory Structure

```
launchdb/
├── .github/workflows/
│   ├── update-changelog.yml # Changelog generator (main code push, 02:17 UTC cron, workflow_dispatch)
│   └── update-counts.yml    # Daily directory counts & fallback JSON sync
├── api/                     # Vercel serverless API endpoints & shared backend helpers
│   ├── _fonts/              # Bundled static Outfit & Bricolage Grotesque TTFs for /api/og
│   ├── _lib/
│   │   ├── directoryHelpers.js # Shared validation, SSRF, duplicate/DR, Turnstile, rate limit, Tavily/Gemini helpers
│   │   └── ogHeroSvg.js     # Hero OG SVG template injector & live directory count resolver
│   ├── _templates/
│   │   └── og-image.svg     # Canonical 1200x630 dark-mode Lavender hero SVG template
│   ├── generate-description.js # NDJSON streaming AI description & directory name generator endpoint
│   ├── og.js                # Dynamic 1200x630 PNG & SVG Open Graph image generator endpoint
│   ├── report-broken-link.js   # Hardened broken-link GitHub issue reporting endpoint
│   └── submit-directory.js     # NDJSON streaming duplicate + DR verifier & GitHub issue submission endpoint
├── app/
│   ├── changelog/
│   │   ├── layout.tsx       # Static metadata, canonical, OG/Twitter tags for /changelog
│   │   └── page.tsx         # Client-rendered release timeline with category filters & JSON-LD
│   ├── privacy/
│   │   ├── layout.tsx       # Static metadata, canonical, OG/Twitter tags for /privacy
│   │   └── page.tsx         # Client-rendered privacy & analytics policy with JSON-LD
│   ├── utils/
│   │   ├── analytics.ts     # Safe PostHog event tracking & public config helper
│   │   ├── changelog.ts     # Taxonomy, formatting, category counts/filtering & freshness guard
│   │   ├── directory.ts     # Directory platform classification & helpers
│   │   ├── ndjson.ts        # Shared client NDJSON stream reader for verification steppers
│   │   ├── og.ts            # Shared directory count formatter & /api/og Open Graph image metadata
│   │   ├── url.ts           # URL validation, canonical identity keys, platform detection & UTM helpers
│   │   ├── useHeroScrollEffect.ts # Shared hero blur/fade scroll & back-to-top hook
│   │   └── useTheme.ts      # Shared light/dark theme hook via useSyncExternalStore
│   ├── globals.css          # Core Vanilla CSS design system and components styling
│   ├── layout.tsx           # Root layout, Google Fonts config, and global SEO meta
│   ├── not-found.tsx        # Root fallback redirect
│   ├── page.tsx             # Main directory page (search, filters, cards grid, modals, FAQ, JSON-LD)
│   ├── robots.ts            # Robots metadata route
│   └── sitemap.ts           # Static sitemap outputting /, /changelog, and /privacy
├── components/
│   ├── DirectoryCard.tsx    # Reusable card component displaying favicons and platform badges
│   ├── GenerateDescriptionModal.tsx # AI description generator modal with Turnstile & stepper UI
│   ├── PostHogProvider.tsx  # Client PostHog analytics provider (pageviews & session tracking)
│   ├── SiteFooter.tsx       # Shared footer (spotlight badges, author tooltip, socials, disclosure, nav links)
│   ├── SiteNav.tsx          # Shared sticky navbar (context-aware Changelog icon / Browse CTA, GitHub, theme)
│   └── VerificationStepper.tsx # Shared horizontal stepper for AI generation & directory submission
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
- The application uses client-side rendering for its core interfaces (`use client` is declared in `page.tsx`, `app/changelog/page.tsx`, `app/privacy/page.tsx`, and shared UI components).
- **Hydration & URL State**: Avoid calling `setState` synchronously inside `useEffect` (React 19 `react-hooks/set-state-in-effect`). Use `useSyncExternalStore` for client-synced stores like theme (`app/utils/useTheme.ts`) and URL query filters (`?category=` on `/changelog`).
- **Directories Source URL**: `https://raw.githubusercontent.com/theshubh77/awesome-saas-directories/master/launchdb.json`
- **Directories Fallback URL**: `/launchdb-fallback.json` (Keep this updated in sync with the source repository).
- **Changelog Source & Freshness**: `/changelog` bundles [public/changelog.json](public/changelog.json) statically and checks `https://raw.githubusercontent.com/theshubh77/launchdb/main/public/changelog.json` at runtime, applying remote updates only when `shouldUseRemoteChangelog` verifies the remote payload is newer than the bundled snapshot.

### Shared Shell & Changelog System
- Header and footer chrome live in [SiteNav.tsx](components/SiteNav.tsx) and [SiteFooter.tsx](components/SiteFooter.tsx).
  - On `/`, `SiteNav` shows the icon-only Changelog link (`ClockCounterClockwise`) matching the icon styling and hover cadence of GitHub/Theme controls, plus `Submit Directory`.
  - On `/changelog`, `SiteNav` hides the Changelog icon, switches the desktop navbar CTA to `Browse Directories` (hidden on mobile `<= 640px`), and moves `Browse Directories` into the hero CTA row on mobile (`<= 640px`).
  - On `/privacy`, `SiteNav` switches the desktop navbar CTA to `Browse Directories` (hidden on mobile `<= 640px`) and mirrors `/changelog`'s mobile hero CTA, while `SiteFooter` displays contextual links to the other two routes among `/`, `/changelog`, and `/privacy`.
- **Changelog Taxonomy** ([changelog.ts](app/utils/changelog.ts)): Entries use `categories: ChangelogCategory[]` (`"feature" | "improvement" | "fix"`) and `prNumbers?: number[]` / `prNumber?: number` (normalized via `getEntryPrNumbers`) so same-day mixed or multi-PR milestones render stacked sticky timeline icons (`changelog-node-stack`), a neutral `var(--border-hover)` timeline rail line, and every linked PR badge.
- **Automated Changelog Pipeline** ([update-changelog.mjs](scripts/update-changelog.mjs) & [update-changelog.yml](.github/workflows/update-changelog.yml)):
  - Runs automatically on code/PR pushes to `main` (ignoring docs/workflow/data-sync files and bot commits), on an off-peak daily schedule (`cron: '17 2 * * *'` / `02:17 UTC` / `07:47 IST`), and manually via `workflow_dispatch`.
  - Uses free Google Gemini API (`GEMINI_API_KEY` secret -> `gemini-2.5-flash` via Google's OpenAI-compatible endpoint; also supports `GROQ_API_KEY`, `OPENAI_API_KEY`, or custom `CHANGELOG_AI_KEY`) and falls back automatically to deterministic commit/PR summarization when no AI key is configured or when a transient AI failure occurs (`CHANGELOG_ALLOW_FALLBACK=true`).
  - Filters out automated commits (`github-actions[bot]`, `dependabot[bot]`, `[skip ci]`, `chore: update ...`) and non-product files (`README.md`, `DESIGN.md`, `AGENTS.md`, `CLAUDE.md`, `LICENSE`, `.gitignore`, `.github/workflows/*`, `public/changelog.json`, `public/launchdb-fallback.json`).
  - Enforces **strictly 1 card per calendar date** (`mergeChangelogEntries`, preserving anchor `id` while merging categories, commits, PR numbers, and deduplicated highlights), passes existing same-day card context to Gemini with highlight rescue if bullets are omitted, enforces past-tense changelog copy in both AI prompts and fallback verb mapping, validates AI JSON against real SHAs/PRs/calendar dates/non-JSON replies, and supports `--dry-run` / `--from <sha>` locally.

### Submission Verification, AI Description Generator & API Security
- **Shared Stepper & Streaming UX** ([VerificationStepper.tsx](components/VerificationStepper.tsx), [ndjson.ts](app/utils/ndjson.ts)): Both [GenerateDescriptionModal.tsx](components/GenerateDescriptionModal.tsx) and the Submit Directory modal in [page.tsx](app/page.tsx) stream NDJSON verification updates (`checking_duplicates` → `checking_dr` → `generating_description` / `submitting_directory`) and share `duplicate` / `low_dr` blocked-link state until the submitted link changes. Turnstile widgets reset automatically on failures since tokens are single-use. Inside the Submit Directory form, the **Generate with AI** button pairs a spotlight beacon with a dismissible `.ai-feature-callout` banner (`launchdb_ai_callout_dismissed` persisted via `useSyncExternalStore` + `localStorage` and cleared automatically once generated values are applied).
- **Submission & Report Integrity** ([directoryHelpers.js](api/_lib/directoryHelpers.js), [submit-directory.js](api/submit-directory.js), [report-broken-link.js](api/report-broken-link.js), [generate-description.js](api/generate-description.js)):
  - **Duplicate & DR Gating**: Both `/api/generate-description` and `/api/submit-directory` check live/fallback dataset entries AND open `[New Directory | via LaunchDB]:` GitHub issues before running the Ahrefs free Domain Rating check (`DR > 5` on `web` directories; skipped for social/GitHub platforms). GitHub issues are only created after both checks pass.
  - **Anti-Abuse Controls**: All 3 mutation endpoints (`/api/generate-description`, `/api/submit-directory`, `/api/report-broken-link`) enforce strict `Origin` allowlisting (`applyApiSecurityHeaders` + `ALLOWED_ORIGIN`), `32 KB` JSON body limits, scoped per-IP sliding-window rate limiting using trusted reverse-proxy headers (`extractClientIp`, `consumeRateLimit`), single-use Cloudflare Turnstile verification with hostname checks (`verifyTurnstileToken`), URL/SSRF private-IP & DNS blocking (`assertSafePublicUrl`), server-derived platform enforcement (blocking spoofed non-`web` platform DR bypasses), listed-directory checks on broken-link reports, and single-line Markdown/`@mention` sanitization (`sanitizeIssuePlainText`). Never expose secret thresholds, raw upstream errors, or AI/scraping vendor names in public UI responses.
  - **Dynamic OG Endpoint** ([og.js](api/og.js), [ogHeroSvg.js](api/_lib/ogHeroSvg.js)): Read-only `GET`/`HEAD` public image endpoint cached via CDN `Cache-Control`. Injects the live rounded directory count (GitHub master JSON with fallback to `public/launchdb-fallback.json`) into [og-image.svg](api/_templates/og-image.svg), renders `1200×630` pixels via `@resvg/resvg-wasm` with bundled `Outfit` and optical `Bricolage Grotesque` (`72pt`/`96pt`) TTFs, and encodes via `sharp` into a high-dither palette PNG kept under `300 KB` (`?format=svg` serves raw SVG).
  - **AI Scraping, Naming & Prompt Rules**: `fetchWebsiteAnalysis` tries SSRF-safe direct HTML/meta fetch first (`0` Tavily credits), rejects explicit `404`/`410`/`451`, soft-404, parked, and bare shell pages without homepage/Tavily fallback, falls back to strictly URL-matched Tavily Search/Extract only for `reddit`, `x`, `facebook`, or blocked/SPA `web` pages (supporting verified third-party subreddit indexers and ranking web homepages above member/forum/blog paths), and runs `generateDirectoryDetails` to produce `110–140` char descriptions (`A ` / `The ` default, or required community openers for `reddit`, `facebook`, and `x`; `github` excluded) plus `<= 30`-char directory names (`includeName`) prefixed cleanly per `awesome-saas-directories` rules (`r/`, `x/`, `fb/`, `gh/`).
  - **Server Env Vars**: `TURNSTILE_SECRET_KEY`, `GITHUB_TOKEN`, `AHREFS_API_KEY`, `GEMINI_API_KEY`, optional `TAVILY_API_KEY`, optional `ALLOWED_ORIGIN`.
  - **Client Env Vars**: Optional `NEXT_PUBLIC_POSTHOG_KEY` (`phc_...`) and `NEXT_PUBLIC_POSTHOG_HOST` (defaults to `https://us.i.posthog.com`) for [PostHogProvider.tsx](components/PostHogProvider.tsx) and [analytics.ts](app/utils/analytics.ts).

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
- **Metadata**: Root static metadata values and canonical `/` tag must be declared in [layout.tsx](app/layout.tsx), `/changelog` metadata/canonical tags in [app/changelog/layout.tsx](app/changelog/layout.tsx), and `/privacy` metadata/canonical tags in [app/privacy/layout.tsx](app/privacy/layout.tsx). All three share the dynamic `/api/og` (`1200×630`, `image/png`) Open Graph and Twitter card image helpers from [og.ts](app/utils/og.ts), and all three routes (with `/api/og` image URLs) must remain listed in [sitemap.ts](app/sitemap.ts).
- **AIO/GEO Schema Graph**: Ensure the JSON-LD schema generated dynamically in `page.tsx` maintains a connected Schema Graph consisting of:
  - `ImageObject` (`#og-image`): Points to `https://launchdb.vercel.app/api/og` (`1200×630`, `image/png`).
  - `WebSite`: Points to LaunchDB and `#og-image`.
  - `WebApplication`: Explains application category and operating system, linked to `#og-image`.
  - `Person`: Shubham Bhamare, founder and creator, linked to his social accounts (`sameAs`) and avatar (`public/assets/shubham-bhamare.webp`).
  - `FAQPage`: Schema mapping HTML FAQs for Answer Engine scraping.
  - `ItemList`: The directory items list containing up to 50 active items.
  - Note: [app/changelog/page.tsx](app/changelog/page.tsx) separately emits a connected `ImageObject` + `WebPage` + `ItemList` JSON-LD graph referencing `#website` and `#og-image`, and [app/privacy/page.tsx](app/privacy/page.tsx) emits a connected `ImageObject` + `WebPage` JSON-LD graph referencing `#website` and `#og-image`.
- **Dynamic Count Formatting**: Any SEO-related directories count must remain fully dynamic using the rounding formula (`Math.floor(count / 50) * 50` plus `+` when `>= 50`), ensuring consistency between page headers, HTML FAQs, metadata, and JSON-LD schema properties.
- **AEO (Answer Engine Optimization)**: Maintain the HTML FAQ layout at the bottom of the page, ensuring questions use proper `h3` tags with descriptive responses to let search scrapers index them for answers.

