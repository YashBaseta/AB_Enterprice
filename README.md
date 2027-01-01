# AB ENTERPRISE — Air Conditioning & HVAC Management ERP

A full-stack **React + Vite** frontend and **Node.js + Express + PostgreSQL** backend ERP tailored for **AB ENTERPRISE** (Nava Naroda, Ahmedabad, Gujarat — GSTIN: `24CBCPB8424N1ZN`), covering AC Sales & Installation, Commercial HVAC Projects (VRF/VRV, CHW, Ductable, AHU), and Repair, Maintenance & AMC.

## Project Structure
- `frontend/` — React 18 + Vite 5 client (15 HVAC modules, Customer Excel BOQ upload & price-fill exporter, Printable Quote & Proforma/Tax Invoice PDFs).
- `backend/` — Node.js + Express REST API + PostgreSQL schema (`schema.sql`), connection pool (`db.js`), and transactional endpoints (`index.js`).

## Local Setup

### 1. Backend (`backend/`)
1. Copy `backend/.env.example` to `backend/.env` and configure your PostgreSQL `DATABASE_URL` (set `DB_SSL=true` for cloud PostgreSQL such as Supabase or Neon):
   ```env
   DATABASE_URL=postgresql://user:password@host:5432/dbname
   DB_SSL=true
   PORT=5000
   CORS_ORIGIN=*
   ```
2. Install dependencies and start the API server (automatically creates tables from `schema.sql` on startup):
   ```bash
   cd backend
   npm install
   npm start
   ```

### 2. Frontend (`frontend/`)
1. Optionally copy `frontend/.env.example` to `frontend/.env` if your API runs on a remote host (defaults to `http://localhost:5000/api`):
   ```env
   VITE_API_URL=http://localhost:5000/api
   ```
2. Install dependencies, run locally, or build for production:
   ```bash
   cd frontend
   npm install
   npm run dev
   npm run build
   ```

