# Design System & Architecture - LaunchDB

LaunchDB is styled using modern, structured Vanilla CSS inside [globals.css](app/globals.css) and leverages a high-end, responsive system that runs efficiently on both desktop and mobile screens.

---

## 1. Design Tokens & Color Palette
The website is designed with a premium, slate-charcoal dark interface by default, avoiding heavy neon gradients to look clean and professional rather than like generic AI template slop.

| Token | Variable | Value | Description |
| :--- | :--- | :--- | :--- |
| Primary BG | `--bg-primary` | `#020617` | Base background for the page body |
| Secondary BG | `--bg-secondary` | `#10141b` | Background for cards, filter panels, FAQ items, and footer |
| Tertiary BG | `--bg-tertiary` | `#171d26` | Background for inputs and interactive hover states |
| Border Color | `--border-color` | `#1e2633` | Standard border line color |
| Border Hover | `--border-hover` | `#2d3b4f` | Active border line color on hover |
| Text Primary | `--text-primary` | `#f3f4f6` | Main white titles and values |
| Text Secondary| `--text-secondary`| `#9ca3af` | Gray descriptions and secondary labels |
| Accent Color | `--accent-primary`| `#2563eb` | Brand blue color for links and active states |

### Platform Badges
Platform tags on cards are customized using Phosphor icons and harmonized translucent borders and backgrounds:
- **Reddit**: Orange (`#ff4500`)
- **X (Twitter)**: Clean light grey (`#e5e7eb`)
- **Facebook**: Facebook blue (`#1877f2`)
- **GitHub**: Off-white/slate (`#c9d1d9`)
- **Web Directory**: Emerald green (`#10b981`)

### Domain Rating (DR) Pill
For Web Directories with a valid rating, a Domain Rating (DR) pill is displayed:
- **Style**: Soft accent background (`rgba(37, 99, 235, 0.08)` on dark, `0.05` on light) and solid `--accent-primary` text.
- **Position**: Aligned horizontally in the same row, positioned **before** (to the left of) the "Web Directory" badge.
- **Cursor & Selection**: Configured with `cursor: default` and `user-select: none` to prevent text-selection highlights.

### Native Tooltips
All platform chips and DR pills implement legacy, native browser tooltips via the standard HTML `title` attribute for clean accessibility:
- **DR Pill**: `title="Domain Rating powered by Ahrefs"`
- **Web Directory Chip**: `title="Web Directory"`
- **Reddit Chip**: `title="Reddit Community"`
- **X (Twitter) Chip**: `title="X (Twitter) Community"`
- **Facebook Chip**: `title="Facebook Group"`
- **GitHub Chip**: `title="GitHub Repository"`

---

## 2. Typography
We use Outfit for prominent headlines and Inter for clean, legible body copy, imported dynamically via Next.js Google Fonts optimization.

- **Hero Title**: Font-family `Outfit`, size `3.5rem` (56px) on desktop, font-weight `700`, with a subtle white-to-grey text fill gradient.
- **Card Titles & Section Headings**: Font-family `Outfit`, font-weight `600`/`700` respectively.
- **Descriptions & Body Text**: Font-family `Inter`, font-weight `400` (normal), line-height `1.5` for excellent readability.

---

