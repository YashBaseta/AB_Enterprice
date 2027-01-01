const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const QA_DB_URL = process.env.QA_DATABASE_URL || '';
const TEST_PORT = Number(process.env.QA_API_PORT || 5098);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

async function apiReq(method, urlPath, body, headers = {}) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers }
  };
  if (body !== undefined) {
    opts.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(`${BASE_URL}${urlPath}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), json, text };
}

test('AB ENTERPRISE API Integration & Security Suite', { skip: !QA_DB_URL ? 'Set QA_DATABASE_URL to an isolated test PostgreSQL database to run integration tests.' : false }, async (t) => {
  const srv = spawn('node', ['index.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DATABASE_URL: QA_DB_URL,
      DB_SSL: 'false',
      CORS_ORIGIN: 'http://127.0.0.1:4174',
      DB_KEEPALIVE_INTERVAL_MS: '0',
      AUTH_SECRET: process.env.QA_AUTH_SECRET || 'qa_integration_test_secret_key',
      GST_API_KEY: 'test_dummy_key_do_not_call_live'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  t.after(() => {
    try {
      srv.kill('SIGTERM');
    } catch {
      // ignore
    }
  });

  let healthy = false;
  for (let i = 0; i < 40; i++) {
    try {
      const h = await apiReq('GET', '/api/health');
      if (h.status === 200 && h.json?.initialized) {
        healthy = true;
        break;
      }
    } catch {
      // wait for server
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.equal(healthy, true, 'API server must boot and initialize isolated QA schema');

  let ownerToken = '';
  let techToken = '';
  let techUserId = '';
  let custId = '';
  let qtnId = '';
  let jobId = '';
  let supId = '';
  let matId = '';
  let poId = '';
  let invId = '';

  await t.test('Security headers, CORS, and unauthenticated protection', async () => {
    const h = await apiReq('GET', '/api/health', undefined, { Origin: 'http://127.0.0.1:4174' });
    assert.equal(h.status, 200);
    assert.equal(h.headers['x-content-type-options'], 'nosniff');
    assert.equal(h.headers['x-frame-options'], 'DENY');
    assert.equal(h.headers['access-control-allow-origin'], 'http://127.0.0.1:4174');

    const unauthBoot = await apiReq('GET', '/api/bootstrap');
    assert.equal(unauthBoot.status, 401);

    const unauthUser = await apiReq('POST', '/api/users', { username: 'x', password: 'password123', name: 'X', email: 'x@x.com', roleId: 'role-operator' });
    assert.equal(unauthUser.status, 401);
  });

  await t.test('Authentication, Owner token, and Role-Based Access Control', async () => {
    const badLogin = await apiReq('POST', '/api/auth/login', { userId: 'AB_Enterprise', password: 'wrong' });
    assert.equal(badLogin.status, 401);

    const okLogin = await apiReq('POST', '/api/auth/login', {
      userId: process.env.QA_ADMIN_USER || 'ab_enterprise',
      password: process.env.QA_ADMIN_PASS || 'Ab@enterprise#123'
    });
    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.json?.token);
    ownerToken = okLogin.json.token;

    const auth = { Authorization: `Bearer ${ownerToken}` };
    const boot = await apiReq('GET', '/api/bootstrap', undefined, auth);
    assert.equal(boot.status, 200);
    assert.equal(JSON.stringify(boot.json).includes('password_hash'), false);

    // Owner cannot be demoted or deactivated when sole active Owner
    const demote = await apiReq('PUT', '/api/users/USR-01', { roleId: 'role-operator' }, auth);
    assert.equal(demote.status, 400);
    const deactivate = await apiReq('PATCH', '/api/users/USR-01/toggle', {}, auth);
    assert.equal(deactivate.status, 400);

    // Invalid email rejected
    const badEmail = await apiReq('POST', '/api/users', { username: 'bad_e', password: 'password123', name: 'Bad', email: 'not-email', roleId: 'role-operator', phone: '9876543210' }, auth);
    assert.equal(badEmail.status, 400);

    const uname = `tech_test_${Date.now().toString().slice(-5)}`;
    const mkTech = await apiReq('POST', '/api/users', { username: uname, password: 'password123', name: 'Tech User', email: 'tech@test.com', roleId: 'role-operator', phone: '9876543210' }, auth);
    assert.equal(mkTech.status, 200);
    techUserId = mkTech.json.item.id;

    const techLogin = await apiReq('POST', '/api/auth/login', { userId: uname, password: 'password123' });
    assert.equal(techLogin.status, 200);
    techToken = techLogin.json.token;

    const forbiddenUsers = await apiReq('POST', '/api/users', { username: 'u2', password: 'password123', name: 'U2', email: 'u2@x.com', roleId: 'role-operator' }, { Authorization: `Bearer ${techToken}` });
    assert.equal(forbiddenUsers.status, 403);

    const forbiddenCust = await apiReq('POST', '/api/customers', { companyName: 'Blocked' }, { Authorization: `Bearer ${techToken}` });
    assert.equal(forbiddenCust.status, 403);
  });

  await t.test('Customers, Quotations 0% GST, and atomic Convert concurrency lock', async () => {
    const auth = { Authorization: `Bearer ${ownerToken}` };
    const badEmail = await apiReq('POST', '/api/customers', { companyName: 'Bad', email: 'bad' }, auth);
    assert.equal(badEmail.status, 400);

    const cust = await apiReq('POST', '/api/customers', { companyName: `Test Co ${Date.now()}`, mobile: '', whatsapp: '', gstNumber: '', state: '' }, auth);
    assert.equal(cust.status, 200);
    custId = cust.json.item.id;

    const qtn = await apiReq('POST', '/api/quotations', {
      customerId: custId,
      partName: 'Zero GST Job',
      gstRate: 0,
      status: 'Approved',
      items: [{ section: 'HIGH SIDE', description: 'Chiller', size: '10TR', qty: 1, unit: 'NOS', supplyRate: 10000, instaRate: 0 }]
    }, auth);
    assert.equal(qtn.status, 200);
    qtnId = qtn.json.item.id;

    const boot = await apiReq('GET', '/api/bootstrap', undefined, auth);
    const saved = boot.json.quotations.find((x) => x.id === qtnId);
    assert.equal(saved.gstRate, 0);

    const [c1, c2] = await Promise.all([
      apiReq('POST', `/api/quotations/${qtnId}/convert`, {}, auth),
      apiReq('POST', `/api/quotations/${qtnId}/convert`, {}, auth)
    ]);
    assert.equal([c1, c2].filter((r) => r.status === 200).length, 1);
    jobId = c1.json?.job?.id || c2.json?.job?.id;
    assert.ok(jobId);
  });

  await t.test('Suppliers, atomic GRN concurrency lock, and positive-value validations', async () => {
    const auth = { Authorization: `Bearer ${ownerToken}` };
    const sup = await apiReq('POST', '/api/suppliers', { name: `Sup ${Date.now()}`, phone: '9898989898' }, auth);
    assert.equal(sup.status, 200);
    supId = sup.json.item.id;

    const mat = await apiReq('POST', '/api/materials', { name: 'Copper', grade: 'L', size: '1in', stockQty: 5, uom: 'RMT', purchasePrice: 500, supplierId: supId }, auth);
    assert.equal(mat.status, 200);
    matId = mat.json.item.id;

    const po = await apiReq('POST', '/api/purchase-orders', {
      supplierId: supId,
      items: [{ materialId: matId, itemName: 'Copper (1in)', quantity: 2, unitPrice: 500 }]
    }, auth);
    assert.equal(po.status, 200);
    poId = po.json.item.id;

    const [g1, g2] = await Promise.all([
      apiReq('POST', `/api/purchase-orders/${poId}/receive`, {}, auth),
      apiReq('POST', `/api/purchase-orders/${poId}/receive`, {}, auth)
    ]);
    assert.equal([g1, g2].filter((r) => r.status === 200).length, 1);

    const negPay = await apiReq('POST', `/api/suppliers/${supId}/pay`, { amount: -100 }, auth);
    assert.equal(negPay.status, 400);

    const negExp = await apiReq('POST', '/api/expenses', { category: 'Other', description: 'X', amount: -50 }, auth);
    assert.equal(negExp.status, 400);

    // Expense create, update (PUT), and delete (DELETE)
    const expCreate = await apiReq('POST', '/api/expenses', {
      category: 'Site Labour',
      description: 'Daily Site Helper',
      amount: 1200.5,
      vendor: 'Ramesh',
      jobId
    }, auth);
    assert.equal(expCreate.status, 200);
    const expId = expCreate.json.item.id;
    assert.equal(expCreate.json.item.amount, 1200.5);

    const expUpd = await apiReq('PUT', `/api/expenses/${expId}`, {
      category: 'Office Rent',
      description: 'Updated Site Helper & Travel',
      amount: 1850.75,
      vendor: 'Akshay',
      date: '2026-12-28'
    }, auth);
    assert.equal(expUpd.status, 200);
    assert.equal(expUpd.json.item.category, 'Office Rent');
    assert.equal(expUpd.json.item.amount, 1850.75);
    assert.equal(expUpd.json.item.date, '2026-12-28');

    const expBadUpd = await apiReq('PUT', `/api/expenses/${expId}`, { amount: 0 }, auth);
    assert.equal(expBadUpd.status, 400);

    const expDel = await apiReq('DELETE', `/api/expenses/${expId}`, {}, auth);
    assert.equal(expDel.status, 200);

    const expDelAgain = await apiReq('DELETE', `/api/expenses/${expId}`, {}, auth);
    assert.equal(expDelAgain.status, 404);

    // Cash Expense Management endpoints (separate table: Incoming & Outgoing, Cash/Cheque/GPay)
    const cashBadSrc = await apiReq('POST', '/api/cash-expenses', { entryType: 'Incoming', personName: 'Akshay', paymentType: 'Cash', amount: 500 }, auth);
    assert.equal(cashBadSrc.status, 400);
    const cashBadReason = await apiReq('POST', '/api/cash-expenses', { entryType: 'Outgoing', personName: 'Akshay', paymentType: 'Cash', amount: 500 }, auth);
    assert.equal(cashBadReason.status, 400);
    const cashBadMode = await apiReq('POST', '/api/cash-expenses', { entryType: 'Outgoing', personName: 'Akshay', reason: 'Fuel', paymentType: 'Bitcoin', amount: 500 }, auth);
    assert.equal(cashBadMode.status, 400);

    const cashIn = await apiReq('POST', '/api/cash-expenses', {
      entryType: 'Incoming',
      sourceName: 'GIFT City HVAC Tower',
      personName: 'Akshay Barot',
      paymentType: 'GPay',
      amount: 15000.5
    }, auth);
    assert.equal(cashIn.status, 200);
    assert.equal(cashIn.json.item.entryType, 'Incoming');
    assert.equal(cashIn.json.item.paymentType, 'GPay');
    assert.equal(cashIn.json.item.amount, 15000.5);

    const cashOut = await apiReq('POST', '/api/cash-expenses', {
      entryType: 'Outgoing',
      personName: 'Ramesh',
      reason: 'Site petrol & helper bata',
      paymentType: 'check',
      amount: 450.25
    }, auth);
    assert.equal(cashOut.status, 200);
    assert.equal(cashOut.json.item.paymentType, 'Cheque');
    assert.equal(cashOut.json.item.amount, 450.25);

    const cashUpd = await apiReq('PUT', `/api/cash-expenses/${cashOut.json.item.id}`, {
      paymentType: 'Cash',
      amount: 525.75,
      reason: 'Updated site fuel'
    }, auth);
    assert.equal(cashUpd.status, 200);
    assert.equal(cashUpd.json.item.paymentType, 'Cash');
    assert.equal(cashUpd.json.item.amount, 525.75);

    const cashBoot = await apiReq('GET', '/api/bootstrap', undefined, auth);
    assert.ok(cashBoot.json.cashExpenses.some((x) => x.id === cashIn.json.item.id));
    assert.ok(cashBoot.json.cashExpenses.some((x) => x.id === cashOut.json.item.id));
    assert.ok(!cashBoot.json.expenses.some((x) => x.id === cashIn.json.item.id || x.id === cashOut.json.item.id));

    const cashDel1 = await apiReq('DELETE', `/api/cash-expenses/${cashIn.json.item.id}`, {}, auth);
    assert.equal(cashDel1.status, 200);
    const cashDel2 = await apiReq('DELETE', `/api/cash-expenses/${cashOut.json.item.id}`, {}, auth);
    assert.equal(cashDel2.status, 200);
    const cashDelAgain = await apiReq('DELETE', `/api/cash-expenses/${cashOut.json.item.id}`, {}, auth);
    assert.equal(cashDelAgain.status, 404);

    const negDc = await apiReq('POST', '/api/dispatches', { jobId, dispatchQty: -1, transporter: 'T' }, auth);
    assert.equal(negDc.status, 400);

    const badStk = await apiReq('POST', '/api/stock-transactions', { type: 'Bogus', materialId: matId, quantity: 1 }, auth);
    assert.equal(badStk.status, 400);

    const inv = await apiReq('POST', '/api/invoices', { customerId: custId, gstRate: 0, docType: 'Tax Invoice', items: [{ description: 'Item', qty: 1, rate: 1000 }] }, auth);
    assert.equal(inv.status, 200);
    invId = inv.json.item.id;

    const boot = await apiReq('GET', '/api/bootstrap', undefined, auth);
    assert.equal(boot.json.invoices.find((i) => i.id === invId)?.gstRate, 0);

    // Supplier Invoice Creator endpoints (POST, PUT, PATCH status, DELETE, 0% GST)
    const supInvBad = await apiReq('POST', '/api/supplier-invoices', { supplierId: supId, items: [] }, auth);
    assert.equal(supInvBad.status, 400);

    const supInvCreate = await apiReq('POST', '/api/supplier-invoices', {
      poId,
      supplierId: supId,
      supplierBillNo: 'SB-101',
      gstRate: 0,
      items: [
        { materialId: matId, description: 'Copper (1in)', hsn: '7411', qty: 2, unit: 'RMT', rate: 500 },
        { description: 'Brazing Flux', hsn: '3810', qty: 1, unit: 'NOS', rate: 250 }
      ]
    }, auth);
    assert.equal(supInvCreate.status, 200);
    const sinvId = supInvCreate.json.item.id;
    assert.equal(supInvCreate.json.item.gstRate, 0);
    assert.equal(supInvCreate.json.item.items.length, 2);

    const supInvUpd = await apiReq('PUT', `/api/supplier-invoices/${sinvId}`, { gstRate: 18, supplierBillNo: 'SB-101-REV', poId: 'EXT-PO-MANUAL-99' }, auth);
    assert.equal(supInvUpd.status, 200);
    assert.equal(supInvUpd.json.item.gstRate, 18);
    assert.equal(supInvUpd.json.item.poId, 'EXT-PO-MANUAL-99');
    assert.equal(supInvUpd.json.item.poReference, 'EXT-PO-MANUAL-99');

    const supInvPaid = await apiReq('PATCH', `/api/supplier-invoices/${sinvId}/status`, { status: 'Paid' }, auth);
    assert.equal(supInvPaid.status, 200);
    assert.equal(supInvPaid.json.item.status, 'Paid');
    assert.ok(supInvPaid.json.item.paidAmount > 0);

    const bootWithSinv = await apiReq('GET', '/api/bootstrap', undefined, auth);
    const persistedSinv = bootWithSinv.json.supplierInvoices.find((x) => x.id === sinvId);
    assert.ok(persistedSinv);
    assert.equal(persistedSinv.poReference, 'EXT-PO-MANUAL-99');

    const supInvDel = await apiReq('DELETE', `/api/supplier-invoices/${sinvId}`, {}, auth);
    assert.equal(supInvDel.status, 200);

    // Service Invoice CRUD + phone validation
    const badSrvInv = await apiReq('POST', '/api/service-invoices', {
      customerName: 'KPMG Test',
      signatoryMobile: '12345',
      items: [{ mcDetail: '1.0TR 4 WAY CASSETTE', serialMake: 'MIDEA', qty: 2, rate: 4400 }]
    }, auth);
    assert.equal(badSrvInv.status, 400);

    const srvInvCreate = await apiReq('POST', '/api/service-invoices', {
      customerName: 'KPMG ASSURANCE AND CONSULTING SERVICE LLP',
      location: 'BRIGADE',
      gstin: '24AAAFB9852F2ZK',
      items: [
        { mcDetail: '1.0TR 4 WAY CASSETTE', serialMake: 'MIDEA', qty: 2, rate: 4400 },
        { mcDetail: 'AHU 1900 CFM', serialMake: '', qty: 1, rate: 14500 }
      ]
    }, auth);
    assert.equal(srvInvCreate.status, 200);
    const srvInvId = srvInvCreate.json.item.id;
    assert.equal(srvInvCreate.json.item.items.length, 2);

    const srvInvUpd = await apiReq('PUT', `/api/service-invoices/${srvInvId}`, { location: 'GIFT CITY SEZ' }, auth);
    assert.equal(srvInvUpd.status, 200);
    assert.equal(srvInvUpd.json.item.location, 'GIFT CITY SEZ');

    const srvInvStat = await apiReq('PATCH', `/api/service-invoices/${srvInvId}/status`, { status: 'Accepted' }, auth);
    assert.equal(srvInvStat.status, 200);
    assert.equal(srvInvStat.json.item.status, 'Accepted');

    const bootWithSrvInv = await apiReq('GET', '/api/bootstrap', undefined, auth);
    assert.ok(bootWithSrvInv.json.serviceInvoices.some((x) => x.id === srvInvId));

    const srvInvDel = await apiReq('DELETE', `/api/service-invoices/${srvInvId}`, {}, auth);
    assert.equal(srvInvDel.status, 200);
  });

  await t.test('Cascade reference preservation, malformed JSON, multi-item challan & PDF parse', async () => {
    const auth = { Authorization: `Bearer ${ownerToken}` };

    // Multi-item dispatch creation + update
    const multiDc = await apiReq('POST', '/api/dispatches', {
      jobId,
      transporter: 'SafeExpress',
      items: [
        { itemName: 'Split AC 2.0 TR Indoor', size: '2 TR', qty: 2, unit: 'NOS', rate: 32000 },
        { itemName: 'Copper Pipe 5/8', size: '5/8 in', qty: 25, unit: 'RMT', rate: 450 }
      ]
    }, auth);
    assert.equal(multiDc.status, 200);
    assert.equal(multiDc.json.item.dispatchQty, 27);
    assert.equal(multiDc.json.item.items.length, 2);

    const updMultiDc = await apiReq('PUT', `/api/dispatches/${multiDc.json.item.id}`, {
      jobId,
      transporter: 'BlueDart',
      items: [
        { itemName: 'Split AC 2.0 TR Indoor', size: '2 TR', qty: 3, unit: 'NOS', rate: 32000 },
        { itemName: 'Copper Pipe 5/8', size: '5/8 in', qty: 30, unit: 'RMT', rate: 450 },
        { itemName: 'Drain Pipe', size: '25mm', qty: 10, unit: 'RMT', rate: 80 }
      ]
    }, auth);
    assert.equal(updMultiDc.status, 200);
    assert.equal(updMultiDc.json.item.dispatchQty, 43);
    assert.equal(updMultiDc.json.item.items.length, 3);

    // Invalid PDF payload rejected with 400
    const badPdf = await apiReq('POST', '/api/dispatches/parse-pdf', {
      fileName: 'broken.pdf',
      base64: Buffer.from('NOT A REAL PDF').toString('base64')
    }, auth);
    assert.equal(badPdf.status, 400);

    // Valid tabular PDF generated dynamically -> parse-pdf extracts rows
    const { jsPDF } = require(path.resolve(__dirname, '../../frontend/node_modules/jspdf'));
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    pdf.setFontSize(12);
    pdf.text('DELIVERY CHALLAN ITEMS', 40, 40);
    pdf.text('Sr', 40, 70);
    pdf.text('Item Description', 80, 70);
    pdf.text('Qty', 320, 70);
    pdf.text('Unit', 380, 70);
    pdf.text('Rate', 450, 70);
    pdf.text('1', 40, 95);
    pdf.text('Daikin Cassette Unit 3TR', 80, 95);
    pdf.text('4', 320, 95);
    pdf.text('NOS', 380, 95);
    pdf.text('58000', 450, 95);
    pdf.text('2', 40, 115);
    pdf.text('Nitryl Insulation Roll', 80, 115);
    pdf.text('12', 320, 115);
    pdf.text('RMT', 380, 115);
    pdf.text('220', 450, 115);
    const pdfB64 = Buffer.from(pdf.output('arraybuffer')).toString('base64');
    const parsedPdf = await apiReq('POST', '/api/dispatches/parse-pdf', { fileName: 'challan-items.pdf', base64: pdfB64 }, auth);
    assert.equal(parsedPdf.status, 200);
    assert.equal(parsedPdf.json.items.length, 2);
    assert.equal(parsedPdf.json.items[0].itemName, 'Daikin Cassette Unit 3TR');
    assert.equal(parsedPdf.json.items[0].qty, 4);
    assert.equal(parsedPdf.json.items[1].qty, 12);

    const dc = await apiReq('POST', '/api/dispatches', { jobId, dispatchQty: 1, transporter: 'Courier' }, auth);
    assert.equal(dc.status, 200);
    const delJob = await apiReq('DELETE', `/api/jobs/${jobId}`, {}, auth);
    assert.equal(delJob.status, 200);

    const boot = await apiReq('GET', '/api/bootstrap', undefined, auth);
    const keptDc = boot.json.dispatches.find((d) => d.id === dc.json.item.id);
    assert.ok(keptDc.jobReference);

    const badJson = await apiReq('POST', '/api/customers', '{bad-json', auth);
    assert.equal(badJson.status, 400);

    // Material Request attachment security allowlist: reject HTML/script data URIs
    const tempJob = await apiReq('POST', '/api/jobs', {
      customerId: custId,
      customerPoNumber: 'PO-MR-SEC',
      partName: 'MR Security Check Job',
      drawingNumber: 'DWG-SEC',
      materialGrade: 'VRF',
      quantity: 2,
      ratePerPiece: 1000,
      expectedDeliveryDate: '2026-12-31',
      assignedTechnician: 'Admin'
    }, auth);
    assert.equal(tempJob.status, 200);
    const badAttachMr = await apiReq('POST', '/api/material-requests', {
      jobId: tempJob.json.item.id,
      items: [
        {
          materialName: 'Copper Pipe',
          materialCategory: 'Copper Piping & Fittings',
          requestedQty: 1,
          unit: 'Nos',
          attachmentName: 'evil.html',
          attachmentData: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='
        }
      ]
    }, auth);
    assert.equal(badAttachMr.status, 400);
    await apiReq('DELETE', `/api/jobs/${tempJob.json.item.id}`, {}, auth);

    // Failed login brute-force protection: 10 failures allowed (401), 11th returns 429
    const dummyUser = `brute_qa_${Date.now()}`;
    for (let i = 0; i < 10; i++) {
      const r = await apiReq('POST', '/api/auth/login', { userId: dummyUser, password: 'badpassword' });
      assert.equal(r.status, 401);
    }
    const rateLimited = await apiReq('POST', '/api/auth/login', { userId: dummyUser, password: 'badpassword' });
    assert.equal(rateLimited.status, 429);

    const delTech = await apiReq('DELETE', `/api/users/${techUserId}`, {}, auth);
    assert.equal(delTech.status, 200);
  });
});
