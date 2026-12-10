import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Search,
  FileText,
  IndianRupee,
  AlertCircle,
  CalendarX2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  formatDisplayDate,
  formatINR,
  getOverdueInfo,
  PaymentItem,
  SummaryData,
} from '../lib/payments';
import { RecordPaymentModal } from '../components/RecordPaymentModal';

type OverdueBucket = 'all' | 'critical_30' | 'high_8_29' | 'recent_1_7';

export default function OverduePaymentsPage() {
  const { hasPermission } = useAuth();
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [summary, setSummary] = useState<SummaryData>({
    totalAmount: 0,
    paidAmount: 0,
    dueAmount: 0,
    totalEntries: 0,
  });
  const [search, setSearch] = useState('');
  const [bucketFilter, setBucketFilter] = useState<OverdueBucket>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentItem | null>(null);

  const fetchOverduePayments = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const queryParams = new URLSearchParams({ filter: 'overdue' });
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
      setError(err instanceof Error ? err.message : 'Failed to load overdue payments.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOverduePayments();
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const enrichedPayments = useMemo(
    () =>
      payments.map((payment) => ({
        payment,
        overdue: getOverdueInfo(payment),
      })),
    [payments]
  );

  const overdueStats = useMemo(() => {
    let criticalCount = 0;
    let criticalDue = 0;
    let maxDaysOverdue = 0;

    for (const { payment, overdue } of enrichedPayments) {
      const due = Math.max(
        0,
        (Number(payment.total_amount) || 0) - (Number(payment.amount_paid) || 0)
      );
      if (overdue.daysOverdue >= 30) {
        criticalCount += 1;
        criticalDue += due;
      }
      if (overdue.daysOverdue > maxDaysOverdue) {
        maxDaysOverdue = overdue.daysOverdue;
      }
    }

    return { criticalCount, criticalDue, maxDaysOverdue };
  }, [enrichedPayments]);

  const visiblePayments = useMemo(() => {
    if (bucketFilter === 'all') return enrichedPayments;
    return enrichedPayments.filter(({ overdue }) => {
      if (bucketFilter === 'critical_30') return overdue.daysOverdue >= 30;
      if (bucketFilter === 'high_8_29') return overdue.daysOverdue >= 8 && overdue.daysOverdue < 30;
      return overdue.daysOverdue < 8;
    });
  }, [enrichedPayments, bucketFilter]);

  const filterButtons: { key: OverdueBucket; label: string }[] = [
    { key: 'all', label: 'All Overdue' },
    { key: 'critical_30', label: '30+ Days' },
    { key: 'high_8_29', label: '8–29 Days' },
    { key: 'recent_1_7', label: '1–7 Days' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="h-7 w-7 text-rose-600" />
            Overdue Payments
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Invoices that have crossed their due date with an outstanding balance.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-bold text-rose-700">
          <CalendarX2 className="h-4 w-4" />
          Sorted by oldest due date first
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-rose-600 uppercase tracking-wider">
            Total Overdue Balance
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-rose-600">
            {formatINR(summary.dueAmount)}
          </div>
          <div className="text-[11px] text-rose-600 font-medium">
            Requires immediate settlement
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            Overdue Invoices
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900">
            {summary.totalEntries}
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            Past due date &amp; unpaid
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">
            Critical (30+ Days)
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-rose-700">
            {formatINR(overdueStats.criticalDue)}
          </div>
          <div className="text-[11px] text-rose-700 font-medium">
            {overdueStats.criticalCount} invoice{overdueStats.criticalCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <div className="text-[11px] font-bold text-orange-600 uppercase tracking-wider">
            Longest Overdue
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-orange-600">
            {overdueStats.maxDaysOverdue} day{overdueStats.maxDaysOverdue === 1 ? '' : 's'}
          </div>
          <div className="text-[11px] text-slate-500 font-medium">
            Oldest unpaid past-due bill
          </div>
        </div>
      </div>

      {/* Search & Overdue Bucket Filters */}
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
              onClick={() => setBucketFilter(btn.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                bucketFilter === btn.key
                  ? 'bg-rose-600 text-white shadow-sm'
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
                <th className="py-3 px-4">Overdue</th>
                <th className="py-3 px-4">Invoice Date</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Invoice Number</th>
                <th className="py-3 px-4">Bill ID</th>
                <th className="py-3 px-4">Vendor Name</th>
                <th className="py-3 px-4 text-right">Total Amount</th>
                <th className="py-3 px-4 text-right">Amount Paid</th>
                <th className="py-3 px-4 text-right">Due Amount</th>
                <th className="py-3 px-4">Bill</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-400">
                    Loading overdue payments...
                  </td>
                </tr>
              ) : visiblePayments.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-400">
                    No overdue payments found.
                  </td>
                </tr>
              ) : (
                visiblePayments.map(({ payment, overdue }, idx) => (
                  <tr key={payment.id} className="hover:bg-rose-50/30 transition-colors">
                    <td className="py-3 px-3 text-center text-slate-400 font-mono text-xs">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${overdue.badgeClass}`}
                      >
                        {overdue.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(payment.invoice_date)}
                    </td>
                    <td className="py-3 px-4 font-mono text-rose-600 font-semibold whitespace-nowrap">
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
                    <td className="py-3 px-4 text-right font-bold text-rose-600 whitespace-nowrap">
                      {formatINR(payment.due_amount)}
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
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs transition-colors"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Settle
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
          onSaved={fetchOverduePayments}
        />
      )}
    </div>
  );
}
