import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { BrandLogo } from '../components/BrandLogo';
import { ComboInput } from '../components/ComboInput';
import { GstLookupField } from '../components/GstLookupField';
import { GstComparisonModal } from '../components/GstComparisonModal';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { SendPoWhatsAppModal } from '../components/SendPoWhatsAppModal';
import { SendDocumentWhatsAppModal } from '../components/SendDocumentWhatsAppModal';
import { WhatsappPoHistorySection } from '../components/WhatsappPoHistorySection';
import {
  COMPANY_INFO,
  computeGstSplit,
  formatDate,
  formatINR,
  formatINRDecimal,
  getStatusBadgeClass,
  numberToIndianWords,
  sanitizePhoneInput,
  todayISO
} from '../utils/formatters';
import { buildPurchaseOrderShare, buildSupplierInvoiceShare, openEmailShare } from '../utils/shareDocument';
import { buildSupplierInvoiceItemOptions, buildSupplierPoItemOptions } from '../utils/savedItemOptions';

export function SuppliersPage() {
  const {
    suppliers,
    purchaseOrders,
    supplierInvoices,
    materials,
    addSupplier,
    updateSupplier,
    verifyGstin,
    addPurchaseOrder,
    updatePurchaseOrder,
    receivePurchaseOrder,
    paySupplier,
    addSupplierInvoice,
    updateSupplierInvoice,
    updateSupplierInvoiceStatus,
    deleteSupplierInvoice,
    whatsappMessages,
    addToast
  } = useErp();

  const [tab, setTab] = useState('suppliers');
  const [showSupModal, setShowSupModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [supGstCompareData, setSupGstCompareData] = useState(null);
  const [showPoModal, setShowPoModal] = useState(false);
  const [editingPoId, setEditingPoId] = useState(null);
  const [useManualSupplier, setUseManualSupplier] = useState(false);
  const [previewPo, setPreviewPo] = useState(null);
  const [waPoTarget, setWaPoTarget] = useState(null);
  const [waDocTarget, setWaDocTarget] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [payAmount, setPayAmount] = useState(10000);
  const [saving, setSaving] = useState(false);
  const [receivingPoId, setReceivingPoId] = useState(null);

  // Supplier Invoice Creator states
  const [showSupInvModal, setShowSupInvModal] = useState(false);
  const [editingSupInvId, setEditingSupInvId] = useState(null);
  const [useManualInvSupplier, setUseManualInvSupplier] = useState(false);
  const [previewSupInv, setPreviewSupInv] = useState(null);
  const [deleteInvTarget, setDeleteInvTarget] = useState(null);
  const [deletingInv, setDeletingInv] = useState(false);

  const createEmptyPoItem = () => ({
    materialId: '',
    itemName: '',
    quantity: 1,
    unitPrice: 0
  });

  const EMPTY_SUP_FORM = {
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    gstNumber: '',
    address: '',
    materialsSupplied: '',
    state: '',
    legalName: '',
    tradeName: '',
    registrationStatus: '',
    registrationType: '',
    registrationDate: '',
    businessAddress: '',
    stateCode: '',
    lastGstVerifiedAt: '',
    gstDetails: {}
  };

  const [supForm, setSupForm] = useState(EMPTY_SUP_FORM);

  const openAddSupModal = () => {
    setEditingSupplier(null);
    setSupForm(EMPTY_SUP_FORM);
    setShowSupModal(true);
  };

  const openEditSupModal = (s) => {
    setEditingSupplier(s);
    setSupForm({
      name: s.name || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || '',
      gstNumber: s.gstNumber || '',
      address: s.address || '',
      materialsSupplied: s.materialsSupplied || '',
      state: s.gstDetails?.stateName || '',
      legalName: s.legalName || '',
      tradeName: s.tradeName || '',
      registrationStatus: s.registrationStatus || '',
      registrationType: s.registrationType || '',
      registrationDate: s.registrationDate || '',
      businessAddress: s.businessAddress || s.address || '',
      stateCode: s.stateCode || '',
      lastGstVerifiedAt: s.lastGstVerifiedAt || '',
      gstDetails: s.gstDetails || {}
    });
    setShowSupModal(true);
  };

  const handleSupGstFetched = (res) => {
    const gstData = res?.data;
    if (!gstData) return;
    if (res.warning) {
      addToast(res.warning, 'warning');
    } else {
      addToast(
        `${res.cached ? 'Loaded cached' : 'Verified'} GSTIN ${gstData.gstin} (${gstData.registrationStatus || 'Active'})`,
        'success'
      );
    }

    const hasConflictingExisting =
      Boolean(editingSupplier) ||
      (supForm.name.trim() &&
        gstData.legalName &&
        supForm.name.trim().toLowerCase() !== gstData.legalName.trim().toLowerCase()) ||
      (supForm.address.trim() &&
        gstData.registeredAddress &&
        supForm.address.trim().toLowerCase() !== gstData.registeredAddress.trim().toLowerCase());

    if (hasConflictingExisting) {
      setSupGstCompareData(gstData);
    } else {
      setSupForm((prev) => ({
        ...prev,
        gstNumber: gstData.gstin || prev.gstNumber,
        name: prev.name.trim() ? prev.name : gstData.legalName || gstData.tradeName || '',
        address: prev.address.trim() ? prev.address : gstData.registeredAddress || '',
        state: gstData.stateName || prev.state,
        legalName: gstData.legalName || '',
        tradeName: gstData.tradeName || '',
        registrationStatus: gstData.registrationStatus || '',
        registrationType: gstData.registrationType || gstData.taxpayerType || '',
        registrationDate: gstData.registrationDate || '',
        businessAddress: gstData.registeredAddress || '',
        stateCode: gstData.stateCode || '',
        lastGstVerifiedAt: gstData.verifiedAt || new Date().toISOString(),
        gstDetails: gstData
      }));
    }
  };

  const [poForm, setPoForm] = useState({
    supplierId: suppliers[0]?.id || '',
    supplierName: '',
    items: [createEmptyPoItem()]
  });

  const updatePoItem = (idx, patch) => {
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    }));
  };

  const savedPoItemOptions = useMemo(
    () => buildSupplierPoItemOptions({ purchaseOrders, materials }),
    [purchaseOrders, materials]
  );

  const applySavedPoItem = (idx, data) => {
    if (!data) return;
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) =>
        i === idx
          ? {
              ...it,
              materialId: data.materialId ?? it.materialId,
              itemName: data.itemName || it.itemName,
              unitPrice: Number(data.unitPrice ?? it.unitPrice ?? 0)
            }
          : it
      )
    }));
  };

  const poTotalQty = poForm.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
  const poTotalValue = poForm.items.reduce(
    (s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0),
    0
  );

  const openCreatePoModal = () => {
    const defSup = suppliers[0]?.id || '';
    const matObj = materials[0];
    setEditingPoId(null);
    setUseManualSupplier(suppliers.length === 0);
    setPoForm({
      supplierId: defSup,
      supplierName: '',
      items: [
        matObj
          ? {
              materialId: matObj.id,
              itemName: `${matObj.name} (${matObj.size})`,
              quantity: 1,
              unitPrice: matObj.purchasePrice || 0
            }
          : createEmptyPoItem()
      ]
    });
    setShowPoModal(true);
  };

  const openEditPoModal = (po) => {
    const matchedSup = suppliers.find((s) => s.id === po.supplierId);
    const poItems =
      Array.isArray(po.items) && po.items.length > 0
        ? po.items.map((it) => ({
            materialId: it.materialId || '',
            itemName: it.itemName || '',
            quantity: Number(it.quantity || 1),
            unitPrice: Number(it.unitPrice || 0)
          }))
        : [
            {
              materialId: po.materialId || '',
              itemName: po.itemName || '',
              quantity: Number(po.quantity || 1),
              unitPrice: Number(po.unitPrice || 0)
            }
          ];
    setEditingPoId(po.id);
    setUseManualSupplier(!matchedSup);
    setPoForm({
      supplierId: matchedSup?.id || '',
      supplierName: matchedSup ? '' : po.supplierName || po.supplierId || '',
      items: poItems
    });
    setShowPoModal(true);
  };

  const editingPoObj = editingPoId ? purchaseOrders.find((p) => p.id === editingPoId) : null;

  // Supplier Invoice Creator helpers & form
  const createEmptySupInvItem = () => ({
    materialId: '',
    description: '',
    hsn: '8415',
    qty: 1,
    unit: 'NOS',
    rate: 0
  });

  const getSupplierState = (supId) => {
    const sup = suppliers.find((s) => s.id === supId);
    return sup?.gstDetails?.stateName || 'Gujarat';
  };

  const [supInvForm, setSupInvForm] = useState({
    poId: '',
    supplierId: suppliers[0]?.id || '',
    supplierName: '',
    supplierBillNo: '',
    dueDate: todayISO(),
    placeOfSupply: 'Gujarat',
    gstRate: 18,
    applyRoundOff: true,
    status: 'Unpaid',
    notes: '',
    items: [createEmptySupInvItem()]
  });

  const openCreateSupInvModal = () => {
    const defSup = suppliers[0]?.id || '';
    const matObj = materials[0];
    setEditingSupInvId(null);
    setUseManualInvSupplier(suppliers.length === 0);
    setSupInvForm({
      poId: '',
      supplierId: defSup,
      supplierName: '',
      supplierBillNo: '',
      dueDate: todayISO(),
      placeOfSupply: getSupplierState(defSup),
      gstRate: 18,
      applyRoundOff: true,
      status: 'Unpaid',
      notes: '',
      items: [
        matObj
          ? {
              materialId: matObj.id,
              description: `${matObj.name} (${matObj.size})`,
              hsn: '8415',
              qty: 1,
              unit: matObj.uom || 'NOS',
              rate: Number(matObj.purchasePrice || 0)
            }
          : createEmptySupInvItem()
      ]
    });
    setShowSupInvModal(true);
  };

  const openEditSupInvModal = (inv) => {
    const matchedSup = suppliers.find((s) => s.id === inv.supplierId);
    const itemsList =
      Array.isArray(inv.items) && inv.items.length > 0
        ? inv.items.map((it) => ({
            materialId: it.materialId || '',
            description: it.description || it.itemName || '',
            hsn: it.hsn || '8415',
            qty: Number(it.qty || 1),
            unit: it.unit || 'NOS',
            rate: Number(it.rate || 0)
          }))
        : [createEmptySupInvItem()];
    const matchedPo = purchaseOrders.find((p) => p.id === inv.poId || p.poNumber === inv.poId);
    setEditingSupInvId(inv.id);
    setUseManualInvSupplier(!matchedSup);
    setSupInvForm({
      poId: matchedPo ? matchedPo.poNumber || matchedPo.id : inv.poReference || inv.poId || '',
      supplierId: matchedSup?.id || '',
      supplierName: matchedSup ? '' : inv.supplierName || inv.supplierId || '',
      supplierBillNo: inv.supplierBillNo || '',
      dueDate: inv.dueDate || todayISO(),
      placeOfSupply: inv.placeOfSupply || getSupplierState(matchedSup?.id),
      gstRate: Number(inv.gstRate ?? 18),
      applyRoundOff: inv.applyRoundOff !== false,
      status: inv.status || 'Unpaid',
      notes: inv.notes || '',
      items: itemsList
    });
    setShowSupInvModal(true);
  };

  const handleLinkPoChange = (nextPoValue) => {
    const rawVal = String(nextPoValue ?? '');
    const trimmed = rawVal.trim();
    if (!trimmed) {
      setSupInvForm((prev) => ({ ...prev, poId: rawVal }));
      return;
    }
    const po = purchaseOrders.find(
      (p) => p.id === trimmed || String(p.poNumber || '').toLowerCase() === trimmed.toLowerCase()
    );
    if (!po) {
      setSupInvForm((prev) => ({ ...prev, poId: rawVal }));
      return;
    }
    const matchedSup = suppliers.find((s) => s.id === po.supplierId);
    const poItems =
      Array.isArray(po.items) && po.items.length > 0
        ? po.items
        : [{ materialId: po.materialId || '', itemName: po.itemName || '', quantity: po.quantity || 1, unitPrice: po.unitPrice || 0 }];

    setUseManualInvSupplier(!matchedSup);
    setSupInvForm((prev) => ({
      ...prev,
      poId: po.poNumber || po.id,
      supplierId: matchedSup?.id || '',
      supplierName: matchedSup ? '' : po.supplierName || po.supplierId || '',
      placeOfSupply: getSupplierState(matchedSup?.id),
      items: poItems.map((it) => {
        const mat = materials.find((m) => m.id === it.materialId);
        return {
          materialId: it.materialId || '',
          description: it.itemName || mat?.name || '',
          hsn: '8415',
          qty: Number(it.quantity || 1),
          unit: mat?.uom || 'NOS',
          rate: Number(it.unitPrice || 0)
        };
      })
    }));
    addToast(`Loaded ${poItems.length} item(s) from ${po.poNumber}`, 'info');
  };

  const updateSupInvItem = (idx, patch) => {
    setSupInvForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    }));
  };

  const savedSupInvItemOptions = useMemo(
    () => buildSupplierInvoiceItemOptions({ supplierInvoices, purchaseOrders, materials }),
    [supplierInvoices, purchaseOrders, materials]
  );

  const applySavedSupInvItem = (idx, data) => {
    if (!data) return;
    setSupInvForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) =>
        i === idx
          ? {
              ...it,
              materialId: data.materialId ?? it.materialId,
              description: data.description || it.description,
              hsn: data.hsn ?? it.hsn,
              unit: data.unit ?? it.unit,
              rate: Number(data.rate ?? it.rate ?? 0)
            }
          : it
      )
    }));
  };

  const computeSupInvTotals = (invObj) => {
    const itemsList = Array.isArray(invObj.items) ? invObj.items : [];
    const taxable = itemsList.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0), 0);
    const gst = computeGstSplit(taxable, invObj.placeOfSupply || 'Gujarat', invObj.gstRate ?? 18, invObj.applyRoundOff !== false);
    return { taxable, ...gst };
  };

  const supInvPreviewTotals = computeSupInvTotals(supInvForm);
  const editingSupInvObj = editingSupInvId ? supplierInvoices.find((x) => x.id === editingSupInvId) : null;

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">HVAC Suppliers &amp; Purchase Orders</h1>
          <p className="page-subtitle">
            Manage AC OEM dealers, copper/MS pipe &amp; refrigerant vendors, POs, GRN receipt into stock &amp; vendor payouts
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={openAddSupModal}>
            <Icon name="plus" size={16} /> Add Supplier
          </button>
          <button
            type="button"
            className="btn btn-outline-accent"
            onClick={openCreateSupInvModal}
          >
            <Icon name="plus" size={16} /> Create Invoice
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreatePoModal}
          >
            <Icon name="plus" size={16} /> Create Purchase Order
          </button>
        </div>
      </div>

      <div className="tabs no-print">
        <button type="button" className={`tab-btn ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>
          Supplier Master ({suppliers.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'pos' ? 'active' : ''}`} onClick={() => setTab('pos')}>
          Purchase Orders ({purchaseOrders.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>
          Invoice Creator ({supplierInvoices.length})
        </button>
      </div>

      {tab === 'suppliers' && (
        <div className="card table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Contact</th>
                <th>GSTIN & Address</th>
                <th>Materials Supplied</th>
                <th className="text-right">Outstanding Payable</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr
                  key={s.id}
                  className="clickable-row"
                  onClick={(e) => {
                    if (shouldIgnoreRowClick(e)) return;
                    setRowDetail({
                      title: `Supplier Details — ${s.id}`,
                      subtitle: s.name,
                      badge: s.registrationStatus || (s.outstandingBalance > 0 ? 'Payable Due' : 'Settled'),
                      badgeClass: s.outstandingBalance > 0 ? 'badge-amber' : 'badge-emerald',
                      fields: [
                        { label: 'Supplier ID', value: s.id, mono: true },
                        { label: 'Supplier / Vendor Name', value: s.name },
                        { label: 'Contact Person', value: s.contactPerson },
                        { label: 'Phone / Mobile', value: s.phone, mono: true },
                        { label: 'Email', value: s.email },
                        { label: 'GSTIN', value: s.gstNumber, mono: true },
                        { label: 'GST Legal Name', value: s.legalName || s.gstDetails?.legalName },
                        { label: 'GST Trade Name', value: s.tradeName || s.gstDetails?.tradeName },
                        { label: 'Materials / Brands Supplied', value: s.materialsSupplied, full: true },
                        { label: 'Address', value: s.address || s.businessAddress, full: true },
                        { label: 'Outstanding Payable', value: formatINR(s.outstandingBalance), mono: true, color: s.outstandingBalance > 0 ? 'var(--amber)' : 'var(--emerald)' }
                      ],
                      actions: [
                        { label: 'Edit Supplier', variant: 'secondary', onClick: () => openEditSupModal(s) },
                        ...(s.outstandingBalance > 0
                          ? [{ label: 'Record Payment', variant: 'primary', onClick: () => { setPayModal(s); setPayAmount(s.outstandingBalance); } }]
                          : [])
                      ]
                    });
                  }}
                >
                  <td>
                    <div style={{ fontWeight: 600 }}>{s.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.id}</div>
                  </td>
                  <td>
                    <div>{s.contactPerson}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{s.phone}</div>
                  </td>
                  <td>
                    <div className="mono" style={{ fontSize: 12 }}>{s.gstNumber}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.address}</div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{s.materialsSupplied}</td>
                  <td className="text-right mono" style={{ fontWeight: 700, color: s.outstandingBalance > 0 ? 'var(--amber)' : 'var(--emerald)' }}>
                    {formatINR(s.outstandingBalance)}
                  </td>
                  <td className="text-right">
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openEditSupModal(s)}
                      >
                        Edit
                      </button>
                      {s.outstandingBalance > 0 && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setPayModal(s);
                            setPayAmount(s.outstandingBalance);
                          }}
                        >
                          Record Payment
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {suppliers.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No suppliers registered yet. Click <strong>Add Supplier</strong> to register one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'pos' && (
        <div className="card table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>PO #</th>
                <th>Date</th>
                <th>Supplier</th>
                <th>Item Description</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Total Value</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {purchaseOrders.map((po) => {
                const sup = suppliers.find((s) => s.id === po.supplierId);
                const poItems =
                  Array.isArray(po.items) && po.items.length > 0
                    ? po.items
                    : [{ itemName: po.itemName, quantity: po.quantity, unitPrice: po.unitPrice }];
                const totalQty = poItems.reduce((s, it) => s + Number(it.quantity || 0), 0);
                const totalVal = poItems.reduce(
                  (s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0),
                  0
                );
                return (
                  <tr
                    key={po.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Purchase Order — ${po.poNumber}`,
                        subtitle: `${formatDate(po.date)} · ${sup?.name || po.supplierName || po.supplierId}`,
                        badge: po.status,
                        fields: [
                          { label: 'PO Number', value: po.poNumber, mono: true },
                          { label: 'Date', value: formatDate(po.date), mono: true },
                          { label: 'Supplier', value: sup?.name || po.supplierName || po.supplierId },
                          { label: 'Supplier GSTIN', value: sup?.gstNumber, mono: true },
                          { label: 'Total Quantity', value: String(totalQty), mono: true },
                          { label: 'Total PO Value', value: formatINRDecimal(totalVal), mono: true, color: 'var(--accent)' }
                        ],
                        itemsTitle: `PO Line Items (${poItems.length})`,
                        itemColumns: [
                          { key: 'itemName', label: 'Material / Item Description' },
                          { key: 'quantity', label: 'Qty', align: 'right', mono: true },
                          { key: 'unitPrice', label: 'Unit Price', align: 'right', mono: true, render: (r) => formatINRDecimal(r.unitPrice) },
                          { key: 'total', label: 'Total', align: 'right', mono: true, render: (r) => formatINRDecimal(Number(r.quantity || 0) * Number(r.unitPrice || 0)) }
                        ],
                        items: poItems,
                        actions: [
                          { label: 'Edit PO', variant: 'secondary', onClick: () => openEditPoModal(po) },
                          { label: 'Open PO PDF', variant: 'primary', onClick: () => setPreviewPo(po) }
                        ]
                      });
                    }}
                  >
                    <td className="mono" style={{ fontWeight: 600 }}>{po.poNumber}</td>
                    <td className="mono">{formatDate(po.date)}</td>
                    <td>{sup?.name || po.supplierName || po.supplierId}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>{poItems[0]?.itemName || po.itemName}</span>
                        {poItems.length > 1 && (
                          <span className="badge badge-cyan" style={{ fontSize: 10 }}>
                            {poItems.length} items
                          </span>
                        )}
                      </div>
                      {poItems.length > 1 && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                          {poItems.map((it) => `${it.itemName} × ${it.quantity}`).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="text-right mono">{totalQty}</td>
                    <td className="text-right mono">{formatINR(totalVal)}</td>
                    <td>
                      <span className={`badge ${getStatusBadgeClass(po.status)}`}>{po.status}</span>
                      {(() => {
                        const latestWa = (whatsappMessages || []).find((m) => m.poId === po.id);
                        if (!latestWa) return null;
                        return (
                          <div style={{ marginTop: 4 }}>
                            <span className={`badge ${getStatusBadgeClass(latestWa.messageStatus)}`} style={{ fontSize: 10 }}>
                              WA: {latestWa.messageStatus}
                            </span>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEditPoModal(po)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPreviewPo(po)}
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() =>
                            setWaPoTarget({
                              po,
                              poType: 'supplier',
                              vendorName: sup?.name || po.supplierName || po.supplierId || 'Supplier',
                              defaultPhone: sup?.phone || ''
                            })
                          }
                        >
                          <Icon name="message" size={13} /> Send PO via WhatsApp
                        </button>
                        {po.status === 'Ordered' && (
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            disabled={receivingPoId === po.id}
                            onClick={async () => {
                              if (receivingPoId === po.id) return;
                              setReceivingPoId(po.id);
                              try {
                                await receivePurchaseOrder(po.id);
                              } finally {
                                setReceivingPoId(null);
                              }
                            }}
                          >
                            {receivingPoId === po.id ? 'Receiving...' : 'Receive Goods (GRN)'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {purchaseOrders.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No purchase orders created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'invoices' && (
        <div className="card no-print">
          <div className="toolbar" style={{ justifyContent: 'space-between' }}>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Create GST supplier/purchase invoices manually or directly from a Purchase Order
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateSupInvModal}>
              <Icon name="plus" size={14} /> New Supplier Invoice
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Invoice # / Bill Ref</th>
                  <th>Date &amp; Due</th>
                  <th>Supplier &amp; PO Ref</th>
                  <th>Items</th>
                  <th className="text-right">Taxable</th>
                  <th>GST Split</th>
                  <th className="text-right">Grand Total</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {supplierInvoices.map((inv) => {
                  const sup = suppliers.find((s) => s.id === inv.supplierId);
                  const po = purchaseOrders.find((p) => p.id === inv.poId);
                  const t = computeSupInvTotals(inv);
                  const itemsList = Array.isArray(inv.items) ? inv.items : [];
                  return (
                    <tr
                      key={inv.id}
                      className="clickable-row"
                      onClick={(e) => {
                        if (shouldIgnoreRowClick(e)) return;
                        setRowDetail({
                          title: `Supplier Invoice — ${inv.invoiceNumber}`,
                          subtitle: `${sup?.name || inv.supplierName || '—'}${inv.supplierBillNo ? ` · Ref: ${inv.supplierBillNo}` : ''}`,
                          badge: inv.status,
                          fields: [
                            { label: 'Invoice #', value: inv.invoiceNumber, mono: true },
                            { label: 'Vendor Bill Ref', value: inv.supplierBillNo, mono: true },
                            { label: 'Date', value: formatDate(inv.date), mono: true },
                            { label: 'Due Date', value: formatDate(inv.dueDate), mono: true },
                            { label: 'Supplier', value: sup?.name || inv.supplierName },
                            { label: 'PO Reference', value: po ? po.poNumber : inv.poReference || inv.poId || 'Direct', mono: true },
                            { label: 'Place of Supply', value: inv.placeOfSupply || 'Gujarat' },
                            { label: 'GST Rate', value: `${inv.gstRate ?? 18}%`, mono: true },
                            { label: 'Taxable Value', value: formatINRDecimal(t.taxable), mono: true },
                            { label: t.isIntraState ? 'CGST + SGST' : 'IGST', value: formatINRDecimal(t.isIntraState ? t.totalTax : t.igst), mono: true },
                            { label: 'Grand Total', value: formatINRDecimal(t.grandTotal), mono: true, color: 'var(--accent)' },
                            { label: 'Paid Amount', value: formatINRDecimal(inv.paidAmount || 0), mono: true, color: 'var(--emerald)' }
                          ],
                          itemsTitle: `Invoice Line Items (${itemsList.length})`,
                          itemColumns: [
                            { key: 'description', label: 'Description' },
                            { key: 'hsn', label: 'HSN/SAC', mono: true },
                            { key: 'qty', label: 'Qty', align: 'right', mono: true, render: (r) => `${r.qty} ${r.unit || 'NOS'}` },
                            { key: 'rate', label: 'Rate', align: 'right', mono: true, render: (r) => formatINRDecimal(r.rate) },
                            { key: 'amount', label: 'Amount', align: 'right', mono: true, render: (r) => formatINRDecimal(Number(r.qty || 0) * Number(r.rate || 0)) }
                          ],
                          items: itemsList,
                          notes: inv.notes,
                          actions: [
                            { label: 'Edit Invoice', variant: 'secondary', onClick: () => openEditSupInvModal(inv) },
                            { label: 'Open Invoice PDF', variant: 'primary', onClick: () => setPreviewSupInv(inv) }
                          ]
                        });
                      }}
                    >
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{inv.invoiceNumber}</div>
                        {inv.supplierBillNo && (
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            Ref: {inv.supplierBillNo}
                          </div>
                        )}
                      </td>
                      <td className="mono">
                        <div>{formatDate(inv.date)}</div>
                        {inv.dueDate && (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Due: {formatDate(inv.dueDate)}</div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{sup?.name || inv.supplierName || '—'}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {po ? po.poNumber : inv.poReference || inv.poId || inv.placeOfSupply || 'Gujarat'}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span>{itemsList[0]?.description || '—'}</span>
                          {itemsList.length > 1 && (
                            <span className="badge badge-cyan" style={{ fontSize: 10 }}>
                              {itemsList.length} items
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="text-right mono">{formatINRDecimal(t.taxable)}</td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {t.isIntraState ? `CGST+SGST ${formatINRDecimal(t.totalTax)}` : `IGST ${formatINRDecimal(t.igst)}`}
                      </td>
                      <td className="text-right mono" style={{ fontWeight: 700 }}>{formatINRDecimal(t.grandTotal)}</td>
                      <td>
                        <select
                          className="select"
                          style={{ width: 'auto', minWidth: 96, padding: '4px 8px', fontSize: 12 }}
                          value={inv.status}
                          onChange={(e) => updateSupplierInvoiceStatus(inv.id, e.target.value)}
                          aria-label={`Status for ${inv.invoiceNumber}`}
                        >
                          <option value="Unpaid">Unpaid</option>
                          <option value="Partial">Partial</option>
                          <option value="Paid">Paid</option>
                        </select>
                      </td>
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditSupInvModal(inv)}>
                            Edit
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewSupInv(inv)}>
                            PDF
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteInvTarget(inv)}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {supplierInvoices.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No supplier invoices created yet. Click <strong>+ New Supplier Invoice</strong> to create one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showSupModal && (
        <Modal
          title={editingSupplier ? `Edit Supplier — ${editingSupplier.name}` : 'Add Supplier Master'}
          onClose={() => {
            setShowSupModal(false);
            setEditingSupplier(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowSupModal(false);
                  setEditingSupplier(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="sup-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingSupplier ? 'Save Changes' : 'Save Supplier'}
              </button>
            </>
          }
        >
          <form
            id="sup-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const saved = editingSupplier
                  ? await updateSupplier(editingSupplier.id, supForm)
                  : await addSupplier(supForm);
                if (saved) {
                  setShowSupModal(false);
                  setEditingSupplier(null);
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group full">
              <label className="form-label">Supplier Company Name *</label>
              <input className="input" required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Contact Person *</label>
              <input className="input" required value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Phone *</label>
              <input
                type="tel"
                inputMode="numeric"
                pattern="\d{10}"
                maxLength={10}
                title="Enter a 10-digit phone number"
                placeholder="10-digit number"
                className="input"
                required
                value={supForm.phone}
                onChange={(e) => setSupForm({ ...supForm, phone: sanitizePhoneInput(e.target.value) })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input type="email" className="input" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
            </div>
            <div className="form-group full">
              <GstLookupField
                label="GSTIN"
                gstin={supForm.gstNumber}
                onGstinChange={(val) => setSupForm((prev) => ({ ...prev, gstNumber: val }))}
                onVerify={verifyGstin}
                verifiedRecord={supForm.gstDetails?.gstin ? supForm.gstDetails : null}
                lastVerifiedAt={supForm.lastGstVerifiedAt}
                registrationStatus={supForm.registrationStatus}
                registrationType={supForm.registrationType}
                onResultFetched={handleSupGstFetched}
                onOpenComparison={(data) => setSupGstCompareData(data)}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Address</label>
              <input className="input" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Materials / Items Supplied</label>
              <input className="input" value={supForm.materialsSupplied} onChange={(e) => setSupForm({ ...supForm, materialsSupplied: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      <GstComparisonModal
        isOpen={Boolean(supGstCompareData)}
        entityType="supplier"
        existingData={supForm}
        gstData={supGstCompareData}
        onClose={() => setSupGstCompareData(null)}
        onApply={(patch) => {
          setSupForm((prev) => ({ ...prev, ...patch }));
          setSupGstCompareData(null);
          addToast('Applied selected GST portal details to supplier form. Save to persist.', 'success');
        }}
      />

      {showPoModal && (
        <Modal
          large
          title={editingPoId ? `Edit Purchase Order — ${editingPoObj?.poNumber || editingPoId}` : 'Create Material Purchase Order'}
          onClose={() => {
            setShowPoModal(false);
            setEditingPoId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowPoModal(false);
                  setEditingPoId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="po-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingPoId ? 'Save Changes' : 'Issue Purchase Order'}
              </button>
            </>
          }
        >
          <form
            id="po-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              const isManualSup = useManualSupplier || suppliers.length === 0;
              const supplierId = isManualSup ? '' : poForm.supplierId || suppliers[0]?.id || '';
              const supplierName = isManualSup ? poForm.supplierName.trim() : '';
              if (!supplierId && !supplierName) {
                addToast('Please select a Supplier or enter a Supplier Name.', 'warning');
                return;
              }
              const cleanedItems = poForm.items
                .map((it) => ({
                  materialId: it.materialId || '',
                  itemName: String(it.itemName || '').trim(),
                  quantity: Number(it.quantity || 0),
                  unitPrice: Number(it.unitPrice || 0)
                }))
                .filter((it) => it.itemName);
              if (cleanedItems.length === 0) {
                addToast('Please add at least one item.', 'warning');
                return;
              }
              setSaving(true);
              try {
                const payload = { supplierId, supplierName, items: cleanedItems };
                const saved = editingPoId
                  ? await updatePurchaseOrder(editingPoId, payload)
                  : await addPurchaseOrder(payload);
                if (saved) {
                  setShowPoModal(false);
                  setEditingPoId(null);
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            {editingPoObj?.status === 'Received' && (
              <div
                className="form-group full"
                style={{
                  fontSize: 12,
                  color: 'var(--amber)',
                  background: 'var(--bg-surface-2)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: '8px 12px'
                }}
              >
                This PO is already marked <strong>Received</strong>. Saving changes will automatically adjust the supplier payable and linked Material Master stock quantities.
              </div>
            )}
            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>Supplier *</label>
                {suppliers.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setUseManualSupplier((v) => !v)}
                  >
                    {useManualSupplier ? 'Select Existing Supplier' : '+ Enter Supplier Manually'}
                  </button>
                )}
              </div>
              {!useManualSupplier && suppliers.length > 0 ? (
                <select
                  className="select"
                  value={poForm.supplierId}
                  onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  required
                  placeholder="Enter supplier / vendor name *"
                  value={poForm.supplierName}
                  onChange={(e) => setPoForm({ ...poForm, supplierName: e.target.value })}
                />
              )}
            </div>

            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Purchase Order Line Items *
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setPoForm((prev) => ({ ...prev, items: [...prev.items, createEmptyPoItem()] }))
                  }
                >
                  + Add Item
                </button>
              </div>
              {savedPoItemOptions.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Tip: Pick a previously ordered item or catalog material from Line Material / Description to auto-fill price, or type a new one manually.
                </div>
              )}
              <div className="po-line-grid line-grid-header" style={{ marginBottom: 4 }}>
                <span>Material Master</span>
                <span>Line Material / Description *</span>
                <span>Qty *</span>
                <span>Unit Price (₹) *</span>
                <span style={{ textAlign: 'right' }}>Total</span>
                <span />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {poForm.items.map((it, idx) => {
                  const lineTotal = Number(it.quantity || 0) * Number(it.unitPrice || 0);
                  return (
                    <div
                      key={idx}
                      className="po-line-grid"
                    >
                      <select
                        className="select"
                        value={it.materialId}
                        onChange={(e) => {
                          const nextMatId = e.target.value;
                          const mat = materials.find((m) => m.id === nextMatId);
                          updatePoItem(idx, {
                            materialId: nextMatId,
                            itemName: mat ? `${mat.name} (${mat.size})` : it.itemName,
                            unitPrice: mat ? mat.purchasePrice : it.unitPrice
                          });
                        }}
                      >
                        <option value="">Manual / Custom Material</option>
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
                        placeholder="Enter material / item name *"
                        value={it.itemName}
                        onChange={(val) => updatePoItem(idx, { itemName: val })}
                        onSelectOption={(opt) => applySavedPoItem(idx, opt.data)}
                        options={savedPoItemOptions}
                        ariaLabel="Toggle PO Material options"
                      />
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        className="input mono"
                        required
                        placeholder="Qty"
                        value={it.quantity}
                        onChange={(e) => updatePoItem(idx, { quantity: e.target.value })}
                      />
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="input mono"
                        required
                        placeholder="Rate ₹"
                        value={it.unitPrice}
                        onChange={(e) => updatePoItem(idx, { unitPrice: e.target.value })}
                      />
                      <div className="mono" style={{ textAlign: 'right', fontSize: 12.5, fontWeight: 600 }}>
                        {formatINR(lineTotal)}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={poForm.items.length === 1}
                        onClick={() =>
                          setPoForm((prev) => ({
                            ...prev,
                            items: prev.items.filter((_, i) => i !== idx)
                          }))
                        }
                        title="Remove item"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Items: <strong className="mono">{poForm.items.length}</strong></span>
                <span>Total Qty: <strong className="mono">{poTotalQty}</strong></span>
                <span>Total PO Value: <strong className="mono" style={{ color: 'var(--accent)' }}>{formatINR(poTotalValue)}</strong></span>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {payModal && (
        <Modal
          title={`Pay Supplier — ${payModal.name}`}
          onClose={() => setPayModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPayModal(null)}>Cancel</button>
              <button
                type="submit"
                form="pay-sup-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Confirm Payment'}
              </button>
            </>
          }
        >
          <form
            id="pay-sup-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const saved = await paySupplier(payModal.id, payAmount);
                if (saved) setPayModal(null);
              } finally {
                setSaving(false);
              }
            }}
          >
            <div className="form-group">
              <label className="form-label">Outstanding: {formatINR(payModal.outstandingBalance)}</label>
              <input
                type="number"
                min="0.01"
                max={payModal.outstandingBalance}
                step="any"
                required
                className="input"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
          </form>
        </Modal>
      )}

      {previewPo && (
        <Modal
          large
          printable
          printTitle={previewPo.poNumber}
          title={`Purchase Order — ${previewPo.poNumber}`}
          onClose={() => setPreviewPo(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewPo;
                  setPreviewPo(null);
                  openEditPoModal(target);
                }}
              >
                Edit PO
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const sup = suppliers.find((s) => s.id === previewPo.supplierId);
                  const share = buildPurchaseOrderShare({ po: previewPo, supplier: sup });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const sup = suppliers.find((s) => s.id === previewPo.supplierId);
                  setWaPoTarget({
                    po: previewPo,
                    poType: 'supplier',
                    vendorName: sup?.name || previewPo.supplierName || previewPo.supplierId || 'Supplier',
                    defaultPhone: sup?.phone || ''
                  });
                }}
              >
                <Icon name="message" size={15} /> Send PO via WhatsApp
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Icon name="printer" size={15} /> Print / Save PDF
              </button>
            </>
          }
        >
          {(() => {
            const sup = suppliers.find((s) => s.id === previewPo.supplierId);
            const poItems =
              Array.isArray(previewPo.items) && previewPo.items.length > 0
                ? previewPo.items
                : [{ itemName: previewPo.itemName, quantity: previewPo.quantity, unitPrice: previewPo.unitPrice }];
            const totalQty = poItems.reduce((s, it) => s + Number(it.quantity || 0), 0);
            const totalVal = poItems.reduce(
              (s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0),
              0
            );
            return (
              <>
              <div className="print-doc print-area">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f172a', paddingBottom: 10 }}>
                  <BrandLogo variant="print" />
                  <div style={{ textAlign: 'right', fontSize: 12 }}>
                    <div style={{ fontWeight: 700, color: '#0369a1', fontSize: 15 }}>PURCHASE ORDER</div>
                    <div className="mono" style={{ fontWeight: 700 }}>PO NO : {previewPo.poNumber}</div>
                    <div>Date : {formatDate(previewPo.date)}</div>
                    <div>Status : <strong>{previewPo.status}</strong></div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12, fontSize: 11.5, padding: '8px 0', borderBottom: '1px solid #cbd5e1' }}>
                  <div>
                    <div style={{ fontSize: 10, color: '#475569', fontWeight: 700 }}>BUYER / BILL TO</div>
                    <div><strong>{COMPANY_INFO.name}</strong></div>
                    <div>{COMPANY_INFO.address}</div>
                    <div>Email: {COMPANY_INFO.email} · M: {COMPANY_INFO.phones}</div>
                    <div>OUR GSTIN: <strong className="mono">{COMPANY_INFO.gstin}</strong></div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10, color: '#475569', fontWeight: 700 }}>SUPPLIER / VENDOR</div>
                    <div><strong>{sup?.name || previewPo.supplierName || previewPo.supplierId}</strong></div>
                    {sup?.contactPerson && <div>Contact: {sup.contactPerson}{sup.phone ? ` (${sup.phone})` : ''}</div>}
                    {!sup?.contactPerson && sup?.phone && <div>Phone: {sup.phone}</div>}
                    {sup?.gstNumber && <div>GSTIN: <span className="mono">{sup.gstNumber}</span></div>}
                    {sup?.address && <div>Address: {sup.address}</div>}
                  </div>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 42 }}>NO</th>
                      <th>MATERIAL / ITEM DESCRIPTION</th>
                      <th style={{ textAlign: 'right', width: 90 }}>QTY</th>
                      <th style={{ textAlign: 'right', width: 130 }}>UNIT PRICE</th>
                      <th style={{ textAlign: 'right', width: 140 }}>AMOUNT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {poItems.map((it, idx) => {
                      const lineVal = Number(it.quantity || 0) * Number(it.unitPrice || 0);
                      return (
                        <tr key={idx}>
                          <td>{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{it.itemName}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{it.quantity}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(it.unitPrice)}</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINRDecimal(lineVal)}</td>
                        </tr>
                      );
                    })}
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={2} style={{ textAlign: 'right', fontWeight: 700 }}>TOTAL</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{totalQty}</td>
                      <td />
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 800, fontSize: 13.5 }}>
                        {formatINRDecimal(totalVal)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 24, fontSize: 11.5 }}>
                  <div style={{ color: '#475569' }}>
                    Please mention <strong>{previewPo.poNumber}</strong> on your delivery challan &amp; tax invoice.
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700 }}>For, {COMPANY_INFO.name}</div>
                    <div style={{ marginTop: 26, borderTop: '1px solid #94a3b8', paddingTop: 4 }}>Authorized Signatory</div>
                  </div>
                </div>
              </div>
              <WhatsappPoHistorySection
                poId={previewPo.id}
                onOpenSendModal={() =>
                  setWaPoTarget({
                    po: previewPo,
                    poType: 'supplier',
                    vendorName: sup?.name || previewPo.supplierName || previewPo.supplierId || 'Supplier',
                    defaultPhone: sup?.phone || ''
                  })
                }
              />
            </>
            );
          })()}
        </Modal>
      )}

      {showSupInvModal && (
        <Modal
          large
          title={editingSupInvId ? `Edit Supplier Invoice — ${editingSupInvObj?.invoiceNumber || editingSupInvId}` : 'Supplier Invoice Creator'}
          onClose={() => {
            setShowSupInvModal(false);
            setEditingSupInvId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowSupInvModal(false);
                  setEditingSupInvId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="sup-inv-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingSupInvId ? 'Save Changes' : 'Create Invoice'}
              </button>
            </>
          }
        >
          <form
            id="sup-inv-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              if (!useManualInvSupplier && !supInvForm.supplierId && !supInvForm.supplierName.trim()) {
                addToast('Please select or enter a supplier.', 'warning');
                return;
              }
              const validItems = supInvForm.items
                .map((it) => ({
                  materialId: String(it.materialId || '').trim(),
                  description: String(it.description || '').trim(),
                  hsn: String(it.hsn || '8415').trim() || '8415',
                  qty: Number(it.qty || 0),
                  unit: String(it.unit || 'NOS').trim() || 'NOS',
                  rate: Number(it.rate || 0)
                }))
                .filter((it) => it.description.length > 0);
              if (validItems.length === 0) {
                addToast('Please add at least one invoice line item.', 'warning');
                return;
              }
              setSaving(true);
              try {
                const payload = {
                  poId: String(supInvForm.poId || '').trim(),
                  supplierId: useManualInvSupplier ? '' : supInvForm.supplierId,
                  supplierName: useManualInvSupplier ? supInvForm.supplierName.trim() : '',
                  supplierBillNo: supInvForm.supplierBillNo.trim(),
                  dueDate: supInvForm.dueDate,
                  placeOfSupply: supInvForm.placeOfSupply.trim() || 'Gujarat',
                  gstRate: Number(supInvForm.gstRate ?? 18),
                  applyRoundOff: Boolean(supInvForm.applyRoundOff),
                  status: supInvForm.status,
                  notes: supInvForm.notes.trim(),
                  items: validItems
                };
                const saved = editingSupInvId
                  ? await updateSupplierInvoice(editingSupInvId, payload)
                  : await addSupplierInvoice(payload);
                if (saved) {
                  setShowSupInvModal(false);
                  setEditingSupInvId(null);
                  setTab('invoices');
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Auto-Fill from Purchase Order (Optional)</label>
              <ComboInput
                value={supInvForm.poId}
                onChange={handleLinkPoChange}
                placeholder="Select PO or enter PO # manually..."
                ariaLabel="Purchase Order Reference"
                options={purchaseOrders.map((po) => {
                  const s = suppliers.find((x) => x.id === po.supplierId);
                  return {
                    value: po.poNumber || po.id,
                    label: `${po.poNumber} — ${s?.name || po.supplierName || po.supplierId}`
                  };
                })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Vendor Bill / Reference No.</label>
              <input
                className="input mono"
                placeholder="e.g. SUP-BILL-402"
                value={supInvForm.supplierBillNo}
                onChange={(e) => setSupInvForm({ ...supInvForm, supplierBillNo: e.target.value })}
              />
            </div>

            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label className="form-label" style={{ margin: 0 }}>Supplier / Vendor *</label>
                {suppliers.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setUseManualInvSupplier((v) => !v)}
                  >
                    {useManualInvSupplier ? 'Select Existing Supplier' : '+ Enter Supplier Manually'}
                  </button>
                )}
              </div>
              {!useManualInvSupplier && suppliers.length > 0 ? (
                <select
                  className="select"
                  value={supInvForm.supplierId}
                  onChange={(e) => {
                    const nextSupId = e.target.value;
                    setSupInvForm({
                      ...supInvForm,
                      supplierId: nextSupId,
                      placeOfSupply: getSupplierState(nextSupId)
                    });
                  }}
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}{s.gstNumber ? ` (${s.gstNumber})` : ''}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  required
                  placeholder="Enter supplier / vendor name *"
                  value={supInvForm.supplierName}
                  onChange={(e) => setSupInvForm({ ...supInvForm, supplierName: e.target.value })}
                />
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Place of Supply (State)</label>
              <input
                className="input"
                placeholder="e.g. Gujarat"
                value={supInvForm.placeOfSupply}
                onChange={(e) => setSupInvForm({ ...supInvForm, placeOfSupply: e.target.value })}
              />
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
                value={supInvForm.gstRate}
                onChange={(val) => setSupInvForm({ ...supInvForm, gstRate: val })}
                options={[
                  { value: 18, label: '18% GST' },
                  { value: 28, label: '28% GST' },
                  { value: 12, label: '12% GST' },
                  { value: 5, label: '5% GST' },
                  { value: 0, label: '0% GST' }
                ]}
                placeholder="Enter GST %"
                ariaLabel="Toggle Supplier Invoice GST options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Due Date</label>
              <input
                type="date"
                className="input"
                value={supInvForm.dueDate}
                onChange={(e) => setSupInvForm({ ...supInvForm, dueDate: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Invoice Status</label>
              <select
                className="select"
                value={supInvForm.status}
                onChange={(e) => setSupInvForm({ ...supInvForm, status: e.target.value })}
              >
                <option value="Unpaid">Unpaid</option>
                <option value="Partial">Partial</option>
                <option value="Paid">Paid</option>
              </select>
            </div>

            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Invoice Line Items ({supInvForm.items.length}) *
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setSupInvForm((prev) => ({ ...prev, items: [...prev.items, createEmptySupInvItem()] }))
                  }
                >
                  + Add Item
                </button>
              </div>
              {savedSupInvItemOptions.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Tip: Select any previously billed, ordered, or catalog item from Description to auto-fill HSN, unit, and rate, or type manually.
                </div>
              )}
              <div className="sup-inv-line-grid line-grid-header" style={{ marginBottom: 4 }}>
                <span>Material Master</span>
                <span>Description *</span>
                <span>HSN/SAC</span>
                <span>Qty *</span>
                <span>Unit</span>
                <span>Rate (₹) *</span>
                <span />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {supInvForm.items.map((it, idx) => (
                  <div key={idx} className="sup-inv-line-grid">
                    <select
                      className="select"
                      value={it.materialId}
                      onChange={(e) => {
                        const matId = e.target.value;
                        const mat = materials.find((m) => m.id === matId);
                        updateSupInvItem(idx, {
                          materialId: matId,
                          description: mat ? `${mat.name} (${mat.size})` : it.description,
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
                      placeholder="Item / material description *"
                      value={it.description}
                      onChange={(val) => updateSupInvItem(idx, { description: val })}
                      onSelectOption={(opt) => applySavedSupInvItem(idx, opt.data)}
                      options={savedSupInvItemOptions}
                      ariaLabel="Toggle Supplier Invoice Item options"
                    />
                    <input
                      className="input mono"
                      placeholder="HSN"
                      value={it.hsn}
                      onChange={(e) => updateSupInvItem(idx, { hsn: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      className="input mono"
                      placeholder="Qty"
                      value={it.qty}
                      onChange={(e) => updateSupInvItem(idx, { qty: e.target.value })}
                    />
                    <input
                      className="input"
                      placeholder="Unit"
                      value={it.unit}
                      onChange={(e) => updateSupInvItem(idx, { unit: e.target.value })}
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      className="input mono"
                      placeholder="Rate ₹"
                      value={it.rate}
                      onChange={(e) => updateSupInvItem(idx, { rate: e.target.value })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={supInvForm.items.length === 1}
                      onClick={() =>
                        setSupInvForm((prev) => ({
                          ...prev,
                          items: prev.items.filter((_, i) => i !== idx)
                        }))
                      }
                      title="Remove item"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-group full" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={supInvForm.applyRoundOff}
                  onChange={(e) => setSupInvForm({ ...supInvForm, applyRoundOff: e.target.checked })}
                />
                Apply Auto Round-Off
              </label>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {supInvPreviewTotals.isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
              </div>
            </div>

            <div className="form-group full">
              <label className="form-label">Notes / Remarks</label>
              <input
                className="input"
                placeholder="Payment terms, freight or batch remarks..."
                value={supInvForm.notes}
                onChange={(e) => setSupInvForm({ ...supInvForm, notes: e.target.value })}
              />
            </div>

            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 13 }}>
                <span>Taxable: <strong className="mono">{formatINRDecimal(supInvPreviewTotals.taxable)}</strong></span>
                <span>
                  {supInvPreviewTotals.isIntraState
                    ? `CGST + SGST (${supInvPreviewTotals.cgstRate}%+${supInvPreviewTotals.sgstRate}%): `
                    : `IGST (${supInvPreviewTotals.igstRate}%): `}
                  <strong className="mono">{formatINRDecimal(supInvPreviewTotals.totalTax)}</strong>
                </span>
                <span>Grand Total: <strong className="mono" style={{ color: 'var(--accent)' }}>{formatINRDecimal(supInvPreviewTotals.grandTotal)}</strong></span>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {previewSupInv && (
        <Modal
          large
          printable
          printTitle={previewSupInv.invoiceNumber}
          title={`Supplier Invoice — ${previewSupInv.invoiceNumber}`}
          onClose={() => setPreviewSupInv(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewSupInv;
                  setPreviewSupInv(null);
                  openEditSupInvModal(target);
                }}
              >
                Edit Invoice
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const sup = suppliers.find((s) => s.id === previewSupInv.supplierId);
                  const totals = computeSupInvTotals(previewSupInv);
                  const share = buildSupplierInvoiceShare({ inv: previewSupInv, supplier: sup, totals });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const sup = suppliers.find((s) => s.id === previewSupInv.supplierId);
                  const totals = computeSupInvTotals(previewSupInv);
                  const share = buildSupplierInvoiceShare({ inv: previewSupInv, supplier: sup, totals });
                  setWaDocTarget({
                    documentType: 'Supplier Invoice',
                    documentNumber: previewSupInv.invoiceNumber,
                    documentId: previewSupInv.id,
                    recipientName: sup?.name || previewSupInv.supplierName || 'Supplier',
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
            const sup = suppliers.find((s) => s.id === previewSupInv.supplierId);
            const po = purchaseOrders.find((p) => p.id === previewSupInv.poId);
            const itemsList = Array.isArray(previewSupInv.items) ? previewSupInv.items : [];
            const totals = computeSupInvTotals(previewSupInv);
            const totalUnits = itemsList.reduce((s, it) => s + Number(it.qty || 0), 0);
            return (
              <div className="print-doc print-area">
                <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 15, letterSpacing: '0.06em', marginBottom: 8 }}>
                  PURCHASE / SUPPLIER INVOICE
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', border: '1px solid #0f172a' }}>
                  <div style={{ padding: 10, borderRight: '1px solid #0f172a', fontSize: 11.5 }}>
                    <div style={{ fontSize: 10, color: '#475569', fontWeight: 700 }}>SUPPLIER / SELLER</div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{sup?.name || previewSupInv.supplierName || 'Supplier'}</div>
                    {sup?.address && <div>{sup.address}</div>}
                    {sup?.gstNumber && <div>GSTIN/UIN: <strong className="mono">{sup.gstNumber}</strong></div>}
                    {sup?.phone && <div>M: {sup.phone}{sup?.email ? ` · ${sup.email}` : ''}</div>}
                    <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569', fontWeight: 700 }}>BUYER / CONSIGNEE</div>
                      <BrandLogo variant="print" />
                      <div>{COMPANY_INFO.shortAddress} · GSTIN: <span className="mono">{COMPANY_INFO.gstin}</span></div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: 11.5 }}>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Invoice No.</div>
                      <strong className="mono">{previewSupInv.invoiceNumber}</strong>
                    </div>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Dated</div>
                      <strong className="mono">{formatDate(previewSupInv.date)}</strong>
                    </div>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Vendor Bill Ref</div>
                      <div className="mono">{previewSupInv.supplierBillNo || '—'}</div>
                    </div>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>PO Reference</div>
                      <div className="mono">{po?.poNumber || previewSupInv.poReference || previewSupInv.poId || 'Direct'}</div>
                    </div>
                    <div style={{ padding: 6, borderRight: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Place of Supply</div>
                      <div>{previewSupInv.placeOfSupply || 'Gujarat'}</div>
                    </div>
                    <div style={{ padding: 6 }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Status / Due</div>
                      <div><strong>{previewSupInv.status}</strong>{previewSupInv.dueDate ? ` · ${formatDate(previewSupInv.dueDate)}` : ''}</div>
                    </div>
                  </div>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>Sl</th>
                      <th>Description of Goods / Material</th>
                      <th style={{ width: 78 }}>HSN/SAC</th>
                      <th style={{ textAlign: 'right', width: 70 }}>Qty</th>
                      <th style={{ textAlign: 'right', width: 105 }}>Rate</th>
                      <th style={{ textAlign: 'right', width: 120 }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsList.map((it, idx) => {
                      const amt = Number(it.qty || 0) * Number(it.rate || 0);
                      return (
                        <tr key={idx}>
                          <td className="mono">{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{it.description}</td>
                          <td className="mono">{it.hsn || '8415'}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{it.qty} {it.unit || 'NOS'}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(it.rate)}</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINRDecimal(amt)}</td>
                        </tr>
                      );
                    })}
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>Taxable Value</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{formatINRDecimal(totals.taxable)}</td>
                    </tr>
                    {totals.isIntraState ? (
                      <>
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'right' }}>CGST ({totals.cgstRate}%)</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(totals.cgst)}</td>
                        </tr>
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'right' }}>SGST ({totals.sgstRate}%)</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(totals.sgst)}</td>
                        </tr>
                      </>
                    ) : (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'right' }}>IGST ({totals.igstRate}%)</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(totals.igst)}</td>
                      </tr>
                    )}
                    {totals.roundOff !== 0 && (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'right' }}>Round Off</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{totals.roundOff.toFixed(2)}</td>
                      </tr>
                    )}
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={3} style={{ textAlign: 'right', fontWeight: 700 }}>TOTAL ({totalUnits} units)</td>
                      <td colSpan={2} />
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 800, fontSize: 13.5 }}>
                        {formatINRDecimal(totals.grandTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ fontSize: 12, marginBottom: 14 }}>
                  <strong>Amount Chargeable (in words):</strong> {numberToIndianWords(totals.grandTotal)}
                </div>
                {previewSupInv.notes && (
                  <div style={{ fontSize: 11.5, color: '#475569', marginBottom: 12 }}>
                    <strong>Notes:</strong> {previewSupInv.notes}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18, fontSize: 11.5 }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700 }}>For, {COMPANY_INFO.name}</div>
                    <div style={{ marginTop: 26, borderTop: '1px solid #94a3b8', paddingTop: 4 }}>Authorized Signatory</div>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {deleteInvTarget && (
        <Modal
          title={`Delete Invoice — ${deleteInvTarget.invoiceNumber}`}
          onClose={() => setDeleteInvTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteInvTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingInv}
                onClick={async () => {
                  if (deletingInv) return;
                  setDeletingInv(true);
                  try {
                    const ok = await deleteSupplierInvoice(deleteInvTarget.id);
                    if (ok) {
                      if (previewSupInv?.id === deleteInvTarget.id) setPreviewSupInv(null);
                      setDeleteInvTarget(null);
                    }
                  } finally {
                    setDeletingInv(false);
                  }
                }}
              >
                {deletingInv ? 'Deleting...' : 'Delete Invoice'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Are you sure you want to permanently delete supplier invoice{' '}
            <strong className="mono">{deleteInvTarget.invoiceNumber}</strong>? This action cannot be undone.
          </p>
        </Modal>
      )}

      {waPoTarget && (
        <SendPoWhatsAppModal
          po={waPoTarget.po}
          poType={waPoTarget.poType}
          vendorName={waPoTarget.vendorName}
          defaultPhone={waPoTarget.defaultPhone}
          onClose={() => setWaPoTarget(null)}
        />
      )}
      <SendDocumentWhatsAppModal target={waDocTarget} onClose={() => setWaDocTarget(null)} />
      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
