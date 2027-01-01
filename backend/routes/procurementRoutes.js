const express = require('express');
const crypto = require('crypto');
const {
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
} = require('../services/procurementService');

function normalizeStr(v) {
  return String(v || '').trim().toLowerCase();
}

const SAFE_ATTACHMENT_DATA_REGEX =
  /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document));base64,[A-Za-z0-9+/=]+$/i;

function createProcurementRouter({ withTx, requireAnyModule, writeAudit, validatePhone10, validateEmail }) {
  const router = express.Router();

  // ── Assigned Projects (Read-Only Fetch for Material Requests) ──────────────
  router.get(
    '/material-requests/assigned-projects',
    requireAnyModule(['material_requests', 'procurement']),
    withTx(async (req, client) => {
      const [jobRes, custRes] = await Promise.all([
        client.query('SELECT * FROM jobs ORDER BY id DESC'),
        client.query('SELECT id, company_name, address, state FROM customers')
      ]);
      const custMap = new Map(custRes.rows.map((c) => [c.id, c]));
      const isOperator = req.auth?.roleId === 'role-operator';
      const isAdmin = hasProcurementAdminAccess(req.auth);

      let matched = jobRes.rows.filter((j) => jobMatchesUser(j, req.auth?.user));
      if (!isOperator && isAdmin && req.query.allAssigned === '1') {
        matched = jobRes.rows.filter((j) => String(j.assigned_technician || '').trim() !== '');
      }

      const projects = matched
        .filter((j) => !['Cancelled', 'Closed'].includes(j.status))
        .map((j) => {
          const cust = custMap.get(j.customer_id);
          return {
            jobId: j.id,
            jobNumber: j.job_number,
            projectName: j.part_name,
            projectLocation: j.site_location || cust?.address || cust?.state || 'Site Location Pending',
            customerName: cust?.company_name || '',
            assignedTechnician: j.assigned_technician || req.auth?.user?.name || '',
            assignedTechnicianId: j.assigned_technician_id || (jobMatchesUser(j, req.auth?.user) ? req.auth?.user?.id : ''),
            status: j.status,
            requestDate: todayISO()
          };
        });

      return { projects };
    })
  );

  // ── Material Requests List (Paginated + Search + Role Scoped) ──────────────
  router.get(
    '/material-requests',
    requireAnyModule(['material_requests', 'procurement']),
    withTx(async (req, client) => {
      const data = await fetchProcurementBootstrap(client, req.auth);
      let list = data.materialRequests || [];
      const search = normalizeStr(req.query.search);
      const status = String(req.query.status || '').trim();
      const jobId = String(req.query.jobId || '').trim();

      if (status && status !== 'All') {
        list = list.filter((mr) => mr.status === status);
      }
      if (jobId) {
        list = list.filter((mr) => mr.jobId === jobId);
      }
      if (search) {
        list = list.filter(
          (mr) =>
            normalizeStr(mr.requestNumber).includes(search) ||
            normalizeStr(mr.projectName).includes(search) ||
            normalizeStr(mr.projectLocation).includes(search) ||
            normalizeStr(mr.technicianName).includes(search) ||
            (mr.items || []).some((it) => normalizeStr(it.materialName).includes(search))
        );
      }

      const total = list.length;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
      const start = (page - 1) * limit;
      return {
        items: list.slice(start, start + limit),
        total,
        page,
        limit
      };
    })
  );

  router.get(
    '/material-requests/:id',
    requireAnyModule(['material_requests', 'procurement']),
    withTx(async (req, client) => {
      const data = await fetchProcurementBootstrap(client, req.auth);
      const found = (data.materialRequests || []).find((m) => m.id === req.params.id);
      if (!found) {
        const existsRes = await client.query('SELECT id FROM material_requests WHERE id = $1', [req.params.id]);
        if (existsRes.rows[0]) {
          throw Object.assign(new Error('You are not authorized to view this Material Request.'), { statusCode: 403 });
        }
        throw Object.assign(new Error('Material Request not found.'), { statusCode: 404 });
      }
      return { item: found };
    })
  );

  // ── Technician Submits Material Request ────────────────────────────────────
  router.post(
    '/material-requests',
    requireAnyModule(['material_requests', 'procurement']),
    withTx(async (req, client) => {
      const payload = req.body || {};
      assertNoPricingFields(payload);

      const jobId = String(payload.jobId || '').trim();
      if (!jobId) {
        throw Object.assign(new Error('An assigned project must be selected.'), { statusCode: 400 });
      }

      const jobRes = await client.query('SELECT * FROM jobs WHERE id = $1', [jobId]);
      const job = jobRes.rows[0];
      if (!job) {
        throw Object.assign(new Error('Selected project was not found.'), { statusCode: 404 });
      }

      const isOperator = req.auth?.roleId === 'role-operator';
      if (isOperator && !jobMatchesUser(job, req.auth?.user)) {
        throw Object.assign(new Error('You can only create Material Requests for projects assigned to you.'), {
          statusCode: 403
        });
      }
      if (!String(job.assigned_technician || '').trim() && !isOperator) {
        throw Object.assign(new Error('Selected project does not have an assigned technician yet.'), { statusCode: 400 });
      }

      const rawItems = Array.isArray(payload.items) ? payload.items : [];
      if (rawItems.length === 0) {
        throw Object.assign(new Error('Add at least one material line item before submitting.'), { statusCode: 400 });
      }

      const cleanedItems = rawItems.map((it, idx) => {
        const materialName = String(it.materialName || '').trim();
        const materialCategory = String(it.materialCategory || '').trim();
        const description = String(it.description || '').trim();
        const specifications = String(it.specifications || '').trim();
        const requestedQty = Number(it.requestedQty);
        const unit = String(it.unit || '').trim();
        const remarks = String(it.remarks || '').trim();
        const attachmentName = String(it.attachmentName || '').trim();
        const attachmentData = String(it.attachmentData || '').trim();

        if (!materialName) {
          throw Object.assign(new Error(`Material row #${idx + 1}: Material Name is required.`), { statusCode: 400 });
        }
        if (!materialCategory) {
          throw Object.assign(new Error(`Material row #${idx + 1}: Material Category is required.`), { statusCode: 400 });
        }
        if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
          throw Object.assign(new Error(`Material row #${idx + 1}: Requested Quantity must be greater than zero.`), {
            statusCode: 400
          });
        }
        if (!unit) {
          throw Object.assign(new Error(`Material row #${idx + 1}: Unit of Measurement is required.`), { statusCode: 400 });
        }
        if (attachmentData.length > 3 * 1024 * 1024) {
          throw Object.assign(new Error(`Material row #${idx + 1}: Reference file exceeds 2 MB limit.`), { statusCode: 400 });
        }
        if (attachmentData && !SAFE_ATTACHMENT_DATA_REGEX.test(attachmentData)) {
          throw Object.assign(
            new Error(`Material row #${idx + 1}: Unsupported reference attachment type. Upload PNG, JPG, WEBP, GIF, PDF, or Word document.`),
            { statusCode: 400 }
          );
        }

        return {
          lineOrder: idx + 1,
          materialName,
          materialCategory,
          description,
          specifications,
          requestedQty,
          unit,
          remarks,
          attachmentName,
          attachmentData
        };
      });

      const custRes = job.customer_id
        ? await client.query('SELECT address, state FROM customers WHERE id = $1', [job.customer_id])
        : { rows: [] };
      const cust = custRes.rows[0];

      // Server-derived read-only project & technician fields (never trust client spoofing)
      const projectName = job.part_name;
      const projectLocation = job.site_location || cust?.address || cust?.state || 'Site Location Pending';
      const technicianId = isOperator ? req.auth.user.id : (job.assigned_technician_id || req.auth?.user?.id || '');
      const technicianName = isOperator
        ? req.auth.user.name
        : (job.assigned_technician || req.auth?.user?.name || 'Assigned Technician');
      const requestDate = todayISO();
      const now = nowTimestamp();
      const requestNumber = await nextSeqCode(client, 'MR-2026-', 'material_requests', 'request_number', 4);
      const mrId = requestNumber;

      await client.query(
        `INSERT INTO material_requests
          (id, request_number, job_id, project_name, project_location, technician_id, technician_name, request_date, status, review_notes, reviewed_by, reviewed_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending Admin Review', '', '', '', $9, $9)`,
        [mrId, requestNumber, job.id, projectName, projectLocation, technicianId, technicianName, requestDate, now]
      );

      for (const it of cleanedItems) {
        const itemId = `MRI-${mrId}-${String(it.lineOrder).padStart(2, '0')}-${crypto.randomBytes(2).toString('hex')}`;
        await client.query(
          `INSERT INTO material_request_items
            (id, material_request_id, line_order, material_name, material_category, description, specifications, requested_qty, unit, remarks, attachment_name, attachment_data, approved_qty, item_status, admin_remarks)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, 'Pending', '')`,
          [
            itemId,
            mrId,
            it.lineOrder,
            it.materialName,
            it.materialCategory,
            it.description,
            it.specifications,
            it.requestedQty,
            it.unit,
            it.remarks,
            it.attachmentName,
            it.attachmentData
          ]
        );
      }

      await addMrHistory(
        client,
        mrId,
        '',
        'Pending Admin Review',
        'Request Submitted',
        `Submitted with ${cleanedItems.length} material item(s) for ${projectName}`,
        payload.actor
      );

      const notifId = `NTF-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      await client.query(
        `INSERT INTO notifications
          (id, type, title, message, request_id, request_number, project_name, project_location, technician_name, submission_date, material_count, target_role, target_page, is_read, created_at)
         VALUES ($1, 'MATERIAL_REQUEST_SUBMITTED', $2, $3, $4, $5, $6, $7, $8, $9, $10, 'role-owner', 'procurement', false, $11)`,
        [
          notifId,
          `Material Request ${requestNumber}`,
          `${technicianName} requested ${cleanedItems.length} material(s) for ${projectName} (${projectLocation})`,
          mrId,
          requestNumber,
          projectName,
          projectLocation,
          technicianName,
          requestDate,
          cleanedItems.length,
          now
        ]
      );

      await writeAudit(
        client,
        'Material Requests',
        'Material Request Submitted',
        `Submitted ${requestNumber} (${cleanedItems.length} materials) for ${projectName}`,
        payload.actor
      );

      const boot = await fetchProcurementBootstrap(client, req.auth);
      const item = (boot.materialRequests || []).find((m) => m.id === mrId);
      return { item };
    })
  );

  // ── Admin: Update Material Request Status (e.g. Under Review) ─────────────
  router.patch(
    '/material-requests/:id/status',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      assertNoPricingFields(req.body || {});
      const { id } = req.params;
      const nextStatus = String(req.body?.status || '').trim();
      const remarks = String(req.body?.remarks || '').trim();

      const mrRes = await client.query('SELECT * FROM material_requests WHERE id = $1 FOR UPDATE', [id]);
      const mr = mrRes.rows[0];
      if (!mr) throw Object.assign(new Error('Material Request not found.'), { statusCode: 404 });

      if (nextStatus !== mr.status) {
        const allowed = MR_TRANSITIONS[mr.status] || new Set();
        if (!allowed.has(nextStatus)) {
          throw Object.assign(
            new Error(`Invalid Material Request status transition: "${mr.status}" → "${nextStatus}".`),
            { statusCode: 400 }
          );
        }
        await client.query('UPDATE material_requests SET status = $1, updated_at = $2 WHERE id = $3', [
          nextStatus,
          nowTimestamp(),
          id
        ]);
        await addMrHistory(client, id, mr.status, nextStatus, 'Status Changed', remarks || `Changed to ${nextStatus}`, req.body?.actor);
        await writeAudit(client, 'Material Procurement', 'Request Status Changed', `${id}: ${mr.status} → ${nextStatus}`, req.body?.actor);
      }

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return { item: (boot.materialRequests || []).find((m) => m.id === id) };
    })
  );

  // ── Admin: Review & Approve / Partially Approve / Reject Materials ─────────
  router.post(
    '/material-requests/:id/review',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const payload = req.body || {};
      assertNoPricingFields(payload);
      const { id } = req.params;

      const mrRes = await client.query('SELECT * FROM material_requests WHERE id = $1 FOR UPDATE', [id]);
      const mr = mrRes.rows[0];
      if (!mr) throw Object.assign(new Error('Material Request not found.'), { statusCode: 404 });

      if (!['Pending Admin Review', 'Under Review', 'Approved', 'Partially Approved'].includes(mr.status)) {
        throw Object.assign(
          new Error(`Cannot review request in status "${mr.status}". PO allocation has already started or request is closed.`),
          { statusCode: 400 }
        );
      }

      const existingPos = await client.query(
        `SELECT id FROM procurement_purchase_orders WHERE material_request_id = $1 AND status <> 'Cancelled' LIMIT 1`,
        [id]
      );
      if (existingPos.rows[0]) {
        throw Object.assign(
          new Error('Cannot modify approved quantities after active Purchase Orders have been generated.'),
          { statusCode: 400 }
        );
      }

      const itemRes = await client.query(
        'SELECT * FROM material_request_items WHERE material_request_id = $1 ORDER BY line_order ASC FOR UPDATE',
        [id]
      );
      const dbItems = itemRes.rows;
      const decision = String(payload.decision || 'Custom').trim();
      const reviewNotes = String(payload.reviewNotes || '').trim();
      const submittedItemsMap = new Map((Array.isArray(payload.items) ? payload.items : []).map((it) => [it.id, it]));

      let approvedCount = 0;
      let rejectedCount = 0;
      let allMatchRequested = true;

      for (const dbIt of dbItems) {
        const reqQty = Number(dbIt.requested_qty);
        const sub = submittedItemsMap.get(dbIt.id) || {};
        let itemStatus;
        let approvedQty;
        const adminRemarks = String(sub.adminRemarks ?? dbIt.admin_remarks ?? '').trim();

        if (decision === 'Approve All') {
          itemStatus = 'Approved';
          approvedQty = reqQty;
        } else if (decision === 'Reject Request') {
          itemStatus = 'Rejected';
          approvedQty = 0;
        } else {
          itemStatus = String(sub.itemStatus || dbIt.item_status || 'Approved').trim();
          if (itemStatus === 'Pending') itemStatus = 'Approved';
          if (!['Approved', 'Rejected'].includes(itemStatus)) {
            throw Object.assign(new Error(`Invalid review decision "${itemStatus}" for "${dbIt.material_name}".`), {
              statusCode: 400
            });
          }
          approvedQty = itemStatus === 'Rejected' ? 0 : toNum(sub.approvedQty, reqQty);
        }

        if (itemStatus === 'Approved') {
          if (approvedQty <= 0) {
            throw Object.assign(
              new Error(`Approved quantity for "${dbIt.material_name}" must be greater than 0, or mark the item Rejected.`),
              { statusCode: 400 }
            );
          }
          if (approvedQty > reqQty) {
            throw Object.assign(
              new Error(
                `Approved quantity (${approvedQty}) for "${dbIt.material_name}" cannot exceed requested quantity (${reqQty}) without an authorized amendment.`
              ),
              { statusCode: 400 }
            );
          }
          approvedCount += 1;
          if (approvedQty !== reqQty) allMatchRequested = false;
        } else {
          approvedQty = 0;
          rejectedCount += 1;
          allMatchRequested = false;
        }

        await client.query(
          `UPDATE material_request_items SET approved_qty = $1, item_status = $2, admin_remarks = $3 WHERE id = $4`,
          [approvedQty, itemStatus, adminRemarks, dbIt.id]
        );
      }

      if (decision === 'Reject Request' && !reviewNotes) {
        throw Object.assign(new Error('Please enter rejection remarks when rejecting a Material Request.'), {
          statusCode: 400
        });
      }

      let nextStatus;
      if (approvedCount === 0 && rejectedCount > 0) {
        nextStatus = 'Rejected';
      } else if (rejectedCount === 0 && allMatchRequested) {
        nextStatus = 'Approved';
      } else {
        nextStatus = 'Partially Approved';
      }

      const now = nowTimestamp();
      await client.query(
        `UPDATE material_requests SET status = $1, review_notes = $2, reviewed_by = $3, reviewed_at = $4, updated_at = $4 WHERE id = $5`,
        [nextStatus, reviewNotes, payload.actor?.user || 'Admin', now, id]
      );

      await client.query(`UPDATE notifications SET is_read = true WHERE request_id = $1`, [id]);

      await addMrHistory(
        client,
        id,
        mr.status,
        nextStatus,
        `Review: ${nextStatus}`,
        reviewNotes || `${approvedCount} item(s) approved, ${rejectedCount} item(s) rejected`,
        payload.actor
      );
      await writeAudit(
        client,
        'Material Procurement',
        `Material Request ${nextStatus}`,
        `${id}: ${approvedCount} approved, ${rejectedCount} rejected`,
        payload.actor
      );

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return { item: (boot.materialRequests || []).find((m) => m.id === id) };
    })
  );

  // ── Admin Dashboard & Notifications ────────────────────────────────────────
  router.get(
    '/procurement/dashboard',
    requireAnyModule(['procurement']),
    withTx(async (_req, client) => {
      return await getDashboardStats(client);
    })
  );

  router.get(
    '/procurement/notifications',
    requireAnyModule(['procurement']),
    withTx(async (_req, client) => {
      const { rows } = await client.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100');
      return { items: rows.map(mapNotification) };
    })
  );

  router.patch(
    '/procurement/notifications/:id/read',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const { rows } = await client.query('UPDATE notifications SET is_read = true WHERE id = $1 RETURNING *', [req.params.id]);
      if (!rows[0]) throw Object.assign(new Error('Notification not found.'), { statusCode: 404 });
      return { item: mapNotification(rows[0]) };
    })
  );

  router.patch(
    '/procurement/notifications/read-all',
    requireAnyModule(['procurement']),
    withTx(async (_req, client) => {
      await client.query('UPDATE notifications SET is_read = true WHERE is_read = false');
      return { ok: true };
    })
  );

  // ── Non-Priced Vendors CRUD ────────────────────────────────────────────────
  router.get(
    '/procurement/vendors',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const { rows } = await client.query('SELECT * FROM vendors ORDER BY vendor_name ASC');
      let list = rows.map(mapVendor);
      const q = normalizeStr(req.query.search);
      const status = String(req.query.status || '').trim();
      if (status && status !== 'All') list = list.filter((v) => v.status === status);
      if (q) {
        list = list.filter(
          (v) =>
            normalizeStr(v.vendorName).includes(q) ||
            normalizeStr(v.companyName).includes(q) ||
            normalizeStr(v.contactPerson).includes(q) ||
            normalizeStr(v.email).includes(q) ||
            normalizeStr(v.gstNumber).includes(q)
        );
      }
      return { items: list };
    })
  );

  router.post(
    '/procurement/vendors',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const p = req.body || {};
      assertNoPricingFields(p);
      const vendorName = String(p.vendorName || '').trim();
      if (!vendorName) throw Object.assign(new Error('Vendor Name is required.'), { statusCode: 400 });
      const phone = validatePhone10(p.phone, 'Vendor phone number');
      const email = validateEmail(p.email, false, 'Vendor email');
      const status = p.status === 'Inactive' ? 'Inactive' : 'Active';
      const id = await nextSeqCode(client, 'VND-', 'vendors', 'id', 3);
      const now = nowTimestamp();

      const { rows } = await client.query(
        `INSERT INTO vendors
          (id, vendor_name, company_name, contact_person, email, phone, address, gst_number, payment_terms, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING *`,
        [
          id,
          vendorName,
          String(p.companyName || '').trim() || vendorName,
          String(p.contactPerson || '').trim(),
          email,
          phone,
          String(p.address || '').trim(),
          String(p.gstNumber || '').trim().toUpperCase(),
          String(p.paymentTerms || '').trim(),
          status,
          now
        ]
      );
      await writeAudit(client, 'Material Procurement', 'Vendor Added', `Added vendor ${vendorName} (${id})`, p.actor);
      return { item: mapVendor(rows[0]) };
    })
  );

  router.put(
    '/procurement/vendors/:id',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const p = req.body || {};
      assertNoPricingFields(p);
      const { id } = req.params;
      const exRes = await client.query('SELECT * FROM vendors WHERE id = $1', [id]);
      const ex = exRes.rows[0];
      if (!ex) throw Object.assign(new Error('Vendor not found.'), { statusCode: 404 });

      const vendorName = String(p.vendorName ?? ex.vendor_name ?? '').trim();
      if (!vendorName) throw Object.assign(new Error('Vendor Name is required.'), { statusCode: 400 });
      const phone = p.phone !== undefined ? validatePhone10(p.phone, 'Vendor phone number') : ex.phone;
      const email = p.email !== undefined ? validateEmail(p.email, false, 'Vendor email') : ex.email;
      const status = p.status === 'Inactive' ? 'Inactive' : p.status === 'Active' ? 'Active' : ex.status;

      const { rows } = await client.query(
        `UPDATE vendors SET
          vendor_name = $1,
          company_name = $2,
          contact_person = $3,
          email = $4,
          phone = $5,
          address = $6,
          gst_number = $7,
          payment_terms = $8,
          status = $9,
          updated_at = $10
         WHERE id = $11 RETURNING *`,
        [
          vendorName,
          String(p.companyName ?? ex.company_name ?? '').trim() || vendorName,
          String(p.contactPerson ?? ex.contact_person ?? '').trim(),
          email,
          phone,
          String(p.address ?? ex.address ?? '').trim(),
          String(p.gstNumber ?? ex.gst_number ?? '').trim().toUpperCase(),
          String(p.paymentTerms ?? ex.payment_terms ?? '').trim(),
          status,
          nowTimestamp(),
          id
        ]
      );
      await writeAudit(client, 'Material Procurement', 'Vendor Updated', `Updated vendor ${vendorName} (${id})`, p.actor);
      return { item: mapVendor(rows[0]) };
    })
  );

  router.patch(
    '/procurement/vendors/:id/status',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      assertNoPricingFields(req.body || {});
      const { id } = req.params;
      const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
      const { rows } = await client.query(
        'UPDATE vendors SET status = $1, updated_at = $2 WHERE id = $3 RETURNING *',
        [status, nowTimestamp(), id]
      );
      if (!rows[0]) throw Object.assign(new Error('Vendor not found.'), { statusCode: 404 });
      await writeAudit(client, 'Material Procurement', 'Vendor Status Changed', `${rows[0].vendor_name}: ${status}`, req.body?.actor);
      return { item: mapVendor(rows[0]) };
    })
  );

  // ── Non-Priced Purchase Orders ─────────────────────────────────────────────
  router.get(
    '/procurement/purchase-orders',
    requireAnyModule(['material_requests', 'procurement']),
    withTx(async (req, client) => {
      const data = await fetchProcurementBootstrap(client, req.auth);
      let list = data.procurementOrders || [];
      const search = normalizeStr(req.query.search);
      const status = String(req.query.status || '').trim();
      const mrId = String(req.query.materialRequestId || '').trim();
      if (status && status !== 'All') list = list.filter((p) => p.status === status);
      if (mrId) list = list.filter((p) => p.materialRequestId === mrId);
      if (search) {
        list = list.filter(
          (p) =>
            normalizeStr(p.poNumber).includes(search) ||
            normalizeStr(p.requestNumber).includes(search) ||
            normalizeStr(p.vendorName).includes(search) ||
            normalizeStr(p.vendorCompany).includes(search) ||
            normalizeStr(p.projectName).includes(search)
        );
      }
      return { items: list };
    })
  );

  router.get(
    '/procurement/purchase-orders/:id',
    requireAnyModule(['material_requests', 'procurement']),
    withTx(async (req, client) => {
      const data = await fetchProcurementBootstrap(client, req.auth);
      const found = (data.procurementOrders || []).find((p) => p.id === req.params.id);
      if (!found) throw Object.assign(new Error('Purchase Order not found.'), { statusCode: 404 });
      return { item: found };
    })
  );

  router.post(
    '/procurement/purchase-orders',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const p = req.body || {};
      assertNoPricingFields(p);

      const mrId = String(p.materialRequestId || '').trim();
      const vendorId = String(p.vendorId || '').trim();
      const manualVendorName = String(p.vendorName || '').trim();
      if (!vendorId && !manualVendorName) {
        throw Object.assign(new Error('Please select or enter a vendor name.'), { statusCode: 400 });
      }

      let mr = null;
      if (mrId) {
        const mrRes = await client.query('SELECT * FROM material_requests WHERE id = $1 FOR UPDATE', [mrId]);
        mr = mrRes.rows[0];
        if (!mr) throw Object.assign(new Error('Material Request not found.'), { statusCode: 404 });
        if (!['Approved', 'Partially Approved', 'PO Generated', 'Partially Ordered', 'Partially Received'].includes(mr.status)) {
          throw Object.assign(
            new Error(`Cannot generate PO while Material Request is "${mr.status}". Only approved requests can be ordered.`),
            { statusCode: 400 }
          );
        }
      }

      let vendor = null;
      if (vendorId) {
        const vRes = await client.query('SELECT * FROM vendors WHERE id = $1', [vendorId]);
        vendor = vRes.rows[0];
        if (!vendor) throw Object.assign(new Error('Selected vendor was not found.'), { statusCode: 404 });
        if (vendor.status !== 'Active') {
          throw Object.assign(new Error(`Vendor "${vendor.vendor_name}" is Inactive. Activate vendor before issuing POs.`), {
            statusCode: 400
          });
        }
      } else {
        const vByName = await client.query(
          'SELECT * FROM vendors WHERE LOWER(TRIM(vendor_name)) = LOWER($1) LIMIT 1',
          [manualVendorName]
        );
        if (vByName.rows[0]) {
          vendor = vByName.rows[0];
          if (vendor.status !== 'Active') {
            throw Object.assign(new Error(`Vendor "${vendor.vendor_name}" is Inactive. Activate vendor before issuing POs.`), {
              statusCode: 400
            });
          }
        }
      }
      const vendorSnapshot = vendor
        ? {
            id: vendor.id,
            name: vendor.vendor_name,
            company: vendor.company_name || vendor.vendor_name,
            contact: vendor.contact_person || '',
            email: vendor.email || '',
            phone: vendor.phone || '',
            address: vendor.address || '',
            gst: vendor.gst_number || '',
            paymentTerms: vendor.payment_terms || ''
          }
        : {
            id: null,
            name: manualVendorName,
            company: String(p.vendorCompany || '').trim() || manualVendorName,
            contact: String(p.vendorContact || '').trim(),
            email: validateEmail(p.vendorEmail, false, 'Vendor email'),
            phone: validatePhone10(p.vendorPhone, 'Vendor phone number'),
            address: String(p.vendorAddress || '').trim(),
            gst: String(p.vendorGst || '').trim().toUpperCase(),
            paymentTerms: ''
          };

      let mrItemMap = new Map();
      let alreadyOrderedMap = new Map();
      if (mr) {
        const mrItemsRes = await client.query(
          'SELECT * FROM material_request_items WHERE material_request_id = $1 FOR UPDATE',
          [mr.id]
        );
        mrItemMap = new Map(mrItemsRes.rows.map((it) => [it.id, it]));

        const activeOrdRes = await client.query(
          `SELECT pi.material_request_item_id, COALESCE(SUM(pi.ordered_qty), 0)::numeric AS ordered_total
           FROM procurement_po_items pi
           JOIN procurement_purchase_orders po ON po.id = pi.purchase_order_id
           WHERE po.material_request_id = $1 AND po.status <> 'Cancelled' AND pi.material_request_item_id IS NOT NULL
           GROUP BY pi.material_request_item_id`,
          [mr.id]
        );
        alreadyOrderedMap = new Map(activeOrdRes.rows.map((r) => [r.material_request_item_id, Number(r.ordered_total || 0)]));
      }

      const rawLines = Array.isArray(p.items) ? p.items : [];
      if (rawLines.length === 0) {
        throw Object.assign(new Error('Add at least one material item with quantity > 0.'), { statusCode: 400 });
      }

      const seenLineItemIds = new Set();
      const validatedLines = [];
      for (const line of rawLines) {
        const mrItemId = String(line.materialRequestItemId || '').trim();
        if (mrItemId) {
          if (!mr) {
            throw Object.assign(new Error('Select a Material Request when ordering Material Request items.'), { statusCode: 400 });
          }
          if (seenLineItemIds.has(mrItemId)) {
            throw Object.assign(new Error('Duplicate material line item in the same Purchase Order.'), { statusCode: 400 });
          }
          seenLineItemIds.add(mrItemId);
          const mrItem = mrItemMap.get(mrItemId);
          if (!mrItem) {
            throw Object.assign(new Error('Referenced material line item does not belong to this Material Request.'), {
              statusCode: 400
            });
          }
          if (mrItem.item_status !== 'Approved' || Number(mrItem.approved_qty) <= 0) {
            throw Object.assign(new Error(`"${mrItem.material_name}" is not approved for Purchase Order generation.`), {
              statusCode: 400
            });
          }
          const orderedQty = Number(line.orderedQty);
          if (!Number.isFinite(orderedQty) || orderedQty <= 0) {
            throw Object.assign(new Error(`Ordered quantity for "${mrItem.material_name}" must be greater than zero.`), {
              statusCode: 400
            });
          }
          const prevOrdered = alreadyOrderedMap.get(mrItemId) || 0;
          const remaining = Number(mrItem.approved_qty) - prevOrdered;
          if (orderedQty > remaining) {
            throw Object.assign(
              new Error(
                `Duplicate / over-order prevented: "${mrItem.material_name}" has only ${Math.max(0, remaining)} ${mrItem.unit} remaining from approved quantity (${mrItem.approved_qty}).`
              ),
              { statusCode: 400 }
            );
          }
          validatedLines.push({
            mrItemId,
            materialName: mrItem.material_name,
            materialCategory: mrItem.material_category,
            description: mrItem.description,
            specifications: String(line.specifications ?? mrItem.specifications ?? '').trim(),
            orderedQty,
            unit: mrItem.unit,
            remarks: String(line.remarks || '').trim()
          });
        } else {
          const materialName = String(line.materialName || '').trim();
          if (!materialName) {
            throw Object.assign(new Error('Material Name is required for added items.'), { statusCode: 400 });
          }
          const orderedQty = Number(line.orderedQty);
          if (!Number.isFinite(orderedQty) || orderedQty <= 0) {
            throw Object.assign(new Error(`Ordered quantity for "${materialName}" must be greater than zero.`), {
              statusCode: 400
            });
          }
          validatedLines.push({
            mrItemId: null,
            materialName,
            materialCategory: String(line.materialCategory || '').trim() || MATERIAL_CATEGORIES[0],
            description: String(line.description || '').trim(),
            specifications: String(line.specifications || '').trim(),
            orderedQty,
            unit: String(line.unit || '').trim() || 'Nos',
            remarks: String(line.remarks || '').trim()
          });
        }
      }

      const poNumber = await nextSeqCode(client, 'PO-2026-', 'procurement_purchase_orders', 'po_number', 4);
      const poId = poNumber;
      const now = nowTimestamp();
      const defaultTerms =
        '1) Supply materials strictly matching approved technical specifications and brand/grade.\n' +
        '2) Deliver along with signed Delivery Challan referencing this PO Number.\n' +
        '3) Damaged or non-conforming materials will be rejected at site.\n' +
        '4) This is a non-priced procurement Purchase Order strictly for material supply & delivery scheduling.';

      const poProjectName = mr ? mr.project_name : (String(p.projectName || '').trim() || 'Direct Material Procurement');
      const poProjectLocation = mr
        ? mr.project_location
        : String(p.projectLocation || p.deliveryAddress || '').trim();

      await client.query(
        `INSERT INTO procurement_purchase_orders
          (id, po_number, material_request_id, request_number, project_id, project_name, project_location, technician_name,
           vendor_id, vendor_name, vendor_company, vendor_contact, vendor_email, vendor_phone, vendor_address, vendor_gst,
           po_date, expected_delivery_date, delivery_address, payment_terms, delivery_instructions, remarks, terms_conditions,
           status, sent_at, sent_recipient, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,'Draft','','',$24,$25,$25)`,
        [
          poId,
          poNumber,
          mr ? mr.id : null,
          mr ? mr.request_number : '',
          mr ? mr.job_id : String(p.projectId || '').trim(),
          poProjectName,
          poProjectLocation,
          mr ? mr.technician_name : String(p.technicianName || '').trim(),
          vendorSnapshot.id,
          vendorSnapshot.name,
          vendorSnapshot.company,
          vendorSnapshot.contact,
          vendorSnapshot.email,
          vendorSnapshot.phone,
          vendorSnapshot.address,
          vendorSnapshot.gst,
          todayISO(),
          String(p.expectedDeliveryDate || '').trim(),
          String(p.deliveryAddress || poProjectLocation || '').trim(),
          String(p.paymentTerms || vendorSnapshot.paymentTerms || '').trim(),
          String(p.deliveryInstructions || '').trim(),
          String(p.remarks || '').trim(),
          String(p.termsConditions || defaultTerms).trim(),
          p.actor?.user || 'Admin',
          now
        ]
      );

      for (let i = 0; i < validatedLines.length; i += 1) {
        const ln = validatedLines[i];
        const poiId = `POI-${poId}-${String(i + 1).padStart(2, '0')}-${crypto.randomBytes(2).toString('hex')}`;
        await client.query(
          `INSERT INTO procurement_po_items
            (id, purchase_order_id, material_request_item_id, material_name, material_category, description, specifications, ordered_qty, unit, received_qty, damaged_qty, remarks)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,0,$10)`,
          [
            poiId,
            poId,
            ln.mrItemId || null,
            ln.materialName,
            ln.materialCategory,
            ln.description,
            ln.specifications,
            ln.orderedQty,
            ln.unit,
            ln.remarks
          ]
        );
      }

      await addPoHistory(
        client,
        poId,
        '',
        'Draft',
        'PO Generated',
        `Generated ${poNumber} for vendor ${vendorSnapshot.name} (${validatedLines.length} items)`,
        p.actor
      );
      if (mr) {
        await recalculateMrProcurementStatus(client, mr.id, p.actor, `Generated PO ${poNumber}`);
      }
      await writeAudit(
        client,
        'Material Procurement',
        'Non-Priced PO Generated',
        `${poNumber} → ${vendorSnapshot.name} (${mr ? mr.request_number : 'Direct PO'})`,
        p.actor
      );

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return { item: (boot.procurementOrders || []).find((o) => o.id === poId) };
    })
  );

  // ── Edit Draft Purchase Order ──────────────────────────────────────────────
  router.put(
    '/procurement/purchase-orders/:id',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const p = req.body || {};
      assertNoPricingFields(p);
      const { id } = req.params;

      const poRes = await client.query('SELECT * FROM procurement_purchase_orders WHERE id = $1 FOR UPDATE', [id]);
      const po = poRes.rows[0];
      if (!po) throw Object.assign(new Error('Purchase Order not found.'), { statusCode: 404 });
      if (po.status !== 'Draft') {
        throw Object.assign(new Error(`Only Draft Purchase Orders can be edited (current status: ${po.status}).`), {
          statusCode: 400
        });
      }

      const vendorIdInput = p.vendorId !== undefined ? String(p.vendorId || '').trim() : po.vendor_id || '';
      const manualVendorName = p.vendorName !== undefined ? String(p.vendorName || '').trim() : po.vendor_name || '';
      if (!vendorIdInput && !manualVendorName) {
        throw Object.assign(new Error('Please select or enter a vendor name.'), { statusCode: 400 });
      }
      let vendor = null;
      if (vendorIdInput) {
        const vRes = await client.query('SELECT * FROM vendors WHERE id = $1', [vendorIdInput]);
        vendor = vRes.rows[0];
        if (!vendor) throw Object.assign(new Error('Selected vendor not found.'), { statusCode: 404 });
        if (vendor.status !== 'Active') throw Object.assign(new Error('Selected vendor is Inactive.'), { statusCode: 400 });
      }
      const nextVendor = vendor
        ? {
            id: vendor.id,
            name: vendor.vendor_name,
            company: vendor.company_name || vendor.vendor_name,
            contact: vendor.contact_person || '',
            email: vendor.email || '',
            phone: vendor.phone || '',
            address: vendor.address || '',
            gst: vendor.gst_number || ''
          }
        : {
            id: null,
            name: manualVendorName,
            company: p.vendorCompany !== undefined ? String(p.vendorCompany || '').trim() || manualVendorName : po.vendor_company || manualVendorName,
            contact: p.vendorContact !== undefined ? String(p.vendorContact || '').trim() : po.vendor_contact || '',
            email: p.vendorEmail !== undefined ? validateEmail(p.vendorEmail, false, 'Vendor email') : po.vendor_email || '',
            phone: p.vendorPhone !== undefined ? validatePhone10(p.vendorPhone, 'Vendor phone number') : po.vendor_phone || '',
            address: p.vendorAddress !== undefined ? String(p.vendorAddress || '').trim() : po.vendor_address || '',
            gst: p.vendorGst !== undefined ? String(p.vendorGst || '').trim().toUpperCase() : po.vendor_gst || ''
          };

      if (Array.isArray(p.items)) {
        if (p.items.length === 0) throw Object.assign(new Error('PO must have at least one item.'), { statusCode: 400 });
        let mrItemMap = new Map();
        let otherOrderedMap = new Map();
        if (po.material_request_id) {
          const mrItemsRes = await client.query('SELECT * FROM material_request_items WHERE material_request_id = $1 FOR UPDATE', [
            po.material_request_id
          ]);
          mrItemMap = new Map(mrItemsRes.rows.map((it) => [it.id, it]));
          const otherOrdRes = await client.query(
            `SELECT pi.material_request_item_id, COALESCE(SUM(pi.ordered_qty), 0)::numeric AS ordered_total
             FROM procurement_po_items pi
             JOIN procurement_purchase_orders o ON o.id = pi.purchase_order_id
             WHERE o.material_request_id = $1 AND o.id <> $2 AND o.status <> 'Cancelled' AND pi.material_request_item_id IS NOT NULL
             GROUP BY pi.material_request_item_id`,
            [po.material_request_id, id]
          );
          otherOrderedMap = new Map(otherOrdRes.rows.map((r) => [r.material_request_item_id, Number(r.ordered_total || 0)]));
        }

        await client.query('DELETE FROM procurement_po_items WHERE purchase_order_id = $1', [id]);
        for (let i = 0; i < p.items.length; i += 1) {
          const line = p.items[i];
          const mrItemId = String(line.materialRequestItemId || '').trim();
          const poiId = `POI-${id}-${String(i + 1).padStart(2, '0')}-${crypto.randomBytes(2).toString('hex')}`;
          if (mrItemId) {
            const mrItem = mrItemMap.get(mrItemId);
            if (!mrItem || mrItem.item_status !== 'Approved') {
              throw Object.assign(new Error('Invalid or unapproved Material Request line item.'), { statusCode: 400 });
            }
            const qty = Number(line.orderedQty);
            const rem = Number(mrItem.approved_qty) - (otherOrderedMap.get(mrItem.id) || 0);
            if (!Number.isFinite(qty) || qty <= 0 || qty > rem) {
              throw Object.assign(new Error(`Invalid ordered quantity (${qty}) for "${mrItem.material_name}" (max ${rem}).`), {
                statusCode: 400
              });
            }
            await client.query(
              `INSERT INTO procurement_po_items
                (id, purchase_order_id, material_request_item_id, material_name, material_category, description, specifications, ordered_qty, unit, received_qty, damaged_qty, remarks)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,0,$10)`,
              [
                poiId,
                id,
                mrItem.id,
                mrItem.material_name,
                mrItem.material_category,
                mrItem.description,
                String(line.specifications ?? mrItem.specifications ?? '').trim(),
                qty,
                mrItem.unit,
                String(line.remarks || '').trim()
              ]
            );
          } else {
            const materialName = String(line.materialName || '').trim();
            const qty = Number(line.orderedQty);
            if (!materialName) {
              throw Object.assign(new Error('Material Name is required for added items.'), { statusCode: 400 });
            }
            if (!Number.isFinite(qty) || qty <= 0) {
              throw Object.assign(new Error(`Invalid ordered quantity (${qty}) for "${materialName}".`), { statusCode: 400 });
            }
            await client.query(
              `INSERT INTO procurement_po_items
                (id, purchase_order_id, material_request_item_id, material_name, material_category, description, specifications, ordered_qty, unit, received_qty, damaged_qty, remarks)
               VALUES ($1,$2,NULL,$3,$4,$5,$6,$7,$8,0,0,$9)`,
              [
                poiId,
                id,
                materialName,
                String(line.materialCategory || '').trim() || MATERIAL_CATEGORIES[0],
                String(line.description || '').trim(),
                String(line.specifications || '').trim(),
                qty,
                String(line.unit || '').trim() || 'Nos',
                String(line.remarks || '').trim()
              ]
            );
          }
        }
      }

      const nextProjectName =
        !po.material_request_id && p.projectName !== undefined
          ? String(p.projectName || '').trim() || po.project_name
          : po.project_name;

      await client.query(
        `UPDATE procurement_purchase_orders SET
          vendor_id = $1, vendor_name = $2, vendor_company = $3, vendor_contact = $4,
          vendor_email = $5, vendor_phone = $6, vendor_address = $7, vendor_gst = $8,
          project_name = $9, expected_delivery_date = $10, delivery_address = $11, payment_terms = $12,
          delivery_instructions = $13, remarks = $14, updated_at = $15
         WHERE id = $16`,
        [
          nextVendor.id,
          nextVendor.name,
          nextVendor.company,
          nextVendor.contact,
          nextVendor.email,
          nextVendor.phone,
          nextVendor.address,
          nextVendor.gst,
          nextProjectName,
          String(p.expectedDeliveryDate ?? po.expected_delivery_date ?? '').trim(),
          String(p.deliveryAddress ?? po.delivery_address ?? '').trim(),
          String(p.paymentTerms ?? po.payment_terms ?? '').trim(),
          String(p.deliveryInstructions ?? po.delivery_instructions ?? '').trim(),
          String(p.remarks ?? po.remarks ?? '').trim(),
          nowTimestamp(),
          id
        ]
      );

      await addPoHistory(client, id, po.status, po.status, 'PO Edited', 'Updated PO specifications / quantities', p.actor);
      if (po.material_request_id) {
        await recalculateMrProcurementStatus(client, po.material_request_id, p.actor, `Edited PO ${po.po_number}`);
      }

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return { item: (boot.procurementOrders || []).find((o) => o.id === id) };
    })
  );

  // ── Mark PO as Sent to Vendor (Client Share Confirmation / Dispatch Log) ───
  router.post(
    '/procurement/purchase-orders/:id/send',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      assertNoPricingFields(req.body || {});
      const { id } = req.params;
      const p = req.body || {};

      const poRes = await client.query('SELECT * FROM procurement_purchase_orders WHERE id = $1 FOR UPDATE', [id]);
      const po = poRes.rows[0];
      if (!po) throw Object.assign(new Error('Purchase Order not found.'), { statusCode: 404 });

      if (po.status !== 'Draft') {
        throw Object.assign(
          new Error(`Purchase Order ${po.po_number} is already "${po.status}". Duplicate sending prevented.`),
          { statusCode: 409 }
        );
      }

      if (p.simulateFailure) {
        throw Object.assign(new Error('PO dispatch failed before confirmation. PO remains Draft.'), { statusCode: 502 });
      }

      const recipient = validateEmail(p.recipientEmail || po.vendor_email, true, 'Vendor recipient email');
      const sentAt = nowTimestamp();
      await client.query(
        `UPDATE procurement_purchase_orders SET status = 'Sent to Vendor', sent_at = $1, sent_recipient = $2, updated_at = $1 WHERE id = $3`,
        [sentAt, recipient, id]
      );

      await addPoHistory(
        client,
        id,
        'Draft',
        'Sent to Vendor',
        'Dispatched PO to Vendor',
        p.remarks || `Sent to ${recipient}`,
        p.actor
      );
      await recalculateMrProcurementStatus(client, po.material_request_id, p.actor, `PO ${po.po_number} sent to vendor`);
      await writeAudit(client, 'Material Procurement', 'PO Sent to Vendor', `${po.po_number} → ${recipient}`, p.actor);

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return { item: (boot.procurementOrders || []).find((o) => o.id === id) };
    })
  );

  // ── PO Status Transitions (Acknowledged / Completed / Cancelled) ───────────
  router.patch(
    '/procurement/purchase-orders/:id/status',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      assertNoPricingFields(req.body || {});
      const { id } = req.params;
      const nextStatus = String(req.body?.status || '').trim();
      const remarks = String(req.body?.remarks || '').trim();

      const poRes = await client.query('SELECT * FROM procurement_purchase_orders WHERE id = $1 FOR UPDATE', [id]);
      const po = poRes.rows[0];
      if (!po) throw Object.assign(new Error('Purchase Order not found.'), { statusCode: 404 });

      const allowed = PO_TRANSITIONS[po.status] || new Set();
      if (!allowed.has(nextStatus)) {
        throw Object.assign(new Error(`Invalid PO status transition: "${po.status}" → "${nextStatus}".`), {
          statusCode: 400
        });
      }

      if (nextStatus === 'Cancelled') {
        const recCheck = await client.query(
          'SELECT id FROM material_receipts WHERE purchase_order_id = $1 LIMIT 1',
          [id]
        );
        if (recCheck.rows[0]) {
          throw Object.assign(new Error('Cannot cancel a Purchase Order after material deliveries have been recorded.'), {
            statusCode: 400
          });
        }
      }

      await client.query('UPDATE procurement_purchase_orders SET status = $1, updated_at = $2 WHERE id = $3', [
        nextStatus,
        nowTimestamp(),
        id
      ]);
      await addPoHistory(client, id, po.status, nextStatus, `PO Status → ${nextStatus}`, remarks, req.body?.actor);
      await recalculateMrProcurementStatus(client, po.material_request_id, req.body?.actor, `PO ${po.po_number} → ${nextStatus}`);
      await writeAudit(client, 'Material Procurement', 'PO Status Changed', `${po.po_number}: ${po.status} → ${nextStatus}`, req.body?.actor);

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return { item: (boot.procurementOrders || []).find((o) => o.id === id) };
    })
  );

  // ── Record Partial / Final Material Receipt ────────────────────────────────
  router.post(
    '/procurement/purchase-orders/:id/receipts',
    requireAnyModule(['procurement']),
    withTx(async (req, client) => {
      const p = req.body || {};
      assertNoPricingFields(p);
      const { id } = req.params;

      const poRes = await client.query('SELECT * FROM procurement_purchase_orders WHERE id = $1 FOR UPDATE', [id]);
      const po = poRes.rows[0];
      if (!po) throw Object.assign(new Error('Purchase Order not found.'), { statusCode: 404 });

      if (!['Sent to Vendor', 'Acknowledged', 'Partially Received'].includes(po.status)) {
        throw Object.assign(
          new Error(`Cannot record material delivery for PO in status "${po.status}". PO must be Sent to Vendor or Acknowledged first.`),
          { statusCode: 400 }
        );
      }

      const poItemsRes = await client.query(
        'SELECT * FROM procurement_po_items WHERE purchase_order_id = $1 FOR UPDATE',
        [id]
      );
      const poItemMap = new Map(poItemsRes.rows.map((it) => [it.id, it]));

      const rawLines = Array.isArray(p.items) ? p.items : [];
      if (rawLines.length === 0) {
        throw Object.assign(new Error('Enter received quantity for at least one material line.'), { statusCode: 400 });
      }

      const challanNumber = String(p.challanNumber || '').trim();
      if (!challanNumber) {
        throw Object.assign(new Error('Delivery Challan Number is required when recording material receipts.'), {
          statusCode: 400
        });
      }

      const receivedDate = String(p.receivedDate || todayISO()).trim();
      const deliveryRemarks = String(p.deliveryRemarks || '').trim();
      const docName = String(p.supportingDocumentName || '').trim();
      const docData = String(p.supportingDocumentData || '').trim();
      if (docData.length > 3 * 1024 * 1024) {
        throw Object.assign(new Error('Supporting document exceeds 2 MB limit.'), { statusCode: 400 });
      }

      const batchNumber = await nextSeqCode(client, 'MRN-2026-', 'material_receipts', 'receipt_number', 4);
      const now = nowTimestamp();
      let recordedCount = 0;

      for (const line of rawLines) {
        const poItem = poItemMap.get(line.purchaseOrderItemId);
        if (!poItem) {
          throw Object.assign(new Error('Invalid Purchase Order line item reference.'), { statusCode: 400 });
        }
        const newlyReceivedQty = Number(line.newlyReceivedQty || 0);
        const damagedQty = Number(line.damagedQty || 0);
        if (!Number.isFinite(newlyReceivedQty) || newlyReceivedQty < 0 || !Number.isFinite(damagedQty) || damagedQty < 0) {
          throw Object.assign(new Error('Received and damaged quantities must be non-negative.'), { statusCode: 400 });
        }
        if (newlyReceivedQty === 0 && damagedQty === 0) continue;

        const prevReceived = Number(poItem.received_qty || 0);
        const orderedQty = Number(poItem.ordered_qty || 0);
        if (prevReceived + newlyReceivedQty > orderedQty) {
          throw Object.assign(
            new Error(
              `Cannot receive ${newlyReceivedQty} ${poItem.unit} of "${poItem.material_name}": only ${Math.max(0, orderedQty - prevReceived)} ${poItem.unit} pending.`
            ),
            { statusCode: 400 }
          );
        }

        const nextReceived = prevReceived + newlyReceivedQty;
        const nextDamaged = Number(poItem.damaged_qty || 0) + damagedQty;
        const pendingQty = Math.max(0, orderedQty - nextReceived);

        recordedCount += 1;
        const recRowId = `${batchNumber}-${String(recordedCount).padStart(2, '0')}-${crypto.randomBytes(2).toString('hex')}`;
        await client.query(
          `INSERT INTO material_receipts
            (id, receipt_number, purchase_order_id, po_number, purchase_order_item_id, material_name, ordered_qty, previously_received_qty, newly_received_qty, pending_qty, damaged_qty, received_date, challan_number, delivery_remarks, supporting_document_name, supporting_document_data, recorded_by, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [
            recRowId,
            batchNumber,
            id,
            po.po_number,
            poItem.id,
            poItem.material_name,
            orderedQty,
            prevReceived,
            newlyReceivedQty,
            pendingQty,
            damagedQty,
            receivedDate,
            challanNumber,
            deliveryRemarks,
            docName,
            docData,
            p.actor?.user || 'Admin',
            now
          ]
        );

        await client.query(
          'UPDATE procurement_po_items SET received_qty = $1, damaged_qty = $2 WHERE id = $3',
          [nextReceived, nextDamaged, poItem.id]
        );
      }

      if (recordedCount === 0) {
        throw Object.assign(new Error('Enter at least one non-zero Newly Received or Damaged quantity.'), {
          statusCode: 400
        });
      }

      const refreshedItemsRes = await client.query('SELECT * FROM procurement_po_items WHERE purchase_order_id = $1', [id]);
      const allReceived = refreshedItemsRes.rows.every((it) => Number(it.received_qty) >= Number(it.ordered_qty));
      const nextPoStatus = allReceived ? 'Fully Received' : 'Partially Received';

      await client.query('UPDATE procurement_purchase_orders SET status = $1, updated_at = $2 WHERE id = $3', [
        nextPoStatus,
        now,
        id
      ]);

      await addPoHistory(
        client,
        id,
        po.status,
        nextPoStatus,
        `Delivery Recorded (${batchNumber})`,
        `Challan #${challanNumber}${deliveryRemarks ? ` · ${deliveryRemarks}` : ''}`,
        p.actor
      );
      await recalculateMrProcurementStatus(client, po.material_request_id, p.actor, `Delivery ${batchNumber} (${nextPoStatus})`);
      await writeAudit(
        client,
        'Material Procurement',
        'Material Delivery Recorded',
        `${po.po_number} (${batchNumber}, Challan ${challanNumber}) → ${nextPoStatus}`,
        p.actor
      );

      const boot = await fetchProcurementBootstrap(client, req.auth);
      return {
        receiptNumber: batchNumber,
        item: (boot.procurementOrders || []).find((o) => o.id === id),
        materialRequest: (boot.materialRequests || []).find((m) => m.id === po.material_request_id)
      };
    })
  );

  return router;
}

module.exports = { createProcurementRouter };
