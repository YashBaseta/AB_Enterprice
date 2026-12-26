import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from './Icons';
import { Modal } from './Modal';
import { detectBoqMapping, exportQuotedExcel, parseExcelFile } from '../utils/excelBoq';
import { COMPANY_INFO, computeGstSplit, formatINRDecimal, HVAC_BUSINESS_LINES, sanitizePhoneInput } from '../utils/formatters';

function toNum(v) {
  const n = parseFloat(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

function buildRowsFromSheet(sheet, mapping) {
  const rows = [];
  let currentSection = 'HVAC BOQ';
  for (let i = mapping.headerRowIdx + 1; i < sheet.grid.length; i++) {
    const gRow = sheet.grid[i];
    const vals = gRow.values;
    const desc = mapping.descCol >= 0 ? String(vals[mapping.descCol] || '').trim() : vals.join(' ').trim();
    const size = mapping.sizeCol >= 0 ? String(vals[mapping.sizeCol] || '').trim() : '';
    const qtyRaw = mapping.qtyCol >= 0 ? vals[mapping.qtyCol] : '';
    const unit = mapping.unitCol >= 0 ? String(vals[mapping.unitCol] || '').trim() : 'NOS';
    const supplyRaw = mapping.supplyRateCol >= 0 ? vals[mapping.supplyRateCol] : '';
    const instaRaw = mapping.instaRateCol >= 0 ? vals[mapping.instaRateCol] : '';

    const joined = vals.join(' ').toLowerCase();
    const qtyNum = toNum(qtyRaw);
    const isTotalSummary = /\b(sub\s*total|grand\s*total|gst\s*\d*|total\b)\b/.test(joined) && !desc;
    const isSectionHeading =
      desc &&
      qtyNum === 0 &&
      String(qtyRaw || '').trim() === '' &&
      toNum(supplyRaw) === 0 &&
      !/total/.test(joined);

    if (isSectionHeading && desc.length < 70) {
      currentSection = desc.toUpperCase();
    }

    const isHeaderOrSection = isSectionHeading || isTotalSummary || !desc;
    rows.push({
      rowNumber: gRow.rowNumber,
      rawValues: vals,
      section: currentSection,
      description: desc || vals.filter(Boolean).join(' · '),
      size,
      qty: qtyNum > 0 ? qtyNum : 1,
      unit: unit || 'NOS',
      supplyRate: toNum(supplyRaw),
      instaRate: toNum(instaRaw),
      included: !isHeaderOrSection,
      isHeaderOrSection
    });
  }
  return rows;
}

export function ExcelQuoteModal({ onClose, onSaved }) {
  const { customers, addCustomer, addQuotation, addToast } = useErp();

  const [parsedWorkbook, setParsedWorkbook] = useState(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState(null);
  const [boqRows, setBoqRows] = useState([]);
  const [parseError, setParseError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [customerId, setCustomerId] = useState(customers[0]?.id || '');
  const [showQuickCust, setShowQuickCust] = useState(customers.length === 0);
  const [quickCust, setQuickCust] = useState({
    companyName: '',
    contactPerson: '',
    mobile: '',
    gstNumber: '',
    state: 'Gujarat'
  });

  const [meta, setMeta] = useState({
    partName: '',
    siteName: '',
    businessLine: HVAC_BUSINESS_LINES[1],
    gstRate: 18,
    validUntil: '2026-12-23'
  });

  const activeSheet = parsedWorkbook?.sheets?.[sheetIndex] || null;
  const headerOptions = activeSheet?.grid?.[mapping?.headerRowIdx]?.values || [];

  const handleFileChange = async (file) => {
    if (!file) return;
    setParseError('');
    setIsLoading(true);
    try {
      const wb = await parseExcelFile(file);
      const firstSheet = wb.sheets[0];
      const detected = detectBoqMapping(firstSheet.grid);
      const rows = buildRowsFromSheet(firstSheet, detected);

      setParsedWorkbook(wb);
      setSheetIndex(0);
      setMapping(detected);
      setBoqRows(rows);
      setMeta((prev) => ({
        ...prev,
        partName: prev.partName || file.name.replace(/\.(xlsx|xls|csv)$/i, '').replace(/[_-]+/g, ' ')
      }));
      addToast(`Extracted ${rows.filter((r) => !r.isHeaderOrSection).length} BOQ rows from ${file.name}`, 'success');
    } catch (err) {
      setParseError(err?.message || 'Could not read this Excel file.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSheetChange = (nextIdx) => {
    if (!parsedWorkbook) return;
    const sh = parsedWorkbook.sheets[nextIdx];
    const detected = detectBoqMapping(sh.grid);
    setSheetIndex(nextIdx);
    setMapping(detected);
    setBoqRows(buildRowsFromSheet(sh, detected));
  };

  const handleMappingChange = (key, val) => {
    if (!activeSheet || !mapping) return;
    const nextMap = { ...mapping, [key]: Number(val) };
    setMapping(nextMap);
    setBoqRows(buildRowsFromSheet(activeSheet, nextMap));
  };

  const updateRow = (idx, key, val) => {
    setBoqRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r))
    );
  };

  const selectedCustomer = customers.find((c) => c.id === customerId);

  const totals = useMemo(() => {
    const activeRows = boqRows.filter((r) => r.included && !r.isHeaderOrSection);
    const supplyTotal = activeRows.reduce((s, r) => s + Number(r.qty || 0) * Number(r.supplyRate || 0), 0);
    const instaTotal = activeRows.reduce((s, r) => s + Number(r.qty || 0) * Number(r.instaRate || 0), 0);
    const taxable = supplyTotal + instaTotal;
    const custState = selectedCustomer?.state || quickCust.state || 'Gujarat';
    const gst = computeGstSplit(taxable, custState, meta.gstRate);
    return { count: activeRows.length, supplyTotal, instaTotal, taxable, ...gst };
  }, [boqRows, selectedCustomer, quickCust.state, meta.gstRate]);

  const ensureCustomerId = async () => {
    if (!showQuickCust) return customerId || customers[0]?.id || '';
    if (quickCust.companyName.trim()) {
      const created = await addCustomer({
        ...quickCust,
        whatsapp: quickCust.mobile,
        email: '',
        address: meta.siteName || '',
        notes: 'Created during Excel BOQ Quotation import'
      });
      if (!created?.id) return '';
      setCustomerId(created.id);
      setShowQuickCust(false);
      return created.id;
    }
    return customerId || '';
  };

  const handleExportExcel = () => {
    if (!parsedWorkbook || !mapping) return;
    const outName = exportQuotedExcel({
      parsedWorkbook,
      sheetIndex,
      mapping,
      boqRows
    });
    addToast(`Downloaded filled Excel: ${outName}`, 'success');
  };

  const saveExcelQuotation = async (targetStatus) => {
    if (saving) return;
    const activeRows = boqRows.filter((r) => r.included && !r.isHeaderOrSection);
    if (activeRows.length === 0) {
      addToast('Please select at least one BOQ row to save as Quotation.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const custId = await ensureCustomerId();
      if (!custId && targetStatus !== 'Draft') {
        addToast('Please select or enter a Customer Name first.', 'warning');
        return;
      }

      const items = activeRows.map((r) => ({
        section: r.section || 'HVAC BOQ',
        description: r.description,
        size: r.size || '-',
        qty: Number(r.qty || 1),
        unit: r.unit || 'NOS',
        supplyRate: Number(r.supplyRate || 0),
        instaRate: Number(r.instaRate || 0)
      }));

      const totalQty = items.reduce((s, it) => s + it.qty, 0);
      const qtn = await addQuotation({
        customerId: custId || '',
        siteName: meta.siteName,
        businessLine: meta.businessLine,
        partName: meta.partName || `Customer BOQ (${parsedWorkbook?.fileName || 'Excel'})`,
        drawingNumber: parsedWorkbook?.fileName || 'Excel BOQ',
        materialGrade: 'As per Customer Excel BOQ',
        quantity: totalQty || 1,
        rate: totals.taxable,
        discountPercent: 0,
        gstRate: Number(meta.gstRate),
        validUntil: meta.validUntil,
        terms: COMPANY_INFO.defaultTerms,
        status: targetStatus,
        items
      });
      if (!qtn) return;

      onSaved?.(qtn);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveQuotation = (e) => {
    e.preventDefault();
    saveExcelQuotation('Sent');
  };

  return (
    <Modal
      large
      title="Upload Customer Excel BOQ — Fill Prices & Export / Quote"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 12 }}>
            {parsedWorkbook && (
              <span>
                <strong>{totals.count}</strong> items · Taxable: <strong className="mono">{formatINRDecimal(totals.taxable)}</strong> ·{' '}
                Grand Total (incl. {meta.gstRate}% GST):{' '}
                <strong className="mono" style={{ color: 'var(--accent)' }}>{formatINRDecimal(totals.grandTotal)}</strong>
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            {parsedWorkbook && (
              <>
                <button type="button" className="btn btn-secondary" onClick={handleExportExcel}>
                  <Icon name="download" size={15} /> Download Filled Excel (.xlsx)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ borderColor: 'var(--blue)', color: 'var(--blue)' }}
                  disabled={saving}
                  onClick={() => saveExcelQuotation('Draft')}
                >
                  {saving ? 'Saving...' : 'Save as Draft'}
                </button>
                <button type="submit" form="excel-boq-form" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Quotation in ERP'}
                </button>
              </>
            )}
          </div>
        </div>
      }
    >
      {/* File Upload Area */}
      <div
        className="card"
        style={{
          padding: 16,
          marginBottom: 14,
          background: 'var(--bg-surface-2)',
          borderStyle: 'dashed',
          borderColor: 'var(--accent)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              1. Upload Customer Excel File (.xlsx / .csv)
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              Extracts all BOQ rows automatically. Enter Supply &amp; Installation prices manually per row, then download the filled Excel in the same format or save as an ERP Quotation.
            </div>
          </div>
          <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
            <Icon name="plus" size={15} /> {parsedWorkbook ? 'Choose Another Excel' : 'Select Excel File'}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }}
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
          </label>
        </div>
        {isLoading && <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--accent)' }}>Reading Excel sheets...</div>}
        {parseError && (
          <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--rose)', fontWeight: 600 }}>{parseError}</div>
        )}
        {parsedWorkbook && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--emerald)', fontWeight: 600 }}>
            Loaded: <span className="mono">{parsedWorkbook.fileName}</span> ({parsedWorkbook.sheets.length} sheet{parsedWorkbook.sheets.length > 1 ? 's' : ''})
          </div>
        )}
      </div>

      {parsedWorkbook && mapping && (
        <form id="excel-boq-form" onSubmit={handleSaveQuotation} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Customer & Quote Details */}
          <div className="card" style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 12.5 }}>2. Customer &amp; Project Details</strong>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowQuickCust((v) => !v)}
              >
                {showQuickCust ? 'Select Existing Customer' : '+ Quick New Customer'}
              </button>
            </div>

            {!showQuickCust && customers.length > 0 ? (
              <div className="form-grid-3">
                <div className="form-group">
                  <label className="form-label">Customer *</label>
                  <select className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.companyName} ({c.state})</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Quote / BOQ Title *</label>
                  <input className="input" required value={meta.partName} onChange={(e) => setMeta({ ...meta, partName: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Site Location</label>
                  <input className="input" placeholder="e.g. GIFT City, Gandhinagar" value={meta.siteName} onChange={(e) => setMeta({ ...meta, siteName: e.target.value })} />
                </div>
              </div>
            ) : (
              <div className="form-grid-3">
                <input className="input" required placeholder="Customer Company Name *" value={quickCust.companyName} onChange={(e) => setQuickCust({ ...quickCust, companyName: e.target.value })} />
                <input className="input" placeholder="Contact Person" value={quickCust.contactPerson} onChange={(e) => setQuickCust({ ...quickCust, contactPerson: e.target.value })} />
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="\d{10}"
                  maxLength={10}
                  title="Enter a 10-digit mobile number"
                  className="input"
                  placeholder="Mobile (10 digits)"
                  value={quickCust.mobile}
                  onChange={(e) => setQuickCust({ ...quickCust, mobile: sanitizePhoneInput(e.target.value) })}
                />
                <input className="input mono" placeholder="GSTIN" value={quickCust.gstNumber} onChange={(e) => setQuickCust({ ...quickCust, gstNumber: e.target.value.toUpperCase() })} />
                <input className="input" placeholder="State (e.g. Gujarat)" value={quickCust.state} onChange={(e) => setQuickCust({ ...quickCust, state: e.target.value })} />
                <input className="input" required placeholder="Quote / BOQ Title *" value={meta.partName} onChange={(e) => setMeta({ ...meta, partName: e.target.value })} />
              </div>
            )}

            <div className="form-grid-3" style={{ marginTop: 10 }}>
              {parsedWorkbook.sheets.length > 1 && (
                <div className="form-group">
                  <label className="form-label">Excel Sheet</label>
                  <select className="select" value={sheetIndex} onChange={(e) => handleSheetChange(Number(e.target.value))}>
                    {parsedWorkbook.sheets.map((s, idx) => (
                      <option key={s.name} value={idx}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Header Row</label>
                <select
                  className="select"
                  value={mapping.headerRowIdx}
                  onChange={(e) => handleMappingChange('headerRowIdx', e.target.value)}
                >
                  {activeSheet.grid.slice(0, 20).map((g, idx) => (
                    <option key={g.rowNumber} value={idx}>
                      Row {g.rowNumber}: {g.values.filter(Boolean).slice(0, 4).join(' | ').slice(0, 45)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">GST Rate (%)</label>
                <select className="select" value={meta.gstRate} onChange={(e) => setMeta({ ...meta, gstRate: e.target.value })}>
                  <option value={18}>18% GST</option>
                  <option value={28}>28% GST</option>
                  <option value={12}>12% GST</option>
                </select>
              </div>
            </div>

            {/* Column Mapping Override */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              {[
                { key: 'descCol', label: 'Description Col' },
                { key: 'sizeCol', label: 'Size / Spec Col' },
                { key: 'qtyCol', label: 'Qty Col' },
                { key: 'unitCol', label: 'Unit Col' },
                { key: 'supplyRateCol', label: 'Supply Rate Col' },
                { key: 'instaRateCol', label: 'Insta Rate Col' }
              ].map((cm) => (
                <div key={cm.key}>
                  <label style={{ fontSize: 11, color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{cm.label}</label>
                  <select
                    className="select"
                    style={{ fontSize: 12, padding: '5px 8px' }}
                    value={mapping[cm.key]}
                    onChange={(e) => handleMappingChange(cm.key, e.target.value)}
                  >
                    <option value={-1}>— Auto / New Col —</option>
                    {headerOptions.map((h, cIdx) => (
                      <option key={cIdx} value={cIdx}>
                        Col {cIdx + 1}: {String(h || '(blank)').slice(0, 22)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Extracted Excel Rows with Manual Price Entry */}
          <div className="card table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}>Use</th>
                  <th style={{ width: 52 }}>Row</th>
                  <th>Extracted Description</th>
                  <th style={{ width: 90 }}>Size</th>
                  <th style={{ width: 78 }}>Qty</th>
                  <th style={{ width: 72 }}>Unit</th>
                  <th style={{ width: 125 }}>Supply Rate (₹)</th>
                  <th style={{ width: 120 }}>Insta Rate (₹)</th>
                  <th className="text-right" style={{ width: 120 }}>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {boqRows.map((row, idx) => {
                  const lineTotal = Number(row.qty || 0) * (Number(row.supplyRate || 0) + Number(row.instaRate || 0));
                  return (
                    <tr
                      key={`${row.rowNumber}-${idx}`}
                      style={{ opacity: row.included ? 1 : 0.48 }}
                    >
                      <td>
                        <input
                          type="checkbox"
                          checked={row.included}
                          onChange={(e) => updateRow(idx, 'included', e.target.checked)}
                        />
                      </td>
                      <td className="mono" style={{ fontSize: 11.5 }}>{row.rowNumber}</td>
                      <td>
                        <input
                          className="input"
                          style={{ padding: '4px 8px', fontSize: 12.5 }}
                          value={row.description}
                          onChange={(e) => updateRow(idx, 'description', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          className="input mono"
                          style={{ padding: '4px 7px', fontSize: 12 }}
                          value={row.size}
                          onChange={(e) => updateRow(idx, 'size', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="input mono"
                          style={{ padding: '4px 7px', fontSize: 12 }}
                          value={row.qty}
                          onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ padding: '4px 7px', fontSize: 12 }}
                          value={row.unit}
                          onChange={(e) => updateRow(idx, 'unit', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="input mono"
                          style={{ padding: '4px 7px', fontSize: 12.5, borderColor: 'var(--accent)' }}
                          value={row.supplyRate}
                          onChange={(e) => updateRow(idx, 'supplyRate', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="input mono"
                          style={{ padding: '4px 7px', fontSize: 12.5 }}
                          value={row.instaRate}
                          onChange={(e) => updateRow(idx, 'instaRate', e.target.value)}
                        />
                      </td>
                      <td className="text-right mono" style={{ fontWeight: 700 }}>
                        {formatINRDecimal(lineTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </form>
      )}
    </Modal>
  );
}
