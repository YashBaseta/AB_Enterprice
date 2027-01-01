import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import {
  COMPANY_INFO,
  formatDate,
  formatINR,
  formatINRDecimal,
  getStatusBadgeClass,
  isValidPhone10,
  sanitizePhoneInput,
  todayISO
} from '../utils/formatters';
import { ComboInput } from '../components/ComboInput';
import { BrandLogo } from '../components/BrandLogo';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { SendDocumentWhatsAppModal } from '../components/SendDocumentWhatsAppModal';
import { buildServiceInvoiceShare, openEmailShare } from '../utils/shareDocument';
import { buildServiceInvoiceItemOptions } from '../utils/savedItemOptions';

const SERVICE_INV_DEFAULTS = {
  subject: 'Comprehensive Inspection Service Contract for your Air conditioner as per Annexure.',
  introText:
    'We wish to draw your kind attention that the contract of the following air conditioners with you is due for renewal. To enable your air conditioner to give its best performance, we have worked out an Inspection Service Scheme.',
  contractCovers: [
    '[01] Quarterly [04] routine services evenly spread, without your Reminder',
    '[02] Inspection on any break down call.',
    '[03] 1 wet service, 3 dry service.',
    '[04] Call visit working 24 Working hour.',
    '[05] 1 week for part'
  ].join('\n'),
  routineCovers: [
    '- Air filter cleaning, thoroughly cleaning of whole unit, etc.',
    '- Temp. Measurement using digital temp. Meter',
    '- Voltage & current measurement using digital instruments',
    '- Thorough inspection of the machine for its best working'
  ].join('\n'),
  exclusions: '1) Plastic part, remote, cooling coil and thermocol item not included in AMC.',
  closingNote:
    'We request you to get into this contract with us by returning the duplicate of this letter duly signed OR with our Purchase Order along with 50% payment advance in favor of A B ENTERPRISE.'
};

function formatSlashDate(isoStr) {
  if (!isoStr) return '—';
  const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return formatDate(isoStr);
}

