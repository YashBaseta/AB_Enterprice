import { COMPANY_INFO, formatDate, formatINR, formatINRDecimal } from './formatters';

/** Normalize phone to international digits with default 91 country code when 10 digits. */
export function normalizeWhatsappNumber(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw || /[a-zA-Z]/.test(raw)) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0')) return digits;
  return '';
}

function truncateForMailto(text, maxChars = 1450) {
  const str = String(text ?? '');
  if (str.length <= maxChars) return str;
  return `${str.slice(0, maxChars - 35)}\n...\n(See full details in attached PDF)`;
}

function sanitizeFilename(name) {
  return String(name || 'document')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Temporarily set browser document.title so Save-as-PDF pre-fills the document number/name. */
export function printWithDocumentTitle(docTitle) {
  const prevTitle = document.title;
  const clean = String(docTitle || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-');
  if (clean) {
    document.title = clean;
  }
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.title = prevTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  try {
    window.print();
  } finally {
    setTimeout(restore, 1000);
  }
}

/** Capture the active printable modal document as an A4 PDF and trigger browser download. */
export async function downloadActivePrintPdf(fileNameBase) {
  const el = document.querySelector('.modal-backdrop-printable .print-doc');
  if (!el) return null;

  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas')
  ]);

  const canvas = await html2canvas(el, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
  heightLeft -= usableHeight;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + margin;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
    heightLeft -= usableHeight;
  }

  const filename = `${sanitizeFilename(fileNameBase)}.pdf`;
  pdf.save(filename);
  return filename;
}

/** Capture active printable modal document into a base64-encoded PDF for WhatsApp Cloud API media upload. */
export async function captureActivePrintPdfBase64(fileNameBase) {
  const el = document.querySelector('.modal-backdrop-printable .print-doc');
  if (!el) {
    throw new Error('Document preview must be open to generate the PDF attachment.');
  }
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas')
  ]);

  const canvas = await html2canvas(el, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
  heightLeft -= usableHeight;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + margin;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
    heightLeft -= usableHeight;
  }

  const filename = `${sanitizeFilename(fileNameBase)}.pdf`;
  const dataUri = pdf.output('datauristring');
  const pdfBase64 = String(dataUri).split(',')[1] || '';
  return { filename, pdfBase64 };
}

export async function openEmailShare({ to = '', subject = '', body = '', fileName = '', onNotify }) {
  let savedName = null;
  try {
    savedName = await downloadActivePrintPdf(fileName);
  } catch (err) {
    console.error('PDF generation failed:', err);
  }

  const safeTo = String(to || '').trim();
  const mailtoUrl = `mailto:${encodeURIComponent(safeTo)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(truncateForMailto(body))}`;
  const link = document.createElement('a');
  link.href = mailtoUrl;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  onNotify?.(
    savedName
      ? `Downloaded ${savedName} and opened email — please attach the downloaded PDF in your mail window.`
      : 'Opened email client. Use "Print / Save PDF" to attach a PDF copy.',
    'info'
  );
}

function formatPartyLines(label, party = {}) {
  const lines = [`${label}: ${party.name || 'N/A'}`];
  if (party.contact) lines.push(`Contact: ${party.contact}`);
  if (party.phone) lines.push(`Phone: ${party.phone}`);
  if (party.email) lines.push(`Email: ${party.email}`);
  if (party.gstin) lines.push(`GSTIN: ${party.gstin}`);
  if (party.address) lines.push(`Address: ${party.address}`);
  return lines;
}

