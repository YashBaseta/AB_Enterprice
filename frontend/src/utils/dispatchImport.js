import { api } from './api';
import { detectBoqMapping, parseExcelFile } from './excelBoq';

function cleanNum(raw) {
  const s = String(raw ?? '')
    .replace(/[₹,]/g, '')
    .replace(/\b(nos|pcs|units?|rmt|mtr|m|ft|kg|kgs|set|sets|box|pkt|cyl|ltr)\b/gi, '')
    .trim();
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function extractUnitFromToken(raw, fallback = '') {
  const m = String(raw ?? '').match(/\b(nos|pcs|units?|rmt|mtr|ft|kgs?|sets?|box|pkt|cyl|ltr|pair|lot)\b/i);
  return m ? m[1].toUpperCase() : fallback;
}

function matchMaterialMaster(itemName, size, materials = []) {
  const qName = String(itemName || '').trim().toLowerCase();
  if (!qName || !Array.isArray(materials) || materials.length === 0) return '';
  const exact = materials.find((m) => {
    const mName = String(m.name || '').trim().toLowerCase();
    const withSize = `${mName} (${String(m.size || '').trim().toLowerCase()})`;
    return qName === mName || qName === withSize;
  });
  if (exact) return exact.id;
  if (size) {
    const sLower = String(size).trim().toLowerCase();
    const byBoth = materials.find(
      (m) =>
        qName.includes(String(m.name || '').trim().toLowerCase()) &&
        String(m.size || '').trim().toLowerCase() === sLower
    );
    if (byBoth) return byBoth.id;
  }
  return '';
}

function normalizeImportedItems(items, materials = []) {
  return items
    .map((it) => {
      const itemName = String(it.itemName || '').trim();
      if (!itemName) return null;
      const qtyNum = Number(it.qty || 1);
      const qty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1;
      const rateNum = Number(it.rate || 0);
      const rate = Number.isFinite(rateNum) && rateNum >= 0 ? rateNum : 0;
      const size = String(it.size || '').trim();
      const unit = String(it.unit || 'NOS').trim() || 'NOS';
      return {
        materialId: it.materialId || matchMaterialMaster(itemName, size, materials),
        itemName,
        size,
        qty,
        unit,
        rate
      };
    })
    .filter(Boolean);
}

function extractItemsFromGrid(grid, mapping) {
  const items = [];
  for (let i = mapping.headerRowIdx + 1; i < grid.length; i++) {
    const vals = grid[i]?.values || [];
    const desc =
      mapping.descCol >= 0
        ? String(vals[mapping.descCol] || '').trim()
        : vals.find((v) => Number.isNaN(cleanNum(v)) && String(v || '').trim().length > 1) || '';
    const joined = vals.join(' ').toLowerCase();
    if (!desc) continue;

    // Skip section headings / totals / GST summary rows
    const qtyRaw = mapping.qtyCol >= 0 ? vals[mapping.qtyCol] : '';
    const qtyParsed = cleanNum(qtyRaw);
    const supplyRaw = mapping.supplyRateCol >= 0 ? vals[mapping.supplyRateCol] : '';
    const instaRaw = mapping.instaRateCol >= 0 ? vals[mapping.instaRateCol] : '';
    const amtRaw = mapping.amountCol >= 0 ? vals[mapping.amountCol] : '';

    const rateVal = (!Number.isNaN(cleanNum(supplyRaw)) ? cleanNum(supplyRaw) : 0) +
      (!Number.isNaN(cleanNum(instaRaw)) ? cleanNum(instaRaw) : 0);
    const amtVal = !Number.isNaN(cleanNum(amtRaw)) ? cleanNum(amtRaw) : 0;

    if (/\b(sub\s*total|grand\s*total|cgst|sgst|igst|taxable\s*value)\b/i.test(joined)) {
      continue;
    }
    if (/^\s*total\b/i.test(desc)) {
      continue;
    }
    if (
      desc.length < 70 &&
      Number.isNaN(qtyParsed) &&
      String(qtyRaw || '').trim() === '' &&
      rateVal === 0 &&
      amtVal === 0 &&
      vals.filter((v) => String(v || '').trim() !== '').length <= 1
    ) {
      continue;
    }

    const qty = !Number.isNaN(qtyParsed) && qtyParsed > 0 ? qtyParsed : 1;
    let unit = mapping.unitCol >= 0 ? String(vals[mapping.unitCol] || '').trim() : '';
    if (!unit && qtyRaw) unit = extractUnitFromToken(qtyRaw, '');
    const size = mapping.sizeCol >= 0 ? String(vals[mapping.sizeCol] || '').trim() : '';
    const finalRate = rateVal > 0 ? rateVal : amtVal > 0 ? Math.round((amtVal / qty) * 100) / 100 : 0;

    items.push({
      materialId: '',
      itemName: desc,
      size,
      qty,
      unit: unit || 'NOS',
      rate: finalRate
    });
  }
  return items;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read uploaded file.'));
    reader.readAsDataURL(file);
  });
}

export async function parseDispatchUploadFile(file, { materials = [], backendConnected = true } = {}) {
  if (!file) throw new Error('Please choose a file to upload.');
  const lower = String(file.name || '').toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const wb = await parseExcelFile(file);
    let extracted = [];
    for (const sh of wb.sheets || []) {
      const mapping = detectBoqMapping(sh.grid);
      const rows = extractItemsFromGrid(sh.grid, mapping);
      if (rows.length > 0) {
        extracted = rows;
        break;
      }
    }
    const items = normalizeImportedItems(extracted, materials);
    if (items.length === 0) {
      throw new Error(`No dispatch items found in "${file.name}". Ensure columns include Description/Item and Qty.`);
    }
    return {
      fileName: file.name,
      fileType: lower.endsWith('.csv') ? 'CSV' : 'Excel',
      items
    };
  }

  if (lower.endsWith('.pdf')) {
    if (!backendConnected) {
      throw new Error('PDF extraction requires an active backend server connection. Please connect to backend or upload .xlsx / .csv.');
    }
    const dataUrl = await fileToBase64(file);
    const res = await api.post('/dispatches/parse-pdf', {
      fileName: file.name,
      base64: dataUrl
    });
    const items = normalizeImportedItems(res?.items || [], materials);
    if (items.length === 0) {
      throw new Error(`No dispatch items could be extracted from "${file.name}".`);
    }
    return {
      fileName: file.name,
      fileType: 'PDF',
      pageCount: res?.pageCount || 1,
      items
    };
  }

  throw new Error('Unsupported file format. Please upload an Excel (.xlsx, .xls, .csv) or PDF (.pdf) file.');
}
