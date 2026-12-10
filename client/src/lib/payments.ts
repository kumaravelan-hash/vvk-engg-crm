export interface PaymentItem {
  id: number;
  voucher_number: string;
  invoice_number: string;
  bill_id: string;
  bill_file_url: string | null;
  invoice_date: string;
  vendor_name: string;
  vendor_id: number | null;
  total_amount: string;
  amount_paid: string;
  due_amount: string;
  due_date: string | null;
  gst_rate: string;
  gst_type: 'intra_state' | 'inter_state';
  payment_mode: 'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'card';
  payment_date: string | null;
  rtgs_done_date: string | null;
  payment_reference: string | null;
  payment_status: 'unpaid' | 'paid' | 'partial' | 'overdue';
  days_until_due?: number | null;
}

export interface SummaryData {
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  totalEntries: number;
}

export type DuePriorityLevel = 'critical' | 'high' | 'medium' | 'normal' | 'none';

export interface DuePriorityInfo {
  level: DuePriorityLevel;
  label: string;
  detail: string;
  badgeClass: string;
  daysLeft: number | null;
}

export function formatINR(value: number | string): string {
  return `₹${(Number(value) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Format YYYY-MM-DD (or ISO timestamp) dates as DD-MM-YYYY for table and export display. */
export function formatDisplayDate(rawDate?: string | null): string {
  if (!rawDate) return '—';
  const ymd = rawDate.slice(0, 10);
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return ymd || '—';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function getDaysUntilDue(payment: Pick<PaymentItem, 'due_date' | 'days_until_due'>): number | null {
  if (typeof payment.days_until_due === 'number' && Number.isFinite(payment.days_until_due)) {
    return payment.days_until_due;
  }
  if (!payment.due_date) return null;
  const due = new Date(`${payment.due_date.slice(0, 10)}T00:00:00`);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDuePriority(payment: Pick<PaymentItem, 'due_date' | 'days_until_due'>): DuePriorityInfo {
  const daysLeft = getDaysUntilDue(payment);

  if (daysLeft === null) {
    return {
      level: 'none',
      label: 'No Due Date',
      detail: 'Unscheduled',
      badgeClass: 'bg-slate-100 text-slate-600 border border-slate-200',
      daysLeft: null,
    };
  }

  if (daysLeft <= 0) {
    return {
      level: 'critical',
      label: 'Critical',
      detail: 'Due Today',
      badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
      daysLeft,
    };
  }

  if (daysLeft <= 3) {
    return {
      level: 'high',
      label: 'High',
      detail: `${daysLeft}d left`,
      badgeClass: 'bg-orange-50 text-orange-700 border border-orange-200',
      daysLeft,
    };
  }

  if (daysLeft <= 7) {
    return {
      level: 'medium',
      label: 'Medium',
      detail: `${daysLeft}d left`,
      badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
      daysLeft,
    };
  }

  return {
    level: 'normal',
    label: 'Normal',
    detail: `${daysLeft}d left`,
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    daysLeft,
  };
}

export function getOverdueInfo(payment: Pick<PaymentItem, 'due_date' | 'days_until_due'>) {
  const daysLeft = getDaysUntilDue(payment);
  const daysOverdue = daysLeft !== null && daysLeft < 0 ? Math.abs(daysLeft) : 0;

  if (daysOverdue >= 30) {
    return {
      daysOverdue,
      label: `${daysOverdue}d overdue`,
      severity: 'Critical' as const,
      badgeClass: 'bg-rose-100 text-rose-800 border border-rose-300',
    };
  }

  if (daysOverdue >= 8) {
    return {
      daysOverdue,
      label: `${daysOverdue}d overdue`,
      severity: 'High' as const,
      badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
    };
  }

  if (daysOverdue >= 1) {
    return {
      daysOverdue,
      label: `${daysOverdue}d overdue`,
      severity: 'Overdue' as const,
      badgeClass: 'bg-orange-50 text-orange-700 border border-orange-200',
    };
  }

  return {
    daysOverdue: 0,
    label: 'Overdue',
    severity: 'Overdue' as const,
    badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
  };
}
