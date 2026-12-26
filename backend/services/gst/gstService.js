const { validateGstinFormat } = require('../../validators/gstValidator');
const { createGstinApiProvider, GstProviderError } = require('./gstinApiProvider');

const DEFAULT_CACHE_TTL_MS =
  Number(process.env.GST_CACHE_TTL_HOURS || 24 * 7) * 60 * 60 * 1000;

function createRateLimiter({ windowMs = 60000, maxRequests = 30 } = {}) {
  const buckets = new Map();
  return {
    consume(key) {
      const now = Date.now();
      const entry = buckets.get(key) || [];
      const recent = entry.filter((ts) => now - ts < windowMs);
      if (recent.length >= maxRequests) {
        return { allowed: false, remaining: 0 };
      }
      recent.push(now);
      buckets.set(key, recent);
      return { allowed: true, remaining: maxRequests - recent.length };
    }
  };
}

function buildStatusWarning(data) {
  if (!data) return null;
  if (data.isCancelled) {
    return `Warning: GSTIN ${data.gstin} registration is Cancelled${data.cancellationDate ? ` (on ${data.cancellationDate})` : ''}.`;
  }
  if (data.isSuspended) {
    return `Warning: GSTIN ${data.gstin} registration is currently Suspended.`;
  }
  if (data.registrationStatus && !data.isActive) {
    return `Notice: GSTIN ${data.gstin} status is "${data.registrationStatus}".`;
  }
  return null;
}

function createGstService({
  provider = createGstinApiProvider(),
  pool = null,
  logger = console,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  rateLimiter = createRateLimiter()
} = {}) {
  async function getCachedGstin(gstin) {
    if (!pool) return null;
    try {
      const { rows } = await pool.query(
        'SELECT gstin, provider, normalized_data, verified_at, expires_at FROM gst_cache WHERE gstin = $1',
        [gstin]
      );
      const row = rows[0];
      if (!row) return null;
      if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
        return null;
      }
      const data = typeof row.normalized_data === 'string'
        ? JSON.parse(row.normalized_data)
        : row.normalized_data;
      return {
        ...data,
        verifiedAt: row.verified_at || data.verifiedAt
      };
    } catch (err) {
      logger.warn?.('GST cache read warning:', err.message);
      return null;
    }
  }

  async function saveCachedGstin(gstin, data) {
    if (!pool || !data) return;
    try {
      const verifiedAt = data.verifiedAt || new Date().toISOString();
      const expiresAt = new Date(Date.now() + cacheTtlMs).toISOString();
      await pool.query(
        `INSERT INTO gst_cache (gstin, provider, normalized_data, raw_status, verified_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (gstin) DO UPDATE SET
           provider = EXCLUDED.provider,
           normalized_data = EXCLUDED.normalized_data,
           raw_status = EXCLUDED.raw_status,
           verified_at = EXCLUDED.verified_at,
           expires_at = EXCLUDED.expires_at`,
        [
          gstin,
          data.provider || provider.name,
          JSON.stringify(data),
          data.registrationStatus || '',
          verifiedAt,
          expiresAt
        ]
      );
    } catch (err) {
      logger.warn?.('GST cache write warning:', err.message);
    }
  }

  async function verifyGstin(rawGstin, { forceRefresh = false, clientKey = 'global' } = {}) {
    const validation = validateGstinFormat(rawGstin);
    if (!validation.valid) {
      throw new GstProviderError(validation.error, {
        statusCode: 400,
        code: 'INVALID_GSTIN'
      });
    }
    const { gstin } = validation;

    if (!forceRefresh) {
      const cachedData = await getCachedGstin(gstin);
      if (cachedData) {
        logger.info?.(`[GST] Cache hit for ${gstin}`);
        return {
          cached: true,
          warning: buildStatusWarning(cachedData),
          data: cachedData
        };
      }
    }

    const rate = rateLimiter.consume(clientKey);
    if (!rate.allowed) {
      throw new GstProviderError(
        'Too many GST lookup requests. Please wait a minute before trying again.',
        { statusCode: 429, code: 'RATE_LIMIT_EXCEEDED', retryable: true }
      );
    }

    logger.info?.(`[GST] Verifying ${gstin} via ${provider.name}${forceRefresh ? ' (manual refresh)' : ''}`);
    const normalized = await provider.verifyGstin(gstin);
    await saveCachedGstin(gstin, normalized);

    return {
      cached: false,
      warning: buildStatusWarning(normalized),
      data: normalized
    };
  }

  return {
    verifyGstin,
    provider
  };
}

module.exports = {
  createGstService,
  createRateLimiter,
  buildStatusWarning
};
