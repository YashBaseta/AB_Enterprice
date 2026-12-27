export const MODULE_DEFINITIONS = [
  { id: 'dashboard', label: 'Dashboard', section: 'Overview' },
  { id: 'customers', label: 'Customers & Sites', section: 'Sales & Projects' },
  { id: 'quotations', label: 'Quotations & BOQ', section: 'Sales & Projects' },
  { id: 'jobs', label: 'Projects & Service Jobs', section: 'Sales & Projects' },
  { id: 'production', label: 'Site Work & Service Log', section: 'Site Operations' },
  { id: 'machines', label: 'AMC & Service Contracts', section: 'Site Operations' },
  { id: 'material_requests', label: 'Material Requests', section: 'Site Operations' },
  { id: 'dispatch', label: 'Material Dispatch & DC', section: 'Site Operations' },
  { id: 'materials', label: 'HVAC Materials & Units', section: 'Inventory & Store' },
  { id: 'tooling', label: 'HVAC Tools & Refrigerant', section: 'Inventory & Store' },
  { id: 'procurement', label: 'Material Requests & PO', section: 'Inventory & Store' },
  { id: 'suppliers', label: 'Suppliers & POs', section: 'Inventory & Store' },
  { id: 'billing', label: 'Proforma & Tax Invoices', section: 'Finance' },
  { id: 'expenses', label: 'Expenses & P&L', section: 'Finance' },
  { id: 'reports', label: 'Reports & Export', section: 'Analytics' },
  { id: 'users', label: 'Users, Roles & Audit', section: 'Administration' }
];

export const INITIAL_ROLES = [
  {
    id: 'role-owner',
    name: 'Owner / Admin',
    description: 'Full visibility over HVAC projects, AMC, GST billing, P&L & access control',
    permissions: MODULE_DEFINITIONS.map((m) => m.id)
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

export const INITIAL_USERS = [
  {
    id: 'USR-01',
    username: 'AB_Enterprise',
    name: 'Admin',
    email: 'abenterprise2605@gmail.com',
    roleId: 'role-owner',
    phone: '7817878915',
    shift: 'General',
    status: 'Active',
    passwordHash: 'sha256:ab_erp_v1:5d92d4cb132c5ee6c3f47ad0ab7bd797433bb93e1b72cd317112213c3b0b42d2'
  }
];

export const INITIAL_CUSTOMERS = [];

export const INITIAL_SUPPLIERS = [];

export const INITIAL_AMC_CONTRACTS = [];

export const INITIAL_SERVICE_LOGS = [];

export const INITIAL_MATERIALS = [];

export const INITIAL_TOOLING = [];

export const INITIAL_JOBS = [];

export const INITIAL_SITE_LOGS = [];

export const INITIAL_STOCK_TRANSACTIONS = [];

export const INITIAL_TOOLING_LOGS = [];

export const INITIAL_QUOTATIONS = [];

export const INITIAL_INVOICES = [];

export const INITIAL_PAYMENTS = [];

export const INITIAL_EXPENSES = [];

export const INITIAL_MONTHLY_HISTORY = [];

export const INITIAL_PURCHASE_ORDERS = [];

export const INITIAL_DISPATCHES = [];

export const INITIAL_MATERIAL_REQUESTS = [];

export const INITIAL_VENDORS = [];

export const INITIAL_PROCUREMENT_ORDERS = [];

export const INITIAL_MATERIAL_RECEIPTS = [];

export const INITIAL_PROCUREMENT_NOTIFICATIONS = [];

export const INITIAL_AUDIT_LOGS = [];
