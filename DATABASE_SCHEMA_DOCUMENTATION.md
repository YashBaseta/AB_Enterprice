# AB ENTERPRISE – Material Request & Non-Priced PO Database Schema Documentation

Defined in `backend/schema.sql` (PostgreSQL). Zero material pricing columns (`unit_price`, `rate`, `cost`, `tax`, `discount`, `subtotal`, `grand_total`, `amount`) exist in any procurement table.

---

## 1. Updates to Existing Tables

### `jobs`
- Added `assigned_technician TEXT DEFAULT ''`
- Added `assigned_technician_id TEXT DEFAULT ''`

---

## 2. Procurement Entity Tables

### 2.1 `material_requests` (`MaterialRequest`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Request ID (matches `request_number`) |
| `request_number` | `TEXT` | `UNIQUE NOT NULL` | Sequential code (`MR-2026-0001`) |
| `job_id` | `TEXT` | `NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT` | Linked assigned Project ID |
| `project_name` | `TEXT` | `NOT NULL` | Auto-fetched read-only Project Name |
| `project_location` | `TEXT` | `DEFAULT ''` | Auto-fetched read-only Project Location |
| `technician_id` | `TEXT` | `DEFAULT ''` | Technician User ID |
| `technician_name` | `TEXT` | `NOT NULL` | Assigned Technician Name |
| `request_date` | `TEXT` | `NOT NULL` | ISO Date (`YYYY-MM-DD`) |
| `status` | `TEXT` | `NOT NULL DEFAULT 'Pending Admin Review'` | Request lifecycle status |
| `review_notes` | `TEXT` | `DEFAULT ''` | Admin review/rejection remarks |
| `reviewed_by` | `TEXT` | `DEFAULT ''` | Reviewer name |
| `reviewed_at` | `TEXT` | `DEFAULT ''` | Review timestamp |
| `created_at` | `TEXT` | `NOT NULL` | Creation timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | Last update timestamp |

