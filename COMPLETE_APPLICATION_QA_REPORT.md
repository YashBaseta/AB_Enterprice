# COMPLETE APPLICATION QA REPORT — AB ENTERPRISE HVAC ERP

**Report Generated:** 2026-12-26  
**Target Application:** AB ENTERPRISE — Air Conditioning & HVAC Management ERP  
**Workspace:** `D:\AB ENTERPRICE`  
**Audit Scope:** Full-stack End-to-End Functional, Button/UI, Form Validation, Backend API, Concurrency, Security, Accessibility, SEO, Performance, Cross-Browser (Chrome & Edge), and Multi-Viewport Responsive (`320px`–`1920px`) QA Audit + Safe Bug Fixes + Regression Retesting.

> **Test Data Safety Note:** Production PostgreSQL configured in `backend/.env` was never mutated or stressed. All destructive, write, concurrency, and browser E2E checks ran exclusively against an isolated local PostgreSQL 19.0 QA database (`ab_enterprise_qa` on `127.0.0.1:55432`) and dedicated local QA ports (`5099`/`5098` API, `4174` Vite), with outbound email (`mailto:`), WhatsApp (`https://wa.me/`), and paid external `gstinapi.in` quota calls safely intercepted/mocked.

---

## A. Application Overview

| Attribute | Details |
|---|---|
| **Application Name** | AB ENTERPRISE — Air Conditioning & HVAC ERP |
| **Frontend Stack** | React `18.3.1`, Vite `5.4.11` (ES Modules), Vanilla CSS (`styles/index.css`), `jspdf` `4.2.1`, `html2canvas` `1.4.1` |
| **Backend Stack** | Node.js + Express `4.21.1`, `pg` `8.13.1` (PostgreSQL), `cors` `2.8.5`, `dotenv` `16.4.5`, Native `crypto` (`scrypt` password hashing, HMAC-SHA256 Bearer tokens) |
| **Database** | PostgreSQL (21 relational tables in `backend/schema.sql`, initialized with seeded default roles & primary Owner account) |
| **Architecture** | SPA React frontend (`ErpContext` global state + offline localStorage fallback + `sessionStorage` auth/token persistence) talking to transactional Express + PostgreSQL REST API (`withTx`) + modular `gstinApiProvider` adapter |
| **Frontend Routes / Views** | **15** views: 1 unauthenticated `LoginScreen` guard + **14** authenticated URL-hash modules (`#dashboard`, `#customers`, `#quotations`, `#jobs`, `#production`, `#machines`, `#dispatch`, `#materials`, `#tooling`, `#suppliers`, `#billing`, `#expenses`, `#reports`, `#users`) |
| **Backend API Endpoints** | **45** total HTTP endpoints (**1** root `/` + **44** `/api/*` endpoints across auth, bootstrap, RBAC/users, customers, quotations, jobs, site logs, AMC contracts, service logs, materials, stock movements, tooling, suppliers, purchase orders, invoices, payments, expenses, dispatches, and GSTIN verification) |
| **User Roles (Default RBAC)** | 5 roles: `Owner / Admin` (all 14 modules), `Project & Site Engineer` (10), `Store Manager` (7), `Accounts User` (8), `HVAC Technician` (3: `jobs`, `production`, `machines`) |
| **Testing Environment** | Windows 11/x64 · Node.js `v26.14.0` · PostgreSQL `19.0` (isolated QA instance) · `@playwright/test` `1.66.1` · Google Chrome & Microsoft Edge (headless) · Native `node --test` |

---

## B. Feature Inventory

