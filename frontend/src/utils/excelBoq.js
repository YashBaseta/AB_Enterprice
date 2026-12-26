/**
 * Pure-browser XLSX / CSV parser & writer for customer BOQ Excel sheets.
 * Extracts rows cleanly and writes filled prices back into the original XLSX structure.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function colIndexToLetter(idx) {
  let n = idx + 1;
  let str = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    n = Math.floor((n - 1) / 26);
  }
  return str;
}

export function colLetterToIndex(letters) {
  let idx = 0;
  const up = String(letters || '').toUpperCase();
  for (let i = 0; i < up.length; i++) {
    idx = idx * 26 + (up.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function splitCellRef(ref) {
  const m = /^([A-Za-z]+)(\d+)$/.exec(ref || '');
  if (!m) return { colIdx: 0, rowNum: 1 };
  return { colIdx: colLetterToIndex(m[1]), rowNum: parseInt(m[2], 10) };
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support DecompressionStream for .xlsx files. Please upload .csv instead.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function readZipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .xlsx archive (Central Directory not found).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  const decoder = new TextDecoder('utf-8');
  const entries = new Map();

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compData = bytes.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) {
      data = compData.slice();
    } else if (method === 8) {
      data = await inflateRaw(compData);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${name}`);
    }
    entries.set(name, data);
  }
  return entries;
}

function buildZipBlob(entriesMap) {
  const encoder = new TextEncoder();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  entriesMap.forEach((rawData, name) => {
    const nameBytes = encoder.encode(name);
    const data = rawData instanceof Uint8Array ? rawData : encoder.encode(String(rawData));
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const cdHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdHeader.set(nameBytes, 46);

    localParts.push(localHeader, data);
    cdParts.push(cdHeader);
    offset += localHeader.length + data.length;
  });

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entriesMap.size, true);
  ev.setUint16(10, entriesMap.size, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...cdParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const siNodes = Array.from(doc.getElementsByTagName('si'));
  return siNodes.map((si) => {
    const tNodes = Array.from(si.getElementsByTagName('t'));
    return tNodes.map((t) => t.textContent || '').join('');
  });
}

function parseWorksheet(xmlText, sharedStrings) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const rowsMap = new Map();
  let maxRow = 0;
  let maxCol = 0;

  rowNodes.forEach((rowEl, rIdx) => {
    const rNum = parseInt(rowEl.getAttribute('r') || String(rIdx + 1), 10);
    if (rNum > maxRow) maxRow = rNum;
    const cellNodes = Array.from(rowEl.getElementsByTagName('c'));
    const rowCells = rowsMap.get(rNum) || {};
    let fallbackCol = 0;

    cellNodes.forEach((cEl) => {
      const ref = cEl.getAttribute('r');
      const colIdx = ref ? splitCellRef(ref).colIdx : fallbackCol;
      fallbackCol = colIdx + 1;
      if (colIdx > maxCol) maxCol = colIdx;

      const type = cEl.getAttribute('t') || '';
      const vEl = cEl.getElementsByTagName('v')[0];
      const fEl = cEl.getElementsByTagName('f')[0];
      let val = '';

      if (type === 's' && vEl) {
        const sIdx = parseInt(vEl.textContent || '0', 10);
        val = sharedStrings[sIdx] ?? '';
      } else if (type === 'inlineStr') {
        const isEl = cEl.getElementsByTagName('is')[0];
        val = isEl ? Array.from(isEl.getElementsByTagName('t')).map((t) => t.textContent || '').join('') : '';
      } else if (type === 'b' && vEl) {
        val = vEl.textContent === '1' ? 'TRUE' : 'FALSE';
      } else if (vEl) {
        val = vEl.textContent ?? '';
      }

      rowCells[colIdx] = {
        ref: ref || `${colIndexToLetter(colIdx)}${rNum}`,
        colIdx,
        value: val,
        hasFormula: Boolean(fEl)
      };
    });
    rowsMap.set(rNum, rowCells);
  });

  const grid = [];
  for (let r = 1; r <= maxRow; r++) {
    const cells = rowsMap.get(r) || {};
    const rowArr = [];
    let hasContent = false;
    for (let c = 0; c <= maxCol; c++) {
      const v = cells[c]?.value ?? '';
      if (String(v).trim() !== '') hasContent = true;
      rowArr.push(String(v));
    }
    if (hasContent) {
      grid.push({ rowNumber: r, values: rowArr });
    }
  }

  return { maxRow, maxCol: maxCol + 1, grid };
}

function parseCsvText(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== '')) rows.push(row);

  const maxCol = Math.max(1, ...rows.map((r) => r.length));
  const grid = rows.map((r, idx) => ({
    rowNumber: idx + 1,
    values: Array.from({ length: maxCol }, (_, c) => r[c] ?? '')
  }));
  return { maxRow: rows.length, maxCol, grid };
}

export async function parseExcelFile(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    const parsed = parseCsvText(text);
    return {
      fileName: file.name,
      isXlsx: false,
      zipEntries: null,
      sheets: [{ name: 'Sheet1', sheetPath: null, ...parsed }]
    };
  }

  if (lower.endsWith('.xls') && !lower.endsWith('.xlsx')) {
    // Handle HTML-formatted .xls exports cleanly if applicable
    const text = await file.text();
    if (text.toLowerCase().includes('<table')) {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const trs = Array.from(doc.querySelectorAll('tr'));
      const rows = trs
        .map((tr) => Array.from(tr.querySelectorAll('th, td')).map((td) => td.textContent.trim()))
        .filter((r) => r.some(Boolean));
      const maxCol = Math.max(1, ...rows.map((r) => r.length));
      return {
        fileName: file.name,
        isXlsx: false,
        zipEntries: null,
        sheets: [
          {
            name: 'Sheet1',
            sheetPath: null,
            maxRow: rows.length,
            maxCol,
            grid: rows.map((r, idx) => ({
              rowNumber: idx + 1,
              values: Array.from({ length: maxCol }, (_, c) => r[c] ?? '')
            }))
          }
        ]
      };
    }
    throw new Error('Legacy binary .xls format detected. Please save the file as .xlsx or .csv in Excel and upload again.');
  }

  const ab = await file.arrayBuffer();
  const entries = await readZipEntries(ab);
  const decoder = new TextDecoder('utf-8');

  const sharedStringsXml = entries.has('xl/sharedStrings.xml')
    ? decoder.decode(entries.get('xl/sharedStrings.xml'))
    : '';
  const sharedStrings = parseSharedStrings(sharedStringsXml);

  const workbookXml = entries.has('xl/workbook.xml')
    ? decoder.decode(entries.get('xl/workbook.xml'))
    : '';
  const relsXml = entries.has('xl/_rels/workbook.xml.rels')
    ? decoder.decode(entries.get('xl/_rels/workbook.xml.rels'))
    : '';

  const relMap = {};
  if (relsXml) {
    const relDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
    Array.from(relDoc.getElementsByTagName('Relationship')).forEach((rel) => {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target') || '';
      const norm = target.startsWith('/') ? target.slice(1) : target.startsWith('xl/') ? target : `xl/${target}`;
      relMap[id] = norm;
    });
  }

  const sheets = [];
  if (workbookXml) {
    const wbDoc = new DOMParser().parseFromString(workbookXml, 'application/xml');
    const sheetEls = Array.from(wbDoc.getElementsByTagName('sheet'));
    sheetEls.forEach((sEl, idx) => {
      const name = sEl.getAttribute('name') || `Sheet${idx + 1}`;
      const rId = sEl.getAttribute('r:id') || sEl.getAttribute('id');
      const path = relMap[rId] || `xl/worksheets/sheet${idx + 1}.xml`;
      if (entries.has(path)) {
        const wsXml = decoder.decode(entries.get(path));
        sheets.push({ name, sheetPath: path, ...parseWorksheet(wsXml, sharedStrings) });
      }
    });
  }

  if (sheets.length === 0) {
    Array.from(entries.keys())
      .filter((k) => k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml'))
      .sort()
      .forEach((path, idx) => {
        const wsXml = decoder.decode(entries.get(path));
        sheets.push({ name: `Sheet${idx + 1}`, sheetPath: path, ...parseWorksheet(wsXml, sharedStrings) });
      });
  }

  if (sheets.length === 0) {
    throw new Error('No worksheets found inside the uploaded Excel file.');
  }

  return {
    fileName: file.name,
    isXlsx: true,
    zipEntries: entries,
    sheets
  };
}

export function detectBoqMapping(grid) {
  let headerRowIdx = 0;
  let bestScore = -1;

  const limit = Math.min(grid.length, 25);
  for (let i = 0; i < limit; i++) {
    const joined = grid[i].values.map((v) => v.toLowerCase()).join(' | ');
    let score = 0;
    if (/desc|item|particular|scope|equipment|work/.test(joined)) score += 3;
    if (/qty|quant|approx/.test(joined)) score += 3;
    if (/unit|uom/.test(joined)) score += 2;
    if (/rate|price|supply|insta/.test(joined)) score += 2;
    if (/sr|no\b|sl/.test(joined)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const headers = grid[headerRowIdx]?.values || [];
  const findCol = (regex, fallback = -1) => {
    const idx = headers.findIndex((h) => regex.test(String(h || '').toLowerCase()));
    return idx >= 0 ? idx : fallback;
  };

  const descCol = findCol(/desc|particular|item|scope|material|work|product|goods|equipment/, headers.length > 1 ? 1 : 0);
  const sizeCol = findCol(/size|capacity|tr\b|spec|model|hsn|sac/, -1);
  const qtyCol = findCol(/qty|quant|approx/, -1);
  const unitCol = findCol(/\bunit\b|\buom\b/, -1);
  const supplyRateCol = findCol(/supply\s*rate|\brate\b|\bprice\b|unit\s*price/, -1);
  const instaRateCol = findCol(/insta|labour|labor|erection|fitting/, -1);
  const amountCol = findCol(/total|amount|value/, -1);

  return {
    headerRowIdx,
    descCol,
    sizeCol,
    qtyCol,
    unitCol,
    supplyRateCol,
    instaRateCol,
    amountCol
  };
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setCellNumericValue(doc, sheetDataEl, rowNumber, colIdx, numVal) {
  const ns = sheetDataEl.namespaceURI || 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const ref = `${colIndexToLetter(colIdx)}${rowNumber}`;
  let rowEl = Array.from(sheetDataEl.getElementsByTagName('row')).find(
    (r) => parseInt(r.getAttribute('r') || '0', 10) === rowNumber
  );
  if (!rowEl) {
    rowEl = doc.createElementNS(ns, 'row');
    rowEl.setAttribute('r', String(rowNumber));
    sheetDataEl.appendChild(rowEl);
  }

  let cellEl = Array.from(rowEl.getElementsByTagName('c')).find((c) => c.getAttribute('r') === ref);
  if (!cellEl) {
    cellEl = doc.createElementNS(ns, 'c');
    cellEl.setAttribute('r', ref);
    rowEl.appendChild(cellEl);
  }

  // Clear string type or inline string; keep style attribute `s` intact!
  cellEl.removeAttribute('t');
  Array.from(cellEl.childNodes).forEach((child) => {
    if (child.nodeName !== 'f') cellEl.removeChild(child);
  });
  const vEl = doc.createElementNS(ns, 'v');
  vEl.textContent = String(Number(numVal || 0));
  cellEl.appendChild(vEl);
}

function setCellTextValue(doc, sheetDataEl, rowNumber, colIdx, textVal) {
  const ns = sheetDataEl.namespaceURI || 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const ref = `${colIndexToLetter(colIdx)}${rowNumber}`;
  let rowEl = Array.from(sheetDataEl.getElementsByTagName('row')).find(
    (r) => parseInt(r.getAttribute('r') || '0', 10) === rowNumber
  );
  if (!rowEl) {
    rowEl = doc.createElementNS(ns, 'row');
    rowEl.setAttribute('r', String(rowNumber));
    sheetDataEl.appendChild(rowEl);
  }
  let cellEl = Array.from(rowEl.getElementsByTagName('c')).find((c) => c.getAttribute('r') === ref);
  if (!cellEl) {
    cellEl = doc.createElementNS(ns, 'c');
    cellEl.setAttribute('r', ref);
    rowEl.appendChild(cellEl);
  }
  cellEl.setAttribute('t', 'inlineStr');
  Array.from(cellEl.childNodes).forEach((child) => cellEl.removeChild(child));
  const isEl = doc.createElementNS(ns, 'is');
  const tEl = doc.createElementNS(ns, 't');
  tEl.textContent = String(textVal ?? '');
  isEl.appendChild(tEl);
  cellEl.appendChild(isEl);
}

function sanitizeSheetName(name, usedNames) {
  const cleaned = String(name || 'Sheet')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';
  let candidate = cleaned;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` ${counter++}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildWorksheetXml(rowsMatrix, internString, isFirstSheet) {
  const nsMain = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const maxCols = Math.max(1, ...rowsMatrix.map((r) => r.length));
  const maxRows = Math.max(1, rowsMatrix.length);
  const dimRef = `A1:${colIndexToLetter(maxCols - 1)}${maxRows}`;

  const rowsXml = rowsMatrix
    .map((row, rIdx) => {
      const styleAttr = rIdx === 0 ? ' s="1"' : '';
      const cellsXml = row
        .map((val, cIdx) => {
          if (val === null || val === undefined || val === '') {
            return rIdx === 0 ? `<c r="${colIndexToLetter(cIdx)}${rIdx + 1}"${styleAttr}/>` : '';
          }
          const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          const strIdx = internString(String(val).slice(0, 32767));
          return `<c r="${ref}"${styleAttr} t="s"><v>${strIdx}</v></c>`;
        })
        .join('');
      return cellsXml ? `<row r="${rIdx + 1}">${cellsXml}</row>` : '';
    })
    .filter(Boolean)
    .join('');

  const tabSel = isFirstSheet ? ' tabSelected="1"' : '';
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="${nsMain}">` +
    `<dimension ref="${dimRef}"/>` +
    `<sheetViews><sheetView${tabSel} workbookViewId="0"/></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>` +
    `</worksheet>`
  );
}

function buildStylesXml() {
  const nsMain = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="${nsMain}">` +
    `<fonts count="2">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
    `</styleSheet>`
  );
}

function buildSharedStringsXml(strings, totalCount) {
  const nsMain = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const itemsXml = strings
    .map((s) => {
      const needsPreserve = /^\s|\s$/.test(s);
      const spaceAttr = needsPreserve ? ' xml:space="preserve"' : '';
      return `<si><t${spaceAttr}>${escapeXml(s)}</t></si>`;
    })
    .join('');
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="${nsMain}" count="${totalCount}" uniqueCount="${strings.length}">${itemsXml}</sst>`
  );
}

/**
 * Builds an .xlsx Blob from one or more `{ name, rows }` worksheet definitions.
 */
