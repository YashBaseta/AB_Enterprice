const crypto = require('crypto');

const FORBIDDEN_PRICING_KEYS = new Set([
  'unitprice',
  'unit_price',
  'rate',
  'price',
  'materialrate',
  'material_rate',
  'itemcost',
  'item_cost',
  'cost',
  'taxamount',
  'tax_amount',
  'tax',
  'gstamount',
  'gst_amount',
  'gstrate',
  'gst_rate',
  'discount',
  'discountpercent',
  'discount_percent',
  'subtotal',
  'sub_total',
  'grandtotal',
  'grand_total',
  'purchasevalue',
  'purchase_value',
  'amount',
  'rateperpiece',
  'rate_per_piece'
]);

const MR_TRANSITIONS = {
  'Pending Admin Review': new Set(['Under Review', 'Partially Approved', 'Approved', 'Rejected']),
  'Under Review': new Set(['Partially Approved', 'Approved', 'Rejected']),
  'Partially Approved': new Set(['Under Review', 'Approved', 'Rejected', 'PO Generated', 'Partially Ordered']),
  Approved: new Set(['Under Review', 'Partially Approved', 'Rejected', 'PO Generated', 'Partially Ordered']),
  Rejected: new Set([]),
  'PO Generated': new Set(['Partially Ordered', 'Ordered', 'Partially Received', 'Approved', 'Partially Approved']),
  'Partially Ordered': new Set(['PO Generated', 'Partially Ordered', 'Ordered', 'Partially Received', 'Approved', 'Partially Approved']),
  Ordered: new Set(['Partially Received', 'Completed', 'Partially Ordered', 'Approved', 'Partially Approved']),
  'Partially Received': new Set(['Partially Received', 'Completed']),
  Completed: new Set([])
};

const PO_TRANSITIONS = {
  Draft: new Set(['Sent to Vendor', 'Cancelled']),
  'Sent to Vendor': new Set(['Acknowledged', 'Partially Received', 'Fully Received', 'Cancelled']),
  Acknowledged: new Set(['Partially Received', 'Fully Received', 'Cancelled']),
  'Partially Received': new Set(['Partially Received', 'Fully Received']),
  'Fully Received': new Set(['Completed']),
  Completed: new Set([]),
  Cancelled: new Set([])
};

const MATERIAL_CATEGORIES = [
  'VRF / AC Units',
  'Copper Piping & Fittings',
  'MS / CHW Piping',
  'Ducting & Grilles',
  'Insulation & Cladding',
  'Electrical & Control Cables',
  'Drain Piping & Accessories',
  'Fasteners, Supports & Consumables'
];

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

function assertNoPricingFields(value, seen = new Set()) {
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) assertNoPricingFields(item, seen);
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    const cleanKey = String(k).trim().toLowerCase();
    if (FORBIDDEN_PRICING_KEYS.has(cleanKey)) {
      throw Object.assign(
        new Error(`Forbidden pricing field "${k}": material pricing is strictly prohibited in this module.`),
        { statusCode: 400 }
      );
    }
    if (v && typeof v === 'object') {
      assertNoPricingFields(v, seen);
    }
  }
}

async function nextSeqCode(client, prefix, table, column, pad = 4) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${table}:${column}:${prefix}`]);
  const { rows } = await client.query(`SELECT ${column} AS val FROM ${table} WHERE ${column} LIKE $1`, [`${prefix}%`]);
  let maxNum = 0;
  for (const r of rows) {
    const m = String(r.val || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, '0')}`;
}

function normalizeStr(v) {
  return String(v || '').trim().toLowerCase();
}

function jobMatchesUser(job, user) {
  if (!job || !user) return false;
  if (job.assigned_technician_id && user.id && job.assigned_technician_id === user.id) {
    return true;
  }
  const tech = normalizeStr(job.assigned_technician);
  if (!tech) return false;
  return (
    (user.name && tech === normalizeStr(user.name)) ||
    (user.username && tech === normalizeStr(user.username)) ||
    (user.id && tech === normalizeStr(user.id))
  );
}

const mapMrItem = (r) => ({
  id: r.id,
  materialRequestId: r.material_request_id,
  lineOrder: Number(r.line_order || 0),
  materialName: r.material_name,
  materialCategory: r.material_category,
  description: r.description,
  specifications: r.specifications,
  requestedQty: Number(r.requested_qty || 0),
  unit: r.unit,
  remarks: r.remarks,
  attachmentName: r.attachment_name || '',
  attachmentData: r.attachment_data || '',
  approvedQty: Number(r.approved_qty || 0),
  itemStatus: r.item_status,
  adminRemarks: r.admin_remarks || ''
});

