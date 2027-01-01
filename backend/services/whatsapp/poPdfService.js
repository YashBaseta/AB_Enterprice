const crypto = require('crypto');
const PDFDocument = require('pdfkit');

const COMPANY_PROFILE = Object.freeze({
  name: 'AB ENTERPRISE',
  tagline: 'The Complete Air Conditioning Solutions',
  address: 'F-86, First Floor, Sumatinath Society, Kathwada Road, Nava Naroda, Ahmedabad, Gujarat 382330',
  gstin: '24CBCPB8424N1ZN',
  email: 'abenterprise2605@gmail.com',
  phones: '7817878915, 7383172631'
});

function sanitizeFilename(name) {
  const clean = String(name || 'Purchase-Order')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'Purchase-Order';
}

function formatDateReadable(dateStr) {
  const str = String(dateStr || '').trim();
  if (!str) return '—';
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function formatINRPlain(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 'Rs. 0.00';
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function renderPdfBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Producer: 'AB Enterprise ERP' } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      buildFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function drawBoxedHeader(doc, { poTitle, poSubtitle }) {
  const left = 40;
  const width = 515;
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(17).text(COMPANY_PROFILE.name, left, 38, { width: 320 });
  doc.fillColor('#475569').font('Helvetica').fontSize(9.5).text(COMPANY_PROFILE.tagline, left, 58, { width: 320 });
  doc.fillColor('#334155').fontSize(8.5).text(COMPANY_PROFILE.address, left, 72, { width: 320 });
  doc
    .fontSize(8.5)
    .text(`Phone: ${COMPANY_PROFILE.phones} | Email: ${COMPANY_PROFILE.email}`, left, doc.y + 2, { width: 320 });
  doc.text(`GSTIN: ${COMPANY_PROFILE.gstin}`, left, doc.y + 1, { width: 320 });

  doc.fillColor('#0f766e').font('Helvetica-Bold').fontSize(15).text(poTitle, 360, 40, { width: 195, align: 'right' });
  doc.fillColor('#475569').font('Helvetica').fontSize(9).text(poSubtitle, 360, 60, { width: 195, align: 'right' });

  const dividerY = Math.max(doc.y + 10, 110);
  doc.strokeColor('#0f172a').lineWidth(1.5).moveTo(left, dividerY).lineTo(left + width, dividerY).stroke();
  return dividerY + 12;
}

/**
 * Render non-priced Material Procurement PO PDF (strictly ZERO pricing fields anywhere).
 */
async function buildProcurementPoPdf(po, items) {
  const buffer = await renderPdfBuffer((doc) => {
    let y = drawBoxedHeader(doc, {
      poTitle: 'PURCHASE ORDER',
      poSubtitle: 'Material Supply Order (Non-Priced)'
    });

    const left = 40;
    const colW = 250;
    const rightX = 305;

    // Two info boxes
    const boxTop = y;
    doc.rect(left, boxTop, colW, 112).strokeColor('#cbd5e1').lineWidth(0.8).stroke();
    doc.rect(rightX, boxTop, colW, 112).strokeColor('#cbd5e1').lineWidth(0.8).stroke();

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text('Vendor Details', left + 8, boxTop + 7);
    doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
    let vy = boxTop + 22;
    const vendorRows = [
      ['Vendor', po.vendor_name || '-'],
      ['Company', po.vendor_company || po.vendor_name || '-'],
      ['Contact', po.vendor_contact || '-'],
      ['Phone', po.vendor_phone || '-'],
      ['Email', po.vendor_email || '-'],
      ['Address', po.vendor_address || '-']
    ];
    for (const [k, v] of vendorRows) {
      doc.font('Helvetica-Bold').text(`${k}: `, left + 8, vy, { continued: true, width: colW - 16 });
      doc.font('Helvetica').text(String(v), { width: colW - 16 });
      vy = doc.y + 1;
      if (vy > boxTop + 100) break;
    }

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text('PO & Project Details', rightX + 8, boxTop + 7);
    let py = boxTop + 22;
    const poRows = [
      ['PO Number', po.po_number],
      ['PO Date', formatDateReadable(po.po_date)],
      ['Material Req #', po.request_number || 'Direct / Standalone'],
      ['Project', po.project_name || 'Direct Material Procurement'],
      ['Location', po.project_location || '-'],
      ['Expected Delivery', po.expected_delivery_date ? formatDateReadable(po.expected_delivery_date) : 'As Scheduled']
    ];
    for (const [k, v] of poRows) {
      doc.font('Helvetica-Bold').text(`${k}: `, rightX + 8, py, { continued: true, width: colW - 16 });
      doc.font('Helvetica').text(String(v), { width: colW - 16 });
      py = doc.y + 1;
      if (py > boxTop + 100) break;
    }

    y = boxTop + 124;

    // 5-Column Non-Priced Material Table
    const cols = [
      { label: 'Sr. No.', x: 40, w: 45, align: 'center' },
      { label: 'Material Description', x: 85, w: 205, align: 'left' },
      { label: 'Specifications', x: 290, w: 145, align: 'left' },
      { label: 'Quantity', x: 435, w: 60, align: 'right' },
      { label: 'Unit', x: 495, w: 60, align: 'left' }
    ];

    const drawTableHeader = (topY) => {
      doc.rect(40, topY, 515, 22).fillAndStroke('#f1f5f9', '#94a3b8');
      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5);
      for (const c of cols) {
        doc.text(c.label, c.x + 4, topY + 7, { width: c.w - 8, align: c.align });
      }
      return topY + 22;
    };

    y = drawTableHeader(y);

    items.forEach((it, idx) => {
      const descText = it.description ? `${it.material_name}\n${it.description}` : String(it.material_name || 'Material');
      const specText = String(it.specifications || '—');
      const hDesc = doc.heightOfString(descText, { width: 197, lineGap: 1 });
      const hSpec = doc.heightOfString(specText, { width: 137, lineGap: 1 });
      const rowH = Math.max(22, Math.max(hDesc, hSpec) + 10);

      if (y + rowH > 720) {
        doc.addPage();
        y = drawTableHeader(45);
      }

      doc.rect(40, y, 515, rowH).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
      doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
      doc.text(String(idx + 1), cols[0].x + 4, y + 6, { width: cols[0].w - 8, align: 'center' });
      doc.font('Helvetica-Bold').text(String(it.material_name || ''), cols[1].x + 4, y + 5, { width: cols[1].w - 8 });
      if (it.description) {
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(String(it.description), cols[1].x + 4, doc.y + 1, { width: cols[1].w - 8 });
      }
      doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
      doc.text(specText, cols[2].x + 4, y + 6, { width: cols[2].w - 8 });
      doc.font('Helvetica-Bold').text(String(Number(it.ordered_qty || 0)), cols[3].x + 4, y + 6, { width: cols[3].w - 8, align: 'right' });
      doc.font('Helvetica').text(String(it.unit || 'Nos'), cols[4].x + 4, y + 6, { width: cols[4].w - 8 });
      y += rowH;
    });

    y += 12;
    if (y > 670) {
      doc.addPage();
      y = 45;
    }

    doc.rect(40, y, 515, 76).strokeColor('#cbd5e1').lineWidth(0.8).stroke();
    doc.fontSize(8.5).fillColor('#0f172a');
    doc.font('Helvetica-Bold').text('Delivery Address: ', 48, y + 8, { continued: true, width: 245 });
    doc.font('Helvetica').text(po.delivery_address || '—', { width: 245 });
    doc.font('Helvetica-Bold').text('Delivery Instructions: ', 48, doc.y + 3, { continued: true, width: 245 });
    doc.font('Helvetica').text(po.delivery_instructions || '—', { width: 245 });

    doc.font('Helvetica-Bold').text('Payment Terms: ', 305, y + 8, { continued: true, width: 240 });
    doc.font('Helvetica').text(po.payment_terms || 'As per agreement', { width: 240 });
    doc.font('Helvetica-Bold').text('Remarks: ', 305, doc.y + 3, { continued: true, width: 240 });
    doc.font('Helvetica').text(po.remarks || '—', { width: 240 });

    if (po.terms_conditions) {
      doc.font('Helvetica-Bold').fontSize(8).text('Terms & Conditions:', 48, y + 46);
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(String(po.terms_conditions).slice(0, 260), 48, y + 57, { width: 500 });
    }

    y += 92;
    doc.rect(40, y, 150, 48).dash(3, { space: 2 }).strokeColor('#94a3b8').stroke().undash();
    doc.fillColor('#64748b').font('Helvetica').fontSize(8).text('Company Stamp Placeholder', 45, y + 20, { width: 140, align: 'center' });

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text(`For ${COMPANY_PROFILE.name}`, 360, y, { width: 195, align: 'right' });
    doc.moveTo(410, y + 36).lineTo(555, y + 36).strokeColor('#334155').lineWidth(0.8).stroke();
    doc.font('Helvetica').fontSize(8.5).text('Authorized Signature', 360, y + 40, { width: 195, align: 'right' });
  });

  const filename = `${sanitizeFilename(po.po_number)}.pdf`;
  return {
    buffer,
    filename,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex')
  };
}

