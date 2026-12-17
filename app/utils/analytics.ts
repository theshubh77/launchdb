import posthog from "posthog-js";

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

export type AnalyticsProperties = Record<
  string,
  string | number | boolean | null | undefined
>;

/**
 * Reads client-side PostHog configuration from public environment variables.
 */
export function getPostHogConfig(): { apiKey: string; apiHost: string } {
  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() || "";
  const apiHost =
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST;
  return { apiKey, apiHost };
}

/**
 * Returns true once posthog-js has been initialized in the browser.
 */
export function isPostHogReady(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((posthog as unknown as { __loaded?: boolean }).__loaded);
}

/**
 * Sends a PostHog custom event safely when PostHog is configured and loaded.
 */
export function trackEvent(
  eventName: string,
  properties?: AnalyticsProperties
): void {
  const { apiKey } = getPostHogConfig();
  if (!apiKey || !isPostHogReady()) return;

  try {
    posthog.capture(eventName, properties);
  } catch {
    // Ignore analytics transport errors cleanly
  }
}
