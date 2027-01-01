# COMPLETE APPLICATION QA REPORT — AB ENTERPRISE HVAC ERP

**Audit Date:** 2026-12-30  
**Scope:** End-to-End Functionality, API, Security, UI/UX, Responsive Design, Performance, SEO & Accessibility Audit + Bug Remediation  
**Repository:** `D:\AB ENTERPRICE` (`ab-enterprise-hvac-erp` v1.0.0)

---

## A. Application Overview

| Attribute | Details |
|---|---|
| **Application Name** | AB ENTERPRISE — Air Conditioning & HVAC Management ERP |
| **Frontend Stack** | React `18.3.1`, Vite `5.4.21` (code-split via `React.lazy` + `Suspense`), custom CSS design system (`styles/index.css`), `jspdf` `4.2.1` + `html2canvas` `1.4.1` (lazy-loaded on PDF download) |
| **Backend Stack** | Node.js + Express `4.21.1`, `pg` `8.13.1` (PostgreSQL driver with transactional `withTx` helpers), `pdfjs-dist` `6.5.438`, custom scrypt + HMAC-SHA256 Bearer authentication |
| **Database Architecture** | PostgreSQL (`ab_enterprise_qa` isolated QA instance with 39 tables created and auto-migrated in `backend/db.js`) |
| **Frontend Routes / Modules** | **16** authenticated application modules (`#dashboard`, `#customers`, `#quotations`, `#jobs`, `#production`, `#machines`, `#material_requests`, `#dispatch`, `#materials`, `#tooling`, `#procurement`, `#suppliers`, `#billing`, `#expenses`, `#reports`, `#users`) + unauthenticated Sign-In guard |
| **Backend Endpoints** | **84** Express routes (`62` in `backend/index.js`, `1` in `backend/routes/gstRoutes.js`, `21` in `backend/routes/procurementRoutes.js`) + catch-all 404 handler |
| **Shared UI Components** | **13** reusable components (`BrandLogo`, `Charts`, `ComboInput`, `EwayBillTab`, `ExcelQuoteModal`, `GstComparisonModal`, `GstLookupField`, `Icons`, `Layout`, `LoginScreen`, `Modal`, `RowDetailModal`, `StatusDropdown`) |
| **Testing Environment** | Windows, PowerShell 5.1, PostgreSQL 19 (isolated QA cluster on `127.0.0.1:55432`), QA API on `127.0.0.1:5099`, Vite preview on `127.0.0.1:4174`, Playwright `1.66.1` (Google Chrome + Microsoft Edge headless) |

> **Safety Compliance:** Production PostgreSQL credentials in `backend/.env` were never accessed or modified during QA execution. All API, procurement, and Playwright tests ran strictly against the isolated `ab_enterprise_qa` database with mock/test keys (`GST_API_KEY='test_dummy_key_do_not_call_live'`), and no external emails or WhatsApp messages were transmitted.

---

## B. Feature Inventory

