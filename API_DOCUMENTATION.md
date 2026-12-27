# AB ENTERPRISE – Material Request & Non-Priced PO API Documentation

All endpoints are mounted under `/api` in `backend/index.js` via `backend/routes/procurementRoutes.js`. Every endpoint requires a valid Bearer token (`Authorization: Bearer <token>`) issued by `POST /api/auth/login`.

**Global Payload Guard:** Every write endpoint runs `assertNoPricingFields` and returns `HTTP 400 Bad Request` if any pricing/financial key (`unitPrice`, `rate`, `price`, `cost`, `taxAmount`, `gstRate`, `discount`, `subtotal`, `grandTotal`, `purchaseValue`, `amount`) is present.

---

## 1. Assigned Projects & Material Requests

### `GET /api/material-requests/assigned-projects`
- **Access:** `material_requests` or `procurement`
- **Behavior:** Returns active projects (`jobs`) assigned to the authenticated user (matched by `assigned_technician_id` or `assigned_technician`). Admin/authorized users may pass `?allAssigned=1`.
- **Response (`200 OK`):** `{ projects: [{ jobId, jobNumber, projectName, projectLocation, customerName, assignedTechnician, assignedTechnicianId, status, requestDate }] }`

### `GET /api/material-requests`
- **Access:** `material_requests` or `procurement`
- **Query Params:** `page`, `limit`, `search`, `status`, `jobId`
- **Behavior:** Paginated & searchable list. Users with `role-operator` only see requests matching their user ID, name, or assigned jobs.
- **Response (`200 OK`):** `{ items: [...], total, page, limit }`

### `GET /api/material-requests/:id`
- **Access:** `material_requests` or `procurement` (ownership enforced for `role-operator`)
- **Response (`200 OK`):** `{ item }` including `items` (`orderedQty`, `remainingApprovedQty`), `purchaseOrders`, and `history`.

### `POST /api/material-requests`
- **Access:** `material_requests` or `procurement`
- **Body:** `{ jobId, items: [{ materialName, materialCategory, description, specifications, requestedQty, unit, remarks, attachmentName, attachmentData }] }`
- **Validations:**
  - `role-operator` must be assigned to `jobId` (`403` otherwise).
  - Non-empty `items`, `requestedQty > 0`, required `materialName`, `materialCategory`, `unit`, attachment <= 2 MB (`400`).
  - Zero pricing keys allowed (`400`).
- **Side Effects (Transactional):** Generates `MR-2026-0001`, sets `status = 'Pending Admin Review'`, auto-populates project/location/technician server-side, writes `material_request_history`, inserts Admin `notifications` entry, writes `audit_logs`.

### `PATCH /api/material-requests/:id/status`
- **Access:** `procurement` (Admin)
- **Body:** `{ status, remarks }`
- **Behavior:** Enforces valid transitions via `MR_TRANSITIONS` (`400` on invalid transition) and logs `material_request_history`.

### `POST /api/material-requests/:id/review`
- **Access:** `procurement` (Admin)
- **Body:** `{ decision: 'Approve All' | 'Reject Request' | 'Custom', reviewNotes, items: [{ id, itemStatus: 'Approved' | 'Rejected', approvedQty, adminRemarks }] }`
- **Validations:**
  - Blocked once non-cancelled POs exist (`400`).
  - Requires `reviewNotes` when rejecting complete request (`400`).
  - Enforces `0 < approvedQty <= requestedQty` for Approved items (`400`).
- **Behavior:** Preserves `requested_qty`, stores `approved_qty`, sets MR status to `Approved`, `Partially Approved`, or `Rejected`, marks linked notifications read, and writes history.

---

## 2. Admin Dashboard & Notifications

### `GET /api/procurement/dashboard`
- **Access:** `procurement` (Admin)
- **Response (`200 OK`):** `{ totalRequests, pendingRequests, underReview, approvedRequests, partiallyApproved, rejectedRequests, purchaseOrdersGenerated, ordersPendingDelivery, completedOrders }`

### `GET /api/procurement/notifications`
- **Access:** `procurement` (Admin)
- **Response (`200 OK`):** `{ items: [...] }`

### `PATCH /api/procurement/notifications/:id/read`
- **Access:** `procurement` (Admin)
- **Response (`200 OK`):** `{ item }` with `isRead: true`

### `PATCH /api/procurement/notifications/read-all`
- **Access:** `procurement` (Admin)
- **Response (`200 OK`):** `{ ok: true }`

