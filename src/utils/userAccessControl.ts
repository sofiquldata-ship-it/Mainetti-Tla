import { ErpRole, ErpUser, ModuleKey, PageAccessLevel, UserPagePermissions } from '../types/erp';

export interface ControllablePageDef {
  key: ModuleKey;
  code: string;
  label: string;
  description: string;
  superAdminOnly?: boolean;
}

export interface ControllablePageGroup {
  group: string;
  pages: ControllablePageDef[];
}

export const CONTROLLABLE_PAGE_GROUPS: ControllablePageGroup[] = [
  {
    group: 'Executive Overview',
    pages: [
      {
        key: 'dashboard',
        code: '01',
        label: 'MIS Dashboard',
        description: 'Executive KPIs, pending alerts & daily summary',
      },
    ],
  },
  {
    group: 'Master Data',
    pages: [
      {
        key: 'master-data',
        code: '03',
        label: 'Master Data',
        description: 'Customers, Buyers/Retailers, Suppliers, Warehouses & Vehicles',
      },
      {
        key: 'artwork',
        code: '04',
        label: 'Product Master',
        description: 'Artwork specs, product codes, dimensions & plate details',
      },
      {
        key: 'pricebook',
        code: '05',
        label: 'Supplier Price Book',
        description: 'Supplier buying rates, VAT/TDS/VDS & selling price catalog',
      },
    ],
  },
  {
    group: 'Sales & Procurement',
    pages: [
      {
        key: 'customer-pi',
        code: '06',
        label: 'Proforma Invoices',
        description: 'Create, revise, approve & print Customer PIs',
      },
      {
        key: 'order-analysis',
        code: '06.1',
        label: 'Order Analysis (CS)',
        description: 'CS order tracking, customer follow-up & PO/Dispatch requests',
      },
      {
        key: 'pending-po-orders',
        code: '06.2',
        label: 'Pending PO Orders',
        description: 'Orders waiting for Supplier PO issuance',
      },
      {
        key: 'po-issue',
        code: '07',
        label: 'PO Issue',
        description: 'Generate, approve & issue Supplier Purchase Orders',
      },
    ],
  },
  {
    group: 'Store & Dispatch',
    pages: [
      {
        key: 'goods-inventory',
        code: '10',
        label: 'Goods Inventory',
        description: 'GRN receiving, QC verification & warehouse stock ledger',
      },
      {
        key: 'stock-report',
        code: '10.1',
        label: 'Stock Report',
        description: 'Live item-wise & PI-wise stock balance report',
      },
      {
        key: 'delivery-challan',
        code: '13',
        label: 'Challan & Dispatch',
        description: 'Prepare Draft/Final Delivery Challans, Gate Pass & Fleet dispatch',
      },
      {
        key: 'delivery-report',
        code: '13.1',
        label: 'Delivery Report',
        description: 'Dispatch history, delivery analytics & customer shipments',
      },
      {
        key: 'challan-status',
        code: '13.2',
        label: 'Challan Status',
        description: 'POD confirmation, delivery receiving & return tracking',
      },
    ],
  },
  {
    group: 'Commercial & Accounts',
    pages: [
      {
        key: 'customer-invoices',
        code: '14',
        label: 'Commercial Invoices',
        description: 'Customer invoicing & AR payment collection receipts',
      },
      {
        key: 'supplier-bills',
        code: '14.1',
        label: 'Supplier Bills',
        description: '3-way matching, Mushak 6.3 & AP bill verification',
      },
      {
        key: 'supplier-payments',
        code: '14.2',
        label: 'Supplier Payments',
        description: 'Supplier payment vouchers, VDS/TDS & settlement ledger',
      },
    ],
  },
  {
    group: 'Administration',
    pages: [
      {
        key: 'super-admin',
        code: '15',
        label: 'Super Admin',
        description: 'High-level price/PI/PO approval desk (Super Admin)',
        superAdminOnly: true,
      },
      {
        key: 'admin-center',
        code: '16',
        label: 'Admin & Import',
        description: 'User management, page access control, Excel import & backup',
      },
      {
        key: 'app-settings',
        code: '17',
        label: 'App Settings',
        description: 'Theme customization, branding & UI preferences',
      },
    ],
  },
];

