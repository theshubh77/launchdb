/* eslint-disable @typescript-eslint/no-require-imports */
const {
  LAUNCHDB_GITHUB_ISSUES_URL,
  reportBrokenLinkRequestSchema,
  extractClientIp,
  consumeRateLimit,
  applyApiSecurityHeaders,
  parseJsonBody,
  verifyTurnstileToken,
  sanitizeIssuePlainText,
  assertSafePublicUrl,
  loadLaunchDbEntries,
} = require('./_lib/directoryHelpers');

function createReportBrokenLinkHandler(deps = {}) {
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

    const parseResult = reportBrokenLinkRequestSchema.safeParse(parsedBody);
    if (!parseResult.success) {
      const errorMessage = parseResult.error.issues[0]?.message || 'Validation failed';
      return response.status(400).json({ error: errorMessage });
    }

    const {
      directoryName,
      reason,
      otherDescription,
      newSubmitLink,
      turnstileToken,
    } = parseResult.data;

    const clientIp = extractClientIp(request);
    const rateStatus = consumeRateLimit(clientIp, deps.now ? deps.now() : Date.now(), {
      bucket: 'report',
      maxPerMinute: 5,
      maxPerHour: 15,
    });
    if (!rateStatus.allowed) {
      response.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
      return response.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    const turnstileCheck = await verifyTurnstileToken(turnstileToken, clientIp, {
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

    // Ensure reported directoryName matches an actual LaunchDB entry
    try {
      const entries = await loadLaunchDbEntries({
        fetchImpl,
        fallbackEntries: deps.fallbackEntries,
      });
      const existsInDataset = entries.some(
        (entry) => entry && typeof entry.name === 'string' && entry.name === directoryName
      );
      if (!existsInDataset) {
        return response.status(400).json({ error: 'Please select a valid listed directory.' });
      }
    } catch (err) {
      console.error('Report dataset check error:', err?.message || err);
      return response.status(500).json({ error: 'Something went wrong. Please try again later.' });
    }

    if (newSubmitLink) {
      try {
        await assertSafePublicUrl(newSubmitLink, deps.lookupFn);
      } catch {
        return response.status(400).json({ error: 'Please enter a valid, live public website URL.' });
      }
    }

    const safeDirName = sanitizeIssuePlainText(directoryName);
    let reasonLabel = '';
    if (reason === 'down_404') {
      reasonLabel = 'The website is down / returns a 404';
    } else if (reason === 'submit_changed') {
      reasonLabel = 'The submit link has changed';
    } else {
      reasonLabel = `Other (${sanitizeIssuePlainText(otherDescription)})`;
    }

    const title = `[Broken Link | via LaunchDB]: ${safeDirName}`;
    const body = `> [!NOTE]
> This issue was automatically created via the [LaunchDB](https://launchdb.vercel.app) report broken link form and was not created directly by @theshubh77.

### Which directory has a broken link?
${safeDirName}

### What is wrong with the link?
${reasonLabel}

### New Submit Link
${newSubmitLink || 'Not provided'}`;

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
          labels: ['bug', 'broken-link'],
        }),
      });

      if (!apiResponse.ok) {
        const errorText = await apiResponse.text();
        console.error('GitHub API error:', apiResponse.status, errorText);
        return response.status(502).json({
          error: 'Unable to submit report right now. Please try again later.',
        });
      }

      const issueData = await apiResponse.json();
      return response.status(200).json({
        success: true,
        issueUrl: issueData.html_url,
        issueNumber: issueData.number,
      });
    } catch (error) {
      console.error('Error submitting report to GitHub:', error?.message || error);
      return response.status(500).json({ error: 'Something went wrong. Please try again later.' });
    }
  };
}

const handler = createReportBrokenLinkHandler();
module.exports = handler;
module.exports.createReportBrokenLinkHandler = createReportBrokenLinkHandler;
