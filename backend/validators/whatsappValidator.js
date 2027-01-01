const crypto = require('crypto');

const ALLOWED_WHATSAPP_STATUSES = Object.freeze([
  'Pending',
  'Submitted',
  'Sent',
  'Delivered',
  'Read',
  'Failed'
]);

const STATUS_RANK = Object.freeze({
  Pending: 0,
  Submitted: 1,
  Sent: 2,
  Delivered: 3,
  Read: 4,
  Failed: 1
});

/**
 * Normalize and validate a WhatsApp recipient number into Meta Cloud API format
 * (digits-only international format including country code, e.g. 919876543210).
 */
function validatePhoneNumber(input, { defaultCountryCode = process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91' } = {}) {
  const raw = String(input ?? '').trim();
  if (!raw) {
    return {
      valid: false,
      normalized: '',
      error: 'WhatsApp phone number is required.'
    };
  }

  // Reject alphabetic characters (only digits, +, spaces, hyphens, parentheses allowed)
  if (/[a-zA-Z]/.test(raw)) {
    return {
      valid: false,
      normalized: '',
      error: 'Phone number cannot contain letters. Use digits with country code (e.g. 919876543210).'
    };
  }

  let digits = raw.replace(/\D/g, '');
  if (raw.trim().startsWith('00') && digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    // Strip trunk 0 from local 11-digit formats like 09876543210
    digits = digits.slice(1);
  }

  const cc = String(defaultCountryCode || '91').replace(/\D/g, '') || '91';

  if (digits.length === 10) {
    if (!/^[6-9]\d{9}$/.test(digits) && cc === '91') {
      // Allow valid 10-digit numbers cleanly even if synthetic test numbers start with 1-5 only if explicit,
      // Wait: Indian mobile numbers start 6-9, reject clearly repetitive invalid like 0000000000
      if (/^0{10}$/.test(digits)) {
        return { valid: false, normalized: '', error: 'Invalid phone number.' };
      }
    }
    digits = `${cc}${digits}`;
  }

  // E.164 max 15 digits, min 10 digits with country code (>= 11 typically)
  if (digits.length < 10 || digits.length > 15 || digits.startsWith('0')) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid WhatsApp number with country code (10 to 15 digits, e.g. 919876543210).'
    };
  }

  if (/^(\d)\1{7,}$/.test(digits)) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a real recipient WhatsApp phone number.'
    };
  }

  return {
    valid: true,
    normalized: digits,
    e164: `+${digits}`,
    error: ''
  };
}

function assertValidPhoneNumber(input, options = {}) {
  const result = validatePhoneNumber(input, options);
  if (!result.valid) {
    throw Object.assign(new Error(result.error), { statusCode: 400, code: 'INVALID_PHONE_NUMBER' });
  }
  return result;
}

/**
 * Verify Meta webhook signature header `X-Hub-Signature-256` against raw request bytes.
 * Header format: `sha256=<hex_hmac_sha256>`
 */
function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  const secret = String(appSecret || '').trim();
  const sig = String(signatureHeader || '').trim();
  if (!secret) {
    return { valid: false, reason: 'META_APP_SECRET is not configured for signature verification.' };
  }
  if (!sig || !sig.startsWith('sha256=')) {
    return { valid: false, reason: 'Missing or malformed X-Hub-Signature-256 header.' };
  }
  const bodyBuf = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}), 'utf8');
  const expectedHex = crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex');
  const providedHex = sig.slice(7).trim().toLowerCase();

  if (providedHex.length !== expectedHex.length || !/^[0-9a-f]+$/.test(providedHex)) {
    return { valid: false, reason: 'Signature length or hex format mismatch.' };
  }

  const match = crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(providedHex, 'hex'));
  return match
    ? { valid: true, reason: '' }
    : { valid: false, reason: 'X-Hub-Signature-256 verification failed.' };
}

