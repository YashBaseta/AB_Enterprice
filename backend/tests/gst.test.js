const test = require('node:test');
const assert = require('node:assert/strict');

const { validateGstinFormat } = require('../validators/gstValidator');
const { normalizeGstinResponse } = require('../services/gst/gstNormalizer');
const { createGstinApiProvider, GstProviderError } = require('../services/gst/gstinApiProvider');
const { createGstService } = require('../services/gst/gstService');
const { createGstController } = require('../controllers/gstController');

function createMockPool() {
  const cache = new Map();
  return {
    cache,
    async query(sql, params = []) {
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();
      if (normalizedSql.startsWith('SELECT gstin, provider, normalized_data')) {
        const row = cache.get(params[0]);
        return { rows: row ? [row] : [] };
      }
      if (normalizedSql.startsWith('INSERT INTO gst_cache')) {
        const [gstin, provider, normalizedData, rawStatus, verifiedAt, expiresAt] = params;
        cache.set(gstin, {
          gstin,
          provider,
          normalized_data: JSON.parse(normalizedData),
          raw_status: rawStatus,
          verified_at: verifiedAt,
          expires_at: expiresAt
        });
        return { rows: [] };
      }
      return { rows: [] };
    }
  };
}

function createSampleProviderPayload(overrides = {}) {
  return {
    success: true,
    gstin: '24AAKCV1779Q1ZG',
    credits_remaining: 95,
    response_ms: 320,
    data: {
      legal_name: 'VIRTUS INDIA PRIVATE LIMITED',
      trade_name: 'VIRTUS HVAC SOLUTIONS',
      status: 'Active',
      taxpayer_type: 'Regular',
      business_constitution: 'Private Limited Company',
      registration_date: '2018-04-01',
      cancellation_date: null,
      state_code: '24',
      address: '101, GIFT City Tower, Gandhinagar, Gujarat 382355',
      pincode: '382355',
      nature_of_business: ['Wholesale Business', 'Supplier of Services'],
      additional_addresses: [{ address: 'Naroda Warehouse, Ahmedabad, Gujarat', ntr: 'Warehouse' }],
      block_status: 'Unblocked',
      ...overrides
    }
  };
}