const mapMr = (r) => ({
  id: r.id,
  requestNumber: r.request_number,
  jobId: r.job_id,
  projectName: r.project_name,
  projectLocation: r.project_location,
  technicianId: r.technician_id,
  technicianName: r.technician_name,
  requestDate: r.request_date,
  status: r.status,
  reviewNotes: r.review_notes || '',
  reviewedBy: r.reviewed_by || '',
  reviewedAt: r.reviewed_at || '',
  createdAt: r.created_at,
  updatedAt: r.updated_at
});

const mapVendor = (r) => ({
  id: r.id,
  vendorName: r.vendor_name,
  companyName: r.company_name,
  contactPerson: r.contact_person,
  email: r.email,
  phone: r.phone,
  address: r.address,
  gstNumber: r.gst_number,
  paymentTerms: r.payment_terms,
  status: r.status,
  createdAt: r.created_at,
  updatedAt: r.updated_at
});

const mapPo = (r) => ({
  id: r.id,
  poNumber: r.po_number,
  materialRequestId: r.material_request_id || '',
  requestNumber: r.request_number || '',
  projectId: r.project_id || '',
  projectName: r.project_name || '',
  projectLocation: r.project_location || '',
  technicianName: r.technician_name || '',
  vendorId: r.vendor_id || '',
  vendorName: r.vendor_name,
  vendorCompany: r.vendor_company,
  vendorContact: r.vendor_contact,
  vendorEmail: r.vendor_email,
  vendorPhone: r.vendor_phone,
  vendorAddress: r.vendor_address,
  vendorGst: r.vendor_gst,
  poDate: r.po_date,
  expectedDeliveryDate: r.expected_delivery_date,
  deliveryAddress: r.delivery_address,
  paymentTerms: r.payment_terms,
  deliveryInstructions: r.delivery_instructions,
  remarks: r.remarks,
  termsConditions: r.terms_conditions,
  status: r.status,
  sentAt: r.sent_at || '',
  sentRecipient: r.sent_recipient || '',
  createdBy: r.created_by || '',
  createdAt: r.created_at,
  updatedAt: r.updated_at
});

const mapPoItem = (r) => ({
  id: r.id,
  purchaseOrderId: r.purchase_order_id,
  materialRequestItemId: r.material_request_item_id || '',
  materialName: r.material_name,
  materialCategory: r.material_category,
  description: r.description,
  specifications: r.specifications,
  orderedQty: Number(r.ordered_qty || 0),
  unit: r.unit,
  receivedQty: Number(r.received_qty || 0),
  damagedQty: Number(r.damaged_qty || 0),
  pendingQty: Math.max(0, Number(r.ordered_qty || 0) - Number(r.received_qty || 0)),
  remarks: r.remarks || ''
});

const mapReceipt = (r) => ({
  id: r.id,
  receiptNumber: r.receipt_number,
  purchaseOrderId: r.purchase_order_id,
  poNumber: r.po_number,
  purchaseOrderItemId: r.purchase_order_item_id,
  materialName: r.material_name,
  orderedQty: Number(r.ordered_qty || 0),
  previouslyReceivedQty: Number(r.previously_received_qty || 0),
  newlyReceivedQty: Number(r.newly_received_qty || 0),
  pendingQty: Number(r.pending_qty || 0),
  damagedQty: Number(r.damaged_qty || 0),
  receivedDate: r.received_date,
  challanNumber: r.challan_number || '',
  deliveryRemarks: r.delivery_remarks || '',
  supportingDocumentName: r.supporting_document_name || '',
  supportingDocumentData: r.supporting_document_data || '',
  recordedBy: r.recorded_by || '',
  createdAt: r.created_at
});

const mapNotification = (r) => ({
  id: r.id,
  type: r.type,
  title: r.title,
  message: r.message,
  requestId: r.request_id,
  requestNumber: r.request_number,
  projectName: r.project_name,
  projectLocation: r.project_location,
  technicianName: r.technician_name,
  submissionDate: r.submission_date,
  materialCount: Number(r.material_count || 0),
  targetRole: r.target_role,
  targetPage: r.target_page,
  isRead: Boolean(r.is_read),
  createdAt: r.created_at
});

const mapHistory = (r) => ({
  id: r.id,
  fromStatus: r.from_status,
  toStatus: r.to_status,
  action: r.action,
  remarks: r.remarks,
  actorName: r.actor_name,
  actorRole: r.actor_role,
  createdAt: r.created_at
});

