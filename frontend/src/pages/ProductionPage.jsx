import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { ComboInput } from '../components/ComboInput';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';

export function ProductionPage() {
  const { jobs, customers, amcContracts, users, productionEntries, addProductionEntry, updateProductionEntry, addToast } = useErp();
  const [tab, setTab] = useState('entries');
  const [techFilter, setTechFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [saving, setSaving] = useState(false);

  const activeJobs = jobs.filter((j) => !['Completed', 'Dispatched', 'Closed', 'Cancelled'].includes(j.status));
  const technicians = users.filter((u) => u.status === 'Active');

  const [form, setForm] = useState({
    jobId: activeJobs[0]?.id || jobs[0]?.id || '',
    machineId: amcContracts[0]?.id || '',
    operatorName: technicians.find((u) => u.roleId === 'role-operator')?.name || technicians[0]?.name || '',
    shift: 'Day Shift',
    plannedQty: 4,
    completedQty: 4,
    rejectedQty: 0,
    productionTimeHrs: 8.0,
    downtimeHrs: 0.5,
    downtimeReason: '',
    notes: ''
  });

  const techSummary = useMemo(() => {
    const map = {};
    productionEntries.forEach((e) => {
      const name = e.operatorName || 'Team';
      if (!map[name]) {
        map[name] = { name, logsCount: 0, totalCompleted: 0, totalRework: 0, siteHrs: 0, holdHrs: 0 };
      }
      map[name].logsCount += 1;
      map[name].totalCompleted += e.completedQty;
      map[name].totalRework += e.rejectedQty;
      map[name].siteHrs += e.productionTimeHrs;
      map[name].holdHrs += e.downtimeHrs;
    });
    return Object.values(map);
  }, [productionEntries]);

  const assignedProjects = useMemo(() => {
    const q = techFilter.trim().toLowerCase();
    return jobs
      .filter((j) => String(j.assignedTechnician || '').trim() !== '')
      .filter((j) => {
        if (!q) return true;
        const cust = customers.find((c) => c.id === j.customerId);
        return (
          (j.assignedTechnician || '').toLowerCase().includes(q) ||
          j.jobNumber.toLowerCase().includes(q) ||
          j.partName.toLowerCase().includes(q) ||
          (j.siteLocation || '').toLowerCase().includes(q) ||
          (cust?.companyName || '').toLowerCase().includes(q)
        );
      });
  }, [jobs, customers, techFilter]);

  const totalAssignedCount = useMemo(
    () => jobs.filter((j) => String(j.assignedTechnician || '').trim() !== '').length,
    [jobs]
  );

  const openCreateModal = (presetJob = null) => {
    setEditingEntryId(null);
    const defaultJobId = presetJob?.id || activeJobs[0]?.id || jobs[0]?.id || '';
    const defaultJob = presetJob || jobs.find((j) => j.id === defaultJobId);
    setForm({
      jobId: defaultJobId,
      machineId: defaultJob?.machineId || amcContracts[0]?.id || '',
      operatorName:
        defaultJob?.assignedTechnician ||
        technicians.find((u) => u.roleId === 'role-operator')?.name ||
        technicians[0]?.name ||
        '',
      shift: 'Day Shift',
      plannedQty: 4,
      completedQty: 4,
      rejectedQty: 0,
      productionTimeHrs: 8.0,
      downtimeHrs: 0.5,
      downtimeReason: '',
      notes: ''
    });
    setShowModal(true);
  };

  const openEditModal = (entry) => {
    setEditingEntryId(entry.id);
    setForm({
      jobId: entry.jobId || entry.jobReference || '',
      machineId: entry.machineId || '',
      operatorName: entry.operatorName || '',
      shift: entry.shift || 'Day Shift',
      plannedQty: Number(entry.plannedQty ?? 0),
      completedQty: Number(entry.completedQty ?? 0),
      rejectedQty: Number(entry.rejectedQty ?? 0),
      productionTimeHrs: Number(entry.productionTimeHrs ?? 0),
      downtimeHrs: Number(entry.downtimeHrs ?? 0),
      downtimeReason: entry.downtimeReason || '',
      notes: entry.notes || ''
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const jobId = String(form.jobId || '').trim();
    const operatorName = String(form.operatorName || '').trim();
    if (!jobId) {
      addToast('Please select or enter a Project / Service Job.', 'warning');
      return;
    }
    if (!operatorName) {
      addToast('Please select or enter a Technician / Engineer.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        jobId,
        operatorName,
        plannedQty: Number(form.plannedQty),
        completedQty: Number(form.completedQty),
        rejectedQty: Number(form.rejectedQty),
        productionTimeHrs: Number(form.productionTimeHrs),
        downtimeHrs: Number(form.downtimeHrs)
      };
      const saved = editingEntryId
        ? await updateProductionEntry(editingEntryId, payload)
        : await addProductionEntry(payload);
      if (saved) {
        setShowModal(false);
        setEditingEntryId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Site Work &amp; Service Log</h1>
          <p className="page-subtitle">
            Daily HVAC installation, copper/MS piping, technician deployment, site hold delays &amp; completion tracking
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCreateModal()}
          >
            <Icon name="plus" size={16} /> Log Daily Site Work
          </button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'entries' ? 'active' : ''}`} onClick={() => setTab('entries')}>
          Daily Site Entries ({productionEntries.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'jobs' ? 'active' : ''}`} onClick={() => setTab('jobs')}>
          Project Completion ({jobs.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'techs' ? 'active' : ''}`} onClick={() => setTab('techs')}>
          Technician Output
        </button>
        <button type="button" className={`tab-btn ${tab === 'assignments' ? 'active' : ''}`} onClick={() => setTab('assignments')}>
          Technician Assignments ({totalAssignedCount})
        </button>
      </div>

      {tab === 'entries' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Log #</th>
                <th>Date</th>
                <th>Project &amp; Site Scope</th>
                <th>Technician / Shift</th>
                <th className="text-right">Plan / Done / Rework</th>
                <th className="text-right">Site / Hold (h)</th>
                <th>Site Work Notes</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {productionEntries.map((p) => {
                const job = jobs.find((j) => j.id === p.jobId);
                return (
                  <tr
                    key={p.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      const amc = amcContracts.find((c) => c.id === p.machineId);
                      setRowDetail({
                        title: `Site Work Log — ${p.id}`,
                        subtitle: `${formatDate(p.date)} · ${job?.partName || p.jobReference || 'Site Installation'}`,
                        fields: [
                          { label: 'Log #', value: p.id, mono: true },
                          { label: 'Date', value: formatDate(p.date), mono: true },
                          { label: 'Project / Job Ref', value: p.jobId || p.jobReference, mono: true },
                          { label: 'Project Scope', value: job?.partName || 'Manual Site Entry' },
                          { label: 'Linked AMC Site', value: amc ? `${amc.contractNumber} — ${amc.siteName}` : '—' },
                          { label: 'Technician & Shift', value: `${p.operatorName || '—'} (${p.shift || 'Day Shift'})` },
                          { label: 'Planned Qty', value: String(p.plannedQty ?? 0), mono: true },
                          { label: 'Completed Qty', value: String(p.completedQty ?? 0), mono: true, color: 'var(--emerald)' },
                          { label: 'Rework / Snag Qty', value: String(p.rejectedQty ?? 0), mono: true, color: p.rejectedQty > 0 ? 'var(--rose)' : undefined },
                          { label: 'Site Work / Hold (Hrs)', value: `${p.productionTimeHrs || 0}h / ${p.downtimeHrs || 0}h`, mono: true },
                          { label: 'Site Hold Reason', value: p.downtimeReason, full: true }
                        ],
                        notes: p.notes,
                        actions: [
                          { label: 'Edit Entry', variant: 'secondary', onClick: () => openEditModal(p) }
                        ]
                      });
                    }}
                  >
                    <td className="mono">{p.id}</td>
                    <td className="mono">{formatDate(p.date)}</td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{p.jobId || p.jobReference}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{job?.partName || (p.jobReference ? 'Manual Site Entry' : '')}</div>
                    </td>
                    <td>
                      <div>{p.operatorName}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{p.shift}</div>
                    </td>
                    <td className="text-right mono">
                      {p.plannedQty} / <span style={{ color: 'var(--emerald)' }}>{p.completedQty}</span> /{' '}
                      <span style={{ color: p.rejectedQty > 0 ? 'var(--rose)' : 'inherit' }}>{p.rejectedQty}</span>
                    </td>
                    <td className="text-right mono">
                      {p.productionTimeHrs}h / {p.downtimeHrs}h
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      {p.notes}
                      {p.downtimeReason && (
                        <div style={{ fontSize: 11.5, color: 'var(--amber)' }}>Site Hold: {p.downtimeReason}</div>
                      )}
                    </td>
                    <td className="text-right">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditModal(p)}>
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
              {productionEntries.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No daily site installation logs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'jobs' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Job #</th>
                <th>Project Scope</th>
                <th className="text-right">Planned Units</th>
                <th className="text-right">Installed</th>
                <th className="text-right">Rework</th>
                <th className="text-right">Balance</th>
                <th>Progress</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const balance = Math.max(0, j.quantity - (j.completedQty || 0));
                const pct = Math.min(100, Math.round(((j.completedQty || 0) / (j.quantity || 1)) * 100));
                return (
                  <tr
                    key={j.id}
                    className="clickable-row"
                    onClick={() =>
                      setRowDetail({
                        title: `Project Completion — ${j.jobNumber}`,
                        subtitle: j.partName,
                        badge: j.status,
                        fields: [
                          { label: 'Job #', value: j.jobNumber, mono: true },
                          { label: 'Site Location', value: j.siteLocation },
                          { label: 'Planned Units', value: String(j.quantity || 0), mono: true },
                          { label: 'Installed Units', value: String(j.completedQty || 0), mono: true, color: 'var(--emerald)' },
                          { label: 'Rework Units', value: String(j.rejectedQty || 0), mono: true, color: j.rejectedQty > 0 ? 'var(--rose)' : undefined },
                          { label: 'Remaining Balance', value: `${balance} units (${pct}% complete)`, mono: true }
                        ],
                        notes: j.notes
                      })
                    }
                  >
                    <td className="mono" style={{ fontWeight: 600 }}>{j.jobNumber}</td>
                    <td>{j.partName}</td>
                    <td className="text-right mono">{j.quantity}</td>
                    <td className="text-right mono" style={{ color: 'var(--emerald)' }}>{j.completedQty}</td>
                    <td className="text-right mono" style={{ color: j.rejectedQty > 0 ? 'var(--rose)' : 'inherit' }}>{j.rejectedQty}</td>
                    <td className="text-right mono">{balance}</td>
                    <td style={{ minWidth: 140 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="mono" style={{ fontSize: 11.5 }}>{pct}%</span>
                      </div>
                    </td>
                    <td><span className={`badge ${getStatusBadgeClass(j.status)}`}>{j.status}</span></td>
                  </tr>
                );
              })}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No project jobs available yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'techs' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Technician / Engineer</th>
                <th className="text-right">Site Logs</th>
                <th className="text-right">Units Completed</th>
                <th className="text-right">Rework</th>
                <th className="text-right">Site Hours</th>
                <th className="text-right">Hold / Wait Hours</th>
              </tr>
            </thead>
            <tbody>
              {techSummary.map((t) => (
                <tr
                  key={t.name}
                  className="clickable-row"
                  onClick={() =>
                    setRowDetail({
                      title: `Technician Output — ${t.name}`,
                      fields: [
                        { label: 'Technician / Engineer', value: t.name },
                        { label: 'Total Site Logs', value: String(t.logsCount), mono: true },
                        { label: 'Units Completed', value: String(t.totalCompleted), mono: true, color: 'var(--emerald)' },
                        { label: 'Rework / Snag Qty', value: String(t.totalRework), mono: true },
                        { label: 'Total Site Hours', value: `${t.siteHrs.toFixed(1)} h`, mono: true },
                        { label: 'Total Hold / Wait Hours', value: `${t.holdHrs.toFixed(1)} h`, mono: true }
                      ]
                    })
                  }
                >
                  <td style={{ fontWeight: 600 }}>{t.name}</td>
                  <td className="text-right mono">{t.logsCount}</td>
                  <td className="text-right mono" style={{ color: 'var(--emerald)' }}>{t.totalCompleted}</td>
                  <td className="text-right mono">{t.totalRework}</td>
                  <td className="text-right mono">{t.siteHrs.toFixed(1)} h</td>
                  <td className="text-right mono">{t.holdHrs.toFixed(1)} h</td>
                </tr>
              ))}
              {techSummary.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No technician output summary available yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="card">
          <div className="toolbar">
            <input
              className="input"
              style={{ minWidth: 240, flex: 1 }}
              placeholder="Search technician name, job #, project scope or site..."
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value)}
            />
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Technician / Engineer</th>
                  <th>Job # &amp; PO</th>
                  <th>Project Scope &amp; Client</th>
                  <th>Site Location</th>
                  <th>Progress &amp; Logs</th>
                  <th>Target Handover</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {assignedProjects.map((j) => {
                  const cust = customers.find((c) => c.id === j.customerId);
                  const logs = productionEntries.filter((p) => p.jobId === j.id);
                  const pct = Math.min(100, Math.round(((j.completedQty || 0) / (j.quantity || 1)) * 100));
                  return (
                    <tr
                      key={j.id}
                      className="clickable-row"
                      onClick={(e) => {
                        if (shouldIgnoreRowClick(e)) return;
                        setRowDetail({
                          title: `${j.assignedTechnician} — ${j.jobNumber}`,
                          subtitle: `${j.partName}${cust?.companyName ? ` · ${cust.companyName}` : ''}`,
                          badge: j.status,
                          fields: [
                            { label: 'Assigned Technician', value: j.assignedTechnician },
                            { label: 'Job #', value: j.jobNumber, mono: true },
                            { label: 'Customer', value: cust?.companyName || '—' },
                            { label: 'Site Location', value: j.siteLocation || cust?.state || '—' },
                            { label: 'Target Handover', value: formatDate(j.expectedDeliveryDate), mono: true },
                            { label: 'Progress', value: `${j.completedQty || 0} / ${j.quantity || 1} units (${pct}%)`, mono: true },
                            { label: 'Site Logs Logged', value: String(logs.length), mono: true }
                          ],
                          notes: j.specialInstructions || j.notes,
                          actions: [
                            { label: 'Log Site Work', variant: 'primary', onClick: () => openCreateModal(j) }
                          ]
                        });
                      }}
                    >
                      <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{j.assignedTechnician}</td>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>{j.jobNumber}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>PO: {j.customerPoNumber || '—'}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{j.partName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{cust?.companyName || '—'}</div>
                      </td>
                      <td>{j.siteLocation || cust?.state || '—'}</td>
                      <td style={{ minWidth: 130 }}>
                        <div className="mono" style={{ fontSize: 11.5, marginBottom: 3 }}>
                          {j.completedQty}/{j.quantity} units ({pct}%) · {logs.length} log{logs.length === 1 ? '' : 's'}
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 12.5 }}>{formatDate(j.expectedDeliveryDate)}</td>
                      <td><span className={`badge ${getStatusBadgeClass(j.status)}`}>{j.status}</span></td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openCreateModal(j)}
                        >
                          + Log Work
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {assignedProjects.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No technicians assigned to projects yet. Use <strong>Projects &amp; Service Jobs → Assign Tech</strong> to assign one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal && (
        <Modal
          title={editingEntryId ? `Edit Site Work Entry — ${editingEntryId}` : 'Log Daily Site Work / Installation Entry'}
          onClose={() => {
            setShowModal(false);
            setEditingEntryId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowModal(false);
                  setEditingEntryId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="prod-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingEntryId ? 'Save Changes' : 'Save Site Entry'}
              </button>
            </>
          }
        >
          <form id="prod-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Select Project / Service Job *</label>
              <ComboInput
                required
                value={form.jobId}
                onChange={(val) => {
                  const matchedJob = jobs.find((j) => j.id === val || j.jobNumber === val);
                  setForm((prev) => ({
                    ...prev,
                    jobId: val,
                    operatorName: matchedJob?.assignedTechnician || prev.operatorName
                  }));
                }}
                options={jobs
                  .filter((j) => j.status !== 'Closed' && j.status !== 'Cancelled')
                  .map((j) => ({
                    value: j.id,
                    label: `${j.jobNumber} — ${j.partName} (Bal: ${Math.max(0, j.quantity - j.completedQty)} units)`
                  }))}
                placeholder="Select project / job or type site reference..."
                ariaLabel="Toggle Project / Service Job options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Technician / Engineer *</label>
              <ComboInput
                required
                value={form.operatorName}
                onChange={(val) => setForm({ ...form, operatorName: val })}
                options={technicians.map((o) => o.name)}
                placeholder="Select or enter technician name..."
                ariaLabel="Toggle Technician / Engineer options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Shift</label>
              <select className="select" value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })}>
                <option value="Day Shift">Day Shift</option>
                <option value="Night Shift">Night Shift (Hospital / Mall)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Planned Units / Stages</label>
              <input type="number" min="1" className="input" value={form.plannedQty} onChange={(e) => setForm({ ...form, plannedQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Completed Units *</label>
              <input type="number" min="0" className="input" required value={form.completedQty} onChange={(e) => setForm({ ...form, completedQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Rework / Snag Qty</label>
              <input type="number" min="0" className="input" value={form.rejectedQty} onChange={(e) => setForm({ ...form, rejectedQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Site Work Time (Hrs)</label>
              <input type="number" step="0.5" min="0" className="input" value={form.productionTimeHrs} onChange={(e) => setForm({ ...form, productionTimeHrs: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Site Hold / Wait (Hrs)</label>
              <input type="number" step="0.5" min="0" className="input" value={form.downtimeHrs} onChange={(e) => setForm({ ...form, downtimeHrs: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Site Hold Reason (Permit, Civil, Power, Lift)</label>
              <input className="input" value={form.downtimeReason} onChange={(e) => setForm({ ...form, downtimeReason: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Work Carried Out Today</label>
              <textarea rows={2} className="textarea" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
