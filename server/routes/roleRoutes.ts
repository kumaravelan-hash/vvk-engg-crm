import { Router, Response } from 'express';
import { query, execute } from '../db';
import { requireAuth, requirePermission, AuthRequest } from '../auth';

const router = Router();

// GET /api/roles
router.get('/', requireAuth, requirePermission('roles.view'), async (req: AuthRequest, res: Response) => {
  try {
    const roles = await query<any>(`
      SELECT r.*, count(u.id) as user_count 
      FROM roles r 
      LEFT JOIN users u ON r.id = u.role_id 
      GROUP BY r.id 
      ORDER BY r.id ASC
    `);

    const formattedRoles = roles.map((r: any) => {
      let permissions = [];
      try {
        permissions = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
      } catch {
        permissions = [];
      }
      return {
        ...r,
        permissions,
        user_count: Number(r.user_count || 0),
      };
    });

    res.json({ success: true, roles: formattedRoles });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/roles
router.post('/', requireAuth, requirePermission('roles.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, description, permissions } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Role name is required' });
    }

    const existing = await query<any>('SELECT id FROM roles WHERE name = ?', [name.trim()]);
    if (existing.length > 0) {
      return res.status(400).json({ success: false, message: 'Role name already exists' });
    }

    const permsJson = JSON.stringify(permissions || []);

    const result = await execute(
      'INSERT INTO roles (name, description, permissions, is_system) VALUES (?, ?, ?, FALSE)',
      [name.trim(), description ? description.trim() : null, permsJson]
    );

    res.status(201).json({
      success: true,
      message: 'Role created successfully',
      roleId: result.insertId,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/roles/:id
router.put('/:id', requireAuth, requirePermission('roles.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const roleId = Number(req.params.id);
    const { name, description, permissions } = req.body;

    const existing = await query<any>('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Role not found' });
    }

    if (existing[0].is_system && name !== existing[0].name) {
      return res.status(400).json({ success: false, message: 'System role names cannot be renamed' });
    }

    const permsJson = permissions ? JSON.stringify(permissions) : existing[0].permissions;

    await execute(
      'UPDATE roles SET name = ?, description = ?, permissions = ? WHERE id = ?',
      [
        name ? name.trim() : existing[0].name,
        description !== undefined ? description : existing[0].description,
        permsJson,
        roleId,
      ]
    );

    res.json({ success: true, message: 'Role updated successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/roles/:id
router.delete('/:id', requireAuth, requirePermission('roles.manage'), async (req: AuthRequest, res: Response) => {
  try {
    const roleId = Number(req.params.id);

    const existing = await query<any>('SELECT * FROM roles WHERE id = ?', [roleId]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Role not found' });
    }

    if (existing[0].is_system) {
      return res.status(400).json({ success: false, message: 'System roles cannot be deleted' });
    }

    // Check if users are assigned
    const userCount = await query<any>('SELECT count(*) as count FROM users WHERE role_id = ?', [roleId]);
    if (userCount[0].count > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete role. There are ${userCount[0].count} user(s) assigned to this role. Reassign them first.`,
      });
    }

    await execute('DELETE FROM roles WHERE id = ?', [roleId]);
    res.json({ success: true, message: 'Role deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
