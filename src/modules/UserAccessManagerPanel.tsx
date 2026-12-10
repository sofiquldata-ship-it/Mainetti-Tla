import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  PenLine,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import {
  ErpRole,
  ErpUser,
  ModuleKey,
  PageAccessLevel,
  UserPagePermissions,
} from '../types/erp';
import { formatDateTime } from '../utils/calculations';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import {
  ALL_CONTROLLABLE_PAGES,
  CONTROLLABLE_PAGE_GROUPS,
  PermissionPresetKey,
  countUserPageSummary,
  evaluatePasswordStrength,
  generateStrongPassword,
  getDefaultPagePermissionsForRole,
  getPresetPermissions,
  hashPassword,
  resolveUserPagePermissions,
} from '../utils/userAccessControl';

const ALL_ROLES: ErpRole[] = [
  'Super Admin',
  'ERP Administrator',
  'Management',
  'Product Development',
  'TS Executive',
  'Sales Executive',
  'Commercial Executive',
  'Procurement Officer',
  'Procurement Manager',
  'Store Officer',
  'Store Manager',
  'Quality Inspector',
  'Logistics Officer',
  'Accounts Executive',
  'Finance Manager',
  'Dispatch Officer',
  'Security Officer',
  'Read-Only Auditor',
];

const DEPARTMENTS = [
  'IT & ERP Operations',
  'Commercial & Sales',
  'Customer Service (CS)',
  'Procurement',
  'Dhamrai Store',
  'Store & Dispatch',
  'Accounts & Finance',
  'Product Development',
  'Quality Control',
  'Compliance & Audit',
  'Management',
];

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'U'
  );
}

function makeSuggestedUsername(fullName: string): string {
  return fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 24);
}

