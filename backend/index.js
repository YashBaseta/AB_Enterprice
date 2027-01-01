require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const {
  pool,
  initDatabase,
  checkDatabase,
  DEFAULT_TENANT_ID,
  hashPassword,
  verifyPassword,
  createAuthToken,
  verifyAuthToken
} = require('./db');
const { createGstService } = require('./services/gst/gstService');
const { createGstRouter } = require('./routes/gstRoutes');
const { parsePdfDispatchItems } = require('./services/dispatchFileParser');
const { fetchProcurementBootstrap } = require('./services/procurementService');
const { createProcurementRouter } = require('./routes/procurementRoutes');
const { createWhatsappService } = require('./services/whatsapp/whatsappService');
const { createWhatsappRouter, createWhatsappWebhookRouter } = require('./routes/whatsappRoutes');

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 5000;
const gstService = createGstService({ pool });
const whatsappService = createWhatsappService({ pool, writeAudit });

const configuredOrigins = String(process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || configuredOrigins.length === 0 || configuredOrigins.includes('*') || configuredOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS policy.'));
    },
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);
app.use(
  express.json({
    limit: '25mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    }
  })
);
app.use((err, _req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload exceeds maximum 10MB limit.' });
  }
  return next(err);
});

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function nowTimestamp() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${todayISO()} ${hh}:${mm}`;
}

function toNum(v, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function nullableId(v) {
  const s = String(v || '').trim();
  return s ? s : null;
}

function requireId(v, label) {
  const s = String(v || '').trim();
  if (!s) {
    throw Object.assign(new Error(`${label} is required.`), { statusCode: 400 });
  }
  return s;
}

function validatePhone10(v, label = 'Phone number') {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (!/^\d{10}$/.test(s)) {
    throw Object.assign(new Error(`${label} must be exactly 10 digits.`), { statusCode: 400 });
  }
  return s;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function validateEmail(v, required = false, label = 'Email address') {
  const s = String(v ?? '').trim();
  if (!s) {
    if (required) {
      throw Object.assign(new Error(`${label} is required.`), { statusCode: 400 });
    }
    return '';
  }
  if (!EMAIL_REGEX.test(s)) {
    throw Object.assign(new Error(`Invalid ${label.toLowerCase()}.`), { statusCode: 400 });
  }
  return s;
}

function requirePositiveNum(v, label = 'Amount') {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) {
    throw Object.assign(new Error(`${label} must be greater than zero.`), { statusCode: 400 });
  }
  return n;
}

async function nextCode(client, prefix, table, column, matchPrefix = true) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${table}:${column}:${prefix}`]);
  const query = matchPrefix
    ? { text: `SELECT ${column} AS val FROM ${table} WHERE ${column} LIKE $1`, values: [`${prefix}%`] }
    : { text: `SELECT ${column} AS val FROM ${table}`, values: [] };
  const { rows } = await client.query(query);
  let maxNum = 0;
  for (const r of rows) {
    const m = String(r.val || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

async function writeAudit(client, moduleName, action, details, actor = {}) {
  const id = `AUD-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await client.query(
    `INSERT INTO audit_logs (id, timestamp, "user", role, module, action, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, nowTimestamp(), actor.user || 'Admin', actor.role || 'Staff', moduleName, action, details]
  );
}

const mapUser = (r) => ({
  id: r.id,
  username: r.username || r.email || r.id,
  name: r.name,
  email: r.email,
  roleId: r.role_id,
  phone: r.phone,
  shift: r.shift,
  status: r.status,
  tenantId: r.tenant_id || DEFAULT_TENANT_ID
});

const mapCustomer = (r) => ({
  id: r.id,
  customerCode: r.customer_code,
  companyName: r.company_name,
  contactPerson: r.contact_person,
  mobile: r.mobile,
  whatsapp: r.whatsapp,
  email: r.email,
  address: r.address,
  gstNumber: r.gst_number,
  gstin: r.gst_number,
  state: r.state,
  status: r.status,
  notes: r.notes,
  createdAt: r.created_at,
  legalName: r.legal_name || '',
  tradeName: r.trade_name || '',
  registrationStatus: r.registration_status || '',
  registrationType: r.registration_type || '',
  registrationDate: r.registration_date || '',
  businessAddress: r.business_address || r.address || '',
  stateCode: r.state_code || '',
  lastGstVerifiedAt: r.last_gst_verified_at || '',
  gstDetails: r.gst_details || {}
});

const mapSupplier = (r) => ({
  id: r.id,
  name: r.name,
  contactPerson: r.contact_person,
  phone: r.phone,
  email: r.email,
  gstNumber: r.gst_number,
  gstin: r.gst_number,
  address: r.address,
  materialsSupplied: r.materials_supplied,
  outstandingBalance: Number(r.outstanding_balance || 0),
  legalName: r.legal_name || '',
  tradeName: r.trade_name || '',
  registrationStatus: r.registration_status || '',
  registrationType: r.registration_type || '',
  registrationDate: r.registration_date || '',
  businessAddress: r.business_address || r.address || '',
  stateCode: r.state_code || '',
  lastGstVerifiedAt: r.last_gst_verified_at || '',
  gstDetails: r.gst_details || {}
});

const mapAmc = (r) => ({
  id: r.id,
  contractNumber: r.contract_number,
  customerId: r.customer_id,
  siteName: r.site_name,
  equipmentType: r.equipment_type,
  capacitySummary: r.capacity_summary,
  contractType: r.contract_type,
  frequency: r.frequency,
  annualValue: Number(r.annual_value || 0),
  startDate: r.start_date,
  endDate: r.end_date,
  nextServiceDate: r.next_service_date,
  visitsCompleted: Number(r.visits_completed || 0),
  visitsPlanned: Number(r.visits_planned || 4),
  status: r.status
});

const mapServiceLog = (r) => ({
  id: r.id,
  date: r.date,
  contractId: r.contract_id,
  type: r.type,
  description: r.description,
  technician: r.technician,
  cost: Number(r.cost || 0),
  downtimeHours: Number(r.downtime_hours || 0),
  status: r.status
});

const mapMaterial = (r) => ({
  id: r.id,
  name: r.name,
  grade: r.grade,
  size: r.size,
  stockQty: Number(r.stock_qty || 0),
  uom: r.uom,
  purchasePrice: Number(r.purchase_price || 0),
  supplierId: r.supplier_id || '',
  minStockLevel: Number(r.min_stock_level || 0)
});

const mapStockTx = (r) => ({
  id: r.id,
  date: r.date,
  type: r.type,
  materialId: r.material_id,
  jobId: r.job_id,
  quantity: Number(r.quantity || 0),
  scrapQty: Number(r.scrap_qty || 0),
  unitCost: Number(r.unit_cost || 0),
  reference: r.reference,
  notes: r.notes
});

const mapTooling = (r) => ({
  id: r.id,
  name: r.name,
  category: r.category,
  spec: r.spec,
  stockQty: Number(r.stock_qty || 0),
  uom: r.uom,
  unitCost: Number(r.unit_cost || 0),
  minStock: Number(r.min_stock || 0)
});

const mapToolingLog = (r) => ({
  id: r.id,
  date: r.date,
  type: r.type,
  toolingId: r.tooling_id,
  jobId: r.job_id,
  machineId: r.machine_id,
  quantity: Number(r.quantity || 0),
  unitCost: Number(r.unit_cost || 0),
  notes: r.notes
});

const mapQuotation = (r) => ({
  id: r.id,
  quotationNumber: r.quotation_number,
  date: r.date,
  customerId: r.customer_id,
  siteName: r.site_name,
  businessLine: r.business_line,
  partName: r.part_name,
  drawingNumber: r.drawing_number,
  materialGrade: r.material_grade,
  quantity: toNum(r.quantity, 1),
  rate: toNum(r.rate, 0),
  discountPercent: toNum(r.discount_percent, 0),
  gstRate: toNum(r.gst_rate, 18),
  validUntil: r.valid_until,
  status: r.status,
  convertedJobId: r.converted_job_id,
  terms: r.terms,
  items: r.items || []
});

const mapJob = (r) => ({
  id: r.id,
  jobNumber: r.job_number,
  customerId: r.customer_id,
  customerPoNumber: r.customer_po_number,
  businessLine: r.business_line,
  partName: r.part_name,
  drawingNumber: r.drawing_number,
  drawingRevision: r.drawing_revision,
  partDescription: r.part_description,
  materialGrade: r.material_grade,
  rawMaterialSize: r.raw_material_size,
  siteLocation: r.site_location,
  quantity: Number(r.quantity || 1),
  completedQty: Number(r.completed_qty || 0),
  rejectedQty: Number(r.rejected_qty || 0),
  machineId: r.machine_id,
  operations: r.operations || [],
  ratePerPiece: Number(r.rate_per_piece || 0),
  estimatedCostPerPiece: Number(r.estimated_cost_per_piece || 0),
  estimatedMachiningTimeHrs: Number(r.estimated_machining_time_hrs || 0),
  startDate: r.start_date,
  expectedDeliveryDate: r.expected_delivery_date,
  actualCompletionDate: r.actual_completion_date,
  priority: r.priority,
  status: r.status,
  specialInstructions: r.special_instructions,
  attachments: r.attachments || [],
  quotationId: r.quotation_id,
  assignedTechnician: r.assigned_technician || '',
  assignedTechnicianId: r.assigned_technician_id || ''
});

const mapSiteLog = (r) => ({
  id: r.id,
  date: r.date,
  jobId: r.job_id || r.job_reference || '',
  jobReference: r.job_reference || '',
  machineId: r.machine_id,
  operatorName: r.operator_name,
  shift: r.shift,
  plannedQty: Number(r.planned_qty || 0),
  completedQty: Number(r.completed_qty || 0),
  rejectedQty: Number(r.rejected_qty || 0),
  productionTimeHrs: Number(r.production_time_hrs || 0),
  downtimeHrs: Number(r.downtime_hrs || 0),
  downtimeReason: r.downtime_reason,
  notes: r.notes
});

const mapInvoice = (r) => ({
  id: r.id,
  invoiceNumber: r.invoice_number,
  docType: r.doc_type,
  date: r.date,
  dueDate: r.due_date,
  customerId: r.customer_id,
  jobId: r.job_id,
  referenceNo: r.reference_no,
  placeOfSupply: r.place_of_supply,
  description: r.description,
  quantity: toNum(r.quantity, 1),
  rate: toNum(r.rate, 0),
  gstRate: toNum(r.gst_rate, 18),
  applyRoundOff: Boolean(r.apply_round_off),
  paidAmount: toNum(r.paid_amount, 0),
  status: r.status,
  items: r.items || []
});

const mapPayment = (r) => ({
  id: r.id,
  date: r.date,
  customerId: r.customer_id,
  invoiceId: r.invoice_id,
  amount: Number(r.amount || 0),
  mode: r.mode,
  reference: r.reference,
  notes: r.notes
});

const mapExpense = (r) => ({
  id: r.id,
  date: r.date,
  category: r.category,
  description: r.description,
  amount: Number(r.amount || 0),
  vendor: r.vendor,
  jobId: r.job_id
});

const mapCashExpense = (r) => ({
  id: r.id,
  date: r.date,
  entryType: r.entry_type || 'Incoming',
  sourceName: r.source_name || '',
  personName: r.person_name || '',
  reason: r.reason || '',
  paymentType: r.payment_type || 'Cash',
  amount: Number(r.amount || 0)
});

const mapPo = (r) => ({
  id: r.id,
  poNumber: r.po_number,
  date: r.date,
  supplierId: r.supplier_id,
  supplierName: r.supplier_name || '',
  materialId: r.material_id,
  itemName: r.item_name,
  quantity: Number(r.quantity || 1),
  unitPrice: Number(r.unit_price || 0),
  items: Array.isArray(r.items) ? r.items : [],
  status: r.status
});

const mapSupplierInvoice = (r) => ({
  id: r.id,
  invoiceNumber: r.invoice_number,
  supplierBillNo: r.supplier_bill_no || '',
  date: r.date,
  dueDate: r.due_date || '',
  poId: r.po_id || r.po_reference || '',
  poReference: r.po_reference || '',
  supplierId: r.supplier_id || '',
  supplierName: r.supplier_name || '',
  placeOfSupply: r.place_of_supply || 'Gujarat',
  gstRate: toNum(r.gst_rate, 18),
  applyRoundOff: Boolean(r.apply_round_off),
  paidAmount: toNum(r.paid_amount, 0),
  status: r.status || 'Unpaid',
  notes: r.notes || '',
  items: Array.isArray(r.items) ? r.items : []
});

const mapServiceInvoice = (r) => ({
  id: r.id,
  invoiceNumber: r.invoice_number,
  date: r.date,
  amcId: r.amc_id || '',
  customerId: r.customer_id || '',
  customerName: r.customer_name || '',
  location: r.location || '',
  address: r.address || '',
  gstin: r.gstin || '',
  kindAttn: r.kind_attn || '',
  subject: r.subject || '',
  introText: r.intro_text || '',
  contractCovers: r.contract_covers || '',
  routineCovers: r.routine_covers || '',
  exclusions: r.exclusions || '',
  periodFrom: r.period_from || '',
  periodTo: r.period_to || '',
  closingNote: r.closing_note || '',
  signatoryName: r.signatory_name || 'Akshay Barot',
  signatoryMobile: r.signatory_mobile || '7383172631',
  gstRate: toNum(r.gst_rate, 0),
  status: r.status || 'Sent',
  items: Array.isArray(r.items) ? r.items : []
});

const mapDispatch = (r) => ({
  id: r.id,
  dispatchNumber: r.dispatch_number,
  challanNumber: r.challan_number,
  date: r.date,
  jobId: r.job_id || r.job_reference || '',
  jobReference: r.job_reference || '',
  customerId: r.customer_id,
  customerName: r.customer_name || '',
  dispatchQty: Number(r.dispatch_qty || 0),
  transporter: r.transporter,
  vehicleNumber: r.vehicle_number,
  ewayBillNumber: r.eway_bill_number,
  notes: r.notes,
  items: Array.isArray(r.items) ? r.items : []
});

const mapEwayBill = (r) => ({
  id: r.id,
  ewbNumber: r.ewb_number,
  portalEwbNo: r.portal_ewb_no || '',
  enteredAt: r.entered_at || '',
  enteredBy: r.entered_by || '',
  date: r.date,
  validFrom: r.valid_from || '',
  validUpto: r.valid_upto || '',
  portal: r.portal || '1',
  supplyType: r.supply_type || 'Outward',
  subType: r.sub_type || 'Supply',
  transactionType: r.transaction_type || 'Bill To - Ship To',
  docType: r.doc_type || 'Tax Invoice',
  docNumber: r.doc_number || '',
  docDate: r.doc_date || '',
  invoiceId: r.invoice_id || '',
  dispatchId: r.dispatch_id || '',
  customerId: r.customer_id || '',
  fromName: r.from_name || '',
  fromGstin: r.from_gstin || '',
  fromAddress: r.from_address || '',
  fromState: r.from_state || 'Gujarat',
  fromPincode: r.from_pincode || '',
  toName: r.to_name || '',
  toGstin: r.to_gstin || '',
  toAddress: r.to_address || '',
  toState: r.to_state || 'Gujarat',
  toPincode: r.to_pincode || '',
  hsnOverride: r.hsn_override || '',
  gstRate: toNum(r.gst_rate, 18),
  transportMode: r.transport_mode || 'Road',
  vehicleType: r.vehicle_type || 'Regular',
  vehicleNumber: r.vehicle_number || '',
  transporterName: r.transporter_name || '',
  transporterId: r.transporter_id || '',
  transporterDocNo: r.transporter_doc_no || '',
  transporterDocDate: r.transporter_doc_date || '',
  distanceKm: toNum(r.distance_km, 0),
  status: r.status || 'Active',
  notes: r.notes || '',
  items: Array.isArray(r.items) ? r.items : []
});

async function fetchBootstrapData(auth = null, client = pool) {
  const { rows } = await client.query(`
    SELECT
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT id, name, description, permissions FROM roles ORDER BY id) t) AS roles,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT id, username, name, email, role_id, phone, shift, status, tenant_id FROM users ORDER BY id) t) AS users,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM customers ORDER BY created_at DESC, id DESC) t) AS customers,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM suppliers ORDER BY id) t) AS suppliers,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM amc_contracts ORDER BY id DESC) t) AS amc_contracts,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM service_logs ORDER BY date DESC, id DESC) t) AS service_logs,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM service_invoices ORDER BY date DESC, id DESC) t) AS service_invoices,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM materials ORDER BY id) t) AS materials,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM stock_transactions ORDER BY date DESC, id DESC) t) AS stock_transactions,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM tooling ORDER BY id) t) AS tooling,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM tooling_logs ORDER BY date DESC, id DESC) t) AS tooling_logs,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM quotations ORDER BY date DESC, id DESC) t) AS quotations,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM jobs ORDER BY id DESC) t) AS jobs,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM site_logs ORDER BY date DESC, id DESC) t) AS site_logs,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM invoices ORDER BY date DESC, id DESC) t) AS invoices,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM payments ORDER BY date DESC, id DESC) t) AS payments,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM expenses ORDER BY date DESC, id DESC) t) AS expenses,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM cash_expenses ORDER BY date DESC, id DESC) t) AS cash_expenses,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM purchase_orders ORDER BY date DESC, id DESC) t) AS purchase_orders,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM supplier_invoices ORDER BY date DESC, id DESC) t) AS supplier_invoices,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM dispatches ORDER BY date DESC, id DESC) t) AS dispatches,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM eway_bills ORDER BY date DESC, id DESC) t) AS eway_bills,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 200) t) AS audit_logs
  `);
  const d = rows[0] || {};
  const isOwner = !auth || auth.roleId === 'role-owner';
  const perms = new Set(auth?.permissions || []);
  const hasAny = (...mods) => isOwner || mods.some((m) => perms.has(m));

  const usersList = (d.users || []).map((u) => {
    const mapped = mapUser(u);
    if (isOwner || (auth && auth.user?.id === mapped.id)) return mapped;
    return {
      id: mapped.id,
      username: mapped.username,
      name: mapped.name,
      roleId: mapped.roleId,
      shift: mapped.shift,
      status: mapped.status
    };
  });

  const procurementData = await fetchProcurementBootstrap(client, auth);
  const canViewWhatsapp = hasAny('procurement', 'suppliers', 'quotations', 'jobs', 'machines', 'dispatch', 'billing');
  const whatsappConfig = canViewWhatsapp
    ? await whatsappService.getPublicConfig(auth).catch(() => null)
    : null;
  const whatsappMessages = canViewWhatsapp
    ? await whatsappService.listRecentMessages(client, auth).catch(() => [])
    : [];

  return {
    roles: d.roles || [],
    users: usersList,
    customers: hasAny('dashboard', 'customers', 'quotations', 'jobs', 'machines', 'material_requests', 'procurement', 'dispatch', 'billing', 'expenses', 'reports')
      ? (d.customers || []).map(mapCustomer)
      : [],
    suppliers: hasAny('dashboard', 'suppliers', 'materials', 'reports')
      ? (d.suppliers || []).map(mapSupplier)
      : [],
    amcContracts: hasAny('dashboard', 'machines', 'jobs', 'production', 'tooling', 'reports')
      ? (d.amc_contracts || []).map(mapAmc)
      : [],
    serviceLogs: hasAny('dashboard', 'machines', 'reports')
      ? (d.service_logs || []).map(mapServiceLog)
      : [],
    serviceInvoices: hasAny('dashboard', 'machines', 'billing', 'reports')
      ? (d.service_invoices || []).map(mapServiceInvoice)
      : [],
    materials: hasAny('dashboard', 'materials', 'suppliers', 'material_requests', 'procurement', 'reports')
      ? (d.materials || []).map(mapMaterial)
      : [],
    stockTransactions: hasAny('dashboard', 'materials', 'expenses', 'reports')
      ? (d.stock_transactions || []).map(mapStockTx)
      : [],
    tooling: hasAny('dashboard', 'tooling', 'reports')
      ? (d.tooling || []).map(mapTooling)
      : [],
    toolingLogs: hasAny('dashboard', 'tooling', 'expenses', 'reports')
      ? (d.tooling_logs || []).map(mapToolingLog)
      : [],
    quotations: hasAny('dashboard', 'quotations', 'reports')
      ? (d.quotations || []).map(mapQuotation)
      : [],
    jobs: hasAny('dashboard', 'jobs', 'customers', 'production', 'dispatch', 'billing', 'tooling', 'materials', 'material_requests', 'procurement', 'expenses', 'reports')
      ? (d.jobs || []).map(mapJob)
      : [],
    productionEntries: hasAny('dashboard', 'production', 'jobs', 'reports')
      ? (d.site_logs || []).map(mapSiteLog)
      : [],
    invoices: hasAny('dashboard', 'billing', 'customers', 'expenses', 'reports')
      ? (d.invoices || []).map(mapInvoice)
      : [],
    payments: hasAny('dashboard', 'billing', 'customers', 'reports')
      ? (d.payments || []).map(mapPayment)
      : [],
    expenses: hasAny('dashboard', 'expenses', 'reports')
      ? (d.expenses || []).map(mapExpense)
      : [],
    cashExpenses: hasAny('dashboard', 'expenses', 'reports')
      ? (d.cash_expenses || []).map(mapCashExpense)
      : [],
    purchaseOrders: hasAny('suppliers', 'reports')
      ? (d.purchase_orders || []).map(mapPo)
      : [],
    supplierInvoices: hasAny('suppliers', 'expenses', 'reports')
      ? (d.supplier_invoices || []).map(mapSupplierInvoice)
      : [],
    dispatches: hasAny('dispatch', 'jobs', 'reports')
      ? (d.dispatches || []).map(mapDispatch)
      : [],
    ewayBills: hasAny('dashboard', 'billing', 'dispatch', 'reports')
      ? (d.eway_bills || []).map(mapEwayBill)
      : [],
    auditLogs: hasAny('dashboard', 'users') ? (d.audit_logs || []) : [],
    ...procurementData,
    whatsappConfig,
    whatsappMessages
  };
}

function withTx(handler) {
  return async (req, res) => {
    const client = await pool.connect();
    let begun = false;
    try {
      if (req.verifiedActor && req.body && typeof req.body === 'object') {
        req.body.actor = req.verifiedActor;
      }
      await client.query('BEGIN');
      begun = true;
      const result = await handler(req, client);
      await client.query('COMMIT');
      begun = false;
      res.json(result);
    } catch (err) {
      if (begun) {
        await client.query('ROLLBACK').catch(() => {});
      }
      console.error(err);
      let status = err.statusCode || 500;
      let message = err.message || 'Database error';
      if (err.code === '23503') {
        status = 400;
        message = 'Referenced parent record was not found in the database. Please refresh and try again.';
      } else if (err.code === '23505') {
        status = 409;
        message = 'Duplicate record ID or unique code detected. Please try again.';
      } else if (err.code === '22P02') {
        status = 400;
        message = 'Invalid numeric or formatted field value.';
      }
      res.status(status).json({ error: message });
    } finally {
      client.release();
    }
  };
}

let dbReady = false;
let dbInitError = null;
let initInFlight = null;

async function ensureDatabaseReady() {
  if (dbReady) return true;
  if (!initInFlight) {
    initInFlight = initDatabase()
      .then(() => {
        dbReady = true;
        dbInitError = null;
        console.log('PostgreSQL schema and defaults ready');
        return true;
      })
      .catch((err) => {
        dbReady = false;
        dbInitError = err?.message || 'Database initialization failed';
        console.error('Database initialization failed:', dbInitError);
        return false;
      })
      .finally(() => {
        initInFlight = null;
      });
  }
  return initInFlight;
}

app.get('/', (_req, res) => {
  res.json({ ok: true, service: 'ab-enterprise-hvac-api', dbReady });
});

app.get('/api/health', async (_req, res) => {
  const ok = await checkDatabase();
  if (ok && !dbReady) {
    await ensureDatabaseReady();
  }
  if (!ok) {
    return res.status(503).json({
      ok: false,
      database: 'postgresql',
      initialized: dbReady,
      error: dbInitError || 'Database unreachable'
    });
  }
  return res.json({
    ok: true,
    database: 'postgresql',
    initialized: dbReady,
    uptimeSec: Math.round(process.uptime())
  });
});

app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  if (dbReady) return next();
  const ok = await ensureDatabaseReady();
  if (!ok) {
    return res.status(503).json({
      error: 'Database is waking up or unreachable. Please retry in a few seconds.'
    });
  }
  return next();
});

