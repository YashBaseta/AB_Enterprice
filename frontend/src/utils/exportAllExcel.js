import { getQuotationGross } from '../context/ErpContext';
import { buildWorkbookXlsx, triggerDownload } from './excelBoq';
import { todayISO } from './formatters';

function buildLookup(list, key = 'id', label = 'name') {
  const map = new Map();
  (list || []).forEach((item) => {
    map.set(item[key], item[label] || item[key]);
  });
  return map;
}

function makeSheet(name, headers, rows) {
  return {
    name,
    rows: [headers, ...(rows || [])]
  };
}

/**
 * Exports all ERP modules and dashboard KPIs into a multi-sheet .xlsx workbook.
 */
export function exportAllErpToExcel(erp) {
  const {
    computed,
    backendConnected,
    roles = [],
    users = [],
    customers = [],
    suppliers = [],
    quotations = [],
    jobs = [],
    productionEntries = [],
    amcContracts = [],
    serviceLogs = [],
    payments = [],
    expenses = [],
    materials = [],
    stockTransactions = [],
    tooling = [],
    toolingLogs = [],
    purchaseOrders = [],
    dispatches = [],
    auditLogs = []
  } = erp;

  const customerMap = buildLookup(customers, 'id', 'companyName');
  const supplierMap = buildLookup(suppliers, 'id', 'name');
  const materialMap = buildLookup(materials, 'id', 'name');
  const toolingMap = buildLookup(tooling, 'id', 'name');
  const jobMap = buildLookup(jobs, 'id', 'jobNumber');
  const roleMap = buildLookup(roles, 'id', 'name');
  const invoiceDetails = computed?.invoiceDetails || [];

  const summaryRows = [
    ['Exported On', todayISO()],
    ['Data Source', backendConnected ? 'PostgreSQL Live' : 'Local Session'],
    ['Total Billing (Taxable INR)', Number(computed?.totalSales || 0)],
    ['Total Billing (Incl. GST INR)', Number(computed?.totalSalesWithGst || 0)],
    ['Total Expenses (INR)', Number(computed?.totalExpenses || 0)],
    ['Gross Profit (INR)', Number(computed?.grossProfit || 0)],
    ['Net Profit (INR)', Number(computed?.netProfit || 0)],
    ['Customer Receivables (INR)', Number(computed?.outstandingPayments || 0)],
    ['Supplier Payables (INR)', Number(computed?.supplierPayables || 0)],
    ['HVAC Inventory Value (INR)', Number(computed?.materialStockValue || 0)],
    ['Active AMC Portfolio Value (INR)', Number(computed?.amcTotalValue || 0)],
    ['Customers Count', customers.length],
    ['Quotations Count', quotations.length],
    ['Projects & Jobs Count', jobs.length],
    ['Pending Jobs', Number(computed?.pendingJobs || 0)],
    ['Active / On-Site Jobs', Number(computed?.runningJobs || 0)],
    ['Completed Jobs', Number(computed?.completedJobs || 0)],
    ['Delayed Jobs', Number(computed?.delayedJobs || 0)],
    ['AMC Contracts Count', amcContracts.length],
    ['Invoices Count', invoiceDetails.length]
  ];

  const sheets = [
    makeSheet('Summary', ['Metric', 'Value'], summaryRows),
    makeSheet(
      'Customers',
      ['Code', 'Company Name', 'Contact Person', 'Mobile', 'WhatsApp', 'Email', 'Address', 'GSTIN', 'State', 'Status', 'Notes', 'Created At'],
      customers.map((c) => [
        c.customerCode || c.id,
        c.companyName,
        c.contactPerson,
        c.mobile,
        c.whatsapp,
        c.email,
        c.address,
        c.gstNumber,
        c.state,
        c.status,
        c.notes,
        c.createdAt
      ])
    ),
    makeSheet(
      'Quotations',
      ['Quote #', 'Date', 'Client', 'Site Name', 'Vertical', 'Scope / Item', 'Drawing #', 'Material Spec', 'Qty', 'Rate (INR)', 'Discount %', 'GST %', 'Gross Value (INR)', 'Valid Until', 'Status', 'Converted Job #', 'Terms'],
      quotations.map((q) => [
        q.quotationNumber || q.id,
        q.date,
        customerMap.get(q.customerId) || q.customerId || '',
        q.siteName,
        q.businessLine,
        q.partName,
        q.drawingNumber,
        q.materialGrade,
        Number(q.quantity || 0),
        Number(q.rate || 0),
        Number(q.discountPercent || 0),
        Number(q.gstRate || 0),
        Math.round(getQuotationGross(q)),
        q.validUntil,
        q.status,
        q.convertedJobId,
        q.terms
      ])
    ),
    makeSheet(
      'Projects & Jobs',
      ['Job #', 'Client', 'Customer PO #', 'Vertical', 'Scope / Equipment', 'Drawing #', 'Revision', 'Site Location', 'Qty', 'Completed Qty', 'Rejected Qty', 'Rate / Unit (INR)', 'Project Value (INR)', 'Start Date', 'Expected Delivery', 'Completion Date', 'Priority', 'Status'],
      jobs.map((j) => [
        j.jobNumber || j.id,
        customerMap.get(j.customerId) || j.customerId || '',
        j.customerPoNumber,
        j.businessLine,
        j.partName,
        j.drawingNumber,
        j.drawingRevision,
        j.siteLocation,
        Number(j.quantity || 0),
        Number(j.completedQty || 0),
        Number(j.rejectedQty || 0),
        Number(j.ratePerPiece || 0),
        Number(j.quantity || 0) * Number(j.ratePerPiece || 0),
        j.startDate,
        j.expectedDeliveryDate,
        j.actualCompletionDate,
        j.priority,
        j.status
      ])
    ),
    makeSheet(
      'Site Work Logs',
      ['Log ID', 'Date', 'Job #', 'Equipment / Machine', 'Technician', 'Shift', 'Planned Qty', 'Completed Qty', 'Rejected Qty', 'Work Hrs', 'Downtime Hrs', 'Downtime Reason', 'Notes'],
      productionEntries.map((p) => [
        p.id,
        p.date,
        jobMap.get(p.jobId) || p.jobId || '',
        p.machineId,
        p.operatorName,
        p.shift,
        Number(p.plannedQty || 0),
        Number(p.completedQty || 0),
        Number(p.rejectedQty || 0),
        Number(p.productionTimeHrs || 0),
        Number(p.downtimeHrs || 0),
        p.downtimeReason,
        p.notes
      ])
    ),
    makeSheet(
      'AMC Contracts',
      ['Contract #', 'Client', 'Site Name', 'Equipment Type', 'Capacity', 'Type', 'Frequency', 'Annual Value (INR)', 'Start Date', 'End Date', 'Next Service Date', 'Visits Done', 'Visits Planned', 'Status'],
      amcContracts.map((a) => [
        a.contractNumber || a.id,
        customerMap.get(a.customerId) || a.customerId || '',
        a.siteName,
        a.equipmentType,
        a.capacitySummary,
        a.contractType,
        a.frequency,
        Number(a.annualValue || 0),
        a.startDate,
        a.endDate,
        a.nextServiceDate,
        Number(a.visitsCompleted || 0),
        Number(a.visitsPlanned || 0),
        a.status
      ])
    ),
    makeSheet(
      'AMC Service Logs',
      ['Log ID', 'Date', 'Contract ID', 'Type', 'Description', 'Technician', 'Cost (INR)', 'Downtime Hrs', 'Status'],
      serviceLogs.map((s) => [
        s.id,
        s.date,
        s.contractId,
        s.type,
        s.description,
        s.technician,
        Number(s.cost || 0),
        Number(s.downtimeHours || 0),
        s.status
      ])
    ),
    makeSheet(
      'Invoices',
      ['Invoice #', 'Doc Type', 'Date', 'Due Date', 'Client', 'Job #', 'Reference #', 'Place of Supply', 'Taxable (INR)', 'GST (INR)', 'Total (INR)', 'Paid (INR)', 'Balance (INR)', 'Status'],
      invoiceDetails.map((inv) => [
        inv.invoiceNumber || inv.id,
        inv.docType,
        inv.date,
        inv.dueDate,
        inv.customer?.companyName || customerMap.get(inv.customerId) || inv.customerId || '',
        jobMap.get(inv.jobId) || inv.jobId || '',
        inv.referenceNo,
        inv.placeOfSupply,
        Number(inv.taxable || 0),
        Number(inv.totalTax || 0),
        Number(inv.grandTotal || 0),
        Number(inv.paidAmount || 0),
        Number(inv.balance || 0),
        inv.status
      ])
    ),
    makeSheet(
      'Payments',
      ['Payment ID', 'Date', 'Client', 'Invoice ID', 'Amount (INR)', 'Mode', 'Reference', 'Notes'],
      payments.map((p) => [
        p.id,
        p.date,
        customerMap.get(p.customerId) || p.customerId || '',
        p.invoiceId,
        Number(p.amount || 0),
        p.mode,
        p.reference,
        p.notes
      ])
    ),
    makeSheet(
      'Expenses',
      ['Expense ID', 'Date', 'Category', 'Description', 'Amount (INR)', 'Vendor', 'Job #'],
      expenses.map((e) => [
        e.id,
        e.date,
        e.category,
        e.description,
        Number(e.amount || 0),
        e.vendor,
        jobMap.get(e.jobId) || e.jobId || ''
      ])
    ),
    makeSheet(
      'Materials & Units',
      ['Material ID', 'Name', 'Grade / Spec', 'Size', 'Stock Qty', 'UOM', 'Purchase Price (INR)', 'Stock Value (INR)', 'Min Stock', 'Supplier'],
      materials.map((m) => [
        m.id,
        m.name,
        m.grade,
        m.size,
        Number(m.stockQty || 0),
        m.uom,
        Number(m.purchasePrice || 0),
        Number(m.stockQty || 0) * Number(m.purchasePrice || 0),
        Number(m.minStockLevel || 0),
        supplierMap.get(m.supplierId) || m.supplierId || ''
      ])
    ),
    makeSheet(
      'Stock Transactions',
      ['Tx ID', 'Date', 'Type', 'Material', 'Job #', 'Quantity', 'Scrap Qty', 'Unit Cost (INR)', 'Reference', 'Notes'],
      stockTransactions.map((t) => [
        t.id,
        t.date,
        t.type,
        materialMap.get(t.materialId) || t.materialId || '',
        jobMap.get(t.jobId) || t.jobId || '',
        Number(t.quantity || 0),
        Number(t.scrapQty || 0),
        Number(t.unitCost || 0),
        t.reference,
        t.notes
      ])
    ),
    makeSheet(
      'Tools & Refrigerant',
      ['Item ID', 'Name', 'Category', 'Spec', 'Stock Qty', 'UOM', 'Unit Cost (INR)', 'Min Stock'],
      tooling.map((t) => [
        t.id,
        t.name,
        t.category,
        t.spec,
        Number(t.stockQty || 0),
        t.uom,
        Number(t.unitCost || 0),
        Number(t.minStock || 0)
      ])
    ),
    makeSheet(
      'Tooling Logs',
      ['Log ID', 'Date', 'Type', 'Tool / Refrigerant', 'Job #', 'AMC / Machine', 'Quantity', 'Unit Cost (INR)', 'Notes'],
      toolingLogs.map((l) => [
        l.id,
        l.date,
        l.type,
        toolingMap.get(l.toolingId) || l.toolingId || '',
        jobMap.get(l.jobId) || l.jobId || '',
        l.machineId,
        Number(l.quantity || 0),
        Number(l.unitCost || 0),
        l.notes
      ])
    ),
    makeSheet(
      'Suppliers',
      ['Supplier ID', 'Name', 'Contact Person', 'Phone', 'Email', 'GSTIN', 'Address', 'Materials Supplied', 'Outstanding Balance (INR)'],
      suppliers.map((s) => [
        s.id,
        s.name,
        s.contactPerson,
        s.phone,
        s.email,
        s.gstNumber,
        s.address,
        s.materialsSupplied,
        Number(s.outstandingBalance || 0)
      ])
    ),
    makeSheet(
      'Purchase Orders',
      ['PO #', 'Date', 'Supplier', 'Item Name', 'Quantity', 'Unit Price (INR)', 'Total Value (INR)', 'Status'],
      purchaseOrders.map((po) => {
        const itemsList = Array.isArray(po.items) && po.items.length > 0
          ? po.items
          : [{ itemName: po.itemName, quantity: po.quantity, unitPrice: po.unitPrice }];
        const totalQty = itemsList.reduce((s, it) => s + Number(it.quantity || 0), 0);
        const totalVal = itemsList.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
        const avgRate = totalQty > 0 ? Math.round((totalVal / totalQty) * 100) / 100 : 0;
        const itemLabel = itemsList.length > 1
          ? itemsList.map((it) => `${it.itemName} (${it.quantity})`).join(', ')
          : itemsList[0]?.itemName || po.itemName;
        return [
          po.poNumber || po.id,
          po.date,
          supplierMap.get(po.supplierId) || po.supplierName || po.supplierId || '',
          itemLabel,
          totalQty,
          avgRate,
          totalVal,
          po.status
        ];
      })
    ),
    makeSheet(
      'Dispatches',
      ['Dispatch #', 'Challan #', 'Date', 'Job #', 'Client', 'Dispatch Qty', 'Transporter', 'Vehicle #', 'E-Way Bill #', 'Notes'],
      dispatches.map((d) => [
        d.dispatchNumber || d.id,
        d.challanNumber,
        d.date,
        jobMap.get(d.jobId) || d.jobId || '',
        customerMap.get(d.customerId) || d.customerId || '',
        Number(d.dispatchQty || 0),
        d.transporter,
        d.vehicleNumber,
        d.ewayBillNumber,
        d.notes
      ])
    ),
    makeSheet(
      'Users',
      ['Code', 'User ID', 'Name', 'Email', 'Role', 'Phone', 'Shift', 'Status'],
      users.map((u) => [
        u.id,
        u.username || u.id,
        u.name,
        u.email,
        roleMap.get(u.roleId) || u.roleId || '',
        u.phone,
        u.shift,
        u.status
      ])
    ),
    makeSheet(
      'Audit Logs',
      ['Log ID', 'Timestamp', 'User', 'Role', 'Module', 'Action', 'Details'],
      auditLogs.map((a) => [a.id, a.timestamp, a.user, a.role, a.module, a.action, a.details])
    )
  ];

  const blob = buildWorkbookXlsx(sheets);
  const filename = `AB-ENTERPRISE-ALL-DATA-${todayISO()}.xlsx`;
  triggerDownload(blob, filename);
  return { filename, sheetCount: sheets.length };
}
