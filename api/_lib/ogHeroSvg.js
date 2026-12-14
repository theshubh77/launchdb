/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;
const DIRECTORY_SOURCE_URL =
  'https://raw.githubusercontent.com/theshubh77/awesome-saas-directories/master/launchdb.json';
const FALLBACK_DATA_PATH = path.resolve(__dirname, '../../public/launchdb-fallback.json');
const OG_TEMPLATE_PATH = path.resolve(__dirname, '../_templates/og-image.svg');
const SOURCE_FETCH_TIMEOUT_MS = 3500;

let cachedSvgTemplate = null;

/**
 * Loads and caches the base 1200x630 OG SVG template verbatim from disk.
 */
function loadOgSvgTemplate(templatePath = OG_TEMPLATE_PATH) {
  if (templatePath === OG_TEMPLATE_PATH && cachedSvgTemplate !== null) {
    return cachedSvgTemplate;
  }
  const contents = fs.readFileSync(templatePath, 'utf8');
  if (templatePath === OG_TEMPLATE_PATH) {
    cachedSvgTemplate = contents;
  }
  return contents;
}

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
 * Injects the live rounded directory count into the 1200x630 (1.91:1) SVG template.
 * When rendering to PNG via Resvg, maps optical-size family names to bundled static TTFs.
 */
function renderHeroOgSvg({ count, formattedCount, forPngRender = false, templatePath } = {}) {
  const resolvedFormatted =
    typeof formattedCount === 'string' && formattedCount.trim()
      ? formattedCount.trim()
      : formatDirectoryCount(count);

  const safeCountText = escapeXml(resolvedFormatted);
  let svg = loadOgSvgTemplate(templatePath);

  const countNodePattern = /(<text\b[^>]*\bid="Count"[^>]*>)[\s\S]*?(<\/text>)/;
  if (!countNodePattern.test(svg)) {
    throw new Error('OG SVG template is missing the dynamic id="Count" text element.');
  }

  svg = svg.replace(countNodePattern, (_, openTag, closeTag) => {
    let updatedOpenTag = openTag;
    if (resolvedFormatted.length >= 5) {
      // Scale down 5-char milestones (e.g. "1000+") cleanly to avoid overlapping side icon tiles.
      updatedOpenTag = updatedOpenTag
        .replace(/font-size="280"/, 'font-size="225"')
        .replace(/y="343\.4"/, 'y="324"');
    }
    return `${updatedOpenTag}${safeCountText}${closeTag}`;
  });

  if (forPngRender) {
    // Resvg reads static TTF internal family names ("Bricolage Grotesque 72pt" / "96pt") rather than variable WOFF2 axes.
    svg = svg
      .replace(
        /(<text\b[^>]*\bid="headline"[^>]*font-family=")Bricolage Grotesque(")/,
        '$1Bricolage Grotesque 72pt$2'
      )
      .replace(
        /(<text\b[^>]*\bid="Count"[^>]*font-family=")Bricolage Grotesque(")/,
        '$1Bricolage Grotesque 96pt$2'
      );
  }

  return svg;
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
  OG_TEMPLATE_PATH,
  formatDirectoryCount,
  escapeXml,
  loadOgSvgTemplate,
  renderHeroOgSvg,
  resolveLiveDirectoryCount,
};