---

## 3. Non-Priced Vendor Management

### `GET /api/procurement/vendors`
- **Access:** `procurement` (Admin)
- **Query Params:** `search`, `status` (`All` | `Active` | `Inactive`)

### `POST /api/procurement/vendors`
- **Access:** `procurement` (Admin)
- **Body:** `{ vendorName, companyName, contactPerson, email, phone, address, gstNumber, paymentTerms, status }`
- **Validations:** Required `vendorName`, optional 10-digit `phone`, valid `email`, zero pricing fields.

### `PUT /api/procurement/vendors/:id`
- **Access:** `procurement` (Admin)
- **Behavior:** Updates vendor profile details.

### `PATCH /api/procurement/vendors/:id/status`
- **Access:** `procurement` (Admin)
- **Body:** `{ status: 'Active' | 'Inactive' }`

---

## 4. Non-Priced Purchase Orders

### `GET /api/procurement/purchase-orders`
- **Access:** `material_requests` or `procurement` (`role-operator` scoped to own requests' POs)
- **Query Params:** `search`, `status`, `materialRequestId`

### `GET /api/procurement/purchase-orders/:id`
- **Access:** `material_requests` or `procurement`

### `POST /api/procurement/purchase-orders`
- **Access:** `procurement` (Admin)
- **Body:** `{ materialRequestId, vendorId?, vendorName?, vendorCompany?, vendorContact?, vendorEmail?, vendorPhone?, vendorAddress?, vendorGst?, expectedDeliveryDate, deliveryAddress, paymentTerms, deliveryInstructions, remarks, items: [{ materialRequestItemId, orderedQty, specifications, remarks }] }`
- **Validations (Transactional `FOR UPDATE`):**
  - MR must be `Approved`, `Partially Approved`, `PO Generated`, `Partially Ordered`, or `Partially Received` (with remaining approved items).
  - Either `vendorId` references an `Active` vendor, or `vendorName` is entered manually (saving `vendor_id = NULL` on the PO; if a typed name matches an Inactive saved vendor, PO generation is blocked).
  - Item must be `Approved` and `alreadyOrdered + orderedQty <= approvedQty` (prevents exceeding approved qty and duplicate ordering).
  - Zero pricing fields allowed.
- **Side Effects:** Issues `PO-2026-0001` as `Draft`, creates `procurement_po_items`, logs `purchase_order_history`, recalculates MR ordering status (`Partially Ordered` / `PO Generated`).

### `PUT /api/procurement/purchase-orders/:id`
- **Access:** `procurement` (Admin)
- **Behavior:** Edits PO details & items while `status === 'Draft'`, re-validating remaining approved limits transactionally.

### `POST /api/procurement/purchase-orders/:id/send`
- **Access:** `procurement` (Admin)
- **Body:** `{ recipientEmail, remarks, simulateFailure? }`
- **Behavior:** Validates recipient email, rejects duplicate sends (`409 Conflict` if not `Draft`), returns `502` without state change on failure, otherwise marks `Sent to Vendor` with `sent_at`, `sent_recipient`, history, and updates MR status (`Ordered` if fully allocated).

### `PATCH /api/procurement/purchase-orders/:id/status`
- **Access:** `procurement` (Admin)
- **Body:** `{ status, remarks }`
- **Behavior:** Validates allowed transitions (`Acknowledged`, `Completed`, `Cancelled` — `Cancelled` blocked if receipts already exist, and releases ordered quantities back to MR on cancellation).

---

## 5. Material Delivery Receipts

### `POST /api/procurement/purchase-orders/:id/receipts`
- **Access:** `procurement` (Admin)
- **Body:** `{ challanNumber, receivedDate, deliveryRemarks, supportingDocumentName, supportingDocumentData, items: [{ purchaseOrderItemId, newlyReceivedQty, damagedQty }] }`
- **Validations (Transactional `FOR UPDATE`):**
  - PO must be `Sent to Vendor`, `Acknowledged`, or `Partially Received`.
  - `challanNumber` is required.
  - `previouslyReceivedQty + newlyReceivedQty <= orderedQty`.
  - At least one non-zero `newlyReceivedQty` or `damagedQty`.
- **Side Effects:** Generates batch receipt `MRN-2026-0001`, inserts `material_receipts`, increments `procurement_po_items.received_qty` / `damaged_qty`, transitions PO status (`Partially Received` or `Fully Received`), logs PO & MR history, and updates parent MR status (`Partially Received` or `Completed`).
