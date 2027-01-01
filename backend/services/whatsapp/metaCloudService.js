const { validatePhoneNumber } = require('../../validators/whatsappValidator');

class MetaApiError extends Error {
  constructor(message, { statusCode = 502, code = 'META_API_ERROR', metaErrorCode = null, metaSubcode = null, fbtraceId = '', raw = null } = {}) {
    super(message);
    this.name = 'MetaApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.metaErrorCode = metaErrorCode;
    this.metaSubcode = metaSubcode;
    this.fbtraceId = fbtraceId;
    this.raw = raw;
  }
}

function classifyMetaHttpError(httpStatus, payload = {}) {
  const errObj = payload?.error || {};
  const metaCode = errObj.code ? Number(errObj.code) : null;
  const subcode = errObj.error_subcode ? Number(errObj.error_subcode) : null;
  const fbtraceId = errObj.fbtrace_id || '';
  const detail = errObj.error_data?.details || errObj.message || `Meta Graph API returned HTTP ${httpStatus}`;

  if (httpStatus === 401 || httpStatus === 403 || metaCode === 190 || metaCode === 10 || metaCode === 200) {
    return new MetaApiError(`Meta WhatsApp authentication failed: ${detail}`, {
      statusCode: 502,
      code: 'META_AUTH_ERROR',
      metaErrorCode: metaCode,
      metaSubcode: subcode,
      fbtraceId,
      raw: payload
    });
  }

  if (
    metaCode === 132000 ||
    metaCode === 132001 ||
    metaCode === 132005 ||
    metaCode === 132007 ||
    metaCode === 132012 ||
    metaCode === 132015 ||
    metaCode === 132016 ||
    /template/i.test(detail)
  ) {
    return new MetaApiError(`WhatsApp template rejected by Meta: ${detail}`, {
      statusCode: 422,
      code: 'META_TEMPLATE_ERROR',
      metaErrorCode: metaCode,
      metaSubcode: subcode,
      fbtraceId,
      raw: payload
    });
  }

  if (httpStatus === 429 || [4, 17, 80007, 130429, 131048, 131056].includes(metaCode)) {
    return new MetaApiError(`Meta WhatsApp API rate limit reached: ${detail}`, {
      statusCode: 429,
      code: 'META_RATE_LIMIT',
      metaErrorCode: metaCode,
      metaSubcode: subcode,
      fbtraceId,
      raw: payload
    });
  }

  if (httpStatus >= 500) {
    return new MetaApiError(`Meta WhatsApp Cloud API service unavailable (${httpStatus}): ${detail}`, {
      statusCode: 502,
      code: 'META_SERVER_ERROR',
      metaErrorCode: metaCode,
      metaSubcode: subcode,
      fbtraceId,
      raw: payload
    });
  }

  return new MetaApiError(`Meta WhatsApp request failed: ${detail}`, {
    statusCode: httpStatus >= 400 && httpStatus < 500 ? httpStatus : 502,
    code: 'META_REQUEST_REJECTED',
    metaErrorCode: metaCode,
    metaSubcode: subcode,
    fbtraceId,
    raw: payload
  });
}

