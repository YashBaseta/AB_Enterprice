const { normalizeGstinResponse } = require('./gstNormalizer');

class GstProviderError extends Error {
  constructor(message, { statusCode = 502, code = 'PROVIDER_ERROR', retryable = false } = {}) {
    super(message);
    this.name = 'GstProviderError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

/**
 * Provider adapter for https://www.gstinapi.in
 * Auth: header `x-api-key`
 * Endpoint: GET /v1/gstin/{gstin}?include=profile
 */
function createGstinApiProvider(config = {}) {
  const baseUrl = String(config.baseUrl || process.env.GST_API_BASE_URL || 'https://www.gstinapi.in')
    .trim()
    .replace(/\/$/, '');
  const apiKey = String(config.apiKey ?? process.env.GST_API_KEY ?? '').trim();
  const timeoutMs = Number(config.timeoutMs || process.env.GST_API_TIMEOUT_MS || 12000);
  const fetchImpl = config.fetchImpl || global.fetch;

  return {
    name: 'gstinapi.in',

    isConfigured() {
      return Boolean(baseUrl && apiKey);
    },

    async verifyGstin(gstin) {
      if (!this.isConfigured()) {
        throw new GstProviderError(
          'GSTIN API is not configured. Set GST_API_KEY in backend/.env to enable live GST verification.',
          { statusCode: 503, code: 'PROVIDER_NOT_CONFIGURED' }
        );
      }
      if (typeof fetchImpl !== 'function') {
        throw new GstProviderError('HTTP client unavailable in Node runtime.', {
          statusCode: 500,
          code: 'FETCH_UNAVAILABLE'
        });
      }

      const url = `${baseUrl}/v1/gstin/${encodeURIComponent(gstin)}?include=profile`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response;
      let payload;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          headers: {
            'x-api-key': apiKey,
            Accept: 'application/json'
          },
          signal: controller.signal
        });
        payload = await response.json().catch(() => null);
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new GstProviderError(
            'GSTIN verification request timed out. Please try again in a moment.',
            { statusCode: 504, code: 'PROVIDER_TIMEOUT', retryable: true }
          );
        }
        throw new GstProviderError(
          'Unable to reach GSTIN API provider. Please check network connectivity.',
          { statusCode: 503, code: 'PROVIDER_UNAVAILABLE', retryable: true }
        );
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok || payload?.success === false) {
        const providerMsg = String(payload?.error || payload?.message || '').trim();
        switch (response.status) {
          case 400:
            throw new GstProviderError(providerMsg || 'Invalid GSTIN format.', {
              statusCode: 400,
              code: 'INVALID_GSTIN'
            });
          case 401:
            throw new GstProviderError(
              providerMsg || 'GSTIN API authentication failed. Check GST_API_KEY in backend/.env.',
              { statusCode: 502, code: 'AUTH_FAILED' }
            );
          case 402:
            throw new GstProviderError(
              providerMsg || 'GSTIN API credits exhausted. Please top up your provider account.',
              { statusCode: 402, code: 'INSUFFICIENT_CREDITS' }
            );
          case 403:
            throw new GstProviderError(
              providerMsg || 'GSTIN API access forbidden or account deactivated.',
              { statusCode: 403, code: 'ACCOUNT_FORBIDDEN' }
            );
          case 404:
            throw new GstProviderError(
              providerMsg || `GSTIN ${gstin} was not found in the official GST portal.`,
              { statusCode: 404, code: 'GSTIN_NOT_FOUND' }
            );
          case 429:
            throw new GstProviderError(
              providerMsg || 'GSTIN API rate limit exceeded. Please wait before retrying.',
              { statusCode: 429, code: 'RATE_LIMIT_EXCEEDED', retryable: true }
            );
          case 503:
            throw new GstProviderError(
              providerMsg || 'GST portal / upstream provider is temporarily unavailable.',
              { statusCode: 503, code: 'PROVIDER_UNAVAILABLE', retryable: true }
            );
          default:
            throw new GstProviderError(
              providerMsg || `Unexpected response from GSTIN provider (HTTP ${response.status}).`,
              { statusCode: 502, code: 'INVALID_PROVIDER_RESPONSE' }
            );
        }
      }

      if (!payload || typeof payload !== 'object' || !payload.data || typeof payload.data !== 'object') {
        throw new GstProviderError('GSTIN provider returned an unexpected empty or malformed response.', {
          statusCode: 502,
          code: 'INVALID_PROVIDER_RESPONSE'
        });
      }

      return normalizeGstinResponse(payload, gstin, this.name);
    }
  };
}

module.exports = {
  GstProviderError,
  createGstinApiProvider
};
