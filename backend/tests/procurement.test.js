const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const QA_DATABASE_URL = process.env.QA_DATABASE_URL || '';
const TEST_PORT = Number(process.env.QA_PROCUREMENT_PORT || 5097);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}/api`;

const ADMIN_USER = process.env.ADMIN_USER_ID || 'AB_Enterprise';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'Ab@enterprise#123';

async function api(method, reqPath, body, token) {
  const res = await fetch(`${BASE_URL}${reqPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, data: json };
}

function findPricingKeys(obj, trail = '') {
  const forbidden = new Set([
    'unitprice', 'unit_price', 'rate', 'price', 'itemcost', 'item_cost',
    'cost', 'taxamount', 'tax_amount', 'gstamount', 'gst_amount', 'gstrate',
    'gst_rate', 'discount', 'subtotal', 'grandtotal', 'grand_total', 'purchasevalue', 'amount'
  ]);
  const hits = [];
  if (!obj || typeof obj !== 'object') return hits;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => hits.push(...findPricingKeys(v, `${trail}[${i}]`)));
    return hits;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (forbidden.has(k.toLowerCase())) hits.push(`${trail}.${k}`);
    if (v && typeof v === 'object') hits.push(...findPricingKeys(v, `${trail}.${k}`));
  }
  return hits;
}