function createMetaCloudService({
  fetchImpl = global.fetch,
  graphBaseUrl = 'https://graph.facebook.com',
  timeoutMs = 20000
} = {}) {
  function assertConfigured(credentials) {
    if (!credentials?.accessToken || !credentials?.phoneNumberId) {
      throw new MetaApiError(
        'WhatsApp Cloud API credentials are not configured for this tenant. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.',
        { statusCode: 503, code: 'WHATSAPP_NOT_CONFIGURED' }
      );
    }
    const apiVersion = String(credentials.apiVersion || process.env.WHATSAPP_API_VERSION || 'v22.0').trim();
    return {
      accessToken: String(credentials.accessToken).trim(),
      phoneNumberId: String(credentials.phoneNumberId).trim(),
      apiVersion: apiVersion.startsWith('v') ? apiVersion : `v${apiVersion}`
    };
  }

  async function callGraph(url, options) {
    if (typeof fetchImpl !== 'function') {
      throw new MetaApiError('HTTP fetch implementation is unavailable in this Node runtime.', {
        statusCode: 500,
        code: 'FETCH_UNAVAILABLE'
      });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { ...options, signal: controller.signal });
      const text = await response.text();
      let json = {};
      try {
        json = text ? JSON.parse(text) : {};
      } catch {
        json = { rawText: text };
      }
      if (!response.ok) {
        throw classifyMetaHttpError(response.status, json);
      }
      return json;
    } catch (err) {
      if (err instanceof MetaApiError) throw err;
      if (err?.name === 'AbortError') {
        throw new MetaApiError('Meta WhatsApp Cloud API request timed out.', {
          statusCode: 504,
          code: 'META_TIMEOUT'
        });
      }
      throw new MetaApiError(`Meta WhatsApp API network error: ${err?.message || 'Connection failed'}`, {
        statusCode: 502,
        code: 'META_NETWORK_ERROR'
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function uploadMedia({ credentials, buffer, filename, mimeType = 'application/pdf' }) {
    const cfg = assertConfigured(credentials);
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new MetaApiError('Cannot upload empty PDF buffer to Meta Media API.', {
        statusCode: 422,
        code: 'EMPTY_MEDIA_BUFFER'
      });
    }

    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mimeType);
    const blob = new Blob([buffer], { type: mimeType });
    form.append('file', blob, filename || 'Purchase-Order.pdf');

    const url = `${graphBaseUrl}/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`;
    const data = await callGraph(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`
      },
      body: form
    });

    const mediaId = String(data?.id || '').trim();
    if (!mediaId) {
      throw new MetaApiError('Meta Media API accepted the file but did not return a media ID.', {
        statusCode: 502,
        code: 'META_MISSING_MEDIA_ID',
        raw: data
      });
    }

    return { mediaId, raw: data };
  }

  async function sendTemplateMessage({
    credentials,
    to,
    templateName,
    templateLanguage = 'en',
    mediaId,
    filename,
    bodyParameters = []
  }) {
    const cfg = assertConfigured(credentials);
    const phone = validatePhoneNumber(to);
    if (!phone.valid) {
      throw new MetaApiError(phone.error, { statusCode: 400, code: 'INVALID_PHONE_NUMBER' });
    }
    const tpl = String(templateName || '').trim();
    if (!tpl) {
      throw new MetaApiError('WhatsApp approved Utility template name is required.', {
        statusCode: 400,
        code: 'MISSING_TEMPLATE_NAME'
      });
    }

    const components = [];
    if (mediaId) {
      components.push({
        type: 'header',
        parameters: [
          {
            type: 'document',
            document: {
              id: String(mediaId),
              filename: String(filename || 'Purchase-Order.pdf')
            }
          }
        ]
      });
    }
    if (Array.isArray(bodyParameters) && bodyParameters.length > 0) {
      components.push({
        type: 'body',
        parameters: bodyParameters.map((val) => ({
          type: 'text',
          text: String(val ?? '—').slice(0, 1024)
        }))
      });
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone.normalized,
      type: 'template',
      template: {
        name: tpl,
        language: { code: String(templateLanguage || 'en').trim() || 'en' },
        components
      }
    };

    const url = `${graphBaseUrl}/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const data = await callGraph(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const messageId = String(data?.messages?.[0]?.id || '').trim();
    if (!messageId) {
      throw new MetaApiError('Meta Cloud API did not return a WhatsApp message ID.', {
        statusCode: 502,
        code: 'META_MISSING_MESSAGE_ID',
        raw: data
      });
    }

    return {
      messageId,
      waId: data?.contacts?.[0]?.wa_id || phone.normalized,
      messageStatus: data?.messages?.[0]?.message_status || 'accepted',
      raw: data
    };
  }

  async function sendDocumentMessage({
    credentials,
    to,
    mediaId,
    filename,
    caption = ''
  }) {
    const cfg = assertConfigured(credentials);
    const phone = validatePhoneNumber(to);
    if (!phone.valid) {
      throw new MetaApiError(phone.error, { statusCode: 400, code: 'INVALID_PHONE_NUMBER' });
    }
    if (!mediaId) {
      throw new MetaApiError('mediaId is required for document message.', {
        statusCode: 400,
        code: 'MISSING_MEDIA_ID'
      });
    }

    const documentObj = {
      id: String(mediaId),
      filename: String(filename || 'Document.pdf')
    };
    if (caption) {
      documentObj.caption = String(caption).slice(0, 1024);
    }

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone.normalized,
      type: 'document',
      document: documentObj
    };

    const url = `${graphBaseUrl}/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
    const data = await callGraph(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const messageId = String(data?.messages?.[0]?.id || '').trim();
    if (!messageId) {
      throw new MetaApiError('Meta Cloud API did not return a WhatsApp message ID.', {
        statusCode: 502,
        code: 'META_MISSING_MESSAGE_ID',
        raw: data
      });
    }

    return {
      messageId,
      waId: data?.contacts?.[0]?.wa_id || phone.normalized,
      messageStatus: data?.messages?.[0]?.message_status || 'accepted',
      raw: data
    };
  }

  async function getMessageStatus({ credentials, messageId }) {
    const cfg = assertConfigured(credentials);
    const cleanId = String(messageId || '').trim();
    if (!cleanId) {
      throw new MetaApiError('messageId is required.', { statusCode: 400, code: 'MISSING_MESSAGE_ID' });
    }
    const url = `${graphBaseUrl}/${cfg.apiVersion}/${encodeURIComponent(cleanId)}`;
    return callGraph(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`
      }
    });
  }

  return {
    uploadMedia,
    sendTemplateMessage,
    sendDocumentMessage,
    getMessageStatus,
    validatePhoneNumber
  };
}

module.exports = {
  MetaApiError,
  classifyMetaHttpError,
  createMetaCloudService
};
