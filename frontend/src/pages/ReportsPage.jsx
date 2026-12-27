import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from '../components/Icons';
import { RowDetailModal } from '../components/RowDetailModal';
import { downloadCSV, formatDate, formatINR, isJobDelayed, todayISO } from '../utils/formatters';
import { printWithDocumentTitle } from '../utils/shareDocument';

const REPORT_TYPES = [
  { id: 'customer_jobs', label: 'Client-wise HVAC Projects' },
  { id: 'monthly_sales', label: 'Monthly Billing & Expenses' },
  { id: 'pending_jobs', label: 'Pending Installations' },
  { id: 'completed_jobs', label: 'Completed Handovers' },
  { id: 'delayed_jobs', label: 'Delayed Projects' },
  { id: 'amc_status', label: 'AMC & Service Contracts' },
  { id: 'material_stock', label: 'HVAC Equipment & Pipe Stock' },
  { id: 'material_consumption', label: 'Site Material Consumption' },
  { id: 'tooling_consumption', label: 'Refrigerant & Tools Cost' },
  { id: 'customer_outstanding', label: 'Customer Receivables' },
  { id: 'supplier_outstanding', label: 'Supplier Payables' },
  { id: 'expenses', label: 'Expense Ledger' },
  { id: 'profit_loss', label: 'Project Profit & Loss' },
  { id: 'site_perf', label: 'Technician Site Output' },
  { id: 'rework_analysis', label: 'Snag & Rework Analysis' }
];