/**
 * Render Supplier Purchase Order PDF (`purchase_orders` table).
 */
async function buildSupplierPoPdf(po, supplier, items) {
  const buffer = await renderPdfBuffer((doc) => {
    let y = drawBoxedHeader(doc, {
      poTitle: 'PURCHASE ORDER',
      poSubtitle: 'Supplier Material Order'
    });

    const left = 40;
    const boxTop = y;
    doc.rect(left, boxTop, 250, 96).strokeColor('#cbd5e1').lineWidth(0.8).stroke();
    doc.rect(305, boxTop, 250, 96).strokeColor('#cbd5e1').lineWidth(0.8).stroke();

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text('Supplier Details', left + 8, boxTop + 7);
    doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
    doc.text(supplier?.name || po.supplier_name || po.supplier_id || 'Supplier', left + 8, boxTop + 22, { width: 234 });
    if (supplier?.contact_person) doc.text(`Contact: ${supplier.contact_person}`, { width: 234 });
    if (supplier?.phone) doc.text(`Phone: ${supplier.phone}`, { width: 234 });
    if (supplier?.email) doc.text(`Email: ${supplier.email}`, { width: 234 });
    if (supplier?.gst_number) doc.text(`GSTIN: ${supplier.gst_number}`, { width: 234 });

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text('Order Details', 313, boxTop + 7);
    doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
    doc.text(`PO Number: ${po.po_number}`, 313, boxTop + 22, { width: 234 });
    doc.text(`Date: ${formatDateReadable(po.date)}`, { width: 234 });
    doc.text(`Status: ${po.status || 'Ordered'}`, { width: 234 });

    y = boxTop + 108;
    const cols = [
      { label: 'Sr. No.', x: 40, w: 45, align: 'center' },
      { label: 'Material / Item Description', x: 85, w: 225, align: 'left' },
      { label: 'Qty', x: 310, w: 60, align: 'right' },
      { label: 'Unit Price', x: 370, w: 90, align: 'right' },
      { label: 'Line Total', x: 460, w: 95, align: 'right' }
    ];

    doc.rect(40, y, 515, 22).fillAndStroke('#f1f5f9', '#94a3b8');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5);
    for (const c of cols) {
      doc.text(c.label, c.x + 4, y + 7, { width: c.w - 8, align: c.align });
    }
    y += 22;

    let totalValue = 0;
    items.forEach((it, idx) => {
      const qty = Number(it.quantity || 0);
      const unitPrice = Number(it.unitPrice || 0);
      const lineTotal = qty * unitPrice;
      totalValue += lineTotal;
      const rowH = 22;
      if (y + rowH > 720) {
        doc.addPage();
        y = 45;
      }
      doc.rect(40, y, 515, rowH).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
      doc.fillColor('#0f172a').font('Helvetica').fontSize(8.5);
      doc.text(String(idx + 1), cols[0].x + 4, y + 6, { width: cols[0].w - 8, align: 'center' });
      doc.font('Helvetica-Bold').text(String(it.itemName || 'Item'), cols[1].x + 4, y + 6, { width: cols[1].w - 8 });
      doc.font('Helvetica').text(String(qty), cols[2].x + 4, y + 6, { width: cols[2].w - 8, align: 'right' });
      doc.text(formatINRPlain(unitPrice), cols[3].x + 4, y + 6, { width: cols[3].w - 8, align: 'right' });
      doc.font('Helvetica-Bold').text(formatINRPlain(lineTotal), cols[4].x + 4, y + 6, { width: cols[4].w - 8, align: 'right' });
      y += rowH;
    });

    y += 8;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text(`Total PO Value: ${formatINRPlain(totalValue)}`, 40, y, { width: 515, align: 'right' });

    y += 30;
    doc.font('Helvetica-Bold').fontSize(9).text(`For ${COMPANY_PROFILE.name}`, 360, y, { width: 195, align: 'right' });
    doc.moveTo(410, y + 34).lineTo(555, y + 34).strokeColor('#334155').lineWidth(0.8).stroke();
    doc.font('Helvetica').fontSize(8.5).text('Authorized Signature', 360, y + 38, { width: 195, align: 'right' });
  });

  const filename = `${sanitizeFilename(po.po_number)}.pdf`;
  return {
    buffer,
    filename,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex')
  };
}

