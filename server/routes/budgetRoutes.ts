import { Router, Response } from 'express';
import crypto from 'crypto';
import pool, { query } from '../db';
import { requireAuth, requirePermission, AuthRequest } from '../auth';

const router = Router();

class BudgetRequestError extends Error {
  constructor(message: string, public statusCode = 400) {
    super(message);
  }
}

function parsePaymentIds(value: unknown): number[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new BudgetRequestError('Select valid pending payment bills.');
  const ids = value.map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0) || new Set(ids).size !== ids.length) {
    throw new BudgetRequestError('Bill selection contains invalid or duplicate entries.');
  }
  return ids;
}

function parseAllocatedBudget(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99) {
    throw new BudgetRequestError('Total Allocated Budget must be greater than zero.');
  }
  return Number(amount.toFixed(2));
}

function parseBudgetDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BudgetRequestError('Select a valid budget date (YYYY-MM-DD).');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BudgetRequestError('Select a valid budget date.');
  }
  return value;
}

function invoiceIdsClause(ids: number[]) {
  return ids.map(() => '?').join(', ');
}

function fiscalYearLabel(dateStr: string) {
  const date = new Date(`${dateStr}T00:00:00`);
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `FY ${startYear}-${startYear + 1}`;
}

async function loadSelectedPendingBills(connection: any, paymentIds: number[], budgetId?: number) {
  if (paymentIds.length === 0) return [];
  const clause = invoiceIdsClause(paymentIds);
  const [rows]: any = await connection.execute(
    `SELECT p.id,
            COALESCE(NULLIF(p.bill_id, ''), p.invoice_number) AS bill_number,
            p.invoice_number,
            COALESCE(NULLIF(p.vendor_name, ''), p.party_name) AS vendor_name,
            COALESCE(p.invoice_date, DATE(p.created_at)) AS bill_date,
            COALESCE(p.total_amount, p.amount) AS total_amount,
            COALESCE(p.amount_paid, p.amount) AS amount_paid,
            GREATEST(COALESCE(p.total_amount, p.amount) - COALESCE(p.amount_paid, p.amount), 0) AS bill_amount
     FROM payment_entries p
     WHERE p.id IN (${clause})`,
    paymentIds
  );

  if (rows.length !== paymentIds.length) {
    throw new BudgetRequestError('One or more selected pending bills no longer exist.', 409);
  }

  let linkSql = `SELECT payment_id FROM budget_plan_bills WHERE payment_id IN (${clause})`;
  const linkParams: number[] = [...paymentIds];
  if (budgetId !== undefined) {
    linkSql += ' AND budget_plan_id <> ?';
    linkParams.push(budgetId);
  }
  const [existingLinks]: any = await connection.execute(linkSql, linkParams);
  if (existingLinks.length > 0) {
    throw new BudgetRequestError('One or more selected bills are already allocated to another budget.', 409);
  }

  return rows;
}

