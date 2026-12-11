import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiRequest, uploadFile } from '../lib/api';
import { ConfirmDialog, Modal, ModalBody, ModalFooter, ModalHeader } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import {
  exportPaymentsToExcel,
  formatDisplayDate,
  parsePaymentUploadFile,
  roundAmount,
} from '../lib/paymentImport';
import {
  CreditCard,
  Plus,
  Search,
  AlertCircle,
  Download,
  FileSpreadsheet,
  Upload,
  Pencil,
  Trash2,
  FileText,
  X,
} from 'lucide-react';

interface PaymentItem {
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
  adjustment?: 'Yes' | 'No';
  payment_status: 'unpaid' | 'paid' | 'partial' | 'overdue';
}

interface VendorOption {
  id: number;
  vendor_code: string;
  vendor_name: string;
  gstin: string | null;
  bank_name?: string | null;
  bank_account_number?: string | null;
  ifsc_code?: string | null;
  contact_person_number?: string | null;
}

type PageSizeOption = 50 | 100 | 150 | 200 | 'all';
type StatusFilterOption = 'all' | 'paid' | 'unpaid' | 'partial' | 'overdue';
const PAGE_SIZE_OPTIONS: PageSizeOption[] = [50, 100, 150, 200, 'all'];
const STATUS_FILTER_OPTIONS: { value: StatusFilterOption; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partial', label: 'Partial' },
  { value: 'overdue', label: 'Overdue' },
];

const csvTemplate = 'Vendor Name,Invoice No,Date,Amount,Payment Status,RTGS Done Date,Reference Number\n';

function getDefaultPaymentStatus(total: number | string, paid: number | string, dueDate?: string | null) {
  const totalAmount = Number(total) || 0;
  const paidAmount = Number(paid) || 0;
  if (paidAmount >= totalAmount && totalAmount > 0) return 'paid';
  if (dueDate && dueDate.slice(0, 10) < new Date().toISOString().slice(0, 10)) return 'overdue';
  return paidAmount > 0 ? 'partial' : 'unpaid';
}

