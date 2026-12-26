let pdfjsPromise = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return pdfjsPromise;
}

function cleanNum(raw) {
  const s = String(raw ?? '')
    .replace(/[₹,]/g, '')
    .replace(/\b(nos|pcs|units?|rmt|mtr|m|ft|kg|kgs|set|sets|box|pkt|cyl|ltr)\b/gi, '')
    .trim();
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function extractUnitFromToken(raw, fallback = 'NOS') {
  const m = String(raw ?? '').match(/\b(nos|pcs|units?|rmt|mtr|ft|kgs?|sets?|box|pkt|cyl|ltr|pair|lot)\b/i);
  return m ? m[1].toUpperCase() : fallback;
}

function groupPageItemsIntoRows(textItems = []) {
  const valid = textItems
    .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '')
    .map((it) => {
      const tr = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
      return {
        str: it.str.trim(),
        x: Number(tr[4] || 0),
        y: Number(tr[5] || 0),
        w: Number(it.width || it.str.length * 4)
      };
    });

  valid.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines = [];
  for (const tok of valid) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - tok.y) <= 4.5) {
      last.tokens.push(tok);
    } else {
      lines.push({ y: tok.y, tokens: [tok] });
    }
  }

  return lines.map((line) => {
    line.tokens.sort((a, b) => a.x - b.x);
    const cells = [];
    let current = '';
    let prevEnd = null;
    for (const tok of line.tokens) {
      if (prevEnd === null) {
        current = tok.str;
      } else {
        const gap = tok.x - prevEnd;
        if (gap > 12) {
          if (current.trim()) cells.push(current.trim());
          current = tok.str;
        } else {
          current += (gap > 2 ? ' ' : '') + tok.str;
        }
      }
      prevEnd = tok.x + tok.w;
    }
    if (current.trim()) cells.push(current.trim());
    return cells;
  });
}

function detectPdfTableColumns(rows) {
  let headerIdx = -1;
  let bestScore = 0;

  const limit = Math.min(rows.length, 30);
  for (let i = 0; i < limit; i++) {
    const joined = rows[i].map((c) => c.toLowerCase()).join(' | ');
    let score = 0;
    if (/desc|item|particular|material|product|scope|goods|equipment/.test(joined)) score += 3;
    if (/qty|quant|nos\b|pcs/.test(joined)) score += 3;
    if (/unit|uom/.test(joined)) score += 2;
    if (/size|spec|hsn|sac|capacity|model/.test(joined)) score += 1;
    if (/rate|price|amount|value|total/.test(joined)) score += 1;
    if (score > bestScore && score >= 4) {
      bestScore = score;
      headerIdx = i;
    }
  }

  if (headerIdx < 0) return null;
  const headers = rows[headerIdx].map((h) => h.toLowerCase());
  const findCol = (re) => headers.findIndex((h) => re.test(h));
  return {
    headerIdx,
    descCol: findCol(/desc|item|particular|material|product|scope|goods|equipment/),
    sizeCol: findCol(/size|spec|capacity|model|hsn|sac/),
    qtyCol: findCol(/qty|quant/),
    unitCol: findCol(/\bunit\b|\buom\b/),
    rateCol: findCol(/supply\s*rate|\brate\b|\bprice\b|unit\s*price/),
    amountCol: findCol(/total|amount|value/)
  };
}

const IGNORE_ROW_REGEX =
  /^(invoice|tax invoice|proforma|delivery challan|purchase order|quotation|consignee|buyer|supplier|gstin|pan\b|state\b|date\b|terms|bank\b|ifsc|account|signature|authorised|authorized|total|sub\s*total|grand\s*total|cgst|sgst|igst|round\s*off|page\s*\d+|e\.?\s*&\s*o\.?e|regd|subject to)/i;

function isNoiseLine(text) {
  const s = String(text || '').trim();
  if (!s || s.length < 2) return true;
  if (IGNORE_ROW_REGEX.test(s)) return true;
  if (/^[0-9\s.,/-]+$/.test(s)) return true;
  if (/\b(total|subtotal|grand total|cgst|sgst|igst|taxable value)\b/i.test(s) && !/[a-z]{4,}/i.test(s.replace(/total|subtotal|grand|cgst|sgst|igst|taxable|value|inr/gi, ''))) {
    return true;
  }
  return false;
}