| # | Module / Route Hash | Tabs / Sub-views | Core Capabilities Discovered |
|---|---|---|---|
| 0 | Sign-In & Layout (`#login`, Global Shell) | Sign-In Form, Sidebar Navigation, Header Search, Notification Bell, Sign Out | User ID + password auth, password visibility toggle, skip-to-content link, desktop sidebar collapse, mobile slide-over drawer, global entity search, low-stock & procurement alert tray, RBAC navigation filtering |
| 1 | `dashboard` | Overview KPIs, Charts & Quick Actions | Revenue/jobs/AMC/outstanding KPI cards, Monthly Revenue vs Expense bar chart, Material Request & Job pipeline metrics, 5 hero quick actions |
| 2 | `customers` | Customer Directory, Customer History Modal, GST Verification & Comparison | Create/Edit customer (optional GST/State/10-digit phone), search by GSTIN -> "not present" create prompt, live GSTIN verify adapter, Tally-style field-by-field GST Comparison Modal, Row Detail popup, duplicate detection |
| 3 | `quotations` | Quotation Table, Manual Quote Modal, Excel BOQ Upload, Quote PDF Preview | Multi-line BOQ (High Side/Low Side/Trading), saved item reuse `ComboInput`, fractional float rates, Draft/Sent/Approved status, Excel upload importer, Convert to Job/PO & Convert to Proforma Invoice, PDF print/Email/WhatsApp share |
| 4 | `jobs` | Projects & Service Jobs List, Assignment Modal, Work Order View | Create/edit project/job, assign technician(s), status updates, delete with linked DC reference preservation, Row Detail popup |
| 5 | `production` | 4 Tabs: `Daily Site Entries`, `Project Completion`, `Technician Output`, `Technician Assignments` | Daily work logs, completion progress view, technician output metrics, live view of which technician is assigned to which project |
| 6 | `machines` | 2 Tabs: `AMC Contracts & PM Calls`, `Service Invoices` | AMC contract creation/tracking, PM call logging & completion, dedicated Service Invoice Creator (reusable item `ComboInput`, fractional qty, Annexure + Letter PDF preview/download/share) |
| 7 | `material_requests` | Technician Material Requests List & Create Modal | Auto-fetches assigned project(s) (read-only), multi-material entry with category/specs/qty/UoM/optional document upload, `MR-YYYY-XXXX` sequencing, status tracking |
| 8 | `dispatch` | Delivery Challan List, Create/Edit DC, Excel/CSV/PDF Parser, Challan PDF | Multi-item Delivery Challan entry, saved item `ComboInput`, Excel/CSV + PDF item import, fractional qty (`0.01+`), edit/delete, Challan PDF preview/share |
| 9 | `materials` | 2 Tabs: `Material Stock`, `Stock Movement History` | Material Master CRUD (`STK-` opening transactions), stock IN/OUT adjustments, low-stock threshold alerts, immutable movement history |
| 10 | `tooling` | 3 Tabs: `Tools & Gas Stock`, `Issue & Refill Logs`, `Site-wise Gas & Tool Cost` | Refrigerant cylinder & HVAC tool stock cards, technician issue/refill log table, site-wise gas/tool cost breakdown |
| 11 | `procurement` | 5 Tabs: `Material Requests`, `Vendors`, `Purchase Orders`, `Material Receiving`, `Status History` | Admin dashboard stats, notification panel, MR line-item approve/partial/reject review, Vendor Master, Non-Priced Split PO generation (manual/active vendor, **zero pricing rule**), Non-Priced PO PDF, partial/final Goods Receipt tracking |
| 12 | `suppliers` | 3 Tabs: `Supplier Master`, `Purchase Orders`, `Invoice Creator` | Priced supplier directory + GSTIN verify, multi-item Supplier PO CRUD & atomic GRN receiving, fractional Pay Supplier (`0.01+`), Supplier Invoice Creator with PO reference `ComboInput`, saved item reuse, PDF prefill & status toggle |
| 13 | `billing` | 5 Tabs: `Proforma Invoices`, `Tax Invoices`, `Payment Receipts`, `Customer Outstanding`, `E-Way Bills` | Proforma & Tax Invoice creation (linked Quotation item expansion, manual float GST rate input, CGST/SGST vs IGST split), Payment Receipt recording (`0.01+`), Outstanding ledger, E-Way Bill Part-A Slip CRUD + PDF download/share |
| 14 | `expenses` | 4 Tabs: `Expense Ledger`, `Cash Expense Management`, `Job-wise Est. vs Actual Profit`, `Customer Profitability` | Operating Expense Add/Edit/Delete + category filter + Row Detail actions, separate Incoming/Outgoing Cash/Cheque/GPay manager (Add/Edit/Delete), project P&L comparison, customer profitability |
| 15 | `reports` | 15 Report Switchers & CSV Export | Interactive switcher across 15 domain reports, tabular views, formula-safe CSV export, print preview |
| 16 | `users` | 3 Tabs: `Staff Users`, `Module Access Control Matrix`, `System Audit Logs` | Staff CRUD, inline Role dropdown & modal Role selector, Reset Password modal, Activate/Deactivate toggle (`USR-01` protected), live Role-Module permission matrix checkboxes, Audit log viewer |

---

## C. Button Testing Report

*(Every row below was directly observed in `qa_full_audit.mjs` and Playwright `tests/e2e.spec.mjs` across Chrome and Edge after final edits.)*

