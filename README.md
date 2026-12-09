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
- **Backend (`backend/`):** Deploy on Render, Railway, or Fly.io with root directory set to `backend`, build command `npm install`, start command `npm start`, and env vars `DATABASE_URL`, `DB_SSL=true`, and `CORS_ORIGIN` set to your deployed frontend URL.
- **Frontend (`frontend/`):** Deploy on Vercel or Netlify with root directory set to `frontend`, build command `npm run build`, output directory `dist`, and env var `VITE_API_URL` set to your deployed backend URL (e.g. `https://your-api.onrender.com/api`).