export const ALL_CONTROLLABLE_PAGES: ControllablePageDef[] = CONTROLLABLE_PAGE_GROUPS.flatMap(
  (g) => g.pages
);

export const ALL_CONTROLLABLE_MODULE_KEYS: ModuleKey[] = ALL_CONTROLLABLE_PAGES.map((p) => p.key);

export type PermissionPresetKey =
  | 'all-write'
  | 'all-read'
  | 'clear-all'
  | 'cs-team'
  | 'procurement'
  | 'store-dispatch'
  | 'accounts';

function buildUniformPermissions(
  level: PageAccessLevel,
  includeSuperAdmin = false
): Record<ModuleKey, PageAccessLevel> {
  const perms: Partial<Record<ModuleKey, PageAccessLevel>> = {};
  for (const p of ALL_CONTROLLABLE_PAGES) {
    if (p.superAdminOnly && !includeSuperAdmin) {
      perms[p.key] = 'none';
    } else {
      perms[p.key] = level;
    }
  }
  return perms as Record<ModuleKey, PageAccessLevel>;
}

export function getPresetPermissions(
  preset: PermissionPresetKey,
  isSuperAdmin = false
): Record<ModuleKey, PageAccessLevel> {
  if (preset === 'all-write') return buildUniformPermissions('write', isSuperAdmin);
  if (preset === 'all-read') return buildUniformPermissions('read', false);
  if (preset === 'clear-all') return buildUniformPermissions('none', false);

  const base = buildUniformPermissions('none', false);
  if (preset === 'cs-team') {
    base.dashboard = 'read';
    base['customer-pi'] = 'write';
    base['order-analysis'] = 'write';
    base['pending-po-orders'] = 'read';
    base['stock-report'] = 'read';
    base['delivery-report'] = 'read';
    base['challan-status'] = 'read';
    return base;
  }
  if (preset === 'procurement') {
    base.dashboard = 'read';
    base['master-data'] = 'read';
    base.artwork = 'read';
    base.pricebook = 'write';
    base['customer-pi'] = 'read';
    base['pending-po-orders'] = 'write';
    base['po-issue'] = 'write';
    base['stock-report'] = 'read';
    return base;
  }
  if (preset === 'store-dispatch') {
    base.dashboard = 'read';
    base['goods-inventory'] = 'write';
    base['stock-report'] = 'write';
    base['delivery-challan'] = 'write';
    base['delivery-report'] = 'write';
    base['challan-status'] = 'write';
    return base;
  }
  // accounts
  base.dashboard = 'read';
  base.pricebook = 'read';
  base['customer-pi'] = 'read';
  base['delivery-report'] = 'read';
  base['customer-invoices'] = 'write';
  base['supplier-bills'] = 'write';
  base['supplier-payments'] = 'write';
  return base;
}

export function getDefaultPagePermissionsForRole(
  role: ErpRole
): Record<ModuleKey, PageAccessLevel> {
  if (role === 'Super Admin') {
    return buildUniformPermissions('write', true);
  }
  if (role === 'ERP Administrator') {
    return buildUniformPermissions('write', false);
  }
  if (role === 'Management' || role === 'Read-Only Auditor') {
    const p = buildUniformPermissions('read', false);
    p['super-admin'] = 'none';
    p['admin-center'] = 'none';
    p['app-settings'] = 'none';
    return p;
  }
  if (role === 'Sales Executive' || role === 'Commercial Executive') {
    const p = getPresetPermissions('cs-team');
    if (role === 'Commercial Executive') {
      p['customer-invoices'] = 'write';
    }
    return p;
  }
  if (role === 'Product Development' || role === 'TS Executive') {
    const p = buildUniformPermissions('none', false);
    p.dashboard = 'read';
    p['master-data'] = 'write';
    p.artwork = 'write';
    p.pricebook = 'read';
    p['customer-pi'] = 'read';
    p['order-analysis'] = 'read';
    return p;
  }
  if (role === 'Procurement Officer' || role === 'Procurement Manager') {
    return getPresetPermissions('procurement');
  }
  if (
    role === 'Store Officer' ||
    role === 'Store Manager' ||
    role === 'Quality Inspector' ||
    role === 'Logistics Officer' ||
    role === 'Dispatch Officer' ||
    role === 'Security Officer'
  ) {
    return getPresetPermissions('store-dispatch');
  }
  if (role === 'Accounts Executive' || role === 'Finance Manager') {
    return getPresetPermissions('accounts');
  }
  return buildUniformPermissions('read', false);
}

