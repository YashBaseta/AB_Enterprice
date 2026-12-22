const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

const DEFAULT_ADMIN_USERNAME = process.env.ADMIN_USER_ID || 'AB_Enterprise';
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Ab@enterprise#123';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  if (!storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

const connectionString = process.env.DATABASE_URL;
const useSsl =
  process.env.DB_SSL === 'true' ||
  (connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'));

const pool = new Pool({
  connectionString,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
  max: Number(process.env.DB_POOL_MAX) || 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

async function checkDatabase() {
  try {
    await pool.query('SELECT id FROM roles LIMIT 1');
    return true;
  } catch (error) {
    if (error?.code === '42P01') {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch (innerErr) {
        console.error('Database check failed:', innerErr.message);
        return false;
      }
    }
    console.error('Database check failed:', error.message);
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
      `INSERT INTO users (id, username, name, email, role_id, phone, shift, status, password_hash, password_hint)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '')`,
      [
        'USR-01',
        DEFAULT_ADMIN_USERNAME,
        'Admin',
        'abenterprise2605@gmail.com',
        'role-owner',
        '7817878915',
        'General',
        'Active',
        hashPassword(DEFAULT_ADMIN_PASSWORD)
      ]
    );
  } else {
    const existingUsers = await pool.query(
      'SELECT id, username, email, password_hash, password_hint FROM users'
    );
    for (const u of existingUsers.rows) {
      if (u.id === 'USR-01') {
        const needsAdminUpgrade =
          !u.username ||
          !u.password_hash ||
          u.password_hint === 'admin123' ||
          u.password_hint === 'demo123';
        if (needsAdminUpgrade) {
          await pool.query(
            `UPDATE users
             SET username = $1, password_hash = $2, password_hint = ''
             WHERE id = 'USR-01'`,
            [DEFAULT_ADMIN_USERNAME, hashPassword(DEFAULT_ADMIN_PASSWORD)]
          );
        }
      } else if (!u.username || !u.password_hash) {
        const nextUsername = u.username || u.email || u.id;
        const nextHash = u.password_hash || hashPassword(u.password_hint || DEFAULT_ADMIN_PASSWORD);
        await pool.query(
          `UPDATE users
           SET username = $1, password_hash = $2, password_hint = ''
           WHERE id = $3`,
          [nextUsername, nextHash, u.id]
        );
      }
    }
  }
}

module.exports = { pool, initDatabase, checkDatabase, DEFAULT_ROLES, hashPassword, verifyPassword };
