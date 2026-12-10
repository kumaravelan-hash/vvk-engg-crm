import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Search,
  FileText,
  IndianRupee,
  AlertCircle,
  CalendarClock,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  DuePriorityLevel,
  formatDisplayDate,
  formatINR,
  getDuePriority,
  PaymentItem,
  SummaryData,
} from '../lib/payments';
import { RecordPaymentModal } from '../components/RecordPaymentModal';

type PriorityFilter = 'all' | DuePriorityLevel;

export default function PendingPaymentsPage() {
  const { hasPermission } = useAuth();
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [summary, setSummary] = useState<SummaryData>({
    totalAmount: 0,
    paidAmount: 0,
    dueAmount: 0,
    totalEntries: 0,
  });
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentItem | null>(null);

  const fetchPendingPayments = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const queryParams = new URLSearchParams({ filter: 'pending' });
      if (search.trim()) queryParams.set('search', search.trim());

      const [paymentsRes, summaryRes] = await Promise.all([
        apiRequest<{ success: boolean; payments: PaymentItem[] }>(
          `/payments?${queryParams.toString()}`
        ),
        apiRequest<{ success: boolean; summary: SummaryData }>(
          `/payments/summary?${queryParams.toString()}`
        ),
      ]);

      if (paymentsRes.success) setPayments(paymentsRes.payments);
      if (summaryRes.success) setSummary(summaryRes.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pending payments.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPendingPayments();
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const enrichedPayments = useMemo(
    () =>
      payments.map((payment) => ({
        payment,
        priority: getDuePriority(payment),
      })),
    [payments]
  );

  const priorityStats = useMemo(() => {
    const stats = {
      criticalCount: 0,
      criticalDue: 0,
      highCount: 0,
      highDue: 0,
      weekCount: 0,
      weekDue: 0,
    };

    for (const { payment, priority } of enrichedPayments) {
      const due = Math.max(
        0,
        (Number(payment.total_amount) || 0) - (Number(payment.amount_paid) || 0)
      );
      if (priority.level === 'critical') {
        stats.criticalCount += 1;
        stats.criticalDue += due;
      } else if (priority.level === 'high') {
        stats.highCount += 1;
        stats.highDue += due;
      }
      if (priority.daysLeft !== null && priority.daysLeft <= 7) {
        stats.weekCount += 1;
        stats.weekDue += due;
      }
    }
    return stats;
  }, [enrichedPayments]);

  const visiblePayments = useMemo(() => {
    if (priorityFilter === 'all') return enrichedPayments;
    return enrichedPayments.filter(({ priority }) => priority.level === priorityFilter);
  }, [enrichedPayments, priorityFilter]);

  const filterButtons: { key: PriorityFilter; label: string }[] = [
    { key: 'all', label: 'All Priorities' },
    { key: 'critical', label: 'Due Today' },
    { key: 'high', label: 'High (≤ 3d)' },
    { key: 'medium', label: 'Medium (4–7d)' },
    { key: 'normal', label: 'Normal (> 7d)' },
    { key: 'none', label: 'No Due Date' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Clock className="h-7 w-7 text-vvk-700" />
            Pending Payments
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Upcoming unpaid and partially paid invoices ordered by due date priority.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl bg-vvk-50 border border-vvk-200 px-3.5 py-2 text-xs font-bold text-vvk-700">
          <CalendarClock className="h-4 w-4" />
          Sorted by earliest due date first
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            Total Pending Due
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900">
            {formatINR(summary.dueAmount)}
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            {summary.totalEntries} pending invoice{summary.totalEntries === 1 ? '' : 's'}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">
            Critical (Due Today)
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-rose-600">
            {formatINR(priorityStats.criticalDue)}
          </div>
          <div className="text-[11px] text-rose-600 font-medium">
            {priorityStats.criticalCount} invoice{priorityStats.criticalCount === 1 ? '' : 's'} due today
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-orange-600 uppercase tracking-wider">
            High Priority (≤ 3 Days)
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-orange-600">
            {formatINR(priorityStats.highDue)}
          </div>
          <div className="text-[11px] text-orange-600 font-medium">
            {priorityStats.highCount} invoice{priorityStats.highCount === 1 ? '' : 's'} due soon
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-amber-600 uppercase tracking-wider">
            Due Within 7 Days
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-amber-600">
            {formatINR(priorityStats.weekDue)}
          </div>
          <div className="text-[11px] text-amber-600 font-medium">
            {priorityStats.weekCount} invoice{priorityStats.weekCount === 1 ? '' : 's'} this week
          </div>
        </div>
      </div>

      {/* Search & Priority Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by invoice number, bill ID, or vendor..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white text-slate-900 font-medium"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => setPriorityFilter(btn.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                priorityFilter === btn.key
                  ? 'bg-vvk-700 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm rounded-2xl flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 tracking-wider">
              <tr>
                <th className="py-3 px-3 text-center w-10">#</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Invoice Date</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Invoice Number</th>
                <th className="py-3 px-4">Bill ID</th>
                <th className="py-3 px-4">Vendor Name</th>
                <th className="py-3 px-4 text-right">Total Amount</th>
                <th className="py-3 px-4 text-right">Amount Paid</th>
                <th className="py-3 px-4 text-right">Due Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Bill</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-slate-400">
                    Loading pending payments...
                  </td>
                </tr>
              ) : visiblePayments.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-400">
                    No pending payments found for the selected filter.
                  </td>
                </tr>
              ) : (
                visiblePayments.map(({ payment, priority }, idx) => (
                  <tr key={payment.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3 text-center text-slate-400 font-mono text-xs">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${priority.badgeClass}`}
                      >
                        <span>{priority.label}</span>
                        <span className="opacity-75">· {priority.detail}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(payment.invoice_date)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 font-semibold whitespace-nowrap">
                      {formatDisplayDate(payment.due_date)}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-vvk-700 whitespace-nowrap">
                      {payment.invoice_number}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {payment.bill_id}
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      {payment.vendor_name}
                    </td>
                    <td className="py-3 px-4 text-right font-bold whitespace-nowrap">
                      {formatINR(payment.total_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-600 whitespace-nowrap">
                      {formatINR(payment.amount_paid)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-amber-600 whitespace-nowrap">
                      {formatINR(payment.due_amount)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${
                          payment.payment_status === 'partial'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {payment.payment_status === 'partial' ? 'Partial' : 'Unpaid'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {payment.bill_file_url ? (
                        <a
                          href={payment.bill_file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-vvk-700 font-semibold hover:underline"
                        >
                          <FileText className="h-4 w-4" /> Open
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {hasPermission('payments.create') && (
                        <button
                          type="button"
                          onClick={() => setSelectedPayment(payment)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-vvk-50 hover:bg-vvk-100 text-vvk-700 font-bold text-xs transition-colors"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Pay
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedPayment && (
        <RecordPaymentModal
          payment={selectedPayment}
          onClose={() => setSelectedPayment(null)}
          onSaved={fetchPendingPayments}
        />
      )}
    </div>
  );
}