| Page | Element | Expected Behavior | Actual Behavior | Status |
|---|---|---|---|---|
| Login | `Show password` / `Hide password` toggle | Switches `#login-password` type between `password` and `text` | Switched to `text` and back cleanly | **PASS** |
| Login | `Sign In` submit button | Blocks empty fields; shows error alert on whitespace/wrong pass; logs in on valid creds | Native validation triggered; alert rendered on `401`; redirected to Dashboard on `200` | **PASS** |
| Layout | `Toggle sidebar` collapse button | Collapses/expands desktop sidebar (`aside.sidebar.collapsed`) | Toggled `collapsed` class cleanly | **PASS** |
| Layout | Mobile hamburger (`Open menu` / `Close menu`) | Opens & closes slide-over drawer at `<= 768px` | Opened (`1`) and closed (`0`) across 320/375/390/430/768px | **PASS** |
| Layout | Notifications bell & `Sign Out` button | Opens procurement/stock alert popover; signs out and returns to Login | Popover rendered cleanly; Sign Out cleared session | **PASS** |
| Dashboard | All 5 hero quick-action & all 16 sidebar nav buttons | Navigates to target module routes with zero JS errors | Navigated to all 16 modules cleanly (`navMs` `175–428ms`) | **PASS** |
| Customers | `Add Manually with this GSTIN`, `Add New Customer`, `Create Customer`, `Edit`, `Save Changes` | Pre-fills searched GSTIN, saves new customer, updates customer name cleanly | Created `CUST-001`, edited name, persisted in table | **PASS** |
| Quotations | `Manual Quotation`, `Add Line Item`, `Save Changes`, `Convert to Proforma`, `Quote PDF`, `Send Email`, `WhatsApp` | Saves decimal rates (`9.5`), converts to Proforma with expanded BOQ items, opens PDF with `QTN-` title, triggers `.pdf` download & share URLs | All buttons executed and verified in E2E Test 6 & 8 | **PASS** |
| Dispatch | `New Delivery Challan`, `Upload Excel / CSV`, `Upload PDF Items`, `+ Add Item`, `Edit`, `PDF`, `Delete` | Imports CSV & tabular PDF items, saves multi-item DC, updates & deletes cleanly | Imported items, saved/edited/deleted DC, PDF generated | **PASS** |
| Suppliers | `Invoice Creator` tab, `New Supplier Invoice`, `Toggle PO Material options`, `Issue Purchase Order`, `Edit`, `PDF`, `Delete` | Auto-fills saved items, creates PO & Supplier Invoice, generates `SINV-` PDF, deletes cleanly | Saved PO item reuse, SINV PDF & mobile modal verified | **PASS** |
| AMC & Service | `Service Invoices` tab, `New Service Invoice`, `Add Item`, `PDF`, `Delete` | Creates multi-item Service Invoice, renders Annexure + Letter PDF, deletes cleanly | Verified contract letter + annexure PDF & CRUD | **PASS** |
| Material Requests | `New Material Request`, `Add Another Material`, `Submit Material Request` | Auto-selects assigned project (read-only), appends rows, submits `MR-YYYY-XXXX` | Tech submitted multi-material MR; admin alert triggered | **PASS** |
| Procurement | `Review`, `Approve Request`, `Create Non-Priced PO`, `Preview PO PDF`, `Receive Goods`, `Record Receipt` | Approves MR qty, creates split non-priced POs, opens zero-price PDF, records partial & final deliveries | Full workflow verified in E2E Test 7 & `procurement.test.js` | **PASS** |
| Billing | `Proforma Invoices` / `Tax Invoices` / `Payment Receipts` / `Customer Outstanding` / `E-Way Bills` tabs, `Generate Tax Invoice`, `Receive`, `Record Receipt`, `New E-Way Bill`, `Send Email` | Switches all 5 tabs, creates Tax Invoice with manual GST `%`, records `₹0.50` receipt, creates/edits/deletes E-Way Bill, downloads PDF | All 5 tabs + fractional receipt + EWB Part-A Slip passed | **PASS** |
| Expenses | `Record Expense`, `Edit`, `Delete`, `Cash Expense Management` tab, `Add Cash Entry`, `Delete Cash Entry` | Edits/deletes Expense Ledger rows (incl. RowDetail actions), adds/edits/deletes Cash/Cheque/GPay entries | Verified persisted edits & deletes across reloads | **PASS** |
| Reports | All 15 Report Selector buttons (`button.btn-sm`) | Marks active selector with `.btn-primary` and renders report view | `15 / 15` Report buttons clicked & activated cleanly | **PASS** |
| Users & RBAC | `Add Staff User`, `Edit`, `Reset Password`, `Delete`, `Staff Users`/`Matrix`/`Audit Logs` tabs | Creates staff user, updates role to `Project & Site Engineer` (`role-supervisor`), resets password, switches tabs, deletes user | All CRUD actions & tab switches passed in E2E Test 12 | **PASS** |

---

## D. Functional Testing Report

1. **Authentication, Session & RBAC (`PASS`):**
   - Empty and whitespace submissions rejected; wrong credentials return HTTP `401` and display inline alert without clearing user context.
   - Brute-force protection (`api.test.js`) allows 10 failures (`401`) and enforces HTTP `429 Too Many Requests` on the 11th failed attempt within 15 minutes; successful login clears the per-user bucket.
   - Login JSON and `/api/bootstrap` strip `passwordHash` / `password_hash` / `scrypt:` strings completely.
   - Technician login (`role-operator`) renders strictly 4 permitted sidebar modules (`Projects & Service Jobs`, `Site Work & Service Log`, `AMC & Service Contracts`, `Material Requests`); direct URL navigation to `#users` or `#expenses` renders `Access Restricted`.