const PUBLIC_API_PATHS = new Set(['/health', '/auth/login', '/auth/logout']);

async function requireAuth(req, res, next) {
  if (PUBLIC_API_PATHS.has(req.path)) return next();
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = verifyAuthToken(token);
  if (!verified) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.username, u.name, u.email, u.role_id, u.phone, u.shift, u.status, u.tenant_id,
              r.name AS role_name, r.permissions AS role_permissions
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1 LIMIT 1`,
      [verified.uid]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Session user no longer exists. Please sign in again.' });
    }
    if (user.status !== 'Active') {
      return res.status(403).json({ error: 'This user account is inactive. Contact Owner / Admin.' });
    }
    const permissions = Array.isArray(user.role_permissions) ? user.role_permissions : [];
    req.auth = {
      user: mapUser(user),
      roleId: user.role_id,
      roleName: user.role_name || 'Staff',
      permissions
    };
    req.verifiedActor = {
      id: user.id,
      user: user.name,
      role: user.role_name || 'Staff'
    };
    return next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

function requireOwner(req, res, next) {
  if (!req.auth || req.auth.roleId !== 'role-owner') {
    return res.status(403).json({ error: 'Owner / Admin access is required for this action.' });
  }
  return next();
}

function requireAnyModule(modules = []) {
  return (req, res, next) => {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
    if (req.auth.roleId === 'role-owner') return next();
    const perms = new Set(req.auth.permissions || []);
    if (modules.some((m) => perms.has(m))) return next();
    return res.status(403).json({ error: 'You do not have permission to access this module.' });
  };
}

// Public Meta WhatsApp Cloud API Webhook (verified by token challenge / X-Hub-Signature-256)
app.use('/api/webhooks', createWhatsappWebhookRouter(whatsappService));

app.use('/api', requireAuth);
app.use('/api/gst', requireAnyModule(['customers', 'suppliers']), createGstRouter(gstService));
app.use('/api/whatsapp', createWhatsappRouter(whatsappService, { requireAnyModule, requireOwner }));
app.use(
  '/api',
  createProcurementRouter({
    withTx,
    requireAnyModule,
    writeAudit,
    validatePhone10,
    validateEmail
  })
);

app.get('/api/bootstrap', async (req, res) => {
  try {
    const data = await fetchBootstrapData(req.auth);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Sliding-window failed-login rate limiter (protects against credential stuffing)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILS_PER_USER = 10;
const MAX_LOGIN_FAILS_PER_IP = 50;
const loginUserFailBuckets = new Map();
const loginIpFailBuckets = new Map();

function pruneRecent(map, key, windowMs = LOGIN_WINDOW_MS) {
  const now = Date.now();
  const list = (map.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length > 0) map.set(key, list);
  else map.delete(key);
  return list;
}

function getClientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
}

function recordFailedLogin(ip, userId) {
  const now = Date.now();
  const userKey = `${ip}::${String(userId || '').trim().toLowerCase()}`;
  const uList = pruneRecent(loginUserFailBuckets, userKey);
  uList.push(now);
  loginUserFailBuckets.set(userKey, uList);

  const ipList = pruneRecent(loginIpFailBuckets, ip);
  ipList.push(now);
  loginIpFailBuckets.set(ip, ipList);
}

// Authentication
app.post('/api/auth/login', withTx(async (req, client) => {
  const userId = String(req.body?.userId || '').trim();
  const password = String(req.body?.password || '');
  const clientIp = getClientIp(req);
  const userKey = `${clientIp}::${userId.toLowerCase()}`;

  if (
    pruneRecent(loginUserFailBuckets, userKey).length >= MAX_LOGIN_FAILS_PER_USER ||
    pruneRecent(loginIpFailBuckets, clientIp).length >= MAX_LOGIN_FAILS_PER_IP
  ) {
    throw Object.assign(
      new Error('Too many failed login attempts. Please wait 15 minutes before trying again.'),
      { statusCode: 429 }
    );
  }

  if (!userId || !password) {
    throw Object.assign(new Error('User ID and password are required.'), { statusCode: 400 });
  }
  const { rows } = await client.query(
    `SELECT * FROM users WHERE LOWER(TRIM(COALESCE(username, ''))) = LOWER($1) LIMIT 1`,
    [userId]
  );
  const user = rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailedLogin(clientIp, userId);
    throw Object.assign(new Error('Invalid User ID or password.'), { statusCode: 401 });
  }
  if (user.status !== 'Active') {
    throw Object.assign(new Error('This user account is inactive. Contact Owner / Admin.'), { statusCode: 403 });
  }
  loginUserFailBuckets.delete(userKey);
  const roleRes = await client.query('SELECT * FROM roles WHERE id = $1', [user.role_id]);
  const roleName = roleRes.rows[0]?.name || 'Staff';
  await writeAudit(client, 'Authentication', 'User Login', `Signed in as ${user.username} (${roleName})`, {
    user: user.name,
    role: roleName
  });
  return { user: mapUser(user), token: createAuthToken(user) };
}));

app.post('/api/auth/logout', withTx(async (req, client) => {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = verifyAuthToken(token);
  let actor = req.body?.actor || {};
  if (verified?.uid) {
    const uRes = await client.query('SELECT u.name, r.name AS role_name FROM users u LEFT JOIN roles r ON r.id = u.role_id WHERE u.id = $1', [verified.uid]);
    if (uRes.rows[0]) {
      actor = { user: uRes.rows[0].name, role: uRes.rows[0].role_name || 'Staff' };
    }
  }
  await writeAudit(client, 'Authentication', 'User Logout', `Signed out ${actor.user || 'user'}`, actor);
  return { ok: true };
}));

// Users & Roles
app.post('/api/users', requireOwner, withTx(async (req, client) => {
  const {
    username,
    password,
    name,
    email,
    roleId,
    phone = '',
    shift = 'General',
    actor
  } = req.body;
  const cleanUsername = String(username || '').trim();
  const cleanName = String(name || '').trim();
  const cleanEmail = validateEmail(email, true, 'Email');
  const cleanPassword = String(password || '');
  const cleanPhone = validatePhone10(phone, 'Phone number');

  if (!cleanUsername || !cleanName || !cleanEmail) {
    throw Object.assign(new Error('User ID, name, and email are required.'), { statusCode: 400 });
  }
  const cleanRoleId = requireId(roleId, 'Role');
  const roleCheck = await client.query('SELECT id FROM roles WHERE id = $1', [cleanRoleId]);
  if (!roleCheck.rows[0]) {
    throw Object.assign(new Error('Selected role was not found.'), { statusCode: 400 });
  }
  if (cleanPassword.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters.'), { statusCode: 400 });
  }

  const dup = await client.query(
    `SELECT id FROM users WHERE LOWER(TRIM(COALESCE(username, ''))) = LOWER($1)`,
    [cleanUsername]
  );
  if (dup.rows[0]) {
    throw Object.assign(new Error(`User ID "${cleanUsername}" already exists.`), { statusCode: 409 });
  }

  const id = await nextCode(client, 'USR-', 'users', 'id');
  const { rows } = await client.query(
    `INSERT INTO users (id, username, name, email, role_id, phone, shift, status, password_hash, password_hint)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'Active', $8, '') RETURNING *`,
    [id, cleanUsername, cleanName, cleanEmail, cleanRoleId, cleanPhone, shift, hashPassword(cleanPassword)]
  );
  await writeAudit(client, 'Users & Roles', 'User Created', `Added staff user ${cleanName} (${cleanUsername})`, actor);
  return { item: mapUser(rows[0]) };
}));

app.put('/api/users/:id', requireOwner, withTx(async (req, client) => {
  const { id } = req.params;
  const {
    username,
    name,
    email,
    roleId,
    phone = '',
    shift = 'General',
    actor
  } = req.body || {};
  const existingRes = await client.query('SELECT * FROM users WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  const cleanUsername = String(username ?? existing.username ?? '').trim();
  const cleanName = String(name ?? existing.name ?? '').trim();
  const cleanEmail = validateEmail(email ?? existing.email ?? '', true, 'Email');
  const cleanRoleId = String(roleId ?? existing.role_id ?? '').trim();
  const cleanPhone = validatePhone10(phone, 'Phone number');

  if (!cleanUsername || !cleanName || !cleanEmail) {
    throw Object.assign(new Error('User ID, name, and email are required.'), { statusCode: 400 });
  }
  const roleCheck = await client.query('SELECT id FROM roles WHERE id = $1', [cleanRoleId]);
  if (!roleCheck.rows[0]) {
    throw Object.assign(new Error('Selected role was not found.'), { statusCode: 400 });
  }

  const dup = await client.query(
    `SELECT id FROM users WHERE LOWER(TRIM(COALESCE(username, ''))) = LOWER($1) AND id <> $2`,
    [cleanUsername, id]
  );
  if (dup.rows[0]) {
    throw Object.assign(new Error(`User ID "${cleanUsername}" already exists.`), { statusCode: 409 });
  }

  if (existing.role_id === 'role-owner' && cleanRoleId !== 'role-owner') {
    const ownersRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM users WHERE role_id = 'role-owner' AND status = 'Active' AND id <> $1`,
      [id]
    );
    if (ownersRes.rows[0].cnt === 0) {
      throw Object.assign(new Error('At least one active Owner / Admin account is required.'), { statusCode: 400 });
    }
  }

  const { rows } = await client.query(
    `UPDATE users SET
      username = $1,
      name = $2,
      email = $3,
      role_id = $4,
      phone = $5,
      shift = $6
     WHERE id = $7 RETURNING *`,
    [cleanUsername, cleanName, cleanEmail, cleanRoleId, cleanPhone, shift || existing.shift || 'General', id]
  );
  await writeAudit(client, 'Users & Roles', 'User Updated', `Updated staff user ${cleanName} (${cleanUsername})`, actor);
  return { item: mapUser(rows[0]) };
}));

