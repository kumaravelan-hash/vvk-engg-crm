import { Router, Response } from 'express';
import pool, { execute, query } from '../db';
import { AuthRequest, requireAuth, requirePermission } from '../auth';

const router = Router();

interface VendorInput {
  vendorName: string;
  gstin: string | null;
  contactPersonName: string | null;
  contactPersonNumber: string | null;
  contactPersonEmail: string | null;
  bankName: string | null;
  panNumber: string | null;
  bankAccountNumber: string | null;
  bankBranch: string | null;
  ifscCode: string | null;
  address: string | null;
  state: string | null;
  country: string | null;
  zipcode: string | null;
  billingAddress: string | null;
  billingState: string | null;
  billingCountry: string | null;
  billingZipcode: string | null;
}

function readVendorInput(input: any): { vendor?: VendorInput; error?: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Vendor details are required.' };
  }

  const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const vendor: VendorInput = {
    vendorName: clean(input.vendorName),
    gstin: clean(input.gstin).toUpperCase() || null,
    contactPersonName: clean(input.contactPersonName) || null,
    contactPersonNumber: clean(input.contactPersonNumber) || null,
    contactPersonEmail: clean(input.contactPersonEmail).toLowerCase() || null,
    bankName: clean(input.bankName) || null,
    panNumber: clean(input.panNumber).toUpperCase() || null,
    bankAccountNumber: clean(input.bankAccountNumber) || null,
    bankBranch: clean(input.bankBranch) || null,
    ifscCode: clean(input.ifscCode).toUpperCase() || null,
    address: clean(input.address) || null,
    state: clean(input.state) || null,
    country: clean(input.country) || null,
    zipcode: clean(input.zipcode) || null,
    billingAddress: clean(input.billingAddress) || null,
    billingState: clean(input.billingState) || null,
    billingCountry: clean(input.billingCountry) || null,
    billingZipcode: clean(input.billingZipcode) || null,
  };

  if (!vendor.vendorName) return { error: 'Vendor name is required.' };
  if (vendor.vendorName.length > 150) return { error: 'Vendor name must be 150 characters or fewer.' };
  if (vendor.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(vendor.gstin)) {
    return { error: 'Enter a valid 15-character GSTIN.' };
  }
  if ((vendor.contactPersonName?.length || 0) > 120
    || (vendor.contactPersonNumber?.length || 0) > 25
    || (vendor.contactPersonEmail?.length || 0) > 254
    || (vendor.bankName?.length || 0) > 150
    || (vendor.panNumber?.length || 0) > 10
    || (vendor.bankAccountNumber?.length || 0) > 34
    || (vendor.bankBranch?.length || 0) > 150
    || (vendor.state?.length || 0) > 100
    || (vendor.country?.length || 0) > 100
    || (vendor.zipcode?.length || 0) > 20
    || (vendor.billingAddress?.length || 0) > 2000
    || (vendor.billingState?.length || 0) > 100
    || (vendor.billingCountry?.length || 0) > 100
    || (vendor.billingZipcode?.length || 0) > 20) {
    return { error: 'One or more vendor details exceed the allowed length.' };
  }
  if (vendor.contactPersonEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vendor.contactPersonEmail)) {
    return { error: 'Enter a valid contact email address.' };
  }
  if (vendor.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(vendor.ifscCode)) {
    return { error: 'Enter a valid 11-character IFSC code.' };
  }
  if (vendor.panNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(vendor.panNumber)) {
    return { error: 'Enter a valid 10-character PAN number.' };
  }

  return { vendor };
}

function vendorCode(id: number) {
  return `VVK-VEN-${String(id).padStart(5, '0')}`;
}

