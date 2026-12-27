# AB ENTERPRISE – Material Request & Non-Priced PO Module Test Report

**Environment:** Windows, Node.js, Isolated PostgreSQL QA Instance (`127.0.0.1:55432`, `ab_enterprise_qa`), Vite Preview + Express Backend (`127.0.0.1:4174` / `5099`).  
**Date:** 2026-12-27

---

## 1. Test Execution Summary

| Suite | Runner | Scope | Executed | Passed | Failed | Skipped |
|---|---|---|---:|---:|---:|---:|
| GST Verification Unit Tests | `npm test` (`backend/tests/gst.test.js`) | GSTIN API / Cache / Validation | 12 | 12 | 0 | 0 |
| Existing API & Security Suite | `npm run test:api` (`backend/tests/api.test.js`) | Auth, RBAC, Quotations, Suppliers, Challan | 6 | 6 | 0 | 0 |
| Procurement Integration & Security Suite | `npm run test:procurement` (`backend/tests/procurement.test.js`) | Full MR/PO/Vendor/Receipt workflow + RBAC + Zero-Pricing Audit | 1 (multi-scenario) | 1 | 0 | 0 |
| Playwright End-to-End Suite (Google Chrome) | `npm run test:e2e` (`frontend/tests/e2e.spec.mjs`) | Full UI regression + Material Request/PO workflow | 7 | 7 | 0 | 0 |
| Playwright End-to-End Suite (Microsoft Edge) | `npm run test:e2e` (`frontend/tests/e2e.spec.mjs`) | Full UI regression + Material Request/PO workflow | 7 | 7 | 0 | 0 |

**Overall Automated Pass Rate:** `33 / 33` checks passed (`100.0%`), `0` failures, `0` skipped.

---

## 2. Scenario-by-Scenario Verification Matrix

| Scenario | Verified Layer(s) | Observed Outcome | Status |
|---|---|---|---|
| Technician with 0 assigned projects | API (`procurement.test.js`) + UI (`MaterialRequestsPage.jsx`) | `/assigned-projects` returns 0 projects; cross-project MR attempt blocked with HTTP `403` | PASS |
| Technician with 1 / Multiple assigned projects | API + Playwright (`e2e.spec.mjs` Chrome & Edge) | 1 project auto-selected; >1 project selector shown; Project Name, Location & Technician populated read-only | PASS |
| Technician creates multi-material MR & quantity > 0 check | API + Playwright Chrome & Edge | Zero qty returns `400`; valid 2-3 item request creates `MR-2026-0001` in `Pending Admin Review` | PASS |
| Admin real-time notification creation & deep-link review | API + Playwright Chrome & Edge | Notification created with MR #, Project, Location, Technician, Date & item count; clicking opens Review modal | PASS |
| Partial approval & original qty preservation | API + Playwright Chrome & Edge | Approved qty reduced (`100 -> 80`), over-request qty blocked (`400`), `requestedQty` preserved, status `Partially Approved` | PASS |
| Complete request rejection | API (`procurement.test.js`) | Requires rejection remarks; marks all items `Rejected` and request status `Rejected` | PASS |
| Unauthorized Technician access blocked | API + Playwright Chrome & Edge | Tech API calls to review/vendors/dashboard return `403`; UI hides `Material Requests & PO` nav item | PASS |
| Vendor CRUD & Inactive vendor PO block | API + Playwright Chrome & Edge | Vendor add/edit/deactivate/activate verified; `Inactive` vendor blocked from PO generation (`400`) | PASS |
| Multiple vendors & Split POs per single MR | API (`procurement.test.js`) + Playwright Chrome & Edge | Approved items split across Vendor A (`PO-2026-0001`) & Vendor B (`PO-2026-0002`); remaining quantities tracked | PASS |
| Duplicate PO / Over-order & Manual Vendor PO | API + Playwright Chrome & Edge | Ordering > remaining approved quantity under `FOR UPDATE` lock rejected (`400`); manual vendor PO (without saved vendor ID) succeeds and renders PDF/status cleanly | PASS |
| Non-Priced PO PDF preview & print UI check | Playwright Chrome & Edge | A4 PDF renders AB ENTERPRISE details, Vendor details, 5-column non-priced table (`Sr. No. | Material Description | Specifications | Quantity | Unit`), Stamp Placeholder | PASS |
| Send PO to Vendor confirmation, failure safety & duplicate guard | API + Playwright Chrome & Edge | Simulated dispatch failure (`502`) keeps PO `Draft`; valid confirmation marks `Sent to Vendor`; resend returns `409` | PASS |
| Partial & Final Material Deliveries | API + Playwright Chrome & Edge | Over-receiving rejected (`400`); partial lot (`30`/`50`) transitions PO to `Partially Received`, final lot (`20`/`50`) transitions PO to `Fully Received` & MR to `Completed` | PASS |
| Route reset when switching Technician & Admin sessions | Playwright Chrome & Edge | Signing out resets route cleanly (`ErpContext.jsx`), preventing stale `Access Restricted` / wrong landing page across logins | PASS |

---

## 3. Critical Zero-Pricing Verification Result

- **Database Schema Scan (`information_schema.columns`):** Checked all columns across `material_requests`, `material_request_items`, `vendors`, `procurement_purchase_orders`, `procurement_po_items`, and `material_receipts` inside PostgreSQL — **0 pricing/financial columns found**.
- **Runtime API Reject Guard (`assertNoPricingFields`):** Passing `unitPrice`, `rate`, `cost`, `taxAmount`, `discount`, `subtotal`, `grandTotal`, or `amount` returns `HTTP 400`.
- **Frontend Source & Rendered DOM Audit:** Verified `MaterialRequestsPage.jsx`, `ProcurementPage.jsx`, live `#mr-create-form`, live `#proc-po-form`, and rendered `.print-doc` PO PDF contain **no** unit price, rate, tax, discount, subtotal, grand total, or `₹` monetary values.