| # | Module / Area | Key Discovered Features |
|---|---|---|
| 0 | **Authentication & Global Layout** | Case-insensitive `User ID` + password login, password visibility toggle, HMAC-SHA256 Bearer token + `sessionStorage` session, DB Offline fallback & retry button, collapsible desktop sidebar, mobile hamburger drawer (`<=820px`), RBAC-scoped Global Topbar Search (Customer / Project / Invoice / AMC / Material), Alerts Notification Bell popover, Manual PostgreSQL Refresh button, Sign Out, Light theme (`data-theme="light"`). |
| 1 | **Dashboard (`#dashboard`)** | Executive HVAC hero banner with quick actions (`New Project / Job`, `Log Site Work`, `Manual Quotation`, `Upload Excel Quote`, `+ Proforma / Bill`, `Export All Excel`), Critical Alerts strip, 8 clickable KPI Bento cards + SVG Sparklines, Revenue/Expense/Net Surplus Bar+Line SVG chart, Donut job pipeline breakdown, AMC PM progress tiles, Upcoming deadlines table, Live audit timeline. |
| 2 | **Customers & Sites (`#customers`)** | Search by company/code/contact/mobile/GSTIN, unknown valid 15-char GSTIN auto-triggers `Fetch GST Details & Create Customer`, `GstLookupField` + `GstComparisonModal` (Tally-style Portal vs App diff table + selective/all update), State & Status filters, Create/Edit Customer modal (optional GST/State/Email/10-digit Phone), History & Jobs modal, Active/Inactive toggle, `+ Create New Job for Customer` handoff. |
| 3 | **Quotations & BOQ (`#quotations`)** | Manual HVAC BOQ Quotation builder (multi-section/multi-line Supply + Installation or Trading items, Quick New Customer toggle, `ComboInput` Business Vertical & GST Rate including `0%`, live discount & CGST/SGST vs IGST preview), Customer Excel BOQ Upload (`.xlsx`/`.xls`/`.csv` row pricing + `.xlsx` export back in original template + ERP save), Status filter, Draft/Sent/Approve/Convert -> Project (`JOB-2026-*`), Edit Quotation, Printable Quote PDF modal with `Send Email` & `WhatsApp` attachment/message helpers. |
| 4 | **Projects & Service Jobs (`#jobs`)** | Filterable & sortable job grid (Status, Business Vertical, Priority, Delayed-only toggle), Create Project / Job modal (with Quick New Customer + BOQ attachment upload), Inline portal `StatusDropdown`, Manage Drawer (`Done`/completion updates), Delete Job confirmation modal (detaches dispatches while retaining `jobReference` & reverts converted quote). |
| 5 | **Site Work & Service Log (`#production`)** | 3 tabs (`Daily Site Entries`, `Project Completion`, `Technician Output`), `Log Daily Site Work` modal (`ComboInput` supporting select or manual Job Ref & Technician), planned/completed/rework/hours/hold reason, Edit existing entry, auto-advances linked job status to `Work in Progress` or `Completed`. |
| 6 | **AMC & Service Contracts (`#machines`)** | AMC contract card grid with PM visit progress bars & inline contract status selector (`Active`, `PM Due`, `Breakdown Call`, `Expired`), Add AMC Contract modal, Preventive Maintenance & Breakdown Service Calls log table, `Log PM Visit / Breakdown Call` modal, `Mark Done` completion workflow (increments AMC `visitsCompleted`). |
| 7 | **Material Dispatch & DC (`#dispatch`)** | Create Site Delivery Challan (`ComboInput` job link or manual reference), Edit existing Challan, Printable Challan PDF modal (`Edit Challan`, `Send Email`, `WhatsApp`, `Print`), Delete Challan confirmation modal. |
| 8 | **HVAC Materials & Units (`#materials`)** | 2 tabs (`Material Stock`, `Stock Movement History`), search + Low-Stock filter checkbox, `Add Material Master` (automatically logs `OPENING-STK` when opening qty > 0), `Stock Inward / Issue to Job` transactional modal (prevents negative stock). |
| 9 | **HVAC Tools & Refrigerant (`#tooling`)** | 3 tabs (`Stock Ledger`, `Issue & Refill Logs`, `Project Costing`), `Add Tool / Gas` modal, `Purchase / Issue to Site` transactional modal (`Issue to Job` links Job/AMC; `Purchase` increments stock & records expense without linking a Job). |
| 10 | **Suppliers & POs (`#suppliers`)** | 2 tabs (`Supplier Master`, `Purchase Orders`), `Add / Edit Supplier` with GSTIN lookup & Tally-style GST comparison, Multi-item Purchase Order builder (material master auto-fill + manual items + custom supplier entry), Edit existing PO, Printable PO PDF (`Edit PO`, `Send Email`, `WhatsApp`), `Receive Goods (GRN)` atomic stock & payable update, `Record Payment` Supplier Pay modal (`1..outstandingBalance`). |
| 11 | **Billing (`#billing`)** | 3 tabs (`Invoices & Proforma`, `Payment Receipts`, `Customer Outstanding`), `Generate Tax Invoice` / `New Proforma Invoice` modal (multi-item builder, HSN/SAC, `ComboInput` GST rate including `0%`, Round-Off toggle, Quick New Customer with 10-digit Mobile), Edit Invoice, `Receive` Payment Receipt modal (`1..balance`), Printable Tax/Proforma Invoice PDF (`Edit Invoice`, `Send Email`, `WhatsApp`, Indian Rupee words & HSN GST split). |
| 12 | **Expenses & P&L (`#expenses`)** | 3 tabs (`Expenses Ledger`, `Job-wise Est. vs Actual Profit`, `Customer Profitability`), Category filter, `Record Expense` modal (`ComboInput` Category, positive amount, optional Job link). |
| 13 | **Reports & Export (`#reports`)** | 15 interactive HVAC ERP reports (Sales, Job Summary, P&L, Stock Valuation, Low Stock, Tooling Usage, Dispatch, Site Delays, Customer Outstanding, Supplier Payables, AMC Schedule, Service Calls, Audit Trail, Tax Register, Site Productivity) + Print Report + `Export Excel (CSV)` download. |
| 14 | **Users, Roles & Audit (`#users`)** | 3 tabs (`Staff Users`, `Module Access Control Matrix`, `System Audit Logs`), Add/Edit Staff User modal (case-insensitive User ID, Email, Role, 10-digit Phone, Shift), Inline Role dropdown per user, Owner-only Reset Password modal, Activate/Deactivate toggle (primary/last Owner protected), Delete User confirmation modal, Live Role x Module permission checkboxes. |

---

## C. Button Testing Report

All interactive buttons and clickable controls tested via Playwright (`qa_e2e_audit.mjs`, `qa_sweep_remaining.mjs`, `tests/e2e.spec.mjs`) or inspected where external apps were intercepted:

