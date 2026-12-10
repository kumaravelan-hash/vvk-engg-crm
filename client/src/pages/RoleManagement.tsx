import React, { useState, useEffect } from 'react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  ShieldCheck,
  Plus,
  Edit2,
  Trash2,
  Check,
  AlertCircle,
  Users,
  Lock,
} from 'lucide-react';

interface Role {
  id: number;
  name: string;
  description: string;
  permissions: string[];
  is_system: boolean;
  user_count: number;
}

const AVAILABLE_PERMISSIONS = [
  { id: '*', label: 'All Permissions (Super Admin Access)' },
  { id: 'payments.view', label: 'View Payment Entries' },
  { id: 'payments.create', label: 'Create, Edit & Delete Invoices' },
  { id: 'budget.view', label: 'View Budget Plans' },
  { id: 'budget.edit', label: 'Create & Modify Budget Plans' },
  { id: 'users.view', label: 'View Users List' },
  { id: 'users.create', label: 'Add New Users' },
  { id: 'users.edit', label: 'Edit Users' },
  { id: 'users.delete', label: 'Deactivate / Delete Users' },
  { id: 'roles.manage', label: 'Manage Roles & Permissions' },
];

export default function RoleManagement() {
  const { hasPermission } = useAuth();
  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const fetchRoles = async () => {
    try {
      setIsLoading(true);
      const res = await apiRequest<{ success: boolean; roles: Role[] }>('/roles');
      if (res.success) {
        setRoles(res.roles);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch roles');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRoles();
  }, []);

  const openCreateModal = () => {
    setEditingRole(null);
    setRoleName('');
    setRoleDesc('');
    setSelectedPerms(['payments.view', 'budget.view']);
    setIsModalOpen(true);
  };

  const openEditModal = (role: Role) => {
    setEditingRole(role);
    setRoleName(role.name);
    setRoleDesc(role.description || '');
    setSelectedPerms(role.permissions || []);
    setIsModalOpen(true);
  };

  const togglePermission = (permId: string) => {
    if (permId === '*') {
      setSelectedPerms(selectedPerms.includes('*') ? [] : ['*']);
      return;
    }
    if (selectedPerms.includes('*')) {
      setSelectedPerms([permId]);
      return;
    }
    if (selectedPerms.includes(permId)) {
      setSelectedPerms(selectedPerms.filter((p) => p !== permId));
    } else {
      setSelectedPerms([...selectedPerms, permId]);
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;

    try {
      setIsSaving(true);
      setError(null);

      if (editingRole) {
        await apiRequest(`/roles/${editingRole.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: roleName.trim(),
            description: roleDesc.trim(),
            permissions: selectedPerms,
          }),
        });
      } else {
        await apiRequest('/roles', {
          method: 'POST',
          body: JSON.stringify({
            name: roleName.trim(),
            description: roleDesc.trim(),
            permissions: selectedPerms,
          }),
        });
      }

      setIsModalOpen(false);
      fetchRoles();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRole = async (role: Role) => {
    if (role.is_system) {
      alert('System roles cannot be deleted.');
      return;
    }
    if (role.user_count > 0) {
      alert(`Cannot delete role: ${role.user_count} user(s) assigned.`);
      return;
    }
    if (!confirm(`Are you sure you want to delete role '${role.name}'?`)) return;

    try {
      await apiRequest(`/roles/${role.id}`, { method: 'DELETE' });
      fetchRoles();
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-vvk-700" />
            Role Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Configure system access roles, user permissions, and governance policies for VVK Engineering.
          </p>
        </div>

        {hasPermission('roles.manage') && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-vvk-700 hover:bg-vvk-800 text-white font-bold rounded-xl text-xs sm:text-sm shadow-md shadow-vvk-800/20 transition-all self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Create Role
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Role Cards Grid */}
      {isLoading ? (
        <div className="text-center py-12 text-slate-400 font-medium">Loading roles...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {roles.map((role) => (
            <div
              key={role.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-vvk-300 transition-all space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-slate-900 text-base">{role.name}</span>
                    {role.is_system && (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded-full border border-amber-300">
                        System Default
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {role.description || 'No description specified'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => openEditModal(role)}
                    className="p-1.5 text-slate-400 hover:text-vvk-700 hover:bg-slate-100 rounded-lg transition-colors"
                    title="Edit Role"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  {!role.is_system && (
                    <button
                      onClick={() => handleDeleteRole(role)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Delete Role"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Permissions list */}
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Assigned Permissions ({role.permissions?.length || 0})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {role.permissions?.includes('*') ? (
                    <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[11px] font-bold">
                      * All Permissions Granted
                    </span>
                  ) : role.permissions && role.permissions.length > 0 ? (
                    role.permissions.map((p) => (
                      <span
                        key={p}
                        className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-[11px] font-medium border border-slate-200"
                      >
                        {p}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400 italic">No specific permissions</span>
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  <strong className="text-slate-700">{role.user_count}</strong> Assigned User(s)
                </span>
                <span className="font-mono text-[10px] text-slate-400">ID #{role.id}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-cta font-extrabold text-slate-900 text-lg">
                {editingRole ? `Edit Role: ${editingRole.name}` : 'Create New Role'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Role Name *
                </label>
                <input
                  type="text"
                  required
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  placeholder="e.g. Regional Accountant"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white text-slate-900 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={roleDesc}
                  onChange={(e) => setRoleDesc(e.target.value)}
                  placeholder="Responsibilities and access scope..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-vvk-600 focus:bg-white text-slate-900 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Assign Module Permissions
                </label>
                <div className="space-y-2 border border-slate-200 rounded-2xl p-3 bg-slate-50/50 max-h-56 overflow-y-auto">
                  {AVAILABLE_PERMISSIONS.map((perm) => {
                    const isChecked =
                      selectedPerms.includes('*') || selectedPerms.includes(perm.id);
                    return (
                      <div
                        key={perm.id}
                        onClick={() => togglePermission(perm.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-vvk-50/70 border-vvk-300 text-vvk-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="text-xs">
                          <div>{perm.label}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{perm.id}</div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                            isChecked
                              ? 'bg-vvk-700 border-vvk-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isChecked && <Check className="h-3.5 w-3.5" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 text-xs font-bold bg-vvk-700 hover:bg-vvk-800 text-white rounded-xl shadow-md shadow-vvk-800/20 transition-all disabled:opacity-50"
                >
                  {isSaving ? 'Saving Role...' : 'Save Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