function respondWithError(res: Response, error: any, action: string) {
  if (error?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ success: false, message: 'A vendor with this GSTIN already exists.' });
  }
  console.error(`[Vendor API] ${action} error:`, error);
  return res.status(500).json({ success: false, message: 'Unable to process vendor request.' });
}

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const canViewBankDetails = Boolean(
      req.user?.permissions.includes('*') || req.user?.permissions.includes('payments.create')
    );
    const params: string[] = [];
    let sql = `
      SELECT id, vendor_name, gstin, contact_person_name, contact_person_number,
             contact_person_email, bank_name, pan_number, bank_account_number, bank_branch, ifsc_code,
             address, state, country, zipcode,
             billing_address, billing_state, billing_country, billing_zipcode, created_at, updated_at
      FROM vendors
    `;
    if (search) {
      const like = `%${search}%`;
      const searchConditions = [
        'vendor_name LIKE ?',
        'gstin LIKE ?',
        'contact_person_name LIKE ?',
        'contact_person_number LIKE ?',
        'contact_person_email LIKE ?',
      ];
      if (canViewBankDetails) {
        searchConditions.push(
          'bank_name LIKE ?',
          'pan_number LIKE ?',
          'bank_account_number LIKE ?',
          'bank_branch LIKE ?',
          'ifsc_code LIKE ?'
        );
      }
      sql += ` WHERE ${searchConditions.join(' OR ')}`;
      params.push(...searchConditions.map(() => like));
    }
    sql += ' ORDER BY vendor_name ASC, id ASC';

    const vendors = await query<any>(sql, params);
    res.json({
      success: true,
      vendors: vendors.map((vendor) => ({
        ...vendor,
        bank_name: canViewBankDetails ? vendor.bank_name : null,
        pan_number: canViewBankDetails ? vendor.pan_number : null,
        bank_account_number: canViewBankDetails ? vendor.bank_account_number : null,
        bank_branch: canViewBankDetails ? vendor.bank_branch : null,
        ifsc_code: canViewBankDetails ? vendor.ifsc_code : null,
        vendor_code: vendorCode(vendor.id),
      })),
    });
  } catch (error: any) {
    return respondWithError(res, error, 'List');
  }
});

router.post('/bulk', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  const rows = req.body?.vendors;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 2000) {
    return res.status(400).json({ success: false, message: 'Upload between 1 and 2000 vendor rows at a time.' });
  }

  const parsedVendors: VendorInput[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const { vendor, error } = readVendorInput(rows[index]);
    if (error || !vendor) {
      const label = typeof rows[index]?.vendorName === 'string' && rows[index].vendorName.trim()
        ? ` (${rows[index].vendorName.trim()})`
        : '';
      return res.status(400).json({ success: false, message: `Row ${index + 1}${label}: ${error}` });
    }
    parsedVendors.push(vendor);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let created = 0;
    let updated = 0;

    for (const vendor of parsedVendors) {
      let existingId: number | null = null;
      if (vendor.gstin) {
        const [gstRows]: any = await connection.execute(
          'SELECT id FROM vendors WHERE gstin = ? LIMIT 1',
          [vendor.gstin]
        );
        existingId = gstRows[0]?.id ?? null;
      }
      if (!existingId) {
        const [nameRows]: any = await connection.execute(
          'SELECT id FROM vendors WHERE LOWER(TRIM(vendor_name)) = ? ORDER BY id ASC LIMIT 1',
          [vendor.vendorName.toLowerCase()]
        );
        existingId = nameRows[0]?.id ?? null;
      }

      if (existingId) {
        await connection.execute(
          `UPDATE vendors SET
            vendor_name = ?,
            gstin = COALESCE(?, gstin),
            contact_person_name = COALESCE(?, contact_person_name),
            contact_person_number = COALESCE(?, contact_person_number),
            contact_person_email = COALESCE(?, contact_person_email),
            bank_name = COALESCE(?, bank_name),
            pan_number = COALESCE(?, pan_number),
            bank_account_number = COALESCE(?, bank_account_number),
            bank_branch = COALESCE(?, bank_branch),
            ifsc_code = COALESCE(?, ifsc_code),
            address = COALESCE(?, address),
            state = COALESCE(?, state),
            country = COALESCE(?, country),
            zipcode = COALESCE(?, zipcode)
          WHERE id = ?`,
          [
            vendor.vendorName,
            vendor.gstin,
            vendor.contactPersonName,
            vendor.contactPersonNumber,
            vendor.contactPersonEmail,
            vendor.bankName,
            vendor.panNumber,
            vendor.bankAccountNumber,
            vendor.bankBranch,
            vendor.ifscCode,
            vendor.address,
            vendor.state,
            vendor.country,
            vendor.zipcode,
            existingId,
          ]
        );
        updated += 1;
      } else {
        await connection.execute(
          `INSERT INTO vendors (
            vendor_name, gstin, contact_person_name, contact_person_number,
            contact_person_email, bank_name, pan_number, bank_account_number, bank_branch, ifsc_code,
            address, state, country, zipcode, billing_address, billing_state, billing_country, billing_zipcode
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            vendor.vendorName,
            vendor.gstin,
            vendor.contactPersonName,
            vendor.contactPersonNumber,
            vendor.contactPersonEmail,
            vendor.bankName,
            vendor.panNumber,
            vendor.bankAccountNumber,
            vendor.bankBranch,
            vendor.ifscCode,
            vendor.address,
            vendor.state,
            vendor.country,
            vendor.zipcode,
            vendor.billingAddress,
            vendor.billingState,
            vendor.billingCountry,
            vendor.billingZipcode,
          ]
        );
        created += 1;
      }
    }

    await connection.commit();
    res.status(201).json({ success: true, created, updated, imported: parsedVendors.length });
  } catch (err: any) {
    await connection.rollback();
    return respondWithError(res, err, 'Bulk');
  } finally {
    connection.release();
  }
});

router.post('/', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  const { vendor, error } = readVendorInput(req.body);
  if (error || !vendor) return res.status(400).json({ success: false, message: error });

  try {
    const result = await execute(
      `INSERT INTO vendors (
        vendor_name, gstin, contact_person_name, contact_person_number,
        contact_person_email, bank_name, pan_number, bank_account_number, bank_branch, ifsc_code,
        address, state, country, zipcode, billing_address, billing_state, billing_country, billing_zipcode
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        vendor.vendorName,
        vendor.gstin,
        vendor.contactPersonName,
        vendor.contactPersonNumber,
        vendor.contactPersonEmail,
        vendor.bankName,
        vendor.panNumber,
        vendor.bankAccountNumber,
        vendor.bankBranch,
        vendor.ifscCode,
        vendor.address,
        vendor.state,
        vendor.country,
        vendor.zipcode,
        vendor.billingAddress,
        vendor.billingState,
        vendor.billingCountry,
        vendor.billingZipcode,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Vendor created successfully.',
      vendorId: result.insertId,
      vendorCode: vendorCode(result.insertId),
    });
  } catch (err: any) {
    return respondWithError(res, err, 'Create');
  }
});