app.delete('/api/users/:id', requireOwner, withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM users WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  if (id === 'USR-01' || req.auth?.user?.id === id || req.body?.actor?.id === id) {
    throw Object.assign(new Error('Cannot delete the primary or currently signed-in user.'), { statusCode: 400 });
  }
  if (existing.role_id === 'role-owner') {
    const ownersRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM users WHERE role_id = 'role-owner' AND status = 'Active' AND id <> $1`,
      [id]
    );
    if (ownersRes.rows[0].cnt === 0) {
      throw Object.assign(new Error('At least one active Owner / Admin account is required.'), { statusCode: 400 });
    }
  }

  await client.query('DELETE FROM users WHERE id = $1', [id]);
  await writeAudit(
    client,
    'Users & Roles',
    'User Deleted',
    `Deleted staff user ${existing.name} (${existing.username || id})`,
    req.body?.actor
  );
  return { ok: true, id };
}));

app.patch('/api/users/:id/password', requireOwner, withTx(async (req, client) => {
  const { id } = req.params;
  const cleanPassword = String(req.body?.password || '');
  if (cleanPassword.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters.'), { statusCode: 400 });
  }
  const { rows } = await client.query(
    `UPDATE users SET password_hash = $1, password_hint = '' WHERE id = $2 RETURNING *`,
    [hashPassword(cleanPassword), id]
  );
  if (!rows[0]) throw Object.assign(new Error('User not found'), { statusCode: 404 });
  await writeAudit(client, 'Users & Roles', 'Password Updated', `Updated password for ${rows[0].username || id}`, req.body?.actor);
  return { item: mapUser(rows[0]) };
}));

app.patch('/api/users/:id/toggle', requireOwner, withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM users WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  if (existing.status === 'Active') {
    if (id === 'USR-01' || req.auth?.user?.id === id) {
      throw Object.assign(new Error('Cannot deactivate the primary or currently signed-in account.'), { statusCode: 400 });
    }
    if (existing.role_id === 'role-owner') {
      const ownersRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE role_id = 'role-owner' AND status = 'Active' AND id <> $1`,
        [id]
      );
      if (ownersRes.rows[0].cnt === 0) {
        throw Object.assign(new Error('At least one active Owner / Admin account is required.'), { statusCode: 400 });
      }
    }
  }

  const { rows } = await client.query(
    `UPDATE users SET status = CASE WHEN status = 'Active' THEN 'Inactive' ELSE 'Active' END WHERE id = $1 RETURNING *`,
    [id]
  );
  await writeAudit(client, 'Users & Roles', 'Status Changed', `Toggled active status for ${id}`, req.body?.actor);
  return { item: mapUser(rows[0]) };
}));

app.patch('/api/roles/:id/permissions', requireOwner, withTx(async (req, client) => {
  const { id } = req.params;
  const { moduleId, actor } = req.body;
  const { rows } = await client.query('SELECT * FROM roles WHERE id = $1', [id]);
  if (!rows[0]) throw Object.assign(new Error('Role not found'), { statusCode: 404 });
  const perms = Array.isArray(rows[0].permissions) ? rows[0].permissions : [];
  const next = perms.includes(moduleId) ? perms.filter((m) => m !== moduleId) : [...perms, moduleId];
  const updated = await client.query('UPDATE roles SET permissions = $1 WHERE id = $2 RETURNING *', [
    JSON.stringify(next),
    id
  ]);
  await writeAudit(client, 'Access Control', 'Updated Permissions', `Toggled ${moduleId} for ${id}`, actor);
  return { item: updated.rows[0] };
}));

// Customers
app.post('/api/customers', requireAnyModule(['customers', 'quotations', 'billing']), withTx(async (req, client) => {
  const p = req.body || {};
  const companyName = String(p.companyName || '').trim();
  if (!companyName) {
    throw Object.assign(new Error('Company name is required.'), { statusCode: 400 });
  }
  const dup = await client.query('SELECT * FROM customers WHERE LOWER(TRIM(company_name)) = LOWER(TRIM($1))', [companyName]);
  if (dup.rows[0]) {
    return { item: mapCustomer(dup.rows[0]), duplicate: true };
  }
  const cleanMobile = validatePhone10(p.mobile, 'Mobile number');
  const cleanWhatsapp = validatePhone10(p.whatsapp || cleanMobile, 'WhatsApp number');
  const cleanEmail = validateEmail(p.email, false, 'Email');
  const gstNumber = String(p.gstNumber || p.gstin || '').trim().toUpperCase();
  const code = await nextCode(client, 'CUST-', 'customers', 'customer_code');
  const { rows } = await client.query(
    `INSERT INTO customers (
      id, customer_code, company_name, contact_person, mobile, whatsapp, email, address, gst_number, state, status, notes, created_at,
      legal_name, trade_name, registration_status, registration_type, registration_date, business_address, state_code, last_gst_verified_at, gst_details
     )
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, 'Active', $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20) RETURNING *`,
    [
      code,
      companyName,
      p.contactPerson || '',
      cleanMobile,
      cleanWhatsapp,
      cleanEmail,
      p.address || '',
      gstNumber,
      p.state || '',
      p.notes || '',
      todayISO(),
      p.legalName || '',
      p.tradeName || '',
      p.registrationStatus || '',
      p.registrationType || '',
      p.registrationDate || '',
      p.businessAddress || p.address || '',
      p.stateCode || (gstNumber.length >= 2 ? gstNumber.slice(0, 2) : ''),
      p.lastGstVerifiedAt || '',
      JSON.stringify(p.gstDetails && typeof p.gstDetails === 'object' ? p.gstDetails : {})
    ]
  );
  await writeAudit(client, 'Customers', 'Customer Created', `Created ${companyName} (${code})`, p.actor);
  return { item: mapCustomer(rows[0]), duplicate: false };
}));

app.put('/api/customers/:id', requireAnyModule(['customers']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body;
  const cleanMobile = p.mobile !== undefined ? validatePhone10(p.mobile, 'Mobile number') : undefined;
  const cleanWhatsapp = p.whatsapp !== undefined ? validatePhone10(p.whatsapp, 'WhatsApp number') : undefined;
  const cleanEmail = p.email !== undefined ? validateEmail(p.email, false, 'Email') : undefined;
  const gstVal = p.gstNumber !== undefined ? String(p.gstNumber || '').trim().toUpperCase() : p.gstin !== undefined ? String(p.gstin || '').trim().toUpperCase() : undefined;
  const { rows } = await client.query(
    `UPDATE customers SET
      company_name = COALESCE($1, company_name),
      contact_person = COALESCE($2, contact_person),
      mobile = COALESCE($3, mobile),
      whatsapp = COALESCE($4, whatsapp),
      email = COALESCE($5, email),
      address = COALESCE($6, address),
      gst_number = COALESCE($7, gst_number),
      state = COALESCE($8, state),
      notes = COALESCE($9, notes),
      legal_name = COALESCE($10, legal_name),
      trade_name = COALESCE($11, trade_name),
      registration_status = COALESCE($12, registration_status),
      registration_type = COALESCE($13, registration_type),
      registration_date = COALESCE($14, registration_date),
      business_address = COALESCE($15, business_address),
      state_code = COALESCE($16, state_code),
      last_gst_verified_at = COALESCE($17, last_gst_verified_at),
      gst_details = COALESCE($18, gst_details)
     WHERE id = $19 RETURNING *`,
    [
      p.companyName,
      p.contactPerson,
      cleanMobile,
      cleanWhatsapp,
      cleanEmail,
      p.address,
      gstVal,
      p.state,
      p.notes,
      p.legalName,
      p.tradeName,
      p.registrationStatus,
      p.registrationType,
      p.registrationDate,
      p.businessAddress,
      p.stateCode,
      p.lastGstVerifiedAt,
      p.gstDetails !== undefined ? JSON.stringify(p.gstDetails || {}) : undefined,
      id
    ]
  );
  if (!rows[0]) throw Object.assign(new Error('Customer not found'), { statusCode: 404 });
  await writeAudit(client, 'Customers', 'Customer Updated', `Updated customer profile ${id}`, p.actor);
  return { item: mapCustomer(rows[0]) };
}));

app.patch('/api/customers/:id/toggle', requireAnyModule(['customers']), withTx(async (req, client) => {
  const { id } = req.params;
  const { rows } = await client.query(
    `UPDATE customers SET status = CASE WHEN status = 'Active' THEN 'Inactive' ELSE 'Active' END WHERE id = $1 RETURNING *`,
    [id]
  );
  if (!rows[0]) throw Object.assign(new Error('Customer not found'), { statusCode: 404 });
  await writeAudit(client, 'Customers', 'Customer Status', `Toggled status for ${id}`, req.body?.actor);
  return { item: mapCustomer(rows[0]) };
}));

// Quotations
app.post('/api/quotations', requireAnyModule(['quotations']), withTx(async (req, client) => {
  const p = req.body || {};
  const qNum = await nextCode(client, 'QTN-2026-', 'quotations', 'quotation_number');
  const partName = String(p.partName || '').trim() || 'Untitled Draft Quotation';
  const { rows } = await client.query(
    `INSERT INTO quotations (id, quotation_number, date, customer_id, site_name, business_line, part_name, drawing_number, material_grade, quantity, rate, discount_percent, gst_rate, valid_until, status, converted_job_id, terms, items)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, '', $15, $16) RETURNING *`,
    [
      qNum,
      todayISO(),
      nullableId(p.customerId),
      p.siteName || '',
      p.businessLine || 'Commercial HVAC Project',
      partName,
      p.drawingNumber || '',
      p.materialGrade || '',
      toNum(p.quantity, 1),
      toNum(p.rate, 0),
      toNum(p.discountPercent, 0),
      toNum(p.gstRate, 18),
      p.validUntil || '',
      p.status || 'Sent',
      p.terms || '',
      JSON.stringify(Array.isArray(p.items) ? p.items : [])
    ]
  );
  await writeAudit(client, 'Quotations', p.status === 'Draft' ? 'Draft Saved' : 'Quotation Created', `Created ${qNum} for ${partName}`, p.actor);
  return { item: mapQuotation(rows[0]) };
}));

const ALLOWED_QUOTE_STATUSES = new Set(['Draft', 'Sent', 'Approved', 'Converted', 'Rejected']);
app.patch('/api/quotations/:id/status', requireAnyModule(['quotations']), withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body || {};
  if (!ALLOWED_QUOTE_STATUSES.has(status)) {
    throw Object.assign(new Error('Invalid quotation status.'), { statusCode: 400 });
  }
  const { rows } = await client.query('UPDATE quotations SET status = $1 WHERE id = $2 RETURNING *', [status, id]);
  if (!rows[0]) throw Object.assign(new Error('Quotation not found'), { statusCode: 404 });
  await writeAudit(client, 'Quotations', 'Status Updated', `${id} marked ${status}`, actor);
  return { item: mapQuotation(rows[0]) };
}));

app.put('/api/quotations/:id', requireAnyModule(['quotations']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body;
  const existingRes = await client.query('SELECT * FROM quotations WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Quotation not found'), { statusCode: 404 });

  const { rows } = await client.query(
    `UPDATE quotations SET
      customer_id = $1,
      site_name = $2,
      business_line = $3,
      part_name = $4,
      drawing_number = $5,
      material_grade = $6,
      quantity = $7,
      rate = $8,
      discount_percent = $9,
      gst_rate = $10,
      valid_until = $11,
      status = $12,
      terms = $13,
      items = $14
     WHERE id = $15 RETURNING *`,
    [
      p.customerId === '' ? null : (nullableId(p.customerId) ?? existing.customer_id),
      p.siteName ?? existing.site_name,
      p.businessLine || existing.business_line,
      String(p.partName || '').trim() || existing.part_name || 'Untitled Draft Quotation',
      p.drawingNumber ?? existing.drawing_number,
      p.materialGrade ?? existing.material_grade,
      toNum(p.quantity, Number(existing.quantity || 1)),
      toNum(p.rate, Number(existing.rate || 0)),
      toNum(p.discountPercent, Number(existing.discount_percent || 0)),
      toNum(p.gstRate, Number(existing.gst_rate || 18)),
      p.validUntil ?? existing.valid_until,
      p.status || existing.status,
      p.terms ?? existing.terms,
      JSON.stringify(Array.isArray(p.items) ? p.items : existing.items || []),
      id
    ]
  );
  await writeAudit(client, 'Quotations', 'Quotation Updated', `Updated ${id} (${p.partName || existing.part_name})`, p.actor);
  return { item: mapQuotation(rows[0]) };
}));

app.post('/api/quotations/:id/convert', requireAnyModule(['quotations']), withTx(async (req, client) => {
  const { id } = req.params;
  const { rows } = await client.query('SELECT * FROM quotations WHERE id = $1 FOR UPDATE', [id]);
  const qtn = rows[0];
  if (!qtn) throw Object.assign(new Error('Quotation not found'), { statusCode: 404 });
  if (qtn.converted_job_id) throw Object.assign(new Error(`Already converted to ${qtn.converted_job_id}`), { statusCode: 400 });

  const items = Array.isArray(qtn.items) ? qtn.items : [];
  const gross = items.length > 0
    ? items.reduce((s, it) => s + Number(it.qty || 0) * (Number(it.supplyRate || 0) + Number(it.instaRate || 0) || Number(it.rate || 0)), 0)
    : Number(qtn.quantity || 1) * Number(qtn.rate || 0);
  const totalQty = items.length > 0 ? items.reduce((s, it) => s + Number(it.qty || 0), 0) : Number(qtn.quantity || 1);
  const effTotal = Math.round(gross * (1 - Number(qtn.discount_percent || 0) / 100));
  const perUnitRate = Math.round(effTotal / Math.max(1, totalQty));

  const jobNum = await nextCode(client, 'JOB-2026-', 'jobs', 'job_number');
  const ops = [
    'Stage 1: Site Survey & Piping Layout',
    'Stage 2: Material Delivery & Mounting',
    'Stage 3: Pressure Test & Vacuuming',
    'Stage 4: Commissioning & Handover'
  ];
  const jobRes = await client.query(
    `INSERT INTO jobs (id, job_number, customer_id, customer_po_number, business_line, part_name, drawing_number, drawing_revision, part_description, material_grade, raw_material_size, site_location, quantity, completed_qty, rejected_qty, machine_id, operations, rate_per_piece, estimated_cost_per_piece, estimated_machining_time_hrs, start_date, expected_delivery_date, actual_completion_date, priority, status, special_instructions, attachments, quotation_id)
     VALUES ($1, $1, $2, $3, $4, $5, $6, 'Rev A', $7, $8, $9, $10, $11, 0, 0, '', $12, $13, $14, $15, $16, '2026-12-28', '', 'Normal', 'PO Received', $17, '[]'::jsonb, $18) RETURNING *`,
    [
      jobNum,
      qtn.customer_id,
      `PO-${qtn.quotation_number}`,
      qtn.business_line || 'Commercial HVAC Project',
      qtn.part_name,
      qtn.drawing_number || 'HVAC-SITE-BOQ',
      `Converted from ${qtn.quotation_number}`,
      qtn.material_grade || 'HVAC Equipment & Piping',
      `${totalQty} BOQ Line Units`,
      qtn.site_name || '',
      totalQty,
      JSON.stringify(ops),
      perUnitRate,
      Math.round(perUnitRate * 0.72),
      Math.max(12, totalQty * 4),
      todayISO(),
      qtn.terms || '',
      qtn.id
    ]
  );

  await client.query(`UPDATE quotations SET status = 'Converted', converted_job_id = $1 WHERE id = $2`, [jobNum, id]);
  await writeAudit(client, 'Quotations', 'Converted to Project', `Converted ${id} → ${jobNum}`, req.body?.actor);
  return { job: mapJob(jobRes.rows[0]) };
}));

// Projects / Jobs
app.post('/api/jobs', requireAnyModule(['jobs']), withTx(async (req, client) => {
  const p = req.body || {};
  const partName = String(p.partName || '').trim();
  if (!partName) {
    throw Object.assign(new Error('Project / HVAC work title is required.'), { statusCode: 400 });
  }
  const jobNum = await nextCode(client, 'JOB-2026-', 'jobs', 'job_number');
  const { rows } = await client.query(
    `INSERT INTO jobs (id, job_number, customer_id, customer_po_number, business_line, part_name, drawing_number, drawing_revision, part_description, material_grade, raw_material_size, site_location, quantity, completed_qty, rejected_qty, machine_id, operations, rate_per_piece, estimated_cost_per_piece, estimated_machining_time_hrs, start_date, expected_delivery_date, actual_completion_date, priority, status, special_instructions, attachments, quotation_id, assigned_technician, assigned_technician_id)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, 0, $13, $14, $15, $16, $17, $18, $19, '', $20, $21, $22, $23, $24, $25, $26) RETURNING *`,
    [
      jobNum,
      nullableId(p.customerId),
      p.customerPoNumber || '',
      p.businessLine || 'Commercial HVAC Project',
      partName,
      p.drawingNumber || '',
      p.drawingRevision || 'Rev A',
      p.partDescription || '',
      p.materialGrade || '',
      p.rawMaterialSize || '',
      p.siteLocation || '',
      toNum(p.quantity, 1),
      p.machineId || '',
      JSON.stringify(Array.isArray(p.operations) ? p.operations : []),
      toNum(p.ratePerPiece, 0),
      toNum(p.estimatedCostPerPiece, 0),
      toNum(p.estimatedMachiningTimeHrs, 0),
      p.startDate || todayISO(),
      p.expectedDeliveryDate || '',
      p.priority || 'Normal',
      p.status || 'PO Received',
      p.specialInstructions || '',
      JSON.stringify(Array.isArray(p.attachments) ? p.attachments : []),
      p.quotationId || '',
      String(p.assignedTechnician || '').trim(),
      String(p.assignedTechnicianId || '').trim()
    ]
  );
  await writeAudit(client, 'Projects & Jobs', 'Job Created', `Created ${jobNum} (${partName})`, p.actor);
  return { item: mapJob(rows[0]) };
}));