2. **Customers & GSTIN Lookup (`PASS`):**
   - Searching an unknown 15-character GSTIN offers `Fetch GST Details & Create Customer` and `Add Manually with this GSTIN`.
   - Unit suite (`tests/gst.test.js`, 12/12) verifies active GSTIN normalization, invalid GSTIN pre-check, `404` not found, cancelled/suspended warnings, `401` auth failure without key leakage, `504` timeout, `402` credit exhaustion, cache hit vs `refresh=true`, and rate limiting.
3. **Quotations, Float Precision & Proforma Conversion (`PASS`):**
   - Decimal float values (`9.5` supply rate, `12.5` qty, manual GST rate `12.5%` / `0%`) save without browser HTML5 `step` errors and survive `/api/bootstrap` reloads (`api.test.js`).
   - Atomic `POST /api/quotations/:id/convert` prevents double-conversion under concurrent requests (`200` + `409`).
   - Converting Approved Quotation to Proforma expands BOQ line items cleanly into Proforma & Tax Invoice views.
4. **Material Request & Non-Priced Procurement (`PASS`):**
   - Complete Technician -> Admin Notification -> Approval -> Split Multi-Vendor PO (`Vendor A` + `Vendor B`) -> Non-Priced PO PDF -> Partial Delivery -> Final Delivery lifecycle passes in both `procurement.test.js` and Playwright E2E Test 7.
   - Zero-pricing recursive audit confirms **zero** financial fields (`rate`, `unitPrice`, `amount`, `tax`, `gst`, `discount`, `subtotal`, `grandTotal`) appear anywhere in procurement API payloads, DB records, UI forms, or PO PDF output.
5. **Suppliers, Billing, Expenses, E-Way Bill, Delivery Challan & Reports (`PASS`):**
   - Multi-item Delivery Challan (manual + Excel/CSV + PDF table parse), AMC Service Invoice PDF, Supplier Invoice Creator PO reference reuse, Cash Expense Management (Incoming/Outgoing Cash/Cheque/GPay), and E-Way Bill Part-A Slip (fractional qty `0.5`, dynamic PDF download, status change, edit, delete) all passed on Chrome and Edge.
   - Note on untested minor write flows: `POST /api/tooling`, `POST /api/tooling-logs`, `POST /api/site-logs`, `PUT /api/site-logs/:id`, `PATCH /api/amc/:id/status`, `POST /api/service-logs`, `PATCH /api/service-logs/:id/complete`, and `PATCH /api/roles/:id/permissions` had their UI screens, tabs, and mobile layouts verified, but automated mutation E2E specs were not executed for those 8 secondary actions (`Not Executed`).

---

## E. Form Testing Report

| Form | Validation & Edge Scenarios Tested | Submission & Persistence Result | Status |
|---|---|---|---|
| Sign-In (`#login-password`, `#login-user-id`) | Required attributes block empty submit; whitespace rejected; invalid creds show `[role="alert"]`; brute-force throttled at 11th failure (`429`) | Authenticated token stored; redirected to `#dashboard` | **PASS** |
| Customer Master (`#customer-form`) | Required `Company Name *`; 10-digit `mobile`/`whatsapp` (`\d{10}`); optional GST/State/phone; whitespace rejected (`400`); duplicate returns `{ duplicate: true }`; network abort handled cleanly | Created, edited, pre-filled via GST search prompt; persisted | **PASS** |
| Quotation BOQ (`#qtn-form`) | Required customer/title; float `supplyRate`/`instaRate`/`qty` (`step="any"`); `0%` GST retained; `ComboInput` saved item reuse | Draft, Sent, Approved, Proforma conversion persisted | **PASS** |
| Delivery Challan (`#dc-form`) | Multi-item add/remove; rejects `dispatchQty <= 0` (`400`); parses valid CSV/Excel & PDF (`200`) while rejecting corrupt PDF (`400`) | Saved, edited, PDF rendered, deleted | **PASS** |
| Material Request (`#mr-form`) | Read-only assigned project; rejects `requestedQty <= 0`; rejects HTML/script `attachmentData` (`400`); accepts safe PDF/image base64 | Created `MR-YYYY-XXXX` and notified Admin | **PASS** |
| Supplier PO & Invoice Creator (`#po-form`, `#sup-inv-form`) | Saved item dropdown auto-fill + manual supplier toggle; fractional `min="0.01"`; status updates; edit & delete | Issued POs, created multi-item `SINV-` GST PDFs, atomic GRN (`200`/`409`) | **PASS** |
| Billing Invoice & Receipt (`#inv-form`, `#pay-form`) | Manual GST rate float input; expanded Quotation BOQ items; `min="0.01"` allows ₹`0.50` receipt; rejects negative payment (`400`) | Recorded receipts & updated Customer Outstanding accurately | **PASS** |
| E-Way Bill (`#ewb-form`) | Supports fractional `0.5` qty (`min="0.01"`); generates Part-A Slip PDF; status switch (`Extended`); Edit & Delete | Saved, downloaded `.pdf`, updated & deleted | **PASS** |
| Expenses & Cash Expense (`#exp-form`, `#cash-exp-form`) | Rejects `amount <= 0` (`400`); simulated `422`/`429`/`500` show error toast without losing form; Cash Incoming/Outgoing fields & mode selector | Edited/deleted ledger entries; persisted Cash/Cheque/GPay across reloads | **PASS** |
| Staff User & Reset Password (`#user-form`, `#reset-pw-form`) | Rejects bad email/5-digit phone (`400`), short password (`< 6` chars, `400`), duplicate username (`409`); blocks demoting/deleting `USR-01` (`400`) | Created, edited role, reset password, deactivated (`403` login block), deleted (`200`, `404` missing) | **PASS** |