async function insertBudgetBills(connection: any, budgetId: number, bills: any[]) {
  for (const bill of bills) {
    await connection.execute(
      `INSERT INTO budget_plan_bills (
        budget_plan_id, payment_id, invoice_number, vendor_name, total_amount, amount_paid, due_amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        budgetId,
        bill.id,
        bill.invoice_number || bill.bill_number,
        bill.vendor_name || 'Unknown',
        Number(Number(bill.total_amount || 0).toFixed(2)),
        Number(Number(bill.amount_paid || 0).toFixed(2)),
        Number(Number(bill.bill_amount || 0).toFixed(2)),
      ]
    );
  }
}

function reportError(res: Response, error: any, action: string) {
  if (error instanceof BudgetRequestError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  if (error?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ success: false, message: 'A selected bill is already allocated to another budget.' });
  }
  console.error(`[Budget API] ${action} error:`, error);
  return res.status(500).json({ success: false, message: 'Unable to process budget request.' });
}

// GET /api/budgets/pending-bills - Fetch existing bills directly from Pending Payments
router.get('/pending-bills', requireAuth, async (req: AuthRequest, res: Response) => {
  const budgetId = req.query.budgetId === undefined ? 0 : Number(req.query.budgetId);
  if (!Number.isInteger(budgetId) || budgetId < 0) {
    return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
  }

  try {
    await pool.execute("DELETE FROM budget_plans WHERE budget_code = 'VVK-MAIN-BUDGET'");

    const bills = await query<any>(
      `SELECT p.id,
              COALESCE(NULLIF(p.bill_id, ''), p.invoice_number) AS bill_number,
              p.invoice_number,
              COALESCE(NULLIF(p.vendor_name, ''), p.party_name) AS vendor_name,
              COALESCE(p.invoice_date, DATE(p.created_at)) AS bill_date,
              p.due_date,
              GREATEST(COALESCE(p.total_amount, p.amount) - COALESCE(p.amount_paid, p.amount), 0) AS bill_amount,
              (
                SELECT bp.budget_code
                FROM budget_plan_bills assigned
                INNER JOIN budget_plans bp ON bp.id = assigned.budget_plan_id
                WHERE assigned.payment_id = p.id
                  AND bp.id <> ?
                  AND bp.budget_code <> 'VVK-MAIN-BUDGET'
                LIMIT 1
              ) AS allocated_budget_code
       FROM payment_entries p
       WHERE p.payment_status <> 'paid'
         AND GREATEST(COALESCE(p.total_amount, p.amount) - COALESCE(p.amount_paid, p.amount), 0) > 0
         AND (p.due_date IS NULL OR DATE(p.due_date) >= CURDATE())
         AND p.payment_status <> 'overdue'
       ORDER BY (p.due_date IS NULL) ASC, p.due_date ASC, p.id DESC`,
      [budgetId]
    );

    res.json({
      success: true,
      bills: bills.map((bill) => ({
        id: Number(bill.id),
        bill_number: bill.bill_number || bill.invoice_number || `BILL-${bill.id}`,
        invoice_number: bill.invoice_number || bill.bill_number || `BILL-${bill.id}`,
        vendor_name: bill.vendor_name || 'Unknown',
        bill_date: bill.bill_date ? String(bill.bill_date).slice(0, 10) : null,
        due_date: bill.due_date ? String(bill.due_date).slice(0, 10) : null,
        bill_amount: Number(Number(bill.bill_amount || 0).toFixed(2)),
        is_allocated: Boolean(bill.allocated_budget_code),
        allocated_budget_code: bill.allocated_budget_code || null,
      })),
    });
  } catch (error: any) {
    return reportError(res, error, 'Pending bills');
  }
});

// GET /api/budgets - List all saved budget records
router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const budgets = await query<any>(
      `SELECT b.id, b.budget_code, COALESCE(b.budget_date, DATE(b.created_at)) AS budget_date,
              b.allocated_amount, b.created_at
       FROM budget_plans b
       WHERE b.budget_code <> 'VVK-MAIN-BUDGET'
       ORDER BY COALESCE(b.budget_date, DATE(b.created_at)) DESC, b.id DESC`
    );

    const budgetIds = budgets.map((b) => Number(b.id));
    let bills: any[] = [];
    if (budgetIds.length > 0) {
      bills = await query<any>(
        `SELECT l.id, l.budget_plan_id, l.payment_id,
                COALESCE(NULLIF(p.bill_id, ''), NULLIF(p.invoice_number, ''), l.invoice_number) AS bill_number,
                COALESCE(NULLIF(p.invoice_number, ''), l.invoice_number) AS invoice_number,
                COALESCE(NULLIF(p.vendor_name, ''), NULLIF(p.party_name, ''), l.vendor_name) AS vendor_name,
                COALESCE(p.invoice_date, DATE(l.created_at)) AS bill_date,
                CASE
                  WHEN p.id IS NULL THEN l.due_amount
                  ELSE GREATEST(COALESCE(p.total_amount, p.amount, l.total_amount) - COALESCE(p.amount_paid, p.amount, l.amount_paid), 0)
                END AS bill_amount
         FROM budget_plan_bills l
         LEFT JOIN payment_entries p ON p.id = l.payment_id
         WHERE l.budget_plan_id IN (${invoiceIdsClause(budgetIds)})
         ORDER BY l.id ASC`,
        budgetIds
      );
    }

    const billsByBudget = new Map<number, any[]>();
    for (const bill of bills) {
      const list = billsByBudget.get(Number(bill.budget_plan_id)) || [];
      list.push({
        id: Number(bill.id),
        payment_id: bill.payment_id === null ? null : Number(bill.payment_id),
        bill_number: bill.bill_number,
        invoice_number: bill.invoice_number,
        vendor_name: bill.vendor_name,
        bill_date: bill.bill_date ? String(bill.bill_date).slice(0, 10) : null,
        bill_amount: Number(Number(bill.bill_amount || 0).toFixed(2)),
      });
      billsByBudget.set(Number(bill.budget_plan_id), list);
    }

    res.json({
      success: true,
      budgets: budgets.map((budget) => {
        const planBills = billsByBudget.get(Number(budget.id)) || [];
        const allocatedBudget = Number(Number(budget.allocated_amount || 0).toFixed(2));
        const utilizedAmount = Number(
          planBills.reduce((sum, bill) => sum + bill.bill_amount, 0).toFixed(2)
        );
        const pendingBudget = Number((allocatedBudget - utilizedAmount).toFixed(2));
        const utilizationRate =
          allocatedBudget > 0 ? Number(((utilizedAmount / allocatedBudget) * 100).toFixed(2)) : 0;

        return {
          id: Number(budget.id),
          budget_code: budget.budget_code,
          budget_date: budget.budget_date ? String(budget.budget_date).slice(0, 10) : null,
          allocated_amount: allocatedBudget,
          total_bills: planBills.length,
          utilized_amount: utilizedAmount,
          pending_budget: pendingBudget,
          utilization_rate: utilizationRate,
          bills: planBills,
        };
      }),
    });
  } catch (error: any) {
    return reportError(res, error, 'List budgets');
  }
});

// POST /api/budgets - Create new budget record
router.post('/', requireAuth, requirePermission('budget.edit'), async (req: AuthRequest, res: Response) => {
  let connection: any;
  try {
    const budgetDate = parseBudgetDate(req.body?.budgetDate);
    const allocatedAmount = parseAllocatedBudget(req.body?.allocatedAmount);
    const paymentIds = parsePaymentIds(req.body?.paymentIds);

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const bills = await loadSelectedPendingBills(connection, paymentIds);
    const utilizedAmount = Number(
      bills.reduce((sum, bill) => sum + Number(bill.bill_amount || 0), 0).toFixed(2)
    );
    const pendingBudget = Number((allocatedAmount - utilizedAmount).toFixed(2));
    const budgetCode = `VVK-BDG-${budgetDate.slice(0, 4)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const [result]: any = await connection.execute(
      `INSERT INTO budget_plans (
        budget_code, budget_date, fiscal_year, department, category, allocated_amount,
        baseline_spent_amount, spent_amount, remaining_amount, period_type, status, notes, created_by
      ) VALUES (?, ?, ?, 'General', 'Budget Allocation', ?, 0.00, ?, ?, 'annual', 'active', NULL, ?)`,
      [
        budgetCode,
        budgetDate,
        fiscalYearLabel(budgetDate),
        allocatedAmount,
        utilizedAmount,
        pendingBudget,
        req.user!.id,
      ]
    );

    const budgetId = Number(result.insertId);
    await insertBudgetBills(connection, budgetId, bills);
    await connection.commit();

    res.status(201).json({ success: true, budgetId, budgetCode });
  } catch (error: any) {
    if (connection) await connection.rollback();
    return reportError(res, error, 'Create budget');
  } finally {
    connection?.release();
  }
});

// PUT /api/budgets/:id - Update budget record
router.put('/:id', requireAuth, requirePermission('budget.edit'), async (req: AuthRequest, res: Response) => {
  const budgetId = Number(req.params.id);
  if (!Number.isInteger(budgetId) || budgetId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
  }

  let connection: any;
  try {
    const budgetDate = parseBudgetDate(req.body?.budgetDate);
    const allocatedAmount = parseAllocatedBudget(req.body?.allocatedAmount);
    const paymentIds = parsePaymentIds(req.body?.paymentIds);

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [plans]: any = await connection.execute('SELECT id FROM budget_plans WHERE id = ?', [budgetId]);
    if (plans.length === 0) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Budget record not found.' });
    }

    const bills = await loadSelectedPendingBills(connection, paymentIds, budgetId);
    await connection.execute('DELETE FROM budget_plan_bills WHERE budget_plan_id = ?', [budgetId]);
    await insertBudgetBills(connection, budgetId, bills);

    const utilizedAmount = Number(
      bills.reduce((sum, bill) => sum + Number(bill.bill_amount || 0), 0).toFixed(2)
    );
    const pendingBudget = Number((allocatedAmount - utilizedAmount).toFixed(2));

    await connection.execute(
      `UPDATE budget_plans
       SET budget_date = ?, allocated_amount = ?, spent_amount = ?, remaining_amount = ?
       WHERE id = ?`,
      [budgetDate, allocatedAmount, utilizedAmount, pendingBudget, budgetId]
    );

    await connection.commit();
    res.json({ success: true, message: 'Budget updated successfully.' });
  } catch (error: any) {
    if (connection) await connection.rollback();
    return reportError(res, error, 'Update budget');
  } finally {
    connection?.release();
  }
});

// DELETE /api/budgets/:id - Delete budget record without deleting Pending Payments bills
router.delete('/:id', requireAuth, requirePermission('budget.edit'), async (req: AuthRequest, res: Response) => {
  const budgetId = Number(req.params.id);
  if (!Number.isInteger(budgetId) || budgetId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid budget ID.' });
  }

  try {
    const [existing] = await query<any>('SELECT id FROM budget_plans WHERE id = ?', [budgetId]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Budget record not found.' });
    }
    await pool.execute('DELETE FROM budget_plans WHERE id = ?', [budgetId]);
    res.json({ success: true, message: 'Budget deleted successfully.' });
  } catch (error: any) {
    return reportError(res, error, 'Delete budget');
  }
});

export default router;
