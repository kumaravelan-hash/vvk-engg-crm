import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  Edit2,
  Eye,
  FileText,
  PieChart,
  Plus,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface BudgetBill {
  id?: number;
  payment_id: number | null;
  bill_number: string;
  invoice_number: string;
  vendor_name: string;
  bill_date: string | null;
  bill_amount: number;
}

interface BudgetRecord {
  id: number;
  budget_code: string;
  budget_date: string | null;
  allocated_amount: number;
  total_bills: number;
  utilized_amount: number;
  pending_budget: number;
  utilization_rate: number;
  bills: BudgetBill[];
}

interface PendingBillOption {
  id: number;
  bill_number: string;
  invoice_number: string;
  vendor_name: string;
  bill_date: string | null;
  due_date: string | null;
  bill_amount: number;
  is_allocated?: boolean;
  allocated_budget_code?: string | null;
}

function formatINR(value: number): string {
  return `₹${(Number(value) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeXml(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export default function BudgetPlanningPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('budget.edit');

  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Add / Edit Budget Modal
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetRecord | null>(null);
  const [budgetDate, setBudgetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [allocatedBudget, setAllocatedBudget] = useState('');
  const [selectedBills, setSelectedBills] = useState<BudgetBill[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Add Bill (Pending Payments Picker) Modal
  const [isBillPickerOpen, setIsBillPickerOpen] = useState(false);
  const [pendingBills, setPendingBills] = useState<PendingBillOption[]>([]);
  const [draftSelectedIds, setDraftSelectedIds] = useState<number[]>([]);
  const [isLoadingBills, setIsLoadingBills] = useState(false);
  const [billPickerError, setBillPickerError] = useState<string | null>(null);

  // View & Delete Modals
  const [viewingBudget, setViewingBudget] = useState<BudgetRecord | null>(null);
  const [deletingBudget, setDeletingBudget] = useState<BudgetRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchBudgets = async () => {
    try {
      setIsLoading(true);
      setPageError(null);
      const res = await apiRequest<{ success: boolean; budgets: BudgetRecord[] }>('/budgets');
      if (res.success) setBudgets(res.budgets);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Unable to load budget records.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchBudgets();
  }, []);

  // Automatic Budget Utilization Calculation inside Add/Edit modal
  const utilizedAmount = useMemo(
    () =>
      Number(
        selectedBills.reduce((sum, bill) => sum + (Number(bill.bill_amount) || 0), 0).toFixed(2)
      ),
    [selectedBills]
  );
  const allocatedNumber = Number(allocatedBudget) || 0;
  const remainingBudget = Number((allocatedNumber - utilizedAmount).toFixed(2));
  const utilizationPercent =
    allocatedNumber > 0 ? Number(((utilizedAmount / allocatedNumber) * 100).toFixed(2)) : 0;

  const openAddBudgetModal = () => {
    setEditingBudget(null);
    setBudgetDate(new Date().toISOString().slice(0, 10));
    setAllocatedBudget('');
    setSelectedBills([]);
    setFormError(null);
    setIsBudgetModalOpen(true);
  };

  const openEditBudgetModal = (budget: BudgetRecord) => {
    setEditingBudget(budget);
    setBudgetDate(budget.budget_date || new Date().toISOString().slice(0, 10));
    setAllocatedBudget(String(budget.allocated_amount));
    setSelectedBills(budget.bills || []);
    setFormError(null);
    setIsBudgetModalOpen(true);
  };

  const openAddBillPicker = async () => {
    setIsBillPickerOpen(true);
    setBillPickerError(null);
    setDraftSelectedIds(
      selectedBills
        .filter((b) => b.payment_id !== null)
        .map((b) => b.payment_id as number)
    );
    setIsLoadingBills(true);
    try {
      const res = await apiRequest<{ success: boolean; payments: any[] }>(
        '/payments?filter=pending'
      );
      if (res.success) {
        const allocatedIds = new Set<number>();
        for (const b of budgets) {
          if (editingBudget && b.id === editingBudget.id) continue;
          for (const bill of b.bills || []) {
            if (bill.payment_id !== null) allocatedIds.add(bill.payment_id);
          }
        }

        setPendingBills(
          (res.payments || []).map((p) => {
            const total = Number(p.total_amount ?? p.amount ?? 0);
            const paid = Number(p.amount_paid ?? p.amount ?? 0);
            const due =
              p.due_amount !== undefined && p.due_amount !== null
                ? Number(p.due_amount)
                : Math.max(0, total - paid);

            return {
              id: Number(p.id),
              bill_number: p.bill_id || p.invoice_number || `BILL-${p.id}`,
              invoice_number: p.invoice_number || p.bill_id || `BILL-${p.id}`,
              vendor_name: p.vendor_name || p.party_name || 'Unknown',
              bill_date: p.invoice_date ? String(p.invoice_date).slice(0, 10) : null,
              due_date: p.due_date ? String(p.due_date).slice(0, 10) : null,
              bill_amount: Number(due.toFixed(2)),
              is_allocated: allocatedIds.has(Number(p.id)),
            };
          })
        );
      }
    } catch (err) {
      setBillPickerError(
        err instanceof Error ? err.message : 'Unable to load bills from Pending Payments.'
      );
    } finally {
      setIsLoadingBills(false);
    }
  };

  const toggleDraftBill = (id: number) => {
    setDraftSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllBills = () => {
    setDraftSelectedIds(pendingBills.filter((b) => !b.is_allocated).map((b) => b.id));
  };

  const handleDeselectAllBills = () => {
    setDraftSelectedIds([]);
  };

  const handleConfirmBills = () => {
    const picked = pendingBills
      .filter((bill) => draftSelectedIds.includes(bill.id))
      .map<BudgetBill>((bill) => ({
        payment_id: bill.id,
        bill_number: bill.bill_number,
        invoice_number: bill.invoice_number,
        vendor_name: bill.vendor_name,
        bill_date: bill.bill_date,
        bill_amount: bill.bill_amount,
      }));
    setSelectedBills(picked);
    setIsBillPickerOpen(false);
  };

  const removeSelectedBill = (paymentId: number | null) => {
    if (paymentId === null) return;
    setSelectedBills((prev) => prev.filter((b) => b.payment_id !== paymentId));
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetDate) {
      setFormError('Select a budget date.');
      return;
    }
    if (!Number.isFinite(allocatedNumber) || allocatedNumber <= 0) {
      setFormError('Enter a Total Allocated Budget greater than zero.');
      return;
    }

    try {
      setIsSaving(true);
      setFormError(null);
      const payload = {
        budgetDate,
        allocatedAmount: allocatedNumber,
        paymentIds: selectedBills
          .filter((b) => b.payment_id !== null)
          .map((b) => b.payment_id),
      };

      await apiRequest(editingBudget ? `/budgets/${editingBudget.id}` : '/budgets', {
        method: editingBudget ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });

      setIsBudgetModalOpen(false);
      await fetchBudgets();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save budget.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingBudget) return;
    try {
      setIsDeleting(true);
      await apiRequest(`/budgets/${deletingBudget.id}`, { method: 'DELETE' });
      setDeletingBudget(null);
      await fetchBudgets();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Unable to delete budget.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExportExcel = () => {
    const rowsXml = budgets
      .map((budget) => {
        const billNumbers = budget.bills.map((b) => b.bill_number).join(', ') || '—';
        const vendorNames =
          Array.from(new Set(budget.bills.map((b) => b.vendor_name))).join(', ') || '—';
        const billAmounts =
          budget.bills.map((b) => formatINR(b.bill_amount)).join(', ') || '—';

        return `
      <Row>
        <Cell><Data ss:Type="String">${escapeXml(budget.budget_date || '—')}</Data></Cell>
        <Cell ss:StyleID="Currency"><Data ss:Type="Number">${budget.allocated_amount}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(billNumbers)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(vendorNames)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(billAmounts)}</Data></Cell>
        <Cell ss:StyleID="Currency"><Data ss:Type="Number">${budget.utilized_amount}</Data></Cell>
        <Cell ss:StyleID="Currency"><Data ss:Type="Number">${budget.pending_budget}</Data></Cell>
        <Cell ss:StyleID="Percent"><Data ss:Type="Number">${budget.utilization_rate / 100}</Data></Cell>
      </Row>`;
      })
      .join('');

    const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Title">
      <Font ss:Bold="1" ss:Size="14" ss:Color="#0F172A"/>
    </Style>
    <Style ss:ID="TableHeader">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#0355A2" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Currency">
      <NumberFormat ss:Format="&quot;₹&quot;#,##0.00"/>
    </Style>
    <Style ss:ID="Percent">
      <NumberFormat ss:Format="0.00%"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Budget Records">
    <Table>
      <Column ss:Width="100"/>
      <Column ss:Width="130"/>
      <Column ss:Width="180"/>
      <Column ss:Width="180"/>
      <Column ss:Width="180"/>
      <Column ss:Width="130"/>
      <Column ss:Width="130"/>
      <Column ss:Width="110"/>
      <Row>
        <Cell ss:StyleID="Title"><Data ss:Type="String">VVK Engineering - Budget Management Report</Data></Cell>
      </Row>
      <Row/>
      <Row>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Budget Date</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Allocated Budget</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Selected Bill Numbers</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Vendor Names</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Bill Amounts</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Total Utilized Amount</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Remaining Budget</Data></Cell>
        <Cell ss:StyleID="TableHeader"><Data ss:Type="String">Utilization (%)</Data></Cell>
      </Row>
      ${rowsXml}
    </Table>
  </Worksheet>
</Workbook>`;

    const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vvk-engg-budget-records-${new Date().toISOString().slice(0, 10)}.xls`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Main Page Header: Only + Add Budget and Export Excel */}
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-vvk-50 p-2.5 text-vvk-700">
            <PieChart className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Budget Plan
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={budgets.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={openAddBudgetModal}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-vvk-700 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-vvk-800"
            >
              <Plus className="h-4 w-4" />
              Add Budget
            </button>
          )}
        </div>
      </header>

      {pageError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs sm:text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      {/* Saved Budget Records Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Allocated Budget</th>
                <th className="px-4 py-3 text-center">Total Bills</th>
                <th className="px-4 py-3 text-right">Utilized Amount</th>
                <th className="px-4 py-3 text-right">Pending Budget</th>
                <th className="px-4 py-3">Utilization</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading budget records...
                  </td>
                </tr>
              ) : budgets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    <Wallet className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-2 font-semibold text-slate-600">No budget records yet</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Click <strong>+ Add Budget</strong> to allocate a budget and link pending payment bills.
                    </p>
                  </td>
                </tr>
              ) : (
                budgets.map((budget) => {
                  const rate = Number(budget.utilization_rate || 0);
                  const barColor =
                    rate > 100
                      ? 'bg-rose-600'
                      : rate >= 80
                        ? 'bg-amber-500'
                        : 'bg-vvk-600';
                  return (
                    <tr key={budget.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {budget.budget_date || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-slate-900 whitespace-nowrap">
                        {formatINR(budget.allocated_amount)}
                      </td>
                      <td className="px-4 py-3.5 text-center font-bold text-vvk-700 whitespace-nowrap">
                        {budget.total_bills}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-amber-600 whitespace-nowrap">
                        {formatINR(budget.utilized_amount)}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-bold whitespace-nowrap ${
                          budget.pending_budget < 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {formatINR(budget.pending_budget)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex min-w-28 items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
                            />
                          </div>
                          <span
                            className={`text-xs font-bold whitespace-nowrap ${
                              rate > 100 ? 'text-rose-600' : 'text-slate-700'
                            }`}
                          >
                            {rate.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingBudget(budget)}
                            title="View budget details"
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditBudgetModal(budget)}
                                title="Edit budget"
                                className="rounded-lg p-2 text-vvk-700 hover:bg-vvk-50"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingBudget(budget)}
                                title="Delete budget"
                                className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Budget Popup */}
      {isBudgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <div className="my-auto w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {editingBudget ? 'Edit Budget' : 'Add Budget'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Allocate budget and select bills from Pending Payments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBudgetModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveBudget} className="space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={budgetDate}
                    onChange={(e) => setBudgetDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-semibold text-slate-900 focus:border-vvk-500 focus:outline-none focus:ring-2 focus:ring-vvk-100"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Total Allocated Budget (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="e.g. 500000"
                    value={allocatedBudget}
                    onChange={(e) => setAllocatedBudget(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-bold text-slate-900 focus:border-vvk-500 focus:outline-none focus:ring-2 focus:ring-vvk-100"
                  />
                </div>
              </div>

              {/* Automatic Utilization Card */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Utilization
                  </span>
                  <span
                    className={`text-sm font-extrabold ${
                      utilizationPercent > 100 ? 'text-rose-600' : 'text-vvk-700'
                    }`}
                  >
                    {utilizationPercent.toFixed(1)}%
                  </span>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      utilizationPercent > 100
                        ? 'bg-rose-600'
                        : utilizationPercent >= 80
                          ? 'bg-amber-500'
                          : 'bg-vvk-600'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, utilizationPercent))}%` }}
                  />
                </div>

                <div className="flex flex-wrap justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    Utilized: <strong className="text-amber-600">{formatINR(utilizedAmount)}</strong>
                  </span>
                  <span className="font-semibold text-slate-700">
                    Remaining:{' '}
                    <strong className={remainingBudget < 0 ? 'text-rose-600' : 'text-emerald-600'}>
                      {formatINR(remainingBudget)}
                    </strong>
                  </span>
                </div>

                {utilizationPercent > 100 && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Warning: Selected bills exceed the Total Allocated Budget ({utilizationPercent.toFixed(1)}%).
                    </span>
                  </div>
                )}
              </div>

              {/* Add Bill Section */}
              <div className="rounded-2xl border border-dashed border-slate-300 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-800">
                      Selected Pending Bills ({selectedBills.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Connected to Pending Payments database.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openAddBillPicker()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-vvk-200 bg-vvk-50 px-3.5 py-2 text-xs font-bold text-vvk-700 transition hover:bg-vvk-100"
                  >
                    <Plus className="h-4 w-4" />
                    Add Bill
                  </button>
                </div>

                {selectedBills.length > 0 && (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                    {selectedBills.map((bill) => (
                      <div
                        key={bill.payment_id ?? bill.bill_number}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-vvk-700 truncate">
                            {bill.bill_number}
                          </div>
                          <div className="text-slate-500 truncate">
                            {bill.vendor_name} · {bill.bill_date || '—'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold text-slate-800">
                            {formatINR(bill.bill_amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeSelectedBill(bill.payment_id)}
                            className="rounded p-1 text-rose-500 hover:bg-rose-50"
                            title="Remove bill"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsBudgetModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-vvk-700 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-vvk-800 disabled:opacity-60"
                >
                  {isSaving ? 'Saving...' : editingBudget ? 'Update Budget' : 'Save Budget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Bill Modal (Select from Pending Payments) */}
      {isBillPickerOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="flex items-start justify-between border-b border-slate-100 p-5">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Select Pending Payment Bills
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Select one or more bills from Pending Payments. Already allocated bills are excluded.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBillPickerOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-2.5 text-xs">
              <span className="font-bold text-slate-600">
                {draftSelectedIds.length} of {pendingBills.length} selected
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSelectAllBills}
                  disabled={pendingBills.length === 0}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-vvk-700 hover:bg-vvk-50 disabled:opacity-50"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={handleDeselectAllBills}
                  disabled={draftSelectedIds.length === 0}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                >
                  Deselect All
                </button>
              </div>
            </div>

            {billPickerError && (
              <div className="mx-5 mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                {billPickerError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5">
              {isLoadingBills ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  Loading pending payment bills...
                </p>
              ) : pendingBills.length === 0 ? (
                <div className="py-10 text-center">
                  <FileText className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-semibold text-slate-600">
                    No available pending payment bills
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    All pending payment bills are either paid or already allocated to a budget.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingBills.map((bill) => {
                    const checked = draftSelectedIds.includes(bill.id);
                    const disabled = Boolean(bill.is_allocated);
                    return (
                      <label
                        key={bill.id}
                        className={`flex items-center gap-3 rounded-xl border p-3.5 transition ${
                          disabled
                            ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-65'
                            : checked
                              ? 'cursor-pointer border-vvk-300 bg-vvk-50/50'
                              : 'cursor-pointer border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleDraftBill(bill.id)}
                          className="h-4 w-4 rounded border-slate-300 accent-vvk-700 disabled:cursor-not-allowed"
                        />
                        <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-4 gap-1 sm:gap-3 items-center text-xs">
                          <div className="font-mono font-bold text-vvk-700 truncate flex items-center gap-1.5">
                            <span>{bill.bill_number}</span>
                            {disabled && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-sans font-bold text-slate-600">
                                Allocated
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-slate-800 truncate">
                            {bill.vendor_name}
                          </div>
                          <div className="font-mono text-slate-500">
                            {bill.bill_date || '—'}
                          </div>
                          <div className="font-bold text-slate-900 sm:text-right">
                            {formatINR(bill.bill_amount)}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setIsBillPickerOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBills}
                className="rounded-xl bg-vvk-700 px-5 py-2 text-xs font-bold text-white hover:bg-vvk-800"
              >
                Confirm Selection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Budget Modal */}
      {viewingBudget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Budget Details ({viewingBudget.budget_date || '—'})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{viewingBudget.budget_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingBudget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <div className="text-slate-400 font-bold uppercase text-[10px]">Allocated</div>
                <div className="mt-1 font-extrabold text-slate-900">
                  {formatINR(viewingBudget.allocated_amount)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <div className="text-slate-400 font-bold uppercase text-[10px]">Utilized</div>
                <div className="mt-1 font-extrabold text-amber-600">
                  {formatINR(viewingBudget.utilized_amount)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <div className="text-slate-400 font-bold uppercase text-[10px]">Remaining</div>
                <div
                  className={`mt-1 font-extrabold ${
                    viewingBudget.pending_budget < 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {formatINR(viewingBudget.pending_budget)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200">
                <div className="text-slate-400 font-bold uppercase text-[10px]">Utilization</div>
                <div className="mt-1 font-extrabold text-vvk-700">
                  {viewingBudget.utilization_rate.toFixed(1)}%
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Allocated Pending Bills ({viewingBudget.bills.length})
              </h4>
              {viewingBudget.bills.length === 0 ? (
                <p className="text-xs text-slate-400">No bills attached to this budget.</p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Bill Number</th>
                        <th className="px-3 py-2">Vendor Name</th>
                        <th className="px-3 py-2">Bill Date</th>
                        <th className="px-3 py-2 text-right">Bill Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {viewingBudget.bills.map((bill, idx) => (
                        <tr key={`${bill.payment_id ?? idx}`}>
                          <td className="px-3 py-2 font-mono font-bold text-vvk-700">
                            {bill.bill_number}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            {bill.vendor_name}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-500">
                            {bill.bill_date || '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-slate-900">
                            {formatINR(bill.bill_amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Popup */}
      {deletingBudget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-rose-50 p-2.5 text-rose-600">
                <Trash2 className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Delete Budget?</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Are you sure you want to delete the budget from{' '}
                  <strong className="text-slate-800">{deletingBudget.budget_date || deletingBudget.budget_code}</strong>? The original bills in Pending Payments will not be deleted.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingBudget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