## Deployment
- **Backend (`backend/`):** Deploy on Render, Railway, or Fly.io with root directory set to `backend`, build command `npm install`, start command `npm start`, and env vars `DATABASE_URL` (prefer Supabase's pooler URI on port `6543`), `DB_SSL=true`, and `CORS_ORIGIN` set to your deployed frontend URL.
- **Frontend (`frontend/`):** Deploy on Vercel or Netlify with root directory set to `frontend`, build command `npm run build`, output directory `dist`, and env var `VITE_API_URL` set to your deployed backend URL (e.g. `https://your-api.onrender.com/api`).

### Keeping Free Render + Free Supabase Active
- **Prevent Supabase 7-day pause:** Add GitHub Repository Secrets (`Settings → Secrets and variables → Actions`) for `API_HEALTH_URL` (e.g. `https://your-api.onrender.com/api/health`) and/or `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`. The included [keep-alive workflow](.github/workflows/keep-alive.yml) runs every 2 days and executes a lightweight table query (`roles`).
- **Prevent Render 15-minute sleep (optional):** Set up a free external monitor (such as UptimeRobot or cron-job.org) to hit `GET https://your-api.onrender.com/api/health` every 5–10 minutes. An in-process `setInterval` alone cannot wake a free container after Render suspends it.

## GSTIN Verification Integration (`gstinapi.in`)
- **Backend Environment (`backend/.env`):**
  ```env
  GST_API_BASE_URL=https://www.gstinapi.in
  GST_API_KEY=your_gstinapi_key
  GST_API_SECRET=
  GST_CACHE_TTL_HOURS=168
  ```
- **API Endpoint:** `GET /api/gst/verify/:gstin` (add `?refresh=true` to bypass PostgreSQL `gst_cache` and force a live re-verification).
- **Features:**
  - Customer search bar auto-detects valid 15-character GSTINs not yet in the database and offers **Fetch GST Details & Create Customer**.
  - Customer & Supplier Master forms include **Fetch GST Details**, **Re-verify**, status badges, and a Tally-style 2-column comparison modal (**Update Selected Fields** / **Update All Fields** / **Cancel**) so existing records are never overwritten without confirmation.
- **Automated Tests (mocked provider responses):**
  ```bash
  cd backend
  npm test
  ```
- **Live Sandbox Test GSTIN:** `00AAAAA0000A1ZT` (per `gstinapi.in` documentation).

## Meta WhatsApp Business Cloud API Integration (PO PDF Delivery)

Replaces browser `wa.me` redirects with direct server-side document sending and webhook delivery tracking using the official Meta Graph API.

### 1. Backend Environment Variables (`backend/.env` / Render)
```env
WHATSAPP_ACCESS_TOKEN=your_permanent_system_user_token
WHATSAPP_PHONE_NUMBER_ID=your_meta_phone_number_id
WHATSAPP_BUSINESS_ACCOUNT_ID=your_waba_id
WHATSAPP_VERIFY_TOKEN=your_chosen_webhook_verify_token
META_APP_SECRET=your_meta_app_secret
WHATSAPP_API_VERSION=v22.0
WHATSAPP_PO_TEMPLATE_NAME=purchase_order_dispatch
WHATSAPP_PO_TEMPLATE_LANGUAGE=en
WHATSAPP_DOC_TEMPLATE_NAME=
WHATSAPP_DEFAULT_COUNTRY_CODE=91
DEFAULT_WHATSAPP_TENANT_ID=tenant-ab-enterprise
WHATSAPP_TENANT_SECRET=optional_32byte_hex_for_multi_tenant_token_encryption
```
Never expose these variables in `frontend/` or React env files.

### 2. Meta Developer Dashboard & Webhook Setup
1. In **Meta Developers → Your App → WhatsApp → API Setup**, collect:
   - **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`
   - **WhatsApp Business Account ID** → `WHATSAPP_BUSINESS_ACCOUNT_ID`
2. In **App Settings → Basic**, copy **App Secret** → `META_APP_SECRET` (used for strict `X-Hub-Signature-256` webhook HMAC verification).
3. In **Business Settings → System Users**, create an Admin System User with `whatsapp_business_messaging` and `whatsapp_business_management` permissions and generate a never-expiring token → `WHATSAPP_ACCESS_TOKEN`.
4. Under **WhatsApp → Configuration → Webhook**:
   - **Callback URL:** `https://<your-render-service>.onrender.com/api/webhooks/whatsapp`
   - **Verify Token:** Exact value matching `WHATSAPP_VERIFY_TOKEN`
   - **Webhook Fields:** Subscribe to **`messages`**

### 3. Utility PO Template Submission (Meta Business Manager)
Business-initiated PO dispatches require an approved Utility template with a **PDF Document Header**:
- **Template Name:** `purchase_order_dispatch` (or match `WHATSAPP_PO_TEMPLATE_NAME`)
- **Category:** `UTILITY`
- **Language:** `en` (English)
- **Header:** `Media → Document` (sample PDF PO)
- **Body:**
  ```text
  Hello {{1}}, please find attached Purchase Order {{2}} from AB ENTERPRISE. Kindly review the material quantities and confirm expected delivery.
  ```
  *(Parameters mapped automatically: `{{1}}` = Vendor Name, `{{2}}` = PO Number)*

### 4. Local & Render Deployment Notes
- **Render Deployment:** Add all `WHATSAPP_*` and `META_APP_SECRET` keys in Render **Environment** tab and redeploy. `GET /api/webhooks/whatsapp` and `POST /api/webhooks/whatsapp` are publicly accessible and verified via `WHATSAPP_VERIFY_TOKEN` and `X-Hub-Signature-256`, while all `/api/whatsapp/*` routes require authenticated user JWT + PO permissions.
- **Automated Integration Tests (uses isolated PostgreSQL `QA_DATABASE_URL` and injected stub Meta HTTP transport — never sends live messages):**
  ```bash
  cd backend
  npm run test:whatsapp
  ```