function parseRowsStructured(rows, mapping) {
  const items = [];
  for (let i = mapping.headerIdx + 1; i < rows.length; i++) {
    const cells = rows[i];
    if (!cells || cells.length === 0) continue;
    const joined = cells.join(' ').trim();
    if (isNoiseLine(joined)) continue;
    if (/^\s*(sub\s*total|grand\s*total|total\s*:|cgst|sgst|igst|amount in words|declaration|notes\b)/i.test(joined)) {
      continue;
    }

    let desc = mapping.descCol >= 0 && cells[mapping.descCol] ? cells[mapping.descCol] : '';
    if (!desc) {
      desc = cells.find((c, idx) => idx !== mapping.qtyCol && idx !== mapping.unitCol && Number.isNaN(cleanNum(c))) || '';
    }
    desc = String(desc || '').trim();
    if (!desc || isNoiseLine(desc)) continue;

    // Skip single-column section titles if there are no numbers anywhere on the row
    const hasAnyNumber = cells.some((c) => !Number.isNaN(cleanNum(c)));
    if (cells.length === 1 && !hasAnyNumber) continue;

    const rawSize = mapping.sizeCol >= 0 && cells[mapping.sizeCol] ? cells[mapping.sizeCol] : '';
    const rawQty = mapping.qtyCol >= 0 && cells[mapping.qtyCol] ? cells[mapping.qtyCol] : '';
    let qty = cleanNum(rawQty);
    let unit = mapping.unitCol >= 0 && cells[mapping.unitCol] ? cells[mapping.unitCol] : '';

    if (Number.isNaN(qty) || qty <= 0) {
      // Try finding first positive qty cell right of description
      for (let c = Math.max(0, mapping.descCol + 1); c < cells.length; c++) {
        if (c === mapping.rateCol || c === mapping.amountCol) continue;
        const n = cleanNum(cells[c]);
        if (!Number.isNaN(n) && n > 0 && n <= 100000) {
          qty = n;
          if (!unit) unit = extractUnitFromToken(cells[c], '');
          break;
        }
      }
    }
    if (!unit && rawQty) unit = extractUnitFromToken(rawQty, 'NOS');

    const rawRate = mapping.rateCol >= 0 && cells[mapping.rateCol] ? cleanNum(cells[mapping.rateCol]) : NaN;
    const rawAmt = mapping.amountCol >= 0 && cells[mapping.amountCol] ? cleanNum(cells[mapping.amountCol]) : NaN;
    const finalQty = !Number.isNaN(qty) && qty > 0 ? qty : 1;
    let rate = !Number.isNaN(rawRate) && rawRate >= 0 ? rawRate : 0;
    if (rate === 0 && !Number.isNaN(rawAmt) && rawAmt > 0 && finalQty > 0) {
      rate = Math.round((rawAmt / finalQty) * 100) / 100;
    }

    items.push({
      materialId: '',
      itemName: desc,
      size: String(rawSize || '').trim(),
      qty: finalQty,
      unit: (String(unit || '').trim() || 'NOS').toUpperCase(),
      rate
    });
  }
  return items;
}

function parseRowsFallback(rows) {
  const items = [];
  for (const cells of rows) {
    if (!cells || cells.length === 0) continue;
    const line = cells.join(' ').trim();
    if (isNoiseLine(line)) continue;
    if (cells.length < 2 && !/\d+\s*(nos|pcs|units?|rmt|mtr|kgs?|sets?)/i.test(line)) continue;

    // Strip leading serial index if present ("1", "01", "1.")
    let working = [...cells];
    if (/^\d{1,3}[.)]?$/.test(working[0]) && working.length > 1) {
      working = working.slice(1);
    }
    if (working.length === 0) continue;

    // Pick longest text-heavy token as itemName
    let textIdx = -1;
    let bestLen = 0;
    working.forEach((cell, idx) => {
      const cleaned = cell.trim();
      if (Number.isNaN(cleanNum(cleaned)) && cleaned.length > bestLen && /[a-zA-Z]{2,}/.test(cleaned)) {
        bestLen = cleaned.length;
        textIdx = idx;
      }
    });
    if (textIdx < 0) continue;

    const itemName = working[textIdx].trim();
    if (isNoiseLine(itemName)) continue;

    let qty = NaN;
    let unit = '';
    let rate = 0;
    for (let i = textIdx + 1; i < working.length; i++) {
      const n = cleanNum(working[i]);
      if (!Number.isNaN(n) && n > 0) {
        if (Number.isNaN(qty)) {
          qty = n;
          unit = extractUnitFromToken(working[i], '');
        } else if (rate === 0 && n > 0) {
          rate = n;
        }
      } else if (!unit) {
        const u = extractUnitFromToken(working[i], '');
        if (u) unit = u;
      }
    }

    if (Number.isNaN(qty)) {
      const inlineMatch = itemName.match(/[-–]\s*(\d+(?:\.\d+)?)\s*(nos|pcs|units?|rmt|mtr|kgs?|sets?)?/i);
      if (inlineMatch) {
        qty = Number(inlineMatch[1]);
        if (!unit && inlineMatch[2]) unit = inlineMatch[2].toUpperCase();
      }
    }

    items.push({
      materialId: '',
      itemName,
      size: '',
      qty: !Number.isNaN(qty) && qty > 0 ? qty : 1,
      unit: unit || 'NOS',
      rate
    });
  }
  return items;
}

async function parsePdfDispatchItems(buffer) {
  if (!buffer || buffer.length === 0) {
    throw Object.assign(new Error('Uploaded PDF file is empty.'), { statusCode: 400 });
  }
  const pdfjs = await getPdfJs();
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: true
    }).promise;
  } catch (err) {
    throw Object.assign(new Error(`Unable to read PDF document: ${err?.message || 'Invalid PDF file.'}`), {
      statusCode: 400
    });
  }

  const allRows = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const pageRows = groupPageItemsIntoRows(content.items || []);
    allRows.push(...pageRows);
  }

  const mapping = detectPdfTableColumns(allRows);
  let items = mapping ? parseRowsStructured(allRows, mapping) : [];
  if (items.length === 0) {
    items = parseRowsFallback(allRows);
  }

  if (items.length === 0) {
    throw Object.assign(
      new Error(
        'No line items could be extracted from this PDF (scanned image PDFs without embedded text are not supported; please upload a digital PDF or Excel/CSV).'
      ),
      { statusCode: 400 }
    );
  }

  return {
    pageCount: doc.numPages,
    items
  };
}

module.exports = {
  parsePdfDispatchItems
};
