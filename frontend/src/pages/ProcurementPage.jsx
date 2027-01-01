import React, { useEffect, useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { ComboInput } from '../components/ComboInput';
import { BrandLogo } from '../components/BrandLogo';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { SendPoWhatsAppModal } from '../components/SendPoWhatsAppModal';
import { WhatsappPoHistorySection } from '../components/WhatsappPoHistorySection';
import {
  COMPANY_INFO,
  formatDate,
  getStatusBadgeClass,
  isSafeAttachmentDataUrl,
  PROCUREMENT_UOMS,
  sanitizePhoneInput,
  todayISO
} from '../utils/formatters';
import {
  buildProcurementPoCustomItemOptions
} from '../utils/savedItemOptions';
import {
  buildProcurementPoShare,
  downloadActivePrintPdf,
  openEmailShare,
  printWithDocumentTitle
} from '../utils/shareDocument';

function createEmptyCustomPoLine() {
  return {
    localKey: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    materialRequestItemId: '',
    materialName: '',
    materialCategory: '',
    description: '',
    specifications: '',
    approvedQty: null,
    remainingQty: null,
    unit: 'Nos',
    selected: true,
    orderedQty: 1,
    remarks: ''
  };
}

const EMPTY_VENDOR = {
  vendorName: '',
  companyName: '',
  contactPerson: '',
  email: '',
  phone: '',
  address: '',
  gstNumber: '',
  paymentTerms: 'Net 30 Days',
  status: 'Active'
};

export function ProcurementPage({ openRequestId, onClearOpenRequest }) {
  const {
    materialRequests,
    materials,
    vendors,
    procurementOrders,
    materialReceipts,
    procurementNotifications,
    reviewMaterialRequest,
    updateMaterialRequestStatus,
    addVendor,
    updateVendor,
    toggleVendorStatus,
    createProcurementPo,
    updateProcurementPo,
    sendProcurementPo,
    updateProcurementPoStatus,
    recordProcurementReceipt,
    markProcurementNotificationRead,
    markAllProcurementNotificationsRead,
    whatsappMessages,
    addToast
  } = useErp();

  const [tab, setTab] = useState('requests');
  const [search, setSearch] = useState('');
  const [mrStatusFilter, setMrStatusFilter] = useState('All');
  const [poStatusFilter, setPoStatusFilter] = useState('All');
  const [vendorSearch, setVendorSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [rowDetail, setRowDetail] = useState(null);
  const [waPoTarget, setWaPoTarget] = useState(null);

  // Review Request Modal State
  const [reviewMrId, setReviewMrId] = useState(null);
  const [reviewDraft, setReviewDraft] = useState({ reviewNotes: '', items: [] });

  // Vendor Modal State
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState(null);
  const [vendorForm, setVendorForm] = useState(EMPTY_VENDOR);

  // Non-Priced PO Create / Edit Modal State
  const [showPoModal, setShowPoModal] = useState(false);
  const [editingPoId, setEditingPoId] = useState(null);
  const [poForm, setPoForm] = useState({
    materialRequestId: '',
    projectName: '',
    vendorId: '',
    vendorName: '',
    expectedDeliveryDate: '',
    deliveryAddress: '',
    paymentTerms: '',
    deliveryInstructions: '',
    remarks: '',
    items: []
  });

  // Preview Non-Priced PO PDF Modal
  const [previewPoId, setPreviewPoId] = useState(null);

  // Send PO to Vendor Modal
  const [sendPoId, setSendPoId] = useState(null);
  const [sendEmailForm, setSendEmailForm] = useState({
    recipientEmail: '',
    remarks: '',
    launchMailClient: false
  });

  // Material Receiving Modal
  const [receivePoId, setReceivePoId] = useState(null);
  const [receiptForm, setReceiptForm] = useState({
    challanNumber: '',
    receivedDate: todayISO(),
    deliveryRemarks: '',
    supportingDocumentName: '',
    supportingDocumentData: '',
    items: []
  });

  const dashboardStats = useMemo(() => {
    const mrs = materialRequests || [];
    const pos = procurementOrders || [];
    return {
      totalRequests: mrs.length,
      pendingRequests: mrs.filter((m) => m.status === 'Pending Admin Review').length,
      underReview: mrs.filter((m) => m.status === 'Under Review').length,
      approvedRequests: mrs.filter((m) => m.status === 'Approved').length,
      partiallyApproved: mrs.filter((m) => m.status === 'Partially Approved').length,
      rejectedRequests: mrs.filter((m) => m.status === 'Rejected').length,
      purchaseOrdersGenerated: pos.length,
      ordersPendingDelivery: pos.filter((p) =>
        ['Draft', 'Sent to Vendor', 'Acknowledged', 'Partially Received'].includes(p.status)
      ).length,
      completedOrders: pos.filter((p) => ['Fully Received', 'Completed'].includes(p.status)).length
    };
  }, [materialRequests, procurementOrders]);

  const unreadNotifications = useMemo(
    () => (procurementNotifications || []).filter((n) => !n.isRead),
    [procurementNotifications]
  );

  const reviewMr = useMemo(
    () => (reviewMrId ? (materialRequests || []).find((m) => m.id === reviewMrId) || null : null),
    [materialRequests, reviewMrId]
  );

  const previewPo = useMemo(
    () => (previewPoId ? (procurementOrders || []).find((p) => p.id === previewPoId) || null : null),
    [procurementOrders, previewPoId]
  );

  const sendPoTarget = useMemo(
    () => (sendPoId ? (procurementOrders || []).find((p) => p.id === sendPoId) || null : null),
    [procurementOrders, sendPoId]
  );

  const receivePoTarget = useMemo(
    () => (receivePoId ? (procurementOrders || []).find((p) => p.id === receivePoId) || null : null),
    [procurementOrders, receivePoId]
  );

  const openReviewModal = (mr) => {
    if (!mr) return;
    setReviewMrId(mr.id);
    setReviewDraft({
      reviewNotes: mr.reviewNotes || '',
      items: (mr.items || []).map((it) => ({
        id: it.id,
        materialName: it.materialName,
        materialCategory: it.materialCategory,
        description: it.description,
        specifications: it.specifications,
        requestedQty: Number(it.requestedQty || 0),
        unit: it.unit,
        remarks: it.remarks,
        attachmentName: it.attachmentName,
        attachmentData: it.attachmentData,
        itemStatus: it.itemStatus === 'Rejected' ? 'Rejected' : 'Approved',
        approvedQty:
          it.itemStatus === 'Rejected'
            ? 0
            : Number(it.approvedQty) > 0
            ? Number(it.approvedQty)
            : Number(it.requestedQty || 0),
        adminRemarks: it.adminRemarks || ''
      }))
    });
    const unreadMatch = unreadNotifications.find((n) => n.requestId === mr.id);
    if (unreadMatch) markProcurementNotificationRead(unreadMatch.id);
  };

  useEffect(() => {
    if (openRequestId) {
      const target = (materialRequests || []).find((m) => m.id === openRequestId);
      if (target) {
        setTab('requests');
        openReviewModal(target);
      }
      onClearOpenRequest?.();
    }
  }, [openRequestId, materialRequests]);

  const activeVendors = useMemo(
    () => (vendors || []).filter((v) => v.status === 'Active'),
    [vendors]
  );

  const hasOrderableMrItems = (mr) =>
    Boolean(mr) &&
    ['Approved', 'Partially Approved', 'PO Generated', 'Partially Ordered', 'Partially Received'].includes(mr.status) &&
    (mr.items || []).some((it) => it.itemStatus === 'Approved' && Number(it.remainingApprovedQty || 0) > 0);

  const eligibleMrsForPo = useMemo(
    () => (materialRequests || []).filter(hasOrderableMrItems),
    [materialRequests]
  );

  const buildPoLinesFromMr = (mr) =>
    (mr?.items || [])
      .filter((it) => it.itemStatus === 'Approved' && Number(it.remainingApprovedQty || 0) > 0)
      .map((it) => ({
        materialRequestItemId: it.id,
        materialName: it.materialName,
        materialCategory: it.materialCategory,
        description: it.description,
        specifications: it.specifications || '',
        approvedQty: Number(it.approvedQty || 0),
        remainingQty: Number(it.remainingApprovedQty || 0),
        unit: it.unit,
        selected: true,
        orderedQty: Number(it.remainingApprovedQty || 0),
        remarks: ''
      }));

  const savedCustomPoItemOptions = useMemo(
    () => buildProcurementPoCustomItemOptions({ procurementOrders, materialRequests, materials }),
    [procurementOrders, materialRequests, materials]
  );

  const openCreatePoModal = (mr = null) => {
    const chosenMr = mr || eligibleMrsForPo[0] || null;
    const firstVendor = activeVendors[0] || null;
    setEditingPoId(null);
    setPoForm({
      materialRequestId: chosenMr?.id || '',
      projectName: chosenMr?.projectName || '',
      vendorId: firstVendor?.id || '',
      vendorName: firstVendor?.vendorName || '',
      expectedDeliveryDate: '',
      deliveryAddress: chosenMr?.projectLocation || '',
      paymentTerms: firstVendor?.paymentTerms || 'Net 30 Days',
      deliveryInstructions: '',
      remarks: '',
      items: chosenMr ? buildPoLinesFromMr(chosenMr) : [createEmptyCustomPoLine()]
    });
    setShowPoModal(true);
  };

  const openEditPoModal = (po) => {
    const mr = po.materialRequestId ? (materialRequests || []).find((m) => m.id === po.materialRequestId) : null;
    const lines = (po.items || []).map((pi, idx) => {
      if (!pi.materialRequestItemId) {
        return {
          localKey: pi.id || `custom-edit-${idx}`,
          materialRequestItemId: '',
          materialName: pi.materialName || '',
          materialCategory: pi.materialCategory || '',
          description: pi.description || '',
          specifications: pi.specifications || '',
          approvedQty: null,
          remainingQty: null,
          unit: pi.unit || 'Nos',
          selected: true,
          orderedQty: Number(pi.orderedQty || 1),
          remarks: pi.remarks || ''
        };
      }
      const mrIt = (mr?.items || []).find((x) => x.id === pi.materialRequestItemId);
      const maxAllowed = Number(pi.orderedQty || 0) + Number(mrIt?.remainingApprovedQty || 0);
      return {
        materialRequestItemId: pi.materialRequestItemId,
        materialName: pi.materialName,
        materialCategory: pi.materialCategory,
        description: pi.description,
        specifications: pi.specifications || '',
        approvedQty: Number(mrIt?.approvedQty || pi.orderedQty),
        remainingQty: maxAllowed,
        unit: pi.unit,
        selected: true,
        orderedQty: Number(pi.orderedQty || 0),
        remarks: pi.remarks || ''
      };
    });
    setEditingPoId(po.id);
    setPoForm({
      materialRequestId: po.materialRequestId || '',
      projectName: po.projectName || '',
      vendorId: po.vendorId || '',
      vendorName: po.vendorName || '',
      expectedDeliveryDate: po.expectedDeliveryDate || '',
      deliveryAddress: po.deliveryAddress || '',
      paymentTerms: po.paymentTerms || '',
      deliveryInstructions: po.deliveryInstructions || '',
      remarks: po.remarks || '',
      items: lines.length > 0 ? lines : [createEmptyCustomPoLine()]
    });
    setShowPoModal(true);
  };

  const addCustomPoItem = () => {
    setPoForm((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyCustomPoLine()]
    }));
  };

  const updatePoItemAt = (targetIdx, patch) => {
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === targetIdx ? { ...it, ...patch } : it))
    }));
  };

  const applySavedCustomPoItem = (targetIdx, data) => {
    if (!data) return;
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) =>
        i === targetIdx
          ? {
              ...it,
              materialName: data.materialName || it.materialName,
              materialCategory: data.materialCategory ?? it.materialCategory,
              specifications: data.specifications ?? it.specifications,
              unit: data.unit || it.unit
            }
          : it
      )
    }));
  };

  const openSendPoModal = (po) => {
    setSendPoId(po.id);
    setSendEmailForm({
      recipientEmail: po.vendorEmail || '',
      remarks: '',
      launchMailClient: false
    });
  };

  const openReceivePoModal = (po) => {
    setReceivePoId(po.id);
    setReceiptForm({
      challanNumber: '',
      receivedDate: todayISO(),
      deliveryRemarks: '',
      supportingDocumentName: '',
      supportingDocumentData: '',
      items: (po.items || []).map((it) => ({
        purchaseOrderItemId: it.id,
        materialName: it.materialName,
        unit: it.unit,
        orderedQty: Number(it.orderedQty || 0),
        previouslyReceivedQty: Number(it.receivedQty || 0),
        pendingQty: Math.max(0, Number(it.orderedQty || 0) - Number(it.receivedQty || 0)),
        newlyReceivedQty: Math.max(0, Number(it.orderedQty || 0) - Number(it.receivedQty || 0)),
        damagedQty: 0
      }))
    });
  };

  const handleReceiptDocUpload = (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      addToast('Supporting document must be 2 MB or smaller.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptForm((prev) => ({
        ...prev,
        supportingDocumentName: file.name,
        supportingDocumentData: String(reader.result || '')
      }));
    };
    reader.readAsDataURL(file);
  };

  const filteredMrs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (materialRequests || []).filter((mr) => {
      if (mrStatusFilter !== 'All' && mr.status !== mrStatusFilter) return false;
      if (!q) return true;
      return (
        mr.requestNumber.toLowerCase().includes(q) ||
        mr.projectName.toLowerCase().includes(q) ||
        mr.projectLocation.toLowerCase().includes(q) ||
        mr.technicianName.toLowerCase().includes(q)
      );
    });
  }, [materialRequests, search, mrStatusFilter]);

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (procurementOrders || []).filter((po) => {
      if (poStatusFilter !== 'All' && po.status !== poStatusFilter) return false;
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.requestNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        po.vendorCompany.toLowerCase().includes(q) ||
        po.projectName.toLowerCase().includes(q)
      );
    });
  }, [procurementOrders, search, poStatusFilter]);

  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    return (vendors || []).filter((v) => {
      if (!q) return true;
      return (
        v.vendorName.toLowerCase().includes(q) ||
        v.companyName.toLowerCase().includes(q) ||
        v.contactPerson.toLowerCase().includes(q) ||
        v.gstNumber.toLowerCase().includes(q)
      );
    });
  }, [vendors, vendorSearch]);

  const combinedHistory = useMemo(() => {
    const mrHist = (materialRequests || []).flatMap((mr) =>
      (mr.history || []).map((h) => ({ ...h, docType: 'Material Request', docNumber: mr.requestNumber }))
    );
    const poHist = (procurementOrders || []).flatMap((po) =>
      (po.history || []).map((h) => ({ ...h, docType: 'Purchase Order', docNumber: po.poNumber }))
    );
    return [...mrHist, ...poHist].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [materialRequests, procurementOrders]);

  const selectedPoMr = useMemo(
    () => (materialRequests || []).find((m) => m.id === poForm.materialRequestId) || null,
    [materialRequests, poForm.materialRequestId]
  );

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Material Management &amp; Procurement POs</h1>
          <p className="page-subtitle">
            Review technician material requests, manage vendors, issue quantity-only Purchase Orders &amp; track site deliveries (Zero Pricing)
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setEditingVendorId(null);
              setVendorForm(EMPTY_VENDOR);
              setShowVendorModal(true);
            }}
          >
            <Icon name="plus" size={16} /> Add Vendor
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCreatePoModal()}
          >
            <Icon name="plus" size={16} /> Generate Purchase Order
          </button>
        </div>
      </div>

      {/* Unread Material Request Alerts */}
      {unreadNotifications.length > 0 && (
        <div
          className="card no-print"
          style={{
            padding: 14,
            marginBottom: 18,
            borderColor: 'rgba(217, 119, 6, 0.45)',
            background: 'var(--amber-soft)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="bell" size={16} /> New Technician Material Request Notifications ({unreadNotifications.length})
            </strong>
            <button type="button" className="btn btn-ghost btn-sm" onClick={markAllProcurementNotificationsRead}>
              Mark All Read
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {unreadNotifications.map((n) => {
              const mr = (materialRequests || []).find((m) => m.id === n.requestId);
              return (
                <div
                  key={n.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                    background: 'var(--bg-surface)',
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border)'
                  }}
                >
                  <div style={{ fontSize: 12.5 }}>
                    <strong className="mono">{n.requestNumber}</strong> · {n.projectName} ({n.projectLocation}) ·{' '}
                    <strong>{n.technicianName}</strong> · <span className="mono">{n.materialCount} material(s)</span> ·{' '}
                    <span className="mono">{formatDate(n.submissionDate)}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => mr && openReviewModal(mr)}
                  >
                    Open Request
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin Dashboard KPIs (Zero Monetary Pricing) */}
      <div className="kpi-grid no-print">
        <div className="kpi-card">
          <span className="kpi-label">Total Requests</span>
          <span className="kpi-value">{dashboardStats.totalRequests}</span>
        </div>
        <div className="kpi-card" style={{ '--kpi-accent': 'var(--amber)' }}>
          <span className="kpi-label">Pending Requests</span>
          <span className="kpi-value" style={{ color: 'var(--amber)' }}>{dashboardStats.pendingRequests}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Under Review</span>
          <span className="kpi-value">{dashboardStats.underReview}</span>
        </div>
        <div className="kpi-card" style={{ '--kpi-accent': 'var(--emerald)' }}>
          <span className="kpi-label">Approved Requests</span>
          <span className="kpi-value" style={{ color: 'var(--emerald)' }}>{dashboardStats.approvedRequests}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Partially Approved</span>
          <span className="kpi-value" style={{ color: 'var(--accent)' }}>{dashboardStats.partiallyApproved}</span>
        </div>
        <div className="kpi-card" style={{ '--kpi-accent': 'var(--rose)' }}>
          <span className="kpi-label">Rejected Requests</span>
          <span className="kpi-value" style={{ color: 'var(--rose)' }}>{dashboardStats.rejectedRequests}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">POs Generated</span>
          <span className="kpi-value">{dashboardStats.purchaseOrdersGenerated}</span>
        </div>
        <div className="kpi-card" style={{ '--kpi-accent': 'var(--amber)' }}>
          <span className="kpi-label">Pending Delivery</span>
          <span className="kpi-value" style={{ color: 'var(--amber)' }}>{dashboardStats.ordersPendingDelivery}</span>
        </div>
        <div className="kpi-card" style={{ '--kpi-accent': 'var(--emerald)' }}>
          <span className="kpi-label">Completed Orders</span>
          <span className="kpi-value" style={{ color: 'var(--emerald)' }}>{dashboardStats.completedOrders}</span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="tabs no-print">
        <button type="button" className={`tab-btn ${tab === 'requests' ? 'active' : ''}`} onClick={() => setTab('requests')}>
          Material Requests ({(materialRequests || []).length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'vendors' ? 'active' : ''}`} onClick={() => setTab('vendors')}>
          Vendors ({(vendors || []).length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          Purchase Orders ({(procurementOrders || []).length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'receiving' ? 'active' : ''}`} onClick={() => setTab('receiving')}>
          Material Receiving ({(materialReceipts || []).length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>
          Status History ({combinedHistory.length})
        </button>
      </div>

      {/* TAB 1: Material Requests List */}
      {tab === 'requests' && (
        <div className="card no-print">
          <div className="toolbar">
            <input
              className="input"
              style={{ minWidth: 240, flex: 1 }}
              placeholder="Search Request #, Project, Location or Technician..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select className="select" value={mrStatusFilter} onChange={(e) => setMrStatusFilter(e.target.value)}>
              <option value="All">Status: All</option>
              {[
                'Pending Admin Review',
                'Under Review',
                'Partially Approved',
                'Approved',
                'Rejected',
                'PO Generated',
                'Partially Ordered',
                'Ordered',
                'Partially Received',
                'Completed'
              ].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Request #</th>
                  <th>Date</th>
                  <th>Project Name &amp; Location</th>
                  <th>Technician</th>
                  <th className="text-right">Materials</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMrs.map((mr) => {
                  const canCreatePo = hasOrderableMrItems(mr);
                  return (
                    <tr
                      key={mr.id}
                      className="clickable-row"
                      onClick={(e) => {
                        if (shouldIgnoreRowClick(e)) return;
                        openReviewModal(mr);
                      }}
                    >
                      <td className="mono" style={{ fontWeight: 700 }}>{mr.requestNumber}</td>
                      <td className="mono">{formatDate(mr.requestDate)}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{mr.projectName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          <span className="mono">{mr.jobId}</span> · {mr.projectLocation}
                        </div>
                      </td>
                      <td>{mr.technicianName}</td>
                      <td className="text-right mono">{(mr.items || []).length} item{(mr.items || []).length === 1 ? '' : 's'}</td>
                      <td><span className={`badge ${getStatusBadgeClass(mr.status)}`}>{mr.status}</span></td>
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openReviewModal(mr)}>
                            Review / View
                          </button>
                          {canCreatePo && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreatePoModal(mr)}>
                              Generate PO
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredMrs.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No technician material requests yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Vendors CRUD (Zero Pricing) */}
      {tab === 'vendors' && (
        <div className="card no-print">
          <div className="toolbar">
            <input
              className="input"
              style={{ minWidth: 240, flex: 1 }}
              placeholder="Search Vendor Name, Company, Contact or GST..."
              value={vendorSearch}
              onChange={(e) => setVendorSearch(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingVendorId(null);
                setVendorForm(EMPTY_VENDOR);
                setShowVendorModal(true);
              }}
            >
              + Add Vendor
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Vendor &amp; Company</th>
                  <th>Contact Person</th>
                  <th>Email &amp; Phone</th>
                  <th>Address &amp; GST</th>
                  <th>Payment Terms</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredVendors.map((v) => (
                  <tr
                    key={v.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Vendor Details — ${v.vendorName}`,
                        subtitle: v.companyName || v.id,
                        badge: v.status,
                        fields: [
                          { label: 'Vendor ID', value: v.id, mono: true },
                          { label: 'Vendor Name', value: v.vendorName },
                          { label: 'Company Name', value: v.companyName },
                          { label: 'Contact Person', value: v.contactPerson },
                          { label: 'Email', value: v.email },
                          { label: 'Phone', value: v.phone, mono: true },
                          { label: 'GST Number', value: v.gstNumber, mono: true },
                          { label: 'Payment Terms', value: v.paymentTerms },
                          { label: 'Address', value: v.address, full: true }
                        ],
                        actions: [
                          {
                            label: 'Edit Vendor',
                            variant: 'secondary',
                            onClick: () => {
                              setEditingVendorId(v.id);
                              setVendorForm({ ...EMPTY_VENDOR, ...v });
                              setShowVendorModal(true);
                            }
                          }
                        ]
                      });
                    }}
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>{v.vendorName}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{v.companyName}</div>
                    </td>
                    <td>{v.contactPerson || '—'}</td>
                    <td style={{ fontSize: 12 }}>
                      <div>{v.email || '—'}</div>
                      <div className="mono" style={{ color: 'var(--text-muted)' }}>{v.phone || '—'}</div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div>{v.address || '—'}</div>
                      {v.gstNumber && <div className="mono" style={{ color: 'var(--text-muted)' }}>GST: {v.gstNumber}</div>}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{v.paymentTerms || '—'}</td>
                    <td><span className={`badge ${getStatusBadgeClass(v.status)}`}>{v.status}</span></td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setEditingVendorId(v.id);
                            setVendorForm({ ...EMPTY_VENDOR, ...v });
                            setShowVendorModal(true);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${v.status === 'Active' ? 'btn-danger' : 'btn-success'}`}
                          onClick={() => toggleVendorStatus(v.id, v.status === 'Active' ? 'Inactive' : 'Active')}
                        >
                          {v.status === 'Active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredVendors.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No vendors added yet. Click <strong>+ Add Vendor</strong> to add one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Non-Priced Purchase Orders */}
      {tab === 'orders' && (
        <div className="card no-print">
          <div className="toolbar">
            <input
              className="input"
              style={{ minWidth: 240, flex: 1 }}
              placeholder="Search PO #, MR #, Vendor or Project..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select className="select" value={poStatusFilter} onChange={(e) => setPoStatusFilter(e.target.value)}>
              <option value="All">Status: All</option>
              {['Draft', 'Sent to Vendor', 'Acknowledged', 'Partially Received', 'Fully Received', 'Completed', 'Cancelled'].map(
                (s) => (
                  <option key={s} value={s}>{s}</option>
                )
              )}
            </select>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>PO # / Request #</th>
                  <th>Vendor</th>
                  <th>Project &amp; Location</th>
                  <th>Expected Delivery</th>
                  <th className="text-right">Ord / Rec / Pend</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPos.map((po) => {
                  const canReceive = ['Sent to Vendor', 'Acknowledged', 'Partially Received'].includes(po.status);
                  return (
                    <tr
                      key={po.id}
                      className="clickable-row"
                      onClick={(e) => {
                        if (shouldIgnoreRowClick(e)) return;
                        setRowDetail({
                          title: `Purchase Order — ${po.poNumber}`,
                          subtitle: `${po.vendorCompany || po.vendorName} · ${po.projectName}`,
                          badge: po.status,
                          fields: [
                            { label: 'PO Number', value: po.poNumber, mono: true },
                            { label: 'PO Date', value: formatDate(po.poDate), mono: true },
                            { label: 'Material Request #', value: po.requestNumber || 'Standalone / Direct PO', mono: true },
                            { label: 'Project Name', value: po.projectName || 'Direct Material Procurement' },
                            { label: 'Project Location', value: po.projectLocation },
                            { label: 'Vendor Name', value: po.vendorName },
                            { label: 'Vendor Email', value: po.vendorEmail || '—' },
                            { label: 'Expected Delivery', value: po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : '—', mono: true },
                            { label: 'Sent Timestamp / Recipient', value: po.sentAt ? `${po.sentAt} → ${po.sentRecipient}` : 'Not Sent Yet' },
                            { label: 'Delivery Address', value: po.deliveryAddress, full: true }
                          ],
                          itemsTitle: `Ordered Materials (Non-Priced · ${(po.items || []).length})`,
                          itemColumns: [
                            { key: 'materialName', label: 'Material' },
                            { key: 'specifications', label: 'Specifications' },
                            { key: 'orderedQty', label: 'Ordered', align: 'right', mono: true, render: (r) => `${r.orderedQty} ${r.unit}` },
                            { key: 'receivedQty', label: 'Received', align: 'right', mono: true, render: (r) => `${r.receivedQty} ${r.unit}` },
                            { key: 'pendingQty', label: 'Pending', align: 'right', mono: true, render: (r) => `${r.pendingQty} ${r.unit}` }
                          ],
                          items: po.items || [],
                          actions: [
                            { label: 'Preview PO PDF', variant: 'primary', onClick: () => setPreviewPoId(po.id) }
                          ]
                        });
                      }}
                    >
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{po.poNumber}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {po.requestNumber ? `MR: ${po.requestNumber}` : 'Direct / Standalone PO'}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{po.vendorName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{po.vendorEmail || po.vendorPhone || '—'}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{po.projectName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{po.projectLocation}</div>
                      </td>
                      <td className="mono">{po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : '—'}</td>
                      <td className="text-right mono">
                        {po.totalOrderedQty} / <span style={{ color: 'var(--emerald)' }}>{po.totalReceivedQty}</span> / {po.totalPendingQty}
                      </td>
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
                          {po.status === 'Draft' && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditPoModal(po)}>
                              Edit
                            </button>
                          )}
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewPoId(po.id)}>
                            PO PDF
                          </button>
                          {po.status !== 'Cancelled' && (
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() =>
                                setWaPoTarget({
                                  po,
                                  poType: 'procurement',
                                  vendorName: po.vendorCompany || po.vendorName,
                                  defaultPhone: po.vendorPhone || ''
                                })
                              }
                            >
                              <Icon name="message" size={13} /> Send PO via WhatsApp
                            </button>
                          )}
                          {po.status === 'Draft' && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => openSendPoModal(po)}>
                              Send PO
                            </button>
                          )}
                          {po.status === 'Sent to Vendor' && (
                            <button
                              type="button"
                              className="btn btn-outline-accent btn-sm"
                              onClick={() => updateProcurementPoStatus(po.id, 'Acknowledged', 'Vendor acknowledged PO')}
                            >
                              Acknowledge
                            </button>
                          )}
                          {canReceive && (
                            <button type="button" className="btn btn-success btn-sm" onClick={() => openReceivePoModal(po)}>
                              + Receive
                            </button>
                          )}
                          {po.status === 'Fully Received' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => updateProcurementPoStatus(po.id, 'Completed', 'Order completed')}
                            >
                              Mark Complete
                            </button>
                          )}
                          {['Draft', 'Sent to Vendor', 'Acknowledged'].includes(po.status) && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => updateProcurementPoStatus(po.id, 'Cancelled', 'Cancelled by Admin')}
                            >
                              Cancel PO
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredPos.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No Purchase Orders generated yet. Approve a Material Request first, then click <strong>+ Generate Purchase Order</strong>.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Material Receiving & Partial Delivery Tracking */}
      {tab === 'receiving' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} className="no-print">
          <div className="card">
            <div className="card-header">
              <span className="card-title">Purchase Orders Awaiting Delivery / Partial Receipts</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>PO #</th>
                    <th>Vendor</th>
                    <th>Project</th>
                    <th className="text-right">Ordered Qty</th>
                    <th className="text-right">Received Qty</th>
                    <th className="text-right">Pending Qty</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(procurementOrders || [])
                    .filter((p) => ['Sent to Vendor', 'Acknowledged', 'Partially Received'].includes(p.status))
                    .map((po) => (
                      <tr key={po.id}>
                        <td className="mono" style={{ fontWeight: 700 }}>{po.poNumber}</td>
                        <td>{po.vendorName}</td>
                        <td>{po.projectName}</td>
                        <td className="text-right mono">{po.totalOrderedQty}</td>
                        <td className="text-right mono" style={{ color: 'var(--emerald)' }}>{po.totalReceivedQty}</td>
                        <td className="text-right mono" style={{ color: 'var(--amber)' }}>{po.totalPendingQty}</td>
                        <td><span className={`badge ${getStatusBadgeClass(po.status)}`}>{po.status}</span></td>
                        <td className="text-right">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openReceivePoModal(po)}>
                            Record Delivery
                          </button>
                        </td>
                      </tr>
                    ))}
                  {(procurementOrders || []).filter((p) => ['Sent to Vendor', 'Acknowledged', 'Partially Received'].includes(p.status)).length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                        No sent POs currently awaiting delivery.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span className="card-title">Material Receiving History ({(materialReceipts || []).length})</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Receipt #</th>
                    <th>Date</th>
                    <th>PO # / Challan #</th>
                    <th>Material Name</th>
                    <th className="text-right">Ord</th>
                    <th className="text-right">Prev Rec</th>
                    <th className="text-right">Newly Rec</th>
                    <th className="text-right">Pending</th>
                    <th className="text-right">Damaged</th>
                    <th>Remarks &amp; Doc</th>
                  </tr>
                </thead>
                <tbody>
                  {(materialReceipts || []).map((rc) => (
                    <tr key={rc.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>{rc.receiptNumber}</td>
                      <td className="mono">{formatDate(rc.receivedDate)}</td>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>{rc.poNumber}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Challan: {rc.challanNumber}</div>
                      </td>
                      <td style={{ fontWeight: 600 }}>{rc.materialName}</td>
                      <td className="text-right mono">{rc.orderedQty}</td>
                      <td className="text-right mono">{rc.previouslyReceivedQty}</td>
                      <td className="text-right mono" style={{ color: 'var(--emerald)', fontWeight: 700 }}>{rc.newlyReceivedQty}</td>
                      <td className="text-right mono" style={{ color: rc.pendingQty > 0 ? 'var(--amber)' : 'var(--emerald)' }}>{rc.pendingQty}</td>
                      <td className="text-right mono" style={{ color: rc.damagedQty > 0 ? 'var(--rose)' : 'inherit' }}>{rc.damagedQty}</td>
                      <td style={{ fontSize: 12 }}>
                        <div>{rc.deliveryRemarks || '—'}</div>
                        {rc.supportingDocumentName && (
                          <a href={rc.supportingDocumentData || '#'} download={rc.supportingDocumentName} style={{ color: 'var(--accent)', fontSize: 11 }}>
                            {rc.supportingDocumentName}
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(materialReceipts || []).length === 0 && (
                    <tr>
                      <td colSpan={10} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                        No material deliveries recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Combined Audit History */}
      {tab === 'history' && (
        <div className="card table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Document</th>
                <th>Action</th>
                <th>Status Transition</th>
                <th>Remarks</th>
                <th>Actor</th>
              </tr>
            </thead>
            <tbody>
              {combinedHistory.map((h) => (
                <tr key={h.id}>
                  <td className="mono">{h.createdAt}</td>
                  <td>
                    <div className="mono" style={{ fontWeight: 700 }}>{h.docNumber}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{h.docType}</div>
                  </td>
                  <td style={{ fontWeight: 600 }}>{h.action}</td>
                  <td>
                    {h.fromStatus && <span className="badge badge-neutral" style={{ marginRight: 6 }}>{h.fromStatus}</span>}
                    {h.fromStatus && '→ '}
                    <span className={`badge ${getStatusBadgeClass(h.toStatus)}`}>{h.toStatus}</span>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{h.remarks || '—'}</td>
                  <td>{h.actorName}</td>
                </tr>
              ))}
              {combinedHistory.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    No status transitions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: Review & Approve / Reject Material Request */}
      {reviewMr && (
        <Modal
          large
          title={`Review Material Request — ${reviewMr.requestNumber}`}
          onClose={() => setReviewMrId(null)}
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {reviewMr.status === 'Pending Admin Review' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={saving}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        await updateMaterialRequestStatus(reviewMr.id, 'Under Review', 'Admin opened review');
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    Mark Under Review
                  </button>
                )}
                {['Pending Admin Review', 'Under Review', 'Approved', 'Partially Approved'].includes(reviewMr.status) &&
                  (reviewMr.purchaseOrders || []).filter((p) => p.status !== 'Cancelled').length === 0 && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={saving}
                      onClick={async () => {
                        if (!reviewDraft.reviewNotes.trim()) {
                          addToast('Enter rejection remarks before rejecting the request.', 'warning');
                          return;
                        }
                        setSaving(true);
                        try {
                          const updated = await reviewMaterialRequest(reviewMr.id, {
                            decision: 'Reject Request',
                            reviewNotes: reviewDraft.reviewNotes,
                            items: reviewDraft.items
                          });
                          if (updated) setReviewMrId(null);
                        } finally {
                          setSaving(false);
                        }
                      }}
                    >
                      Reject Complete Request
                    </button>
                  )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setReviewMrId(null)}>
                  Close
                </button>
                {hasOrderableMrItems(reviewMr) && (
                    <button
                      type="button"
                      className="btn btn-outline-accent"
                      onClick={() => {
                        const target = reviewMr;
                        setReviewMrId(null);
                        openCreatePoModal(target);
                      }}
                    >
                      Generate Purchase Order
                    </button>
                  )}
                {['Pending Admin Review', 'Under Review', 'Approved', 'Partially Approved'].includes(reviewMr.status) &&
                  (reviewMr.purchaseOrders || []).filter((p) => p.status !== 'Cancelled').length === 0 && (
                    <>
                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={saving}
                        onClick={async () => {
                          setSaving(true);
                          try {
                            const updated = await reviewMaterialRequest(reviewMr.id, {
                              decision: 'Approve All',
                              reviewNotes: reviewDraft.reviewNotes,
                              items: reviewDraft.items
                            });
                            if (updated) openReviewModal(updated);
                          } finally {
                            setSaving(false);
                          }
                        }}
                      >
                        Approve Complete Request
                      </button>
                      <button
                        type="submit"
                        form="mr-review-form"
                        className="btn btn-primary"
                        disabled={saving}
                      >
                        {saving ? 'Saving...' : 'Save Item Review'}
                      </button>
                    </>
                  )}
              </div>
            </div>
          }
        >
          <form
            id="mr-review-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              for (const it of reviewDraft.items) {
                if (it.itemStatus === 'Approved') {
                  const qty = Number(it.approvedQty);
                  if (!Number.isFinite(qty) || qty <= 0) {
                    addToast(`Approved Qty for "${it.materialName}" must be > 0 or mark it Rejected.`, 'warning');
                    return;
                  }
                  if (qty > Number(it.requestedQty)) {
                    addToast(`Approved Qty for "${it.materialName}" cannot exceed Requested Qty (${it.requestedQty}).`, 'warning');
                    return;
                  }
                }
              }
              setSaving(true);
              try {
                const updated = await reviewMaterialRequest(reviewMr.id, {
                  decision: 'Custom',
                  reviewNotes: reviewDraft.reviewNotes,
                  items: reviewDraft.items
                });
                if (updated) openReviewModal(updated);
              } finally {
                setSaving(false);
              }
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div className="card" style={{ padding: 14, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, fontSize: 13 }}>
                <div><strong>Request #:</strong> <span className="mono">{reviewMr.requestNumber}</span></div>
                <div><strong>Project:</strong> {reviewMr.projectName}</div>
                <div><strong>Location:</strong> {reviewMr.projectLocation}</div>
                <div><strong>Technician:</strong> {reviewMr.technicianName}</div>
                <div><strong>Request Date:</strong> <span className="mono">{formatDate(reviewMr.requestDate)}</span></div>
                <div><strong>Status:</strong> <span className={`badge ${getStatusBadgeClass(reviewMr.status)}`}>{reviewMr.status}</span></div>
              </div>
            </div>

            <div className="table-wrap card">
              <table className="table">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Description</th>
                    <th className="text-right">Requested Qty</th>
                    <th>Unit</th>
                    <th className="text-right">Approved Qty</th>
                    <th>Decision</th>
                    <th>Admin Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {reviewDraft.items.map((it, idx) => {
                    const locked =
                      !['Pending Admin Review', 'Under Review', 'Approved', 'Partially Approved'].includes(reviewMr.status) ||
                      (reviewMr.purchaseOrders || []).some((p) => p.status !== 'Cancelled');
                    return (
                      <tr key={it.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{it.materialName}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{it.materialCategory}</div>
                          {it.attachmentName &&
                            (isSafeAttachmentDataUrl(it.attachmentData) ? (
                              <a href={it.attachmentData} download={it.attachmentName} style={{ fontSize: 11, color: 'var(--accent)' }}>
                                {it.attachmentName}
                              </a>
                            ) : (
                              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{it.attachmentName}</span>
                            ))}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div>{it.description || '—'}</div>
                          {it.specifications && <div style={{ color: 'var(--text-muted)' }}>{it.specifications}</div>}
                          {it.remarks && <div style={{ color: 'var(--amber)' }}>Tech: {it.remarks}</div>}
                        </td>
                        <td className="text-right mono" style={{ fontWeight: 600 }}>{it.requestedQty}</td>
                        <td>{it.unit}</td>
                        <td className="text-right" style={{ width: 115 }}>
                          <input
                            type="number"
                            min="0"
                            max={it.requestedQty}
                            step="any"
                            disabled={locked || it.itemStatus === 'Rejected'}
                            className="input mono text-right"
                            value={it.itemStatus === 'Rejected' ? 0 : it.approvedQty}
                            onChange={(e) =>
                              setReviewDraft((prev) => ({
                                ...prev,
                                items: prev.items.map((r, i) => (i === idx ? { ...r, approvedQty: e.target.value } : r))
                              }))
                            }
                          />
                        </td>
                        <td style={{ width: 125 }}>
                          <select
                            className="select"
                            disabled={locked}
                            value={it.itemStatus}
                            onChange={(e) => {
                              const nextSt = e.target.value;
                              setReviewDraft((prev) => ({
                                ...prev,
                                items: prev.items.map((r, i) =>
                                  i === idx
                                    ? {
                                        ...r,
                                        itemStatus: nextSt,
                                        approvedQty: nextSt === 'Rejected' ? 0 : Number(r.approvedQty) || r.requestedQty
                                      }
                                    : r
                                )
                              }));
                            }}
                          >
                            <option value="Approved">Approve</option>
                            <option value="Rejected">Reject</option>
                          </select>
                        </td>
                        <td>
                          <input
                            className="input"
                            disabled={locked}
                            placeholder="Remarks..."
                            value={it.adminRemarks}
                            onChange={(e) =>
                              setReviewDraft((prev) => ({
                                ...prev,
                                items: prev.items.map((r, i) => (i === idx ? { ...r, adminRemarks: e.target.value } : r))
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="form-group">
              <label className="form-label">Overall Admin Review Notes / Rejection Reason</label>
              <input
                className="input"
                placeholder="Notes for technician or procurement team (required if rejecting complete request)"
                value={reviewDraft.reviewNotes}
                onChange={(e) => setReviewDraft((prev) => ({ ...prev, reviewNotes: e.target.value }))}
              />
            </div>

            {(reviewMr.history || []).length > 0 && (
              <div>
                <h4 style={{ margin: '0 0 6px', fontSize: 13 }}>Request Status History</h4>
                <div className="card" style={{ padding: 10, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {reviewMr.history.map((h) => (
                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span>
                        <strong>{h.action}</strong> ({h.toStatus}) {h.remarks ? `— ${h.remarks}` : ''}
                      </span>
                      <span className="mono" style={{ color: 'var(--text-muted)' }}>
                        {h.actorName} · {h.createdAt}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>
        </Modal>
      )}

      {/* MODAL: Add / Edit Vendor (Zero Pricing) */}
      {showVendorModal && (
        <Modal
          title={editingVendorId ? `Edit Vendor — ${vendorForm.vendorName}` : 'Add Material Vendor'}
          onClose={() => setShowVendorModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowVendorModal(false)}>Cancel</button>
              <button type="submit" form="vendor-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingVendorId ? 'Save Changes' : 'Add Vendor'}
              </button>
            </>
          }
        >
          <form
            id="vendor-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const saved = editingVendorId
                  ? await updateVendor(editingVendorId, vendorForm)
                  : await addVendor(vendorForm);
                if (saved) setShowVendorModal(false);
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Vendor Name *</label>
              <input className="input" required value={vendorForm.vendorName} onChange={(e) => setVendorForm({ ...vendorForm, vendorName: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Company Name</label>
              <input className="input" value={vendorForm.companyName} onChange={(e) => setVendorForm({ ...vendorForm, companyName: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Contact Person</label>
              <input className="input" value={vendorForm.contactPerson} onChange={(e) => setVendorForm({ ...vendorForm, contactPerson: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input type="email" className="input" value={vendorForm.email} onChange={(e) => setVendorForm({ ...vendorForm, email: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Phone (10 digits)</label>
              <input
                type="tel"
                inputMode="numeric"
                pattern="\d{10}"
                maxLength={10}
                className="input mono"
                value={vendorForm.phone}
                onChange={(e) => setVendorForm({ ...vendorForm, phone: sanitizePhoneInput(e.target.value) })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">GST Number</label>
              <input className="input mono" value={vendorForm.gstNumber} onChange={(e) => setVendorForm({ ...vendorForm, gstNumber: e.target.value.toUpperCase() })} />
            </div>
            <div className="form-group">
              <label className="form-label">Payment Terms</label>
              <input className="input" placeholder="e.g. Net 30 Days / 100% Against Delivery" value={vendorForm.paymentTerms} onChange={(e) => setVendorForm({ ...vendorForm, paymentTerms: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Vendor Status</label>
              <select className="select" value={vendorForm.status} onChange={(e) => setVendorForm({ ...vendorForm, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Address</label>
              <textarea rows={2} className="textarea" value={vendorForm.address} onChange={(e) => setVendorForm({ ...vendorForm, address: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Generate / Edit Non-Priced Purchase Order */}
      {showPoModal && (
        <Modal
          large
          title={editingPoId ? `Edit Purchase Order — ${editingPoId}` : 'Generate Non-Priced Purchase Order'}
          onClose={() => setShowPoModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowPoModal(false)}>Cancel</button>
              <button type="submit" form="proc-po-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingPoId ? 'Save PO Changes' : 'Generate Purchase Order'}
              </button>
            </>
          }
        >
          <form
            id="proc-po-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              if (!poForm.vendorId && !String(poForm.vendorName || '').trim()) {
                addToast('Please select or enter a Vendor Name.', 'warning');
                return;
              }
              const mrSelectedLines = poForm.items.filter((it) => Boolean(it.materialRequestItemId) && it.selected && Number(it.orderedQty) > 0);
              const customLines = poForm.items.filter((it) => !it.materialRequestItemId);
              for (const ln of customLines) {
                if (!String(ln.materialName || '').trim()) {
                  addToast('Enter Material Name for every added item (or remove empty rows).', 'warning');
                  return;
                }
                if (!(Number(ln.orderedQty) > 0)) {
                  addToast(`"${ln.materialName}" order quantity must be greater than zero.`, 'warning');
                  return;
                }
              }
              const selectedLines = [...mrSelectedLines, ...customLines];
              if (selectedLines.length === 0) {
                addToast('Select or add at least one material with quantity > 0.', 'warning');
                return;
              }
              for (const ln of mrSelectedLines) {
                if (Number(ln.orderedQty) > Number(ln.remainingQty)) {
                  addToast(`"${ln.materialName}" order qty (${ln.orderedQty}) exceeds remaining approved qty (${ln.remainingQty}).`, 'warning');
                  return;
                }
              }
              setSaving(true);
              try {
                const payload = {
                  materialRequestId: poForm.materialRequestId || '',
                  projectName: poForm.materialRequestId ? undefined : String(poForm.projectName || '').trim(),
                  vendorId: poForm.vendorId,
                  vendorName: String(poForm.vendorName || '').trim(),
                  expectedDeliveryDate: poForm.expectedDeliveryDate,
                  deliveryAddress: poForm.deliveryAddress,
                  paymentTerms: poForm.paymentTerms,
                  deliveryInstructions: poForm.deliveryInstructions,
                  remarks: poForm.remarks,
                  items: selectedLines.map((ln) =>
                    ln.materialRequestItemId
                      ? {
                          materialRequestItemId: ln.materialRequestItemId,
                          specifications: ln.specifications,
                          orderedQty: Number(ln.orderedQty),
                          remarks: ln.remarks
                        }
                      : {
                          materialRequestItemId: '',
                          materialName: String(ln.materialName || '').trim(),
                          materialCategory: ln.materialCategory || '',
                          description: ln.description || '',
                          specifications: String(ln.specifications || '').trim(),
                          orderedQty: Number(ln.orderedQty),
                          unit: String(ln.unit || '').trim() || 'Nos',
                          remarks: ln.remarks || ''
                        }
                  )
                };
                const saved = editingPoId
                  ? await updateProcurementPo(editingPoId, payload)
                  : await createProcurementPo(payload);
                if (saved) {
                  setShowPoModal(false);
                  setTab('orders');
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Approved Material Request (Optional)</label>
              <select
                className="select"
                disabled={Boolean(editingPoId)}
                value={poForm.materialRequestId}
                onChange={(e) => {
                  const mrId = e.target.value;
                  const mr = (materialRequests || []).find((m) => m.id === mrId);
                  setPoForm((prev) => {
                    const existingCustom = prev.items.filter((it) => !it.materialRequestItemId);
                    const nextMrRows = mr ? buildPoLinesFromMr(mr) : [];
                    return {
                      ...prev,
                      materialRequestId: mrId,
                      projectName: mr ? mr.projectName : prev.projectName,
                      deliveryAddress: mr?.projectLocation || prev.deliveryAddress,
                      items:
                        nextMrRows.length > 0
                          ? [...nextMrRows, ...existingCustom]
                          : existingCustom.length > 0
                          ? existingCustom
                          : [createEmptyCustomPoLine()]
                    };
                  });
                }}
              >
                <option value="">— Standalone / Direct Non-Priced PO —</option>
                {(editingPoId ? materialRequests : eligibleMrsForPo).map((mr) => (
                  <option key={mr.id} value={mr.id}>
                    {mr.requestNumber} — {mr.projectName} ({mr.technicianName})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Select or Enter Vendor Name *</label>
              <ComboInput
                required
                value={poForm.vendorName}
                onChange={(val) => {
                  const cleanVal = String(val || '').trim();
                  const matchedVendor = activeVendors.find(
                    (v) => v.vendorName.trim().toLowerCase() === cleanVal.toLowerCase()
                  );
                  setPoForm((prev) => ({
                    ...prev,
                    vendorName: val,
                    vendorId: matchedVendor?.id || '',
                    paymentTerms: matchedVendor?.paymentTerms || prev.paymentTerms
                  }));
                }}
                options={activeVendors.map((v) => ({
                  value: v.vendorName,
                  label: `${v.vendorName}${v.companyName && v.companyName !== v.vendorName ? ` (${v.companyName})` : ''}`
                }))}
                placeholder="Select active vendor or type vendor name manually..."
                ariaLabel="Toggle Vendor options"
              />
            </div>

            {selectedPoMr ? (
              <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)', fontSize: 12.5 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                  <div><strong>MR #:</strong> <span className="mono">{selectedPoMr.requestNumber}</span></div>
                  <div><strong>Project:</strong> {selectedPoMr.projectName}</div>
                  <div><strong>Location:</strong> {selectedPoMr.projectLocation}</div>
                  <div><strong>Technician:</strong> {selectedPoMr.technicianName}</div>
                </div>
              </div>
            ) : (
              <div className="form-group full">
                <label className="form-label">Project / Site Reference (Optional)</label>
                <input
                  className="input"
                  placeholder="e.g. Direct Store Stock / Project Site Name"
                  value={poForm.projectName}
                  onChange={(e) => setPoForm({ ...poForm, projectName: e.target.value })}
                />
              </div>
            )}

            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 10, flexWrap: 'wrap' }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Select Materials &amp; Order Quantities (Strictly Non-Priced)
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={addCustomPoItem}
                >
                  + Add Item
                </button>
              </div>

              {poForm.items.some((it) => Boolean(it.materialRequestItemId)) && (
                <div className="table-wrap card" style={{ marginBottom: poForm.items.some((it) => !it.materialRequestItemId) ? 10 : 0 }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Include</th>
                        <th>Material</th>
                        <th>Specifications</th>
                        <th className="text-right">Approved</th>
                        <th className="text-right">Remaining</th>
                        <th className="text-right">Order Qty *</th>
                        <th>Unit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {poForm.items.map((ln, idx) => {
                        if (!ln.materialRequestItemId) return null;
                        return (
                          <tr key={ln.materialRequestItemId}>
                            <td>
                              <input
                                type="checkbox"
                                checked={ln.selected}
                                onChange={(e) => updatePoItemAt(idx, { selected: e.target.checked })}
                              />
                            </td>
                            <td style={{ fontWeight: 600 }}>{ln.materialName}</td>
                            <td>
                              <input
                                className="input"
                                value={ln.specifications}
                                onChange={(e) => updatePoItemAt(idx, { specifications: e.target.value })}
                              />
                            </td>
                            <td className="text-right mono">{ln.approvedQty}</td>
                            <td className="text-right mono" style={{ color: 'var(--accent)', fontWeight: 600 }}>{ln.remainingQty}</td>
                            <td className="text-right" style={{ width: 115 }}>
                              <input
                                type="number"
                                min="0.01"
                                max={ln.remainingQty}
                                step="any"
                                disabled={!ln.selected}
                                className="input mono text-right"
                                value={ln.orderedQty}
                                onChange={(e) => updatePoItemAt(idx, { orderedQty: e.target.value })}
                              />
                            </td>
                            <td>{ln.unit}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {poForm.items.some((it) => !it.materialRequestItemId) && (
                <div className="card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Added / Custom Items ({poForm.items.filter((it) => !it.materialRequestItemId).length}) — Select from previous items or enter manually
                  </div>
                  <div className="proc-po-line-grid line-grid-header" style={{ marginBottom: 4 }}>
                    <span>Material Name *</span>
                    <span>Specifications</span>
                    <span className="text-right">Order Qty *</span>
                    <span>Unit *</span>
                    <span />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {poForm.items.map((ln, idx) => {
                      if (ln.materialRequestItemId) return null;
                      return (
                        <div key={ln.localKey || `custom-${idx}`} className="proc-po-line-grid">
                          <ComboInput
                            required
                            wideMenu
                            filterOnType
                            placeholder="Select saved item or type manually *"
                            value={ln.materialName}
                            onChange={(val) => updatePoItemAt(idx, { materialName: val })}
                            onSelectOption={(opt) => applySavedCustomPoItem(idx, opt.data)}
                            options={savedCustomPoItemOptions}
                            ariaLabel="Toggle PO Material Name options"
                          />
                          <input
                            className="input"
                            placeholder="Specifications / Make"
                            value={ln.specifications}
                            onChange={(e) => updatePoItemAt(idx, { specifications: e.target.value })}
                          />
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            required
                            className="input mono text-right"
                            placeholder="Qty"
                            value={ln.orderedQty}
                            onChange={(e) => updatePoItemAt(idx, { orderedQty: e.target.value })}
                          />
                          <ComboInput
                            required
                            value={ln.unit}
                            onChange={(val) => updatePoItemAt(idx, { unit: val })}
                            options={PROCUREMENT_UOMS}
                            placeholder="Unit"
                            ariaLabel="Toggle PO Unit options"
                          />
                          <button
                            type="button"
                            className="icon-btn"
                            title="Remove added item"
                            onClick={() =>
                              setPoForm((prev) => ({
                                ...prev,
                                items: prev.items.filter((_, i) => i !== idx)
                              }))
                            }
                          >
                            <Icon name="x" size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Expected Delivery Date</label>
              <input type="date" className="input" value={poForm.expectedDeliveryDate} onChange={(e) => setPoForm({ ...poForm, expectedDeliveryDate: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Payment Terms</label>
              <input className="input" value={poForm.paymentTerms} onChange={(e) => setPoForm({ ...poForm, paymentTerms: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Delivery Address</label>
              <input className="input" value={poForm.deliveryAddress} onChange={(e) => setPoForm({ ...poForm, deliveryAddress: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Delivery Instructions</label>
              <input className="input" placeholder="e.g. Deliver between 9 AM - 6 PM, unload at Gate 2" value={poForm.deliveryInstructions} onChange={(e) => setPoForm({ ...poForm, deliveryInstructions: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">PO Remarks</label>
              <input className="input" placeholder="Special procurement notes" value={poForm.remarks} onChange={(e) => setPoForm({ ...poForm, remarks: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Non-Priced PO PDF Preview & Print */}
      {previewPo && (
        <Modal
          large
          printable
          printTitle={previewPo.poNumber}
          title={`Purchase Order PDF — ${previewPo.poNumber}`}
          onClose={() => setPreviewPoId(null)}
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => downloadActivePrintPdf(previewPo.poNumber)}
                >
                  <Icon name="download" size={16} /> Download PDF
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => printWithDocumentTitle(previewPo.poNumber)}
                >
                  <Icon name="printer" size={16} /> Print / Save PDF
                </button>
                {previewPo.status !== 'Cancelled' && (
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() =>
                      setWaPoTarget({
                        po: previewPo,
                        poType: 'procurement',
                        vendorName: previewPo.vendorCompany || previewPo.vendorName,
                        defaultPhone: previewPo.vendorPhone || ''
                      })
                    }
                  >
                    <Icon name="message" size={16} /> Send PO via WhatsApp
                  </button>
                )}
                {previewPo.status === 'Draft' && (
                  <button
                    type="button"
                    className="btn btn-outline-accent"
                    onClick={() => {
                      const target = previewPo;
                      setPreviewPoId(null);
                      openSendPoModal(target);
                    }}
                  >
                    <Icon name="mail" size={16} /> Send PO to Vendor
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => setPreviewPoId(null)}>
                Close
              </button>
            </div>
          }
        >
          <div className="print-doc">
            {/* Company Details Header */}
            <div className="print-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: 12, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <BrandLogo variant="print" />
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a' }}>{COMPANY_INFO.name}</div>
                  <div style={{ fontSize: 11.5, color: '#475569' }}>{COMPANY_INFO.tagline}</div>
                  <div style={{ fontSize: 11, color: '#334155', marginTop: 2 }}>{COMPANY_INFO.address}</div>
                  <div style={{ fontSize: 11, color: '#334155' }}>
                    Phone: {COMPANY_INFO.phones} · Email: {COMPANY_INFO.email} · GSTIN: {COMPANY_INFO.gstin}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#0f766e', letterSpacing: '0.04em' }}>
                  PURCHASE ORDER
                </div>
                <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>Material Supply Order (Non-Priced)</div>
              </div>
            </div>

            {/* PO Details + Vendor Details */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14, fontSize: 12 }}>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: 10 }}>
                <div style={{ fontWeight: 700, marginBottom: 6, color: '#0f172a', borderBottom: '1px solid #e2e8f0', paddingBottom: 4 }}>
                  Vendor Details
                </div>
                <div><strong>Vendor Name:</strong> {previewPo.vendorName}</div>
                <div><strong>Company Name:</strong> {previewPo.vendorCompany || previewPo.vendorName}</div>
                <div><strong>Contact Person:</strong> {previewPo.vendorContact || '—'}</div>
                <div><strong>Address:</strong> {previewPo.vendorAddress || '—'}</div>
                <div><strong>Email:</strong> {previewPo.vendorEmail || '—'}</div>
                <div><strong>Phone:</strong> {previewPo.vendorPhone || '—'}</div>
                {previewPo.vendorGst && <div><strong>GST Number:</strong> {previewPo.vendorGst}</div>}
              </div>

              <div style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: 10 }}>
                <div style={{ fontWeight: 700, marginBottom: 6, color: '#0f172a', borderBottom: '1px solid #e2e8f0', paddingBottom: 4 }}>
                  PO &amp; Project Details
                </div>
                <div><strong>PO Number:</strong> <span className="mono">{previewPo.poNumber}</span></div>
                <div><strong>PO Date:</strong> <span className="mono">{formatDate(previewPo.poDate)}</span></div>
                <div><strong>Material Request #:</strong> <span className="mono">{previewPo.requestNumber || 'Standalone / Direct PO'}</span></div>
                <div><strong>Project Name:</strong> {previewPo.projectName || 'Direct Material Procurement'}</div>
                <div><strong>Project Location:</strong> {previewPo.projectLocation || '—'}</div>
                <div><strong>Expected Delivery Date:</strong> <span className="mono">{previewPo.expectedDeliveryDate ? formatDate(previewPo.expectedDeliveryDate) : 'As Scheduled'}</span></div>
              </div>
            </div>

            {/* Strictly Non-Priced Material Table (Exact Section 8 columns) */}
            <table className="print-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 14 }}>
              <thead>
                <tr>
                  <th style={{ width: 55, textAlign: 'center' }}>Sr. No.</th>
                  <th>Material Description</th>
                  <th>Specifications</th>
                  <th style={{ width: 95, textAlign: 'right' }}>Quantity</th>
                  <th style={{ width: 85 }}>Unit</th>
                </tr>
              </thead>
              <tbody>
                {(previewPo.items || []).map((it, idx) => (
                  <tr key={it.id}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{it.materialName}</div>
                      {it.description && <div style={{ fontSize: 11, color: '#475569' }}>{it.description}</div>}
                    </td>
                    <td>{it.specifications || '—'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }} className="mono">{it.orderedQty}</td>
                    <td>{it.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Additional Delivery Info & Terms */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: 6, padding: 10, fontSize: 11.5, marginBottom: 18 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                <div><strong>Delivery Address:</strong> {previewPo.deliveryAddress || '—'}</div>
                <div><strong>Payment Terms:</strong> {previewPo.paymentTerms || 'As per agreement'}</div>
                <div><strong>Delivery Instructions:</strong> {previewPo.deliveryInstructions || '—'}</div>
                <div><strong>Special Remarks:</strong> {previewPo.remarks || '—'}</div>
              </div>
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 6 }}>
                <strong>Terms and Conditions:</strong>
                <div style={{ whiteSpace: 'pre-line', color: '#334155', marginTop: 3 }}>
                  {previewPo.termsConditions}
                </div>
              </div>
            </div>

            {/* Signatory & Company Stamp Placeholder */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 28, fontSize: 12 }}>
              <div style={{ width: 170, height: 68, border: '1px dashed #94a3b8', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: 11 }}>
                Company Stamp Placeholder
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700 }}>For {COMPANY_INFO.name}</div>
                <div style={{ height: 42 }} />
                <div style={{ borderTop: '1px solid #334155', paddingTop: 4, minWidth: 180 }}>
                  Authorized Signature
                </div>
              </div>
            </div>
          </div>
          <WhatsappPoHistorySection
            poId={previewPo.id}
            onOpenSendModal={() =>
              setWaPoTarget({
                po: previewPo,
                poType: 'procurement',
                vendorName: previewPo.vendorCompany || previewPo.vendorName,
                defaultPhone: previewPo.vendorPhone || ''
              })
            }
          />
        </Modal>
      )}

      {/* MODAL: Send PO to Vendor Preview & Confirmation */}
      {sendPoTarget && (
        <Modal
          large
          title={`Send Purchase Order to Vendor — ${sendPoTarget.poNumber}`}
          onClose={() => setSendPoId(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setSendPoId(null)}>
                Cancel
              </button>
              <button type="submit" form="send-po-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Confirming...' : 'Confirm & Mark Sent to Vendor'}
              </button>
            </>
          }
        >
          {(() => {
            const share = buildProcurementPoShare({ po: sendPoTarget });
            return (
              <form
                id="send-po-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (saving) return;
                  if (!String(sendEmailForm.recipientEmail || '').trim()) {
                    addToast('Vendor recipient email is required before sending.', 'warning');
                    return;
                  }
                  setSaving(true);
                  try {
                    const updated = await sendProcurementPo(sendPoTarget.id, {
                      recipientEmail: sendEmailForm.recipientEmail.trim(),
                      remarks: sendEmailForm.remarks.trim()
                    });
                    if (updated) {
                      if (sendEmailForm.launchMailClient) {
                        openEmailShare({
                          ...share,
                          to: sendEmailForm.recipientEmail.trim(),
                          onNotify: addToast
                        });
                      }
                      setSendPoId(null);
                    }
                  } finally {
                    setSaving(false);
                  }
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Recipient Email *</label>
                    <input
                      type="email"
                      required
                      className="input"
                      placeholder="vendor@company.com"
                      value={sendEmailForm.recipientEmail}
                      onChange={(e) => setSendEmailForm((prev) => ({ ...prev, recipientEmail: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Attachment</label>
                    <input className="input mono" readOnly value={`${sendPoTarget.poNumber}.pdf (Non-Priced PO)`} />
                  </div>
                </div>

                <div className="card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>PO Summary Preview</div>
                  <div style={{ fontSize: 12.5, marginBottom: 6 }}>
                    <strong>Subject:</strong> {share.subject}
                  </div>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12, color: 'var(--text-secondary)' }}>
                    {share.text}
                  </pre>
                </div>

                <div className="form-group">
                  <label className="form-label">Dispatch Notes (Optional)</label>
                  <input
                    className="input"
                    placeholder="Optional confirmation / dispatch note"
                    value={sendEmailForm.remarks}
                    onChange={(e) => setSendEmailForm((prev) => ({ ...prev, remarks: e.target.value }))}
                  />
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={sendEmailForm.launchMailClient}
                    onChange={(e) => setSendEmailForm((prev) => ({ ...prev, launchMailClient: e.target.checked }))}
                  />
                  Also open local mail client (mailto) with pre-filled PO summary
                </label>
              </form>
            );
          })()}
        </Modal>
      )}

      {/* MODAL: Record Material Delivery / Partial Receipt */}
      {receivePoTarget && (
        <Modal
          large
          title={`Record Material Receipt — ${receivePoTarget.poNumber}`}
          onClose={() => setReceivePoId(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setReceivePoId(null)}>
                Cancel
              </button>
              <button type="submit" form="mrn-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Recording...' : 'Record Material Delivery'}
              </button>
            </>
          }
        >
          <form
            id="mrn-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              for (const ln of receiptForm.items) {
                const nr = Number(ln.newlyReceivedQty || 0);
                if (nr < 0 || nr > ln.pendingQty) {
                  addToast(`Invalid Newly Received Qty for "${ln.materialName}" (max pending: ${ln.pendingQty}).`, 'warning');
                  return;
                }
              }
              setSaving(true);
              try {
                const saved = await recordProcurementReceipt(receivePoTarget.id, {
                  challanNumber: receiptForm.challanNumber,
                  receivedDate: receiptForm.receivedDate,
                  deliveryRemarks: receiptForm.deliveryRemarks,
                  supportingDocumentName: receiptForm.supportingDocumentName,
                  supportingDocumentData: receiptForm.supportingDocumentData,
                  items: receiptForm.items.map((ln) => ({
                    purchaseOrderItemId: ln.purchaseOrderItemId,
                    newlyReceivedQty: Number(ln.newlyReceivedQty || 0),
                    damagedQty: Number(ln.damagedQty || 0)
                  }))
                });
                if (saved) {
                  setReceivePoId(null);
                  setTab('receiving');
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">PO Number</label>
              <input className="input mono" readOnly value={receivePoTarget.poNumber} />
            </div>
            <div className="form-group">
              <label className="form-label">Delivery Challan Number *</label>
              <input
                className="input mono"
                required
                placeholder="e.g. DC-VND-882"
                value={receiptForm.challanNumber}
                onChange={(e) => setReceiptForm({ ...receiptForm, challanNumber: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Received Date *</label>
              <input
                type="date"
                required
                className="input"
                value={receiptForm.receivedDate}
                onChange={(e) => setReceiptForm({ ...receiptForm, receivedDate: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Supporting Document (Optional)</label>
              <input
                type="file"
                accept="image/*,.pdf,.doc,.docx"
                className="input"
                style={{ padding: 6, fontSize: 12 }}
                onChange={(e) => handleReceiptDocUpload(e.target.files?.[0])}
              />
              {receiptForm.supportingDocumentName && (
                <div style={{ fontSize: 11.5, color: 'var(--accent)', marginTop: 3 }}>
                  Attached: {receiptForm.supportingDocumentName}
                </div>
              )}
            </div>

            <div className="form-group full">
              <div className="table-wrap card">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Material Name</th>
                      <th className="text-right">Ordered</th>
                      <th className="text-right">Prev. Received</th>
                      <th className="text-right">Newly Received *</th>
                      <th className="text-right">Damaged Qty</th>
                      <th className="text-right">After-Receipt Pending</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiptForm.items.map((ln, idx) => {
                      const nextPending = Math.max(0, ln.pendingQty - Number(ln.newlyReceivedQty || 0));
                      return (
                        <tr key={ln.purchaseOrderItemId}>
                          <td style={{ fontWeight: 600 }}>{ln.materialName} ({ln.unit})</td>
                          <td className="text-right mono">{ln.orderedQty}</td>
                          <td className="text-right mono">{ln.previouslyReceivedQty}</td>
                          <td className="text-right" style={{ width: 120 }}>
                            <input
                              type="number"
                              min="0"
                              max={ln.pendingQty}
                              step="any"
                              className="input mono text-right"
                              value={ln.newlyReceivedQty}
                              onChange={(e) =>
                                setReceiptForm((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it, i) => (i === idx ? { ...it, newlyReceivedQty: e.target.value } : it))
                                }))
                              }
                            />
                          </td>
                          <td className="text-right" style={{ width: 110 }}>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="input mono text-right"
                              value={ln.damagedQty}
                              onChange={(e) =>
                                setReceiptForm((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it, i) => (i === idx ? { ...it, damagedQty: e.target.value } : it))
                                }))
                              }
                            />
                          </td>
                          <td className="text-right mono" style={{ fontWeight: 600, color: nextPending > 0 ? 'var(--amber)' : 'var(--emerald)' }}>
                            {nextPending} {ln.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="form-group full">
              <label className="form-label">Delivery Remarks</label>
              <input
                className="input"
                placeholder="Condition check, partial lot notes, receiver remarks..."
                value={receiptForm.deliveryRemarks}
                onChange={(e) => setReceiptForm({ ...receiptForm, deliveryRemarks: e.target.value })}
              />
            </div>
          </form>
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
      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