export function buildProcurementPoShare({ po }) {
  const items = Array.isArray(po.items) ? po.items : [];
  const itemLines = items.slice(0, 10).map((it, idx) => {
    const specs = it.specifications ? ` (${it.specifications})` : '';
    return `${idx + 1}. ${it.materialName || it.description}${specs} — ${it.orderedQty} ${it.unit || 'Nos'}`;
  });
  if (items.length > 10) {
    itemLines.push(`...and ${items.length - 10} more item(s)`);
  }

  const lines = [
    `PURCHASE ORDER: ${po.poNumber}`,
    `PO Date: ${formatDate(po.poDate)}`,
    `Material Request: ${po.requestNumber || '-'}`,
    `Project: ${po.projectName || '-'}${po.projectLocation ? ` (${po.projectLocation})` : ''}`,
    `Expected Delivery Date: ${po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : 'As Scheduled'}`,
    '',
    `Vendor: ${po.vendorCompany || po.vendorName || '-'}`,
    po.vendorContact ? `Contact Person: ${po.vendorContact}` : '',
    po.vendorPhone ? `Phone: ${po.vendorPhone}` : '',
    po.vendorEmail ? `Email: ${po.vendorEmail}` : '',
    '',
    'Approved Material Order Summary (Non-Priced):',
    ...itemLines,
    '',
    po.deliveryAddress ? `Delivery Address: ${po.deliveryAddress}` : '',
    po.paymentTerms ? `Payment Terms: ${po.paymentTerms}` : '',
    po.deliveryInstructions ? `Delivery Instructions: ${po.deliveryInstructions}` : '',
    '',
    `Please find attached Purchase Order ${po.poNumber}.pdf.`,
    '',
    `Regards,\n${COMPANY_INFO.name}\n${COMPANY_INFO.address}\nPhone: ${COMPANY_INFO.phones} | Email: ${COMPANY_INFO.email}`
  ].filter(Boolean);

  return {
    fileName: po.poNumber || 'Purchase-Order',
    email: po.vendorEmail || '',
    phone: po.vendorPhone || '',
    subject: `Purchase Order ${po.poNumber} – ${COMPANY_INFO.name}`,
    text: lines.join('\n')
  };
}

export function buildQuotationShare({ qtn, customer, totals, groupedSections }) {
  const allLines = groupedSections.flatMap((g) => g.lines);
  const itemLines = allLines.slice(0, 8).map((l, idx) => {
    const amt = Number(l.qty || 0) * (Number(l.supplyRate || 0) + Number(l.instaRate || 0));
    return `${idx + 1}. ${l.description} (${l.qty} ${l.unit || 'NOS'}) - ${formatINRDecimal(amt)}`;
  });
  if (allLines.length > 8) {
    itemLines.push(`...and ${allLines.length - 8} more item(s)`);
  }

  const party = {
    name: customer?.companyName || 'Customer',
    contact: customer?.contactPerson || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    email: customer?.email || '',
    gstin: customer?.gstNumber || '',
    address: qtn.siteName || customer?.address || ''
  };

  const lines = [
    `QUOTATION: ${qtn.quotationNumber}`,
    `Date: ${formatDate(qtn.date)} | Valid Until: ${formatDate(qtn.validUntil)}`,
    `Project: ${qtn.partName}`,
    '',
    ...formatPartyLines('Customer', party),
    '',
    'Items:',
    ...itemLines,
    '',
    `Taxable Value: ${formatINRDecimal(totals.taxable)}`,
    totals.isIntraState
      ? `CGST (${totals.cgstRate}%) + SGST (${totals.sgstRate}%): ${formatINRDecimal(totals.totalTax)}`
      : `IGST (${totals.igstRate}%): ${formatINRDecimal(totals.igst)}`,
    `Grand Total: ${formatINRDecimal(totals.grandTotal)}`,
    '',
    `Please find the attached PDF (${qtn.quotationNumber}.pdf).`,
    '',
    `Regards,\n${COMPANY_INFO.name}\nM: ${COMPANY_INFO.phones}`
  ];

  return {
    fileName: qtn.quotationNumber || 'Quotation',
    email: customer?.email || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    subject: `Quotation ${qtn.quotationNumber} — ${qtn.partName} (${COMPANY_INFO.name})`,
    text: lines.join('\n')
  };
}

