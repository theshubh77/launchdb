import fallbackData from "../../public/launchdb-fallback.json";

/**
 * Formats directory counts cleanly by rounding >= 50 down to multiples of 50.
 */
export function getFormattedCount(count: number): string {
  if (count < 50) return `${count}`;
  return `${Math.floor(count / 50) * 50}+`;
}

export const formattedDirectoryCount = getFormattedCount(fallbackData.length);

const sharedOgAlt = `LaunchDB - ${formattedDirectoryCount} SaaS directories & launchpads`;

/**
 * Shared dynamic Open Graph & Twitter card image definitions pointing to /api/og.
 */
export const sharedOpenGraphImages = [
  {
    url: "/api/og",
    width: 1200,
    height: 630,
    type: "image/png",
    alt: sharedOgAlt,
  },
];

export const sharedTwitterImages = [
  {
    url: "/api/og",
    width: 1200,
    height: 630,
    alt: sharedOgAlt,
  },
];