app.patch('/api/jobs/:id', requireAnyModule(['jobs']), withTx(async (req, client) => {
  const { id } = req.params;
  const u = req.body || {};
  const existingRes = await client.query('SELECT * FROM jobs WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Job not found'), { statusCode: 404 });

  const nextStatus = u.status ?? existing.status;
  const nextActualDate =
    nextStatus === 'Completed' && !existing.actual_completion_date
      ? todayISO()
      : existing.actual_completion_date || '';
  const nextAssignedTechnician =
    u.assignedTechnician !== undefined
      ? String(u.assignedTechnician || '').trim()
      : existing.assigned_technician || '';
  const nextAssignedTechnicianId =
    u.assignedTechnicianId !== undefined
      ? String(u.assignedTechnicianId || '').trim()
      : existing.assigned_technician_id || '';

  const { rows } = await client.query(
    `UPDATE jobs SET
      status = $1,
      actual_completion_date = $2,
      assigned_technician = $3,
      assigned_technician_id = $4
     WHERE id = $5 RETURNING *`,
    [nextStatus, nextActualDate, nextAssignedTechnician, nextAssignedTechnicianId, id]
  );
  const auditChanges = [
    u.status ? `Status → ${u.status}` : '',
    u.assignedTechnician !== undefined ? `Technician → ${nextAssignedTechnician || 'Unassigned'}` : ''
  ]
    .filter(Boolean)
    .join(', ');
  await writeAudit(client, 'Projects & Jobs', 'Job Updated', `Updated ${id}${auditChanges ? ` (${auditChanges})` : ''}`, u.actor);
  return { item: mapJob(rows[0]) };
}));

app.delete('/api/jobs/:id', requireAnyModule(['jobs']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM jobs WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Job not found'), { statusCode: 404 });

  await client.query(
    `UPDATE dispatches
     SET job_reference = CASE WHEN COALESCE(job_reference, '') = '' THEN $2 ELSE job_reference END
     WHERE job_id = $1`,
    [id, existing.job_number || id]
  );
  await client.query('DELETE FROM jobs WHERE id = $1', [id]);
  await client.query(
    `UPDATE quotations
     SET converted_job_id = '',
         status = CASE WHEN status = 'Converted' THEN 'Approved' ELSE status END
     WHERE converted_job_id = $1`,
    [id]
  );
  await writeAudit(
    client,
    'Projects & Jobs',
    'Job Deleted',
    `Deleted ${existing.job_number || id} (${existing.part_name || ''})`,
    req.body?.actor
  );
  return { ok: true, id };
}));

// Site Work Logs
app.post('/api/site-logs', requireAnyModule(['production']), withTx(async (req, client) => {
  const p = req.body || {};
  const jobInput = requireId(p.jobId, 'Project / Job');
  const jobRes = await client.query('SELECT * FROM jobs WHERE id = $1 OR job_number = $1', [jobInput]);
  const matchedJob = jobRes.rows[0] || null;
  const linkedJobId = matchedJob ? matchedJob.id : null;
  const jobReference = matchedJob ? '' : jobInput;

  const id = await nextCode(client, 'SIT-', 'site_logs', 'id');
  const completedQty = toNum(p.completedQty, 0);
  const rejectedQty = toNum(p.rejectedQty, 0);
  const { rows } = await client.query(
    `INSERT INTO site_logs (id, date, job_id, job_reference, machine_id, operator_name, shift, planned_qty, completed_qty, rejected_qty, production_time_hrs, downtime_hrs, downtime_reason, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
    [
      id,
      todayISO(),
      linkedJobId,
      jobReference,
      p.machineId || '',
      String(p.operatorName || '').trim(),
      p.shift || 'Day Shift',
      toNum(p.plannedQty, 0),
      completedQty,
      rejectedQty,
      toNum(p.productionTimeHrs, 0),
      toNum(p.downtimeHrs, 0),
      p.downtimeReason || '',
      p.notes || ''
    ]
  );

  let updatedJob = null;
  if (matchedJob) {
    const j = matchedJob;
    const newCompleted = Math.min(Number(j.quantity), Number(j.completed_qty || 0) + completedQty);
    const newRejected = Number(j.rejected_qty || 0) + rejectedQty;
    let nextStatus = j.status;
    if (['PO Received', 'Material Pending', 'Site Survey'].includes(j.status)) nextStatus = 'Work in Progress';
    if (newCompleted >= Number(j.quantity) && nextStatus === 'Work in Progress') nextStatus = 'Completed';
    const upd = await client.query(
      `UPDATE jobs SET completed_qty = $1, rejected_qty = $2, status = $3, actual_completion_date = CASE WHEN $3 = 'Completed' AND actual_completion_date = '' THEN $4 ELSE actual_completion_date END WHERE id = $5 RETURNING *`,
      [newCompleted, newRejected, nextStatus, todayISO(), j.id]
    );
    updatedJob = mapJob(upd.rows[0]);
  }

  await writeAudit(client, 'Site Work', 'Site Log Saved', `${jobInput}: +${completedQty} completed (${p.operatorName})`, p.actor);
  return { item: mapSiteLog(rows[0]), updatedJob };
}));

app.put('/api/site-logs/:id', requireAnyModule(['production']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM site_logs WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Site work entry not found'), { statusCode: 404 });

  const jobInput = requireId(p.jobId, 'Project / Job');
  const jobRes = await client.query('SELECT * FROM jobs WHERE id = $1 OR job_number = $1', [jobInput]);
  const matchedJob = jobRes.rows[0] || null;
  const linkedJobId = matchedJob ? matchedJob.id : null;
  const jobReference = matchedJob ? '' : jobInput;

  const completedQty = toNum(p.completedQty, 0);
  const rejectedQty = toNum(p.rejectedQty, 0);

  const { rows } = await client.query(
    `UPDATE site_logs SET
      job_id = $1,
      job_reference = $2,
      machine_id = $3,
      operator_name = $4,
      shift = $5,
      planned_qty = $6,
      completed_qty = $7,
      rejected_qty = $8,
      production_time_hrs = $9,
      downtime_hrs = $10,
      downtime_reason = $11,
      notes = $12
     WHERE id = $13 RETURNING *`,
    [
      linkedJobId,
      jobReference,
      p.machineId ?? existing.machine_id ?? '',
      String(p.operatorName ?? existing.operator_name ?? '').trim(),
      p.shift || existing.shift || 'Day Shift',
      toNum(p.plannedQty, Number(existing.planned_qty || 0)),
      completedQty,
      rejectedQty,
      toNum(p.productionTimeHrs, Number(existing.production_time_hrs || 0)),
      toNum(p.downtimeHrs, Number(existing.downtime_hrs || 0)),
      p.downtimeReason ?? existing.downtime_reason ?? '',
      p.notes ?? existing.notes ?? '',
      id
    ]
  );

  const updatedJobs = [];
  const oldCompleted = Number(existing.completed_qty || 0);
  const oldRejected = Number(existing.rejected_qty || 0);

  if (existing.job_id && existing.job_id === linkedJobId && matchedJob) {
    const nextComp = Math.max(0, Math.min(Number(matchedJob.quantity), Number(matchedJob.completed_qty || 0) + (completedQty - oldCompleted)));
    const nextRej = Math.max(0, Number(matchedJob.rejected_qty || 0) + (rejectedQty - oldRejected));
    let nextStatus = matchedJob.status;
    if (nextComp >= Number(matchedJob.quantity) && nextStatus === 'Work in Progress') nextStatus = 'Completed';
    const upd = await client.query(
      `UPDATE jobs SET completed_qty = $1, rejected_qty = $2, status = $3, actual_completion_date = CASE WHEN $3 = 'Completed' AND actual_completion_date = '' THEN $4 ELSE actual_completion_date END WHERE id = $5 RETURNING *`,
      [nextComp, nextRej, nextStatus, todayISO(), matchedJob.id]
    );
    if (upd.rows[0]) updatedJobs.push(mapJob(upd.rows[0]));
  } else {
    if (existing.job_id) {
      const oldJobRes = await client.query('SELECT * FROM jobs WHERE id = $1', [existing.job_id]);
      if (oldJobRes.rows[0]) {
        const oj = oldJobRes.rows[0];
        const updOld = await client.query(
          'UPDATE jobs SET completed_qty = GREATEST(0, completed_qty - $1), rejected_qty = GREATEST(0, rejected_qty - $2) WHERE id = $3 RETURNING *',
          [oldCompleted, oldRejected, oj.id]
        );
        if (updOld.rows[0]) updatedJobs.push(mapJob(updOld.rows[0]));
      }
    }
    if (matchedJob) {
      const nextComp = Math.min(Number(matchedJob.quantity), Number(matchedJob.completed_qty || 0) + completedQty);
      const nextRej = Number(matchedJob.rejected_qty || 0) + rejectedQty;
      let nextStatus = matchedJob.status;
      if (['PO Received', 'Material Pending', 'Site Survey'].includes(nextStatus)) nextStatus = 'Work in Progress';
      if (nextComp >= Number(matchedJob.quantity) && nextStatus === 'Work in Progress') nextStatus = 'Completed';
      const updNew = await client.query(
        `UPDATE jobs SET completed_qty = $1, rejected_qty = $2, status = $3, actual_completion_date = CASE WHEN $3 = 'Completed' AND actual_completion_date = '' THEN $4 ELSE actual_completion_date END WHERE id = $5 RETURNING *`,
        [nextComp, nextRej, nextStatus, todayISO(), matchedJob.id]
      );
      if (updNew.rows[0]) updatedJobs.push(mapJob(updNew.rows[0]));
    }
  }

  await writeAudit(client, 'Site Work', 'Site Log Updated', `Updated ${id} (${jobInput})`, p.actor);
  return { item: mapSiteLog(rows[0]), updatedJobs };
}));

// AMC & Service Contracts
app.post('/api/amc', requireAnyModule(['machines']), withTx(async (req, client) => {
  const p = req.body || {};
  const siteName = String(p.siteName || '').trim();
  if (!siteName) {
    throw Object.assign(new Error('Site / building name is required.'), { statusCode: 400 });
  }
  const id = await nextCode(client, 'AMC-', 'amc_contracts', 'id');
  const contractNumber = await nextCode(client, 'AMC-2026-', 'amc_contracts', 'contract_number');
  const planned = p.frequency === 'Monthly' ? 12 : p.frequency === 'Bi-Monthly' ? 6 : 4;
  const { rows } = await client.query(
    `INSERT INTO amc_contracts (id, contract_number, customer_id, site_name, equipment_type, capacity_summary, contract_type, frequency, annual_value, start_date, end_date, next_service_date, visits_completed, visits_planned, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13, $14) RETURNING *`,
    [
      id,
      contractNumber,
      nullableId(p.customerId),
      siteName,
      p.equipmentType || '',
      p.capacitySummary || '',
      p.contractType || 'Comprehensive',
      p.frequency || 'Quarterly',
      toNum(p.annualValue, 0),
      p.startDate || todayISO(),
      p.endDate || '',
      p.nextServiceDate || '',
      planned,
      p.status || 'Active'
    ]
  );
  await writeAudit(client, 'AMC & Service', 'Contract Added', `Registered ${contractNumber} (${siteName})`, p.actor);
  return { item: mapAmc(rows[0]) };
}));

const ALLOWED_AMC_STATUSES = new Set(['Active', 'PM Due', 'Breakdown Call', 'Expired']);
app.patch('/api/amc/:id/status', requireAnyModule(['machines']), withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body || {};
  if (!ALLOWED_AMC_STATUSES.has(status)) {
    throw Object.assign(new Error('Invalid AMC status.'), { statusCode: 400 });
  }
  const { rows } = await client.query('UPDATE amc_contracts SET status = $1 WHERE id = $2 RETURNING *', [status, id]);
  if (!rows[0]) throw Object.assign(new Error('AMC Contract not found'), { statusCode: 404 });
  await writeAudit(client, 'AMC & Service', 'Status Changed', `AMC ${id} → ${status}`, actor);
  return { item: mapAmc(rows[0]) };
}));

app.post('/api/service-logs', requireAnyModule(['machines']), withTx(async (req, client) => {
  const p = req.body || {};
  const contractId = requireId(p.contractId, 'AMC Contract');
  const amcCheck = await client.query('SELECT id FROM amc_contracts WHERE id = $1', [contractId]);
  if (!amcCheck.rows[0]) throw Object.assign(new Error('AMC Contract not found.'), { statusCode: 404 });

  const id = await nextCode(client, 'SRV-', 'service_logs', 'id');
  const cost = toNum(p.cost, 0);
  const { rows } = await client.query(
    `INSERT INTO service_logs (id, date, contract_id, type, description, technician, cost, downtime_hours, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [id, todayISO(), contractId, p.type || 'Preventive Maintenance', p.description || '', p.technician || '', cost, toNum(p.downtimeHours, 0), p.status || 'Scheduled']
  );

  if (p.type === 'Breakdown') {
    await client.query(`UPDATE amc_contracts SET status = 'Breakdown Call' WHERE id = $1`, [contractId]);
  } else if (p.status === 'Scheduled') {
    await client.query(`UPDATE amc_contracts SET status = 'PM Due' WHERE id = $1`, [contractId]);
  } else if (p.status === 'Completed') {
    await client.query(
      `UPDATE amc_contracts SET status = 'Active', visits_completed = LEAST(visits_planned, visits_completed + 1) WHERE id = $1`,
      [contractId]
    );
  }

  let expense = null;
  if (cost > 0) {
    const expId = await nextCode(client, 'EXP-', 'expenses', 'id');
    const expRes = await client.query(
      `INSERT INTO expenses (id, date, category, description, amount, vendor, job_id)
       VALUES ($1, $2, 'Tools & Refrigerant', $3, $4, $5, '') RETURNING *`,
      [expId, todayISO(), `${contractId} - ${p.description || ''}`, cost, p.technician || 'AB Enterprise Service Team']
    );
    expense = mapExpense(expRes.rows[0]);
  }

  const amcRes = await client.query('SELECT * FROM amc_contracts WHERE id = $1', [contractId]);
  await writeAudit(client, 'AMC & Service', `${p.type} Logged`, `${contractId}: ${p.description || ''}`, p.actor);
  return { item: mapServiceLog(rows[0]), updatedAmc: amcRes.rows[0] ? mapAmc(amcRes.rows[0]) : null, expense };
}));

app.patch('/api/service-logs/:id/complete', requireAnyModule(['machines']), withTx(async (req, client) => {
  const { id } = req.params;
  const { rows } = await client.query(`UPDATE service_logs SET status = 'Completed' WHERE id = $1 RETURNING *`, [id]);
  if (!rows[0]) throw Object.assign(new Error('Service log not found'), { statusCode: 404 });
  const srv = rows[0];
  let updatedAmc = null;
  if (srv.contract_id) {
    const inc = srv.type === 'Preventive Maintenance' ? 1 : 0;
    const amcRes = await client.query(
      `UPDATE amc_contracts SET status = 'Active', visits_completed = LEAST(visits_planned, visits_completed + $1) WHERE id = $2 RETURNING *`,
      [inc, srv.contract_id]
    );
    if (amcRes.rows[0]) updatedAmc = mapAmc(amcRes.rows[0]);
  }
  await writeAudit(client, 'AMC & Service', 'Service Completed', `Completed ${id}`, req.body?.actor);
  return { item: mapServiceLog(srv), updatedAmc };
}));

function normalizeServiceInvoiceItems(rawItems) {
  const list = Array.isArray(rawItems) ? rawItems : [];
  if (list.length === 0) {
    throw Object.assign(new Error('Please add at least one machine / service line item.'), { statusCode: 400 });
  }
  return list.map((it, idx) => {
    const mcDetail = String(it.mcDetail || it.description || it.itemName || '').trim();
    if (!mcDetail) {
      throw Object.assign(new Error(`Row #${idx + 1}: M/C Detail is required.`), { statusCode: 400 });
    }
    const qty = requirePositiveNum(it.qty ?? it.quantity, `Row #${idx + 1} quantity`);
    const rate = toNum(it.rate ?? it.unitPrice, 0);
    if (!Number.isFinite(rate) || rate < 0) {
      throw Object.assign(new Error(`Row #${idx + 1}: rate cannot be negative.`), { statusCode: 400 });
    }
    return {
      mcDetail,
      serialMake: String(it.serialMake || it.serialNo || it.make || '').trim(),
      qty,
      rate
    };
  });
}

const ALLOWED_SERVICE_INV_STATUSES = new Set(['Draft', 'Sent', 'Accepted', 'Paid']);

app.post('/api/service-invoices', requireAnyModule(['machines']), withTx(async (req, client) => {
  const p = req.body || {};
  const customerId = nullableId(p.customerId);
  const customerName = String(p.customerName || '').trim();
  if (!customerId && !customerName) {
    throw Object.assign(new Error('Please select or enter a customer name (TO).'), { statusCode: 400 });
  }
  const cleanItems = normalizeServiceInvoiceItems(p.items);
  const signatoryMobile = validatePhone10(p.signatoryMobile, 'Signatory mobile');
  const invNum = await nextCode(client, 'SRV-INV-2026-', 'service_invoices', 'invoice_number');
  const status = ALLOWED_SERVICE_INV_STATUSES.has(p.status) ? p.status : 'Sent';
  const gstRate = toNum(p.gstRate, 0);

  const { rows } = await client.query(
    `INSERT INTO service_invoices
      (id, invoice_number, date, amc_id, customer_id, customer_name, location, address, gstin, kind_attn, subject, intro_text, contract_covers, routine_covers, exclusions, period_from, period_to, closing_note, signatory_name, signatory_mobile, gst_rate, status, items)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) RETURNING *`,
    [
      invNum,
      p.date || todayISO(),
      nullableId(p.amcId),
      customerId,
      customerName,
      String(p.location || '').trim(),
      String(p.address || '').trim(),
      String(p.gstin || '').trim().toUpperCase(),
      String(p.kindAttn || '').trim(),
      String(p.subject || '').trim(),
      String(p.introText || '').trim(),
      String(p.contractCovers || '').trim(),
      String(p.routineCovers || '').trim(),
      String(p.exclusions || '').trim(),
      String(p.periodFrom || '').trim(),
      String(p.periodTo || '').trim(),
      String(p.closingNote || '').trim(),
      String(p.signatoryName || 'Akshay Barot').trim() || 'Akshay Barot',
      signatoryMobile || '7383172631',
      gstRate,
      status,
      JSON.stringify(cleanItems)
    ]
  );
  await writeAudit(client, 'AMC & Service', 'Service Invoice Created', `Created ${invNum} (${cleanItems.length} rows)`, p.actor);
  return { item: mapServiceInvoice(rows[0]) };
}));

app.put('/api/service-invoices/:id', requireAnyModule(['machines']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM service_invoices WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Service invoice not found'), { statusCode: 404 });

  const customerId = p.customerId !== undefined ? nullableId(p.customerId) : existing.customer_id;
  const customerName = p.customerName !== undefined ? String(p.customerName || '').trim() : existing.customer_name;
  if (!customerId && !customerName) {
    throw Object.assign(new Error('Please select or enter a customer name (TO).'), { statusCode: 400 });
  }
  const cleanItems = normalizeServiceInvoiceItems(p.items !== undefined ? p.items : existing.items);
  const signatoryMobile =
    p.signatoryMobile !== undefined
      ? validatePhone10(p.signatoryMobile, 'Signatory mobile')
      : existing.signatory_mobile;
  const status = ALLOWED_SERVICE_INV_STATUSES.has(p.status) ? p.status : existing.status;
  const gstRate = toNum(p.gstRate, Number(existing.gst_rate ?? 0));

  const { rows } = await client.query(
    `UPDATE service_invoices SET
      date = $1,
      amc_id = $2,
      customer_id = $3,
      customer_name = $4,
      location = $5,
      address = $6,
      gstin = $7,
      kind_attn = $8,
      subject = $9,
      intro_text = $10,
      contract_covers = $11,
      routine_covers = $12,
      exclusions = $13,
      period_from = $14,
      period_to = $15,
      closing_note = $16,
      signatory_name = $17,
      signatory_mobile = $18,
      gst_rate = $19,
      status = $20,
      items = $21
     WHERE id = $22 RETURNING *`,
    [
      p.date !== undefined ? String(p.date || existing.date) : existing.date,
      p.amcId !== undefined ? nullableId(p.amcId) : existing.amc_id,
      customerId,
      customerName,
      p.location !== undefined ? String(p.location || '').trim() : existing.location,
      p.address !== undefined ? String(p.address || '').trim() : existing.address,
      p.gstin !== undefined ? String(p.gstin || '').trim().toUpperCase() : existing.gstin,
      p.kindAttn !== undefined ? String(p.kindAttn || '').trim() : existing.kind_attn,
      p.subject !== undefined ? String(p.subject || '').trim() : existing.subject,
      p.introText !== undefined ? String(p.introText || '').trim() : existing.intro_text,
      p.contractCovers !== undefined ? String(p.contractCovers || '').trim() : existing.contract_covers,
      p.routineCovers !== undefined ? String(p.routineCovers || '').trim() : existing.routine_covers,
      p.exclusions !== undefined ? String(p.exclusions || '').trim() : existing.exclusions,
      p.periodFrom !== undefined ? String(p.periodFrom || '').trim() : existing.period_from,
      p.periodTo !== undefined ? String(p.periodTo || '').trim() : existing.period_to,
      p.closingNote !== undefined ? String(p.closingNote || '').trim() : existing.closing_note,
      p.signatoryName !== undefined ? String(p.signatoryName || 'Akshay Barot').trim() : existing.signatory_name,
      signatoryMobile || existing.signatory_mobile,
      gstRate,
      status,
      JSON.stringify(cleanItems),
      id
    ]
  );
  await writeAudit(client, 'AMC & Service', 'Service Invoice Updated', `Updated ${existing.invoice_number}`, p.actor);
  return { item: mapServiceInvoice(rows[0]) };
}));

