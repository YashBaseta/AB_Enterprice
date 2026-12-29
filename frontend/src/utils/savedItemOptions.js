import { formatINR, mapBoqItemsToInvoiceItems, PROCUREMENT_MATERIAL_CATEGORIES } from './formatters';

function createOptionCollector() {
  const seen = new Set();
  const list = [];

  const add = ({ dedupeKey, value, label, metaParts = [], data }) => {
    const cleanVal = String(value || '').trim();
    if (!cleanVal) return;
    const key = String(dedupeKey || cleanVal.toLowerCase());
    if (seen.has(key)) return;
    seen.add(key);
    list.push({
      key,
      value: cleanVal,
      label: String(label || cleanVal),
      meta: metaParts.filter(Boolean).join(' · '),
      data
    });
  };

  return { add, list };
}

function inferMaterialCategory(name = '', grade = '') {
  const text = `${name} ${grade}`.toLowerCase();
  if (/copper|y-branch|refnet|elbow/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[1];
  if (/ms|chw|valve|flange|gi/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[2];
  if (/duct|grille|diffuser|canvas/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[3];
  if (/insul|nitrile|cladd|rockwool|glasswool/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[4];
  if (/cable|wire|mcb|power|control/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[5];
  if (/drain|upvc|pvc/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[6];
  if (/fastener|anchor|support|rod|nut|bolt|bracket|tape/.test(text)) return PROCUREMENT_MATERIAL_CATEGORIES[7];
  return PROCUREMENT_MATERIAL_CATEGORIES[0];
}

/**
 * Collect unique BOQ line items previously entered across existing quotations.
 */
export function buildQuotationItemOptions(quotations = []) {
  const { add, list } = createOptionCollector();
  (quotations || []).forEach((qtn) => {
    const srcItems = Array.isArray(qtn?.items) ? qtn.items : [];
    srcItems.forEach((it) => {
      const desc = String(it.description || '').trim();
      if (!desc) return;
      const section = String(it.section ?? 'HIGH SIDE').trim();
      const size = String(it.size || '').trim();
      const unit = String(it.unit ?? 'NOS').trim() || 'NOS';
      const supplyRate = Number(it.supplyRate ?? it.rate ?? 0);
      const instaRate = Number(it.instaRate || 0);
      add({
        dedupeKey: `${desc.toLowerCase()}||${size.toLowerCase()}||${section.toLowerCase()}`,
        value: desc,
        label: desc,
        metaParts: [
          size || null,
          section || null,
          unit,
          `Supply ${formatINR(supplyRate)}`,
          instaRate > 0 ? `Insta ${formatINR(instaRate)}` : null
        ],
        data: { section, description: desc, size, unit, supplyRate, instaRate }
      });
    });
  });
  return list;
}

/**
 * Collect unique line items previously entered in Proforma / Tax Invoices and Quotations.
 */
export function buildBillingItemOptions({ invoices = [], quotations = [] } = {}) {
  const { add, list } = createOptionCollector();

  (invoices || []).forEach((inv) => {
    const srcItems =
      Array.isArray(inv?.items) && inv.items.length > 0
        ? inv.items
        : inv?.description
        ? [{ description: inv.description, hsn: '9987', unit: 'nos', rate: inv.rate }]
        : [];
    srcItems.forEach((it) => {
      const desc = String(it.description || it.itemName || '').trim();
      if (!desc) return;
      const hsn = String(it.hsn || '9987').trim();
      const unit = String(it.unit || 'nos').trim() || 'nos';
      const rate = Number(it.rate || 0);
      add({
        dedupeKey: `${desc.toLowerCase()}||${hsn.toLowerCase()}||${rate}`,
        value: desc,
        label: desc,
        metaParts: [hsn ? `HSN ${hsn}` : null, unit, formatINR(rate), 'Prev Invoice'],
        data: { description: desc, hsn, unit, rate }
      });
    });
  });

  (quotations || []).forEach((qtn) => {
    if (!Array.isArray(qtn?.items) || qtn.items.length === 0) return;
    const mapped = mapBoqItemsToInvoiceItems(qtn.items, {
      discountPercent: qtn.discountPercent || 0
    });
    mapped.forEach((it) => {
      const desc = String(it.description || '').trim();
      if (!desc) return;
      const hsn = String(it.hsn || '9987').trim();
      const unit = String(it.unit || 'nos').trim() || 'nos';
      const rate = Number(it.rate || 0);
      add({
        dedupeKey: `${desc.toLowerCase()}||${hsn.toLowerCase()}||${rate}`,
        value: desc,
        label: desc,
        metaParts: [`HSN ${hsn}`, unit, formatINR(rate), 'Quotation BOQ'],
        data: { description: desc, hsn, unit, rate }
      });
    });
  });

  return list;
}

/**
 * Collect unique items previously entered in Delivery Challans and HVAC Materials Master.
 */
export function buildDispatchItemOptions({ dispatches = [], materials = [] } = {}) {
  const { add, list } = createOptionCollector();

  (dispatches || []).forEach((dc) => {
    const srcItems = Array.isArray(dc?.items) ? dc.items : [];
    srcItems.forEach((it) => {
      const itemName = String(it.itemName || it.description || '').trim();
      if (!itemName) return;
      const size = String(it.size || '').trim();
      const unit = String(it.unit || 'NOS').trim() || 'NOS';
      const rate = Number(it.rate || 0);
      const materialId = it.materialId || '';
      add({
        dedupeKey: `${itemName.toLowerCase()}||${size.toLowerCase()}`,
        value: itemName,
        label: itemName,
        metaParts: [size || null, unit, rate > 0 ? formatINR(rate) : null, 'Prev Challan'],
        data: { materialId, itemName, size, unit, rate }
      });
    });
  });

  (materials || []).forEach((m) => {
    const itemName = String(m.name || '').trim();
    if (!itemName) return;
    const size = String(m.size || '').trim();
    const unit = String(m.uom || 'NOS').trim() || 'NOS';
    const rate = Number(m.purchasePrice || 0);
    add({
      dedupeKey: `${itemName.toLowerCase()}||${size.toLowerCase()}`,
      value: itemName,
      label: itemName,
      metaParts: [size || null, unit, rate > 0 ? formatINR(rate) : null, 'Material Master'],
      data: { materialId: m.id, itemName, size, unit, rate }
    });
  });

  return list;
}

/**
 * Collect unique machine / service items from previous Service Invoices and AMC Contracts.
 */
export function buildServiceInvoiceItemOptions({ serviceInvoices = [], amcContracts = [] } = {}) {
  const { add, list } = createOptionCollector();

  (serviceInvoices || []).forEach((inv) => {
    const srcItems = Array.isArray(inv?.items) ? inv.items : [];
    srcItems.forEach((it) => {
      const mcDetail = String(it.mcDetail || it.description || '').trim();
      if (!mcDetail) return;
      const serialMake = String(it.serialMake || it.serialNo || '').trim();
      const rate = Number(it.rate || 0);
      add({
        dedupeKey: `${mcDetail.toLowerCase()}||${serialMake.toLowerCase()}||${rate}`,
        value: mcDetail,
        label: mcDetail,
        metaParts: [serialMake || null, formatINR(rate), 'Prev Service Invoice'],
        data: { mcDetail, serialMake, rate }
      });
    });
  });

  (amcContracts || []).forEach((c) => {
    const mcDetail = [c.equipmentType, c.capacitySummary].filter(Boolean).join(' — ').trim();
    if (!mcDetail) return;
    const serialMake = String(c.contractType || '').trim();
    const rate = Number(c.annualValue || 0);
    add({
      dedupeKey: `${mcDetail.toLowerCase()}||${serialMake.toLowerCase()}||${rate}`,
      value: mcDetail,
      label: mcDetail,
      metaParts: [serialMake || null, formatINR(rate), 'AMC Contract'],
      data: { mcDetail, serialMake, rate }
    });
  });

  return list;
}

/**
 * Collect unique items from previous Supplier Purchase Orders and HVAC Materials Master.
 */
export function buildSupplierPoItemOptions({ purchaseOrders = [], materials = [] } = {}) {
  const { add, list } = createOptionCollector();

  (purchaseOrders || []).forEach((po) => {
    const srcItems =
      Array.isArray(po?.items) && po.items.length > 0
        ? po.items
        : po?.itemName
        ? [{ materialId: po.materialId || '', itemName: po.itemName, unitPrice: po.unitPrice }]
        : [];
    srcItems.forEach((it) => {
      const itemName = String(it.itemName || '').trim();
      if (!itemName) return;
      const unitPrice = Number(it.unitPrice || 0);
      add({
        dedupeKey: `${itemName.toLowerCase()}||${unitPrice}`,
        value: itemName,
        label: itemName,
        metaParts: [formatINR(unitPrice), 'Prev PO'],
        data: { materialId: it.materialId || '', itemName, unitPrice }
      });
    });
  });

  (materials || []).forEach((m) => {
    const itemName = m.size ? `${m.name} (${m.size})` : String(m.name || '').trim();
    if (!itemName) return;
    const unitPrice = Number(m.purchasePrice || 0);
    add({
      dedupeKey: `${itemName.toLowerCase()}||${unitPrice}`,
      value: itemName,
      label: itemName,
      metaParts: [m.uom || 'NOS', formatINR(unitPrice), 'Material Master'],
      data: { materialId: m.id, itemName, unitPrice }
    });
  });

  return list;
}

/**
 * Collect unique items from previous Supplier Invoices, Purchase Orders, and Materials Master.
 */
export function buildSupplierInvoiceItemOptions({ supplierInvoices = [], purchaseOrders = [], materials = [] } = {}) {
  const { add, list } = createOptionCollector();

  (supplierInvoices || []).forEach((inv) => {
    const srcItems = Array.isArray(inv?.items) ? inv.items : [];
    srcItems.forEach((it) => {
      const description = String(it.description || it.itemName || '').trim();
      if (!description) return;
      const hsn = String(it.hsn || '8415').trim();
      const unit = String(it.unit || 'NOS').trim() || 'NOS';
      const rate = Number(it.rate || 0);
      add({
        dedupeKey: `${description.toLowerCase()}||${hsn.toLowerCase()}||${rate}`,
        value: description,
        label: description,
        metaParts: [hsn ? `HSN ${hsn}` : null, unit, formatINR(rate), 'Prev Supplier Bill'],
        data: { materialId: it.materialId || '', description, hsn, unit, rate }
      });
    });
  });

  (purchaseOrders || []).forEach((po) => {
    const srcItems =
      Array.isArray(po?.items) && po.items.length > 0
        ? po.items
        : po?.itemName
        ? [{ materialId: po.materialId || '', itemName: po.itemName, unitPrice: po.unitPrice }]
        : [];
    srcItems.forEach((it) => {
      const description = String(it.itemName || '').trim();
      if (!description) return;
      const mat = (materials || []).find((m) => m.id === it.materialId);
      const hsn = '8415';
      const unit = mat?.uom || 'NOS';
      const rate = Number(it.unitPrice || 0);
      add({
        dedupeKey: `${description.toLowerCase()}||${hsn.toLowerCase()}||${rate}`,
        value: description,
        label: description,
        metaParts: [`HSN ${hsn}`, unit, formatINR(rate), 'Prev PO'],
        data: { materialId: it.materialId || '', description, hsn, unit, rate }
      });
    });
  });

  (materials || []).forEach((m) => {
    const description = m.size ? `${m.name} (${m.size})` : String(m.name || '').trim();
    if (!description) return;
    const hsn = '8415';
    const unit = m.uom || 'NOS';
    const rate = Number(m.purchasePrice || 0);
    add({
      dedupeKey: `${description.toLowerCase()}||${hsn.toLowerCase()}||${rate}`,
      value: description,
      label: description,
      metaParts: [`HSN ${hsn}`, unit, formatINR(rate), 'Material Master'],
      data: { materialId: m.id, description, hsn, unit, rate }
    });
  });

  return list;
}

/**
 * Strictly non-priced material options for Technician Material Requests.
 * Combines previously submitted Material Requests with the HVAC Materials Master.
 */
export function buildMaterialRequestItemOptions({ materialRequests = [], materials = [] } = {}) {
  const { add, list } = createOptionCollector();

  (materialRequests || []).forEach((mr) => {
    const srcItems = Array.isArray(mr?.items) ? mr.items : [];
    srcItems.forEach((it) => {
      const materialName = String(it.materialName || '').trim();
      if (!materialName) return;
      const materialCategory = String(it.materialCategory || '').trim();
      const specifications = String(it.specifications || '').trim();
      const description = String(it.description || '').trim();
      const unit = String(it.unit || 'Nos').trim() || 'Nos';
      add({
        dedupeKey: `${materialName.toLowerCase()}||${specifications.toLowerCase()}`,
        value: materialName,
        label: materialName,
        metaParts: [specifications || null, materialCategory || null, unit, 'Prev Request'],
        data: { materialName, materialCategory, specifications, description, unit }
      });
    });
  });

  (materials || []).forEach((m) => {
    const materialName = String(m.name || '').trim();
    if (!materialName) return;
    const specifications = String(m.size || '').trim();
    const description = String(m.grade || '').trim();
    const materialCategory = inferMaterialCategory(materialName, description);
    const unit = String(m.uom || 'Nos').trim() || 'Nos';
    add({
      dedupeKey: `${materialName.toLowerCase()}||${specifications.toLowerCase()}`,
      value: materialName,
      label: materialName,
      metaParts: [specifications || null, materialCategory, unit, 'Material Master'],
      data: { materialName, materialCategory, specifications, description, unit }
    });
  });

  return list;
}

/**
 * Strictly non-priced material options for Non-Priced Purchase Orders.
 * Combines previously ordered PO items, previous Material Requests, and Materials Master.
 */
export function buildProcurementPoCustomItemOptions({ procurementOrders = [], materialRequests = [], materials = [] } = {}) {
  const { add, list } = createOptionCollector();

  (procurementOrders || []).forEach((po) => {
    (Array.isArray(po?.items) ? po.items : []).forEach((it) => {
      const materialName = String(it.materialName || '').trim();
      if (!materialName) return;
      const specifications = String(it.specifications || '').trim();
      const unit = String(it.unit || 'Nos').trim() || 'Nos';
      const materialCategory = String(it.materialCategory || '').trim();
      add({
        dedupeKey: `${materialName.toLowerCase()}||${specifications.toLowerCase()}`,
        value: materialName,
        label: materialName,
        metaParts: [specifications || null, unit, 'Prev PO'],
        data: { materialName, materialCategory, specifications, unit }
      });
    });
  });

  (materialRequests || []).forEach((mr) => {
    (Array.isArray(mr?.items) ? mr.items : []).forEach((it) => {
      const materialName = String(it.materialName || '').trim();
      if (!materialName) return;
      const specifications = String(it.specifications || '').trim();
      const unit = String(it.unit || 'Nos').trim() || 'Nos';
      const materialCategory = String(it.materialCategory || '').trim();
      add({
        dedupeKey: `${materialName.toLowerCase()}||${specifications.toLowerCase()}`,
        value: materialName,
        label: materialName,
        metaParts: [specifications || null, unit, 'Prev Request'],
        data: { materialName, materialCategory, specifications, unit }
      });
    });
  });

  (materials || []).forEach((m) => {
    const materialName = String(m.name || '').trim();
    if (!materialName) return;
    const specifications = String(m.size || '').trim();
    const unit = String(m.uom || 'Nos').trim() || 'Nos';
    const materialCategory = inferMaterialCategory(materialName, m.grade || '');
    add({
      dedupeKey: `${materialName.toLowerCase()}||${specifications.toLowerCase()}`,
      value: materialName,
      label: materialName,
      metaParts: [specifications || null, unit, 'Material Master'],
      data: { materialName, materialCategory, specifications, unit }
    });
  });

  return list;
}

/**
 * Collect unique consignment items from previous E-Way Bills, Invoices, Delivery Challans, and Quotations.
 */
export function buildEwayBillItemOptions({ ewayBills = [], invoices = [], dispatches = [], quotations = [] } = {}) {
  const { add, list } = createOptionCollector();

  (ewayBills || []).forEach((ewb) => {
    (Array.isArray(ewb?.items) ? ewb.items : []).forEach((it) => {
      const description = String(it.description || '').trim();
      if (!description) return;
      const hsn = String(it.hsn || '8415').trim() || '8415';
      const unit = String(it.unit || 'NOS').trim() || 'NOS';
      const rate = Number(it.rate || 0);
      add({
        dedupeKey: `${description.toLowerCase()}||${hsn.toLowerCase()}||${rate}`,
        value: description,
        label: description,
        metaParts: [`HSN ${hsn}`, unit, formatINR(rate), 'Prev E-Way Bill'],
        data: { description, hsn, unit, rate }
      });
    });
  });

  buildBillingItemOptions({ invoices, quotations }).forEach((opt) => {
    add({
      dedupeKey: opt.key,
      value: opt.value,
      label: opt.label,
      metaParts: opt.meta ? [opt.meta] : [],
      data: opt.data
    });
  });

  (dispatches || []).forEach((dc) => {
    (Array.isArray(dc?.items) ? dc.items : []).forEach((it) => {
      const description = String(it.itemName || it.description || '').trim();
      if (!description) return;
      const hsn = '8415';
      const unit = String(it.unit || 'NOS').trim() || 'NOS';
      const rate = Number(it.rate || 0);
      add({
        dedupeKey: `${description.toLowerCase()}||${hsn}||${rate}`,
        value: description,
        label: description,
        metaParts: [`HSN ${hsn}`, unit, formatINR(rate), 'Delivery Challan'],
        data: { description, hsn, unit, rate }
      });
    });
  });

  return list;
}