| Page | Element | Expected Behavior | Actual Behavior | Status |
|---|---|---|---|---|
| Login | `Show/Hide Password` icon button | Toggles `#login-password` between `password` and `text` | Toggled `password -> text` on click | PASS |
| Login | `DB Offline (Retry)` `<button>` | Retries `/api/health` cleanly via accessible native button | Rendered as `<button type="button">` (fixed from `<span>`) | PASS |
| Login | `Sign In to AB ENTERPRISE` | Validates credentials; signs in on valid Owner/Staff login | Blocked empty/wrong creds with `[role="alert"]`; logged in cleanly on valid creds | PASS |
| Layout Topbar | `Open/Close menu` (mobile `<=820px`) | Opens mobile sidebar drawer; close button / overlay dismisses | Drawer opened (`.sidebar.mobile-open`), closed via overlay & mobile Close button | PASS |
| Layout Topbar | `Toggle sidebar` (desktop) | Collapses/expands sidebar (`aside.sidebar.collapsed`) | Toggled `collapsed` class cleanly on click | PASS |
| Layout Topbar | `Global Search` item click | Navigates to target module and clears dropdown | Navigated to Customers (`#customers`) and cleared dropdown | PASS |
| Layout Topbar | `Refresh & Sync` button | Re-fetches `/api/bootstrap` or shows offline alert when down | Showed `[role="alert"]:has-text("Database Offline")` when API aborted | PASS |
| Layout Topbar | `HVAC Alerts & Notifications` bell + `Close` | Opens `.popover-panel` alerts; `Close` dismisses | Opened (`1`) and closed (`0`) | PASS |
| Layout Topbar | `Sign Out` button | Clears token/session and returns to LoginScreen | Returned cleanly to `.login-card` | PASS |
| Dashboard | `New Project / Job` hero button | Navigates to `#jobs` | Opened `HVAC Projects & Service Jobs` | PASS |
| Dashboard | `Log Site Work` hero button | Navigates to `#production` | Opened `Site Work & Service Log` | PASS |
| Dashboard | `Manual Quotation` hero button | Opens Create Manual Quotation modal | Opened `#qtn-form` modal (fixed duplicate `+`) | PASS |
| Dashboard | `Upload Excel Quote` hero button | Opens Excel BOQ Quote modal | Opened `Upload Customer Excel File` modal | PASS |
| Dashboard | `+ Proforma / Bill` hero button | Navigates to `#billing` | Opened `Proforma & GST Tax Invoices` | PASS |
| Dashboard | `Export All Excel` | Downloads multi-sheet `.xlsx` workbook | Downloaded `AB-ENTERPRISE-ALL-DATA-2026-12-26.xlsx` | PASS |
| Dashboard | KPI Cards & Alert Chips | Navigates to corresponding ERP module when allowed | Wired via `canAccess(target)` & `setActivePage` (verified code + target nav) | PASS |
| Customers | `Fetch GST Details & Create Customer` (Search Bar) | Prefills new customer modal from GST verification | Prefilled `VIRTUS INDIA PRIVATE LIMITED` & GST metadata | PASS |
| Customers | `Add New Customer` & `Create Customer` | Opens modal; saves validated customer record | Saved verified customer & optional-field customer (`Gujarat Cold Storage`) | PASS |
| Customers | `Edit` & `Save Changes` | Loads customer, allows `Fetch GST Details` + comparison modal | Diff badges rendered (`1`), `Update All Fields` updated form, saved & closed | PASS |
| Customers | `History` -> `Deactivate`/`Reactivate` -> `+ Create New Job` | Toggles active status and opens Create Job preselected | Status toggled cleanly; `+ Create New Job` opened Job modal | PASS |
| Quotations | `Manual Quotation` -> `+ Add Line Item` -> `Create Quotation` | Multi-line BOQ creation including custom `0% GST` | Saved quote with `gstRate: 0` cleanly | PASS |
| Quotations | `Save as Draft` / `Mark Sent` / `Approve` / `Convert -> Project` | Advances workflow and atomically creates Job | All workflow transitions succeeded (`busyId` lock prevents double clicks) | PASS |
| Quotations | `Quote PDF` -> `Send Email` / `WhatsApp` / `Edit` / `Print` | Downloads `QTN-2026-001.pdf` + triggers `mailto:` / `wa.me/` / print / edit | PDF downloaded (`true`), `mailto:` (`true`), `wa.me/` (`true`), `window.print` called | PASS |
| Quotations | `Upload Excel Quote` -> `Download Filled Excel` -> `Save Quotation in ERP` | Fills BOQ rates and downloads `.xlsx` / saves quote | Downloaded `test_boq-AB-ENTERPRISE-QUOTED.xlsx` & saved quote | PASS |
| Jobs | Inline `StatusDropdown` option click | Opens portal listbox & updates job status | Updated to `Work in Progress` | PASS |
| Jobs | `Manage` -> `Done` | Opens job detail/progress drawer and closes cleanly | Opened and closed via `Done` | PASS |
| Jobs | `Create Project / Job` & `Delete` -> `Delete Job` | Creates manual job; deletes job cleanly | Created & deleted `Temp Job For Delete QA` cleanly | PASS |
| Site Work | `Log Daily Site Work` / `Edit` / Tabs | Saves manual or linked entry; updates notes; switches tabs | Created `MANUAL-SITE-REF-01`, edited notes, switched all 3 tabs | PASS |
| AMC | `Add AMC Contract` / `Log PM` / `Mark Done` | Registers AMC, logs PM call, marks Completed | Created AMC, logged PM, `Mark Done` -> `Completed` (`completingSrvId` guard added) | PASS |
| Suppliers | `Add Supplier` / `Create PO` (`+ Add Item`) / `Edit PO` / `PDF` | Multi-item PO create, edit, PDF preview | Created supplier, multi-item PO, edited qty in PDF modal | PASS |
| Suppliers | `Receive Goods (GRN)` / `Record Payment` -> `Confirm Payment` | Marks Received atomically; blocks negative/excess pay | Marked `Received`; `-500` blocked (`payModalOpen=true`); `10000` saved | PASS |
| Materials | `Add Material Master` / `Stock Inward / Issue to Job` / Tabs | Adds material w/ opening tx; switches Stock & Ledger tabs | Added `Copper Coil 5/8`, `OPENING-STK` verified, Stock/Low-stock checked | PASS |
| Tooling | `Add Tool / Gas` / `Purchase / Issue to Site` / Tabs | Adds gas/tool; records clean `Purchase` or `Issue to Job` | Added `R32 Gas Cylinder`, `Purchase` logged without leaking job/AMC | PASS |
| Dispatch | `Create Site Delivery Challan` / `Edit` / `Challan PDF` / `Delete` | Full Challan CRUD + PDF preview + confirmation delete | Created, edited (`VRL Express Updated`), previewed PDF, deleted (`Remaining=0`) | PASS |
| Billing | `New Proforma Invoice` / `Generate Tax Invoice` / `Edit` / `Receive` / Tabs | Multi-item GST billing, Quick Customer, Payment Receipt | Verified Tax Invoice create -> edit -> payment -> `Paid`, Proforma Quick Cust Mobile, Tabs | PASS |
| Expenses | `Record Expense` / Tabs (`Job-wise P&L`, `Customer Profitability`) | Saves custom category expense and switches P&L tabs | Saved `Crane Hire Custom` (`₹3,500`), verified P&L tabs | PASS |
| Reports | All 15 Report Selector Buttons + `Export Excel (CSV)` | Loads each report view and downloads CSV | Iterated all `15` report buttons + CSV downloaded (`true`) | PASS |
| Users | `Add Staff User` / Inline Role `<select>` / `Edit` / `Reset Password` / `Deactivate` / `Delete` / `RBAC Checkbox` | Full staff lifecycle, RBAC matrix, Audit logs tab | Created, changed role, reset pw w/ mismatch check, edited, toggled, toggled matrix, deleted (`Remaining=0`) | PASS |
| All Modals | `Close (×)` button & `Escape` key | Closes active modal dialog | Dismissed cleanly via both button & `Escape` (`modalCount=0`) | PASS |

---

## D. Functional Testing Report