function hasProcurementAdminAccess(auth) {
  if (!auth) return true;
  if (auth.roleId === 'role-owner') return true;
  return Array.isArray(auth.permissions) && auth.permissions.includes('procurement');
}

function hydrateMaterialRequests(mrRows, mrItemRows, poRows, poItemRows, receiptRows, mrHistRows) {
  const itemsByMr = new Map();
  mrItemRows.forEach((it) => {
    const mapped = mapMrItem(it);
    if (!itemsByMr.has(mapped.materialRequestId)) itemsByMr.set(mapped.materialRequestId, []);
    itemsByMr.get(mapped.materialRequestId).push(mapped);
  });

  const orderedByMrItem = new Map();
  const poStatusById = new Map();
  poRows.forEach((po) => poStatusById.set(po.id, po.status));
  poItemRows.forEach((pi) => {
    if (!pi.material_request_item_id) return;
    const status = poStatusById.get(pi.purchase_order_id);
    if (status === 'Cancelled') return;
    const prev = orderedByMrItem.get(pi.material_request_item_id) || 0;
    orderedByMrItem.set(pi.material_request_item_id, prev + Number(pi.ordered_qty || 0));
  });

  const posByMr = new Map();
  poRows.forEach((po) => {
    const mappedPo = mapPo(po);
    if (!mappedPo.materialRequestId) return;
    if (!posByMr.has(mappedPo.materialRequestId)) posByMr.set(mappedPo.materialRequestId, []);
    posByMr.get(mappedPo.materialRequestId).push(mappedPo);
  });

  const histByMr = new Map();
  mrHistRows.forEach((h) => {
    if (!histByMr.has(h.material_request_id)) histByMr.set(h.material_request_id, []);
    histByMr.get(h.material_request_id).push(mapHistory(h));
  });

  return mrRows.map((row) => {
    const mr = mapMr(row);
    const items = (itemsByMr.get(mr.id) || [])
      .sort((a, b) => a.lineOrder - b.lineOrder)
      .map((it) => {
        const orderedQty = orderedByMrItem.get(it.id) || 0;
        const remainingApprovedQty = Math.max(0, Number(it.approvedQty || 0) - orderedQty);
        return { ...it, orderedQty, remainingApprovedQty };
      });
    return {
      ...mr,
      items,
      purchaseOrders: posByMr.get(mr.id) || [],
      history: histByMr.get(mr.id) || []
    };
  });
}

function hydratePurchaseOrders(poRows, poItemRows, receiptRows, poHistRows) {
  const itemsByPo = new Map();
  poItemRows.forEach((it) => {
    const mapped = mapPoItem(it);
    if (!itemsByPo.has(mapped.purchaseOrderId)) itemsByPo.set(mapped.purchaseOrderId, []);
    itemsByPo.get(mapped.purchaseOrderId).push(mapped);
  });

  const receiptsByPo = new Map();
  receiptRows.forEach((rc) => {
    const mapped = mapReceipt(rc);
    if (!receiptsByPo.has(mapped.purchaseOrderId)) receiptsByPo.set(mapped.purchaseOrderId, []);
    receiptsByPo.get(mapped.purchaseOrderId).push(mapped);
  });

  const histByPo = new Map();
  poHistRows.forEach((h) => {
    if (!histByPo.has(h.purchase_order_id)) histByPo.set(h.purchase_order_id, []);
    histByPo.get(h.purchase_order_id).push(mapHistory(h));
  });

  return poRows.map((row) => {
    const po = mapPo(row);
    const items = itemsByPo.get(po.id) || [];
    const totalOrderedQty = items.reduce((s, i) => s + i.orderedQty, 0);
    const totalReceivedQty = items.reduce((s, i) => s + i.receivedQty, 0);
    const totalDamagedQty = items.reduce((s, i) => s + i.damagedQty, 0);
    const totalPendingQty = Math.max(0, totalOrderedQty - totalReceivedQty);
    return {
      ...po,
      items,
      totalOrderedQty,
      totalReceivedQty,
      totalDamagedQty,
      totalPendingQty,
      receipts: receiptsByPo.get(po.id) || [],
      history: histByPo.get(po.id) || []
    };
  });
}

async function addMrHistory(client, mrId, fromStatus, toStatus, action, remarks, actor) {
  const id = `MRH-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await client.query(
    `INSERT INTO material_request_history (id, material_request_id, from_status, to_status, action, remarks, actor_name, actor_role, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, mrId, fromStatus || '', toStatus, action, remarks || '', actor?.user || 'System', actor?.role || '', nowTimestamp()]
  );
}

