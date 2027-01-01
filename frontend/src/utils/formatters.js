export const COMPANY_INFO = {
  name: 'AB ENTERPRISE',
  displayName: 'A B ENTERPRISE',
  tagline: 'The Complete Air Conditioning Solutions',
  category: 'Air Conditioning Solutions Provider Company',
  address: 'F-86, First Floor, Sumatinath Society, Kathwada Road, Nava Naroda, Ahmedabad, Gujarat 382330',
  shortAddress: 'F-86, Sumtinathprabhu Society, Kathwada Road, Naroda, Ahmedabad',
  gstin: '24CBCPB8424N1ZN',
  state: 'Gujarat',
  stateCode: '24',
  email: 'abenterprise2605@gmail.com',
  phones: '7817878915, 7383172631',
  bankName: 'SARASPUR NAGARIK CO-OP. BANK LTD',
  accountNumber: '010111101000252',
  ifsc: 'SNBK0000010',
  defaultTerms: [
    '1) Price Validity - 15 days from the date of offer.',
    '2) The order & cheque will be executed in the favour of : AB ENTERPRISE',
    '3) Payment Terms (Equipment): 100% Advance.',
    '4) Payment Terms (Material): 50% Advance, 40% after material delivery, 10% after commissioning.',
    '5) Equipment Delivery Time: 7 to 8 Weeks from Technically & Commercially Confirmed Order.',
    '6) Any type of civil, carpentry, masonry or electrical works are not in our scope of work.',
    '7) Any item not specifically mentioned in this offer will be charged extra as applicable.',
    '8) Final billing at actual site measurement.'
  ].join('\n')
};

export const WORKSHOP_STATE = 'Gujarat';

export const HVAC_BUSINESS_LINES = [
  'AC Sales & Installation',
  'Commercial HVAC Project',
  'Repair, Maintenance & AMC',
  'HVAC & Material Trading'
];

export const JOB_STATUSES = [
  'Enquiry',
  'Site Survey',
  'Quotation',
  'PO Received',
  'Material Pending',
  'Work in Progress',
  'Testing & Commissioning',
  'Completed',
  'Dispatched',
  'Closed',
  'Cancelled'
];

export const ACTIVE_SITE_STATUSES = [
  'PO Received',
  'Material Pending',
  'Work in Progress',
  'Testing & Commissioning'
];

export const PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];

export const EXPENSE_CATEGORIES = [
  'Material & Equipment Purchase',
  'Site Labour & Subcontract',
  'Technician Salary',
  'Tools & Refrigerant',
  'Transport & Crane',
  'Office & Warehouse Rent',
  'Electricity',
  'Other'
];

export function formatINR(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(num);
}

