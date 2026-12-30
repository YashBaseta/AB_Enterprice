import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { formatDate, formatINR, getStatusBadgeClass } from '../utils/formatters';

export function MaterialsPage() {
  const {
    materials,
    suppliers,
    jobs,
    stockTransactions,
    addMaterial,
    recordStockTransaction,
    computed
  } = useErp();

  const [tab, setTab] = useState('stock');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [showMatModal, setShowMatModal] = useState(false);
  const [showTxModal, setShowTxModal] = useState(false);
  const [rowDetail, setRowDetail] = useState(null);
  const [saving, setSaving] = useState(false);

  const [matForm, setMatForm] = useState({
    name: '',
    grade: '',
    size: '',
    stockQty: 0,
    uom: 'Nos',
    purchasePrice: 150,
    supplierId: suppliers[0]?.id || '',
    minStockLevel: 20
  });

  const [txForm, setTxForm] = useState({
    type: 'Inward',
    materialId: materials[0]?.id || '',
    jobId: '',
    quantity: 10,
    scrapQty: 0,
    reference: '',
    notes: ''
  });

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (lowOnly && m.stockQty > m.minStockLevel) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.grade.toLowerCase().includes(q) || m.size.toLowerCase().includes(q);
    });
  }, [materials, search, lowOnly]);

  const handleAddMaterial = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = await addMaterial({
        ...matForm,
        supplierId: matForm.supplierId || suppliers[0]?.id || '',
        stockQty: Number(matForm.stockQty),
        purchasePrice: Number(matForm.purchasePrice),
        minStockLevel: Number(matForm.minStockLevel)
      });
      if (!saved) return;
      setShowMatModal(false);
      setMatForm({ ...matForm, name: '', grade: '', size: '', stockQty: 0 });
    } finally {
      setSaving(false);
    }
  };

  const handleTx = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const ok = await recordStockTransaction({
        ...txForm,
        materialId: txForm.materialId || materials[0]?.id || ''
      });
      if (ok) setShowTxModal(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">HVAC Materials &amp; Equipment</h1>
          <p className="page-subtitle">
            Stock valuation: <strong className="mono">{formatINR(computed.materialStockValue)}</strong> · AC units, copper/MS pipes, ducts &amp; valves updated via Stock Inward / Site Issue
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setMatForm((prev) => ({ ...prev, supplierId: prev.supplierId || suppliers[0]?.id || '' }));
              setShowMatModal(true);
            }}
          >
            <Icon name="plus" size={16} /> Add Material Master
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setTxForm((prev) => ({ ...prev, materialId: prev.materialId || materials[0]?.id || '' }));
              setShowTxModal(true);
            }}
          >
            Stock Inward / Issue to Job
          </button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'stock' ? 'active' : ''}`} onClick={() => setTab('stock')}>
          Material Stock ({materials.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'ledger' ? 'active' : ''}`} onClick={() => setTab('ledger')}>
          Stock Movement History ({stockTransactions.length})
        </button>
      </div>

      {tab === 'stock' && (
        <div className="card">
          <div className="toolbar">
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Search AC unit, pipe, valve, grade or size..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
              Low-Stock Alerts Only ({computed.lowStockMaterials.length})
            </label>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Item / Equipment</th>
                  <th>Spec &amp; Size</th>
                  <th>Supplier</th>
                  <th className="text-right">Stock Qty</th>
                  <th className="text-right">Min Level</th>
                  <th className="text-right">Rate</th>
                  <th className="text-right">Valuation</th>
                  <th>Alert</th>
                </tr>
              </thead>
              <tbody>
                {filteredMaterials.map((m) => {
                  const sup = suppliers.find((s) => s.id === m.supplierId);
                  const low = m.stockQty <= m.minStockLevel;
                  return (
                    <tr
                      key={m.id}
                      className="clickable-row"
                      onClick={(e) => {
                        if (shouldIgnoreRowClick(e)) return;
                        setRowDetail({
                          title: `HVAC Material Details — ${m.id}`,
                          subtitle: m.name,
                          badge: low ? 'Low Stock' : 'Healthy',
                          badgeClass: low ? 'badge-rose' : 'badge-emerald',
                          fields: [
                            { label: 'Material ID', value: m.id, mono: true },
                            { label: 'Material / Unit Name', value: m.name },
                            { label: 'Grade / Category', value: m.grade },
                            { label: 'Size / Model Spec', value: m.size, mono: true },
                            { label: 'Supplier', value: sup?.name || '—' },
                            { label: 'Unit of Measure', value: m.uom, mono: true },
                            { label: 'Current Stock Qty', value: `${m.stockQty} ${m.uom}`, mono: true, color: low ? 'var(--rose)' : 'var(--emerald)' },
                            { label: 'Min Alert Level', value: `${m.minStockLevel} ${m.uom}`, mono: true },
                            { label: 'Purchase Rate', value: formatINR(m.purchasePrice), mono: true },
                            { label: 'Total Stock Valuation', value: formatINR(m.stockQty * m.purchasePrice), mono: true, color: 'var(--accent)' }
                          ]
                        });
                      }}
                    >
                      <td>
                        <div style={{ fontWeight: 600 }}>{m.name}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{m.id}</div>
                      </td>
                      <td>
                        <div>{m.grade}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{m.size}</div>
                      </td>
                      <td>{sup?.name || '—'}</td>
                      <td className="text-right mono" style={{ fontWeight: 700, color: low ? 'var(--rose)' : 'inherit' }}>
                        {m.stockQty} {m.uom}
                      </td>
                      <td className="text-right mono">{m.minStockLevel} {m.uom}</td>
                      <td className="text-right mono">{formatINR(m.purchasePrice)}</td>
                      <td className="text-right mono" style={{ fontWeight: 600 }}>{formatINR(m.stockQty * m.purchasePrice)}</td>
                      <td>
                        {low ? (
                          <span className="badge badge-rose">Low Stock</span>
                        ) : (
                          <span className="badge badge-emerald">Healthy</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredMaterials.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No materials matching current search/filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Tx #</th>
                <th>Date</th>
                <th>Type</th>
                <th>Material</th>
                <th>Job / Ref</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Scrap</th>
                <th className="text-right">Value</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {stockTransactions.map((t) => {
                const mat = materials.find((m) => m.id === t.materialId);
                return (
                  <tr
                    key={t.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      const linkedJob = jobs.find((j) => j.id === t.jobId);
                      setRowDetail({
                        title: `Stock Movement — ${t.id}`,
                        subtitle: `${formatDate(t.date)} · ${mat?.name || t.materialId}`,
                        badge: t.type,
                        badgeClass: t.type === 'Inward' ? 'badge-emerald' : 'badge-amber',
                        fields: [
                          { label: 'Transaction #', value: t.id, mono: true },
                          { label: 'Date', value: formatDate(t.date), mono: true },
                          { label: 'Movement Type', value: t.type },
                          { label: 'Material', value: mat?.name || t.materialId },
                          { label: 'Job / Ref', value: linkedJob ? `${linkedJob.jobNumber} — ${linkedJob.partName}` : t.jobId || t.reference || '—', mono: !linkedJob },
                          { label: 'Quantity', value: `${t.quantity} ${mat?.uom || ''}`, mono: true },
                          { label: 'Scrap Qty', value: String(t.scrapQty || 0), mono: true },
                          { label: 'Unit Cost', value: formatINR(t.unitCost), mono: true },
                          { label: 'Total Value', value: formatINR(t.quantity * t.unitCost), mono: true, color: 'var(--accent)' }
                        ],
                        notes: t.notes
                      });
                    }}
                  >
                    <td className="mono">{t.id}</td>
                    <td className="mono">{formatDate(t.date)}</td>
                    <td>
                      <span className={`badge ${t.type === 'Inward' ? 'badge-emerald' : 'badge-amber'}`}>
                        {t.type}
                      </span>
                    </td>
                    <td>{mat?.name || t.materialId}</td>
                    <td className="mono">{t.jobId || t.reference || '—'}</td>
                    <td className="text-right mono">{t.quantity} {mat?.uom}</td>
                    <td className="text-right mono">{t.scrapQty || 0}</td>
                    <td className="text-right mono">{formatINR(t.quantity * t.unitCost)}</td>
                    <td>{t.notes}</td>
                  </tr>
                );
              })}
              {stockTransactions.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No stock inward or job issue movements logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showMatModal && (
        <Modal
          title="Add HVAC Material / Unit Master"
          onClose={() => setShowMatModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowMatModal(false)}>Cancel</button>
              <button type="submit" form="mat-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Add Material'}
              </button>
            </>
          }
        >
          <form id="mat-form" onSubmit={handleAddMaterial} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Equipment / Material Name *</label>
              <input className="input" required value={matForm.name} onChange={(e) => setMatForm({ ...matForm, name: e.target.value })} placeholder="e.g. 4-Way Cassette Unit with Panel" />
            </div>
            <div className="form-group">
              <label className="form-label">Type / Spec *</label>
              <input className="input" required value={matForm.grade} onChange={(e) => setMatForm({ ...matForm, grade: e.target.value })} placeholder="e.g. VRF Indoor / R32" />
            </div>
            <div className="form-group">
              <label className="form-label">Tonnage / Pipe Size *</label>
              <input className="input" required value={matForm.size} onChange={(e) => setMatForm({ ...matForm, size: e.target.value })} placeholder="e.g. 2.0 TR or 40MM" />
            </div>
            <div className="form-group">
              <label className="form-label">Opening Stock Qty</label>
              <input type="number" min="0" step="any" className="input" value={matForm.stockQty} onChange={(e) => setMatForm({ ...matForm, stockQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Unit (UOM)</label>
              <select className="select" value={matForm.uom} onChange={(e) => setMatForm({ ...matForm, uom: e.target.value })}>
                <option value="Nos">Nos</option>
                <option value="RMT">RMT</option>
                <option value="Sheets">Sheets</option>
                <option value="Rolls">Rolls</option>
                <option value="Sets">Sets</option>
                <option value="Kg">Kg</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Purchase Price per Unit (₹)</label>
              <input type="number" min="0.01" step="any" className="input" value={matForm.purchasePrice} onChange={(e) => setMatForm({ ...matForm, purchasePrice: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Minimum Stock Alert Level</label>
              <input type="number" min="0" step="any" className="input" value={matForm.minStockLevel} onChange={(e) => setMatForm({ ...matForm, minStockLevel: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Preferred Supplier</label>
              <select className="select" value={matForm.supplierId} onChange={(e) => setMatForm({ ...matForm, supplierId: e.target.value })}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </form>
        </Modal>
      )}

      {showTxModal && (
        <Modal
          title="Record Stock Transaction"
          onClose={() => setShowTxModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowTxModal(false)}>Cancel</button>
              <button type="submit" form="stk-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Posting...' : 'Post Transaction'}
              </button>
            </>
          }
        >
          <form id="stk-form" onSubmit={handleTx} className="form-grid">
            <div className="form-group">
              <label className="form-label">Transaction Type *</label>
              <select className="select" value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value })}>
                <option value="Inward">Material Inward</option>
                <option value="Issue to Job">Issue to Job</option>
                <option value="Outward">General Outward</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Material *</label>
              <select className="select" value={txForm.materialId} onChange={(e) => setTxForm({ ...txForm, materialId: e.target.value })}>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} (Avail: {m.stockQty} {m.uom})</option>
                ))}
              </select>
            </div>
            {txForm.type === 'Issue to Job' && (
              <div className="form-group full">
                <label className="form-label">Target Job Order *</label>
                <select className="select" required value={txForm.jobId} onChange={(e) => setTxForm({ ...txForm, jobId: e.target.value })}>
                  <option value="">Select job...</option>
                  {jobs.filter((j) => j.status !== 'Closed').map((j) => (
                    <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Quantity *</label>
              <input type="number" min="0.01" step="any" className="input" required value={txForm.quantity} onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Scrap Quantity (if any)</label>
              <input type="number" min="0" step="any" className="input" value={txForm.scrapQty} onChange={(e) => setTxForm({ ...txForm, scrapQty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">GRN / Issue Ref</label>
              <input className="input" value={txForm.reference} onChange={(e) => setTxForm({ ...txForm, reference: e.target.value })} placeholder="e.g. GRN-2026-045" />
            </div>
            <div className="form-group">
              <label className="form-label">Notes</label>
              <input className="input" value={txForm.notes} onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
