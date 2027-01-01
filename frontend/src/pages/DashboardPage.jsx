import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { DonutBreakdown, RevenueExpenseChart, Sparkline } from '../components/Charts';
import { Icon } from '../components/Icons';
import { ExcelQuoteModal } from '../components/ExcelQuoteModal';
import { RowDetailModal, shouldIgnoreRowClick } from '../components/RowDetailModal';
import { formatDate, formatINR, getStatusBadgeClass, isJobDelayed } from '../utils/formatters';
import { exportAllErpToExcel } from '../utils/exportAllExcel';

export function DashboardPage({ onOpenQuotation }) {
  const erp = useErp();
  const {
    computed,
    jobs,
    amcContracts,
    customers,
    auditLogs,
    expenses,
    setActivePage,
    canAccess,
    currentUser,
    currentRole,
    addToast
  } = erp;

  const [showExcelModal, setShowExcelModal] = useState(false);
  const [rowDetail, setRowDetail] = useState(null);

  const handleExportAllExcel = () => {
    try {
      const { filename, sheetCount } = exportAllErpToExcel(erp);
      addToast(`Exported ${sheetCount} sheets to ${filename}`, 'success');
    } catch (err) {
      addToast(err?.message || 'Failed to export Excel workbook', 'error');
    }
  };

  const revSeries = computed.monthlySeries.map((m) => m.revenue);
  const expSeries = computed.monthlySeries.map((m) => m.expense);
  const profitSeries = computed.monthlySeries.map((m) => m.revenue - m.expense);

  const grossMarginPct = computed.totalSales > 0 ? Math.round((computed.grossProfit / computed.totalSales) * 100) : 0;
  const netMarginPct = computed.totalSales > 0 ? Math.round((computed.netProfit / computed.totalSales) * 100) : 0;
  const collectionPct =
    computed.totalSalesWithGst > 0
      ? Math.round(((computed.totalSalesWithGst - computed.outstandingPayments) / computed.totalSalesWithGst) * 100)
      : 100;

  const kpis = [
    {
      label: 'Total Billing (Taxable)',
      value: formatINR(computed.totalSales),
      meta: `Incl. GST: ${formatINR(computed.totalSalesWithGst)}`,
      icon: 'billing',
      color: 'var(--accent)',
      bg: 'var(--accent-soft)',
      spark: revSeries,
      target: 'billing'
    },
    {
      label: 'Total Expenses',
      value: formatINR(computed.totalExpenses),
      meta: `${expenses.length} recorded vouchers`,
      icon: 'expenses',
      color: 'var(--amber)',
      bg: 'var(--amber-soft)',
      spark: expSeries,
      target: 'expenses'
    },
    {
      label: 'Gross Profit',
      value: formatINR(computed.grossProfit),
      meta: `${grossMarginPct}% gross margin (after equip. & gas)`,
      icon: 'reports',
      color: 'var(--emerald)',
      bg: 'var(--emerald-soft)',
      spark: profitSeries,
      target: 'expenses'
    },
    {
      label: 'Net Profit',
      value: formatINR(computed.netProfit),
      meta: `${netMarginPct}% net operating margin`,
      icon: 'reports',
      color: computed.netProfit >= 0 ? 'var(--emerald)' : 'var(--rose)',
      bg: computed.netProfit >= 0 ? 'var(--emerald-soft)' : 'var(--rose-soft)',
      spark: profitSeries,
      target: 'expenses'
    },
    {
      label: 'Customer Receivables',
      value: formatINR(computed.outstandingPayments),
      meta: `${computed.invoiceDetails.filter((i) => i.balance > 0).length} open invoices · ${collectionPct}% collected`,
      icon: 'billing',
      color: computed.outstandingPayments > 0 ? 'var(--rose)' : 'var(--emerald)',
      bg: computed.outstandingPayments > 0 ? 'var(--rose-soft)' : 'var(--emerald-soft)',
      target: 'billing'
    },
    {
      label: 'Supplier Payables',
      value: formatINR(computed.supplierPayables),
      meta: `${computed.suppliersWithPayable} vendor${computed.suppliersWithPayable === 1 ? '' : 's'} with pending balance`,
      icon: 'suppliers',
      color: computed.supplierPayables > 0 ? 'var(--amber)' : 'var(--emerald)',
      bg: computed.supplierPayables > 0 ? 'var(--amber-soft)' : 'var(--emerald-soft)',
      target: 'suppliers'
    },
    {
      label: 'HVAC Inventory Value',
      value: formatINR(computed.materialStockValue),
      meta: `${computed.lowStockMaterials.length} low-stock AC/pipe alerts`,
      icon: 'materials',
      color: 'var(--violet)',
      bg: 'var(--violet-soft)',
      target: 'materials'
    },
    {
      label: 'Active AMC Portfolio',
      value: formatINR(computed.amcTotalValue),
      meta: `${computed.activeAmcCount} contracts · ${computed.amcHealthPct}% healthy`,
      icon: 'machines',
      color: 'var(--blue)',
      bg: 'var(--blue-soft)',
      target: 'machines'
    },
    {
      label: 'Delayed Projects',
      value: String(computed.delayedJobs),
      meta: `${computed.runningJobs} active · ${computed.pendingJobs} pending`,
      icon: 'alert',
      color: computed.delayedJobs > 0 ? 'var(--rose)' : 'var(--emerald)',
      bg: computed.delayedJobs > 0 ? 'var(--rose-soft)' : 'var(--emerald-soft)',
      target: 'jobs'
    }
  ];

  const upcomingDeliveries = useMemo(
    () =>
      [...jobs]
        .filter((j) => !['Completed', 'Dispatched', 'Closed', 'Cancelled'].includes(j.status))
        .sort((a, b) => (a.expectedDeliveryDate || '').localeCompare(b.expectedDeliveryDate || ''))
        .slice(0, 6),
    [jobs]
  );

  const delayedIds = useMemo(() => new Set(computed.delayedJobsList.map((j) => j.id)), [computed.delayedJobsList]);
  const onTimePending = jobs.filter(
    (j) =>
      ['Enquiry', 'Site Survey', 'Quotation', 'PO Received', 'Material Pending'].includes(j.status) &&
      !delayedIds.has(j.id)
  ).length;
  const onTimeRunning = jobs.filter(
    (j) => ['Work in Progress', 'Testing & Commissioning'].includes(j.status) && !delayedIds.has(j.id)
  ).length;
  const onTimeCompleted = jobs.filter(
    (j) => ['Completed', 'Dispatched', 'Closed'].includes(j.status) && !delayedIds.has(j.id)
  ).length;

  const jobBreakdown = [
    { label: 'Enquiry / PO Pending', value: onTimePending, color: '#3b82f6' },
    { label: 'Site Work / Testing', value: onTimeRunning, color: '#06b6d4' },
    { label: 'Completed / Handover', value: onTimeCompleted, color: '#10b981' },
    { label: 'Delayed', value: computed.delayedJobs, color: '#f43f5e' }
  ];

  const topExpensesByCategory = useMemo(() => {
    const map = {};
    expenses.forEach((e) => {
      map[e.category] = (map[e.category] || 0) + Number(e.amount || 0);
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [expenses]);

  const healthyAmcCount = amcContracts.filter((c) => c.status === 'Active').length;

  return (
    <div>
      {/* Tier 1: Executive HVAC Operations Banner */}
      <div className="dash-hero">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span className="dash-pulse" />
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent)' }}>
              AB ENTERPRISE · Nava Naroda, Ahmedabad · Live HVAC Operations
            </span>
          </div>
          <h1 className="page-title" style={{ fontSize: 23 }}>
            Welcome back, {currentUser?.name?.split(' ')[0] || 'Admin'}
          </h1>
          <p className="page-subtitle" style={{ margin: 0 }}>
            Signed in as <strong>{currentRole?.name}</strong> · Live KPIs across {jobs.length} HVAC projects &amp; service jobs,{' '}
            {customers.filter((c) => c.status === 'Active').length} clients &amp; {computed.invoiceDetails.length} invoices
          </p>
        </div>

        <div className="dash-metrics-strip">
          <div className="dash-metric-pill">
            <span>Pending</span>
            <strong style={{ color: 'var(--blue)' }}>{computed.pendingJobs}</strong>
          </div>
          <div className="dash-metric-pill">
            <span>On Site</span>
            <strong style={{ color: 'var(--accent)' }}>{computed.runningJobs}</strong>
          </div>
          <div className="dash-metric-pill">
            <span>Handover</span>
            <strong style={{ color: 'var(--emerald)' }}>{computed.completedJobs}</strong>
          </div>
          <div className="dash-metric-pill">
            <span>AMC Health</span>
            <strong style={{ color: 'var(--emerald)' }}>
              {healthyAmcCount}/{amcContracts.length} OK
            </strong>
          </div>
        </div>

        <div className="page-actions">
          {canAccess('jobs') && (
            <button type="button" className="btn btn-primary" onClick={() => setActivePage('jobs')}>
              <Icon name="plus" size={16} /> New Project / Job
            </button>
          )}
          {canAccess('production') && (
            <button type="button" className="btn btn-secondary" onClick={() => setActivePage('production')}>
              <Icon name="production" size={15} /> Log Site Work
            </button>
          )}
          {canAccess('quotations') && (
            <>
              <button
                type="button"
                className="btn btn-outline-accent"
                onClick={() => onOpenQuotation?.('manual')}
                title="Create a new HVAC quotation manually"
              >
                <Icon name="plus" size={15} /> Manual Quotation
              </button>
              <button
                type="button"
                className="btn btn-outline-accent"
                onClick={() => setShowExcelModal(true)}
                title="Upload customer Excel BOQ, fill prices per row, and export/save quote"
              >
                <Icon name="download" size={15} /> Upload Excel Quote
              </button>
            </>
          )}
          {canAccess('billing') && (
            <button type="button" className="btn btn-secondary" onClick={() => setActivePage('billing')}>
              + Proforma / Bill
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline-emerald"
            onClick={handleExportAllExcel}
            title="Export all ERP data (Summary, Customers, Quotes, Jobs, AMC, Invoices, Inventory, Expenses & Logs) as Excel (.xlsx)"
          >
            <Icon name="download" size={15} /> Export All Excel
          </button>
        </div>
      </div>

      {/* Tier 2: Actionable Critical Alerts Strip */}
      {computed.notifications.length > 0 && (
        <div className="alert-strip">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, color: 'var(--rose)' }}>
            <Icon name="alert" size={16} /> Needs Attention ({computed.notifications.length}):
          </span>
          {computed.notifications.slice(0, 5).map((n) => (
            <button
              key={n.id}
              type="button"
              className="alert-chip"
              onClick={() => {
                if (canAccess(n.targetPage)) setActivePage(n.targetPage);
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: n.severity === 'danger' ? 'var(--rose)' : 'var(--amber)'
                }}
              />
              <span>{n.title}</span>
            </button>
          ))}
        </div>
      )}

      {/* Tier 3: Main KPI Bento Grid */}
      <div className="kpi-grid">
        {kpis.map((k) => {
          const allowed = canAccess(k.target);
          return (
            <div
              key={k.label}
              className={`kpi-card ${allowed ? 'clickable' : ''}`}
              style={{ '--kpi-accent': k.color }}
              onClick={() => {
                if (allowed) setActivePage(k.target);
              }}
            >
              <div className="kpi-top">
                <span className="kpi-label">{k.label}</span>
                <span className="kpi-icon" style={{ background: k.bg, color: k.color }}>
                  <Icon name={k.icon} size={17} />
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
                <div className="kpi-value">{k.value}</div>
                {k.spark && <Sparkline values={k.spark} color={k.color} />}
              </div>
              <div className="kpi-meta">{k.meta}</div>
            </div>
          );
        })}
      </div>

      {/* Tier 4: Financial Chart & AMC Contracts */}
      <div className="grid-asymmetric" style={{ marginBottom: 18 }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="card-header">
              <div>
                <h3 className="card-title">Monthly Revenue, Expenses &amp; Net Surplus</h3>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Financial trajectory (*{new Date().toLocaleDateString('en-US', { month: 'short' })} calculated live from current invoices &amp; expenses)
                </div>
              </div>
              <span className={`badge ${computed.netProfit >= 0 ? 'badge-emerald' : 'badge-rose'}`}>
                Net Margin {netMarginPct}%
              </span>
            </div>
            <div className="card-body">
              <RevenueExpenseChart data={computed.monthlySeries} />
            </div>
          </div>

          {topExpensesByCategory.length > 0 && (
            <div
              style={{
                padding: '13px 18px',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-surface-2)',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 12
              }}
            >
              {topExpensesByCategory.map(([cat, amt]) => (
                <div key={cat}>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{cat}</div>
                  <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                    {formatINR(amt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">HVAC Pipeline &amp; AMC Contracts</h3>
            {canAccess('machines') && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActivePage('machines')}>
                AMC Desk <span className="btn-arrow">→</span>
              </button>
            )}
          </div>
          <div className="card-body">
            <DonutBreakdown items={jobBreakdown} centerLabel="Total Jobs" centerValue={String(jobs.length)} />

            <div style={{ marginTop: 18, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  AMC Preventive Maintenance Progress
                </span>
              </div>

              {amcContracts.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '10px 0' }}>
                  No AMC contracts added yet.
                </div>
              ) : (
                <div className="machine-tile-grid">
                  {amcContracts.map((c) => {
                    const pct = Math.min(100, Math.round(((c.visitsCompleted || 0) / (c.visitsPlanned || 1)) * 100));
                    const dotColor =
                      c.status === 'Active'
                        ? 'var(--emerald)'
                        : c.status === 'Breakdown Call'
                        ? 'var(--rose)'
                        : c.status === 'PM Due'
                        ? 'var(--amber)'
                        : 'var(--blue)';
                    return (
                      <div key={c.id} className="machine-tile">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 600, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
                            {c.siteName.split(',')[0]}
                          </span>
                          <span className={`badge badge-sm ${getStatusBadgeClass(c.status)}`} style={{ flexShrink: 0 }}>
                            {c.status}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {c.equipmentType} · Next: {formatDate(c.nextServiceDate)}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="progress-track">
                            <div className="progress-fill" style={{ width: `${pct}%`, background: dotColor }} />
                          </div>
                          <span className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                            {c.visitsCompleted}/{c.visitsPlanned} PM
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tier 5: Upcoming Site Handover Schedule & Activity Timeline */}
      <div className="grid-asymmetric">
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Upcoming Project &amp; Installation Deadlines</h3>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Active HVAC installations, ducting &amp; split AC sites sorted by due date
              </div>
            </div>
            {canAccess('jobs') && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActivePage('jobs')}>
                Open Projects <span className="btn-arrow">→</span>
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Job #</th>
                  <th>Client / Scope</th>
                  <th>Vertical</th>
                  <th>Progress</th>
                  <th>Handover Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {upcomingDeliveries.map((job) => {
                  const cust = customers.find((c) => c.id === job.customerId);
                  const delayed = isJobDelayed(job);
                  const pct = Math.min(100, Math.round(((job.completedQty || 0) / (job.quantity || 1)) * 100));
                  return (
                    <tr
                      key={job.id}
                      className="clickable-row"
                      onClick={(e) => {
                        if (shouldIgnoreRowClick(e)) return;
                        setRowDetail({
                          title: `Project Details — ${job.jobNumber}`,
                          subtitle: `${job.partName}${cust?.companyName ? ` · ${cust.companyName}` : ''}`,
                          badge: job.status,
                          fields: [
                            { label: 'Job Number', value: job.jobNumber, mono: true },
                            { label: 'Customer PO #', value: job.customerPoNumber, mono: true },
                            { label: 'Client / Customer', value: cust?.companyName },
                            { label: 'Site Location', value: job.siteLocation || cust?.state },
                            { label: 'Business Vertical', value: job.businessLine },
                            { label: 'Tonnage / Spec', value: job.rawMaterialSize || job.materialGrade },
                            { label: 'Progress', value: `${job.completedQty || 0}/${job.quantity || 1} units (${pct}%)`, mono: true },
                            { label: 'Target Handover', value: formatDate(job.expectedDeliveryDate), mono: true, color: delayed ? 'var(--rose)' : undefined },
                            { label: 'Priority', value: job.priority },
                            { label: 'Project Value', value: formatINR((job.quantity || 0) * (job.ratePerPiece || 0)), mono: true }
                          ],
                          notes: job.notes,
                          actions: canAccess('jobs')
                            ? [{ label: 'Open in Projects', variant: 'secondary', onClick: () => setActivePage('jobs') }]
                            : []
                        });
                      }}
                    >
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{job.jobNumber}</div>
                        <span className={`badge badge-sm ${getStatusBadgeClass(job.priority)}`} style={{ marginTop: 2 }}>
                          {job.priority}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{job.partName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{cust?.companyName}</div>
                      </td>
                      <td style={{ fontSize: 12 }}>{job.businessLine}</td>
                      <td style={{ minWidth: 125 }}>
                        <div className="mono" style={{ fontSize: 11.5, marginBottom: 4 }}>
                          {job.completedQty}/{job.quantity} units ({pct}%)
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${pct}%`, background: delayed ? 'var(--rose)' : 'var(--accent)' }}
                          />
                        </div>
                      </td>
                      <td className="mono" style={{ color: delayed ? 'var(--rose)' : 'inherit', fontSize: 12.5 }}>
                        {formatDate(job.expectedDeliveryDate)}
                        {delayed && (
                          <div>
                            <span className="badge badge-rose badge-sm" style={{ marginTop: 3 }}>DELAYED</span>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${getStatusBadgeClass(job.status)}`}>{job.status}</span>
                      </td>
                    </tr>
                  );
                })}
                {upcomingDeliveries.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                      No active projects or service jobs yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Live Operations &amp; Billing Timeline</h3>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Traceable site, AMC &amp; billing events</div>
            </div>
            {canAccess('users') && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActivePage('users')}>
                Full Audit <span className="btn-arrow">→</span>
              </button>
            )}
          </div>
          <div className="card-body" style={{ padding: '10px 18px' }}>
            {auditLogs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12.5 }}>
                Activity events will appear here as you add customers, quotations, jobs, or invoices.
              </div>
            ) : (
              <div className="activity-timeline">
                {auditLogs.slice(0, 7).map((log) => (
                  <div key={log.id} className="activity-item">
                    <span className="activity-dot" />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{log.action}</span>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {log.timestamp}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{log.details}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                      {log.user} · <span className="badge badge-neutral badge-sm">{log.module}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showExcelModal && (
        <ExcelQuoteModal
          onClose={() => setShowExcelModal(false)}
          onSaved={() => setActivePage('quotations')}
        />
      )}

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
