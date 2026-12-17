"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowSquareOut,
  CaretUp,
  ChartLineUp,
  Cookie,
  EnvelopeSimple,
  Info,
  PaperPlaneTilt,
  ShieldCheck,
} from "@phosphor-icons/react";
import ClickSpark from "../../components/ClickSpark";
import SiteNav from "../../components/SiteNav";
import SiteFooter from "../../components/SiteFooter";
import StarBorder from "../../components/StarBorder";
import { useTheme } from "../utils/useTheme";
import { useHeroScrollEffect } from "../utils/useHeroScrollEffect";

const LAST_UPDATED_ISO = "2026-12-17";
const LAST_UPDATED_LABEL = "December 17, 2026";

export default function PrivacyPolicyPage() {
  const { theme, mounted, toggleTheme } = useTheme();
  const { heroRef, showBackToTop } = useHeroScrollEffect<HTMLElement>();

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
          "@id": "https://launchdb.vercel.app/privacy#webpage",
          url: "https://launchdb.vercel.app/privacy",
          name: "Privacy Policy - LaunchDB",
          description:
            "How LaunchDB handles analytics, security checks, directory submissions, and browser storage.",
          dateModified: LAST_UPDATED_ISO,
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
      ],
    }),
    []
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
            activePath="/privacy"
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
                <ShieldCheck size={16} weight="bold" />
                <span>Privacy &amp; Data Transparency</span>
              </StarBorder>
              <h1 className="hero-title">
                <span>🔒</span>
                <span className="hero-title-text">Privacy Policy</span>
              </h1>
              <p className="hero-desc">
                Clear details on the analytics tools, anti-abuse checks, public
                submissions, and browser storage used on LaunchDB.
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

        <main className="container privacy-main">
          <div className="privacy-meta-bar">
            <div className="privacy-meta-item">
              <span className="privacy-meta-label">Applies to:</span>
              <span className="privacy-meta-value">launchdb.vercel.app</span>
            </div>
            <div className="privacy-meta-item">
              <span className="privacy-meta-label">Last updated:</span>
              <time dateTime={LAST_UPDATED_ISO} className="privacy-meta-value">
                {LAST_UPDATED_LABEL}
              </time>
            </div>
          </div>

          <section className="privacy-sections" aria-label="Privacy Policy Sections">
            <article className="privacy-card">
              <div className="privacy-card-header">
                <span className="privacy-card-icon" aria-hidden="true">
                  <Info size={18} weight="bold" />
                </span>
                <h2 className="privacy-card-title">1. Overview &amp; No User Accounts</h2>
              </div>
              <div className="privacy-card-body">
                <p>
                  LaunchDB is a curated directory and discovery index for SaaS tools
                  and product launchpads. You do not need to create an account,
                  log in, or share an email address to browse, filter, or use the
                  directory.
                </p>
              </div>
            </article>

            <article className="privacy-card">
              <div className="privacy-card-header">
                <span className="privacy-card-icon" aria-hidden="true">
                  <ChartLineUp size={18} weight="bold" />
                </span>
                <h2 className="privacy-card-title">2. Analytics &amp; Performance Telemetry</h2>
              </div>
              <div className="privacy-card-body">
                <p>
                  To understand how visitors discover directories and to spot UI or
                  performance regressions, LaunchDB runs three analytics services:
                </p>
                <ul className="privacy-list">
                  <li>
                    <strong>PostHog</strong> (hosted at{" "}
                    <code className="privacy-inline-code">us.i.posthog.com</code>):
                    Captures aggregate product events (such as directory clicks,
                    platform/DR filter changes, sorting, modal interactions, and
                    changelog category filters), Web Vitals, console logs,
                    heatmaps, and Session Replay (retained for 30 days) using
                    cookies and browser{" "}
                    <code className="privacy-inline-code">localStorage</code>.
                    PostHog is initialized with{" "}
                    <code className="privacy-inline-code">
                      person_profiles: &quot;identified_only&quot;
                    </code>{" "}
                    so browsing visitors stay anonymous.
                  </li>
                  <li>
                    <strong>Google Analytics</strong> (property{" "}
                    <code className="privacy-inline-code">G-1ZQ1FX3D8Q</code>):
                    Uses analytics cookies (such as{" "}
                    <code className="privacy-inline-code">_ga</code>) to measure
                    traffic volume, referral sources, and page engagement.
                  </li>
                  <li>
                    <strong>Vercel Analytics &amp; Vercel Speed Insights</strong>:
                    Collects first-party, cookieless pageview counts and Core Web
                    Vitals metrics on Vercel infrastructure.
                  </li>
                </ul>
              </div>
            </article>

            <article className="privacy-card">
              <div className="privacy-card-header">
                <span className="privacy-card-icon" aria-hidden="true">
                  <PaperPlaneTilt size={18} weight="bold" />
                </span>
                <h2 className="privacy-card-title">
                  3. Submissions, Reports &amp; AI Description Generator
                </h2>
              </div>
              <div className="privacy-card-body">
                <p>
                  When you submit a directory or report a broken link, the details
                  you enter are processed as public directory metadata rather than
                  private personal data:
                </p>
                <ul className="privacy-list">
                  <li>
                    <strong>Public GitHub Issues:</strong> Directory submissions
                    (name, URL, description, platform) and broken-link reports
                    (directory name, reason, optional replacement link) are checked
                    for duplicates and Domain Rating (for web directories via
                    Ahrefs API) and published as public issues in the{" "}
                    <a
                      href="https://github.com/theshubh77/awesome-saas-directories/issues"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="privacy-link"
                    >
                      awesome-saas-directories repository
                    </a>
                    . Do not enter private or confidential information into these
                    fields.
                  </li>
                  <li>
                    <strong>AI Description Generator:</strong> When you request an
                    AI-drafted description or directory name, LaunchDB checks
                    eligibility, fetches metadata from the public URL you provide
                    (directly or via web search/extraction fallback), and sends that
                    public site context to an AI model to draft copy. Generated
                    drafts are only returned to your browser unless you submit the
                    form.
                  </li>
                </ul>
              </div>
            </article>

            <article className="privacy-card">
              <div className="privacy-card-header">
                <span className="privacy-card-icon" aria-hidden="true">
                  <Cookie size={18} weight="bold" />
                </span>
                <h2 className="privacy-card-title">
                  4. Security Checks, Cookies &amp; Local Storage
                </h2>
              </div>
              <div className="privacy-card-body">
                <p>
                  LaunchDB uses minimal browser storage and security controls to
                  remember UI preferences and protect API endpoints from spam:
                </p>
                <ul className="privacy-list">
                  <li>
                    <strong>Cloudflare Turnstile &amp; Rate Limiting:</strong> Form
                    and AI endpoints verify a single-use Cloudflare Turnstile token,
                    enforce origin/SSRF rules, and process client IP addresses in
                    short-lived server memory for sliding-window rate limiting.
                  </li>
                  <li>
                    <strong>Theme Preference:</strong> Stored in{" "}
                    <code className="privacy-inline-code">localStorage</code> under{" "}
                    <code className="privacy-inline-code">theme</code>.
                  </li>
                  <li>
                    <strong>UI Dismissals:</strong> Saved in{" "}
                    <code className="privacy-inline-code">localStorage</code> (
                    <code className="privacy-inline-code">
                      launchdb_ai_callout_dismissed
                    </code>
                    ) and a 5-hour browser cookie (
                    <code className="privacy-inline-code">
                      launchdb_promo_dismissed
                    </code>
                    ).
                  </li>
                  <li>
                    <strong>Analytics Storage:</strong> Cookies and{" "}
                    <code className="privacy-inline-code">localStorage</code>{" "}
                    managed by PostHog and Google Analytics as described in Section
                    2.
                  </li>
                </ul>
              </div>
            </article>

            <article className="privacy-card">
              <div className="privacy-card-header">
                <span className="privacy-card-icon" aria-hidden="true">
                  <ArrowSquareOut size={18} weight="bold" />
                </span>
                <h2 className="privacy-card-title">
                  5. External Links, Badges &amp; Disclosure
                </h2>
              </div>
              <div className="privacy-card-body">
                <p>
                  Clicking directory cards opens third-party platforms outside
                  LaunchDB&apos;s control and may append referral parameters (such as{" "}
                  <code className="privacy-inline-code">ref=launchdb.vercel.app</code>{" "}
                  or UTM tags). Footer spotlight badges (Peerlist, Product Hunt, Nick
                  Launches, SaasCity, ProductsFarm) and Buy Me a Coffee links also load
                  assets from or open external sites governed by their own privacy
                  policies.
                </p>
                <p>
                  As noted in the footer disclosure, LaunchDB may earn a
                  commission from affiliate links, partner sponsorships, or
                  community donations.
                </p>
              </div>
            </article>

            <article className="privacy-card">
              <div className="privacy-card-header">
                <span className="privacy-card-icon" aria-hidden="true">
                  <EnvelopeSimple size={18} weight="bold" />
                </span>
                <h2 className="privacy-card-title">6. Your Choices &amp; Contact</h2>
              </div>
              <div className="privacy-card-body">
                <p>
                  You can clear cookies and site storage anytime through your
                  browser settings, use browser tracker protections, or use Google&apos;s{" "}
                  <a
                    href="https://tools.google.com/dlpage/gaoptout"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="privacy-link"
                  >
                    Analytics Opt-out Browser Add-on
                  </a>
                  .
                </p>
                <p>
                  For privacy questions or removal requests, open an issue on{" "}
                  <a
                    href="https://github.com/theshubh77/launchdb/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="privacy-link"
                  >
                    GitHub
                  </a>{" "}
                  or reach Shubham Bhamare via{" "}
                  <a
                    href="https://linktr.ee/theshubh77"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="privacy-link"
                  >
                    Linktree
                  </a>
                  .
                </p>
              </div>
            </article>
          </section>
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