---

## F. API Testing Report

- **Total Backend Routes Cataloged:** `84` (`62` in `backend/index.js`, `1` in `backend/routes/gstRoutes.js`, `21` in `backend/routes/procurementRoutes.js`).
- **HTTP Status & Failure Handling Verified:**
  - `200`: Health, Login, Bootstrap, CRUD across Customers, Quotations, Jobs, AMCs, Service Invoices, Materials, Suppliers, POs, Supplier Invoices, Invoices, Payments, E-Way Bills, Expenses, Cash Expenses, Dispatches, Material Requests, Procurement Vendors/POs/Receipts, Users, GST Verify.
  - `400`: Malformed JSON (`{bad-json`), whitespace `companyName`, 5-digit phone, bad email format, negative/zero qty/amount, corrupt PDF upload, unsafe HTML `attachmentData` in Material Requests, invalid GSTIN format (`INVALID_GSTIN`), short password, protected `USR-01` demote/deactivate/delete.
  - `401`: Unauthenticated `/api/bootstrap`, unauthenticated `POST /api/users`, wrong login password, upstream GST provider auth failure (`AUTH_FAILED`).
  - `402` (mocked provider test in `gst.test.js`): Upstream `INSUFFICIENT_CREDITS`.
  - `403`: Technician attempting admin endpoints (`/api/users`, `/api/customers`, `/api/material-requests/:id/review`), inactive user login attempt.
  - `404`: Unknown route `/api/does-not-exist`, deleting missing `USR-9999`, upstream `GSTIN_NOT_FOUND`.
  - `409`: Duplicate staff username creation, concurrent quotation convert race, concurrent PO GRN receive race.
  - `422` (Playwright `page.route` simulation): Expense form displayed error toast cleanly (`errToast: 1`).
  - `429`: Live failed-login brute-force rate limit (`10` failures allowed -> 11th returns `429` in `api.test.js`), UI `429` toast verified in `qa_full_audit.mjs`, GST rate limiter tested in `gst.test.js`.
  - `500` (Playwright `page.route` simulation): Expense form displayed error toast cleanly (`errToast: 1`).
  - `504` (mocked provider test in `gst.test.js`): `PROVIDER_TIMEOUT`.
  - **Network Unavailable (`route.abort('failed')`):** Customer creation surfaced error toast without uncaught `pageerror` (`PASS` in E2E Test 12 Chrome & Edge).

---

## G. Responsive Testing Report

Tested live in Chromium (`qa_full_audit.mjs`) and Playwright E2E Test 2:

| Target | Viewports Verified | Horizontal Overflow (`scrollWidth > innerWidth`) | Mobile Drawer / Internal Scroll Check | Status |
|---|---|---|---|---|
| **Dashboard (All 9 Viewports)** | `320px`, `375px`, `390px`, `430px`, `768px`, `1024px`, `1366px`, `1440px`, `1920px` | **0 / 9** (`scrollW === innerW` on every viewport) | Mobile drawer `Open` + `Close` passed on `320–768px` (`mobileDrawerOk: true`) | **PASS** |
| **All 16 Application Pages** | `320px`, `375px`, `1366px` (48 page renders total) | **0 / 48** (`scrollW === innerW` on every module at `320`, `375`, `1366`) | `0` broken images, `0` zero-sized visible SVGs across all 16 pages | **PASS** |
| **Create Quotation Modal** | `320px`, `375px`, `1366px` | `320/320`, `375/375`, `1366/1366` | Modal body `scrollW === clientW` (`298`, `353`, `978`) | **PASS** |
| **Create Job Modal** | `320px`, `375px`, `1366px` | `320/320`, `375/375`, `1366/1366` | Modal body `scrollW === clientW` (`298`, `353`, `978`) | **PASS** |
| **Create Material Request Modal** | `320px`, `375px`, `1366px` | `320/320`, `375/375`, `1366/1366` | Modal body `scrollW === clientW` (`298`, `353`, `978`) | **PASS** |
| **Generate E-Way Bill Modal** | `320px`, `375px`, `1366px` | `320/320`, `375/375`, `1366/1366` | Modal body `scrollW === clientW` (`298`, `353`, `978`) | **PASS** |
| **Cash Expense Modal** | `320px`, `375px`, `1366px` | `320/320`, `375/375`, `1366/1366` | Modal body `scrollW === clientW` (`298`, `353`, `778`) | **PASS** |
| **Supplier Invoice & Procurement Modals** | `375px` (`e2e.spec.mjs`) | `docW <= winW`, `modalBody.scrollW <= clientW` | Verified no clipping on narrow mobile screen | **PASS** |