app.patch('/api/service-invoices/:id/status', requireAnyModule(['machines']), withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body || {};
  if (!ALLOWED_SERVICE_INV_STATUSES.has(status)) {
    throw Object.assign(new Error('Invalid service invoice status.'), { statusCode: 400 });
  }
  const { rows } = await client.query(
    'UPDATE service_invoices SET status = $1 WHERE id = $2 RETURNING *',
    [status, id]
  );
  if (!rows[0]) throw Object.assign(new Error('Service invoice not found'), { statusCode: 404 });
  await writeAudit(client, 'AMC & Service', 'Service Invoice Status', `${rows[0].invoice_number} marked ${status}`, actor);
  return { item: mapServiceInvoice(rows[0]) };
}));

app.delete('/api/service-invoices/:id', requireAnyModule(['machines']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM service_invoices WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Service invoice not found'), { statusCode: 404 });
  await client.query('DELETE FROM service_invoices WHERE id = $1', [id]);
  await writeAudit(client, 'AMC & Service', 'Service Invoice Deleted', `Deleted ${existing.invoice_number}`, req.body?.actor);
  return { ok: true, id };
}));

// Materials & Stock Transactions
app.post('/api/materials', requireAnyModule(['materials', 'suppliers']), withTx(async (req, client) => {
  const p = req.body || {};
  const name = String(p.name || '').trim();
  if (!name) throw Object.assign(new Error('Material name is required.'), { statusCode: 400 });
  const id = await nextCode(client, 'MAT-', 'materials', 'id');
  const qty = toNum(p.stockQty, 0);
  const price = toNum(p.purchasePrice, 0);
  const { rows } = await client.query(
    `INSERT INTO materials (id, name, grade, size, stock_qty, uom, purchase_price, supplier_id, min_stock_level)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [id, name, p.grade || '', p.size || '', qty, p.uom || 'Nos', price, nullableId(p.supplierId), toNum(p.minStockLevel, 0)]
  );
  let stockTx = null;
  if (qty > 0) {
    const txId = await nextCode(client, 'STK-', 'stock_transactions', 'id');
    const txRes = await client.query(
      `INSERT INTO stock_transactions (id, date, type, material_id, job_id, quantity, scrap_qty, unit_cost, reference, notes)
       VALUES ($1, $2, 'Inward', $3, '', $4, 0, $5, 'OPENING-STK', 'Opening stock via HVAC Material Master') RETURNING *`,
      [txId, todayISO(), id, qty, price]
    );
    stockTx = mapStockTx(txRes.rows[0]);
  }
  await writeAudit(client, 'HVAC Materials', 'Material Added', `Added ${name} (${p.size || ''})`, p.actor);
  return { item: mapMaterial(rows[0]), stockTx };
}));

const ALLOWED_STOCK_TX_TYPES = new Set(['Inward', 'Issue to Job', 'Outward']);
app.post('/api/stock-transactions', requireAnyModule(['materials', 'suppliers']), withTx(async (req, client) => {
  const p = req.body || {};
  if (!ALLOWED_STOCK_TX_TYPES.has(p.type)) {
    throw Object.assign(new Error('Invalid stock transaction type.'), { statusCode: 400 });
  }
  const materialId = requireId(p.materialId, 'Material');
  const matRes = await client.query('SELECT * FROM materials WHERE id = $1 FOR UPDATE', [materialId]);
  const mat = matRes.rows[0];
  if (!mat) throw Object.assign(new Error('Material not found'), { statusCode: 404 });

  const qty = toNum(p.quantity, 0);
  const scrapQty = toNum(p.scrapQty, 0);
  if (qty <= 0) throw Object.assign(new Error('Quantity must be greater than zero.'), { statusCode: 400 });
  if (scrapQty < 0) throw Object.assign(new Error('Scrap quantity cannot be negative.'), { statusCode: 400 });
  if (p.type !== 'Inward' && qty > Number(mat.stock_qty)) {
    throw Object.assign(new Error(`Insufficient stock for ${mat.name}. Available: ${mat.stock_qty} ${mat.uom}`), { statusCode: 400 });
  }

  const id = await nextCode(client, 'STK-', 'stock_transactions', 'id');
  const txRes = await client.query(
    `INSERT INTO stock_transactions (id, date, type, material_id, job_id, quantity, scrap_qty, unit_cost, reference, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [id, todayISO(), p.type, materialId, p.jobId || '', qty, toNum(p.scrapQty, 0), Number(mat.purchase_price), p.reference || '', p.notes || '']
  );

  const delta = p.type === 'Inward' ? qty : -qty;
  const updMat = await client.query(
    'UPDATE materials SET stock_qty = GREATEST(0, stock_qty + $1) WHERE id = $2 RETURNING *',
    [delta, materialId]
  );

  await writeAudit(client, 'Inventory', `Stock ${p.type}`, `${qty} ${mat.uom} of ${mat.name}`, p.actor);
  return { item: mapStockTx(txRes.rows[0]), updatedMaterial: mapMaterial(updMat.rows[0]) };
}));

// Tools & Refrigerant
app.post('/api/tooling', requireAnyModule(['tooling']), withTx(async (req, client) => {
  const p = req.body || {};
  const name = String(p.name || '').trim();
  if (!name) throw Object.assign(new Error('Tool / Refrigerant name is required.'), { statusCode: 400 });
  const id = await nextCode(client, 'TOL-', 'tooling', 'id');
  const { rows } = await client.query(
    `INSERT INTO tooling (id, name, category, spec, stock_qty, uom, unit_cost, min_stock)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [id, name, p.category || '', p.spec || '', toNum(p.stockQty, 0), p.uom || 'Nos', toNum(p.unitCost, 0), toNum(p.minStock, 0)]
  );
  await writeAudit(client, 'Tools & Refrigerant', 'Item Added', `Added ${name} (${id})`, p.actor);
  return { item: mapTooling(rows[0]) };
}));

const ALLOWED_TOOLING_TX_TYPES = new Set(['Purchase', 'Issue to Job']);
app.post('/api/tooling-logs', requireAnyModule(['tooling']), withTx(async (req, client) => {
  const p = req.body || {};
  if (!ALLOWED_TOOLING_TX_TYPES.has(p.type)) {
    throw Object.assign(new Error('Invalid tooling transaction type.'), { statusCode: 400 });
  }
  const toolingId = requireId(p.toolingId, 'Tool / Refrigerant item');
  const tRes = await client.query('SELECT * FROM tooling WHERE id = $1 FOR UPDATE', [toolingId]);
  const tool = tRes.rows[0];
  if (!tool) throw Object.assign(new Error('Item not found'), { statusCode: 404 });
  const qty = toNum(p.quantity, 0);
  if (qty <= 0) throw Object.assign(new Error('Quantity must be greater than zero.'), { statusCode: 400 });
  if (p.type !== 'Purchase' && qty > Number(tool.stock_qty)) {
    throw Object.assign(new Error(`Insufficient balance (${tool.stock_qty} ${tool.uom} available)`), { statusCode: 400 });
  }
  const id = await nextCode(client, 'TLG-', 'tooling_logs', 'id');
  const logRes = await client.query(
    `INSERT INTO tooling_logs (id, date, type, tooling_id, job_id, machine_id, quantity, unit_cost, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [id, todayISO(), p.type, toolingId, p.jobId || '', p.machineId || '', qty, Number(tool.unit_cost), p.notes || '']
  );
  const delta = p.type === 'Purchase' ? qty : -qty;
  const updTool = await client.query('UPDATE tooling SET stock_qty = GREATEST(0, stock_qty + $1) WHERE id = $2 RETURNING *', [delta, toolingId]);
  await writeAudit(client, 'Tools & Refrigerant', p.type, `${qty} ${tool.uom} of ${tool.name}`, p.actor);
  return { item: mapToolingLog(logRes.rows[0]), updatedTooling: mapTooling(updTool.rows[0]) };
}));

// Suppliers & Purchase Orders
app.post('/api/suppliers', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const p = req.body || {};
  const name = String(p.name || '').trim();
  if (!name) throw Object.assign(new Error('Supplier name is required.'), { statusCode: 400 });
  const cleanPhone = validatePhone10(p.phone, 'Phone number');
  const cleanEmail = validateEmail(p.email, false, 'Email');
  const gstNumber = String(p.gstNumber || p.gstin || '').trim().toUpperCase();
  const id = await nextCode(client, 'SUP-', 'suppliers', 'id');
  const { rows } = await client.query(
    `INSERT INTO suppliers (
      id, name, contact_person, phone, email, gst_number, address, materials_supplied, outstanding_balance,
      legal_name, trade_name, registration_status, registration_type, registration_date, business_address, state_code, last_gst_verified_at, gst_details
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING *`,
    [
      id,
      name,
      p.contactPerson || '',
      cleanPhone,
      cleanEmail,
      gstNumber,
      p.address || '',
      p.materialsSupplied || '',
      p.legalName || '',
      p.tradeName || '',
      p.registrationStatus || '',
      p.registrationType || '',
      p.registrationDate || '',
      p.businessAddress || p.address || '',
      p.stateCode || (gstNumber.length >= 2 ? gstNumber.slice(0, 2) : ''),
      p.lastGstVerifiedAt || '',
      JSON.stringify(p.gstDetails && typeof p.gstDetails === 'object' ? p.gstDetails : {})
    ]
  );
  await writeAudit(client, 'Suppliers', 'Supplier Added', `Registered supplier ${name}`, p.actor);
  return { item: mapSupplier(rows[0]) };
}));

app.put('/api/suppliers/:id', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const cleanPhone = p.phone !== undefined ? validatePhone10(p.phone, 'Phone number') : undefined;
  const cleanEmail = p.email !== undefined ? validateEmail(p.email, false, 'Email') : undefined;
  const gstVal = p.gstNumber !== undefined ? String(p.gstNumber || '').trim().toUpperCase() : p.gstin !== undefined ? String(p.gstin || '').trim().toUpperCase() : undefined;
  const { rows } = await client.query(
    `UPDATE suppliers SET
      name = COALESCE($1, name),
      contact_person = COALESCE($2, contact_person),
      phone = COALESCE($3, phone),
      email = COALESCE($4, email),
      gst_number = COALESCE($5, gst_number),
      address = COALESCE($6, address),
      materials_supplied = COALESCE($7, materials_supplied),
      legal_name = COALESCE($8, legal_name),
      trade_name = COALESCE($9, trade_name),
      registration_status = COALESCE($10, registration_status),
      registration_type = COALESCE($11, registration_type),
      registration_date = COALESCE($12, registration_date),
      business_address = COALESCE($13, business_address),
      state_code = COALESCE($14, state_code),
      last_gst_verified_at = COALESCE($15, last_gst_verified_at),
      gst_details = COALESCE($16, gst_details)
     WHERE id = $17 RETURNING *`,
    [
      p.name,
      p.contactPerson,
      cleanPhone,
      cleanEmail,
      gstVal,
      p.address,
      p.materialsSupplied,
      p.legalName,
      p.tradeName,
      p.registrationStatus,
      p.registrationType,
      p.registrationDate,
      p.businessAddress,
      p.stateCode,
      p.lastGstVerifiedAt,
      p.gstDetails !== undefined ? JSON.stringify(p.gstDetails || {}) : undefined,
      id
    ]
  );
  if (!rows[0]) throw Object.assign(new Error('Supplier not found'), { statusCode: 404 });
  await writeAudit(client, 'Suppliers', 'Supplier Updated', `Updated supplier ${rows[0].name} (${id})`, p.actor);
  return { item: mapSupplier(rows[0]) };
}));

