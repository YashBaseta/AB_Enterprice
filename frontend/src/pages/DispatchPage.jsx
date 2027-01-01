import React, { useMemo, useRef, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { BrandLogo } from '../components/BrandLogo';
import { ComboInput } from '../components/ComboInput';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { SendDocumentWhatsAppModal } from '../components/SendDocumentWhatsAppModal';
import { COMPANY_INFO, formatDate, formatINR, formatINRDecimal } from '../utils/formatters';
import { parseDispatchUploadFile } from '../utils/dispatchImport';
import { buildChallanShare, openEmailShare } from '../utils/shareDocument';
import { buildDispatchItemOptions } from '../utils/savedItemOptions';

const EMPTY_DC_ITEM = {
  materialId: '',
  itemName: '',
  size: '',
  qty: 1,
  unit: 'NOS',
  rate: 0
};

function createEmptyDcItem() {
  return { ...EMPTY_DC_ITEM, _autoFromJob: false };
}

function getEffectiveDcItems(dc, job) {
  if (Array.isArray(dc?.items) && dc.items.length > 0) {
    return dc.items.map((it) => ({
      materialId: it.materialId || '',
      itemName: it.itemName || it.description || 'HVAC Item',
      size: it.size || '',
      qty: Number(it.qty ?? it.quantity ?? 1),
      unit: it.unit || 'NOS',
      rate: Number(it.rate || 0)
    }));
  }
  return [
    {
      materialId: '',
      itemName: job ? `${job.partName}${job.siteLocation ? ` (${job.siteLocation})` : ''}` : dc?.jobReference || 'Dispatched Materials',
      size: job?.materialGrade || '',
      qty: Number(dc?.dispatchQty || 1),
      unit: 'Units',
      rate: Number(job?.ratePerPiece || 0)
    }
  ];
}

export function DispatchPage() {
  const {
    dispatches,
    jobs,
    customers,
    materials,
    backendConnected,
    addDispatch,
    updateDispatch,
    deleteDispatch,
    addToast
  } = useErp();

  const [showModal, setShowModal] = useState(false);
  const [editingDcId, setEditingDcId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingDc, setDeletingDc] = useState(false);
  const [previewDc, setPreviewDc] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [waDocTarget, setWaDocTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef(null);
  const [importingFile, setImportingFile] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSummary, setImportSummary] = useState('');
  const [replaceOnUpload, setReplaceOnUpload] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [form, setForm] = useState({
    jobId: jobs[0]?.id || '',
    customerId: jobs[0]?.customerId || customers[0]?.id || '',
    customerName: '',
    transporter: '',
    vehicleNumber: '',
    ewayBillNumber: '',
    notes: '',
    items: [createEmptyDcItem()]
  });

  const handleJobChange = (nextVal) => {
    const j = jobs.find((x) => x.id === nextVal || x.jobNumber === nextVal);
    if (j) {
      const cust = customers.find((c) => c.id === j.customerId);
      setForm((prev) => {
        const isStarterItem =
          prev.items.length === 1 &&
          (!prev.items[0].itemName ||
            prev.items[0]._autoFromJob ||
            jobs.some((oldJ) => oldJ.partName === prev.items[0].itemName));
        const nextItems = isStarterItem
          ? [
              {
                materialId: '',
                itemName: j.partName || '',
                size: j.materialGrade || '',
                qty: Number(j.completedQty || j.quantity || 1),
                unit: 'NOS',
                rate: Number(j.ratePerPiece || 0),
                _autoFromJob: true
              }
            ]
          : prev.items;
        return {
          ...prev,
          jobId: j.id,
          customerId: j.customerId || '',
          customerName: cust?.companyName || prev.customerName,
          items: nextItems
        };
      });
    } else {
      setForm((prev) => ({
        ...prev,
        jobId: nextVal
      }));
    }
  };

  const resetImportStatus = () => {
    setImportError('');
    setImportSummary('');
    setDragActive(false);
    setReplaceOnUpload(false);
  };

  const openCreateModal = () => {
    const firstJob = jobs[0];
    const firstCust = customers.find((c) => c.id === (firstJob?.customerId || customers[0]?.id));
    setEditingDcId(null);
    resetImportStatus();
    setForm({
      jobId: firstJob?.id || '',
      customerId: firstJob?.customerId || customers[0]?.id || '',
      customerName: firstCust?.companyName || '',
      transporter: '',
      vehicleNumber: '',
      ewayBillNumber: '',
      notes: '',
      items: [
        firstJob
          ? {
              materialId: '',
              itemName: firstJob.partName || '',
              size: firstJob.materialGrade || '',
              qty: Number(firstJob.completedQty || firstJob.quantity || 1),
              unit: 'NOS',
              rate: Number(firstJob.ratePerPiece || 0),
              _autoFromJob: true
            }
          : createEmptyDcItem()
      ]
    });
    setShowModal(true);
  };

  const openEditModal = (d) => {
    const cust = customers.find((c) => c.id === d.customerId);
    const job = jobs.find((j) => j.id === d.jobId);
    setEditingDcId(d.id);
    resetImportStatus();
    const loadedItems = getEffectiveDcItems(d, job);
    setForm({
      jobId: d.jobId || d.jobReference || '',
      customerId: d.customerId || '',
      customerName: cust?.companyName || d.customerName || '',
      transporter: d.transporter || '',
      vehicleNumber: d.vehicleNumber || '',
      ewayBillNumber: d.ewayBillNumber || '',
      notes: d.notes || '',
      items: loadedItems.length > 0 ? loadedItems : [createEmptyDcItem()]
    });
    setShowModal(true);
  };

  const editingDcObj = editingDcId ? dispatches.find((d) => d.id === editingDcId) : null;

  const updateItemRow = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch, _autoFromJob: false } : it))
    }));
  };

  const savedDispatchItemOptions = useMemo(
    () => buildDispatchItemOptions({ dispatches, materials }),
    [dispatches, materials]
  );

  const applySavedDispatchItem = (idx, data) => {
    if (!data) return;
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) =>
        i === idx
          ? {
              ...it,
              materialId: data.materialId ?? it.materialId,
              itemName: data.itemName || it.itemName,
              size: data.size ?? it.size,
              unit: data.unit ?? it.unit,
              rate: Number(data.rate ?? it.rate ?? 0),
              _autoFromJob: false
            }
          : it
      )
    }));
  };

  const removeItemRow = (idx) => {
    setForm((prev) => {
      if (prev.items.length <= 1) return prev;
      return { ...prev, items: prev.items.filter((_, i) => i !== idx) };
    });
  };

  const handleUploadFile = async (file) => {
    if (!file || importingFile) return;
    setImportError('');
    setImportSummary('');
    setImportingFile(true);
    try {
      const parsed = await parseDispatchUploadFile(file, { materials, backendConnected });
      setForm((prev) => {
        const activeExisting = prev.items.filter(
          (it) => !it._autoFromJob && String(it.itemName || '').trim() !== ''
        );
        const merged =
          replaceOnUpload || activeExisting.length === 0
            ? parsed.items
            : [...activeExisting, ...parsed.items];
        return {
          ...prev,
          items: merged.length > 0 ? merged : [createEmptyDcItem()]
        };
      });
      const msg = `Added ${parsed.items.length} item(s) from ${parsed.fileName} (${parsed.fileType}).`;
      setImportSummary(msg);
      addToast(msg, 'success');
    } catch (err) {
      const msg = err?.message || 'Could not extract items from uploaded file.';
      setImportError(msg);
      addToast(msg, 'error');
    } finally {
      setImportingFile(false);
    }
  };

  const totalItemQty = useMemo(
    () => form.items.reduce((sum, it) => sum + Number(it.qty || 0), 0),
    [form.items]
  );
  const totalEstValue = useMemo(
    () => form.items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0), 0),
    [form.items]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const jobId = String(form.jobId || '').trim();
    if (!jobId) {
      addToast('Please select or enter a Job Order / Reference.', 'warning');
      return;
    }

    const cleanItems = form.items
      .map((it) => ({
        materialId: String(it.materialId || '').trim(),
        itemName: String(it.itemName || '').trim(),
        size: String(it.size || '').trim(),
        qty: Number(it.qty || 0),
        unit: String(it.unit || 'NOS').trim() || 'NOS',
        rate: Number(it.rate || 0)
      }))
      .filter((it) => it.itemName.length > 0);

    if (cleanItems.length === 0) {
      addToast('Please add at least one item to the delivery challan.', 'warning');
      return;
    }
    const invalidQtyItem = cleanItems.find((it) => !Number.isFinite(it.qty) || it.qty <= 0);
    if (invalidQtyItem) {
      addToast(`Quantity must be greater than zero for "${invalidQtyItem.itemName}".`, 'warning');
      return;
    }

    const dispatchQty = cleanItems.reduce((sum, it) => sum + it.qty, 0);
    const job = jobs.find((x) => x.id === jobId || x.jobNumber === jobId);
    const matchedCust = customers.find(
      (c) =>
        c.id === form.customerId ||
        c.companyName.trim().toLowerCase() === String(form.customerName || '').trim().toLowerCase()
    );
    setSaving(true);
    try {
      const payload = {
        ...form,
        items: cleanItems,
        dispatchQty,
        jobId: job ? job.id : jobId,
        customerId: job?.customerId || matchedCust?.id || '',
        customerName: matchedCust ? '' : String(form.customerName || '').trim()
      };
      const saved = editingDcId
        ? await updateDispatch(editingDcId, payload)
        : await addDispatch(payload);
      if (saved) {
        setShowModal(false);
        setEditingDcId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Material Dispatch &amp; Site Challans</h1>
          <p className="page-subtitle">
            Generate multi-item site delivery challans manually or from uploaded Excel/PDF lists with transporter &amp; E-Way bill tracking
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
          >
            <Icon name="plus" size={16} /> Create Site Delivery Challan
          </button>
        </div>
      </div>

      <div className="card table-wrap no-print">
        <table className="table">
          <thead>
            <tr>
              <th>Dispatch # / Challan</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Job # &amp; Dispatched Items</th>
              <th className="text-right">Qty</th>
              <th>Transporter &amp; Vehicle</th>
              <th>E-Way Bill</th>
              <th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {dispatches.map((d) => {
              const cust = customers.find((c) => c.id === d.customerId);
              const job = jobs.find((j) => j.id === d.jobId);
              const dcItems = Array.isArray(d.items) && d.items.length > 0 ? d.items : [];
              const totalQty =
                dcItems.length > 0
                  ? dcItems.reduce((sum, it) => sum + Number(it.qty || 0), 0)
                  : Number(d.dispatchQty || 0);
              return (
                <tr
                  key={d.id}
                  className="clickable-row"
                  onClick={(e) => {
                    if (shouldIgnoreRowClick(e)) return;
                    const effectiveItems = getEffectiveDcItems(d, job);
                    const totalEst = effectiveItems.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
                    setRowDetail({
                      title: `Delivery Challan Details — ${d.challanNumber}`,
                      subtitle: `${d.dispatchNumber} · ${formatDate(d.date)}`,
                      fields: [
                        { label: 'Dispatch #', value: d.dispatchNumber, mono: true },
                        { label: 'Challan #', value: d.challanNumber, mono: true },
                        { label: 'Date', value: formatDate(d.date), mono: true },
                        { label: 'Customer / Consignee', value: cust?.companyName || d.customerName },
                        { label: 'Job Order / Ref', value: d.jobId || d.jobReference, mono: true },
                        { label: 'Total Quantity', value: String(totalQty), mono: true },
                        { label: 'Transporter / Courier', value: d.transporter },
                        { label: 'Vehicle Number', value: d.vehicleNumber, mono: true },
                        { label: 'E-Way Bill Ref', value: d.ewayBillNumber || 'N/A', mono: true },
                        { label: 'Estimated Value', value: formatINRDecimal(totalEst), mono: true, color: 'var(--accent)' }
                      ],
                      itemsTitle: `Dispatched Material Items (${effectiveItems.length})`,
                      itemColumns: [
                        { key: 'itemName', label: 'Material / Description' },
                        { key: 'size', label: 'Size / Model', mono: true },
                        { key: 'qty', label: 'Qty', align: 'right', mono: true, render: (r) => `${r.qty} ${r.unit || 'NOS'}` },
                        { key: 'rate', label: 'Rate', align: 'right', mono: true, render: (r) => formatINRDecimal(r.rate) },
                        { key: 'amount', label: 'Amount', align: 'right', mono: true, render: (r) => formatINRDecimal(Number(r.qty || 0) * Number(r.rate || 0)) }
                      ],
                      items: effectiveItems,
                      notes: d.notes,
                      actions: [
                        { label: 'Edit Challan', variant: 'secondary', onClick: () => openEditModal(d) },
                        { label: 'Open Challan PDF', variant: 'primary', onClick: () => setPreviewDc(d) }
                      ]
                    });
                  }}
                >
                  <td>
                    <div className="mono" style={{ fontWeight: 700 }}>{d.dispatchNumber}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.challanNumber}</div>
                  </td>
                  <td className="mono">{formatDate(d.date)}</td>
                  <td style={{ fontWeight: 600 }}>{cust?.companyName || d.customerName || '—'}</td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="mono">{d.jobId || d.jobReference}</span>
                      {dcItems.length > 1 && (
                        <span className="badge badge-cyan" style={{ fontSize: 10 }}>
                          {dcItems.length} items
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {dcItems.length > 0
                        ? dcItems.map((it) => `${it.itemName} × ${it.qty}`).join(' · ')
                        : job?.partName || (d.jobReference ? 'Manual Dispatch' : '')}
                    </div>
                  </td>
                  <td className="text-right mono" style={{ fontWeight: 600 }}>{totalQty}</td>
                  <td>
                    <div>{d.transporter}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.vehicleNumber}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>{d.ewayBillNumber || 'N/A'}</td>
                  <td className="text-right">
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditModal(d)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewDc(d)}>
                        Challan PDF
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(d)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {dispatches.length === 0 && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                  No delivery challans recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <Modal
          large
          title={editingDcId ? `Edit Delivery Challan — ${editingDcObj?.challanNumber || editingDcId}` : 'Create Dispatch & Delivery Challan'}
          onClose={() => {
            setShowModal(false);
            setEditingDcId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowModal(false);
                  setEditingDcId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="dc-form" className="btn btn-primary" disabled={saving || importingFile}>
                {saving ? 'Saving...' : editingDcId ? 'Save Changes' : 'Record Dispatch'}
              </button>
            </>
          }
        >
          <form id="dc-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Select or Enter Job Order / Reference *</label>
              <ComboInput
                required
                value={form.jobId}
                onChange={handleJobChange}
                options={jobs.map((j) => ({
                  value: j.id,
                  label: `${j.jobNumber} — ${j.partName} (Completed: ${j.completedQty}/${j.quantity})`
                }))}
                placeholder="Select job order or type custom reference..."
                ariaLabel="Toggle Job Order options"
              />
            </div>

            {!jobs.some((j) => j.id === form.jobId || j.jobNumber === form.jobId) && (
              <div className="form-group full">
                <label className="form-label">Customer / Consignee</label>
                <ComboInput
                  value={form.customerName}
                  onChange={(val) => {
                    const matched = customers.find((c) => c.id === val || c.companyName === val);
                    setForm((prev) => ({
                      ...prev,
                      customerId: matched?.id || '',
                      customerName: matched ? matched.companyName : val
                    }));
                  }}
                  options={customers.map((c) => ({
                    value: c.id,
                    label: `${c.companyName} (${c.state || 'N/A'})`
                  }))}
                  placeholder="Select existing customer or enter consignee name..."
                  ariaLabel="Toggle Customer options"
                />
              </div>
            )}

            {/* Excel / PDF Multi-Item Upload Box */}
            <div className="form-group full">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.pdf"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadFile(f);
                  e.target.value = '';
                }}
              />
              <div
                className={`dc-upload-box ${dragActive ? 'drag-active' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer?.files?.[0];
                  if (dropped) handleUploadFile(dropped);
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Icon name="download" size={15} /> Import Items from Excel or PDF
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Upload <strong>.xlsx</strong>, <strong>.xls</strong>, <strong>.csv</strong>, or digital <strong>.pdf</strong> — all detected items are added automatically.
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, marginTop: 6, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                    <input
                      type="checkbox"
                      checked={replaceOnUpload}
                      onChange={(e) => setReplaceOnUpload(e.target.checked)}
                    />
                    Replace existing items on upload (unchecked adds all items to list)
                  </label>
                </div>
                <button
                  type="button"
                  className="btn btn-outline-accent btn-sm"
                  disabled={importingFile}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Icon name="plus" size={14} /> {importingFile ? 'Extracting...' : 'Upload Excel / PDF'}
                </button>
              </div>
              {importError && (
                <div
                  role="alert"
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--rose-soft)',
                    border: '1px solid rgba(244, 63, 94, 0.35)',
                    color: 'var(--rose)',
                    fontSize: 12
                  }}
                >
                  {importError}
                </div>
              )}
              {importSummary && !importError && (
                <div
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--emerald-soft)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    color: 'var(--emerald)',
                    fontSize: 12,
                    fontWeight: 600
                  }}
                >
                  {importSummary}
                </div>
              )}
            </div>

            {/* Multi-Item Dispatch Line Builder */}
            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Dispatched Items ({form.items.length}) *
                </label>
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  {form.items.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setForm((p) => ({ ...p, items: [createEmptyDcItem()] }))}
                    >
                      Clear Items
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setForm((p) => ({ ...p, items: [...p.items, createEmptyDcItem()] }))}
                  >
                    + Add Item
                  </button>
                </div>
              </div>

              {savedDispatchItemOptions.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Tip: Select any previously dispatched item or catalog material from the Item / Description dropdown, or enter a new item manually.
                </div>
              )}

              <div className="dc-line-grid line-grid-header" style={{ marginBottom: 4 }}>
                <span>Material Master</span>
                <span>Item / Description *</span>
                <span>Size / Spec</span>
                <span>Qty *</span>
                <span>Unit</span>
                <span>Rate (₹)</span>
                <span />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {form.items.map((it, idx) => (
                  <div key={idx} className="dc-line-grid">
                    <select
                      className="select"
                      value={it.materialId}
                      onChange={(e) => {
                        const matId = e.target.value;
                        const mat = materials.find((m) => m.id === matId);
                        updateItemRow(idx, {
                          materialId: matId,
                          itemName: mat ? mat.name : it.itemName,
                          size: mat ? mat.size : it.size,
                          unit: mat ? mat.uom || 'NOS' : it.unit,
                          rate: mat ? Number(mat.purchasePrice || 0) : it.rate
                        });
                      }}
                    >
                      <option value="">Manual / Custom</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.size})
                        </option>
                      ))}
                    </select>
                    <ComboInput
                      required
                      wideMenu
                      filterOnType
                      placeholder="Item / material name *"
                      value={it.itemName}
                      onChange={(val) => updateItemRow(idx, { itemName: val })}
                      onSelectOption={(opt) => applySavedDispatchItem(idx, opt.data)}
                      options={savedDispatchItemOptions}
                      ariaLabel="Toggle Dispatch Item options"
                    />
                    <input
                      className="input"
                      placeholder="Size / Spec"
                      value={it.size}
                      onChange={(e) => updateItemRow(idx, { size: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      className="input mono"
                      placeholder="Qty"
                      value={it.qty}
                      onChange={(e) => updateItemRow(idx, { qty: e.target.value })}
                    />
                    <input
                      className="input"
                      placeholder="Unit"
                      value={it.unit}
                      onChange={(e) => updateItemRow(idx, { unit: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="input mono"
                      placeholder="Rate ₹"
                      value={it.rate}
                      onChange={(e) => updateItemRow(idx, { rate: e.target.value })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={form.items.length <= 1}
                      onClick={() => removeItemRow(idx)}
                      title="Remove item"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 13 }}>
                <span>Total Line Items: <strong className="mono">{form.items.length}</strong></span>
                <span>Total Dispatch Qty: <strong className="mono" style={{ color: 'var(--accent)' }}>{totalItemQty}</strong></span>
                <span>
                  Approx Value: <strong className="mono">{formatINRDecimal(totalEstValue)}</strong>
                  {totalEstValue > 50000 && (
                    <span className="badge badge-amber" style={{ marginLeft: 8, fontSize: 10.5 }}>
                      E-Way Bill Required
                    </span>
                  )}
                </span>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Transporter / Courier *</label>
              <input className="input" required value={form.transporter} onChange={(e) => setForm({ ...form, transporter: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Vehicle Number</label>
              <input className="input mono" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })} />
            </div>
            <div className="form-group">
              <label className="form-label">E-Way Bill Reference</label>
              <input className="input mono" value={form.ewayBillNumber} onChange={(e) => setForm({ ...form, ewayBillNumber: e.target.value })} placeholder="Required if value > ₹50,000" />
            </div>
            <div className="form-group">
              <label className="form-label">Packaging &amp; Delivery Notes</label>
              <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {previewDc && (
        <Modal
          large
          printable
          printTitle={previewDc.challanNumber || previewDc.dispatchNumber}
          title={`Delivery Challan — ${previewDc.challanNumber}`}
          onClose={() => setPreviewDc(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewDc;
                  setPreviewDc(null);
                  openEditModal(target);
                }}
              >
                Edit Challan
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const cust = customers.find((c) => c.id === previewDc.customerId);
                  const job = jobs.find((j) => j.id === previewDc.jobId);
                  const share = buildChallanShare({ dc: previewDc, customer: cust, job });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const cust = customers.find((c) => c.id === previewDc.customerId);
                  const job = jobs.find((j) => j.id === previewDc.jobId);
                  const share = buildChallanShare({ dc: previewDc, customer: cust, job });
                  setWaDocTarget({
                    documentType: 'Delivery Challan',
                    documentNumber: previewDc.challanNumber,
                    documentId: previewDc.id,
                    recipientName: cust?.companyName || previewDc.customerName || 'Customer',
                    phone: share.phone,
                    fileName: share.fileName,
                    caption: share.subject
                  });
                }}
              >
                <Icon name="message" size={15} /> WhatsApp
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Icon name="printer" size={15} /> Print Challan
              </button>
            </>
          }
        >
          {(() => {
            const cust = customers.find((c) => c.id === previewDc.customerId);
            const job = jobs.find((j) => j.id === previewDc.jobId);
            const dcItems = getEffectiveDcItems(previewDc, job);
            const totalQty = dcItems.reduce((sum, it) => sum + Number(it.qty || 0), 0);
            const totalVal = dcItems.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0), 0);
            return (
              <div className="print-doc print-area">
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0f172a', paddingBottom: 12 }}>
                  <div>
                    <BrandLogo variant="print" />
                    <div style={{ fontSize: 11.5, marginTop: 4 }}>{COMPANY_INFO.address}</div>
                    <div style={{ fontSize: 11.5 }}>GSTIN: <span className="mono">{COMPANY_INFO.gstin}</span> · M: {COMPANY_INFO.phones}</div>
                  </div>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <h3 style={{ margin: 0, color: '#0369a1' }}>DELIVERY CHALLAN</h3>
                    <div className="mono">{previewDc.challanNumber} ({previewDc.dispatchNumber})</div>
                    <div style={{ fontSize: 12 }}>Date: {formatDate(previewDc.date)}</div>
                  </div>
                </div>
                <div style={{ marginTop: 14, fontSize: 13 }}>
                  <strong>Consignee: {cust?.companyName || previewDc.customerName || '—'}</strong>
                  {cust?.address && <div>{cust.address}</div>}
                  <div>
                    <strong>Job / Ref:</strong> <span className="mono">{previewDc.jobId || previewDc.jobReference || '—'}</span>
                    {job?.partName ? ` (${job.partName})` : ''}
                  </div>
                  <div>
                    {cust?.gstNumber ? `GSTIN: ${cust.gstNumber} | ` : ''}
                    Transporter: {previewDc.transporter}
                    {previewDc.vehicleNumber ? ` (${previewDc.vehicleNumber})` : ''}
                  </div>
                  <div>E-Way Bill: {previewDc.ewayBillNumber || 'N/A'}</div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 42 }}>Sr</th>
                      <th>Material / Item Description</th>
                      <th>Size / Spec</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th>Unit</th>
                      <th style={{ textAlign: 'right' }}>Approx Rate</th>
                      <th style={{ textAlign: 'right' }}>Approx Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dcItems.map((it, idx) => {
                      const lineVal = Number(it.qty || 0) * Number(it.rate || 0);
                      return (
                        <tr key={idx}>
                          <td className="mono">{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{it.itemName}</td>
                          <td>{it.size || '—'}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{it.qty}</td>
                          <td>{it.unit || 'NOS'}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINR(it.rate)}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINR(lineVal)}</td>
                        </tr>
                      );
                    })}
                    <tr style={{ fontWeight: 700, background: '#f8fafc' }}>
                      <td colSpan={3} style={{ textAlign: 'right' }}>TOTAL ({dcItems.length} items)</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{totalQty}</td>
                      <td />
                      <td />
                      <td className="mono" style={{ textAlign: 'right' }}>{formatINR(totalVal)}</td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 12 }}><strong>Notes:</strong> {previewDc.notes || 'HVAC equipment & piping dispatched to site in good condition.'}</div>
              </div>
            );
          })()}
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title={`Delete Challan — ${deleteTarget.challanNumber}`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingDc}
                onClick={async () => {
                  if (deletingDc) return;
                  setDeletingDc(true);
                  try {
                    const ok = await deleteDispatch(deleteTarget.id);
                    if (ok) {
                      if (previewDc?.id === deleteTarget.id) setPreviewDc(null);
                      setDeleteTarget(null);
                    }
                  } finally {
                    setDeletingDc(false);
                  }
                }}
              >
                {deletingDc ? 'Deleting...' : 'Delete Challan'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Are you sure you want to permanently delete delivery challan{' '}
            <strong className="mono">{deleteTarget.challanNumber}</strong> ({deleteTarget.dispatchNumber})?
            This action cannot be undone.
          </p>
        </Modal>
      )}

      <SendDocumentWhatsAppModal target={waDocTarget} onClose={() => setWaDocTarget(null)} />
      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