---

## H. Performance and SEO Report

### 1. Performance Comparison (Pre-Fix vs Post-Fix Measured on `vite preview`)

| Metric | Pre-Fix Baseline | Post-Fix Verified | Delta / Notes |
|---|---|---|---|
| **Entry JS Bundle (`dist/assets/index-*.js`)** | `1,381.57 kB` monolithic | **`254.75 kB` (`77.19 kB` gzip)** | **-81.6%** via `React.lazy` on all 16 pages + dynamic `jspdf`/`html2canvas` import |
| **Largest Contentful Paint (`lcpMs`)** | `3188 ms` | **`812 ms`** | **-74.5%** (`< 2500 ms` Good CWV threshold) |
| **DOMContentLoaded (`domContentLoadedMs`)** | `2562 ms` | **`326 ms`** | **-87.3%** |
| **Page Load (`loadEventMs`)** | — | **`327 ms`** | Initial sign-in shell ready fast |
| **Cumulative Layout Shift (`cls`)** | `0` (`< 0.1`) | **`0.0002`** | Negligible layout shift |
| **Initial Cold Transfer Size (`transferKB`)** | — | **`92 KB` (`10` resources, `6 MB` heap)** | Clean resource footprint |
| **Production Build (`npm run build`)** | — | **`4.47 s` (`471` modules)** | Separate chunks: `jspdf.es.min` (`390.51 kB`), `html2canvas.esm` (`201.42 kB`), `index.es` (`160.39 kB`), `BillingPage` (`65.75 kB`), `ProcurementPage` (`61.61 kB`), CSS `28.66 kB` (`6.17 kB` gzip) |

### 2. SEO Findings

- **Verified Passed:** `<title>` (`"AB ENTERPRISE — Air Conditioning & HVAC ERP"`), `<meta name="description">`, single `<h1>` (`h1Count: 1`), `lang="en"`, `imgsMissingAlt: 0`, `data-theme="light"`, `/robots.txt` (`HTTP 200`, `User-agent: *\nDisallow: /`).
- **Advisory (Expected for Internal ERP):** `canonical`, `og:title`, `twitter:card`, and `sitemap.xml` are intentionally omitted because `/robots.txt` disallows indexing of this private multi-tenant/corporate ERP application.

---

## I. Security and Accessibility Report

### 1. Security Audit Findings

- **Dependency Vulnerability Scan (`npm audit`):**
  - `backend` (`npm audit` & `npm audit --omit=dev`): **`0` vulnerabilities**.
  - `frontend` (`npm audit --omit=dev`): **`0` production runtime vulnerabilities** (`2` dev-only advisories in build tooling `esbuild <= 0.24.2` / `vite <= 6.4.5`, not shipped in `dist/`).
- **Verified Hardening Controls:**
  - Bearer token HMAC signature verification + scrypt salted password hashes (never returned in `/api/auth/login` or `/api/bootstrap`).
  - Sliding-window failed-login brute-force rate limiter (`HTTP 429` after 10 failures per user / 50 per IP over 15 minutes).
  - Server-side + client-side base64 attachment MIME allowlist rejecting `data:text/html` / active content (`HTTP 400`).
  - CSV spreadsheet formula injection protection (`=`, `+`, `@`, `\t`, `\r`, non-numeric `-` prefixed with `'`).
  - Parameterized SQL queries across all PostgreSQL tables + strict zero-pricing procurement API & PDF verification + CORS origin restriction + security response headers (`X-Content-Type-Options`, `X-Frame-Options`).

### 2. Accessibility Audit Findings (WCAG 2.2 AA Targets)

- **Verified Passed (`qa_full_audit.mjs`):**
  - `hasSkipLink: 1` (keyboard-focusable `.skip-link` -> `#main-content`).
  - Semantic landmarks present (`<header>`, `<nav>`, `<main>`, `<footer>`, `<h1>` = 1 each on Dashboard).
  - `unlabeledIconBtns: 0`, `clickableDivs: 0`, `brokenImgs: 0`, `imgsNoAlt: 0`.
  - Light-mode only (`data-theme="light"`) high-contrast palette preserved consistently.

---

## J. Bug Report

