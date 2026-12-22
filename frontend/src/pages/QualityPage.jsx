import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';

export function QualityPage() {
  const { inspections, jobs, addInspection, addToast } = useErp();
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    jobId: jobs[0]?.id || '',
    drawingRevision: jobs[0]?.drawingRevision || 'Rev A',
    inspectedQty: 10,
    acceptedQty: 10,
    rejectedQty: 0,
    reworkQty: 0,
    status: 'Passed',
    paramName: 'Nitrogen Pressure Hold (24h)',
    paramLimit: '550 - 600 PSI',
    paramMeasured: '565 PSI',
    notes: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const jobId = form.jobId || jobs[0]?.id || '';
    if (!jobId) {
      addToast('Please create a Project / Job first before logging a commissioning test.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const saved = await addInspection({
        jobId,
        drawingRevision: form.drawingRevision,
        inspectedQty: Number(form.inspectedQty),
        acceptedQty: Number(form.acceptedQty),
        rejectedQty: Number(form.rejectedQty),
        reworkQty: Number(form.reworkQty),
        status: form.status,
        parameters: [
          {
            name: form.paramName,
            limit: form.paramLimit,
            measured: form.paramMeasured,
            result: form.status === 'Failed' ? 'NG' : 'OK'
          }
        ],
        notes: form.notes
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
          <h1 className="page-title">Testing &amp; Commissioning</h1>
          <p className="page-subtitle">
            HVAC nitrogen pressure tests, deep vacuum micron hold, airflow CFM, temperature ΔT &amp; snag-free handover logs
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const firstJob = jobs[0];
              setForm((prev) => ({
                ...prev,
                jobId: prev.jobId || firstJob?.id || '',
                drawingRevision: prev.drawingRevision || firstJob?.drawingRevision || 'Rev A'
              }));
              setShowModal(true);
            }}
          >
            <Icon name="plus" size={16} /> New Commissioning Test
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {inspections.map((qc) => {
          const job = jobs.find((j) => j.id === qc.jobId);
          return (
            <div className="card" key={qc.id}>
              <div className="card-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontWeight: 700 }}>{qc.id}</span>
                  <span>{job?.jobNumber} — <strong>{job?.partName}</strong></span>
                  <span className="badge badge-neutral">Dwg {qc.drawingRevision}</span>
                </div>
                <span className={`badge ${getStatusBadgeClass(qc.status)}`}>{qc.status}</span>
              </div>
              <div className="card-body">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, fontSize: 13, marginBottom: 12 }}>
                  <div><strong>Date:</strong> <span className="mono">{formatDate(qc.date)}</span></div>
                  <div><strong>Engineer:</strong> {qc.inspector}</div>
                  <div><strong>Tested:</strong> <span className="mono">{qc.inspectedQty}</span></div>
                  <div><strong>Passed:</strong> <span className="mono" style={{ color: 'var(--emerald)' }}>{qc.acceptedQty}</span></div>
                  <div><strong>Failed:</strong> <span className="mono" style={{ color: 'var(--rose)' }}>{qc.rejectedQty}</span></div>
                  <div><strong>Rework:</strong> <span className="mono" style={{ color: 'var(--amber)' }}>{qc.reworkQty}</span></div>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Commissioning Parameter</th>
                        <th>Acceptance Limit</th>
                        <th>Measured Value</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {qc.parameters.map((p, idx) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{p.name}</td>
                          <td className="mono">{p.limit}</td>
                          <td className="mono">{p.measured}</td>
                          <td>
                            <span className={`badge ${p.result === 'OK' ? 'badge-emerald' : 'badge-rose'}`}>{p.result}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {qc.notes && (
                  <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong>Inspector Remarks:</strong> {qc.notes}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showModal && (
        <Modal
          title="Log HVAC Testing & Commissioning Report"
          onClose={() => setShowModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" form="qc-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Test Report'}
              </button>
            </>
          }
        >
          <form id="qc-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group">
              <label className="form-label">Job Order *</label>
              <select
                className="select"
                value={form.jobId}
                onChange={(e) => {
                  const j = jobs.find((x) => x.id === e.target.value);
                  setForm({ ...form, jobId: e.target.value, drawingRevision: j?.drawingRevision || 'Rev A' });
                }}
              >
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Drawing Revision</label>
              <input className="input" value={form.drawingRevision} onChange={(e) => setForm({ ...form, drawingRevision: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Units Tested *</label>
              <input type="number" min="1" className="input" required value={form.inspectedQty} onChange={(e) => setForm({ ...form, inspectedQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Passed Units *</label>
              <input type="number" min="0" className="input" required value={form.acceptedQty} onChange={(e) => setForm({ ...form, acceptedQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Failed Units</label>
              <input type="number" min="0" className="input" value={form.rejectedQty} onChange={(e) => setForm({ ...form, rejectedQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Rework / Re-flare Qty</label>
              <input type="number" min="0" className="input" value={form.reworkQty} onChange={(e) => setForm({ ...form, reworkQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">HVAC Test Parameter</label>
              <input className="input" value={form.paramName} onChange={(e) => setForm({ ...form, paramName: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Target Limit (PSI / Microns / CFM / ΔT)</label>
              <input className="input mono" value={form.paramLimit} onChange={(e) => setForm({ ...form, paramLimit: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Measured Reading</label>
              <input className="input mono" value={form.paramMeasured} onChange={(e) => setForm({ ...form, paramMeasured: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Commissioning Result</label>
              <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="Passed">Passed (Auto-marks Job Completed)</option>
                <option value="Conditional">Conditional</option>
                <option value="Failed">Failed</option>
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Notes</label>
              <textarea rows={2} className="textarea" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
