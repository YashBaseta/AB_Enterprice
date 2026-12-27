import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { ComboInput } from '../components/ComboInput';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { EXPENSE_CATEGORIES, formatDate, formatINR } from '../utils/formatters';

export function ExpensesPage() {
  const { expenses, addExpense, jobs, customers, computed } = useErp();
  const [tab, setTab] = useState('expenses');
  const [catFilter, setCatFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [rowDetail, setRowDetail] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    category: EXPENSE_CATEGORIES[0],
    description: '',
    amount: 0,
    vendor: '',
    jobId: ''
  });

  const categoryOptions = useMemo(
    () => [...new Set([...EXPENSE_CATEGORIES, ...expenses.map((e) => e.category).filter(Boolean)])],
    [expenses]
  );

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => catFilter === 'All' || e.category === catFilter);
  }, [expenses, catFilter]);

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
          <button type="button" className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Icon name="plus" size={16} /> Record Expense
          </button>
        </div>
      </div>

      <div className="kpi-grid">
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

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'expenses' ? 'active' : ''}`} onClick={() => setTab('expenses')}>
          Expense Ledger ({expenses.length})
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
                          { label: 'Amount', value: formatINR(e.amount), mono: true, color: 'var(--amber)' },
                          { label: 'Description', value: e.description, full: true }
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
                    <td className="text-right mono" style={{ fontWeight: 600 }}>{formatINR(e.amount)}</td>
                  </tr>
                ))}
                {filteredExpenses.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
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

      {showModal && (
        <Modal
          title="Record AB ENTERPRISE Expense"
          onClose={() => setShowModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" form="exp-form" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Expense'}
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
                const saved = await addExpense({
                  ...form,
                  category: String(form.category || '').trim() || EXPENSE_CATEGORIES[0]
                });
                if (saved) {
                  setShowModal(false);
                  setForm({ ...form, description: '', amount: 0, vendor: '', jobId: '' });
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
              <input type="number" min="1" className="input" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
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
              <label className="form-label">Link to Job (Optional)</label>
              <select className="select" value={form.jobId} onChange={(e) => setForm({ ...form, jobId: e.target.value })}>
                <option value="">General Office / Warehouse Overhead</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.partName}</option>)}
              </select>
            </div>
          </form>
        </Modal>
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