export function resolveUserPagePermissions(user: ErpUser): Record<ModuleKey, PageAccessLevel> {
  const defaults = getDefaultPagePermissionsForRole(user.role);
  const custom = user.pagePermissions || {};
  const resolved: Partial<Record<ModuleKey, PageAccessLevel>> = {};

  for (const key of ALL_CONTROLLABLE_MODULE_KEYS) {
    const val = custom[key];
    if (val === 'none' || val === 'read' || val === 'write') {
      resolved[key] = val;
    } else {
      resolved[key] = defaults[key] ?? 'none';
    }
  }

  // Safeguard: Super Admin always retains access to Super Admin & Admin Center
  if (user.role === 'Super Admin') {
    resolved['super-admin'] = 'write';
    resolved['admin-center'] = 'write';
  }

  return resolved as Record<ModuleKey, PageAccessLevel>;
}

export function getUserPageAccess(user: ErpUser, moduleKey: ModuleKey): PageAccessLevel {
  if (user.status === 'Inactive') return 'none';
  const map = resolveUserPagePermissions(user);
  // Hidden/legacy internal routes map cleanly to their parent module
  if (moduleKey === 'pi-traceability' || moduleKey === 'reports') {
    return map.dashboard !== 'none' ? map.dashboard : 'read';
  }
  if (moduleKey === 'purchase-req' || moduleKey === 'supplier-po') {
    return map['po-issue'] ?? 'none';
  }
  if (moduleKey === 'grn-stock') {
    return map['goods-inventory'] ?? 'none';
  }
  return map[moduleKey] ?? 'none';
}

export function canUserViewPage(user: ErpUser, moduleKey: ModuleKey): boolean {
  return getUserPageAccess(user, moduleKey) !== 'none';
}

export function canUserWritePage(user: ErpUser, moduleKey: ModuleKey): boolean {
  return getUserPageAccess(user, moduleKey) === 'write';
}

export function getFirstAccessibleModule(user: ErpUser): ModuleKey {
  if (canUserViewPage(user, 'dashboard')) return 'dashboard';
  for (const p of ALL_CONTROLLABLE_PAGES) {
    if (canUserViewPage(user, p.key)) return p.key;
  }
  return 'dashboard';
}

export function countUserPageSummary(user: ErpUser): {
  totalPages: number;
  writeCount: number;
  readCount: number;
  blockedCount: number;
} {
  const perms = resolveUserPagePermissions(user);
  let writeCount = 0;
  let readCount = 0;
  let blockedCount = 0;
  for (const p of ALL_CONTROLLABLE_PAGES) {
    const lvl = perms[p.key];
    if (lvl === 'write') writeCount++;
    else if (lvl === 'read') readCount++;
    else blockedCount++;
  }
  return {
    totalPages: ALL_CONTROLLABLE_PAGES.length,
    writeCount,
    readCount,
    blockedCount,
  };
}

