import * as XLSX from 'xlsx';
import { formatDisplayDate, type PaymentItem } from './payments';

export { formatDisplayDate };

export interface InvoiceUploadRow {
  invoiceNumber: string;
  invoiceDate: string;
  vendorName: string;
  totalAmount: number;
  amountPaid: number;
  dueDate: string;
  gstRate: number;
  gstType: 'intra_state' | 'inter_state';
  paymentMode: 'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'card';
  paymentDate: string;
  rtgsDoneDate?: string;
  referenceNumber?: string;
  paymentStatus?: 'unpaid' | 'paid' | 'partial' | 'overdue';
}

export interface BulkParseStats {
  totalSheetRows: number;
  importedCount: number;
  skippedSummaryOrBlank: number;
  skippedIncomplete: number;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

export function roundAmount(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatYmd(yearStr: string, rawMonth: string, rawDay: string): string {
  const yearNum = Number(yearStr);
  const monthNum = Number(rawMonth);
  const month = monthNum >= 1 && monthNum <= 12 ? monthNum : 1;
  const maxDay = new Date(yearNum, month, 0).getDate();
  const day = Math.min(Math.max(Number(rawDay) || 1, 1), maxDay);
  return `${yearStr}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Normalize CSV text dates and Excel numeric serial dates to YYYY-MM-DD. */
export function normalizeUploadDate(rawValue: unknown): string {
  if (rawValue === null || rawValue === undefined) return '';
  let value = String(rawValue).trim();
  if (!value) return '';

  // Handle Excel 1900 serial dates (e.g., 45331 -> 2024-02-09)
  if (/^\d{5}(\.\d+)?$/.test(value)) {
    const serial = Number(value);
    if (serial >= 25569 && serial <= 70000) {
      const utc = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
      return utc.toISOString().slice(0, 10);
    }
  }

  if (value.includes('&')) {
    value = value.split('&')[0].trim();
  }
  value = value.replace(/\-\./g, '-').replace(/\.\-/g, '-');

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const missingDot = value.match(/^(\d{1,2})[.\-\/](\d{1,2})(\d{4})$/);
  if (missingDot) {
    const [, day, month, year] = missingDot;
    return formatYmd(year, month, day);
  }

  const threeDigitYear = value.match(/^(\d{1,2})[.\-\/](\d{2})0(\d{2})$/);
  if (threeDigitYear) {
    const [, day, month, yy] = threeDigitYear;
    return formatYmd(`20${yy}`, month, day);
  }

  const dmy4 = value.match(/^(\d{1,2})[.\-\/](\d{1,2})[.\-\/](\d{4})$/);
  if (dmy4) {
    const [, day, rawMonth, year] = dmy4;
    return formatYmd(year, rawMonth, day);
  }

  const dmy2 = value.match(/^(\d{1,2})[.\-\/](\d{1,2})[.\-\/](\d{2})$/);
  if (dmy2) {
    const [, day, rawMonth, yy] = dmy2;
    return formatYmd(`20${yy}`, rawMonth, day);
  }

  const dMonY = value.match(/^(\d{1,2})[\s.\/\-]([A-Za-z]{3})[\s.\/\-](\d{2,4})$/);
  if (dMonY) {
    const [, day, mon, yr] = dMonY;
    const m = MONTH_MAP[mon.toLowerCase()];
    if (m) {
      const fullYear = yr.length === 2 ? `20${yr}` : yr;
      return `${fullYear}-${m}-${day.padStart(2, '0')}`;
    }
  }

  const yyyySlash = value.match(/^(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})$/);
  if (yyyySlash) {
    const [, year, month, day] = yyyySlash;
    return formatYmd(year, month, day);
  }

  return '';
}

export function parseUploadAmount(rawValue: unknown): number {
  if (typeof rawValue === 'number') return Number.isFinite(rawValue) ? rawValue : NaN;
  const cleaned = String(rawValue ?? '').replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '');
  if (!cleaned) return NaN;
  return Number(cleaned);
}

export function normalizePaymentStatus(rawValue: string): {
  status: 'unpaid' | 'paid' | 'partial' | 'overdue';
  mode?: 'upi' | 'bank_transfer' | 'cash' | 'cheque' | 'card';
  hasExplicitStatus: boolean;
} {
  const s = rawValue.trim().toLowerCase();
  if (!s) return { status: 'unpaid', hasExplicitStatus: false };
  if (s.includes('cash')) return { status: 'paid', mode: 'cash', hasExplicitStatus: true };
  if (s.includes('cheque') || s.includes('chq')) return { status: 'paid', mode: 'cheque', hasExplicitStatus: true };
  if (s.includes('card')) return { status: 'paid', mode: 'card', hasExplicitStatus: true };
  if (s.includes('upi')) return { status: 'paid', mode: 'upi', hasExplicitStatus: true };
  if (s.includes('rtg') || s.includes('neft') || s.includes('imps')) {
    return { status: 'paid', mode: 'bank_transfer', hasExplicitStatus: true };
  }
  if (['paid', 'done', 'completed', 'settled', 'payment done'].includes(s) || s.includes('paid') || s.includes('done')) {
    return { status: 'paid', hasExplicitStatus: true };
  }
  if (['unpaid', 'pending', 'not paid', 'due'].includes(s)) return { status: 'unpaid', hasExplicitStatus: true };
  if (['partial', 'partially paid'].includes(s)) return { status: 'partial', hasExplicitStatus: true };
  if (s === 'overdue') return { status: 'overdue', hasExplicitStatus: true };
  return { status: 'unpaid', hasExplicitStatus: false };
}

/** Parse CSV/TSV/semicolon text safely, keeping blank separator rows intact as empty arrays if needed. */
export function parseCsvMatrix(text: string): string[][] {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter = tabCount > commaCount && tabCount >= semiCount
    ? '\t'
    : semiCount > commaCount
      ? ';'
      : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }

  row.push(cell.trim());
  rows.push(row);
  return rows;
}

function isSubtotalMarker(text: string): boolean {
  const upper = text.trim().toUpperCase();
  return (
    upper === 'TOTAL' ||
    upper === 'TOAL' ||
    upper === 'TOTAL AMOUNT' ||
    upper === 'SUBTOTAL' ||
    upper === 'GRAND TOTAL'
  );
}

function isInstallmentMarker(text: string): boolean {
  const upper = text.trim().toUpperCase();
  return (
    upper.includes('ADVANCE') ||
    upper.includes('ADV ') ||
    upper.includes('ADV.') ||
    upper.includes('BALANCE') ||
    upper.includes('BAL ') ||
    upper.includes('PAYMENT') ||
    upper.includes('FULL PAY') ||
    /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(text.trim())
  );
}

/** Convert 2D spreadsheet rows (header + body) into clean validated invoices, applying TOTAL and Advance/Balance settlement rows. */
export function parseSpreadsheetRows(rawRows: unknown[][]): {
  invoices: InvoiceUploadRow[];
  stats: BulkParseStats;
} {
  const nonEmptyHeaderIdx = rawRows.findIndex((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  if (nonEmptyHeaderIdx < 0 || rawRows.length - nonEmptyHeaderIdx < 2) {
    throw new Error('The uploaded file has no data rows. Fill at least one row below the header.');
  }

  const headers = rawRows[nonEmptyHeaderIdx].map((header) =>
    String(header ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  );

  const findCol = (...names: string[]) => {
    for (const name of names) {
      const idx = headers.indexOf(name);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const sNoIdx = findCol('sno', 'slno', 'serialno', 'serialnumber');
  const invoiceNumberIdx = findCol('invoiceno', 'invoicenumber', 'invno');
  const vendorNameIdx = findCol('vendorname', 'vendor');
  const dateIdx = findCol('date', 'invoicedate');
  const amountIdx = findCol('amount', 'totalamountaftergst', 'totalamount');
  const amountPaidIdx = findCol('totalamountpaid', 'amountpaid');
  const dueDateIdx = findCol('duedate');
  const gstRateIdx = findCol('gstrate');
  const gstTypeIdx = findCol('gsttype');
  const paymentModeIdx = findCol('paymentmode');
  const paymentDateIdx = findCol('paymentdate');
  const paymentStatusIdx = findCol('paymentstatus', 'status');
  const rtgsDateIdx = findCol('rtgsdonedate', 'rtgsdate');
  const refNumIdx = findCol('referencenumber', 'refnumber', 'refno', 'paymentreference');

  if (vendorNameIdx < 0 || dateIdx < 0 || amountIdx < 0) {
    throw new Error(
      'Invalid column headers. Use: Vendor Name, Invoice No, Date, Amount, Payment Status, RTGS Done Date, Reference Number.'
    );
  }

  let lastVendorName = '';
  let lastInvoiceIdx: number | null = null;
  let activeVendorBlockIndices: number[] = [];
  let skippedSummaryOrBlank = 0;
  let skippedIncomplete = 0;
  const invoices: InvoiceUploadRow[] = [];

  const bodyRows = rawRows.slice(nonEmptyHeaderIdx + 1);

  bodyRows.forEach((row, rowIndex) => {
    const getRaw = (idx: number) => (idx >= 0 ? row[idx] : '');
    const getStr = (idx: number) => String(getRaw(idx) ?? '').trim();

    if (!row.some((cell) => String(cell ?? '').trim() !== '')) {
      skippedSummaryOrBlank += 1;
      activeVendorBlockIndices = [];
      lastInvoiceIdx = null;
      return;
    }

    const sNo = getStr(sNoIdx);
    let rawVendorName = getStr(vendorNameIdx);
    const rawInvoiceNo = getStr(invoiceNumberIdx);
    const rawDateCell = getRaw(dateIdx);
    const rawDateStr = getStr(dateIdx);
    const rtgsDate = normalizeUploadDate(getRaw(rtgsDateIdx));
    const normalizedDate = normalizeUploadDate(rawDateCell) || rtgsDate;
    const total = parseUploadAmount(getRaw(amountIdx));
    const parsedStatus = normalizePaymentStatus(getStr(paymentStatusIdx));
    const refNumber = getStr(refNumIdx);

    // Case 1: Subtotal / TOTAL row (propagate payment info to unpaid invoices in this vendor block)
    const isTotalRow =
      !rawVendorName &&
      (isSubtotalMarker(rawDateStr) ||
        isSubtotalMarker(rawInvoiceNo) ||
        (!rawInvoiceNo && !rawDateStr && !parsedStatus.hasExplicitStatus && !rtgsDate && !refNumber) ||
        (!rawInvoiceNo && !rawDateStr && !Number.isFinite(total)));

    if (isTotalRow) {
      if (parsedStatus.status === 'paid' || rtgsDate || refNumber) {
        for (const idx of activeVendorBlockIndices) {
          const target = invoices[idx];
          if (target.paymentStatus !== 'paid') {
            target.paymentStatus = 'paid';
            target.amountPaid = target.totalAmount;
            if (parsedStatus.mode) target.paymentMode = parsedStatus.mode;
            if (rtgsDate && !target.rtgsDoneDate) target.rtgsDoneDate = rtgsDate;
            if (!target.paymentDate) target.paymentDate = rtgsDate || target.invoiceDate;
            if (refNumber) {
              target.referenceNumber = target.referenceNumber
                ? `${target.referenceNumber}, ${refNumber}`
                : refNumber;
            }
          }
        }
      }
      skippedSummaryOrBlank += 1;
      activeVendorBlockIndices = [];
      lastInvoiceIdx = null;
      return;
    }

    // Case 2: Advance / Balance installment line below a single parent invoice
    if (!rawVendorName && !rawInvoiceNo && (isInstallmentMarker(rawDateStr) || !Number.isFinite(total) || total <= 0)) {
      if (lastInvoiceIdx !== null && Number.isFinite(total) && total > 0 && parsedStatus.status === 'paid') {
        const parent = invoices[lastInvoiceIdx];
        parent.amountPaid = roundAmount(Math.min(parent.totalAmount, parent.amountPaid + total));
        parent.paymentStatus = parent.amountPaid >= parent.totalAmount ? 'paid' : 'partial';
        if (parsedStatus.mode) parent.paymentMode = parsedStatus.mode;
        if (rtgsDate) {
          parent.rtgsDoneDate = rtgsDate;
          parent.paymentDate = rtgsDate;
        }
        if (refNumber) {
          const combined = parent.referenceNumber
            ? `${parent.referenceNumber}, ${refNumber}`
            : refNumber;
          parent.referenceNumber = combined.slice(0, 100);
        }
      }
      skippedSummaryOrBlank += 1;
      return;
    }

    // Continuation invoice under same vendor block (empty Vendor Name, present Invoice No + Date + Amount)
    if (!rawVendorName && rawInvoiceNo && normalizedDate && Number.isFinite(total) && total > 0 && lastVendorName) {
      rawVendorName = lastVendorName;
    } else if (rawVendorName && rawVendorName.toLowerCase() !== lastVendorName.toLowerCase()) {
      activeVendorBlockIndices = [];
      lastVendorName = rawVendorName;
    } else if (rawVendorName) {
      lastVendorName = rawVendorName;
    }

    if (!rawVendorName || !normalizedDate || !Number.isFinite(total) || total <= 0) {
      skippedIncomplete += 1;
      return;
    }

    const normalizedStatus = parsedStatus.status;
    const rawPaid = getStr(amountPaidIdx);
    const paid = rawPaid !== ''
      ? parseUploadAmount(getRaw(amountPaidIdx))
      : normalizedStatus === 'paid'
        ? total
        : 0;

    const csvGstType = (getStr(gstTypeIdx) || 'intra_state') as InvoiceUploadRow['gstType'];
    const csvPaymentMode = (getStr(paymentModeIdx) || parsedStatus.mode || 'bank_transfer') as InvoiceUploadRow['paymentMode'];
    const csvPaymentDate = normalizeUploadDate(getRaw(paymentDateIdx)) || rtgsDate || (paid > 0 ? normalizedDate : '');

    const datePart = normalizedDate.replace(/-/g, '') || new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const generatedInvoiceNo = `INV-${datePart}-${sNo ? sNo.replace(/[^a-zA-Z0-9]/g, '') : String(rowIndex + 1)}`;

    const newIndex = invoices.length;
    invoices.push({
      invoiceNumber: (rawInvoiceNo || generatedInvoiceNo).slice(0, 100),
      invoiceDate: normalizedDate,
      vendorName: rawVendorName.slice(0, 150),
      totalAmount: roundAmount(total),
      amountPaid: roundAmount(Math.min(Math.max(Number.isFinite(paid) ? paid : 0, 0), total)),
      dueDate: normalizeUploadDate(getRaw(dueDateIdx)),
      gstRate: Number(getStr(gstRateIdx) || 0),
      gstType: csvGstType,
      paymentMode: csvPaymentMode,
      paymentDate: csvPaymentDate,
      rtgsDoneDate: rtgsDate || undefined,
      referenceNumber: refNumber ? refNumber.slice(0, 100) : undefined,
      paymentStatus: normalizedStatus,
    });

    lastInvoiceIdx = newIndex;
    activeVendorBlockIndices.push(newIndex);
  });

  return {
    invoices,
    stats: {
      totalSheetRows: bodyRows.length,
      importedCount: invoices.length,
      skippedSummaryOrBlank,
      skippedIncomplete,
    },
  };
}

/** Read the first sheet of an Excel (.xlsx/.xls) or CSV (.csv) File as a 2D matrix. */
export async function readSpreadsheetMatrix(file: File): Promise<unknown[][]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('The Excel workbook has no sheets.');
    }
    const worksheet = workbook.Sheets[firstSheetName];
    return XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: true, defval: '' }) as unknown[][];
  }
  const text = (await file.text()).replace(/^\uFEFF/, '');
  return parseCsvMatrix(text);
}

/** Parse either an Excel (.xlsx/.xls) or CSV (.csv) File in the browser. */
export async function parsePaymentUploadFile(file: File): Promise<{
  invoices: InvoiceUploadRow[];
  stats: BulkParseStats;
}> {
  const matrix = await readSpreadsheetMatrix(file);
  return parseSpreadsheetRows(matrix);
}

/** Export the current payment entries list as an .xlsx Excel workbook matching table order. */
export function exportPaymentsToExcel(payments: PaymentItem[]): void {
  const formatExportDate = (rawDate?: string | null) => {
    const formatted = formatDisplayDate(rawDate);
    return formatted === '—' ? '' : formatted;
  };

  const rows = payments.map((p, index) => ({
    'S.No': index + 1,
    'Vendor Name': p.vendor_name,
    'Invoice Number': p.invoice_number,
    'Date': formatExportDate(p.invoice_date),
    'Amount (After GST)': roundAmount(Number(p.total_amount) || 0),
    'Amount Paid': roundAmount(Number(p.amount_paid) || 0),
    'Due Amount': roundAmount(Number(p.due_amount) || 0),
    'GST': `${Number(p.gst_rate)}% · ${p.gst_type === 'inter_state' ? 'IGST' : 'CGST + SGST'}`,
    'Payment Status':
      p.payment_status === 'partial'
        ? 'Partial'
        : p.payment_status === 'paid'
          ? 'Paid'
          : p.payment_status === 'overdue'
            ? 'Overdue'
            : 'Unpaid',
    'RTGS Done Date': formatExportDate(p.rtgs_done_date),
    'Reference Number': p.payment_reference || '',
    'Payment Mode': p.payment_mode.replace('_', ' '),
    'Due Date': formatExportDate(p.due_date),
    'Bill ID': p.bill_id || '',
    'Bill': p.bill_file_url || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 7 },
    { wch: 30 },
    { wch: 22 },
    { wch: 13 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
    { wch: 24 },
    { wch: 15 },
    { wch: 14 },
    { wch: 22 },
    { wch: 24 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Payments');
  const today = formatDisplayDate(new Date().toISOString().slice(0, 10));
  XLSX.writeFile(workbook, `vvk-engg-payments-${today}.xlsx`);
}
