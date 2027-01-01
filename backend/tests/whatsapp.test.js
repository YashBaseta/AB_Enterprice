const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const QA_DATABASE_URL = process.env.QA_DATABASE_URL || '';

if (!QA_DATABASE_URL) {
  test(
    'Meta WhatsApp Cloud API End-to-End Integration Suite',
    { skip: 'Set QA_DATABASE_URL to an isolated PostgreSQL test DB to run WhatsApp Cloud API tests.' },
    () => {}
  );
} else {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = QA_DATABASE_URL;
  process.env.DB_SSL = 'false';
  process.env.DB_KEEPALIVE_INTERVAL_MS = '0';
  process.env.AUTH_SECRET = process.env.QA_AUTH_SECRET || 'qa_whatsapp_auth_secret';
  process.env.WHATSAPP_ACCESS_TOKEN = 'test_meta_access_token_never_live';
  process.env.WHATSAPP_PHONE_NUMBER_ID = '109876543210';
  process.env.WHATSAPP_BUSINESS_ACCOUNT_ID = '987654321098';
  process.env.WHATSAPP_VERIFY_TOKEN = 'ab_qa_verify_token_123';
  process.env.META_APP_SECRET = 'ab_qa_meta_app_secret_xyz';
  process.env.WHATSAPP_API_VERSION = 'v22.0';
  process.env.WHATSAPP_PO_TEMPLATE_NAME = 'purchase_order_dispatch';
  process.env.WHATSAPP_PO_TEMPLATE_LANGUAGE = 'en';

  const { pool, createAuthToken, hashPassword } = require('../db');
  const { app, whatsappService, ensureDatabaseReady } = require('../index');
  const { createMetaCloudService } = require('../services/whatsapp/metaCloudService');
  const { encryptSecret } = require('../services/whatsapp/whatsappService');
  const { validatePhoneNumber, verifyWebhookSignature } = require('../validators/whatsappValidator');

  const ADMIN_USER = process.env.ADMIN_USER_ID || 'AB_Enterprise';
  const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'Ab@enterprise#123';

  function signMetaWebhook(payloadObj, secret = process.env.META_APP_SECRET) {
    const raw = JSON.stringify(payloadObj);
    const hex = crypto.createHmac('sha256', secret).update(Buffer.from(raw, 'utf8')).digest('hex');
    return { raw, sig: `sha256=${hex}` };
  }

  test('Meta WhatsApp Cloud API PO Dispatch, Webhooks, Multi-Tenant Isolation & Security Suite', async (t) => {
    const ready = await ensureDatabaseReady();
    assert.equal(ready, true, 'QA PostgreSQL database must initialize cleanly');

    const srv = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = srv.address().port;
    const baseUrl = `http://127.0.0.1:${port}/api`;

    t.after(async () => {
      try {
        await pool.query("DELETE FROM users WHERE id LIKE 'USR-TENB-%' OR id LIKE 'USR-WATECH-%'");
        await pool.query("DELETE FROM whatsapp_tenants WHERE id LIKE 'tenant-client-b-%'");
        await pool.query("DELETE FROM whatsapp_messages WHERE po_id LIKE 'PPO-WA-%' OR po_id LIKE 'SPO-WA-%' OR po_number LIKE 'QTN-WA-%'");
        await pool.query("DELETE FROM procurement_po_items WHERE purchase_order_id LIKE 'PPO-WA-%'");
        await pool.query("DELETE FROM procurement_purchase_orders WHERE id LIKE 'PPO-WA-%' OR id LIKE 'PPO-EMPTY-%'");
        await pool.query("DELETE FROM material_request_items WHERE material_request_id LIKE 'MR-WA-%'");
        await pool.query("DELETE FROM material_requests WHERE id LIKE 'MR-WA-%'");
        await pool.query("DELETE FROM purchase_orders WHERE id LIKE 'SPO-WA-%'");
        await pool.query("DELETE FROM suppliers WHERE id LIKE 'SUP-WA-%'");
        await pool.query("DELETE FROM jobs WHERE id LIKE 'JOB-WA-%'");
        await pool.query("DELETE FROM customers WHERE id LIKE 'CUS-WA-%'");
      } catch (e) {
        console.error('Cleanup error:', e?.message);
      }
      await new Promise((resolve) => srv.close(() => resolve()));
      await pool.end();
    });

    async function api(method, urlPath, body, token, rawHeaders = {}) {
      const opts = {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...rawHeaders
        },
        body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
      };
      const res = await fetch(`${baseUrl}${urlPath}`, opts);
      const buf = Buffer.from(await res.arrayBuffer());
      const text = buf.toString('utf8');
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: res.status, headers: res.headers, json, text, buffer: buf };
    }

    // Track calls sent to injected Meta fetch stub (never touches real graph.facebook.com)
    let metaScenario = 'success';
    let capturedMetaCalls = [];

    const stubMetaCloud = createMetaCloudService({
      fetchImpl: async (url, init) => {
        const strUrl = String(url);
        let parsedBody = init?.body;
        let uploadedPdfBytes = null;
        if (init?.body instanceof FormData) {
          const file = init.body.get('file');
          if (file) {
            uploadedPdfBytes = Buffer.from(await file.arrayBuffer());
          }
          parsedBody = {
            messaging_product: init.body.get('messaging_product'),
            type: init.body.get('type'),
            filename: file?.name || '',
            pdfMagic: uploadedPdfBytes?.slice(0, 4).toString('ascii') || '',
            pdfLength: uploadedPdfBytes?.length || 0
          };
        } else if (typeof init?.body === 'string') {
          parsedBody = JSON.parse(init.body);
        }

        capturedMetaCalls.push({
          url: strUrl,
          method: init?.method || 'GET',
          headers: init?.headers || {},
          body: parsedBody,
          pdfText: uploadedPdfBytes ? uploadedPdfBytes.toString('latin1') : ''
        });

        const isMedia = strUrl.endsWith('/media');
        if (metaScenario === 'auth_error') {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Invalid OAuth access token - Cannot parse access token',
                type: 'OAuthException',
                code: 190,
                fbtrace_id: 'trace-auth-190'
              }
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (!isMedia && metaScenario === 'template_rejected') {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Template name does not exist in the translation',
                type: 'OAuthException',
                code: 132001,
                error_data: { details: 'purchase_order_dispatch is not approved for en' },
                fbtrace_id: 'trace-tpl-132001'
              }
            }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (!isMedia && metaScenario === 'rate_limit') {
          return new Response(
            JSON.stringify({
              error: {
                message: '(#130429) Rate limit hit for WhatsApp Business phone number',
                code: 130429,
                fbtrace_id: 'trace-rate-429'
              }
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (metaScenario === 'server_error') {
          return new Response(
            JSON.stringify({ error: { message: 'Temporary Meta downstream error', code: 2 } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (isMedia) {
          return new Response(
            JSON.stringify({ id: `media_${capturedMetaCalls.length}` }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const msgNum = capturedMetaCalls.filter((c) => c.url.endsWith('/messages')).length;
        return new Response(
          JSON.stringify({
            messaging_product: 'whatsapp',
            contacts: [{ input: parsedBody.to, wa_id: parsedBody.to }],
            messages: [{ id: `wamid.HBgM${msgNum}_${Date.now()}`, message_status: 'accepted' }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
    });

    whatsappService.setMetaCloudForTest(stubMetaCloud);

    // ── Login Admin ────────────────────────────────────────────────────────
    const loginRes = await api('POST', '/auth/login', { userId: ADMIN_USER, password: ADMIN_PASS });
    assert.equal(loginRes.status, 200);
    const adminToken = loginRes.json.token;

    // ── Seed PO fixture + Technician user + Tenant B fixture ───────────────
    const suffix = Date.now().toString().slice(-6);
    const techId = `USR-WATECH-${suffix}`;
    const tenantBId = `tenant-client-b-${suffix}`;
    const tenantBUserId = `USR-TENB-${suffix}`;
    const mrId = `MR-WA-${suffix}`;
    const mriId = `MRI-WA-${suffix}`;
    const procPoId = `PPO-WA-${suffix}`;
    const procPoNumber = `PO-WA-${suffix}`;
    const emptyPoId = `PPO-EMPTY-${suffix}`;
    const supId = `SUP-WA-${suffix}`;
    const supPoId = `SPO-WA-${suffix}`;

    const ts = new Date().toISOString();
    await pool.query(
      `INSERT INTO users (id, username, name, email, role_id, phone, shift, status, password_hash, password_hint, tenant_id)
       VALUES ($1, $2, 'Tech WA User', $3, 'role-operator', '9876500001', 'Day', 'Active', $4, '', 'tenant-ab-enterprise')`,
      [techId, `wa_tech_${suffix}`, `wa_tech_${suffix}@test.local`, hashPassword('Pass@1234')]
    );
    const techToken = createAuthToken({ id: techId, role_id: 'role-operator' });

    await pool.query(
      `INSERT INTO customers (id, customer_code, company_name, contact_person, mobile, whatsapp, email, address, gst_number, state, status, notes, created_at)
       VALUES ($1, $2, 'WA QA Client', 'Rakesh', '9876543211', '9876543211', 'client@wa.test', 'SG Highway', '24AAACR5055K1Z7', 'Gujarat', 'Active', '', $3)`,
      [`CUS-WA-${suffix}`, `CUST-WA-${suffix}`, '2026-12-30']
    );
    await pool.query(
      `INSERT INTO jobs (id, job_number, customer_id, business_line, part_name, site_location, quantity, status, assigned_technician_id, assigned_technician)
       VALUES ($1, $2, $3, 'Commercial HVAC Project', 'VRF Copper Loop WA', 'Sanand GIDC', 1, 'Work in Progress', $4, 'Tech WA User')`,
      [`JOB-WA-${suffix}`, `JOB-WA-${suffix}`, `CUS-WA-${suffix}`, techId]
    );
    await pool.query(
      `INSERT INTO material_requests (id, request_number, job_id, project_name, project_location, technician_id, technician_name, request_date, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'VRF Copper Loop WA', 'Sanand GIDC', $4, 'Tech WA User', '2026-12-30', 'Approved', $5, $5)`,
      [mrId, `MR-WA-${suffix}`, `JOB-WA-${suffix}`, techId, ts]
    );
    await pool.query(
      `INSERT INTO material_request_items (id, material_request_id, line_order, material_name, material_category, description, specifications, requested_qty, unit, approved_qty, item_status)
       VALUES ($1, $2, 1, '5/8 Copper Pipe Soft', 'Copper Piping & Fittings', '18G Mandrel Bent', 'R410A Rated', 100, 'Meters', 100, 'Approved')`,
      [mriId, mrId]
    );
    await pool.query(
      `INSERT INTO procurement_purchase_orders (
         id, po_number, material_request_id, request_number, project_id, project_name, project_location,
         technician_name, vendor_name, vendor_company, vendor_contact, vendor_email, vendor_phone,
         vendor_address, po_date, expected_delivery_date, delivery_address, payment_terms, status, created_by, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, 'VRF Copper Loop WA', 'Sanand GIDC', 'Tech WA User', 'Shree HVAC Supply', 'Shree HVAC Supply Pvt Ltd', 'Kiran', 'vendor@wa.test', '9876543210', 'Odhav GIDC', '2026-12-30', '2027-01-05', 'Sanand Site Gate 2', 'Net 30 Days', 'Draft', 'Admin', $6, $6)`,
      [procPoId, procPoNumber, mrId, `MR-WA-${suffix}`, `JOB-WA-${suffix}`, ts]
    );
    await pool.query(
      `INSERT INTO procurement_po_items (id, purchase_order_id, material_request_item_id, material_name, material_category, description, specifications, ordered_qty, unit)
       VALUES ($1, $2, $3, '5/8 Copper Pipe Soft', 'Copper Piping & Fittings', '18G Mandrel Bent', 'R410A Rated', 80, 'Meters')`,
      [`POI-WA-${suffix}`, procPoId, mriId]
    );
    // PO without items (no available PDF scenario)
    await pool.query(
      `INSERT INTO procurement_purchase_orders (
         id, po_number, material_request_id, request_number, project_name, vendor_name, po_date, status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, 'Empty PO', 'Empty Vendor', '2026-12-30', 'Draft', $5, $5)`,
      [emptyPoId, `PO-EMPTY-${suffix}`, mrId, `MR-WA-${suffix}`, ts]
    );

    // Supplier PO fixture
    await pool.query(
      `INSERT INTO suppliers (id, name, contact_person, phone, email, gst_number, address, materials_supplied)
       VALUES ($1, 'Carrier HVAC Distributors', 'Nilesh', '9825011223', 'sup@wa.test', '24AAACC1234D1Z5', 'Ahmedabad', 'VRF Units')`,
      [supId]
    );
    await pool.query(
      `INSERT INTO purchase_orders (id, po_number, date, supplier_id, supplier_name, item_name, quantity, unit_price, items, status)
       VALUES ($1, $2, '2026-12-30', $3, 'Carrier HVAC Distributors', 'VRV Outdoor Unit 12HP', 2, 185000, $4, 'Ordered')`,
      [
        supPoId,
        `SPO-WA-${suffix}`,
        supId,
        JSON.stringify([{ materialId: '', itemName: 'VRV Outdoor Unit 12HP', quantity: 2, unitPrice: 185000 }])
      ]
    );

    // Tenant B fixture (multi-tenant isolation test - NO credentials configured)
    await pool.query(
      `INSERT INTO whatsapp_tenants (id, tenant_key, business_name, use_env_credentials, is_active, created_at, updated_at)
       VALUES ($1, $2, 'External Client HVAC Co', false, true, $3, $3)`,
      [tenantBId, `client_b_${suffix}`, ts]
    );
    await pool.query(
      `INSERT INTO users (id, username, name, email, role_id, phone, shift, status, password_hash, password_hint, tenant_id)
       VALUES ($1, $2, 'Tenant B Owner', $3, 'role-owner', '9876599999', 'General', 'Active', $4, '', $5)`,
      [tenantBUserId, `tenb_${suffix}`, `tenb_${suffix}@clientb.local`, hashPassword('Pass@1234'), tenantBId]
    );
    const tenantBToken = createAuthToken({ id: tenantBUserId, role_id: 'role-owner' });

    // ── Validator sanity checks ────────────────────────────────────────────
    assert.equal(validatePhoneNumber('9876543210').normalized, '919876543210');
    assert.equal(validatePhoneNumber('+91 98765-43210').normalized, '919876543210');
    assert.equal(validatePhoneNumber('123').valid, false);

    // ── Scenario 11: Unauthorized users cannot send POs ──────────────────────
    const unauthRes = await api('POST', '/whatsapp/send-po', { poId: procPoId, vendorPhone: '919876543210' });
    assert.equal(unauthRes.status, 401);

    const techRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: '919876543210' },
      techToken
    );
    assert.equal(techRes.status, 403);

    // ── Scenario 2: Send to invalid phone number ───────────────────────────
    capturedMetaCalls = [];
    const badPhoneRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: 'abc-123' },
      adminToken
    );
    assert.equal(badPhoneRes.status, 400);
    assert.equal(badPhoneRes.json.code, 'INVALID_PHONE_NUMBER');
    assert.equal(capturedMetaCalls.length, 0);

    // ── Scenario 3: Send a PO without an available PDF ─────────────────────
    const noPdfRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: emptyPoId, vendorPhone: '919876543210' },
      adminToken
    );
    assert.equal(noPdfRes.status, 422);
    assert.equal(noPdfRes.json.code, 'PO_PDF_UNAVAILABLE');
    assert.equal(capturedMetaCalls.length, 0);

    // ── Scenario 4: Meta API returns authentication error (401) ────────────
    metaScenario = 'auth_error';
    const authErrRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: '9876543210', idempotencyKey: `k-auth-${suffix}` },
      adminToken
    );
    assert.equal(authErrRes.status, 502);
    assert.equal(authErrRes.json.code, 'META_AUTH_ERROR');
    // Verify PO did NOT get marked Sent to Vendor on Meta failure
    const draftCheck = await pool.query('SELECT status FROM procurement_purchase_orders WHERE id = $1', [procPoId]);
    assert.equal(draftCheck.rows[0].status, 'Draft');

    // ── Scenario 5: Meta API rejects template ──────────────────────────────
    metaScenario = 'template_rejected';
    const tplErrRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: '9876543210', idempotencyKey: `k-tpl-${suffix}` },
      adminToken
    );
    assert.equal(tplErrRes.status, 422);
    assert.equal(tplErrRes.json.code, 'META_TEMPLATE_ERROR');

    // ── Scenario 6: Meta API returns rate-limit & server error ─────────────
    metaScenario = 'rate_limit';
    const rateErrRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: '9876543210', idempotencyKey: `k-rate-${suffix}` },
      adminToken
    );
    assert.equal(rateErrRes.status, 429);
    assert.equal(rateErrRes.json.code, 'META_RATE_LIMIT');

    metaScenario = 'server_error';
    const srvErrRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: '9876543210', idempotencyKey: `k-srv-${suffix}` },
      adminToken
    );
    assert.equal(srvErrRes.status, 502);

    // ── Scenario 1 & 7: Send valid PO PDF -> uploads actual %PDF & attaches media header ─
    metaScenario = 'success';
    capturedMetaCalls = [];
    const sendIdemKey = `k-send-ok-${suffix}`;
    const sendOkRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, poType: 'procurement', vendorPhone: '+91 98765 43210', idempotencyKey: sendIdemKey },
      adminToken
    );
    assert.equal(sendOkRes.status, 200);
    assert.equal(sendOkRes.json.success, true);
    assert.equal(sendOkRes.json.duplicatePrevented, false);
    const createdMsg = sendOkRes.json.message;
    assert.equal(createdMsg.recipientPhone, '919876543210');
    assert.equal(createdMsg.messageStatus, 'Submitted'); // Never faked Delivered on send!
    assert.ok(createdMsg.metaMessageId.startsWith('wamid.'));

    // Verify 2 Meta Cloud API calls occurred: /media upload + /messages template with document attachment
    assert.equal(capturedMetaCalls.length, 2);
    const mediaCall = capturedMetaCalls[0];
    const msgCall = capturedMetaCalls[1];
    assert.ok(mediaCall.url.includes('/109876543210/media'));
    assert.equal(mediaCall.body.messaging_product, 'whatsapp');
    assert.equal(mediaCall.body.type, 'application/pdf');
    assert.equal(mediaCall.body.pdfMagic, '%PDF');
    assert.ok(mediaCall.body.pdfLength > 1000);
    assert.equal(mediaCall.body.filename, `${procPoNumber}.pdf`);

    assert.ok(msgCall.url.includes('/109876543210/messages'));
    assert.equal(msgCall.body.type, 'template');
    assert.equal(msgCall.body.template.name, 'purchase_order_dispatch');
    assert.equal(msgCall.body.template.components[0].type, 'header');
    assert.equal(msgCall.body.template.components[0].parameters[0].type, 'document');
    assert.equal(msgCall.body.template.components[0].parameters[0].document.id, mediaCall.body ? 'media_1' : 'media_1');
    assert.equal(msgCall.body.template.components[0].parameters[0].document.filename, `${procPoNumber}.pdf`);

    // Verify Procurement PO PDF endpoint also returns valid %PDF directly
    const pdfDownload = await api('GET', `/whatsapp/po-pdf/${procPoId}?poType=procurement`, undefined, adminToken);
    assert.equal(pdfDownload.status, 200);
    assert.equal(pdfDownload.buffer.slice(0, 4).toString('ascii'), '%PDF');

    // Verify Supplier PO send works too
    const supSendRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: supPoId, poType: 'supplier', vendorPhone: '9825011223', idempotencyKey: `k-sup-${suffix}` },
      adminToken
    );
    assert.equal(supSendRes.status, 200);
    assert.equal(supSendRes.json.message.poType, 'supplier');
    assert.equal(supSendRes.json.message.messageStatus, 'Submitted');

    // ── Scenario 10: Duplicate send prevention with idempotencyKey ─────────
    const beforeCount = capturedMetaCalls.length;
    const dupRes = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, poType: 'procurement', vendorPhone: '919876543210', idempotencyKey: sendIdemKey },
      adminToken
    );
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.json.duplicatePrevented, true);
    assert.equal(dupRes.json.message.metaMessageId, createdMsg.metaMessageId);
    assert.equal(capturedMetaCalls.length, beforeCount, 'Duplicate idempotencyKey must NOT call Meta again');

    // ── Scenario 8 & 9: Webhook GET verification + POST Delivered & Read + signature check ──
    const badVerify = await api(
      'GET',
      '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHAL99'
    );
    assert.equal(badVerify.status, 403);

    const goodVerify = await api(
      'GET',
      '/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=ab_qa_verify_token_123&hub.challenge=CHAL99'
    );
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.text, 'CHAL99');

    const sentWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '109876543210' },
                statuses: [
                  {
                    id: createdMsg.metaMessageId,
                    status: 'sent',
                    timestamp: '1767225600',
                    recipient_id: '919876543210'
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    // Reject missing/invalid X-Hub-Signature-256
    const badSigRes = await api('POST', '/webhooks/whatsapp', sentWebhook, undefined, {
      'X-Hub-Signature-256': 'sha256=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef'
    });
    assert.equal(badSigRes.status, 401);

    assert.equal(verifyWebhookSignature(JSON.stringify(sentWebhook), 'sha256=invalid', 'secret').valid, false);

    // Deliver valid Sent + Delivered + Read events
    const deliveredWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '109876543210' },
                statuses: [
                  {
                    id: createdMsg.metaMessageId,
                    status: 'sent',
                    timestamp: '1767225605',
                    recipient_id: '919876543210'
                  },
                  {
                    id: createdMsg.metaMessageId,
                    status: 'delivered',
                    timestamp: '1767225615',
                    recipient_id: '919876543210'
                  }
                ]
              }
            }
          ]
        }
      ]
    };
    const signedDeliv = signMetaWebhook(deliveredWebhook);
    const delivHookRes = await api('POST', '/webhooks/whatsapp', signedDeliv.raw, undefined, {
      'X-Hub-Signature-256': signedDeliv.sig
    });
    assert.equal(delivHookRes.status, 200);
    assert.equal(delivHookRes.json.processed, 2);

    const statusAfterDeliv = await api(
      'GET',
      `/whatsapp/message-status/${encodeURIComponent(createdMsg.metaMessageId)}`,
      undefined,
      adminToken
    );
    assert.equal(statusAfterDeliv.status, 200);
    assert.equal(statusAfterDeliv.json.message.messageStatus, 'Delivered');
    assert.ok(statusAfterDeliv.json.message.deliveredAt);

    // Read webhook + duplicate replay idempotency
    const readWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '109876543210' },
                statuses: [
                  {
                    id: createdMsg.metaMessageId,
                    status: 'read',
                    timestamp: '1767225699',
                    recipient_id: '919876543210'
                  }
                ]
              }
            }
          ]
        }
      ]
    };
    const signedRead = signMetaWebhook(readWebhook);
    const readHookRes1 = await api('POST', '/webhooks/whatsapp', signedRead.raw, undefined, {
      'X-Hub-Signature-256': signedRead.sig
    });
    assert.equal(readHookRes1.status, 200);
    assert.equal(readHookRes1.json.processed, 1);

    // Replay same webhook event -> safely ignored as duplicate
    const readHookRes2 = await api('POST', '/webhooks/whatsapp', signedRead.raw, undefined, {
      'X-Hub-Signature-256': signedRead.sig
    });
    assert.equal(readHookRes2.status, 200);
    assert.equal(readHookRes2.json.processed, 0);
    assert.equal(readHookRes2.json.duplicatesIgnored, 1);

    const statusAfterRead = await api(
      'GET',
      `/whatsapp/message-status/${encodeURIComponent(createdMsg.metaMessageId)}`,
      undefined,
      adminToken
    );
    assert.equal(statusAfterRead.json.message.messageStatus, 'Read');
    assert.ok(statusAfterRead.json.message.readAt);

    // ── Scenario 12: Multi-tenant credential & history isolation ───────────
    // Tenant B must NEVER use Tenant A's credentials or read Tenant A's history
    const tenBStatus = await api(
      'GET',
      `/whatsapp/message-status/${encodeURIComponent(createdMsg.metaMessageId)}`,
      undefined,
      tenantBToken
    );
    assert.equal(tenBStatus.status, 404, 'Tenant B cannot read Tenant A WhatsApp message');

    const tenBHistory = await api('GET', `/whatsapp/po/${procPoId}/history`, undefined, tenantBToken);
    assert.equal(tenBHistory.status, 200);
    assert.equal(tenBHistory.json.history.length, 0, 'Tenant B gets zero history rows for Tenant A PO');

    const tenBSendNoCreds = await api(
      'POST',
      '/whatsapp/send-po',
      { poId: procPoId, vendorPhone: '9876543210' },
      tenantBToken
    );
    assert.equal(tenBSendNoCreds.status, 503);
    assert.equal(tenBSendNoCreds.json.code, 'WHATSAPP_NOT_CONFIGURED');

    // Verify encrypted per-tenant credential storage never leaks token publicly
    const updCfgRes = await api(
      'PUT',
      '/whatsapp/config',
      {
        phoneNumberId: '777888999000',
        accessToken: 'tenant_b_private_token_secret',
        poTemplateName: 'tenant_b_po_tpl'
      },
      tenantBToken
    );
    assert.equal(updCfgRes.status, 200);
    assert.equal(updCfgRes.json.config.configured, true);
    assert.equal(updCfgRes.json.config.accessToken, undefined);
    const encCheck = await pool.query('SELECT access_token_enc FROM whatsapp_tenants WHERE id = $1', [tenantBId]);
    assert.ok(encCheck.rows[0].access_token_enc.startsWith('enc:v1:'));

    // ── /api/whatsapp/send-document PDF check ──────────────────────────────
    const docSendRes = await api(
      'POST',
      '/whatsapp/send-document',
      {
        documentType: 'Quotation',
        documentNumber: `QTN-WA-${suffix}`,
        recipientName: 'WA QA Client',
        recipientPhone: '9876543211',
        filename: `QTN-WA-${suffix}.pdf`,
        pdfBase64: pdfDownload.buffer.toString('base64')
      },
      adminToken
    );
    assert.equal(docSendRes.status, 200);
    assert.equal(docSendRes.json.message.messageStatus, 'Submitted');

    // Verify PO history contains failed + submitted attempts
    const histRes = await api('GET', `/whatsapp/po/${procPoId}/history`, undefined, adminToken);
    assert.equal(histRes.status, 200);
    assert.ok(histRes.json.history.length >= 2);
    assert.ok(histRes.json.history.some((h) => h.messageStatus === 'Failed'));
    assert.ok(histRes.json.history.some((h) => h.messageStatus === 'Read'));
  });
}
