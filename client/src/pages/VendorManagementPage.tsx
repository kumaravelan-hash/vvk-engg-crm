import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Download,
  FileSpreadsheet,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  exportVendorsToExcel,
  parseVendorUploadFile,
  VENDOR_CSV_TEMPLATE,
} from '../lib/vendorImport';

interface Vendor {
  id: number;
  vendor_code: string;
  vendor_name: string;
  gstin: string | null;
  pan_number: string | null;
  contact_person_name: string | null;
  contact_person_number: string | null;
  contact_person_email: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_branch: string | null;
  ifsc_code: string | null;
  address: string | null;
  state: string | null;
  country: string | null;
  zipcode: string | null;
  billing_address: string | null;
  billing_state: string | null;
  billing_country: string | null;
  billing_zipcode: string | null;
}

interface VendorForm {
  vendorName: string;
  gstin: string;
  panNumber: string;
  contactPersonName: string;
  contactPersonNumber: string;
  contactPersonEmail: string;
  bankName: string;
  bankAccountNumber: string;
  bankBranch: string;
  ifscCode: string;
  address: string;
  state: string;
  country: string;
  zipcode: string;
  billingAddress: string;
  billingState: string;
  billingCountry: string;
  billingZipcode: string;
}

const emptyForm: VendorForm = {
  vendorName: '',
  gstin: '',
  panNumber: '',
  contactPersonName: '',
  contactPersonNumber: '',
  contactPersonEmail: '',
  bankName: '',
  bankAccountNumber: '',
  bankBranch: '',
  ifscCode: '',
  address: '',
  state: '',
  country: 'India',
  zipcode: '',
  billingAddress: '',
  billingState: '',
  billingCountry: 'India',
  billingZipcode: '',
};

const inputClass = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-vvk-500 focus:bg-white focus:ring-2 focus:ring-vvk-100';
const billingInputClass = `${inputClass} disabled:cursor-not-allowed disabled:opacity-60`;

