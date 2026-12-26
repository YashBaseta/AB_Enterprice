import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { formatDate, formatINR } from '../utils/formatters';

export function ToolingPage() {
  const { tooling, toolingLogs, jobs, amcContracts, addToolingItem, recordToolingTransaction } = useErp();
  const [tab, setTab] = useState('stock');
  const [showAdd, setShowAdd] = useState(false);
  const [showTx, setShowTx] = useState(false);
  const [saving, setSaving] = useState(false);

  const [itemForm, setItemForm] = useState({
    name: '',
    category: 'Refrigerant Gas',
    spec: '',
    stockQty: 5,
    uom: 'Cyl',
    unitCost: 5400,
    minStock: 2
  });

  const [txForm, setTxForm] = useState({
    type: 'Issue to Job',
    toolingId: tooling[0]?.id || '',
    jobId: jobs[0]?.id || '',
    machineId: amcContracts[0]?.id || '',
    quantity: 1,
    notes: ''
  });

  const jobToolingSummary = useMemo(() => {
    const map = {};
    toolingLogs
      .filter((l) => l.type === 'Issue to Job' && l.jobId)
      .forEach((l) => {
        if (!map[l.jobId]) map[l.jobId] = { qty: 0, cost: 0 };
        map[l.jobId].qty += l.quantity;
        map[l.jobId].cost += l.quantity * l.unitCost;
      });
    return Object.entries(map).map(([jobId, stats]) => ({
      jobId,
      job: jobs.find((j) => j.id === jobId),
      ...stats
    }));
  }, [toolingLogs, jobs]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">HVAC Tools &amp; Refrigerant Consumables</h1>
          <p className="page-subtitle">
            R32/R410A/Nitrogen cylinders, brazing rods, vacuum pumps, manifold gauges &amp; site-wise gas/consumable costs
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(true)}>
            <Icon name="plus" size={16} /> Add Tool / Gas
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setTxForm((prev) => ({
                ...prev,
                toolingId: prev.toolingId || tooling[0]?.id || '',
                jobId: prev.jobId || jobs[0]?.id || '',
                machineId: prev.machineId || amcContracts[0]?.id || ''
              }));
              setShowTx(true);
            }}
          >
            Purchase / Issue to Site
          </button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'stock' ? 'active' : ''}`} onClick={() => setTab('stock')}>
          Tools &amp; Gas Stock ({tooling.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>
          Issue &amp; Refill Logs ({toolingLogs.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'jobcost' ? 'active' : ''}`} onClick={() => setTab('jobcost')}>
          Site-wise Gas &amp; Tool Cost
        </button>
      </div>

      {tab === 'stock' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Tool / Refrigerant / Consumable</th>
                <th>Category</th>
                <th>Specification</th>
                <th className="text-right">Balance</th>
                <th className="text-right">Unit Cost</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tooling.map((t) => {
                const low = t.stockQty <= t.minStock;
                return (
                  <tr key={t.id}>
                    <td className="mono">{t.id}</td>
                    <td style={{ fontWeight: 600 }}>{t.name}</td>
                    <td><span className="badge badge-neutral">{t.category}</span></td>
                    <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{t.spec}</td>
                    <td className="text-right mono" style={{ fontWeight: 700, color: low ? 'var(--rose)' : 'inherit' }}>
                      {t.stockQty} {t.uom}
                    </td>
                    <td className="text-right mono">{formatINR(t.unitCost)}</td>
                    <td>{low ? <span className="badge badge-rose">Reorder</span> : <span className="badge badge-emerald">OK</span>}</td>
                  </tr>
                );
              })}
              {tooling.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No tools, refrigerants, or consumables added yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Log #</th>
                <th>Date</th>
                <th>Type</th>
                <th>Item</th>
                <th>Project / AMC Ref</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Cost</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {toolingLogs.map((l) => {
                const item = tooling.find((t) => t.id === l.toolingId);
                return (
                  <tr key={l.id}>
                    <td className="mono">{l.id}</td>
                    <td className="mono">{formatDate(l.date)}</td>
                    <td><span className={`badge ${l.type === 'Purchase' ? 'badge-emerald' : 'badge-amber'}`}>{l.type}</span></td>
                    <td>{item?.name || l.toolingId}</td>
                    <td className="mono">{l.jobId || '—'} {l.machineId ? `· ${l.machineId}` : ''}</td>
                    <td className="text-right mono">{l.quantity} {item?.uom}</td>
                    <td className="text-right mono">{formatINR(l.quantity * l.unitCost)}</td>
                    <td>{l.notes}</td>
                  </tr>
                );
              })}
              {toolingLogs.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No tool or refrigerant issue/purchase transactions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'jobcost' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Job #</th>
                <th>Project / Site Scope</th>
                <th className="text-right">Items Issued (Qty)</th>
                <th className="text-right">Total Consumable Cost</th>
              </tr>
            </thead>
            <tbody>
              {jobToolingSummary.map((r) => (
                <tr key={r.jobId}>
                  <td className="mono" style={{ fontWeight: 600 }}>{r.jobId}</td>
                  <td>{r.job?.partName || '—'}</td>
                  <td className="text-right mono">{r.qty}</td>
                  <td className="text-right mono" style={{ fontWeight: 700 }}>{formatINR(r.cost)}</td>
                </tr>
              ))}
              {jobToolingSummary.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No job-linked tooling issues recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && (
        <Modal
          title="Add HVAC Tool / Refrigerant / Consumable"
          onClose={() => setShowAdd(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
              <button type="submit" form="add-tool-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Item'}
              </button>
            </>
          }
        >
          <form
            id="add-tool-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const saved = await addToolingItem({
                  ...itemForm,
                  stockQty: Number(itemForm.stockQty),
                  unitCost: Number(itemForm.unitCost),
                  minStock: Number(itemForm.minStock)
                });
                if (saved) setShowAdd(false);
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group full">
              <label className="form-label">Item Name *</label>
              <input className="input" required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} placeholder="e.g. R410A Refrigerant Cylinder" />
            </div>
            <div className="form-group">
              <label className="form-label">Category</label>
              <select className="select" value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}>
                <option value="Refrigerant Gas">Refrigerant Gas</option>
                <option value="Testing Gas">Testing Gas (Nitrogen)</option>
                <option value="Brazing & Welding">Brazing &amp; Welding</option>
                <option value="HVAC Tools">HVAC Tools</option>
                <option value="Testing Instruments">Testing Instruments</option>
                <option value="Consumables">Consumables</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Specification</label>
              <input className="input" value={itemForm.spec} onChange={(e) => setItemForm({ ...itemForm, spec: e.target.value })} placeholder="e.g. 10 kg Cylinder" />
            </div>
            <div className="form-group">
              <label className="form-label">Opening Qty</label>
              <input type="number" min="0" className="input" value={itemForm.stockQty} onChange={(e) => setItemForm({ ...itemForm, stockQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">UOM</label>
              <input className="input" value={itemForm.uom} onChange={(e) => setItemForm({ ...itemForm, uom: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Unit Cost (₹)</label>
              <input type="number" min="0" className="input" value={itemForm.unitCost} onChange={(e) => setItemForm({ ...itemForm, unitCost: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Min Stock</label>
              <input type="number" min="0" className="input" value={itemForm.minStock} onChange={(e) => setItemForm({ ...itemForm, minStock: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {showTx && (
        <Modal
          title="Issue Gas / Tooling to Site or Purchase"
          onClose={() => setShowTx(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowTx(false)}>Cancel</button>
              <button type="submit" form="tx-tool-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Record'}
              </button>
            </>
          }
        >
          <form
            id="tx-tool-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const ok = await recordToolingTransaction({
                  ...txForm,
                  toolingId: txForm.toolingId || tooling[0]?.id || '',
                  jobId: txForm.type === 'Issue to Job' ? (txForm.jobId || jobs[0]?.id || '') : '',
                  machineId: txForm.type === 'Issue to Job' ? (txForm.machineId || '') : ''
                });
                if (ok) setShowTx(false);
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Action Type</label>
              <select className="select" value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value })}>
                <option value="Issue to Job">Issue to Site Project</option>
                <option value="Purchase">Purchase Inward</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Tool / Refrigerant Item</label>
              <select className="select" value={txForm.toolingId} onChange={(e) => setTxForm({ ...txForm, toolingId: e.target.value })}>
                {tooling.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.stockQty} {t.uom})</option>)}
              </select>
            </div>
            {txForm.type === 'Issue to Job' && (
              <>
                <div className="form-group">
                  <label className="form-label">Project / Job Order</label>
                  <select className="select" value={txForm.jobId} onChange={(e) => setTxForm({ ...txForm, jobId: e.target.value })}>
                    {jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Linked AMC (Optional)</label>
                  <select className="select" value={txForm.machineId} onChange={(e) => setTxForm({ ...txForm, machineId: e.target.value })}>
                    <option value="">None</option>
                    {amcContracts.map((c) => <option key={c.id} value={c.id}>{c.contractNumber} — {c.siteName}</option>)}
                  </select>
                </div>
              </>
            )}
            <div className="form-group">
              <label className="form-label">Quantity</label>
              <input type="number" min="1" className="input" value={txForm.quantity} onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Notes</label>
              <input className="input" value={txForm.notes} onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
