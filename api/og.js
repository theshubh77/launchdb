/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { initWasm, Resvg } = require('@resvg/resvg-wasm');
const {
  OG_IMAGE_WIDTH,
  renderHeroOgSvg,
  resolveLiveDirectoryCount,
} = require('./_lib/ogHeroSvg');

const OG_SVG_TEMPLATE_PATH = path.join(__dirname, '_templates', 'og-image.svg');
const MAX_OG_PNG_BYTES = 295 * 1024;
const OG_PNG_QUALITIES = [100, 95, 90, 85];

/**
 * Encodes a rendered Resvg bitmap to a high-dither palette PNG kept under 300 KB
 * without visible quality degradation across smooth hero gradients.
 */
async function encodeOptimizedOgPng(rawPixels, width, height, fallbackPngBuffer) {
  let smallestBuffer = null;

  for (const quality of OG_PNG_QUALITIES) {
    const pipeline = rawPixels
      ? sharp(rawPixels, { raw: { width, height, channels: 4 } })
      : sharp(fallbackPngBuffer);

    const candidate = await pipeline
      .removeAlpha()
      .png({
        palette: true,
        quality,
        colours: 256,
        dither: 1.0,
        compressionLevel: 9,
        effort: 9,
      })
      .toBuffer();

    if (!smallestBuffer || candidate.length < smallestBuffer.length) {
      smallestBuffer = candidate;
    }
    if (candidate.length <= MAX_OG_PNG_BYTES) {
      return candidate;
    }
  }

  return smallestBuffer;
}

let wasmInitPromise = null;
let cachedFontBuffers = null;

function loadBundledFontBuffers() {
  if (cachedFontBuffers) {
    return cachedFontBuffers;
  }

  // Static literal paths ensure Vercel serverless file tracing bundles every Outfit & Bricolage Grotesque weight.
  const regular = new Uint8Array(
    fs.readFileSync(path.join(__dirname, '_fonts', 'Outfit-Regular.ttf'))
  );
  const medium = new Uint8Array(
    fs.readFileSync(path.join(__dirname, '_fonts', 'Outfit-Medium.ttf'))
  );
  const bold = new Uint8Array(fs.readFileSync(path.join(__dirname, '_fonts', 'Outfit-Bold.ttf')));
  const bricolage72 = new Uint8Array(
    fs.readFileSync(path.join(__dirname, '_fonts', 'BricolageGrotesque-72pt-ExtraBold.ttf'))
  );
  const bricolage96 = new Uint8Array(
    fs.readFileSync(path.join(__dirname, '_fonts', 'BricolageGrotesque-ExtraBold.ttf'))
  );

  cachedFontBuffers = [regular, medium, bold, bricolage72, bricolage96];
  return cachedFontBuffers;
}

async function ensureResvgReady() {
  if (!wasmInitPromise) {
    wasmInitPromise = (async () => {
      const wasmPath = require.resolve('@resvg/resvg-wasm/index_bg.wasm');
      const wasmBuffer = fs.readFileSync(wasmPath);
      await initWasm(wasmBuffer);
    })().catch((err) => {
      wasmInitPromise = null;
      throw err;
    });
  }
  await wasmInitPromise;
  return Resvg;
}

function getQueryFormat(request) {
  if (request.query && typeof request.query.format === 'string') {
    return request.query.format.trim().toLowerCase();
  }
  if (typeof request.url === 'string' && request.url.includes('?')) {
    try {
      const parsed = new URL(request.url, 'https://launchdb.vercel.app');
      return (parsed.searchParams.get('format') || '').trim().toLowerCase();
    } catch {
      return '';
    }
  }
  return '';
}

function sendBuffer(response, statusCode, body) {
  if (typeof response.status === 'function' && typeof response.send === 'function') {
    return response.status(statusCode).send(body);
  }
  response.statusCode = statusCode;
  return response.end(body);
}

function createOgHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;

  return async function handler(request, response) {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    if (request.method === 'OPTIONS') {
      return typeof response.status === 'function'
        ? response.status(200).end()
        : ((response.statusCode = 200), response.end());
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD, OPTIONS');
      return typeof response.status === 'function' && typeof response.json === 'function'
        ? response.status(405).json({ error: 'Method Not Allowed' })
        : sendBuffer(response, 405, JSON.stringify({ error: 'Method Not Allowed' }));
    }

    try {
      const countResolver = deps.resolveDirectoryCount ?? resolveLiveDirectoryCount;
      const { formattedCount, source } = await countResolver({
        fetchImpl,
        fallbackPath: deps.fallbackPath,
      });

      const cacheControl =
        source === 'live'
          ? 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400'
          : 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600';

      response.setHeader('Cache-Control', cacheControl);
      response.setHeader('X-LaunchDB-Count', formattedCount);
      response.setHeader('X-LaunchDB-Source', source);

      const requestedFormat = getQueryFormat(request);
      const isSvgRequest = requestedFormat === 'svg';
      const svgMarkup = renderHeroOgSvg({
        formattedCount,
        forPngRender: !isSvgRequest,
        templatePath: deps.templatePath ?? OG_SVG_TEMPLATE_PATH,
      });

      if (isSvgRequest) {
        const svgBuffer = Buffer.from(svgMarkup, 'utf8');
        response.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        response.setHeader('Content-Length', String(svgBuffer.length));
        if (request.method === 'HEAD') {
          return typeof response.status === 'function'
            ? response.status(200).end()
            : ((response.statusCode = 200), response.end());
        }
        return sendBuffer(response, 200, svgBuffer);
      }

      const ResvgCtor = deps.Resvg ?? (await ensureResvgReady());
      const fontBuffers = deps.fontBuffers ?? loadBundledFontBuffers();
      const resvgInstance = new ResvgCtor(svgMarkup, {
        fitTo: { mode: 'width', value: OG_IMAGE_WIDTH },
        font: {
          fontBuffers,
          defaultFontFamily: 'Outfit',
          sansSerifFamily: 'Outfit',
        },
      });

      let renderedImage = null;
      let rawPixels = null;
      let renderedWidth = 0;
      let renderedHeight = 0;
      let fallbackPngBuffer = null;
      try {
        renderedImage = resvgInstance.render();
        if (renderedImage.pixels && renderedImage.width && renderedImage.height) {
          // Copy out of WASM linear memory before renderedImage.free() runs.
          rawPixels = Buffer.from(renderedImage.pixels);
          renderedWidth = renderedImage.width;
          renderedHeight = renderedImage.height;
        } else {
          fallbackPngBuffer = Buffer.from(renderedImage.asPng());
        }
      } finally {
        if (renderedImage && typeof renderedImage.free === 'function') {
          renderedImage.free();
        }
        if (resvgInstance && typeof resvgInstance.free === 'function') {
          resvgInstance.free();
        }
      }

      const optimizePng = deps.optimizePng ?? encodeOptimizedOgPng;
      const pngBuffer = await optimizePng(
        rawPixels,
        renderedWidth,
        renderedHeight,
        fallbackPngBuffer
      );

      response.setHeader('Content-Type', 'image/png');
      response.setHeader('Content-Length', String(pngBuffer.length));

      if (request.method === 'HEAD') {
        return typeof response.status === 'function'
          ? response.status(200).end()
          : ((response.statusCode = 200), response.end());
      }

      return sendBuffer(response, 200, pngBuffer);
    } catch (error) {
      console.error('Failed to render dynamic OG image:', error);
      response.setHeader('Cache-Control', 'no-store');
      return typeof response.status === 'function' && typeof response.json === 'function'
        ? response.status(500).json({ error: 'Failed to generate image' })
        : sendBuffer(response, 500, JSON.stringify({ error: 'Failed to generate image' }));
    }
  };
}

const handler = createOgHandler();
handler.createOgHandler = createOgHandler;
handler.getQueryFormat = getQueryFormat;

module.exports = handler;