router.put('/:id', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  const vendorId = Number(req.params.id);
  if (!Number.isInteger(vendorId) || vendorId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid vendor ID.' });
  }

  const { vendor, error } = readVendorInput(req.body);
  if (error || !vendor) return res.status(400).json({ success: false, message: error });

  try {
    const existing = await query<any>('SELECT id FROM vendors WHERE id = ?', [vendorId]);
    if (existing.length === 0) return res.status(404).json({ success: false, message: 'Vendor not found.' });

    await execute(
      `UPDATE vendors SET
        vendor_name = ?, gstin = ?, contact_person_name = ?, contact_person_number = ?,
        contact_person_email = ?, bank_name = ?, pan_number = ?, bank_account_number = ?, bank_branch = ?, ifsc_code = ?,
        address = ?, state = ?, country = ?, zipcode = ?,
        billing_address = ?, billing_state = ?, billing_country = ?, billing_zipcode = ?
      WHERE id = ?`,
      [
        vendor.vendorName,
        vendor.gstin,
        vendor.contactPersonName,
        vendor.contactPersonNumber,
        vendor.contactPersonEmail,
        vendor.bankName,
        vendor.panNumber,
        vendor.bankAccountNumber,
        vendor.bankBranch,
        vendor.ifscCode,
        vendor.address,
        vendor.state,
        vendor.country,
        vendor.zipcode,
        vendor.billingAddress,
        vendor.billingState,
        vendor.billingCountry,
        vendor.billingZipcode,
        vendorId,
      ]
    );

    res.json({ success: true, message: 'Vendor updated successfully.' });
  } catch (err: any) {
    return respondWithError(res, err, 'Update');
  }
});

router.delete('/:id', requireAuth, requirePermission('payments.create'), async (req: AuthRequest, res: Response) => {
  const vendorId = Number(req.params.id);
  if (!Number.isInteger(vendorId) || vendorId <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid vendor ID.' });
  }

  try {
    const result = await execute('DELETE FROM vendors WHERE id = ?', [vendorId]);
    if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'Vendor not found.' });
    res.json({ success: true, message: 'Vendor deleted successfully.' });
  } catch (err: any) {
    return respondWithError(res, err, 'Delete');
  }
});

export default router;