async function resolvePoSupplierAndItems(client, p) {
  let supplierId = nullableId(p.supplierId);
  let supplierName = String(p.supplierName || '').trim();
  let createdSupplier = null;

  if (supplierId) {
    const supCheck = await client.query('SELECT id, name FROM suppliers WHERE id = $1', [supplierId]);
    if (!supCheck.rows[0]) throw Object.assign(new Error('Selected supplier was not found.'), { statusCode: 404 });
    supplierName = supCheck.rows[0].name;
  } else if (supplierName) {
    const existingSup = await client.query(
      'SELECT id, name FROM suppliers WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))',
      [supplierName]
    );
    if (existingSup.rows[0]) {
      supplierId = existingSup.rows[0].id;
      supplierName = existingSup.rows[0].name;
    } else {
      const supId = await nextCode(client, 'SUP-', 'suppliers', 'id');
      const supRes = await client.query(
        `INSERT INTO suppliers (id, name, contact_person, phone, email, gst_number, address, materials_supplied, outstanding_balance)
         VALUES ($1, $2, '', '', '', '', '', '', 0) RETURNING *`,
        [supId, supplierName]
      );
      createdSupplier = mapSupplier(supRes.rows[0]);
      supplierId = createdSupplier.id;
    }
  } else {
    throw Object.assign(new Error('Supplier is required.'), { statusCode: 400 });
  }

  const rawItems = Array.isArray(p.items) && p.items.length > 0
    ? p.items
    : [{ materialId: p.materialId || '', itemName: p.itemName, quantity: p.quantity, unitPrice: p.unitPrice }];
  const items = rawItems
    .map((it) => ({
      materialId: String(it.materialId || '').trim(),
      itemName: String(it.itemName || '').trim(),
      quantity: toNum(it.quantity, 0),
      unitPrice: toNum(it.unitPrice, 0)
    }))
    .filter((it) => it.itemName);

  if (items.length === 0) {
    throw Object.assign(new Error('At least one item description is required.'), { statusCode: 400 });
  }
  for (const it of items) {
    if (it.quantity <= 0) {
      throw Object.assign(new Error(`Quantity must be greater than 0 for "${it.itemName}".`), { statusCode: 400 });
    }
    if (it.unitPrice < 0) {
      throw Object.assign(new Error(`Unit price cannot be negative for "${it.itemName}".`), { statusCode: 400 });
    }
  }

  const totalQty = items.reduce((s, it) => s + it.quantity, 0);
  const totalValue = items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
  const firstItem = items[0];
  const summaryItemName =
    items.length === 1 ? firstItem.itemName : `${firstItem.itemName} + ${items.length - 1} more`;
  const avgUnitPrice = totalQty > 0 ? Math.round((totalValue / totalQty) * 100) / 100 : 0;

  return { supplierId, supplierName, createdSupplier, items, totalQty, totalValue, firstItem, summaryItemName, avgUnitPrice };
}

function getPoItemsList(po) {
  return Array.isArray(po.items) && po.items.length > 0
    ? po.items
    : [{ materialId: po.material_id, itemName: po.item_name, quantity: Number(po.quantity), unitPrice: Number(po.unit_price) }];
}

app.post('/api/purchase-orders', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const p = req.body || {};
  const {
    supplierId,
    supplierName,
    createdSupplier,
    items,
    totalQty,
    firstItem,
    summaryItemName,
    avgUnitPrice
  } = await resolvePoSupplierAndItems(client, p);

  const poNum = await nextCode(client, 'PO-2026-', 'purchase_orders', 'po_number');
  const { rows } = await client.query(
    `INSERT INTO purchase_orders (id, po_number, date, supplier_id, supplier_name, material_id, item_name, quantity, unit_price, items, status)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, 'Ordered') RETURNING *`,
    [poNum, todayISO(), supplierId, supplierName, firstItem.materialId || '', summaryItemName, totalQty, avgUnitPrice, JSON.stringify(items)]
  );
  await writeAudit(client, 'Suppliers', 'PO Issued', `Issued ${poNum} for ${summaryItemName}`, p.actor);
  return { item: mapPo(rows[0]), createdSupplier };
}));

app.put('/api/purchase-orders/:id', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM purchase_orders WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Purchase order not found'), { statusCode: 404 });

  const {
    supplierId,
    supplierName,
    createdSupplier,
    items,
    totalQty,
    totalValue,
    firstItem,
    summaryItemName,
    avgUnitPrice
  } = await resolvePoSupplierAndItems(client, p);

  const { rows } = await client.query(
    `UPDATE purchase_orders SET
      supplier_id = $1,
      supplier_name = $2,
      material_id = $3,
      item_name = $4,
      quantity = $5,
      unit_price = $6,
      items = $7
     WHERE id = $8 RETURNING *`,
    [supplierId, supplierName, firstItem.materialId || '', summaryItemName, totalQty, avgUnitPrice, JSON.stringify(items), id]
  );

  const updatedSuppliers = [];
  const updatedMaterials = [];
  if (existing.status === 'Received') {
    const oldItems = getPoItemsList(existing);
    const oldTotal = oldItems.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);

    if (existing.supplier_id && existing.supplier_id === supplierId) {
      const diff = totalValue - oldTotal;
      if (diff !== 0) {
        const supRes = await client.query(
          'UPDATE suppliers SET outstanding_balance = GREATEST(0, outstanding_balance + $1) WHERE id = $2 RETURNING *',
          [diff, supplierId]
        );
        if (supRes.rows[0]) updatedSuppliers.push(mapSupplier(supRes.rows[0]));
      }
    } else {
      if (existing.supplier_id && oldTotal !== 0) {
        const oldSup = await client.query(
          'UPDATE suppliers SET outstanding_balance = GREATEST(0, outstanding_balance - $1) WHERE id = $2 RETURNING *',
          [oldTotal, existing.supplier_id]
        );
        if (oldSup.rows[0]) updatedSuppliers.push(mapSupplier(oldSup.rows[0]));
      }
      if (supplierId && totalValue !== 0) {
        const newSup = await client.query(
          'UPDATE suppliers SET outstanding_balance = outstanding_balance + $1 WHERE id = $2 RETURNING *',
          [totalValue, supplierId]
        );
        if (newSup.rows[0]) updatedSuppliers.push(mapSupplier(newSup.rows[0]));
      }
    }

    const qtyDeltaByMat = {};
    for (const it of oldItems) {
      if (it.materialId) qtyDeltaByMat[it.materialId] = (qtyDeltaByMat[it.materialId] || 0) - Number(it.quantity || 0);
    }
    for (const it of items) {
      if (it.materialId) qtyDeltaByMat[it.materialId] = (qtyDeltaByMat[it.materialId] || 0) + Number(it.quantity || 0);
    }
    for (const [matId, delta] of Object.entries(qtyDeltaByMat)) {
      if (delta === 0) continue;
      const matUpd = await client.query(
        'UPDATE materials SET stock_qty = GREATEST(0, stock_qty + $1) WHERE id = $2 RETURNING *',
        [delta, matId]
      );
      if (matUpd.rows[0]) updatedMaterials.push(mapMaterial(matUpd.rows[0]));
    }
  }

  await writeAudit(client, 'Suppliers', 'PO Updated', `Updated ${existing.po_number} (${summaryItemName})`, p.actor);
  return { item: mapPo(rows[0]), createdSupplier, updatedSuppliers, updatedMaterials };
}));

app.post('/api/purchase-orders/:id/receive', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const poRes = await client.query('SELECT * FROM purchase_orders WHERE id = $1 FOR UPDATE', [id]);
  const po = poRes.rows[0];
  if (!po || po.status === 'Received') throw Object.assign(new Error('PO not found or already received'), { statusCode: 400 });

  const updPo = await client.query(`UPDATE purchase_orders SET status = 'Received' WHERE id = $1 RETURNING *`, [id]);
  const itemsList = getPoItemsList(po);
  const poTotal = itemsList.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
  const updSup = await client.query(
    'UPDATE suppliers SET outstanding_balance = outstanding_balance + $1 WHERE id = $2 RETURNING *',
    [poTotal, po.supplier_id]
  );

  const stockTxs = [];
  const updatedMaterials = [];
  for (const line of itemsList) {
    if (!line.materialId) continue;
    const matRes = await client.query('SELECT * FROM materials WHERE id = $1', [line.materialId]);
    if (matRes.rows[0]) {
      const txId = await nextCode(client, 'STK-', 'stock_transactions', 'id');
      const qty = Number(line.quantity || 0);
      const txRes = await client.query(
        `INSERT INTO stock_transactions (id, date, type, material_id, job_id, quantity, scrap_qty, unit_cost, reference, notes)
         VALUES ($1, $2, 'Inward', $3, '', $4, 0, $5, $6, $7) RETURNING *`,
        [txId, todayISO(), line.materialId, qty, Number(matRes.rows[0].purchase_price), po.po_number, `Received against ${po.po_number}`]
      );
      stockTxs.push(mapStockTx(txRes.rows[0]));
      const matUpd = await client.query('UPDATE materials SET stock_qty = stock_qty + $1 WHERE id = $2 RETURNING *', [qty, line.materialId]);
      updatedMaterials.push(mapMaterial(matUpd.rows[0]));
    }
  }
  await writeAudit(client, 'Suppliers', 'PO Received', `Received ${po.po_number}`, req.body?.actor);
  return {
    po: mapPo(updPo.rows[0]),
    supplier: updSup.rows[0] ? mapSupplier(updSup.rows[0]) : null,
    stockTx: stockTxs[0] || null,
    updatedMaterial: updatedMaterials[0] || null,
    stockTxs,
    updatedMaterials
  };
}));

app.post('/api/suppliers/:id/pay', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const amt = requirePositiveNum(req.body?.amount, 'Payment amount');
  const supRes = await client.query(
    'UPDATE suppliers SET outstanding_balance = GREATEST(0, outstanding_balance - $1) WHERE id = $2 RETURNING *',
    [amt, id]
  );
  if (!supRes.rows[0]) throw Object.assign(new Error('Supplier not found'), { statusCode: 404 });
  const expId = await nextCode(client, 'EXP-', 'expenses', 'id');
  const expRes = await client.query(
    `INSERT INTO expenses (id, date, category, description, amount, vendor, job_id)
     VALUES ($1, $2, 'Material & Equipment Purchase', $3, $4, $5, '') RETURNING *`,
    [expId, todayISO(), `Supplier Payment - ${supRes.rows[0].name}`, amt, supRes.rows[0].name]
  );
  await writeAudit(client, 'Suppliers', 'Supplier Payment', `Paid ₹${amt} to ${supRes.rows[0].name}`, req.body?.actor);
  return { supplier: mapSupplier(supRes.rows[0]), expense: mapExpense(expRes.rows[0]) };
}));

function normalizeSupplierInvoiceItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw Object.assign(new Error('At least one invoice line item is required.'), { statusCode: 400 });
  }
  return rawItems.map((it, idx) => {
    const description = String(it?.description || it?.itemName || '').trim();
    if (!description) {
      throw Object.assign(new Error(`Item #${idx + 1}: description is required.`), { statusCode: 400 });
    }
    const qty = requirePositiveNum(it.qty ?? it.quantity, `Item #${idx + 1} quantity`);
    const rate = toNum(it.rate ?? it.unitPrice, 0);
    if (!Number.isFinite(rate) || rate < 0) {
      throw Object.assign(new Error(`Item #${idx + 1}: rate cannot be negative.`), { statusCode: 400 });
    }
    return {
      materialId: String(it.materialId || '').trim(),
      description,
      hsn: String(it.hsn || '8415').trim() || '8415',
      qty,
      unit: String(it.unit || 'NOS').trim() || 'NOS',
      rate
    };
  });
}

const ALLOWED_SUP_INV_STATUSES = new Set(['Unpaid', 'Partial', 'Paid']);

const resolvePoReference = async (client, rawPoInput) => {
  const clean = String(rawPoInput || '').trim();
  if (!clean) return { poId: null, poReference: '' };
  const { rows } = await client.query(
    'SELECT id FROM purchase_orders WHERE id = $1 OR LOWER(po_number) = LOWER($1) LIMIT 1',
    [clean]
  );
  if (rows[0]) {
    return { poId: rows[0].id, poReference: '' };
  }
  return { poId: null, poReference: clean };
};

app.post('/api/supplier-invoices', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const p = req.body || {};
  const supplierId = nullableId(p.supplierId);
  const supplierName = String(p.supplierName || '').trim();
  if (!supplierId && !supplierName) {
    throw Object.assign(new Error('Please select a supplier or enter a supplier name.'), { statusCode: 400 });
  }
  const { poId, poReference } = await resolvePoReference(client, p.poId !== undefined ? p.poId : p.poReference);
  const cleanItems = normalizeSupplierInvoiceItems(p.items);
  const invNum = await nextCode(client, 'SINV-2026-', 'supplier_invoices', 'invoice_number');
  const status = ALLOWED_SUP_INV_STATUSES.has(p.status) ? p.status : 'Unpaid';
  const gstRate = toNum(p.gstRate, 18);
  const applyRoundOff = p.applyRoundOff !== false;
  const taxable = cleanItems.reduce((sum, it) => sum + it.qty * it.rate, 0);
  const exactTotal = taxable + Math.round((taxable * gstRate) / 100 * 100) / 100;
  const grandTotal = applyRoundOff ? Math.round(exactTotal) : Math.round(exactTotal * 100) / 100;
  const paidAmount = status === 'Paid' ? grandTotal : Math.max(0, Math.min(grandTotal, toNum(p.paidAmount, 0)));

  const { rows } = await client.query(
    `INSERT INTO supplier_invoices
      (id, invoice_number, supplier_bill_no, date, due_date, po_id, po_reference, supplier_id, supplier_name, place_of_supply, gst_rate, apply_round_off, paid_amount, status, notes, items)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING *`,
    [
      invNum,
      String(p.supplierBillNo || '').trim(),
      p.date || todayISO(),
      String(p.dueDate || '').trim(),
      poId,
      poReference,
      supplierId,
      supplierName,
      String(p.placeOfSupply || 'Gujarat').trim() || 'Gujarat',
      gstRate,
      applyRoundOff,
      paidAmount,
      status,
      String(p.notes || '').trim(),
      JSON.stringify(cleanItems)
    ]
  );
  await writeAudit(client, 'Suppliers', 'Supplier Invoice Created', `Created ${invNum} (${cleanItems.length} items)`, p.actor);
  return { item: mapSupplierInvoice(rows[0]) };
}));

app.put('/api/supplier-invoices/:id', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM supplier_invoices WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Supplier invoice not found'), { statusCode: 404 });

  const supplierId = p.supplierId !== undefined ? nullableId(p.supplierId) : existing.supplier_id;
  const supplierName = p.supplierName !== undefined ? String(p.supplierName || '').trim() : existing.supplier_name;
  if (!supplierId && !supplierName) {
    throw Object.assign(new Error('Please select a supplier or enter a supplier name.'), { statusCode: 400 });
  }
  const hasPoUpdate = p.poId !== undefined || p.poReference !== undefined;
  const poResolved = hasPoUpdate
    ? await resolvePoReference(client, p.poId !== undefined ? p.poId : p.poReference)
    : { poId: existing.po_id, poReference: existing.po_reference || '' };
  const cleanItems = normalizeSupplierInvoiceItems(p.items !== undefined ? p.items : existing.items);
  const status = ALLOWED_SUP_INV_STATUSES.has(p.status) ? p.status : existing.status;
  const gstRate = toNum(p.gstRate, Number(existing.gst_rate ?? 18));
  const applyRoundOff = p.applyRoundOff !== undefined ? Boolean(p.applyRoundOff) : Boolean(existing.apply_round_off);
  const taxable = cleanItems.reduce((sum, it) => sum + it.qty * it.rate, 0);
  const exactTotal = taxable + Math.round((taxable * gstRate) / 100 * 100) / 100;
  const grandTotal = applyRoundOff ? Math.round(exactTotal) : Math.round(exactTotal * 100) / 100;
  const paidAmount = status === 'Paid' ? grandTotal : status === 'Unpaid' ? 0 : Math.max(0, Math.min(grandTotal, toNum(p.paidAmount, Number(existing.paid_amount || 0))));

  const { rows } = await client.query(
    `UPDATE supplier_invoices SET
      supplier_bill_no = $1,
      due_date = $2,
      po_id = $3,
      po_reference = $4,
      supplier_id = $5,
      supplier_name = $6,
      place_of_supply = $7,
      gst_rate = $8,
      apply_round_off = $9,
      paid_amount = $10,
      status = $11,
      notes = $12,
      items = $13
     WHERE id = $14 RETURNING *`,
    [
      p.supplierBillNo !== undefined ? String(p.supplierBillNo || '').trim() : existing.supplier_bill_no,
      p.dueDate !== undefined ? String(p.dueDate || '').trim() : existing.due_date,
      poResolved.poId,
      poResolved.poReference,
      supplierId,
      supplierName,
      p.placeOfSupply !== undefined ? String(p.placeOfSupply || 'Gujarat').trim() : existing.place_of_supply,
      gstRate,
      applyRoundOff,
      paidAmount,
      status,
      p.notes !== undefined ? String(p.notes || '').trim() : existing.notes,
      JSON.stringify(cleanItems),
      id
    ]
  );
  await writeAudit(client, 'Suppliers', 'Supplier Invoice Updated', `Updated ${existing.invoice_number}`, p.actor);
  return { item: mapSupplierInvoice(rows[0]) };
}));

app.patch('/api/supplier-invoices/:id/status', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body || {};
  if (!ALLOWED_SUP_INV_STATUSES.has(status)) {
    throw Object.assign(new Error('Invalid invoice status.'), { statusCode: 400 });
  }
  const existingRes = await client.query('SELECT * FROM supplier_invoices WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Supplier invoice not found'), { statusCode: 404 });

  const items = Array.isArray(existing.items) ? existing.items : [];
  const taxable = items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate || 0), 0);
  const exactTotal = taxable + Math.round((taxable * Number(existing.gst_rate ?? 18)) / 100 * 100) / 100;
  const grandTotal = existing.apply_round_off ? Math.round(exactTotal) : Math.round(exactTotal * 100) / 100;
  const paidAmount = status === 'Paid' ? grandTotal : status === 'Unpaid' ? 0 : Number(existing.paid_amount || 0);

  const { rows } = await client.query(
    'UPDATE supplier_invoices SET status = $1, paid_amount = $2 WHERE id = $3 RETURNING *',
    [status, paidAmount, id]
  );
  await writeAudit(client, 'Suppliers', 'Supplier Invoice Status', `${existing.invoice_number} marked ${status}`, actor);
  return { item: mapSupplierInvoice(rows[0]) };
}));

