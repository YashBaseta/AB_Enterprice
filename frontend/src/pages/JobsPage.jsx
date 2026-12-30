import React, { useEffect, useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { ComboInput } from '../components/ComboInput';
import { StatusDropdown } from '../components/StatusDropdown';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import {
  formatDate,
  formatINR,
  getStatusBadgeClass,
  HVAC_BUSINESS_LINES,
  isJobDelayed,
  JOB_STATUSES,
  PRIORITIES,
  sanitizePhoneInput,
  todayISO
} from '../utils/formatters';

export function JobsPage({ preselectedCustomerId, onClearPreselectedCustomer }) {
  const {
    jobs,
    customers,
    amcContracts,
    users,
    addCustomer,
    addJob,
    updateJob,
    deleteJob,
    productionEntries,
    computed,
    addToast
  } = useErp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [verticalFilter, setVerticalFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [sortBy, setSortBy] = useState('jobNumber_desc');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [assignTechName, setAssignTechName] = useState('');
  const [rowDetail, setRowDetail] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingJob, setDeletingJob] = useState(false);
  const [saving, setSaving] = useState(false);

  const [custSearch, setCustSearch] = useState('');
  const [showQuickNewCust, setShowQuickNewCust] = useState(customers.length === 0);
  const [quickCust, setQuickCust] = useState({
    companyName: '',
    contactPerson: '',
    mobile: '',
    gstNumber: '',
    state: 'Gujarat'
  });

  const [jobForm, setJobForm] = useState({
    customerId: customers[0]?.id || '',
    customerPoNumber: '',
    businessLine: HVAC_BUSINESS_LINES[1],
    partName: '',
    drawingNumber: '',
    drawingRevision: 'Rev A',
    partDescription: '',
    materialGrade: 'VRF / Split / MS Piping',
    rawMaterialSize: '',
    siteLocation: '',
    quantity: 10,
    machineId: amcContracts[0]?.id || '',
    operationsText:
      'Stage 1: Site Survey & Piping Layout\nStage 2: Copper / MS Piping & Insulation\nStage 3: IDU & ODU Mounting\nStage 4: Nitrogen Pressure Test & Vacuum\nStage 5: Gas Charging & Commissioning',
    ratePerPiece: 45000,
    estimatedCostPerPiece: 32000,
    estimatedMachiningTimeHrs: 48,
    startDate: todayISO(),
    expectedDeliveryDate: '2026-12-24',
    priority: 'Normal',
    status: 'PO Received',
    assignedTechnician: '',
    specialInstructions: '',
    attachmentName: ''
  });

  const technicianOptions = useMemo(
    () => (users || []).filter((u) => u.status === 'Active').map((u) => u.name).filter(Boolean),
    [users]
  );

  const openAssignModal = (job) => {
    setAssignTarget(job);
    setAssignTechName(job.assignedTechnician || technicianOptions[0] || '');
  };

  useEffect(() => {
    if (preselectedCustomerId) {
      setJobForm((prev) => ({ ...prev, customerId: preselectedCustomerId }));
      setShowCreateModal(true);
      onClearPreselectedCustomer?.();
    }
  }, [preselectedCustomerId, onClearPreselectedCustomer]);

  const matchingCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (c.status !== 'Active') return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.gstNumber.toLowerCase().includes(q)
      );
    });
  }, [customers, custSearch]);

  const selectedFormCustomer = customers.find((c) => c.id === jobForm.customerId);
  const selectedJob = selectedJobId ? jobs.find((j) => j.id === selectedJobId) || null : null;

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = jobs.filter((j) => {
      if (statusFilter !== 'All' && j.status !== statusFilter) return false;
      if (verticalFilter !== 'All' && j.businessLine !== verticalFilter) return false;
      if (priorityFilter !== 'All' && j.priority !== priorityFilter) return false;
      if (delayedOnly && !isJobDelayed(j)) return false;
      if (!q) return true;
      const cust = customers.find((c) => c.id === j.customerId);
      return (
        j.jobNumber.toLowerCase().includes(q) ||
        j.partName.toLowerCase().includes(q) ||
        (j.siteLocation || '').toLowerCase().includes(q) ||
        j.drawingNumber.toLowerCase().includes(q) ||
        j.customerPoNumber.toLowerCase().includes(q) ||
        (j.assignedTechnician || '').toLowerCase().includes(q) ||
        (cust?.companyName || '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'due_asc') return (a.expectedDeliveryDate || '').localeCompare(b.expectedDeliveryDate || '');
      if (sortBy === 'value_desc') return b.quantity * b.ratePerPiece - a.quantity * a.ratePerPiece;
      if (sortBy === 'jobNumber_asc') return a.jobNumber.localeCompare(b.jobNumber);
      return b.jobNumber.localeCompare(a.jobNumber);
    });
    return list;
  }, [jobs, customers, search, statusFilter, verticalFilter, priorityFilter, delayedOnly, sortBy]);

  const handleCreateJob = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      let targetCustomerId = jobForm.customerId;
      if ((showQuickNewCust || !targetCustomerId) && quickCust.companyName.trim()) {
        const created = await addCustomer({
          ...quickCust,
          whatsapp: quickCust.mobile,
          email: '',
          address: '',
          notes: 'Created from HVAC Project order screen'
        });
        if (!created?.id) return;
        targetCustomerId = created.id;
        setJobForm((prev) => ({ ...prev, customerId: created.id }));
        setShowQuickNewCust(false);
        setQuickCust({ companyName: '', contactPerson: '', mobile: '', gstNumber: '', state: 'Gujarat' });
      }
      if (!targetCustomerId) {
        addToast('Please select or create a Customer first.', 'warning');
        return;
      }

      const ops = jobForm.operationsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const techName = String(jobForm.assignedTechnician || '').trim();
      const matchedTechUser = (users || []).find(
        (u) => u.name.trim().toLowerCase() === techName.toLowerCase() || u.username.trim().toLowerCase() === techName.toLowerCase()
      );
      const saved = await addJob({
        customerId: targetCustomerId,
        customerPoNumber: jobForm.customerPoNumber,
        businessLine: jobForm.businessLine,
        partName: jobForm.partName,
        drawingNumber: jobForm.drawingNumber,
        drawingRevision: jobForm.drawingRevision,
        partDescription: jobForm.partDescription,
        materialGrade: jobForm.materialGrade,
        rawMaterialSize: jobForm.rawMaterialSize,
        siteLocation: jobForm.siteLocation,
        quantity: Number(jobForm.quantity),
        machineId: jobForm.machineId,
        operations: ops,
        ratePerPiece: Number(jobForm.ratePerPiece),
        estimatedCostPerPiece: Number(jobForm.estimatedCostPerPiece),
        estimatedMachiningTimeHrs: Number(jobForm.estimatedMachiningTimeHrs),
        startDate: jobForm.startDate,
        expectedDeliveryDate: jobForm.expectedDeliveryDate,
        priority: jobForm.priority,
        status: jobForm.status,
        assignedTechnician: techName,
        assignedTechnicianId: matchedTechUser?.id || '',
        specialInstructions: jobForm.specialInstructions,
        attachments: jobForm.attachmentName ? [jobForm.attachmentName] : []
      });
      if (saved) setShowCreateModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddCustomer = async () => {
    if (saving) return;
    if (!quickCust.companyName.trim()) {
      addToast('Please enter Company Name before creating a quick customer.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const created = await addCustomer({
        ...quickCust,
        whatsapp: quickCust.mobile,
        email: '',
        address: '',
        notes: 'Created from HVAC Project order screen'
      });
      if (!created?.id) return;
      setJobForm((prev) => ({ ...prev, customerId: created.id }));
      setShowQuickNewCust(false);
      setQuickCust({ companyName: '', contactPerson: '', mobile: '', gstNumber: '', state: 'Gujarat' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">HVAC Projects &amp; Service Jobs</h1>
          <p className="page-subtitle">
            Manage AC Sales &amp; Installation, Commercial VRF/CHW/Ducting Projects, and Repair/AMC Jobs end-to-end
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setJobForm((prev) => ({ ...prev, customerId: prev.customerId || customers[0]?.id || '' }));
              setShowQuickNewCust(customers.length === 0);
              setShowCreateModal(true);
            }}
          >
            <Icon name="plus" size={16} /> Create Project / Job
          </button>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            className="input"
            style={{ minWidth: 220, flex: 1 }}
            placeholder="Search job #, PO #, site location, HVAC scope or client..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="select" value={verticalFilter} onChange={(e) => setVerticalFilter(e.target.value)}>
            <option value="All">Vertical: All</option>
            {HVAC_BUSINESS_LINES.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">Status: All</option>
            {JOB_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select className="select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="All">Priority: All</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select className="select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="jobNumber_desc">Sort: Newest Job #</option>
            <option value="due_asc">Sort: Handover Date</option>
            <option value="value_desc">Sort: Highest Value</option>
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={delayedOnly} onChange={(e) => setDelayedOnly(e.target.checked)} />
            Delayed Only
          </label>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Job # &amp; PO</th>
                <th>Client, Site &amp; HVAC Scope</th>
                <th>Vertical / Tonnage</th>
                <th>Progress</th>
                <th className="text-right">Project Value</th>
                <th>Target Handover</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredJobs.map((j) => {
                const cust = customers.find((c) => c.id === j.customerId);
                const delayed = isJobDelayed(j);
                const pct = Math.min(100, Math.round(((j.completedQty || 0) / (j.quantity || 1)) * 100));
                return (
                  <tr
                    key={j.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      const linkedAmc = amcContracts.find((a) => a.id === j.machineId);
                      setRowDetail({
                        title: `Project / Job Details — ${j.jobNumber}`,
                        subtitle: `${j.partName}${cust?.companyName ? ` · ${cust.companyName}` : ''}`,
                        badge: j.status,
                        fields: [
                          { label: 'Job Number', value: j.jobNumber, mono: true },
                          { label: 'Customer PO #', value: j.customerPoNumber, mono: true },
                          { label: 'Customer', value: cust?.companyName },
                          { label: 'Site Location', value: j.siteLocation || cust?.state },
                          { label: 'Business Vertical', value: j.businessLine },
                          { label: 'Tonnage / Equipment Spec', value: j.rawMaterialSize || j.materialGrade },
                          { label: 'Drawing / Spec Ref', value: j.drawingNumber, mono: true },
                          { label: 'Priority', value: j.priority },
                          { label: 'Assigned Technician', value: j.assignedTechnician || 'Unassigned' },
                          { label: 'Progress', value: `${j.completedQty || 0} / ${j.quantity || 1} units (${pct}%) · Rework: ${j.rejectedQty || 0}`, mono: true },
                          { label: 'Target Handover', value: `${formatDate(j.expectedDeliveryDate)}${delayed ? ' (DELAYED)' : ''}`, mono: true, color: delayed ? 'var(--rose)' : undefined },
                          { label: 'Rate Per Unit', value: formatINR(j.ratePerPiece), mono: true },
                          { label: 'Total Project Value', value: formatINR((j.quantity || 0) * (j.ratePerPiece || 0)), mono: true, color: 'var(--accent)' },
                          { label: 'Linked AMC', value: linkedAmc ? `${linkedAmc.contractNumber} — ${linkedAmc.siteName}` : '—', full: true }
                        ],
                        notes: j.notes,
                        actions: [
                          { label: 'Assign Technician', variant: 'secondary', onClick: () => openAssignModal(j) },
                          { label: 'Manage Project / Job', variant: 'primary', onClick: () => setSelectedJobId(j.id) }
                        ]
                      });
                    }}
                  >
                    <td>
                      <div className="mono" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{j.jobNumber}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>PO: {j.customerPoNumber}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{j.partName}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {cust?.companyName} · <span style={{ color: 'var(--text-muted)' }}>{j.siteLocation || cust?.state}</span>
                      </div>
                      {j.assignedTechnician && (
                        <div style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600, marginTop: 2 }}>
                          Technician: {j.assignedTechnician}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: 12.5, fontWeight: 500 }}>{j.businessLine}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{j.rawMaterialSize || j.materialGrade}</div>
                    </td>
                    <td style={{ minWidth: 120 }}>
                      <div className="mono" style={{ fontSize: 11.5, marginBottom: 3 }}>
                        {j.completedQty}/{j.quantity} units ({pct}%)
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td className="text-right mono" style={{ fontWeight: 600 }}>
                      {formatINR(j.quantity * j.ratePerPiece)}
                    </td>
                    <td>
                      <div className="mono" style={{ color: delayed ? 'var(--rose)' : 'inherit', fontSize: 12.5 }}>
                        {formatDate(j.expectedDeliveryDate)}
                      </div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 3 }}>
                        <span className={`badge ${getStatusBadgeClass(j.priority)}`}>{j.priority}</span>
                        {delayed && <span className="badge badge-rose">Delayed</span>}
                      </div>
                    </td>
                    <td>
                      <StatusDropdown
                        value={j.status}
                        options={JOB_STATUSES}
                        onChange={(nextStatus) => updateJob(j.id, { status: nextStatus })}
                        ariaLabel={`Change status for ${j.jobNumber}`}
                      />
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-outline-accent btn-sm" onClick={() => openAssignModal(j)}>
                          {j.assignedTechnician ? 'Reassign Tech' : 'Assign Tech'}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedJobId(j.id)}>
                          Manage
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(j)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredJobs.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No projects or service jobs yet. Click <strong>Create Project / Job</strong> to add one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create HVAC Project / Job Modal */}
      {showCreateModal && (
        <Modal
          large
          title="Create New HVAC Project / Service Job"
          onClose={() => setShowCreateModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowCreateModal(false)}>Cancel</button>
              <button type="submit" form="create-job-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Create Project / Job'}
              </button>
            </>
          }
        >
          <div className="card" style={{ padding: 14, marginBottom: 16, background: 'var(--bg-surface-2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13 }}>1. Customer Selection (Search Existing to Avoid Duplicates)</strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowQuickNewCust((v) => !v)}
              >
                {showQuickNewCust ? 'Back to Customer Search' : '+ New Customer Only If Not Found'}
              </button>
            </div>

            {!showQuickNewCust ? (
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Search Existing Company / Code / GST</label>
                  <input
                    className="input"
                    placeholder="Type company name..."
                    value={custSearch}
                    onChange={(e) => setCustSearch(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Select Customer *</label>
                  <select
                    className="select"
                    value={jobForm.customerId}
                    onChange={(e) => setJobForm({ ...jobForm, customerId: e.target.value })}
                  >
                    {matchingCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                </div>
                {selectedFormCustomer && (
                  <div className="form-group full" style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: '6px 10px', borderRadius: 6, border: '1px solid var(--border)' }}>
                    <strong>Auto-loaded Profile:</strong> {selectedFormCustomer.companyName} · Contact: {selectedFormCustomer.contactPerson} ({selectedFormCustomer.mobile}) · GSTIN: <span className="mono">{selectedFormCustomer.gstNumber}</span> · State: {selectedFormCustomer.state}
                  </div>
                )}
              </div>
            ) : (
              <div className="form-grid-3">
                <input className="input" placeholder="Company Name *" value={quickCust.companyName} onChange={(e) => setQuickCust({ ...quickCust, companyName: e.target.value })} />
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
                <input className="input" placeholder="State" value={quickCust.state} onChange={(e) => setQuickCust({ ...quickCust, state: e.target.value })} />
                <button type="button" className="btn btn-primary" onClick={handleQuickAddCustomer}>Save &amp; Select Customer</button>
              </div>
            )}
          </div>

          <form id="create-job-form" onSubmit={handleCreateJob} className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Business Vertical *</label>
              <select className="select" value={jobForm.businessLine} onChange={(e) => setJobForm({ ...jobForm, businessLine: e.target.value })}>
                {HVAC_BUSINESS_LINES.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Customer PO / Work Order # *</label>
              <input className="input" required value={jobForm.customerPoNumber} onChange={(e) => setJobForm({ ...jobForm, customerPoNumber: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Site Location *</label>
              <input className="input" required value={jobForm.siteLocation} onChange={(e) => setJobForm({ ...jobForm, siteLocation: e.target.value })} placeholder="e.g. GIFT City, Gandhinagar" />
            </div>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label">Project / HVAC Work Title *</label>
              <input className="input" required value={jobForm.partName} onChange={(e) => setJobForm({ ...jobForm, partName: e.target.value })} placeholder="e.g. VRF 20HP + 8 Cassette Units SITC" />
            </div>
            <div className="form-group">
              <label className="form-label">Layout / BOQ Ref # *</label>
              <input className="input mono" required value={jobForm.drawingNumber} onChange={(e) => setJobForm({ ...jobForm, drawingNumber: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">System Spec / Gas *</label>
              <input className="input" required value={jobForm.materialGrade} onChange={(e) => setJobForm({ ...jobForm, materialGrade: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Total Tonnage / HP</label>
              <input className="input" value={jobForm.rawMaterialSize} onChange={(e) => setJobForm({ ...jobForm, rawMaterialSize: e.target.value })} placeholder="e.g. 24.0 TR / 20 HP" />
            </div>
            <div className="form-group">
              <label className="form-label">Units / Stages (Qty) *</label>
              <input type="number" min="0.01" step="any" className="input" required value={jobForm.quantity} onChange={(e) => setJobForm({ ...jobForm, quantity: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Linked AMC (If Any)</label>
              <select className="select" value={jobForm.machineId} onChange={(e) => setJobForm({ ...jobForm, machineId: e.target.value })}>
                <option value="">None (New Project)</option>
                {amcContracts.map((c) => (
                  <option key={c.id} value={c.id}>{c.contractNumber} — {c.siteName}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Avg. Rate per Unit (₹) *</label>
              <input type="number" min="0.01" step="any" className="input" required value={jobForm.ratePerPiece} onChange={(e) => setJobForm({ ...jobForm, ratePerPiece: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Est. Cost per Unit (₹)</label>
              <input type="number" min="0" step="any" className="input" value={jobForm.estimatedCostPerPiece} onChange={(e) => setJobForm({ ...jobForm, estimatedCostPerPiece: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Est. Site Man-Hours</label>
              <input type="number" min="0.01" step="any" className="input" value={jobForm.estimatedMachiningTimeHrs} onChange={(e) => setJobForm({ ...jobForm, estimatedMachiningTimeHrs: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="select" value={jobForm.priority} onChange={(e) => setJobForm({ ...jobForm, priority: e.target.value })}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Start Date</label>
              <input type="date" className="input" value={jobForm.startDate} onChange={(e) => setJobForm({ ...jobForm, startDate: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Target Handover Date *</label>
              <input type="date" className="input" required value={jobForm.expectedDeliveryDate} onChange={(e) => setJobForm({ ...jobForm, expectedDeliveryDate: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Initial Status</label>
              <select className="select" value={jobForm.status} onChange={(e) => setJobForm({ ...jobForm, status: e.target.value })}>
                {JOB_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Assign Technician / Lead Engineer</label>
              <ComboInput
                value={jobForm.assignedTechnician}
                onChange={(val) => setJobForm({ ...jobForm, assignedTechnician: val })}
                options={technicianOptions}
                placeholder="Select or enter technician name..."
                ariaLabel="Toggle Technician options"
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Execution Stages (one per line)</label>
              <textarea rows={3} className="textarea mono" value={jobForm.operationsText} onChange={(e) => setJobForm({ ...jobForm, operationsText: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Layout / BOQ Attachment</label>
              <input className="input" placeholder="e.g. Site-Layout-RevA.pdf" value={jobForm.attachmentName} onChange={(e) => setJobForm({ ...jobForm, attachmentName: e.target.value })} />
            </div>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label">Site Safety / Scope Exclusions</label>
              <input className="input" value={jobForm.specialInstructions} onChange={(e) => setJobForm({ ...jobForm, specialInstructions: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {/* Project Details & Status Lifecycle Modal */}
      {selectedJob && (
        <Modal
          large
          title={`${selectedJob.jobNumber} — ${selectedJob.partName}`}
          onClose={() => setSelectedJobId(null)}
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>Update Status:</span>
                  <select
                    className="select"
                    style={{ width: 'auto' }}
                    value={selectedJob.status}
                    onChange={(e) => updateJob(selectedJob.id, { status: e.target.value })}
                  >
                    {JOB_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <button type="button" className="btn btn-outline-accent btn-sm" onClick={() => openAssignModal(selectedJob)}>
                  {selectedJob.assignedTechnician ? `Tech: ${selectedJob.assignedTechnician}` : '+ Assign Technician'}
                </button>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setSelectedJobId(null)}>
                Done
              </button>
            </div>
          }
        >
          {(() => {
            const cust = customers.find((c) => c.id === selectedJob.customerId);
            const cost = computed.jobCostMap[selectedJob.id] || {};
            const jobProd = productionEntries.filter((p) => p.jobId === selectedJob.id);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="grid-3">
                  <div className="kpi-card">
                    <span className="kpi-label">Total Project Value</span>
                    <span className="kpi-value">{formatINR(selectedJob.quantity * selectedJob.ratePerPiece)}</span>
                    <span className="kpi-meta">{selectedJob.quantity} units @ {formatINR(selectedJob.ratePerPiece)}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-label">Completed / Rework</span>
                    <span className="kpi-value">{selectedJob.completedQty} / {selectedJob.rejectedQty}</span>
                    <span className="kpi-meta">Balance: {Math.max(0, selectedJob.quantity - selectedJob.completedQty)} units</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-label">Est. vs Actual Cost</span>
                    <span className="kpi-value">{formatINR(cost.actualCost)}</span>
                    <span className="kpi-meta">Est: {formatINR(cost.estimatedCost)}</span>
                  </div>
                </div>

                <div className="card" style={{ padding: 14, fontSize: 13 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                    <div><strong>Client:</strong> {cust?.companyName}</div>
                    <div><strong>Vertical:</strong> {selectedJob.businessLine}</div>
                    <div><strong>Site:</strong> {selectedJob.siteLocation || cust?.address}</div>
                    <div><strong>PO #:</strong> <span className="mono">{selectedJob.customerPoNumber}</span></div>
                    <div><strong>System Spec:</strong> {selectedJob.materialGrade}{selectedJob.rawMaterialSize ? ` (${selectedJob.rawMaterialSize})` : ''}</div>
                    <div><strong>Start / Due:</strong> {formatDate(selectedJob.startDate)} → {formatDate(selectedJob.expectedDeliveryDate)}</div>
                    <div><strong>Assigned Technician:</strong> {selectedJob.assignedTechnician || 'Unassigned'}</div>
                  </div>
                  {selectedJob.specialInstructions && (
                    <div style={{ marginTop: 8, color: 'var(--amber)' }}>
                      <strong>Site Notes:</strong> {selectedJob.specialInstructions}
                    </div>
                  )}
                  <div style={{ marginTop: 10 }}>
                    <strong>Execution Stages:</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      {(selectedJob.operations || []).map((op, i) => (
                        <span key={i} className="badge badge-neutral">{op}</span>
                      ))}
                    </div>
                  </div>
                  {(selectedJob.attachments || []).length > 0 && (
                    <div style={{ marginTop: 10, fontSize: 12 }}>
                      <strong>Layouts &amp; BOQ Files:</strong>{' '}
                      {selectedJob.attachments.map((a) => (
                        <span key={a} className="badge badge-cyan" style={{ marginRight: 6 }}>{a}</span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px' }}>Site Work &amp; Installation Logs ({jobProd.length})</h4>
                  <div className="table-wrap card">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Technician / Shift</th>
                          <th className="text-right">Completed</th>
                          <th className="text-right">Rework</th>
                          <th className="text-right">Site / Hold (h)</th>
                          <th>Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {jobProd.map((p) => (
                          <tr key={p.id}>
                            <td className="mono">{formatDate(p.date)}</td>
                            <td>{p.operatorName} ({p.shift})</td>
                            <td className="text-right mono">{p.completedQty}</td>
                            <td className="text-right mono" style={{ color: p.rejectedQty > 0 ? 'var(--rose)' : 'inherit' }}>{p.rejectedQty}</td>
                            <td className="text-right mono">{p.productionTimeHrs}h / {p.downtimeHrs}h</td>
                            <td>{p.notes}</td>
                          </tr>
                        ))}
                        {jobProd.length === 0 && (
                          <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No site work logged yet.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {assignTarget && (
        <Modal
          title={`Assign Technician — ${assignTarget.jobNumber}`}
          onClose={() => setAssignTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setAssignTarget(null)}>
                Cancel
              </button>
              <button
                type="submit"
                form="assign-tech-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save Assignment'}
              </button>
            </>
          }
        >
          <form
            id="assign-tech-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const techName = String(assignTechName || '').trim();
                const matchedTechUser = (users || []).find(
                  (u) => u.name.trim().toLowerCase() === techName.toLowerCase() || u.username.trim().toLowerCase() === techName.toLowerCase()
                );
                const saved = await updateJob(assignTarget.id, {
                  assignedTechnician: techName,
                  assignedTechnicianId: matchedTechUser?.id || ''
                });
                if (saved) setAssignTarget(null);
              } finally {
                setSaving(false);
              }
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Assign a Technician / Lead Engineer to <strong className="mono">{assignTarget.jobNumber}</strong> ({assignTarget.partName}). This will appear under <strong>Site Work &amp; Service Log → Technician Assignments</strong>.
            </div>
            <div className="form-group">
              <label className="form-label">Technician / Engineer Name</label>
              <ComboInput
                value={assignTechName}
                onChange={setAssignTechName}
                options={technicianOptions}
                placeholder="Select team member or type technician name..."
                ariaLabel="Toggle Technician options"
              />
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title={`Delete Project / Job — ${deleteTarget.jobNumber}`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingJob}
                onClick={async () => {
                  if (deletingJob) return;
                  setDeletingJob(true);
                  try {
                    const ok = await deleteJob(deleteTarget.id);
                    if (ok) {
                      if (selectedJobId === deleteTarget.id) setSelectedJobId(null);
                      setDeleteTarget(null);
                    }
                  } finally {
                    setDeletingJob(false);
                  }
                }}
              >
                {deletingJob ? 'Deleting...' : 'Delete Job'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Are you sure you want to permanently delete project / job{' '}
            <strong className="mono">{deleteTarget.jobNumber}</strong> ({deleteTarget.partName})?
            This will also remove its site work logs and cannot be undone.
          </p>
        </Modal>
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