export const UserAccessManagerPanel: React.FC = () => {
  const {
    state,
    currentUser,
    isAdminOpenMode,
    can,
    notify,
    setActiveUser,
    logout,
    upsertUser,
    deleteUser,
  } = useErp();

  const canManageUsers =
    currentUser.role === 'Super Admin' ||
    currentUser.role === 'ERP Administrator' ||
    can('Manage Settings');

  // Directory filters
  const [userSearch, setUserSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [selectedUserId, setSelectedUserId] = useState<string>(
    () => state.users[0]?.id || currentUser.id
  );

  // Selected user draft state (profile + page permissions)
  const selectedUser = useMemo(
    () => state.users.find((u) => u.id === selectedUserId) || state.users[0] || null,
    [state.users, selectedUserId]
  );

  const [draftFullName, setDraftFullName] = useState('');
  const [draftUsername, setDraftUsername] = useState('');
  const [draftEmail, setDraftEmail] = useState('');
  const [draftDept, setDraftDept] = useState('');
  const [draftRole, setDraftRole] = useState<ErpRole>('Commercial Executive');
  const [draftStatus, setDraftStatus] = useState<'Active' | 'Inactive'>('Active');
  const [draftPerms, setDraftPerms] = useState<Record<ModuleKey, PageAccessLevel>>(() =>
    getDefaultPagePermissionsForRole('Super Admin')
  );
  const [pageSearch, setPageSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Password Change panel state (for selected user)
  const [pwPanelOpen, setPwPanelOpen] = useState(false);
  const [editNewPw, setEditNewPw] = useState('');
  const [editConfirmPw, setEditConfirmPw] = useState('');
  const [showEditPw, setShowEditPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [copiedEditPw, setCopiedEditPw] = useState(false);

  // Create New User Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newUsernameManual, setNewUsernameManual] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState('Customer Service (CS)');
  const [newRole, setNewRole] = useState<ErpRole>('Commercial Executive');
  const [newPreset, setNewPreset] = useState<'role-default' | PermissionPresetKey>('role-default');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirmPassword, setNewConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [copiedNewPw, setCopiedNewPw] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ErpUser | null>(null);

  // Load selected user into editor draft whenever selection changes
  useEffect(() => {
    if (!selectedUser) return;
    setDraftFullName(selectedUser.fullName);
    setDraftUsername(selectedUser.username || '');
    setDraftEmail(selectedUser.email);
    setDraftDept(selectedUser.department || '');
    setDraftRole(selectedUser.role);
    setDraftStatus(selectedUser.status);
    setDraftPerms(resolveUserPagePermissions(selectedUser));
    setHasUnsavedChanges(false);
    setPwPanelOpen(false);
    setEditNewPw('');
    setEditConfirmPw('');
    setShowEditPw(false);
  }, [selectedUser]);

  // Keep selectedUserId valid if users list changes
  useEffect(() => {
    if (!state.users.some((u) => u.id === selectedUserId) && state.users.length > 0) {
      setSelectedUserId(state.users[0].id);
    }
  }, [state.users, selectedUserId]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return state.users.filter((u) => {
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (!q) return true;
      return [u.fullName, u.username || '', u.email, u.department, u.role]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [state.users, userSearch, statusFilter]);

  const kpiStats = useMemo(() => {
    const total = state.users.length;
    const active = state.users.filter((u) => u.status === 'Active').length;
    const passwordProtected = state.users.filter((u) => Boolean(u.passwordHash)).length;
    const writeUsers = state.users.filter((u) => countUserPageSummary(u).writeCount > 0).length;
    return { total, active, inactive: total - active, passwordProtected, writeUsers };
  }, [state.users]);

  const draftSummary = useMemo(() => {
    let writeCount = 0;
    let readCount = 0;
    let blockedCount = 0;
    for (const p of ALL_CONTROLLABLE_PAGES) {
      const lvl = draftPerms[p.key] ?? 'none';
      if (lvl === 'write') writeCount++;
      else if (lvl === 'read') readCount++;
      else blockedCount++;
    }
    return { writeCount, readCount, blockedCount, total: ALL_CONTROLLABLE_PAGES.length };
  }, [draftPerms]);

  const filteredPageGroups = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    return CONTROLLABLE_PAGE_GROUPS.filter(
      (grp) => groupFilter === 'ALL' || grp.group === groupFilter
    )
      .map((grp) => ({
        ...grp,
        pages: grp.pages.filter((p) => {
          if (p.superAdminOnly && draftRole !== 'Super Admin') return false;
          if (!q) return true;
          return `${p.code} ${p.label} ${p.description} ${grp.group}`.toLowerCase().includes(q);
        }),
      }))
      .filter((grp) => grp.pages.length > 0);
  }, [pageSearch, groupFilter, draftRole]);

  const visibleEditablePages = useMemo(
    () =>
      filteredPageGroups
        .flatMap((g) => g.pages)
        .filter(
          (p) =>
            !(
              draftRole === 'Super Admin' &&
              (p.key === 'super-admin' || p.key === 'admin-center')
            )
        ),
    [filteredPageGroups, draftRole]
  );

  const allVisibleStats = useMemo(() => {
    const total = visibleEditablePages.length;
    if (total === 0) {
      return { allAccess: false, allRead: false, allWrite: false };
    }
    const accessCount = visibleEditablePages.filter(
      (p) => (draftPerms[p.key] ?? 'none') !== 'none'
    ).length;
    const readCount = visibleEditablePages.filter((p) => {
      const lvl = draftPerms[p.key] ?? 'none';
      return lvl === 'read' || lvl === 'write';
    }).length;
    const writeCount = visibleEditablePages.filter(
      (p) => (draftPerms[p.key] ?? 'none') === 'write'
    ).length;
    return {
      allAccess: accessCount === total,
      allRead: readCount === total,
      allWrite: writeCount === total,
    };
  }, [visibleEditablePages, draftPerms]);

  const setSinglePagePermission = (key: ModuleKey, level: PageAccessLevel) => {
    if (draftRole === 'Super Admin' && (key === 'super-admin' || key === 'admin-center')) {
      notify('Super Admin must always keep Read & Write access to Admin Center.', 'warning');
      return;
    }
    setDraftPerms((prev) => ({ ...prev, [key]: level }));
    setHasUnsavedChanges(true);
  };

  const togglePageCheckbox = (
    key: ModuleKey,
    column: 'access' | 'read' | 'write',
    checked: boolean
  ) => {
    if (draftRole === 'Super Admin' && (key === 'super-admin' || key === 'admin-center')) {
      notify('Super Admin must always keep Read & Write access to Admin Center.', 'warning');
      return;
    }
    setDraftPerms((prev) => {
      const curr = prev[key] ?? 'none';
      let next: PageAccessLevel = curr;
      if (column === 'access') {
        next = checked ? (curr === 'none' ? 'read' : curr) : 'none';
      } else if (column === 'read') {
        next = checked ? (curr === 'none' ? 'read' : curr) : 'none';
      } else if (column === 'write') {
        next = checked ? 'write' : curr === 'write' ? 'read' : curr;
      }
      return { ...prev, [key]: next };
    });
    setHasUnsavedChanges(true);
  };

  const toggleBulkCheckbox = (
    pages: { key: ModuleKey; superAdminOnly?: boolean }[],
    column: 'access' | 'read' | 'write',
    checked: boolean
  ) => {
    setDraftPerms((prev) => {
      const next = { ...prev };
      for (const p of pages) {
        if (p.superAdminOnly && draftRole !== 'Super Admin') {
          next[p.key] = 'none';
          continue;
        }
        if (draftRole === 'Super Admin' && (p.key === 'super-admin' || p.key === 'admin-center')) {
          next[p.key] = 'write';
          continue;
        }
        const curr = next[p.key] ?? 'none';
        if (column === 'access') {
          next[p.key] = checked ? (curr === 'none' ? 'read' : curr) : 'none';
        } else if (column === 'read') {
          next[p.key] = checked ? (curr === 'none' ? 'read' : curr) : 'none';
        } else if (column === 'write') {
          next[p.key] = checked ? 'write' : curr === 'write' ? 'read' : curr;
        }
      }
      return next;
    });
    setHasUnsavedChanges(true);
  };

  const applyPresetToDraft = (preset: 'role-default' | PermissionPresetKey) => {
    const next =
      preset === 'role-default'
        ? getDefaultPagePermissionsForRole(draftRole)
        : getPresetPermissions(preset, draftRole === 'Super Admin');
    if (draftRole === 'Super Admin') {
      next['super-admin'] = 'write';
      next['admin-center'] = 'write';
    }
    setDraftPerms(next);
    setHasUnsavedChanges(true);
  };

  const handleSaveSelectedUser = () => {
    if (!selectedUser) return;
    if (!canManageUsers) {
      notify('Only Super Admin or ERP Administrator can update users and permissions.', 'error');
      return;
    }
    const cleanName = draftFullName.trim();
    const cleanEmail = draftEmail.trim().toLowerCase();
    const cleanUsername = draftUsername.trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      notify('Full Name and Email are required.', 'error');
      return;
    }
    const dupEmail = state.users.some(
      (u) => u.id !== selectedUser.id && u.email.trim().toLowerCase() === cleanEmail
    );
    if (dupEmail) {
      notify(`Another user already uses email "${cleanEmail}".`, 'error');
      return;
    }
    if (cleanUsername) {
      const dupUsername = state.users.some(
        (u) =>
          u.id !== selectedUser.id &&
          u.username &&
          u.username.trim().toLowerCase() === cleanUsername
      );
      if (dupUsername) {
        notify(`Username "@${cleanUsername}" is already taken.`, 'error');
        return;
      }
    }

    // Prevent disabling last active Super Admin
    if (selectedUser.role === 'Super Admin' && (draftRole !== 'Super Admin' || draftStatus !== 'Active')) {
      const otherSuperAdmins = state.users.filter(
        (u) => u.id !== selectedUser.id && u.role === 'Super Admin' && u.status === 'Active'
      );
      if (otherSuperAdmins.length === 0) {
        notify('At least one Active Super Admin account must remain.', 'error');
        return;
      }
    }

    const sanitizedPerms: UserPagePermissions = { ...draftPerms };
    if (draftRole === 'Super Admin') {
      sanitizedPerms['super-admin'] = 'write';
      sanitizedPerms['admin-center'] = 'write';
    } else {
      sanitizedPerms['super-admin'] = 'none';
    }

    const updated: ErpUser = {
      ...selectedUser,
      fullName: cleanName,
      username: cleanUsername || undefined,
      email: cleanEmail,
      department: draftDept.trim() || 'Operations',
      role: draftRole,
      status: draftStatus,
      pagePermissions: sanitizedPerms,
    };

    upsertUser(updated);
    setHasUnsavedChanges(false);
    notify(
      `Saved profile & page permissions for ${updated.fullName} (${draftSummary.writeCount} Write, ${draftSummary.readCount} Read).`,
      'success'
    );
  };

  const handleSaveSelectedPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (!canManageUsers) {
      notify('Only Super Admin or ERP Administrator can set or reset passwords.', 'error');
      return;
    }
    if (editNewPw.length < 4) {
      notify('Password must be at least 4 characters long.', 'error');
      return;
    }
    if (editNewPw !== editConfirmPw) {
      notify('Password and Confirm Password do not match.', 'error');
      return;
    }

    setSavingPw(true);
    try {
      const hashed = await hashPassword(editNewPw);
      const updated: ErpUser = {
        ...selectedUser,
        fullName: draftFullName.trim() || selectedUser.fullName,
        username: draftUsername.trim().toLowerCase() || selectedUser.username,
        email: draftEmail.trim().toLowerCase() || selectedUser.email,
        department: draftDept.trim() || selectedUser.department,
        role: draftRole,
        status: draftStatus,
        pagePermissions: { ...draftPerms },
        passwordHash: hashed,
        passwordUpdatedAt: new Date().toISOString(),
      };
      upsertUser(updated);
      setEditNewPw('');
      setEditConfirmPw('');
      setPwPanelOpen(false);
      setHasUnsavedChanges(false);
      notify(`Password securely updated for ${updated.fullName}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to hash and save password.', 'error');
    } finally {
      setSavingPw(false);
    }
  };

  const openCreateModal = () => {
    setNewFullName('');
    setNewUsername('');
    setNewUsernameManual(false);
    setNewEmail('');
    setNewDept('Customer Service (CS)');
    setNewRole('Commercial Executive');
    setNewPreset('role-default');
    setNewPassword('');
    setNewConfirmPassword('');
    setShowNewPw(false);
    setCopiedNewPw(false);
    setCreateModalOpen(true);
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) {
      notify('Only Super Admin or ERP Administrator can create users.', 'error');
      return;
    }
    const cleanName = newFullName.trim();
    const cleanEmail = newEmail.trim().toLowerCase();
    const cleanUsername = newUsername.trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      notify('Full Name and Email are required.', 'error');
      return;
    }
    if (state.users.some((u) => u.email.trim().toLowerCase() === cleanEmail)) {
      notify(`Email "${cleanEmail}" already exists.`, 'error');
      return;
    }
    if (
      cleanUsername &&
      state.users.some((u) => u.username && u.username.trim().toLowerCase() === cleanUsername)
    ) {
      notify(`Username "@${cleanUsername}" already exists.`, 'error');
      return;
    }
    if (newPassword.length < 4) {
      notify('Please set a password of at least 4 characters for the new user.', 'error');
      return;
    }
    if (newPassword !== newConfirmPassword) {
      notify('Password and Confirm Password do not match.', 'error');
      return;
    }

    setCreatingUser(true);
    try {
      const passwordHash = await hashPassword(newPassword);
      const initialPerms =
        newPreset === 'role-default'
          ? getDefaultPagePermissionsForRole(newRole)
          : getPresetPermissions(newPreset, newRole === 'Super Admin');

      if (newRole === 'Super Admin') {
        initialPerms['super-admin'] = 'write';
        initialPerms['admin-center'] = 'write';
      } else {
        initialPerms['super-admin'] = 'none';
      }

      const created: ErpUser = {
        id: `usr-${Date.now()}`,
        fullName: cleanName,
        username: cleanUsername || undefined,
        email: cleanEmail,
        department: newDept.trim() || 'Operations',
        role: newRole,
        status: 'Active',
        passwordHash,
        passwordUpdatedAt: new Date().toISOString(),
        pagePermissions: initialPerms,
      };

      upsertUser(created);
      setSelectedUserId(created.id);
      setCreateModalOpen(false);
      notify(
        `Created user ${created.fullName} with password & page access permissions. Fine-tune individual pages on the right panel anytime.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create user.', 'error');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteUser(deleteTarget.id);
    if (!res.ok) {
      notify(res.error || 'Could not delete user.', 'error');
    } else {
      notify(`Deleted user account "${deleteTarget.fullName}".`, 'success');
    }
    setDeleteTarget(null);
  };

  const editPwStrength = evaluatePasswordStrength(editNewPw);
  const newPwStrength = evaluatePasswordStrength(newPassword);

  return (
    <div className="space-y-3">
      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total ERP Users
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1F2] text-[#9E1B32]">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-extrabold font-mono-tabular text-[#0F172A]">
              {kpiStats.total}
            </p>
            <span className="text-[11px] font-semibold text-[#059669]">
              {kpiStats.active} Active
            </span>
            {kpiStats.inactive > 0 && (
              <span className="text-[11px] font-semibold text-[#DC2626]">
                · {kpiStats.inactive} Inactive
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Role & page-level access controlled
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Password Protected
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
              <KeyRound className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-extrabold font-mono-tabular text-[#059669]">
              {kpiStats.passwordProtected}
              <span className="text-xs font-semibold text-[#64748B]"> / {kpiStats.total}</span>
            </p>
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Hashed credentials (never plaintext)
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Write-Enabled Users
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1D4ED8]">
              <PenLine className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-extrabold font-mono-tabular text-[#1D4ED8]">
              {kpiStats.writeUsers}
            </p>
            <span className="text-[11px] font-semibold text-[#475569]">
              of {ALL_CONTROLLABLE_PAGES.length} ERP Pages Managed
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Per-page No Access / Read / Write control
          </p>
        </div>

        <div className="rounded-xl border border-[#F3C5CD] bg-[#FFF1F2]/55 p-3.5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#9E1B32]">
              Login Gate Status
            </span>
            <button
              type="button"
              onClick={() => {
                logout();
                notify('Opened Login Page. Test sign-in with any User ID & Password.', 'info');
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#7D1527] cursor-pointer"
              title="Sign out to open and test the Login Page"
            >
              <LogOut className="h-3 w-3" />
              <span>Test Login Page</span>
            </button>
          </div>
          <p className="mt-1.5 text-sm font-extrabold text-[#0F172A] truncate">
            {isAdminOpenMode ? 'Admin Open · Users Locked' : 'All Accounts PW Locked'}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-[#881337] truncate">
            {currentUser.fullName} ({currentUser.role})
          </p>
        </div>
      </div>

      {/* Main Split Master-Detail User & Page Access Control Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* LEFT PANEL: User Directory */}
        <div className="xl:col-span-4 rounded-xl border border-[#E2E8F0] bg-white shadow-2xs overflow-hidden flex flex-col">
          <div className="p-3 border-b border-[#E2E8F0] bg-[#F8FAFC] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">User Directory</h2>
                <p className="text-[11px] text-[#64748B]">
                  Select a user to set password & page access
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                disabled={!canManageUsers}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-[#7D1527] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>+ New User</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, username, email..."
                  className="w-full h-8 pl-8 pr-2.5 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/20 focus:border-[#9E1B32]"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
                className="h-8 px-2 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#334155] font-medium"
              >
                <option value="ALL">All</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#F1F5F9] max-h-[650px] overflow-y-auto">
            {filteredUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                No users match your search filter.
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isSelected = selectedUser?.id === u.id;
                const isCurrent = u.id === currentUser.id;
                const summary = countUserPageSummary(u);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUserId(u.id)}
                    className={`w-full text-left p-3 transition-colors cursor-pointer flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-[#FFF1F2]/75 border-l-4 border-l-[#9E1B32]'
                        : 'bg-white hover:bg-[#F8FAFC] border-l-4 border-l-transparent'
                    }`}
                  >
                    <div
                      className={`h-9 w-9 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                        isSelected
                          ? 'bg-[#9E1B32] text-white'
                          : u.status === 'Inactive'
                          ? 'bg-[#E2E8F0] text-[#64748B]'
                          : 'bg-[#F1F5F9] text-[#334155]'
                      }`}
                    >
                      {getInitials(u.fullName)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="text-xs font-bold text-[#0F172A] truncate">
                          {u.fullName}
                          {isCurrent && (
                            <span className="ml-1.5 rounded bg-[#ECFDF5] px-1.5 py-0.2 text-[9px] font-bold text-[#059669]">
                              YOU
                            </span>
                          )}
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.2 text-[10px] font-bold shrink-0 ${
                            u.status === 'Active'
                              ? 'bg-[#ECFDF5] text-[#059669]'
                              : 'bg-[#FEF2F2] text-[#DC2626]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              u.status === 'Active' ? 'bg-[#059669]' : 'bg-[#DC2626]'
                            }`}
                          />
                          {u.status}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#64748B] truncate">
                        {u.username ? `@${u.username} · ` : ''}
                        {u.email}
                      </p>

                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="rounded bg-[#F1F5F9] border border-[#E2E8F0] px-1.5 py-0.2 text-[10px] font-semibold text-[#334155]">
                          {u.role}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.2 text-[10px] font-bold ${
                            u.passwordHash
                              ? 'bg-[#ECFDF5] text-[#047857]'
                              : u.role === 'Super Admin'
                              ? 'bg-[#FFFBEB] text-[#B45309]'
                              : 'bg-[#FEF2F2] text-[#DC2626]'
                          }`}
                          title={
                            u.passwordHash
                              ? 'Password is set — user can sign in on Login Page'
                              : u.role === 'Super Admin'
                              ? 'Admin Open Mode active until password is set'
                              : 'No password set — blocked from Login Page until Admin sets a password'
                          }
                        >
                          {u.passwordHash ? (
                            <Lock className="h-2.5 w-2.5" />
                          ) : (
                            <Unlock className="h-2.5 w-2.5" />
                          )}
                          {u.passwordHash
                            ? 'PW Set'
                            : u.role === 'Super Admin'
                            ? 'Admin Open'
                            : 'Set PW Req'}
                        </span>
                        <span className="rounded bg-[#ECFDF5] text-[#059669] px-1.5 py-0.2 text-[10px] font-bold font-mono-tabular">
                          {summary.writeCount}W
                        </span>
                        <span className="rounded bg-[#EFF6FF] text-[#1D4ED8] px-1.5 py-0.2 text-[10px] font-bold font-mono-tabular">
                          {summary.readCount}R
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Selected User Profile, Password & Per-Page Read/Write Matrix */}
        <div className="xl:col-span-8 rounded-xl border border-[#E2E8F0] bg-white shadow-2xs overflow-hidden">
          {!selectedUser ? (
            <div className="p-10 text-center text-xs text-[#64748B]">
              Select a user from the directory or click <strong>+ New User</strong> to create one.
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Selected User Action Header */}
              <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-10 w-10 rounded-xl bg-[#9E1B32] text-white flex items-center justify-center text-sm font-extrabold shrink-0">
                    {getInitials(draftFullName || selectedUser.fullName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-[#0F172A] truncate">
                        {selectedUser.fullName}
                      </h3>
                      <StatusBadge
                        label={selectedUser.role}
                        tone={selectedUser.role === 'Super Admin' ? 'danger' : 'indigo'}
                      />
                      {hasUnsavedChanges && (
                        <span className="rounded-full bg-[#FEF3C7] border border-[#FDE68A] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                          Unsaved Changes
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {selectedUser.username ? `@${selectedUser.username} · ` : ''}
                      {selectedUser.email} · {selectedUser.department}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedUser.status === 'Inactive') {
                        notify('Cannot preview an Inactive user. Activate them first.', 'warning');
                        return;
                      }
                      setActiveUser(selectedUser.id);
                      notify(
                        `Switched active session to ${selectedUser.fullName} to test their page permissions.`,
                        'info'
                      );
                    }}
                    disabled={selectedUser.id === currentUser.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-[#DBEAFE] disabled:opacity-50 cursor-pointer"
                    title="Switch session to preview exactly what pages this user can see & edit"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>
                      {selectedUser.id === currentUser.id ? 'Current Session' : 'Test As User'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPwPanelOpen((v) => !v);
                      setEditNewPw('');
                      setEditConfirmPw('');
                      setCopiedEditPw(false);
                    }}
                    disabled={!canManageUsers}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                      pwPanelOpen
                        ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                        : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[#059669]" />
                    <span>{selectedUser.passwordHash ? 'Reset Password' : 'Set Password'}</span>
                  </button>

                  {selectedUser.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(selectedUser)}
                      disabled={!canManageUsers}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-bold text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-50 cursor-pointer"
                      title="Delete user account"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Password Set / Reset Drawer */}
              {pwPanelOpen && (
                <form
                  onSubmit={handleSaveSelectedPassword}
                  className="px-4 py-3 bg-[#F0FDF4] border-b border-[#A7F3D0] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lock className="h-4 w-4 text-[#047857]" />
                      <div>
                        <p className="text-xs font-bold text-[#065F46]">
                          {selectedUser.passwordHash
                            ? `Reset Password for ${selectedUser.fullName}`
                            : `Set Login Password for ${selectedUser.fullName}`}
                        </p>
                        <p className="text-[11px] text-[#047857]">
                          {selectedUser.passwordUpdatedAt
                            ? `Last updated: ${formatDateTime(selectedUser.passwordUpdatedAt)}`
                            : 'Password will be securely hashed before saving.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const gen = generateStrongPassword(12);
                          setEditNewPw(gen);
                          setEditConfirmPw(gen);
                          setShowEditPw(true);
                          setCopiedEditPw(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#6EE7B7] bg-white px-2.5 py-1 text-[11px] font-bold text-[#047857] hover:bg-[#ECFDF5] cursor-pointer"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Generate Strong Password</span>
                      </button>
                      {editNewPw && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(editNewPw);
                            setCopiedEditPw(true);
                            notify('Password copied to clipboard.', 'info');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
                        >
                          {copiedEditPw ? (
                            <Check className="h-3 w-3 text-[#059669]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedEditPw ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={FORM_LABEL_CLS}>New Password *</label>
                      <div className="relative">
                        <input
                          type={showEditPw ? 'text' : 'password'}
                          value={editNewPw}
                          onChange={(e) => setEditNewPw(e.target.value)}
                          placeholder="Minimum 4 characters..."
                          className={`${FORM_INPUT_CLS} pr-9 font-mono-tabular`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPw((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                          tabIndex={-1}
                        >
                          {showEditPw ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {editNewPw && (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                            {[1, 2, 3, 4].map((step) => (
                              <div
                                key={step}
                                className={`rounded-full ${
                                  editPwStrength.score >= step
                                    ? editPwStrength.colorClass
                                    : 'bg-[#E2E8F0]'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-bold text-[#334155]">
                            {editPwStrength.label}
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className={FORM_LABEL_CLS}>Confirm Password *</label>
                      <input
                        type={showEditPw ? 'text' : 'password'}
                        value={editConfirmPw}
                        onChange={(e) => setEditConfirmPw(e.target.value)}
                        placeholder="Re-enter password..."
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                      {editConfirmPw && editNewPw !== editConfirmPw && (
                        <p className="mt-1 text-[10px] font-bold text-[#DC2626]">
                          Passwords do not match
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPwPanelOpen(false)}
                      className="h-8 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingPw}
                      className="h-8 px-3.5 rounded-lg bg-[#059669] text-white text-xs font-bold hover:bg-[#047857] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{savingPw ? 'Saving...' : 'Save Password'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* User Profile Fields */}
              <div className="p-4 border-b border-[#E2E8F0] space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    1. User Profile & Account Status
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      selectedUser.passwordHash ? 'text-[#059669]' : 'text-[#D97706]'
                    }`}
                  >
                    {selectedUser.passwordHash ? (
                      <>
                        <Lock className="h-3 w-3" />
                        Password Protected
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3 w-3" />
                        No Password Set Yet
                      </>
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className={FORM_LABEL_CLS}>Full Name *</label>
                    <input
                      type="text"
                      value={draftFullName}
                      onChange={(e) => {
                        setDraftFullName(e.target.value);
                        setHasUnsavedChanges(true);
                      }}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Login Username</label>
                    <input
                      type="text"
                      value={draftUsername}
                      onChange={(e) => {
                        setDraftUsername(e.target.value);
                        setHasUnsavedChanges(true);
                      }}
                      placeholder="e.g. mahmudul.cs"
                      className={`${FORM_INPUT_CLS} font-mono-tabular`}
                    />
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Email Address *</label>
                    <input
                      type="email"
                      value={draftEmail}
                      onChange={(e) => {
                        setDraftEmail(e.target.value);
                        setHasUnsavedChanges(true);
                      }}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Department</label>
                    <input
                      type="text"
                      list="erp-dept-suggestions"
                      value={draftDept}
                      onChange={(e) => {
                        setDraftDept(e.target.value);
                        setHasUnsavedChanges(true);
                      }}
                      className={FORM_INPUT_CLS}
                    />
                    <datalist id="erp-dept-suggestions">
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>ERP Role</label>
                    <select
                      value={draftRole}
                      onChange={(e) => {
                        setDraftRole(e.target.value as ErpRole);
                        setHasUnsavedChanges(true);
                      }}
                      className={FORM_INPUT_CLS}
                    >
                      {ALL_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Account Status</label>
                    <div className="grid grid-cols-2 gap-1.5 h-9 p-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC]">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftStatus('Active');
                          setHasUnsavedChanges(true);
                        }}
                        className={`rounded-md text-xs font-bold transition-colors cursor-pointer ${
                          draftStatus === 'Active'
                            ? 'bg-[#059669] text-white shadow-2xs'
                            : 'text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        Active
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftStatus('Inactive');
                          setHasUnsavedChanges(true);
                        }}
                        className={`rounded-md text-xs font-bold transition-colors cursor-pointer ${
                          draftStatus === 'Inactive'
                            ? 'bg-[#DC2626] text-white shadow-2xs'
                            : 'text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        Inactive
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Per-Page Access Control Table (Separate Access / Read / Write Checkboxes) */}
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      2. Page List &amp; Read / Write Permission Table
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Tick <strong>Access</strong> to show a page, tick <strong>Read</strong> to allow viewing/export, and tick <strong>Write</strong> (with Read) for full create/edit/delete control.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] font-bold font-mono-tabular">
                    <span className="rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] px-2 py-0.5">
                      {draftSummary.writeCount} Read+Write
                    </span>
                    <span className="rounded-md bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] px-2 py-0.5">
                      {draftSummary.readCount} Read Only
                    </span>
                    <span className="rounded-md bg-[#F1F5F9] border border-[#CBD5E1] text-[#64748B] px-2 py-0.5">
                      {draftSummary.blockedCount} Blocked
                    </span>
                  </div>
                </div>

                {/* Quick 1-Click Presets, Group Filter & Page Search */}
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] mr-1">
                      Quick Presets:
                    </span>
                    {(
                      [
                        { id: 'all-write', label: 'All Read + Write', cls: 'hover:border-[#059669] hover:text-[#047857]' },
                        { id: 'all-read', label: 'All Read Only', cls: 'hover:border-[#1D4ED8] hover:text-[#1D4ED8]' },
                        { id: 'clear-all', label: 'Uncheck All', cls: 'hover:border-[#DC2626] hover:text-[#DC2626]' },
                        { id: 'role-default', label: 'Role Default', cls: 'hover:border-[#9E1B32] hover:text-[#9E1B32]' },
                        { id: 'cs-team', label: 'CS Team', cls: 'hover:border-[#7E22CE] hover:text-[#7E22CE]' },
                        { id: 'procurement', label: 'Procurement', cls: 'hover:border-[#D97706] hover:text-[#B45309]' },
                        { id: 'store-dispatch', label: 'Store & Dispatch', cls: 'hover:border-[#0284C7] hover:text-[#0369A1]' },
                        { id: 'accounts', label: 'Accounts', cls: 'hover:border-[#059669] hover:text-[#047857]' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPresetToDraft(preset.id)}
                        className={`rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] transition-colors cursor-pointer ${preset.cls}`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 w-full sm:w-auto">
                    <select
                      value={groupFilter}
                      onChange={(e) => setGroupFilter(e.target.value)}
                      className="h-7 px-2 text-xs rounded-md border border-[#CBD5E1] bg-white text-[#334155] font-medium"
                    >
                      <option value="ALL">All Groups</option>
                      {CONTROLLABLE_PAGE_GROUPS.map((g) => (
                        <option key={g.group} value={g.group}>
                          {g.group}
                        </option>
                      ))}
                    </select>
                    <div className="relative flex-1 sm:w-44">
                      <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={pageSearch}
                        onChange={(e) => setPageSearch(e.target.value)}
                        placeholder="Search page..."
                        className="w-full h-7 pl-7 pr-2 text-xs rounded-md border border-[#CBD5E1] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                      />
                    </div>
                  </div>
                </div>

                {/* Clean Page List Table with Separate Access / Read / Write Checkboxes */}
                <div className="rounded-xl border border-[#E2E8F0] overflow-hidden">
                  <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 shadow-2xs">
                        <tr className="bg-[#0F172A] text-white text-[10px] font-bold uppercase tracking-wider">
                          <th className="px-2.5 py-2.5 w-12 text-center">#</th>
                          <th className="px-3 py-2.5">ERP Page Name &amp; Module</th>
                          <th className="px-2.5 py-2.5 w-24 text-center">
                            <label className="inline-flex flex-col items-center gap-1 cursor-pointer select-none">
                              <span>Access</span>
                              <input
                                type="checkbox"
                                checked={allVisibleStats.allAccess}
                                onChange={(e) =>
                                  toggleBulkCheckbox(
                                    visibleEditablePages,
                                    'access',
                                    e.target.checked
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-white/40 accent-[#9E1B32] cursor-pointer"
                                title="Select / Deselect Access for all visible pages"
                              />
                            </label>
                          </th>
                          <th className="px-2.5 py-2.5 w-24 text-center">
                            <label className="inline-flex flex-col items-center gap-1 cursor-pointer select-none">
                              <span>Read</span>
                              <input
                                type="checkbox"
                                checked={allVisibleStats.allRead}
                                onChange={(e) =>
                                  toggleBulkCheckbox(
                                    visibleEditablePages,
                                    'read',
                                    e.target.checked
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-white/40 accent-[#2563EB] cursor-pointer"
                                title="Select / Deselect Read for all visible pages"
                              />
                            </label>
                          </th>
                          <th className="px-2.5 py-2.5 w-24 text-center">
                            <label className="inline-flex flex-col items-center gap-1 cursor-pointer select-none">
                              <span>Write</span>
                              <input
                                type="checkbox"
                                checked={allVisibleStats.allWrite}
                                onChange={(e) =>
                                  toggleBulkCheckbox(
                                    visibleEditablePages,
                                    'write',
                                    e.target.checked
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-white/40 accent-[#059669] cursor-pointer"
                                title="Select / Deselect Write (Read + Write) for all visible pages"
                              />
                            </label>
                          </th>
                          <th className="px-3 py-2.5 w-32 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {filteredPageGroups.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-xs text-[#64748B]">
                              No ERP pages match your search or group filter.
                            </td>
                          </tr>
                        ) : (
                          filteredPageGroups.map((grp) => {
                            const grpEditable = grp.pages.filter(
                              (p) =>
                                !(
                                  draftRole === 'Super Admin' &&
                                  (p.key === 'super-admin' || p.key === 'admin-center')
                                )
                            );
                            const grpAllAccess =
                              grpEditable.length > 0 &&
                              grpEditable.every((p) => (draftPerms[p.key] ?? 'none') !== 'none');
                            const grpAllRead =
                              grpEditable.length > 0 &&
                              grpEditable.every((p) => {
                                const lvl = draftPerms[p.key] ?? 'none';
                                return lvl === 'read' || lvl === 'write';
                              });
                            const grpAllWrite =
                              grpEditable.length > 0 &&
                              grpEditable.every((p) => (draftPerms[p.key] ?? 'none') === 'write');

                            return (
                              <React.Fragment key={grp.group}>
                                {/* Group Header Row with Group-Level Checkboxes */}
                                <tr className="bg-[#F1F5F9] border-y border-[#CBD5E1]">
                                  <td
                                    colSpan={2}
                                    className="px-3 py-1.5 font-extrabold text-[11px] uppercase tracking-wider text-[#1E293B]"
                                  >
                                    {grp.group}{' '}
                                    <span className="font-semibold text-[#64748B]">
                                      ({grp.pages.length} pages)
                                    </span>
                                  </td>
                                  <td className="px-2.5 py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={grpAllAccess}
                                      disabled={grpEditable.length === 0}
                                      onChange={(e) =>
                                        toggleBulkCheckbox(grp.pages, 'access', e.target.checked)
                                      }
                                      className="h-3.5 w-3.5 rounded accent-[#9E1B32] cursor-pointer disabled:opacity-40"
                                      title={`Toggle Access for all pages in ${grp.group}`}
                                    />
                                  </td>
                                  <td className="px-2.5 py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={grpAllRead}
                                      disabled={grpEditable.length === 0}
                                      onChange={(e) =>
                                        toggleBulkCheckbox(grp.pages, 'read', e.target.checked)
                                      }
                                      className="h-3.5 w-3.5 rounded accent-[#1D4ED8] cursor-pointer disabled:opacity-40"
                                      title={`Toggle Read for all pages in ${grp.group}`}
                                    />
                                  </td>
                                  <td className="px-2.5 py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={grpAllWrite}
                                      disabled={grpEditable.length === 0}
                                      onChange={(e) =>
                                        toggleBulkCheckbox(grp.pages, 'write', e.target.checked)
                                      }
                                      className="h-3.5 w-3.5 rounded accent-[#059669] cursor-pointer disabled:opacity-40"
                                      title={`Toggle Write (Read + Write) for all pages in ${grp.group}`}
                                    />
                                  </td>
                                  <td className="px-3 py-1.5 text-right text-[10px] font-bold uppercase text-[#64748B]">
                                    Group Toggle
                                  </td>
                                </tr>

                                {/* Individual Page Rows */}
                                {grp.pages.map((page) => {
                                  const currentLevel = draftPerms[page.key] ?? 'none';
                                  const hasAccess = currentLevel !== 'none';
                                  const canRead =
                                    currentLevel === 'read' || currentLevel === 'write';
                                  const canWrite = currentLevel === 'write';
                                  const isLockedSuperAdmin =
                                    draftRole === 'Super Admin' &&
                                    (page.key === 'super-admin' || page.key === 'admin-center');

                                  return (
                                    <tr
                                      key={page.key}
                                      className={`transition-colors ${
                                        canWrite
                                          ? 'bg-white hover:bg-[#ECFDF5]/45'
                                          : canRead
                                          ? 'bg-[#EFF6FF]/25 hover:bg-[#EFF6FF]/55'
                                          : 'bg-[#FAFAFA]/75 hover:bg-[#F8FAFC]'
                                      }`}
                                    >
                                      <td className="px-2.5 py-2 text-center">
                                        <span className="inline-flex items-center justify-center rounded bg-[#F1F5F9] border border-[#E2E8F0] px-1.5 py-0.5 text-[10px] font-bold font-mono-tabular text-[#475569]">
                                          {page.code}
                                        </span>
                                      </td>

                                      <td className="px-3 py-2">
                                        <p className="font-bold text-[#0F172A] flex items-center gap-1.5">
                                          <span>{page.label}</span>
                                          {isLockedSuperAdmin && (
                                            <span className="inline-flex items-center gap-0.5 rounded bg-[#FFF1F2] px-1.5 py-0.2 text-[9px] font-bold text-[#9E1B32]">
                                              <ShieldCheck className="h-2.5 w-2.5" />
                                              Required
                                            </span>
                                          )}
                                        </p>
                                        <p className="text-[11px] text-[#64748B] leading-snug">
                                          {page.description}
                                        </p>
                                      </td>

                                      {/* ACCESS Checkbox */}
                                      <td className="px-2.5 py-2 text-center">
                                        <label
                                          className={`inline-flex items-center justify-center h-7 w-7 rounded-lg border transition-colors ${
                                            hasAccess
                                              ? 'border-[#F3C5CD] bg-[#FFF1F2]'
                                              : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                                          } ${isLockedSuperAdmin ? 'opacity-60' : 'cursor-pointer'}`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={hasAccess}
                                            disabled={isLockedSuperAdmin}
                                            onChange={(e) =>
                                              togglePageCheckbox(
                                                page.key,
                                                'access',
                                                e.target.checked
                                              )
                                            }
                                            className="h-4 w-4 rounded accent-[#9E1B32] cursor-pointer disabled:cursor-not-allowed"
                                            aria-label={`${page.label} page access`}
                                          />
                                        </label>
                                      </td>

                                      {/* READ Checkbox */}
                                      <td className="px-2.5 py-2 text-center">
                                        <label
                                          className={`inline-flex items-center justify-center h-7 w-7 rounded-lg border transition-colors ${
                                            canRead
                                              ? 'border-[#BFDBFE] bg-[#EFF6FF]'
                                              : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                                          } ${isLockedSuperAdmin ? 'opacity-60' : 'cursor-pointer'}`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={canRead}
                                            disabled={isLockedSuperAdmin}
                                            onChange={(e) =>
                                              togglePageCheckbox(
                                                page.key,
                                                'read',
                                                e.target.checked
                                              )
                                            }
                                            className="h-4 w-4 rounded accent-[#1D4ED8] cursor-pointer disabled:cursor-not-allowed"
                                            aria-label={`${page.label} read permission`}
                                          />
                                        </label>
                                      </td>

                                      {/* WRITE Checkbox */}
                                      <td className="px-2.5 py-2 text-center">
                                        <label
                                          className={`inline-flex items-center justify-center h-7 w-7 rounded-lg border transition-colors ${
                                            canWrite
                                              ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                                              : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                                          } ${isLockedSuperAdmin ? 'opacity-60' : 'cursor-pointer'}`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={canWrite}
                                            disabled={isLockedSuperAdmin}
                                            onChange={(e) =>
                                              togglePageCheckbox(
                                                page.key,
                                                'write',
                                                e.target.checked
                                              )
                                            }
                                            className="h-4 w-4 rounded accent-[#059669] cursor-pointer disabled:cursor-not-allowed"
                                            aria-label={`${page.label} write permission`}
                                          />
                                        </label>
                                      </td>

                                      {/* Effective Status Badge */}
                                      <td className="px-3 py-2 text-right whitespace-nowrap">
                                        {canWrite ? (
                                          <button
                                            type="button"
                                            disabled={isLockedSuperAdmin}
                                            onClick={() =>
                                              setSinglePagePermission(page.key, 'read')
                                            }
                                            className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 text-[10px] font-bold text-[#047857] cursor-pointer disabled:cursor-default"
                                            title="Both Read and Write enabled"
                                          >
                                            <PenLine className="h-3 w-3" />
                                            <span>Read &amp; Write</span>
                                          </button>
                                        ) : canRead ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSinglePagePermission(page.key, 'write')
                                            }
                                            className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                                            title="Read Only — click or check Write to enable editing"
                                          >
                                            <Eye className="h-3 w-3" />
                                            <span>Read Only</span>
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSinglePagePermission(page.key, 'read')
                                            }
                                            className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 text-[10px] font-bold text-[#DC2626] cursor-pointer"
                                            title="Blocked — click or check Access/Read/Write to enable"
                                          >
                                            <Lock className="h-3 w-3" />
                                            <span>No Access</span>
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </React.Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bottom Sticky Action Save Bar */}
                <div className="sticky bottom-0 z-10 rounded-xl border border-[#CBD5E1] bg-white/95 backdrop-blur-xs px-3.5 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-[#475569]">
                    {hasUnsavedChanges ? (
                      <span className="font-bold text-[#B45309]">
                        You have unsaved changes for {selectedUser.fullName}.
                      </span>
                    ) : (
                      <span className="text-[#059669] font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        All permissions are saved &amp; active immediately.
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {hasUnsavedChanges && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftFullName(selectedUser.fullName);
                          setDraftUsername(selectedUser.username || '');
                          setDraftEmail(selectedUser.email);
                          setDraftDept(selectedUser.department || '');
                          setDraftRole(selectedUser.role);
                          setDraftStatus(selectedUser.status);
                          setDraftPerms(resolveUserPagePermissions(selectedUser));
                          setHasUnsavedChanges(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Discard</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveSelectedUser}
                      disabled={!canManageUsers}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#7D1527] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save User &amp; Permissions</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CREATE NEW USER MODAL */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Create New ERP User Account"
        subtitle="Set login details, password, and initial page access preset. You can fine-tune individual pages right after."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateUserSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={FORM_LABEL_CLS}>Full Name *</label>
              <input
                type="text"
                autoFocus
                required
                value={newFullName}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewFullName(val);
                  if (!newUsernameManual) {
                    setNewUsername(makeSuggestedUsername(val));
                  }
                }}
                placeholder="e.g. Tanvir Ahmed"
                className={FORM_INPUT_CLS}
              />
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Login Username</label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => {
                  setNewUsername(e.target.value);
                  setNewUsernameManual(true);
                }}
                placeholder="e.g. tanvir.cs"
                className={`${FORM_INPUT_CLS} font-mono-tabular`}
              />
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Email Address *</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="e.g. tanvir@mainetti-bd.com"
                className={FORM_INPUT_CLS}
              />
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Department</label>
              <input
                type="text"
                list="erp-dept-suggestions"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                placeholder="e.g. Customer Service (CS)"
                className={FORM_INPUT_CLS}
              />
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>ERP Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as ErpRole)}
                className={FORM_INPUT_CLS}
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Initial Page Access Preset</label>
              <select
                value={newPreset}
                onChange={(e) =>
                  setNewPreset(e.target.value as 'role-default' | PermissionPresetKey)
                }
                className={FORM_INPUT_CLS}
              >
                <option value="role-default">Role Default (Recommended)</option>
                <option value="cs-team">CS Team (Order Analysis + PI)</option>
                <option value="procurement">Procurement Team (PO &amp; Price Book)</option>
                <option value="store-dispatch">Store &amp; Dispatch (GRN &amp; Challan)</option>
                <option value="accounts">Accounts &amp; Finance (Bills &amp; Invoices)</option>
                <option value="all-read">All Pages — Read Only</option>
                <option value="all-write">All Pages — Read &amp; Write</option>
                <option value="clear-all">No Access (Configure Manually)</option>
              </select>
            </div>
          </div>

          {/* Initial Password Box */}
          <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                <KeyRound className="h-4 w-4 text-[#059669]" />
                <span>Set Login Password *</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const gen = generateStrongPassword(12);
                    setNewPassword(gen);
                    setNewConfirmPassword(gen);
                    setShowNewPw(true);
                    setCopiedNewPw(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#047857] hover:bg-[#ECFDF5] cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Generate Password</span>
                </button>
                {newPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(newPassword);
                      setCopiedNewPw(true);
                      notify('Copied new password to clipboard.', 'info');
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    {copiedNewPw ? (
                      <Check className="h-3 w-3 text-[#059669]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedNewPw ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={FORM_LABEL_CLS}>Password *</label>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 4 characters..."
                    className={`${FORM_INPUT_CLS} pr-9 font-mono-tabular`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                    tabIndex={-1}
                  >
                    {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {newPassword && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`rounded-full ${
                            newPwStrength.score >= step ? newPwStrength.colorClass : 'bg-[#E2E8F0]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-bold text-[#334155]">
                      {newPwStrength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className={FORM_LABEL_CLS}>Confirm Password *</label>
                <input
                  type={showNewPw ? 'text' : 'password'}
                  required
                  value={newConfirmPassword}
                  onChange={(e) => setNewConfirmPassword(e.target.value)}
                  placeholder="Re-enter password..."
                  className={`${FORM_INPUT_CLS} font-mono-tabular`}
                />
                {newConfirmPassword && newPassword !== newConfirmPassword && (
                  <p className="mt-1 text-[10px] font-bold text-[#DC2626]">
                    Passwords do not match
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingUser}
              className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-bold hover:bg-[#7D1527] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>{creatingUser ? 'Creating...' : 'Create User & Assign Pages'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* DELETE USER CONFIRMATION MODAL */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete User Account?"
        maxWidthClass="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
              <ShieldAlert className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  Are you sure you want to permanently remove {deleteTarget.fullName}?
                </p>
                <p className="text-[#7F1D1D]">
                  Email: {deleteTarget.email} · Role: {deleteTarget.role}. If you only want to
                  temporarily block sign-in, set their status to <strong>Inactive</strong> instead.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-9 px-4 rounded-lg bg-[#DC2626] text-white text-xs font-bold hover:bg-[#B91C1C] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