## 3. UI Component Structure
The application is structured into the following semantic blocks:
1. **Shared Navigation & Footer**: Sticky header ([SiteNav](components/SiteNav.tsx)) paired with [SiteFooter](components/SiteFooter.tsx) (spotlight badges, author tooltip, social links, disclosure, and contextual footer links showing the other two routes among `Browse Directories`, `Changelog`, and `Privacy Policy`). On `/`, `SiteNav` shows an icon-only Changelog link (hidden on `/changelog`) with rewind hover animation alongside GitHub, theme toggle, Buy Me a Coffee, and `Submit Directory`; on `/changelog` and `/privacy`, the desktop CTA switches to `Browse Directories` (hidden on mobile navbar in favor of the mobile hero CTA).
2. **Hero Header**: Uses shared `.hero-section` and `.hero-desc` spacing (matching across `/` and `/changelog` desktop), `StarBorder` pill tag, title, and scroll-driven blur/fade animation (`useHeroScrollEffect`).
3. **Control & Filter Panel**: Integrates search and platform category chips with item counts, paired with the stats toolbar directly below for Domain Rating (DR) filtering (`All DR`, `DR 70+`, `DR 50+`, `DR 30+`, `DR < 30`), sorting (`Curated`, `Highest DR`, `Lowest DR`, `Name A → Z`, `Name Z → A`, `Newest Added`), and filter reset controls.
4. **Directory Grid**: Multi-column responsive cards grid displaying [DirectoryCard](components/DirectoryCard.tsx) elements.
5. **Changelog Timeline (`/changelog`)**: Filterable vertical release timeline (`All Updates`, `Features`, `Improvements`, `Fixes` synced via `?category=`), neutral `var(--border-hover)` rail fading at the final entry, stacked sticky category icons for multi-type milestones, multi-PR badges (`prNumber` / `prNumbers`), mobile hero `Browse Directories` action, and single-card-per-date automated Gemini AI + fallback summaries triggered on `main` pushes, off-peak cron, and manual dispatch ([public/changelog.json](public/changelog.json)).
6. **FAQ Section**: Simple card questions & answers providing critical context for visitors and scrapers.
7. **Submission, Report & AI Modals**: Submit Directory, Report Broken Link ([page.tsx](app/page.tsx)), and [GenerateDescriptionModal](components/GenerateDescriptionModal.tsx) share the icons-only horizontal [VerificationStepper](components/VerificationStepper.tsx) (`checking_duplicates` → `checking_dr` → `generating_description` / `submitting_directory`), animated hint placeholders, a dismissible **Generate with AI** spotlight beacon and feature callout beneath the Description field, Cloudflare Turnstile checks, and session blocked-link persistence across equivalent URLs.
8. **Privacy Policy Page (`/privacy`)**: Dedicated transparency page detailing all active telemetry stacks (PostHog with Session Replay, Google Analytics, Vercel Analytics & Speed Insights), public GitHub issue handling, AI metadata drafting, Cloudflare Turnstile, and local storage/cookies.

---

## 4. Performance & Optimizations

### Static Export
Next.js is configured for static exports (`output: 'export'`), allowing the entire site to be built as a set of flat HTML, CSS, and JS files. This guarantees page load times of under 100ms when served from the Vercel CDN edge.

### Real-time Fetch & Resilient Fallbacks
Directory data is fetched on load from the master branch raw JSON:
`https://raw.githubusercontent.com/theshubh77/awesome-saas-directories/master/launchdb.json`
If the GitHub CDN is blocked or rate-limited, the system falls back to a locally-served copy at [launchdb-fallback.json](public/launchdb-fallback.json) seamlessly.

Similarly, `/changelog` statically bundles [changelog.json](public/changelog.json) for instant first paint and checks the `main` branch raw file at runtime, updating only when the remote payload is strictly newer than the bundled snapshot (`shouldUseRemoteChangelog`).

### Lazyloading & Observer-based Render Pagination
To prevent initial render slowdowns for 120+ DOM elements, the cards grid displays the first 24 cards. An `IntersectionObserver` element at the footer triggers the rendering of 24 additional cards as the user scrolls, making the layout fast and smooth.

---

## 5. SEO, AIO, AEO, and GEO Optimizations

- **Search Engine Optimization (SEO)**: Traditional tags, canonical links, and shared dynamic `1200×630` Open Graph / Twitter card image helpers ([og.ts](app/utils/og.ts) pointing to `/api/og`) are placed in [layout.tsx](app/layout.tsx), [app/changelog/layout.tsx](app/changelog/layout.tsx), and [app/privacy/layout.tsx](app/privacy/layout.tsx), with all three routes and their `/api/og` image URLs registered in [sitemap.ts](app/sitemap.ts). High-performance static exports maximize Google Core Web Vitals score.
- **Artificial Intelligence Optimization (AIO)**: Semantic HTML tags (`<header>`, `<main>`, `<section>`, `<article>`) and descriptive `aria-` labels ensure AI crawlers (like GPTBot, OAI-SearchBot) can read and index the listings perfectly.
- **Answer Engine Optimization (AEO)**: A dedicated QA FAQ section answers direct search queries ("What is LaunchDB?", "Why submit SaaS to directories?") that answer engines pull directly for snippets.
- **Generative Engine Optimization (GEO)**: Structured JSON-LD schemas (`ImageObject`, `WebSite`, `WebApplication`, `Person`, `FAQPage`, `ItemList` on `/`, connected `ImageObject`, `WebPage`, `ItemList` on `/changelog`, and connected `ImageObject`, `WebPage` on `/privacy`) map directories, FAQs, product releases, privacy disclosures, and the dynamic `/api/og` card in machine-readable form for LLMs.