// ============================================================================
// CRYPTOGRAPHIC PASSWORD HASHING (PBKDF2-SHA256, 100,000 ITERATIONS, PER-USER SALT)
// ============================================================================

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(password: string): Promise<string> {
  const trimmed = password;
  if (!trimmed || trimmed.length < 4) {
    throw new Error('Password must be at least 4 characters long.');
  }

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const enc = new TextEncoder();

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(trimmed),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return `pbkdf2_sha256$100000$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10000 || !saltHex || !expectedHex) {
    return false;
  }

  try {
    const salt = hexToBytes(saltHex);
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const actualHex = bytesToHex(new Uint8Array(derived));
    return timingSafeEqualHex(actualHex, expectedHex);
  } catch {
    return false;
  }
}

export function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  const randomValues = new Uint32Array(length);
  crypto.getRandomValues(randomValues);

  const chars: string[] = [
    upper[randomValues[0] % upper.length],
    lower[randomValues[1] % lower.length],
    digits[randomValues[2] % digits.length],
    symbols[randomValues[3] % symbols.length],
  ];

  for (let i = 4; i < length; i++) {
    chars.push(all[randomValues[i] % all.length]);
  }

  // Fisher-Yates shuffle using crypto random
  const shuffleVals = new Uint32Array(chars.length);
  crypto.getRandomValues(shuffleVals);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleVals[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too Short' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  colorClass: string;
} {
  if (!password || password.length < 4) {
    return { score: 0, label: 'Too Short', colorClass: 'bg-[#DC2626]' };
  }
  let score = 0;
  if (password.length >= 6) score++;
  if (password.length >= 10) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;

  const clamped = Math.min(4, Math.max(1, score)) as 1 | 2 | 3 | 4;
  if (clamped === 1) return { score: 1, label: 'Weak', colorClass: 'bg-[#EF4444]' };
  if (clamped === 2) return { score: 2, label: 'Fair', colorClass: 'bg-[#F59E0B]' };
  if (clamped === 3) return { score: 3, label: 'Good', colorClass: 'bg-[#2563EB]' };
  return { score: 4, label: 'Strong', colorClass: 'bg-[#059669]' };
}

// ============================================================================
// PERSISTENT USER ACCESS OVERLAY (Works in both Dev Preview & SQL Server Mode)
// ============================================================================

const USER_ACCESS_STORAGE_KEY = 'mainetti_erp_user_access_overlay_v1';

interface UserAccessOverlayData {
  usersById: Record<string, ErpUser>;
  deletedUserIds: string[];
}

function loadOverlay(): UserAccessOverlayData {
  try {
    const raw = localStorage.getItem(USER_ACCESS_STORAGE_KEY);
    if (!raw) return { usersById: {}, deletedUserIds: [] };
    const parsed = JSON.parse(raw) as Partial<UserAccessOverlayData>;
    return {
      usersById: parsed.usersById && typeof parsed.usersById === 'object' ? parsed.usersById : {},
      deletedUserIds: Array.isArray(parsed.deletedUserIds) ? parsed.deletedUserIds : [],
    };
  } catch {
    return { usersById: {}, deletedUserIds: [] };
  }
}

function saveOverlay(data: UserAccessOverlayData): void {
  try {
    localStorage.setItem(USER_ACCESS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues
  }
}

export function persistUserInAccessOverlay(user: ErpUser): void {
  const overlay = loadOverlay();
  overlay.usersById[user.id] = user;
  overlay.deletedUserIds = overlay.deletedUserIds.filter((id) => id !== user.id);
  saveOverlay(overlay);
}

export function removeUserFromAccessOverlay(userId: string): void {
  const overlay = loadOverlay();
  delete overlay.usersById[userId];
  if (!overlay.deletedUserIds.includes(userId)) {
    overlay.deletedUserIds.push(userId);
  }
  saveOverlay(overlay);
}

export function mergeUsersWithAccessOverlay(baseUsers: ErpUser[]): ErpUser[] {
  const overlay = loadOverlay();
  const deletedSet = new Set(overlay.deletedUserIds);
  const result: ErpUser[] = [];
  const seenIds = new Set<string>();

  for (const base of baseUsers) {
    if (deletedSet.has(base.id)) continue;
    const ov = overlay.usersById[base.id];
    const merged: ErpUser = ov
      ? {
          ...base,
          ...ov,
          username: ov.username ?? base.username,
          passwordHash: ov.passwordHash ?? base.passwordHash,
          passwordUpdatedAt: ov.passwordUpdatedAt ?? base.passwordUpdatedAt,
          pagePermissions: ov.pagePermissions ?? base.pagePermissions,
        }
      : base;
    result.push(merged);
    seenIds.add(merged.id);
  }

  for (const [id, ovUser] of Object.entries(overlay.usersById)) {
    if (!seenIds.has(id) && !deletedSet.has(id)) {
      result.push(ovUser);
    }
  }

  return result;
}