export function buildWorkbookXlsx(sheets) {
  const nsMain = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const usedNames = new Set();
  const normalized = (sheets || []).map((s, idx) => ({
    name: sanitizeSheetName(s.name || `Sheet${idx + 1}`, usedNames),
    rows: Array.isArray(s.rows) && s.rows.length > 0 ? s.rows : [['No records']]
  }));

  const sharedStrings = [];
  const sharedMap = new Map();
  let totalStringRefs = 0;
  const internString = (text) => {
    totalStringRefs++;
    if (sharedMap.has(text)) return sharedMap.get(text);
    const idx = sharedStrings.length;
    sharedStrings.push(text);
    sharedMap.set(text, idx);
    return idx;
  };

  const sheetCount = normalized.length;
  const entries = new Map();
  const overridesXml = normalized
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');
  entries.set(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` +
      `${overridesXml}</Types>`
  );
  entries.set(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
  );

  const sheetsXml = normalized
    .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  entries.set(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="${nsMain}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<fileVersion appName="xl" lastEdited="5" lowestEdited="5" rupBuild="9303"/>` +
      `<workbookPr defaultThemeVersion="124226"/>` +
      `<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews>` +
      `<sheets>${sheetsXml}</sheets>` +
      `<calcPr calcId="145621"/>` +
      `</workbook>`
  );

  const relsXml =
    normalized
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId${sheetCount + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>`;
  entries.set(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relsXml}</Relationships>`
  );

  entries.set('xl/styles.xml', buildStylesXml());
  normalized.forEach((s, i) => {
    entries.set(`xl/worksheets/sheet${i + 1}.xml`, buildWorksheetXml(s.rows, internString, i === 0));
  });
  entries.set('xl/sharedStrings.xml', buildSharedStringsXml(sharedStrings, totalStringRefs));

  return buildZipBlob(entries);
}

