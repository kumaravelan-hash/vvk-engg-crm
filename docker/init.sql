-- VVK Engineering CRM / Payments Database Initialization Script
CREATE DATABASE IF NOT EXISTS vvk_engg CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vvk_engg;

-- Roles Table
CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  description TEXT,
  permissions JSON NOT NULL,
  is_system BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Users Table
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  mobile VARCHAR(20),
  role_id INT NOT NULL,
  department VARCHAR(50) DEFAULT 'General',
  status ENUM('active', 'inactive', 'suspended') DEFAULT 'active',
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Vendors Table
CREATE TABLE IF NOT EXISTS vendors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  vendor_name VARCHAR(150) NOT NULL,
  gstin VARCHAR(15) NULL UNIQUE,
  contact_person_name VARCHAR(120) NULL,
  contact_person_number VARCHAR(25) NULL,
  contact_person_email VARCHAR(254) NULL,
  bank_name VARCHAR(150) NULL,
  pan_number VARCHAR(10) NULL,
  bank_account_number VARCHAR(34) NULL,
  bank_branch VARCHAR(150) NULL,
  ifsc_code VARCHAR(11) NULL,
  address TEXT NULL,
  state VARCHAR(100) NULL,
  country VARCHAR(100) NULL,
  zipcode VARCHAR(20) NULL,
  billing_address TEXT NULL,
  billing_state VARCHAR(100) NULL,
  billing_country VARCHAR(100) NULL,
  billing_zipcode VARCHAR(20) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vendors_name (vendor_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Payment Entries Table
CREATE TABLE IF NOT EXISTS payment_entries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  voucher_number VARCHAR(50) NOT NULL UNIQUE,
  company_name VARCHAR(100) DEFAULT 'VVK Engineering',
  invoice_number VARCHAR(100),
  bill_id VARCHAR(100),
  bill_file_url TEXT NULL,
  invoice_date DATE NULL,
  vendor_name VARCHAR(150),
  vendor_id INT NULL,
  total_amount DECIMAL(12, 2) NULL,
  amount_paid DECIMAL(12, 2) NULL,
  due_amount DECIMAL(12, 2) NULL,
  gst_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  gst_type ENUM('intra_state', 'inter_state') NOT NULL DEFAULT 'intra_state',
  payment_status ENUM('unpaid', 'paid', 'partial', 'overdue') NOT NULL DEFAULT 'unpaid',
  due_date DATE NULL,
  client_type ENUM('customer', 'dealer', 'vendor', 'expense') DEFAULT 'customer',
  party_name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(100),
  mobile_number VARCHAR(20),
  payment_type ENUM('advance', 'balance', 'full_payment', 'vendor_payment', 'disbursement') DEFAULT 'advance',
  payment_mode ENUM('upi', 'bank_transfer', 'cash', 'cheque', 'card') DEFAULT 'upi',
  amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  payment_reference VARCHAR(100),
  payment_date DATE NULL,
  rtgs_done_date DATE NULL,
  delivery_due_date DATE NULL,
  payment_proof_url TEXT NULL,
  status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
  approved_by INT NULL,
  approved_at TIMESTAMP NULL,
  rejection_reason TEXT NULL,
  notes TEXT NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_payment_entries_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Budget Planning Table
CREATE TABLE IF NOT EXISTS budget_plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  budget_code VARCHAR(50) NOT NULL UNIQUE,
  fiscal_year VARCHAR(20) NOT NULL,
  department VARCHAR(50) NOT NULL,
  category VARCHAR(100) NOT NULL,
  allocated_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  baseline_spent_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  spent_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  remaining_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  period_type ENUM('annual', 'quarterly', 'monthly') DEFAULT 'annual',
  status ENUM('draft', 'active', 'reviewed', 'closed') DEFAULT 'active',
  notes TEXT NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS budget_plan_bills (
  id INT AUTO_INCREMENT PRIMARY KEY,
  budget_plan_id INT NOT NULL,
  payment_id INT NULL,
  invoice_number VARCHAR(100) NOT NULL,
  vendor_name VARCHAR(150) NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  amount_paid DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  due_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_budget_plan_bills_payment (payment_id),
  CONSTRAINT fk_budget_plan_bills_plan FOREIGN KEY (budget_plan_id)
    REFERENCES budget_plans(id) ON DELETE CASCADE,
  CONSTRAINT fk_budget_plan_bills_payment FOREIGN KEY (payment_id)
    REFERENCES payment_entries(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed Default Roles
INSERT INTO roles (id, name, description, permissions, is_system) VALUES
(1, 'Superadmin', 'Full unrestricted administrative access across VVK Engineering Portal', '["*"]', TRUE),
(2, 'Account Executive', 'Full access to Payments Entry, Pending Payments, Overdue Payments, Vendor Management, and Budget Planning (excludes Users, Add Users, and Role Management)', '["payments.view", "payments.create", "budget.view", "budget.edit"]', TRUE)
ON DUPLICATE KEY UPDATE
  name=VALUES(name),
  description=VALUES(description),
  permissions=VALUES(permissions),
  is_system=VALUES(is_system);

-- Seed Default Super Admin User (password: admin123)
-- bcrypt hash for 'admin123' generated with bcryptjs cost 10
INSERT INTO users (id, user_code, name, email, username, password_hash, mobile, role_id, department, status) VALUES
(1, 'VVK-USR-001', 'Praveen (Admin)', 'admin@vvkengg.com', 'admin', '$2a$10$Tsq9Q.dXWgUwNLhPU4f2tOdUsuJBEdVZT/Nk1e4ZikhLNkp6T3qdO', '9876543210', 1, 'Executive', 'active')
ON DUPLICATE KEY UPDATE
  name=VALUES(name),
  email=VALUES(email),
  role_id=VALUES(role_id),
  status=VALUES(status);

-- Seed Sample Budget Allocations
INSERT INTO budget_plans (id, budget_code, fiscal_year, department, category, allocated_amount, baseline_spent_amount, spent_amount, remaining_amount, period_type, status, notes, created_by) VALUES
(1, 'VVK-BDG-2026-001', 'FY 2026-2027', 'Manufacturing & Assembly', 'Lithium Battery Cells & BMS Procurement', 5000000.00, 1850000.00, 1850000.00, 3150000.00, 'annual', 'active', 'Core solar battery assembly components', 1),
(2, 'VVK-BDG-2026-002', 'FY 2026-2027', 'Operations & Logistics', 'Inverter Hardware & Solar Modules', 4000000.00, 1200000.00, 1200000.00, 2800000.00, 'annual', 'active', 'Distribution and logistics reserves', 1),
(3, 'VVK-BDG-2026-003', 'FY 2026-2027', 'Marketing & Dealer Network', 'Regional Dealer Meet & Partner Onboarding', 1500000.00, 450000.00, 450000.00, 1050000.00, 'annual', 'active', 'Promotional campaigns and channel support', 1)
ON DUPLICATE KEY UPDATE budget_code=VALUES(budget_code);
