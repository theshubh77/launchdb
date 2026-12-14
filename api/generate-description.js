/* eslint-disable @typescript-eslint/no-require-imports */
const {
  generateDescriptionRequestSchema,
  detectPlatformFromUrl,
  extractClientIp,
  consumeRateLimit,
  applyApiSecurityHeaders,
  parseJsonBody,
  createStreamWriter,
  verifyTurnstileToken,
  verifySubmissionDuplicatesAndDr,
  fetchWebsiteAnalysis,
  generateDirectoryDetails,
} = require('./_lib/directoryHelpers');

function createGenerateDescriptionHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;

  return async function handler(request, response) {
    const { originAllowed } = applyApiSecurityHeaders(request, response, deps);

    if (request.method === 'OPTIONS') {
      return response.status(originAllowed ? 200 : 403).end();
    }

    if (!originAllowed) {
      return response.status(403).json({ error: 'Forbidden origin' });
    }

    if (request.method !== 'POST') {
      return response.status(405).json({ error: 'Method Not Allowed' });
    }

    const body = parseJsonBody(request.body);
    if (body.__tooLarge) {
      return response.status(413).json({ error: 'Request payload is too large.' });
    }

    const parseResult = generateDescriptionRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return response.status(400).json({ error: parseResult.error.issues[0].message });
    }

    const {
      link: validatedLink,
      turnstileToken: validatedToken,
      includeName = true,
    } = parseResult.data;
    const clientIp = extractClientIp(request);

    const rateStatus = consumeRateLimit(clientIp, deps.now ? deps.now() : Date.now(), {
      bucket: 'generate',
    });
    if (!rateStatus.allowed) {
      response.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
      return response.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    const turnstileCheck = await verifyTurnstileToken(validatedToken, clientIp, {
      ...deps,
      fetchImpl,
    });
    if (!turnstileCheck.ok) {
      return response.status(turnstileCheck.status).json({ error: turnstileCheck.error });
    }

    const stream = createStreamWriter(response);
    const platform = detectPlatformFromUrl(validatedLink);
    const githubToken = deps.githubToken ?? process.env.GITHUB_TOKEN?.trim();

    // Steps 1 & 2: Check duplicates (dataset + pending queue) then Domain Rating (Web only)
    const eligibility = await verifySubmissionDuplicatesAndDr(validatedLink, platform, stream, {
      fetchImpl,
      fallbackEntries: deps.fallbackEntries,
      ahrefsApiKey: deps.ahrefsApiKey,
      githubToken,
      checkPendingIssues: Boolean(githubToken),
    });

    if (!eligibility.ok) {
      stream.end();
      return;
    }

    const checkedDomainRating = eligibility.domainRating;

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
      const generated = await generateDirectoryDetails(websiteAnalysis, {
        fetchImpl,
        geminiApiKey: deps.geminiApiKey,
        geminiApiUrl: deps.geminiApiUrl,
        geminiModel: deps.geminiModel,
        platform,
        includeName,
      });

      stream.send({ type: 'step', step: 'generating_description', status: 'completed' });
      stream.send({
        type: 'success',
        ...(generated.name ? { name: generated.name } : {}),
        description: generated.description,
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
