import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { formatDate, formatINR, getStatusBadgeClass } from '../utils/formatters';

export function SuppliersPage() {
  const {
    suppliers,
    purchaseOrders,
    materials,
    addSupplier,
    addPurchaseOrder,
    receivePurchaseOrder,
    paySupplier,
    addToast
  } = useErp();

  const [tab, setTab] = useState('suppliers');
  const [showSupModal, setShowSupModal] = useState(false);
  const [showPoModal, setShowPoModal] = useState(false);
  const [payModal, setPayModal] = useState(null);
  const [payAmount, setPayAmount] = useState(10000);
  const [saving, setSaving] = useState(false);

  const [supForm, setSupForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    gstNumber: '',
    address: '',
    materialsSupplied: ''
  });

  const [poForm, setPoForm] = useState({
    supplierId: suppliers[0]?.id || '',
    materialId: materials[0]?.id || '',
    itemName: materials[0]?.name || '',
    quantity: 50,
    unitPrice: materials[0]?.purchasePrice || 165
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">HVAC Suppliers &amp; Purchase Orders</h1>
          <p className="page-subtitle">
            Manage AC OEM dealers, copper/MS pipe &amp; refrigerant vendors, POs, GRN receipt into stock &amp; vendor payouts
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setShowSupModal(true)}>
            <Icon name="plus" size={16} /> Add Supplier
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const defSup = poForm.supplierId || suppliers[0]?.id || '';
              const defMat = poForm.materialId || materials[0]?.id || '';
              const matObj = materials.find((m) => m.id === defMat);
              setPoForm((prev) => ({
                ...prev,
                supplierId: defSup,
                materialId: defMat,
                itemName: prev.itemName || (matObj ? `${matObj.name} (${matObj.size})` : ''),
                unitPrice: prev.unitPrice || matObj?.purchasePrice || 165
              }));
              setShowPoModal(true);
            }}
          >
            <Icon name="plus" size={16} /> Create Purchase Order
          </button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>
          Supplier Master ({suppliers.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'pos' ? 'active' : ''}`} onClick={() => setTab('pos')}>
          Purchase Orders ({purchaseOrders.length})
        </button>
      </div>

      {tab === 'suppliers' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Contact</th>
                <th>GSTIN & Address</th>
                <th>Materials Supplied</th>
                <th className="text-right">Outstanding Payable</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{s.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.id}</div>
                  </td>
                  <td>
                    <div>{s.contactPerson}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{s.phone}</div>
                  </td>
                  <td>
                    <div className="mono" style={{ fontSize: 12 }}>{s.gstNumber}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{s.address}</div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{s.materialsSupplied}</td>
                  <td className="text-right mono" style={{ fontWeight: 700, color: s.outstandingBalance > 0 ? 'var(--amber)' : 'var(--emerald)' }}>
                    {formatINR(s.outstandingBalance)}
                  </td>
                  <td className="text-right">
                    {s.outstandingBalance > 0 && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setPayModal(s);
                          setPayAmount(s.outstandingBalance);
                        }}
                      >
                        Record Payment
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'pos' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>PO #</th>
                <th>Date</th>
                <th>Supplier</th>
                <th>Item Description</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Total Value</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {purchaseOrders.map((po) => {
                const sup = suppliers.find((s) => s.id === po.supplierId);
                return (
                  <tr key={po.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{po.poNumber}</td>
                    <td className="mono">{formatDate(po.date)}</td>
                    <td>{sup?.name || po.supplierId}</td>
                    <td>{po.itemName}</td>
                    <td className="text-right mono">{po.quantity}</td>
                    <td className="text-right mono">{formatINR(po.quantity * po.unitPrice)}</td>
                    <td><span className={`badge ${getStatusBadgeClass(po.status)}`}>{po.status}</span></td>
                    <td className="text-right">
                      {po.status === 'Ordered' && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => receivePurchaseOrder(po.id)}>
                          Receive Goods (GRN)
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showSupModal && (
        <Modal
          title="Add Supplier Master"
          onClose={() => setShowSupModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowSupModal(false)}>Cancel</button>
              <button type="submit" form="sup-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Supplier'}
              </button>
            </>
          }
        >
          <form
            id="sup-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const saved = await addSupplier(supForm);
                if (saved) setShowSupModal(false);
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group full">
              <label className="form-label">Supplier Company Name *</label>
              <input className="input" required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Contact Person *</label>
              <input className="input" required value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Phone *</label>
              <input className="input" required value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input type="email" className="input" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">GSTIN *</label>
              <input className="input mono" required value={supForm.gstNumber} onChange={(e) => setSupForm({ ...supForm, gstNumber: e.target.value.toUpperCase() })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Address</label>
              <input className="input" value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Materials / Items Supplied</label>
              <input className="input" value={supForm.materialsSupplied} onChange={(e) => setSupForm({ ...supForm, materialsSupplied: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {showPoModal && (
        <Modal
          title="Create Material Purchase Order"
          onClose={() => setShowPoModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowPoModal(false)}>Cancel</button>
              <button type="submit" form="po-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Issuing...' : 'Issue Purchase Order'}
              </button>
            </>
          }
        >
          <form
            id="po-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              const supplierId = poForm.supplierId || suppliers[0]?.id || '';
              if (!supplierId) {
                addToast('Please add a Supplier first before creating a PO.', 'warning');
                return;
              }
              setSaving(true);
              try {
                const saved = await addPurchaseOrder({
                  ...poForm,
                  supplierId,
                  quantity: Number(poForm.quantity),
                  unitPrice: Number(poForm.unitPrice)
                });
                if (saved) setShowPoModal(false);
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group full">
              <label className="form-label">Supplier *</label>
              <select className="select" value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Link Material Master (Optional — auto-inwards stock on GRN)</label>
              <select
                className="select"
                value={poForm.materialId}
                onChange={(e) => {
                  const mat = materials.find((m) => m.id === e.target.value);
                  setPoForm({
                    ...poForm,
                    materialId: e.target.value,
                    itemName: mat ? `${mat.name} (${mat.size})` : poForm.itemName,
                    unitPrice: mat ? mat.purchasePrice : poForm.unitPrice
                  });
                }}
              >
                <option value="">Non-stock / Refrigerant / Tools</option>
                {materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.size})</option>)}
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">Item Description *</label>
              <input className="input" required value={poForm.itemName} onChange={(e) => setPoForm({ ...poForm, itemName: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Quantity *</label>
              <input type="number" min="1" className="input" required value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Unit Price (₹) *</label>
              <input type="number" min="1" className="input" required value={poForm.unitPrice} onChange={(e) => setPoForm({ ...poForm, unitPrice: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {payModal && (
        <Modal
          title={`Pay Supplier — ${payModal.name}`}
          onClose={() => setPayModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPayModal(null)}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={async () => {
                  if (saving) return;
                  setSaving(true);
                  try {
                    const saved = await paySupplier(payModal.id, payAmount);
                    if (saved) setPayModal(null);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {saving ? 'Saving...' : 'Confirm Payment'}
              </button>
            </>
          }
        >
          <div className="form-group">
            <label className="form-label">Outstanding: {formatINR(payModal.outstandingBalance)}</label>
            <input type="number" min="1" max={payModal.outstandingBalance} className="input" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
          </div>
        </Modal>
      )}
    </div>
  );
}
