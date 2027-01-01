import React, { useEffect, useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from './Icons';
import { Modal } from './Modal';
import { ComboInput } from './ComboInput';
import { RowDetailModal, shouldIgnoreRowClick } from './RowDetailModal';
import { SendDocumentWhatsAppModal } from './SendDocumentWhatsAppModal';
import {
  COMPANY_INFO,
  formatDate,
  formatINRDecimal,
  todayISO
} from '../utils/formatters';
import { buildEwayBillItemOptions } from '../utils/savedItemOptions';
import { buildEwayBillShare, openEmailShare } from '../utils/shareDocument';

const EWB_STATUSES = ['Active', 'Draft', 'Extended', 'Delivered', 'Cancelled'];
const EWB_SUBTYPES = ['Supply', 'Job Work', 'SKD/CKD/Lots', 'Recipient Not Known', 'For Own Use', 'Others'];
const EWB_TRANSACTION_TYPES = ['Regular', 'Bill To - Ship To', 'Bill From - Dispatch From', 'Combination of 2 and 3'];
const EWB_DOC_TYPES = ['Tax Invoice', 'Delivery Challan', 'Bill of Supply', 'Credit Note', 'Others'];
const TRANSPORT_MODES = ['Road', 'Rail', 'Air', 'Ship'];

function createEmptyEwbItem() {
  return { description: '', hsn: '8415', qty: 1, unit: 'NOS', rate: 0 };
}

function formatSlashDate(isoStr) {
  if (!isoStr) return '—';
  const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return formatDate(isoStr);
}

function nowEnteredDateTime() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hh = d.getHours();
  const ampm = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${String(hh).padStart(2, '0')}:${min} ${ampm}`;
}

function addDaysISO(isoDate, days) {
  const base = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return todayISO();
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

function computeSuggestedValidityDays(distanceKm, vehicleType) {
  const d = Number(distanceKm || 0);
  if (!(d > 0)) return 1;
  const step = vehicleType === 'Over Dimensional Cargo (ODC)' ? 20 : 200;
  return Math.max(1, Math.ceil(d / step));
}

function computeEwayTotals(ewbObj) {
  const list = Array.isArray(ewbObj?.items) ? ewbObj.items : [];
  const taxable = Math.round(list.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0) * 100) / 100;
  const rate = Number(ewbObj?.gstRate ?? 18);
  const rawTax = Math.round(taxable * rate) / 100;
  const fromS = String(ewbObj?.fromState || 'GUJARAT').trim().toLowerCase();
  const toS = String(ewbObj?.toState || 'GUJARAT').trim().toLowerCase();
  const isIntraState = fromS === toS;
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
  const grandTotal = Math.round((taxable + totalTax) * 100) / 100;
  return {
    taxable,
    isIntraState,
    cgstRate: isIntraState ? rate / 2 : 0,
    sgstRate: isIntraState ? rate / 2 : 0,
    igstRate: isIntraState ? 0 : rate,
    cgst,
    sgst,
    igst,
    totalTax,
    grandTotal
  };
}

function computeHsnSummaryLabel(ewbObj) {
  if (String(ewbObj?.hsnOverride || '').trim()) return String(ewbObj.hsnOverride).trim();
  const uniqueHsns = Array.from(
    new Set((ewbObj?.items || []).map((it) => String(it.hsn || '').trim()).filter(Boolean))
  );
  if (uniqueHsns.length === 0) return '—';
  if (uniqueHsns.length === 1) return uniqueHsns[0];
  return `${uniqueHsns[0]} - ( +${uniqueHsns.length - 1} )`;
}

function computeValidFromLabel(ewbObj) {
  if (String(ewbObj?.validFrom || '').trim()) return String(ewbObj.validFrom).trim();
  const hasPartB = Boolean(String(ewbObj?.vehicleNumber || '').trim() || String(ewbObj?.transporterDocNo || '').trim());
  const distTag = `[${Number(ewbObj?.distanceKm || 0)}Kms]`;
  if (!hasPartB) return `Not Valid for Movement as Part B is not entered ${distTag}`;
  const start = formatSlashDate(ewbObj?.date);
  const end = ewbObj?.validUpto ? formatSlashDate(ewbObj.validUpto) : '—';
  return `${start} to ${end} ${distTag}`;
}

function formatPlaceLine(address, state, pincode) {
  const cleanAddr = String(address || '').trim();
  const cleanState = String(state || '').trim().toUpperCase();
  const cleanPin = String(pincode || '').trim();
  const statePin = [cleanState, cleanPin].filter(Boolean).join('-');
  return [cleanAddr, statePin].filter(Boolean).join(', ') || '—';
}

function formatTransporterLine(ewbObj) {
  const tid = String(ewbObj?.transporterId || '').trim();
  const tname = String(ewbObj?.transporterName || '').trim();
  return [tid, tname].filter(Boolean).join(' & ') || '—';
}

function buildInitialEwbForm() {
  const today = todayISO();
  return {
    sourceRef: '',
    portalEwbNo: '',
    enteredAt: nowEnteredDateTime(),
    enteredBy: `${COMPANY_INFO.gstin} - AKSHAY RAJENDRAKUMAR BAROT`,
    date: today,
    validFrom: '',
    validUpto: addDaysISO(today, 1),
    portal: '1',
    supplyType: 'Outward',
    subType: 'Supply',
    transactionType: 'Bill To - Ship To',
    docType: 'Tax Invoice',
    docNumber: '',
    docDate: today,
    invoiceId: '',
    dispatchId: '',
    customerId: '',
    fromName: COMPANY_INFO.displayName,
    fromGstin: COMPANY_INFO.gstin,
    fromAddress: 'Ahmedabad',
    fromState: 'GUJARAT',
    fromPincode: '382330',
    toName: '',
    toGstin: '',
    toAddress: '',
    toState: 'GUJARAT',
    toPincode: '',
    hsnOverride: '',
    gstRate: 18,
    transportMode: 'Road',
    vehicleType: 'Regular',
    vehicleNumber: '',
    transporterName: '',
    transporterId: '',
    transporterDocNo: '',
    transporterDocDate: today,
    distanceKm: 0,
    status: 'Active',
    notes: '',
    items: [createEmptyEwbItem()]
  };
}

export function EwayBillTab({ openSignal }) {
  const {
    ewayBills,
    computed,
    customers,
    dispatches,
    quotations,
    addEwayBill,
    updateEwayBill,
    updateEwayBillStatus,
    deleteEwayBill,
    addToast
  } = useErp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(buildInitialEwbForm);
  const [previewEwb, setPreviewEwb] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [waDocTarget, setWaDocTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const savedItemOptions = useMemo(
    () =>
      buildEwayBillItemOptions({
        ewayBills,
        invoices: computed.invoiceDetails,
        dispatches,
        quotations
      }),
    [ewayBills, computed.invoiceDetails, dispatches, quotations]
  );

  const applySourceLink = (sourceKey, baseForm = null) => {
    const updateTarget = baseForm || form;
    if (!sourceKey) {
      setForm({ ...updateTarget, sourceRef: '', invoiceId: '', dispatchId: '' });
      return;
    }
    if (sourceKey.startsWith('INV:')) {
      const invId = sourceKey.slice(4);
      const inv = computed.invoiceDetails.find((i) => i.id === invId);
      if (!inv) return;
      const cust = customers.find((c) => c.id === inv.customerId) || inv.customer;
      const itemsList =
        Array.isArray(inv.items) && inv.items.length > 0
          ? inv.items.map((it) => ({
              description: it.description || '',
              hsn: it.hsn || '8415',
              qty: Number(it.qty || 1),
              unit: it.unit || 'NOS',
              rate: Number(it.rate || 0)
            }))
          : [{ description: inv.description || 'HVAC Equipment', hsn: '8415', qty: Number(inv.quantity || 1), unit: 'NOS', rate: Number(inv.rate || 0) }];
      setForm({
        ...updateTarget,
        sourceRef: sourceKey,
        invoiceId: inv.id,
        dispatchId: '',
        docType: inv.docType === 'Proforma' ? 'Proforma Invoice' : 'Tax Invoice',
        docNumber: inv.invoiceNumber,
        docDate: inv.date || todayISO(),
        customerId: cust?.id || '',
        toName: cust?.companyName || '',
        toGstin: cust?.gstNumber || '',
        toAddress: cust?.address || '',
        toState: String(inv.placeOfSupply || cust?.state || 'GUJARAT').toUpperCase(),
        gstRate: Number(inv.gstRate ?? 18),
        items: itemsList
      });
      if (!baseForm) addToast(`Loaded consignee & ${itemsList.length} item(s) from ${inv.invoiceNumber}`, 'info');
      return;
    }
    if (sourceKey.startsWith('DC:')) {
      const dcId = sourceKey.slice(3);
      const dc = dispatches.find((d) => d.id === dcId);
      if (!dc) return;
      const cust = customers.find((c) => c.id === dc.customerId);
      const dcItems =
        Array.isArray(dc.items) && dc.items.length > 0
          ? dc.items.map((it) => ({
              description: it.itemName || it.description || 'HVAC Material',
              hsn: '8415',
              qty: Number(it.qty || 1),
              unit: it.unit || 'NOS',
              rate: Number(it.rate || 0)
            }))
          : [{ description: dc.jobReference || 'HVAC Dispatch', hsn: '8415', qty: Number(dc.dispatchQty || 1), unit: 'NOS', rate: 0 }];
      setForm({
        ...updateTarget,
        sourceRef: sourceKey,
        dispatchId: dc.id,
        invoiceId: '',
        portalEwbNo: dc.ewayBillNumber || updateTarget.portalEwbNo,
        docType: 'Delivery Challan',
        docNumber: dc.challanNumber,
        docDate: dc.date || todayISO(),
        customerId: cust?.id || '',
        toName: cust?.companyName || dc.customerName || '',
        toGstin: cust?.gstNumber || '',
        toAddress: cust?.address || '',
        toState: String(cust?.state || 'GUJARAT').toUpperCase(),
        transporterName: dc.transporter || '',
        vehicleNumber: dc.vehicleNumber || '',
        items: dcItems
      });
      if (!baseForm) addToast(`Loaded transport & ${dcItems.length} item(s) from ${dc.challanNumber}`, 'info');
    }
  };

  const openCreateModal = (sourceKey = '') => {
    const base = buildInitialEwbForm();
    const defCust = customers[0];
    if (defCust && !sourceKey) {
      base.customerId = defCust.id;
      base.toName = defCust.companyName || '';
      base.toGstin = defCust.gstNumber || '';
      base.toAddress = defCust.address || '';
      base.toState = String(defCust.state || 'GUJARAT').toUpperCase();
    }
    setEditingId(null);
    setForm(base);
    if (sourceKey) applySourceLink(sourceKey, base);
    setShowModal(true);
  };

  useEffect(() => {
    if (openSignal?.ts) {
      openCreateModal(openSignal.sourceKey || '');
    }
  }, [openSignal]);

  const openEditModal = (ewb) => {
    setEditingId(ewb.id);
    setForm({
      sourceRef: ewb.invoiceId ? `INV:${ewb.invoiceId}` : ewb.dispatchId ? `DC:${ewb.dispatchId}` : '',
      portalEwbNo: ewb.portalEwbNo || '',
      enteredAt: ewb.enteredAt || nowEnteredDateTime(),
      enteredBy: ewb.enteredBy || `${COMPANY_INFO.gstin} - AKSHAY RAJENDRAKUMAR BAROT`,
      date: ewb.date || todayISO(),
      validFrom: ewb.validFrom || '',
      validUpto: ewb.validUpto || addDaysISO(ewb.date || todayISO(), 1),
      portal: ewb.portal || '1',
      supplyType: ewb.supplyType || 'Outward',
      subType: ewb.subType || 'Supply',
      transactionType: ewb.transactionType || 'Bill To - Ship To',
      docType: ewb.docType || 'Tax Invoice',
      docNumber: ewb.docNumber || '',
      docDate: ewb.docDate || todayISO(),
      invoiceId: ewb.invoiceId || '',
      dispatchId: ewb.dispatchId || '',
      customerId: ewb.customerId || '',
      fromName: ewb.fromName || COMPANY_INFO.displayName,
      fromGstin: ewb.fromGstin || COMPANY_INFO.gstin,
      fromAddress: ewb.fromAddress || 'Ahmedabad',
      fromState: ewb.fromState || 'GUJARAT',
      fromPincode: ewb.fromPincode || '382330',
      toName: ewb.toName || '',
      toGstin: ewb.toGstin || '',
      toAddress: ewb.toAddress || '',
      toState: ewb.toState || 'GUJARAT',
      toPincode: ewb.toPincode || '',
      hsnOverride: ewb.hsnOverride || '',
      gstRate: Number(ewb.gstRate ?? 18),
      transportMode: ewb.transportMode || 'Road',
      vehicleType: ewb.vehicleType || 'Regular',
      vehicleNumber: ewb.vehicleNumber || '',
      transporterName: ewb.transporterName || '',
      transporterId: ewb.transporterId || '',
      transporterDocNo: ewb.transporterDocNo || '',
      transporterDocDate: ewb.transporterDocDate || '',
      distanceKm: Number(ewb.distanceKm || 0),
      status: ewb.status || 'Active',
      notes: ewb.notes || '',
      items:
        Array.isArray(ewb.items) && ewb.items.length > 0
          ? ewb.items.map((it) => ({
              description: it.description || '',
              hsn: it.hsn || '8415',
              qty: Number(it.qty || 1),
              unit: it.unit || 'NOS',
              rate: Number(it.rate || 0)
            }))
          : [createEmptyEwbItem()]
    });
    setShowModal(true);
  };

  const updateLine = (idx, patch) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (ewayBills || []).filter((ewb) => {
      if (statusFilter !== 'All' && ewb.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(ewb.ewbNumber || '').toLowerCase().includes(q) ||
        String(ewb.portalEwbNo || '').toLowerCase().includes(q) ||
        String(ewb.docNumber || '').toLowerCase().includes(q) ||
        String(ewb.toName || '').toLowerCase().includes(q) ||
        String(ewb.vehicleNumber || '').toLowerCase().includes(q) ||
        String(ewb.transporterName || '').toLowerCase().includes(q) ||
        String(ewb.transporterId || '').toLowerCase().includes(q)
      );
    });
  }, [ewayBills, search, statusFilter]);

  const formTotals = computeEwayTotals(form);
  const editingObj = editingId ? ewayBills.find((e) => e.id === editingId) : null;
  const previewTotals = previewEwb ? computeEwayTotals(previewEwb) : null;
  const previewCustomer = previewEwb ? customers.find((c) => c.id === previewEwb.customerId) : null;

  return (
    <div>
      <div className="card no-print">
        <div className="toolbar">
          <input
            className="input"
            style={{ minWidth: 240, flex: 1 }}
            placeholder="Search Unique EWB #, Doc #, Consignee, Transporter or Vehicle #..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">Status: All</option>
            {EWB_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" onClick={() => openCreateModal('')}>
            <Icon name="plus" size={16} /> Create E-Way Bill
          </button>
        </div>

        <div className="table-wrap">
          <table className="table table-compact">
            <thead>
              <tr>
                <th>Unique No. / Ref</th>
                <th>Doc &amp; Date</th>
                <th>Consignee &amp; Place</th>
                <th>Reason &amp; Transporter</th>
                <th className="text-right">Value</th>
                <th>HSN / Valid From</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ewb) => {
                const tot = computeEwayTotals(ewb);
                const hsnSummary = computeHsnSummaryLabel(ewb);
                const validFromTxt = computeValidFromLabel(ewb);
                return (
                  <tr
                    key={ewb.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Part - A Slip — ${ewb.portalEwbNo || ewb.ewbNumber}`,
                        subtitle: `${ewb.toName} · ${ewb.supplyType} - ${ewb.subType}`,
                        badge: ewb.status,
                        fields: [
                          { label: 'Unique No.', value: ewb.portalEwbNo || ewb.ewbNumber, mono: true },
                          { label: 'ERP Ref #', value: ewb.ewbNumber, mono: true },
                          { label: 'Entered Date', value: ewb.enteredAt || formatSlashDate(ewb.date), mono: true },
                          { label: 'Entered By', value: ewb.enteredBy || `${ewb.fromGstin || ''} - ${ewb.fromName}` },
                          { label: 'Valid From', value: validFromTxt },
                          { label: 'Portal', value: ewb.portal || '1', mono: true },
                          { label: 'GSTIN of Supplier', value: `${ewb.fromGstin || 'URP'}, ${ewb.fromName}` },
                          { label: 'Place of Dispatch', value: formatPlaceLine(ewb.fromAddress, ewb.fromState, ewb.fromPincode) },
                          { label: 'GSTIN of Recipient', value: `${ewb.toGstin || 'URP'}, ${ewb.toName}` },
                          { label: 'Place of Delivery', value: formatPlaceLine(ewb.toAddress, ewb.toState, ewb.toPincode) },
                          { label: 'Document No. & Date', value: `${ewb.docNumber || '—'} · ${formatSlashDate(ewb.docDate || ewb.date)} (${ewb.docType})` },
                          { label: 'Transaction Type', value: ewb.transactionType || 'Bill To - Ship To' },
                          { label: 'Value of Goods', value: formatINRDecimal(tot.grandTotal), mono: true, color: 'var(--accent)' },
                          { label: 'HSN Code', value: hsnSummary, mono: true },
                          { label: 'Reason for Transportation', value: `${ewb.supplyType || 'Outward'} - ${ewb.subType || 'Supply'}` },
                          { label: 'Transporter', value: formatTransporterLine(ewb), full: true }
                        ],
                        itemsTitle: `Consignment Goods (${(ewb.items || []).length})`,
                        itemColumns: [
                          { key: 'description', label: 'Description' },
                          { key: 'hsn', label: 'HSN Code', mono: true },
                          { key: 'qty', label: 'Qty', align: 'right', mono: true, render: (r) => `${r.qty} ${r.unit || 'NOS'}` },
                          { key: 'rate', label: 'Rate', align: 'right', mono: true, render: (r) => formatINRDecimal(r.rate) },
                          { key: 'amount', label: 'Taxable', align: 'right', mono: true, render: (r) => formatINRDecimal(Number(r.qty || 0) * Number(r.rate || 0)) }
                        ],
                        items: ewb.items || [],
                        notes: ewb.notes,
                        actions: [
                          { label: 'Edit', variant: 'secondary', onClick: () => openEditModal(ewb) },
                          { label: 'Open EWB PDF', variant: 'primary', onClick: () => setPreviewEwb(ewb) }
                        ]
                      });
                    }}
                  >
                    <td>
                      <div className="mono nowrap" style={{ fontWeight: 700 }}>{ewb.portalEwbNo || ewb.ewbNumber}</div>
                      {ewb.portalEwbNo && (
                        <div className="mono nowrap" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          Ref: {ewb.ewbNumber}
                        </div>
                      )}
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Portal: {ewb.portal || '1'}</div>
                    </td>
                    <td>
                      <div className="mono nowrap" style={{ fontWeight: 600 }}>Doc #{ewb.docNumber || '—'}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {formatSlashDate(ewb.docDate || ewb.date)} · {ewb.transactionType || 'Bill To - Ship To'}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{ewb.toName}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {ewb.toGstin || 'URP'} · {formatPlaceLine(ewb.toAddress, ewb.toState, ewb.toPincode)}
                      </div>
                    </td>
                    <td>
                      <div>{ewb.supplyType} - {ewb.subType}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {formatTransporterLine(ewb)}
                      </div>
                    </td>
                    <td className="text-right mono nowrap" style={{ fontWeight: 700 }}>
                      {formatINRDecimal(tot.grandTotal)}
                      <div style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--text-muted)' }}>
                        {ewb.distanceKm || 0} Kms
                      </div>
                    </td>
                    <td style={{ fontSize: 11.5, maxWidth: 165 }}>
                      <div className="mono" style={{ fontWeight: 600 }}>{hsnSummary}</div>
                      <div style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={validFromTxt}>
                        {validFromTxt}
                      </div>
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ minWidth: 96, padding: '4px 8px', fontSize: 12 }}
                        value={ewb.status}
                        onChange={(e) => updateEwayBillStatus(ewb.id, e.target.value)}
                        aria-label={`Status for ${ewb.ewbNumber}`}
                      >
                        {EWB_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td className="text-right">
                      <div className="table-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditModal(ewb)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewEwb(ewb)}>
                          EWB PDF
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(ewb)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No E-Way Bills created yet. Click <strong>+ Create E-Way Bill</strong> to generate Part - A Slip / GST EWB-01.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit E-Way Bill Modal */}
      {showModal && (
        <Modal
          large
          title={editingId ? `Edit E-Way Bill — ${editingObj?.ewbNumber || editingId}` : 'Generate E-Way Bill / Part - A Slip'}
          onClose={() => {
            setShowModal(false);
            setEditingId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowModal(false);
                  setEditingId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="ewb-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save E-Way Bill'}
              </button>
            </>
          }
        >
          <form
            id="ewb-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              if (!String(form.toName || '').trim()) {
                addToast('Recipient / Consignee Name is required.', 'warning');
                return;
              }
              const validItems = form.items
                .map((it) => ({
                  description: String(it.description || '').trim(),
                  hsn: String(it.hsn || '8415').trim() || '8415',
                  qty: Number(it.qty || 0),
                  unit: String(it.unit || 'NOS').trim() || 'NOS',
                  rate: Number(it.rate || 0)
                }))
                .filter((it) => it.description);
              if (validItems.length === 0) {
                addToast('Add at least one consignment item with description.', 'warning');
                return;
              }
              setSaving(true);
              try {
                const payload = {
                  ...form,
                  items: validItems,
                  distanceKm: Number(form.distanceKm || 0),
                  gstRate: Number(form.gstRate ?? 18)
                };
                const saved = editingId
                  ? await updateEwayBill(editingId, payload)
                  : await addEwayBill(payload);
                if (saved) {
                  setShowModal(false);
                  setEditingId(null);
                  setPreviewEwb(saved);
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid-3"
          >
            <div className="form-group full" style={{ background: 'var(--bg-surface-2)', padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}>
              <label className="form-label">Auto-Fill from Existing Tax Invoice or Delivery Challan (Optional)</label>
              <select
                className="select"
                value={form.sourceRef}
                onChange={(e) => applySourceLink(e.target.value)}
              >
                <option value="">— Standalone / Enter E-Way Bill Details Manually —</option>
                {computed.invoiceDetails.map((inv) => (
                  <option key={`INV:${inv.id}`} value={`INV:${inv.id}`}>
                    {inv.docType}: {inv.invoiceNumber} — {inv.customer?.companyName || ''} ({formatINRDecimal(inv.grandTotal)})
                  </option>
                ))}
                {dispatches.map((dc) => (
                  <option key={`DC:${dc.id}`} value={`DC:${dc.id}`}>
                    Challan: {dc.challanNumber} — {dc.customerName || dc.jobReference || ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Slip Header Metadata */}
            <div className="form-group">
              <label className="form-label">Unique No. (12-Digit EWB No.)</label>
              <input
                className="input mono"
                placeholder="e.g. 6722 4606 0520"
                value={form.portalEwbNo}
                onChange={(e) => setForm({ ...form, portalEwbNo: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Entered Date</label>
              <input
                className="input mono"
                placeholder="29/12/2026 05:52 PM"
                value={form.enteredAt}
                onChange={(e) => setForm({ ...form, enteredAt: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Portal</label>
              <input
                className="input mono"
                placeholder="1"
                value={form.portal}
                onChange={(e) => setForm({ ...form, portal: e.target.value })}
              />
            </div>

            <div className="form-group span-2">
              <label className="form-label">Entered By</label>
              <input
                className="input"
                placeholder="24CBCPB8424N1ZN - AKSHAY RAJENDRAKUMAR BAROT"
                value={form.enteredBy}
                onChange={(e) => setForm({ ...form, enteredBy: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {EWB_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            {/* Part A Document & Transaction Type */}
            <div className="form-group">
              <label className="form-label">Document Type</label>
              <select className="select" value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })}>
                {EWB_DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Document No.</label>
              <input className="input mono" placeholder="e.g. 91 or INV-2026-001" value={form.docNumber} onChange={(e) => setForm({ ...form, docNumber: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Document Date</label>
              <input type="date" className="input" value={form.docDate} onChange={(e) => setForm({ ...form, docDate: e.target.value })} />
            </div>

            <div className="form-group">
              <label className="form-label">Transaction Type</label>
              <ComboInput
                value={form.transactionType}
                onChange={(val) => setForm({ ...form, transactionType: val })}
                options={EWB_TRANSACTION_TYPES}
                placeholder="Bill To - Ship To"
                ariaLabel="Toggle Transaction Type options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Supply Type (Reason)</label>
              <select className="select" value={form.supplyType} onChange={(e) => setForm({ ...form, supplyType: e.target.value })}>
                <option value="Outward">Outward</option>
                <option value="Inward">Inward</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Sub-Type (Reason)</label>
              <ComboInput
                value={form.subType}
                onChange={(val) => setForm({ ...form, subType: val })}
                options={EWB_SUBTYPES}
                placeholder="Supply"
                ariaLabel="Toggle Sub-Type options"
              />
            </div>

            {/* Part A: Supplier vs Recipient */}
            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ fontSize: 12.5 }}>GSTIN of Supplier &amp; Place of Dispatch</strong>
                  <input className="input mono" placeholder="Supplier GSTIN" value={form.fromGstin} onChange={(e) => setForm({ ...form, fromGstin: e.target.value.toUpperCase() })} />
                  <input className="input" placeholder="Supplier Name" value={form.fromName} onChange={(e) => setForm({ ...form, fromName: e.target.value })} />
                  <div className="ewb-place-grid">
                    <input className="input" placeholder="Dispatch City / Address" value={form.fromAddress} onChange={(e) => setForm({ ...form, fromAddress: e.target.value })} />
                    <input className="input" placeholder="State" value={form.fromState} onChange={(e) => setForm({ ...form, fromState: e.target.value.toUpperCase() })} />
                    <input className="input mono" maxLength={6} placeholder="Pin" value={form.fromPincode} onChange={(e) => setForm({ ...form, fromPincode: e.target.value.replace(/\D/g, '') })} />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ fontSize: 12.5 }}>GSTIN of Recipient &amp; Place of Delivery *</strong>
                  <input className="input mono" placeholder="Recipient GSTIN (or URP)" value={form.toGstin} onChange={(e) => setForm({ ...form, toGstin: e.target.value.toUpperCase() })} />
                  <ComboInput
                    required
                    value={form.toName}
                    onChange={(val) => setForm({ ...form, toName: val, customerId: '' })}
                    onSelectOption={(opt) => {
                      const c = opt.data;
                      if (!c) return;
                      setForm((prev) => ({
                        ...prev,
                        customerId: c.id,
                        toName: c.companyName || '',
                        toGstin: c.gstNumber || prev.toGstin,
                        toAddress: c.address || prev.toAddress,
                        toState: String(c.state || prev.toState || 'GUJARAT').toUpperCase()
                      }));
                    }}
                    options={customers.map((c) => ({
                      key: c.id,
                      value: c.companyName,
                      label: c.companyName,
                      meta: [c.state, c.gstNumber].filter(Boolean).join(' · '),
                      data: c
                    }))}
                    placeholder="Select or enter Recipient Name *"
                    ariaLabel="Toggle Consignee options"
                  />
                  <div className="ewb-place-grid">
                    <input className="input" placeholder="Delivery Place / Address" value={form.toAddress} onChange={(e) => setForm({ ...form, toAddress: e.target.value })} />
                    <input className="input" placeholder="State" value={form.toState} onChange={(e) => setForm({ ...form, toState: e.target.value.toUpperCase() })} />
                    <input className="input mono" maxLength={6} placeholder="Pin" value={form.toPincode} onChange={(e) => setForm({ ...form, toPincode: e.target.value.replace(/\D/g, '') })} />
                  </div>
                </div>
              </div>
            </div>

            {/* Consignment Line Items */}
            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Value of Goods &amp; HSN Code Items ({form.items.length}) *
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setForm((p) => ({ ...p, items: [...p.items, createEmptyEwbItem()] }))}
                >
                  + Add Item
                </button>
              </div>
              {savedItemOptions.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Tip: Pick a previously entered item from Description to auto-fill HSN, unit, and rate, or type manually.
                </div>
              )}
              <div className="inv-line-grid line-grid-header" style={{ marginBottom: 4 }}>
                <span>Description *</span>
                <span>HSN Code</span>
                <span>Qty *</span>
                <span>Unit</span>
                <span>Rate ₹</span>
                <span />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {form.items.map((it, idx) => (
                  <div key={idx} className="inv-line-grid">
                    <ComboInput
                      required
                      wideMenu
                      filterOnType
                      placeholder="Goods / HVAC Equipment Description *"
                      value={it.description}
                      onChange={(val) => updateLine(idx, { description: val })}
                      onSelectOption={(opt) => opt.data && updateLine(idx, opt.data)}
                      options={savedItemOptions}
                      ariaLabel="Toggle E-Way Bill Item options"
                    />
                    <input
                      className="input mono"
                      placeholder="HSN"
                      value={it.hsn}
                      onChange={(e) => updateLine(idx, { hsn: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      className="input mono"
                      placeholder="Qty"
                      value={it.qty}
                      onChange={(e) => updateLine(idx, { qty: e.target.value })}
                    />
                    <input
                      className="input"
                      placeholder="Unit"
                      value={it.unit}
                      onChange={(e) => updateLine(idx, { unit: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="input mono"
                      placeholder="Rate ₹"
                      value={it.rate}
                      onChange={(e) => updateLine(idx, { rate: e.target.value })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={form.items.length === 1}
                      onClick={() => setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Transporter & Part B Fields */}
            <div className="form-group">
              <label className="form-label">Transporter ID / GSTIN</label>
              <input className="input mono" placeholder="e.g. 24AABCJ1295N1ZC" value={form.transporterId} onChange={(e) => setForm({ ...form, transporterId: e.target.value.toUpperCase() })} />
            </div>
            <div className="form-group">
              <label className="form-label">Transporter Name</label>
              <input className="input" placeholder="e.g. JAMNAGAR TRANSPORTCOMPANY" value={form.transporterName} onChange={(e) => setForm({ ...form, transporterName: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Distance (Kms)</label>
              <input
                type="number"
                min="0"
                step="any"
                className="input mono"
                value={form.distanceKm}
                onChange={(e) => {
                  const km = e.target.value;
                  const days = computeSuggestedValidityDays(km, form.vehicleType);
                  setForm({ ...form, distanceKm: km, validUpto: addDaysISO(form.date, days) });
                }}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Vehicle Number (Part B)</label>
              <input className="input mono" placeholder="e.g. GJ-01-XX-1234 (optional)" value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })} />
            </div>
            <div className="form-group">
              <label className="form-label">Transport Mode / Doc No.</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 6 }}>
                <select className="select" value={form.transportMode} onChange={(e) => setForm({ ...form, transportMode: e.target.value })}>
                  {TRANSPORT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <input className="input mono" placeholder="LR / GR No." value={form.transporterDocNo} onChange={(e) => setForm({ ...form, transporterDocNo: e.target.value })} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                className="input mono"
                value={form.gstRate}
                onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">HSN Code Label Override (Optional)</label>
              <input className="input mono" placeholder="Auto e.g. 73181500 - ( +2 )" value={form.hsnOverride} onChange={(e) => setForm({ ...form, hsnOverride: e.target.value })} />
            </div>
            <div className="form-group span-2">
              <label className="form-label">Valid From Note (Optional)</label>
              <input className="input" placeholder="Auto: Not Valid for Movement as Part B is not entered [XKms]" value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} />
            </div>

            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 13 }}>
                <span>Taxable: <strong className="mono">{formatINRDecimal(formTotals.taxable)}</strong></span>
                <span>HSN Summary: <strong className="mono">{computeHsnSummaryLabel(form)}</strong></span>
                <span>
                  Value of Goods: <strong className="mono" style={{ color: 'var(--accent)' }}>{formatINRDecimal(formTotals.grandTotal)}</strong>
                  {formTotals.grandTotal >= 50000 && (
                    <span className="badge badge-amber" style={{ marginLeft: 8, fontSize: 10.5 }}>
                      Mandatory (≥ ₹50,000)
                    </span>
                  )}
                </span>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Printable Part - A Slip + Goods Summary Modal */}
      {previewEwb && previewTotals && (
        <Modal
          large
          printable
          printTitle={previewEwb.portalEwbNo || previewEwb.ewbNumber}
          title={`Part - A Slip — ${previewEwb.portalEwbNo || previewEwb.ewbNumber}`}
          onClose={() => setPreviewEwb(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewEwb;
                  setPreviewEwb(null);
                  openEditModal(target);
                }}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const share = buildEwayBillShare({ ewb: previewEwb, customer: previewCustomer, totals: previewTotals });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const share = buildEwayBillShare({ ewb: previewEwb, customer: previewCustomer, totals: previewTotals });
                  setWaDocTarget({
                    documentType: 'E-Way Bill',
                    documentNumber: previewEwb.portalEwbNo || previewEwb.ewbNumber,
                    documentId: previewEwb.id,
                    recipientName: previewEwb.toName || previewCustomer?.companyName || 'Consignee',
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
          <div className="print-doc print-area" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
            <div style={{ border: '1px solid #64748b', textAlign: 'center', fontSize: 18, fontWeight: 700, padding: '8px 12px', marginBottom: 4 }}>
              Part - A Slip
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <tbody>
                <tr>
                  <td style={{ width: '28%', border: '1px solid #94a3b8', padding: '7px 10px' }}>Unique No.</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 800, fontSize: 15 }}>
                    {previewEwb.portalEwbNo || previewEwb.ewbNumber}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Entered Date</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {previewEwb.enteredAt || formatSlashDate(previewEwb.date)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Entered By</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {previewEwb.enteredBy || `${previewEwb.fromGstin} - ${previewEwb.fromName}`}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Valid From:</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {computeValidFromLabel(previewEwb)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Portal:</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {previewEwb.portal || '1'}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700, background: '#f8fafc' }}>
                    Part - A
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>GSTIN of Supplier</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {[previewEwb.fromGstin, previewEwb.fromName].filter(Boolean).join(', ')}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Place of Dispatch</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {formatPlaceLine(previewEwb.fromAddress, previewEwb.fromState, previewEwb.fromPincode)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>GSTIN of Recipient</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {[previewEwb.toGstin || 'URP', previewEwb.toName].filter(Boolean).join(' , ')}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Place of Delivery</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {formatPlaceLine(previewEwb.toAddress, previewEwb.toState, previewEwb.toPincode)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Document No.</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {previewEwb.docNumber || '—'}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Document Date</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {formatSlashDate(previewEwb.docDate || previewEwb.date)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Transaction Type:</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {previewEwb.transactionType || 'Bill To - Ship To'}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Value of Goods</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {Math.round(previewTotals.grandTotal)}
                    {previewTotals.totalTax > 0 && (
                      <span style={{ fontWeight: 400, fontSize: 11, color: '#475569', marginLeft: 8 }}>
                        (Taxable {formatINRDecimal(previewTotals.taxable)} + GST {formatINRDecimal(previewTotals.totalTax)})
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>HSN Code</td>
                  <td className="mono" style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {computeHsnSummaryLabel(previewEwb)}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Reason for Transportation</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {previewEwb.supplyType || 'Outward'} - {previewEwb.subType || 'Supply'}
                  </td>
                </tr>
                <tr>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px' }}>Transporter</td>
                  <td style={{ border: '1px solid #94a3b8', padding: '7px 10px', fontWeight: 700 }}>
                    {formatTransporterLine(previewEwb)}
                  </td>
                </tr>
              </tbody>
            </table>

            {(previewEwb.vehicleNumber || previewEwb.transporterDocNo) && (
              <div style={{ marginTop: 10, border: '1px solid #94a3b8', padding: '8px 10px', fontSize: 11.5 }}>
                <strong>Part - B (Transport Details):</strong> Mode: {previewEwb.transportMode} · Vehicle:{' '}
                <span className="mono">{previewEwb.vehicleNumber || '—'}</span> · Doc No.:{' '}
                <span className="mono">{previewEwb.transporterDocNo || '—'}</span>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <Modal
          title={`Delete E-Way Bill — ${deleteTarget.ewbNumber}`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    const ok = await deleteEwayBill(deleteTarget.id);
                    if (ok) setDeleteTarget(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
              >
                {deleting ? 'Deleting...' : 'Delete E-Way Bill'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 14 }}>
            Are you sure you want to delete E-Way Bill <strong className="mono">{deleteTarget.ewbNumber}</strong> for{' '}
            <strong>{deleteTarget.toName}</strong>? This action cannot be undone.
          </p>
        </Modal>
      )}

      <SendDocumentWhatsAppModal target={waDocTarget} onClose={() => setWaDocTarget(null)} />
      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