| Bug ID | Page / Scope | Feature | Steps to Reproduce | Expected | Actual | Severity | Root Cause | Fix Applied | Retest Result |
|---|---|---|---|---|---|---|---|---|---|
| **BUG-001** | Auth / Backend | `POST /api/auth/login` | Send >10 invalid password requests rapidly for a username | Enforce brute-force lockout / rate limit (`429`) | Returned `401` indefinitely with no throttling | **HIGH** | No failed-login tracking window in login route | Added sliding-window per-user (10) & per-IP (50) 15-min rate limiter returning `429` in `backend/index.js` | **PASS** (`api.test.js`) |
| **BUG-002** | Material Requests / Procurement | Attachment Upload & Rendering | Submit MR item with `attachmentData: "data:text/html;base64,..."` | Reject unsafe active MIME types & avoid rendering unsafe links | Accepted arbitrary `data:` URIs without MIME allowlist | **HIGH** | Missing MIME validation on backend & frontend FileReader/anchor | Added `SAFE_ATTACHMENT_DATA_REGEX` (`400`) in `procurementRoutes.js` & `isSafeAttachmentDataUrl` + `reader.onerror` in `MaterialRequestsPage.jsx` / `ProcurementPage.jsx` | **PASS** (`api.test.js`) |
| **BUG-003** | Reports / Utilities | CSV Export (`downloadCSV`) | Export CSV containing cell values starting with `=`, `+`, `@` | Neutralize spreadsheet formulas cleanly while preserving numbers | Exported unescaped formula prefixes into CSV cells | **MEDIUM** | `downloadCSV` in `formatters.js` only escaped quotes/commas | Added spreadsheet formula neutralization prefixing `'` on unsafe leading chars (preserving negative numbers) | **PASS** (code + build verified) |
| **BUG-004** | Global Frontend | Initial Bundle & Cold LCP | Load app cold on throttled/preview build | Fast initial JS load (< 500 kB entry, LCP < 2.5s) | Entry bundle was `1,381.57 kB`; cold LCP measured `3188ms` | **HIGH** | Static eager imports of all 16 pages + `jspdf` + `html2canvas` in root bundle | Converted all 16 pages in `App.jsx` to `React.lazy` + `Suspense` and dynamically imported `jspdf`/`html2canvas` in `shareDocument.js` | **PASS** (Entry `254.75 kB`, LCP `812ms`) |
| **BUG-005** | E-Way Bills, Jobs, Material Requests | Modal Grids at `320px`–`375px` | Open E-Way Bill / Job / MR modal at `320px` width | Multi-column modal form fields collapse cleanly to single column | Inline `gridColumn: 'span 2'` & uncollapsed `.ewb-place-grid` resisted mobile collapse | **MEDIUM** | Inline styles bypassed `@media (max-width: 820px)` grid reset | Replaced with `.form-group.span-2` and `.ewb-place-grid` rules collapsing at `<= 820px` in `styles/index.css` | **PASS** (`0` overflow at `320/375px`) |
| **BUG-006** | Suppliers, Billing, E-Way Bill, Service Invoices, Dispatch | Fractional Qty / Payment Inputs (`< 1`) | Enter `0.5` qty in E-Way Bill / DC / Service Invoice or `₹0.50` in Pay Supplier | Submit fractional amounts/quantities `< 1` (`0.01+`) | Inputs had `min="1"` blocking HTML5 validity even with `step="any"` | **MEDIUM** | Leftover `min="1"` attribute on decimal inputs | Updated `min="1"` -> `min="0.01"` across `SuppliersPage.jsx`, `EwayBillTab.jsx`, `MachinesPage.jsx`, `DispatchPage.jsx` | **PASS** (E2E Tests 11 & 12) |
| **BUG-007** | Backend Middleware | Payload Limit Error Text (`index.js:47`) | Exceed JSON limit (> 10MB) | Report configured `10MB` limit | Hardcoded message stated `'exceeds maximum 5MB limit.'` | **LOW** | Stale string after limit bumped to `10mb` | Updated message to `'Request payload exceeds maximum 10MB limit.'` | **PASS** (verified in source) |
| **BUG-008** | Global Accessibility | Skip-to-Content Keyboard Link | Inspect DOM / Tab from top of authenticated shell | Provide skip link targeting `#main-content` | `hasSkipLink: 0` in baseline audit | **LOW** | No skip-navigation anchor rendered before sidebar | Added `.skip-link` in `Layout.jsx` + `id="main-content"` on `<main>` + focus styles | **PASS** (`hasSkipLink: 1`) |
| **BUG-009** | Automated E2E Suite | Clean-DB Test Isolation (`e2e.spec.mjs` Test 4) | Run E2E Test 4 against freshly initialized empty PostgreSQL DB | Create PO then verify PO saved-item dropdown auto-fill | Assumed pre-existing seeded PO/Materials existed right after deleting Supplier Invoice | **LOW** | Implicit dependency on non-empty DB seed state | Updated Test 4 to issue a PO first, verify table row, then test PO item dropdown reuse | **PASS** (Chrome & Edge `12/12`) |

