import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { BrandLogo } from '../components/BrandLogo';
import {
  COMPANY_INFO,
  computeGstSplit,
  formatDate,
  formatINR,
  formatINRDecimal,
  getStatusBadgeClass,
  numberToIndianWords,
  sanitizePhoneInput
} from '../utils/formatters';
import { buildInvoiceShare, openEmailShare, openWhatsAppShare } from '../utils/shareDocument';

export function BillingPage() {
  const { computed, customers, jobs, payments, addCustomer, addInvoice, updateInvoice, recordPayment, addToast } = useErp();

  const [tab, setTab] = useState('invoices');
  const [showInvModal, setShowInvModal] = useState(false);
  const [editingInvId, setEditingInvId] = useState(null);
  const [payTarget, setPayTarget] = useState(null);
  const [previewInv, setPreviewInv] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showQuickCust, setShowQuickCust] = useState(customers.length === 0);
  const [quickCust, setQuickCust] = useState({
    companyName: '',
    contactPerson: '',
    mobile: '',
    gstNumber: '',
    state: 'Gujarat'
  });

  const [invForm, setInvForm] = useState({
    docType: 'Tax Invoice',
    customerId: customers[0]?.id || '',
    jobId: jobs[0]?.id || '',
    referenceNo: jobs[0]?.customerPoNumber || '',
    gstRate: 18,
    dueDate: '2026-12-23',
    items: [
      {
        description: jobs[0]?.partName || 'Supply & Installation of HVAC System',
        hsn: '9987',
        qty: jobs[0]?.quantity || 1,
        unit: 'nos',
        rate: jobs[0]?.ratePerPiece || 45000
      }
    ]
  });

  const [payForm, setPayForm] = useState({
    amount: 0,
    mode: 'NEFT / RTGS',
    reference: '',
    notes: ''
  });

  const formTaxable = useMemo(
    () => invForm.items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0),
    [invForm.items]
  );

  const previewGst = useMemo(() => {
    const cust = customers.find((c) => c.id === invForm.customerId);
    return computeGstSplit(formTaxable, cust?.state, invForm.gstRate, true);
  }, [formTaxable, invForm.customerId, invForm.gstRate, customers]);

  const customerOutstanding = useMemo(() => {
    return customers
      .map((c) => {
        const list = computed.invoiceDetails.filter((i) => i.customerId === c.id);
        const billed = list.reduce((s, i) => s + i.grandTotal, 0);
        const paid = list.reduce((s, i) => s + (i.paidAmount || 0), 0);
        return { ...c, billed, paid, balance: Math.max(0, billed - paid) };
      })
      .filter((c) => c.billed > 0);
  }, [customers, computed.invoiceDetails]);

  const updateItem = (idx, key, val) => {
    setInvForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, [key]: val } : it))
    }));
  };

  // HSN/SAC summary for printable Proforma / Tax Invoice (matching Reference PDF Page 2)
  const hsnSummary = useMemo(() => {
    if (!previewInv) return [];
    const lines =
      Array.isArray(previewInv.items) && previewInv.items.length > 0
        ? previewInv.items
        : [{ hsn: '9987', qty: previewInv.quantity, rate: previewInv.rate }];
    const map = {};
    lines.forEach((it) => {
      const hsn = it.hsn || '9987';
      const val = Number(it.qty || 0) * Number(it.rate || 0);
      if (!map[hsn]) map[hsn] = { hsn, taxableValue: 0 };
      map[hsn].taxableValue += val;
    });
    return Object.values(map).map((row) => {
      const split = computeGstSplit(row.taxableValue, previewInv.customer?.state, previewInv.gstRate, false);
      return { ...row, ...split };
    });
  }, [previewInv]);

  const openCreateInvModal = (docType) => {
    setEditingInvId(null);
    setInvForm({
      docType,
      customerId: customers[0]?.id || '',
      jobId: '',
      referenceNo: '',
      gstRate: 18,
      dueDate: '2026-12-23',
      items: [{ description: '', hsn: '9987', qty: 1, unit: 'nos', rate: 0 }]
    });
    setShowQuickCust(customers.length === 0);
    setQuickCust({ companyName: '', contactPerson: '', mobile: '', gstNumber: '', state: 'Gujarat' });
    setShowInvModal(true);
  };

  const openEditInvModal = (inv) => {
    const normalizedItems =
      Array.isArray(inv.items) && inv.items.length > 0
        ? inv.items.map((it) => ({
            description: it.description || '',
            hsn: it.hsn || '9987',
            qty: Number(it.qty || 1),
            unit: it.unit || 'nos',
            rate: Number(it.rate || 0)
          }))
        : [
            {
              description: inv.description || '',
              hsn: '9987',
              qty: Number(inv.quantity || 1),
              unit: 'nos',
              rate: Number(inv.rate || 0)
            }
          ];
    setEditingInvId(inv.id);
    setInvForm({
      docType: inv.docType || 'Tax Invoice',
      customerId: inv.customerId || customers[0]?.id || '',
      jobId: inv.jobId || '',
      referenceNo: inv.referenceNo || '',
      gstRate: Number(inv.gstRate ?? 18),
      dueDate: inv.dueDate || '2026-12-23',
      items: normalizedItems
    });
    setShowQuickCust(false);
    setQuickCust({ companyName: '', contactPerson: '', mobile: '', gstNumber: '', state: 'Gujarat' });
    setShowInvModal(true);
  };

  const editingInvObj = editingInvId ? computed.invoiceDetails.find((i) => i.id === editingInvId) : null;

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Proforma &amp; GST Tax Invoices</h1>
          <p className="page-subtitle">
            Automated Gujarat CGST/SGST vs IGST billing, HSN/SAC tax summaries, round-off, receipts &amp; outstanding tracking
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openCreateInvModal('Proforma')}
          >
            <Icon name="plus" size={16} /> New Proforma Invoice
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCreateInvModal('Tax Invoice')}
          >
            <Icon name="plus" size={16} /> Generate Tax Invoice
          </button>
        </div>
      </div>

      <div className="tabs no-print">
        <button type="button" className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>
          Invoices &amp; Proforma ({computed.invoiceDetails.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'receipts' ? 'active' : ''}`} onClick={() => setTab('receipts')}>
          Payment Receipts ({payments.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'outstanding' ? 'active' : ''}`} onClick={() => setTab('outstanding')}>
          Customer Outstanding
        </button>
      </div>

      {tab === 'invoices' && (
        <div className="card table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>Invoice # / Type</th>
                <th>Customer &amp; Project</th>
                <th className="text-right">Taxable</th>
                <th className="text-right">GST Split</th>
                <th className="text-right">Total</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Balance</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {computed.invoiceDetails.map((inv) => (
                <tr key={inv.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="mono" style={{ fontWeight: 700 }}>{inv.invoiceNumber}</span>
                      <span className="badge badge-cyan" style={{ fontSize: 10 }}>
                        {inv.docType === 'Proforma' ? 'Proforma' : 'Tax'}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {formatDate(inv.date)} · Due: {formatDate(inv.dueDate)}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{inv.customer?.companyName}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {inv.jobId || 'Direct'} · {inv.customer?.state}
                    </div>
                  </td>
                  <td className="text-right mono">{formatINRDecimal(inv.taxable)}</td>
                  <td className="text-right mono" style={{ fontSize: 12 }}>
                    {inv.isIntraState ? `CGST+SGST ${formatINRDecimal(inv.totalTax)}` : `IGST ${formatINRDecimal(inv.igst)}`}
                  </td>
                  <td className="text-right mono" style={{ fontWeight: 600 }}>{formatINRDecimal(inv.grandTotal)}</td>
                  <td className="text-right mono" style={{ color: 'var(--emerald)' }}>{formatINRDecimal(inv.paidAmount)}</td>
                  <td className="text-right mono" style={{ color: inv.balance > 0 ? 'var(--rose)' : 'var(--emerald)', fontWeight: 700 }}>
                    {formatINRDecimal(inv.balance)}
                  </td>
                  <td><span className={`badge ${getStatusBadgeClass(inv.status)}`}>{inv.status}</span></td>
                  <td className="text-right">
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditInvModal(inv)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewInv(inv)}>
                        PDF
                      </button>
                      {inv.balance > 0 && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setPayTarget(inv);
                            setPayForm({ amount: inv.balance, mode: 'NEFT / RTGS', reference: '', notes: '' });
                          }}
                        >
                          Receive
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {computed.invoiceDetails.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No invoices or proforma bills generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'receipts' && (
        <div className="card table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Invoice #</th>
                <th>Mode &amp; Reference</th>
                <th className="text-right">Amount Received</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => {
                const cust = customers.find((c) => c.id === p.customerId);
                return (
                  <tr key={p.id}>
                    <td className="mono">{p.id}</td>
                    <td className="mono">{formatDate(p.date)}</td>
                    <td style={{ fontWeight: 600 }}>{cust?.companyName}</td>
                    <td className="mono">{p.invoiceId}</td>
                    <td>{p.mode} · <span className="mono">{p.reference}</span></td>
                    <td className="text-right mono" style={{ color: 'var(--emerald)', fontWeight: 700 }}>
                      {formatINRDecimal(p.amount)}
                    </td>
                  </tr>
                );
              })}
              {payments.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No payment receipts recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'outstanding' && (
        <div className="card table-wrap no-print">
          <table className="table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>GSTIN / State</th>
                <th className="text-right">Total Billed</th>
                <th className="text-right">Total Received</th>
                <th className="text-right">Outstanding Balance</th>
              </tr>
            </thead>
            <tbody>
              {customerOutstanding.map((c) => (
                <tr key={c.id}>
                  <td style={{ fontWeight: 600 }}>{c.companyName}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{c.gstNumber} ({c.state})</td>
                  <td className="text-right mono">{formatINRDecimal(c.billed)}</td>
                  <td className="text-right mono" style={{ color: 'var(--emerald)' }}>{formatINRDecimal(c.paid)}</td>
                  <td className="text-right mono" style={{ color: c.balance > 0 ? 'var(--rose)' : 'var(--emerald)', fontWeight: 700 }}>
                    {formatINRDecimal(c.balance)}
                  </td>
                </tr>
              ))}
              {computed.invoiceDetails.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No invoices or proforma bills generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Generate / Edit Proforma / Tax Invoice Modal */}
      {showInvModal && (
        <Modal
          large
          title={
            editingInvId
              ? `Edit ${invForm.docType === 'Proforma' ? 'Proforma Invoice' : 'GST Tax Invoice'} — ${editingInvObj?.invoiceNumber || editingInvId}`
              : `Generate ${invForm.docType === 'Proforma' ? 'Proforma Invoice' : 'GST Tax Invoice'}`
          }
          onClose={() => {
            setShowInvModal(false);
            setEditingInvId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowInvModal(false);
                  setEditingInvId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="inv-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingInvId ? 'Save Changes' : `Save ${invForm.docType === 'Proforma' ? 'Proforma' : 'Tax Invoice'}`}
              </button>
            </>
          }
        >
          <form
            id="inv-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                let targetCustId = showQuickCust ? '' : invForm.customerId || customers[0]?.id || '';
                if ((showQuickCust || !targetCustId) && quickCust.companyName.trim()) {
                  const created = await addCustomer({
                    ...quickCust,
                    whatsapp: quickCust.mobile,
                    email: '',
                    address: '',
                    notes: 'Created from Billing screen'
                  });
                  if (!created?.id) return;
                  targetCustId = created.id;
                }
                if (!targetCustId) {
                  addToast('Please select or enter a Customer first.', 'warning');
                  return;
                }
                const cleanItems = invForm.items.map((it) => ({
                  ...it,
                  qty: Number(it.qty || 1),
                  rate: Number(it.rate || 0),
                  gstRate: Number(invForm.gstRate)
                }));
                const totQty = cleanItems.reduce((s, it) => s + it.qty, 0);
                const cust = customers.find((c) => c.id === targetCustId);
                const placeOfSupply = cust?.state || quickCust.state || 'Gujarat';
                const gstCalc = computeGstSplit(formTaxable, placeOfSupply, Number(invForm.gstRate), true);
                const payload = {
                  ...invForm,
                  customerId: targetCustId,
                  items: cleanItems,
                  description: cleanItems.map((i) => i.description).join(', '),
                  placeOfSupply,
                  quantity: totQty || 1,
                  rate: totQty ? formTaxable / totQty : 0,
                  gstRate: Number(invForm.gstRate),
                  grandTotal: gstCalc.grandTotal
                };
                const saved = editingInvId
                  ? await updateInvoice(editingInvId, payload)
                  : await addInvoice(payload);
                if (saved) {
                  setShowInvModal(false);
                  setEditingInvId(null);
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Document Type</label>
              <select className="select" value={invForm.docType} onChange={(e) => setInvForm({ ...invForm, docType: e.target.value })}>
                <option value="Tax Invoice">Tax Invoice</option>
                <option value="Proforma">Proforma Invoice</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Project / Job Reference</label>
              <select
                className="select"
                value={invForm.jobId}
                onChange={(e) => {
                  const jobId = e.target.value;
                  const j = jobs.find((x) => x.id === jobId);
                  if (j) {
                    setInvForm((prev) => ({
                      ...prev,
                      jobId: j.id,
                      customerId: j.customerId || prev.customerId,
                      referenceNo: j.customerPoNumber,
                      items: [
                        {
                          description: j.partName,
                          hsn: '9987',
                          qty: j.quantity,
                          unit: 'nos',
                          rate: j.ratePerPiece
                        }
                      ]
                    }));
                  } else {
                    setInvForm((prev) => ({ ...prev, jobId: '' }));
                  }
                }}
              >
                <option value="">Direct / Custom Billing</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName}</option>
                ))}
              </select>
            </div>
            <div className="form-group full" style={{ background: 'var(--bg-surface-2)', padding: 10, borderRadius: 8, border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>Customer *</label>
                {customers.length > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowQuickCust((v) => !v)}>
                    {showQuickCust ? 'Select Existing' : '+ Quick New Customer'}
                  </button>
                )}
              </div>
              {!showQuickCust && customers.length > 0 ? (
                <select className="select" value={invForm.customerId} onChange={(e) => setInvForm({ ...invForm, customerId: e.target.value })}>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.companyName} ({c.state})</option>
                  ))}
                </select>
              ) : (
                <div className="form-grid-3">
                  <input className="input" required placeholder="Company Name *" value={quickCust.companyName} onChange={(e) => setQuickCust({ ...quickCust, companyName: e.target.value })} />
                  <input className="input" placeholder="Contact Person" value={quickCust.contactPerson} onChange={(e) => setQuickCust({ ...quickCust, contactPerson: e.target.value })} />
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="\d{10}"
                    maxLength={10}
                    className="input mono"
                    placeholder="Mobile (10 digits)"
                    value={quickCust.mobile}
                    onChange={(e) => setQuickCust({ ...quickCust, mobile: sanitizePhoneInput(e.target.value) })}
                  />
                  <input className="input mono" placeholder="GSTIN" value={quickCust.gstNumber} onChange={(e) => setQuickCust({ ...quickCust, gstNumber: e.target.value.toUpperCase() })} />
                  <input className="input" placeholder="State (e.g. Gujarat)" value={quickCust.state} onChange={(e) => setQuickCust({ ...quickCust, state: e.target.value })} />
                </div>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">Buyer PO / Ref No.</label>
              <input className="input" value={invForm.referenceNo} onChange={(e) => setInvForm({ ...invForm, referenceNo: e.target.value })} />
            </div>

            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>Invoice Line Items</label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setInvForm((p) => ({
                      ...p,
                      items: [...p.items, { description: '', hsn: '9987', qty: 1, unit: 'nos', rate: 0 }]
                    }))
                  }
                >
                  + Add Item
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="inv-line-grid line-grid-header">
                  <span>Description *</span>
                  <span>HSN / SAC</span>
                  <span>Qty</span>
                  <span>Unit</span>
                  <span>Rate ₹</span>
                  <span />
                </div>
                {invForm.items.map((it, idx) => (
                  <div
                    key={idx}
                    className="inv-line-grid"
                  >
                    <input
                      className="input"
                      required
                      placeholder="Description of Goods / HVAC Service"
                      value={it.description}
                      onChange={(e) => updateItem(idx, 'description', e.target.value)}
                    />
                    <input
                      className="input mono"
                      placeholder="HSN/SAC"
                      value={it.hsn}
                      onChange={(e) => updateItem(idx, 'hsn', e.target.value)}
                    />
                    <input
                      type="number"
                      min="1"
                      className="input mono"
                      value={it.qty}
                      onChange={(e) => updateItem(idx, 'qty', e.target.value)}
                    />
                    <input
                      className="input"
                      value={it.unit}
                      onChange={(e) => updateItem(idx, 'unit', e.target.value)}
                    />
                    <input
                      type="number"
                      min="0"
                      className="input mono"
                      placeholder="Rate ₹"
                      value={it.rate}
                      onChange={(e) => updateItem(idx, 'rate', e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={invForm.items.length === 1}
                      onClick={() => setInvForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <select className="select" value={invForm.gstRate} onChange={(e) => setInvForm({ ...invForm, gstRate: e.target.value })}>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
                <option value={12}>12%</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Payment Due Date</label>
              <input type="date" className="input" value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} />
            </div>
            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Taxable: <strong className="mono">{formatINRDecimal(formTaxable)}</strong></span>
                <span>
                  {previewGst.isIntraState
                    ? `CGST (${previewGst.cgstRate}%) + SGST (${previewGst.sgstRate}%): ${formatINRDecimal(previewGst.totalTax)}`
                    : `IGST (${previewGst.igstRate}%): ${formatINRDecimal(previewGst.igst)}`}
                </span>
                <span>Invoice Total: <strong className="mono" style={{ color: 'var(--accent)' }}>{formatINRDecimal(previewGst.grandTotal)}</strong></span>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Receive Payment Modal */}
      {payTarget && (
        <Modal
          title={`Record Payment Receipt — ${payTarget.invoiceNumber}`}
          onClose={() => setPayTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPayTarget(null)}>Cancel</button>
              <button type="submit" form="pay-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Recording...' : 'Record Receipt'}
              </button>
            </>
          }
        >
          <form
            id="pay-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const saved = await recordPayment({ invoiceId: payTarget.id, ...payForm });
                if (saved) setPayTarget(null);
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group full">
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Customer: <strong>{payTarget.customer?.companyName}</strong> · Balance Due: <strong className="mono">{formatINRDecimal(payTarget.balance)}</strong>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Amount Received (₹) *</label>
              <input type="number" step="0.01" min="0.01" max={payTarget.balance} className="input" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Payment Mode</label>
              <select className="select" value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}>
                <option value="NEFT / RTGS">NEFT / RTGS</option>
                <option value="UPI / IMPS">UPI / IMPS</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <div className="form-group full">
              <label className="form-label">UTR / Cheque Reference *</label>
              <input className="input mono" required value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {/* Printable Proforma / Tax Invoice Modal (matching AB ENTERPRISE PDF Format) */}
      {previewInv && (
        <Modal
          large
          printable
          title={`${previewInv.docType === 'Proforma' ? 'PROFORMA INVOICE' : 'TAX INVOICE'} — ${previewInv.invoiceNumber}`}
          onClose={() => setPreviewInv(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewInv;
                  setPreviewInv(null);
                  openEditInvModal(target);
                }}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const share = buildInvoiceShare({ inv: previewInv });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const share = buildInvoiceShare({ inv: previewInv });
                  openWhatsAppShare({ phone: share.phone, text: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="message" size={15} /> WhatsApp
              </button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Icon name="printer" size={15} /> Print / Save PDF
              </button>
            </>
          }
        >
          {(() => {
            const itemsList =
              Array.isArray(previewInv.items) && previewInv.items.length > 0
                ? previewInv.items
                : [{ description: previewInv.description, hsn: '9987', qty: previewInv.quantity, unit: 'nos', rate: previewInv.rate }];
            const totalUnits = itemsList.reduce((s, it) => s + Number(it.qty || 0), 0);
            return (
              <div className="print-doc print-area">
                <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 15, letterSpacing: '0.06em', marginBottom: 8 }}>
                  {previewInv.docType === 'Proforma' ? 'PROFORMA INVOICE' : 'TAX INVOICE'}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', border: '1px solid #0f172a' }}>
                  <div style={{ padding: 10, borderRight: '1px solid #0f172a', fontSize: 11.5 }}>
                    <BrandLogo variant="print" />
                    <div style={{ marginTop: 6 }}>{COMPANY_INFO.shortAddress}</div>
                    <div>GSTIN/UIN: <strong className="mono">{COMPANY_INFO.gstin}</strong></div>
                    <div>State Name : {COMPANY_INFO.state}, Code : {COMPANY_INFO.stateCode}</div>
                    <div>E-Mail : {COMPANY_INFO.email} · M: {COMPANY_INFO.phones}</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: 11.5 }}>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Invoice No.</div>
                      <strong className="mono">{previewInv.invoiceNumber}</strong>
                    </div>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Dated</div>
                      <strong className="mono">{formatDate(previewInv.date)}</strong>
                    </div>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Reference No. &amp; Date</div>
                      <div className="mono">{previewInv.referenceNo || previewInv.invoiceNumber}</div>
                    </div>
                    <div style={{ padding: 6, borderBottom: '1px solid #cbd5e1' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Place of Supply</div>
                      <div>{previewInv.placeOfSupply || previewInv.customer?.state}</div>
                    </div>
                    <div style={{ padding: 6, gridColumn: 'span 2' }}>
                      <div style={{ fontSize: 10, color: '#475569' }}>Buyer (Bill to &amp; Ship to)</div>
                      <strong>{previewInv.customer?.companyName}</strong>
                      <div>{previewInv.customer?.address}</div>
                      <div>GSTIN/UIN: <span className="mono">{previewInv.customer?.gstNumber}</span> · State: {previewInv.customer?.state}</div>
                    </div>
                  </div>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>Description of Goods / Services</th>
                      <th>HSN/SAC</th>
                      <th style={{ textAlign: 'right' }}>Quantity</th>
                      <th style={{ textAlign: 'right' }}>Rate</th>
                      <th>per</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsList.map((it, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600 }}>{it.description}</td>
                        <td className="mono">{it.hsn || '9987'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{Number(it.qty).toFixed(2)} {it.unit || 'nos'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(it.rate)}</td>
                        <td>{it.unit || 'nos'}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                          {formatINRDecimal(Number(it.qty || 0) * Number(it.rate || 0))}
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>Taxable Value</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{formatINRDecimal(previewInv.taxable)}</td>
                    </tr>
                    {previewInv.isIntraState ? (
                      <>
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>CGST ({previewInv.cgstRate}%)</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(previewInv.cgst)}</td>
                        </tr>
                        <tr>
                          <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>SGST ({previewInv.sgstRate}%)</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(previewInv.sgst)}</td>
                        </tr>
                      </>
                    ) : (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>IGST ({previewInv.igstRate}%)</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(previewInv.igst)}</td>
                      </tr>
                    )}
                    {Number(previewInv.roundOff || 0) !== 0 && (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'right' }}>ROUND OFF</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{Number(previewInv.roundOff).toFixed(2)}</td>
                      </tr>
                    )}
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={2} style={{ textAlign: 'right', fontWeight: 700 }}>Total</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{totalUnits.toFixed(2)} nos</td>
                      <td colSpan={2} />
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 800, fontSize: 13.5 }}>
                        {formatINRDecimal(previewInv.grandTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ fontSize: 12, marginBottom: 10 }}>
                  <div style={{ color: '#475569', fontSize: 11 }}>Amount Chargeable (in words)</div>
                  <strong>{numberToIndianWords(previewInv.grandTotal)}</strong>
                </div>

                {/* HSN/SAC Summary */}
                <table>
                  <thead>
                    <tr>
                      <th>HSN/SAC</th>
                      <th style={{ textAlign: 'right' }}>Taxable Value</th>
                      {previewInv.isIntraState ? (
                        <>
                          <th style={{ textAlign: 'right' }}>CGST Rate</th>
                          <th style={{ textAlign: 'right' }}>CGST Amount</th>
                          <th style={{ textAlign: 'right' }}>SGST Rate</th>
                          <th style={{ textAlign: 'right' }}>SGST Amount</th>
                        </>
                      ) : (
                        <>
                          <th style={{ textAlign: 'right' }}>IGST Rate</th>
                          <th style={{ textAlign: 'right' }}>IGST Amount</th>
                        </>
                      )}
                      <th style={{ textAlign: 'right' }}>Total Tax Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hsnSummary.map((h) => (
                      <tr key={h.hsn}>
                        <td className="mono">{h.hsn}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(h.taxableValue)}</td>
                        {previewInv.isIntraState ? (
                          <>
                            <td className="mono" style={{ textAlign: 'right' }}>{h.cgstRate}%</td>
                            <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(h.cgst)}</td>
                            <td className="mono" style={{ textAlign: 'right' }}>{h.sgstRate}%</td>
                            <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(h.sgst)}</td>
                          </>
                        ) : (
                          <>
                            <td className="mono" style={{ textAlign: 'right' }}>{h.igstRate}%</td>
                            <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(h.igst)}</td>
                          </>
                        )}
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINRDecimal(h.totalTax)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div style={{ fontSize: 11.5, marginBottom: 12 }}>
                  <strong>Tax Amount (in words):</strong> {numberToIndianWords(previewInv.totalTax)}
                </div>

                <div className="print-keep-together" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: '1px solid #cbd5e1', fontSize: 11 }}>
                  <div style={{ padding: 8, borderRight: '1px solid #cbd5e1' }}>
                    <strong>Declaration &amp; Bank Details</strong>
                    <div>We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
                    <div style={{ marginTop: 4 }}>
                      <strong>{COMPANY_INFO.bankName}</strong> · A/C: <span className="mono">{COMPANY_INFO.accountNumber}</span> · IFSC: <span className="mono">{COMPANY_INFO.ifsc}</span>
                    </div>
                  </div>
                  <div style={{ padding: 8, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'right' }}>
                    <strong>for {COMPANY_INFO.name}</strong>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, color: '#475569' }}>
                      <span>Prepared by</span>
                      <span>Verified by</span>
                      <span>Authorised Signatory</span>
                    </div>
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