export function buildChallanShare({ dc, customer, job }) {
  const dcItems =
    Array.isArray(dc.items) && dc.items.length > 0
      ? dc.items
      : [
          {
            itemName: job?.partName || dc.jobReference || 'HVAC Materials & Units',
            size: job?.materialGrade || '',
            qty: Number(dc.dispatchQty || 0),
            unit: 'Units',
            rate: Number(job?.ratePerPiece || 0)
          }
        ];
  const totalQty = dcItems.reduce((sum, it) => sum + Number(it.qty || 0), 0);
  const approxVal = dcItems.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0), 0);
  const itemLines = dcItems.slice(0, 8).map((it, idx) => {
    const spec = it.size ? ` (${it.size})` : '';
    return `${idx + 1}. ${it.itemName}${spec} — ${it.qty} ${it.unit || 'NOS'}`;
  });
  if (dcItems.length > 8) {
    itemLines.push(`...and ${dcItems.length - 8} more item(s)`);
  }
  const party = {
    name: customer?.companyName || dc.customerName || 'Customer',
    contact: customer?.contactPerson || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    email: customer?.email || '',
    gstin: customer?.gstNumber || '',
    address: customer?.address || job?.siteLocation || ''
  };

  const lines = [
    `DELIVERY CHALLAN: ${dc.challanNumber} (${dc.dispatchNumber})`,
    `Date: ${formatDate(dc.date)}`,
    '',
    ...formatPartyLines('Consignee', party),
    '',
    `Job / Ref #: ${dc.jobId || dc.jobReference || '-'}`,
    `Scope & Site: ${job?.partName || dc.jobReference || '-'} (${job?.siteLocation || customer?.state || '-'})`,
    '',
    'Dispatched Items:',
    ...itemLines,
    '',
    `Total Dispatch Qty: ${totalQty}`,
    `Approx Value: ${formatINR(approxVal)}`,
    `Transporter: ${dc.transporter || '-'}${dc.vehicleNumber ? ` (${dc.vehicleNumber})` : ''}`,
    `E-Way Bill: ${dc.ewayBillNumber || 'N/A'}`,
    `Notes: ${dc.notes || 'HVAC equipment & piping dispatched to site in good condition.'}`,
    '',
    `Please find the attached PDF (${dc.challanNumber}.pdf).`,
    '',
    `Regards,\n${COMPANY_INFO.name}\nM: ${COMPANY_INFO.phones}`
  ];

  return {
    fileName: dc.challanNumber || 'Delivery-Challan',
    email: customer?.email || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    subject: `Delivery Challan ${dc.challanNumber} — ${job?.partName || dc.jobId || dc.jobReference} (${COMPANY_INFO.name})`,
    text: lines.join('\n')
  };
}

