const { GstProviderError } = require('../services/gst/gstinApiProvider');

function createGstController(gstService) {
  return {
    async verify(req, res) {
      const { gstin } = req.params;
      const forceRefresh =
        req.query.refresh === 'true' || req.query.refresh === '1';
      const clientKey = req.ip || req.headers['x-forwarded-for'] || 'global';

      try {
        const result = await gstService.verifyGstin(gstin, { forceRefresh, clientKey });
        return res.json({
          success: true,
          cached: result.cached,
          warning: result.warning,
          data: result.data
        });
      } catch (err) {
        const statusCode = err instanceof GstProviderError ? err.statusCode : err.statusCode || 500;
        const code = err instanceof GstProviderError ? err.code : 'GST_VERIFICATION_FAILED';
        console.error(`[GST] Verification failed for ${gstin} (${code}):`, err.message);
        return res.status(statusCode).json({
          success: false,
          code,
          error: err.message || 'GSTIN verification failed.'
        });
      }
    }
  };
}

module.exports = { createGstController };
