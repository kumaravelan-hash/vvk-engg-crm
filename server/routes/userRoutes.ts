import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { query, execute } from '../db';
import { requireAuth, requirePermission, AuthRequest } from '../auth';

const router = Router();

// GET /api/users
router.get('/', requireAuth, requirePermission('users.view'), async (req: AuthRequest, res: Response) => {
  try {
    const { search, roleId, status, department } = req.query;

    let sql = `
      SELECT u.id, u.user_code, u.name, u.email, u.username, u.mobile, u.role_id, u.department, u.status, u.last_login_at, u.created_at,
             r.name as role_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (search) {
      sql += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.username LIKE ? OR u.user_code LIKE ? OR u.mobile LIKE ?)`;
      const s = `%${search}%`;
      params.push(s, s, s, s, s);
    }

    if (roleId && roleId !== 'all') {
      sql += ` AND u.role_id = ?`;
      params.push(Number(roleId));
    }

    if (status && status !== 'all') {
      sql += ` AND u.status = ?`;
      params.push(status);
    }

    if (department && department !== 'all') {
      sql += ` AND u.department = ?`;
      params.push(department);
    }

    sql += ` ORDER BY u.id DESC`;

    const users = await query<any>(sql, params);

    res.json({ success: true, users });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/users (Add User)
router.post('/', requireAuth, requirePermission('users.create'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, email, username, password, mobile, roleId, department, status } = req.body;

    if (!name || !email || !password || !roleId) {
      return res.status(400).json({ success: false, message: 'Name, email, password, and role are required' });
    }

    const cleanUsername = username ? username.trim().toLowerCase() : email.split('@')[0];

    // Check existing email or username
    const existing = await query<any>(
      'SELECT id, email, username FROM users WHERE email = ? OR username = ? LIMIT 1',
      [email.trim().toLowerCase(), cleanUsername]
    );

    if (existing.length > 0) {
      if (existing[0].email === email.trim().toLowerCase()) {
        return res.status(400).json({ success: false, message: 'Email already registered' });
      }
      return res.status(400).json({ success: false, message: 'Username already taken' });
    }

    // Auto-generate user code
    const countRow = await query<any>('SELECT max(id) as max_id FROM users');
    const nextNum = (countRow[0]?.max_id || 0) + 1;
    const userCode = `VVK-USR-${String(nextNum).padStart(3, '0')}`;

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await execute(
      `INSERT INTO users (user_code, name, email, username, password_hash, mobile, role_id, department, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userCode,
        name.trim(),
        email.trim().toLowerCase(),
        cleanUsername,
        passwordHash,
        mobile ? mobile.trim() : null,
        Number(roleId),
        department ? department.trim() : 'General',
        status || 'active',
      ]
    );

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      userId: result.insertId,
      userCode,
    });
  } catch (error: any) {
    console.error('[User API] Create error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/users/:id (Edit User)
router.put('/:id', requireAuth, requirePermission('users.edit'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = Number(req.params.id);
    const { name, email, username, mobile, roleId, department, status, password } = req.body;

    const existing = await query<any>('SELECT * FROM users WHERE id = ?', [userId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Check email uniqueness if changed
    if (email && email.toLowerCase() !== existing[0].email.toLowerCase()) {
      const emailDup = await query<any>('SELECT id FROM users WHERE email = ? AND id != ?', [email.toLowerCase(), userId]);
      if (emailDup.length > 0) {
        return res.status(400).json({ success: false, message: 'Email is already used by another user' });
      }
    }

    let passwordHash = existing[0].password_hash;
    if (password && password.trim().length > 0) {
      passwordHash = await bcrypt.hash(password.trim(), 10);
    }

    await execute(
      `UPDATE users SET
         name = ?,
         email = ?,
         username = ?,
         mobile = ?,
         role_id = ?,
         department = ?,
         status = ?,
         password_hash = ?
       WHERE id = ?`,
      [
        name ? name.trim() : existing[0].name,
        email ? email.trim().toLowerCase() : existing[0].email,
        username ? username.trim() : existing[0].username,
        mobile !== undefined ? mobile : existing[0].mobile,
        roleId ? Number(roleId) : existing[0].role_id,
        department !== undefined ? department : existing[0].department,
        status || existing[0].status,
        passwordHash,
        userId,
      ]
    );

    res.json({ success: true, message: 'User updated successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/users/:id
router.delete('/:id', requireAuth, requirePermission('users.delete'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = Number(req.params.id);

    if (userId === req.user?.id) {
      return res.status(400).json({ success: false, message: 'Cannot delete your own account' });
    }

    // Check if Super Admin
    const user = await query<any>('SELECT * FROM users WHERE id = ?', [userId]);
    if (user.length > 0 && user[0].role_id === 1) {
      return res.status(400).json({ success: false, message: 'Super Admin account cannot be deleted' });
    }

    await execute('DELETE FROM users WHERE id = ?', [userId]);
    res.json({ success: true, message: 'User deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