app.delete('/api/supplier-invoices/:id', requireAnyModule(['suppliers']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM supplier_invoices WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Supplier invoice not found'), { statusCode: 404 });
  await client.query('DELETE FROM supplier_invoices WHERE id = $1', [id]);
  await writeAudit(client, 'Suppliers', 'Supplier Invoice Deleted', `Deleted ${existing.invoice_number}`, req.body?.actor);
  return { ok: true, id };
}));

// Invoices & Payments
app.post('/api/invoices', requireAnyModule(['billing']), withTx(async (req, client) => {
  const p = req.body || {};
  const customerId = requireId(p.customerId, 'Customer');
  const custCheck = await client.query('SELECT id FROM customers WHERE id = $1', [customerId]);
  if (!custCheck.rows[0]) throw Object.assign(new Error('Selected customer was not found.'), { statusCode: 404 });

  const isProforma = p.docType === 'Proforma';
  let id;
  let invoiceNumber;
  if (isProforma) {
    const code = await nextCode(client, 'PI-2026-', 'invoices', 'id', true);
    id = code;
    invoiceNumber = code.replace('PI-2026-', '');
  } else {
    invoiceNumber = await nextCode(client, 'INV-2026-', 'invoices', 'invoice_number', true);
    id = invoiceNumber;
  }

  const { rows } = await client.query(
    `INSERT INTO invoices (id, invoice_number, doc_type, date, due_date, customer_id, job_id, reference_no, place_of_supply, description, quantity, rate, gst_rate, apply_round_off, paid_amount, status, items)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true, 0, 'Unpaid', $14) RETURNING *`,
    [
      id,
      invoiceNumber,
      p.docType || 'Tax Invoice',
      todayISO(),
      p.dueDate || '',
      customerId,
      p.jobId || '',
      p.referenceNo || '',
      p.placeOfSupply || 'Gujarat',
      p.description || '',
      toNum(p.quantity, 1),
      toNum(p.rate, 0),
      toNum(p.gstRate, 18),
      JSON.stringify(Array.isArray(p.items) ? p.items : [])
    ]
  );
  await writeAudit(client, 'Billing', `${isProforma ? 'Proforma' : 'Tax'} Invoice Generated`, `Generated ${invoiceNumber}`, p.actor);
  return { item: mapInvoice(rows[0]) };
}));

app.put('/api/invoices/:id', requireAnyModule(['billing']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM invoices WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });

  const customerId = requireId(p.customerId ?? existing.customer_id, 'Customer');
  const custCheck = await client.query('SELECT id FROM customers WHERE id = $1', [customerId]);
  if (!custCheck.rows[0]) throw Object.assign(new Error('Selected customer was not found.'), { statusCode: 404 });

  const paidAmount = Number(existing.paid_amount || 0);
  const grandTotal = toNum(p.grandTotal, 0);
  let nextStatus = existing.status;
  if (grandTotal > 0) {
    nextStatus = paidAmount >= grandTotal ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';
  }

  const { rows } = await client.query(
    `UPDATE invoices SET
      doc_type = $1,
      due_date = $2,
      customer_id = $3,
      job_id = $4,
      reference_no = $5,
      place_of_supply = $6,
      description = $7,
      quantity = $8,
      rate = $9,
      gst_rate = $10,
      items = $11,
      status = $12
     WHERE id = $13 RETURNING *`,
    [
      p.docType || existing.doc_type,
      p.dueDate ?? existing.due_date,
      customerId,
      p.jobId ?? existing.job_id,
      p.referenceNo ?? existing.reference_no,
      p.placeOfSupply ?? existing.place_of_supply,
      p.description ?? existing.description,
      toNum(p.quantity, Number(existing.quantity || 1)),
      toNum(p.rate, Number(existing.rate || 0)),
      toNum(p.gstRate, Number(existing.gst_rate || 18)),
      JSON.stringify(Array.isArray(p.items) ? p.items : existing.items || []),
      nextStatus,
      id
    ]
  );
  await writeAudit(client, 'Billing', 'Invoice Updated', `Updated ${rows[0].doc_type} ${rows[0].invoice_number}`, p.actor);
  return { item: mapInvoice(rows[0]) };
}));

app.post('/api/payments', requireAnyModule(['billing']), withTx(async (req, client) => {
  const p = req.body || {};
  const invoiceId = requireId(p.invoiceId, 'Invoice');
  const invRes = await client.query('SELECT * FROM invoices WHERE id = $1', [invoiceId]);
  const inv = invRes.rows[0];
  if (!inv) throw Object.assign(new Error('Invoice not found'), { statusCode: 404 });

  const amt = toNum(p.amount, 0);
  if (amt <= 0) throw Object.assign(new Error('Payment amount must be greater than zero.'), { statusCode: 400 });
  const grandTotal = toNum(p.grandTotal, amt);
  const newPaid = Math.min(grandTotal, Number(inv.paid_amount || 0) + amt);
  const nextStatus = newPaid >= grandTotal ? 'Paid' : newPaid > 0 ? 'Partial' : inv.status;

  const payId = await nextCode(client, 'PAY-', 'payments', 'id');
  const payRes = await client.query(
    `INSERT INTO payments (id, date, customer_id, invoice_id, amount, mode, reference, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [payId, todayISO(), inv.customer_id, inv.id, amt, p.mode || 'NEFT / RTGS', p.reference || '', p.notes || '']
  );
  const updInv = await client.query(
    'UPDATE invoices SET paid_amount = $1, status = $2 WHERE id = $3 RETURNING *',
    [newPaid, nextStatus, inv.id]
  );
  await writeAudit(client, 'Billing', 'Payment Receipt', `Received ₹${amt} against ${inv.invoice_number}`, p.actor);
  return { item: mapPayment(payRes.rows[0]), updatedInvoice: mapInvoice(updInv.rows[0]) };
}));

// E-Way Bills (GST EWB-01)
const ALLOWED_EWB_STATUSES = new Set(['Draft', 'Active', 'Extended', 'Delivered', 'Cancelled']);

function normalizeEwayBillItems(rawItems) {
  const list = Array.isArray(rawItems) ? rawItems : [];
  if (list.length === 0) {
    throw Object.assign(new Error('Add at least one consignment item for the E-Way Bill.'), { statusCode: 400 });
  }
  return list.map((it, idx) => {
    const description = String(it.description || it.itemName || '').trim();
    if (!description) {
      throw Object.assign(new Error(`Item #${idx + 1}: Description is required.`), { statusCode: 400 });
    }
    const qty = requirePositiveNum(it.qty ?? it.quantity, `Item #${idx + 1} quantity`);
    const rate = toNum(it.rate ?? it.unitPrice, 0);
    if (!Number.isFinite(rate) || rate < 0) {
      throw Object.assign(new Error(`Item #${idx + 1}: rate cannot be negative.`), { statusCode: 400 });
    }
    return {
      description,
      hsn: String(it.hsn || '8415').trim() || '8415',
      qty,
      unit: String(it.unit || 'NOS').trim() || 'NOS',
      rate
    };
  });
}

app.post('/api/eway-bills', requireAnyModule(['billing', 'dispatch']), withTx(async (req, client) => {
  const p = req.body || {};
  const customerId = nullableId(p.customerId);
  if (customerId) {
    const custCheck = await client.query('SELECT id FROM customers WHERE id = $1', [customerId]);
    if (!custCheck.rows[0]) throw Object.assign(new Error('Selected customer was not found.'), { statusCode: 404 });
  }
  const toName = String(p.toName || '').trim();
  if (!toName) {
    throw Object.assign(new Error('Recipient / Consignee Name is required.'), { statusCode: 400 });
  }
  const cleanItems = normalizeEwayBillItems(p.items);
  const ewbNumber = await nextCode(client, 'EWB-2026-', 'eway_bills', 'ewb_number');
  const status = ALLOWED_EWB_STATUSES.has(p.status) ? p.status : 'Active';
  const distanceKm = Math.max(0, toNum(p.distanceKm, 0));
  const gstRate = Math.max(0, Math.min(100, toNum(p.gstRate, 18)));

  const { rows } = await client.query(
    `INSERT INTO eway_bills (
      id, ewb_number, portal_ewb_no, entered_at, entered_by, date, valid_from, valid_upto, portal,
      supply_type, sub_type, transaction_type, doc_type, doc_number, doc_date,
      invoice_id, dispatch_id, customer_id,
      from_name, from_gstin, from_address, from_state, from_pincode,
      to_name, to_gstin, to_address, to_state, to_pincode,
      hsn_override, gst_rate, transport_mode, vehicle_type, vehicle_number, transporter_name, transporter_id,
      transporter_doc_no, transporter_doc_date, distance_km, status, notes, items
    ) VALUES (
      $1,$1,$2,$3,$4,$5,$6,$7,$8,
      $9,$10,$11,$12,$13,$14,
      $15,$16,$17,
      $18,$19,$20,$21,$22,
      $23,$24,$25,$26,$27,
      $28,$29,$30,$31,$32,$33,$34,
      $35,$36,$37,$38,$39,$40
    ) RETURNING *`,
    [
      ewbNumber,
      String(p.portalEwbNo || '').trim().toUpperCase(),
      String(p.enteredAt || '').trim(),
      String(p.enteredBy || '').trim(),
      p.date || todayISO(),
      String(p.validFrom || '').trim(),
      String(p.validUpto || '').trim(),
      String(p.portal || '1').trim() || '1',
      String(p.supplyType || 'Outward').trim() || 'Outward',
      String(p.subType || 'Supply').trim() || 'Supply',
      String(p.transactionType || 'Bill To - Ship To').trim() || 'Bill To - Ship To',
      String(p.docType || 'Tax Invoice').trim() || 'Tax Invoice',
      String(p.docNumber || '').trim(),
      String(p.docDate || todayISO()).trim(),
      String(p.invoiceId || '').trim(),
      String(p.dispatchId || '').trim(),
      customerId,
      String(p.fromName || 'A B ENTERPRISE').trim(),
      String(p.fromGstin || '').trim().toUpperCase(),
      String(p.fromAddress || '').trim(),
      String(p.fromState || 'GUJARAT').trim() || 'GUJARAT',
      String(p.fromPincode || '').trim(),
      toName,
      String(p.toGstin || '').trim().toUpperCase(),
      String(p.toAddress || '').trim(),
      String(p.toState || 'GUJARAT').trim() || 'GUJARAT',
      String(p.toPincode || '').trim(),
      String(p.hsnOverride || '').trim(),
      gstRate,
      String(p.transportMode || 'Road').trim() || 'Road',
      String(p.vehicleType || 'Regular').trim() || 'Regular',
      String(p.vehicleNumber || '').trim().toUpperCase(),
      String(p.transporterName || '').trim(),
      String(p.transporterId || '').trim().toUpperCase(),
      String(p.transporterDocNo || '').trim(),
      String(p.transporterDocDate || '').trim(),
      distanceKm,
      status,
      String(p.notes || '').trim(),
      JSON.stringify(cleanItems)
    ]
  );
  await writeAudit(client, 'Billing', 'E-Way Bill Created', `Created ${ewbNumber} for ${toName}`, p.actor);
  return { item: mapEwayBill(rows[0]) };
}));

app.put('/api/eway-bills/:id', requireAnyModule(['billing', 'dispatch']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM eway_bills WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('E-Way Bill not found'), { statusCode: 404 });

  const customerId = p.customerId !== undefined ? nullableId(p.customerId) : existing.customer_id;
  if (customerId) {
    const custCheck = await client.query('SELECT id FROM customers WHERE id = $1', [customerId]);
    if (!custCheck.rows[0]) throw Object.assign(new Error('Selected customer was not found.'), { statusCode: 404 });
  }
  const toName = p.toName !== undefined ? String(p.toName || '').trim() : existing.to_name;
  if (!toName) {
    throw Object.assign(new Error('Recipient / Consignee Name is required.'), { statusCode: 400 });
  }
  const cleanItems = normalizeEwayBillItems(p.items !== undefined ? p.items : existing.items);
  const status = ALLOWED_EWB_STATUSES.has(p.status) ? p.status : existing.status;

  const { rows } = await client.query(
    `UPDATE eway_bills SET
      portal_ewb_no = $1, entered_at = $2, entered_by = $3, date = $4, valid_from = $5, valid_upto = $6, portal = $7,
      supply_type = $8, sub_type = $9, transaction_type = $10,
      doc_type = $11, doc_number = $12, doc_date = $13, invoice_id = $14, dispatch_id = $15, customer_id = $16,
      from_name = $17, from_gstin = $18, from_address = $19, from_state = $20, from_pincode = $21,
      to_name = $22, to_gstin = $23, to_address = $24, to_state = $25, to_pincode = $26,
      hsn_override = $27, gst_rate = $28, transport_mode = $29, vehicle_type = $30, vehicle_number = $31,
      transporter_name = $32, transporter_id = $33, transporter_doc_no = $34, transporter_doc_date = $35,
      distance_km = $36, status = $37, notes = $38, items = $39
     WHERE id = $40 RETURNING *`,
    [
      p.portalEwbNo !== undefined ? String(p.portalEwbNo || '').trim().toUpperCase() : existing.portal_ewb_no,
      p.enteredAt !== undefined ? String(p.enteredAt || '').trim() : existing.entered_at,
      p.enteredBy !== undefined ? String(p.enteredBy || '').trim() : existing.entered_by,
      p.date !== undefined ? String(p.date || existing.date) : existing.date,
      p.validFrom !== undefined ? String(p.validFrom || '').trim() : existing.valid_from,
      p.validUpto !== undefined ? String(p.validUpto || '').trim() : existing.valid_upto,
      p.portal !== undefined ? String(p.portal || '1').trim() : existing.portal,
      p.supplyType !== undefined ? String(p.supplyType || 'Outward').trim() : existing.supply_type,
      p.subType !== undefined ? String(p.subType || 'Supply').trim() : existing.sub_type,
      p.transactionType !== undefined ? String(p.transactionType || 'Bill To - Ship To').trim() : existing.transaction_type,
      p.docType !== undefined ? String(p.docType || 'Tax Invoice').trim() : existing.doc_type,
      p.docNumber !== undefined ? String(p.docNumber || '').trim() : existing.doc_number,
      p.docDate !== undefined ? String(p.docDate || '').trim() : existing.doc_date,
      p.invoiceId !== undefined ? String(p.invoiceId || '').trim() : existing.invoice_id,
      p.dispatchId !== undefined ? String(p.dispatchId || '').trim() : existing.dispatch_id,
      customerId,
      p.fromName !== undefined ? String(p.fromName || '').trim() : existing.from_name,
      p.fromGstin !== undefined ? String(p.fromGstin || '').trim().toUpperCase() : existing.from_gstin,
      p.fromAddress !== undefined ? String(p.fromAddress || '').trim() : existing.from_address,
      p.fromState !== undefined ? String(p.fromState || 'GUJARAT').trim() : existing.from_state,
      p.fromPincode !== undefined ? String(p.fromPincode || '').trim() : existing.from_pincode,
      toName,
      p.toGstin !== undefined ? String(p.toGstin || '').trim().toUpperCase() : existing.to_gstin,
      p.toAddress !== undefined ? String(p.toAddress || '').trim() : existing.to_address,
      p.toState !== undefined ? String(p.toState || 'GUJARAT').trim() : existing.to_state,
      p.toPincode !== undefined ? String(p.toPincode || '').trim() : existing.to_pincode,
      p.hsnOverride !== undefined ? String(p.hsnOverride || '').trim() : existing.hsn_override,
      Math.max(0, Math.min(100, toNum(p.gstRate, Number(existing.gst_rate ?? 18)))),
      p.transportMode !== undefined ? String(p.transportMode || 'Road').trim() : existing.transport_mode,
      p.vehicleType !== undefined ? String(p.vehicleType || 'Regular').trim() : existing.vehicle_type,
      p.vehicleNumber !== undefined ? String(p.vehicleNumber || '').trim().toUpperCase() : existing.vehicle_number,
      p.transporterName !== undefined ? String(p.transporterName || '').trim() : existing.transporter_name,
      p.transporterId !== undefined ? String(p.transporterId || '').trim().toUpperCase() : existing.transporter_id,
      p.transporterDocNo !== undefined ? String(p.transporterDocNo || '').trim() : existing.transporter_doc_no,
      p.transporterDocDate !== undefined ? String(p.transporterDocDate || '').trim() : existing.transporter_doc_date,
      Math.max(0, toNum(p.distanceKm, Number(existing.distance_km || 0))),
      status,
      p.notes !== undefined ? String(p.notes || '').trim() : existing.notes,
      JSON.stringify(cleanItems),
      id
    ]
  );
  await writeAudit(client, 'Billing', 'E-Way Bill Updated', `Updated ${existing.ewb_number}`, p.actor);
  return { item: mapEwayBill(rows[0]) };
}));

