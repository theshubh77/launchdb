/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;
const DIRECTORY_SOURCE_URL =
  'https://raw.githubusercontent.com/theshubh77/awesome-saas-directories/master/launchdb.json';
const FALLBACK_DATA_PATH = path.resolve(__dirname, '../../public/launchdb-fallback.json');
const SOURCE_FETCH_TIMEOUT_MS = 3500;

/**
 * Formats directory count identically to LaunchDB UI, SEO metadata, and README scripts:
 * e.g. 42 -> "42", 132 -> "100+", 152 -> "150+", 233 -> "200+", 260 -> "250+".
 */
function formatDirectoryCount(count) {
  const normalized = Number(count);
  if (!Number.isFinite(normalized) || normalized < 0) {
    throw new Error(`Invalid directory count: ${count}`);
  }
  const wholeCount = Math.floor(normalized);
  if (wholeCount < 50) {
    return `${wholeCount}`;
  }
  return `${Math.floor(wholeCount / 50) * 50}+`;
}

/**
 * Escapes XML special characters before embedding dynamic values inside SVG markup.
 */
function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Estimates horizontal text width for geometric Outfit glyphs so dynamic badge pills
 * keep symmetric padding across any count (e.g. "45", "100+", "200+", "1000+").
 */
function measureOutfitTextWidth(text, fontSize, fontWeight = 500) {
  const narrowChars = new Set(['i', 'l', 'I', '!', '.', ',', ':', ';', '|', ' ']);
  const slimChars = new Set(['f', 'j', 'r', 't', '1', '-']);
  const wideChars = new Set(['m', 'w', 'M', 'W', 'G', 'O', 'Q', 'D', '&', '@']);

  let units = 0;
  for (const ch of String(text || '')) {
    if (narrowChars.has(ch)) {
      units += ch === ' ' ? 0.28 : 0.27;
    } else if (slimChars.has(ch)) {
      units += 0.38;
    } else if (wideChars.has(ch)) {
      units += 0.78;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else {
      units += 0.54;
    }
  }

  const weightFactor = fontWeight >= 700 ? 1.03 : fontWeight <= 400 ? 0.98 : 1.0;
  return Math.round(units * fontSize * weightFactor * 0.935);
}

/**
 * Builds the 1200x630 (1.91:1) dark-mode hero SVG vector with dynamic directory count.
 */
function renderHeroOgSvg({ count, formattedCount } = {}) {
  const resolvedFormatted =
    typeof formattedCount === 'string' && formattedCount.trim()
      ? formattedCount.trim()
      : formatDirectoryCount(count);

  const safeCountText = escapeXml(resolvedFormatted);
  const pillLabel = `${resolvedFormatted} Active Directories & Launchpads`;
  const pillFontSize = 18;
  const pillPadX = 22;
  const iconSize = 20;
  const iconGap = 10;
  const measuredLabelWidth = measureOutfitTextWidth(pillLabel, pillFontSize, 500);
  const pillWidth = Math.max(
    300,
    Math.ceil(pillPadX * 2 + iconSize + iconGap + measuredLabelWidth)
  );
  const pillHeight = 48;
  const pillX = Math.round((OG_IMAGE_WIDTH - pillWidth) / 2);
  const pillY = 176;
  const pillRightX = pillX + pillWidth;
  const iconX = pillX + pillPadX;
  const textX = iconX + iconSize + iconGap;

  // Title lockup: [70px Rocket] + 18px gap + "LaunchDB" (~340px at 76px Bold)
  const titleLockupWidth = 428;
  const titleX = Math.round((OG_IMAGE_WIDTH - titleLockupWidth) / 2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}" fill="none">
  <defs>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;700&amp;display=swap');
      .font-sans {
        font-family: 'Outfit', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
    </style>

    <!-- Page Dark Background & Radial Glows (.page-dark-bg) -->
    <radialGradient id="hero-violet-glow" cx="600" cy="200" r="590" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.35" />
      <stop offset="50%" stop-color="#8b5cf6" stop-opacity="0.175" />
      <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0" />
    </radialGradient>

    <radialGradient id="hero-indigo-glow" cx="960" cy="640" r="760" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6366f1" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#6366f1" stop-opacity="0" />
    </radialGradient>

    <!-- StarBorder Magenta Shimmer Rim -->
    <linearGradient id="star-border-top" x1="${pillX}" y1="${pillY}" x2="${pillRightX}" y2="${pillY}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1e2633" />
      <stop offset="18%" stop-color="#ff00ff" stop-opacity="0.82" />
      <stop offset="44%" stop-color="#1e2633" />
      <stop offset="100%" stop-color="#1e2633" />
    </linearGradient>

    <linearGradient id="star-border-bottom" x1="${pillX}" y1="${pillY + pillHeight}" x2="${pillRightX}" y2="${pillY + pillHeight}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1e2633" />
      <stop offset="56%" stop-color="#1e2633" />
      <stop offset="82%" stop-color="#ff00ff" stop-opacity="0.82" />
      <stop offset="100%" stop-color="#1e2633" />
    </linearGradient>

    <!-- Rocket Gradients -->
    <linearGradient id="rocket-body-grad" x1="20" y1="8" x2="44" y2="42" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="65%" stop-color="#f1f5f9" />
      <stop offset="100%" stop-color="#cbd5e1" />
    </linearGradient>

    <linearGradient id="rocket-red-grad" x1="24" y1="6" x2="42" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ff2e55" />
      <stop offset="100%" stop-color="#e11d48" />
    </linearGradient>

    <linearGradient id="rocket-window-grad" x1="28" y1="21" x2="36" y2="29" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#7dd3fc" />
      <stop offset="100%" stop-color="#0284c7" />
    </linearGradient>

    <linearGradient id="rocket-flame-outer" x1="32" y1="45" x2="32" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fb923c" />
      <stop offset="100%" stop-color="#f97316" />
    </linearGradient>

    <linearGradient id="rocket-flame-inner" x1="32" y1="45" x2="32" y2="55" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fef08a" />
      <stop offset="100%" stop-color="#facc15" />
    </linearGradient>

    <clipPath id="rocket-body-clip">
      <path d="M32 6 C39 12.5, 42.5 23, 41.5 34 C40.8 38.5, 39.2 41.5, 37.5 43 L26.5 43 C24.8 41.5, 23.2 38.5, 22.5 34 C21.5 23, 25 12.5, 32 6 Z" />
    </clipPath>
  </defs>

  <!-- Background (.page-dark-bg) -->
  <g id="background">
    <rect width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" fill="#020617" />
    <rect width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" fill="url(#hero-violet-glow)" />
    <rect width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" fill="url(#hero-indigo-glow)" />
  </g>

  <!-- Centered Hero Section (.hero-section) -->
  <g id="hero-section">
    <!-- StarBorder Announcement Pill -->
    <g id="hero-pill">
      <rect x="${pillX}" y="${pillY}" width="${pillWidth}" height="${pillHeight}" rx="${pillHeight / 2}" fill="#020617" stroke="url(#star-border-top)" stroke-width="1.25" />
      <rect x="${pillX}" y="${pillY}" width="${pillWidth}" height="${pillHeight}" rx="${pillHeight / 2}" fill="none" stroke="url(#star-border-bottom)" stroke-width="1.25" />
      <rect x="${pillX + 1}" y="${pillY + 1}" width="${pillWidth - 2}" height="${pillHeight - 2}" rx="${(pillHeight - 2) / 2}" fill="#020617" stroke="#1e2633" stroke-width="1" />
      <g transform="translate(${iconX}, ${pillY + Math.round((pillHeight - iconSize) / 2)}) scale(${iconSize / 256})" fill="#2563eb">
        <path d="M213.85,125.46l-112,120a8,8,0,0,1-13.69-7l14.66-73.33L45.19,143.49a8,8,0,0,1-3-13l112-120a8,8,0,0,1,13.69,7L153.18,90.9l57.63,21.61a8,8,0,0,1,3,12.95Z" />
      </g>
      <text x="${textX}" y="${pillY + 30}" class="font-sans" font-size="${pillFontSize}" font-weight="500" fill="#f3f4f6">${escapeXml(pillLabel)}</text>
    </g>

    <!-- Hero Title: Rocket + LaunchDB -->
    <g id="hero-title" transform="translate(${titleX}, 260)">
      <g transform="translate(0, 4) scale(1.09375) rotate(45 32 32)">
        <path d="M27.5 45 C25.5 51, 26.5 57.5, 30.5 60 C31.2 57.5, 31.8 56.5, 32.2 56.5 C32.8 56.5, 33.4 58.2, 34 59.5 C37.5 56.8, 38.5 50.5, 36.5 45 Z" fill="url(#rocket-flame-outer)" />
        <path d="M29.5 45.5 C28.5 49.5, 29.5 53.5, 32 55.5 C34.5 53.5, 35.5 49.5, 34.5 45.5 Z" fill="url(#rocket-flame-inner)" />
        <path d="M27 42 L37 42 L35.5 46.2 Q32 47 28.5 46.2 Z" fill="#3b1d5e" />
        <path d="M23 32 C17.5 34.5, 14.5 39, 15 44.5 C17.5 42.5, 21.5 41.8, 25.5 42.2 Z" fill="url(#rocket-red-grad)" />
        <path d="M41 32 C46.5 34.5, 49.5 39, 49 44.5 C46.5 42.5, 42.5 41.8, 38.5 42.2 Z" fill="url(#rocket-red-grad)" />
        <g clip-path="url(#rocket-body-clip)">
          <path d="M32 6 C39 12.5, 42.5 23, 41.5 34 C40.8 38.5, 39.2 41.5, 37.5 43 L26.5 43 C24.8 41.5, 23.2 38.5, 22.5 34 C21.5 23, 25 12.5, 32 6 Z" fill="url(#rocket-body-grad)" />
          <path d="M22 6 H42 V15.8 Q32 13.8 22 15.8 Z" fill="url(#rocket-red-grad)" />
        </g>
        <circle cx="32" cy="25" r="6.2" fill="#8b8a9e" />
        <circle cx="32" cy="25" r="4.3" fill="url(#rocket-window-grad)" />
        <circle cx="30.8" cy="23.5" r="1.15" fill="#e0f2fe" opacity="0.85" />
        <path d="M32 33.5 C34.2 37.5, 34.5 42.5, 32 46.8 C29.5 42.5, 29.8 37.5, 32 33.5 Z" fill="url(#rocket-red-grad)" />
      </g>
      <text x="88" y="64" class="font-sans" font-size="76" font-weight="700" letter-spacing="-1.52" fill="#f3f4f6">LaunchDB</text>
    </g>

    <!-- Hero Description (.hero-desc) -->
    <g id="hero-desc">
      <text x="600" y="396" text-anchor="middle" class="font-sans" font-size="24.5" font-weight="400" fill="#cbd5e1">
        <tspan x="600" dy="0">Discover ${safeCountText} platforms, subreddits, communities, and directories</tspan>
        <tspan x="600" dy="39.2">to submit your SaaS, build backlinks, and find early adopters.</tspan>
      </text>
    </g>
  </g>
</svg>`;
}

/**
 * Resolves the live directory count from the source GitHub dataset with graceful
 * fallback to the local static dataset snapshot.
 */
async function resolveLiveDirectoryCount({
  fetchImpl = globalThis.fetch,
  fallbackPath = FALLBACK_DATA_PATH,
} = {}) {
  try {
    const response = await fetchImpl(DIRECTORY_SOURCE_URL, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LaunchDB-OG-Generator/1.0',
      },
      signal: AbortSignal.timeout(SOURCE_FETCH_TIMEOUT_MS),
    });

    if (response && response.ok) {
      const json = await response.json();
      if (Array.isArray(json) && json.length > 0) {
        return {
          count: json.length,
          formattedCount: formatDirectoryCount(json.length),
          source: 'live',
        };
      }
    }
  } catch {
    // Fall back to local repository snapshot cleanly on transient network or rate-limit errors.
  }

  try {
    const rawFallback = fs.readFileSync(fallbackPath, 'utf8');
    const fallbackJson = JSON.parse(rawFallback);
    if (Array.isArray(fallbackJson) && fallbackJson.length > 0) {
      return {
        count: fallbackJson.length,
        formattedCount: formatDirectoryCount(fallbackJson.length),
        source: 'fallback',
      };
    }
  } catch {
    // Fallback file unreadable or missing in test overrides.
  }

  return {
    count: 200,
    formattedCount: '200+',
    source: 'default',
  };
}

module.exports = {
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  DIRECTORY_SOURCE_URL,
  FALLBACK_DATA_PATH,
  formatDirectoryCount,
  escapeXml,
  measureOutfitTextWidth,
  renderHeroOgSvg,
  resolveLiveDirectoryCount,
};