export function buildInvoiceShare({ inv }) {
  const docLabel = inv.docType === 'Proforma' ? 'PROFORMA INVOICE' : 'TAX INVOICE';
  const itemsList =
    Array.isArray(inv.items) && inv.items.length > 0
      ? inv.items
      : [{ description: inv.description, hsn: '9987', qty: inv.quantity, unit: 'nos', rate: inv.rate }];
  const itemLines = itemsList.slice(0, 8).map((it, idx) => {
    const amt = Number(it.qty || 0) * Number(it.rate || 0);
    return `${idx + 1}. ${it.description} (${it.qty} ${it.unit || 'nos'}) - ${formatINRDecimal(amt)}`;
  });
  if (itemsList.length > 8) {
    itemLines.push(`...and ${itemsList.length - 8} more item(s)`);
  }

  const cust = inv.customer || {};
  const party = {
    name: cust.companyName || 'Customer',
    contact: cust.contactPerson || '',
    phone: cust.whatsapp || cust.mobile || '',
    email: cust.email || '',
    gstin: cust.gstNumber || '',
    address: cust.address || ''
  };

  const lines = [
    `${docLabel}: ${inv.invoiceNumber}`,
    `Date: ${formatDate(inv.date)}${inv.dueDate ? ` | Due: ${formatDate(inv.dueDate)}` : ''}`,
    inv.referenceNo ? `Ref No: ${inv.referenceNo}` : '',
    '',
    ...formatPartyLines('Buyer', party),
    '',
    'Items:',
    ...itemLines,
    '',
    `Taxable Value: ${formatINRDecimal(inv.taxable)}`,
    inv.isIntraState
      ? `CGST (${inv.cgstRate}%) + SGST (${inv.sgstRate}%): ${formatINRDecimal(inv.totalTax)}`
      : `IGST (${inv.igstRate}%): ${formatINRDecimal(inv.igst)}`,
    `Grand Total: ${formatINRDecimal(inv.grandTotal)}`,
    `Balance Due: ${formatINRDecimal(inv.balance)}`,
    '',
    `Please find the attached PDF (${inv.invoiceNumber}.pdf).`,
    '',
    `Regards,\n${COMPANY_INFO.name}\nM: ${COMPANY_INFO.phones}`
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  return {
    fileName: `${inv.docType === 'Proforma' ? 'Proforma' : 'Invoice'}-${inv.invoiceNumber || 'doc'}`,
    email: cust.email || '',
    phone: cust.whatsapp || cust.mobile || '',
    subject: `${docLabel} ${inv.invoiceNumber} — ${cust.companyName || ''} (${COMPANY_INFO.name})`,
    text: lines.join('\n')
  };
}

export function buildEwayBillShare({ ewb, customer, totals }) {
  const itemsList = Array.isArray(ewb.items) ? ewb.items : [];
  const itemLines = itemsList.slice(0, 8).map((it, idx) => {
    const amt = Number(it.qty || 0) * Number(it.rate || 0);
    return `${idx + 1}. ${it.description} (HSN ${it.hsn || '8415'}, ${it.qty} ${it.unit || 'NOS'}) - ${formatINRDecimal(amt)}`;
  });
  if (itemsList.length > 8) {
    itemLines.push(`...and ${itemsList.length - 8} more item(s)`);
  }

  const refLabel = ewb.portalEwbNo || ewb.ewbNumber;
  const party = {
    name: ewb.toName || customer?.companyName || 'Consignee',
    contact: customer?.contactPerson || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    email: customer?.email || '',
    gstin: ewb.toGstin || customer?.gstNumber || '',
    address: ewb.toAddress || customer?.address || ''
  };

  const hsns = Array.from(new Set(itemsList.map((it) => String(it.hsn || '').trim()).filter(Boolean)));
  const hsnText = ewb.hsnOverride || (hsns.length > 1 ? `${hsns[0]} - ( +${hsns.length - 1} )` : hsns[0] || '8415');
  const transporterText = [ewb.transporterId, ewb.transporterName].filter(Boolean).join(' & ') || '-';

  const lines = [
    `PART - A SLIP (E-WAY BILL): ${refLabel}${ewb.portalEwbNo && ewb.ewbNumber ? ` (Ref: ${ewb.ewbNumber})` : ''}`,
    `Entered Date: ${ewb.enteredAt || formatDate(ewb.date)}`,
    ewb.enteredBy ? `Entered By: ${ewb.enteredBy}` : '',
    `Portal: ${ewb.portal || '1'} | Distance: ${ewb.distanceKm || 0} Kms`,
    `Document No: ${ewb.docNumber || '-'} | Document Date: ${formatDate(ewb.docDate || ewb.date)}`,
    `Transaction Type: ${ewb.transactionType || 'Bill To - Ship To'}`,
    `Reason for Transportation: ${ewb.supplyType || 'Outward'} - ${ewb.subType || 'Supply'}`,
    '',
    ...formatPartyLines('Recipient / Consignee', party),
    `Place of Delivery: ${[ewb.toAddress, [ewb.toState, ewb.toPincode].filter(Boolean).join('-')].filter(Boolean).join(', ')}`,
    '',
    'Consignment Goods:',
    ...itemLines,
    '',
    `HSN Code: ${hsnText}`,
    `Value of Goods: ${formatINRDecimal(totals?.grandTotal || 0)} (Taxable: ${formatINRDecimal(totals?.taxable || 0)} + GST: ${formatINRDecimal(totals?.totalTax || 0)})`,
    `Transporter: ${transporterText}${ewb.vehicleNumber ? ` | Vehicle: ${ewb.vehicleNumber}` : ''}`,
    '',
    `Please find attached Part - A Slip (${refLabel}.pdf).`,
    '',
    `Regards,\n${COMPANY_INFO.name}\nM: ${COMPANY_INFO.phones}`
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  return {
    fileName: refLabel || 'E-Way-Bill',
    email: customer?.email || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    subject: `E-Way Bill ${refLabel} — ${ewb.toName || ''} (${COMPANY_INFO.name})`,
    text: lines.join('\n')
  };
}

export function buildPurchaseOrderShare({ po, supplier }) {
  const poItems =
    Array.isArray(po.items) && po.items.length > 0
      ? po.items
      : [{ itemName: po.itemName, quantity: po.quantity, unitPrice: po.unitPrice }];
  const totalQty = poItems.reduce((s, it) => s + Number(it.quantity || 0), 0);
  const totalVal = poItems.reduce(
    (s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0),
    0
  );

  const itemLines = poItems.slice(0, 8).map((it, idx) => {
    const lineVal = Number(it.quantity || 0) * Number(it.unitPrice || 0);
    return `${idx + 1}. ${it.itemName} — Qty: ${it.quantity} × ${formatINRDecimal(it.unitPrice)} = ${formatINRDecimal(lineVal)}`;
  });
  if (poItems.length > 8) {
    itemLines.push(`...and ${poItems.length - 8} more item(s)`);
  }

  const party = {
    name: supplier?.name || po.supplierName || po.supplierId || 'Supplier',
    contact: supplier?.contactPerson || '',
    phone: supplier?.phone || '',
    email: supplier?.email || '',
    gstin: supplier?.gstNumber || '',
    address: supplier?.address || ''
  };

  const lines = [
    `PURCHASE ORDER: ${po.poNumber}`,
    `Date: ${formatDate(po.date)} | Status: ${po.status}`,
    '',
    ...formatPartyLines('Supplier', party),
    '',
    'Order Items:',
    ...itemLines,
    '',
    `Total Qty: ${totalQty}`,
    `Total PO Value: ${formatINRDecimal(totalVal)}`,
    '',
    `Please find the attached PDF (${po.poNumber}.pdf).`,
    '',
    `Buyer: ${COMPANY_INFO.name}`,
    `GSTIN: ${COMPANY_INFO.gstin}`,
    `Address: ${COMPANY_INFO.address}`,
    `M: ${COMPANY_INFO.phones}`
  ];

  return {
    fileName: po.poNumber || 'Purchase-Order',
    email: supplier?.email || '',
    phone: supplier?.phone || '',
    subject: `Purchase Order ${po.poNumber} — ${COMPANY_INFO.name}`,
    text: lines.join('\n')
  };
}

export function buildSupplierInvoiceShare({ inv, supplier, totals }) {
  const itemsList = Array.isArray(inv.items) ? inv.items : [];
  const itemLines = itemsList.slice(0, 8).map((it, idx) => {
    const amt = Number(it.qty || 0) * Number(it.rate || 0);
    return `${idx + 1}. ${it.description} (${it.qty} ${it.unit || 'NOS'}) - ${formatINRDecimal(amt)}`;
  });
  if (itemsList.length > 8) {
    itemLines.push(`...and ${itemsList.length - 8} more item(s)`);
  }

  const party = {
    name: supplier?.name || inv.supplierName || inv.supplierId || 'Supplier',
    contact: supplier?.contactPerson || '',
    phone: supplier?.phone || '',
    email: supplier?.email || '',
    gstin: supplier?.gstNumber || '',
    address: supplier?.address || ''
  };

  const lines = [
    `SUPPLIER INVOICE: ${inv.invoiceNumber}${inv.supplierBillNo ? ` (Ref: ${inv.supplierBillNo})` : ''}`,
    `Date: ${formatDate(inv.date)}${inv.dueDate ? ` | Due: ${formatDate(inv.dueDate)}` : ''} | Status: ${inv.status}`,
    '',
    ...formatPartyLines('Supplier', party),
    '',
    'Items:',
    ...itemLines,
    '',
    `Taxable Value: ${formatINRDecimal(totals.taxable)}`,
    totals.isIntraState
      ? `CGST (${totals.cgstRate}%) + SGST (${totals.sgstRate}%): ${formatINRDecimal(totals.totalTax)}`
      : `IGST (${totals.igstRate}%): ${formatINRDecimal(totals.igst)}`,
    `Grand Total: ${formatINRDecimal(totals.grandTotal)}`,
    '',
    `Please find the attached PDF (${inv.invoiceNumber}.pdf).`,
    '',
    `Buyer: ${COMPANY_INFO.name}\nM: ${COMPANY_INFO.phones}`
  ];

  return {
    fileName: inv.invoiceNumber || 'Supplier-Invoice',
    email: supplier?.email || '',
    phone: supplier?.phone || '',
    subject: `Supplier Invoice ${inv.invoiceNumber} — ${party.name} (${COMPANY_INFO.name})`,
    text: lines.join('\n')
  };
}

export function buildServiceInvoiceShare({ inv, customer }) {
  const itemsList = Array.isArray(inv.items) ? inv.items : [];
  const totalAmount = itemsList.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
  const gstRate = Number(inv.gstRate || 0);
  const gstAmt = Math.round(((totalAmount * gstRate) / 100) * 100) / 100;
  const netAmt = Math.round(totalAmount + gstAmt);

  const itemLines = itemsList.slice(0, 8).map((it, idx) => {
    const amt = Number(it.qty || 0) * Number(it.rate || 0);
    return `${idx + 1}. ${it.mcDetail}${it.serialMake ? ` (${it.serialMake})` : ''} — Qty: ${it.qty} × ${formatINRDecimal(it.rate)} = ${formatINRDecimal(amt)}`;
  });
  if (itemsList.length > 8) {
    itemLines.push(`...and ${itemsList.length - 8} more unit(s)`);
  }

  const clientName = customer?.companyName || inv.customerName || 'Valued Client';
  const party = {
    name: clientName,
    contact: inv.kindAttn || customer?.contactPerson || '',
    phone: customer?.whatsapp || customer?.mobile || '',
    email: customer?.email || '',
    gstin: inv.gstin || customer?.gstNumber || '',
    address: inv.address || customer?.address || ''
  };

  const lines = [
    `SERVICE INVOICE / CONTRACT PROPOSAL: ${inv.invoiceNumber}`,
    `Date: ${formatDate(inv.date)}${inv.location ? ` | Location: ${inv.location}` : ''}`,
    inv.periodFrom && inv.periodTo ? `Contract Period: ${formatDate(inv.periodFrom)} to ${formatDate(inv.periodTo)}` : '',
    '',
    ...formatPartyLines('To', party),
    '',
    inv.subject ? `Subject: ${inv.subject}` : '',
    '',
    'Annexure (M/C Details):',
    ...itemLines,
    '',
    `Total Amount: ${formatINRDecimal(totalAmount)}`,
    gstRate > 0 ? `GST (${gstRate}%): ${formatINRDecimal(gstAmt)}` : '',
    `Net Amount: ${formatINRDecimal(netAmt)}`,
    '',
    `Please find the attached PDF (${inv.invoiceNumber}.pdf).`,
    '',
    `${inv.signatoryName || 'Akshay Barot'}\nM: ${inv.signatoryMobile || '7383172631'}\n${COMPANY_INFO.name}`
  ].filter(Boolean);

  return {
    fileName: inv.invoiceNumber || 'Service-Invoice',
    email: party.email,
    phone: party.phone,
    subject: `${inv.invoiceNumber} — ${inv.subject || 'Comprehensive Inspection Service Contract'} (${clientName})`,
    text: lines.join('\n')
  };
}