async function addPoHistory(client, poId, fromStatus, toStatus, action, remarks, actor) {
  const id = `POH-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await client.query(
    `INSERT INTO purchase_order_history (id, purchase_order_id, from_status, to_status, action, remarks, actor_name, actor_role, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, poId, fromStatus || '', toStatus, action, remarks || '', actor?.user || 'System', actor?.role || '', nowTimestamp()]
  );
}

async function recalculateMrProcurementStatus(client, mrId, actor, reasonRemarks = '') {
  if (!mrId) return;
  const mrRes = await client.query('SELECT * FROM material_requests WHERE id = $1 FOR UPDATE', [mrId]);
  const mr = mrRes.rows[0];
  if (!mr) return;
  if (['Pending Admin Review', 'Under Review', 'Rejected'].includes(mr.status)) return;

  const itemRes = await client.query('SELECT * FROM material_request_items WHERE material_request_id = $1', [mrId]);
  const approvedItems = itemRes.rows.filter((it) => it.item_status === 'Approved' && Number(it.approved_qty) > 0);
  const allRequestedApproved = itemRes.rows.every(
    (it) => it.item_status === 'Approved' && Number(it.approved_qty) === Number(it.requested_qty)
  );
  const baseReviewStatus = allRequestedApproved ? 'Approved' : 'Partially Approved';

  const poRes = await client.query(
    `SELECT * FROM procurement_purchase_orders WHERE material_request_id = $1 AND status <> 'Cancelled'`,
    [mrId]
  );
  const activePos = poRes.rows;
  let nextStatus = mr.status;

  if (activePos.length === 0) {
    nextStatus = baseReviewStatus;
  } else {
    const poIds = activePos.map((p) => p.id);
    const poiRes = await client.query(
      `SELECT * FROM procurement_po_items WHERE purchase_order_id = ANY($1::text[])`,
      [poIds]
    );
    const orderedByItem = new Map();
    poiRes.rows.forEach((pi) => {
      if (!pi.material_request_item_id) return;
      orderedByItem.set(pi.material_request_item_id, (orderedByItem.get(pi.material_request_item_id) || 0) + Number(pi.ordered_qty || 0));
    });
    const allApprovedOrdered =
      approvedItems.length > 0 &&
      approvedItems.every((it) => (orderedByItem.get(it.id) || 0) >= Number(it.approved_qty));

    const totalReceived = poiRes.rows.reduce((s, pi) => s + Number(pi.received_qty || 0), 0);
    const allPosDelivered = activePos.every((p) => ['Fully Received', 'Completed'].includes(p.status));
    const allPosSent = activePos.every((p) => p.status !== 'Draft');

    if (allApprovedOrdered && allPosDelivered) {
      nextStatus = 'Completed';
    } else if (totalReceived > 0) {
      nextStatus = 'Partially Received';
    } else if (!allApprovedOrdered) {
      nextStatus = 'Partially Ordered';
    } else if (allPosSent) {
      nextStatus = 'Ordered';
    } else {
      nextStatus = 'PO Generated';
    }
  }

  if (nextStatus !== mr.status) {
    await client.query('UPDATE material_requests SET status = $1, updated_at = $2 WHERE id = $3', [
      nextStatus,
      nowTimestamp(),
      mrId
    ]);
    await addMrHistory(client, mrId, mr.status, nextStatus, 'Procurement Progress Update', reasonRemarks || `Status updated to ${nextStatus}`, actor);
  }
}

