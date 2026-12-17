"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FacebookLogo,
  InstagramLogo,
  LinkedinLogo,
  GithubLogo,
  XLogo,
  MediumLogo,
} from "@phosphor-icons/react";

interface FooterBadgeItem {
  id: string;
  name: string;
  href: string;
  darkSrc?: string;
  lightSrc?: string;
  src?: string;
  alt: string;
  height?: number;
}

const FOOTER_BADGES: FooterBadgeItem[] = [
  {
    id: "peerlist-spotlight",
    name: "LaunchDB on Peerlist",
    href: "https://peerlist.io/theshubh77/project/launchdb",
    darkSrc:
      "https://dqy38fnwh4fqs.cloudfront.net/website/project-spotlight/project-week-rank-three-dark.svg",
    lightSrc:
      "https://dqy38fnwh4fqs.cloudfront.net/website/project-spotlight/project-week-rank-three-light.svg",
    alt: "LaunchDB on Peerlist",
    height: 56,
  },
  {
    id: "product-hunt-follow",
    name: "LaunchDB on Product Hunt",
    href: "https://www.producthunt.com/products/launchdb?utm_source=badge-follow&utm_medium=badge&utm_source=badge-launchdb",
    darkSrc:
      "https://api.producthunt.com/widgets/embed-image/v1/follow.svg?product_id=1245584&theme=dark",
    lightSrc:
      "https://api.producthunt.com/widgets/embed-image/v1/follow.svg?product_id=1245584&theme=light",
    alt: "LaunchDB - 100+ Active Directories & Launchpads to Launch Your SaaS | Product Hunt",
    height: 54,
  },
  {
    id: "nick-launches-featured",
    name: "LaunchDB on Nick Launches",
    href: "https://nicklaunches.com/products/launchdb/?utm_source=launchdb.vercel.app&utm_medium=badge&utm_campaign=featured",
    darkSrc: "https://nicklaunches.com/badges/featured-dark.png",
    lightSrc: "https://nicklaunches.com/badges/featured.png",
    alt: "LaunchDB on Nick Launches",
    height: 56,
  },
  {
    id: "saascity-featured",
    name: "LaunchDB on SaasCity",
    href: "https://saascity.io/live/launchdb",
    darkSrc: "https://saascity.io/badges/featured-dark.svg",
    lightSrc: "https://saascity.io/badges/featured-light.svg",
    alt: "LaunchDB on SaasCity",
    height: 54,
  },
  {
    id: "productsfarm-featured",
    name: "LaunchDB on ProductsFarm",
    href: "https://productsfarm.com/product/launchdb",
    darkSrc: "https://productsfarm.com/api/badge/launchdb?theme=dark",
    lightSrc: "https://productsfarm.com/api/badge/launchdb",
    alt: "LaunchDB on ProductsFarm",
    height: 48,
  },
];

const BADGE_REPEAT_COUNT = Math.max(
  1,
  Math.ceil(6 / Math.max(1, FOOTER_BADGES.length))
);
const MARQUEE_BADGES = Array.from(
  { length: BADGE_REPEAT_COUNT },
  () => FOOTER_BADGES
).flat();

const FOOTER_NAV_ITEMS: Array<{
  href: "/" | "/changelog" | "/privacy";
  label: string;
}> = [
  { href: "/", label: "Browse Directories" },
  { href: "/changelog", label: "Changelog" },
  { href: "/privacy", label: "Privacy Policy" },
];

/**
 * Shared site footer including featured badges marquee, page links, author credits, and socials.
 */
