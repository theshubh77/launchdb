/* eslint-disable @typescript-eslint/no-require-imports */
const {
  LAUNCHDB_GITHUB_ISSUES_URL,
  submitDirectoryRequestSchema,
  detectPlatformFromUrl,
  extractClientIp,
  consumeRateLimit,
  applyApiSecurityHeaders,
  parseJsonBody,
  createStreamWriter,
  verifyTurnstileToken,
  sanitizeIssuePlainText,
  assertSafePublicUrl,
  verifySubmissionDuplicatesAndDr,
} = require('./_lib/directoryHelpers');

const PLATFORM_LABELS = {
  web: 'Web Directory',
  reddit: 'Reddit',
  x: 'X (Twitter)',
  facebook: 'Facebook',
  github: 'GitHub',
};

const PLATFORM_NAME_PREFIXES = {
  reddit: 'r/',
  x: 'x/',
  facebook: 'fb/',
  github: 'gh/',
};

function createSubmitDirectoryHandler(deps = {}) {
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

    const parsedBody = parseJsonBody(request.body);
    if (parsedBody.__tooLarge) {
      return response.status(413).json({ error: 'Request payload is too large.' });
    }

    const parseResult = submitDirectoryRequestSchema.safeParse(parsedBody);
    if (!parseResult.success) {
      return response.status(400).json({ error: parseResult.error.issues[0].message });
    }

    const {
      name: validatedName,
      description: validatedDesc,
      link: validatedLink,
      platform: requestedPlatform,
      turnstileToken: validatedToken,
    } = parseResult.data;

    // Derive platform strictly from URL so clients cannot spoof "reddit"/"x" to skip DR checks
    const canonicalPlatform = detectPlatformFromUrl(validatedLink);
    if (requestedPlatform !== canonicalPlatform) {
      return response
        .status(400)
        .json({ error: 'Selected platform category does not match the submission link.' });
    }

    const clientIp = extractClientIp(request);
    const rateStatus = consumeRateLimit(clientIp, deps.now ? deps.now() : Date.now(), {
      bucket: 'submit',
      maxPerMinute: 5,
      maxPerHour: 15,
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

    const githubToken = deps.githubToken ?? process.env.GITHUB_TOKEN?.trim();
    if (!githubToken) {
      return response.status(500).json({ error: 'Something went wrong. Please try again later.' });
    }

    const stream = createStreamWriter(response);

    // Steps 1 & 2: Verify not duplicate (published or pending) and passes DR criteria before creating issue
    const eligibility = await verifySubmissionDuplicatesAndDr(
      validatedLink,
      canonicalPlatform,
      stream,
      {
        fetchImpl,
        fallbackEntries: deps.fallbackEntries,
        ahrefsApiKey: deps.ahrefsApiKey,
        githubToken,
        checkPendingIssues: true,
      }
    );

    if (!eligibility.ok) {
      stream.end();
      return;
    }

    // Step 3: Validate public hostname/SSRF safety and create GitHub submission issue
    stream.send({ type: 'step', step: 'submitting_directory', status: 'in_progress' });

    try {
      await assertSafePublicUrl(validatedLink, deps.lookupFn);
    } catch (err) {
      console.error('Submit URL SSRF/DNS check failed:', err?.message || err);
      stream.send({
        type: 'error',
        step: 'submitting_directory',
        errorCode: 'invalid_public_url',
        message: 'Please enter a valid, live public website URL.',
      });
      stream.end();
      return;
    }

    let formattedName = sanitizeIssuePlainText(validatedName);
    const expectedPrefix = PLATFORM_NAME_PREFIXES[canonicalPlatform];
    if (expectedPrefix && !formattedName.toLowerCase().startsWith(expectedPrefix)) {
      formattedName = `${expectedPrefix}${formattedName}`;
    }

    const safeDesc = sanitizeIssuePlainText(validatedDesc);
    const fullPlatformName = PLATFORM_LABELS[canonicalPlatform] || canonicalPlatform;

    const title = `[New Directory | via LaunchDB]: ${formattedName}`;
    const body = `> [!NOTE]
> This issue was automatically created via the [LaunchDB](https://launchdb.vercel.app) submit directory form and was not created directly by @theshubh77.

### Directory Name
${formattedName}

### Description
${safeDesc}

### Submission Link
${validatedLink}

### Platform Category
${fullPlatformName}`;

    try {
      const apiResponse = await fetchImpl(LAUNCHDB_GITHUB_ISSUES_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `token ${githubToken}`,
          Accept: 'application/vnd.github.v3+json',
          'Content-Type': 'application/json',
          'User-Agent': 'LaunchDB-Submit-Bot',
        },
        body: JSON.stringify({
          title,
          body,
          labels: ['enhancement'],
        }),
      });

      if (!apiResponse.ok) {
        const errorText = await apiResponse.text();
        console.error('GitHub API error:', apiResponse.status, errorText);
        stream.send({
          type: 'error',
          step: 'submitting_directory',
          errorCode: 'submit_error',
          message: 'Unable to submit directory right now. Please try again later.',
        });
        stream.end();
        return;
      }

      const issueData = await apiResponse.json();
      stream.send({ type: 'step', step: 'submitting_directory', status: 'completed' });
      stream.send({
        type: 'success',
        issueUrl: issueData.html_url,
        issueNumber: issueData.number,
      });
      stream.end();
    } catch (error) {
      console.error('Error submitting to GitHub:', error?.message || error);
      stream.send({
        type: 'error',
        step: 'submitting_directory',
        errorCode: 'submit_error',
        message: 'Something went wrong while creating the submission. Please try again later.',
      });
      stream.end();
    }
  };
}

const handler = createSubmitDirectoryHandler();
module.exports = handler;
module.exports.createSubmitDirectoryHandler = createSubmitDirectoryHandler;
