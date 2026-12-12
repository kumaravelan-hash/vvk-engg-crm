import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { seedLiveVendors } from './seedVendors';

dotenv.config();

const dbHost = process.env.DB_HOST || 'localhost';
const dbPort = parseInt(process.env.DB_PORT || '3306', 10);
const dbUser = process.env.DB_USER || 'root';
const dbPassword = process.env.DB_PASSWORD || 'vvkpass123';
const dbName = process.env.DB_NAME || 'vvk_engg';

// If a full DATABASE_URL is provided, use it
let pool: mysql.Pool;

if (process.env.DATABASE_URL) {
  pool = mysql.createPool(process.env.DATABASE_URL);
} else {
  pool = mysql.createPool({
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    allowPublicKeyRetrieval: true,
  } as mysql.PoolOptions);
}

export async function query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await pool.query(sql, params);
  return rows as T[];
}

export async function execute(sql: string, params: any[] = []): Promise<mysql.ResultSetHeader> {
  const [result] = await pool.execute(sql, params);
  return result as mysql.ResultSetHeader;
}

export async function initDatabase() {
  console.log(`[VVK Database] Initializing schema on ${dbHost}:${dbPort}/${dbName}...`);
  try {
    // 1. Ensure Roles table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS roles (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(50) NOT NULL UNIQUE,
        description TEXT,
        permissions JSON NOT NULL,
        is_system BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2. Ensure Users table
    await pool.query(`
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
    `);

    // 3. Ensure Vendors table
    await pool.query(`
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
    `);

    const vendorDetailColumns = [
      ['bank_name', 'VARCHAR(150) NULL'],
      ['pan_number', 'VARCHAR(10) NULL'],
      ['bank_account_number', 'VARCHAR(34) NULL'],
      ['bank_branch', 'VARCHAR(150) NULL'],
      ['ifsc_code', 'VARCHAR(11) NULL'],
      ['billing_address', 'TEXT NULL'],
      ['billing_state', 'VARCHAR(100) NULL'],
      ['billing_country', 'VARCHAR(100) NULL'],
      ['billing_zipcode', 'VARCHAR(20) NULL'],
    ] as const;
    for (const [columnName, definition] of vendorDetailColumns) {
      const [columns]: any = await pool.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'vendors' AND COLUMN_NAME = ?`,
        [dbName, columnName]
      );
      if (columns.length === 0) {
        await pool.query(`ALTER TABLE vendors ADD COLUMN ${columnName} ${definition}`);
      }
    }

    // 4. Ensure Payment Entries table
    await pool.query(`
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
        adjustment ENUM('Yes', 'No') NOT NULL DEFAULT 'No',
        created_by INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_payment_entries_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const paymentColumns = [
      ['invoice_number', 'VARCHAR(100)'],
      ['bill_id', 'VARCHAR(100)'],
      ['bill_file_url', 'TEXT NULL'],
      ['invoice_date', 'DATE NULL'],
      ['vendor_name', 'VARCHAR(150)'],
      ['vendor_id', 'INT NULL'],
      ['total_amount', 'DECIMAL(12, 2) NULL'],
      ['amount_paid', 'DECIMAL(12, 2) NULL'],
      ['due_amount', 'DECIMAL(12, 2) NULL'],
      ['gst_rate', 'DECIMAL(5, 2) NOT NULL DEFAULT 0.00'],
      ['gst_type', "ENUM('intra_state', 'inter_state') NOT NULL DEFAULT 'intra_state'"],
      ['due_date', 'DATE NULL'],
      ['payment_reference', 'VARCHAR(100) NULL'],
      ['rtgs_done_date', 'DATE NULL'],
      ['adjustment', "ENUM('Yes', 'No') NOT NULL DEFAULT 'No'"],
    ] as const;
    for (const [columnName, definition] of paymentColumns) {
      const [columns]: any = await pool.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'payment_entries' AND COLUMN_NAME = ?`,
        [dbName, columnName]
      );
      if (columns.length === 0) {
        await pool.query(`ALTER TABLE payment_entries ADD COLUMN ${columnName} ${definition}`);
      }
    }
    const [vendorForeignKey]: any = await pool.query(
      `SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'payment_entries'
         AND CONSTRAINT_NAME = 'fk_payment_entries_vendor'`,
      [dbName]
    );
    if (vendorForeignKey.length === 0) {
      await pool.query(`
        ALTER TABLE payment_entries
        ADD CONSTRAINT fk_payment_entries_vendor
        FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL
      `);
    }
    const [paymentStatusColumn]: any = await pool.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'payment_entries' AND COLUMN_NAME = 'payment_status'`,
      [dbName]
    );
    if (paymentStatusColumn.length === 0) {
      await pool.query(
        "ALTER TABLE payment_entries ADD COLUMN payment_status ENUM('unpaid', 'paid', 'partial', 'overdue') NULL"
      );
      await pool.query(`
        UPDATE payment_entries
        SET payment_status = CASE
          WHEN COALESCE(amount_paid, amount) >= COALESCE(total_amount, amount) AND COALESCE(total_amount, amount) > 0 THEN 'paid'
          WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE THEN 'overdue'
          WHEN COALESCE(amount_paid, amount) > 0 THEN 'partial'
          ELSE 'unpaid'
        END
      `);
      await pool.query(
        "ALTER TABLE payment_entries MODIFY COLUMN payment_status ENUM('unpaid', 'paid', 'partial', 'overdue') NOT NULL DEFAULT 'unpaid'"
      );
    }
    const [paymentDateColumn]: any = await pool.query(
      `SELECT IS_NULLABLE FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'payment_entries' AND COLUMN_NAME = 'payment_date'`,
      [dbName]
    );
    if (paymentDateColumn[0]?.IS_NULLABLE === 'NO') {
      await pool.query('ALTER TABLE payment_entries MODIFY COLUMN payment_date DATE NULL');
    }
    await pool.query(`
      UPDATE payment_entries
      SET invoice_number = COALESCE(NULLIF(invoice_number, ''), voucher_number),
          bill_id = COALESCE(NULLIF(bill_id, ''), invoice_number, voucher_number),
          invoice_date = COALESCE(invoice_date, payment_date),
          vendor_name = COALESCE(NULLIF(vendor_name, ''), party_name),
          total_amount = COALESCE(total_amount, amount),
          amount_paid = COALESCE(amount_paid, amount),
          due_amount = COALESCE(
            due_amount,
            GREATEST(COALESCE(total_amount, amount) - COALESCE(amount_paid, amount), 0)
          )
      WHERE invoice_number IS NULL
         OR invoice_date IS NULL
         OR vendor_name IS NULL
         OR total_amount IS NULL
         OR amount_paid IS NULL
         OR due_amount IS NULL
    `);

    // 4. Ensure Budget Plans table
    await pool.query(`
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
        adjustment ENUM('Yes', 'No') NOT NULL DEFAULT 'No',
        created_by INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [budgetBaselineColumn]: any = await pool.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'budget_plans'
         AND COLUMN_NAME = 'baseline_spent_amount'`,
      [dbName]
    );
    if (budgetBaselineColumn.length === 0) {
      await pool.query(
        'ALTER TABLE budget_plans ADD COLUMN baseline_spent_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00 AFTER allocated_amount'
      );
      await pool.query('UPDATE budget_plans SET baseline_spent_amount = spent_amount');
    }

    const [budgetDateColumn]: any = await pool.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'budget_plans'
         AND COLUMN_NAME = 'budget_date'`,
      [dbName]
    );
    if (budgetDateColumn.length === 0) {
      await pool.query(
        'ALTER TABLE budget_plans ADD COLUMN budget_date DATE NULL AFTER budget_code'
      );
      await pool.query('UPDATE budget_plans SET budget_date = DATE(created_at) WHERE budget_date IS NULL');
    }

    // Remove legacy workspace placeholder plan so its linked bills are not locked
    await pool.query("DELETE FROM budget_plans WHERE budget_code = 'VVK-MAIN-BUDGET'");

    await pool.query(`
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
    `);

    // 5. Ensure only the two required roles exist: Superadmin and Account Executive
    await pool.query(`
      INSERT INTO roles (id, name, description, permissions, is_system) VALUES
      (1, 'Superadmin', 'Full unrestricted administrative access across VVK Engineering Portal', '["*"]', TRUE),
      (2, 'Account Executive', 'Full access to Payments Entry, Pending Payments, Overdue Payments, Vendor Management, and Budget Planning (excludes Users, Add Users, and Role Management)', '["payments.view", "payments.create", "budget.view", "budget.edit"]', TRUE)
      ON DUPLICATE KEY UPDATE
        name = VALUES(name),
        description = VALUES(description),
        permissions = VALUES(permissions),
        is_system = VALUES(is_system);
    `);
    await pool.query('UPDATE users SET role_id = 2 WHERE role_id NOT IN (1, 2)');
    await pool.query('DELETE FROM roles WHERE id NOT IN (1, 2)');

    // 6. Ensure the default super admin and Account Executive user have working credentials.
    const [adminUsers]: any = await pool.query(
      'SELECT id, email, password_hash, role_id, status FROM users WHERE email IN (?, ?) OR username = ? LIMIT 1',
      ['admin@vvkengg.com', 'admin@vvk.com', 'admin']
    );
    const adminPasswordHash = await bcrypt.hash('admin123', 10);

    if (adminUsers.length === 0) {
      console.log('[VVK Engineering Database] Seeding default admin user (admin@vvkengg.com / admin123)...');
      await pool.query(`
        INSERT INTO users (id, user_code, name, email, username, password_hash, mobile, role_id, department, status)
        VALUES (1, 'VVK-USR-001', 'Praveen (Admin)', 'admin@vvkengg.com', 'admin', ?, '9876543210', 1, 'Executive', 'active')
      `, [adminPasswordHash]);
    } else {
      const needsAdminRepair =
        adminUsers[0].email !== 'admin@vvkengg.com'
        || adminUsers[0].role_id !== 1
        || adminUsers[0].status !== 'active'
        || !(await bcrypt.compare('admin123', adminUsers[0].password_hash));
      if (needsAdminRepair) {
        console.log('[VVK Engineering Database] Updating default admin user (admin@vvkengg.com / admin123)...');
        await pool.query(
          'UPDATE users SET email = ?, password_hash = ?, status = ?, role_id = ? WHERE id = ?',
          ['admin@vvkengg.com', adminPasswordHash, 'active', 1, adminUsers[0].id]
        );
      }
    }

    const [lekhaUsers]: any = await pool.query(
      'SELECT id, password_hash, role_id, status FROM users WHERE email = ? OR username = ? LIMIT 1',
      ['lekha@vvk.com', 'lekha']
    );
    const lekhaPasswordHash = await bcrypt.hash('lekha@1234', 10);

    if (lekhaUsers.length === 0) {
      console.log('[VVK Database] Seeding Account Executive user (lekha@vvk.com)...');
      await pool.query(`
        INSERT INTO users (user_code, name, email, username, password_hash, mobile, role_id, department, status)
        VALUES ('VVK-USR-002', 'Lekha', 'lekha@vvk.com', 'lekha', ?, NULL, 2, 'Accounts', 'active')
      `, [lekhaPasswordHash]);
    } else {
      const needsPasswordRepair = !(await bcrypt.compare('lekha@1234', lekhaUsers[0].password_hash));
      if (needsPasswordRepair || lekhaUsers[0].role_id !== 2 || lekhaUsers[0].status !== 'active') {
        await pool.query(
          'UPDATE users SET password_hash = ?, role_id = 2, status = ? WHERE id = ?',
          [lekhaPasswordHash, 'active', lekhaUsers[0].id]
        );
      }
    }

    // 7. Seed sample budget if empty
    const [budgets]: any = await pool.query('SELECT count(*) as count FROM budget_plans');
    if (budgets[0].count === 0) {
      console.log('[VVK Database] Seeding sample budget allocations...');
      await pool.query(`
        INSERT INTO budget_plans (id, budget_code, fiscal_year, department, category, allocated_amount, baseline_spent_amount, spent_amount, remaining_amount, period_type, status, notes, created_by) VALUES
        (1, 'VVK-BDG-2026-001', 'FY 2026-2027', 'Manufacturing & Assembly', 'Lithium Battery Cells & BMS Procurement', 5000000.00, 1850000.00, 1850000.00, 3150000.00, 'annual', 'active', 'Core solar battery assembly components', 1),
        (2, 'VVK-BDG-2026-002', 'FY 2026-2027', 'Operations & Logistics', 'Inverter Hardware & Solar Modules', 4000000.00, 1200000.00, 1200000.00, 2800000.00, 'annual', 'active', 'Distribution and logistics reserves', 1),
        (3, 'VVK-BDG-2026-003', 'FY 2026-2027', 'Marketing & Dealer Network', 'Regional Dealer Meet & Partner Onboarding', 1500000.00, 450000.00, 450000.00, 1050000.00, 'annual', 'active', 'Promotional campaigns and channel support', 1);
      `);
    }

    await seedLiveVendors(pool);

    console.log('[VVK Database] Initialization complete.');
  } catch (error) {
    console.error('[VVK Database] Initialization error:', error);
  }
}

export default pool;