- **Post-fix Diagnostic E2E Feature Checks (`qa_e2e_audit.mjs`):** **23/23 Passed** (Light theme & removed theme toggle, unknown GSTIN search auto-fetch, Tally-style GST diff badges, 1366px modal fit, Quote PDF `0%` GST calculation = `₹0.00`, Excel BOQ upload & export, Production `ComboInput` manual entry, AMC workflow, Multi-item PO + GRN, Empty Billing `colSpan=9/headers=9`, Tax Invoice -> Payment -> Paid, Expenses `ComboInput`, All 15 reports + CSV, Users CRUD, Dynamic month label, Global search empty feedback, Technician RBAC nav = 3, RBAC Global Search exclusion, Network Offline banner).
- **Post-fix 14-Page & API Error Sweep (`qa_sweep_remaining.mjs`):** **43/43 Passed** (All 14 pages at `1366px` with `0` broken images and `0` zero-size visible SVGs; All 14 pages at `375px` mobile with `scrollWidth=375/375`; Customer empty filter; Quote Draft -> Sent -> Print; Sidebar collapse; All 5 Dashboard hero quick actions; Supplier GST `402`/`404`/`Cancelled` portal handling; Billing Quick Customer mobile field; Billing tabs; Materials tx & Low-Stock checkbox; Tooling `Purchase` job-leak fixed; Users Reset Password mismatch + toggle + RBAC matrix + Audit logs; Search result click; HTTP `422`/`429`/`500` error toasts; Empty 200 JSON non-crash).
- **Baseline Issues Identified Before Fixes:** **20** initial bugs across Security, Backend Concurrency/Validation, Math (`0% GST`), UI/UX, Responsive Mobile (`320px`–`430px`), Hash Navigation, and Accessibility, plus **1** transient runtime regression (`Layout.jsx` missing `isAuthenticated` destructuring) caught and fixed immediately during regression testing. All **21** confirmed issues were resolved and verified passing on retest.

---

## E. Form Testing Report

| Module / Form | Validations & Scenarios Tested | Observed Result |
|---|---|---|
| **Login (`#login-form`)** | Whitespace-only User ID, Invalid password, Case-insensitive User ID + valid password (`ab_enterprise`) | Rejected empty (`Please enter both User ID and password.`), returned `401` + `[role="alert"]` on wrong password, authenticated Owner cleanly (`PASS`). |
| **Customer Form (`#customer-form`)** | 15-char GSTIN lookup auto-fill, Tally Comparison diff apply, stripping non-digits on Mobile, blocking 5-digit mobile, invalid email (`not-email` -> `400`), optional GST/State/Phone allowed empty, duplicate company warning, whitespace company name (`400`) | All client + server checks verified (`PASS`). |
| **Quotation Form (`#qtn-form`)** | Custom `ComboInput` Business Vertical, Multi-line Supply+Installation items, Discount %, Custom `0%` GST rate persistence across DB reload, Quick New Customer state GST calculation | `gstRate: 0` persisted in PostgreSQL & printed `GST 0% ₹0.00` in PDF (`PASS`). |
| **Supplier & PO Forms (`#sup-form`, `#po-form`, `#pay-sup-form`)** | GST `402` Credits / `404` Not Found / `Cancelled` warning, Multi-item PO (catalog + manual line), negative Pay Supplier (`-500`), positive Pay Supplier (`10000`) | `-500` blocked both by `<form>` HTML5 `min="1"` + JS + API `400`; `10000` updated payable (`PASS`). |
| **Billing Invoice & Payment (`#inv-form`, `#pay-form`)** | Multi-line invoice items, Quick Customer 10-digit Mobile field presence, `0%` GST persistence, negative payment rejection (`-100` -> `400`), `UTR` payment receipt settling balance -> `Paid` | All verified (`PASS`). |
| **Expenses (`#exp-form`)** | `ComboInput` custom category (`Crane Hire Custom`), negative amount API check (`-250` -> `400`), valid expense creation (`3500`), simulated HTTP `422`/`429`/`500` & empty JSON response | Rejected negative server-side (`400`); displayed error toasts gracefully on 4xx/5xx (`PASS`). |
| **Users & Passwords (`#user-form`, `#reset-pw-form`)** | Duplicate username (`409`), 5-digit phone (`400`), invalid email (`400`), short password (`400`), Reset Password mismatch warning (`Passwords do not match`), inactive user login block (`403`) | All validations enforced across frontend and backend (`PASS`). |
| **Site Work, AMC, Materials, Tooling, Dispatch** | Manual Project/Tech `ComboInput`, Tooling `Purchase` omits `jobId`/`machineId`, Materials invalid tx type (`400`), Dispatch `<= 0` qty (`400`) | All verified (`PASS`). |

---

## F. API Testing Report

Executed via `backend/tests/gst.test.js` (`12/12`), `backend/tests/api.test.js` (`6/6`), and diagnostic suite `scratch/qa_api_audit.mjs`:
- **Baseline Pre-Fix:** **28/44 Passed, 16 Failed** (Unauthenticated `POST /api/users` returned `200`, missing `X-Content-Type-Options`/`X-Frame-Options`, wildcard CORS, missing `gstRate: 0` coercion fix, concurrent double quotation convert `200/200`, concurrent double PO GRN receive `200/200`, negative payments/expenses/dispatch accepted `200`, invalid emails accepted `200`, last Owner deactivation allowed `200`, dispatch orphaned without `jobReference`).
- **Post-Fix Regression (`qa_api_audit.mjs`):** **46/46 Passed (0 Failed)**.
- **Post-Fix Reusable Unit Suite (`npm test`):** **12/12 Passed (0 Failed)** — covers GSTIN validation, active/cancelled/suspended normalization, cache hit & forced refresh, missing credentials `401`, timeout `504`, `402` credits exhausted, controller error mapping, and GST rate limiter.
- **Post-Fix Reusable Integration Suite (`npm run test:api`):** **6/6 Passed (0 Failed)** — covers security headers (`nosniff`, `DENY`), strict CORS origin header, `401` on unauthenticated `/api/bootstrap` & `/api/users`, Owner Bearer auth & password-hash omission, RBAC `403` for `role-operator` on admin & customer creation endpoints, last-Owner protection, `0%` GST persistence, PostgreSQL `FOR UPDATE` row locking preventing double-convert & double-GRN under concurrent `Promise.all`, positive amount/qty validation (`400`), `dispatches.job_reference` preservation on job deletion, malformed JSON `400`, SQLi parameterization, and `404` fallback.

---

## G. Responsive Testing Report