function validateSendPoPayload(body = {}, options = {}) {
  const poId = String(body.poId || body.id || '').trim();
  if (!poId) {
    throw Object.assign(new Error('poId is required.'), { statusCode: 400, code: 'MISSING_PO_ID' });
  }
  const rawPhone = body.vendorPhone || body.recipientPhone || body.phone || '';
  const phoneCheck = assertValidPhoneNumber(rawPhone, options);
  const poType = ['supplier', 'procurement', 'auto'].includes(String(body.poType || 'auto').toLowerCase())
    ? String(body.poType || 'auto').toLowerCase()
    : 'auto';
  const sendMode = body.sendMode === 'document' ? 'document' : 'template';
  const templateName = String(body.templateName || '').trim();
  const templateLanguage = String(body.templateLanguage || '').trim();
  const customCaption = String(body.caption || body.remarks || '').trim();
  const idempotencyKey = String(body.idempotencyKey || '').trim().slice(0, 120);

  return {
    poId,
    poType,
    vendorPhone: phoneCheck.normalized,
    vendorPhoneE164: phoneCheck.e164,
    sendMode,
    templateName,
    templateLanguage,
    customCaption,
    idempotencyKey
  };
}

function validateSendDocumentPayload(body = {}, options = {}) {
  const rawPhone = body.recipientPhone || body.vendorPhone || body.phone || '';
  const phoneCheck = assertValidPhoneNumber(rawPhone, options);
  const documentType = String(body.documentType || 'Business Document').trim().slice(0, 80);
  const documentNumber = String(body.documentNumber || body.referenceId || '').trim().slice(0, 100);
  const recipientName = String(body.recipientName || body.vendorName || body.customerName || 'Valued Partner')
    .trim()
    .slice(0, 120);
  const filenameRaw = String(body.filename || `${documentNumber || 'document'}.pdf`).trim();
  const filename = filenameRaw.toLowerCase().endsWith('.pdf') ? filenameRaw : `${filenameRaw}.pdf`;
  const pdfBase64 = String(body.pdfBase64 || '').replace(/^data:application\/pdf;base64,/i, '').trim();

  if (!pdfBase64) {
    throw Object.assign(new Error('PDF attachment data (pdfBase64) is required.'), {
      statusCode: 400,
      code: 'MISSING_PDF'
    });
  }

  let pdfBuffer;
  try {
    pdfBuffer = Buffer.from(pdfBase64, 'base64');
  } catch {
    throw Object.assign(new Error('Invalid PDF base64 encoding.'), { statusCode: 400, code: 'INVALID_PDF' });
  }

  if (!pdfBuffer.length || pdfBuffer.slice(0, 4).toString('ascii') !== '%PDF') {
    throw Object.assign(new Error('Attachment must be a valid PDF document.'), {
      statusCode: 400,
      code: 'INVALID_PDF_MAGIC'
    });
  }

  if (pdfBuffer.length > 15 * 1024 * 1024) {
    throw Object.assign(new Error('PDF attachment exceeds 15MB WhatsApp document limit.'), {
      statusCode: 413,
      code: 'PDF_TOO_LARGE'
    });
  }

  return {
    recipientPhone: phoneCheck.normalized,
    documentType,
    documentNumber,
    documentId: String(body.documentId || body.poId || '').trim(),
    recipientName,
    filename,
    pdfBuffer,
    caption: String(body.caption || '').trim().slice(0, 1024),
    sendMode: body.sendMode === 'template' ? 'template' : 'document',
    templateName: String(body.templateName || '').trim(),
    templateLanguage: String(body.templateLanguage || '').trim(),
    idempotencyKey: String(body.idempotencyKey || '').trim().slice(0, 120)
  };
}

module.exports = {
  ALLOWED_WHATSAPP_STATUSES,
  STATUS_RANK,
  validatePhoneNumber,
  assertValidPhoneNumber,
  verifyWebhookSignature,
  validateSendPoPayload,
  validateSendDocumentPayload
};
