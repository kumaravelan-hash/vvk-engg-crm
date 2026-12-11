import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { query, execute } from '../db';
import pool from '../db';
import { requireAuth, requirePermission, AuthRequest } from '../auth';

const router = Router();

// Setup Multer for payment screenshot proof uploads
const uploadDir = path.resolve(process.cwd(), 'uploads/payments');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const prefix = req.path.includes('upload-bill') ? 'bill' : 'proof';
    cb(null, `${prefix}-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only images and PDF documents are allowed'));
    }
  },
});

interface InvoiceInput {
  invoiceNumber: string;
  billId?: string;
  billFileUrl?: string | null;
  invoiceDate: string;
  vendorName: string;
  vendorId?: number | null;
  totalAmount: number;
  amountPaid: number;
  gstRate?: number;
  gstType?: 'intra_state' | 'inter_state';
  paymentStatus?: 'unpaid' | 'paid' | 'partial' | 'overdue';
  dueDate?: string;
  paymentMode?: 'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'card';
  paymentDate?: string;
  rtgsDoneDate?: string | null;
  referenceNumber?: string | null;
  adjustment?: 'Yes' | 'No';
}

function normalizeAdjustment(value: unknown): 'Yes' | 'No' {
  return String(value ?? '').trim().toLowerCase() === 'yes' ? 'Yes' : 'No';
}

function defaultPaymentStatus(total: number, paid: number, dueDate?: string | null) {
  if (total > 0 && paid >= total) return 'paid';
  if (dueDate && String(dueDate).slice(0, 10) < new Date().toISOString().slice(0, 10)) return 'overdue';
  return paid > 0 ? 'partial' : 'unpaid';
}

function toYmdString(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const str = String(value).trim();
  if (!str) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function validateInvoice(input: InvoiceInput): string | null {
  if (!input || typeof input !== 'object') return 'Invoice details are required.';
  if (typeof input.invoiceNumber !== 'string' || typeof input.invoiceDate !== 'string'
    || typeof input.vendorName !== 'string'
    || !input.invoiceNumber.trim() || !input.invoiceDate || !input.vendorName.trim()) {
    return 'Invoice number, invoice date, and vendor name are required.';
  }
  const isValidDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!isValidDate(input.invoiceDate)) {
    return 'Invoice date must use YYYY-MM-DD format.';
  }
  if (input.dueDate && !isValidDate(input.dueDate)) {
    return 'Due date must use YYYY-MM-DD format.';
  }
  if (input.invoiceNumber.trim().length > 100 || input.vendorName.trim().length > 150) {
    return 'Invoice number or vendor name is too long.';
  }
  if ((input.billId !== undefined && (typeof input.billId !== 'string' || input.billId.trim().length > 100))
    || (input.billFileUrl !== undefined && input.billFileUrl !== null
      && (typeof input.billFileUrl !== 'string' || !input.billFileUrl.startsWith('/uploads/payments/')))) {
    return 'Bill ID is too long or the bill file reference is invalid.';
  }
  if (input.vendorId !== undefined && input.vendorId !== null
    && (!Number.isInteger(input.vendorId) || input.vendorId <= 0)) {
    return 'Select a valid vendor.';
  }
  if (input.gstRate !== undefined && (!Number.isFinite(input.gstRate) || input.gstRate < 0 || input.gstRate > 100)) {
    return 'GST rate must be between 0 and 100 percent.';
  }
  if (input.gstType && !['intra_state', 'inter_state'].includes(input.gstType)) {
    return 'Select a valid GST transaction type.';
  }
  if (input.paymentStatus && !['unpaid', 'paid', 'partial', 'overdue'].includes(input.paymentStatus)) {
    return 'Select a valid payment status.';
  }
  if (input.paymentMode && !['upi', 'bank_transfer', 'cash', 'cheque', 'card'].includes(input.paymentMode)) {
    return 'Select a valid payment mode.';
  }
  if (input.paymentDate && !isValidDate(input.paymentDate)) {
    return 'Payment date must use YYYY-MM-DD format.';
  }
  if (input.rtgsDoneDate && !isValidDate(input.rtgsDoneDate)) {
    return 'RTGS done date must use YYYY-MM-DD format.';
  }
  if (input.referenceNumber !== undefined && input.referenceNumber !== null) {
    if (typeof input.referenceNumber !== 'string' || input.referenceNumber.trim().length > 100) {
      return 'Reference number must be 100 characters or fewer.';
    }
  }
  if (!Number.isFinite(input.totalAmount) || input.totalAmount <= 0
    || !Number.isFinite(input.amountPaid) || input.amountPaid < 0
    || input.amountPaid > input.totalAmount || input.totalAmount > 9999999999.99) {
    return 'Total amount must be positive and amount paid must be between zero and the total amount.';
  }
  return null;
}

async function applyVendorName(input: InvoiceInput): Promise<string | null> {
  if (input.vendorId === undefined || input.vendorId === null) return null;
  const vendors = await query<any>('SELECT vendor_name FROM vendors WHERE id = ?', [input.vendorId]);
  if (vendors.length === 0) return 'The selected vendor no longer exists.';
  input.vendorName = vendors[0].vendor_name;
  return null;
}

function invoiceVoucher(invoiceDate: string): string {
  const datePart = invoiceDate.replace(/-/g, '').slice(0, 6);
  return `VVK-INV-${datePart}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function billIdFromVoucher(voucherNumber: string): string {
  return voucherNumber.replace('VVK-INV-', 'VVK-BILL-');
}

const handleFileUpload = (req: any, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }
    const fileUrl = `/uploads/payments/${req.file.filename}`;
    res.json({ success: true, url: fileUrl, filename: req.file.filename });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

router.post('/upload-proof', requireAuth, upload.single('file'), handleFileUpload);
router.post('/upload-bill', requireAuth, upload.single('file'), handleFileUpload);

interface PaymentFilterOptions {
  status?: unknown;
  vendor?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  adjustment?: unknown;
}

function buildPaymentFilterClause(
  filter: unknown,
  search: unknown,
  options: PaymentFilterOptions = {}
): { whereSql: string; params: any[] } {
  let whereSql = ' WHERE 1=1';
  const params: any[] = [];

  if (search && typeof search === 'string' && search.trim()) {
    whereSql += ` AND (
      p.invoice_number LIKE ?
      OR p.bill_id LIKE ?
      OR p.vendor_name LIKE ?
      OR p.party_name LIKE ?
      OR p.payment_reference LIKE ?
      OR p.voucher_number LIKE ?
      OR p.payment_mode LIKE ?
      OR p.payment_status LIKE ?
    )`;
    const s = `%${search.trim()}%`;
    params.push(s, s, s, s, s, s, s, s);
  }

  const outstandingExpr = `GREATEST(COALESCE(p.total_amount, p.amount) - COALESCE(p.amount_paid, p.amount), 0)`;

  if (filter === 'pending') {
    whereSql += ` AND p.payment_status <> 'paid' AND ${outstandingExpr} > 0 AND (p.due_date IS NULL OR DATE(p.due_date) >= CURDATE()) AND p.payment_status <> 'overdue'`;
  } else if (filter === 'overdue') {
    whereSql += ` AND p.payment_status <> 'paid' AND ${outstandingExpr} > 0 AND ((p.due_date IS NOT NULL AND DATE(p.due_date) < CURDATE()) OR p.payment_status = 'overdue')`;
  }

  const status = typeof options.status === 'string' ? options.status.trim().toLowerCase() : '';
  if (status === 'paid' || status === 'unpaid' || status === 'partial') {
    whereSql += ` AND p.payment_status = ?`;
    params.push(status);
  } else if (status === 'overdue') {
    whereSql += ` AND (p.payment_status = 'overdue' OR (p.payment_status <> 'paid' AND ${outstandingExpr} > 0 AND p.due_date IS NOT NULL AND DATE(p.due_date) < CURDATE()))`;
  }

  if (options.vendor && typeof options.vendor === 'string' && options.vendor.trim()) {
    whereSql += ` AND LOWER(TRIM(COALESCE(p.vendor_name, p.party_name, ''))) LIKE ?`;
    params.push(`%${options.vendor.trim().toLowerCase()}%`);
  }

  if (options.startDate && typeof options.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate.trim())) {
    whereSql += ` AND DATE(p.invoice_date) >= ?`;
    params.push(options.startDate.trim());
  }

  if (options.endDate && typeof options.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate.trim())) {
    whereSql += ` AND DATE(p.invoice_date) <= ?`;
    params.push(options.endDate.trim());
  }

  const adj = typeof options.adjustment === 'string' ? options.adjustment.trim().toLowerCase() : '';
  if (adj === 'yes' || adj === 'no') {
    whereSql += ` AND p.adjustment = ?`;
    params.push(adj === 'yes' ? 'Yes' : 'No');
  }

  return { whereSql, params };
}

