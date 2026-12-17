"use client";

import React from "react";
import Link from "next/link";
import {
  GithubLogo,
  Sun,
  Moon,
  Plus,
  ClockCounterClockwise,
  Compass,
} from "@phosphor-icons/react";

interface SiteNavProps {
  theme: "light" | "dark";
  mounted: boolean;
  onToggleTheme: () => void;
  onOpenSubmitModal?: () => void;
  activePath?: "/" | "/changelog" | "/privacy";
}

/**
 * Shared sticky top navigation header used across LaunchDB pages.
 */
export default function SiteNav({
  theme,
  mounted,
  onToggleTheme,
  onOpenSubmitModal,
  activePath = "/",
}: SiteNavProps) {
  return (
    <nav className="top-nav">
      <div className="container nav-container">
        <Link href="/" className="nav-logo">
          <span className="logo-emoji">🚀</span>
          <span className="logo-text">LaunchDB</span>
        </Link>
        <div className="nav-actions">
          {activePath !== "/changelog" && (
            <Link
              href="/changelog"
              className="nav-changelog-link"
              title="Changelog"
              aria-label="Changelog"
            >
              <ClockCounterClockwise size={34} weight="light" />
            </Link>
          )}
          <a
            href="https://github.com/theshubh77/launchdb"
            target="_blank"
            rel="noopener noreferrer"
            className="nav-github-link"
            title="GitHub"
          >
            <GithubLogo size={34} weight="light" />
          </a>
          <button
            onClick={onToggleTheme}
            className="theme-toggle-btn"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {mounted ? (
              theme === "dark" ? (
                <Sun size={34} weight="light" className="sun-icon" />
              ) : (
                <Moon size={34} weight="light" className="moon-icon" />
              )
            ) : (
              <div className="theme-toggle-placeholder" />
            )}
          </button>
          <a
            href="https://buymeacoffee.com/theshubh77"
            target="_blank"
            rel="noopener noreferrer"
            className="bmc-link"
            title="Buy Me a Coffee"
          >
            {mounted ? (
              <>
                <img
                  src="/assets/bmc-logo-dark.svg"
                  alt="Buy Me a Coffee"
                  className="bmc-logo bmc-logo-dark"
                />
                <img
                  src="/assets/bmc-logo-light.svg"
                  alt="Buy Me a Coffee"
                  className="bmc-logo bmc-logo-light"
                />
              </>
            ) : (
              <div className="bmc-logo-placeholder" />
            )}
          </a>
          {onOpenSubmitModal ? (
            <button
              onClick={onOpenSubmitModal}
              className="nav-submit-btn"
              title="Submit Directory"
            >
              <Plus size={18} weight="bold" />
              <span className="nav-submit-text">Submit Directory</span>
            </button>
          ) : activePath === "/changelog" || activePath === "/privacy" ? (
            <Link
              href="/"
              className="nav-submit-btn nav-browse-btn"
              title="Browse Directories"
            >
              <Compass size={18} weight="bold" />
              <span className="nav-submit-text">Browse Directories</span>
            </Link>
          ) : (
            <Link
              href="/?submit"
              className="nav-submit-btn"
              title="Submit Directory"
            >
              <Plus size={18} weight="bold" />
              <span className="nav-submit-text">Submit Directory</span>
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
