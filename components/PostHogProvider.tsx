"use client";

import React, { useEffect } from "react";
import posthog from "posthog-js";
import { PostHogProvider as PHProvider } from "posthog-js/react";
import { getPostHogConfig, isPostHogReady } from "../app/utils/analytics";

interface PostHogProviderProps {
  children: React.ReactNode;
}

/**
 * Initializes PostHog cleanly on static-exported Next.js client routes when NEXT_PUBLIC_POSTHOG_KEY is set.
 */
export default function PostHogProvider({ children }: PostHogProviderProps) {
  const { apiKey, apiHost } = getPostHogConfig();

  useEffect(() => {
    if (!apiKey || isPostHogReady()) return;

    posthog.init(apiKey, {
      api_host: apiHost,
      defaults: "2026-01-30",
      person_profiles: "identified_only",
    });
  }, [apiKey, apiHost]);

  if (!apiKey) {
    return <>{children}</>;
  }

  return <PHProvider client={posthog}>{children}</PHProvider>;
}