test('1. Valid active GSTIN verification returns normalized fields and caches result', async () => {
  const pool = createMockPool();
  const provider = createGstinApiProvider({
    baseUrl: 'https://www.gstinapi.in',
    apiKey: 'gak_test_key',
    fetchImpl: async (url, opts) => {
      assert.equal(opts.headers['x-api-key'], 'gak_test_key');
      assert.match(url, /\/v1\/gstin\/24AAKCV1779Q1ZG\?include=profile$/);
      return new Response(JSON.stringify(createSampleProviderPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  });
  const service = createGstService({ provider, pool, logger: { info() {}, warn() {} } });

  const result = await service.verifyGstin('24aakcv1779q1zg');
  assert.equal(result.cached, false);
  assert.equal(result.warning, null);
  assert.equal(result.data.gstin, '24AAKCV1779Q1ZG');
  assert.equal(result.data.legalName, 'VIRTUS INDIA PRIVATE LIMITED');
  assert.equal(result.data.tradeName, 'VIRTUS HVAC SOLUTIONS');
  assert.equal(result.data.registrationStatus, 'Active');
  assert.equal(result.data.registrationType, 'Regular');
  assert.equal(result.data.constitution, 'Private Limited Company');
  assert.equal(result.data.stateName, 'Gujarat');
  assert.equal(result.data.stateCode, '24');
  assert.equal(result.data.additionalLocations.length, 1);
  assert.equal(pool.cache.has('24AAKCV1779Q1ZG'), true);
});

test('2. Invalid GSTIN fails format validation before calling provider', async () => {
  let called = false;
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () => {
      called = true;
      return new Response('{}', { status: 200 });
    }
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  await assert.rejects(
    () => service.verifyGstin('INVALID123'),
    (err) => err instanceof GstProviderError && err.code === 'INVALID_GSTIN' && err.statusCode === 400
  );
  assert.equal(called, false);
  assert.equal(validateGstinFormat('00AAAAA0000A1ZT').valid, true);
});

test('3. GSTIN not found maps HTTP 404 cleanly', async () => {
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: false, error: 'GSTIN not found in GST database' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      })
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  await assert.rejects(
    () => service.verifyGstin('24AAKCV1779Q1ZG'),
    (err) => err instanceof GstProviderError && err.code === 'GSTIN_NOT_FOUND' && err.statusCode === 404
  );
});

test('4. Cancelled GST registration surfaces warning and cancellation date', async () => {
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () =>
      new Response(
        JSON.stringify(
          createSampleProviderPayload({ status: 'Cancelled', cancellation_date: '2025-11-15' })
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  const result = await service.verifyGstin('24AAKCV1779Q1ZG');
  assert.equal(result.data.isCancelled, true);
  assert.equal(result.data.cancellationDate, '2025-11-15');
  assert.match(result.warning, /Cancelled/);
});

test('5. Suspended GST registration surfaces suspension warning', async () => {
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () =>
      new Response(JSON.stringify(createSampleProviderPayload({ status: 'Suspended' })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  const result = await service.verifyGstin('24AAKCV1779Q1ZG');
  assert.equal(result.data.isSuspended, true);
  assert.match(result.warning, /Suspended/);
});

test('6. API authentication failure (401) returns AUTH_FAILED without leaking secrets', async () => {
  const provider = createGstinApiProvider({
    apiKey: 'gak_bad_key',
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: false, error: 'Invalid API key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      })
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  await assert.rejects(
    () => service.verifyGstin('24AAKCV1779Q1ZG'),
    (err) => err instanceof GstProviderError && err.code === 'AUTH_FAILED' && !err.message.includes('gak_bad_key')
  );
});

test('7. API timeout throws PROVIDER_TIMEOUT (504)', async () => {
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    timeoutMs: 25,
    fetchImpl: (_url, opts) =>
      new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  await assert.rejects(
    () => service.verifyGstin('24AAKCV1779Q1ZG'),
    (err) => err instanceof GstProviderError && err.code === 'PROVIDER_TIMEOUT' && err.statusCode === 504
  );
});

test('8. Insufficient API credits (402) returns INSUFFICIENT_CREDITS', async () => {
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: false, error: 'Insufficient credits' }), {
        status: 402,
        headers: { 'Content-Type': 'application/json' }
      })
  });
  const service = createGstService({ provider, pool: createMockPool(), logger: { info() {}, warn() {} } });

  await assert.rejects(
    () => service.verifyGstin('24AAKCV1779Q1ZG'),
    (err) => err instanceof GstProviderError && err.code === 'INSUFFICIENT_CREDITS' && err.statusCode === 402
  );
});

test('9. Cached GSTIN lookup avoids duplicate provider calls and refresh=true forces live re-verify', async () => {
  let providerCalls = 0;
  const pool = createMockPool();
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () => {
      providerCalls += 1;
      return new Response(JSON.stringify(createSampleProviderPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  });
  const service = createGstService({ provider, pool, logger: { info() {}, warn() {} } });

  const first = await service.verifyGstin('24AAKCV1779Q1ZG');
  const second = await service.verifyGstin('24AAKCV1779Q1ZG');
  const refreshed = await service.verifyGstin('24AAKCV1779Q1ZG', { forceRefresh: true });

  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(refreshed.cached, false);
  assert.equal(providerCalls, 2);
});

test('10. GST controller verify handler returns HTTP 200 and handles errors', async () => {
  const pool = createMockPool();
  const provider = createGstinApiProvider({
    apiKey: 'gak_test_key',
    fetchImpl: async () =>
      new Response(JSON.stringify(createSampleProviderPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
  });
  const service = createGstService({ provider, pool, logger: { info() {}, warn() {} } });
  const controller = createGstController(service);

  const runController = async (gstin, query = {}) => {
    let statusCode = 200;
    let body = null;
    const req = { params: { gstin }, query, headers: {}, ip: '127.0.0.1' };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      }
    };
    await controller.verify(req, res);
    return { statusCode, body };
  };

  const ok = await runController('24AAKCV1779Q1ZG');
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.success, true);
  assert.equal(ok.body.data.legalName, 'VIRTUS INDIA PRIVATE LIMITED');

  const bad = await runController('BAD');
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.body.success, false);
  assert.equal(bad.body.code, 'INVALID_GSTIN');
});

test('11. Normalizer handles raw GSTN fallback tags and preserves missing values without fabricating', () => {
  const normalized = normalizeGstinResponse(
    {
      gstin: '27AAACM1234F1Z2',
      lgnm: 'MAHARASHTRA HVAC CORP',
      sts: 'Active',
      stcd: '27'
    },
    '27AAACM1234F1Z2'
  );
  assert.equal(normalized.legalName, 'MAHARASHTRA HVAC CORP');
  assert.equal(normalized.tradeName, '');
  assert.equal(normalized.stateName, 'Maharashtra');
  assert.equal(normalized.cancellationDate, null);
  assert.deepEqual(normalized.additionalLocations, []);
});

test('12. Rate limiter prevents excessive rapid GST lookups', async () => {
  const { createRateLimiter } = require('../services/gst/gstService');
  const limiter = createRateLimiter({ windowMs: 60000, maxRequests: 2 });
  assert.equal(limiter.consume('client-1').allowed, true);
  assert.equal(limiter.consume('client-1').allowed, true);
  assert.equal(limiter.consume('client-1').allowed, false);
});
