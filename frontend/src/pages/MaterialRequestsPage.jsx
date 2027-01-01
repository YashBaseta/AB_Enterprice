import React, { useEffect, useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { ComboInput } from '../components/ComboInput';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import {
  formatDate,
  getStatusBadgeClass,
  isSafeAttachmentDataUrl,
  PROCUREMENT_MATERIAL_CATEGORIES,
  PROCUREMENT_UOMS,
  todayISO
} from '../utils/formatters';
import { buildMaterialRequestItemOptions } from '../utils/savedItemOptions';

const MR_FILTER_STATUSES = [
  'All',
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
];

function createEmptyMaterialLine() {
  return {
    materialName: '',
    materialCategory: PROCUREMENT_MATERIAL_CATEGORIES[1],
    description: '',
    specifications: '',
    requestedQty: 1,
    unit: 'Nos',
    remarks: '',
    attachmentName: '',
    attachmentData: ''
  };
}

export function MaterialRequestsPage() {
  const {
    currentUser,
    materials,
    materialRequests,
    procurementOrders,
    fetchAssignedProjectsForMr,
    submitMaterialRequest,
    addToast
  } = useErp();

  const [assignedProjects, setAssignedProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [detailMr, setDetailMr] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [saving, setSaving] = useState(false);

  const [lines, setLines] = useState([createEmptyMaterialLine()]);

  const loadAssigned = async () => {
    setLoadingProjects(true);
    try {
      const list = await fetchAssignedProjectsForMr();
      setAssignedProjects(list);
      if (list.length === 1) {
        setSelectedJobId(list[0].jobId);
      } else if (list.length > 1) {
        setSelectedJobId((prev) => (list.some((p) => p.jobId === prev) ? prev : list[0].jobId));
      } else {
        setSelectedJobId('');
      }
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    loadAssigned();
  }, [currentUser?.id]);

  const activeProject = useMemo(
    () => assignedProjects.find((p) => p.jobId === selectedJobId) || null,
    [assignedProjects, selectedJobId]
  );

  const savedMaterialItemOptions = useMemo(
    () => buildMaterialRequestItemOptions({ materialRequests, materials }),
    [materialRequests, materials]
  );

  const applySavedMaterialItem = (idx, data) => {
    if (!data) return;
    setLines((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              materialName: data.materialName || it.materialName,
              materialCategory: data.materialCategory || it.materialCategory,
              specifications: data.specifications ?? it.specifications,
              description: data.description ?? it.description,
              unit: data.unit || it.unit
            }
          : it
      )
    );
  };

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (materialRequests || []).filter((mr) => {
      if (statusFilter !== 'All' && mr.status !== statusFilter) return false;
      if (!q) return true;
      return (
        mr.requestNumber.toLowerCase().includes(q) ||
        mr.projectName.toLowerCase().includes(q) ||
        (mr.projectLocation || '').toLowerCase().includes(q) ||
        (mr.items || []).some((it) => it.materialName.toLowerCase().includes(q))
      );
    });
  }, [materialRequests, search, statusFilter]);

  const summary = useMemo(() => {
    const list = materialRequests || [];
    return {
      total: list.length,
      pending: list.filter((m) => ['Pending Admin Review', 'Under Review'].includes(m.status)).length,
      approvedOrOrdered: list.filter((m) =>
        ['Approved', 'Partially Approved', 'PO Generated', 'Partially Ordered', 'Ordered', 'Partially Received'].includes(
          m.status
        )
      ).length,
      completed: list.filter((m) => m.status === 'Completed').length
    };
  }, [materialRequests]);

  const openCreateModal = async () => {
    await loadAssigned();
    setLines([createEmptyMaterialLine()]);
    setShowCreateModal(true);
  };

  const updateLine = (idx, key, val) => {
    setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, [key]: val } : it)));
  };

  const handleFileUpload = (idx, file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      addToast('Reference file must be 2 MB or smaller.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!isSafeAttachmentDataUrl(dataUrl)) {
        addToast('Unsupported file format. Please upload PNG, JPG, WEBP, GIF, PDF, or Word document.', 'warning');
        return;
      }
      setLines((prev) =>
        prev.map((it, i) => (i === idx ? { ...it, attachmentName: file.name, attachmentData: dataUrl } : it))
      );
    };
    reader.onerror = () => {
      addToast('Could not read reference file.', 'error');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!activeProject) {
      addToast('No assigned project selected.', 'warning');
      return;
    }
    if (!lines.length) {
      addToast('Add at least one material item.', 'warning');
      return;
    }
    for (let i = 0; i < lines.length; i += 1) {
      const ln = lines[i];
      if (!String(ln.materialName || '').trim()) {
        addToast(`Row #${i + 1}: Material Name is required.`, 'warning');
        return;
      }
      if (!String(ln.materialCategory || '').trim()) {
        addToast(`Row #${i + 1}: Material Category is required.`, 'warning');
        return;
      }
      const q = Number(ln.requestedQty);
      if (!Number.isFinite(q) || q <= 0) {
        addToast(`Row #${i + 1}: Requested Quantity must be greater than zero.`, 'warning');
        return;
      }
      if (!String(ln.unit || '').trim()) {
        addToast(`Row #${i + 1}: Unit of Measurement is required.`, 'warning');
        return;
      }
    }

    setSaving(true);
    try {
      const created = await submitMaterialRequest({
        jobId: activeProject.jobId,
        items: lines.map((ln) => ({
          materialName: String(ln.materialName || '').trim(),
          materialCategory: String(ln.materialCategory || '').trim(),
          description: String(ln.description || '').trim(),
          specifications: String(ln.specifications || '').trim(),
          requestedQty: Number(ln.requestedQty),
          unit: String(ln.unit || '').trim(),
          remarks: String(ln.remarks || '').trim(),
          attachmentName: ln.attachmentName || '',
          attachmentData: ln.attachmentData || ''
        }))
      });
      if (created) {
        setShowCreateModal(false);
        setLines([createEmptyMaterialLine()]);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Material Requests</h1>
          <p className="page-subtitle">
            Submit site material requirements for assigned HVAC projects and track approval &amp; vendor delivery status
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
          >
            <Icon name="plus" size={16} /> New Material Request
          </button>
        </div>
      </div>

      {/* Dashboard KPI Cards (Zero Pricing) */}
      <div className="kpi-grid-5">
        <div className="kpi-card">
          <span className="kpi-label">Assigned Projects</span>
          <span className="kpi-value">{assignedProjects.length}</span>
          <span className="kpi-meta">{loadingProjects ? 'Checking assignments...' : 'Read-only project links'}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Total Material Requests</span>
          <span className="kpi-value">{summary.total}</span>
          <span className="kpi-meta">Submitted requests</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Pending / Under Review</span>
          <span className="kpi-value" style={{ color: 'var(--amber)' }}>{summary.pending}</span>
          <span className="kpi-meta">Awaiting Admin action</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Approved / Ordered</span>
          <span className="kpi-value" style={{ color: 'var(--accent)' }}>{summary.approvedOrOrdered}</span>
          <span className="kpi-meta">In procurement or delivery</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Completed</span>
          <span className="kpi-value" style={{ color: 'var(--emerald)' }}>{summary.completed}</span>
          <span className="kpi-meta">All materials delivered</span>
        </div>
      </div>

      {!loadingProjects && assignedProjects.length === 0 && (
        <div
          className="card"
          style={{
            padding: 16,
            marginBottom: 18,
            borderColor: 'rgba(217, 119, 6, 0.35)',
            background: 'var(--amber-soft)',
            fontSize: 13.5
          }}
        >
          <strong>No Assigned Project Found:</strong> Ask an Administrator to assign a project to{' '}
          <span className="mono">{currentUser?.name}</span> under{' '}
          <strong>Projects &amp; Service Jobs → Assign Tech</strong> before creating a Material Request.
        </div>
      )}

      <div className="card">
        <div className="toolbar">
          <input
            className="input"
            style={{ minWidth: 240, flex: 1 }}
            placeholder="Search MR #, project name, location or material..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {MR_FILTER_STATUSES.map((s) => (
              <option key={s} value={s}>{s === 'All' ? 'Status: All' : s}</option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Request #</th>
                <th>Request Date</th>
                <th>Project &amp; Location</th>
                <th>Technician</th>
                <th className="text-right">Materials</th>
                <th>Linked POs</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((mr) => {
                const linkedPos = (procurementOrders || []).filter((po) => po.materialRequestId === mr.id);
                return (
                  <tr
                    key={mr.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Material Request — ${mr.requestNumber}`,
                        subtitle: `${mr.projectName} · ${mr.projectLocation}`,
                        badge: mr.status,
                        fields: [
                          { label: 'Request Number', value: mr.requestNumber, mono: true },
                          { label: 'Request Date', value: formatDate(mr.requestDate), mono: true },
                          { label: 'Project ID', value: mr.jobId, mono: true },
                          { label: 'Project Name', value: mr.projectName },
                          { label: 'Project Location', value: mr.projectLocation },
                          { label: 'Assigned Technician', value: `${mr.technicianName} (${mr.technicianId || '—'})` },
                          { label: 'Linked POs', value: linkedPos.map((p) => `${p.poNumber} (${p.status})`).join(', ') || 'None yet' },
                          { label: 'Admin Review Notes', value: mr.reviewNotes || '—', full: true }
                        ],
                        itemsTitle: `Requested Materials (${(mr.items || []).length})`,
                        itemColumns: [
                          { key: 'materialName', label: 'Material' },
                          { key: 'materialCategory', label: 'Category' },
                          { key: 'specifications', label: 'Specifications' },
                          { key: 'requestedQty', label: 'Requested', align: 'right', mono: true, render: (r) => `${r.requestedQty} ${r.unit}` },
                          { key: 'approvedQty', label: 'Approved', align: 'right', mono: true, render: (r) => `${r.approvedQty} ${r.unit}` },
                          { key: 'itemStatus', label: 'Decision' }
                        ],
                        items: mr.items || [],
                        actions: [
                          { label: 'Full Details & Delivery Status', variant: 'primary', onClick: () => setDetailMr(mr) }
                        ]
                      });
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
                    <td className="mono" style={{ fontSize: 12 }}>
                      {linkedPos.length > 0 ? linkedPos.map((p) => p.poNumber).join(', ') : '—'}
                    </td>
                    <td>
                      <span className={`badge ${getStatusBadgeClass(mr.status)}`}>{mr.status}</span>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setDetailMr(mr)}
                      >
                        Details &amp; Status
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredRequests.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No material requests found. Click <strong>+ New Material Request</strong> to submit site material needs.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Material Request Modal */}
      {showCreateModal && (
        <Modal
          large
          title="Create Material Request"
          onClose={() => setShowCreateModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>
                Cancel
              </button>
              <button
                type="submit"
                form="mr-create-form"
                className="btn btn-primary"
                disabled={saving || !activeProject}
              >
                {saving ? 'Submitting...' : 'Submit Material Request'}
              </button>
            </>
          }
        >
          {assignedProjects.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)' }}>
              <strong>No Assigned Projects Available.</strong>
              <p style={{ marginTop: 8 }}>
                Only technicians with at least one assigned project can create a Material Request. Ask an Admin to assign a project to{' '}
                <span className="mono">{currentUser?.name}</span>.
              </p>
            </div>
          ) : (
            <form id="mr-create-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {assignedProjects.length > 1 && (
                <div className="form-group">
                  <label className="form-label">Select Assigned Project *</label>
                  <select
                    className="select"
                    value={selectedJobId}
                    onChange={(e) => setSelectedJobId(e.target.value)}
                    required
                  >
                    {assignedProjects.map((p) => (
                      <option key={p.jobId} value={p.jobId}>
                        {p.jobNumber} — {p.projectName} ({p.projectLocation})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Read-Only Auto-Fetched Project Information */}
              <div className="card" style={{ padding: 14, background: 'var(--bg-surface-2)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 10 }}>
                  Auto-Fetched Project Information (Read-Only)
                </div>
                <div className="form-grid-3">
                  <div className="form-group">
                    <label className="form-label">Project ID</label>
                    <input className="input mono" readOnly value={activeProject?.jobId || ''} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Project Name</label>
                    <input className="input" readOnly value={activeProject?.projectName || ''} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Project Location</label>
                    <input className="input" readOnly value={activeProject?.projectLocation || ''} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Assigned Technician</label>
                    <input className="input" readOnly value={activeProject?.assignedTechnician || currentUser?.name || ''} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Technician ID</label>
                    <input className="input mono" readOnly value={activeProject?.assignedTechnicianId || currentUser?.id || ''} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Request Date</label>
                    <input className="input mono" readOnly value={activeProject?.requestDate || todayISO()} />
                  </div>
                </div>
              </div>

              {/* Dynamic Material Line Items (Zero Pricing) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13.5 }}>Requested Materials ({lines.length})</strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setLines((prev) => [...prev, createEmptyMaterialLine()])}
                  >
                    + Add Another Material
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {lines.map((ln, idx) => (
                    <div
                      key={idx}
                      className="card mr-line-card"
                      style={{ padding: 12, background: 'var(--bg-surface-2)' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span className="badge badge-neutral">Material #{idx + 1}</span>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--rose)' }}
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="form-grid-3">
                        <div className="form-group">
                          <label className="form-label">Material Name *</label>
                          <ComboInput
                            required
                            wideMenu
                            filterOnType
                            value={ln.materialName}
                            onChange={(val) => updateLine(idx, 'materialName', val)}
                            onSelectOption={(opt) => applySavedMaterialItem(idx, opt.data)}
                            options={savedMaterialItemOptions}
                            placeholder="e.g. Copper Pipe 1/2 inch"
                            ariaLabel={`Material Name row ${idx + 1}`}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Material Category *</label>
                          <ComboInput
                            required
                            value={ln.materialCategory}
                            onChange={(val) => updateLine(idx, 'materialCategory', val)}
                            options={PROCUREMENT_MATERIAL_CATEGORIES}
                            placeholder="Select or enter category"
                            ariaLabel={`Material Category row ${idx + 1}`}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Specifications</label>
                          <input
                            className="input"
                            placeholder="e.g. 22G Hard Drawn / Daikin Make"
                            value={ln.specifications}
                            onChange={(e) => updateLine(idx, 'specifications', e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Description</label>
                          <input
                            className="input"
                            placeholder="Short description / usage location"
                            value={ln.description}
                            onChange={(e) => updateLine(idx, 'description', e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Requested Qty *</label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            required
                            className="input mono"
                            value={ln.requestedQty}
                            onChange={(e) => updateLine(idx, 'requestedQty', e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Unit of Measurement *</label>
                          <ComboInput
                            required
                            value={ln.unit}
                            onChange={(val) => updateLine(idx, 'unit', val)}
                            options={PROCUREMENT_UOMS}
                            placeholder="e.g. Meters, Nos"
                            ariaLabel={`Unit row ${idx + 1}`}
                          />
                        </div>
                        <div className="form-group span-2">
                          <label className="form-label">Remarks</label>
                          <input
                            className="input"
                            placeholder="Site urgency or installation note"
                            value={ln.remarks}
                            onChange={(e) => updateLine(idx, 'remarks', e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Reference Image / Doc (Optional)</label>
                          <input
                            type="file"
                            accept="image/*,.pdf,.doc,.docx"
                            className="input"
                            style={{ padding: 6, fontSize: 12 }}
                            onChange={(e) => handleFileUpload(idx, e.target.files?.[0])}
                          />
                          {ln.attachmentName && (
                            <div style={{ fontSize: 11.5, color: 'var(--accent)', marginTop: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span>Attached: {ln.attachmentName}</span>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                  updateLine(idx, 'attachmentName', '');
                                  updateLine(idx, 'attachmentData', '');
                                }}
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* Request Details, Linked POs & Delivery Status Modal */}
      {detailMr && (
        <Modal
          large
          title={`Material Request — ${detailMr.requestNumber}`}
          onClose={() => setDetailMr(null)}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setDetailMr(null)}>
              Close
            </button>
          }
        >
          {(() => {
            const linkedPos = (procurementOrders || []).filter((p) => p.materialRequestId === detailMr.id);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="card" style={{ padding: 14, background: 'var(--bg-surface-2)' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, fontSize: 13 }}>
                    <div><strong>Request #:</strong> <span className="mono">{detailMr.requestNumber}</span></div>
                    <div><strong>Status:</strong> <span className={`badge ${getStatusBadgeClass(detailMr.status)}`}>{detailMr.status}</span></div>
                    <div><strong>Request Date:</strong> <span className="mono">{formatDate(detailMr.requestDate)}</span></div>
                    <div><strong>Project ID:</strong> <span className="mono">{detailMr.jobId}</span></div>
                    <div><strong>Project:</strong> {detailMr.projectName}</div>
                    <div><strong>Location:</strong> {detailMr.projectLocation}</div>
                    <div><strong>Technician:</strong> {detailMr.technicianName}</div>
                    <div><strong>Reviewed By:</strong> {detailMr.reviewedBy || 'Pending'}</div>
                  </div>
                  {detailMr.reviewNotes && (
                    <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
                      <strong>Admin Review Notes:</strong> {detailMr.reviewNotes}
                    </div>
                  )}
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px' }}>Materials Breakdown</h4>
                  <div className="table-wrap card">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Material &amp; Category</th>
                          <th>Description &amp; Specs</th>
                          <th className="text-right">Requested</th>
                          <th className="text-right">Approved</th>
                          <th className="text-right">Ordered</th>
                          <th>Decision &amp; Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(detailMr.items || []).map((it) => (
                          <tr key={it.id}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{it.materialName}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{it.materialCategory}</div>
                              {it.attachmentName &&
                                (isSafeAttachmentDataUrl(it.attachmentData) ? (
                                  <a
                                    href={it.attachmentData}
                                    download={it.attachmentName}
                                    style={{ fontSize: 11, color: 'var(--accent)' }}
                                  >
                                    Ref: {it.attachmentName}
                                  </a>
                                ) : (
                                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                    Ref: {it.attachmentName}
                                  </span>
                                ))}
                            </td>
                            <td style={{ fontSize: 12.5 }}>
                              <div>{it.description || '—'}</div>
                              {it.specifications && (
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Spec: {it.specifications}</div>
                              )}
                            </td>
                            <td className="text-right mono">{it.requestedQty} {it.unit}</td>
                            <td className="text-right mono" style={{ fontWeight: 600 }}>{it.approvedQty} {it.unit}</td>
                            <td className="text-right mono">{it.orderedQty || 0} {it.unit}</td>
                            <td>
                              <span className={`badge ${getStatusBadgeClass(it.itemStatus)}`}>{it.itemStatus}</span>
                              {it.adminRemarks && (
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>{it.adminRemarks}</div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px' }}>Associated Purchase Orders &amp; Delivery Progress ({linkedPos.length})</h4>
                  <div className="table-wrap card">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>PO #</th>
                          <th>Vendor</th>
                          <th>Expected Delivery</th>
                          <th className="text-right">Ordered / Received / Pending</th>
                          <th>PO Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {linkedPos.map((po) => (
                          <tr key={po.id}>
                            <td className="mono" style={{ fontWeight: 600 }}>{po.poNumber}</td>
                            <td>{po.vendorCompany || po.vendorName}</td>
                            <td className="mono">{po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : '—'}</td>
                            <td className="text-right mono">
                              {po.totalOrderedQty} / <span style={{ color: 'var(--emerald)' }}>{po.totalReceivedQty}</span> / {po.totalPendingQty}
                            </td>
                            <td><span className={`badge ${getStatusBadgeClass(po.status)}`}>{po.status}</span></td>
                          </tr>
                        ))}
                        {linkedPos.length === 0 && (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                              No Purchase Orders generated for this request yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {(detailMr.history || []).length > 0 && (
                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>Status History</h4>
                    <div className="card" style={{ padding: 12, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {detailMr.history.map((h) => (
                        <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
                          <div>
                            <strong>{h.action}</strong>{' '}
                            <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{h.toStatus}</span>
                            {h.remarks && <span style={{ color: 'var(--text-secondary)', marginLeft: 6 }}>— {h.remarks}</span>}
                          </div>
                          <div className="mono" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {h.actorName} · {h.createdAt}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </Modal>
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