export default function PaymentEntryPage() {
  const { hasPermission } = useAuth();
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [knownVendorNames, setKnownVendorNames] = useState<string[]>([]);
  const [vendorLoadError, setVendorLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('all');
  const [adjustmentFilter, setAdjustmentFilter] = useState<'all' | 'Yes' | 'No'>('all');
  const [vendorFilter, setVendorFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [pageSize, setPageSize] = useState<PageSizeOption>(50);
  const [currentPage, setCurrentPage] = useState(1);

  // Add/Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<PaymentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [billId, setBillId] = useState('');
  const [billFileUrl, setBillFileUrl] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [invoiceDate, setInvoiceDate] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [vendorPickerSearch, setVendorPickerSearch] = useState('');
  const [isVendorDropdownOpen, setIsVendorDropdownOpen] = useState(false);
  const vendorPickerRef = useRef<HTMLDivElement>(null);
  const [totalAmount, setTotalAmount] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [gstRate, setGstRate] = useState('0');
  const [customGstRate, setCustomGstRate] = useState(false);
  const [gstType, setGstType] = useState<'intra_state' | 'inter_state'>('intra_state');
  const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'paid' | 'partial' | 'overdue'>('unpaid');
  const [paymentMode, setPaymentMode] = useState<'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'card'>('bank_transfer');
  const [rtgsDoneDate, setRtgsDoneDate] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [adjustment, setAdjustment] = useState<'Yes' | 'No'>('No');
  const [dueDate, setDueDate] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isBillUploading, setIsBillUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const bulkFileRef = useRef<HTMLInputElement>(null);

  const fetchData = async () => {
    try {
      setIsLoading(true);
      const queryParams = new URLSearchParams();
      if (search.trim()) queryParams.set('search', search.trim());
      if (statusFilter !== 'all') queryParams.set('status', statusFilter);
      if (adjustmentFilter !== 'all') queryParams.set('adjustment', adjustmentFilter);
      if (vendorFilter.trim()) queryParams.set('vendor', vendorFilter.trim());
      if (startDate) queryParams.set('startDate', startDate);
      if (endDate) queryParams.set('endDate', endDate);

      const paymentsRes = await apiRequest<{ success: boolean; payments: PaymentItem[] }>(
        `/payments?${queryParams.toString()}`
      );

      if (paymentsRes.success) {
        setPayments(paymentsRes.payments);
        setKnownVendorNames((prev) => {
          const merged = new Set(prev);
          for (const item of paymentsRes.payments) {
            if (item.vendor_name?.trim()) merged.add(item.vendor_name.trim());
          }
          return Array.from(merged).sort((a, b) => a.localeCompare(b));
        });
      }
    } catch (err) {
      console.error('Error fetching payments:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    const timer = setTimeout(() => {
      fetchData();
    }, 200);
    return () => clearTimeout(timer);
  }, [search, statusFilter, adjustmentFilter, vendorFilter, startDate, endDate]);

  useEffect(() => {
    let active = true;
    apiRequest<{ success: boolean; vendors: VendorOption[] }>('/vendors')
      .then((response) => {
        if (active && response.success) {
          setVendors(response.vendors);
          setVendorLoadError(null);
          setKnownVendorNames((prev) => {
            const merged = new Set(prev);
            for (const v of response.vendors) {
              if (v.vendor_name?.trim()) merged.add(v.vendor_name.trim());
            }
            return Array.from(merged).sort((a, b) => a.localeCompare(b));
          });
        }
      })
      .catch((error) => {
        if (active) {
          setVendorLoadError(error instanceof Error ? error.message : 'Unable to load saved vendors.');
        }
      });

    apiRequest<{ success: boolean; vendors: string[] }>('/payments/vendors')
      .then((response) => {
        if (active && response.success && Array.isArray(response.vendors)) {
          setKnownVendorNames((prev) => {
            const merged = new Set([...prev, ...response.vendors.map((v) => v.trim()).filter(Boolean)]);
            return Array.from(merged).sort((a, b) => a.localeCompare(b));
          });
        }
      })
      .catch(() => {
        // Non-fatal fallback: populated from loaded payments & saved vendors
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (vendorPickerRef.current && !vendorPickerRef.current.contains(event.target as Node)) {
        setIsVendorDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectedVendorDetails = useMemo(
    () => (vendorId !== null ? vendors.find((vendor) => vendor.id === vendorId) || null : null),
    [vendors, vendorId]
  );

  const filteredModalVendors = useMemo(() => {
    const needle = vendorPickerSearch.trim().toLowerCase();
    if (!needle) return vendors;
    return vendors.filter((vendor) =>
      [
        vendor.vendor_name,
        vendor.vendor_code,
        vendor.gstin,
        vendor.bank_name,
        vendor.contact_person_number,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }, [vendors, vendorPickerSearch]);

  const filteredPayments = useMemo(() => {
    const todayYmd = new Date().toISOString().slice(0, 10);
    const searchNeedle = search.trim().toLowerCase();
    const vendorNeedle = vendorFilter.trim().toLowerCase();

    return payments.filter((item) => {
      if (statusFilter !== 'all') {
        const dueAmount = Math.max(0, (Number(item.total_amount) || 0) - (Number(item.amount_paid) || 0));
        const isOverdue =
          item.payment_status === 'overdue' ||
          (item.payment_status !== 'paid' && dueAmount > 0 && Boolean(item.due_date) && item.due_date!.slice(0, 10) < todayYmd);

        if (statusFilter === 'overdue') {
          if (!isOverdue) return false;
        } else if (item.payment_status !== statusFilter) {
          return false;
        }
      }

      if (vendorNeedle && !(item.vendor_name || '').toLowerCase().includes(vendorNeedle)) {
        return false;
      }

      const invoiceYmd = item.invoice_date?.slice(0, 10) || '';
      if (startDate && (!invoiceYmd || invoiceYmd < startDate)) return false;
      if (adjustmentFilter !== 'all' && (item.adjustment || 'No') !== adjustmentFilter) return false;
      if (endDate && (!invoiceYmd || invoiceYmd > endDate)) return false;

      if (searchNeedle) {
        const haystack = [
          item.vendor_name,
          item.invoice_number,
          item.bill_id,
          item.payment_reference,
          item.voucher_number,
          item.payment_mode,
          item.payment_status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchNeedle)) return false;
      }

      return true;
    });
  }, [payments, search, statusFilter, adjustmentFilter, vendorFilter, startDate, endDate]);

  const hasActiveFilters = Boolean(
    search.trim() || statusFilter !== 'all' || adjustmentFilter !== 'all' || vendorFilter.trim() || startDate || endDate
  );

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setVendorFilter('');
    setStartDate('');
    setEndDate('');
    setCurrentPage(1);
  };

  const openAddModal = () => {
    setEditingId(null);
    setInvoiceNumber('');
    setBillId('');
    setBillFileUrl('');
    setBillFile(null);
    setInvoiceDate('');
    setVendorName('');
    setVendorId(null);
    setVendorPickerSearch('');
    setIsVendorDropdownOpen(false);
    setTotalAmount('');
    setAmountPaid('');
    setGstRate('0');
    setCustomGstRate(false);
    setGstType('intra_state');
    setPaymentStatus('unpaid');
    setPaymentMode('bank_transfer');
    setRtgsDoneDate('');
    setReferenceNumber('');
    setAdjustment('No');
    setDueDate('');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (payment: PaymentItem) => {
    setEditingId(payment.id);
    setInvoiceNumber(payment.invoice_number);
    setBillId(payment.bill_id || payment.invoice_number);
    setBillFileUrl(payment.bill_file_url || '');
    setBillFile(null);
    setInvoiceDate(payment.invoice_date?.slice(0, 10) || '');
    setVendorName(payment.vendor_name);
    setVendorId(payment.vendor_id ?? null);
    setVendorPickerSearch('');
    setIsVendorDropdownOpen(false);
    setTotalAmount(payment.total_amount);
    setAmountPaid(payment.amount_paid);
    const savedGstRate = String(payment.gst_rate ?? 0);
    setGstRate(savedGstRate);
    setCustomGstRate(!['0', '3', '5', '12', '18', '28', '40'].includes(savedGstRate));
    setGstType(payment.gst_type || 'intra_state');
    setPaymentStatus(payment.payment_status || getDefaultPaymentStatus(payment.total_amount, payment.amount_paid, payment.due_date));
    setPaymentMode(payment.payment_mode || 'bank_transfer');
    setRtgsDoneDate(payment.rtgs_done_date?.slice(0, 10) || '');
    setReferenceNumber(payment.payment_reference || '');
    setAdjustment(payment.adjustment === 'Yes' ? 'Yes' : 'No');
    setDueDate(payment.due_date?.slice(0, 10) || '');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(totalAmount);
    const paid = Number(amountPaid);
    if (!invoiceNumber.trim() || !invoiceDate || !vendorName.trim() || !totalAmount || amountPaid === '') {
      setFormError('Invoice number, invoice date, vendor, total amount and amount paid are required.');
      return;
    }
    if (!Number.isFinite(total) || !Number.isFinite(paid) || total <= 0 || paid < 0 || paid > total) {
      setFormError('Enter a valid total amount and an amount paid between zero and the total amount.');
      return;
    }
    if (!Number.isFinite(Number(gstRate)) || Number(gstRate) < 0 || Number(gstRate) > 100) {
      setFormError('GST rate must be between 0% and 100%.');
      return;
    }

    try {
      setIsSaving(true);
      setFormError(null);
      let uploadedBillUrl = billFileUrl;
      if (billFile) {
        setIsBillUploading(true);
        uploadedBillUrl = await uploadFile(billFile);
        setBillFileUrl(uploadedBillUrl);
        setBillFile(null);
      }

      const payload = {
        invoiceNumber: invoiceNumber.trim(),
        billId: billId.trim(),
        billFileUrl: uploadedBillUrl || null,
        invoiceDate,
        vendorName: vendorName.trim(),
        vendorId,
        totalAmount: total,
        amountPaid: paid,
        dueAmount: Math.max(0, total - paid),
        gstRate: Number(gstRate),
        gstType,
        paymentMode,
        paymentDate: rtgsDoneDate || null,
        rtgsDoneDate: rtgsDoneDate || null,
        referenceNumber: referenceNumber.trim() || null,
        adjustment,
        dueDate: dueDate || undefined,
        paymentStatus,
      };

      if (editingId) {
        await apiRequest(`/payments/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/payments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      setIsModalOpen(false);
      fetchData();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save payment entry');
    } finally {
      setIsBillUploading(false);
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    try {
      setIsDeleting(true);
      setDeleteError(null);
      await apiRequest(`/payments/${deleteCandidate.id}`, { method: 'DELETE' });
      setDeleteCandidate(null);
      await fetchData();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete invoice.');
    } finally {
      setIsDeleting(false);
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([csvTemplate], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vvk-engg-payment-upload-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadStatus(null);
    setIsUploading(true);
    try {
      const { invoices, stats } = await parsePaymentUploadFile(file);
      if (invoices.length === 0) {
        throw new Error('No valid invoice rows found. Make sure Vendor Name, Date, and Amount are filled.');
      }

      const BATCH_SIZE = 250;
      let totalImported = 0;
      for (let offset = 0; offset < invoices.length; offset += BATCH_SIZE) {
        const chunk = invoices.slice(offset, offset + BATCH_SIZE);
        const result = await apiRequest<{ success: boolean; imported: number }>('/payments/bulk', {
          method: 'POST',
          body: JSON.stringify({ invoices: chunk }),
        });
        totalImported += result.imported;
      }

      const skippedTotal = stats.skippedSummaryOrBlank + stats.skippedIncomplete;
      setUploadStatus({
        type: 'success',
        message: `Successfully imported ${totalImported} invoice${totalImported === 1 ? '' : 's'}${
          skippedTotal > 0
            ? ` (skipped ${stats.skippedSummaryOrBlank} blank/TOTAL/installment rows and ${stats.skippedIncomplete} incomplete rows)`
            : ''
        }.`,
      });
      await fetchData();
    } catch (err) {
      setUploadStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Bulk upload failed.',
      });
    } finally {
      setIsUploading(false);
      if (bulkFileRef.current) bulkFileRef.current.value = '';
    }
  };

  const totalAfterGst = Number(totalAmount) || 0;
  const rate = Number(gstRate) || 0;
  const taxableAmount = roundAmount(totalAfterGst / (1 + rate / 100));
  const gstAmount = roundAmount(totalAfterGst - taxableAmount);
  const cgstAmount = gstType === 'intra_state' ? roundAmount(gstAmount / 2) : 0;
  const sgstAmount = gstType === 'intra_state' ? roundAmount(gstAmount - cgstAmount) : 0;
  const igstAmount = gstType === 'inter_state' ? gstAmount : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <CreditCard className="h-7 w-7 text-vvk-700" />
            Invoice Tracking
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track vendor invoices, amounts paid, and outstanding balances.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportPaymentsToExcel(filteredPayments)}
            disabled={filteredPayments.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs sm:text-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Download Excel
          </button>

          {hasPermission('payments.create') && (
            <>
              <button type="button" onClick={downloadTemplate} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs sm:text-sm hover:bg-slate-50">
                <Download className="h-4 w-4" /> Download Template
              </button>
              <button
                type="button"
                onClick={() => bulkFileRef.current?.click()}
                disabled={isUploading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs sm:text-sm disabled:opacity-60"
              >
                <Upload className="h-4 w-4" /> {isUploading ? 'Uploading...' : 'Bulk Upload'}
              </button>
              <input
                ref={bulkFileRef}
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={handleBulkUpload}
              />
              <button
                onClick={openAddModal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-vvk-700 hover:bg-vvk-800 text-white font-bold rounded-xl text-xs sm:text-sm shadow-md shadow-vvk-800/20 transition-all"
              >
                <Plus className="h-4 w-4" /> Add Invoice
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter, Search, Entry Count & Page Size Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by vendor / supplier name, invoice number, bill ID, or reference number..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white text-slate-900 font-medium"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
            <div className="px-3 py-1.5 bg-slate-100 rounded-xl text-xs font-bold text-slate-700 whitespace-nowrap">
              {filteredPayments.length.toLocaleString('en-IN')} {filteredPayments.length === 1 ? 'entry' : 'entries'}
            </div>

            <div className="inline-flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
              {PAGE_SIZE_OPTIONS.map((option) => {
                const isActive = pageSize === option;
                return (
                  <button
                    key={String(option)}
                    type="button"
                    onClick={() => {
                      setPageSize(option);
                      setCurrentPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-vvk-700 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    {option === 'all' ? 'Show All' : option}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row gap-3 items-stretch xl:items-center justify-between pt-1 border-t border-slate-100">
          {/* Status Filter Pills */}
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Status:</span>
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const isSelected = statusFilter === opt.value;
              const activeClass =
                opt.value === 'paid'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : opt.value === 'unpaid'
                    ? 'bg-slate-800 text-white border-slate-800'
                    : opt.value === 'partial'
                      ? 'bg-amber-500 text-white border-amber-500'
                      : opt.value === 'overdue'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-vvk-700 text-white border-vvk-700';

              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    isSelected
                      ? activeClass
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            <span className="ml-2 text-xs font-bold uppercase tracking-wider text-slate-400">Adjustment:</span>
            {(['all', 'Yes', 'No'] as const).map((opt) => {
              const isSelected = adjustmentFilter === opt;
              return (
                <button
                  key={`adj-${opt}`}
                  type="button"
                  onClick={() => setAdjustmentFilter(opt)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    isSelected
                      ? opt === 'Yes'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : opt === 'No'
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-vvk-700 text-white border-vvk-700'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt === 'all' ? 'All' : opt}
                </button>
              );
            })}
          </div>

          {/* Vendor / Supplier Filter & Custom Date Range */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[210px]">
              <label htmlFor="vendor-supplier-filter" className="text-[11px] font-bold text-slate-500 whitespace-nowrap">
                Vendor/Supplier:
              </label>
              <input
                id="vendor-supplier-filter"
                type="text"
                list="payment-vendor-filter-list"
                value={vendorFilter}
                onChange={(e) => setVendorFilter(e.target.value)}
                placeholder="All Vendors / Suppliers"
                className="w-full sm:w-52 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white"
              />
              <datalist id="payment-vendor-filter-list">
                {knownVendorNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="filter-start-date" className="text-[11px] font-bold text-slate-500 whitespace-nowrap">
                From:
              </label>
              <input
                id="filter-start-date"
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="filter-end-date" className="text-[11px] font-bold text-slate-500 whitespace-nowrap">
                To:
              </label>
              <input
                id="filter-end-date"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors"
              >
                <X className="h-3.5 w-3.5" /> Clear Filters
              </button>
            )}
          </div>
        </div>

        {uploadStatus && (
          <div
            role="alert"
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-3 border ${
              uploadStatus.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <span>{uploadStatus.message}</span>
            <button
              type="button"
              onClick={() => setUploadStatus(null)}
              className="font-extrabold opacity-70 hover:opacity-100"
              aria-label="Dismiss upload message"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Payment Entries Table */}
      {(() => {
        const totalEntries = filteredPayments.length;
        const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(totalEntries / pageSize));
        const safePage = Math.min(currentPage, totalPages);
        const startIndex = pageSize === 'all' ? 0 : (safePage - 1) * pageSize;
        const visiblePayments = pageSize === 'all' ? filteredPayments : filteredPayments.slice(startIndex, startIndex + pageSize);
        const showingFrom = totalEntries === 0 ? 0 : startIndex + 1;
        const showingTo = totalEntries === 0 ? 0 : startIndex + visiblePayments.length;

        const pageNumbers: number[] = [];
        const maxButtons = 5;
        let startPage = Math.max(1, safePage - Math.floor(maxButtons / 2));
        const endPage = Math.min(totalPages, startPage + maxButtons - 1);
        startPage = Math.max(1, endPage - maxButtons + 1);
        for (let p = startPage; p <= endPage; p += 1) pageNumbers.push(p);

        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1550px] text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 tracking-wider">
                  <tr>
                    <th className="py-3 px-3 text-center w-12">S.No</th>
                    <th className="py-3 px-4">Vendor Name</th>
                    <th className="py-3 px-4">Invoice Number</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Amount (After GST)</th>
                    <th className="py-3 px-4 text-right">Amount Paid</th>
                    <th className="py-3 px-4 text-right">Due Amount</th>
                    <th className="py-3 px-4">GST</th>
                    <th className="py-3 px-4">Payment Status</th>
                    <th className="py-3 px-4">RTGS Done Date</th>
                    <th className="py-3 px-4">Reference Number</th>
                    <th className="py-3 px-4">Adjustment</th>
                    <th className="py-3 px-4">Payment Mode</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4">Bill ID</th>
                    <th className="py-3 px-4">Bill</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {isLoading ? (
                    <tr>
                      <td colSpan={16} className="py-8 text-center text-slate-400">
                        Loading invoices...
                      </td>
                    </tr>
                  ) : visiblePayments.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="py-12 text-center text-slate-400">
                        No invoices found.
                      </td>
                    </tr>
                  ) : (
                    visiblePayments.map((p, idx) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3 text-center text-slate-400 font-mono text-xs">{startIndex + idx + 1}</td>
                        <td className="py-3 px-4 font-semibold whitespace-nowrap">{p.vendor_name}</td>
                        <td className="py-3 px-4 font-mono font-bold text-vvk-700 whitespace-nowrap">{p.invoice_number}</td>
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">{formatDisplayDate(p.invoice_date)}</td>
                        <td className="py-3 px-4 text-right font-bold whitespace-nowrap">₹{Number(p.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600 whitespace-nowrap">₹{Number(p.amount_paid).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3 px-4 text-right font-bold text-amber-600 whitespace-nowrap">₹{Number(p.due_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {Number(p.gst_rate)}% · {p.gst_type === 'inter_state' ? 'IGST' : 'CGST + SGST'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${
                            p.payment_status === 'paid' ? 'bg-emerald-50 text-emerald-700'
                              : p.payment_status === 'partial' ? 'bg-amber-50 text-amber-700'
                              : p.payment_status === 'overdue' ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {p.payment_status === 'partial' ? 'Partial'
                              : p.payment_status === 'paid' ? 'Paid'
                              : p.payment_status === 'overdue' ? 'Overdue' : 'Unpaid'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">{formatDisplayDate(p.rtgs_done_date)}</td>
                        <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">{p.payment_reference || '—'}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            p.adjustment === 'Yes'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {p.adjustment === 'Yes' ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap capitalize">{p.payment_mode.replace('_', ' ')}</td>
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">{formatDisplayDate(p.due_date)}</td>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">{p.bill_id}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {p.bill_file_url ? (
                            <a href={p.bill_file_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-vvk-700 font-semibold">
                              <FileText className="h-4 w-4" /> Open
                            </a>
                          ) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {hasPermission('payments.create') && (
                            <div className="flex items-center justify-end gap-1.5">
                              <button type="button" onClick={() => openEditModal(p)} className="p-2 text-vvk-700 hover:bg-vvk-50 rounded-lg" aria-label={`Edit ${p.invoice_number}`} title="Edit invoice">
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => { setDeleteError(null); setDeleteCandidate(p); }}
                                className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                                aria-label={`Delete ${p.invoice_number}`}
                                title="Delete invoice"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!isLoading && totalEntries > 0 && (
              <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div className="text-slate-600 font-medium">
                  Showing <span className="font-bold text-slate-900">{showingFrom.toLocaleString('en-IN')}–{showingTo.toLocaleString('en-IN')}</span> of{' '}
                  <span className="font-bold text-slate-900">{totalEntries.toLocaleString('en-IN')}</span> entries
                </div>

                {pageSize !== 'all' && totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    {startPage > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCurrentPage(1)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50"
                        >
                          1
                        </button>
                        {startPage > 2 && <span className="px-1 text-slate-400">…</span>}
                      </>
                    )}
                    {pageNumbers.map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        className={`px-2.5 py-1.5 rounded-lg border font-bold ${
                          pageNum === safePage
                            ? 'border-vvk-700 bg-vvk-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}
                    {endPage < totalPages && (
                      <>
                        {endPage < totalPages - 1 && <span className="px-1 text-slate-400">…</span>}
                        <button
                          type="button"
                          onClick={() => setCurrentPage(totalPages)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50"
                        >
                          {totalPages}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Add / Edit Payment Entry Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => !isSaving && setIsModalOpen(false)}
        size="lg"
        closeOnBackdrop={!isSaving}
        closeOnEscape={!isSaving}
      >
        <ModalHeader
          title={editingId ? 'Edit Invoice' : 'Add Invoice'}
          description="Enter invoice, vendor, GST, and payment details."
          icon={<FileText className="h-5 w-5" />}
          onClose={isSaving ? undefined : () => setIsModalOpen(false)}
        />
        <form onSubmit={handleSavePayment} className="flex flex-1 flex-col overflow-hidden text-xs">
          <ModalBody className="space-y-4">
            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Invoice Number</label>
                  <input
                    type="text"
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="e.g. INV-2026-001"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bill ID</label>
                  <input
                    type="text"
                    value={billId}
                    readOnly
                    placeholder={editingId ? 'Bill ID unavailable' : 'Generated automatically on save'}
                    className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl font-mono text-slate-600"
                  />
                  {!editingId && <p className="mt-1 text-[10px] text-slate-500">A unique Bill ID is assigned when saved.</p>}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Invoice Date</label>
                  <input
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div ref={vendorPickerRef} className="relative">
                  <label htmlFor="saved-vendor-search" className="block font-bold text-slate-700 mb-1">
                    Search & Select Saved Vendor
                  </label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                    <input
                      id="saved-vendor-search"
                      type="text"
                      value={
                        isVendorDropdownOpen
                          ? vendorPickerSearch
                          : selectedVendorDetails
                            ? `${selectedVendorDetails.vendor_name} (${selectedVendorDetails.vendor_code})`
                            : vendorPickerSearch
                      }
                      onFocus={() => {
                        setIsVendorDropdownOpen(true);
                        if (selectedVendorDetails && !vendorPickerSearch) {
                          setVendorPickerSearch('');
                        }
                      }}
                      onChange={(event) => {
                        setVendorPickerSearch(event.target.value);
                        setIsVendorDropdownOpen(true);
                      }}
                      placeholder="Search vendor by name, code, GSTIN, or bank..."
                      autoComplete="off"
                      className="w-full pl-9 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white"
                    />
                    {(vendorId !== null || vendorPickerSearch) && (
                      <button
                        type="button"
                        aria-label="Clear selected vendor"
                        onClick={() => {
                          setVendorId(null);
                          setVendorPickerSearch('');
                          setIsVendorDropdownOpen(true);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {isVendorDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-30 divide-y divide-slate-100">
                      <button
                        type="button"
                        onMouseDown={(event) => {
                          event.preventDefault();
                          setVendorId(null);
                          setVendorPickerSearch('');
                          setIsVendorDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 hover:bg-slate-50 transition-colors ${
                          vendorId === null ? 'bg-vvk-50/70 text-vvk-800 font-bold' : 'text-slate-600 font-semibold'
                        }`}
                      >
                        Manual / unlinked vendor (type custom name)
                      </button>

                      {filteredModalVendors.length === 0 ? (
                        <div className="px-3 py-3 text-slate-400 text-center">
                          No saved vendors matching "{vendorPickerSearch}"
                        </div>
                      ) : (
                        filteredModalVendors.map((vendor) => {
                          const isSelected = vendorId === vendor.id;
                          return (
                            <button
                              key={vendor.id}
                              type="button"
                              onMouseDown={(event) => {
                                event.preventDefault();
                                setVendorId(vendor.id);
                                setVendorName(vendor.vendor_name);
                                setVendorPickerSearch('');
                                setIsVendorDropdownOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 hover:bg-vvk-50 transition-colors ${
                                isSelected ? 'bg-vvk-50 text-vvk-800' : 'text-slate-800'
                              }`}
                            >
                              <div className="font-bold truncate">{vendor.vendor_name}</div>
                              <div className="text-[10px] text-slate-500 font-mono truncate">
                                {[vendor.vendor_code, vendor.gstin, vendor.bank_name].filter(Boolean).join(' · ')}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}

                  {selectedVendorDetails ? (
                    <p className="mt-1 text-[10px] text-emerald-700 font-medium truncate">
                      Linked: {selectedVendorDetails.vendor_code}
                      {selectedVendorDetails.gstin ? ` · GSTIN ${selectedVendorDetails.gstin}` : ''}
                      {selectedVendorDetails.bank_name ? ` · ${selectedVendorDetails.bank_name}` : ''}
                    </p>
                  ) : (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Click or type to search {vendors.length} saved vendors, or enter manually on the right.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="invoice-vendor-name" className="block font-bold text-slate-700 mb-1">Vendor Name</label>
                  <input
                    id="invoice-vendor-name"
                    type="text"
                    required
                    list={vendorId === null ? 'modal-manual-vendor-list' : undefined}
                    value={vendorName}
                    readOnly={vendorId !== null}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="Enter vendor name"
                    className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600 ${
                      vendorId !== null ? 'bg-slate-100 text-slate-600' : 'bg-slate-50'
                    }`}
                  />
                  {vendorId === null && (
                    <datalist id="modal-manual-vendor-list">
                      {knownVendorNames.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  )}
                  {vendorLoadError ? (
                    <p role="alert" className="mt-1 text-[10px] text-rose-600">
                      Saved vendors could not be loaded: {vendorLoadError}
                    </p>
                  ) : (
                    <p className="mt-1 text-[10px] text-slate-500">
                      {vendorId !== null ? 'Auto-filled from selected saved vendor.' : 'Type manually or choose a saved vendor.'}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Total Amount After GST (₹)</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Total Amount Paid (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-emerald-600 focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Due Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={Math.max(0, (Number(totalAmount) || 0) - (Number(amountPaid) || 0)).toFixed(2)}
                    readOnly
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-amber-600 focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">GST Rate</label>
                  <select
                    value={customGstRate ? 'other' : gstRate}
                    onChange={(e) => {
                      setCustomGstRate(e.target.value === 'other');
                      if (e.target.value !== 'other') setGstRate(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  >
                    <option value="0">No GST / 0%</option>
                    <option value="3">3%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                    <option value="40">40%</option>
                    <option value="other">Other rate</option>
                  </select>
                  {customGstRate && (
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      required
                      aria-label="Custom GST rate"
                      value={gstRate}
                      onChange={(e) => setGstRate(e.target.value)}
                      placeholder="Enter GST %"
                      className="mt-2 w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600"
                    />
                  )}
                  <p className="mt-1 text-[10px] text-slate-400">The total entered above already includes this GST rate.</p>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}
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
                  <label className="block font-bold text-slate-700 mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  >
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                    <option value="partial">Partial</option>
                    <option value="overdue">Overdue</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">RTGS Done Date</label>
                  <input
                    type="date"
                    value={rtgsDoneDate}
                    onChange={(e) => setRtgsDoneDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Reference Number</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="e.g. UTR / RTGS Ref No."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Adjustment</label>
                  <select
                    value={adjustment}
                    onChange={(e) => setAdjustment(e.target.value as 'Yes' | 'No')}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 bg-vvk-50/60 border border-vvk-100 rounded-2xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800">GST Amount Breakdown</p>
                    <p className="text-[10px] text-slate-500">The entered total includes GST.</p>
                  </div>
                  <select
                    value={gstType}
                    onChange={(e) => setGstType(e.target.value as typeof gstType)}
                    aria-label="GST transaction type"
                    className="px-3 py-2 bg-white border border-slate-200 rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-vvk-600"
                  >
                    <option value="intra_state">Intra-state (CGST + SGST)</option>
                    <option value="inter_state">Inter-state (IGST)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-white p-2.5">
                    <div className="text-slate-500">Taxable amount</div>
                    <div className="font-bold text-slate-800">₹{taxableAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                  </div>
                  {gstType === 'intra_state' ? (
                    <>
                      <div className="rounded-lg bg-white p-2.5">
                        <div className="text-slate-500">CGST</div>
                        <div className="font-bold text-slate-800">₹{cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                      </div>
                      <div className="rounded-lg bg-white p-2.5">
                        <div className="text-slate-500">SGST</div>
                        <div className="font-bold text-slate-800">₹{sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg bg-white p-2.5">
                      <div className="text-slate-500">IGST</div>
                      <div className="font-bold text-slate-800">₹{igstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                    </div>
                  )}
                  <div className="rounded-lg bg-white p-2.5">
                    <div className="text-slate-500">Total GST</div>
                    <div className="font-bold text-slate-800">₹{gstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5">
                    <div className="text-slate-500">Total after GST</div>
                    <div className="font-extrabold text-vvk-700">₹{totalAfterGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-vvk-700" /> Upload Bill (PDF or image, max 10 MB)
                  </span>
                  {(billFile || billFileUrl) && (
                    <button
                      type="button"
                      onClick={() => { setBillFile(null); setBillFileUrl(''); }}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove bill
                    </button>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file && file.size > 10 * 1024 * 1024) {
                      setFormError('Bill file must be 10 MB or smaller.');
                      e.target.value = '';
                      return;
                    }
                    setFormError(null);
                    setBillFile(file || null);
                  }}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:font-semibold file:text-vvk-700 hover:file:bg-slate-100"
                />
                {billFile && <p className="text-xs text-slate-500">Selected: {billFile.name}</p>}
                {!billFile && billFileUrl && (
                  <a href={billFileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-vvk-700 font-semibold">
                    <FileText className="h-3.5 w-3.5" /> View current bill
                  </a>
                )}
                {isBillUploading && <p className="text-xs text-vvk-700">Uploading bill...</p>}
              </div>

          </ModalBody>
          <ModalFooter>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              disabled={isSaving}
              className="w-full sm:w-auto px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full sm:w-auto px-5 py-2 text-sm font-semibold bg-vvk-700 hover:bg-vvk-800 text-white rounded-xl shadow-sm disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Invoice'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteCandidate)}
        onClose={() => !isDeleting && setDeleteCandidate(null)}
        onConfirm={handleDelete}
        title="Delete invoice?"
        description={
          deleteCandidate ? (
            <>
              Delete invoice <span className="font-bold">{deleteCandidate.invoice_number}</span> from{' '}
              <span className="font-bold">{deleteCandidate.vendor_name}</span>? This action cannot be undone.
            </>
          ) : null
        }
        confirmLabel="Delete Invoice"
        variant="danger"
        isLoading={isDeleting}
        error={deleteError}
      />

    </div>
  );
}