export default function VendorManagementPage() {
  const { hasPermission } = useAuth();
  const canManageVendors = hasPermission('payments.create');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [search, setSearch] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [viewingVendor, setViewingVendor] = useState<Vendor | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Vendor | null>(null);
  const [form, setForm] = useState<VendorForm>(emptyForm);
  const [isBillingAddressSame, setIsBillingAddressSame] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const bulkFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      setPageError(null);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        const response = await apiRequest<{ success: boolean; vendors: Vendor[] }>(
          `/vendors?${params.toString()}`
        );
        if (active && response.success) setVendors(response.vendors);
      } catch (error) {
        if (active) setPageError(error instanceof Error ? error.message : 'Unable to load vendors.');
      } finally {
        if (active) setIsLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, refreshKey]);

  const openCreateForm = () => {
    setViewingVendor(null);
    setSelectedVendor(null);
    setForm({ ...emptyForm });
    setIsBillingAddressSame(false);
    setFormError(null);
    setFormMode('create');
  };

  const openEditForm = (vendor: Vendor) => {
    setViewingVendor(null);
    setSelectedVendor(vendor);
    setForm({
      vendorName: vendor.vendor_name,
      gstin: vendor.gstin || '',
      panNumber: vendor.pan_number || '',
      contactPersonName: vendor.contact_person_name || '',
      contactPersonNumber: vendor.contact_person_number || '',
      contactPersonEmail: vendor.contact_person_email || '',
      bankName: vendor.bank_name || '',
      bankAccountNumber: vendor.bank_account_number || '',
      bankBranch: vendor.bank_branch || '',
      ifscCode: vendor.ifsc_code || '',
      address: vendor.address || '',
      state: vendor.state || '',
      country: vendor.country || '',
      zipcode: vendor.zipcode || '',
      billingAddress: vendor.billing_address || '',
      billingState: vendor.billing_state || '',
      billingCountry: vendor.billing_country || '',
      billingZipcode: vendor.billing_zipcode || '',
    });
    const communicationHasDetails = Boolean(
      vendor.address?.trim() || vendor.state?.trim() || vendor.zipcode?.trim()
    );
    setIsBillingAddressSame(
      communicationHasDetails
      && (vendor.address || '') === (vendor.billing_address || '')
      && (vendor.state || '') === (vendor.billing_state || '')
      && (vendor.country || '') === (vendor.billing_country || '')
      && (vendor.zipcode || '') === (vendor.billing_zipcode || '')
    );
    setFormError(null);
    setFormMode('edit');
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setIsSaving(true);
    const payload = {
      vendorName: form.vendorName.trim(),
      gstin: form.gstin.trim().toUpperCase(),
      panNumber: form.panNumber.trim().toUpperCase(),
      contactPersonName: form.contactPersonName.trim(),
      contactPersonNumber: form.contactPersonNumber.trim(),
      contactPersonEmail: form.contactPersonEmail.trim(),
      bankName: form.bankName.trim(),
      bankAccountNumber: form.bankAccountNumber.trim(),
      bankBranch: form.bankBranch.trim(),
      ifscCode: form.ifscCode.trim().toUpperCase(),
      address: form.address.trim(),
      state: form.state.trim(),
      country: form.country.trim(),
      zipcode: form.zipcode.trim(),
      billingAddress: form.billingAddress.trim(),
      billingState: form.billingState.trim(),
      billingCountry: form.billingCountry.trim(),
      billingZipcode: form.billingZipcode.trim(),
    };

    try {
      if (formMode === 'edit' && selectedVendor) {
        await apiRequest(`/vendors/${selectedVendor.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/vendors', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setFormMode(null);
      setSelectedVendor(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save vendor.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    setIsDeleting(true);
    setPageError(null);
    try {
      await apiRequest(`/vendors/${deleteCandidate.id}`, { method: 'DELETE' });
      setDeleteCandidate(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Unable to delete vendor.');
    } finally {
      setIsDeleting(false);
    }
  };

  const updateForm = (field: keyof VendorForm, value: string) => {
    const billingFieldByCommunicationField: Partial<Record<keyof VendorForm, keyof VendorForm>> = {
      address: 'billingAddress',
      state: 'billingState',
      country: 'billingCountry',
      zipcode: 'billingZipcode',
    };
    const billingField = billingFieldByCommunicationField[field];
    if (billingField && isBillingAddressSame) {
      setForm((current) => ({ ...current, [field]: value, [billingField]: value }));
      return;
    }

    if (field === 'billingAddress' || field === 'billingState'
      || field === 'billingCountry' || field === 'billingZipcode') {
      setIsBillingAddressSame(false);
    }
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSameAsCommunicationChange = (checked: boolean) => {
    setIsBillingAddressSame(checked);
    if (checked) {
      setForm((current) => ({
        ...current,
        billingAddress: current.address,
        billingState: current.state,
        billingCountry: current.country,
        billingZipcode: current.zipcode,
      }));
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([VENDOR_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vvk-engg-vendor-upload-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadStatus(null);
    setIsUploading(true);
    try {
      const parsedVendors = await parseVendorUploadFile(file);
      const BATCH_SIZE = 200;
      let totalCreated = 0;
      let totalUpdated = 0;
      for (let offset = 0; offset < parsedVendors.length; offset += BATCH_SIZE) {
        const chunk = parsedVendors.slice(offset, offset + BATCH_SIZE);
        const result = await apiRequest<{ success: boolean; created: number; updated: number }>('/vendors/bulk', {
          method: 'POST',
          body: JSON.stringify({ vendors: chunk }),
        });
        totalCreated += result.created || 0;
        totalUpdated += result.updated || 0;
      }

      setUploadStatus({
        type: 'success',
        message: `Successfully processed ${totalCreated + totalUpdated} vendors (${totalCreated} created, ${totalUpdated} updated).`,
      });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setUploadStatus({
        type: 'error',
        message: error instanceof Error ? error.message : 'Vendor bulk upload failed.',
      });
    } finally {
      setIsUploading(false);
      if (bulkFileRef.current) bulkFileRef.current.value = '';
    }
  };

  const locationText = (vendor: Vendor) =>
    [vendor.state, vendor.country, vendor.zipcode].filter(Boolean).join(', ');
  const billingLocationText = (vendor: Vendor) =>
    [vendor.billing_state, vendor.billing_country, vendor.billing_zipcode].filter(Boolean).join(', ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
            <Building2 className="h-7 w-7 text-vvk-700" />
            Vendor Management
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Keep vendor tax, contact, bank, and communication details together.
          </p>
        </div>
        <div className="flex flex-col flex-wrap gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => exportVendorsToExcel(vendors, canManageVendors)}
            disabled={vendors.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Download Excel
          </button>

          {canManageVendors && (
            <>
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:text-sm"
              >
                <Download className="h-4 w-4" />
                Download Template
              </button>
              <button
                type="button"
                onClick={() => bulkFileRef.current?.click()}
                disabled={isUploading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
              >
                <Upload className="h-4 w-4" />
                {isUploading ? 'Uploading...' : 'Bulk Upload'}
              </button>
              <input
                ref={bulkFileRef}
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="hidden"
                onChange={handleBulkUpload}
              />
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-vvk-700 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-vvk-800/20 transition hover:bg-vvk-800 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                Add Vendor
              </button>
            </>
          )}
        </div>
      </div>

      {uploadStatus && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold ${
            uploadStatus.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-rose-200 bg-rose-50 text-rose-700'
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

      {pageError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="font-cta text-base font-extrabold text-slate-900">Vendor Directory</h2>
            <p className="mt-1 text-xs text-slate-500">
              {vendors.length} {vendors.length === 1 ? 'vendor' : 'vendors'} shown
            </p>
          </div>
          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search vendor, GSTIN, contact, or bank details..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-vvk-500 focus:bg-white focus:ring-2 focus:ring-vvk-100"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1550px] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Vendor</th>
                <th className="px-5 py-3">GSTIN</th>
                <th className="px-5 py-3">Contact Person</th>
                <th className="px-5 py-3">Communication Address</th>
                <th className="px-5 py-3">Billing Address</th>
                {canManageVendors && <th className="px-5 py-3">PAN Number</th>}
                {canManageVendors && <th className="px-5 py-3">Bank Name</th>}
                {canManageVendors && <th className="px-5 py-3">Bank Account Number</th>}
                {canManageVendors && <th className="px-5 py-3">Branch</th>}
                {canManageVendors && <th className="px-5 py-3">IFSC Code</th>}
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr><td colSpan={canManageVendors ? 11 : 6} className="px-5 py-12 text-center text-sm text-slate-500">Loading vendors...</td></tr>
              ) : vendors.length === 0 ? (
                <tr>
                  <td colSpan={canManageVendors ? 11 : 6} className="px-5 py-12 text-center">
                    <Building2 className="mx-auto mb-3 h-8 w-8 text-slate-300" />
                    <p className="font-semibold text-slate-700">{search ? 'No matching vendors found.' : 'No vendors added yet.'}</p>
                    <p className="mt-1 text-xs text-slate-500">Add a vendor to make their details available during invoice entry.</p>
                  </td>
                </tr>
              ) : vendors.map((vendor) => (
                <tr key={vendor.id} className="align-top transition hover:bg-slate-50/80">
                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => setViewingVendor(vendor)}
                      className="text-left font-bold text-vvk-800 hover:underline"
                    >
                      {vendor.vendor_name}
                    </button>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">{vendor.vendor_code}</div>
                  </td>
                  <td className="px-5 py-4 font-mono text-xs text-slate-600">{vendor.gstin || '—'}</td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2 font-semibold text-slate-800">
                      <UserRound className="h-3.5 w-3.5 text-slate-400" />
                      {vendor.contact_person_name || '—'}
                    </div>
                    {vendor.contact_person_number && (
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <Phone className="h-3 w-3" />{vendor.contact_person_number}
                      </div>
                    )}
                    {vendor.contact_person_email && (
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <Mail className="h-3 w-3" />{vendor.contact_person_email}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex max-w-xs items-start gap-2 text-xs text-slate-600">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>
                        {vendor.address && <span className="block">{vendor.address}</span>}
                        <span>{locationText(vendor) || '—'}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="max-w-xs text-xs text-slate-600">
                      {vendor.billing_address && <span className="block">{vendor.billing_address}</span>}
                      <span>{billingLocationText(vendor) || '—'}</span>
                    </div>
                  </td>
                  {canManageVendors && (
                    <>
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-slate-700">{vendor.pan_number || '—'}</td>
                      <td className="px-5 py-4 text-xs text-slate-700">{vendor.bank_name || '—'}</td>
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-slate-700">{vendor.bank_account_number || '—'}</td>
                      <td className="px-5 py-4 text-xs text-slate-700">{vendor.bank_branch || '—'}</td>
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-slate-700">{vendor.ifsc_code || '—'}</td>
                    </>
                  )}
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setViewingVendor(vendor)}
                        className="rounded-lg px-2.5 py-2 text-xs font-bold text-vvk-700 hover:bg-vvk-50"
                      >
                        View
                      </button>
                      {canManageVendors && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(vendor)}
                            aria-label={`Edit ${vendor.vendor_name}`}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-vvk-700"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(vendor)}
                            aria-label={`Delete ${vendor.vendor_name}`}
                            className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
          <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-8">
            <div className="mb-6 flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-cta text-xl font-extrabold text-slate-900">
                  {formMode === 'edit' ? 'Edit Vendor' : 'Add Vendor'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">Enter vendor and contact information.</p>
              </div>
              <button
                type="button"
                onClick={() => setFormMode(null)}
                aria-label="Close vendor form"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-6">
              <section>
                <h3 className="mb-4 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-vvk-800">
                  Vendor Details
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="vendor-bank-name" className="mb-1.5 block text-xs font-bold text-slate-700">Bank Name</label>
                    <input
                      id="vendor-bank-name"
                      maxLength={150}
                      value={form.bankName}
                      onChange={(event) => updateForm('bankName', event.target.value)}
                      placeholder="Name of the bank"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-name" className="mb-1.5 block text-xs font-bold text-slate-700">Vendor Name *</label>
                    <input
                      id="vendor-name"
                      required
                      maxLength={150}
                      value={form.vendorName}
                      onChange={(event) => updateForm('vendorName', event.target.value)}
                      placeholder="Enter registered vendor name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-gstin" className="mb-1.5 block text-xs font-bold text-slate-700">GSTIN Number</label>
                    <input
                      id="vendor-gstin"
                      maxLength={15}
                      value={form.gstin}
                      onChange={(event) => updateForm('gstin', event.target.value.toUpperCase())}
                      placeholder="15-character GSTIN"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-pan" className="mb-1.5 block text-xs font-bold text-slate-700">PAN Card Number</label>
                    <input
                      id="vendor-pan"
                      maxLength={10}
                      value={form.panNumber}
                      onChange={(event) => updateForm('panNumber', event.target.value.toUpperCase())}
                      placeholder="10-character PAN"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-4 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-vvk-800">
                  Bank Details
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="vendor-bank-account" className="mb-1.5 block text-xs font-bold text-slate-700">Bank Account Number</label>
                    <input
                      id="vendor-bank-account"
                      maxLength={34}
                      value={form.bankAccountNumber}
                      onChange={(event) => updateForm('bankAccountNumber', event.target.value)}
                      placeholder="Enter bank account number"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-bank-branch" className="mb-1.5 block text-xs font-bold text-slate-700">Branch</label>
                    <input
                      id="vendor-bank-branch"
                      maxLength={150}
                      value={form.bankBranch}
                      onChange={(event) => updateForm('bankBranch', event.target.value)}
                      placeholder="Bank branch"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="vendor-ifsc" className="mb-1.5 block text-xs font-bold text-slate-700">IFSC Code</label>
                    <input
                      id="vendor-ifsc"
                      maxLength={11}
                      value={form.ifscCode}
                      onChange={(event) => updateForm('ifscCode', event.target.value.toUpperCase())}
                      placeholder="11-character IFSC code"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-4 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-vvk-800">
                  Contact Person
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contact-name" className="mb-1.5 block text-xs font-bold text-slate-700">Contact Person Name</label>
                    <input
                      id="contact-name"
                      maxLength={120}
                      value={form.contactPersonName}
                      onChange={(event) => updateForm('contactPersonName', event.target.value)}
                      placeholder="Full name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-number" className="mb-1.5 block text-xs font-bold text-slate-700">Contact Person Number</label>
                    <input
                      id="contact-number"
                      type="tel"
                      maxLength={25}
                      value={form.contactPersonNumber}
                      onChange={(event) => updateForm('contactPersonNumber', event.target.value)}
                      placeholder="+91 98765 43210"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="contact-email" className="mb-1.5 block text-xs font-bold text-slate-700">Contact Person Mail ID</label>
                    <input
                      id="contact-email"
                      type="email"
                      maxLength={254}
                      value={form.contactPersonEmail}
                      onChange={(event) => updateForm('contactPersonEmail', event.target.value)}
                      placeholder="name@company.com"
                      className={inputClass}
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-4 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-vvk-800">
                  Communication Address
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="vendor-address" className="mb-1.5 block text-xs font-bold text-slate-700">Address</label>
                    <textarea
                      id="vendor-address"
                      rows={3}
                      value={form.address}
                      onChange={(event) => updateForm('address', event.target.value)}
                      placeholder="Street, building, area"
                      className={`${inputClass} resize-y`}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-state" className="mb-1.5 block text-xs font-bold text-slate-700">State</label>
                    <input
                      id="vendor-state"
                      maxLength={100}
                      value={form.state}
                      onChange={(event) => updateForm('state', event.target.value)}
                      placeholder="State"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-country" className="mb-1.5 block text-xs font-bold text-slate-700">Country</label>
                    <input
                      id="vendor-country"
                      maxLength={100}
                      value={form.country}
                      onChange={(event) => updateForm('country', event.target.value)}
                      placeholder="Country"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-zipcode" className="mb-1.5 block text-xs font-bold text-slate-700">Zipcode</label>
                    <input
                      id="vendor-zipcode"
                      maxLength={20}
                      value={form.zipcode}
                      onChange={(event) => updateForm('zipcode', event.target.value)}
                      placeholder="Postal / ZIP code"
                      className={inputClass}
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-4 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-vvk-800">
                  Billing Address
                </h3>
                <label htmlFor="same-as-communication" className="mb-4 flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                  <input
                    id="same-as-communication"
                    type="checkbox"
                    checked={isBillingAddressSame}
                    onChange={(event) => handleSameAsCommunicationChange(event.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-vvk-700"
                  />
                  Same as Communication Address
                </label>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="vendor-billing-address" className="mb-1.5 block text-xs font-bold text-slate-700">Address</label>
                    <textarea
                      id="vendor-billing-address"
                      rows={3}
                      maxLength={2000}
                      value={form.billingAddress}
                      onChange={(event) => updateForm('billingAddress', event.target.value)}
                      disabled={isBillingAddressSame}
                      placeholder="Billing street, building, area"
                      className={`${billingInputClass} resize-y`}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-billing-state" className="mb-1.5 block text-xs font-bold text-slate-700">State</label>
                    <input
                      id="vendor-billing-state"
                      maxLength={100}
                      value={form.billingState}
                      onChange={(event) => updateForm('billingState', event.target.value)}
                      disabled={isBillingAddressSame}
                      placeholder="State"
                      className={billingInputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-billing-country" className="mb-1.5 block text-xs font-bold text-slate-700">Country</label>
                    <input
                      id="vendor-billing-country"
                      maxLength={100}
                      value={form.billingCountry}
                      onChange={(event) => updateForm('billingCountry', event.target.value)}
                      disabled={isBillingAddressSame}
                      placeholder="Country"
                      className={billingInputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="vendor-billing-zipcode" className="mb-1.5 block text-xs font-bold text-slate-700">Zipcode</label>
                    <input
                      id="vendor-billing-zipcode"
                      maxLength={20}
                      value={form.billingZipcode}
                      onChange={(event) => updateForm('billingZipcode', event.target.value)}
                      disabled={isBillingAddressSame}
                      placeholder="Postal / ZIP code"
                      className={billingInputClass}
                    />
                  </div>
                </div>
              </section>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setFormMode(null)}
                  className="rounded-xl px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="rounded-xl bg-vvk-700 px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-vvk-800 disabled:opacity-60"
                >
                  {isSaving ? 'Saving...' : formMode === 'edit' ? 'Save Changes' : 'Create Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewingVendor && !formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-8">
            <div className="mb-6 flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs text-vvk-700">{viewingVendor.vendor_code}</p>
                <h2 className="mt-1 font-cta text-xl font-extrabold text-slate-900">{viewingVendor.vendor_name}</h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingVendor(null)}
                aria-label="Close vendor details"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-5 text-sm">
              <div>
                <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-vvk-800">Vendor Details</p>
                <p className="text-xs text-slate-500">GSTIN Number</p>
                <p className="mt-1 font-mono text-slate-800">{viewingVendor.gstin || '—'}</p>
                {canManageVendors && (
                  <>
                    <p className="mt-3 text-xs text-slate-500">PAN Card Number</p>
                    <p className="mt-1 font-mono text-slate-800">{viewingVendor.pan_number || '—'}</p>
                  </>
                )}
              </div>
              <div>
                <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-vvk-800">Contact Person</p>
                <p className="text-slate-800">{viewingVendor.contact_person_name || '—'}</p>
                <p className="mt-1 text-slate-600">{viewingVendor.contact_person_number || '—'}</p>
                <p className="mt-1 break-all text-slate-600">{viewingVendor.contact_person_email || '—'}</p>
              </div>
              {canManageVendors && (
                <div>
                  <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-vvk-800">Bank Details</p>
                  <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-slate-500">Bank Name</dt>
                      <dd className="mt-1 text-slate-800">{viewingVendor.bank_name || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Bank Account Number</dt>
                      <dd className="mt-1 break-all font-mono text-slate-800">{viewingVendor.bank_account_number || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Branch</dt>
                      <dd className="mt-1 text-slate-800">{viewingVendor.bank_branch || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">IFSC Code</dt>
                      <dd className="mt-1 font-mono text-slate-800">{viewingVendor.ifsc_code || '—'}</dd>
                    </div>
                  </dl>
                </div>
              )}
              <div>
                <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-vvk-800">Communication Address</p>
                <p className="whitespace-pre-wrap text-slate-800">{viewingVendor.address || '—'}</p>
                <p className="mt-1 text-slate-600">{locationText(viewingVendor) || '—'}</p>
              </div>
              <div>
                <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-vvk-800">Billing Address</p>
                <p className="whitespace-pre-wrap text-slate-800">{viewingVendor.billing_address || '—'}</p>
                <p className="mt-1 text-slate-600">{billingLocationText(viewingVendor) || '—'}</p>
              </div>
            </div>
            {canManageVendors && (
              <div className="mt-7 flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => openEditForm(viewingVendor)}
                  className="inline-flex items-center gap-2 rounded-xl bg-vvk-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-vvk-800"
                >
                  <Pencil className="h-4 w-4" /> Edit Vendor
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {deleteCandidate && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-vendor-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <h2 id="delete-vendor-title" className="font-cta text-lg font-extrabold text-slate-900">Delete vendor?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Delete <span className="font-bold text-slate-900">{deleteCandidate.vendor_name}</span>? Existing invoices keep their saved vendor name.
            </p>
            {pageError && <p role="alert" className="mt-3 text-xs text-rose-600">{pageError}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setDeleteCandidate(null); setPageError(null); }}
                disabled={isDeleting}
                className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting ? 'Deleting...' : 'Delete Vendor'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