app.patch('/api/eway-bills/:id/status', requireAnyModule(['billing', 'dispatch']), withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body || {};
  if (!ALLOWED_EWB_STATUSES.has(status)) {
    throw Object.assign(new Error('Invalid E-Way Bill status.'), { statusCode: 400 });
  }
  const { rows } = await client.query('UPDATE eway_bills SET status = $1 WHERE id = $2 RETURNING *', [status, id]);
  if (!rows[0]) throw Object.assign(new Error('E-Way Bill not found'), { statusCode: 404 });
  await writeAudit(client, 'Billing', 'E-Way Bill Status', `${rows[0].ewb_number} marked ${status}`, actor);
  return { item: mapEwayBill(rows[0]) };
}));

app.delete('/api/eway-bills/:id', requireAnyModule(['billing', 'dispatch']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM eway_bills WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('E-Way Bill not found'), { statusCode: 404 });
  await client.query('DELETE FROM eway_bills WHERE id = $1', [id]);
  await writeAudit(client, 'Billing', 'E-Way Bill Deleted', `Deleted ${existing.ewb_number}`, req.body?.actor);
  return { ok: true, id };
}));

// Expenses
app.post('/api/expenses', requireAnyModule(['expenses']), withTx(async (req, client) => {
  const p = req.body || {};
  const category = String(p.category || '').trim();
  if (!category) throw Object.assign(new Error('Expense category is required.'), { statusCode: 400 });
  const id = await nextCode(client, 'EXP-', 'expenses', 'id');
  const amt = requirePositiveNum(p.amount, 'Expense amount');
  const expDate = String(p.date || '').trim() || todayISO();
  const { rows } = await client.query(
    `INSERT INTO expenses (id, date, category, description, amount, vendor, job_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [id, expDate, category, p.description || '', amt, p.vendor || '', p.jobId || '']
  );
  await writeAudit(client, 'Expenses', 'Expense Recorded', `${category}: ₹${amt}`, p.actor);
  return { item: mapExpense(rows[0]) };
}));

app.put('/api/expenses/:id', requireAnyModule(['expenses']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM expenses WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Expense entry not found'), { statusCode: 404 });

  const category = p.category !== undefined ? String(p.category || '').trim() : existing.category;
  if (!category) throw Object.assign(new Error('Expense category is required.'), { statusCode: 400 });
  const amt = p.amount !== undefined ? requirePositiveNum(p.amount, 'Expense amount') : Number(existing.amount || 0);
  const expDate = p.date !== undefined ? (String(p.date || '').trim() || existing.date) : existing.date;
  const description = p.description !== undefined ? String(p.description || '').trim() : existing.description;
  const vendor = p.vendor !== undefined ? String(p.vendor || '').trim() : existing.vendor;
  const jobId = p.jobId !== undefined ? String(p.jobId || '').trim() : existing.job_id;

  const { rows } = await client.query(
    `UPDATE expenses
     SET date = $1, category = $2, description = $3, amount = $4, vendor = $5, job_id = $6
     WHERE id = $7 RETURNING *`,
    [expDate, category, description, amt, vendor, jobId, id]
  );
  await writeAudit(client, 'Expenses', 'Expense Updated', `Updated ${id} (${category}: ₹${amt})`, p.actor);
  return { item: mapExpense(rows[0]) };
}));

app.delete('/api/expenses/:id', requireAnyModule(['expenses']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM expenses WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Expense entry not found'), { statusCode: 404 });
  await client.query('DELETE FROM expenses WHERE id = $1', [id]);
  await writeAudit(client, 'Expenses', 'Expense Deleted', `Deleted ${id} (${existing.category}: ₹${Number(existing.amount || 0)})`, req.body?.actor);
  return { ok: true, id };
}));

function normalizeCashPaymentType(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'cash') return 'Cash';
  if (s === 'cheque' || s === 'check') return 'Cheque';
  if (s === 'gpay' || s === 'g-pay' || s === 'google pay' || s === 'upi') return 'GPay';
  throw Object.assign(new Error('Payment type must be Cash, Cheque, or GPay.'), { statusCode: 400 });
}

function normalizeCashExpensePayload(p, existing = null) {
  const entryType = String(p.entryType ?? existing?.entry_type ?? 'Incoming').trim();
  if (entryType !== 'Incoming' && entryType !== 'Outgoing') {
    throw Object.assign(new Error('Entry type must be Incoming or Outgoing.'), { statusCode: 400 });
  }
  const paymentType = normalizeCashPaymentType(p.paymentType ?? existing?.payment_type ?? 'Cash');
  const amt = requirePositiveNum(p.amount ?? existing?.amount, 'Amount');
  const expDate = String(p.date ?? existing?.date ?? '').trim() || todayISO();
  const personName = String(p.personName ?? existing?.person_name ?? '').trim();
  const sourceName = String(p.sourceName ?? existing?.source_name ?? '').trim();
  const reason = String(p.reason ?? existing?.reason ?? '').trim();

  if (entryType === 'Incoming' && !sourceName) {
    throw Object.assign(new Error('Site / Project / Company name is required for incoming cash entry.'), { statusCode: 400 });
  }
  if (!personName) {
    throw Object.assign(new Error(entryType === 'Incoming' ? 'Name of person receiving the amount is required.' : 'Person name is required.'), { statusCode: 400 });
  }
  if (entryType === 'Outgoing' && !reason) {
    throw Object.assign(new Error('Reason is required for outgoing expense entry.'), { statusCode: 400 });
  }

  return { entryType, sourceName, personName, reason, paymentType, amt, expDate };
}

// Cash Expense Management (Dedicated Cash Register)
app.post('/api/cash-expenses', requireAnyModule(['expenses']), withTx(async (req, client) => {
  const p = req.body || {};
  const norm = normalizeCashExpensePayload(p);
  const id = await nextCode(client, 'CSH-', 'cash_expenses', 'id');
  const { rows } = await client.query(
    `INSERT INTO cash_expenses (id, date, entry_type, source_name, person_name, reason, payment_type, amount)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [id, norm.expDate, norm.entryType, norm.sourceName, norm.personName, norm.reason, norm.paymentType, norm.amt]
  );
  await writeAudit(
    client,
    'Expenses',
    `Cash ${norm.entryType} Recorded`,
    `${id}: ${norm.entryType} ${norm.paymentType} ₹${norm.amt} (${norm.entryType === 'Incoming' ? norm.sourceName : norm.reason} · ${norm.personName})`,
    p.actor
  );
  return { item: mapCashExpense(rows[0]) };
}));

app.put('/api/cash-expenses/:id', requireAnyModule(['expenses']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM cash_expenses WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Cash expense entry not found'), { statusCode: 404 });

  const norm = normalizeCashExpensePayload(p, existing);
  const { rows } = await client.query(
    `UPDATE cash_expenses
     SET date = $1, entry_type = $2, source_name = $3, person_name = $4, reason = $5, payment_type = $6, amount = $7
     WHERE id = $8 RETURNING *`,
    [norm.expDate, norm.entryType, norm.sourceName, norm.personName, norm.reason, norm.paymentType, norm.amt, id]
  );
  await writeAudit(
    client,
    'Expenses',
    'Cash Entry Updated',
    `Updated ${id}: ${norm.entryType} ${norm.paymentType} ₹${norm.amt} (${norm.personName})`,
    p.actor
  );
  return { item: mapCashExpense(rows[0]) };
}));

app.delete('/api/cash-expenses/:id', requireAnyModule(['expenses']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM cash_expenses WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Cash expense entry not found'), { statusCode: 404 });
  await client.query('DELETE FROM cash_expenses WHERE id = $1', [id]);
  await writeAudit(
    client,
    'Expenses',
    'Cash Entry Deleted',
    `Deleted ${id} (${existing.entry_type} ${existing.payment_type}: ₹${Number(existing.amount || 0)})`,
    req.body?.actor
  );
  return { ok: true, id };
}));

function normalizeDispatchItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const normalized = [];
  for (let i = 0; i < rawItems.length; i++) {
    const it = rawItems[i] || {};
    const itemName = String(it.itemName || it.description || '').trim();
    if (!itemName) {
      throw Object.assign(new Error(`Item #${i + 1}: Material / Item name is required.`), { statusCode: 400 });
    }
    const qty = requirePositiveNum(it.qty ?? it.quantity, `Item #${i + 1} quantity`);
    const rateNum = Number(it.rate || 0);
    normalized.push({
      materialId: String(it.materialId || '').trim(),
      itemName,
      size: String(it.size || '').trim(),
      qty,
      unit: String(it.unit || 'NOS').trim() || 'NOS',
      rate: Number.isFinite(rateNum) && rateNum >= 0 ? rateNum : 0
    });
  }
  return normalized;
}

// Dispatch
app.post('/api/dispatches/parse-pdf', requireAnyModule(['dispatch']), async (req, res) => {
  try {
    const base64Raw = String(req.body?.base64 || '').trim();
    if (!base64Raw) {
      return res.status(400).json({ error: 'PDF file payload is required.' });
    }
    const cleanB64 = base64Raw.includes(',') ? base64Raw.split(',').pop() : base64Raw;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length > 7 * 1024 * 1024) {
      return res.status(413).json({ error: 'PDF file size exceeds 7 MB limit.' });
    }
    const parsed = await parsePdfDispatchItems(buffer);
    return res.json({
      success: true,
      fileName: String(req.body?.fileName || 'uploaded.pdf'),
      pageCount: parsed.pageCount,
      items: parsed.items
    });
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({ error: err?.message || 'Failed to parse PDF items.' });
  }
});

app.post('/api/dispatches', requireAnyModule(['dispatch']), withTx(async (req, client) => {
  const p = req.body || {};
  const jobInput = requireId(p.jobId, 'Project / Job');
  const cleanItems = normalizeDispatchItems(p.items);
  const dispatchQty =
    cleanItems.length > 0
      ? cleanItems.reduce((sum, it) => sum + it.qty, 0)
      : requirePositiveNum(p.dispatchQty, 'Dispatch quantity');
  const existingJobRes = await client.query(
    'SELECT id, customer_id FROM jobs WHERE id = $1 OR job_number = $1',
    [jobInput]
  );
  const matchedJob = existingJobRes.rows[0] || null;
  const linkedJobId = matchedJob ? matchedJob.id : null;
  const jobReference = matchedJob ? '' : jobInput;

  const customerId = nullableId(p.customerId) || matchedJob?.customer_id || null;
  const customerName = String(p.customerName || '').trim();
  const dispatchNumber = await nextCode(client, 'DC-2026-', 'dispatches', 'dispatch_number');
  const challanNumber = await nextCode(client, 'CHLN-2026-', 'dispatches', 'challan_number');
  const { rows } = await client.query(
    `INSERT INTO dispatches (id, dispatch_number, challan_number, date, job_id, job_reference, customer_id, customer_name, dispatch_qty, transporter, vehicle_number, eway_bill_number, notes, items)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
    [
      dispatchNumber,
      challanNumber,
      todayISO(),
      linkedJobId,
      jobReference,
      customerId,
      customerName,
      dispatchQty,
      p.transporter || '',
      p.vehicleNumber || '',
      p.ewayBillNumber || '',
      p.notes || '',
      JSON.stringify(cleanItems)
    ]
  );
  let updatedJob = null;
  if (linkedJobId) {
    const jobRes = await client.query(`UPDATE jobs SET status = 'Dispatched' WHERE id = $1 RETURNING *`, [linkedJobId]);
    if (jobRes.rows[0]) updatedJob = mapJob(jobRes.rows[0]);
  }
  await writeAudit(
    client,
    'Dispatch',
    'Dispatched',
    `${dispatchNumber} for ${jobInput}${cleanItems.length > 0 ? ` (${cleanItems.length} item lines)` : ''}`,
    p.actor
  );
  return { item: mapDispatch(rows[0]), updatedJob };
}));

app.put('/api/dispatches/:id', requireAnyModule(['dispatch']), withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body || {};
  const existingRes = await client.query('SELECT * FROM dispatches WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Dispatch / challan not found'), { statusCode: 404 });

  const jobInput = requireId(p.jobId ?? existing.job_id ?? existing.job_reference, 'Project / Job');
  const nextItems = p.items !== undefined ? normalizeDispatchItems(p.items) : Array.isArray(existing.items) ? existing.items : [];
  const dispatchQty =
    nextItems.length > 0
      ? nextItems.reduce((sum, it) => sum + Number(it.qty || 0), 0)
      : p.dispatchQty !== undefined
      ? requirePositiveNum(p.dispatchQty, 'Dispatch quantity')
      : Number(existing.dispatch_qty || 0);
  const existingJobRes = await client.query(
    'SELECT id, customer_id FROM jobs WHERE id = $1 OR job_number = $1',
    [jobInput]
  );
  const matchedJob = existingJobRes.rows[0] || null;
  const linkedJobId = matchedJob ? matchedJob.id : null;
  const jobReference = matchedJob ? '' : jobInput;

  const customerId = nullableId(p.customerId) || matchedJob?.customer_id || null;
  const customerName = String(p.customerName ?? '').trim();

  const { rows } = await client.query(
    `UPDATE dispatches SET
      job_id = $1,
      job_reference = $2,
      customer_id = $3,
      customer_name = $4,
      dispatch_qty = $5,
      transporter = $6,
      vehicle_number = $7,
      eway_bill_number = $8,
      notes = $9,
      items = $10
     WHERE id = $11 RETURNING *`,
    [
      linkedJobId,
      jobReference,
      customerId,
      customerName,
      dispatchQty,
      p.transporter ?? existing.transporter ?? '',
      p.vehicleNumber ?? existing.vehicle_number ?? '',
      p.ewayBillNumber ?? existing.eway_bill_number ?? '',
      p.notes ?? existing.notes ?? '',
      JSON.stringify(nextItems),
      id
    ]
  );
  let updatedJob = null;
  if (linkedJobId) {
    const jobRes = await client.query(`UPDATE jobs SET status = 'Dispatched' WHERE id = $1 RETURNING *`, [linkedJobId]);
    if (jobRes.rows[0]) updatedJob = mapJob(jobRes.rows[0]);
  }
  await writeAudit(client, 'Dispatch', 'Challan Updated', `Updated ${existing.challan_number || id} (${jobInput})`, p.actor);
  return { item: mapDispatch(rows[0]), updatedJob };
}));

app.delete('/api/dispatches/:id', requireAnyModule(['dispatch']), withTx(async (req, client) => {
  const { id } = req.params;
  const existingRes = await client.query('SELECT * FROM dispatches WHERE id = $1', [id]);
  const existing = existingRes.rows[0];
  if (!existing) throw Object.assign(new Error('Dispatch / challan not found'), { statusCode: 404 });

  await client.query('DELETE FROM dispatches WHERE id = $1', [id]);
  await writeAudit(
    client,
    'Dispatch',
    'Challan Deleted',
    `Deleted ${existing.challan_number || id} (${existing.dispatch_number || ''})`,
    req.body?.actor
  );
  return { ok: true, id };
}));

function parseKeepAliveIntervalMs(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 4 * 60 * 60 * 1000;
  }
  const clean = String(raw).trim().toLowerCase();
  if (clean === '0' || clean === 'false' || clean === 'off') {
    return 0;
  }
  const parsed = Number(clean);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 4 * 60 * 60 * 1000;
  }
  return Math.max(60 * 1000, parsed);
}

const KEEP_ALIVE_INTERVAL_MS = parseKeepAliveIntervalMs(process.env.DB_KEEPALIVE_INTERVAL_MS);
let keepAliveTimer = null;
let initRetryTimer = null;
let shuttingDown = false;

function scheduleInitRetry(attempt = 1) {
  if (shuttingDown || dbReady) return;
  const delayMs = Math.min(60000, 2000 * Math.pow(2, Math.min(attempt - 1, 5)));
  initRetryTimer = setTimeout(async () => {
    if (shuttingDown || dbReady) return;
    const ok = await ensureDatabaseReady();
    if (!ok) {
      scheduleInitRetry(attempt + 1);
    }
  }, delayMs);
  initRetryTimer.unref();
}

let server = null;

function startServer(listenPort = PORT) {
  server = app.listen(listenPort, () => {
    console.log(`AB ENTERPRISE HVAC API listening on http://localhost:${listenPort}`);
    ensureDatabaseReady().then((ok) => {
      if (!ok) scheduleInitRetry(1);
    });

    if (KEEP_ALIVE_INTERVAL_MS > 0) {
      keepAliveTimer = setInterval(async () => {
        if (shuttingDown) return;
        if (!dbReady) {
          await ensureDatabaseReady();
          return;
        }
        const active = await checkDatabase();
        if (active) {
          console.log('Database keep-alive check passed');
        }
      }, KEEP_ALIVE_INTERVAL_MS);
      keepAliveTimer.unref();
    }
  });

  server.on('error', (err) => {
    console.error('HTTP server failed:', err.message);
    process.exit(1);
  });
  return server;
}

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down API and PostgreSQL pool...`);
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  if (initRetryTimer) clearTimeout(initRetryTimer);
  if (server) {
    server.close(async () => {
      try {
        await pool.end();
      } catch (err) {
        console.error('Error closing PostgreSQL pool:', err.message);
      }
      process.exit(0);
    });
    server.closeIdleConnections?.();
  }
  setTimeout(() => process.exit(0), 10000).unref();
}

if (require.main === module) {
  startServer(PORT);
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('unhandledRejection', (err) => {
    console.error('Unhandled promise rejection:', err?.message || err);
  });
}

module.exports = {
  app,
  whatsappService,
  ensureDatabaseReady,
  startServer
};