// GET /api/payments/vendors (distinct vendor/supplier names across recorded invoices)
router.get('/vendors', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await query<{ vendor_name: string }>(`
      SELECT DISTINCT TRIM(COALESCE(vendor_name, party_name)) AS vendor_name
      FROM payment_entries
      WHERE TRIM(COALESCE(vendor_name, party_name, '')) <> ''
      ORDER BY vendor_name ASC
    `);
    res.json({ success: true, vendors: rows.map((row) => row.vendor_name) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payments/summary
router.get('/summary', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { filter, search, status, vendor, startDate, endDate } = req.query;
    const { whereSql, params } = buildPaymentFilterClause(filter, search, { status, vendor, startDate, endDate });
    const summaryRows = await query<any>(`
      SELECT
        coalesce(sum(coalesce(p.total_amount, p.amount)), 0) as total_amount,
        coalesce(sum(coalesce(p.amount_paid, p.amount)), 0) as paid_amount,
        coalesce(sum(greatest(coalesce(p.total_amount, p.amount) - coalesce(p.amount_paid, p.amount), 0)), 0) as due_amount,
        count(p.id) as total_entries
      FROM payment_entries p
      ${whereSql}
    `, params);

    const s = summaryRows[0] || {};
    res.json({
      success: true,
      summary: {
        totalAmount: Number(s.total_amount || 0),
        paidAmount: Number(s.paid_amount || 0),
        dueAmount: Number(s.due_amount || 0),
        totalEntries: Number(s.total_entries || 0),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payments
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { search, filter, status, vendor, startDate, endDate, adjustment } = req.query;
    const { whereSql, params } = buildPaymentFilterClause(filter, search, { status, vendor, startDate, endDate, adjustment });

    let sql = `
      SELECT
        p.*,
        DATEDIFF(p.due_date, CURDATE()) as days_until_due
      FROM payment_entries p
      ${whereSql}
    `;

    if (filter === 'pending' || filter === 'overdue') {
      sql += ` ORDER BY (p.due_date IS NULL) ASC, p.due_date ASC, GREATEST(COALESCE(p.total_amount, p.amount) - COALESCE(p.amount_paid, p.amount), 0) DESC, p.id DESC`;
    } else {
      sql += ` ORDER BY p.id DESC`;
    }

    const payments = await query<any>(sql, params);
    res.json({ success: true, payments });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payments/bulk
router.post('/bulk', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  const invoices = req.body?.invoices as InvoiceInput[];
  if (!Array.isArray(invoices) || invoices.length === 0 || invoices.length > 5000) {
    return res.status(400).json({ success: false, message: 'Upload between 1 and 5000 invoice rows at a time.' });
  }

  for (let index = 0; index < invoices.length; index += 1) {
    const invoice = invoices[index];
    const validationError = validateInvoice(invoice);
    if (validationError) {
      return res.status(400).json({ success: false, message: `CSV row ${index + 2}: ${validationError}` });
    }
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const invoice of invoices) {
      const paid = Number(invoice.amountPaid.toFixed(2));
      const total = Number(invoice.totalAmount.toFixed(2));
      const voucherNumber = invoiceVoucher(invoice.invoiceDate);
      const [matchingVendors]: any = await connection.execute(
        'SELECT id FROM vendors WHERE vendor_name = ? ORDER BY id ASC LIMIT 1',
        [invoice.vendorName.trim()]
      );
      const vendorId = matchingVendors[0]?.id ?? null;
      await connection.execute(
        `INSERT INTO payment_entries (
          voucher_number, company_name, invoice_number, bill_id, bill_file_url, invoice_date, vendor_name, vendor_id,
          total_amount, amount_paid, due_amount, due_date, gst_rate, client_type, party_name, payment_type,
          payment_mode, payment_status, gst_type, amount, payment_date, rtgs_done_date, payment_reference, status, created_by
        ) VALUES (?, 'VVK Engineering', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'vendor', ?, 'vendor_payment', ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          voucherNumber,
          invoice.invoiceNumber.trim(),
          billIdFromVoucher(voucherNumber),
          invoice.billFileUrl || null,
          invoice.invoiceDate,
          invoice.vendorName.trim(),
          vendorId,
          total,
          paid,
          Number(Math.max(0, total - paid).toFixed(2)),
          invoice.dueDate || null,
          invoice.gstRate ?? 0,
          invoice.vendorName.trim(),
          invoice.paymentMode || 'bank_transfer',
          invoice.paymentStatus || defaultPaymentStatus(total, paid, invoice.dueDate),
          invoice.gstType || 'intra_state',
          paid,
          invoice.paymentDate || invoice.rtgsDoneDate || null,
          invoice.rtgsDoneDate || null,
          invoice.referenceNumber?.trim().slice(0, 100) || null,
          req.user!.id,
        ]
      );
    }
    await connection.commit();
    res.status(201).json({ success: true, imported: invoices.length });
  } catch (error: any) {
    await connection.rollback();
    res.status(400).json({ success: false, message: error.message || 'Bulk invoice upload failed.' });
  } finally {
    connection.release();
  }
});

// POST /api/payments (Add Invoice)
router.post('/', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  try {
    const invoice: InvoiceInput = {
      invoiceNumber: req.body.invoiceNumber,
      billId: req.body.billId || req.body.invoiceNumber,
      billFileUrl: req.body.billFileUrl || null,
      invoiceDate: req.body.invoiceDate,
      vendorName: req.body.vendorName,
      vendorId: req.body.vendorId === undefined || req.body.vendorId === null || req.body.vendorId === ''
        ? null
        : Number(req.body.vendorId),
      totalAmount: Number(req.body.totalAmount),
      amountPaid: Number(req.body.amountPaid),
      gstRate: Number(req.body.gstRate ?? 0),
      gstType: req.body.gstType || 'intra_state',
      paymentStatus: req.body.paymentStatus,
      dueDate: req.body.dueDate || undefined,
      paymentMode: req.body.paymentMode || 'bank_transfer',
      paymentDate: req.body.paymentDate || req.body.rtgsDoneDate || undefined,
      rtgsDoneDate: req.body.rtgsDoneDate || null,
      referenceNumber: req.body.referenceNumber ?? null,
      adjustment: normalizeAdjustment(req.body.adjustment),
    };
    const validationError = validateInvoice(invoice);
    if (validationError) return res.status(400).json({ success: false, message: validationError });
    const vendorError = await applyVendorName(invoice);
    if (vendorError) return res.status(400).json({ success: false, message: vendorError });

    const existing = await query<any>(
      'SELECT id FROM payment_entries WHERE invoice_number = ? LIMIT 1',
      [invoice.invoiceNumber.trim()]
    );
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'An invoice with this number already exists.' });
    }

    const voucherNumber = invoiceVoucher(invoice.invoiceDate);
    const billId = billIdFromVoucher(voucherNumber);
    const result = await execute(
      `INSERT INTO payment_entries (
        voucher_number, company_name, invoice_number, bill_id, bill_file_url, invoice_date, vendor_name, vendor_id,
        total_amount, amount_paid, due_amount, due_date, gst_rate, client_type, party_name, payment_type,
        payment_mode, payment_status, gst_type, amount, payment_date, rtgs_done_date, payment_reference, adjustment, status, created_by
      ) VALUES (?, 'VVK Engineering', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'vendor', ?, 'vendor_payment', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        voucherNumber,
        invoice.invoiceNumber.trim(),
        billId,
        invoice.billFileUrl || null,
        invoice.invoiceDate,
        invoice.vendorName.trim(),
        invoice.vendorId,
        Number(invoice.totalAmount.toFixed(2)),
        Number(invoice.amountPaid.toFixed(2)),
        Number(Math.max(0, invoice.totalAmount - invoice.amountPaid).toFixed(2)),
        invoice.dueDate || null,
        invoice.gstRate ?? 0,
        invoice.vendorName.trim(),
        invoice.paymentMode || 'bank_transfer',
        invoice.paymentStatus || defaultPaymentStatus(invoice.totalAmount, invoice.amountPaid, invoice.dueDate),
        invoice.gstType || 'intra_state',
        Number(invoice.amountPaid.toFixed(2)),
        invoice.paymentDate || invoice.rtgsDoneDate || null,
        invoice.rtgsDoneDate || null,
        invoice.referenceNumber?.trim() || null,
        invoice.adjustment || 'No',
        req.user!.id,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Invoice recorded successfully',
      paymentId: result.insertId,
      voucherNumber,
      billId,
    });
  } catch (error: any) {
    console.error('[Payment API] Create error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/payments/:id
router.put('/:id', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  try {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid invoice ID.' });
    }
    const existing = await query<any>('SELECT * FROM payment_entries WHERE id = ?', [paymentId]);

    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Payment entry not found' });
    }

    const current = existing[0];
    const resolvedDueDate = req.body.dueDate !== undefined
      ? toYmdString(req.body.dueDate)
      : toYmdString(current.due_date);
    const resolvedRtgsDate = req.body.rtgsDoneDate !== undefined
      ? (toYmdString(req.body.rtgsDoneDate) ?? null)
      : (toYmdString(current.rtgs_done_date) ?? null);
    const resolvedPaymentDate = req.body.paymentDate !== undefined
      ? toYmdString(req.body.paymentDate)
      : (toYmdString(current.payment_date) ?? toYmdString(req.body.rtgsDoneDate));

    const invoice: InvoiceInput = {
      invoiceNumber: req.body.invoiceNumber ?? current.invoice_number,
      billId: req.body.billId ?? current.bill_id ?? current.invoice_number,
      billFileUrl: req.body.billFileUrl !== undefined ? req.body.billFileUrl : current.bill_file_url,
      invoiceDate: toYmdString(req.body.invoiceDate ?? current.invoice_date) || '',
      vendorName: req.body.vendorName ?? current.vendor_name ?? current.party_name,
      vendorId: req.body.vendorId === undefined
        ? (current.vendor_id === null ? null : Number(current.vendor_id))
        : req.body.vendorId === null || req.body.vendorId === ''
          ? null
          : Number(req.body.vendorId),
      totalAmount: Number(req.body.totalAmount ?? current.total_amount ?? current.amount),
      amountPaid: Number(req.body.amountPaid ?? current.amount_paid ?? current.amount),
      gstRate: Number(req.body.gstRate ?? current.gst_rate ?? 0),
      gstType: req.body.gstType ?? current.gst_type ?? 'intra_state',
      paymentStatus: req.body.paymentStatus ?? current.payment_status
        ?? defaultPaymentStatus(Number(current.total_amount ?? current.amount), Number(current.amount_paid ?? current.amount), resolvedDueDate),
      dueDate: resolvedDueDate,
      paymentMode: req.body.paymentMode ?? current.payment_mode ?? 'bank_transfer',
      paymentDate: resolvedPaymentDate,
      rtgsDoneDate: resolvedRtgsDate,
      referenceNumber: req.body.referenceNumber !== undefined ? (req.body.referenceNumber ?? null) : (current.payment_reference ?? null),
      adjustment: normalizeAdjustment(req.body.adjustment !== undefined ? req.body.adjustment : current.adjustment),
    };
    const validationError = validateInvoice(invoice);
    if (validationError) return res.status(400).json({ success: false, message: validationError });
    const vendorError = await applyVendorName(invoice);
    if (vendorError) return res.status(400).json({ success: false, message: vendorError });

    if (invoice.invoiceNumber.trim() !== String(current.invoice_number || '').trim()) {
      const duplicate = await query<any>(
        'SELECT id FROM payment_entries WHERE invoice_number = ? AND id <> ? LIMIT 1',
        [invoice.invoiceNumber.trim(), paymentId]
      );
      if (duplicate.length) {
        return res.status(409).json({ success: false, message: 'An invoice with this number already exists.' });
      }
    }

    await execute(
      `UPDATE payment_entries SET
        invoice_number = ?,
        bill_id = ?,
        bill_file_url = ?,
        invoice_date = ?,
        vendor_name = ?,
        vendor_id = ?,
        total_amount = ?,
        amount_paid = ?,
        due_amount = ?,
        due_date = ?,
        gst_rate = ?,
        gst_type = ?,
        payment_mode = ?,
        payment_status = ?,
        party_name = ?,
        amount = ?,
        payment_date = ?,
        rtgs_done_date = ?,
        payment_reference = ?,
        adjustment = ?,
        company_name = 'VVK Engineering'
      WHERE id = ?`,
      [
        invoice.invoiceNumber.trim(),
        invoice.billId?.trim() || invoice.invoiceNumber.trim(),
        invoice.billFileUrl || null,
        invoice.invoiceDate,
        invoice.vendorName.trim(),
        invoice.vendorId,
        Number(invoice.totalAmount.toFixed(2)),
        Number(invoice.amountPaid.toFixed(2)),
        Number(Math.max(0, invoice.totalAmount - invoice.amountPaid).toFixed(2)),
        invoice.dueDate || null,
        invoice.gstRate ?? 0,
        invoice.gstType || 'intra_state',
        invoice.paymentMode || 'bank_transfer',
        invoice.paymentStatus || defaultPaymentStatus(invoice.totalAmount, invoice.amountPaid, invoice.dueDate),
        invoice.vendorName.trim(),
        Number(invoice.amountPaid.toFixed(2)),
        invoice.paymentDate || invoice.rtgsDoneDate || null,
        invoice.rtgsDoneDate || null,
        invoice.referenceNumber?.trim() || null,
        invoice.adjustment || 'No',
        paymentId,
      ]
    );

    res.json({ success: true, message: 'Invoice updated successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/:id', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  try {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid invoice ID.' });
    }
    const result = await execute('DELETE FROM payment_entries WHERE id = ?', [paymentId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' });
    }
    res.json({ success: true, message: 'Invoice deleted successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
