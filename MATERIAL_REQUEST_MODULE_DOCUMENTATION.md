# AB ENTERPRISE – Material Request & Non-Priced Purchase Order Module Documentation

## 1. Overview & Business Rule

The Material Request & Purchase Order (PO) Management Module streamlines site procurement between HVAC field technicians and central administration in AB ENTERPRISE without exposing or managing any material pricing.

**Strict Zero-Pricing Compliance:**
- No monetary pricing fields (`unitPrice`, `rate`, `cost`, `taxAmount`, `discount`, `subtotal`, `grandTotal`, `purchaseValue`, `amount`, or financial calculations) exist in database tables, API endpoints, React components, dashboards, or generated Purchase Order PDFs.
- Both `assertNoPricingFields` (server-side recursive request payload validator in `backend/services/procurementService.js`) and UI designs enforce quantity-only procurement.
- PO dispatch (`Send PO to Vendor`) uses in-app confirmation logging and optional client `mailto:` + PDF export (`shareDocument.js`) without external SMTP server dependencies.

---

## 2. End-to-End Business Workflow

1. **Technician Assignment (`Projects & Service Jobs`):** Admin assigns a technician (`assigned_technician`, `assigned_technician_id`) when creating or editing a Project (`JOB-2026-xxx`). Assignments are visible under **Site Work & Service Log → Technician Assignments**.
2. **Technician Material Request (`Material Requests`):**
   - On opening **Material Requests**, the backend auto-fetches projects assigned to the logged-in user (`/api/material-requests/assigned-projects`).
   - **0 assigned projects:** Request creation is blocked with an informative notice.
   - **1 assigned project:** Automatically selected and populated read-only.
   - **Multiple assigned projects:** Technician picks one from their assigned project list; Project ID, Project Name, Project Location, Assigned Technician, Technician ID, and Request Date are populated read-only.
   - Technician adds 1 or more line items (`materialName`, `materialCategory`, `description`, `specifications`, `requestedQty > 0`, `unit`, `remarks`, and optional `attachmentName`/`attachmentData` <= 2 MB) using **+ Add Another Material**.
   - Submitting generates collision-safe request number `MR-2026-0001` with initial status `Pending Admin Review`, appends to `material_request_history`, and inserts an Admin `Notification`.
3. **In-App Admin Notification (`Layout.jsx` & `ProcurementPage.jsx`):**
   - Topbar bell & **Material Requests & PO** banner display the Request Number, Project Name, Project Location, Technician Name, Submission Date, and Material Count.
   - Clicking a notification marks it read and opens the exact request inside the Review modal.
4. **Admin Review & Approval (`ProcurementPage.jsx`):**
   - Admin views read-only technician details and per-item table (`Material`, `Description`, `Requested Qty`, `Unit`, `Approved Qty`, `Decision`, `Admin Remarks`).
   - Admin can mark `Under Review`, **Approve Complete Request**, **Reject Complete Request** (requires remarks), or save per-item approvals/rejections with modified `Approved Qty` (`0 < approvedQty <= requestedQty`), preserving original `requestedQty` and setting `Approved`, `Partially Approved`, or `Rejected`.
5. **Non-Priced Vendor Management (`Vendors` tab):**
   - Admin can add, edit, search, activate, and deactivate vendors with `vendorName`, `companyName`, `contactPerson`, `email`, `phone`, `address`, `gstNumber`, `paymentTerms`, and `status` (`Active` / `Inactive`).
6. **Multi-Vendor / Split Purchase Order Generation (`Purchase Orders` tab):**
   - From any `Approved`, `Partially Approved`, `PO Generated`, or `Partially Ordered` request, Admin selects an `Active` vendor and chooses specific approved items and quantities (up to `approvedQty - alreadyOrderedQty`).
   - Backend locks the request and items (`FOR UPDATE`) to prevent duplicate POs or over-ordering across multiple POs/vendors and issues `PO-2026-0001` in status `Draft`.
   - Draft POs remain editable (`PUT /api/procurement/purchase-orders/:id`) until dispatched.
