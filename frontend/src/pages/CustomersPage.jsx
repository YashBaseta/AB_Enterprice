import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { formatDate, formatINR, getStatusBadgeClass } from '../utils/formatters';

const EMPTY_FORM = {
  companyName: '',
  contactPerson: '',
  mobile: '',
  whatsapp: '',
  email: '',
  address: '',
  gstNumber: '',
  state: 'Gujarat',
  notes: ''
};

export function CustomersPage({ onCreateJobForCustomer }) {
  const {
    customers,
    addCustomer,
    updateCustomer,
    toggleCustomerStatus,
    jobs,
    payments,
    computed
  } = useErp();

  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const customerMetrics = useMemo(() => {
    const map = {};
    customers.forEach((c) => {
      const custJobs = jobs.filter((j) => j.customerId === c.id);
      const custInvoices = computed.invoiceDetails.filter((i) => i.customerId === c.id);
      const totalBilling = custInvoices.reduce((s, i) => s + i.grandTotal, 0);
      const outstanding = custInvoices.reduce((s, i) => s + i.balance, 0);
      map[c.id] = {
        totalOrders: custJobs.length,
        totalBilling,
        outstanding,
        jobs: custJobs,
        invoices: custInvoices,
        payments: payments.filter((p) => p.customerId === c.id)
      };
    });
    return map;
  }, [customers, jobs, computed.invoiceDetails, payments]);

  const states = useMemo(() => ['All', ...new Set(customers.map((c) => c.state))], [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (stateFilter !== 'All' && c.state !== stateFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.contactPerson.toLowerCase().includes(q) ||
        c.gstNumber.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q)
      );
    });
  }, [customers, search, stateFilter, statusFilter]);

  const openAdd = () => {
    setEditingCustomer(null);
    setForm(EMPTY_FORM);
    setShowFormModal(true);
  };

  const openEdit = (cust) => {
    setEditingCustomer(cust);
    setForm({
      companyName: cust.companyName,
      contactPerson: cust.contactPerson,
      mobile: cust.mobile,
      whatsapp: cust.whatsapp,
      email: cust.email,
      address: cust.address,
      gstNumber: cust.gstNumber,
      state: cust.state,
      notes: cust.notes || ''
    });
    setShowFormModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = editingCustomer
        ? await updateCustomer(editingCustomer.id, form)
        : await addCustomer(form);
      if (saved) setShowFormModal(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Customers &amp; Client Sites</h1>
          <p className="page-subtitle">
            Centralized commercial, hospital, industrial &amp; residential client profiles — reuse across HVAC projects &amp; AMC without duplicates
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Icon name="plus" size={16} /> Add New Customer
          </button>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            type="text"
            className="input"
            style={{ minWidth: 260, flex: 1 }}
            placeholder="Search company, code, contact, mobile or GSTIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="select" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
            {states.map((s) => (
              <option key={s} value={s}>
                State: {s}
              </option>
            ))}
          </select>
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">Status: All</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Company & Contact</th>
                <th>GSTIN / State</th>
                <th className="text-right">Orders</th>
                <th className="text-right">Total Billing</th>
                <th className="text-right">Outstanding</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const m = customerMetrics[c.id] || { totalOrders: 0, totalBilling: 0, outstanding: 0 };
                return (
                  <tr key={c.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {c.customerCode}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.companyName}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {c.contactPerson} · {c.mobile}
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: 12 }}>{c.gstNumber}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{c.state}</div>
                    </td>
                    <td className="text-right mono">{m.totalOrders}</td>
                    <td className="text-right mono">{formatINR(m.totalBilling)}</td>
                    <td className="text-right mono" style={{ color: m.outstanding > 0 ? 'var(--rose)' : 'var(--emerald)', fontWeight: 600 }}>
                      {formatINR(m.outstanding)}
                    </td>
                    <td>
                      <span className={`badge ${getStatusBadgeClass(c.status)}`}>{c.status}</span>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setSelectedCustomer(c)}
                        >
                          History
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onCreateJobForCustomer(c.id)}
                        >
                          + Job
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openEdit(c)}
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No customers match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Customer Modal */}
      {showFormModal && (
        <Modal
          title={editingCustomer ? `Edit Customer — ${editingCustomer.customerCode}` : 'Add New Customer Master'}
          onClose={() => setShowFormModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowFormModal(false)}>
                Cancel
              </button>
              <button type="submit" form="customer-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingCustomer ? 'Save Changes' : 'Create Customer'}
              </button>
            </>
          }
        >
          <form id="customer-form" onSubmit={handleSubmit} className="form-grid">
            <div className="form-group full">
              <label className="form-label">Company Name *</label>
              <input
                className="input"
                required
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                placeholder="e.g. Virtus India Private Limited"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Contact Person *</label>
              <input
                className="input"
                required
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Mobile Number *</label>
              <input
                className="input"
                required
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">WhatsApp Number</label>
              <input
                className="input"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input
                type="email"
                className="input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">GST Number *</label>
              <input
                className="input mono"
                required
                value={form.gstNumber}
                onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })}
                placeholder="24AAKCV1779Q1ZG"
              />
            </div>
            <div className="form-group">
              <label className="form-label">State *</label>
              <input
                className="input"
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Company Address</label>
              <input
                className="input"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Notes / Quality & Payment Terms</label>
              <textarea
                rows={2}
                className="textarea"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Customer 360 Detail Modal */}
      {selectedCustomer && (
        <Modal
          large
          title={`${selectedCustomer.companyName} (${selectedCustomer.customerCode})`}
          onClose={() => setSelectedCustomer(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={async () => {
                  const res = await toggleCustomerStatus(selectedCustomer.id);
                  if (res) {
                    setSelectedCustomer((prev) => ({
                      ...prev,
                      status: prev.status === 'Active' ? 'Inactive' : 'Active'
                    }));
                  }
                }}
              >
                {selectedCustomer.status === 'Active' ? 'Deactivate Customer' : 'Reactivate Customer'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const id = selectedCustomer.id;
                  setSelectedCustomer(null);
                  onCreateJobForCustomer(id);
                }}
              >
                + Create New Job for Customer
              </button>
            </>
          }
        >
          {(() => {
            const m = customerMetrics[selectedCustomer.id];
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className="grid-3">
                  <div className="kpi-card">
                    <span className="kpi-label">Total Orders</span>
                    <span className="kpi-value">{m.totalOrders}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-label">Total Billed</span>
                    <span className="kpi-value">{formatINR(m.totalBilling)}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-label">Outstanding Balance</span>
                    <span className="kpi-value" style={{ color: m.outstanding > 0 ? 'var(--rose)' : 'var(--emerald)' }}>
                      {formatINR(m.outstanding)}
                    </span>
                  </div>
                </div>

                <div className="card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                    <div><strong>Contact:</strong> {selectedCustomer.contactPerson} ({selectedCustomer.mobile})</div>
                    <div><strong>WhatsApp:</strong> {selectedCustomer.whatsapp || '—'}</div>
                    <div><strong>Email:</strong> {selectedCustomer.email || '—'}</div>
                    <div><strong>GSTIN:</strong> <span className="mono">{selectedCustomer.gstNumber}</span></div>
                    <div><strong>State:</strong> {selectedCustomer.state}</div>
                    <div><strong>Address:</strong> {selectedCustomer.address}</div>
                  </div>
                  {selectedCustomer.notes && (
                    <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--text-muted)' }}>
                      <strong>Notes:</strong> {selectedCustomer.notes}
                    </div>
                  )}
                </div>

                <div>
                    <h4 style={{ margin: '0 0 8px' }}>Customer Project &amp; Job History ({m.jobs.length})</h4>
                  <div className="table-wrap card">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Job #</th>
                          <th>Scope &amp; Site</th>
                          <th className="text-right">Qty</th>
                          <th className="text-right">Value</th>
                          <th>Due Date</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.jobs.map((j) => (
                          <tr key={j.id}>
                            <td className="mono">{j.jobNumber}</td>
                            <td>
                              <strong>{j.partName}</strong>
                              <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                {j.drawingNumber} {j.drawingRevision}
                              </div>
                            </td>
                            <td className="text-right mono">{j.quantity}</td>
                            <td className="text-right mono">{formatINR(j.quantity * j.ratePerPiece)}</td>
                            <td className="mono">{formatDate(j.expectedDeliveryDate)}</td>
                            <td>
                              <span className={`badge ${getStatusBadgeClass(j.status)}`}>{j.status}</span>
                            </td>
                          </tr>
                        ))}
                        {m.jobs.length === 0 && (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                              No jobs recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px' }}>Payment History ({m.payments.length})</h4>
                  <div className="table-wrap card">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Receipt ID</th>
                          <th>Date</th>
                          <th>Invoice #</th>
                          <th>Mode / Ref</th>
                          <th className="text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="mono">{p.id}</td>
                            <td className="mono">{formatDate(p.date)}</td>
                            <td className="mono">{p.invoiceId}</td>
                            <td>{p.mode} · <span className="mono">{p.reference}</span></td>
                            <td className="text-right mono" style={{ color: 'var(--emerald)', fontWeight: 600 }}>
                              {formatINR(p.amount)}
                            </td>
                          </tr>
                        ))}
                        {m.payments.length === 0 && (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                              No payments recorded yet.
                            </td>
                          </tr>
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
    </div>
  );
}
