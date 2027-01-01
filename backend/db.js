const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

const DEFAULT_ADMIN_USERNAME = process.env.ADMIN_USER_ID || 'AB_Enterprise';
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Ab@enterprise#123';
const DEFAULT_TENANT_ID = process.env.DEFAULT_WHATSAPP_TENANT_ID || 'tenant-ab-enterprise';
const TOKEN_TTL_MS = Number(process.env.AUTH_TOKEN_TTL_HOURS || 24) * 60 * 60 * 1000;

function getAuthSecret() {
  if (process.env.AUTH_SECRET && String(process.env.AUTH_SECRET).trim()) {
    return String(process.env.AUTH_SECRET).trim();
  }
  const seed = process.env.DATABASE_URL || `${DEFAULT_ADMIN_USERNAME}:${DEFAULT_ADMIN_PASSWORD}`;
  return crypto.createHash('sha256').update(`ab-erp-token:${seed}`).digest('hex');
}

function createAuthToken(user) {
  const payload = {
    uid: user.id,
    rid: user.role_id || user.roleId,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getAuthSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyAuthToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', getAuthSecret()).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload?.uid || !payload?.exp || Number(payload.exp) <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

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
    description: 'Full visibility over HVAC projects, AMC, GST billing, procurement, P&L & access control',
    permissions: [
      'dashboard', 'customers', 'quotations', 'jobs', 'production', 'machines',
      'material_requests', 'dispatch', 'materials', 'tooling', 'suppliers', 'procurement',
      'billing', 'expenses', 'reports', 'users'
    ]
  },
  {
    id: 'role-supervisor',
    name: 'Project & Site Engineer',
    description: 'Project planning, technician site logs, material requests, AMC schedules & dispatch',
    permissions: ['dashboard', 'customers', 'quotations', 'jobs', 'production', 'machines', 'material_requests', 'dispatch', 'materials', 'tooling', 'reports']
  },
  {
    id: 'role-store',
    name: 'Store Manager',
    description: 'HVAC unit & pipe inventory, refrigerant/tools issue, suppliers & GRN',
    permissions: ['dashboard', 'jobs', 'material_requests', 'materials', 'tooling', 'suppliers', 'dispatch', 'reports']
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
    description: 'Daily site installation/service logs, AMC PM visits & site material requests',
    permissions: ['jobs', 'production', 'machines', 'material_requests']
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
  } else {
    await pool.query(
      `UPDATE roles SET permissions = permissions - 'quality' WHERE permissions ? 'quality'`
    );
    const ownerPermRes = await pool.query('SELECT permissions FROM roles WHERE id = $1', ['role-owner']);
    const ownerPerms = ownerPermRes.rows[0]?.permissions || [];
    if (!ownerPerms.includes('procurement')) {
      for (const defRole of DEFAULT_ROLES) {
        const resRole = await pool.query('SELECT permissions FROM roles WHERE id = $1', [defRole.id]);
        if (!resRole.rows[0]) continue;
        const current = Array.isArray(resRole.rows[0].permissions) ? resRole.rows[0].permissions : [];
        const merged = Array.from(new Set([...current, ...defRole.permissions.filter((p) => p === 'material_requests' || p === 'procurement')]));
        await pool.query('UPDATE roles SET permissions = $1 WHERE id = $2', [JSON.stringify(merged), defRole.id]);
      }
    }
  }

  const userRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
  if (userRes.rows[0].cnt === 0) {
    await pool.query(
      `INSERT INTO users (id, username, name, email, role_id, phone, shift, status, password_hash, password_hint, tenant_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '', $10)`,
      [
        'USR-01',
        DEFAULT_ADMIN_USERNAME,
        'Admin',
        'abenterprise2605@gmail.com',
        'role-owner',
        '7817878915',
        'General',
        'Active',
        hashPassword(DEFAULT_ADMIN_PASSWORD),
        DEFAULT_TENANT_ID
      ]
    );
  } else {
    const existingUsers = await pool.query(
      'SELECT id, username, email, password_hash, password_hint, tenant_id FROM users'
    );
    for (const u of existingUsers.rows) {
      if (!u.tenant_id) {
        await pool.query('UPDATE users SET tenant_id = $1 WHERE id = $2', [DEFAULT_TENANT_ID, u.id]);
      }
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

  const nowIso = new Date().toISOString();
  await pool.query(
    `INSERT INTO whatsapp_tenants (
       id, tenant_key, business_name, api_version, po_template_name, po_template_language,
       use_env_credentials, embedded_signup_status, is_active, created_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, true, $7, true, $8, $8)
     ON CONFLICT (id) DO NOTHING`,
    [
      DEFAULT_TENANT_ID,
      'ab-enterprise',
      'AB ENTERPRISE',
      process.env.WHATSAPP_API_VERSION || 'v22.0',
      process.env.WHATSAPP_PO_TEMPLATE_NAME || 'purchase_order_dispatch',
      process.env.WHATSAPP_PO_TEMPLATE_LANGUAGE || 'en',
      process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID ? 'Env Configured' : 'Pending Meta Env',
      nowIso
    ]
  );
}

module.exports = {
  pool,
  initDatabase,
  checkDatabase,
  DEFAULT_ROLES,
  DEFAULT_TENANT_ID,
  hashPassword,
  verifyPassword,
  createAuthToken,
  verifyAuthToken
};