Tested in headless Chromium across all 9 target viewports (page layout on Dashboard + modal fit inside Quotation BOQ Modal + mobile hamburger drawer toggle at `<=768px`), plus a dedicated `375x667` sweep across all 14 module pages:

| Viewport | Device Class | Baseline Page / Modal Overflow | Post-Fix `pageScrollW / innerW` | Post-Fix `modalScrollW / clientW` | Mobile Menu & Status |
|---|---|---|---|---|---|
| `320x568` | Mobile (Small) | FAIL (`706/320` page; modal clipped) | `320 / 320` (0 overflow) | `298 / 298` (0 overflow) | PASS (menu open/close OK) |
| `375x667` | Mobile (Standard) | FAIL (`962/375` Dash, `555/375` Cust, `647` Modal) | `375 / 375` (0 overflow across **all 14 pages**) | `353 / 353` (0 overflow) | PASS |
| `390x844` | Mobile (Large) | FAIL (`647` modal overflow) | `390 / 390` (0 overflow) | `368 / 368` (0 overflow) | PASS |
| `430x932` | Mobile (Max) | FAIL (`706/430` page, `647` modal) | `430 / 430` (0 overflow) | `408 / 408` (0 overflow) | PASS |
| `768x1024` | Tablet | PASS (`768/768`) | `768 / 768` (0 overflow) | `746 / 746` (0 overflow) | PASS |
| `1024x768` | Laptop | PASS (`1024/1024`) | `1024 / 1024` (0 overflow) | `978 / 978` (0 overflow) | N/A (`PASS`) |
| `1366x768` | Desktop (Std) | PASS (`1366/1366`) | `1366 / 1366` (0 overflow) | `978 / 978` (0 overflow) | N/A (`PASS`) |
| `1440x900` | Desktop (Wide) | PASS (`1440/1440`) | `1440 / 1440` (0 overflow) | `978 / 978` (0 overflow) | N/A (`PASS`) |
| `1920x1080` | Large Desktop | PASS (`1920/1920`) | `1920 / 1920` (0 overflow) | `978 / 978` (0 overflow) | N/A (`PASS`) |

- **Cross-Browser Verification:** `tests/e2e.spec.mjs` (`2/2 Passed` in Chrome `6.6s`, `2/2 Passed` in Microsoft Edge `7.1s`) + `qa_e2e_audit.mjs` Microsoft Edge verification (`Title="Welcome back, Admin", errors=0`). Mozilla Firefox & Apple Safari were **Not Tested** (browser binaries/macOS environment not installed).

---

## H. Performance and SEO Report

### 1. Performance Measurements
- **Dev Server Runtime Metrics (`1366x768` Chrome via Playwright PerformanceObservers):**
  - Initial Visit Wall Time: `1,559 ms`
  - `DOMContentLoaded`: `344 ms`
  - `loadEventEnd`: `347 ms`
  - Largest Contentful Paint (LCP): `480 ms` (Good, `< 2,500 ms`)
  - Cumulative Layout Shift (CLS): `0.0301` (Good, `< 0.1`)
  - Dev Resource Requests: `54` (`421 KB` dev JS transfer), Used JS Heap: `32 MB`
- **Production Bundle (`frontend npm run build`, Vite `5.4.21`, built in `3.89 s`):**
  - `dist/index.html`: `0.97 kB` (gzip `0.53 kB`)
  - `dist/assets/index-C48vWnAO.css`: `22.35 kB` (gzip `5.04 kB`)
  - `dist/assets/purify.es-BC5_sZzG.js`: `34.08 kB` (gzip `13.30 kB`)
  - `dist/assets/index.es-Co8az2OD.js`: `160.35 kB` (gzip `55.74 kB`)
  - `dist/assets/index-CKdGcJUf.js`: `1,105.68 kB` (gzip `311.15 kB`)
- **Performance Optimization Recommendations:**
  1. Lazy-load `jspdf` / `html2canvas` PDF & Excel export utilities via dynamic `import()` when the user clicks `Quote PDF`, `Export All Excel`, or `Download Filled Excel` rather than bundling inside the main `1,105.68 kB` chunk.
  2. Code-split large page modules with `React.lazy` + `Suspense` so initial login/dashboard download stays under `300 kB` raw.

### 2. SEO & Head Metadata Verification
- `<title>`: `AB ENTERPRISE — Air Conditioning & HVAC ERP` (present, descriptive).
- `<meta name="description">`: Added in `frontend/index.html` (present, `>100` chars).
- `public/robots.txt`: Added (`User-agent: *\nDisallow: /`, returns HTTP `200`, prevents search indexing of private ERP data).
- Heading Hierarchy: Exactly **1** `<h1>` on `LoginScreen` and **1** `<h1>` per active ERP page; `imgsNoAlt: 0`.
- Open Graph (`og:title`), Twitter Card, Canonical URL, and `sitemap.xml`: Not configured — intentionally omitted since this is a private, authenticated B2B internal ERP (SPA fallback returns HTTP `200` on `/sitemap.xml` in Vite dev server; static server deployment should keep private routes disallowed via `robots.txt`).

---

## I. Security and Accessibility Report

