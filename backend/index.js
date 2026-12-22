require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const { pool, initDatabase, checkDatabase, hashPassword, verifyPassword } = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '5mb' }));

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
  status: r.status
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
  state: r.state,
  status: r.status,
  notes: r.notes,
  createdAt: r.created_at
});

const mapSupplier = (r) => ({
  id: r.id,
  name: r.name,
  contactPerson: r.contact_person,
  phone: r.phone,
  email: r.email,
  gstNumber: r.gst_number,
  address: r.address,
  materialsSupplied: r.materials_supplied,
  outstandingBalance: Number(r.outstanding_balance || 0)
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
  quantity: Number(r.quantity || 1),
  rate: Number(r.rate || 0),
  discountPercent: Number(r.discount_percent || 0),
  gstRate: Number(r.gst_rate || 18),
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
  quotationId: r.quotation_id
});

const mapSiteLog = (r) => ({
  id: r.id,
  date: r.date,
  jobId: r.job_id,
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
  quantity: Number(r.quantity || 1),
  rate: Number(r.rate || 0),
  gstRate: Number(r.gst_rate || 18),
  applyRoundOff: Boolean(r.apply_round_off),
  paidAmount: Number(r.paid_amount || 0),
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

const mapPo = (r) => ({
  id: r.id,
  poNumber: r.po_number,
  date: r.date,
  supplierId: r.supplier_id,
  materialId: r.material_id,
  itemName: r.item_name,
  quantity: Number(r.quantity || 1),
  unitPrice: Number(r.unit_price || 0),
  status: r.status
});

const mapInspection = (r) => ({
  id: r.id,
  jobId: r.job_id,
  drawingRevision: r.drawing_revision,
  date: r.date,
  inspector: r.inspector,
  inspectedQty: Number(r.inspected_qty || 0),
  acceptedQty: Number(r.accepted_qty || 0),
  rejectedQty: Number(r.rejected_qty || 0),
  reworkQty: Number(r.rework_qty || 0),
  status: r.status,
  parameters: r.parameters || [],
  notes: r.notes
});

const mapDispatch = (r) => ({
  id: r.id,
  dispatchNumber: r.dispatch_number,
  challanNumber: r.challan_number,
  date: r.date,
  jobId: r.job_id,
  customerId: r.customer_id,
  dispatchQty: Number(r.dispatch_qty || 0),
  transporter: r.transporter,
  vehicleNumber: r.vehicle_number,
  ewayBillNumber: r.eway_bill_number,
  notes: r.notes
});

async function fetchBootstrapData(client = pool) {
  const { rows } = await client.query(`
    SELECT
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT id, name, description, permissions FROM roles ORDER BY id) t) AS roles,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT id, username, name, email, role_id, phone, shift, status FROM users ORDER BY id) t) AS users,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM customers ORDER BY created_at DESC, id DESC) t) AS customers,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM suppliers ORDER BY id) t) AS suppliers,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM amc_contracts ORDER BY id DESC) t) AS amc_contracts,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM service_logs ORDER BY date DESC, id DESC) t) AS service_logs,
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
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM purchase_orders ORDER BY date DESC, id DESC) t) AS purchase_orders,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM inspections ORDER BY date DESC, id DESC) t) AS inspections,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM dispatches ORDER BY date DESC, id DESC) t) AS dispatches,
      (SELECT COALESCE(json_agg(t), '[]'::json) FROM (SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 200) t) AS audit_logs
  `);
  const d = rows[0] || {};
  return {
    roles: d.roles || [],
    users: (d.users || []).map(mapUser),
    customers: (d.customers || []).map(mapCustomer),
    suppliers: (d.suppliers || []).map(mapSupplier),
    amcContracts: (d.amc_contracts || []).map(mapAmc),
    serviceLogs: (d.service_logs || []).map(mapServiceLog),
    materials: (d.materials || []).map(mapMaterial),
    stockTransactions: (d.stock_transactions || []).map(mapStockTx),
    tooling: (d.tooling || []).map(mapTooling),
    toolingLogs: (d.tooling_logs || []).map(mapToolingLog),
    quotations: (d.quotations || []).map(mapQuotation),
    jobs: (d.jobs || []).map(mapJob),
    productionEntries: (d.site_logs || []).map(mapSiteLog),
    invoices: (d.invoices || []).map(mapInvoice),
    payments: (d.payments || []).map(mapPayment),
    expenses: (d.expenses || []).map(mapExpense),
    purchaseOrders: (d.purchase_orders || []).map(mapPo),
    inspections: (d.inspections || []).map(mapInspection),
    dispatches: (d.dispatches || []).map(mapDispatch),
    auditLogs: d.audit_logs || []
  };
}

function withTx(handler) {
  return async (req, res) => {
    const client = await pool.connect();
    let begun = false;
    try {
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

app.get('/api/bootstrap', async (_req, res) => {
  try {
    const data = await fetchBootstrapData();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Authentication
app.post('/api/auth/login', withTx(async (req, client) => {
  const userId = String(req.body?.userId || '').trim();
  const password = String(req.body?.password || '');
  if (!userId || !password) {
    throw Object.assign(new Error('User ID and password are required.'), { statusCode: 400 });
  }
  const { rows } = await client.query(
    `SELECT * FROM users WHERE LOWER(TRIM(COALESCE(username, ''))) = LOWER($1) LIMIT 1`,
    [userId]
  );
  const user = rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw Object.assign(new Error('Invalid User ID or password.'), { statusCode: 401 });
  }
  if (user.status !== 'Active') {
    throw Object.assign(new Error('This user account is inactive. Contact Owner / Admin.'), { statusCode: 403 });
  }
  const roleRes = await client.query('SELECT * FROM roles WHERE id = $1', [user.role_id]);
  const roleName = roleRes.rows[0]?.name || 'Staff';
  await writeAudit(client, 'Authentication', 'User Login', `Signed in as ${user.username} (${roleName})`, {
    user: user.name,
    role: roleName
  });
  return { user: mapUser(user) };
}));

app.post('/api/auth/logout', withTx(async (req, client) => {
  const actor = req.body?.actor || {};
  await writeAudit(client, 'Authentication', 'User Logout', `Signed out ${actor.user || 'user'}`, actor);
  return { ok: true };
}));

// Users & Roles
app.post('/api/users', withTx(async (req, client) => {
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
  const cleanEmail = String(email || '').trim();
  const cleanPassword = String(password || '');

  if (!cleanUsername || !cleanName || !cleanEmail) {
    throw Object.assign(new Error('User ID, name, and email are required.'), { statusCode: 400 });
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
    [id, cleanUsername, cleanName, cleanEmail, roleId, phone, shift, hashPassword(cleanPassword)]
  );
  await writeAudit(client, 'Users & Roles', 'User Created', `Added staff user ${cleanName} (${cleanUsername})`, actor);
  return { item: mapUser(rows[0]) };
}));

app.patch('/api/users/:id/password', withTx(async (req, client) => {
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

app.patch('/api/users/:id/toggle', withTx(async (req, client) => {
  const { id } = req.params;
  const { rows } = await client.query(
    `UPDATE users SET status = CASE WHEN status = 'Active' THEN 'Inactive' ELSE 'Active' END WHERE id = $1 RETURNING *`,
    [id]
  );
  if (!rows[0]) throw Object.assign(new Error('User not found'), { statusCode: 404 });
  await writeAudit(client, 'Users & Roles', 'Status Changed', `Toggled active status for ${id}`, req.body?.actor);
  return { item: mapUser(rows[0]) };
}));

app.patch('/api/roles/:id/permissions', withTx(async (req, client) => {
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
app.post('/api/customers', withTx(async (req, client) => {
  const p = req.body || {};
  const companyName = String(p.companyName || '').trim();
  if (!companyName) {
    throw Object.assign(new Error('Company name is required.'), { statusCode: 400 });
  }
  const dup = await client.query('SELECT * FROM customers WHERE LOWER(TRIM(company_name)) = LOWER(TRIM($1))', [companyName]);
  if (dup.rows[0]) {
    return { item: mapCustomer(dup.rows[0]), duplicate: true };
  }
  const code = await nextCode(client, 'CUST-', 'customers', 'customer_code');
  const { rows } = await client.query(
    `INSERT INTO customers (id, customer_code, company_name, contact_person, mobile, whatsapp, email, address, gst_number, state, status, notes, created_at)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, 'Active', $10, $11) RETURNING *`,
    [
      code,
      companyName,
      p.contactPerson || '',
      p.mobile || '',
      p.whatsapp || p.mobile || '',
      p.email || '',
      p.address || '',
      p.gstNumber || '',
      p.state || 'Gujarat',
      p.notes || '',
      todayISO()
    ]
  );
  await writeAudit(client, 'Customers', 'Customer Created', `Created ${companyName} (${code})`, p.actor);
  return { item: mapCustomer(rows[0]), duplicate: false };
}));

app.put('/api/customers/:id', withTx(async (req, client) => {
  const { id } = req.params;
  const p = req.body;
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
      notes = COALESCE($9, notes)
     WHERE id = $10 RETURNING *`,
    [p.companyName, p.contactPerson, p.mobile, p.whatsapp, p.email, p.address, p.gstNumber, p.state, p.notes, id]
  );
  if (!rows[0]) throw Object.assign(new Error('Customer not found'), { statusCode: 404 });
  await writeAudit(client, 'Customers', 'Customer Updated', `Updated customer profile ${id}`, p.actor);
  return { item: mapCustomer(rows[0]) };
}));

app.patch('/api/customers/:id/toggle', withTx(async (req, client) => {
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
app.post('/api/quotations', withTx(async (req, client) => {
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

app.patch('/api/quotations/:id/status', withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body;
  const { rows } = await client.query('UPDATE quotations SET status = $1 WHERE id = $2 RETURNING *', [status, id]);
  if (!rows[0]) throw Object.assign(new Error('Quotation not found'), { statusCode: 404 });
  await writeAudit(client, 'Quotations', 'Status Updated', `${id} marked ${status}`, actor);
  return { item: mapQuotation(rows[0]) };
}));

app.put('/api/quotations/:id', withTx(async (req, client) => {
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

app.post('/api/quotations/:id/convert', withTx(async (req, client) => {
  const { id } = req.params;
  const { rows } = await client.query('SELECT * FROM quotations WHERE id = $1', [id]);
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
app.post('/api/jobs', withTx(async (req, client) => {
  const p = req.body || {};
  const partName = String(p.partName || '').trim();
  if (!partName) {
    throw Object.assign(new Error('Project / HVAC work title is required.'), { statusCode: 400 });
  }
  const jobNum = await nextCode(client, 'JOB-2026-', 'jobs', 'job_number');
  const { rows } = await client.query(
    `INSERT INTO jobs (id, job_number, customer_id, customer_po_number, business_line, part_name, drawing_number, drawing_revision, part_description, material_grade, raw_material_size, site_location, quantity, completed_qty, rejected_qty, machine_id, operations, rate_per_piece, estimated_cost_per_piece, estimated_machining_time_hrs, start_date, expected_delivery_date, actual_completion_date, priority, status, special_instructions, attachments, quotation_id)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, 0, $13, $14, $15, $16, $17, $18, $19, '', $20, $21, $22, $23, $24) RETURNING *`,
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
      p.quotationId || ''
    ]
  );
  await writeAudit(client, 'Projects & Jobs', 'Job Created', `Created ${jobNum} (${partName})`, p.actor);
  return { item: mapJob(rows[0]) };
}));

app.patch('/api/jobs/:id', withTx(async (req, client) => {
  const { id } = req.params;
  const u = req.body;
  const actualDate = u.status === 'Completed' ? todayISO() : null;
  const { rows } = await client.query(
    `UPDATE jobs SET
      status = COALESCE($1, status),
      actual_completion_date = CASE WHEN $2 IS NOT NULL AND actual_completion_date = '' THEN $2 ELSE actual_completion_date END
     WHERE id = $3 RETURNING *`,
    [u.status, actualDate, id]
  );
  if (!rows[0]) throw Object.assign(new Error('Job not found'), { statusCode: 404 });
  await writeAudit(client, 'Projects & Jobs', 'Job Updated', `Updated ${id}${u.status ? ` → ${u.status}` : ''}`, u.actor);
  return { item: mapJob(rows[0]) };
}));

// Site Work Logs
app.post('/api/site-logs', withTx(async (req, client) => {
  const p = req.body || {};
  const jobId = requireId(p.jobId, 'Project / Job');
  const jobRes = await client.query('SELECT * FROM jobs WHERE id = $1', [jobId]);
  if (!jobRes.rows[0]) throw Object.assign(new Error('Selected project / job was not found.'), { statusCode: 404 });

  const id = await nextCode(client, 'SIT-', 'site_logs', 'id');
  const completedQty = toNum(p.completedQty, 0);
  const rejectedQty = toNum(p.rejectedQty, 0);
  const { rows } = await client.query(
    `INSERT INTO site_logs (id, date, job_id, machine_id, operator_name, shift, planned_qty, completed_qty, rejected_qty, production_time_hrs, downtime_hrs, downtime_reason, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
    [
      id,
      todayISO(),
      jobId,
      p.machineId || '',
      p.operatorName || '',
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

  const j = jobRes.rows[0];
  const newCompleted = Math.min(Number(j.quantity), Number(j.completed_qty || 0) + completedQty);
  const newRejected = Number(j.rejected_qty || 0) + rejectedQty;
  let nextStatus = j.status;
  if (['PO Received', 'Material Pending', 'Site Survey'].includes(j.status)) nextStatus = 'Work in Progress';
  if (newCompleted >= Number(j.quantity) && nextStatus === 'Work in Progress') nextStatus = 'Testing & Commissioning';
  const upd = await client.query(
    'UPDATE jobs SET completed_qty = $1, rejected_qty = $2, status = $3 WHERE id = $4 RETURNING *',
    [newCompleted, newRejected, nextStatus, jobId]
  );
  const updatedJob = mapJob(upd.rows[0]);

  await writeAudit(client, 'Site Work', 'Site Log Saved', `${jobId}: +${completedQty} completed (${p.operatorName})`, p.actor);
  return { item: mapSiteLog(rows[0]), updatedJob };
}));

// AMC & Service Contracts
app.post('/api/amc', withTx(async (req, client) => {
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

app.patch('/api/amc/:id/status', withTx(async (req, client) => {
  const { id } = req.params;
  const { status, actor } = req.body;
  const { rows } = await client.query('UPDATE amc_contracts SET status = $1 WHERE id = $2 RETURNING *', [status, id]);
  if (!rows[0]) throw Object.assign(new Error('AMC Contract not found'), { statusCode: 404 });
  await writeAudit(client, 'AMC & Service', 'Status Changed', `AMC ${id} → ${status}`, actor);
  return { item: mapAmc(rows[0]) };
}));

app.post('/api/service-logs', withTx(async (req, client) => {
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

app.patch('/api/service-logs/:id/complete', withTx(async (req, client) => {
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

// Materials & Stock Transactions
app.post('/api/materials', withTx(async (req, client) => {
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

app.post('/api/stock-transactions', withTx(async (req, client) => {
  const p = req.body || {};
  const materialId = requireId(p.materialId, 'Material');
  const matRes = await client.query('SELECT * FROM materials WHERE id = $1', [materialId]);
  const mat = matRes.rows[0];
  if (!mat) throw Object.assign(new Error('Material not found'), { statusCode: 404 });

  const qty = toNum(p.quantity, 0);
  if (qty <= 0) throw Object.assign(new Error('Quantity must be greater than zero.'), { statusCode: 400 });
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
app.post('/api/tooling', withTx(async (req, client) => {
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

app.post('/api/tooling-logs', withTx(async (req, client) => {
  const p = req.body || {};
  const toolingId = requireId(p.toolingId, 'Tool / Refrigerant item');
  const tRes = await client.query('SELECT * FROM tooling WHERE id = $1', [toolingId]);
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
app.post('/api/suppliers', withTx(async (req, client) => {
  const p = req.body || {};
  const name = String(p.name || '').trim();
  if (!name) throw Object.assign(new Error('Supplier name is required.'), { statusCode: 400 });
  const id = await nextCode(client, 'SUP-', 'suppliers', 'id');
  const { rows } = await client.query(
    `INSERT INTO suppliers (id, name, contact_person, phone, email, gst_number, address, materials_supplied, outstanding_balance)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0) RETURNING *`,
    [id, name, p.contactPerson || '', p.phone || '', p.email || '', p.gstNumber || '', p.address || '', p.materialsSupplied || '']
  );
  await writeAudit(client, 'Suppliers', 'Supplier Added', `Registered supplier ${name}`, p.actor);
  return { item: mapSupplier(rows[0]) };
}));

app.post('/api/purchase-orders', withTx(async (req, client) => {
  const p = req.body || {};
  const supplierId = requireId(p.supplierId, 'Supplier');
  const supCheck = await client.query('SELECT id FROM suppliers WHERE id = $1', [supplierId]);
  if (!supCheck.rows[0]) throw Object.assign(new Error('Selected supplier was not found.'), { statusCode: 404 });
  const itemName = String(p.itemName || '').trim();
  if (!itemName) throw Object.assign(new Error('Item description is required.'), { statusCode: 400 });

  const poNum = await nextCode(client, 'PO-2026-', 'purchase_orders', 'po_number');
  const { rows } = await client.query(
    `INSERT INTO purchase_orders (id, po_number, date, supplier_id, material_id, item_name, quantity, unit_price, status)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, 'Ordered') RETURNING *`,
    [poNum, todayISO(), supplierId, p.materialId || '', itemName, toNum(p.quantity, 1), toNum(p.unitPrice, 0)]
  );
  await writeAudit(client, 'Suppliers', 'PO Issued', `Issued ${poNum} for ${itemName}`, p.actor);
  return { item: mapPo(rows[0]) };
}));

app.post('/api/purchase-orders/:id/receive', withTx(async (req, client) => {
  const { id } = req.params;
  const poRes = await client.query('SELECT * FROM purchase_orders WHERE id = $1', [id]);
  const po = poRes.rows[0];
  if (!po || po.status === 'Received') throw Object.assign(new Error('PO not found or already received'), { statusCode: 400 });

  const updPo = await client.query(`UPDATE purchase_orders SET status = 'Received' WHERE id = $1 RETURNING *`, [id]);
  const poTotal = Number(po.quantity) * Number(po.unit_price);
  const updSup = await client.query(
    'UPDATE suppliers SET outstanding_balance = outstanding_balance + $1 WHERE id = $2 RETURNING *',
    [poTotal, po.supplier_id]
  );

  let stockTx = null;
  let updatedMaterial = null;
  if (po.material_id) {
    const matRes = await client.query('SELECT * FROM materials WHERE id = $1', [po.material_id]);
    if (matRes.rows[0]) {
      const txId = await nextCode(client, 'STK-', 'stock_transactions', 'id');
      const txRes = await client.query(
        `INSERT INTO stock_transactions (id, date, type, material_id, job_id, quantity, scrap_qty, unit_cost, reference, notes)
         VALUES ($1, $2, 'Inward', $3, '', $4, 0, $5, $6, $7) RETURNING *`,
        [txId, todayISO(), po.material_id, Number(po.quantity), Number(matRes.rows[0].purchase_price), po.po_number, `Received against ${po.po_number}`]
      );
      stockTx = mapStockTx(txRes.rows[0]);
      const matUpd = await client.query('UPDATE materials SET stock_qty = stock_qty + $1 WHERE id = $2 RETURNING *', [Number(po.quantity), po.material_id]);
      updatedMaterial = mapMaterial(matUpd.rows[0]);
    }
  }
  await writeAudit(client, 'Suppliers', 'PO Received', `Received ${po.po_number}`, req.body?.actor);
  return { po: mapPo(updPo.rows[0]), supplier: updSup.rows[0] ? mapSupplier(updSup.rows[0]) : null, stockTx, updatedMaterial };
}));

app.post('/api/suppliers/:id/pay', withTx(async (req, client) => {
  const { id } = req.params;
  const amt = Number(req.body.amount || 0);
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

// Invoices & Payments
app.post('/api/invoices', withTx(async (req, client) => {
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

app.post('/api/payments', withTx(async (req, client) => {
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

// Expenses
app.post('/api/expenses', withTx(async (req, client) => {
  const p = req.body || {};
  const category = String(p.category || '').trim();
  if (!category) throw Object.assign(new Error('Expense category is required.'), { statusCode: 400 });
  const id = await nextCode(client, 'EXP-', 'expenses', 'id');
  const amt = toNum(p.amount, 0);
  const { rows } = await client.query(
    `INSERT INTO expenses (id, date, category, description, amount, vendor, job_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [id, todayISO(), category, p.description || '', amt, p.vendor || '', p.jobId || '']
  );
  await writeAudit(client, 'Expenses', 'Expense Recorded', `${category}: ₹${amt}`, p.actor);
  return { item: mapExpense(rows[0]) };
}));

// Testing & Commissioning
app.post('/api/inspections', withTx(async (req, client) => {
  const p = req.body || {};
  const jobId = requireId(p.jobId, 'Project / Job');
  const jobCheck = await client.query('SELECT id FROM jobs WHERE id = $1', [jobId]);
  if (!jobCheck.rows[0]) throw Object.assign(new Error('Selected project / job was not found.'), { statusCode: 404 });

  const id = await nextCode(client, 'TC-2026-', 'inspections', 'id');
  const { rows } = await client.query(
    `INSERT INTO inspections (id, job_id, drawing_revision, date, inspector, inspected_qty, accepted_qty, rejected_qty, rework_qty, status, parameters, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [
      id,
      jobId,
      p.drawingRevision || 'Rev A',
      todayISO(),
      p.inspector || 'Engineer',
      toNum(p.inspectedQty, 0),
      toNum(p.acceptedQty, 0),
      toNum(p.rejectedQty, 0),
      toNum(p.reworkQty, 0),
      p.status || 'Passed',
      JSON.stringify(Array.isArray(p.parameters) ? p.parameters : []),
      p.notes || ''
    ]
  );
  let updatedJob = null;
  if (p.status === 'Passed') {
    const jobRes = await client.query(
      `UPDATE jobs SET status = 'Completed', actual_completion_date = CASE WHEN actual_completion_date = '' THEN $1 ELSE actual_completion_date END WHERE id = $2 RETURNING *`,
      [todayISO(), jobId]
    );
    if (jobRes.rows[0]) updatedJob = mapJob(jobRes.rows[0]);
  }
  await writeAudit(client, 'Testing & Commissioning', 'Report Logged', `${id} for ${jobId}: ${p.status}`, p.actor);
  return { item: mapInspection(rows[0]), updatedJob };
}));

// Dispatch
app.post('/api/dispatches', withTx(async (req, client) => {
  const p = req.body || {};
  const jobId = requireId(p.jobId, 'Project / Job');
  const existingJob = await client.query('SELECT id, customer_id FROM jobs WHERE id = $1', [jobId]);
  if (!existingJob.rows[0]) throw Object.assign(new Error('Selected project / job was not found.'), { statusCode: 404 });

  const customerId = nullableId(p.customerId) || existingJob.rows[0].customer_id || null;
  const dispatchNumber = await nextCode(client, 'DC-2026-', 'dispatches', 'dispatch_number');
  const challanNumber = await nextCode(client, 'CHLN-2026-', 'dispatches', 'challan_number');
  const { rows } = await client.query(
    `INSERT INTO dispatches (id, dispatch_number, challan_number, date, job_id, customer_id, dispatch_qty, transporter, vehicle_number, eway_bill_number, notes)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [dispatchNumber, challanNumber, todayISO(), jobId, customerId, toNum(p.dispatchQty, 0), p.transporter || '', p.vehicleNumber || '', p.ewayBillNumber || '', p.notes || '']
  );
  const jobRes = await client.query(`UPDATE jobs SET status = 'Dispatched' WHERE id = $1 RETURNING *`, [jobId]);
  await writeAudit(client, 'Dispatch', 'Dispatched', `${dispatchNumber} for ${jobId}`, p.actor);
  return { item: mapDispatch(rows[0]), updatedJob: jobRes.rows[0] ? mapJob(jobRes.rows[0]) : null };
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

const server = app.listen(PORT, () => {
  console.log(`AB ENTERPRISE HVAC API listening on http://localhost:${PORT}`);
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

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down API and PostgreSQL pool...`);
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  if (initRetryTimer) clearTimeout(initRetryTimer);
  server.close(async () => {
    try {
      await pool.end();
    } catch (err) {
      console.error('Error closing PostgreSQL pool:', err.message);
    }
    process.exit(0);
  });
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(0), 10000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (err) => {
  console.error('Unhandled promise rejection:', err?.message || err);
});