export function formatINRDecimal(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(num);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function isJobDelayed(job, referenceDate = todayISO()) {
  if (!job || !job.expectedDeliveryDate) return false;
  if (['Completed', 'Dispatched', 'Closed', 'Cancelled'].includes(job.status)) {
    return false;
  }
  return job.expectedDeliveryDate < referenceDate;
}

export function computeGstSplit(taxableAmount, customerState, gstRate = 18, applyRoundOff = false) {
  const base = Math.round(Number(taxableAmount || 0) * 100) / 100;
  const rate = Number(gstRate || 0);
  const rawTax = Math.round(base * rate) / 100;
  const isIntraState = (customerState || '').trim().toLowerCase() === WORKSHOP_STATE.toLowerCase();

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (isIntraState) {
    cgst = Math.round((rawTax / 2) * 100) / 100;
    sgst = Math.round((rawTax - cgst) * 100) / 100;
  } else {
    igst = Math.round(rawTax * 100) / 100;
  }

  const totalTax = Math.round((cgst + sgst + igst) * 100) / 100;
  const rawGrand = Math.round((base + totalTax) * 100) / 100;
  const grandTotal = applyRoundOff ? Math.round(rawGrand) : rawGrand;
  const roundOff = applyRoundOff ? Math.round((grandTotal - rawGrand) * 100) / 100 : 0;

  return {
    isIntraState,
    cgstRate: isIntraState ? rate / 2 : 0,
    sgstRate: isIntraState ? rate / 2 : 0,
    igstRate: isIntraState ? 0 : rate,
    cgst,
    sgst,
    igst,
    totalTax,
    roundOff,
    grandTotal
  };
}

export function numberToIndianWords(amount) {
  const num = Math.abs(Number(amount || 0));
  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n) => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const convertInt = (n) => {
    if (n === 0) return 'Zero';
    const parts = [];
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const hundred = Math.floor((n % 1000) / 100);
    const rest = n % 100;

    if (crore) parts.push(`${convertInt(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (hundred) parts.push(`${ones[hundred]} Hundred`);
    if (rest) parts.push(twoDigits(rest));
    return parts.join(' ').trim();
  };

  const rupeeWords = convertInt(rupees);
  if (paise > 0) {
    return `INR ${rupeeWords} and ${twoDigits(paise)} paise Only`;
  }
  return `INR ${rupeeWords} Only`;
}

export function nextCode(prefix, items, field) {
  let maxNum = 0;
  items.forEach((item) => {
    const val = String(item[field] || '');
    const match = val.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

export function isSafeAttachmentDataUrl(dataUrl) {
  const s = String(dataUrl ?? '').trim();
  if (!s) return false;
  return /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document));base64,[A-Za-z0-9+/=]+$/i.test(
    s
  );
}

export function downloadCSV(filename, headers, rows) {
  const escape = (cell) => {
    let str = String(cell ?? '');
    const isNegativeNumber = typeof cell === 'number' || /^-?\d+(\.\d+)?$/.test(str.trim());
    if (!isNegativeNumber && /^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizePhoneInput(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, 10);
}

export function isValidPhone10(value, required = false) {
  const digits = String(value ?? '').trim();
  if (!digits) return !required;
  return /^\d{10}$/.test(digits);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function isValidEmail(value, required = false) {
  const email = String(value ?? '').trim();
  if (!email) return !required;
  return EMAIL_REGEX.test(email);
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const VALID_GST_STATE_CODES = new Set([
  '00',
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30',
  '31', '32', '33', '34', '35', '36', '37', '38', '97', '99'
]);

export function normalizeGstinInput(value) {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function validateGstinFormat(value) {
  const gstin = normalizeGstinInput(value);
  if (!gstin) {
    return { valid: false, gstin, error: 'Enter a 15-character GSTIN.' };
  }
  if (gstin.length !== 15 || !GSTIN_REGEX.test(gstin)) {
    return {
      valid: false,
      gstin,
      error: 'Invalid GSTIN format. Expected 15 characters (e.g. 24AAKCV1779Q1ZG).'
    };
  }
  const stateCode = gstin.slice(0, 2);
  if (!VALID_GST_STATE_CODES.has(stateCode)) {
    return { valid: false, gstin, error: `Invalid GST state code "${stateCode}".` };
  }
  return { valid: true, gstin, stateCode, error: null };
}

export const PROCUREMENT_MATERIAL_CATEGORIES = [
  'VRF / AC Units',
  'Copper Piping & Fittings',
  'MS / CHW Piping',
  'Ducting & Grilles',
  'Insulation & Cladding',
  'Electrical & Control Cables',
  'Drain Piping & Accessories',
  'Fasteners, Supports & Consumables'
];

export const PROCUREMENT_UOMS = ['Nos', 'Meters', 'Feet', 'Kg', 'Sets', 'Boxes', 'Coils', 'Lengths', 'Rolls', 'Liters'];

export function getStatusBadgeClass(status) {
  const s = (status || '').toLowerCase();
  if (['completed', 'dispatched', 'paid', 'passed', 'approved', 'received', 'fully received', 'active', 'running', 'read', 'delivered'].includes(s)) {
    return 'badge-emerald';
  }
  if (['work in progress', 'sent', 'sent to vendor', 'acknowledged', 'partial', 'partially approved', 'partially ordered', 'partially received', 'converted', 'ordered', 'po generated', 'scheduled', 'proforma', 'tax invoice'].includes(s)) {
    return 'badge-cyan';
  }
  if (['testing & commissioning', 'po received', 'conditional', 'pm due', 'maintenance', 'pending', 'pending admin review', 'under review'].includes(s)) {
    return 'badge-amber';
  }
  if (['material pending', 'quotation', 'enquiry', 'site survey', 'draft', 'idle', 'submitted'].includes(s)) {
    return 'badge-blue';
  }
  if (['overdue', 'failed', 'breakdown', 'breakdown call', 'rejected', 'cancelled', 'urgent', 'inactive', 'expired'].includes(s)) {
    return 'badge-rose';
  }
  return 'badge-neutral';
}

export function mapBoqItemsToInvoiceItems(
  rawItems,
  { discountPercent = 0, gstRate = null, fallbackDescription = 'HVAC Scope', fallbackQty = 1, fallbackRate = 0 } = {}
) {
  const discFactor = 1 - Number(discountPercent || 0) / 100;
  const parsedGst = gstRate !== null && gstRate !== undefined ? Number(gstRate) : undefined;
  const items = Array.isArray(rawItems) && rawItems.length > 0 ? rawItems : null;
  if (!items) {
    return [
      {
        description: fallbackDescription,
        hsn: '9987',
        qty: Number(fallbackQty || 1),
        unit: 'nos',
        rate: Number(fallbackRate || 0),
        ...(parsedGst !== undefined ? { gstRate: parsedGst } : {})
      }
    ];
  }
  return items.map((it) => {
    const spec = it.size || it.tonnage || '';
    const desc = [it.description, spec ? `(${spec})` : ''].filter(Boolean).join(' ').trim();
    const rawRate = Number(it.supplyRate ?? it.equipRate ?? it.rate ?? 0) + Number(it.instaRate ?? it.installRate ?? 0);
    return {
      description: desc || fallbackDescription,
      hsn: it.hsn || (it.section === 'HIGH SIDE' ? '8415' : '9987'),
      qty: Number(it.qty || 1),
      unit: it.unit || 'nos',
      rate: Math.round(rawRate * discFactor * 100) / 100,
      ...(parsedGst !== undefined ? { gstRate: parsedGst } : {})
    };
  });
}
