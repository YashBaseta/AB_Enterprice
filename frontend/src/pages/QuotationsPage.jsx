import React, { useEffect, useMemo, useState } from 'react';
import { useErp, getQuotationGross } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { BrandLogo } from '../components/BrandLogo';
import { ComboInput } from '../components/ComboInput';
import { ExcelQuoteModal } from '../components/ExcelQuoteModal';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { SendDocumentWhatsAppModal } from '../components/SendDocumentWhatsAppModal';
import {
  COMPANY_INFO,
  computeGstSplit,
  formatDate,
  formatINR,
  formatINRDecimal,
  getStatusBadgeClass,
  HVAC_BUSINESS_LINES,
  mapBoqItemsToInvoiceItems,
  sanitizePhoneInput
} from '../utils/formatters';
import { buildQuotationShare, openEmailShare } from '../utils/shareDocument';
import { buildQuotationItemOptions } from '../utils/savedItemOptions';

const TRADING_BUSINESS_LINE = 'HVAC & Material Trading';

const EMPTY_LINE = {
  section: 'HIGH SIDE',
  description: '',
  size: '1.5 TR',
  qty: 1,
  unit: 'NOS',
  supplyRate: 36950,
  instaRate: 5500
};

function createEmptyLine(businessLine) {
  if (businessLine === TRADING_BUSINESS_LINE) {
    return { ...EMPTY_LINE, section: 'TRADING', size: '-', instaRate: 0 };
  }
  return { ...EMPTY_LINE };
}