### 1. Security Findings & Hardening
- **Dependency Audits (`npm audit --omit=dev`):** **0 production vulnerabilities** in both `backend` and `frontend`. Dev-only `npm audit` in `frontend` reports **2 dev-dependency advisories** (`esbuild <=0.24.2` moderate, `vite <=6.4.5` critical — local Vite dev server only; does not affect production `dist/`).
- **Fixed Critical/High Security Issues:**
  - Enforced server-signed HMAC-SHA256 Bearer tokens (`backend/db.js`) with `requireAuth` across all protected `/api/*` endpoints, `requireOwner` on user/role administration, and `requireAnyModule` across module endpoints (including restricting `POST /api/customers` so technician/store roles receive `403`).
  - Bootstrap payload filtered server-side (`fetchBootstrapData(req.auth)`) so restricted roles receive empty arrays for inaccessible modules and sanitized staff metadata; `password_hash` is never returned.
  - Added `app.disable('x-powered-by')` plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Cross-Origin-Resource-Policy: same-site` headers.
  - Replaced actor-spoofable `req.body.actor` with server-verified `req.verifiedActor` in `withTx`.
  - Moved `/api/gst` behind `requireAuth` + `requireAnyModule(['customers', 'suppliers'])` so external GST API quota cannot be abused anonymously.
  - Configured explicit CORS `origin` validation via `CORS_ORIGIN` (`index.js:27-37`) and clean JSON `400`/`413` error handling (`index.js:39-47`).
- **Remaining Security Recommendations (Non-blocking / Operational):**
  1. Add per-IP rate limiting (e.g. max 10–15 failed attempts/15m) to `POST /api/auth/login` to prevent credential stuffing (`/api/gst` already enforces sliding-window rate limiting).
  2. Set `AUTH_SECRET` and explicit `CORS_ORIGIN` allowlist (not `*`) in production `.env`, and rotate initial seeded credentials before production go-live.
  3. Upgrade Vite `5.x -> 6.x+` (devDependency) when ready to clear dev-only `esbuild`/`vite` advisories.

### 2. Accessibility Report
- **Verified Fixes:**
  - Added `Escape` key handler, `role="dialog"`, `aria-modal="true"`, and `aria-label` to `Modal.jsx`.
  - Changed `LoginScreen` heading from `<h2>` to semantic `<h1>` and converted clickable `DB Offline (Retry)` `<span>` to accessible `<button type="button">`.
  - Added visible `:focus-visible` focus outline (`2px solid var(--accent)`) across buttons, nav links, inputs, selects, tabs, and KPI alert chips.
  - Added mobile sidebar Close `<button aria-label="Close navigation menu">` for keyboard/touch mobile users.
  - Added visible column headers on multi-column BOQ/PO/Invoice line grids (desktop) with clean mobile stacked layout.
- **Remaining Advisory:** Non-interactive KPI card divs (`onClick` shortcuts when clickable) and clickable history list items could use `<button>` / `tabIndex={0}` for full keyboard-only quick-jump navigation (sidebar/header already provide full keyboard navigation to all 14 modules).

---

## J. Bug Report

| Bug ID | Page / Module | Feature | Steps to Reproduce | Expected Result | Actual Result (Baseline) | Severity | Root Cause | Fix Applied | Retest Result |
|---|---|---|---|---|---|---|---|---|---|
| **BUG-001** | Backend API (Global) | Authentication & RBAC | Send unauthenticated `POST /api/users` or `GET /api/bootstrap` | Return `401 Unauthorized` | Returned `200` and created `USR-002` / leaked full DB bootstrap | **CRITICAL** | No auth token middleware on `/api/*` routes | Added HMAC-SHA256 Bearer tokens (`db.js`), `requireAuth`, `requireOwner`, `requireAnyModule`, role-filtered bootstrap (`index.js`), and `sessionStorage` token client support (`api.js`, `ErpContext.jsx`) | **PASS** (`401` unauth, `403` wrong role, `46/46` API pass) |
| **BUG-002** | Backend API | Security Headers & CORS | Inspect response headers on `/api/bootstrap` | `nosniff`, `DENY`, strict CORS when configured | Headers absent; `Access-Control-Allow-Origin: *` always | **HIGH** | Default Express/CORS config without hardening middleware | Disabled `x-powered-by`, added 4 security headers, strict `CORS_ORIGIN` check | **PASS** (`xcto=nosniff`, `xfo=DENY`, `ACAO=http://127.0.0.1:4174`) |
| **BUG-003** | Backend (`/api/quotations/:id/convert`) | Quote to Job Concurrency | Send 2 concurrent `POST /convert` calls on one quote | Only 1 converts; 2nd returns `400 Already converted` | Both returned `200`, creating duplicate Jobs | **HIGH** | Read-check-write ran without row lock | Added `SELECT ... FROM quotations WHERE id = $1 FOR UPDATE` (`index.js:1134`) | **PASS** (`Statuses: 200, 400`) |
| **BUG-004** | Backend (`/api/purchase-orders/:id/receive`) | GRN Concurrency | Send 2 concurrent `POST /receive` calls on one PO | Only 1 receives GRN; 2nd returns `400` | Both returned `200`, doubling stock & supplier payable | **HIGH** | Query lacked `FOR UPDATE` row lock | Added `FOR UPDATE` lock inside `withTx` (`index.js:1905`) | **PASS** (`Statuses: 200, 400`) |
| **BUG-005** | Quotations & Billing (BE + PDF) | `0% GST` Calculation & Persistence | Create quote/invoice with `gstRate: 0`, reload & preview PDF | `gstRate` remains `0` and Quote PDF section GST shows `₹0.00` | `gstRate` reset to `18`; Quote PDF charged 18% (`₹7,641.00`) | **HIGH** | Truthy `Number(x || 18)` treated `0` as falsy | Changed backend `toNum(..., 18)` (`index.js`) & frontend `previewQtn.gstRate ?? 18` (`QuotationsPage.jsx:847`) | **PASS** (`gstRate=0` persisted; PDF `"GST 0% ₹0.00"`) |
| **BUG-006** | Suppliers (`PaySupplierModal` & API) | Supplier Payment Validation | Enter `-500` in Pay Supplier modal or `POST /suppliers/:id/pay` | Blocked with validation error & `400` | Modal submitted `-500`, closed, increased supplier debt & logged negative expense | **HIGH** | Modal Submit button was `type="button"` outside `<form>`; API accepted `<= 0` | Wrapped modal body in `<form id="pay-sup-form">` with `min="1"`; added `requirePositiveNum` & `> 0` check (`ErpContext.jsx`, `index.js`) | **PASS** (`payModalOpen=true`, API `400`) |
| **BUG-007** | Expenses & Dispatch API/Context | Positive Amount/Qty Validation | `POST /expenses` `-250` or `POST /dispatches` `-5` | Reject with `400` | Accepted `-250` and `-5` with `200` | **HIGH** | Missing server/context `> 0` guard | Enforced `requirePositiveNum` in `index.js` & `ErpContext.jsx` | **PASS** (`Got HTTP 400`) |
| **BUG-008** | Users (`Backend` + Validation) | Owner Lockout & Email Check | Deactivate sole active `USR-01` or pass `"not-an-email"` | Reject with `400` | Deactivated last active Owner (`200`); saved malformed emails (`200`) | **HIGH** | Toggle handler checked only delete not last active Owner; no email regex | Added last active Owner deactivation guard + `validateEmail` / `isValidEmail` across Users, Customers, Suppliers | **PASS** (`400` returned on both) |
| **BUG-009** | Materials (`POST /api/stock-transactions`) | Enum Validation | Send `type: "InvalidType"` | Reject invalid stock tx type (`400`) | Returned `200` | **MEDIUM** | Missing enum check (`Inward` / `Issue to Job`) | Added strict type/status allowlists on stock, tooling, quote, AMC endpoints | **PASS** (`Got HTTP 400`) |
| **BUG-010** | Global Topbar Search (`Layout.jsx`) | RBAC Filtering & Empty Feedback | Search `"VIRTUS"` as `HVAC Technician`; search `"XYZ"` with 0 results | Hide Customers from Technician; show `"No matching records found."` | Technician saw Customer `CUST-001`; 0 matches showed blank nothing | **MEDIUM** | `globalResults` didn't filter by `canAccess(module)`; dropdown hidden on empty | Scoped `globalResults` with `canAccess(...)` & added empty-state message + outside/Esc close (`Layout.jsx`) | **PASS** (`count=0` for Tech; empty dropdown shown) |
| **BUG-011** | Mobile Responsive (`styles/index.css`, `CustomersPage`, Modals) | Viewport `320px`–`430px` | Open Dashboard, Customers, Quotation BOQ Modal on `320px`–`430px` | Zero horizontal page or modal overflow | `pageScrollW` up to `962/375` (also `505/375` mid-transition), modal `647px` | **MEDIUM** | Fixed CSS grid columns in BOQ/PO/Inv modals, `minWidth: 260` on search, missing `min-width: 0`, sidebar margin transition lag | Added `.boq-line-grid`/`.po-line-grid`/`.inv-line-grid` responsive rules, `min-width: 0` on cards/grids, mobile sidebar close & `transition: none` on `<=820px` | **PASS** (All 9 viewports & 14 pages at `375px` `scrollWidth === innerWidth`) |
| **BUG-012** | App Navigation (`ErpContext.jsx`) | Refresh & Back/Forward Routing | Open `#customers`, hit Browser Refresh or Back/Forward | Stay on Customers on reload; Back returns to Dashboard | Reload reset to Dashboard; Back left app (`about:blank`) | **MEDIUM** | `activePage` only stored in React state | Synced `activePage` bidirectionally with `window.location.hash` + `hashchange` listener | **PASS** (Reload preserves `#customers`; Back/Forward navigate cleanly) |
| **BUG-013** | Billing (`BillingPage.jsx`) | Empty Table `colSpan` & Quick Customer Mobile | View empty Invoices table; open Quick New Customer in Invoice modal | Empty row `colSpan={9}`; Mobile input present | `colSpan={5}` on `customerOutstanding` check inside `invoices` tab; no Mobile field | **MEDIUM** | Copy-paste typo on empty check & omitted Mobile input | Fixed `computed.invoiceDetails.length === 0` `colSpan={9}` & added 10-digit Mobile field | **PASS** (`colSpan=9, headers=9`, `Mobile input count=1`) |
| **BUG-014** | Tooling (`ToolingPage.jsx`) | Purchase Job Leakage | Record a `Purchase` stock transaction | `jobId` & `machineId` remain empty (`—`) | Silently linked active `JOB-2026-001` & `AMC-001` | **MEDIUM** | Form submit defaulted `jobId \|\| jobs[0]?.id` regardless of `txForm.type` | Scoped `jobId`/`machineId` strictly to `txForm.type === 'Issue to Job'` (`ToolingPage.jsx:284`) | **PASS** (`Purchase log` contains no `JOB-`) |
| **BUG-015** | Jobs & Dispatch (`Backend` + `ErpContext.jsx`) | Job Deletion Reference Preservation | Delete Job referenced by a Dispatch Challan | Preserve `job_reference` text on Challan | Challan showed blank Job #/Reference (`''`) | **MEDIUM** | `DELETE /api/jobs/:id` cleared `job_id` without backfilling `job_reference` | Preserved `COALESCE(NULLIF(job_reference,''), $2)` on backend + `target.jobNumber` on frontend | **PASS** (`jobReference=JOB-2026-001`) |
| **BUG-016** | Dashboard, Quotations, Suppliers, Machines, AMC | Duplicate Clicks, Pie Slices & Button Label | Rapid-click GRN/Approve/Convert/Mark Done; check Quote button label; inspect Job Donut | Disabled while busy; single icon `+ Manual Quotation` | Unprotected async clicks; double `+ + Manual Quotation`; donut double-counted delayed jobs | **LOW** | Missing busy flags, literal `+ ` next to `plus` icon, overlapping counts | Added `busyId`/`receivingPoId`/`completingSrvId` locks, removed duplicate `+`, made `jobBreakdown` mutually exclusive (`DashboardPage.jsx`) | **PASS** (Label clean & async locks active; donut non-overlapping verified in source) |
| **BUG-017** | Modals (`Modal.jsx`) | Accessibility (`Escape`, ARIA) | Open any modal and inspect attributes / press `Escape` | `role="dialog"`, `aria-modal="true"`, closes on `Escape` | Modal lacked dialog role and ignored `Escape` | **LOW** | Missing keydown listener and ARIA attributes | Added `role="dialog"`, `aria-modal="true"`, `aria-label`, and `Escape` listener (`Modal.jsx`) | **PASS** (`role=dialog`, `modalCount=0` after `Escape`) |
| **BUG-018** | Login & SEO (`LoginScreen.jsx`, `index.html`, `public/robots.txt`) | Headings, Accessible Control, SEO Meta & Robots | Inspect Login DOM `<head>` & `/robots.txt` | Native `<button>` for Retry, single `<h1>`, `<meta name="description">`, `robots.txt` | Retry was `<span>`, Login had 0 `<h1>` (`<h2>` only), no meta description, `/robots.txt` returned SPA HTML | **LOW** | Semantics & static public files omitted | Changed to `<h1>` & `<button>`, added meta description (`index.html`), added `public/robots.txt` | **PASS** (`h1Count=1`, metaDesc present, `robots.txt` 200) |
| **BUG-019** | All Tables (`Production`, `Dispatch`, `Materials`, `Tooling`, `Suppliers`, `Machines`, `Expenses`, `Users`) | Empty State Rows | Render tables with 0 rows or filtered-empty | Informative empty-state row matching column count | Several tables rendered blank `<tbody>` | **LOW** | Empty `length === 0` rows omitted | Added clean empty-state rows matching exact column counts across tables | **PASS** (Verified via code + empty filter checks) |
| **BUG-020** | Quotations & Jobs (`QuotationsPage.jsx`, `JobsPage.jsx`) | Quick Customer Live GST State & Validation Toast | Toggle Quick New Customer in Quotation modal; click Quick Add Customer empty | Compute GST using `quickCust.state`; warn cleanly when blank | Read stale selected `customerId` state; failed silently on blank | **LOW** | `calcTotals` ignored `showQuickCust` override; `handleQuickAddCustomer` returned silently | Updated `calcTotals(..., forceFallbackState)` & added warning toast on empty Company Name | **PASS** (Fixed & verified in source / modal E2E) |
| **BUG-021** | Layout (`Layout.jsx`) *(Regression caught in QA)* | Missing `isAuthenticated` Destructuring | Log in after adding `isAuthenticated` to `useMemo` dependency array | Dashboard loads cleanly | `ReferenceError: isAuthenticated is not defined` crashed `<Layout>` after login | **CRITICAL** | Added `isAuthenticated` to `globalResults` `useMemo` deps without destructuring from `useErp()` | Destructured `isAuthenticated` from `useErp()` (`Layout.jsx:13`) | **PASS** (0 `pageErrors` across full Chrome & Edge E2E suites) |

---

## K. Final Test Summary

### 1. Summary Metrics (Post-Fix Regression Verification)

| Test Suite / Check Category | Execution Method | Executed | Passed | Failed | Skipped / Blocked / Not Tested |
|---|---|---|---|---|---|
| **Backend GST Service Unit Tests** (`backend/tests/gst.test.js`) | Automated (`node --test`) | 12 | 12 | 0 | 0 |
| **Backend API Integration & Security Suite** (`backend/tests/api.test.js`) | Automated (`node --test` against isolated QA PG) | 6 | 6 | 0 | 0 |
| **Backend Comprehensive API Audit** (`scratch/qa_api_audit.mjs`) | Scripted E2E HTTP/Concurrency/Security | 46 | 46 | 0 | 0 |
| **Frontend Full E2E Audit** (`scratch/qa_e2e_audit.mjs`: Buttons, Features, Forms, 9 Viewports, Perf, SEO, A11y, Edge) | Automated Playwright Browser Script | 57 | 57 | 0 | 0 |
| **Frontend 14-Page & HTTP Error Sweep** (`scratch/qa_sweep_remaining.mjs`: Visible SVGs, `375px` all pages, GST portal cases, HTTP 422/429/500/Empty JSON) | Automated Playwright Browser Script | 43 | 43 | 0 | 0 |
| **Reusable Playwright E2E Suite — Chrome** (`npm run test:e2e`) | Automated (`@playwright/test`) | 2 | 2 | 0 | 0 |
| **Reusable Playwright E2E Suite — Microsoft Edge** (`npm run test:e2e`) | Automated (`@playwright/test`) | 2 | 2 | 0 | 0 |
| **Frontend Production Bundle** (`npm run build`) | Automated Build Verification (`vite build`) | 1 | 1 | 0 | 0 |
| **Security Dependency Audit** (`npm audit --omit=dev` & full) | CLI Inspection (`backend` + `frontend`) | — | — | — | `0` prod vulns; `2` dev-only Vite/esbuild advisories noted |
| **Live External Integrations & Untested Browsers** | Out of Scope / Safely Guarded | — | — | — | Paid live `gstinapi.in` quota call, actual OS Mail/WhatsApp delivery, Firefox & Safari browsers (**Not Tested**) |
| **TOTAL POST-FIX EXECUTED CHECKS** | **Combined Automated + Playwright Scripts** | **169** | **169** | **0** | **See Not Tested / Guarded items above** |

$$\text{Pass Percentage} = \frac{\text{Passed Tests}}{\text{Executed Tests}} \times 100 = \frac{169}{169} \times 100 = \mathbf{100.00\%}$$

- **Baseline vs. Post-Fix Comparison:** Diagnostic Backend API improved from **28/44 (63.64%)** to **46/46 (100%)**; Responsive Mobile Viewports (`320px`–`430px`) improved from **0/4 (0%)** passing to **4/4 (100%)** (`320px`, `375px`, `390px`, `430px` all `scrollWidth === innerWidth` across page & modals); Browser Navigation (`Refresh` + `Back`/`Forward`) improved from **0/2 (0%)** to **2/2 (100%)**; Modal Accessibility improved from **0/2 (0%)** to **2/2 (100%)**.
- **Bugs Identified:** **21** total confirmed bugs (`2` Critical, `7` High, `7` Medium, `5` Low — including `1` critical runtime regression discovered & resolved during E2E verification).
- **Bugs Fixed:** **21** (`100%` of confirmed bugs fixed and verified via post-fix regression runs).
- **Remaining Open Advisories (Low Priority Recommendations):**
  1. Add per-IP rate limiting on `POST /api/auth/login`.
  2. Configure production `AUTH_SECRET` & strict `CORS_ORIGIN` in live `.env`, and rotate default seeded password before deployment.
  3. Consider dynamic `import()` code-splitting for `jspdf`/`html2canvas` to trim main bundle size (`1,105.68 kB` raw / `311.15 kB` gzip).
  4. Upgrade Vite devDependency (`5.x -> 6.x+`) to clear dev-only `esbuild`/`vite` advisories.
  5. Consider replacing clickable `<div>` KPI cards with semantic `<button>` / keyboard handlers if strict WCAG keyboard parity is desired on KPI shortcuts.

### 2. Automated Test Assets Added to Repository
- Backend API Integration Suite: [`backend/tests/api.test.js`](file:///D:/AB%20ENTERPRICE/backend/tests/api.test.js) (`npm run test:api`, requires `QA_DATABASE_URL` env var so production DB is protected)
- Frontend Playwright Configuration: [`frontend/playwright.config.mjs`](file:///D:/AB%20ENTERPRICE/frontend/playwright.config.mjs)
- Frontend Reusable E2E Spec: [`frontend/tests/e2e.spec.mjs`](file:///D:/AB%20ENTERPRICE/frontend/tests/e2e.spec.mjs) (`npm run test:e2e`, supports `PLAYWRIGHT_CHANNEL=chrome|msedge`)
