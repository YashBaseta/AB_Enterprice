const GST_STATE_CODES = {
  '00': 'Test / Sandbox',
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction'
};

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function formatAddressObject(addr) {
  if (!addr || typeof addr !== 'object') return '';
  const nested = addr.addr && typeof addr.addr === 'object' ? addr.addr : addr;
  const parts = [
    nested.bno,
    nested.flno,
    nested.bnm,
    nested.st,
    nested.loc,
    nested.city,
    nested.dst,
    nested.stcd,
    nested.pncd
  ]
    .map((p) => cleanStr(p))
    .filter(Boolean);
  return parts.join(', ');
}

function normalizeAdditionalLocations(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((loc) => {
      if (typeof loc === 'string') {
        const text = cleanStr(loc);
        return text ? { address: text, natureOfBusiness: '' } : null;
      }
      if (!loc || typeof loc !== 'object') return null;
      const address = cleanStr(loc.address) || formatAddressObject(loc) || cleanStr(loc.adr);
      const natureOfBusiness = cleanStr(loc.ntr || loc.nature_of_business);
      return address || natureOfBusiness ? { address, natureOfBusiness } : null;
    })
    .filter(Boolean);
}

function normalizeNatureOfBusiness(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => cleanStr(x)).filter(Boolean);
  }
  const single = cleanStr(raw);
  return single ? [single] : [];
}

function normalizeGstinResponse(payload, requestedGstin, providerName = 'gstinapi.in') {
  const data = payload && typeof payload.data === 'object' && payload.data !== null ? payload.data : payload || {};
  const gstin = cleanStr(payload?.gstin || data.gstin || requestedGstin).toUpperCase();
  const stateCode = cleanStr(data.state_code || data.stcd || gstin.slice(0, 2));
  const addressDetails =
    data.address_details && typeof data.address_details === 'object'
      ? data.address_details
      : data.pradr && typeof data.pradr === 'object'
        ? data.pradr.addr || data.pradr
        : null;

  const registeredAddress =
    cleanStr(data.address) ||
    cleanStr(data.pradr?.adr) ||
    formatAddressObject(addressDetails);

  const stateName =
    cleanStr(data.state_name || data.state || addressDetails?.stcd) ||
    GST_STATE_CODES[stateCode] ||
    '';

  const pincode = cleanStr(data.pincode || data.pncd || addressDetails?.pncd);
  const legalName = cleanStr(data.legal_name || data.lgnm);
  const tradeName = cleanStr(data.trade_name || data.tradeNam);
  const registrationStatus = cleanStr(data.status || data.sts);
  const taxpayerType = cleanStr(data.taxpayer_type || data.dty);
  const constitution = cleanStr(data.business_constitution || data.constitution || data.ctb);
  const registrationDate = cleanStr(data.registration_date || data.rgdt) || null;
  const cancellationDate = cleanStr(data.cancellation_date || data.cxdt) || null;
  const natureOfBusinessActivities = normalizeNatureOfBusiness(data.nature_of_business || data.nba);
  const additionalLocations = normalizeAdditionalLocations(
    data.additional_addresses || data.additional_places || data.adadr
  );
  const blockStatus = cleanStr(data.block_status) || null;

  const statusLower = registrationStatus.toLowerCase();
  const isCancelled = statusLower.includes('cancel');
  const isSuspended = statusLower.includes('suspend');
  const isActive = statusLower === 'active';

  return {
    gstin,
    legalName,
    tradeName,
    registrationDate,
    registrationStatus,
    taxpayerType,
    registrationType: taxpayerType,
    constitution,
    principalPlaceOfBusiness: registeredAddress,
    registeredAddress,
    addressDetails,
    stateName,
    stateCode,
    pincode,
    natureOfBusinessActivities,
    cancellationDate,
    additionalLocations,
    blockStatus,
    isCancelled,
    isSuspended,
    isActive,
    provider: providerName,
    creditsRemaining:
      typeof payload?.credits_remaining === 'number' ? payload.credits_remaining : null,
    responseMs: typeof payload?.response_ms === 'number' ? payload.response_ms : null,
    verifiedAt: new Date().toISOString()
  };
}

module.exports = {
  GST_STATE_CODES,
  normalizeGstinResponse
};