export function ReportsPage() {
  const {
    customers,
    jobs,
    amcContracts,
    materials,
    stockTransactions,
    tooling,
    toolingLogs,
    suppliers,
    expenses,
    productionEntries,
    computed
  } = useErp();

  const [selectedReport, setSelectedReport] = useState('customer_jobs');
  const [rowDetail, setRowDetail] = useState(null);

  const reportData = useMemo(() => {
    switch (selectedReport) {
      case 'customer_jobs':
        return {
          title: 'Client-wise HVAC Projects & Service Jobs',
          headers: ['Client', 'Job #', 'HVAC Scope', 'Vertical', 'Units', 'Project Value (₹)', 'Target Date', 'Status'],
          rows: jobs.map((j) => {
            const c = customers.find((x) => x.id === j.customerId);
            return [c?.companyName || j.customerId, j.jobNumber, j.partName, j.businessLine, j.quantity, j.quantity * j.ratePerPiece, j.expectedDeliveryDate, j.status];
          })
        };
      case 'monthly_sales':
        return {
          title: 'Monthly Billing & Expenses Summary',
          headers: ['Month', 'Sales Revenue (₹)', 'Expenses (₹)', 'Net Surplus (₹)'],
          rows: computed.monthlySeries.map((m) => [m.month, m.revenue, m.expense, m.revenue - m.expense])
        };
      case 'pending_jobs':
        return {
          title: 'Pending HVAC Installations & Orders',
          headers: ['Job #', 'Client', 'HVAC Scope', 'Units', 'Due Date', 'Status'],
          rows: jobs
            .filter((j) => ['Enquiry', 'Site Survey', 'Quotation', 'PO Received', 'Material Pending'].includes(j.status))
            .map((j) => [j.jobNumber, customers.find((c) => c.id === j.customerId)?.companyName || '', j.partName, j.quantity, j.expectedDeliveryDate, j.status])
        };
      case 'completed_jobs':
        return {
          title: 'Completed & Handed-Over HVAC Projects',
          headers: ['Job #', 'Client', 'HVAC Scope', 'Units', 'Completion Date', 'Status'],
          rows: jobs
            .filter((j) => ['Completed', 'Dispatched', 'Closed'].includes(j.status))
            .map((j) => [j.jobNumber, customers.find((c) => c.id === j.customerId)?.companyName || '', j.partName, j.quantity, j.actualCompletionDate || '—', j.status])
        };
      case 'delayed_jobs':
        return {
          title: 'Delayed HVAC Projects Report',
          headers: ['Job #', 'Client', 'HVAC Scope', 'Expected Handover', 'Done / Total', 'Status'],
          rows: jobs
            .filter((j) => isJobDelayed(j))
            .map((j) => [j.jobNumber, customers.find((c) => c.id === j.customerId)?.companyName || '', j.partName, j.expectedDeliveryDate, `${j.completedQty}/${j.quantity}`, j.status])
        };
      case 'amc_status':
        return {
          title: 'AMC & Preventive Maintenance Contracts',
          headers: ['Contract #', 'Site Name', 'Equipment', 'Type', 'Annual Value (₹)', 'PM Progress', 'Next PM Due', 'Status'],
          rows: amcContracts.map((c) => [
            c.contractNumber,
            c.siteName,
            c.equipmentType,
            c.contractType,
            c.annualValue,
            `${c.visitsCompleted}/${c.visitsPlanned}`,
            c.nextServiceDate,
            c.status
          ])
        };
      case 'material_stock':
        return {
          title: 'HVAC Equipment & Piping Stock Valuation',
          headers: ['Item ID', 'Name', 'Type / Spec', 'Size / TR', 'Stock Qty', 'UOM', 'Rate (₹)', 'Stock Value (₹)'],
          rows: materials.map((m) => [m.id, m.name, m.grade, m.size, m.stockQty, m.uom, m.purchasePrice, m.stockQty * m.purchasePrice])
        };
      case 'material_consumption':
        return {
          title: 'Site Material & Unit Consumption by Project',
          headers: ['Tx #', 'Date', 'Material / Unit', 'Job #', 'Qty Issued', 'Scrap', 'Cost (₹)'],
          rows: stockTransactions
            .filter((t) => t.type === 'Issue to Job')
            .map((t) => [t.id, t.date, materials.find((m) => m.id === t.materialId)?.name || t.materialId, t.jobId, t.quantity, t.scrapQty, t.quantity * t.unitCost])
        };
      case 'tooling_consumption':
        return {
          title: 'Refrigerant Gas & Tools Cost by Site',
          headers: ['Log #', 'Date', 'Item', 'Job #', 'AMC Ref', 'Qty', 'Cost (₹)'],
          rows: toolingLogs
            .filter((l) => l.type === 'Issue to Job')
            .map((l) => [l.id, l.date, tooling.find((t) => t.id === l.toolingId)?.name || l.toolingId, l.jobId, l.machineId || '—', l.quantity, l.quantity * l.unitCost])
        };
      case 'customer_outstanding':
        return {
          title: 'Customer Outstanding Receivables',
          headers: ['Invoice #', 'Client', 'Due Date', 'Total (₹)', 'Paid (₹)', 'Balance Due (₹)', 'Status'],
          rows: computed.invoiceDetails
            .filter((i) => i.balance > 0)
            .map((i) => [i.invoiceNumber, i.customer?.companyName || '', i.dueDate, i.grandTotal, i.paidAmount, i.balance, i.status])
        };
      case 'supplier_outstanding':
        return {
          title: 'Supplier Outstanding Payables',
          headers: ['Supplier ID', 'Vendor Name', 'Contact', 'GSTIN', 'Outstanding Balance (₹)'],
          rows: suppliers.map((s) => [s.id, s.name, s.phone, s.gstNumber, s.outstandingBalance])
        };
      case 'expenses':
        return {
          title: 'AB ENTERPRISE Expense Ledger',
          headers: ['Exp #', 'Date', 'Category', 'Description', 'Vendor', 'Amount (₹)'],
          rows: expenses.map((e) => [e.id, e.date, e.category, e.description, e.vendor, e.amount])
        };
      case 'profit_loss':
        return {
          title: 'Project-wise Profit & Loss (Estimated vs Actual)',
          headers: ['Job #', 'HVAC Scope', 'Project Value (₹)', 'Est. Profit (₹)', 'Actual Direct Cost (₹)', 'Actual Profit (₹)'],
          rows: jobs.map((j) => {
            const c = computed.jobCostMap[j.id] || {};
            return [j.jobNumber, j.partName, c.jobValue, c.estimatedProfit, c.actualCost, c.actualProfit];
          })
        };
      case 'site_perf':
        return {
          title: 'Technician Site Work Performance',
          headers: ['Date', 'Job #', 'Technician', 'Shift', 'Planned', 'Completed', 'Site Hrs', 'Hold Hrs'],
          rows: productionEntries.map((p) => [p.date, p.jobId, p.operatorName, p.shift, p.plannedQty, p.completedQty, p.productionTimeHrs, p.downtimeHrs])
        };
      case 'rework_analysis':
        return {
          title: 'Site Snag & Rework Analysis',
          headers: ['Job #', 'HVAC Scope', 'Planned Units', 'Completed', 'Rework', 'Rework Rate %'],
          rows: jobs.map((j) => {
            const total = (j.completedQty || 0) + (j.rejectedQty || 0);
            const rate = total > 0 ? ((j.rejectedQty / total) * 100).toFixed(2) : '0.00';
            return [j.jobNumber, j.partName, j.quantity, j.completedQty, j.rejectedQty, `${rate}%`];
          })
        };
      default:
        return { title: '', headers: [], rows: [] };
    }
  }, [selectedReport, customers, jobs, amcContracts, materials, stockTransactions, tooling, toolingLogs, suppliers, expenses, productionEntries, computed]);

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">AB ENTERPRISE Reports &amp; Exports</h1>
          <p className="page-subtitle">
            15 real-time HVAC operational &amp; financial reports — export to Excel (CSV) or Print / PDF
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => downloadCSV(`ab-enterprise-${selectedReport}.csv`, reportData.headers, reportData.rows)}
          >
            <Icon name="download" size={16} /> Export Excel (CSV)
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => printWithDocumentTitle(`${reportData.title || 'AB-ENTERPRISE-Report'}-${todayISO()}`)}
          >
            <Icon name="printer" size={16} /> Export PDF / Print
          </button>
        </div>
      </div>

      <div className="card no-print" style={{ padding: 14, marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.id}
              type="button"
              className={`btn btn-sm ${selectedReport === rt.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSelectedReport(rt.id)}
            >
              {rt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card print-area">
        <div className="card-header">
          <h3 className="card-title">{reportData.title}</h3>
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {reportData.rows.length} rows · Generated {formatDate(todayISO())}
          </span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {reportData.headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reportData.rows.map((row, idx) => (
                <tr
                  key={idx}
                  className="clickable-row"
                  onClick={() =>
                    setRowDetail({
                      title: `${reportData.title} — Row #${idx + 1}`,
                      subtitle: `Generated ${formatDate(todayISO())}`,
                      fields: reportData.headers.map((h, hIdx) => {
                        const val = row[hIdx];
                        const isMoney = h.includes('(₹)');
                        return {
                          label: h,
                          value: isMoney ? formatINR(val) : String(val ?? '—'),
                          mono: typeof val === 'number' || isMoney
                        };
                      })
                    })
                  }
                >
                  {row.map((cell, cIdx) => {
                    const header = reportData.headers[cIdx] || '';
                    const isMoney = header.includes('(₹)');
                    return (
                      <td key={cIdx} className={typeof cell === 'number' || isMoney ? 'mono' : ''}>
                        {isMoney ? formatINR(cell) : cell}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {reportData.rows.length === 0 && (
                <tr>
                  <td colSpan={reportData.headers.length} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No matching records for this report.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <RowDetailModal detail={rowDetail} onClose={() => setRowDetail(null)} />
    </div>
  );
}