if (!QA_DATABASE_URL) {
  test('Material Request & Non-Priced PO Procurement Suite', {
    skip: 'Set QA_DATABASE_URL to an isolated test PostgreSQL database to run integration tests.'
  }, () => {});
} else {
  test('Material Request & Non-Priced PO Workflow, RBAC, Multi-Vendor, Receipts, and Zero-Pricing Audit', async (t) => {
    const srv = spawn('node', ['index.js'], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: QA_DATABASE_URL,
        DB_SSL: 'false',
        CORS_ORIGIN: 'http://127.0.0.1:4174',
        DB_KEEPALIVE_INTERVAL_MS: '0',
        AUTH_SECRET: process.env.QA_AUTH_SECRET || 'qa_procurement_test_secret_key',
        GST_API_KEY: 'test_dummy_key_do_not_call_live'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const checkPool = new Pool({ connectionString: QA_DATABASE_URL, ssl: false });

    t.after(async () => {
      try {
        srv.kill('SIGTERM');
      } catch {
        // ignore
      }
      await checkPool.end().catch(() => {});
    });

    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${TEST_PORT}/api/health`);
        const json = await res.json();
        if (res.ok && json.ok && json.initialized) {
          healthy = true;
          break;
        }
      } catch {
        // wait
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, 'QA backend did not become ready in time');

    const loginRes = await api('POST', '/auth/login', { userId: ADMIN_USER, password: ADMIN_PASS });
    assert.equal(loginRes.status, 200);
    const ownerToken = loginRes.data.token;

    const uidSuffix = Date.now().toString().slice(-5);
    const tech1Username = `tech_ramesh_${uidSuffix}`;
    const tech2Username = `tech_unassigned_${uidSuffix}`;

    const tech1Res = await api('POST', '/users', {
      username: tech1Username,
      password: 'TechPassword#1',
      name: `Ramesh QA ${uidSuffix}`,
      email: `ramesh.${uidSuffix}@abenterprise.local`,
      roleId: 'role-operator',
      phone: '9876543101'
    }, ownerToken);
    assert.equal(tech1Res.status, 200);
    const tech1Id = tech1Res.data.item.id;
    const tech1Name = tech1Res.data.item.name;

    const tech2Res = await api('POST', '/users', {
      username: tech2Username,
      password: 'TechPassword#2',
      name: `Unassigned QA ${uidSuffix}`,
      email: `unassigned.${uidSuffix}@abenterprise.local`,
      roleId: 'role-operator',
      phone: '9876543102'
    }, ownerToken);
    assert.equal(tech2Res.status, 200);

    const custRes = await api('POST', '/customers', {
      companyName: `PROC TEST CLIENT ${uidSuffix}`,
      mobile: '9898989801',
      state: 'Gujarat'
    }, ownerToken);
    assert.equal(custRes.status, 200);
    const custId = custRes.data.item.id;

    const job1Res = await api('POST', '/jobs', {
      customerId: custId,
      partName: `GIFT City Tower VRF ${uidSuffix}`,
      siteLocation: 'Tower 2, GIFT City, Gandhinagar',
      assignedTechnician: tech1Name,
      assignedTechnicianId: tech1Id
    }, ownerToken);
    assert.equal(job1Res.status, 200);
    const job1 = job1Res.data.item;

    const job2Res = await api('POST', '/jobs', {
      customerId: custId,
      partName: `SG Highway Chiller ${uidSuffix}`,
      siteLocation: 'Bodakdev, Ahmedabad',
      assignedTechnician: tech1Name,
      assignedTechnicianId: tech1Id
    }, ownerToken);
    assert.equal(job2Res.status, 200);
    const job2 = job2Res.data.item;

    const tech1Login = await api('POST', '/auth/login', { userId: tech1Username, password: 'TechPassword#1' });
    assert.equal(tech1Login.status, 200);
    const tech1Token = tech1Login.data.token;

    const tech2Login = await api('POST', '/auth/login', { userId: tech2Username, password: 'TechPassword#2' });
    assert.equal(tech2Login.status, 200);
    const tech2Token = tech2Login.data.token;

    // 1. Assigned projects check: 2 vs 0 projects
    const t1Projects = await api('GET', '/material-requests/assigned-projects', undefined, tech1Token);
    assert.equal(t1Projects.status, 200);
    assert.equal(t1Projects.data.projects.length, 2);

    const t2Projects = await api('GET', '/material-requests/assigned-projects', undefined, tech2Token);
    assert.equal(t2Projects.status, 200);
    assert.equal(t2Projects.data.projects.length, 0);

    // Unassigned tech trying to request for Tech 1's job -> 403 Forbidden
    const unauthMr = await api('POST', '/material-requests', {
      jobId: job1.id,
      items: [{ materialName: 'Copper Pipe', materialCategory: 'Copper Piping & Fittings', requestedQty: 10, unit: 'Meters' }]
    }, tech2Token);
    assert.equal(unauthMr.status, 403);

    // 2. Quantity validation & Zero-Pricing rejection
    const zeroQtyRes = await api('POST', '/material-requests', {
      jobId: job1.id,
      items: [{ materialName: 'Copper Pipe', materialCategory: 'Copper Piping & Fittings', requestedQty: 0, unit: 'Meters' }]
    }, tech1Token);
    assert.equal(zeroQtyRes.status, 400);

    const pricingBlockedMr = await api('POST', '/material-requests', {
      jobId: job1.id,
      items: [{ materialName: 'Copper Pipe', materialCategory: 'Copper Piping & Fittings', requestedQty: 10, unit: 'Meters', unitPrice: 500 }]
    }, tech1Token);
    assert.equal(pricingBlockedMr.status, 400);

    // 3. Submit valid multi-item MR -> MR-2026-0001
    const mrCreateRes = await api('POST', '/material-requests', {
      jobId: job1.id,
      items: [
        {
          materialName: 'Hard Drawn Copper Pipe 1/2',
          materialCategory: 'Copper Piping & Fittings',
          description: 'Liquid line piping',
          specifications: '22G Mandev',
          requestedQty: 100,
          unit: 'Meters',
          remarks: 'Priority lot 1'
        },
        {
          materialName: 'Nitrile Rubber Insulation 13mm',
          materialCategory: 'Insulation & Cladding',
          description: 'Tube sleeve insulation',
          specifications: 'Armaflex Class O',
          requestedQty: 50,
          unit: 'Meters'
        },
        {
          materialName: 'Extra Drain Tee',
          materialCategory: 'Drain Piping & Accessories',
          description: 'Spare fittings',
          specifications: '25mm UPVC',
          requestedQty: 10,
          unit: 'Nos'
        }
      ]
    }, tech1Token);
    assert.equal(mrCreateRes.status, 200);
    const mr = mrCreateRes.data.item;
    assert.match(mr.requestNumber, /^MR-2026-\d{4}$/);
    assert.equal(mr.status, 'Pending Admin Review');
    assert.equal(mr.projectName, job1.partName);
    assert.equal(mr.projectLocation, job1.siteLocation);
    assert.equal(mr.technicianName, tech1Name);
    assert.equal(mr.items.length, 3);
    assert.deepEqual(findPricingKeys(mr), []);

    // Verify notification generated for Admin
    const notifRes = await api('GET', '/procurement/notifications', undefined, ownerToken);
    assert.equal(notifRes.status, 200);
    const notif = notifRes.data.items.find((n) => n.requestId === mr.id);
    assert.ok(notif);
    assert.equal(notif.materialCount, 3);
    assert.equal(notif.isRead, false);

    // Verify Unauthorized Admin Endpoints Return 403 for Technician
    assert.equal((await api('POST', `/material-requests/${mr.id}/review`, { decision: 'Approve All' }, tech1Token)).status, 403);
    assert.equal((await api('POST', '/procurement/vendors', { vendorName: 'Hack Vendor' }, tech1Token)).status, 403);
    assert.equal((await api('GET', '/procurement/dashboard', undefined, tech1Token)).status, 403);

    // 4. Full rejection test on a second MR
    const mr2Res = await api('POST', '/material-requests', {
      jobId: job2.id,
      items: [{ materialName: 'Duplicate Exhaust Fan', materialCategory: 'Ducting & Grilles', requestedQty: 2, unit: 'Nos' }]
    }, tech1Token);
    assert.equal(mr2Res.status, 200);
    const mr2 = mr2Res.data.item;
    const rejRes = await api('POST', `/material-requests/${mr2.id}/review`, {
      decision: 'Reject Request',
      reviewNotes: 'Already issued from store stock'
    }, ownerToken);
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.data.item.status, 'Rejected');

    // 5. Partial approval on MR1 + Quantity ceiling check
    const underReview = await api('PATCH', `/material-requests/${mr.id}/status`, { status: 'Under Review' }, ownerToken);
    assert.equal(underReview.status, 200);
    assert.equal(underReview.data.item.status, 'Under Review');

    const overApprove = await api('POST', `/material-requests/${mr.id}/review`, {
      decision: 'Custom',
      items: [{ id: mr.items[0].id, itemStatus: 'Approved', approvedQty: 120 }]
    }, ownerToken);
    assert.equal(overApprove.status, 400);

    const partialReview = await api('POST', `/material-requests/${mr.id}/review`, {
      decision: 'Custom',
      reviewNotes: '80m copper approved, drain tee cancelled',
      items: [
        { id: mr.items[0].id, itemStatus: 'Approved', approvedQty: 80, adminRemarks: '20m in godown' },
        { id: mr.items[1].id, itemStatus: 'Approved', approvedQty: 50 },
        { id: mr.items[2].id, itemStatus: 'Rejected', approvedQty: 0, adminRemarks: 'Not needed' }
      ]
    }, ownerToken);
    assert.equal(partialReview.status, 200);
    assert.equal(partialReview.data.item.status, 'Partially Approved');
    assert.equal(partialReview.data.item.items[0].requestedQty, 100);
    assert.equal(partialReview.data.item.items[0].approvedQty, 80);
    assert.equal(partialReview.data.item.items[2].itemStatus, 'Rejected');

    // 6. Vendors CRUD + Deactivation block
    const v1Res = await api('POST', '/procurement/vendors', {
      vendorName: `Gujarat Copper House ${uidSuffix}`,
      companyName: 'Gujarat Copper Traders LLP',
      contactPerson: 'Suresh Shah',
      email: 'sales@gujaratcopper.example.com',
      phone: '9825011122',
      address: 'GIDC Vatva, Ahmedabad',
      gstNumber: '24AAACG1234A1Z5',
      paymentTerms: '30 Days Credit'
    }, ownerToken);
    assert.equal(v1Res.status, 200);
    const vendorA = v1Res.data.item;
    assert.deepEqual(findPricingKeys(vendorA), []);

    const v2Res = await api('POST', '/procurement/vendors', {
      vendorName: `Armaflex Distributor ${uidSuffix}`,
      companyName: 'West India Insulation Co',
      contactPerson: 'Kiran Desai',
      email: 'orders@westinsul.example.com',
      phone: '9825033344',
      address: 'Naroda Industrial Estate, Ahmedabad',
      paymentTerms: 'Against Delivery'
    }, ownerToken);
    assert.equal(v2Res.status, 200);
    const vendorB = v2Res.data.item;

    await api('PATCH', `/procurement/vendors/${vendorB.id}/status`, { status: 'Inactive' }, ownerToken);
    const inactiveVendorPo = await api('POST', '/procurement/purchase-orders', {
      materialRequestId: mr.id,
      vendorId: vendorB.id,
      items: [{ materialRequestItemId: mr.items[1].id, orderedQty: 50 }]
    }, ownerToken);
    assert.equal(inactiveVendorPo.status, 400);
    await api('PATCH', `/procurement/vendors/${vendorB.id}/status`, { status: 'Active' }, ownerToken);

    // 7. Split Multi-Vendor POs + Over-Order / Duplicate PO Prevention
    const po1Res = await api('POST', '/procurement/purchase-orders', {
      materialRequestId: mr.id,
      vendorId: vendorA.id,
      expectedDeliveryDate: '2026-12-30',
      deliveryAddress: job1.siteLocation,
      deliveryInstructions: 'Deliver at Gate 1',
      items: [{ materialRequestItemId: mr.items[0].id, orderedQty: 80 }]
    }, ownerToken);
    assert.equal(po1Res.status, 200);
    const po1 = po1Res.data.item;
    assert.match(po1.poNumber, /^PO-2026-\d{4}$/);
    assert.equal(po1.status, 'Draft');
    assert.deepEqual(findPricingKeys(po1), []);

    const dupPo = await api('POST', '/procurement/purchase-orders', {
      materialRequestId: mr.id,
      vendorId: vendorA.id,
      items: [{ materialRequestItemId: mr.items[0].id, orderedQty: 1 }]
    }, ownerToken);
    assert.equal(dupPo.status, 400);

    // Order 30m of Insulation via manually written Vendor Name (no vendorId) + 20m via Vendor B -> PO-2026-0002 & PO-2026-0003
    const manualPoRes = await api('POST', '/procurement/purchase-orders', {
      materialRequestId: mr.id,
      vendorName: `Walk-In Insulation Mart ${uidSuffix}`,
      expectedDeliveryDate: '2026-12-31',
      deliveryAddress: job1.siteLocation,
      items: [{ materialRequestItemId: mr.items[1].id, orderedQty: 30 }]
    }, ownerToken);
    assert.equal(manualPoRes.status, 200);
    const manualPo = manualPoRes.data.item;
    assert.equal(manualPo.vendorId, '');
    assert.equal(manualPo.vendorName, `Walk-In Insulation Mart ${uidSuffix}`);

    const po2Res = await api('POST', '/procurement/purchase-orders', {
      materialRequestId: mr.id,
      vendorId: vendorB.id,
      expectedDeliveryDate: '2026-12-31',
      deliveryAddress: job1.siteLocation,
      items: [{ materialRequestItemId: mr.items[1].id, orderedQty: 20 }]
    }, ownerToken);
    assert.equal(po2Res.status, 200);
    const po2 = po2Res.data.item;

    await api('POST', `/procurement/purchase-orders/${manualPo.id}/send`, { recipientEmail: 'walkin@example.com' }, ownerToken);

    // 8. Failure handling + Send PO + Duplicate Send block
    const failSend = await api('POST', `/procurement/purchase-orders/${po1.id}/send`, {
      simulateFailure: true,
      recipientEmail: vendorA.email
    }, ownerToken);
    assert.equal(failSend.status, 502);
    const stillDraft = await api('GET', `/procurement/purchase-orders/${po1.id}`, undefined, ownerToken);
    assert.equal(stillDraft.data.item.status, 'Draft');

    const okSend1 = await api('POST', `/procurement/purchase-orders/${po1.id}/send`, {
      recipientEmail: vendorA.email
    }, ownerToken);
    assert.equal(okSend1.status, 200);
    assert.equal(okSend1.data.item.status, 'Sent to Vendor');

    const dupSend = await api('POST', `/procurement/purchase-orders/${po1.id}/send`, {
      recipientEmail: vendorA.email
    }, ownerToken);
    assert.equal(dupSend.status, 409);

    await api('POST', `/procurement/purchase-orders/${po2.id}/send`, { recipientEmail: vendorB.email }, ownerToken);

    // 9. Partial & Final Material Deliveries + Over-Receive Rejection
    const po1ItemId = po1.items[0].id;
    const overRec = await api('POST', `/procurement/purchase-orders/${po1.id}/receipts`, {
      challanNumber: 'DC-BAD',
      items: [{ purchaseOrderItemId: po1ItemId, newlyReceivedQty: 81 }]
    }, ownerToken);
    assert.equal(overRec.status, 400);

    const partRec = await api('POST', `/procurement/purchase-orders/${po1.id}/receipts`, {
      challanNumber: 'DC-001',
      deliveryRemarks: 'First lot of 50m',
      items: [{ purchaseOrderItemId: po1ItemId, newlyReceivedQty: 50, damagedQty: 0 }]
    }, ownerToken);
    assert.equal(partRec.status, 200);
    assert.equal(partRec.data.item.status, 'Partially Received');
    assert.equal(partRec.data.item.totalPendingQty, 30);
    assert.equal(partRec.data.materialRequest.status, 'Partially Received');
    assert.deepEqual(findPricingKeys(partRec.data), []);

    const finalRec1 = await api('POST', `/procurement/purchase-orders/${po1.id}/receipts`, {
      challanNumber: 'DC-002',
      items: [{ purchaseOrderItemId: po1ItemId, newlyReceivedQty: 30, damagedQty: 0 }]
    }, ownerToken);
    assert.equal(finalRec1.status, 200);
    assert.equal(finalRec1.data.item.status, 'Fully Received');
    assert.equal(finalRec1.data.materialRequest.status, 'Partially Received');

    const finalManualRec = await api('POST', `/procurement/purchase-orders/${manualPo.id}/receipts`, {
      challanNumber: 'DC-003A',
      items: [{ purchaseOrderItemId: manualPo.items[0].id, newlyReceivedQty: 30, damagedQty: 0 }]
    }, ownerToken);
    assert.equal(finalManualRec.status, 200);
    assert.equal(finalManualRec.data.item.status, 'Fully Received');

    const finalRec2 = await api('POST', `/procurement/purchase-orders/${po2.id}/receipts`, {
      challanNumber: 'DC-003B',
      items: [{ purchaseOrderItemId: po2.items[0].id, newlyReceivedQty: 20, damagedQty: 0 }]
    }, ownerToken);
    assert.equal(finalRec2.status, 200);
    assert.equal(finalRec2.data.item.status, 'Fully Received');
    assert.equal(finalRec2.data.materialRequest.status, 'Completed');

    // 10. Standalone Direct Non-Priced PO with custom added items (zero pricing preserved)
    const directPoRes = await api('POST', '/procurement/purchase-orders', {
      vendorName: `Direct Custom Vendor ${uidSuffix}`,
      projectName: `Store Replenishment ${uidSuffix}`,
      deliveryAddress: 'AB Enterprise Store, Ahmedabad',
      items: [
        {
          materialName: 'Silver Brazing Rod',
          specifications: '5% Ag HVAC Grade',
          orderedQty: 25,
          unit: 'Nos'
        }
      ]
    }, ownerToken);
    assert.equal(directPoRes.status, 200);
    assert.equal(directPoRes.data.item.materialRequestId, '');
    assert.equal(directPoRes.data.item.items.length, 1);
    assert.equal(directPoRes.data.item.items[0].materialName, 'Silver Brazing Rod');
    assert.deepEqual(findPricingKeys(directPoRes.data.item), []);

    const dashRes = await api('GET', '/procurement/dashboard', undefined, ownerToken);
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.data.totalRequests >= 2);
    assert.ok(dashRes.data.rejectedRequests >= 1);
    assert.ok(dashRes.data.purchaseOrdersGenerated >= 2);
    assert.ok(dashRes.data.completedOrders >= 2);
    assert.deepEqual(findPricingKeys(dashRes.data), []);

    // CRITICAL STATIC & SCHEMA CHECK
    const procCols = await checkPool.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_name IN (
        'material_requests', 'material_request_items', 'vendors',
        'procurement_purchase_orders', 'procurement_po_items', 'material_receipts'
      )
    `);
    for (const row of procCols.rows) {
      assert.equal(
        findPricingKeys({ [row.column_name]: true }).length,
        0,
        `Forbidden pricing column found in DB table ${row.table_name}: ${row.column_name}`
      );
    }

    const mrPageSrc = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/MaterialRequestsPage.jsx'), 'utf8');
    const procPageSrc = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ProcurementPage.jsx'), 'utf8');
    const forbiddenUiTokens = ['unitPrice', 'unit_price', 'grandTotal', 'subtotal', 'discountPercent', 'gstRate', 'taxable', 'purchaseValue', '₹'];
    for (const tok of forbiddenUiTokens) {
      assert.equal(mrPageSrc.includes(tok), false, `Forbidden pricing token "${tok}" in MaterialRequestsPage.jsx`);
      assert.equal(procPageSrc.includes(tok), false, `Forbidden pricing token "${tok}" in ProcurementPage.jsx`);
    }
  });
}