### 2.2 `material_request_items` (`MaterialRequestItem`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Unique item ID |
| `material_request_id` | `TEXT` | `NOT NULL REFERENCES material_requests(id) ON DELETE CASCADE` | Parent Request |
| `line_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Display order |
| `material_name` | `TEXT` | `NOT NULL` | Material Name |
| `material_category` | `TEXT` | `NOT NULL DEFAULT ''` | Category |
| `description` | `TEXT` | `DEFAULT ''` | Material description |
| `specifications` | `TEXT` | `DEFAULT ''` | Technical specifications |
| `requested_qty` | `NUMERIC(14, 2)` | `NOT NULL CHECK (requested_qty > 0)` | Original technician quantity (immutable) |
| `unit` | `TEXT` | `NOT NULL DEFAULT 'Nos'` | Unit of Measurement |
| `remarks` | `TEXT` | `DEFAULT ''` | Technician remarks |
| `attachment_name` | `TEXT` | `DEFAULT ''` | Optional reference file name |
| `attachment_data` | `TEXT` | `DEFAULT ''` | Base64/Data URL document content |
| `approved_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0 CHECK (approved_qty >= 0)` | Admin-approved quantity |
| `item_status` | `TEXT` | `NOT NULL DEFAULT 'Pending'` | `Pending` / `Approved` / `Rejected` |
| `admin_remarks` | `TEXT` | `DEFAULT ''` | Line-level Admin remarks |

### 2.3 `vendors` (`Vendor`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Sequential vendor ID (`VND-001`) |
| `vendor_name` | `TEXT` | `NOT NULL` | Primary vendor contact/title |
| `company_name` | `TEXT` | `NOT NULL DEFAULT ''` | Legal/Trade company name |
| `contact_person` | `TEXT` | `DEFAULT ''` | Contact person |
| `email` | `TEXT` | `DEFAULT ''` | Validated email |
| `phone` | `TEXT` | `DEFAULT ''` | Validated 10-digit phone |
| `address` | `TEXT` | `DEFAULT ''` | Physical address |
| `gst_number` | `TEXT` | `DEFAULT ''` | Vendor GSTIN (registration ID only) |
| `payment_terms` | `TEXT` | `DEFAULT ''` | Payment terms text |
| `status` | `TEXT` | `NOT NULL DEFAULT 'Active'` | `Active` / `Inactive` |
| `created_at` | `TEXT` | `NOT NULL` | Creation timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | Update timestamp |

### 2.4 `procurement_purchase_orders` (`PurchaseOrder`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Matches `po_number` |
| `po_number` | `TEXT` | `UNIQUE NOT NULL` | Sequential PO code (`PO-2026-0001`) |
| `material_request_id` | `TEXT` | `NOT NULL REFERENCES material_requests(id) ON DELETE RESTRICT` | Source Material Request |
| `request_number` | `TEXT` | `NOT NULL` | Cached MR # |
| `project_id` | `TEXT` | `DEFAULT ''` | Linked Project ID |
| `project_name` | `TEXT` | `NOT NULL` | Project Name |
| `project_location` | `TEXT` | `DEFAULT ''` | Project Location |
| `technician_name` | `TEXT` | `DEFAULT ''` | Assigned Technician |
| `vendor_id` | `TEXT` | `REFERENCES vendors(id) ON DELETE SET NULL` | Assigned Vendor ID (nullable when written manually) |
| `vendor_name` | `TEXT` | `NOT NULL` | Vendor Name snapshot |
| `vendor_company` | `TEXT` | `DEFAULT ''` | Vendor Company snapshot |
| `vendor_contact` | `TEXT` | `DEFAULT ''` | Vendor Contact snapshot |
| `vendor_email` | `TEXT` | `DEFAULT ''` | Vendor Email snapshot |
| `vendor_phone` | `TEXT` | `DEFAULT ''` | Vendor Phone snapshot |
| `vendor_address` | `TEXT` | `DEFAULT ''` | Vendor Address snapshot |
| `vendor_gst` | `TEXT` | `DEFAULT ''` | Vendor GSTIN snapshot |
| `po_date` | `TEXT` | `NOT NULL` | ISO PO issue date |
| `expected_delivery_date` | `TEXT` | `DEFAULT ''` | Scheduled delivery date |
| `delivery_address` | `TEXT` | `DEFAULT ''` | Delivery site address |
| `payment_terms` | `TEXT` | `DEFAULT ''` | Non-priced payment terms |
| `delivery_instructions` | `TEXT` | `DEFAULT ''` | Site delivery instructions |
| `remarks` | `TEXT` | `DEFAULT ''` | Special PO remarks |
| `terms_conditions` | `TEXT` | `DEFAULT ''` | Corporate terms & conditions |
| `status` | `TEXT` | `NOT NULL DEFAULT 'Draft'` | PO lifecycle status |
| `sent_at` | `TEXT` | `DEFAULT ''` | Sent timestamp |
| `sent_recipient` | `TEXT` | `DEFAULT ''` | Sent recipient email |
| `created_by` | `TEXT` | `DEFAULT ''` | Creator user name |
| `created_at` | `TEXT` | `NOT NULL` | Creation timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | Update timestamp |

### 2.5 `procurement_po_items` (`PurchaseOrderItem`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Line item ID |
| `purchase_order_id` | `TEXT` | `NOT NULL REFERENCES procurement_purchase_orders(id) ON DELETE CASCADE` | Parent PO |
| `material_request_item_id` | `TEXT` | `NOT NULL REFERENCES material_request_items(id) ON DELETE RESTRICT` | Source MR line |
| `material_name` | `TEXT` | `NOT NULL` | Material Name |
| `material_category` | `TEXT` | `DEFAULT ''` | Category |
| `description` | `TEXT` | `DEFAULT ''` | Description |
| `specifications` | `TEXT` | `DEFAULT ''` | Specifications |
| `ordered_qty` | `NUMERIC(14, 2)` | `NOT NULL CHECK (ordered_qty > 0)` | Quantity ordered on this PO |
| `unit` | `TEXT` | `NOT NULL DEFAULT 'Nos'` | Unit of Measurement |
| `received_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0 CHECK (received_qty >= 0)` | Cumulative received quantity |
| `damaged_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0 CHECK (damaged_qty >= 0)` | Cumulative damaged quantity |
| `remarks` | `TEXT` | `DEFAULT ''` | Item remarks |

### 2.6 `material_receipts` (`MaterialReceipt`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Line receipt ID |
| `receipt_number` | `TEXT` | `NOT NULL` | Sequential batch code (`MRN-2026-0001`) |
| `purchase_order_id` | `TEXT` | `NOT NULL REFERENCES procurement_purchase_orders(id) ON DELETE CASCADE` | Parent PO |
| `po_number` | `TEXT` | `NOT NULL` | Cached PO # |
| `purchase_order_item_id` | `TEXT` | `NOT NULL REFERENCES procurement_po_items(id) ON DELETE CASCADE` | PO line item |
| `material_name` | `TEXT` | `NOT NULL` | Material Name |
| `ordered_qty` | `NUMERIC(14, 2)` | `NOT NULL` | Ordered qty snapshot |
| `previously_received_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0` | Received prior to this batch |
| `newly_received_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0` | Quantity received in this batch |
| `pending_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0` | Remaining pending qty after this receipt |
| `damaged_qty` | `NUMERIC(14, 2)` | `NOT NULL DEFAULT 0` | Damaged qty recorded in this batch |
| `received_date` | `TEXT` | `NOT NULL` | Receipt date |
| `challan_number` | `TEXT` | `DEFAULT ''` | Vendor Delivery Challan # |
| `delivery_remarks` | `TEXT` | `DEFAULT ''` | Delivery notes |
| `supporting_document_name` | `TEXT` | `DEFAULT ''` | Optional challan file name |
| `supporting_document_data` | `TEXT` | `DEFAULT ''` | Base64 document data |
| `recorded_by` | `TEXT` | `DEFAULT ''` | Receiving Admin user |
| `created_at` | `TEXT` | `NOT NULL` | Creation timestamp |

### 2.7 `notifications` (`Notification`)
| Column | Type | Constraints / Default | Description |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | Notification ID |
| `type` | `TEXT` | `NOT NULL` | `MATERIAL_REQUEST_SUBMITTED` |
| `title` | `TEXT` | `NOT NULL` | Display title |
| `message` | `TEXT` | `NOT NULL` | Summary text |
| `request_id` | `TEXT` | `DEFAULT ''` | Target Material Request ID |
| `request_number` | `TEXT` | `DEFAULT ''` | Request Number (`MR-2026-0001`) |
| `project_name` | `TEXT` | `DEFAULT ''` | Project Name |
| `project_location` | `TEXT` | `DEFAULT ''` | Project Location |
| `technician_name` | `TEXT` | `DEFAULT ''` | Submitting technician |
| `submission_date` | `TEXT` | `DEFAULT ''` | ISO date |
| `material_count` | `INTEGER` | `NOT NULL DEFAULT 0` | Item count |
| `target_role` | `TEXT` | `DEFAULT 'role-owner'` | Target role ID |
| `target_page` | `TEXT` | `DEFAULT 'procurement'` | Deep-link route |
| `is_read` | `BOOLEAN` | `NOT NULL DEFAULT false` | Read flag |
| `created_at` | `TEXT` | `NOT NULL` | Timestamp |

### 2.8 `material_request_history` & `purchase_order_history`
Both tables store immutable transition logs: `id` (`PRIMARY KEY`), parent foreign key (`material_request_id` / `purchase_order_id` `ON DELETE CASCADE`), `from_status`, `to_status`, `action`, `remarks`, `actor_name`, `actor_role`, `created_at`.

### Indexes
- `idx_mr_job_id`, `idx_mr_tech_id`, `idx_mr_status`, `idx_mr_items_req_id`
- `idx_proc_po_mr_id`, `idx_proc_po_vendor_id`, `idx_proc_po_items_po_id`
- `idx_mrn_po_id`, `idx_notif_target_read`
