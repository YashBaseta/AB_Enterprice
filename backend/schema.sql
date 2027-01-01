-- AB ENTERPRISE Air Conditioning & HVAC ERP — PostgreSQL Schema

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role_id TEXT REFERENCES roles(id),
  phone TEXT DEFAULT '',
  shift TEXT DEFAULT 'General',
  status TEXT DEFAULT 'Active',
  password_hash TEXT NOT NULL DEFAULT '',
  password_hint TEXT DEFAULT '',
  tenant_id TEXT NOT NULL DEFAULT 'tenant-ab-enterprise'
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'tenant-ab-enterprise';
ALTER TABLE users ALTER COLUMN password_hint SET DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
  ON users (LOWER(username))
  WHERE username IS NOT NULL AND username <> '';

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  customer_code TEXT UNIQUE NOT NULL,
  company_name TEXT NOT NULL,
  contact_person TEXT DEFAULT '',
  mobile TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  gst_number TEXT DEFAULT '',
  state TEXT DEFAULT 'Gujarat',
  status TEXT DEFAULT 'Active',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  legal_name TEXT DEFAULT '',
  trade_name TEXT DEFAULT '',
  registration_status TEXT DEFAULT '',
  registration_type TEXT DEFAULT '',
  registration_date TEXT DEFAULT '',
  business_address TEXT DEFAULT '',
  state_code TEXT DEFAULT '',
  last_gst_verified_at TEXT DEFAULT '',
  gst_details JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE customers ADD COLUMN IF NOT EXISTS legal_name TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS trade_name TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS registration_status TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS registration_type TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS registration_date TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS business_address TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS state_code TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_gst_verified_at TEXT DEFAULT '';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS gst_details JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact_person TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  gst_number TEXT DEFAULT '',
  address TEXT DEFAULT '',
  materials_supplied TEXT DEFAULT '',
  outstanding_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  legal_name TEXT DEFAULT '',
  trade_name TEXT DEFAULT '',
  registration_status TEXT DEFAULT '',
  registration_type TEXT DEFAULT '',
  registration_date TEXT DEFAULT '',
  business_address TEXT DEFAULT '',
  state_code TEXT DEFAULT '',
  last_gst_verified_at TEXT DEFAULT '',
  gst_details JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS legal_name TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS trade_name TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS registration_status TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS registration_type TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS registration_date TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS business_address TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS state_code TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS last_gst_verified_at TEXT DEFAULT '';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS gst_details JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS gst_cache (
  gstin TEXT PRIMARY KEY,
  provider TEXT DEFAULT 'gstinapi.in',
  normalized_data JSONB NOT NULL,
  raw_status TEXT DEFAULT '',
  verified_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS amc_contracts (
  id TEXT PRIMARY KEY,
  contract_number TEXT UNIQUE NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  site_name TEXT NOT NULL,
  equipment_type TEXT DEFAULT '',
  capacity_summary TEXT DEFAULT '',
  contract_type TEXT DEFAULT 'Comprehensive',
  frequency TEXT DEFAULT 'Quarterly',
  annual_value NUMERIC(14, 2) NOT NULL DEFAULT 0,
  start_date TEXT DEFAULT '',
  end_date TEXT DEFAULT '',
  next_service_date TEXT DEFAULT '',
  visits_completed INTEGER NOT NULL DEFAULT 0,
  visits_planned INTEGER NOT NULL DEFAULT 4,
  status TEXT DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS service_logs (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  contract_id TEXT REFERENCES amc_contracts(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  description TEXT DEFAULT '',
  technician TEXT DEFAULT '',
  cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  downtime_hours NUMERIC(8, 2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Scheduled'
);

CREATE TABLE IF NOT EXISTS service_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  date TEXT NOT NULL,
  amc_id TEXT REFERENCES amc_contracts(id) ON DELETE SET NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT DEFAULT '',
  location TEXT DEFAULT '',
  address TEXT DEFAULT '',
  gstin TEXT DEFAULT '',
  kind_attn TEXT DEFAULT '',
  subject TEXT DEFAULT '',
  intro_text TEXT DEFAULT '',
  contract_covers TEXT DEFAULT '',
  routine_covers TEXT DEFAULT '',
  exclusions TEXT DEFAULT '',
  period_from TEXT DEFAULT '',
  period_to TEXT DEFAULT '',
  closing_note TEXT DEFAULT '',
  signatory_name TEXT DEFAULT 'Akshay Barot',
  signatory_mobile TEXT DEFAULT '7383172631',
  gst_rate NUMERIC(6, 2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Sent',
  items JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  grade TEXT DEFAULT '',
  size TEXT DEFAULT '',
  stock_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  uom TEXT DEFAULT 'Nos',
  purchase_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  min_stock_level NUMERIC(14, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tooling (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT DEFAULT '',
  spec TEXT DEFAULT '',
  stock_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  uom TEXT DEFAULT 'Nos',
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  min_stock NUMERIC(14, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  quotation_number TEXT UNIQUE NOT NULL,
  date TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  site_name TEXT DEFAULT '',
  business_line TEXT DEFAULT 'Commercial HVAC Project',
  part_name TEXT NOT NULL,
  drawing_number TEXT DEFAULT '',
  material_grade TEXT DEFAULT '',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 1,
  rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18,
  valid_until TEXT DEFAULT '',
  status TEXT DEFAULT 'Sent',
  converted_job_id TEXT DEFAULT '',
  terms TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  job_number TEXT UNIQUE NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_po_number TEXT DEFAULT '',
  business_line TEXT DEFAULT 'Commercial HVAC Project',
  part_name TEXT NOT NULL,
  drawing_number TEXT DEFAULT '',
  drawing_revision TEXT DEFAULT 'Rev A',
  part_description TEXT DEFAULT '',
  material_grade TEXT DEFAULT '',
  raw_material_size TEXT DEFAULT '',
  site_location TEXT DEFAULT '',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 1,
  completed_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rejected_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  machine_id TEXT DEFAULT '',
  operations JSONB NOT NULL DEFAULT '[]'::jsonb,
  rate_per_piece NUMERIC(14, 2) NOT NULL DEFAULT 0,
  estimated_cost_per_piece NUMERIC(14, 2) NOT NULL DEFAULT 0,
  estimated_machining_time_hrs NUMERIC(10, 2) NOT NULL DEFAULT 0,
  start_date TEXT DEFAULT '',
  expected_delivery_date TEXT DEFAULT '',
  actual_completion_date TEXT DEFAULT '',
  priority TEXT DEFAULT 'Normal',
  status TEXT DEFAULT 'PO Received',
  special_instructions TEXT DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  quotation_id TEXT DEFAULT '',
  assigned_technician TEXT DEFAULT ''
);

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS assigned_technician TEXT DEFAULT '';
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS assigned_technician_id TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS site_logs (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
  job_reference TEXT DEFAULT '',
  machine_id TEXT DEFAULT '',
  operator_name TEXT DEFAULT '',
  shift TEXT DEFAULT 'Day Shift',
  planned_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  completed_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rejected_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  production_time_hrs NUMERIC(8, 2) NOT NULL DEFAULT 0,
  downtime_hrs NUMERIC(8, 2) NOT NULL DEFAULT 0,
  downtime_reason TEXT DEFAULT '',
  notes TEXT DEFAULT ''
);

ALTER TABLE site_logs ADD COLUMN IF NOT EXISTS job_reference TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS stock_transactions (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  type TEXT NOT NULL,
  material_id TEXT REFERENCES materials(id) ON DELETE CASCADE,
  job_id TEXT DEFAULT '',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
  scrap_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  reference TEXT DEFAULT '',
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tooling_logs (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  type TEXT NOT NULL,
  tooling_id TEXT REFERENCES tooling(id) ON DELETE CASCADE,
  job_id TEXT DEFAULT '',
  machine_id TEXT DEFAULT '',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL,
  doc_type TEXT DEFAULT 'Tax Invoice',
  date TEXT NOT NULL,
  due_date TEXT DEFAULT '',
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  job_id TEXT DEFAULT '',
  reference_no TEXT DEFAULT '',
  place_of_supply TEXT DEFAULT 'Gujarat',
  description TEXT DEFAULT '',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 1,
  rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18,
  apply_round_off BOOLEAN NOT NULL DEFAULT true,
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Unpaid',
  items JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE CASCADE,
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  mode TEXT DEFAULT 'NEFT / RTGS',
  reference TEXT DEFAULT '',
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT DEFAULT '',
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  vendor TEXT DEFAULT '',
  job_id TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS cash_expenses (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  entry_type TEXT NOT NULL DEFAULT 'Incoming',
  source_name TEXT DEFAULT '',
  person_name TEXT NOT NULL DEFAULT '',
  reason TEXT DEFAULT '',
  payment_type TEXT NOT NULL DEFAULT 'Cash',
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT UNIQUE NOT NULL,
  date TEXT NOT NULL,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT DEFAULT '',
  material_id TEXT DEFAULT '',
  item_name TEXT NOT NULL,
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT DEFAULT 'Ordered'
);

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS supplier_name TEXT DEFAULT '';
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS supplier_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT UNIQUE NOT NULL,
  supplier_bill_no TEXT DEFAULT '',
  date TEXT NOT NULL,
  due_date TEXT DEFAULT '',
  po_id TEXT REFERENCES purchase_orders(id) ON DELETE SET NULL,
  po_reference TEXT DEFAULT '',
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT DEFAULT '',
  place_of_supply TEXT DEFAULT 'Gujarat',
  gst_rate NUMERIC(6, 2) NOT NULL DEFAULT 18,
  apply_round_off BOOLEAN NOT NULL DEFAULT true,
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Unpaid',
  notes TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb
);

ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS po_reference TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS inspections (
  id TEXT PRIMARY KEY,
  job_id TEXT REFERENCES jobs(id) ON DELETE CASCADE,
  drawing_revision TEXT DEFAULT 'Rev A',
  date TEXT NOT NULL,
  inspector TEXT DEFAULT '',
  inspected_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  accepted_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rejected_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rework_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'Passed',
  parameters JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS dispatches (
  id TEXT PRIMARY KEY,
  dispatch_number TEXT UNIQUE NOT NULL,
  challan_number TEXT UNIQUE NOT NULL,
  date TEXT NOT NULL,
  job_id TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  job_reference TEXT DEFAULT '',
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT DEFAULT '',
  dispatch_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  transporter TEXT DEFAULT '',
  vehicle_number TEXT DEFAULT '',
  eway_bill_number TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb
);

ALTER TABLE dispatches ADD COLUMN IF NOT EXISTS job_reference TEXT DEFAULT '';
ALTER TABLE dispatches ADD COLUMN IF NOT EXISTS customer_name TEXT DEFAULT '';
ALTER TABLE dispatches ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  "user" TEXT NOT NULL,
  role TEXT NOT NULL,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT DEFAULT ''
);

-- Material Request & Non-Priced Purchase Order Procurement Module (Zero Material Pricing)

CREATE TABLE IF NOT EXISTS material_requests (
  id TEXT PRIMARY KEY,
  request_number TEXT UNIQUE NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT,
  project_name TEXT NOT NULL,
  project_location TEXT DEFAULT '',
  technician_id TEXT DEFAULT '',
  technician_name TEXT NOT NULL,
  request_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending Admin Review',
  review_notes TEXT DEFAULT '',
  reviewed_by TEXT DEFAULT '',
  reviewed_at TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS material_request_items (
  id TEXT PRIMARY KEY,
  material_request_id TEXT NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE,
  line_order INTEGER NOT NULL DEFAULT 0,
  material_name TEXT NOT NULL,
  material_category TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  specifications TEXT DEFAULT '',
  requested_qty NUMERIC(14, 2) NOT NULL CHECK (requested_qty > 0),
  unit TEXT NOT NULL DEFAULT 'Nos',
  remarks TEXT DEFAULT '',
  attachment_name TEXT DEFAULT '',
  attachment_data TEXT DEFAULT '',
  approved_qty NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (approved_qty >= 0),
  item_status TEXT NOT NULL DEFAULT 'Pending',
  admin_remarks TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  vendor_name TEXT NOT NULL,
  company_name TEXT NOT NULL DEFAULT '',
  contact_person TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  gst_number TEXT DEFAULT '',
  payment_terms TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS procurement_purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT UNIQUE NOT NULL,
  material_request_id TEXT NOT NULL REFERENCES material_requests(id) ON DELETE RESTRICT,
  request_number TEXT NOT NULL,
  project_id TEXT DEFAULT '',
  project_name TEXT NOT NULL,
  project_location TEXT DEFAULT '',
  technician_name TEXT DEFAULT '',
  vendor_id TEXT REFERENCES vendors(id) ON DELETE SET NULL,
  vendor_name TEXT NOT NULL,
  vendor_company TEXT DEFAULT '',
  vendor_contact TEXT DEFAULT '',
  vendor_email TEXT DEFAULT '',
  vendor_phone TEXT DEFAULT '',
  vendor_address TEXT DEFAULT '',
  vendor_gst TEXT DEFAULT '',
  po_date TEXT NOT NULL,
  expected_delivery_date TEXT DEFAULT '',
  delivery_address TEXT DEFAULT '',
  payment_terms TEXT DEFAULT '',
  delivery_instructions TEXT DEFAULT '',
  remarks TEXT DEFAULT '',
  terms_conditions TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Draft',
  sent_at TEXT DEFAULT '',
  sent_recipient TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS procurement_po_items (
  id TEXT PRIMARY KEY,
  purchase_order_id TEXT NOT NULL REFERENCES procurement_purchase_orders(id) ON DELETE CASCADE,
  material_request_item_id TEXT NOT NULL REFERENCES material_request_items(id) ON DELETE RESTRICT,
  material_name TEXT NOT NULL,
  material_category TEXT DEFAULT '',
  description TEXT DEFAULT '',
  specifications TEXT DEFAULT '',
  ordered_qty NUMERIC(14, 2) NOT NULL CHECK (ordered_qty > 0),
  unit TEXT NOT NULL DEFAULT 'Nos',
  received_qty NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  damaged_qty NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (damaged_qty >= 0),
  remarks TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS material_receipts (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL,
  purchase_order_id TEXT NOT NULL REFERENCES procurement_purchase_orders(id) ON DELETE CASCADE,
  po_number TEXT NOT NULL,
  purchase_order_item_id TEXT NOT NULL REFERENCES procurement_po_items(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  ordered_qty NUMERIC(14, 2) NOT NULL,
  previously_received_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  newly_received_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pending_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  damaged_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  received_date TEXT NOT NULL,
  challan_number TEXT DEFAULT '',
  delivery_remarks TEXT DEFAULT '',
  supporting_document_name TEXT DEFAULT '',
  supporting_document_data TEXT DEFAULT '',
  recorded_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  request_id TEXT DEFAULT '',
  request_number TEXT DEFAULT '',
  project_name TEXT DEFAULT '',
  project_location TEXT DEFAULT '',
  technician_name TEXT DEFAULT '',
  submission_date TEXT DEFAULT '',
  material_count INTEGER NOT NULL DEFAULT 0,
  target_role TEXT DEFAULT 'role-owner',
  target_page TEXT DEFAULT 'procurement',
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS material_request_history (
  id TEXT PRIMARY KEY,
  material_request_id TEXT NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE,
  from_status TEXT DEFAULT '',
  to_status TEXT NOT NULL,
  action TEXT NOT NULL,
  remarks TEXT DEFAULT '',
  actor_name TEXT DEFAULT '',
  actor_role TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_order_history (
  id TEXT PRIMARY KEY,
  purchase_order_id TEXT NOT NULL REFERENCES procurement_purchase_orders(id) ON DELETE CASCADE,
  from_status TEXT DEFAULT '',
  to_status TEXT NOT NULL,
  action TEXT NOT NULL,
  remarks TEXT DEFAULT '',
  actor_name TEXT DEFAULT '',
  actor_role TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mr_job_id ON material_requests(job_id);
CREATE INDEX IF NOT EXISTS idx_mr_tech_id ON material_requests(technician_id);
CREATE INDEX IF NOT EXISTS idx_mr_status ON material_requests(status);
CREATE INDEX IF NOT EXISTS idx_mr_items_req_id ON material_request_items(material_request_id);
CREATE INDEX IF NOT EXISTS idx_proc_po_mr_id ON procurement_purchase_orders(material_request_id);
CREATE INDEX IF NOT EXISTS idx_proc_po_vendor_id ON procurement_purchase_orders(vendor_id);
CREATE INDEX IF NOT EXISTS idx_proc_po_items_po_id ON procurement_po_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_mrn_po_id ON material_receipts(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_notif_target_read ON notifications(target_role, is_read);

ALTER TABLE procurement_purchase_orders ALTER COLUMN vendor_id DROP NOT NULL;
ALTER TABLE procurement_purchase_orders ALTER COLUMN material_request_id DROP NOT NULL;
ALTER TABLE procurement_purchase_orders ALTER COLUMN request_number SET DEFAULT '';
ALTER TABLE procurement_purchase_orders ALTER COLUMN project_name SET DEFAULT '';
ALTER TABLE procurement_po_items ALTER COLUMN material_request_item_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS eway_bills (
  id TEXT PRIMARY KEY,
  ewb_number TEXT UNIQUE NOT NULL,
  portal_ewb_no TEXT DEFAULT '',
  date TEXT NOT NULL,
  valid_upto TEXT DEFAULT '',
  supply_type TEXT DEFAULT 'Outward',
  sub_type TEXT DEFAULT 'Supply',
  doc_type TEXT DEFAULT 'Tax Invoice',
  doc_number TEXT DEFAULT '',
  doc_date TEXT DEFAULT '',
  invoice_id TEXT DEFAULT '',
  dispatch_id TEXT DEFAULT '',
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  from_name TEXT DEFAULT '',
  from_gstin TEXT DEFAULT '',
  from_address TEXT DEFAULT '',
  from_state TEXT DEFAULT 'Gujarat',
  from_pincode TEXT DEFAULT '',
  to_name TEXT NOT NULL DEFAULT '',
  to_gstin TEXT DEFAULT '',
  to_address TEXT DEFAULT '',
  to_state TEXT DEFAULT 'Gujarat',
  to_pincode TEXT DEFAULT '',
  gst_rate NUMERIC(6, 2) NOT NULL DEFAULT 18,
  transport_mode TEXT DEFAULT 'Road',
  vehicle_type TEXT DEFAULT 'Regular',
  vehicle_number TEXT DEFAULT '',
  transporter_name TEXT DEFAULT '',
  transporter_id TEXT DEFAULT '',
  transporter_doc_no TEXT DEFAULT '',
  transporter_doc_date TEXT DEFAULT '',
  distance_km NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active',
  notes TEXT DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_eway_bills_date ON eway_bills(date);
CREATE INDEX IF NOT EXISTS idx_eway_bills_customer_id ON eway_bills(customer_id);

ALTER TABLE eway_bills ADD COLUMN IF NOT EXISTS entered_at TEXT DEFAULT '';
ALTER TABLE eway_bills ADD COLUMN IF NOT EXISTS entered_by TEXT DEFAULT '';
ALTER TABLE eway_bills ADD COLUMN IF NOT EXISTS valid_from TEXT DEFAULT '';
ALTER TABLE eway_bills ADD COLUMN IF NOT EXISTS portal TEXT DEFAULT '1';
ALTER TABLE eway_bills ADD COLUMN IF NOT EXISTS transaction_type TEXT DEFAULT 'Bill To - Ship To';
ALTER TABLE eway_bills ADD COLUMN IF NOT EXISTS hsn_override TEXT DEFAULT '';

-- Multi-tenant WhatsApp Cloud API configuration & Purchase Order delivery tracking
CREATE TABLE IF NOT EXISTS whatsapp_tenants (
  id TEXT PRIMARY KEY,
  tenant_key TEXT UNIQUE NOT NULL,
  business_name TEXT NOT NULL,
  phone_number_id TEXT DEFAULT '',
  business_account_id TEXT DEFAULT '',
  access_token_enc TEXT DEFAULT '',
  app_secret_enc TEXT DEFAULT '',
  verify_token TEXT DEFAULT '',
  api_version TEXT NOT NULL DEFAULT 'v22.0',
  po_template_name TEXT NOT NULL DEFAULT 'purchase_order_dispatch',
  po_template_language TEXT NOT NULL DEFAULT 'en',
  doc_template_name TEXT DEFAULT '',
  doc_template_language TEXT NOT NULL DEFAULT 'en',
  use_env_credentials BOOLEAN NOT NULL DEFAULT false,
  embedded_signup_status TEXT NOT NULL DEFAULT 'Not Connected',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES whatsapp_tenants(id) ON DELETE CASCADE,
  po_id TEXT DEFAULT '',
  po_type TEXT NOT NULL DEFAULT 'procurement',
  po_number TEXT DEFAULT '',
  document_type TEXT NOT NULL DEFAULT 'Purchase Order',
  document_filename TEXT NOT NULL DEFAULT '',
  document_sha256 TEXT NOT NULL DEFAULT '',
  vendor_id TEXT DEFAULT '',
  vendor_name TEXT DEFAULT '',
  recipient_phone TEXT NOT NULL,
  meta_message_id TEXT DEFAULT '',
  media_id TEXT DEFAULT '',
  template_name TEXT DEFAULT '',
  message_mode TEXT NOT NULL DEFAULT 'template',
  message_status TEXT NOT NULL DEFAULT 'Pending',
  error_code TEXT DEFAULT '',
  error_details TEXT DEFAULT '',
  idempotency_key TEXT DEFAULT '',
  meta_response JSONB NOT NULL DEFAULT '{}'::jsonb,
  sent_at TEXT DEFAULT '',
  delivered_at TEXT DEFAULT '',
  read_at TEXT DEFAULT '',
  failed_at TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_by_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wa_messages_tenant_po ON whatsapp_messages(tenant_id, po_id);
CREATE INDEX IF NOT EXISTS idx_wa_messages_meta_id ON whatsapp_messages(meta_message_id);
CREATE INDEX IF NOT EXISTS idx_wa_messages_phone ON whatsapp_messages(recipient_phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wa_messages_idempotency
  ON whatsapp_messages(tenant_id, idempotency_key)
  WHERE idempotency_key <> '';

CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
  id TEXT PRIMARY KEY,
  event_hash TEXT UNIQUE NOT NULL,
  tenant_id TEXT DEFAULT '',
  phone_number_id TEXT DEFAULT '',
  meta_message_id TEXT DEFAULT '',
  event_status TEXT DEFAULT '',
  event_timestamp TEXT DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at TEXT NOT NULL
);