export default function SiteFooter() {
  const pathname = usePathname();
  const currentPath: "/" | "/changelog" | "/privacy" =
    pathname?.startsWith("/changelog")
      ? "/changelog"
      : pathname?.startsWith("/privacy")
      ? "/privacy"
      : "/";
  const visibleLinks = FOOTER_NAV_ITEMS.filter(
    (item) => item.href !== currentPath
  );
  return (
    <footer className="site-footer">
      <div className="container footer-content">
        {/* Infinite Horizontal Badges Marquee */}
        <div className="badges-marquee-container peerlist-badge-container">
          <div className="badges-marquee" aria-label="Featured Badges and Awards">
            <div className="badges-track">
              {MARQUEE_BADGES.map((badge, idx) => (
                <a
                  key={`badge-track-1-${badge.id}-${idx}`}
                  href={badge.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-badge-link peerlist-link"
                  title={badge.name}
                >
                  {badge.darkSrc && badge.lightSrc ? (
                    <>
                      <img
                        src={badge.darkSrc}
                        alt={badge.alt}
                        title={badge.name}
                        className="footer-badge-img peerlist-badge peerlist-badge-dark badge-theme-dark"
                        style={{
                          width: "auto",
                          height: `${badge.height || 56}px`,
                        }}
                      />
                      <img
                        src={badge.lightSrc}
                        alt={badge.alt}
                        title={badge.name}
                        className="footer-badge-img peerlist-badge peerlist-badge-light badge-theme-light"
                        style={{
                          width: "auto",
                          height: `${badge.height || 56}px`,
                        }}
                      />
                    </>
                  ) : (
                    <img
                      src={badge.src}
                      alt={badge.alt}
                      title={badge.name}
                      className="footer-badge-img"
                      style={{
                        width: "auto",
                        height: `${badge.height || 56}px`,
                      }}
                    />
                  )}
                </a>
              ))}
            </div>
            <div className="badges-track" aria-hidden="true">
              {MARQUEE_BADGES.map((badge, idx) => (
                <a
                  key={`badge-track-2-${badge.id}-${idx}`}
                  href={badge.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-badge-link peerlist-link"
                  title={badge.name}
                  tabIndex={-1}
                >
                  {badge.darkSrc && badge.lightSrc ? (
                    <>
                      <img
                        src={badge.darkSrc}
                        alt={badge.alt}
                        title={badge.name}
                        className="footer-badge-img peerlist-badge peerlist-badge-dark badge-theme-dark"
                        style={{
                          width: "auto",
                          height: `${badge.height || 56}px`,
                        }}
                      />
                      <img
                        src={badge.lightSrc}
                        alt={badge.alt}
                        title={badge.name}
                        className="footer-badge-img peerlist-badge peerlist-badge-light badge-theme-light"
                        style={{
                          width: "auto",
                          height: `${badge.height || 56}px`,
                        }}
                      />
                    </>
                  ) : (
                    <img
                      src={badge.src}
                      alt={badge.alt}
                      title={badge.name}
                      className="footer-badge-img"
                      style={{
                        width: "auto",
                        height: `${badge.height || 56}px`,
                      }}
                    />
                  )}
                </a>
              ))}
            </div>
          </div>
        </div>
        <p className="footer-text">
          Built with <span className="pulsing-heart">❤️</span> by{" "}
          <span className="footer-author-wrapper">
            <a
              href="https://linktr.ee/theshubh77"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-author-link"
            >
              Shubham Bhamare
            </a>
            <span className="author-tooltip">
              <span className="author-tooltip-avatar">
                <img
                  src="/assets/shubham-bhamare.webp"
                  alt="Shubham Bhamare"
                />
              </span>
              <span className="author-tooltip-name">Shubham Bhamare</span>
            </span>
          </span>
        </p>
        <div className="footer-socials">
          <a
            href="https://facebook.com/theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Facebook"
            className="footer-social-link"
          >
            <FacebookLogo size={24} />
          </a>
          <a
            href="https://instagram.com/theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
            className="footer-social-link"
          >
            <InstagramLogo size={24} />
          </a>
          <a
            href="https://linkedin.com/in/theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="LinkedIn"
            className="footer-social-link"
          >
            <LinkedinLogo size={24} />
          </a>
          <a
            href="https://github.com/theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub"
            className="footer-social-link"
          >
            <GithubLogo size={24} />
          </a>
          <a
            href="https://x.com/theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="X"
            className="footer-social-link"
          >
            <XLogo size={24} />
          </a>
          <a
            href="https://medium.com/@theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Medium"
            className="footer-social-link"
          >
            <MediumLogo size={24} />
          </a>
        </div>
        <p className="footer-disclosure">
          Disclosure: To keep LaunchDB running, we may earn a commission from
          affiliate links, partner sponsorships, or support from community
          donations. Thank you for your support and understanding.
        </p>
        <nav className="footer-links" aria-label="Footer navigation">
          {visibleLinks.map((item, idx) => (
            <React.Fragment key={item.href}>
              {idx > 0 && (
                <span className="footer-link-sep" aria-hidden="true">
                  •
                </span>
              )}
              <Link href={item.href} className="footer-nav-link">
                {item.label}
              </Link>
            </React.Fragment>
          ))}
        </nav>
      </div>
    </footer>
  );
}