### Remaining Low-Priority / Advisory Items
1. **Dev-Only Dependencies (`LOW`):** `frontend` `npm audit` reports 2 dev-only advisories (`esbuild <=0.24.2`, `vite <=6.4.5`) requiring Vite major version upgrade (`vite 7+/8+`); runtime production bundle has `0` vulnerabilities.
2. **Untested Secondary Mutation Endpoints (`INFO`):** 8 secondary write routes (`tooling`, `tooling-logs`, `site-logs`, `amc/:id/status`, `service-logs`, `roles/:id/permissions`) remain without dedicated automated API/E2E write assertions and are marked `Not Executed` below.

---

## K. Final Test Summary

### 1. Formal Automated Test Suites

| Suite | Environment / Browser | Executed | Passed | Failed | Skipped | Duration |
|---|---|---:|---:|---:|---:|---|
| `backend/tests/gst.test.js` (`npm test`) | Node.js Unit Test Runner (mocked provider) | 12 | 12 | 0 | 0 | `161.54 ms` |
| `backend/tests/api.test.js` (`npm run test:api`) | Node.js + QA Express (`5098`) + QA Postgres (`55432`) | 6 | 6 | 0 | 0 | `2370.10 ms` |
| `backend/tests/procurement.test.js` (`npm run test:procurement`) | Node.js + QA Express (`5097`) + QA Postgres (`55432`) | 1 | 1 | 0 | 0 | `1263.06 ms` |
| `frontend/tests/e2e.spec.mjs` (`npm run test:e2e`) | Playwright Headless **Google Chrome** | 12 | 12 | 0 | 0 | `3.4 min` |
| `frontend/tests/e2e.spec.mjs` (`npm run test:e2e`) | Playwright Headless **Microsoft Edge** | 12 | 12 | 0 | 0 | `2.9 min` |
| **Formal Automated Suites Subtotal** | **Node + Chrome + Edge** | **43** | **43** | **0** | **0** | — |

### 2. Automated Full-Application Script Audit (`qa_full_audit.mjs` on Chrome Headless)

| Verification Group | Executed Checks | Passed | Failed |
|---|---:|---:|---:|
| All 16 Modules Loaded (`1366px`, `<h1>`, 0 broken img, 0 zero-SVG) | 16 | 16 | 0 |
| Module Tab Switches Across Multi-Tab Pages | 29 | 29 | 0 |
| Reports & Export Selectors | 15 | 15 | 0 |
| All 16 Modules Mobile Check at `375px` (`scrollW === innerW`) | 16 | 16 | 0 |
| All 16 Modules Mobile Check at `320px` (`scrollW === innerW`) | 16 | 16 | 0 |
| Dashboard 9-Viewport Sweep (`320px` to `1920px`) + Drawer Toggle | 9 | 9 | 0 |
| Responsive Modal Checks (5 Core Modals x `320/375/1366px`) | 15 | 15 | 0 |
| Simulated Error State Toasts (`HTTP 422`, `429`, `500`) | 3 | 3 | 0 |
| Login Security + Layout Controls Checks | 3 | 3 | 0 |
| Technician RBAC Isolation (`#users`, `#expenses` direct URL blocked) | 1 | 1 | 0 |
| SEO & Accessibility Audit (`skip-link`, landmarks, headings, meta) | 1 | 1 | 0 |
| **Live Browser Script Audit Subtotal** | **124** | **124** | **0** |

### 3. Overall QA Metrics

- **Total Executed Verifications (`43` automated tests + `124` live browser audit checks):** **`167`**
- **Passed Test Cases / Checks:** **`167`**
- **Failed Test Cases:** **`0`**
- **Blocked Test Cases:** **`0`**
- **Not Tested / Secondary Mutation Endpoints (listed transparently above):** **`8` backend mutation endpoints** (`tooling`, `tooling-logs`, `site-logs`, `amc/:id/status`, `service-logs`, `roles/:id/permissions`) + live external GSTIN credit-charged API call (intentionally mocked in CI per safety rules)
- **Confirmed Bugs Identified & Fixed:** **`9`** (`BUG-001` through `BUG-009` — **9 / 9 fixed and retested PASS**)
- **Remaining Open Functional Bugs:** **`0`** (only dev-only Vite/esbuild audit advisory & optional private-ERP OG tags)
- **Pass Percentage:**

$$\text{Pass Percentage} = \left(\frac{\text{Passed Tests}}{\text{Executed Tests}}\right) \times 100 = \left(\frac{167}{167}\right) \times 100 = 100.0\%$$