7. **Non-Priced PO PDF Preview & Send PO Confirmation:**
   - Generates a corporate A4 PO PDF (`Modal` printable + `jsPDF`/`html2canvas` download + `window.print` filename prefill) containing AB ENTERPRISE branding/address/contacts, PO details, Vendor details, 5-column non-priced table (`Sr. No. | Material Description | Specifications | Quantity | Unit`), delivery terms, authorized signature, and **Company Stamp Placeholder**.
   - **Send PO to Vendor** previews recipient email, PDF attachment label, subject (`Purchase Order [PO Number] – AB Enterprise`), and order summary; on confirmation, updates PO status to `Sent to Vendor` with `sent_at` and `sent_recipient`, blocks duplicate sends (`409 Conflict`), and leaves PO `Draft` if dispatch fails.
8. **Material Delivery Tracking (`Material Receiving` tab):**
   - Supports recording partial and final receipts (`MRN-2026-0001`) against `Sent to Vendor`, `Acknowledged`, or `Partially Received` POs with Delivery Challan #, Received Date, Newly Received Qty, Damaged Qty, Delivery Remarks, and optional Supporting Document.
   - Automatically calculates `previouslyReceivedQty` and `pendingQty`, prevents over-receiving beyond `orderedQty`, transitions PO status to `Partially Received` / `Fully Received` / `Completed`, and synchronizes parent Material Request status to `Partially Received` / `Completed`.

---

## 3. Role-Based Access Control (RBAC)

| Module ID | Label | Default Roles | Capabilities |
|---|---|---|---|
| `material_requests` | **Material Requests** | `role-owner`, `role-supervisor`, `role-store`, `role-operator` | View assigned projects, create MR, view own MRs, track linked PO & delivery status (`role-operator` scoped to own/assigned MRs only) |
| `procurement` | **Material Requests & PO** | `role-owner` | View all MRs & notifications, review/approve/reject MRs, manage non-priced vendors, generate/edit/send POs, record deliveries, view dashboards & histories |

Admin endpoints return `HTTP 403 Forbidden` for unauthorized roles (`role-operator`, etc.).

---

## 4. Status Workflows & Valid Transitions

### Material Request (`material_requests.status`)
- `Pending Admin Review` → `Under Review`, `Partially Approved`, `Approved`, `Rejected`
- `Under Review` → `Partially Approved`, `Approved`, `Rejected`
- `Approved` / `Partially Approved` → `Under Review`, `Partially Approved`, `Approved`, `Rejected`, `PO Generated`, `Partially Ordered`
- `PO Generated` / `Partially Ordered` → `Partially Ordered`, `PO Generated`, `Ordered`, `Partially Received`, `Approved`, `Partially Approved`
- `Ordered` → `Partially Received`, `Completed`, `Partially Ordered`, `Approved`, `Partially Approved`
- `Partially Received` → `Partially Received`, `Completed`
- `Rejected` / `Completed` → Terminal states

### Purchase Order (`procurement_purchase_orders.status`)
- `Draft` → `Sent to Vendor`, `Cancelled`
- `Sent to Vendor` → `Acknowledged`, `Partially Received`, `Fully Received`, `Cancelled`
- `Acknowledged` → `Partially Received`, `Fully Received`, `Cancelled`
- `Partially Received` → `Partially Received`, `Fully Received`
- `Fully Received` → `Completed`
- `Completed` / `Cancelled` → Terminal states

---

## 5. Key Source Files

- **Database Schema:** `backend/schema.sql`, `backend/db.js`
- **Backend Service & Routes:** `backend/services/procurementService.js`, `backend/routes/procurementRoutes.js`, `backend/index.js`
- **Frontend Context & Navigation:** `frontend/src/context/ErpContext.jsx`, `frontend/src/data/seedData.js`, `frontend/src/components/Layout.jsx`, `frontend/src/components/Icons.jsx`, `frontend/src/App.jsx`
- **Frontend Pages & Utils:** `frontend/src/pages/MaterialRequestsPage.jsx`, `frontend/src/pages/ProcurementPage.jsx`, `frontend/src/pages/JobsPage.jsx`, `frontend/src/utils/formatters.js`, `frontend/src/utils/shareDocument.js`
- **Automated Tests:** `backend/tests/procurement.test.js`, `frontend/tests/e2e.spec.mjs`
