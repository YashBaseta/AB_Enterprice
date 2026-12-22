import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { formatDate, formatINR, getStatusBadgeClass } from '../utils/formatters';

export function MachinesPage() {
  const {
    amcContracts,
    customers,
    addAmcContract,
    updateAmcStatus,
    serviceLogs,
    addServiceLog,
    completeServiceLog,
    addToast
  } = useErp();

  const [showAmcModal, setShowAmcModal] = useState(false);
  const [showSrvModal, setShowSrvModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [amcForm, setAmcForm] = useState({
    customerId: customers[0]?.id || '',
    siteName: '',
    equipmentType: 'VRF Top Flow System',
    capacitySummary: '',
    contractType: 'Comprehensive',
    frequency: 'Quarterly',
    annualValue: 96000,
    status: 'Active',
    startDate: '2026-12-08',
    endDate: '2027-12-07',
    nextServiceDate: '2027-03-08'
  });

  const [srvForm, setSrvForm] = useState({
    contractId: amcContracts[0]?.id || '',
    type: 'Preventive Maintenance',
    description: '',
    cost: 0,
    technician: 'Mahesh Prajapati',
    status: 'Scheduled',
    downtimeHours: 2
  });

  const handleAddAmc = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = await addAmcContract({ ...amcForm, annualValue: Number(amcForm.annualValue) });
      if (!saved) return;
      setShowAmcModal(false);
      setAmcForm((p) => ({ ...p, siteName: '', capacitySummary: '' }));
    } finally {
      setSaving(false);
    }
  };

  const handleAddSrv = async (e) => {
    e.preventDefault();
    if (saving) return;
    const contractId = srvForm.contractId || amcContracts[0]?.id || '';
    if (!contractId) {
      addToast('Please add an AMC Contract first before logging a service visit.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const saved = await addServiceLog({
        ...srvForm,
        contractId,
        cost: Number(srvForm.cost),
        downtimeHours: Number(srvForm.downtimeHours)
      });
      if (!saved) return;
      setShowSrvModal(false);
      setSrvForm((p) => ({ ...p, description: '', cost: 0 }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">AMC &amp; Service Contracts</h1>
          <p className="page-subtitle">
            Manage Comprehensive &amp; Non-Comprehensive HVAC AMCs, VRF/Chiller/Split PM schedules &amp; breakdown calls
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSrvForm((prev) => ({ ...prev, contractId: prev.contractId || amcContracts[0]?.id || '' }));
              setShowSrvModal(true);
            }}
          >
            Log PM Visit / Breakdown Call
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setAmcForm((prev) => ({ ...prev, customerId: prev.customerId || customers[0]?.id || '' }));
              setShowAmcModal(true);
            }}
          >
            <Icon name="plus" size={16} /> Add AMC Contract
          </button>
        </div>
      </div>

      {/* AMC Contract Cards */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        {amcContracts.map((c) => {
          const cust = customers.find((cu) => cu.id === c.customerId);
          const pct = Math.min(100, Math.round(((c.visitsCompleted || 0) / (c.visitsPlanned || 1)) * 100));
          return (
            <div className="card" key={c.id}>
              <div className="card-header">
                <div style={{ minWidth: 0 }}>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {c.contractNumber} · {c.contractType}
                  </div>
                  <h3 className="card-title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {c.siteName}
                  </h3>
                </div>
                <span className={`badge ${getStatusBadgeClass(c.status)}`}>{c.status}</span>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13 }}>
                <div><strong>Client:</strong> {cust?.companyName || '—'}</div>
                <div><strong>Equipment:</strong> {c.equipmentType}</div>
                <div><strong>Capacity:</strong> <span className="mono" style={{ fontSize: 12 }}>{c.capacitySummary}</span></div>
                <div><strong>Annual Value:</strong> <span className="mono">{formatINR(c.annualValue)}</span> ({c.frequency})</div>
                <div><strong>Valid:</strong> {formatDate(c.startDate)} → {formatDate(c.endDate)}</div>
                <div><strong>Next PM Due:</strong> <span className="mono">{formatDate(c.nextServiceDate)}</span></div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <span>PM Visits Progress</span>
                    <span className="mono">{pct}% ({c.visitsCompleted}/{c.visitsPlanned} visits)</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  <select
                    className="select"
                    value={c.status}
                    onChange={(e) => updateAmcStatus(c.id, e.target.value)}
                  >
                    <option value="Active">Active</option>
                    <option value="PM Due">PM Due</option>
                    <option value="Breakdown Call">Breakdown Call</option>
                    <option value="Expired">Expired</option>
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Service & Breakdown History */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Preventive Maintenance &amp; Breakdown Service Calls</h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Call #</th>
                <th>Date</th>
                <th>AMC Site</th>
                <th>Type</th>
                <th>Work Summary &amp; Technician</th>
                <th className="text-right">Service Time</th>
                <th className="text-right">Spares/Gas Cost</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {serviceLogs.map((r) => {
                const amc = amcContracts.find((c) => c.id === r.contractId);
                return (
                  <tr key={r.id}>
                    <td className="mono">{r.id}</td>
                    <td className="mono">{formatDate(r.date)}</td>
                    <td>{amc?.siteName || r.contractId}</td>
                    <td>
                      <span className={`badge ${r.type === 'Breakdown' ? 'badge-rose' : 'badge-amber'}`}>
                        {r.type}
                      </span>
                    </td>
                    <td>
                      <div>{r.description}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Tech: {r.technician}</div>
                    </td>
                    <td className="text-right mono">{r.downtimeHours} h</td>
                    <td className="text-right mono">{formatINR(r.cost)}</td>
                    <td><span className={`badge ${getStatusBadgeClass(r.status)}`}>{r.status}</span></td>
                    <td className="text-right">
                      {r.status !== 'Completed' && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => completeServiceLog(r.id)}>
                          Mark Done
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showAmcModal && (
        <Modal
          title="Register New AMC Contract"
          onClose={() => setShowAmcModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAmcModal(false)}>Cancel</button>
              <button type="submit" form="amc-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save AMC Contract'}
              </button>
            </>
          }
        >
          <form id="amc-form" onSubmit={handleAddAmc} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Customer *</label>
              <select className="select" value={amcForm.customerId} onChange={(e) => setAmcForm({ ...amcForm, customerId: e.target.value })}>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Site / Building Name *</label>
              <input className="input" required value={amcForm.siteName} onChange={(e) => setAmcForm({ ...amcForm, siteName: e.target.value })} placeholder="e.g. Ganesh Glory-11, Jagatpur, Ahmedabad" />
            </div>
            <div className="form-group">
              <label className="form-label">Equipment Category *</label>
              <select className="select" value={amcForm.equipmentType} onChange={(e) => setAmcForm({ ...amcForm, equipmentType: e.target.value })}>
                <option value="VRF Top Flow System">VRF / VRV System</option>
                <option value="Chiller & AHU Plant">Chiller &amp; AHU Plant</option>
                <option value="CHW Ceiling Concealed & Cassettes">CHW Cassettes &amp; Piping</option>
                <option value="Split & Cassette AC Fleet">Split &amp; Cassette AC Fleet</option>
                <option value="Ductable & Tower ACs">Ductable &amp; Tower ACs</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Contract Type</label>
              <select className="select" value={amcForm.contractType} onChange={(e) => setAmcForm({ ...amcForm, contractType: e.target.value })}>
                <option value="Comprehensive">Comprehensive (With Spares/Gas)</option>
                <option value="Non-Comprehensive">Non-Comprehensive (Labour Only)</option>
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Tonnage / Unit Summary *</label>
              <input className="input" required value={amcForm.capacitySummary} onChange={(e) => setAmcForm({ ...amcForm, capacitySummary: e.target.value })} placeholder="e.g. 36 TR (12 Cassettes, 2 Ductables)" />
            </div>
            <div className="form-group">
              <label className="form-label">PM Frequency</label>
              <select className="select" value={amcForm.frequency} onChange={(e) => setAmcForm({ ...amcForm, frequency: e.target.value })}>
                <option value="Quarterly">Quarterly (4 Visits/yr)</option>
                <option value="Bi-Monthly">Bi-Monthly (6 Visits/yr)</option>
                <option value="Monthly">Monthly (12 Visits/yr)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Annual Contract Value (₹)</label>
              <input type="number" className="input" value={amcForm.annualValue} onChange={(e) => setAmcForm({ ...amcForm, annualValue: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Start Date</label>
              <input type="date" className="input" value={amcForm.startDate} onChange={(e) => setAmcForm({ ...amcForm, startDate: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Next PM Due Date</label>
              <input type="date" className="input" value={amcForm.nextServiceDate} onChange={(e) => setAmcForm({ ...amcForm, nextServiceDate: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {showSrvModal && (
        <Modal
          title="Log Preventive Maintenance / Breakdown Call"
          onClose={() => setShowSrvModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowSrvModal(false)}>Cancel</button>
              <button type="submit" form="srv-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Service Log'}
              </button>
            </>
          }
        >
          <form id="srv-form" onSubmit={handleAddSrv} className="form-grid">
            <div className="form-group">
              <label className="form-label">AMC Site *</label>
              <select className="select" value={srvForm.contractId} onChange={(e) => setSrvForm({ ...srvForm, contractId: e.target.value })}>
                {amcContracts.map((c) => <option key={c.id} value={c.id}>{c.contractNumber} — {c.siteName}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Call Type *</label>
              <select className="select" value={srvForm.type} onChange={(e) => setSrvForm({ ...srvForm, type: e.target.value })}>
                <option value="Preventive Maintenance">Preventive Maintenance</option>
                <option value="Breakdown">Breakdown Call</option>
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Service / Issue Description *</label>
              <textarea rows={2} className="textarea" required value={srvForm.description} onChange={(e) => setSrvForm({ ...srvForm, description: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Technician Name</label>
              <input className="input" value={srvForm.technician} onChange={(e) => setSrvForm({ ...srvForm, technician: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Spares / Gas Cost (₹)</label>
              <input type="number" min="0" className="input" value={srvForm.cost} onChange={(e) => setSrvForm({ ...srvForm, cost: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Service Duration (Hrs)</label>
              <input type="number" min="0" step="0.5" className="input" value={srvForm.downtimeHours} onChange={(e) => setSrvForm({ ...srvForm, downtimeHours: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="select" value={srvForm.status} onChange={(e) => setSrvForm({ ...srvForm, status: e.target.value })}>
                <option value="Scheduled">Scheduled</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
