import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { query, execute } from '../db';
import { generateToken, requireAuth, AuthRequest } from '../auth';

const router = Router();

// POST /api/auth/login
router.post('/login', async (req, res: Response) => {
  try {
    const { identifier, password } = req.body; // email or username
    if (!identifier || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email/username and password' });
    }

    const rows = await query<any>(
      `SELECT u.*, r.name as role_name, r.permissions 
       FROM users u 
       JOIN roles r ON u.role_id = r.id 
       WHERE u.email = ? OR u.username = ? LIMIT 1`,
      [identifier, identifier]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid credentials. User not found.' });
    }

    const user = rows[0];

    if (user.status !== 'active') {
      return res.status(403).json({ success: false, message: `Account is ${user.status}. Please contact administrator.` });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email/username or password.' });
    }

    // Update last_login_at
    await execute('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);

    let permissions: string[] = [];
    try {
      permissions = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions;
    } catch {
      permissions = [];
    }

    const token = generateToken({
      id: user.id,
      userCode: user.user_code,
      name: user.name,
      email: user.email,
      username: user.username,
      roleId: user.role_id,
      roleName: user.role_name,
      department: user.department,
      permissions,
    });

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        userCode: user.user_code,
        name: user.name,
        email: user.email,
        username: user.username,
        roleId: user.role_id,
        roleName: user.role_name,
        department: user.department,
        permissions,
      },
    });
  } catch (error: any) {
    console.error('[Auth API] Login error:', error);
    res.status(500).json({ success: false, message: error.message || 'Server error' });
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await query<any>(
      `SELECT u.id, u.user_code, u.name, u.email, u.username, u.mobile, u.role_id, u.department, u.status, u.last_login_at,
              r.name as role_name, r.permissions
       FROM users u 
       JOIN roles r ON u.role_id = r.id 
       WHERE u.id = ? LIMIT 1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const user = rows[0];
    let permissions: string[] = [];
    try {
      permissions = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions;
    } catch {
      permissions = [];
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        userCode: user.user_code,
        name: user.name,
        email: user.email,
        username: user.username,
        mobile: user.mobile,
        roleId: user.role_id,
        roleName: user.role_name,
        department: user.department,
        status: user.status,
        lastLoginAt: user.last_login_at,
        permissions,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
