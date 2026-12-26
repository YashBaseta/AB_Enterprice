const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const VALID_STATE_CODES = new Set([
  '00', // Official gstinapi.in sandbox test prefix (00AAAAA0000A1ZT)
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30',
  '31', '32', '33', '34', '35', '36', '37', '38', '97', '99'
]);

function normalizeGstinInput(raw) {
  return String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

function validateGstinFormat(raw) {
  const gstin = normalizeGstinInput(raw);
  if (!gstin) {
    return { valid: false, gstin, error: 'GSTIN is required.' };
  }
  if (gstin.length !== 15) {
    return { valid: false, gstin, error: 'GSTIN must be exactly 15 characters.' };
  }
  if (!GSTIN_REGEX.test(gstin)) {
    return {
      valid: false,
      gstin,
      error: 'Invalid GSTIN format. Expected 15-character alphanumeric format (e.g. 24AAKCV1779Q1ZG).'
    };
  }
  const stateCode = gstin.slice(0, 2);
  if (!VALID_STATE_CODES.has(stateCode)) {
    return {
      valid: false,
      gstin,
      error: `Invalid GST state code "${stateCode}" in GSTIN.`
    };
  }
  return { valid: true, gstin, stateCode, error: null };
}

module.exports = {
  GSTIN_REGEX,
  VALID_STATE_CODES,
  normalizeGstinInput,
  validateGstinFormat
};
