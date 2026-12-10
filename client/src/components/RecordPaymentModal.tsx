import React, { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDisplayDate, formatINR, PaymentItem } from '../lib/payments';

interface RecordPaymentModalProps {
  payment: PaymentItem;
  onClose: () => void;
  onSaved: () => void;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  payment,
  onClose,
  onSaved,
}) => {
  const totalAmount = Number(payment.total_amount) || 0;
  const previouslyPaid = Number(payment.amount_paid) || 0;
  const remainingDue = Math.max(0, totalAmount - previouslyPaid);

  const [payAmount, setPayAmount] = useState(remainingDue.toFixed(2));
  const [paymentMode, setPaymentMode] = useState<PaymentItem['payment_mode']>(
    payment.payment_mode || 'bank_transfer'
  );
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [referenceNumber, setReferenceNumber] = useState(
    payment.payment_reference || ''
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const additionalPaid = Number(payAmount);
    if (!Number.isFinite(additionalPaid) || additionalPaid <= 0) {
      setError('Enter a payment amount greater than zero.');
      return;
    }

    const newAmountPaid = Math.min(totalAmount, Number((previouslyPaid + additionalPaid).toFixed(2)));
    if (previouslyPaid + additionalPaid > totalAmount + 0.01) {
      setError(`Payment cannot exceed the remaining due balance of ${formatINR(remainingDue)}.`);
      return;
    }

    if (!paymentDate) {
      setError('Select the payment date.');
      return;
    }

    const isFullyPaid = newAmountPaid >= totalAmount;
    const dueDateStr = payment.due_date ? payment.due_date.slice(0, 10) : null;
    const isPastDue = dueDateStr ? dueDateStr < new Date().toISOString().slice(0, 10) : false;
    const nextStatus: PaymentItem['payment_status'] = isFullyPaid
      ? 'paid'
      : isPastDue
        ? 'overdue'
        : 'partial';

    try {
      setIsSaving(true);
      setError(null);
      await apiRequest(`/payments/${payment.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          invoiceNumber: payment.invoice_number,
          invoiceDate: payment.invoice_date ? payment.invoice_date.slice(0, 10) : undefined,
          vendorName: payment.vendor_name,
          amountPaid: newAmountPaid,
          paymentMode,
          paymentDate,
          rtgsDoneDate: paymentMode === 'bank_transfer'
            ? paymentDate
            : payment.rtgs_done_date
              ? payment.rtgs_done_date.slice(0, 10)
              : null,
          referenceNumber: referenceNumber.trim() || null,
          paymentStatus: nextStatus,
        }),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update payment.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-extrabold text-slate-900 text-lg">Record Payment</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {payment.invoice_number} · {payment.vendor_name}
              {payment.invoice_date ? ` · Date: ${formatDisplayDate(payment.invoice_date)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 font-bold"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-400">Total</div>
            <div className="font-bold text-slate-800 mt-0.5">{formatINR(totalAmount)}</div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-emerald-600">Paid</div>
            <div className="font-bold text-emerald-600 mt-0.5">{formatINR(previouslyPaid)}</div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase text-amber-600">Due</div>
            <div className="font-bold text-amber-600 mt-0.5">{formatINR(remainingDue)}</div>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Amount Paying Now (₹)</label>
              <button
                type="button"
                onClick={() => setPayAmount(remainingDue.toFixed(2))}
                className="text-[11px] font-bold text-vvk-700 hover:underline"
              >
                Fill Full Due
              </button>
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={remainingDue}
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-vvk-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentItem['payment_mode'])}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600"
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
                <option value="card">Card</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-vvk-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="record-payment-reference" className="block font-bold text-slate-700 mb-1">
              Reference Number
            </label>
            <input
              id="record-payment-reference"
              type="text"
              maxLength={100}
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="e.g. UTR / RTGS / Cheque Ref No."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-vvk-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-vvk-700 hover:bg-vvk-800 text-white font-bold shadow-md shadow-vvk-800/20 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isSaving ? 'Saving...' : 'Confirm Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
