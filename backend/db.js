const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
const useSsl =
  process.env.DB_SSL === 'true' ||
  (connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

const pool = new Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

async function checkDatabase() {
  try {
    await pool.query('SELECT 1');
    console.log('Database is active');
    return true;
  } catch (error) {
    console.error('Database check failed:', error);
    return false;
  }
}

const DEFAULT_ROLES = [
  {
    id: 'role-owner',
    name: 'Owner / Admin',
    description: 'Full visibility over HVAC projects, AMC, GST billing, P&L & access control',
    permissions: [
      'dashboard', 'customers', 'quotations', 'jobs', 'production', 'machines',
      'quality', 'dispatch', 'materials', 'tooling', 'suppliers', 'billing',
      'expenses', 'reports', 'users'
    ]
  },
  {
    id: 'role-supervisor',
    name: 'Project & Site Engineer',
    description: 'Project planning, technician site logs, AMC schedules, commissioning & dispatch',
    permissions: ['dashboard', 'customers', 'quotations', 'jobs', 'production', 'machines', 'quality', 'dispatch', 'materials', 'tooling', 'reports']
  },
  {
    id: 'role-store',
    name: 'Store Manager',
    description: 'HVAC unit & pipe inventory, refrigerant/tools issue, suppliers & GRN',
    permissions: ['dashboard', 'jobs', 'materials', 'tooling', 'suppliers', 'dispatch', 'reports']
  },
  {
    id: 'role-accounts',
    name: 'Accounts User',
    description: 'BOQ quotations, Proforma & Tax GST invoices, receipts, expenses & P&L',
    permissions: ['dashboard', 'customers', 'quotations', 'jobs', 'billing', 'expenses', 'suppliers', 'reports']
  },
  {
    id: 'role-operator',
    name: 'HVAC Technician',
    description: 'Daily site installation/service logs, AMC PM visits & commissioning readings',
    permissions: ['jobs', 'production', 'machines', 'quality']
  }
];

async function initDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM roles');
  if (rows[0].cnt === 0) {
    for (const r of DEFAULT_ROLES) {
      await pool.query(
        'INSERT INTO roles (id, name, description, permissions) VALUES ($1, $2, $3, $4)',
        [r.id, r.name, r.description, JSON.stringify(r.permissions)]
      );
    }
  }

  const userRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
  if (userRes.rows[0].cnt === 0) {
    await pool.query(
      `INSERT INTO users (id, name, email, role_id, phone, shift, status, password_hint)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      ['USR-01', 'Admin', 'abenterprise2605@gmail.com', 'role-owner', '7817878915', 'General', 'Active', 'admin123']
    );
  }
}

module.exports = { pool, initDatabase, checkDatabase, DEFAULT_ROLES };