export function QuotationsPage({ launchMode, onClearLaunchMode, onOpenBilling }) {
  const {
    quotations,
    customers,
    invoices,
    addCustomer,
    addQuotation,
    updateQuotation,
    updateQuotationStatus,
    convertQuotationToJob,
    addInvoice,
    addToast,
    setActivePage
  } = useErp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [editingQtnId, setEditingQtnId] = useState(null);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [previewQtn, setPreviewQtn] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [waDocTarget, setWaDocTarget] = useState(null);

  const activeCustomers = useMemo(() => customers.filter((c) => c.status === 'Active'), [customers]);

  const [showQuickCust, setShowQuickCust] = useState(activeCustomers.length === 0);
  const [quickCust, setQuickCust] = useState({
    companyName: '',
    contactPerson: '',
    mobile: '',
    gstNumber: '',
    state: 'Gujarat'
  });

  const buildDefaultForm = (customerId = activeCustomers[0]?.id || '') => ({
    customerId,
    siteName: '',
    businessLine: HVAC_BUSINESS_LINES[1],
    partName: '',
    drawingNumber: 'HVAC BOQ Offer',
    materialGrade: 'VRF / CHW / Split System',
    discountPercent: 0,
    gstRate: 18,
    validUntil: '2026-12-23',
    terms: COMPANY_INFO.defaultTerms,
    status: 'Sent',
    items: [{ ...EMPTY_LINE }]
  });

  const [form, setForm] = useState(() => buildDefaultForm());

  const handleConvertToProforma = async (qtn) => {
    if (!qtn || busyId === qtn.id) return;
    if (!qtn.customerId) {
      addToast('Please assign a Customer to this quotation before converting to a Proforma Invoice.', 'warning');
      return;
    }
    setBusyId(qtn.id);
    try {
      const cust = customers.find((c) => c.id === qtn.customerId);
      const placeOfSupply = cust?.state || 'Gujarat';
      const gstRate = Number(qtn.gstRate ?? 18);
      const cleanItems = mapBoqItemsToInvoiceItems(qtn.items, {
        discountPercent: qtn.discountPercent || 0,
        gstRate,
        fallbackDescription: qtn.partName || 'HVAC Scope',
        fallbackQty: qtn.quantity || 1,
        fallbackRate: qtn.rate || 0
      });
      const taxable = cleanItems.reduce((s, it) => s + it.qty * it.rate, 0);
      const totQty = cleanItems.reduce((s, it) => s + it.qty, 0);
      const gstCalc = computeGstSplit(taxable, placeOfSupply, gstRate, true);

      const created = await addInvoice({
        docType: 'Proforma',
        customerId: qtn.customerId,
        jobId: qtn.convertedJobId || '',
        referenceNo: qtn.quotationNumber || '',
        dueDate: qtn.validUntil || '',
        placeOfSupply,
        items: cleanItems,
        description: cleanItems.map((i) => i.description).join(', '),
        quantity: totQty || 1,
        rate: totQty ? taxable / totQty : 0,
        gstRate,
        grandTotal: gstCalc.grandTotal
      });
      if (created) {
        if (onOpenBilling) onOpenBilling('proforma');
        else setActivePage('billing');
      }
    } finally {
      setBusyId(null);
    }
  };

  const openCreateModal = () => {
    setEditingQtnId(null);
    setForm(buildDefaultForm(activeCustomers[0]?.id || ''));
    setShowQuickCust(activeCustomers.length === 0);
    setQuickCust({ companyName: '', contactPerson: '', mobile: '', gstNumber: '', state: 'Gujarat' });
    setShowModal(true);
  };

  const openEditModal = (qtn) => {
    const normalizedItems =
      Array.isArray(qtn.items) && qtn.items.length > 0
        ? qtn.items.map((it) => ({
            section: it.section ?? 'HIGH SIDE',
            description: it.description || '',
            size: it.size || '',
            qty: Number(it.qty || 1),
            unit: it.unit ?? 'NOS',
            supplyRate: Number(it.supplyRate ?? it.rate ?? 0),
            instaRate: Number(it.instaRate || 0)
          }))
        : [
            {
              section: qtn.businessLine === TRADING_BUSINESS_LINE ? 'TRADING' : 'HIGH SIDE',
              description: qtn.partName || '',
              size: qtn.materialGrade || '-',
              qty: Number(qtn.quantity || 1),
              unit: 'NOS',
              supplyRate: Number(qtn.rate || 0),
              instaRate: 0
            }
          ];

    setEditingQtnId(qtn.id);
    setShowQuickCust(false);
    setForm({
      customerId: qtn.customerId || '',
      siteName: qtn.siteName || '',
      businessLine: qtn.businessLine || HVAC_BUSINESS_LINES[1],
      partName: qtn.partName || '',
      drawingNumber: qtn.drawingNumber || 'HVAC BOQ Offer',
      materialGrade: qtn.materialGrade || 'VRF / CHW / Split System',
      discountPercent: Number(qtn.discountPercent || 0),
      gstRate: Number(qtn.gstRate || 18),
      validUntil: qtn.validUntil || '2026-12-23',
      terms: qtn.terms || COMPANY_INFO.defaultTerms,
      status: qtn.status || 'Sent',
      items: normalizedItems
    });
    setShowModal(true);
  };

  useEffect(() => {
    if (launchMode === 'manual') {
      openCreateModal();
      onClearLaunchMode?.();
    } else if (launchMode === 'excel') {
      setShowExcelModal(true);
      onClearLaunchMode?.();
    }
  }, [launchMode, onClearLaunchMode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (!q) return true;
      const cust = customers.find((c) => c.id === item.customerId);
      return (
        item.quotationNumber.toLowerCase().includes(q) ||
        item.partName.toLowerCase().includes(q) ||
        (item.siteName || '').toLowerCase().includes(q) ||
        (cust?.companyName || '').toLowerCase().includes(q)
      );
    });
  }, [quotations, customers, search, statusFilter]);

  const calcTotals = (qtn, fallbackState = 'Gujarat', forceFallbackState = false) => {
    const cust = forceFallbackState ? null : customers.find((c) => c.id === qtn.customerId);
    const gross = getQuotationGross(qtn);
    const discount = Math.round((gross * Number(qtn.discountPercent || 0)) / 100);
    const taxable = gross - discount;
    const stateName = cust?.state || fallbackState;
    const gst = computeGstSplit(taxable, stateName, qtn.gstRate);
    return { cust, gross, discount, taxable, ...gst };
  };

  const previousQuotationItemOptions = useMemo(
    () => buildQuotationItemOptions(quotations),
    [quotations]
  );

  const applySavedLineItem = (idx, itemData) => {
    if (!itemData) return;
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((row, i) =>
        i === idx
          ? {
              ...row,
              section: itemData.section ?? row.section,
              description: itemData.description,
              size: itemData.size ?? '',
              unit: itemData.unit ?? row.unit,
              supplyRate: Number(itemData.supplyRate ?? 0),
              instaRate: Number(itemData.instaRate ?? 0)
            }
          : row
      )
    }));
  };

  const updateLine = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => {
        if (i !== idx) return it;
        if (key === 'section' && value === 'TRADING') {
          const isDefaultInsta = Number(it.instaRate) === EMPTY_LINE.instaRate;
          return {
            ...it,
            section: value,
            instaRate: isDefaultInsta ? 0 : it.instaRate
          };
        }
        return { ...it, [key]: value };
      })
    }));
  };

  const handleBusinessLineChange = (nextVertical) => {
    setForm((prev) => {
      const isTrading = nextVertical === TRADING_BUSINESS_LINE;
      const nextDrawing =
        isTrading && prev.drawingNumber === 'HVAC BOQ Offer'
          ? 'HVAC Trading Offer'
          : !isTrading && prev.drawingNumber === 'HVAC Trading Offer'
            ? 'HVAC BOQ Offer'
            : prev.drawingNumber;
      const nextItems = prev.items.map((it) => {
        if (it.description.trim()) return it;
        if (isTrading) {
          return {
            ...it,
            section: 'TRADING',
            instaRate: Number(it.instaRate) === EMPTY_LINE.instaRate ? 0 : it.instaRate
          };
        }
        if (it.section === 'TRADING' && Number(it.instaRate) === 0) {
          return { ...it, section: 'HIGH SIDE', instaRate: EMPTY_LINE.instaRate };
        }
        return it;
      });
      return {
        ...prev,
        businessLine: nextVertical,
        drawingNumber: nextDrawing,
        items: nextItems
      };
    });
  };

  const saveQuotation = async (targetStatus, allowIncomplete = false) => {
    if (saving) return;
    setSaving(true);
    try {
      let targetCustomerId = showQuickCust
        ? ''
        : form.customerId || customers.find((c) => c.status === 'Active')?.id || '';
      if ((showQuickCust || !targetCustomerId) && quickCust.companyName.trim()) {
        const created = await addCustomer({
          ...quickCust,
          whatsapp: quickCust.mobile,
          email: '',
          address: form.siteName || '',
          notes: 'Created from Quotation screen'
        });
        if (!created?.id) return;
        targetCustomerId = created.id;
      }
      if (!targetCustomerId && !allowIncomplete) {
        addToast('Please select or enter a Customer Name first.', 'warning');
        return;
      }

      const cleanedItems = form.items.map((it) => ({
        ...it,
        section: String(it.section ?? '').trim(),
        description: it.description || (allowIncomplete ? 'Draft Line Item' : ''),
        unit: String(it.unit ?? '').trim(),
        qty: Number(it.qty || 1),
        supplyRate: Number(it.supplyRate || 0),
        instaRate: Number(it.instaRate || 0)
      }));
      const totalLineQty = cleanedItems.reduce((s, it) => s + it.qty, 0);
      const totalGross = cleanedItems.reduce((s, it) => s + it.qty * (it.supplyRate + it.instaRate), 0);

      const payload = {
        ...form,
        businessLine: String(form.businessLine || '').trim() || HVAC_BUSINESS_LINES[1],
        customerId: targetCustomerId || '',
        partName: form.partName.trim() || (allowIncomplete ? 'Untitled Draft Quotation' : ''),
        status: targetStatus,
        items: cleanedItems,
        quantity: totalLineQty || 1,
        rate: totalGross,
        discountPercent: Number(form.discountPercent),
        gstRate: form.gstRate === '' ? 18 : Number(form.gstRate)
      };

      const saved = editingQtnId
        ? await updateQuotation(editingQtnId, payload)
        : await addQuotation(payload);
      if (!saved) return;

      setShowModal(false);
      setEditingQtnId(null);
      setShowQuickCust(false);
      setQuickCust({ companyName: '', contactPerson: '', mobile: '', gstNumber: '', state: 'Gujarat' });
      setForm(buildDefaultForm(targetCustomerId || activeCustomers[0]?.id || ''));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    saveQuotation(form.status || 'Sent', false);
  };

  const formCalc = calcTotals(form, showQuickCust ? quickCust.state || 'Gujarat' : 'Gujarat', showQuickCust);

  const groupedPreviewSections = useMemo(() => {
    if (!previewQtn) return [];
    const lines =
      Array.isArray(previewQtn.items) && previewQtn.items.length > 0
        ? previewQtn.items
        : [
            {
              section: 'HVAC BOQ',
              description: previewQtn.partName,
              size: previewQtn.materialGrade,
              qty: previewQtn.quantity,
              unit: 'NOS',
              supplyRate: previewQtn.rate,
              instaRate: 0
            }
          ];
    const groups = [];
    lines.forEach((line) => {
      const secName = line.section || 'HVAC ITEMS';
      let grp = groups.find((g) => g.section === secName);
      if (!grp) {
        grp = { section: secName, lines: [] };
        groups.push(grp);
      }
      grp.lines.push(line);
    });
    return groups;
  }, [previewQtn]);

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Quotations &amp; HVAC BOQ Offers</h1>
          <p className="page-subtitle">
            Create BOQ quotes manually or upload a customer Excel file to fill row prices and export back in the same format
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-outline-accent"
            onClick={() => setShowExcelModal(true)}
          >
            <Icon name="download" size={16} /> Upload Excel Quote
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
          >
            <Icon name="plus" size={16} /> Manual Quotation
          </button>
        </div>
      </div>

      <div className="card no-print">
        <div className="toolbar">
          <input
            className="input"
            style={{ minWidth: 240, flex: 1 }}
            placeholder="Search quote #, site name, customer or HVAC scope..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">Status: All</option>
            <option value="Draft">Draft</option>
            <option value="Sent">Sent</option>
            <option value="Approved">Approved</option>
            <option value="Converted">Converted</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="table table-compact">
            <thead>
              <tr>
                <th>Quote #</th>
                <th>Customer &amp; Site</th>
                <th>Scope &amp; BOQ Lines</th>
                <th className="text-right">Taxable</th>
                <th className="text-right">Total (Incl. GST)</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((qtn) => {
                const t = calcTotals(qtn);
                const lineCount = qtn.items?.length || 1;
                const linkedProforma = (invoices || []).find(
                  (inv) =>
                    inv.docType === 'Proforma' &&
                    (inv.referenceNo === qtn.quotationNumber || (qtn.convertedJobId && inv.jobId === qtn.convertedJobId))
                );
                const qtnItems = Array.isArray(qtn.items) && qtn.items.length > 0
                  ? qtn.items
                  : [{ section: 'BOQ', description: qtn.partName, size: '-', qty: qtn.quantity || 1, unit: 'NOS', supplyRate: qtn.unitRate || 0, instaRate: 0 }];
                return (
                  <tr
                    key={qtn.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Quotation Details — ${qtn.quotationNumber}`,
                        subtitle: `${qtn.partName} · ${t.cust?.companyName || 'Unassigned Customer'}`,
                        badge: qtn.status,
                        fields: [
                          { label: 'Quotation #', value: qtn.quotationNumber, mono: true },
                          { label: 'Date / Valid Until', value: `${formatDate(qtn.date)} · Valid: ${formatDate(qtn.validUntil)}`, mono: true },
                          { label: 'Customer', value: t.cust?.companyName || 'Unassigned Customer' },
                          { label: 'Site Name & Location', value: qtn.siteName || t.cust?.state },
                          { label: 'Business Vertical', value: qtn.businessLine || 'HVAC Project' },
                          { label: 'Design / System Spec', value: qtn.drawingNumber },
                          { label: 'Taxable Amount', value: formatINRDecimal(t.taxable), mono: true },
                          { label: `GST (${qtn.gstRate ?? 18}%)`, value: formatINRDecimal(t.totalTax), mono: true },
                          { label: 'Grand Total (Incl. GST)', value: formatINRDecimal(t.grandTotal), mono: true, color: 'var(--accent)' },
                          { label: 'Converted Job', value: qtn.convertedJobId || 'Not Converted', mono: true }
                        ],
                        itemsTitle: `BOQ Line Items (${qtnItems.length})`,
                        itemColumns: [
                          { key: 'section', label: 'Section' },
                          { key: 'description', label: 'Description' },
                          { key: 'size', label: 'Capacity / Size', mono: true },
                          { key: 'qty', label: 'Qty', align: 'right', mono: true, render: (r) => `${r.qty} ${r.unit || 'NOS'}` },
                          { key: 'supplyRate', label: 'Supply', align: 'right', mono: true, render: (r) => formatINRDecimal(r.supplyRate) },
                          { key: 'instaRate', label: 'Install', align: 'right', mono: true, render: (r) => formatINRDecimal(r.instaRate) }
                        ],
                        items: qtnItems,
                        notes: qtn.terms || qtn.notes,
                        actions: [
                          { label: 'Edit Quotation', variant: 'secondary', onClick: () => openEditModal(qtn) },
                          { label: 'Convert → Proforma', variant: 'secondary', onClick: () => handleConvertToProforma(qtn) },
                          { label: 'Open Quote PDF', variant: 'primary', onClick: () => setPreviewQtn(qtn) }
                        ]
                      });
                    }}
                  >
                    <td>
                      <div className="mono nowrap" style={{ fontWeight: 600 }}>{qtn.quotationNumber}</div>
                      <div className="nowrap" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Valid: {formatDate(qtn.validUntil)}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.cust?.companyName || 'Unassigned Customer'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {qtn.siteName || t.cust?.state || '—'}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{qtn.partName}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {qtn.businessLine || 'HVAC Project'} · <span className="mono">{lineCount} BOQ item{lineCount > 1 ? 's' : ''}</span>
                      </div>
                    </td>
                    <td className="text-right mono">{formatINR(t.taxable)}</td>
                    <td className="text-right mono" style={{ fontWeight: 600 }}>{formatINR(t.grandTotal)}</td>
                    <td>
                      <span className={`badge ${getStatusBadgeClass(qtn.status)}`}>{qtn.status}</span>
                      {qtn.convertedJobId && (
                        <div className="mono" style={{ fontSize: 11, color: 'var(--accent)', marginTop: 3 }}>
                          → {qtn.convertedJobId}
                        </div>
                      )}
                      {linkedProforma && (
                        <div className="mono" style={{ fontSize: 11, color: 'var(--emerald)', marginTop: 2 }}>
                          → {linkedProforma.id || `PI-${linkedProforma.invoiceNumber}`}
                        </div>
                      )}
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditModal(qtn)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewQtn(qtn)}>
                          Quote PDF
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-accent btn-sm"
                          disabled={busyId === qtn.id}
                          onClick={() => handleConvertToProforma(qtn)}
                        >
                          {busyId === qtn.id ? 'Converting...' : 'Convert → Proforma'}
                        </button>
                        {qtn.status === 'Draft' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === qtn.id}
                            onClick={async () => {
                              if (busyId === qtn.id) return;
                              setBusyId(qtn.id);
                              try {
                                await updateQuotationStatus(qtn.id, 'Sent');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            Mark Sent
                          </button>
                        )}
                        {qtn.status === 'Sent' && (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            disabled={busyId === qtn.id}
                            onClick={async () => {
                              if (busyId === qtn.id) return;
                              setBusyId(qtn.id);
                              try {
                                await updateQuotationStatus(qtn.id, 'Approved');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            Approve
                          </button>
                        )}
                        {qtn.status === 'Approved' && !qtn.convertedJobId && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyId === qtn.id}
                            onClick={async () => {
                              if (busyId === qtn.id) return;
                              setBusyId(qtn.id);
                              try {
                                const job = await convertQuotationToJob(qtn.id);
                                if (job) setActivePage('jobs');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            Convert → Project
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No quotations yet. Click <strong>+ Manual Quotation</strong> or <strong>Upload Excel Quote</strong> to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Manual Quotation Modal */}
      {showModal && (
        <Modal
          large
          title={editingQtnId ? `Edit Quotation — ${editingQtnId}` : 'Create New HVAC BOQ Quotation'}
          onClose={() => {
            setShowModal(false);
            setEditingQtnId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowModal(false);
                  setEditingQtnId(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ borderColor: 'var(--blue)', color: 'var(--blue)' }}
                disabled={saving}
                onClick={() => saveQuotation('Draft', true)}
              >
                {saving ? 'Saving...' : 'Save as Draft'}
              </button>
              <button type="submit" form="qtn-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingQtnId ? 'Save Changes' : 'Create Quotation'}
              </button>
            </>
          }
        >
          <form id="qtn-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full" style={{ background: 'var(--bg-surface-2)', padding: 12, borderRadius: 8, border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 12.5 }}>Customer Details</strong>
                {activeCustomers.length > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowQuickCust((v) => !v)}>
                    {showQuickCust ? 'Select Existing Customer' : '+ Quick New Customer'}
                  </button>
                )}
              </div>
              {!showQuickCust && activeCustomers.length > 0 ? (
                <select
                  className="select"
                  value={form.customerId}
                  onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                >
                  {!form.customerId && (
                    <option value="">— Select Customer (Optional for Draft) —</option>
                  )}
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} ({c.state})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="form-grid-3">
                  <input className="input" required placeholder="Company Name *" value={quickCust.companyName} onChange={(e) => setQuickCust({ ...quickCust, companyName: e.target.value })} />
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
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Business Vertical *</label>
              <ComboInput
                required
                value={form.businessLine}
                onChange={handleBusinessLineChange}
                options={HVAC_BUSINESS_LINES}
                placeholder="Select or enter business vertical..."
                ariaLabel="Toggle Business Vertical options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Design / System Spec</label>
              <input
                className="input"
                value={form.drawingNumber}
                onChange={(e) => setForm({ ...form, drawingNumber: e.target.value })}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Project / Quote Title *</label>
              <input
                className="input"
                required
                placeholder="e.g. SITC of 4-Way CHW Cassette Units & Low Side MS Piping"
                value={form.partName}
                onChange={(e) => setForm({ ...form, partName: e.target.value })}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Site Name &amp; Location *</label>
              <input
                className="input"
                required
                placeholder="e.g. 16th Floor, Nakshatra Building, GIFT City"
                value={form.siteName}
                onChange={(e) => setForm({ ...form, siteName: e.target.value })}
              />
            </div>

            {/* Line Items */}
            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  {form.businessLine === TRADING_BUSINESS_LINE
                    ? 'Trading Line Items (Supply / Unit Rate)'
                    : 'BOQ Line Items (Supply + Installation)'}
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setForm((p) => ({ ...p, items: [...p.items, createEmptyLine(p.businessLine)] }))
                  }
                >
                  + Add Line Item
                </button>
              </div>
              {previousQuotationItemOptions.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Select any previously quoted item from the Description dropdown ({previousQuotationItemOptions.length} saved) to auto-fill specs &amp; rates, or type a new item manually.
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="boq-line-grid line-grid-header">
                  <span>Section</span>
                  <span>Description *</span>
                  <span>Size / Spec</span>
                  <span>Qty</span>
                  <span>Unit</span>
                  <span>Supply ₹</span>
                  <span>Insta ₹</span>
                  <span />
                </div>
                {form.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="boq-line-grid"
                  >
                    <input
                      className="input"
                      placeholder="Section"
                      value={it.section ?? ''}
                      onChange={(e) => updateLine(idx, 'section', e.target.value)}
                    />
                    <ComboInput
                      required
                      wideMenu
                      filterOnType
                      value={it.description}
                      onChange={(val) => updateLine(idx, 'description', val)}
                      onSelectOption={(opt) => applySavedLineItem(idx, opt.data)}
                      options={previousQuotationItemOptions}
                      placeholder={
                        it.section === 'TRADING'
                          ? 'Supply of AC Unit / Copper / Material...'
                          : 'SITC of 4 Way 1.5 TR Cassette...'
                      }
                      ariaLabel="Toggle BOQ item options"
                    />
                    <input
                      className="input"
                      placeholder="Size"
                      value={it.size}
                      onChange={(e) => updateLine(idx, 'size', e.target.value)}
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      className="input mono"
                      placeholder="Qty"
                      value={it.qty}
                      onChange={(e) => updateLine(idx, 'qty', e.target.value)}
                    />
                    <input
                      className="input"
                      placeholder="Unit"
                      value={it.unit ?? ''}
                      onChange={(e) => updateLine(idx, 'unit', e.target.value)}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="input mono"
                      placeholder="Supply ₹"
                      value={it.supplyRate}
                      onChange={(e) => updateLine(idx, 'supplyRate', e.target.value)}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="input mono"
                      placeholder="Insta ₹"
                      value={it.instaRate}
                      onChange={(e) => updateLine(idx, 'instaRate', e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={form.items.length === 1}
                      onClick={() =>
                        setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))
                      }
                      title="Remove line"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Discount (%)</label>
              <input type="number" min="0" max="50" step="any" className="input" value={form.discountPercent} onChange={(e) => setForm({ ...form, discountPercent: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <ComboInput
                type="number"
                min="0"
                max="100"
                step="any"
                required
                className="input mono"
                value={form.gstRate}
                onChange={(val) => setForm({ ...form, gstRate: val })}
                options={[
                  { value: 18, label: '18% GST' },
                  { value: 28, label: '28% GST' },
                  { value: 12, label: '12% GST' },
                  { value: 5, label: '5% GST' },
                  { value: 0, label: '0% GST' }
                ]}
                placeholder="Enter GST %"
                ariaLabel="Toggle GST Rate options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Valid Until</label>
              <input type="date" className="input" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Sent">Sent</option>
                <option value="Draft">Draft</option>
                <option value="Approved">Approved</option>
                {editingQtnId && <option value="Rejected">Rejected</option>}
                {form.status === 'Converted' && <option value="Converted">Converted</option>}
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Terms &amp; Conditions</label>
              <textarea rows={4} className="textarea" value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} />
            </div>
            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Taxable: <strong className="mono">{formatINR(formCalc.taxable)}</strong></span>
                <span>
                  {formCalc.isIntraState
                    ? `CGST + SGST: ${formatINR(formCalc.totalTax)}`
                    : `IGST: ${formatINR(formCalc.igst)}`}
                </span>
                <span>Total Quote: <strong className="mono" style={{ color: 'var(--accent)' }}>{formatINR(formCalc.grandTotal)}</strong></span>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {showExcelModal && (
        <ExcelQuoteModal onClose={() => setShowExcelModal(false)} />
      )}

      {/* Printable AB ENTERPRISE Quotation PDF Modal */}
      {previewQtn && (
        <Modal
          large
          printable
          printTitle={previewQtn.quotationNumber}
          title={`Quotation Preview — ${previewQtn.quotationNumber}`}
          onClose={() => setPreviewQtn(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewQtn;
                  setPreviewQtn(null);
                  openEditModal(target);
                }}
              >
                Edit Quotation
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const cust = customers.find((c) => c.id === previewQtn.customerId);
                  const share = buildQuotationShare({
                    qtn: previewQtn,
                    customer: cust,
                    totals: calcTotals(previewQtn),
                    groupedSections: groupedPreviewSections
                  });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const cust = customers.find((c) => c.id === previewQtn.customerId);
                  const share = buildQuotationShare({
                    qtn: previewQtn,
                    customer: cust,
                    totals: calcTotals(previewQtn),
                    groupedSections: groupedPreviewSections
                  });
                  setWaDocTarget({
                    documentType: 'Quotation',
                    documentNumber: previewQtn.quotationNumber,
                    documentId: previewQtn.id,
                    recipientName: cust?.companyName || 'Customer',
                    phone: share.phone,
                    fileName: share.fileName,
                    caption: share.subject
                  });
                }}
              >
                <Icon name="message" size={15} /> WhatsApp
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Icon name="printer" size={15} /> Print / Save PDF
              </button>
            </>
          }
        >
          {(() => {
            const t = calcTotals(previewQtn);
            return (
              <div className="print-doc print-area">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f172a', paddingBottom: 10 }}>
                  <BrandLogo variant="print" />
                  <div style={{ textAlign: 'right', fontSize: 12 }}>
                    <div style={{ fontWeight: 700, color: '#0369a1', fontSize: 15 }}>
                      {previewQtn.status === 'Draft' ? 'QUOTATION (DRAFT)' : 'QUOTATION'}
                    </div>
                    <div className="mono" style={{ fontWeight: 700 }}>QUOTE NO : {previewQtn.quotationNumber}</div>
                    <div>Date : {formatDate(previewQtn.date)}</div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 10, fontSize: 11.5, padding: '8px 0', borderBottom: '1px solid #cbd5e1' }}>
                  <div>
                    <div><strong>Address:</strong> {COMPANY_INFO.address}</div>
                    <div><strong>Email:</strong> {COMPANY_INFO.email} · <strong>M:</strong> {COMPANY_INFO.phones}</div>
                    <div><strong>OUR GSTIN:</strong> <span className="mono">{COMPANY_INFO.gstin}</span></div>
                  </div>
                  <div>
                    <div><strong>To:</strong> {t.cust?.companyName || 'Unassigned Customer'}</div>
                    <div><strong>Site Name:</strong> {previewQtn.siteName || t.cust?.address}</div>
                    <div><strong>Client GSTIN:</strong> <span className="mono">{t.cust?.gstNumber}</span> ({t.cust?.state})</div>
                  </div>
                </div>

                <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 12.5, padding: '6px 0', background: '#f8fafc', border: '1px solid #cbd5e1', marginTop: 10 }}>
                  {previewQtn.partName} ({previewQtn.drawingNumber})
                </div>

                {groupedPreviewSections.map((grp) => {
                  const secSupplyTotal = grp.lines.reduce((s, l) => s + Number(l.qty || 0) * Number(l.supplyRate || 0), 0);
                  const secInstaTotal = grp.lines.reduce((s, l) => s + Number(l.qty || 0) * Number(l.instaRate || 0), 0);
                  const secSubTotal = secSupplyTotal + secInstaTotal;
                  const secGst = Math.round((secSubTotal * Number(previewQtn.gstRate ?? 18)) / 100 * 100) / 100;
                  const isTradingOnlySection = grp.section === 'TRADING' && secInstaTotal === 0;
                  const summaryLabelSpan = isTradingOnlySection ? 6 : 7;
                  const summaryValueSpan = isTradingOnlySection ? 1 : 2;
                  return (
                    <div key={grp.section} style={{ marginTop: 10 }}>
                      <div style={{ background: '#e2e8f0', padding: '5px 8px', fontWeight: 700, fontSize: 12, textAlign: 'center', border: '1px solid #cbd5e1', borderBottom: 'none' }}>
                        {grp.section}
                      </div>
                      <table style={{ marginTop: 0 }}>
                        <thead>
                          <tr>
                            <th style={{ width: 34 }}>NO</th>
                            <th>DESCRIPTION</th>
                            <th>SIZE</th>
                            <th style={{ textAlign: 'right' }}>QTY</th>
                            <th>UNIT</th>
                            {isTradingOnlySection ? (
                              <>
                                <th style={{ textAlign: 'right' }}>RATE</th>
                                <th style={{ textAlign: 'right' }}>TOTAL</th>
                              </>
                            ) : (
                              <>
                                <th style={{ textAlign: 'right' }}>SUPPLY RATE</th>
                                <th style={{ textAlign: 'right' }}>INSTA RATE</th>
                                <th style={{ textAlign: 'right' }}>SUPPLY TOTAL</th>
                                <th style={{ textAlign: 'right' }}>INSTA TOTAL</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {grp.lines.map((line, i) => {
                            const supTot = Number(line.qty || 0) * Number(line.supplyRate || 0);
                            const insTot = Number(line.qty || 0) * Number(line.instaRate || 0);
                            return (
                              <tr key={i}>
                                <td>{i + 1}</td>
                                <td>{line.description}</td>
                                <td className="mono">{line.size}</td>
                                <td className="mono" style={{ textAlign: 'right' }}>{line.qty}</td>
                                <td>{line.unit}</td>
                                {isTradingOnlySection ? (
                                  <>
                                    <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(line.supplyRate)}</td>
                                    <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(supTot)}</td>
                                  </>
                                ) : (
                                  <>
                                    <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(line.supplyRate)}</td>
                                    <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(line.instaRate)}</td>
                                    <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(supTot)}</td>
                                    <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(insTot)}</td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                          <tr>
                            <td colSpan={summaryLabelSpan} style={{ textAlign: 'right', fontWeight: 700 }}>Sub Total ({grp.section})</td>
                            <td colSpan={summaryValueSpan} className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                              {formatINRDecimal(secSubTotal)}
                            </td>
                          </tr>
                          <tr>
                            <td colSpan={summaryLabelSpan} style={{ textAlign: 'right' }}>GST {previewQtn.gstRate}%</td>
                            <td colSpan={summaryValueSpan} className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(secGst)}</td>
                          </tr>
                          <tr style={{ background: '#f8fafc' }}>
                            <td colSpan={summaryLabelSpan} style={{ textAlign: 'right', fontWeight: 700 }}>TOTAL ({grp.section})</td>
                            <td colSpan={summaryValueSpan} className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                              {formatINRDecimal(secSubTotal + secGst)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                })}

                <div className="print-keep-together" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 12, gap: 16 }}>
                  <div style={{ flex: 1, fontSize: 11, whiteSpace: 'pre-line', border: '1px solid #cbd5e1', padding: 10 }}>
                    <strong>TERMS &amp; CONDITIONS :</strong>
                    <div style={{ marginTop: 4 }}>{previewQtn.terms}</div>
                  </div>
                  <div style={{ width: 290, fontSize: 12, border: '1px solid #cbd5e1', padding: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span>Grand Taxable Value:</span><strong className="mono">{formatINRDecimal(t.taxable)}</strong>
                    </div>
                    {t.isIntraState ? (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span>CGST ({t.cgstRate}%):</span><span className="mono">{formatINRDecimal(t.cgst)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span>SGST ({t.sgstRate}%):</span><span className="mono">{formatINRDecimal(t.sgst)}</span>
                        </div>
                      </>
                    ) : (
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span>IGST ({t.igstRate}%):</span><span className="mono">{formatINRDecimal(t.igst)}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #0f172a', paddingTop: 6, fontSize: 14, fontWeight: 700 }}>
                      <span>GRAND TOTAL:</span><span className="mono">{formatINRDecimal(t.grandTotal)}</span>
                    </div>
                    <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed #cbd5e1', fontSize: 11 }}>
                      <strong>BANK DETAILS</strong>
                      <div>{COMPANY_INFO.bankName}</div>
                      <div>A/C NO: <span className="mono">{COMPANY_INFO.accountNumber}</span></div>
                      <div>IFSC: <span className="mono">{COMPANY_INFO.ifsc}</span></div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      <SendDocumentWhatsAppModal target={waDocTarget} onClose={() => setWaDocTarget(null)} />
      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