async function fetchProcurementBootstrap(client, auth) {
  const isAdmin = hasProcurementAdminAccess(auth);
  const canReadMr = isAdmin || (Array.isArray(auth?.permissions) && auth.permissions.includes('material_requests'));
  if (!canReadMr) {
    return {
      materialRequests: [],
      vendors: [],
      procurementOrders: [],
      materialReceipts: [],
      procurementNotifications: []
    };
  }

  const [mrRes, mrItemRes, poRes, poItemRes, rcRes, mrHistRes, poHistRes, vendorRes, notifRes] = await Promise.all([
    client.query('SELECT * FROM material_requests ORDER BY created_at DESC, id DESC'),
    client.query('SELECT * FROM material_request_items ORDER BY line_order ASC, id ASC'),
    client.query('SELECT * FROM procurement_purchase_orders ORDER BY created_at DESC, id DESC'),
    client.query('SELECT * FROM procurement_po_items ORDER BY id ASC'),
    client.query('SELECT * FROM material_receipts ORDER BY created_at DESC, id DESC'),
    client.query('SELECT * FROM material_request_history ORDER BY created_at DESC, id DESC'),
    client.query('SELECT * FROM purchase_order_history ORDER BY created_at DESC, id DESC'),
    isAdmin ? client.query('SELECT * FROM vendors ORDER BY vendor_name ASC') : Promise.resolve({ rows: [] }),
    isAdmin ? client.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100') : Promise.resolve({ rows: [] })
  ]);

  let filteredMrRows = mrRes.rows;
  if (!isAdmin && auth?.roleId === 'role-operator') {
    const uid = auth.user?.id;
    const uname = normalizeStr(auth.user?.name);
    const ulogin = normalizeStr(auth.user?.username);
    const jobRes = await client.query('SELECT * FROM jobs');
    const assignedJobIds = new Set(jobRes.rows.filter((j) => jobMatchesUser(j, auth.user)).map((j) => j.id));
    filteredMrRows = filteredMrRows.filter(
      (r) =>
        (uid && r.technician_id === uid) ||
        (uname && normalizeStr(r.technician_name) === uname) ||
        (ulogin && normalizeStr(r.technician_name) === ulogin) ||
        assignedJobIds.has(r.job_id)
    );
  }

  const allowedMrIds = new Set(filteredMrRows.map((r) => r.id));
  const filteredMrItems = mrItemRes.rows.filter((it) => allowedMrIds.has(it.material_request_id));
  const filteredPoRows = isAdmin
    ? poRes.rows
    : poRes.rows.filter((po) => po.material_request_id && allowedMrIds.has(po.material_request_id));
  const allowedPoIds = new Set(filteredPoRows.map((p) => p.id));
  const filteredPoItems = poItemRes.rows.filter((pi) => allowedPoIds.has(pi.purchase_order_id));
  const filteredReceipts = rcRes.rows.filter((rc) => allowedPoIds.has(rc.purchase_order_id));
  const filteredMrHist = mrHistRes.rows.filter((h) => allowedMrIds.has(h.material_request_id));
  const filteredPoHist = poHistRes.rows.filter((h) => allowedPoIds.has(h.purchase_order_id));

  return {
    materialRequests: hydrateMaterialRequests(filteredMrRows, filteredMrItems, filteredPoRows, filteredPoItems, filteredReceipts, filteredMrHist),
    vendors: vendorRes.rows.map(mapVendor),
    procurementOrders: hydratePurchaseOrders(filteredPoRows, filteredPoItems, filteredReceipts, filteredPoHist),
    materialReceipts: filteredReceipts.map(mapReceipt),
    procurementNotifications: notifRes.rows.map(mapNotification)
  };
}

async function getDashboardStats(client) {
  const [mrRes, poRes] = await Promise.all([
    client.query('SELECT status, COUNT(*)::int AS cnt FROM material_requests GROUP BY status'),
    client.query('SELECT status, COUNT(*)::int AS cnt FROM procurement_purchase_orders GROUP BY status')
  ]);

  const mrCounts = Object.fromEntries(mrRes.rows.map((r) => [r.status, Number(r.cnt || 0)]));
  const poCounts = Object.fromEntries(poRes.rows.map((r) => [r.status, Number(r.cnt || 0)]));
  const totalRequests = Object.values(mrCounts).reduce((s, n) => s + n, 0);
  const purchaseOrdersGenerated = Object.values(poCounts).reduce((s, n) => s + n, 0);

  return {
    totalRequests,
    pendingRequests: mrCounts['Pending Admin Review'] || 0,
    underReview: mrCounts['Under Review'] || 0,
    approvedRequests: mrCounts['Approved'] || 0,
    partiallyApproved: mrCounts['Partially Approved'] || 0,
    rejectedRequests: mrCounts['Rejected'] || 0,
    purchaseOrdersGenerated,
    ordersPendingDelivery: (poCounts['Sent to Vendor'] || 0) + (poCounts['Acknowledged'] || 0) + (poCounts['Partially Received'] || 0) + (poCounts['Draft'] || 0),
    completedOrders: (poCounts['Fully Received'] || 0) + (poCounts['Completed'] || 0)
  };
}

module.exports = {
  FORBIDDEN_PRICING_KEYS,
  MATERIAL_CATEGORIES,
  MR_TRANSITIONS,
  PO_TRANSITIONS,
  todayISO,
  nowTimestamp,
  toNum,
  assertNoPricingFields,
  nextSeqCode,
  jobMatchesUser,
  hasProcurementAdminAccess,
  mapVendor,
  mapNotification,
  addMrHistory,
  addPoHistory,
  recalculateMrProcurementStatus,
  fetchProcurementBootstrap,
  getDashboardStats
};