export function MachinesPage() {
  const {
    amcContracts,
    customers,
    addAmcContract,
    updateAmcStatus,
    serviceLogs,
    addServiceLog,
    completeServiceLog,
    serviceInvoices,
    addServiceInvoice,
    updateServiceInvoice,
    updateServiceInvoiceStatus,
    deleteServiceInvoice,
    addToast
  } = useErp();

  const [tab, setTab] = useState('amc');
  const [showAmcModal, setShowAmcModal] = useState(false);
  const [showSrvModal, setShowSrvModal] = useState(false);
  const [showSrvInvModal, setShowSrvInvModal] = useState(false);
  const [editingSrvInvId, setEditingSrvInvId] = useState(null);
  const [previewSrvInv, setPreviewSrvInv] = useState(null);
  const [rowDetail, setRowDetail] = useState(null);
  const [pendingDeleteSrvInv, setPendingDeleteSrvInv] = useState(null);
  const [waDocTarget, setWaDocTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [completingSrvId, setCompletingSrvId] = useState(null);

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

  const createEmptySrvInvItem = () => ({
    mcDetail: '',
    serialMake: '',
    qty: 1,
    rate: 0
  });

  const [srvInvForm, setSrvInvForm] = useState({
    amcId: '',
    customerId: '',
    customerName: '',
    date: todayISO(),
    location: '',
    address: '',
    gstin: '',
    kindAttn: '',
    subject: SERVICE_INV_DEFAULTS.subject,
    introText: SERVICE_INV_DEFAULTS.introText,
    contractCovers: SERVICE_INV_DEFAULTS.contractCovers,
    routineCovers: SERVICE_INV_DEFAULTS.routineCovers,
    exclusions: SERVICE_INV_DEFAULTS.exclusions,
    periodFrom: '2026-04-01',
    periodTo: '2027-03-31',
    closingNote: SERVICE_INV_DEFAULTS.closingNote,
    signatoryName: 'Akshay Barot',
    signatoryMobile: '7383172631',
    gstRate: 0,
    status: 'Sent',
    items: [createEmptySrvInvItem()]
  });

  const openCreateServiceInvoiceModal = () => {
    const defCust = customers[0];
    setEditingSrvInvId(null);
    setSrvInvForm({
      amcId: '',
      customerId: defCust?.id || '',
      customerName: defCust?.companyName || '',
      date: todayISO(),
      location: defCust?.city || '',
      address: defCust?.address || '',
      gstin: defCust?.gstNumber || '',
      kindAttn: defCust?.contactPerson || '',
      subject: SERVICE_INV_DEFAULTS.subject,
      introText: SERVICE_INV_DEFAULTS.introText,
      contractCovers: SERVICE_INV_DEFAULTS.contractCovers,
      routineCovers: SERVICE_INV_DEFAULTS.routineCovers,
      exclusions: SERVICE_INV_DEFAULTS.exclusions,
      periodFrom: '2026-04-01',
      periodTo: '2027-03-31',
      closingNote: SERVICE_INV_DEFAULTS.closingNote,
      signatoryName: 'Akshay Barot',
      signatoryMobile: '7383172631',
      gstRate: 0,
      status: 'Sent',
      items: [createEmptySrvInvItem()]
    });
    setShowSrvInvModal(true);
  };

  const openEditServiceInvoiceModal = (inv) => {
    const cust = customers.find((c) => c.id === inv.customerId || c.companyName === inv.customerName);
    const itemsList =
      Array.isArray(inv.items) && inv.items.length > 0
        ? inv.items.map((it) => ({
            mcDetail: it.mcDetail || it.description || '',
            serialMake: it.serialMake || it.serialNo || '',
            qty: Number(it.qty || 1),
            rate: Number(it.rate || 0)
          }))
        : [createEmptySrvInvItem()];
    setEditingSrvInvId(inv.id);
    setSrvInvForm({
      amcId: inv.amcId || '',
      customerId: cust?.id || inv.customerId || '',
      customerName: inv.customerName || cust?.companyName || '',
      date: inv.date || todayISO(),
      location: inv.location || '',
      address: inv.address || '',
      gstin: inv.gstin || '',
      kindAttn: inv.kindAttn || '',
      subject: inv.subject || SERVICE_INV_DEFAULTS.subject,
      introText: inv.introText || SERVICE_INV_DEFAULTS.introText,
      contractCovers: inv.contractCovers || SERVICE_INV_DEFAULTS.contractCovers,
      routineCovers: inv.routineCovers || SERVICE_INV_DEFAULTS.routineCovers,
      exclusions: inv.exclusions || SERVICE_INV_DEFAULTS.exclusions,
      periodFrom: inv.periodFrom || '2026-04-01',
      periodTo: inv.periodTo || '2027-03-31',
      closingNote: inv.closingNote || SERVICE_INV_DEFAULTS.closingNote,
      signatoryName: inv.signatoryName || 'Akshay Barot',
      signatoryMobile: inv.signatoryMobile || '7383172631',
      gstRate: Number(inv.gstRate ?? 0),
      status: inv.status || 'Sent',
      items: itemsList
    });
    setShowSrvInvModal(true);
  };

  const handleLinkAmcToSrvInv = (amcId) => {
    const amc = amcContracts.find((c) => c.id === amcId);
    if (!amc) {
      setSrvInvForm((prev) => ({ ...prev, amcId: '' }));
      return;
    }
    const cust = customers.find((cu) => cu.id === amc.customerId);
    setSrvInvForm((prev) => ({
      ...prev,
      amcId: amc.id,
      customerId: cust?.id || prev.customerId,
      customerName: cust?.companyName || prev.customerName,
      location: amc.siteName || cust?.city || prev.location,
      address: cust?.address || prev.address,
      gstin: cust?.gstNumber || prev.gstin,
      kindAttn: cust?.contactPerson || prev.kindAttn,
      periodFrom: amc.startDate || prev.periodFrom,
      periodTo: amc.endDate || prev.periodTo,
      items:
        prev.items.length === 1 && !prev.items[0].mcDetail.trim()
          ? [
              {
                mcDetail: [amc.equipmentType, amc.capacitySummary].filter(Boolean).join(' — ') || amc.siteName,
                serialMake: amc.contractType || '',
                qty: 1,
                rate: Number(amc.annualValue || 0)
              }
            ]
          : prev.items
    }));
    addToast(`Loaded details from ${amc.contractNumber}`, 'info');
  };

  const handleSrvInvCustomerChange = (nextVal) => {
    const raw = String(nextVal ?? '');
    const match = customers.find(
      (c) => c.companyName.toLowerCase() === raw.trim().toLowerCase() || c.id === raw.trim()
    );
    if (match) {
      setSrvInvForm((prev) => ({
        ...prev,
        customerId: match.id,
        customerName: match.companyName,
        location: prev.location || match.city || '',
        address: match.address || prev.address,
        gstin: match.gstNumber || prev.gstin,
        kindAttn: match.contactPerson || prev.kindAttn
      }));
    } else {
      setSrvInvForm((prev) => ({
        ...prev,
        customerId: '',
        customerName: raw
      }));
    }
  };

  const updateSrvInvItem = (idx, patch) => {
    setSrvInvForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    }));
  };

  const savedServiceItemOptions = useMemo(
    () => buildServiceInvoiceItemOptions({ serviceInvoices, amcContracts }),
    [serviceInvoices, amcContracts]
  );

  const applySavedServiceItem = (idx, data) => {
    if (!data) return;
    setSrvInvForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) =>
        i === idx
          ? {
              ...it,
              mcDetail: data.mcDetail || it.mcDetail,
              serialMake: data.serialMake ?? it.serialMake,
              rate: Number(data.rate ?? it.rate ?? 0)
            }
          : it
      )
    }));
  };

  const computeSrvInvTotals = (invObj) => {
    const itemsList = Array.isArray(invObj.items) ? invObj.items : [];
    const totalAmount = itemsList.reduce((s, it) => s + Number(it.qty || 0) * Number(it.rate || 0), 0);
    const gstRate = Number(invObj.gstRate || 0);
    const gstAmount = Math.round(((totalAmount * gstRate) / 100) * 100) / 100;
    const netAmount = Math.round(totalAmount + gstAmount);
    return { totalAmount, gstRate, gstAmount, netAmount };
  };

  const editingSrvInvObj = editingSrvInvId
    ? serviceInvoices.find((x) => x.id === editingSrvInvId)
    : null;
  const liveSrvInvTotals = computeSrvInvTotals(srvInvForm);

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
          {tab === 'amc' ? (
            <>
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
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateServiceInvoiceModal}
            >
              <Icon name="plus" size={16} /> New Service Invoice
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'amc' ? 'active' : ''}`}
          onClick={() => setTab('amc')}
        >
          AMC Contracts &amp; PM Calls ({amcContracts.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'service-invoices' ? 'active' : ''}`}
          onClick={() => setTab('service-invoices')}
        >
          Service Invoices ({serviceInvoices.length})
        </button>
      </div>

      {tab === 'amc' && (
        <>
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
                {c.capacitySummary ? (
                  <div><strong>Capacity:</strong> <span className="mono" style={{ fontSize: 12 }}>{c.capacitySummary}</span></div>
                ) : null}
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
        {amcContracts.length === 0 && (
          <div className="card" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
            No AMC contracts registered yet. Click <strong>Add AMC Contract</strong> to create one.
          </div>
        )}
      </div>

      {/* Service & Breakdown History */}
      <div className="card" style={{ marginBottom: 20 }}>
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
                  <tr
                    key={r.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Service Call Details — ${r.id}`,
                        subtitle: `${formatDate(r.date)} · ${amc?.siteName || r.contractId}`,
                        badge: r.status,
                        fields: [
                          { label: 'Call #', value: r.id, mono: true },
                          { label: 'Date', value: formatDate(r.date), mono: true },
                          { label: 'AMC Contract', value: amc ? `${amc.contractNumber} — ${amc.siteName}` : r.contractId },
                          { label: 'Call Type', value: r.type },
                          { label: 'Technician', value: r.technician },
                          { label: 'Service Time', value: `${r.downtimeHours || 0} hrs`, mono: true },
                          { label: 'Spares / Gas Cost', value: formatINR(r.cost), mono: true }
                        ],
                        notes: r.description
                      });
                    }}
                  >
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
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={completingSrvId === r.id}
                          onClick={async () => {
                            if (completingSrvId === r.id) return;
                            setCompletingSrvId(r.id);
                            try {
                              await completeServiceLog(r.id);
                            } finally {
                              setCompletingSrvId(null);
                            }
                          }}
                        >
                          {completingSrvId === r.id ? 'Updating...' : 'Mark Done'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {serviceLogs.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No preventive maintenance or breakdown service calls logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {tab === 'service-invoices' && (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Customer (TO) &amp; Location</th>
                <th>Contract Period</th>
                <th>M/C Annexure</th>
                <th className="text-right">Net Amt</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {serviceInvoices.map((inv) => {
                const cust = customers.find((c) => c.id === inv.customerId);
                const itemsList = Array.isArray(inv.items) ? inv.items : [];
                const totals = computeSrvInvTotals(inv);
                return (
                  <tr
                    key={inv.id}
                    className="clickable-row"
                    onClick={(e) => {
                      if (shouldIgnoreRowClick(e)) return;
                      setRowDetail({
                        title: `Service Invoice Details — ${inv.invoiceNumber}`,
                        subtitle: `${cust?.companyName || inv.customerName || '—'}${inv.location ? ` · ${inv.location}` : ''}`,
                        badge: inv.status || 'Sent',
                        fields: [
                          { label: 'Invoice #', value: inv.invoiceNumber, mono: true },
                          { label: 'Date', value: formatSlashDate(inv.date), mono: true },
                          { label: 'TO (Customer)', value: cust?.companyName || inv.customerName },
                          { label: 'Location', value: inv.location },
                          { label: 'Customer GSTIN', value: inv.gstin || cust?.gstNumber, mono: true },
                          { label: 'Kind ATTN', value: inv.kindAttn || cust?.contactPerson },
                          { label: 'Contract Period', value: `${formatSlashDate(inv.periodFrom)} → ${formatSlashDate(inv.periodTo)}`, mono: true },
                          { label: 'Signatory', value: `${inv.signatoryName || 'Akshay Barot'} (${inv.signatoryMobile || '7383172631'})` },
                          { label: 'Total Amount', value: formatINRDecimal(totals.totalAmount), mono: true },
                          { label: 'Net Amt', value: formatINRDecimal(totals.netAmount), mono: true, color: 'var(--accent)' },
                          { label: 'Address', value: inv.address || cust?.address, full: true },
                          { label: 'Subject', value: inv.subject, full: true }
                        ],
                        itemsTitle: `Equipment Annexure (${itemsList.length})`,
                        itemColumns: [
                          { key: 'mcDetail', label: 'M/C Detail' },
                          { key: 'serialMake', label: 'S.NO / Make', mono: true },
                          { key: 'qty', label: 'Qty', align: 'right', mono: true },
                          { key: 'rate', label: 'Rate', align: 'right', mono: true, render: (r) => formatINRDecimal(r.rate) },
                          { key: 'amount', label: 'Amount', align: 'right', mono: true, render: (r) => formatINRDecimal(Number(r.qty || 0) * Number(r.rate || 0)) }
                        ],
                        items: itemsList,
                        notes: [inv.contractCovers, inv.exclusions, inv.closingNote].filter(Boolean).join('\n\n'),
                        actions: [
                          { label: 'Edit Service Invoice', variant: 'secondary', onClick: () => openEditServiceInvoiceModal(inv) },
                          { label: 'Open Contract PDF', variant: 'primary', onClick: () => setPreviewSrvInv(inv) }
                        ]
                      });
                    }}
                  >
                    <td className="mono" style={{ fontWeight: 700 }}>{inv.invoiceNumber}</td>
                    <td className="mono">{formatSlashDate(inv.date)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{cust?.companyName || inv.customerName || '—'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {inv.location || inv.kindAttn || '—'}
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {inv.periodFrom || inv.periodTo
                        ? `${formatSlashDate(inv.periodFrom)} → ${formatSlashDate(inv.periodTo)}`
                        : '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>{itemsList[0]?.mcDetail || '—'}</span>
                        {itemsList.length > 1 && (
                          <span className="badge badge-cyan" style={{ fontSize: 10 }}>
                            {itemsList.length} items
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="text-right mono" style={{ fontWeight: 700 }}>
                      {formatINR(totals.netAmount)}
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ minWidth: 110, padding: '4px 8px', fontSize: 12 }}
                        value={inv.status || 'Sent'}
                        onChange={(e) => updateServiceInvoiceStatus(inv.id, e.target.value)}
                      >
                        <option value="Draft">Draft</option>
                        <option value="Sent">Sent</option>
                        <option value="Accepted">Accepted</option>
                        <option value="Paid">Paid</option>
                      </select>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEditServiceInvoiceModal(inv)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPreviewSrvInv(inv)}
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setPendingDeleteSrvInv(inv)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {serviceInvoices.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No service invoices created yet. Click <strong>New Service Invoice</strong> above to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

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
              <input type="number" min="0" step="any" className="input" value={amcForm.annualValue} onChange={(e) => setAmcForm({ ...amcForm, annualValue: e.target.value })} />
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
              <input type="number" min="0" step="any" className="input" value={srvForm.cost} onChange={(e) => setSrvForm({ ...srvForm, cost: e.target.value })} />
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

      {showSrvInvModal && (
        <Modal
          large
          title={
            editingSrvInvId
              ? `Edit Service Invoice — ${editingSrvInvObj?.invoiceNumber || editingSrvInvId}`
              : 'Create Service Invoice / AMC Inspection Contract'
          }
          onClose={() => {
            setShowSrvInvModal(false);
            setEditingSrvInvId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowSrvInvModal(false);
                  setEditingSrvInvId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="srv-inv-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingSrvInvId ? 'Save Changes' : 'Create Service Invoice'}
              </button>
            </>
          }
        >
          <form
            id="srv-inv-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              if (!srvInvForm.customerName.trim() && !srvInvForm.customerId) {
                addToast('Please select or enter a Customer Name (TO).', 'warning');
                return;
              }
              if (srvInvForm.signatoryMobile.trim() && !isValidPhone10(srvInvForm.signatoryMobile.trim())) {
                addToast('Signatory mobile number must be exactly 10 digits.', 'warning');
                return;
              }
              const validItems = srvInvForm.items
                .map((it) => ({
                  mcDetail: String(it.mcDetail || '').trim(),
                  serialMake: String(it.serialMake || '').trim(),
                  qty: Number(it.qty || 0),
                  rate: Number(it.rate || 0)
                }))
                .filter((it) => it.mcDetail.length > 0);
              if (validItems.length === 0) {
                addToast('Please add at least one machine line item (M/C Detail).', 'warning');
                return;
              }
              setSaving(true);
              try {
                const payload = {
                  amcId: srvInvForm.amcId,
                  customerId: srvInvForm.customerId,
                  customerName: srvInvForm.customerName.trim(),
                  date: srvInvForm.date || todayISO(),
                  location: srvInvForm.location.trim(),
                  address: srvInvForm.address.trim(),
                  gstin: srvInvForm.gstin.trim().toUpperCase(),
                  kindAttn: srvInvForm.kindAttn.trim(),
                  subject: srvInvForm.subject.trim(),
                  introText: srvInvForm.introText.trim(),
                  contractCovers: srvInvForm.contractCovers.trim(),
                  routineCovers: srvInvForm.routineCovers.trim(),
                  exclusions: srvInvForm.exclusions.trim(),
                  periodFrom: srvInvForm.periodFrom,
                  periodTo: srvInvForm.periodTo,
                  closingNote: srvInvForm.closingNote.trim(),
                  signatoryName: srvInvForm.signatoryName.trim() || 'Akshay Barot',
                  signatoryMobile: srvInvForm.signatoryMobile.trim() || '7383172631',
                  gstRate: Number(srvInvForm.gstRate || 0),
                  status: srvInvForm.status,
                  items: validItems
                };
                const saved = editingSrvInvId
                  ? await updateServiceInvoice(editingSrvInvId, payload)
                  : await addServiceInvoice(payload);
                if (saved) {
                  setShowSrvInvModal(false);
                  setEditingSrvInvId(null);
                  setTab('service-invoices');
                  setPreviewSrvInv(saved);
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            {amcContracts.length > 0 && (
              <div className="form-group">
                <label className="form-label">Auto-Fill from AMC Contract (Optional)</label>
                <select
                  className="select"
                  value={srvInvForm.amcId}
                  onChange={(e) => handleLinkAmcToSrvInv(e.target.value)}
                >
                  <option value="">— Standalone Service Invoice —</option>
                  {amcContracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.contractNumber} — {c.siteName}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={amcContracts.length > 0 ? 'form-group' : 'form-group full'}>
              <label className="form-label">Invoice / Proposal Date</label>
              <input
                type="date"
                className="input"
                value={srvInvForm.date}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, date: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">TO (Customer / Company Name) *</label>
              <ComboInput
                required
                value={srvInvForm.customerName}
                onChange={handleSrvInvCustomerChange}
                placeholder="Select customer or enter company name *"
                ariaLabel="Customer Name"
                options={customers.map((c) => ({
                  value: c.companyName,
                  label: `${c.companyName}${c.city ? ` (${c.city})` : ''}`
                }))}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Location</label>
              <input
                className="input"
                placeholder="e.g. BRIGADE"
                value={srvInvForm.location}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, location: e.target.value })}
              />
            </div>

            <div className="form-group full">
              <label className="form-label">Address (ADD)</label>
              <textarea
                rows={2}
                className="textarea"
                placeholder="e.g. 4th Floor, Unit 406, Brigade International Financial Center, GIFT City, Gandhinagar"
                value={srvInvForm.address}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, address: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Customer GSTIN</label>
              <input
                className="input mono"
                placeholder="e.g. 24AAAFB9852F2ZK"
                value={srvInvForm.gstin}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, gstin: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Kind ATTN</label>
              <input
                className="input"
                placeholder="e.g. Facility Manager / Mr. Patel"
                value={srvInvForm.kindAttn}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, kindAttn: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Contract Period From</label>
              <input
                type="date"
                className="input"
                value={srvInvForm.periodFrom}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, periodFrom: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Contract Period To</label>
              <input
                type="date"
                className="input"
                value={srvInvForm.periodTo}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, periodTo: e.target.value })}
              />
            </div>

            <div className="form-group full">
              <label className="form-label">Subject (SUB.)</label>
              <input
                className="input"
                value={srvInvForm.subject}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, subject: e.target.value })}
              />
            </div>

            {/* M/C Annexure Line Items */}
            <div className="form-group full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Machine / Equipment Annexure ({srvInvForm.items.length}) *
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setSrvInvForm((prev) => ({
                      ...prev,
                      items: [...prev.items, createEmptySrvInvItem()]
                    }))
                  }
                >
                  + Add Item
                </button>
              </div>
              {savedServiceItemOptions.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Tip: Select any previously added machine / service item from M/C Detail to auto-fill Make &amp; Rate, or type manually.
                </div>
              )}
              <div className="srv-inv-line-grid line-grid-header" style={{ marginBottom: 4 }}>
                <span>M/C Detail *</span>
                <span>S.NO / Make</span>
                <span>Qty *</span>
                <span>Rate (₹) *</span>
                <span style={{ textAlign: 'right' }}>Amount</span>
                <span />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {srvInvForm.items.map((it, idx) => {
                  const amt = Number(it.qty || 0) * Number(it.rate || 0);
                  return (
                    <div key={idx} className="srv-inv-line-grid">
                      <ComboInput
                        required
                        wideMenu
                        filterOnType
                        placeholder="e.g. 1.0TR 4 WAY CASSETTE *"
                        value={it.mcDetail}
                        onChange={(val) => updateSrvInvItem(idx, { mcDetail: val })}
                        onSelectOption={(opt) => applySavedServiceItem(idx, opt.data)}
                        options={savedServiceItemOptions}
                        ariaLabel="Toggle Service Item options"
                      />
                      <input
                        className="input"
                        placeholder="e.g. MIDEA / S.No"
                        value={it.serialMake}
                        onChange={(e) => updateSrvInvItem(idx, { serialMake: e.target.value })}
                      />
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        className="input mono"
                        required
                        placeholder="Qty"
                        value={it.qty}
                        onChange={(e) => updateSrvInvItem(idx, { qty: e.target.value })}
                      />
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="input mono"
                        required
                        placeholder="Rate ₹"
                        value={it.rate}
                        onChange={(e) => updateSrvInvItem(idx, { rate: e.target.value })}
                      />
                      <div className="mono" style={{ textAlign: 'right', fontSize: 12.5, fontWeight: 600 }}>
                        {formatINRDecimal(amt)}
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={srvInvForm.items.length === 1}
                        onClick={() =>
                          setSrvInvForm((prev) => ({
                            ...prev,
                            items: prev.items.filter((_, i) => i !== idx)
                          }))
                        }
                        title="Remove row"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <ComboInput
                type="number"
                min="0"
                max="100"
                step="any"
                className="input mono"
                value={srvInvForm.gstRate}
                onChange={(val) => setSrvInvForm({ ...srvInvForm, gstRate: val })}
                ariaLabel="GST Rate"
                options={[
                  { value: 0, label: '0% (Direct Net Amt)' },
                  { value: 18, label: '18% GST' }
                ]}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select
                className="select"
                value={srvInvForm.status}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, status: e.target.value })}
              >
                <option value="Draft">Draft</option>
                <option value="Sent">Sent</option>
                <option value="Accepted">Accepted</option>
                <option value="Paid">Paid</option>
              </select>
            </div>

            <div className="form-group full">
              <label className="form-label">Introductory Paragraph</label>
              <textarea
                rows={2}
                className="textarea"
                value={srvInvForm.introText}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, introText: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">The Contract Covers (One point per line)</label>
              <textarea
                rows={4}
                className="textarea"
                value={srvInvForm.contractCovers}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, contractCovers: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">The Routine Service Covers (One point per line)</label>
              <textarea
                rows={4}
                className="textarea"
                value={srvInvForm.routineCovers}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, routineCovers: e.target.value })}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Parts &amp; Consumables Exclusions</label>
              <input
                className="input"
                value={srvInvForm.exclusions}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, exclusions: e.target.value })}
              />
            </div>
            <div className="form-group full">
              <label className="form-label">Commercial / Advance Acceptance Note</label>
              <textarea
                rows={2}
                className="textarea"
                value={srvInvForm.closingNote}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, closingNote: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Signatory Name</label>
              <input
                className="input"
                value={srvInvForm.signatoryName}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, signatoryName: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Signatory Mobile No (10 Digits)</label>
              <input
                className="input mono"
                maxLength={10}
                value={srvInvForm.signatoryMobile}
                onChange={(e) => setSrvInvForm({ ...srvInvForm, signatoryMobile: sanitizePhoneInput(e.target.value) })}
              />
            </div>

            <div className="form-group full card" style={{ padding: 12, background: 'var(--bg-surface-2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 13 }}>
                <span>Total Amount: <strong className="mono">{formatINRDecimal(liveSrvInvTotals.totalAmount)}</strong></span>
                {liveSrvInvTotals.gstRate > 0 && (
                  <span>GST ({liveSrvInvTotals.gstRate}%): <strong className="mono">{formatINRDecimal(liveSrvInvTotals.gstAmount)}</strong></span>
                )}
                <span>Net Amt: <strong className="mono" style={{ color: 'var(--accent)', fontSize: 15 }}>{formatINRDecimal(liveSrvInvTotals.netAmount)}</strong></span>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {previewSrvInv && (
        <Modal
          large
          printable
          printTitle={previewSrvInv.invoiceNumber}
          title={`Service Invoice & Inspection Contract — ${previewSrvInv.invoiceNumber}`}
          onClose={() => setPreviewSrvInv(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = previewSrvInv;
                  setPreviewSrvInv(null);
                  openEditServiceInvoiceModal(target);
                }}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const cust = customers.find((c) => c.id === previewSrvInv.customerId || c.companyName === previewSrvInv.customerName);
                  const share = buildServiceInvoiceShare({ inv: previewSrvInv, customer: cust });
                  openEmailShare({ to: share.email, subject: share.subject, body: share.text, fileName: share.fileName, onNotify: addToast });
                }}
              >
                <Icon name="mail" size={15} /> Send Email
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  const cust = customers.find((c) => c.id === previewSrvInv.customerId || c.companyName === previewSrvInv.customerName);
                  const share = buildServiceInvoiceShare({ inv: previewSrvInv, customer: cust });
                  setWaDocTarget({
                    documentType: 'Service Invoice',
                    documentNumber: previewSrvInv.invoiceNumber,
                    documentId: previewSrvInv.id,
                    recipientName: cust?.companyName || previewSrvInv.customerName || 'Client',
                    phone: share.phone,
                    fileName: share.fileName,
                    caption: share.subject
                  });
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
            const cust = customers.find((c) => c.id === previewSrvInv.customerId || c.companyName === previewSrvInv.customerName);
            const itemsList = Array.isArray(previewSrvInv.items) ? previewSrvInv.items : [];
            const totals = computeSrvInvTotals(previewSrvInv);
            const contractCoverLines = String(previewSrvInv.contractCovers || '').split('\n').filter((l) => l.trim());
            const routineCoverLines = String(previewSrvInv.routineCovers || '').split('\n').filter((l) => l.trim());
            const clientName = cust?.companyName || previewSrvInv.customerName || 'Valued Client';
            const clientAddress = previewSrvInv.address || cust?.address || '';
            const clientGstin = previewSrvInv.gstin || cust?.gstNumber || '';

            return (
              <div className="print-doc print-area" style={{ fontSize: 12.2, lineHeight: 1.5 }}>
                {/* Company Banner */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: 10, marginBottom: 10 }}>
                  <div>
                    <BrandLogo variant="print" />
                    <div style={{ fontSize: 11.5, marginTop: 4, color: '#1e293b' }}>
                      <strong>Address:-</strong> {COMPANY_INFO.address}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#1e293b', display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 2 }}>
                      <span><strong>OUR GSTIN :</strong> <span className="mono">{COMPANY_INFO.gstin}</span></span>
                      <span><strong>Email:</strong> {COMPANY_INFO.email}</span>
                      <span><strong>CONTACT NO-</strong> <span className="mono">7383172631</span></span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5, letterSpacing: '0.04em', color: '#0f172a' }}>
                      SERVICE INVOICE
                    </div>
                    <div className="mono" style={{ fontSize: 12, fontWeight: 700, color: '#0369a1' }}>
                      {previewSrvInv.invoiceNumber}
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, marginTop: 4 }}>
                      <strong>Date:</strong> {formatSlashDate(previewSrvInv.date)}
                    </div>
                  </div>
                </div>

                {/* TO & Metadata Box */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', border: '1px solid #0f172a', marginBottom: 12 }}>
                  <div style={{ padding: '8px 10px', borderRight: '1px solid #0f172a' }}>
                    <div><strong>TO :</strong> <span style={{ fontWeight: 700, fontSize: 13 }}>{clientName}</span></div>
                    {previewSrvInv.location && (
                      <div><strong>Location:</strong> {previewSrvInv.location}</div>
                    )}
                    {clientAddress && (
                      <div><strong>ADD :-</strong> {clientAddress}</div>
                    )}
                    {clientGstin && (
                      <div><strong>GSTIN -:</strong> <strong className="mono">{clientGstin}</strong></div>
                    )}
                    <div><strong>Kind ATTN :</strong> {previewSrvInv.kindAttn || cust?.contactPerson || '—'}</div>
                  </div>
                  <div style={{ padding: '8px 10px', background: '#f8fafc', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div><strong>Date:</strong> <span className="mono">{formatSlashDate(previewSrvInv.date)}</span></div>
                    <div><strong>Ref No:</strong> <span className="mono">{previewSrvInv.invoiceNumber}</span></div>
                    <div><strong>Period From:</strong> <span className="mono">{formatSlashDate(previewSrvInv.periodFrom)}</span></div>
                    <div><strong>Period To:</strong> <span className="mono">{formatSlashDate(previewSrvInv.periodTo)}</span></div>
                  </div>
                </div>

                {/* Subject */}
                <div style={{ fontWeight: 700, fontSize: 13, borderBottom: '1px solid #cbd5e1', paddingBottom: 6, marginBottom: 10 }}>
                  SUB. : {previewSrvInv.subject || SERVICE_INV_DEFAULTS.subject}
                </div>

                {/* Letter Body */}
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Dear Sir,</div>
                  <div style={{ color: '#1e293b' }}>{previewSrvInv.introText || SERVICE_INV_DEFAULTS.introText}</div>
                </div>

                {contractCoverLines.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontWeight: 700, textDecoration: 'underline', marginBottom: 4 }}>THE CONTRACT COVERS:</div>
                    <div style={{ paddingLeft: 10 }}>
                      {contractCoverLines.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  </div>
                )}

                {routineCoverLines.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontWeight: 700, marginBottom: 3 }}>The routine service covers:-</div>
                    <div style={{ paddingLeft: 10 }}>
                      {routineCoverLines.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  </div>
                )}

                {previewSrvInv.exclusions && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ fontWeight: 700 }}>The parts and consumables to be replaced on AMC:</div>
                    <div style={{ paddingLeft: 10 }}>{previewSrvInv.exclusions}</div>
                  </div>
                )}

                {(previewSrvInv.periodFrom || previewSrvInv.periodTo) && (
                  <div style={{ margin: '10px 0', padding: '7px 10px', background: '#f1f5f9', borderLeft: '3px solid #0f172a', fontWeight: 700 }}>
                    We are offering this contract for your valued Air conditioner for the period:{' '}
                    <span className="mono">
                      FROM : {formatSlashDate(previewSrvInv.periodFrom)} TO {formatSlashDate(previewSrvInv.periodTo)}
                    </span>
                  </div>
                )}

                {previewSrvInv.closingNote && (
                  <div style={{ marginBottom: 12, color: '#1e293b' }}>{previewSrvInv.closingNote}</div>
                )}

                {/* Annexure Table */}
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 44, textAlign: 'center' }}>No</th>
                      <th>M/C Detail</th>
                      <th style={{ width: 130 }}>S.NO</th>
                      <th style={{ width: 70, textAlign: 'right' }}>Qty</th>
                      <th style={{ width: 110, textAlign: 'right' }}>Rate</th>
                      <th style={{ width: 125, textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsList.map((it, idx) => {
                      const amt = Number(it.qty || 0) * Number(it.rate || 0);
                      return (
                        <tr key={idx}>
                          <td className="mono" style={{ textAlign: 'center' }}>{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{it.mcDetail}</td>
                          <td className="mono">{it.serialMake || '—'}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{it.qty}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatINRDecimal(it.rate)}</td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINRDecimal(amt)}</td>
                        </tr>
                      );
                    })}
                    <tr style={{ background: '#f8fafc' }}>
                      <td colSpan={5} style={{ textAlign: 'right', fontWeight: 700 }}>Total Amount</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {formatINRDecimal(totals.totalAmount)}
                      </td>
                    </tr>
                    {totals.gstRate > 0 && (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'right', fontWeight: 600 }}>GST ({totals.gstRate}%)</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                          {formatINRDecimal(totals.gstAmount)}
                        </td>
                      </tr>
                    )}
                    <tr style={{ background: '#f1f5f9' }}>
                      <td colSpan={5} style={{ textAlign: 'right', fontWeight: 800, fontSize: 13 }}>Net Amt:</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 800, fontSize: 14 }}>
                        {formatINRDecimal(totals.netAmount)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Signatory Footer */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 24, fontSize: 12 }}>
                  <div>
                    <div><strong>Name:</strong> {previewSrvInv.signatoryName || 'Akshay Barot'}</div>
                    <div><strong>Mobile No:</strong> <span className="mono">{previewSrvInv.signatoryMobile || '7383172631'}</span></div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700 }}>For, {COMPANY_INFO.displayName}</div>
                    <div style={{ marginTop: 26, borderTop: '1px solid #94a3b8', paddingTop: 4 }}>Authorized Signatory</div>
                  </div>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {pendingDeleteSrvInv && (
        <Modal
          title={`Delete Service Invoice — ${pendingDeleteSrvInv.invoiceNumber}`}
          onClose={() => setPendingDeleteSrvInv(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPendingDeleteSrvInv(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={saving}
                onClick={async () => {
                  if (saving) return;
                  setSaving(true);
                  try {
                    const ok = await deleteServiceInvoice(pendingDeleteSrvInv.id);
                    if (ok) {
                      if (previewSrvInv?.id === pendingDeleteSrvInv.id) setPreviewSrvInv(null);
                      setPendingDeleteSrvInv(null);
                    }
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {saving ? 'Deleting...' : 'Delete Invoice'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>
            Delete service invoice <strong>{pendingDeleteSrvInv.invoiceNumber}</strong>? This action cannot be undone.
          </p>
        </Modal>
      )}

      <SendDocumentWhatsAppModal target={waDocTarget} onClose={() => setWaDocTarget(null)} />
      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
