import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { ComboInput } from '../components/ComboInput';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { EXPENSE_CATEGORIES, formatDate, formatINR, formatINRDecimal, todayISO } from '../utils/formatters';

const CASH_PAYMENT_TYPES = ['Cash', 'Cheque', 'GPay'];

function formatExpenseAmt(val) {
  const num = Number(val || 0);
  return Math.abs(num % 1) > 0.0001 ? formatINRDecimal(num) : formatINR(num);
}

export function ExpensesPage() {
  const {
    expenses,
    addExpense,
    updateExpense,
    deleteExpense,
    cashExpenses,
    addCashExpense,
    updateCashExpense,
    deleteCashExpense,
    jobs,
    customers,
    users,
    computed
  } = useErp();
  const [tab, setTab] = useState('expenses');
  const [catFilter, setCatFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [editingExpId, setEditingExpId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingExp, setDeletingExp] = useState(false);
  const [rowDetail, setRowDetail] = useState(null);
  const [saving, setSaving] = useState(false);

  const [cashSearch, setCashSearch] = useState('');
  const [cashFlowFilter, setCashFlowFilter] = useState('All');
  const [cashModeFilter, setCashModeFilter] = useState('All');
  const [showCashModal, setShowCashModal] = useState(false);
  const [editingCashId, setEditingCashId] = useState(null);
  const [savingCash, setSavingCash] = useState(false);
  const [deleteCashTarget, setDeleteCashTarget] = useState(null);
  const [deletingCash, setDeletingCash] = useState(false);

  const [cashForm, setCashForm] = useState({
    date: todayISO(),
    entryType: 'Incoming',
    sourceName: '',
    personName: '',
    reason: '',
    paymentType: 'Cash',
    amount: ''
  });

  const openCreateCashModal = (entryType = 'Incoming') => {
    setEditingCashId(null);
    setCashForm({
      date: todayISO(),
      entryType,
      sourceName: '',
      personName: '',
      reason: '',
      paymentType: 'Cash',
      amount: ''
    });
    setShowCashModal(true);
  };

  const openEditCashModal = (entry) => {
    setEditingCashId(entry.id);
    setCashForm({
      date: entry.date || todayISO(),
      entryType: entry.entryType || 'Incoming',
      sourceName: entry.sourceName || '',
      personName: entry.personName || '',
      reason: entry.reason || '',
      paymentType: entry.paymentType || 'Cash',
      amount: entry.amount ?? ''
    });
    setShowCashModal(true);
  };

  const [form, setForm] = useState({
    date: todayISO(),
    category: EXPENSE_CATEGORIES[0],
    description: '',
    amount: 0,
    vendor: '',
    jobId: ''
  });

  const openCreateModal = () => {
    setEditingExpId(null);
    setForm({
      date: todayISO(),
      category: EXPENSE_CATEGORIES[0],
      description: '',
      amount: '',
      vendor: '',
      jobId: ''
    });
    setShowModal(true);
  };

  const openEditModal = (exp) => {
    setEditingExpId(exp.id);
    setForm({
      date: exp.date || todayISO(),
      category: exp.category || EXPENSE_CATEGORIES[0],
      description: exp.description || '',
      amount: exp.amount ?? '',
      vendor: exp.vendor || '',
      jobId: exp.jobId || ''
    });
    setShowModal(true);
  };

  const categoryOptions = useMemo(
    () => [...new Set([...EXPENSE_CATEGORIES, ...expenses.map((e) => e.category).filter(Boolean)])],
    [expenses]
  );

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => catFilter === 'All' || e.category === catFilter);
  }, [expenses, catFilter]);

  const cashSourceOptions = useMemo(() => {
    const set = new Set();
    customers.forEach((c) => {
      if (c.companyName) set.add(c.companyName);
    });
    jobs.forEach((j) => {
      if (j.siteLocation && j.partName) set.add(`${j.partName} — ${j.siteLocation}`);
      else if (j.partName) set.add(j.partName);
    });
    cashExpenses.forEach((c) => {
      if (c.sourceName) set.add(c.sourceName);
    });
    return [...set];
  }, [customers, jobs, cashExpenses]);

  const cashPersonOptions = useMemo(() => {
    const set = new Set();
    users.forEach((u) => {
      if (u.name) set.add(u.name);
    });
    cashExpenses.forEach((c) => {
      if (c.personName) set.add(c.personName);
    });
    expenses.forEach((e) => {
      if (e.vendor) set.add(e.vendor);
    });
    return [...set];
  }, [users, cashExpenses, expenses]);

  const cashSummary = useMemo(() => {
    let incoming = 0;
    let outgoing = 0;
    let incomingCount = 0;
    let outgoingCount = 0;
    let pureCashNet = 0;
    cashExpenses.forEach((c) => {
      const amt = Number(c.amount || 0);
      if (c.entryType === 'Outgoing') {
        outgoing += amt;
        outgoingCount += 1;
        if (c.paymentType === 'Cash') pureCashNet -= amt;
      } else {
        incoming += amt;
        incomingCount += 1;
        if (c.paymentType === 'Cash') pureCashNet += amt;
      }
    });
    return {
      incoming,
      outgoing,
      netBalance: incoming - outgoing,
      incomingCount,
      outgoingCount,
      pureCashNet
    };
  }, [cashExpenses]);

  const filteredCashExpenses = useMemo(() => {
    const q = cashSearch.trim().toLowerCase();
    return cashExpenses.filter((c) => {
      if (cashFlowFilter !== 'All' && c.entryType !== cashFlowFilter) return false;
      if (cashModeFilter !== 'All' && c.paymentType !== cashModeFilter) return false;
      if (!q) return true;
      return (
        String(c.id || '').toLowerCase().includes(q) ||
        String(c.sourceName || '').toLowerCase().includes(q) ||
        String(c.personName || '').toLowerCase().includes(q) ||
        String(c.reason || '').toLowerCase().includes(q) ||
        String(c.paymentType || '').toLowerCase().includes(q)
      );
    });
  }, [cashExpenses, cashSearch, cashFlowFilter, cashModeFilter]);

  const customerProfitability = useMemo(() => {
    return customers.map((c) => {
      const custJobs = jobs.filter((j) => j.customerId === c.id);
      const rev = custJobs.reduce((s, j) => s + (computed.jobCostMap[j.id]?.invoicedRevenue || computed.jobCostMap[j.id]?.jobValue || 0), 0);
      const cost = custJobs.reduce((s, j) => s + (computed.jobCostMap[j.id]?.actualCost || 0), 0);
      return {
        ...c,
        jobsCount: custJobs.length,
        revenue: rev,
        cost,
        profit: rev - cost
      };
    });
  }, [customers, jobs, computed.jobCostMap]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Expenses &amp; Project P&amp;L</h1>
          <p className="page-subtitle">
            Track AB ENTERPRISE overheads, site labour, equipment costs &amp; compare Estimated vs Actual Profit
          </p>
        </div>
        <div className="page-actions">
          {tab === 'cash' ? (
            <button type="button" className="btn btn-primary" onClick={() => openCreateCashModal('Incoming')}>
              <Icon name="plus" size={16} /> Add Cash Entry
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <Icon name="plus" size={16} /> Record Expense
            </button>
          )}
        </div>
      </div>

      {tab === 'cash' ? (
        <div className="kpi-grid-4">
          <div className="kpi-card" style={{ '--kpi-accent': 'var(--emerald)' }}>
            <span className="kpi-label">Total Cash Incoming ({cashSummary.incomingCount})</span>
            <span className="kpi-value" style={{ color: 'var(--emerald)' }}>{formatExpenseAmt(cashSummary.incoming)}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Total Cash Outgoing ({cashSummary.outgoingCount})</span>
            <span className="kpi-value" style={{ color: 'var(--amber)' }}>{formatExpenseAmt(cashSummary.outgoing)}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Net Cash Balance</span>
            <span className="kpi-value" style={{ color: cashSummary.netBalance >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
              {formatExpenseAmt(cashSummary.netBalance)}
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Cash-in-Hand Only (Excl. Cheque/GPay)</span>
            <span className="kpi-value" style={{ color: cashSummary.pureCashNet >= 0 ? 'var(--accent)' : 'var(--rose)' }}>
              {formatExpenseAmt(cashSummary.pureCashNet)}
            </span>
          </div>
        </div>
      ) : (
        <div className="kpi-grid-4">
          <div className="kpi-card">
            <span className="kpi-label">Total Sales (Taxable)</span>
            <span className="kpi-value">{formatINR(computed.totalSales)}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Total Operating Expenses</span>
            <span className="kpi-value" style={{ color: 'var(--amber)' }}>{formatINR(computed.totalExpenses)}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Gross Profit</span>
            <span className="kpi-value" style={{ color: 'var(--emerald)' }}>{formatINR(computed.grossProfit)}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Net Profit</span>
            <span className="kpi-value" style={{ color: computed.netProfit >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
              {formatINR(computed.netProfit)}
            </span>
          </div>
        </div>
      )}

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'expenses' ? 'active' : ''}`} onClick={() => setTab('expenses')}>
          Expense Ledger ({expenses.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'cash' ? 'active' : ''}`} onClick={() => setTab('cash')}>
          Cash Expense Management ({cashExpenses.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'jobpl' ? 'active' : ''}`} onClick={() => setTab('jobpl')}>
          Job-wise Est. vs Actual Profit
        </button>
        <button type="button" className={`tab-btn ${tab === 'custpl' ? 'active' : ''}`} onClick={() => setTab('custpl')}>
          Customer Profitability
        </button>
      </div>

      {tab === 'expenses' && (
        <div className="card">
          <div className="toolbar">
            <select className="select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="All">Category: All</option>
              {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Exp #</th>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Vendor</th>
                  <th>Linked Job</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map((e) => (
                  <tr
                    key={e.id}
                    className="clickable-row"
                    onClick={(ev) => {
                      if (shouldIgnoreRowClick(ev)) return;
                      const linkedJob = jobs.find((j) => j.id === e.jobId);
                      setRowDetail({
                        title: `Expense Voucher — ${e.id}`,
                        subtitle: `${formatDate(e.date)} · ${e.category}`,
                        badge: e.category,
                        badgeClass: 'badge-amber',
                        fields: [
                          { label: 'Voucher #', value: e.id, mono: true },
                          { label: 'Date', value: formatDate(e.date), mono: true },
                          { label: 'Category', value: e.category },
                          { label: 'Vendor / Payee', value: e.vendor },
                          { label: 'Linked Job', value: linkedJob ? `${linkedJob.jobNumber} — ${linkedJob.partName}` : e.jobId || 'General Overhead' },
                          { label: 'Amount', value: formatExpenseAmt(e.amount), mono: true, color: 'var(--amber)' },
                          { label: 'Description', value: e.description, full: true }
                        ],
                        actions: [
                          { label: 'Edit Expense', variant: 'secondary', onClick: () => openEditModal(e) },
                          { label: 'Delete Expense', variant: 'danger', onClick: () => setDeleteTarget(e) }
                        ]
                      });
                    }}
                  >
                    <td className="mono">{e.id}</td>
                    <td className="mono">{formatDate(e.date)}</td>
                    <td><span className="badge badge-amber">{e.category}</span></td>
                    <td>{e.description}</td>
                    <td>{e.vendor}</td>
                    <td className="mono">{e.jobId || 'Overhead'}</td>
                    <td className="text-right mono" style={{ fontWeight: 600 }}>{formatExpenseAmt(e.amount)}</td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditModal(e)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(e)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredExpenses.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No expense entries matching current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'jobpl' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Job # & Part</th>
                <th className="text-right">Job Value</th>
                <th className="text-right">Est. Cost</th>
                <th className="text-right">Estimated Profit</th>
                <th className="text-right">Actual Direct Cost</th>
                <th className="text-right">Actual Profit</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const c = computed.jobCostMap[j.id] || {};
                return (
                  <tr
                    key={j.id}
                    className="clickable-row"
                    onClick={() =>
                      setRowDetail({
                        title: `Job Profitability Breakdown — ${j.jobNumber}`,
                        subtitle: j.partName,
                        badge: c.actualProfit >= 0 ? 'Profitable' : 'Loss',
                        badgeClass: c.actualProfit >= 0 ? 'badge-emerald' : 'badge-rose',
                        fields: [
                          { label: 'Job #', value: j.jobNumber, mono: true },
                          { label: 'Project Scope', value: j.partName },
                          { label: 'Job Value', value: formatINR(c.jobValue), mono: true },
                          { label: 'Estimated Cost', value: formatINR(c.estimatedCost), mono: true },
                          { label: 'Estimated Profit', value: formatINR(c.estimatedProfit), mono: true, color: 'var(--blue)' },
                          { label: 'Material Cost', value: formatINR(c.matCost), mono: true },
                          { label: 'Tool & Gas Cost', value: formatINR(c.toolCost), mono: true },
                          { label: 'Direct Expenses', value: formatINR(c.directExp), mono: true },
                          { label: 'Actual Direct Cost', value: formatINR(c.actualCost), mono: true },
                          { label: 'Actual Profit', value: formatINR(c.actualProfit), mono: true, color: c.actualProfit >= 0 ? 'var(--emerald)' : 'var(--rose)' }
                        ]
                      })
                    }
                  >
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{j.jobNumber}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{j.partName}</div>
                    </td>
                    <td className="text-right mono">{formatINR(c.jobValue)}</td>
                    <td className="text-right mono">{formatINR(c.estimatedCost)}</td>
                    <td className="text-right mono" style={{ color: 'var(--blue)', fontWeight: 600 }}>
                      {formatINR(c.estimatedProfit)}
                    </td>
                    <td className="text-right mono" title={`Mat: ${formatINR(c.matCost)} | Tool: ${formatINR(c.toolCost)} | Exp: ${formatINR(c.directExp)}`}>
                      {formatINR(c.actualCost)}
                    </td>
                    <td className="text-right mono" style={{ color: c.actualProfit >= 0 ? 'var(--emerald)' : 'var(--rose)', fontWeight: 700 }}>
                      {formatINR(c.actualProfit)}
                    </td>
                  </tr>
                );
              })}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No project jobs available for P&amp;L analysis.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'custpl' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Customer</th>
                <th className="text-right">Total Jobs</th>
                <th className="text-right">Revenue</th>
                <th className="text-right">Direct Cost</th>
                <th className="text-right">Contribution Profit</th>
              </tr>
            </thead>
            <tbody>
              {customerProfitability.map((c) => (
                <tr
                  key={c.id}
                  className="clickable-row"
                  onClick={() =>
                    setRowDetail({
                      title: `Customer Profitability — ${c.companyName}`,
                      badge: c.profit >= 0 ? 'Positive Margin' : 'Negative Margin',
                      badgeClass: c.profit >= 0 ? 'badge-emerald' : 'badge-rose',
                      fields: [
                        { label: 'Customer', value: c.companyName },
                        { label: 'Customer Code', value: c.customerCode, mono: true },
                        { label: 'Total Jobs', value: String(c.jobsCount), mono: true },
                        { label: 'Total Revenue', value: formatINR(c.revenue), mono: true },
                        { label: 'Direct Cost', value: formatINR(c.cost), mono: true },
                        { label: 'Contribution Profit', value: formatINR(c.profit), mono: true, color: 'var(--emerald)' }
                      ]
                    })
                  }
                >
                  <td style={{ fontWeight: 600 }}>{c.companyName}</td>
                  <td className="text-right mono">{c.jobsCount}</td>
                  <td className="text-right mono">{formatINR(c.revenue)}</td>
                  <td className="text-right mono">{formatINR(c.cost)}</td>
                  <td className="text-right mono" style={{ color: 'var(--emerald)', fontWeight: 700 }}>{formatINR(c.profit)}</td>
                </tr>
              ))}
              {customerProfitability.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No customer profitability records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'cash' && (
        <div className="card">
          <div className="toolbar">
            <input
              className="input"
              style={{ minWidth: 230, flex: 1 }}
              placeholder="Search entry #, site/project/company, person or reason..."
              value={cashSearch}
              onChange={(e) => setCashSearch(e.target.value)}
            />
            <select className="select" value={cashFlowFilter} onChange={(e) => setCashFlowFilter(e.target.value)}>
              <option value="All">Flow: All</option>
              <option value="Incoming">Incoming</option>
              <option value="Outgoing">Outgoing</option>
            </select>
            <select className="select" value={cashModeFilter} onChange={(e) => setCashModeFilter(e.target.value)}>
              <option value="All">Type: All</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="GPay">GPay</option>
            </select>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Entry #</th>
                  <th>Date</th>
                  <th>Flow</th>
                  <th>Site / Project / Company or Reason</th>
                  <th>Person Name</th>
                  <th>Payment Type</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredCashExpenses.map((c) => {
                  const isIncoming = c.entryType !== 'Outgoing';
                  const modeBadge =
                    c.paymentType === 'GPay' ? 'badge-emerald' : c.paymentType === 'Cheque' ? 'badge-blue' : 'badge-cyan';
                  return (
                    <tr
                      key={c.id}
                      className="clickable-row"
                      onClick={(ev) => {
                        if (shouldIgnoreRowClick(ev)) return;
                        setRowDetail({
                          title: `Cash Entry — ${c.id}`,
                          subtitle: `${formatDate(c.date)} · ${c.entryType} · ${c.paymentType}`,
                          badge: c.entryType,
                          badgeClass: isIncoming ? 'badge-emerald' : 'badge-amber',
                          fields: [
                            { label: 'Entry #', value: c.id, mono: true },
                            { label: 'Date', value: formatDate(c.date), mono: true },
                            { label: 'Transaction Flow', value: c.entryType },
                            { label: 'Payment Type', value: c.paymentType },
                            ...(isIncoming
                              ? [
                                  { label: 'Received From (Site / Project / Company)', value: c.sourceName, full: true },
                                  { label: 'Person Who Took Amount', value: c.personName }
                                ]
                              : [
                                  { label: 'Person Name', value: c.personName },
                                  { label: 'Reason', value: c.reason, full: true }
                                ]),
                            {
                              label: 'Total Amount',
                              value: formatExpenseAmt(c.amount),
                              mono: true,
                              color: isIncoming ? 'var(--emerald)' : 'var(--amber)'
                            }
                          ],
                          actions: [
                            { label: 'Edit Cash Entry', variant: 'secondary', onClick: () => openEditCashModal(c) },
                            { label: 'Delete Cash Entry', variant: 'danger', onClick: () => setDeleteCashTarget(c) }
                          ]
                        });
                      }}
                    >
                      <td className="mono">{c.id}</td>
                      <td className="mono">{formatDate(c.date)}</td>
                      <td>
                        <span className={`badge ${isIncoming ? 'badge-emerald' : 'badge-amber'}`}>
                          {c.entryType}
                        </span>
                      </td>
                      <td>
                        {isIncoming ? (
                          <div>
                            <div style={{ fontWeight: 600 }}>{c.sourceName}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Received From Site / Project / Company</div>
                          </div>
                        ) : (
                          <div>
                            <div style={{ fontWeight: 600 }}>{c.reason}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Outgoing Expense Reason</div>
                          </div>
                        )}
                      </td>
                      <td style={{ fontWeight: 500 }}>{c.personName}</td>
                      <td>
                        <span className={`badge ${modeBadge}`}>{c.paymentType}</span>
                      </td>
                      <td
                        className="text-right mono"
                        style={{ fontWeight: 600, color: isIncoming ? 'var(--emerald)' : 'var(--rose)' }}
                      >
                        {isIncoming ? '+' : '-'}{formatExpenseAmt(c.amount)}
                      </td>
                      <td className="text-right">
                        <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEditCashModal(c)}>
                            Edit
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteCashTarget(c)}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredCashExpenses.length === 0 && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      No cash expense entries recorded yet. Click "+ Add Cash Entry" to log incoming or outgoing cash.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCashModal && (
        <Modal
          title={editingCashId ? `Edit Cash Entry — ${editingCashId}` : 'Add Cash Expense Entry'}
          onClose={() => {
            setShowCashModal(false);
            setEditingCashId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowCashModal(false);
                  setEditingCashId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="cash-exp-form" className="btn btn-primary" disabled={savingCash}>
                {savingCash ? 'Saving...' : editingCashId ? 'Save Changes' : 'Save Cash Entry'}
              </button>
            </>
          }
        >
          <form
            id="cash-exp-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (savingCash) return;
              setSavingCash(true);
              try {
                const payload = {
                  date: cashForm.date || todayISO(),
                  entryType: cashForm.entryType,
                  sourceName: cashForm.entryType === 'Incoming' ? String(cashForm.sourceName || '').trim() : '',
                  personName: String(cashForm.personName || '').trim(),
                  reason: cashForm.entryType === 'Outgoing' ? String(cashForm.reason || '').trim() : '',
                  paymentType: cashForm.paymentType || 'Cash',
                  amount: cashForm.amount
                };
                const saved = editingCashId
                  ? await updateCashExpense(editingCashId, payload)
                  : await addCashExpense(payload);
                if (saved) {
                  setShowCashModal(false);
                  setEditingCashId(null);
                  setCashForm({
                    date: todayISO(),
                    entryType: 'Incoming',
                    sourceName: '',
                    personName: '',
                    reason: '',
                    paymentType: 'Cash',
                    amount: ''
                  });
                }
              } finally {
                setSavingCash(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group full">
              <label className="form-label">Transaction Flow *</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={`btn ${cashForm.entryType === 'Incoming' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1 }}
                  onClick={() => setCashForm({ ...cashForm, entryType: 'Incoming' })}
                >
                  Incoming (Received)
                </button>
                <button
                  type="button"
                  className={`btn ${cashForm.entryType === 'Outgoing' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1 }}
                  onClick={() => setCashForm({ ...cashForm, entryType: 'Outgoing' })}
                >
                  Outgoing (Expense)
                </button>
              </div>
            </div>

            {cashForm.entryType === 'Incoming' ? (
              <>
                <div className="form-group full">
                  <label className="form-label">Site / Project / Company Name (Received From) *</label>
                  <ComboInput
                    required
                    filterOnType
                    value={cashForm.sourceName}
                    onChange={(val) => setCashForm({ ...cashForm, sourceName: val })}
                    options={cashSourceOptions}
                    placeholder="Select site/project/company or type manually..."
                    ariaLabel="Toggle Site or Company options"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Total Amount (₹) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    className="input mono"
                    required
                    placeholder="e.g. 5000"
                    value={cashForm.amount}
                    onChange={(e) => setCashForm({ ...cashForm, amount: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Type *</label>
                  <select
                    className="select"
                    value={cashForm.paymentType}
                    onChange={(e) => setCashForm({ ...cashForm, paymentType: e.target.value })}
                  >
                    {CASH_PAYMENT_TYPES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Person Who Took Amount *</label>
                  <ComboInput
                    required
                    filterOnType
                    value={cashForm.personName}
                    onChange={(val) => setCashForm({ ...cashForm, personName: val })}
                    options={cashPersonOptions}
                    placeholder="Name of person taking the amount..."
                    ariaLabel="Toggle Person Name options"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input
                    type="date"
                    className="input"
                    value={cashForm.date}
                    onChange={(e) => setCashForm({ ...cashForm, date: e.target.value })}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="form-group">
                  <label className="form-label">Person Name *</label>
                  <ComboInput
                    required
                    filterOnType
                    value={cashForm.personName}
                    onChange={(val) => setCashForm({ ...cashForm, personName: val })}
                    options={cashPersonOptions}
                    placeholder="Name of person..."
                    ariaLabel="Toggle Person Name options"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Amount (₹) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    className="input mono"
                    required
                    placeholder="e.g. 500"
                    value={cashForm.amount}
                    onChange={(e) => setCashForm({ ...cashForm, amount: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Payment Type *</label>
                  <select
                    className="select"
                    value={cashForm.paymentType}
                    onChange={(e) => setCashForm({ ...cashForm, paymentType: e.target.value })}
                  >
                    {CASH_PAYMENT_TYPES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input
                    type="date"
                    className="input"
                    value={cashForm.date}
                    onChange={(e) => setCashForm({ ...cashForm, date: e.target.value })}
                  />
                </div>
                <div className="form-group full">
                  <label className="form-label">Reason *</label>
                  <input
                    className="input"
                    required
                    placeholder="Reason for outgoing cash / expense..."
                    value={cashForm.reason}
                    onChange={(e) => setCashForm({ ...cashForm, reason: e.target.value })}
                  />
                </div>
              </>
            )}
          </form>
        </Modal>
      )}

      {deleteCashTarget && (
        <Modal
          title={`Delete Cash Entry — ${deleteCashTarget.id}`}
          onClose={() => setDeleteCashTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteCashTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingCash}
                onClick={async () => {
                  if (deletingCash) return;
                  setDeletingCash(true);
                  try {
                    const ok = await deleteCashExpense(deleteCashTarget.id);
                    if (ok) {
                      setDeleteCashTarget(null);
                    }
                  } finally {
                    setDeletingCash(false);
                  }
                }}
              >
                {deletingCash ? 'Deleting...' : 'Delete Entry'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Are you sure you want to permanently delete cash entry{' '}
            <strong className="mono">{deleteCashTarget.id}</strong> ({deleteCashTarget.entryType} · {deleteCashTarget.paymentType} · {formatExpenseAmt(deleteCashTarget.amount)})?
          </p>
        </Modal>
      )}

      {showModal && (
        <Modal
          title={editingExpId ? `Edit Expense — ${editingExpId}` : 'Record AB ENTERPRISE Expense'}
          onClose={() => {
            setShowModal(false);
            setEditingExpId(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowModal(false);
                  setEditingExpId(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" form="exp-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingExpId ? 'Save Changes' : 'Save Expense'}
              </button>
            </>
          }
        >
          <form
            id="exp-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (saving) return;
              setSaving(true);
              try {
                const payload = {
                  ...form,
                  category: String(form.category || '').trim() || EXPENSE_CATEGORIES[0]
                };
                const saved = editingExpId
                  ? await updateExpense(editingExpId, payload)
                  : await addExpense(payload);
                if (saved) {
                  setShowModal(false);
                  setEditingExpId(null);
                  setForm({ date: todayISO(), category: EXPENSE_CATEGORIES[0], description: '', amount: '', vendor: '', jobId: '' });
                }
              } finally {
                setSaving(false);
              }
            }}
            className="form-grid"
          >
            <div className="form-group">
              <label className="form-label">Category *</label>
              <ComboInput
                required
                value={form.category}
                onChange={(val) => setForm({ ...form, category: val })}
                options={categoryOptions}
                placeholder="Select or enter category..."
                ariaLabel="Toggle Category options"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Amount (₹) *</label>
              <input type="number" min="0.01" step="any" className="input" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Description *</label>
              <input className="input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Vendor / Payee</label>
              <input className="input" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Expense Date</label>
              <input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div className="form-group full">
              <label className="form-label">Link to Job (Optional)</label>
              <select className="select" value={form.jobId} onChange={(e) => setForm({ ...form, jobId: e.target.value })}>
                <option value="">General Office / Warehouse Overhead</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName}</option>)}
              </select>
            </div>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title={`Delete Expense — ${deleteTarget.id}`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingExp}
                onClick={async () => {
                  if (deletingExp) return;
                  setDeletingExp(true);
                  try {
                    const ok = await deleteExpense(deleteTarget.id);
                    if (ok) {
                      setDeleteTarget(null);
                    }
                  } finally {
                    setDeletingExp(false);
                  }
                }}
              >
                {deletingExp ? 'Deleting...' : 'Delete Expense'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Are you sure you want to permanently delete expense{' '}
            <strong className="mono">{deleteTarget.id}</strong> ({deleteTarget.category} — {formatExpenseAmt(deleteTarget.amount)})?
            This will recalculate Total Operating Expenses and Net Profit.
          </p>
        </Modal>
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
