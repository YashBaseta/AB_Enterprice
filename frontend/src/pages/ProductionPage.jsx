import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';

export function ProductionPage() {
  const { jobs, amcContracts, users, productionEntries, addProductionEntry, addToast } = useErp();
  const [tab, setTab] = useState('entries');
  const [showModal, setShowModal] = useState(false);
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const jobId = form.jobId || activeJobs[0]?.id || jobs[0]?.id || '';
    if (!jobId) {
      addToast('Please create a Project / Job first before logging site work.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const saved = await addProductionEntry({
        ...form,
        jobId,
        plannedQty: Number(form.plannedQty),
        completedQty: Number(form.completedQty),
        rejectedQty: Number(form.rejectedQty),
        productionTimeHrs: Number(form.productionTimeHrs),
        downtimeHrs: Number(form.downtimeHrs)
      });
      if (saved) setShowModal(false);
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
            onClick={() => {
              setForm((prev) => ({
                ...prev,
                jobId: prev.jobId || activeJobs[0]?.id || jobs[0]?.id || '',
                operatorName: prev.operatorName || technicians.find((u) => u.roleId === 'role-operator')?.name || technicians[0]?.name || ''
              }));
              setShowModal(true);
            }}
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
              </tr>
            </thead>
            <tbody>
              {productionEntries.map((p) => {
                const job = jobs.find((j) => j.id === p.jobId);
                return (
                  <tr key={p.id}>
                    <td className="mono">{p.id}</td>
                    <td className="mono">{formatDate(p.date)}</td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{p.jobId}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{job?.partName}</div>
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
                  </tr>
                );
              })}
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
                  <tr key={j.id}>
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
                <tr key={t.name}>
                  <td style={{ fontWeight: 600 }}>{t.name}</td>
                  <td className="text-right mono">{t.logsCount}</td>
                  <td className="text-right mono" style={{ color: 'var(--emerald)' }}>{t.totalCompleted}</td>
                  <td className="text-right mono">{t.totalRework}</td>
                  <td className="text-right mono">{t.siteHrs.toFixed(1)} h</td>
                  <td className="text-right mono">{t.holdHrs.toFixed(1)} h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <Modal
          title="Log Daily Site Work / Installation Entry"
          onClose={() => setShowModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" form="prod-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Site Entry'}
              </button>
            </>
          }
        >
          <form id="prod-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Select Project / Service Job *</label>
              <select className="select" value={form.jobId} onChange={(e) => setForm({ ...form, jobId: e.target.value })}>
                {jobs.filter((j) => j.status !== 'Closed' && j.status !== 'Cancelled').map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobNumber} — {j.partName} (Bal: {Math.max(0, j.quantity - j.completedQty)} units)
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Technician / Engineer *</label>
              <select className="select" value={form.operatorName} onChange={(e) => setForm({ ...form, operatorName: e.target.value })}>
                {technicians.map((o) => (
                  <option key={o.id} value={o.name}>{o.name}</option>
                ))}
              </select>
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
    </div>
  );
}