function buildMinimalXlsx(rowsMatrix) {
  return buildWorkbookXlsx([{ name: 'Quoted BOQ', rows: rowsMatrix }]);
}

/**
 * Exports a filled .xlsx file matching the uploaded customer Excel structure,
 * writing manually entered Supply Rate, Installation Rate, and Row Total back into the sheet.
 */
export function exportQuotedExcel({ parsedWorkbook, sheetIndex, mapping, boqRows }) {
  const sheet = parsedWorkbook.sheets[sheetIndex];
  const baseName = parsedWorkbook.fileName.replace(/\.(xlsx|xls|csv)$/i, '');
  const outName = `${baseName}-AB-ENTERPRISE-QUOTED.xlsx`;

  const supplyCol = mapping.supplyRateCol >= 0 ? mapping.supplyRateCol : sheet.maxCol;
  const hasInsta = mapping.instaRateCol >= 0 || boqRows.some((r) => Number(r.instaRate || 0) > 0);
  const instaCol =
    mapping.instaRateCol >= 0
      ? mapping.instaRateCol
      : mapping.supplyRateCol >= 0
      ? sheet.maxCol
      : supplyCol + 1;
  const totalCol =
    mapping.amountCol >= 0
      ? mapping.amountCol
      : Math.max(supplyCol, hasInsta ? instaCol : supplyCol) + 1;

  if (parsedWorkbook.isXlsx && parsedWorkbook.zipEntries && sheet.sheetPath) {
    const cloned = new Map(parsedWorkbook.zipEntries);
    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();

    const wsXml = decoder.decode(cloned.get(sheet.sheetPath));
    const doc = new DOMParser().parseFromString(wsXml, 'application/xml');
    const sheetDataEl = doc.getElementsByTagName('sheetData')[0];

    const headerGridRow = sheet.grid[mapping.headerRowIdx];
    if (headerGridRow) {
      if (mapping.supplyRateCol < 0) {
        setCellTextValue(doc, sheetDataEl, headerGridRow.rowNumber, supplyCol, 'Supply Rate (INR)');
      }
      if (hasInsta && mapping.instaRateCol < 0) {
        setCellTextValue(doc, sheetDataEl, headerGridRow.rowNumber, instaCol, 'Insta Rate (INR)');
      }
      if (mapping.amountCol < 0) {
        setCellTextValue(doc, sheetDataEl, headerGridRow.rowNumber, totalCol, 'Total Amount (INR)');
      }
    }

    boqRows.forEach((r) => {
      if (r.isHeaderOrSection || !r.included) return;
      setCellNumericValue(doc, sheetDataEl, r.rowNumber, supplyCol, Number(r.supplyRate || 0));
      if (hasInsta) {
        setCellNumericValue(doc, sheetDataEl, r.rowNumber, instaCol, Number(r.instaRate || 0));
      }
      const lineTotal = Number(r.qty || 0) * (Number(r.supplyRate || 0) + Number(r.instaRate || 0));
      setCellNumericValue(doc, sheetDataEl, r.rowNumber, totalCol, lineTotal);
    });

    const serialized = new XMLSerializer().serializeToString(doc);
    cloned.set(sheet.sheetPath, encoder.encode(serialized));

    // Ask Excel to recalculate formulas on open if customer workbook had formulas
    if (cloned.has('xl/workbook.xml')) {
      const wbXml = decoder.decode(cloned.get('xl/workbook.xml'));
      const wbDoc = new DOMParser().parseFromString(wbXml, 'application/xml');
      const calcPr = wbDoc.getElementsByTagName('calcPr')[0];
      if (calcPr) calcPr.setAttribute('fullCalcOnLoad', '1');
      cloned.set('xl/workbook.xml', encoder.encode(new XMLSerializer().serializeToString(wbDoc)));
    }

    const blob = buildZipBlob(cloned);
    triggerDownload(blob, outName);
    return outName;
  }

  // Fallback for CSV / HTML-XLS: build a clean XLSX preserving all original columns + prices
  const rowLookup = new Map(boqRows.map((r) => [r.rowNumber, r]));
  const matrix = sheet.grid.map((gRow, idx) => {
    const arr = [...gRow.values];
    while (arr.length <= totalCol) arr.push('');
    if (idx === mapping.headerRowIdx) {
      if (mapping.supplyRateCol < 0) arr[supplyCol] = 'Supply Rate (INR)';
      if (hasInsta && mapping.instaRateCol < 0) arr[instaCol] = 'Insta Rate (INR)';
      if (mapping.amountCol < 0) arr[totalCol] = 'Total Amount (INR)';
    } else {
      const boq = rowLookup.get(gRow.rowNumber);
      if (boq && boq.included && !boq.isHeaderOrSection) {
        arr[supplyCol] = Number(boq.supplyRate || 0);
        if (hasInsta) arr[instaCol] = Number(boq.instaRate || 0);
        arr[totalCol] = Number(boq.qty || 0) * (Number(boq.supplyRate || 0) + Number(boq.instaRate || 0));
      }
    }
    return arr;
  });

  const blob = buildMinimalXlsx(matrix);
  triggerDownload(blob, outName);
  return outName;
}

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