/**
 * Retrieve and verify the authoritative PO PDF from PostgreSQL records.
 * Guarantees that the generated PDF strictly belongs to `poId`.
 */
async function generatePoPdfFromDb(db, poId, requestedType = 'auto') {
  const cleanId = String(poId || '').trim();
  if (!cleanId) {
    throw Object.assign(new Error('poId is required to retrieve PO PDF.'), { statusCode: 400, code: 'MISSING_PO_ID' });
  }

  let procPo = null;
  let supplierPo = null;

  if (requestedType === 'auto' || requestedType === 'procurement') {
    const res = await db.query('SELECT * FROM procurement_purchase_orders WHERE id = $1 LIMIT 1', [cleanId]);
    procPo = res.rows[0] || null;
  }

  if (!procPo && (requestedType === 'auto' || requestedType === 'supplier')) {
    const res = await db.query('SELECT * FROM purchase_orders WHERE id = $1 LIMIT 1', [cleanId]);
    supplierPo = res.rows[0] || null;
  }

  if (procPo) {
    const itemRes = await db.query(
      'SELECT * FROM procurement_po_items WHERE purchase_order_id = $1 ORDER BY id',
      [procPo.id]
    );
    const items = itemRes.rows || [];
    if (items.length === 0) {
      throw Object.assign(
        new Error(`Purchase Order ${procPo.po_number} does not have an available PDF because it contains no line items.`),
        { statusCode: 422, code: 'PO_PDF_UNAVAILABLE' }
      );
    }
    const pdf = await buildProcurementPoPdf(procPo, items);
    if (!pdf.buffer?.length || pdf.buffer.slice(0, 4).toString('ascii') !== '%PDF') {
      throw Object.assign(new Error('Generated PO PDF failed structural verification.'), {
        statusCode: 500,
        code: 'PO_PDF_INVALID'
      });
    }
    return {
      poType: 'procurement',
      poId: procPo.id,
      poNumber: procPo.po_number,
      status: procPo.status,
      projectName: procPo.project_name || 'Direct Material Procurement',
      expectedDeliveryDate: procPo.expected_delivery_date || '',
      vendorId: procPo.vendor_id || '',
      vendorName: procPo.vendor_company || procPo.vendor_name || 'Vendor',
      vendorPhone: procPo.vendor_phone || '',
      itemCount: items.length,
      buffer: pdf.buffer,
      filename: pdf.filename,
      sha256: pdf.sha256
    };
  }

  if (supplierPo) {
    let items = Array.isArray(supplierPo.items) ? supplierPo.items : [];
    if (items.length === 0 && supplierPo.item_name) {
      items = [
        {
          materialId: supplierPo.material_id || '',
          itemName: supplierPo.item_name,
          quantity: Number(supplierPo.quantity || 1),
          unitPrice: Number(supplierPo.unit_price || 0)
        }
      ];
    }
    if (items.length === 0 || !items.some((it) => String(it.itemName || '').trim())) {
      throw Object.assign(
        new Error(`Purchase Order ${supplierPo.po_number} does not have an available PDF because line items are missing.`),
        { statusCode: 422, code: 'PO_PDF_UNAVAILABLE' }
      );
    }

    let supplier = null;
    if (supplierPo.supplier_id) {
      const supRes = await db.query('SELECT * FROM suppliers WHERE id = $1 LIMIT 1', [supplierPo.supplier_id]);
      supplier = supRes.rows[0] || null;
    }

    const pdf = await buildSupplierPoPdf(supplierPo, supplier, items);
    if (!pdf.buffer?.length || pdf.buffer.slice(0, 4).toString('ascii') !== '%PDF') {
      throw Object.assign(new Error('Generated Supplier PO PDF failed structural verification.'), {
        statusCode: 500,
        code: 'PO_PDF_INVALID'
      });
    }

    return {
      poType: 'supplier',
      poId: supplierPo.id,
      poNumber: supplierPo.po_number,
      status: supplierPo.status,
      projectName: 'Supplier Procurement',
      expectedDeliveryDate: '',
      vendorId: supplierPo.supplier_id || '',
      vendorName: supplier?.name || supplierPo.supplier_name || supplierPo.supplier_id || 'Supplier',
      vendorPhone: supplier?.phone || '',
      itemCount: items.length,
      buffer: pdf.buffer,
      filename: pdf.filename,
      sha256: pdf.sha256
    };
  }

  throw Object.assign(new Error(`Purchase Order (${cleanId}) was not found.`), {
    statusCode: 404,
    code: 'PO_NOT_FOUND'
  });
}

module.exports = {
  COMPANY_PROFILE,
  sanitizeFilename,
  buildProcurementPoPdf,
  buildSupplierPoPdf,
  generatePoPdfFromDb
};
