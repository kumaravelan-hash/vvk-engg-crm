import * as XLSX from 'xlsx';
import { formatDisplayDate, readSpreadsheetMatrix } from './paymentImport';

export interface VendorUploadRow {
  vendorName: string;
  gstin: string;
  contactPersonName: string;
  contactPersonNumber: string;
  contactPersonEmail: string;
  bankName: string;
  panNumber: string;
  bankAccountNumber: string;
  bankBranch: string;
  ifscCode: string;
  address: string;
  state: string;
  country: string;
  zipcode: string;
}

export interface VendorExportRecord {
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
}

export const VENDOR_CSV_TEMPLATE =
  'Vendor Name,Bank Name,Account No,IFSC Code,Contact No,GST No,Contact Person,Email,PAN Number,Branch\n';

function cleanVendorCell(raw: unknown): string {
  const value = String(raw ?? '').trim();
  return value === '-' ? '' : value;
}

/** Parse vendor spreadsheet rows (supports title rows like "VENDOR DATA BASE" above the header row). */
export function parseVendorSpreadsheetRows(rawRows: unknown[][]): VendorUploadRow[] {
  const headerIdx = rawRows.findIndex((row) => {
    const normalized = row.map((cell) => String(cell ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''));
    return normalized.includes('vendorname') || normalized.includes('vendor') || normalized.includes('suppliername');
  });

  if (headerIdx < 0 || rawRows.length - headerIdx < 2) {
    throw new Error(
      'Invalid headers or empty file. Include a "Vendor Name" column (e.g., Vendor Name, Bank Name, Account No, IFSC Code, Contact No, GST No).'
    );
  }

  const headers = rawRows[headerIdx].map((cell) =>
    String(cell ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  );

  const findCol = (...names: string[]) => {
    for (const name of names) {
      const idx = headers.indexOf(name);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const vendorNameIdx = findCol('vendorname', 'vendor', 'suppliername');
  const gstinIdx = findCol('gstno', 'gstin', 'gstnumber', 'gst');
  const contactPersonIdx = findCol('contactperson', 'contactpersonname');
  const contactNumberIdx = findCol('contactno', 'contactnumber', 'contactpersonnumber', 'phone', 'mobile', 'mobileno');
  const contactEmailIdx = findCol('email', 'contactemail', 'contactpersonemail');
  const bankNameIdx = findCol('bankname', 'bank');
  const accountNoIdx = findCol('accountno', 'accountnumber', 'bankaccountnumber', 'acno', 'accno');
  const ifscIdx = findCol('ifsccode', 'ifsc');
  const panIdx = findCol('panno', 'pannumber', 'pan');
  const branchIdx = findCol('branch', 'bankbranch');
  const addressIdx = findCol('address', 'communicationaddress');
  const stateIdx = findCol('state');
  const countryIdx = findCol('country');
  const zipcodeIdx = findCol('zipcode', 'pincode', 'zip');

  const vendors: VendorUploadRow[] = [];

  for (const row of rawRows.slice(headerIdx + 1)) {
    const get = (idx: number) => (idx >= 0 ? cleanVendorCell(row[idx]) : '');
    const vendorName = get(vendorNameIdx);
    if (!vendorName) continue;

    vendors.push({
      vendorName,
      gstin: get(gstinIdx).toUpperCase(),
      contactPersonName: get(contactPersonIdx),
      contactPersonNumber: get(contactNumberIdx),
      contactPersonEmail: get(contactEmailIdx).toLowerCase(),
      bankName: get(bankNameIdx),
      panNumber: get(panIdx).toUpperCase(),
      bankAccountNumber: get(accountNoIdx),
      bankBranch: get(branchIdx),
      ifscCode: get(ifscIdx).toUpperCase(),
      address: get(addressIdx),
      state: get(stateIdx),
      country: get(countryIdx) || 'India',
      zipcode: get(zipcodeIdx),
    });
  }

  return vendors;
}

/** Parse either an Excel (.xlsx/.xls) or CSV (.csv) vendor file. */
export async function parseVendorUploadFile(file: File): Promise<VendorUploadRow[]> {
  const matrix = await readSpreadsheetMatrix(file);
  const vendors = parseVendorSpreadsheetRows(matrix);
  if (vendors.length === 0) {
    throw new Error('No valid vendor rows found in the uploaded file.');
  }
  return vendors;
}

/** Export the current vendor directory to an .xlsx workbook. */
export function exportVendorsToExcel(vendors: VendorExportRecord[], includeBankDetails: boolean): void {
  const rows = vendors.map((vendor, index) => {
    const base: Record<string, string | number> = {
      'S.No': index + 1,
      'Vendor Code': vendor.vendor_code,
      'Vendor Name': vendor.vendor_name,
      'GST No': vendor.gstin || '',
      'Contact Person': vendor.contact_person_name || '',
      'Contact No': vendor.contact_person_number || '',
      'Email': vendor.contact_person_email || '',
    };

    if (includeBankDetails) {
      base['Bank Name'] = vendor.bank_name || '';
      base['Account No'] = vendor.bank_account_number || '';
      base['IFSC Code'] = vendor.ifsc_code || '';
      base['Branch'] = vendor.bank_branch || '';
      base['PAN Number'] = vendor.pan_number || '';
    }

    base['Address'] = [vendor.address, vendor.state, vendor.country, vendor.zipcode].filter(Boolean).join(', ');
    return base;
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = includeBankDetails
    ? [
        { wch: 7 },
        { wch: 16 },
        { wch: 32 },
        { wch: 18 },
        { wch: 20 },
        { wch: 22 },
        { wch: 24 },
        { wch: 28 },
        { wch: 22 },
        { wch: 15 },
        { wch: 18 },
        { wch: 14 },
        { wch: 30 },
      ]
    : [
        { wch: 7 },
        { wch: 16 },
        { wch: 32 },
        { wch: 18 },
        { wch: 20 },
        { wch: 22 },
        { wch: 24 },
        { wch: 30 },
      ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Vendors');
  const today = formatDisplayDate(new Date().toISOString().slice(0, 10));
  XLSX.writeFile(workbook, `vvk-engg-vendors-${today}.xlsx`);
}
