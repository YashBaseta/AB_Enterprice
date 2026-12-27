import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { GstLookupField } from '../components/GstLookupField';
import { GstComparisonModal } from '../components/GstComparisonModal';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import {
  formatDate,
  formatINR,
  getStatusBadgeClass,
  normalizeGstinInput,
  sanitizePhoneInput,
  validateGstinFormat
} from '../utils/formatters';

const EMPTY_FORM = {
  companyName: '',
  contactPerson: '',
  mobile: '',
  whatsapp: '',
  email: '',
  address: '',
  gstNumber: '',
  state: 'Gujarat',
  notes: '',
  legalName: '',
  tradeName: '',
  registrationStatus: '',
  registrationType: '',
  registrationDate: '',
  businessAddress: '',
  stateCode: '',
  lastGstVerifiedAt: '',
  gstDetails: {}
};

export function CustomersPage({ onCreateJobForCustomer }) {
  const {
    customers,
    addCustomer,
    updateCustomer,
    toggleCustomerStatus,
    verifyGstin,
    addToast,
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
  const [rowDetail, setRowDetail] = useState(null);
  const [saving, setSaving] = useState(false);
  const [fetchingSearchGst, setFetchingSearchGst] = useState(false);
  const [gstCompareData, setGstCompareData] = useState(null);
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

  const openAdd = (prefill = {}) => {
    setEditingCustomer(null);
    setForm({ ...EMPTY_FORM, ...prefill });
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
      notes: cust.notes || '',
      legalName: cust.legalName || '',
      tradeName: cust.tradeName || '',
      registrationStatus: cust.registrationStatus || '',
      registrationType: cust.registrationType || '',
      registrationDate: cust.registrationDate || '',
      businessAddress: cust.businessAddress || cust.address || '',
      stateCode: cust.stateCode || '',
      lastGstVerifiedAt: cust.lastGstVerifiedAt || '',
      gstDetails: cust.gstDetails || {}
    });
    setShowFormModal(true);
  };

  const searchGstinCheck = useMemo(() => validateGstinFormat(search), [search]);
  const existsBySearchGstin = useMemo(() => {
    if (!searchGstinCheck.valid) return false;
    return customers.some((c) => normalizeGstinInput(c.gstNumber) === searchGstinCheck.gstin);
  }, [customers, searchGstinCheck]);

  const applyGstDataToForm = (gstData, currentForm) => ({
    ...currentForm,
    gstNumber: gstData.gstin || currentForm.gstNumber,
    companyName: currentForm.companyName.trim() ? currentForm.companyName : gstData.legalName || gstData.tradeName || '',
    address: currentForm.address.trim() ? currentForm.address : gstData.registeredAddress || '',
    state: currentForm.state.trim() && currentForm.state !== 'Gujarat'
      ? currentForm.state
      : gstData.stateName || currentForm.state,
    legalName: gstData.legalName || '',
    tradeName: gstData.tradeName || '',
    registrationStatus: gstData.registrationStatus || '',
    registrationType: gstData.registrationType || gstData.taxpayerType || '',
    registrationDate: gstData.registrationDate || '',
    businessAddress: gstData.registeredAddress || '',
    stateCode: gstData.stateCode || '',
    lastGstVerifiedAt: gstData.verifiedAt || new Date().toISOString(),
    gstDetails: gstData
  });

  const handleGstFetchedInModal = (res) => {
    const gstData = res?.data;
    if (!gstData) return;
    if (res.warning) {
      addToast(res.warning, 'warning');
    } else {
      addToast(
        `${res.cached ? 'Loaded cached' : 'Verified'} GSTIN ${gstData.gstin} (${gstData.registrationStatus || 'Active'})`,
        'success'
      );
    }

    const hasConflictingExisting =
      Boolean(editingCustomer) ||
      (form.companyName.trim() &&
        gstData.legalName &&
        form.companyName.trim().toLowerCase() !== gstData.legalName.trim().toLowerCase()) ||
      (form.address.trim() &&
        gstData.registeredAddress &&
        form.address.trim().toLowerCase() !== gstData.registeredAddress.trim().toLowerCase());

    if (hasConflictingExisting) {
      setGstCompareData(gstData);
    } else {
      setForm((prev) => applyGstDataToForm(gstData, prev));
    }
  };

  const handleSearchBarGstFetch = async () => {
    if (!searchGstinCheck.valid || fetchingSearchGst) return;
    setFetchingSearchGst(true);
    try {
      const res = await verifyGstin(searchGstinCheck.gstin);
      const gstData = res?.data;
      if (!gstData) return;
      if (res.warning) {
        addToast(res.warning, 'warning');
      } else {
        addToast(
          `${res.cached ? 'Loaded cached' : 'Verified'} GSTIN ${gstData.gstin} — review details and click Create Customer.`,
          'success'
        );
      }
      openAdd({
        companyName: gstData.legalName || gstData.tradeName || '',
        gstNumber: gstData.gstin,
        state: gstData.stateName || 'Gujarat',
        address: gstData.registeredAddress || '',
        legalName: gstData.legalName || '',
        tradeName: gstData.tradeName || '',
        registrationStatus: gstData.registrationStatus || '',
        registrationType: gstData.registrationType || gstData.taxpayerType || '',
        registrationDate: gstData.registrationDate || '',
        businessAddress: gstData.registeredAddress || '',
        stateCode: gstData.stateCode || '',
        lastGstVerifiedAt: gstData.verifiedAt || new Date().toISOString(),
        gstDetails: gstData
      });
    } catch (err) {
      addToast(err?.message || 'Unable to fetch GST details from portal.', 'error');
    } finally {
      setFetchingSearchGst(false);
    }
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
          <button type="button" className="btn btn-primary" onClick={() => openAdd()}>
            <Icon name="plus" size={16} /> Add New Customer
          </button>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            type="text"
            className="input"
            style={{ flex: 1 }}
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
                  <tr
                    key={c.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Customer Details — ${c.customerCode}`,
                        subtitle: c.companyName,
                        badge: c.status,
                        fields: [
                          { label: 'Customer Code', value: c.customerCode, mono: true },
                          { label: 'Company Name', value: c.companyName },
                          { label: 'Contact Person', value: c.contactPerson },
                          { label: 'Mobile No.', value: c.mobile, mono: true },
                          { label: 'WhatsApp', value: c.whatsapp, mono: true },
                          { label: 'Email Address', value: c.email },
                          { label: 'GSTIN', value: c.gstNumber, mono: true },
                          { label: 'State', value: `${c.state || ''}${c.stateCode ? ` (${c.stateCode})` : ''}` },
                          { label: 'GST Legal Name', value: c.legalName || c.gstDetails?.legalName },
                          { label: 'GST Trade Name', value: c.tradeName || c.gstDetails?.tradeName },
                          { label: 'GST Reg. Status', value: c.registrationStatus || c.gstDetails?.registrationStatus },
                          { label: 'Total Orders', value: String(m.totalOrders), mono: true },
                          { label: 'Total Billing', value: formatINR(m.totalBilling), mono: true },
                          { label: 'Outstanding', value: formatINR(m.outstanding), mono: true, color: m.outstanding > 0 ? 'var(--rose)' : 'var(--emerald)' },
                          { label: 'Billing / Site Address', value: c.address || c.businessAddress, full: true }
                        ],
                        notes: c.notes,
                        actions: [
                          { label: 'History', variant: 'secondary', onClick: () => setSelectedCustomer(c) },
                          { label: 'Edit Customer', variant: 'secondary', onClick: () => openEdit(c) },
                          { label: '+ New Job', variant: 'primary', onClick: () => onCreateJobForCustomer(c.id) }
                        ]
                      });
                    }}
                  >
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {c.customerCode}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.companyName}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {[c.contactPerson, c.mobile].filter(Boolean).join(' · ') || '—'}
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
                    {searchGstinCheck.valid && !existsBySearchGstin ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                        <div>
                          GSTIN <strong className="mono" style={{ color: 'var(--text-primary)' }}>{searchGstinCheck.gstin}</strong> is not present in the database.
                        </div>
                        <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={fetchingSearchGst}
                            onClick={handleSearchBarGstFetch}
                          >
                            {fetchingSearchGst ? 'Fetching GST Details...' : 'Fetch GST Details & Create Customer'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openAdd({ gstNumber: searchGstinCheck.gstin })}
                          >
                            Add Manually with this GSTIN
                          </button>
                        </div>
                      </div>
                    ) : (
                      'No customers match your search.'
                    )}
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
              <label className="form-label">Contact Person</label>
              <input
                className="input"
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Mobile Number</label>
              <input
                type="tel"
                inputMode="numeric"
                pattern="\d{10}"
                maxLength={10}
                title="Enter a 10-digit mobile number"
                placeholder="10-digit number"
                className="input"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: sanitizePhoneInput(e.target.value) })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">WhatsApp Number</label>
              <input
                type="tel"
                inputMode="numeric"
                pattern="\d{10}"
                maxLength={10}
                title="Enter a 10-digit WhatsApp number"
                placeholder="10-digit number"
                className="input"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: sanitizePhoneInput(e.target.value) })}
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
            <div className="form-group full">
              <GstLookupField
                label="GST Number"
                gstin={form.gstNumber}
                onGstinChange={(val) => setForm((prev) => ({ ...prev, gstNumber: val }))}
                onVerify={verifyGstin}
                verifiedRecord={form.gstDetails?.gstin ? form.gstDetails : null}
                lastVerifiedAt={form.lastGstVerifiedAt}
                registrationStatus={form.registrationStatus}
                registrationType={form.registrationType}
                onResultFetched={handleGstFetchedInModal}
                onOpenComparison={(data) => setGstCompareData(data)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">State</label>
              <input
                className="input"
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
                    <div>
                      <strong>Contact:</strong>{' '}
                      {selectedCustomer.contactPerson || selectedCustomer.mobile
                        ? [selectedCustomer.contactPerson, selectedCustomer.mobile ? `(${selectedCustomer.mobile})` : '']
                            .filter(Boolean)
                            .join(' ')
                        : '—'}
                    </div>
                    <div><strong>WhatsApp:</strong> {selectedCustomer.whatsapp || '—'}</div>
                    <div><strong>Email:</strong> {selectedCustomer.email || '—'}</div>
                    <div><strong>GSTIN:</strong> <span className="mono">{selectedCustomer.gstNumber || '—'}</span></div>
                    <div><strong>State:</strong> {selectedCustomer.state || '—'}</div>
                    <div><strong>Address:</strong> {selectedCustomer.address || '—'}</div>
                    {selectedCustomer.legalName && <div><strong>Legal Name:</strong> {selectedCustomer.legalName}</div>}
                    {selectedCustomer.tradeName && <div><strong>Trade Name:</strong> {selectedCustomer.tradeName}</div>}
                    {selectedCustomer.registrationStatus && (
                      <div>
                        <strong>GST Status:</strong> {selectedCustomer.registrationStatus}
                        {selectedCustomer.registrationType ? ` (${selectedCustomer.registrationType})` : ''}
                      </div>
                    )}
                    {selectedCustomer.lastGstVerifiedAt && (
                      <div><strong>GST Verified:</strong> {formatDate(selectedCustomer.lastGstVerifiedAt.slice(0, 10))}</div>
                    )}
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

      <GstComparisonModal
        isOpen={Boolean(gstCompareData)}
        entityType="customer"
        existingData={form}
        gstData={gstCompareData}
        onClose={() => setGstCompareData(null)}
        onApply={(patch) => {
          setForm((prev) => ({ ...prev, ...patch }));
          setGstCompareData(null);
          addToast('Applied selected GST portal details to form. Review and save to persist.', 'success');
        }}
      />

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
