import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { BrandLogo } from '../components/BrandLogo';
import { COMPANY_INFO, formatDate, formatINR } from '../utils/formatters';

export function DispatchPage() {
  const { dispatches, jobs, customers, addDispatch, addToast } = useErp();
  const [showModal, setShowModal] = useState(false);
  const [previewDc, setPreviewDc] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    jobId: jobs[0]?.id || '',
    customerId: jobs[0]?.customerId || customers[0]?.id || '',
    dispatchQty: jobs[0]?.completedQty || 10,
    transporter: '',
    vehicleNumber: '',
    ewayBillNumber: '',
    notes: ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const jobId = form.jobId || jobs[0]?.id || '';
    if (!jobId) {
      addToast('Please create a Project / Job first before recording a dispatch.', 'warning');
      return;
    }
    const job = jobs.find((x) => x.id === jobId);
    setSaving(true);
    try {
      const saved = await addDispatch({
        ...form,
        jobId,
        customerId: form.customerId || job?.customerId || customers[0]?.id || '',
        dispatchQty: Number(form.dispatchQty)
      });
      if (saved) setShowModal(false);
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
            Generate site delivery challans for AC units, copper/MS piping &amp; ducts with transporter &amp; E-Way bill tracking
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
                customerId: prev.customerId || firstJob?.customerId || customers[0]?.id || ''
              }));
              setShowModal(true);
            }}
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
              <th>Job # & Part</th>
              <th className="text-right">Qty</th>
              <th>Transporter & Vehicle</th>
              <th>E-Way Bill</th>
              <th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {dispatches.map((d) => {
              const cust = customers.find((c) => c.id === d.customerId);
              const job = jobs.find((j) => j.id === d.jobId);
              return (
                <tr key={d.id}>
                  <td>
                    <div className="mono" style={{ fontWeight: 700 }}>{d.dispatchNumber}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.challanNumber}</div>
                  </td>
                  <td className="mono">{formatDate(d.date)}</td>
                  <td style={{ fontWeight: 600 }}>{cust?.companyName}</td>
                  <td>
                    <div className="mono">{d.jobId}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{job?.partName}</div>
                  </td>
                  <td className="text-right mono" style={{ fontWeight: 600 }}>{d.dispatchQty}</td>
                  <td>
                    <div>{d.transporter}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.vehicleNumber}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>{d.ewayBillNumber || 'N/A'}</td>
                  <td className="text-right">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewDc(d)}>
                      Challan PDF
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showModal && (
        <Modal
          title="Create Dispatch & Delivery Challan"
          onClose={() => setShowModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" form="dc-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Recording...' : 'Record Dispatch'}
              </button>
            </>
          }
        >
          <form id="dc-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Select Job Order *</label>
              <select
                className="select"
                value={form.jobId}
                onChange={(e) => {
                  const j = jobs.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    jobId: e.target.value,
                    customerId: j?.customerId || '',
                    dispatchQty: j?.completedQty || j?.quantity || 1
                  });
                }}
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName} (Completed: {j.completedQty}/{j.quantity})</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Dispatch Quantity *</label>
              <input type="number" min="1" className="input" required value={form.dispatchQty} onChange={(e) => setForm({ ...form, dispatchQty: e.target.value })} />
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
            <div className="form-group full">
              <label className="form-label">Packaging & Delivery Notes</label>
              <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {previewDc && (
        <Modal
          large
          printable
          title={`Delivery Challan — ${previewDc.challanNumber}`}
          onClose={() => setPreviewDc(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPreviewDc(null)}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Icon name="printer" size={15} /> Print Challan
              </button>
            </>
          }
        >
          {(() => {
            const cust = customers.find((c) => c.id === previewDc.customerId);
            const job = jobs.find((j) => j.id === previewDc.jobId);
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
                  <strong>Consignee: {cust?.companyName}</strong>
                  <div>{cust?.address}</div>
                  <div>GSTIN: {cust?.gstNumber} | Transporter: {previewDc.transporter} ({previewDc.vehicleNumber})</div>
                  <div>E-Way Bill: {previewDc.ewayBillNumber || 'N/A'}</div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Job #</th>
                      <th>HVAC Scope &amp; Site</th>
                      <th>System / Material</th>
                      <th>Dispatch Qty</th>
                      <th>Approx Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{previewDc.jobId}</td>
                      <td>{job?.partName} ({job?.siteLocation || cust?.state})</td>
                      <td>{job?.materialGrade}</td>
                      <td>{previewDc.dispatchQty} Units</td>
                      <td>{formatINR(previewDc.dispatchQty * (job?.ratePerPiece || 0))}</td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 12 }}><strong>Notes:</strong> {previewDc.notes || 'HVAC equipment & piping dispatched to site in good condition.'}</div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
