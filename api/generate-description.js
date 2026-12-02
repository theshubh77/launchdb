/* eslint-disable @typescript-eslint/no-require-imports */
const {
  generateDescriptionRequestSchema,
  detectPlatformFromUrl,
  findDuplicateDirectory,
  extractClientIp,
  consumeRateLimit,
  fetchWebsiteAnalysis,
  loadLaunchDbEntries,
  checkAhrefsFreeDomainRating,
  generateStrictDescription,
} = require('./_lib/directoryHelpers');

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function setCorsHeaders(response) {
  response.setHeader('Access-Control-Allow-Credentials', true);
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  response.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );
}

function parseJsonBody(body) {
  if (body && typeof body === 'object') return body;
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return {};
}

function createStreamWriter(response) {
  response.statusCode = 200;
  response.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  response.setHeader('Cache-Control', 'no-cache, no-transform');
  response.setHeader('X-Accel-Buffering', 'no');

  return {
    send(event) {
      response.write(`${JSON.stringify(event)}\n`);
      if (typeof response.flush === 'function') {
        response.flush();
      }
    },
    end() {
      response.end();
    },
  };
}

function createGenerateDescriptionHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;

  return async function handler(request, response) {
    setCorsHeaders(response);

    if (request.method === 'OPTIONS') {
      return response.status(200).end();
    }

    if (request.method !== 'POST') {
      return response.status(405).json({ error: 'Method Not Allowed' });
    }

    const body = parseJsonBody(request.body);
    const parseResult = generateDescriptionRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return response.status(400).json({ error: parseResult.error.issues[0].message });
    }

    const { link: validatedLink, turnstileToken: validatedToken } = parseResult.data;
    const clientIp = extractClientIp(request);

    const rateStatus = consumeRateLimit(clientIp, deps.now ? deps.now() : Date.now());
    if (!rateStatus.allowed) {
      response.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
      return response.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    const turnstileSecret = deps.turnstileSecretKey ?? process.env.TURNSTILE_SECRET_KEY;
    if (!turnstileSecret) {
      return response.status(500).json({ error: 'Something went wrong. Please try again later.' });
    }

    try {
      const verifyBody = {
        secret: turnstileSecret,
        response: validatedToken,
      };
      if (clientIp && clientIp !== 'unknown') {
        verifyBody.remoteip = clientIp;
      }

      const turnstileResponse = await fetchImpl(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(verifyBody),
      });

      const turnstileResult = await turnstileResponse.json();
      if (!turnstileResult?.success) {
        return response.status(400).json({ error: 'Security check failed. Please try again.' });
      }
    } catch (err) {
      console.error('Turnstile verification error:', err);
      return response
        .status(500)
        .json({ error: 'Something went wrong during verification. Please try again.' });
    }

    const stream = createStreamWriter(response);
    const platform = detectPlatformFromUrl(validatedLink);
    let checkedDomainRating = null;

    // Step 1: Duplicate directory check against LaunchDB dataset
    stream.send({ type: 'step', step: 'checking_duplicates', status: 'in_progress' });

    try {
      const entries = await loadLaunchDbEntries({
        fetchImpl,
        fallbackEntries: deps.fallbackEntries,
      });
      const duplicate = findDuplicateDirectory(validatedLink, entries);
      if (duplicate) {
        stream.send({
          type: 'error',
          step: 'checking_duplicates',
          errorCode: 'duplicate',
          message: `This directory (${duplicate.name}) is already listed on LaunchDB.`,
        });
        stream.end();
        return;
      }

      stream.send({ type: 'step', step: 'checking_duplicates', status: 'completed' });
    } catch (err) {
      console.error('Duplicate check error:', err?.message || err);
      stream.send({
        type: 'error',
        step: 'checking_duplicates',
        errorCode: 'duplicate_check_error',
        message: 'Unable to check existing directories right now. Please try again shortly.',
      });
      stream.end();
      return;
    }

    // Step 2: Domain Rating check (Web Directories only)
    stream.send({ type: 'step', step: 'checking_dr', status: 'in_progress' });

    if (platform !== 'web') {
      stream.send({
        type: 'step',
        step: 'checking_dr',
        status: 'skipped',
        detail: 'Skipped',
      });
    } else {
      try {
        const drResult = await checkAhrefsFreeDomainRating(validatedLink, {
          fetchImpl,
          ahrefsApiKey: deps.ahrefsApiKey,
        });
        checkedDomainRating = drResult.domainRating;

        if (!drResult.passes) {
          stream.send({
            type: 'error',
            step: 'checking_dr',
            errorCode: 'low_dr',
            message: "This web directory's Domain Rating is too low to be listed on LaunchDB.",
          });
          stream.end();
          return;
        }

        stream.send({
          type: 'step',
          step: 'checking_dr',
          status: 'completed',
          meta: { domainRating: drResult.domainRating },
        });
      } catch (err) {
        console.error('DR check error:', err?.message || err);
        const drErrorMessage =
          err?.code === 'AHREFS_RATE_LIMITED'
            ? 'Domain Rating check is busy right now. Please wait a moment and try again.'
            : 'Unable to verify Domain Rating right now. Please try again shortly.';
        stream.send({
          type: 'error',
          step: 'checking_dr',
          errorCode: 'dr_error',
          message: drErrorMessage,
        });
        stream.end();
        return;
      }
    }

    // Step 3: Analyze public website & generate 110-140 char description
    stream.send({ type: 'step', step: 'generating_description', status: 'in_progress' });

    let websiteAnalysis;
    try {
      websiteAnalysis = await fetchWebsiteAnalysis(validatedLink, {
        fetchImpl,
        lookupFn: deps.lookupFn,
        tavilyApiKey: deps.tavilyApiKey,
      });
    } catch (err) {
      console.error('Website fetch error:', err?.message || err);
      if (err?.code === 'TAVILY_RATE_LIMITED') {
        stream.send({
          type: 'error',
          step: 'generating_description',
          errorCode: 'site_temp_error',
          message: 'Website analysis is busy right now. Please wait a moment and try again.',
        });
        stream.end();
        return;
      }
      const siteMessage =
        err?.message === 'SSRF_BLOCKED'
          ? 'Please enter a valid public website URL.'
          : 'Could not visit that website to analyze it. Please make sure the link is live and publicly accessible, then try again.';
      stream.send({
        type: 'error',
        step: 'generating_description',
        errorCode: 'site_unreachable',
        message: siteMessage,
      });
      stream.end();
      return;
    }

    try {
      const description = await generateStrictDescription(websiteAnalysis, {
        fetchImpl,
        geminiApiKey: deps.geminiApiKey,
        geminiApiUrl: deps.geminiApiUrl,
        geminiModel: deps.geminiModel,
        platform,
      });

      stream.send({ type: 'step', step: 'generating_description', status: 'completed' });
      stream.send({
        type: 'success',
        description,
        link: validatedLink,
        platform,
        ...(checkedDomainRating !== null ? { domainRating: checkedDomainRating } : {}),
      });
      stream.end();
    } catch (err) {
      console.error('Description generation failed:', err?.message || err);
      if (err?.message === 'PUBLIC_SITE_UNREACHABLE') {
        stream.send({
          type: 'error',
          step: 'generating_description',
          errorCode: 'site_unreachable',
          message:
            'Could not visit that website to analyze it. Please make sure the link is live and publicly accessible, then try again.',
        });
        stream.end();
        return;
      }
      const genericError =
        err?.message === 'AI_HTTP_429'
          ? 'Something went wrong while generating the description. Please wait a moment and try again.'
          : 'Something went wrong while generating the description. Please try again.';
      stream.send({
        type: 'error',
        step: 'generating_description',
        errorCode: 'ai_error',
        message: genericError,
      });
      stream.end();
    }
  };
}

const handler = createGenerateDescriptionHandler();
module.exports = handler;
module.exports.createGenerateDescriptionHandler = createGenerateDescriptionHandler;
