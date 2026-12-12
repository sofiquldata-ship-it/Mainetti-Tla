import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApprovalLimitConfig,
  ArtworkItem,
  AuditLogEntry,
  CustomerInvoice,
  CustomerInvoiceStatus,
  CustomerMaster,
  CustomerPI,
  CustomerReceipt,
  DeliveryChallan,
  ErpApprovalRequest,
  ErpDatabaseState,
  ErpNotification,
  ErpSettings,
  ErpUser,
  GrnRecord,
  GrnVerificationStatus,
  ImportBatchRecord,
  ModuleKey,
  PODStatus,
  PageAccessLevel,
  PermissionAction,
  PriceBookItem,
  ProductOptionMaster,
  PurchaseRequisition,
  QualityInspection,
  RetailerMaster,
  StockLedgerRow,
  StockMovement,
  StockReservation,
  SupplierBill,
  SupplierMaster,
  SupplierPO,
  SupplierPayment,
  VehicleMaster,
  WarehouseMaster,
} from '../types/erp';
import {
  buildErpNotifications,
  buildStockLedger,
  hasRolePermission,
  isCustomerPiApproved,
} from '../utils/calculations';
import {
  DEFAULT_ERP_THEME,
  applyErpThemeToDom,
  loadPersistedErpTheme,
  resolveErpTheme,
  savePersistedErpTheme,
} from '../utils/themeEngine';
import {
  loadPersistedCompanyLogo,
  savePersistedCompanyLogo,
} from '../utils/companyLogo';
import {
  createCustomerInvoiceFromPI,
  generatePurchaseReqsFromPI,
  generateSupplierGroupedPOsFromPI,
  postCustomerReceipt,
  postSupplierPaymentAllocations,
  validateAndPostGRN,
  verifyAndPostPendingGrn,
} from '../services/erpEngine';
import {
  buildMissingArtworksFromPriceBook,
  buildMissingMastersForImport,
} from '../utils/priceBookImport';
import {
  computePiChangeDiff,
  evaluatePiLifecycleLock,
  extractPiApprovalRequests,
} from '../utils/piAuditGuard';
import {
  computePriceBookChangeDiff,
  encodePriceBookAuditDetails,
  extractPriceBookApprovalRequests,
  getLinkedPoIsolationSummary,
  getPendingPriceChangeProposal,
} from '../utils/priceBookAuditGuard';
import {
  PO_CHANGE_CONTROL_MODULE,
  computePoChangeDiff,
  encodePoAuditDetails,
  extractPoApprovalRequests,
  getPendingPoChangeProposal,
  isPoApprovalLocked,
} from '../utils/poChangeGuard';
import {
  computeDeliveryChallanDiff,
  encodeChallanAuditDetails,
  getChallanTotalPacketQty,
} from '../utils/challanAuditGuard';
import {
  ErpChangeSet,
  SqlHealthResponse,
  SqlMutationResult,
  commitErpChangesToSql,
  deleteArtworkFromSql,
  deleteCustomerPIFromSql,
  deleteDeliveryChallanFromSql,
  deleteGrnFromSql,
  deletePriceBookFromSql,
  deletePurchaseReqFromSql,
  deleteRetailerFromSql,
  deleteSupplierBillFromSql,
  deleteSupplierFromSql,
  deleteSupplierPOFromSql,
  deleteVehicleFromSql,
  deleteWarehouseFromSql,
  fetchFullStateFromSql,
  fetchSqlHealth,
  restoreFullBackupToSql,
  saveApprovalLimitToSql,
  saveAuditLogToSql,
  saveCustomerToSql,
  saveQualityInspectionToSql,
  saveSettingsToSql,
  saveStockReservationToSql,
  deleteUserFromSql,
  saveUserToSql,
  saveVehicleToSql,
  saveWarehouseToSql,
} from '../services/sqlApiClient';
import {
  canUserViewPage,
  canUserWritePage,
  getUserPageAccess,
  mergeUsersWithAccessOverlay,
  persistUserInAccessOverlay,
  removeUserFromAccessOverlay,
  verifyPassword,
} from '../utils/userAccessControl';

export type DbConnectionStatus = 'connecting' | 'connected' | 'error' | 'preview-sandbox';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface ErpContextValue {
  state: ErpDatabaseState;
  dbStatus: DbConnectionStatus;
  dbError: string | null;
  sqlHealth: SqlHealthResponse | null;
  isSaving: boolean;
  stockLedger: StockLedgerRow[];
  notifications: ErpNotification[];
  approvalRequests: ErpApprovalRequest[];
  currentUser: ErpUser;
  isAuthenticated: boolean;
  isAdminOpenMode: boolean;
  can: (action: PermissionAction) => boolean;
  getPageAccess: (moduleKey: ModuleKey) => PageAccessLevel;
  canViewPage: (moduleKey: ModuleKey) => boolean;
  canWritePage: (moduleKey: ModuleKey) => boolean;
  setActiveModuleForPermissions: (moduleKey: ModuleKey) => void;
  lastSavedAt: string;
  toasts: ToastMessage[];
  notify: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  logAudit: (module: string, action: string, documentRef: string, details: string) => void;

  // Master Data
  upsertCustomerMaster: (c: CustomerMaster) => void;
  deleteCustomerMaster: (id: string) => void;
  upsertRetailerMaster: (r: RetailerMaster) => void;
  deleteRetailerMaster: (id: string) => void;
  upsertSupplierMaster: (s: SupplierMaster) => void;
  deleteSupplierMaster: (id: string) => void;
  upsertWarehouse: (w: WarehouseMaster) => void;
  deleteWarehouse: (id: string) => void;
  upsertProductOption: (opt: ProductOptionMaster) => void;
  deleteProductOption: (id: string) => void;

  // Artwork & Price Book
  upsertArtwork: (item: ArtworkItem) => void;
  deleteArtwork: (id: string) => void;
  importArtworks: (items: ArtworkItem[]) => void;
  upsertPriceBook: (
    item: PriceBookItem
  ) => { ok: boolean; error?: string; requiresApproval?: boolean };
  requestPriceBookChange: (params: {
    pbId: string;
    proposedItem: PriceBookItem;
    reason: string;
    targetPoNumber?: string;
  }) => { ok: boolean; error?: string };
  approvePriceBookChange: (pbId: string, remarks?: string) => { ok: boolean; error?: string };
  rejectPriceBookChange: (pbId: string, remarks: string) => { ok: boolean; error?: string };
  deletePriceBook: (id: string) => void;
  importPriceBook: (items: PriceBookItem[]) => void;
  importPriceBookBatch: (params: {
    items: PriceBookItem[];
    mode: 'skip' | 'update';
    sourceLabel: string;
    errorCount?: number;
  }) => {
    inserted: number;
    updated: number;
    skipped: number;
    pendingApproval: number;
    createdMastersCount: number;
  };

  // Sales & PI
  upsertCustomerPI: (
    pi: CustomerPI,
    auditOverride?: { action?: string; details?: string }
  ) => { ok: boolean; error?: string };
  approvePiRevision: (piId: string, remarks?: string) => { ok: boolean; error?: string };
  rejectPiRevision: (piId: string, remarks: string) => { ok: boolean; error?: string };
  deleteCustomerPI: (id: string) => { ok: boolean; error?: string };

  // Procurement & Specific PO Change Control
  upsertPurchaseRequisition: (pr: PurchaseRequisition) => void;
  deletePurchaseRequisition: (id: string) => void;
  upsertSupplierPO: (po: SupplierPO) => { ok: boolean; error?: string; requiresApproval?: boolean };
  requestPoChange: (params: {
    poId: string;
    proposedPo: SupplierPO;
    reason: string;
  }) => { ok: boolean; error?: string };
  approvePoChange: (poId: string, remarks?: string) => { ok: boolean; error?: string };
  rejectPoChange: (poId: string, remarks: string) => { ok: boolean; error?: string };
  deleteSupplierPO: (id: string) => void;
  autoGeneratePurchaseReqsForPI: (piId: string) => { ok: boolean; error?: string; createdCount: number };
  autoGenerateProcurementFromPI: (
    piId: string,
    options?: { expectedDeliveryDate?: string; checkStockNetting?: boolean }
  ) => { ok: boolean; error?: string; createdPOs?: SupplierPO[]; createdPRs?: PurchaseRequisition[] };

  // Store & Inventory
  addGrnRecord: (grn: GrnRecord) => void;
  postGrnValidated: (params: {
    poId: string;
    supplierChallanNo: string;
    receiveDate: string;
    warehouseName: string;
    remarks: string;
    lineInputs: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }>;
    verificationStatus?: GrnVerificationStatus;
    allowOverReceipt?: boolean;
  }) => { ok: boolean; error?: string; data?: GrnRecord };
  verifyPostGrn: (grnId: string) => { ok: boolean; error?: string };
  deleteGrnRecord: (id: string) => void;
  upsertQualityInspection: (qi: QualityInspection) => void;
  addStockMovement: (mv: StockMovement) => void;
  upsertStockReservation: (res: StockReservation) => void;

  // Finance & AP
  upsertSupplierBill: (bill: SupplierBill) => void;
  deleteSupplierBill: (id: string) => void;
  addSupplierPayment: (payment: SupplierPayment) => void;
  postSupplierPaymentMulti: (params: {
    supplierName: string;
    paymentDate: string;
    paymentMethod: SupplierPayment['paymentMethod'];
    transactionRef: string;
    remarks: string;
    allocations: Array<{ billId: string; amountBdt: number }>;
    advanceAmountBdt?: number;
  }) => { ok: boolean; error?: string; data?: SupplierPayment };
  reverseSupplierPayment: (paymentId: string) => void;

  // Delivery & Fleet
  addDeliveryChallan: (challan: DeliveryChallan) => void;
  updateDeliveryChallan: (challan: DeliveryChallan, note?: string) => void;
  finalizeDeliveryChallan: (
    challanId: string,
    params: {
      linePacketQtys: Record<string, number>;
      cartonCount?: number;
      deliveryDate?: string;
      vehicleNo?: string;
      driverName?: string;
      driverPhone?: string;
      remarks?: string;
    }
  ) => { ok: boolean; error?: string; data?: DeliveryChallan };
  logChallanPrint: (challan: DeliveryChallan, copyType: 'Draft' | 'Final') => void;
  updateDeliveryPod: (
    challanId: string,
    patch: { podStatus: PODStatus; podDate?: string; podReceivedBy?: string; podRemarks?: string }
  ) => void;
  updateDeliveryPodsBatch: (
    updates: Array<{
      challanId: string;
      patch: { podStatus: PODStatus; podDate?: string; podReceivedBy?: string; podRemarks?: string };
    }>,
    auditSummary?: string
  ) => void;
  recordDeliveryReturn: (
    challanId: string,
    lineReturns: Record<string, number>,
    remarks: string
  ) => void;
  deleteDeliveryChallan: (id: string) => void;
  upsertVehicle: (v: VehicleMaster) => void;
  deleteVehicle: (id: string) => void;

  // Commercial AR (Customer Invoices & Collections)
  createCustomerInvoice: (params: {
    piId: string;
    challanId?: string;
    invoiceDate: string;
    dueDate: string;
    vatTaxPct?: number;
    lineQtys: Record<string, number>;
    remarks?: string;
  }) => { ok: boolean; error?: string; data?: CustomerInvoice };
  updateCustomerInvoiceStatus: (id: string, status: CustomerInvoiceStatus) => void;
  postCustomerReceiptAction: (params: {
    customerName: string;
    receiptDate: string;
    paymentMethod: CustomerReceipt['paymentMethod'];
    bankReference: string;
    receivedAmountUsd: number;
    allocations: Array<{ invoiceId: string; amountUsd: number }>;
    remarks?: string;
  }) => { ok: boolean; error?: string; data?: CustomerReceipt };
  reverseCustomerReceipt: (receiptId: string) => void;

  // RBAC, Users, Approvals & Imports
  setActiveUser: (userId: string) => void;
  authenticateAndSwitchUser: (
    identifier: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; user?: ErpUser }>;
  logout: () => void;
  enterOpenAdminSession: () => void;
  upsertUser: (u: ErpUser) => void;
  deleteUser: (userId: string) => { ok: boolean; error?: string };
  upsertApprovalLimit: (lim: ApprovalLimitConfig) => void;
  recordImportBatch: (batch: ImportBatchRecord) => void;

  // Settings, Backup & SQL Server Express Controls
  updateSettings: (settings: ErpSettings) => void;
  addCustomer: (customer: CustomerMaster) => void;
  restoreFullBackup: (payload: ErpDatabaseState) => Promise<{ ok: boolean; error?: string }>;
  resetWorkspaceForNewCompany: (options: {
    keepMasters: boolean;
    keepPriceBook: boolean;
    nextSettings?: ErpSettings;
  }) => Promise<{ ok: boolean; error?: string }>;
  reloadFromSqlServer: () => Promise<{ ok: boolean; error?: string }>;
  retrySqlConnection: () => Promise<boolean>;
  enterDevPreviewSandbox: () => Promise<void>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

function createEmptyErpState(): ErpDatabaseState {
  return {
    artworks: [],
    priceBook: [],
    productOptions: [],
    retailerMasters: [],
    supplierMasters: [],
    warehouses: [],
    customerPIs: [],
    purchaseRequisitions: [],
    supplierPOs: [],
    grnStock: [],
    qualityInspections: [],
    stockMovements: [],
    stockReservations: [],
    supplierBills: [],
    supplierPayments: [],
    deliveryChallans: [],
    customerInvoices: [],
    customerReceipts: [],
    vehicles: [],
    users: [],
    activeUserId: 'usr-1',
    approvalLimits: [],
    auditLogs: [],
    importBatches: [],
    settings: {
      companyName: 'MAINETTI TLA SOLUTIONS BANGLADESH PVT. LTD.',
      companyAddress: 'MOMIN NAGAR, GORAI, MIRZAPUR, TANGAIL, BANGLADESH',
      dhamraiStoreAddress: 'VATARKHOLA, NAOGAON BAZAR-1800 DHAMRAI, DHAKA-1350',
      binNo: '004781902-0406',
      tinNo: '565566959909',
      defaultUsdToBdtRate: 120,
      defaultVatRatePct: 15,
      defaultTdsRatePct: 5,
      defaultVdsRatePct: 10,
      costingMethod: 'Weighted Average Cost',
      bankName: '',
      bankBranch: '',
      bankAccountNo: '',
      bankSwift: '',
      documentNumbers: {
        piPrefix: 'MTLA',
        poPrefix: 'PO',
        grnPrefix: 'GRN',
        challanPrefix: 'CH',
        gatePassPrefix: 'GP',
        billPrefix: 'BILL',
        paymentPrefix: 'PV',
        invoicePrefix: 'INV',
        receiptPrefix: 'RCP',
        financialYear: String(new Date().getFullYear()),
      },
      retailers: [],
      customers: [],
      theme: loadPersistedErpTheme() || { ...DEFAULT_ERP_THEME },
    },
  };
}

function normalizeSqlDatabaseState(parsed: Partial<ErpDatabaseState>): ErpDatabaseState {
  const base = createEmptyErpState();
  const rawSettings = (parsed.settings || {}) as Partial<ErpSettings>;
  const rawCustomers = Array.isArray(rawSettings.customers) ? rawSettings.customers : [];

  const normalizedCustomers: CustomerMaster[] = rawCustomers.map((c, idx) => ({
    id: c.id || `cust-${idx + 1}`,
    customerCode: c.customerCode || `CUS-${String(idx + 1).padStart(4, '0')}`,
    name: c.name || `Customer ${idx + 1}`,
    billingAddress: c.billingAddress || '',
    deliveryAddress: c.deliveryAddress || c.billingAddress || '',
    city: c.city || 'Dhaka',
    contactPerson: c.contactPerson ?? '',
    phone: c.phone ?? '',
    email: c.email ?? '',
    tinNo: c.tinNo ?? '',
    binNo: c.binNo ?? 'N/A',
    paymentTerms: c.paymentTerms || 'LC at 30 Days Sight from Delivery Date',
    creditLimitUsd:
      typeof c.creditLimitUsd === 'number' && Number.isFinite(c.creditLimitUsd)
        ? c.creditLimitUsd
        : 0,
    currency: c.currency || 'USD',
    status: c.status || 'Active',
    remarks: c.remarks,
    isDemo: c.isDemo,
  }));

  const persistedTheme = loadPersistedErpTheme();
  const resolvedTheme = rawSettings.theme
    ? resolveErpTheme(rawSettings.theme)
    : persistedTheme || DEFAULT_ERP_THEME;

  const normalizedSettings: ErpSettings = {
    ...base.settings,
    ...rawSettings,
    theme: resolvedTheme,
    documentNumbers: {
      ...base.settings.documentNumbers,
      ...(rawSettings.documentNumbers || {}),
    },
    customers: normalizedCustomers,
  };

  const normalizedArtworks: ArtworkItem[] = (Array.isArray(parsed.artworks) ? parsed.artworks : []).map(
    (a) => ({
      ...a,
      revision: a.revision || 'Rev 1.0',
      workflowStatus: a.workflowStatus || 'Approved',
      effectiveDate: a.effectiveDate || (a.updatedAt ? a.updatedAt.slice(0, 10) : ''),
    })
  );

  const normalizedPriceBook: PriceBookItem[] = (
    Array.isArray(parsed.priceBook) ? parsed.priceBook : []
  ).map((p) => ({
    ...p,
    taxMode: p.taxMode || 'Inclusive',
    tdsRatePct:
      typeof p.tdsRatePct === 'number' && Number.isFinite(p.tdsRatePct)
        ? p.tdsRatePct
        : normalizedSettings.defaultTdsRatePct,
    vdsRatePct:
      typeof p.vdsRatePct === 'number' && Number.isFinite(p.vdsRatePct)
        ? p.vdsRatePct
        : normalizedSettings.defaultVdsRatePct,
    effectiveFrom: p.effectiveFrom || '',
    effectiveTo: p.effectiveTo || '',
  }));

  const normalizedBills: SupplierBill[] = (
    Array.isArray(parsed.supplierBills) ? parsed.supplierBills : []
  ).map((b) => ({
    ...b,
    amountPaidBdt:
      typeof b.amountPaidBdt === 'number' && Number.isFinite(b.amountPaidBdt)
        ? b.amountPaidBdt
        : b.stage === 'Paid'
        ? b.netPayableBdt
        : 0,
  }));

  const retailerMasters = Array.isArray(parsed.retailerMasters) ? parsed.retailerMasters : [];
  const activeRetailerNames = Array.from(
    new Set([
      ...(normalizedSettings.retailers || []),
      ...retailerMasters.filter((m) => m.status === 'Active').map((m) => m.name),
    ])
  );

  const users = mergeUsersWithAccessOverlay(Array.isArray(parsed.users) ? parsed.users : []);

  return {
    artworks: normalizedArtworks,
    priceBook: normalizedPriceBook,
    productOptions: Array.isArray(parsed.productOptions) ? parsed.productOptions : [],
    retailerMasters,
    supplierMasters: Array.isArray(parsed.supplierMasters) ? parsed.supplierMasters : [],
    warehouses: Array.isArray(parsed.warehouses) ? parsed.warehouses : [],
    customerPIs: Array.isArray(parsed.customerPIs) ? parsed.customerPIs : [],
    purchaseRequisitions: Array.isArray(parsed.purchaseRequisitions)
      ? parsed.purchaseRequisitions
      : [],
    supplierPOs: Array.isArray(parsed.supplierPOs) ? parsed.supplierPOs : [],
    grnStock: Array.isArray(parsed.grnStock) ? parsed.grnStock : [],
    qualityInspections: Array.isArray(parsed.qualityInspections) ? parsed.qualityInspections : [],
    stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
    stockReservations: Array.isArray(parsed.stockReservations) ? parsed.stockReservations : [],
    supplierBills: normalizedBills,
    supplierPayments: Array.isArray(parsed.supplierPayments) ? parsed.supplierPayments : [],
    deliveryChallans: Array.isArray(parsed.deliveryChallans) ? parsed.deliveryChallans : [],
    customerInvoices: Array.isArray(parsed.customerInvoices) ? parsed.customerInvoices : [],
    customerReceipts: Array.isArray(parsed.customerReceipts) ? parsed.customerReceipts : [],
    vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
    users,
    activeUserId:
      users.some((u) => u.id === parsed.activeUserId)
        ? (parsed.activeUserId as string)
        : users[0]?.id || 'usr-1',
    approvalLimits: Array.isArray(parsed.approvalLimits) ? parsed.approvalLimits : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    importBatches: Array.isArray(parsed.importBatches) ? parsed.importBatches : [],
    settings: {
      ...normalizedSettings,
      retailers: activeRetailerNames,
    },
  };
}

function nowTimeString(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function diffAddedOrUpdatedById<T extends { id: string }>(prev: T[], next: T[]): T[] {
  const prevById = new Map<string, T>();
  for (const item of prev) prevById.set(item.id, item);
  return next.filter((item) => {
    const old = prevById.get(item.id);
    return !old || old !== item;
  });
}

export const ErpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setRawState] = useState<ErpDatabaseState>(createEmptyErpState);
  const stateRef = useRef<ErpDatabaseState>(state);

  const [dbStatus, setDbStatus] = useState<DbConnectionStatus>('connecting');
  const dbStatusRef = useRef<DbConnectionStatus>('connecting');
  const [dbError, setDbError] = useState<string | null>(null);
  const [sqlHealth, setSqlHealth] = useState<SqlHealthResponse | null>(null);
  const [pendingWrites, setPendingWrites] = useState<number>(0);
  const [lastSavedAt, setLastSavedAt] = useState<string>('--:--:--');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    applyErpThemeToDom(state.settings);
  }, [state.settings]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (!target) return;

      if (target.tagName === 'TEXTAREA') return;
      if (
        target.tagName === 'BUTTON' ||
        target.getAttribute('type') === 'submit' ||
        target.getAttribute('type') === 'button' ||
        target.getAttribute('type') === 'checkbox' ||
        target.getAttribute('type') === 'radio'
      ) {
        return;
      }

      const isEnter = e.key === 'Enter';
      const isArrowDown = e.key === 'ArrowDown';
      const isArrowUp = e.key === 'ArrowUp';

      if (!isEnter && !isArrowDown && !isArrowUp) return;

      if ((isArrowDown || isArrowUp) && target instanceof HTMLInputElement && target.type === 'number') {
        return;
      }

      const form =
        target.closest('form') ||
        target.closest('[role="dialog"]') ||
        target.closest('.mint-section');
      if (!form) return;

      e.preventDefault();
      const focusableQuery =
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';
      const focusableElements = Array.from(
        form.querySelectorAll<HTMLElement>(focusableQuery)
      ).filter((el) => el.offsetParent !== null && !el.hasAttribute('disabled'));

      const currentIndex = focusableElements.indexOf(target);
      if (currentIndex !== -1) {
        let nextIndex = currentIndex;
        if (isEnter) {
          nextIndex = e.shiftKey ? currentIndex - 1 : currentIndex + 1;
        } else if (isArrowDown) {
          nextIndex = currentIndex + 1;
        } else if (isArrowUp) {
          nextIndex = currentIndex - 1;
        }

        if (nextIndex >= 0 && nextIndex < focusableElements.length) {
          const nextEl = focusableElements[nextIndex];
          nextEl.focus();
          if (
            nextEl instanceof HTMLInputElement &&
            nextEl.type !== 'date' &&
            nextEl.type !== 'checkbox' &&
            nextEl.type !== 'number'
          ) {
            try {
              nextEl.select();
            } catch {}
          }
        }
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  useEffect(() => {
    dbStatusRef.current = dbStatus;
  }, [dbStatus]);

  const setState = useCallback(
    (updater: ErpDatabaseState | ((prev: ErpDatabaseState) => ErpDatabaseState)) => {
      if (typeof updater === 'function') {
        const next = updater(stateRef.current);
        stateRef.current = next;
        setRawState(next);
      } else {
        stateRef.current = updater;
        setRawState(updater);
      }
    },
    []
  );

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const connectAndLoadFromSql = useCallback(async (): Promise<boolean> => {
    setDbStatus('connecting');
    setDbError(null);

    const health = await fetchSqlHealth();
    setSqlHealth(health);

    if (!health.connected) {
      setDbStatus('error');
      setDbError(health.message || 'Unable to connect to Microsoft SQL Server Express.');
      return false;
    }

    const remote = await fetchFullStateFromSql();
    if (!remote.ok || !remote.state) {
      setDbStatus('error');
      setDbError(remote.error || 'Failed to load ERP data from Microsoft SQL Server Express.');
      return false;
    }

    const normalized = normalizeSqlDatabaseState(remote.state);
    savePersistedCompanyLogo(normalized.settings.companyLogoDataUri);
    setState(normalized);
    const loadedUser =
      normalized.users.find((u) => u.id === normalized.activeUserId) || normalized.users[0];
    setIsAuthenticated(Boolean(loadedUser && loadedUser.role === 'Super Admin' && !loadedUser.passwordHash));
    setDbStatus('connected');
    setDbError(null);
    setLastSavedAt(nowTimeString());
    return true;
  }, [setState]);

  useEffect(() => {
    void connectAndLoadFromSql();
  }, [connectAndLoadFromSql]);

  // Serialized REST API persistence helper — ensures strict ordering and rolls back on SQL failure.
  const enqueueSqlPersist = useCallback(
    (
      actionLabel: string,
      persistFn: () => Promise<SqlMutationResult>,
      previousSnapshot: ErpDatabaseState
    ) => {
      if (import.meta.env.DEV && dbStatusRef.current === 'preview-sandbox') {
        setLastSavedAt(nowTimeString());
        return;
      }

      setPendingWrites((c) => c + 1);
      persistQueueRef.current = persistQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          const res = await persistFn();
          if (res.ok) {
            setLastSavedAt(nowTimeString());
            return;
          }

          if (!res.connected) {
            setDbStatus('error');
            setDbError(
              res.error || 'Lost connection to Microsoft SQL Server Express while saving data.'
            );
            notify(
              `${actionLabel} could not be saved: SQL Server Express is unavailable.`,
              'error'
            );
            return;
          }

          // SQL Server rejected the write (e.g., validation/duplicate key) — restore authoritative SQL state
          notify(`${actionLabel} failed on SQL Server: ${res.error || 'Write rejected.'}`, 'error');
          const refreshed = await fetchFullStateFromSql();
          if (refreshed.ok && refreshed.state) {
            setState(normalizeSqlDatabaseState(refreshed.state));
          } else {
            setState(previousSnapshot);
          }
        })
        .finally(() => {
          setPendingWrites((c) => Math.max(0, c - 1));
        });
    },
    [notify, setState]
  );

  const currentUser = useMemo<ErpUser>(() => {
    return (
      state.users.find((u) => u.id === state.activeUserId) ||
      state.users[0] || {
        id: 'usr-1',
        fullName: 'System Administrator',
        email: 'admin@mainetti.local',
        department: 'Administration',
        role: 'Super Admin',
        status: 'Active',
      }
    );
  }, [state.users, state.activeUserId]);

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);

  const openAdminUser = useMemo<ErpUser | null>(() => {
    return (
      state.users.find(
        (u) => u.role === 'Super Admin' && u.status === 'Active' && !u.passwordHash
      ) || null
    );
  }, [state.users]);

  const isAdminOpenMode = Boolean(openAdminUser);

  const [activeModuleForPermissions, setActiveModuleForPermissions] =
    useState<ModuleKey>('dashboard');

  const getPageAccess = useCallback(
    (moduleKey: ModuleKey): PageAccessLevel => getUserPageAccess(currentUser, moduleKey),
    [currentUser]
  );

  const canViewPage = useCallback(
    (moduleKey: ModuleKey): boolean => canUserViewPage(currentUser, moduleKey),
    [currentUser]
  );

  const canWritePage = useCallback(
    (moduleKey: ModuleKey): boolean => canUserWritePage(currentUser, moduleKey),
    [currentUser]
  );

  const can = useCallback(
    (action: PermissionAction) => {
      if (currentUser.status === 'Inactive') return false;
      const pageAccess = getUserPageAccess(currentUser, activeModuleForPermissions);
      if (pageAccess === 'none') return false;

      if (action === 'View' || action === 'Export' || action === 'Print') {
        return true;
      }

      // Read-only page strictly blocks all write/mutation actions
      if (pageAccess === 'read') {
        return false;
      }

      // Page has 'write' access
      if (action === 'Manage Settings') {
        return (
          activeModuleForPermissions === 'admin-center' ||
          activeModuleForPermissions === 'app-settings' ||
          hasRolePermission(currentUser.role, action)
        );
      }

      if (action === 'Approve' || action === 'Reject' || action === 'Cancel') {
        return (
          currentUser.role === 'Super Admin' ||
          currentUser.role === 'ERP Administrator' ||
          hasRolePermission(currentUser.role, action)
        );
      }

      return true;
    },
    [currentUser, activeModuleForPermissions]
  );

  const makeAuditEntry = (
    prev: ErpDatabaseState,
    module: string,
    action: string,
    documentRef: string,
    details: string
  ): AuditLogEntry => {
    const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
    return {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      userName: user?.fullName || 'System User',
      userRole: user?.role || 'Super Admin',
      module,
      action,
      documentRef,
      details,
    };
  };

  const prependAudits = (
    prev: ErpDatabaseState,
    entries: AuditLogEntry[]
  ): AuditLogEntry[] => {
    const merged = [...entries, ...(prev.auditLogs || [])];
    const preservedModules = new Set([
      'Supplier Price Book',
      'Price Book',
      'Price Book Shortcut Import',
      'Customer PI',
      'Supplier PO',
      'PO Change Control',
      'Super Admin',
    ]);
    const result: AuditLogEntry[] = [];
    let otherCount = 0;
    for (const log of merged) {
      if (preservedModules.has(log.module)) {
        result.push(log);
      } else if (otherCount < 500) {
        result.push(log);
        otherCount++;
      }
      if (result.length >= 3000) break;
    }
    return result;
  };

  const prependAudit = (prev: ErpDatabaseState, entry: AuditLogEntry): AuditLogEntry[] =>
    prependAudits(prev, [entry]);

  const logAudit = useCallback(
    (module: string, action: string, documentRef: string, details: string) => {
      const prev = stateRef.current;
      const entry = makeAuditEntry(prev, module, action, documentRef, details);
      setState({
        ...prev,
        auditLogs: prependAudit(prev, entry),
      });
      enqueueSqlPersist('Audit Log', () => saveAuditLogToSql(entry), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const stockLedger = useMemo(
    () =>
      buildStockLedger({
        customerPIs: state.customerPIs,
        supplierPOs: state.supplierPOs,
        grnStock: state.grnStock,
        deliveryChallans: state.deliveryChallans,
        stockMovements: state.stockMovements,
        stockReservations: state.stockReservations,
        usdToBdtRate: state.settings.defaultUsdToBdtRate,
      }),
    [
      state.customerPIs,
      state.supplierPOs,
      state.grnStock,
      state.deliveryChallans,
      state.stockMovements,
      state.stockReservations,
      state.settings.defaultUsdToBdtRate,
    ]
  );

  const approvalRequests = useMemo<ErpApprovalRequest[]>(() => {
    const pbReqs = extractPriceBookApprovalRequests(state.priceBook, state.auditLogs);
    const piReqs = extractPiApprovalRequests(state.customerPIs, state.supplierPOs);
    const poReqs = extractPoApprovalRequests(state.supplierPOs, state.auditLogs);
    return [...poReqs, ...pbReqs, ...piReqs].sort((a, b) => {
      const diff = Date.parse(b.requestedAt || '') - Date.parse(a.requestedAt || '');
      if (!Number.isNaN(diff) && diff !== 0) return diff;
      return b.id.localeCompare(a.id);
    });
  }, [state.priceBook, state.customerPIs, state.supplierPOs, state.auditLogs]);

  const notifications = useMemo(
    () =>
      buildErpNotifications(
        state,
        stockLedger,
        '2026-11-14',
        approvalRequests,
        currentUser.role === 'Super Admin'
      ),
    [state, stockLedger, approvalRequests, currentUser.role]
  );

  // ==========================================================================
  // MASTER DATA CRUD (PERSISTED TO SQL SERVER VIA REST API)
  // ==========================================================================
  const upsertCustomerMaster = useCallback(
    (c: CustomerMaster) => {
      const prev = stateRef.current;
      const exists = prev.settings.customers.some((x) => x.id === c.id);
      const customers = exists
        ? prev.settings.customers.map((x) => (x.id === c.id ? c : x))
        : [c, ...prev.settings.customers];
      const audit = makeAuditEntry(
        prev,
        'Customer Master',
        exists ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER',
        c.customerCode,
        `${c.name} (${c.city})`
      );
      setState({
        ...prev,
        settings: { ...prev.settings, customers },
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Customer',
        () => commitErpChangesToSql({ upsertCustomers: [c], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteCustomerMaster = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const target = prev.settings.customers.find((c) => c.id === id);
      const audit = makeAuditEntry(
        prev,
        'Customer Master',
        'DELETE_CUSTOMER',
        target?.customerCode || id,
        `Removed ${target?.name || id}`
      );
      setState({
        ...prev,
        settings: {
          ...prev.settings,
          customers: prev.settings.customers.filter((c) => c.id !== id),
        },
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Delete Customer',
        () => commitErpChangesToSql({ deleteCustomerIds: [id], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const upsertRetailerMaster = useCallback(
    (r: RetailerMaster) => {
      const prev = stateRef.current;
      const exists = prev.retailerMasters.some((x) => x.id === r.id);
      const retailerMasters = exists
        ? prev.retailerMasters.map((x) => (x.id === r.id ? r : x))
        : [r, ...prev.retailerMasters];
      const retailers = Array.from(
        new Set([...retailerMasters.filter((m) => m.status === 'Active').map((m) => m.name)])
      );
      const audit = makeAuditEntry(
        prev,
        'Retailer Master',
        exists ? 'UPDATE_RETAILER' : 'CREATE_RETAILER',
        r.retailerCode,
        `${r.name} (${r.country})`
      );
      setState({
        ...prev,
        retailerMasters,
        settings: { ...prev.settings, retailers },
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Retailer',
        () => commitErpChangesToSql({ upsertRetailers: [r], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteRetailerMaster = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const retailerMasters = prev.retailerMasters.filter((r) => r.id !== id);
      const retailers = retailerMasters.filter((m) => m.status === 'Active').map((m) => m.name);
      setState({
        ...prev,
        retailerMasters,
        settings: { ...prev.settings, retailers },
      });
      enqueueSqlPersist('Delete Retailer', () => deleteRetailerFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const upsertSupplierMaster = useCallback(
    (s: SupplierMaster) => {
      const prev = stateRef.current;
      const prevSup = prev.supplierMasters.find((x) => x.id === s.id);
      const exists = Boolean(prevSup);
      const supplierMasters = exists
        ? prev.supplierMasters.map((x) => (x.id === s.id ? s : x))
        : [s, ...prev.supplierMasters];
      const normName = s.name.trim().toUpperCase();
      const prevContact = prevSup?.contactPerson?.trim() || '';
      const nextContact = s.contactPerson?.trim() || '';
      const contactChanged = Boolean(nextContact && nextContact !== prevContact);

      const touchedPOs: SupplierPO[] = [];
      const supplierPOs = contactChanged
        ? prev.supplierPOs.map((po) => {
            if (
              po.supplierName.trim().toUpperCase() === normName &&
              (po.supplierContact || '').trim() !== nextContact
            ) {
              const updated = { ...po, supplierContact: nextContact };
              touchedPOs.push(updated);
              return updated;
            }
            return po;
          })
        : prev.supplierPOs;

      const touchedPriceBooks: PriceBookItem[] = [];
      const priceBook = contactChanged
        ? prev.priceBook.map((pb) => {
            if (
              pb.supplierName.trim().toUpperCase() === normName &&
              (pb.contactPerson || '').trim() !== nextContact
            ) {
              const updated = { ...pb, contactPerson: nextContact };
              touchedPriceBooks.push(updated);
              return updated;
            }
            return pb;
          })
        : prev.priceBook;

      const audit = makeAuditEntry(
        prev,
        'Supplier Master',
        exists ? 'UPDATE_SUPPLIER' : 'CREATE_SUPPLIER',
        s.supplierCode,
        `${s.name} · Email: ${s.email || '—'}${s.ccEmails ? ` · CC: ${s.ccEmails}` : ''}`
      );
      setState({
        ...prev,
        supplierMasters,
        supplierPOs,
        priceBook,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Supplier',
        () =>
          commitErpChangesToSql({
            upsertSuppliers: [s],
            upsertSupplierPOs: touchedPOs.length > 0 ? touchedPOs : undefined,
            upsertPriceBooks: touchedPriceBooks.length > 0 ? touchedPriceBooks : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteSupplierMaster = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({
        ...prev,
        supplierMasters: prev.supplierMasters.filter((s) => s.id !== id),
      });
      enqueueSqlPersist('Delete Supplier', () => deleteSupplierFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const upsertWarehouse = useCallback(
    (w: WarehouseMaster) => {
      const prev = stateRef.current;
      const exists = prev.warehouses.some((x) => x.id === w.id);
      const warehouses = exists
        ? prev.warehouses.map((x) => (x.id === w.id ? w : x))
        : [w, ...prev.warehouses];
      setState({ ...prev, warehouses });
      enqueueSqlPersist('Save Warehouse', () => saveWarehouseToSql(w), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const deleteWarehouse = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({
        ...prev,
        warehouses: prev.warehouses.filter((w) => w.id !== id),
      });
      enqueueSqlPersist('Delete Warehouse', () => deleteWarehouseFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const upsertProductOption = useCallback(
    (opt: ProductOptionMaster) => {
      const prev = stateRef.current;
      const exists = prev.productOptions.some((x) => x.id === opt.id);
      const productOptions = exists
        ? prev.productOptions.map((x) => (x.id === opt.id ? opt : x))
        : [opt, ...prev.productOptions];
      const audit = makeAuditEntry(
        prev,
        'Product Options Master',
        exists ? 'UPDATE_OPTION' : 'CREATE_OPTION',
        opt.code,
        `${opt.category}: ${opt.name} (${opt.status})`
      );
      setState({
        ...prev,
        productOptions,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Product Option',
        () => commitErpChangesToSql({ upsertProductOptions: [opt], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteProductOption = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const target = prev.productOptions.find((x) => x.id === id);
      const audit = makeAuditEntry(
        prev,
        'Product Options Master',
        'DELETE_OPTION',
        target?.code || id,
        `Removed ${target?.category || 'Option'}: ${target?.name || id}`
      );
      setState({
        ...prev,
        productOptions: prev.productOptions.filter((x) => x.id !== id),
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Delete Product Option',
        () => commitErpChangesToSql({ deleteProductOptionIds: [id], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  // ==========================================================================
  // ARTWORK & PRICE BOOK CRUD
  // ==========================================================================
  const upsertArtwork = useCallback(
    (item: ArtworkItem) => {
      const prev = stateRef.current;
      const exists = prev.artworks.some((a) => a.id === item.id);
      const audit = makeAuditEntry(
        prev,
        'Artwork Master',
        exists ? 'UPDATE_ARTWORK' : 'CREATE_ARTWORK',
        item.artworkCode,
        `${item.productCodeErp} (${item.workflowStatus})`
      );
      setState({
        ...prev,
        artworks: exists
          ? prev.artworks.map((a) => (a.id === item.id ? item : a))
          : [item, ...prev.artworks],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Artwork',
        () => commitErpChangesToSql({ upsertArtworks: [item], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteArtwork = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({ ...prev, artworks: prev.artworks.filter((a) => a.id !== id) });
      enqueueSqlPersist('Delete Artwork', () => deleteArtworkFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const importArtworks = useCallback(
    (items: ArtworkItem[]) => {
      const prev = stateRef.current;
      const audit = makeAuditEntry(
        prev,
        'Excel Import',
        'IMPORT_ARTWORKS',
        `BATCH-${items.length}`,
        `Imported ${items.length} artwork records`
      );
      setState({
        ...prev,
        artworks: [...items, ...prev.artworks],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Import Artworks',
        () => commitErpChangesToSql({ upsertArtworks: items, insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const upsertPriceBook = useCallback(
    (item: PriceBookItem): { ok: boolean; error?: string; requiresApproval?: boolean } => {
      const prev = stateRef.current;
      const existing = prev.priceBook.find((p) => p.id === item.id);

      if (existing) {
        const diff = computePriceBookChangeDiff(existing, item);
        if (diff.hasPriceChanges) {
          return {
            ok: false,
            requiresApproval: true,
            error:
              'Price changes in Supplier Price Book require Approver approval before taking effect. Submit a Price Change Request for approval.',
          };
        }

        const newArtworks = buildMissingArtworksFromPriceBook({
          items: [item],
          existingArtworks: prev.artworks,
          existingRetailers: prev.retailerMasters,
          existingOptions: prev.productOptions,
          defaultCustomer: prev.settings.customers[0]?.name || '',
        });

        const humanSummary = `${item.supplierName} (${item.retailer}) · ${
          diff.hasChanges ? diff.compactSummary : 'Saved without field changes'
        }${
          newArtworks.length > 0 ? ` · Synced ${newArtworks[0].artworkCode} to Product Master` : ''
        }`;

        const audit = makeAuditEntry(
          prev,
          'Supplier Price Book',
          'UPDATE_PRICEBOOK',
          item.productCode,
          encodePriceBookAuditDetails(humanSummary, {
            pbId: item.id,
            supplierName: item.supplierName,
            productCode: item.productCode,
            retailer: item.retailer,
            eventType: 'UPDATED',
            changes: diff.changes,
          })
        );

        setState({
          ...prev,
          artworks: newArtworks.length > 0 ? [...newArtworks, ...prev.artworks] : prev.artworks,
          priceBook: prev.priceBook.map((p) => (p.id === item.id ? item : p)),
          auditLogs: prependAudit(prev, audit),
        });
        enqueueSqlPersist(
          'Save Price Book',
          () =>
            commitErpChangesToSql({
              upsertPriceBooks: [item],
              upsertArtworks: newArtworks.length > 0 ? newArtworks : undefined,
              insertAuditLogs: [audit],
            }),
          prev
        );
        return { ok: true };
      }

      // Brand-new Price Book record
      const newArtworks = buildMissingArtworksFromPriceBook({
        items: [item],
        existingArtworks: prev.artworks,
        existingRetailers: prev.retailerMasters,
        existingOptions: prev.productOptions,
        defaultCustomer: prev.settings.customers[0]?.name || '',
      });
      const initialChanges = [
        {
          section: 'Pricing & Tax' as const,
          field: 'Entered Buying Price',
          oldValue: '—',
          newValue: `${item.inputCurrency === 'USD' ? '$' : '৳'}${item.buyingPriceInVatTds.toFixed(4)} (${item.taxMode || 'Inclusive'})`,
          isPriceSensitive: true,
        },
        {
          section: 'Pricing & Tax' as const,
          field: 'Conversion Rate / VAT / TDS / VDS',
          oldValue: '—',
          newValue: `FX ${item.conversionRate} · VAT ${item.vatRatePct}% · TDS ${item.tdsRatePct ?? 5}% · VDS ${item.vdsRatePct ?? 10}%`,
          isPriceSensitive: true,
        },
        {
          section: 'Pricing & Tax' as const,
          field: 'Net PO Unit Price (USD)',
          oldValue: '—',
          newValue: `$${item.netPoUnitPriceUsd.toFixed(5)} (Net ৳${item.netBuyingPriceBdt.toFixed(4)})`,
          isPriceSensitive: true,
        },
        {
          section: 'Pricing & Tax' as const,
          field: 'Customer Selling Price (USD)',
          oldValue: '—',
          newValue: `$${item.sellingPriceUsd.toFixed(5)}`,
          isPriceSensitive: true,
        },
        {
          section: 'Validity & Status' as const,
          field: 'Approval Status',
          oldValue: '—',
          newValue: item.approvalStatus,
        },
      ];
      const humanSummary = `Created ${item.productCode} for ${item.supplierName} (${item.retailer}) · Net PO $${item.netPoUnitPriceUsd.toFixed(5)} · Selling $${item.sellingPriceUsd.toFixed(5)}${
        newArtworks.length > 0 ? ` · Synced ${newArtworks[0].artworkCode} to Product Master` : ''
      }`;
      const audit = makeAuditEntry(
        prev,
        'Supplier Price Book',
        'CREATE_PRICE',
        item.productCode,
        encodePriceBookAuditDetails(humanSummary, {
          pbId: item.id,
          supplierName: item.supplierName,
          productCode: item.productCode,
          retailer: item.retailer,
          eventType: 'CREATED',
          changes: initialChanges,
        })
      );
      setState({
        ...prev,
        artworks: newArtworks.length > 0 ? [...newArtworks, ...prev.artworks] : prev.artworks,
        priceBook: [item, ...prev.priceBook],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Price Book',
        () =>
          commitErpChangesToSql({
            upsertPriceBooks: [item],
            upsertArtworks: newArtworks.length > 0 ? newArtworks : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const requestPriceBookChange = useCallback(
    (params: {
      pbId: string;
      proposedItem: PriceBookItem;
      reason: string;
      targetPoNumber?: string;
    }): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const existing = prev.priceBook.find((p) => p.id === params.pbId);
      if (!existing) {
        return { ok: false, error: 'Price Book record not found.' };
      }
      const cleanReason = params.reason.trim();
      if (cleanReason.length < 3) {
        return { ok: false, error: 'Please enter a clear reason for the price change request.' };
      }
      const cleanTargetPo = params.targetPoNumber?.trim() || undefined;

      const proposedNormalized: PriceBookItem = {
        ...params.proposedItem,
        id: existing.id,
      };
      const diff = computePriceBookChangeDiff(existing, proposedNormalized);
      if (!diff.hasChanges) {
        return { ok: false, error: 'No changes detected to submit for approval.' };
      }

      const humanSummary = `Price Change Requested for ${existing.productCode} (${existing.supplierName})${
        cleanTargetPo ? ` [Ref PO: ${cleanTargetPo}]` : ''
      }: ${diff.compactSummary} | Reason: ${cleanReason}`;
      const audit = makeAuditEntry(
        prev,
        'Supplier Price Book',
        'PRICE_CHANGE_REQUESTED',
        existing.productCode,
        encodePriceBookAuditDetails(humanSummary, {
          pbId: existing.id,
          supplierName: existing.supplierName,
          productCode: existing.productCode,
          retailer: existing.retailer,
          eventType: 'PRICE_CHANGE_REQUESTED',
          reason: cleanReason,
          changes: diff.changes,
          proposedItem: proposedNormalized,
          targetPoNumber: cleanTargetPo,
        })
      );

      setState({
        ...prev,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Request Price Change Approval',
        () => commitErpChangesToSql({ insertAuditLogs: [audit] }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const approvePriceBookChange = useCallback(
    (pbId: string, remarks?: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (activeUser?.role !== 'Super Admin') {
        return {
          ok: false,
          error:
            'Only Super Admin can approve Supplier Price Book price changes. No other role is permitted.',
        };
      }
      const existing = prev.priceBook.find((p) => p.id === pbId);
      if (!existing) {
        return { ok: false, error: 'Price Book record not found.' };
      }
      const proposal = getPendingPriceChangeProposal(pbId, prev.auditLogs);
      if (!proposal) {
        return { ok: false, error: 'No pending price change request found for this record.' };
      }

      const approvedItem: PriceBookItem = {
        ...proposal.proposedItem,
        id: existing.id,
        updatedAt: new Date().toISOString(),
      };
      const diff = computePriceBookChangeDiff(existing, approvedItem);
      const poIsolation = getLinkedPoIsolationSummary(existing, prev.supplierPOs);
      const cleanRemarks = (remarks || '').trim() || 'Approved — applies to New POs only';

      const humanSummary = `Price Change APPROVED for ${approvedItem.productCode} (${approvedItem.supplierName}): ${diff.compactSummary} | Effective for NEW POs only (${poIsolation.totalLinkedPOs} existing PO(s) preserved at original rate) | Remarks: ${cleanRemarks}`;

      const audit = makeAuditEntry(
        prev,
        'Supplier Price Book',
        'PRICE_CHANGE_APPROVED',
        approvedItem.productCode,
        encodePriceBookAuditDetails(humanSummary, {
          pbId: existing.id,
          supplierName: approvedItem.supplierName,
          productCode: approvedItem.productCode,
          retailer: approvedItem.retailer,
          eventType: 'PRICE_CHANGE_APPROVED',
          reason: proposal.reason,
          remarks: cleanRemarks,
          changes: diff.changes,
          approvedFromRequestId: proposal.requestLogId,
          existingPoCount: poIsolation.totalLinkedPOs,
          targetPoNumber: proposal.targetPoNumber,
        })
      );

      // Handle isPreferred switch cleanly if proposal marked this supplier preferred
      const touchedOthers: PriceBookItem[] = [];
      const nextPriceBook = prev.priceBook.map((p) => {
        if (p.id === approvedItem.id) return approvedItem;
        if (
          approvedItem.isPreferred &&
          p.isPreferred &&
          p.productCode.trim().toUpperCase() === approvedItem.productCode.trim().toUpperCase() &&
          p.retailer.trim().toUpperCase() === approvedItem.retailer.trim().toUpperCase()
        ) {
          const updatedOther = { ...p, isPreferred: false, updatedAt: new Date().toISOString() };
          touchedOthers.push(updatedOther);
          return updatedOther;
        }
        return p;
      });

      const newArtworks = buildMissingArtworksFromPriceBook({
        items: [approvedItem],
        existingArtworks: prev.artworks,
        existingRetailers: prev.retailerMasters,
        existingOptions: prev.productOptions,
        defaultCustomer: prev.settings.customers[0]?.name || '',
      });

      // NOTE: prev.supplierPOs, prev.grnStock, and prev.supplierBills are NEVER modified here,
      // guaranteeing existing/completed POs retain their original issued PO price.
      setState({
        ...prev,
        artworks: newArtworks.length > 0 ? [...newArtworks, ...prev.artworks] : prev.artworks,
        priceBook: nextPriceBook,
        auditLogs: prependAudit(prev, audit),
      });

      enqueueSqlPersist(
        'Approve Price Book Change',
        () =>
          commitErpChangesToSql({
            upsertPriceBooks: [approvedItem, ...touchedOthers],
            upsertArtworks: newArtworks.length > 0 ? newArtworks : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );

      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const rejectPriceBookChange = useCallback(
    (pbId: string, remarks: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (activeUser?.role !== 'Super Admin') {
        return {
          ok: false,
          error:
            'Only Super Admin can reject Supplier Price Book price change requests. No other role is permitted.',
        };
      }
      const cleanRemarks = remarks.trim();
      if (cleanRemarks.length < 3) {
        return { ok: false, error: 'Please enter a rejection reason/remark.' };
      }
      const existing = prev.priceBook.find((p) => p.id === pbId);
      if (!existing) {
        return { ok: false, error: 'Price Book record not found.' };
      }
      const proposal = getPendingPriceChangeProposal(pbId, prev.auditLogs);
      if (!proposal) {
        return { ok: false, error: 'No pending price change request found for this record.' };
      }

      const humanSummary = `Price Change REJECTED for ${existing.productCode} (${existing.supplierName}) — original rate ($${existing.netPoUnitPriceUsd.toFixed(5)}) retained | Reason: ${cleanRemarks}`;
      const audit = makeAuditEntry(
        prev,
        'Supplier Price Book',
        'PRICE_CHANGE_REJECTED',
        existing.productCode,
        encodePriceBookAuditDetails(humanSummary, {
          pbId: existing.id,
          supplierName: existing.supplierName,
          productCode: existing.productCode,
          retailer: existing.retailer,
          eventType: 'PRICE_CHANGE_REJECTED',
          reason: proposal.reason,
          remarks: cleanRemarks,
          changes: proposal.changes,
          approvedFromRequestId: proposal.requestLogId,
          targetPoNumber: proposal.targetPoNumber,
        })
      );

      setState({
        ...prev,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Reject Price Book Change',
        () => commitErpChangesToSql({ insertAuditLogs: [audit] }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const deletePriceBook = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const target = prev.priceBook.find((p) => p.id === id);
      const audit = target
        ? makeAuditEntry(
            prev,
            'Supplier Price Book',
            'DELETE_PRICE',
            target.productCode,
            encodePriceBookAuditDetails(
              `Deleted ${target.productCode} (${target.supplierName} · ${target.retailer}) · Last Net PO $${target.netPoUnitPriceUsd.toFixed(5)}`,
              {
                pbId: target.id,
                supplierName: target.supplierName,
                productCode: target.productCode,
                retailer: target.retailer,
                eventType: 'DELETED',
              }
            )
          )
        : null;

      setState({
        ...prev,
        priceBook: prev.priceBook.filter((p) => p.id !== id),
        auditLogs: audit ? prependAudit(prev, audit) : prev.auditLogs,
      });
      enqueueSqlPersist(
        'Delete Price Book',
        () =>
          audit
            ? commitErpChangesToSql({
                deletePriceBookIds: [id],
                insertAuditLogs: [audit],
              })
            : deletePriceBookFromSql(id),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const importPriceBook = useCallback(
    (items: PriceBookItem[]) => {
      const prev = stateRef.current;
      const newArtworks = buildMissingArtworksFromPriceBook({
        items,
        existingArtworks: prev.artworks,
        existingRetailers: prev.retailerMasters,
        existingOptions: prev.productOptions,
        defaultCustomer: prev.settings.customers[0]?.name || '',
      });
      const audit = makeAuditEntry(
        prev,
        'Excel Import',
        'IMPORT_PRICEBOOK',
        `BATCH-${items.length}`,
        `Imported ${items.length} price book entries (+${newArtworks.length} Product Master synced)`
      );
      setState({
        ...prev,
        artworks: newArtworks.length > 0 ? [...newArtworks, ...prev.artworks] : prev.artworks,
        priceBook: [...items, ...prev.priceBook],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Import Price Book',
        () =>
          commitErpChangesToSql({
            upsertPriceBooks: items,
            upsertArtworks: newArtworks.length > 0 ? newArtworks : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const importPriceBookBatch = useCallback(
    (params: {
      items: PriceBookItem[];
      mode: 'skip' | 'update';
      sourceLabel: string;
      errorCount?: number;
    }) => {
      const prev = stateRef.current;
      const summary = {
        inserted: 0,
        updated: 0,
        skipped: 0,
        pendingApproval: 0,
        createdMastersCount: 0,
      };
      const keyOf = (p: { supplierName: string; productCode: string; retailer: string }) =>
        `${p.supplierName.trim().toUpperCase()}__${p.productCode.trim().toUpperCase()}__${p.retailer
          .trim()
          .toUpperCase()}`;

      const nextPb = [...prev.priceBook];
      const indexByKey = new Map<string, number>();
      nextPb.forEach((p, idx) => indexByKey.set(keyOf(p), idx));

      const committedItems: PriceBookItem[] = [];
      const itemAuditLogs: AuditLogEntry[] = [];

      for (const incoming of params.items) {
        const k = keyOf(incoming);
        const existingIdx = indexByKey.get(k);
        if (existingIdx !== undefined) {
          if (params.mode === 'update') {
            const prevEntry = nextPb[existingIdx];
            const merged: PriceBookItem = {
              ...incoming,
              id: prevEntry.id,
              isPreferred: prevEntry.isPreferred ?? incoming.isPreferred,
            };
            const diff = computePriceBookChangeDiff(prevEntry, merged);
            if (diff.hasPriceChanges) {
              // Price changes via bulk import cannot bypass approval: queue as Pending Price Change Request
              const reqReason = `Bulk Import (${params.sourceLabel})`;
              itemAuditLogs.push(
                makeAuditEntry(
                  prev,
                  'Supplier Price Book',
                  'PRICE_CHANGE_REQUESTED',
                  prevEntry.productCode,
                  encodePriceBookAuditDetails(
                    `Price Change Requested via Import for ${prevEntry.productCode} (${prevEntry.supplierName}): ${diff.compactSummary}`,
                    {
                      pbId: prevEntry.id,
                      supplierName: prevEntry.supplierName,
                      productCode: prevEntry.productCode,
                      retailer: prevEntry.retailer,
                      eventType: 'PRICE_CHANGE_REQUESTED',
                      reason: reqReason,
                      changes: diff.changes,
                      proposedItem: merged,
                    }
                  )
                )
              );
              summary.pendingApproval++;
            } else if (diff.hasChanges) {
              nextPb[existingIdx] = merged;
              committedItems.push(merged);
              summary.updated++;
              itemAuditLogs.push(
                makeAuditEntry(
                  prev,
                  'Supplier Price Book',
                  'UPDATE_PRICEBOOK',
                  merged.productCode,
                  encodePriceBookAuditDetails(
                    `Updated via Import (${params.sourceLabel}): ${diff.compactSummary}`,
                    {
                      pbId: merged.id,
                      supplierName: merged.supplierName,
                      productCode: merged.productCode,
                      retailer: merged.retailer,
                      eventType: 'UPDATED',
                      changes: diff.changes,
                    }
                  )
                )
              );
            } else {
              summary.skipped++;
            }
          } else {
            summary.skipped++;
          }
        } else {
          nextPb.unshift(incoming);
          committedItems.push(incoming);
          summary.inserted++;
          nextPb.forEach((p, idx) => indexByKey.set(keyOf(p), idx));
          itemAuditLogs.push(
            makeAuditEntry(
              prev,
              'Supplier Price Book',
              'CREATE_PRICE',
              incoming.productCode,
              encodePriceBookAuditDetails(
                `Imported ${incoming.productCode} (${incoming.supplierName}) · Net PO $${incoming.netPoUnitPriceUsd.toFixed(5)}`,
                {
                  pbId: incoming.id,
                  supplierName: incoming.supplierName,
                  productCode: incoming.productCode,
                  retailer: incoming.retailer,
                  eventType: 'CREATED',
                  changes: [
                    {
                      section: 'Pricing & Tax',
                      field: 'Net PO Unit Price (USD)',
                      oldValue: '—',
                      newValue: `$${incoming.netPoUnitPriceUsd.toFixed(5)}`,
                      isPriceSensitive: true,
                    },
                  ],
                }
              )
            )
          );
        }
      }

      const missing = buildMissingMastersForImport({
        items: committedItems,
        existingSuppliers: prev.supplierMasters,
        existingRetailers: prev.retailerMasters,
        existingOptions: prev.productOptions,
        existingArtworks: prev.artworks,
        defaultCustomer: prev.settings.customers[0]?.name || '',
      });
      summary.createdMastersCount =
        missing.newSuppliers.length +
        missing.newRetailers.length +
        missing.newOptions.length +
        missing.newArtworks.length;

      const nextRetailerMasters = [...missing.newRetailers, ...prev.retailerMasters];
      const nextRetailerNames = Array.from(
        new Set([
          ...prev.settings.retailers,
          ...nextRetailerMasters.filter((m) => m.status === 'Active').map((m) => m.name),
        ])
      );

      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const batch: ImportBatchRecord = {
        id: `imp-${Date.now()}`,
        batchCode: `IMP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(
          prev.importBatches.length + 1
        ).padStart(3, '0')}`,
        moduleName: 'Price Book Shortcut',
        fileName: params.sourceLabel,
        importedAt: new Date().toISOString(),
        importedBy: activeUser?.fullName || 'System',
        totalRows: params.items.length + (params.errorCount || 0),
        insertedRows: summary.inserted,
        updatedRows: summary.updated,
        errorRows: params.errorCount || 0,
      };

      const batchAudit = makeAuditEntry(
        prev,
        'Price Book Shortcut Import',
        'IMPORT_PRICEBOOK_BATCH',
        batch.batchCode,
        `${params.sourceLabel}: +${summary.inserted} new, ${summary.updated} updated${
          summary.pendingApproval > 0
            ? `, ${summary.pendingApproval} price change(s) queued for approval`
            : ''
        }, ${summary.skipped} skipped, +${summary.createdMastersCount} auto-masters`
      );

      const allNewAudits = [batchAudit, ...itemAuditLogs];

      setState({
        ...prev,
        artworks: [...missing.newArtworks, ...prev.artworks],
        priceBook: nextPb,
        supplierMasters: [...missing.newSuppliers, ...prev.supplierMasters],
        retailerMasters: nextRetailerMasters,
        productOptions: [...missing.newOptions, ...prev.productOptions],
        settings: {
          ...prev.settings,
          retailers: nextRetailerNames,
        },
        importBatches: [batch, ...prev.importBatches],
        auditLogs: prependAudits(prev, allNewAudits),
      });

      enqueueSqlPersist(
        'Import Price Book Batch',
        () =>
          commitErpChangesToSql({
            upsertPriceBooks: committedItems,
            upsertArtworks: missing.newArtworks,
            upsertSuppliers: missing.newSuppliers,
            upsertRetailers: missing.newRetailers,
            upsertProductOptions: missing.newOptions,
            insertImportBatches: [batch],
            insertAuditLogs: allNewAudits,
          }),
        prev
      );

      return summary;
    },
    [enqueueSqlPersist, setState]
  );

  // ==========================================================================
  // CUSTOMER PI & PROCUREMENT
  // ==========================================================================
  const upsertCustomerPI = useCallback(
    (pi: CustomerPI, auditOverride?: { action?: string; details?: string }) => {
      const prev = stateRef.current;
      const existing = prev.customerPIs.find((p) => p.id === pi.id);

      let auditAction = auditOverride?.action || (existing ? 'UPDATE_PI' : 'CREATE_PI');
      let auditDetails =
        auditOverride?.details ||
        `${pi.customerName} · $${pi.grandTotalAmountUsd.toFixed(2)} (${pi.status})`;

      if (existing) {
        const diff = computePiChangeDiff(existing, pi);
        const isCancelling = pi.status === 'Cancelled' && existing.status !== 'Cancelled';
        const lock = evaluatePiLifecycleLock({
          pi: existing,
          supplierPOs: prev.supplierPOs,
          grnStock: prev.grnStock,
          stockMovements: prev.stockMovements,
          deliveryChallans: prev.deliveryChallans,
        });

        const existingHistIds = new Set((existing.approvalHistory || []).map((h) => h.id));
        const addingSuperAdminRevDecision = (pi.approvalHistory || []).some(
          (h) =>
            (h.newStatus === 'Revision Approved' || h.newStatus === 'Revision Rejected') &&
            !existingHistIds.has(h.id)
        );
        if (addingSuperAdminRevDecision) {
          const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
          if (activeUser?.role !== 'Super Admin') {
            const msg =
              'Only Super Admin can approve or reject Proforma Invoice revision requests. No other role is permitted.';
            notify(msg, 'error');
            return { ok: false, error: msg };
          }
        }

        const existingRevGateCount = (existing.approvalHistory || []).filter(
          (h) => h.newStatus === 'Revision Requested' || h.newStatus === 'Revision Approved'
        ).length;
        const incomingRevGateCount = (pi.approvalHistory || []).filter(
          (h) => h.newStatus === 'Revision Requested' || h.newStatus === 'Revision Approved'
        ).length;
        const addingRevGate = incomingRevGateCount > existingRevGateCount;

        if (lock.hardLocked && (diff.hasCommercialChanges || isCancelling || addingRevGate)) {
          notify(lock.reasonText, 'error');
          return { ok: false, error: lock.reasonText };
        }

        if (lock.hasActivePO && !lock.hardLocked) {
          if (isCancelling) {
            const msg = `Cannot cancel ${existing.piNumber}: Active Supplier PO (${lock.linkedPOs
              .map((p) => p.poNumber)
              .join(', ')}) exists.`;
            notify(msg, 'error');
            return { ok: false, error: msg };
          }
          if (
            (diff.hasCommercialChanges || (pi.revisionNo || 1) !== (existing.revisionNo || 1)) &&
            lock.level !== 'PO_REVISION_APPROVED'
          ) {
            notify(lock.reasonText, 'error');
            return { ok: false, error: lock.reasonText };
          }
        }

        if (!auditOverride?.details && diff.hasChanges) {
          auditDetails = diff.fullDetails;
        }
        if (!auditOverride?.action && (pi.revisionNo || 1) > (existing.revisionNo || 1)) {
          auditAction = 'REVISE_PI';
        }
      }

      const audit = makeAuditEntry(prev, 'Customer PI', auditAction, pi.piNumber, auditDetails);
      setState({
        ...prev,
        customerPIs: existing
          ? prev.customerPIs.map((p) => (p.id === pi.id ? pi : p))
          : [pi, ...prev.customerPIs],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Customer PI',
        () => commitErpChangesToSql({ upsertCustomerPIs: [pi], insertAuditLogs: [audit] }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, notify, setState]
  );

  const approvePiRevision = useCallback(
    (piId: string, remarks?: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (activeUser?.role !== 'Super Admin') {
        return {
          ok: false,
          error:
            'Only Super Admin can approve Proforma Invoice revision requests. No other role is permitted.',
        };
      }
      const pi = prev.customerPIs.find((p) => p.id === piId);
      if (!pi) {
        return { ok: false, error: 'Proforma Invoice not found.' };
      }
      const lock = evaluatePiLifecycleLock({
        pi,
        supplierPOs: prev.supplierPOs,
        grnStock: prev.grnStock,
        stockMovements: prev.stockMovements,
        deliveryChallans: prev.deliveryChallans,
      });
      if (lock.hardLocked) {
        return { ok: false, error: lock.reasonText };
      }
      if (lock.level !== 'PO_REVISION_PENDING') {
        return { ok: false, error: `PI ${pi.piNumber} does not have a pending revision request.` };
      }
      const cleanRemarks = (remarks || '').trim() || 'Approved for 1 revision by Super Admin';
      const nowIso = new Date().toISOString();
      const historyEntry = {
        id: `ah-pi-rev-app-${Date.now()}`,
        date: nowIso,
        userName: activeUser.fullName,
        userRole: activeUser.role,
        previousStatus: 'Revision Requested',
        newStatus: 'Revision Approved',
        remarks: `[REV_APPROVED] ${cleanRemarks}`,
      };
      return upsertCustomerPI(
        {
          ...pi,
          approvalHistory: [historyEntry, ...(pi.approvalHistory || [])],
        },
        {
          action: 'PI_REVISION_APPROVED',
          details: `Super Admin ${activeUser.fullName} approved revision request for ${pi.piNumber}: ${cleanRemarks}`,
        }
      );
    },
    [upsertCustomerPI]
  );

  const rejectPiRevision = useCallback(
    (piId: string, remarks: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (activeUser?.role !== 'Super Admin') {
        return {
          ok: false,
          error:
            'Only Super Admin can reject Proforma Invoice revision requests. No other role is permitted.',
        };
      }
      const cleanRemarks = remarks.trim();
      if (cleanRemarks.length < 3) {
        return { ok: false, error: 'Please enter a rejection reason/remark.' };
      }
      const pi = prev.customerPIs.find((p) => p.id === piId);
      if (!pi) {
        return { ok: false, error: 'Proforma Invoice not found.' };
      }
      const lock = evaluatePiLifecycleLock({
        pi,
        supplierPOs: prev.supplierPOs,
        grnStock: prev.grnStock,
        stockMovements: prev.stockMovements,
        deliveryChallans: prev.deliveryChallans,
      });
      if (lock.level !== 'PO_REVISION_PENDING') {
        return { ok: false, error: `PI ${pi.piNumber} does not have a pending revision request.` };
      }
      const nowIso = new Date().toISOString();
      const historyEntry = {
        id: `ah-pi-rev-rej-${Date.now()}`,
        date: nowIso,
        userName: activeUser.fullName,
        userRole: activeUser.role,
        previousStatus: 'Revision Requested',
        newStatus: 'Revision Rejected',
        remarks: `[REV_REJECTED] ${cleanRemarks}`,
      };
      return upsertCustomerPI(
        {
          ...pi,
          approvalHistory: [historyEntry, ...(pi.approvalHistory || [])],
        },
        {
          action: 'PI_REVISION_REJECTED',
          details: `Super Admin ${activeUser.fullName} rejected revision request for ${pi.piNumber}: ${cleanRemarks}`,
        }
      );
    },
    [upsertCustomerPI]
  );

  const deleteCustomerPI = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const target = prev.customerPIs.find((p) => p.id === id);
      if (target) {
        const lock = evaluatePiLifecycleLock({
          pi: target,
          supplierPOs: prev.supplierPOs,
          grnStock: prev.grnStock,
          stockMovements: prev.stockMovements,
          deliveryChallans: prev.deliveryChallans,
        });
        if (!lock.canDelete) {
          notify(lock.reasonText, 'error');
          return { ok: false, error: lock.reasonText };
        }
      }
      setState({ ...prev, customerPIs: prev.customerPIs.filter((p) => p.id !== id) });
      enqueueSqlPersist('Delete Customer PI', () => deleteCustomerPIFromSql(id), prev);
      return { ok: true };
    },
    [enqueueSqlPersist, notify, setState]
  );

  const upsertPurchaseRequisition = useCallback(
    (pr: PurchaseRequisition) => {
      const prev = stateRef.current;
      const exists = prev.purchaseRequisitions.some((x) => x.id === pr.id);
      const audit = makeAuditEntry(
        prev,
        'Purchase Requisition',
        exists ? 'UPDATE_PR' : 'CREATE_PR',
        pr.prNumber,
        `${pr.productCode} · Req ${pr.requiredPurchaseQty} Pcs (${pr.approvalStatus})`
      );
      setState({
        ...prev,
        purchaseRequisitions: exists
          ? prev.purchaseRequisitions.map((x) => (x.id === pr.id ? pr : x))
          : [pr, ...prev.purchaseRequisitions],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Purchase Requisition',
        () =>
          commitErpChangesToSql({ upsertPurchaseRequisitions: [pr], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deletePurchaseRequisition = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({
        ...prev,
        purchaseRequisitions: prev.purchaseRequisitions.filter((x) => x.id !== id),
      });
      enqueueSqlPersist('Delete Purchase Requisition', () => deletePurchaseReqFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const upsertSupplierPO = useCallback(
    (po: SupplierPO): { ok: boolean; error?: string; requiresApproval?: boolean } => {
      const prev = stateRef.current;
      const existing = prev.supplierPOs.find((p) => p.id === po.id);
      const exists = Boolean(existing);

      const linkedPi =
        po.piId || (po.piNumber && po.piNumber !== 'DIRECT-PO')
          ? prev.customerPIs.find((p) => p.id === po.piId || p.piNumber === po.piNumber)
          : undefined;
      if (!exists && linkedPi && !isCustomerPiApproved(linkedPi)) {
        const msg = `Blocked: PI ${linkedPi.piNumber} is "${linkedPi.status}". Approve the PI before issuing Supplier POs.`;
        notify(msg, 'error');
        return { ok: false, error: msg };
      }

      if (existing && isPoApprovalLocked(existing)) {
        const diff = computePoChangeDiff(existing, po);
        if (diff.hasCommercialChanges) {
          const msg = `PO ${existing.poNumber} is already ${existing.status}. Specific changes to Supplier, Product, Qty, or Unit Price require Super Admin approval.`;
          notify(msg, 'warning');
          return { ok: false, error: msg, requiresApproval: true };
        }
      }

      const nextPOs = exists
        ? prev.supplierPOs.map((p) => (p.id === po.id ? po : p))
        : [po, ...prev.supplierPOs];

      const touchedPIs: CustomerPI[] = [];
      const nextPIs = prev.customerPIs.map((pi) => {
        if (pi.id === po.piId && (pi.status === 'Open' || pi.status === 'Approved')) {
          const updated: CustomerPI = { ...pi, status: 'In Production' };
          touchedPIs.push(updated);
          return updated;
        }
        return pi;
      });

      const touchedPRs: PurchaseRequisition[] = [];
      const nextPRs = po.prNumber
        ? prev.purchaseRequisitions.map((pr) => {
            if (pr.prNumber === po.prNumber) {
              const updated: PurchaseRequisition = {
                ...pr,
                approvalStatus: 'Converted to PO',
                linkedPoNumber: po.poNumber,
              };
              touchedPRs.push(updated);
              return updated;
            }
            return pr;
          })
        : prev.purchaseRequisitions;

      const diff = existing ? computePoChangeDiff(existing, po) : null;
      const humanDetails =
        existing && diff && diff.hasChanges
          ? `${po.supplierName} · ${diff.compactSummary}`
          : `${po.supplierName} · $${po.totalAmountUsd.toFixed(2)} (${po.status})`;

      const audit = makeAuditEntry(
        prev,
        'Supplier PO',
        exists ? 'UPDATE_PO' : 'ISSUE_PO',
        po.poNumber,
        encodePoAuditDetails(humanDetails, {
          requestId: '',
          poId: po.id,
          poNumber: po.poNumber,
          piNumber: po.piNumber,
          supplierName: po.supplierName,
          retailer: po.retailer,
          eventType: exists ? 'PO_UPDATED' : 'PO_CREATED',
          changes: diff?.changes || [],
          previousTotalUsd: existing?.totalAmountUsd ?? po.totalAmountUsd,
          proposedTotalUsd: po.totalAmountUsd,
        })
      );

      setState({
        ...prev,
        supplierPOs: nextPOs,
        customerPIs: nextPIs,
        purchaseRequisitions: nextPRs,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Supplier PO',
        () =>
          commitErpChangesToSql({
            upsertSupplierPOs: [po],
            upsertCustomerPIs: touchedPIs.length > 0 ? touchedPIs : undefined,
            upsertPurchaseRequisitions: touchedPRs.length > 0 ? touchedPRs : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, notify, setState]
  );

  const requestPoChange = useCallback(
    (params: {
      poId: string;
      proposedPo: SupplierPO;
      reason: string;
    }): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const existing = prev.supplierPOs.find((p) => p.id === params.poId);
      if (!existing) {
        return { ok: false, error: 'Purchase Order not found.' };
      }
      const cleanReason = params.reason.trim();
      if (cleanReason.length < 3) {
        return {
          ok: false,
          error: 'Please enter a clear reason for this specific PO price / product change.',
        };
      }

      const normalizedLines = (params.proposedPo.lines || []).map((l) => {
        const qty = Math.max(0, Math.round(Number(l.orderQty) || 0));
        const rate = Math.max(0, Number(l.unitPriceUsd) || 0);
        const pcsPkt = Math.max(1, Math.round(Number(l.pcsPerPacket) || 2500));
        return {
          ...l,
          orderQty: qty,
          unitPriceUsd: rate,
          lineTotalUsd: qty * rate,
          totalPackets: Math.max(1, Math.ceil(qty / pcsPkt)),
        };
      });

      const proposedNormalized: SupplierPO = {
        ...params.proposedPo,
        id: existing.id,
        poNumber: existing.poNumber,
        lines: normalizedLines,
        totalQty: normalizedLines.reduce((s, l) => s + l.orderQty, 0),
        totalAmountUsd: normalizedLines.reduce((s, l) => s + l.lineTotalUsd, 0),
        totalPackets: normalizedLines.reduce((s, l) => s + l.totalPackets, 0),
      };

      const diff = computePoChangeDiff(existing, proposedNormalized);
      if (!diff.hasChanges) {
        return { ok: false, error: 'No changes detected on this PO.' };
      }

      const requestId = `poreq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const humanSummary = `Specific PO Change Requested for ${existing.poNumber} (${existing.supplierName}): ${diff.compactSummary} | Reason: ${cleanReason}`;
      const audit = makeAuditEntry(
        prev,
        PO_CHANGE_CONTROL_MODULE,
        'PO_CHANGE_REQUESTED',
        existing.poNumber,
        encodePoAuditDetails(humanSummary, {
          requestId,
          poId: existing.id,
          poNumber: existing.poNumber,
          piNumber: existing.piNumber,
          supplierName: existing.supplierName,
          retailer: existing.retailer,
          eventType: 'PO_CHANGE_REQUESTED',
          reason: cleanReason,
          changes: diff.changes,
          proposedPo: proposedNormalized,
          previousTotalUsd: existing.totalAmountUsd,
          proposedTotalUsd: proposedNormalized.totalAmountUsd,
        })
      );

      setState({
        ...prev,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Request Specific PO Change',
        () => commitErpChangesToSql({ insertAuditLogs: [audit] }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const approvePoChange = useCallback(
    (poId: string, remarks?: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (activeUser?.role !== 'Super Admin') {
        return {
          ok: false,
          error:
            'Only Super Admin can approve specific PO price or product changes. No other role is permitted.',
        };
      }
      const existing = prev.supplierPOs.find((p) => p.id === poId);
      if (!existing) {
        return { ok: false, error: 'Purchase Order not found.' };
      }
      const proposal = getPendingPoChangeProposal(poId, prev.auditLogs);
      if (!proposal) {
        return { ok: false, error: 'No pending change request found for this PO.' };
      }

      const cleanRemarks =
        (remarks || '').trim() || `Approved by Super Admin for PO ${existing.poNumber} only`;
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);

      const cleanLines = (proposal.proposedPo.lines || []).map((l) => {
        const qty = Math.max(0, Math.round(Number(l.orderQty) || 0));
        const rate = Math.max(0, Number(l.unitPriceUsd) || 0);
        const pcsPkt = Math.max(1, Math.round(Number(l.pcsPerPacket) || 2500));
        return {
          ...l,
          orderQty: qty,
          unitPriceUsd: rate,
          lineTotalUsd: qty * rate,
          totalPackets: Math.max(1, Math.ceil(qty / pcsPkt)),
        };
      });

      const updatedPo: SupplierPO = {
        ...proposal.proposedPo,
        id: existing.id,
        poNumber: existing.poNumber,
        lines: cleanLines,
        totalQty: cleanLines.reduce((s, l) => s + l.orderQty, 0),
        totalAmountUsd: cleanLines.reduce((s, l) => s + l.lineTotalUsd, 0),
        totalPackets: cleanLines.reduce((s, l) => s + l.totalPackets, 0),
        amendments: [
          ...(existing.amendments || []),
          {
            amendmentNo: (existing.amendments?.length || 0) + 1,
            date: todayIso,
            amendedBy: `${activeUser.fullName} (Super Admin)`,
            reason: `${proposal.reason} | Approved: ${cleanRemarks}`,
            previousTotalUsd: existing.totalAmountUsd,
            previousTotalQty: existing.totalQty,
          },
        ],
        approvalHistory: [
          {
            id: `ah-po-app-${Date.now()}`,
            date: todayIso,
            userName: activeUser.fullName,
            userRole: activeUser.role,
            previousStatus: existing.status,
            newStatus: existing.status,
            remarks: `[PO_CHANGE_APPROVED] ${cleanRemarks}`,
          },
          ...(existing.approvalHistory || []),
        ],
      };

      const diff = computePoChangeDiff(existing, updatedPo);
      const humanSummary = `Specific PO Change APPROVED for ${existing.poNumber} (${updatedPo.supplierName}): ${diff.compactSummary} | Remarks: ${cleanRemarks}`;
      const audit = makeAuditEntry(
        prev,
        PO_CHANGE_CONTROL_MODULE,
        'PO_CHANGE_APPROVED',
        existing.poNumber,
        encodePoAuditDetails(humanSummary, {
          requestId: proposal.requestId,
          poId: existing.id,
          poNumber: existing.poNumber,
          piNumber: existing.piNumber,
          supplierName: updatedPo.supplierName,
          retailer: updatedPo.retailer,
          eventType: 'PO_CHANGE_APPROVED',
          reason: proposal.reason,
          remarks: cleanRemarks,
          changes: diff.changes,
          approvedFromRequestId: proposal.requestId,
          previousTotalUsd: existing.totalAmountUsd,
          proposedTotalUsd: updatedPo.totalAmountUsd,
        })
      );

      setState({
        ...prev,
        supplierPOs: prev.supplierPOs.map((p) => (p.id === existing.id ? updatedPo : p)),
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Approve Specific PO Change',
        () =>
          commitErpChangesToSql({
            upsertSupplierPOs: [updatedPo],
            insertAuditLogs: [audit],
          }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const rejectPoChange = useCallback(
    (poId: string, remarks: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const activeUser = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (activeUser?.role !== 'Super Admin') {
        return {
          ok: false,
          error:
            'Only Super Admin can reject specific PO price or product change requests. No other role is permitted.',
        };
      }
      const cleanRemarks = remarks.trim();
      if (cleanRemarks.length < 3) {
        return { ok: false, error: 'Please enter a rejection reason/remark.' };
      }
      const existing = prev.supplierPOs.find((p) => p.id === poId);
      if (!existing) {
        return { ok: false, error: 'Purchase Order not found.' };
      }
      const proposal = getPendingPoChangeProposal(poId, prev.auditLogs);
      if (!proposal) {
        return { ok: false, error: 'No pending change request found for this PO.' };
      }

      const humanSummary = `Specific PO Change REJECTED for ${existing.poNumber} (${existing.supplierName}) — original PO lines & prices retained | Reason: ${cleanRemarks}`;
      const audit = makeAuditEntry(
        prev,
        PO_CHANGE_CONTROL_MODULE,
        'PO_CHANGE_REJECTED',
        existing.poNumber,
        encodePoAuditDetails(humanSummary, {
          requestId: proposal.requestId,
          poId: existing.id,
          poNumber: existing.poNumber,
          piNumber: existing.piNumber,
          supplierName: existing.supplierName,
          retailer: existing.retailer,
          eventType: 'PO_CHANGE_REJECTED',
          reason: proposal.reason,
          remarks: cleanRemarks,
          changes: proposal.changes,
          approvedFromRequestId: proposal.requestId,
          previousTotalUsd: existing.totalAmountUsd,
          proposedTotalUsd: proposal.proposedTotalUsd,
        })
      );

      setState({
        ...prev,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Reject Specific PO Change',
        () => commitErpChangesToSql({ insertAuditLogs: [audit] }),
        prev
      );
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const deleteSupplierPO = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({ ...prev, supplierPOs: prev.supplierPOs.filter((p) => p.id !== id) });
      enqueueSqlPersist('Delete Supplier PO', () => deleteSupplierPOFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const commitEngineDiff = useCallback(
    (actionLabel: string, prev: ErpDatabaseState, next: ErpDatabaseState) => {
      const changes: ErpChangeSet = {
        upsertCustomerPIs: diffAddedOrUpdatedById(prev.customerPIs, next.customerPIs),
        upsertPurchaseRequisitions: diffAddedOrUpdatedById(
          prev.purchaseRequisitions,
          next.purchaseRequisitions
        ),
        upsertSupplierPOs: diffAddedOrUpdatedById(prev.supplierPOs, next.supplierPOs),
        upsertGrnRecords: diffAddedOrUpdatedById(prev.grnStock, next.grnStock),
        upsertQualityInspections: diffAddedOrUpdatedById(
          prev.qualityInspections,
          next.qualityInspections
        ),
        upsertStockMovements: diffAddedOrUpdatedById(prev.stockMovements, next.stockMovements),
        upsertStockReservations: diffAddedOrUpdatedById(
          prev.stockReservations,
          next.stockReservations
        ),
        upsertSupplierBills: diffAddedOrUpdatedById(prev.supplierBills, next.supplierBills),
        upsertSupplierPayments: diffAddedOrUpdatedById(
          prev.supplierPayments,
          next.supplierPayments
        ),
        upsertCustomerInvoices: diffAddedOrUpdatedById(
          prev.customerInvoices,
          next.customerInvoices
        ),
        upsertCustomerReceipts: diffAddedOrUpdatedById(
          prev.customerReceipts,
          next.customerReceipts
        ),
        insertAuditLogs: diffAddedOrUpdatedById(prev.auditLogs, next.auditLogs),
      };
      enqueueSqlPersist(actionLabel, () => commitErpChangesToSql(changes), prev);
    },
    [enqueueSqlPersist]
  );

  const autoGeneratePurchaseReqsForPI = useCallback(
    (piId: string) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = generatePurchaseReqsFromPI(prev, piId, user);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Generate Purchase Requisitions', prev, res.nextState);
      }
      return {
        ok: res.ok,
        error: res.error,
        createdCount: res.data?.length || 0,
      };
    },
    [commitEngineDiff, setState]
  );

  const autoGenerateProcurementFromPI = useCallback(
    (piId: string, options?: { expectedDeliveryDate?: string; checkStockNetting?: boolean }) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = generateSupplierGroupedPOsFromPI(prev, piId, user, options);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Generate Supplier POs from PI', prev, res.nextState);
      }
      return {
        ok: res.ok,
        error: res.error,
        createdPOs: res.data?.createdPOs,
        createdPRs: res.data?.createdPRs,
      };
    },
    [commitEngineDiff, setState]
  );

  // ==========================================================================
  // GRN + QUALITY INSPECTION + STOCK MOVEMENT LEDGER
  // ==========================================================================
  const postGrnValidated = useCallback(
    (params: {
      poId: string;
      supplierChallanNo: string;
      receiveDate: string;
      warehouseName: string;
      remarks: string;
      lineInputs: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }>;
      verificationStatus?: GrnVerificationStatus;
      allowOverReceipt?: boolean;
    }) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = validateAndPostGRN(prev, params, user);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Post GRN', prev, res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    [commitEngineDiff, setState]
  );

  const verifyPostGrn = useCallback(
    (grnId: string) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = verifyAndPostPendingGrn(prev, grnId, user);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Verify GRN', prev, res.nextState);
      }
      return { ok: res.ok, error: res.error };
    },
    [commitEngineDiff, setState]
  );

  const addGrnRecord = useCallback(
    (grn: GrnRecord) => {
      const prev = stateRef.current;
      const isVerified =
        grn.verificationStatus !== 'Pending Verification' && grn.verificationStatus !== 'Rejected';
      const nextGrns = [grn, ...prev.grnStock];
      const linkedPo = prev.supplierPOs.find((p) => p.id === grn.poId);

      const touchedPOs: SupplierPO[] = [];
      const nextPOs = isVerified
        ? prev.supplierPOs.map((po) => {
            if (po.id !== grn.poId) return po;
            const acceptedByLine = new Map<string, number>();
            for (const g of nextGrns) {
              if (
                g.poId !== po.id ||
                g.verificationStatus === 'Pending Verification' ||
                g.verificationStatus === 'Rejected'
              )
                continue;
              for (const l of g.lines) {
                acceptedByLine.set(l.poLineId, (acceptedByLine.get(l.poLineId) || 0) + l.acceptedQty);
              }
            }
            const totalAccepted = po.lines.reduce((s, l) => s + (acceptedByLine.get(l.id) || 0), 0);
            const totalOrdered = po.lines.reduce((s, l) => s + l.orderQty, 0);
            const newStatus =
              totalAccepted >= totalOrdered
                ? ('GRN Completed' as const)
                : totalAccepted > 0
                ? ('Partial GRN' as const)
                : po.status;
            const updated = { ...po, status: newStatus };
            touchedPOs.push(updated);
            return updated;
          })
        : prev.supplierPOs;

      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const newMovements: StockMovement[] = isVerified
        ? grn.lines.map((l, idx) => ({
            id: `sm-${Date.now()}-${idx}`,
            transactionDate: grn.receiveDate,
            warehouse: grn.warehouseName || 'Dhamrai Central Store',
            location: 'RACK-A1-BIN04',
            productCode: l.productCode,
            productCodeErp: l.productCodeErp,
            piNumber: linkedPo?.piNumber || 'DIRECT',
            poNumber: grn.poNumber,
            referenceDoc: grn.grnNumber,
            transactionType: 'GRN Receipt',
            inQty: l.acceptedQty,
            outQty: 0,
            unitCostUsd: l.unitPriceUsd,
            createdBy: user?.fullName || 'Store Officer',
          }))
        : [];

      const newInspections: QualityInspection[] = grn.lines.map((l, idx) => ({
        id: `qi-${Date.now()}-${idx}`,
        grnId: grn.id,
        grnNumber: grn.grnNumber,
        poNumber: grn.poNumber,
        supplierName: grn.supplierName,
        productCode: l.productCode,
        receivedQty: l.receivedQty,
        acceptedQty: l.acceptedQty,
        rejectedQty: l.rejectedQty + (l.damageQty || 0),
        inspectionDate: grn.receiveDate,
        inspector: grn.inspectorName || user?.fullName || 'Quality Inspector',
        result:
          l.rejectedQty + (l.damageQty || 0) === 0
            ? 'Passed'
            : l.acceptedQty > 0
            ? 'Partially Passed'
            : 'Rejected',
        rejectionReason:
          l.rejectedQty + (l.damageQty || 0) > 0
            ? grn.remarks || 'QC Defect Reported'
            : 'AQL 2.5 Passed',
        replacementRequired: l.rejectedQty + (l.damageQty || 0) > 0,
        claimReference:
          l.rejectedQty + (l.damageQty || 0) > 0 ? `CLM-${Date.now().toString().slice(-4)}` : '',
        createdAt: new Date().toISOString(),
      }));

      const audit = makeAuditEntry(
        prev,
        'GRN & Store',
        'RECORD_GRN',
        grn.grnNumber,
        `${grn.poNumber} · Accepted ${grn.totalAcceptedQty} Pcs, Rejected ${grn.totalRejectedQty} Pcs`
      );

      setState({
        ...prev,
        grnStock: nextGrns,
        supplierPOs: nextPOs,
        stockMovements: [...newMovements, ...prev.stockMovements],
        qualityInspections: [...newInspections, ...prev.qualityInspections],
        auditLogs: prependAudit(prev, audit),
      });

      enqueueSqlPersist(
        'Record GRN',
        () =>
          commitErpChangesToSql({
            upsertGrnRecords: [grn],
            upsertSupplierPOs: touchedPOs.length > 0 ? touchedPOs : undefined,
            upsertStockMovements: newMovements.length > 0 ? newMovements : undefined,
            upsertQualityInspections: newInspections.length > 0 ? newInspections : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteGrnRecord = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({ ...prev, grnStock: prev.grnStock.filter((g) => g.id !== id) });
      enqueueSqlPersist('Delete GRN', () => deleteGrnFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const upsertQualityInspection = useCallback(
    (qi: QualityInspection) => {
      const prev = stateRef.current;
      const exists = prev.qualityInspections.some((x) => x.id === qi.id);
      setState({
        ...prev,
        qualityInspections: exists
          ? prev.qualityInspections.map((x) => (x.id === qi.id ? qi : x))
          : [qi, ...prev.qualityInspections],
      });
      enqueueSqlPersist('Save Quality Inspection', () => saveQualityInspectionToSql(qi), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const addStockMovement = useCallback(
    (mv: StockMovement) => {
      const prev = stateRef.current;
      const audit = makeAuditEntry(
        prev,
        'Inventory Ledger',
        mv.transactionType.toUpperCase(),
        mv.referenceDoc,
        `${mv.productCode} · In: ${mv.inQty} / Out: ${mv.outQty} (${mv.warehouse})`
      );
      setState({
        ...prev,
        stockMovements: [mv, ...prev.stockMovements],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Record Stock Movement',
        () => commitErpChangesToSql({ upsertStockMovements: [mv], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const upsertStockReservation = useCallback(
    (res: StockReservation) => {
      const prev = stateRef.current;
      const exists = prev.stockReservations.some((x) => x.id === res.id);
      setState({
        ...prev,
        stockReservations: exists
          ? prev.stockReservations.map((x) => (x.id === res.id ? res : x))
          : [res, ...prev.stockReservations],
      });
      enqueueSqlPersist('Save Stock Reservation', () => saveStockReservationToSql(res), prev);
    },
    [enqueueSqlPersist, setState]
  );

  // ==========================================================================
  // SUPPLIER BILLS & PAYMENTS (AP)
  // ==========================================================================
  const upsertSupplierBill = useCallback(
    (bill: SupplierBill) => {
      const prev = stateRef.current;
      const exists = prev.supplierBills.some((b) => b.id === bill.id);
      const audit = makeAuditEntry(
        prev,
        'Accounts Payable',
        exists ? 'UPDATE_BILL' : 'CREATE_BILL',
        bill.billRefNo,
        `${bill.supplierName} · Net ৳${Math.round(bill.netPayableBdt)} (${bill.stage})`
      );
      setState({
        ...prev,
        supplierBills: exists
          ? prev.supplierBills.map((b) => (b.id === bill.id ? bill : b))
          : [bill, ...prev.supplierBills],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Supplier Bill',
        () => commitErpChangesToSql({ upsertSupplierBills: [bill], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteSupplierBill = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({
        ...prev,
        supplierBills: prev.supplierBills.filter((b) => b.id !== id),
      });
      enqueueSqlPersist('Delete Supplier Bill', () => deleteSupplierBillFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const postSupplierPaymentMulti = useCallback(
    (params: {
      supplierName: string;
      paymentDate: string;
      paymentMethod: SupplierPayment['paymentMethod'];
      transactionRef: string;
      remarks: string;
      allocations: Array<{ billId: string; amountBdt: number }>;
      advanceAmountBdt?: number;
    }) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = postSupplierPaymentAllocations(prev, params, user);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Post Supplier Payment', prev, res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    [commitEngineDiff, setState]
  );

  const addSupplierPayment = useCallback(
    (payment: SupplierPayment) => {
      const prev = stateRef.current;
      const nextPayments = [payment, ...prev.supplierPayments];
      const allocByBillId = new Map<string, number>();
      for (const p of nextPayments) {
        if (p.status !== 'Posted') continue;
        if (p.allocations && p.allocations.length > 0) {
          for (const a of p.allocations) {
            allocByBillId.set(a.billId, (allocByBillId.get(a.billId) || 0) + a.allocatedAmountBdt);
          }
        } else if (p.billId && p.billId !== 'ADVANCE') {
          allocByBillId.set(p.billId, (allocByBillId.get(p.billId) || 0) + p.paidAmountBdt);
        }
      }

      const touchedBillIds = new Set(
        payment.allocations && payment.allocations.length > 0
          ? payment.allocations.map((a) => a.billId)
          : [payment.billId]
      );

      const touchedBills: SupplierBill[] = [];
      const nextBills = prev.supplierBills.map((b) => {
        if (!touchedBillIds.has(b.id)) return b;
        const totalPaid = allocByBillId.get(b.id) || 0;
        const isPaid = totalPaid >= b.netPayableBdt - 0.5;
        const updated: SupplierBill = {
          ...b,
          amountPaidBdt: totalPaid,
          stage: isPaid ? 'Paid' : 'Partially Paid',
          paidDate: isPaid ? payment.paymentDate : b.paidDate,
        };
        touchedBills.push(updated);
        return updated;
      });

      const audit = makeAuditEntry(
        prev,
        'Supplier Payment',
        'POST_PAYMENT',
        payment.voucherNumber,
        `${payment.supplierName} · Paid ৳${payment.paidAmountBdt.toLocaleString()} via ${payment.paymentMethod}`
      );

      setState({
        ...prev,
        supplierPayments: nextPayments,
        supplierBills: nextBills,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Post Supplier Payment',
        () =>
          commitErpChangesToSql({
            upsertSupplierPayments: [payment],
            upsertSupplierBills: touchedBills.length > 0 ? touchedBills : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const reverseSupplierPayment = useCallback(
    (paymentId: string) => {
      const prev = stateRef.current;
      const target = prev.supplierPayments.find((p) => p.id === paymentId);
      if (!target) return;

      const reversedPay: SupplierPayment = { ...target, status: 'Reversed' };
      const nextPayments = prev.supplierPayments.map((p) =>
        p.id === paymentId ? reversedPay : p
      );

      const allocByBillId = new Map<string, number>();
      for (const p of nextPayments) {
        if (p.status !== 'Posted') continue;
        if (p.allocations && p.allocations.length > 0) {
          for (const a of p.allocations) {
            allocByBillId.set(a.billId, (allocByBillId.get(a.billId) || 0) + a.allocatedAmountBdt);
          }
        } else if (p.billId && p.billId !== 'ADVANCE') {
          allocByBillId.set(p.billId, (allocByBillId.get(p.billId) || 0) + p.paidAmountBdt);
        }
      }

      const touchedBillIds = new Set(
        target.allocations && target.allocations.length > 0
          ? target.allocations.map((a) => a.billId)
          : [target.billId]
      );

      const touchedBills: SupplierBill[] = [];
      const nextBills = prev.supplierBills.map((b) => {
        if (!touchedBillIds.has(b.id)) return b;
        const totalPaid = allocByBillId.get(b.id) || 0;
        const updated: SupplierBill = {
          ...b,
          amountPaidBdt: totalPaid,
          stage:
            totalPaid <= 0
              ? 'Approved'
              : totalPaid >= b.netPayableBdt - 0.5
              ? 'Paid'
              : 'Partially Paid',
        };
        touchedBills.push(updated);
        return updated;
      });

      const audit = makeAuditEntry(
        prev,
        'Supplier Payment',
        'REVERSE_PAYMENT',
        target.voucherNumber,
        `Reversed voucher ${target.voucherNumber} (৳${target.paidAmountBdt})`
      );

      setState({
        ...prev,
        supplierPayments: nextPayments,
        supplierBills: nextBills,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Reverse Supplier Payment',
        () =>
          commitErpChangesToSql({
            upsertSupplierPayments: [reversedPay],
            upsertSupplierBills: touchedBills.length > 0 ? touchedBills : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  // ==========================================================================
  // DELIVERY CHALLAN + DRAFT/FINAL + EDIT + STOCK OUT MOVEMENT + POD + RETURNS
  // ==========================================================================
  const addDeliveryChallan = useCallback(
    (challan: DeliveryChallan) => {
      const prev = stateRef.current;
      const isDraft = challan.podStatus === 'Draft';
      const enrichedChallan: DeliveryChallan = {
        ...challan,
        podStatus: challan.podStatus || 'Draft',
      };
      const nextChallans = [enrichedChallan, ...prev.deliveryChallans];

      const touchedPIs: CustomerPI[] = [];
      const nextPIs = isDraft
        ? prev.customerPIs
        : prev.customerPIs.map((pi) => {
            if (pi.id !== challan.piId && pi.piNumber !== challan.piNumber) return pi;
            const deliveredBySku = new Map<string, number>();
            for (const ch of nextChallans) {
              if (ch.piNumber !== pi.piNumber || ch.podStatus === 'Draft') continue;
              for (const l of ch.lines) {
                const netDispatched = Math.max(0, l.dispatchQty - (l.returnedQty || 0));
                deliveredBySku.set(
                  l.productCodeErp,
                  (deliveredBySku.get(l.productCodeErp) || 0) + netDispatched
                );
              }
            }
            const allLinesComplete = pi.lines.every(
              (l) => (deliveredBySku.get(l.productCodeErp) || 0) >= l.qty
            );
            const updated: CustomerPI = {
              ...pi,
              status: allLinesComplete ? 'Completed' : 'Partial Delivered',
            };
            touchedPIs.push(updated);
            return updated;
          });

      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const outMovements: StockMovement[] = isDraft
        ? []
        : challan.lines.map((l, idx) => ({
            id: `sm-out-${Date.now()}-${idx}`,
            transactionDate: challan.deliveryDate,
            warehouse: challan.warehouseName || 'Dhamrai Central Store',
            location: 'DISPATCH-BAY',
            productCode: l.productCode,
            productCodeErp: l.productCodeErp,
            piNumber: challan.piNumber,
            poNumber: 'CHALLAN-OUT',
            referenceDoc: challan.challanNo,
            transactionType: 'Customer Delivery',
            inQty: 0,
            outQty: l.dispatchQty,
            unitCostUsd: l.unitPriceUsd,
            createdBy: user?.fullName || 'Dispatch Officer',
          }));

      const totalPkts = getChallanTotalPacketQty(enrichedChallan);
      const audit = makeAuditEntry(
        prev,
        'Delivery Challan',
        isDraft ? 'CREATE_DRAFT_CHALLAN' : 'DISPATCH_CHALLAN',
        enrichedChallan.challanNo,
        encodeChallanAuditDetails({
          challanId: enrichedChallan.id,
          challanNo: enrichedChallan.challanNo,
          actionLabel: isDraft ? 'Draft Created' : 'Finalized & Dispatched',
          tone: isDraft ? 'warning' : 'success',
          note: enrichedChallan.remarks || undefined,
          changes: [
            {
              field: 'Stage',
              oldValue: '—',
              newValue: isDraft ? 'Draft Challan' : 'Finalized Challan',
              highlight: true,
            },
            {
              field: 'Dispatch Qty',
              oldValue: '—',
              newValue: `${enrichedChallan.totalDispatchQty.toLocaleString()} Pcs`,
              highlight: true,
            },
            ...(totalPkts > 0
              ? [
                  {
                    field: 'Packet Qty',
                    oldValue: '—',
                    newValue: `${totalPkts.toLocaleString()} Pkts`,
                    highlight: true,
                  },
                ]
              : []),
            {
              field: 'Vehicle / PI',
              oldValue: '—',
              newValue: `${enrichedChallan.vehicleNo} · ${enrichedChallan.piNumber}`,
            },
          ],
        })
      );

      setState({
        ...prev,
        deliveryChallans: nextChallans,
        customerPIs: nextPIs,
        stockMovements: [...outMovements, ...prev.stockMovements],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        isDraft ? 'Save Draft Delivery Challan' : 'Save Final Delivery Challan',
        () =>
          commitErpChangesToSql({
            upsertDeliveryChallans: [enrichedChallan],
            upsertCustomerPIs: touchedPIs.length > 0 ? touchedPIs : undefined,
            upsertStockMovements: outMovements.length > 0 ? outMovements : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const updateDeliveryChallan = useCallback(
    (updated: DeliveryChallan, note?: string) => {
      const prev = stateRef.current;
      const prevTarget = prev.deliveryChallans.find((c) => c.id === updated.id);
      if (!prevTarget) return;

      const isDraft = updated.podStatus === 'Draft';
      const nextChallans = prev.deliveryChallans.map((c) => (c.id === updated.id ? updated : c));

      const touchedPIs: CustomerPI[] = [];
      const nextPIs = prev.customerPIs.map((pi) => {
        if (pi.id !== updated.piId && pi.piNumber !== updated.piNumber) return pi;
        const deliveredBySku = new Map<string, number>();
        for (const ch of nextChallans) {
          if (ch.piNumber !== pi.piNumber || ch.podStatus === 'Draft') continue;
          for (const l of ch.lines) {
            const netDispatched = Math.max(0, l.dispatchQty - (l.returnedQty || 0));
            deliveredBySku.set(
              l.productCodeErp,
              (deliveredBySku.get(l.productCodeErp) || 0) + netDispatched
            );
          }
        }
        const allLinesComplete = pi.lines.every(
          (l) => (deliveredBySku.get(l.productCodeErp) || 0) >= l.qty
        );
        const anyDelivered = pi.lines.some(
          (l) => (deliveredBySku.get(l.productCodeErp) || 0) > 0
        );
        const nextStatus: CustomerPI['status'] = allLinesComplete
          ? 'Completed'
          : anyDelivered
          ? 'Partial Delivered'
          : pi.status === 'Completed' || pi.status === 'Partial Delivered'
          ? 'Approved'
          : pi.status;
        if (nextStatus === pi.status) return pi;
        const nextPi = { ...pi, status: nextStatus };
        touchedPIs.push(nextPi);
        return nextPi;
      });

      const oldOutIds = prev.stockMovements
        .filter(
          (m) =>
            m.transactionType === 'Customer Delivery' &&
            (m.referenceDoc === prevTarget.challanNo || m.referenceDoc === updated.challanNo)
        )
        .map((m) => m.id);
      const oldOutIdSet = new Set(oldOutIds);

      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const newOutMovements: StockMovement[] = isDraft
        ? []
        : updated.lines.map((l, idx) => ({
            id: `sm-out-${Date.now()}-${idx}`,
            transactionDate: updated.deliveryDate,
            warehouse: updated.warehouseName || 'Dhamrai Central Store',
            location: 'DISPATCH-BAY',
            productCode: l.productCode,
            productCodeErp: l.productCodeErp,
            piNumber: updated.piNumber,
            poNumber: 'CHALLAN-OUT',
            referenceDoc: updated.challanNo,
            transactionType: 'Customer Delivery',
            inQty: 0,
            outQty: l.dispatchQty,
            unitCostUsd: l.unitPriceUsd,
            createdBy: user?.fullName || 'Dispatch Officer',
          }));

      const nextStockMovements = [
        ...newOutMovements,
        ...prev.stockMovements.filter((m) => !oldOutIdSet.has(m.id)),
      ];

      const diffChanges = computeDeliveryChallanDiff(prevTarget, updated);
      const movedFromDraftToFinal = prevTarget.podStatus === 'Draft' && !isDraft;

      const audit = makeAuditEntry(
        prev,
        'Delivery Challan',
        movedFromDraftToFinal ? 'FINALIZE_CHALLAN' : 'EDIT_CHALLAN',
        updated.challanNo,
        encodeChallanAuditDetails({
          challanId: updated.id,
          challanNo: updated.challanNo,
          actionLabel: movedFromDraftToFinal ? 'Finalized' : 'Edited',
          tone: movedFromDraftToFinal ? 'success' : 'indigo',
          note: note || undefined,
          changes:
            diffChanges.length > 0
              ? diffChanges
              : [
                  {
                    field: 'Record Updated',
                    oldValue: 'Saved',
                    newValue: `${updated.totalDispatchQty.toLocaleString()} Pcs`,
                  },
                ],
        })
      );

      setState({
        ...prev,
        deliveryChallans: nextChallans,
        customerPIs: nextPIs,
        stockMovements: nextStockMovements,
        auditLogs: prependAudit(prev, audit),
      });

      enqueueSqlPersist(
        movedFromDraftToFinal ? 'Finalize Delivery Challan' : 'Update Delivery Challan',
        () =>
          commitErpChangesToSql({
            upsertDeliveryChallans: [updated],
            upsertCustomerPIs: touchedPIs.length > 0 ? touchedPIs : undefined,
            upsertStockMovements: newOutMovements.length > 0 ? newOutMovements : undefined,
            deleteStockMovementIds: oldOutIds.length > 0 ? oldOutIds : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const finalizeDeliveryChallan = useCallback(
    (
      challanId: string,
      params: {
        linePacketQtys: Record<string, number>;
        cartonCount?: number;
        deliveryDate?: string;
        vehicleNo?: string;
        driverName?: string;
        driverPhone?: string;
        remarks?: string;
      }
    ): { ok: boolean; error?: string; data?: DeliveryChallan } => {
      const prev = stateRef.current;
      const target = prev.deliveryChallans.find((c) => c.id === challanId);
      if (!target) {
        return { ok: false, error: 'Delivery Challan not found.' };
      }

      const nextLines = target.lines.map((l) => {
        const key = l.piLineId || l.productCodeErp;
        const pkt = Math.max(0, Math.round(Number(params.linePacketQtys[key] ?? params.linePacketQtys[l.productCodeErp] ?? l.packetQty ?? 0)));
        return {
          ...l,
          packetQty: pkt,
        };
      });

      const totalPkts = nextLines.reduce((s, l) => s + (l.packetQty || 0), 0);
      const finalCartonCount = Math.max(
        0,
        Math.round(Number(params.cartonCount ?? target.cartonCount) || 0)
      );
      if (totalPkts <= 0 && finalCartonCount <= 0) {
        return {
          ok: false,
          error: 'Please enter Packet Qty or Total Carton / Box (> 0) before printing the Final Challan.',
        };
      }

      const finalized: DeliveryChallan = {
        ...target,
        deliveryDate: params.deliveryDate || target.deliveryDate,
        vehicleNo: (params.vehicleNo || target.vehicleNo).trim().toUpperCase(),
        driverName: params.driverName !== undefined ? params.driverName.trim() : target.driverName,
        driverPhone: params.driverPhone !== undefined ? params.driverPhone.trim() : target.driverPhone,
        remarks: params.remarks !== undefined ? params.remarks.trim() : target.remarks,
        cartonCount: finalCartonCount,
        totalPacketQty: totalPkts,
        lines: nextLines,
        podStatus: target.podStatus === 'Draft' || !target.podStatus ? 'Dispatched' : target.podStatus,
      };

      const noteParts: string[] = [];
      if (finalCartonCount > 0) noteParts.push(`${finalCartonCount.toLocaleString()} Carton/Box`);
      if (totalPkts > 0) noteParts.push(`${totalPkts.toLocaleString()} Packet(s)`);
      updateDeliveryChallan(finalized, `Finalized with ${noteParts.join(' · ')}`);
      return { ok: true, data: finalized };
    },
    [updateDeliveryChallan]
  );

  const logChallanPrint = useCallback(
    (challan: DeliveryChallan, copyType: 'Draft' | 'Final') => {
      const prev = stateRef.current;
      const totalPkts = getChallanTotalPacketQty(challan);
      const audit = makeAuditEntry(
        prev,
        'Delivery Challan',
        copyType === 'Draft' ? 'PRINT_DRAFT_CHALLAN' : 'PRINT_FINAL_CHALLAN',
        challan.challanNo,
        encodeChallanAuditDetails({
          challanId: challan.id,
          challanNo: challan.challanNo,
          actionLabel: copyType === 'Draft' ? 'Draft Printed' : 'Final Printed',
          tone: copyType === 'Draft' ? 'warning' : 'success',
          changes: [
            {
              field: 'Print Copy',
              oldValue: '—',
              newValue:
                copyType === 'Draft'
                  ? `Draft Copy (${challan.totalDispatchQty.toLocaleString()} Pcs)`
                  : `Final Challan (${challan.totalDispatchQty.toLocaleString()} Pcs · ${totalPkts.toLocaleString()} Pkts)`,
            },
          ],
        })
      );
      setState({
        ...prev,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist('Log Challan Print', () => saveAuditLogToSql(audit), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const updateDeliveryPod = useCallback(
    (
      challanId: string,
      patch: { podStatus: PODStatus; podDate?: string; podReceivedBy?: string; podRemarks?: string }
    ) => {
      const prev = stateRef.current;
      const target = prev.deliveryChallans.find((c) => c.id === challanId);
      if (!target) return;
      const updatedChallan: DeliveryChallan = { ...target, ...patch };
      const audit = makeAuditEntry(
        prev,
        'Logistics & POD',
        'UPDATE_POD',
        target.challanNo,
        `POD status: ${patch.podStatus}${patch.podReceivedBy ? ` (Received by ${patch.podReceivedBy})` : ''}`
      );
      setState({
        ...prev,
        deliveryChallans: prev.deliveryChallans.map((c) =>
          c.id === challanId ? updatedChallan : c
        ),
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Update POD Status',
        () =>
          commitErpChangesToSql({
            upsertDeliveryChallans: [updatedChallan],
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const updateDeliveryPodsBatch = useCallback(
    (
      updates: Array<{
        challanId: string;
        patch: { podStatus: PODStatus; podDate?: string; podReceivedBy?: string; podRemarks?: string };
      }>,
      auditSummary?: string
    ) => {
      if (updates.length === 0) return;
      const prev = stateRef.current;
      const updateMap = new Map(updates.map((u) => [u.challanId, u.patch]));
      const touchedChallans: DeliveryChallan[] = [];
      const nextChallans = prev.deliveryChallans.map((c) => {
        const patch = updateMap.get(c.id);
        if (!patch) return c;
        const updated: DeliveryChallan = { ...c, ...patch };
        touchedChallans.push(updated);
        return updated;
      });
      if (touchedChallans.length === 0) return;

      const refs = touchedChallans
        .slice(0, 4)
        .map((c) => c.challanNo)
        .join(', ');
      const refLabel =
        touchedChallans.length > 4
          ? `${refs} +${touchedChallans.length - 4} more`
          : refs;

      const audit = makeAuditEntry(
        prev,
        'Logistics & POD',
        'UPDATE_CHALLAN_COLLECTION_PLAN',
        refLabel,
        auditSummary || `Updated receiving status / collection plan for ${touchedChallans.length} challan(s)`
      );

      setState({
        ...prev,
        deliveryChallans: nextChallans,
        auditLogs: prependAudit(prev, audit),
      });

      enqueueSqlPersist(
        'Update Challan Status & Collection Plan',
        () =>
          commitErpChangesToSql({
            upsertDeliveryChallans: touchedChallans,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const recordDeliveryReturn = useCallback(
    (challanId: string, lineReturns: Record<string, number>, remarks: string) => {
      const prev = stateRef.current;
      const target = prev.deliveryChallans.find((c) => c.id === challanId);
      if (!target) return;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const returnMovements: StockMovement[] = [];
      let totalReturnedNow = 0;

      const nextLines = target.lines.map((l) => {
        const addReturn = Math.max(
          0,
          Math.min(l.dispatchQty - (l.returnedQty || 0), lineReturns[l.piLineId] || 0)
        );
        if (addReturn > 0) {
          totalReturnedNow += addReturn;
          returnMovements.push({
            id: `sm-ret-${Date.now()}-${l.piLineId}`,
            transactionDate: new Date().toISOString().slice(0, 10),
            warehouse: target.warehouseName || 'Dhamrai Central Store',
            location: 'RETURN-BAY',
            productCode: l.productCode,
            productCodeErp: l.productCodeErp,
            piNumber: target.piNumber,
            poNumber: 'RETURN-IN',
            referenceDoc: `${target.challanNo}-RET`,
            transactionType: 'Delivery Return',
            inQty: addReturn,
            outQty: 0,
            unitCostUsd: l.unitPriceUsd,
            createdBy: user?.fullName || 'Logistics Officer',
          });
        }
        return { ...l, returnedQty: (l.returnedQty || 0) + addReturn };
      });

      if (totalReturnedNow <= 0) return;

      const updatedChallan: DeliveryChallan = {
        ...target,
        lines: nextLines,
        podStatus: 'Returned',
        podRemarks: remarks || target.podRemarks,
      };
      const nextChallans = prev.deliveryChallans.map((c) =>
        c.id === challanId ? updatedChallan : c
      );

      const touchedPIs: CustomerPI[] = [];
      const nextPIs = prev.customerPIs.map((pi) => {
        if (pi.id !== target.piId && pi.piNumber !== target.piNumber) return pi;
        const deliveredBySku = new Map<string, number>();
        for (const ch of nextChallans) {
          if (ch.piNumber !== pi.piNumber || ch.podStatus === 'Draft') continue;
          for (const l of ch.lines) {
            const net = Math.max(0, l.dispatchQty - (l.returnedQty || 0));
            deliveredBySku.set(l.productCodeErp, (deliveredBySku.get(l.productCodeErp) || 0) + net);
          }
        }
        const allDone = pi.lines.every((l) => (deliveredBySku.get(l.productCodeErp) || 0) >= l.qty);
        const anyDelivered = pi.lines.some((l) => (deliveredBySku.get(l.productCodeErp) || 0) > 0);
        const updated: CustomerPI = {
          ...pi,
          status: allDone ? 'Completed' : anyDelivered ? 'Partial Delivered' : 'In Production',
        };
        touchedPIs.push(updated);
        return updated;
      });

      const audit = makeAuditEntry(
        prev,
        'Logistics & POD',
        'DELIVERY_RETURN',
        target.challanNo,
        `Returned ${totalReturnedNow} Pcs back into ${target.warehouseName || 'Dhamrai Central Store'}`
      );

      setState({
        ...prev,
        deliveryChallans: nextChallans,
        customerPIs: nextPIs,
        stockMovements: [...returnMovements, ...prev.stockMovements],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Record Delivery Return',
        () =>
          commitErpChangesToSql({
            upsertDeliveryChallans: [updatedChallan],
            upsertCustomerPIs: touchedPIs.length > 0 ? touchedPIs : undefined,
            upsertStockMovements: returnMovements,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const deleteDeliveryChallan = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const target = prev.deliveryChallans.find((c) => c.id === id);
      const nextChallans = prev.deliveryChallans.filter((c) => c.id !== id);

      const oldOutIds = target
        ? prev.stockMovements
            .filter(
              (m) =>
                m.transactionType === 'Customer Delivery' &&
                m.referenceDoc === target.challanNo
            )
            .map((m) => m.id)
        : [];
      const oldOutSet = new Set(oldOutIds);

      const touchedPIs: CustomerPI[] = [];
      const nextPIs = target
        ? prev.customerPIs.map((pi) => {
            if (pi.id !== target.piId && pi.piNumber !== target.piNumber) return pi;
            const deliveredBySku = new Map<string, number>();
            for (const ch of nextChallans) {
              if (ch.piNumber !== pi.piNumber || ch.podStatus === 'Draft') continue;
              for (const l of ch.lines) {
                const net = Math.max(0, l.dispatchQty - (l.returnedQty || 0));
                deliveredBySku.set(
                  l.productCodeErp,
                  (deliveredBySku.get(l.productCodeErp) || 0) + net
                );
              }
            }
            const allDone = pi.lines.every((l) => (deliveredBySku.get(l.productCodeErp) || 0) >= l.qty);
            const anyDelivered = pi.lines.some((l) => (deliveredBySku.get(l.productCodeErp) || 0) > 0);
            const nextStatus: CustomerPI['status'] = allDone
              ? 'Completed'
              : anyDelivered
              ? 'Partial Delivered'
              : pi.status === 'Completed' || pi.status === 'Partial Delivered'
              ? 'Approved'
              : pi.status;
            if (nextStatus === pi.status) return pi;
            const updatedPi = { ...pi, status: nextStatus };
            touchedPIs.push(updatedPi);
            return updatedPi;
          })
        : prev.customerPIs;

      const audit = target
        ? makeAuditEntry(
            prev,
            'Delivery Challan',
            'DELETE_CHALLAN',
            target.challanNo,
            `Deleted ${target.podStatus === 'Draft' ? 'Draft ' : ''}Challan ${target.challanNo} (${target.totalDispatchQty.toLocaleString()} Pcs)`
          )
        : null;

      setState({
        ...prev,
        deliveryChallans: nextChallans,
        customerPIs: nextPIs,
        stockMovements:
          oldOutIds.length > 0
            ? prev.stockMovements.filter((m) => !oldOutSet.has(m.id))
            : prev.stockMovements,
        auditLogs: audit ? prependAudit(prev, audit) : prev.auditLogs,
      });

      if (oldOutIds.length > 0 || touchedPIs.length > 0 || audit) {
        enqueueSqlPersist(
          'Delete Delivery Challan',
          () =>
            commitErpChangesToSql({
              deleteDeliveryChallanIds: [id],
              deleteStockMovementIds: oldOutIds.length > 0 ? oldOutIds : undefined,
              upsertCustomerPIs: touchedPIs.length > 0 ? touchedPIs : undefined,
              insertAuditLogs: audit ? [audit] : undefined,
            }),
          prev
        );
      } else {
        enqueueSqlPersist('Delete Delivery Challan', () => deleteDeliveryChallanFromSql(id), prev);
      }
    },
    [enqueueSqlPersist, setState]
  );

  // ==========================================================================
  // COMMERCIAL AR (CUSTOMER INVOICES & RECEIPTS)
  // ==========================================================================
  const createCustomerInvoice = useCallback(
    (params: {
      piId: string;
      challanId?: string;
      invoiceDate: string;
      dueDate: string;
      vatTaxPct?: number;
      lineQtys: Record<string, number>;
      remarks?: string;
    }) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = createCustomerInvoiceFromPI(prev, params, user);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Create Customer Invoice', prev, res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    [commitEngineDiff, setState]
  );

  const updateCustomerInvoiceStatus = useCallback(
    (id: string, status: CustomerInvoiceStatus) => {
      const prev = stateRef.current;
      const target = prev.customerInvoices.find((i) => i.id === id);
      if (!target) return;
      const updatedInv: CustomerInvoice = { ...target, status };
      const audit = makeAuditEntry(
        prev,
        'Commercial AR',
        'UPDATE_INVOICE_STATUS',
        target.invoiceNumber,
        `${target.status} -> ${status}`
      );
      setState({
        ...prev,
        customerInvoices: prev.customerInvoices.map((i) => (i.id === id ? updatedInv : i)),
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Update Invoice Status',
        () =>
          commitErpChangesToSql({
            upsertCustomerInvoices: [updatedInv],
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const postCustomerReceiptAction = useCallback(
    (params: {
      customerName: string;
      receiptDate: string;
      paymentMethod: CustomerReceipt['paymentMethod'];
      bankReference: string;
      receivedAmountUsd: number;
      allocations: Array<{ invoiceId: string; amountUsd: number }>;
      remarks?: string;
    }) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = postCustomerReceipt(prev, params, user);
      if (res.ok && res.nextState) {
        setState(res.nextState);
        commitEngineDiff('Post Customer Receipt', prev, res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    [commitEngineDiff, setState]
  );

  const reverseCustomerReceipt = useCallback(
    (receiptId: string) => {
      const prev = stateRef.current;
      const target = prev.customerReceipts.find((r) => r.id === receiptId);
      if (!target) return;

      const reversedRec: CustomerReceipt = { ...target, status: 'Reversed' };
      const nextReceipts = prev.customerReceipts.map((r) =>
        r.id === receiptId ? reversedRec : r
      );

      const collectedByInv = new Map<string, number>();
      for (const rec of nextReceipts) {
        if (rec.status !== 'Posted') continue;
        for (const a of rec.allocations || []) {
          collectedByInv.set(
            a.invoiceId,
            (collectedByInv.get(a.invoiceId) || 0) + a.allocatedAmountUsd
          );
        }
      }

      const touched = new Set((target.allocations || []).map((a) => a.invoiceId));
      const touchedInvoices: CustomerInvoice[] = [];
      const nextInvoices = prev.customerInvoices.map((inv) => {
        if (!touched.has(inv.id)) return inv;
        const collected = collectedByInv.get(inv.id) || 0;
        const isPaid = collected >= inv.netReceivableUsd - 0.01;
        const updated: CustomerInvoice = {
          ...inv,
          collectedAmountUsd: collected,
          status: collected <= 0 ? 'Issued' : isPaid ? 'Paid' : 'Partially Paid',
        };
        touchedInvoices.push(updated);
        return updated;
      });

      const audit = makeAuditEntry(
        prev,
        'Commercial AR',
        'REVERSE_CUSTOMER_RECEIPT',
        target.receiptNumber,
        `Reversed receipt ${target.receiptNumber} ($${target.receivedAmountUsd.toFixed(2)})`
      );

      setState({
        ...prev,
        customerReceipts: nextReceipts,
        customerInvoices: nextInvoices,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Reverse Customer Receipt',
        () =>
          commitErpChangesToSql({
            upsertCustomerReceipts: [reversedRec],
            upsertCustomerInvoices: touchedInvoices.length > 0 ? touchedInvoices : undefined,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const upsertVehicle = useCallback(
    (v: VehicleMaster) => {
      const prev = stateRef.current;
      const exists = prev.vehicles.some((x) => x.id === v.id);
      setState({
        ...prev,
        vehicles: exists ? prev.vehicles.map((x) => (x.id === v.id ? v : x)) : [v, ...prev.vehicles],
      });
      enqueueSqlPersist('Save Vehicle', () => saveVehicleToSql(v), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const deleteVehicle = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      setState({ ...prev, vehicles: prev.vehicles.filter((v) => v.id !== id) });
      enqueueSqlPersist('Delete Vehicle', () => deleteVehicleFromSql(id), prev);
    },
    [enqueueSqlPersist, setState]
  );

  // ==========================================================================
  // RBAC, SETTINGS, BACKUP & SQL SERVER EXPRESS SYNC
  // ==========================================================================
  const setActiveUser = useCallback(
    (userId: string) => {
      const prev = stateRef.current;
      const target = prev.users.find((u) => u.id === userId);
      if (target && target.status === 'Inactive') {
        notify(`User "${target.fullName}" is Inactive and cannot sign in.`, 'error');
        return;
      }
      setState({ ...prev, activeUserId: userId });
      setIsAuthenticated(true);
      enqueueSqlPersist(
        'Switch Active User',
        () => saveSettingsToSql(prev.settings, userId),
        prev
      );
    },
    [enqueueSqlPersist, notify, setState]
  );

  const logout = useCallback(() => {
    setIsAuthenticated(false);
  }, []);

  const enterOpenAdminSession = useCallback(() => {
    const prev = stateRef.current;
    const openAdmin = prev.users.find(
      (u) => u.role === 'Super Admin' && u.status === 'Active' && !u.passwordHash
    );
    if (!openAdmin) {
      notify('Admin account is password protected. Please sign in with User ID and Password.', 'warning');
      return;
    }
    setState({ ...prev, activeUserId: openAdmin.id });
    setIsAuthenticated(true);
    enqueueSqlPersist(
      'Admin Open Session',
      () => saveSettingsToSql(prev.settings, openAdmin.id),
      prev
    );
    notify(`Signed in as ${openAdmin.fullName} (Admin Open Mode).`, 'info');
  }, [enqueueSqlPersist, notify, setState]);

  const authenticateAndSwitchUser = useCallback(
    async (
      identifier: string,
      password: string
    ): Promise<{ ok: boolean; error?: string; user?: ErpUser }> => {
      const cleanId = identifier.trim().toLowerCase();
      if (!cleanId) {
        return { ok: false, error: 'Please enter your User ID / Username or Email.' };
      }
      const prev = stateRef.current;
      const matched = prev.users.find(
        (u) =>
          u.email.trim().toLowerCase() === cleanId ||
          (u.username && u.username.trim().toLowerCase() === cleanId)
      );
      if (!matched) {
        return { ok: false, error: 'Invalid User ID / Email or Password.' };
      }
      if (matched.status === 'Inactive') {
        return {
          ok: false,
          error: 'This user account is deactivated. Contact your ERP Administrator.',
        };
      }

      const isOpenSuperAdmin = matched.role === 'Super Admin' && !matched.passwordHash;

      if (!isOpenSuperAdmin) {
        if (!matched.passwordHash) {
          return {
            ok: false,
            error:
              'Password is not set for this user yet. Ask your ERP Administrator to set a password first.',
          };
        }
        if (!password) {
          return { ok: false, error: 'Password is required to sign in.' };
        }
        const ok = await verifyPassword(password, matched.passwordHash);
        if (!ok) {
          return { ok: false, error: 'Invalid User ID / Email or Password.' };
        }
      }

      setState({ ...prev, activeUserId: matched.id });
      setIsAuthenticated(true);
      enqueueSqlPersist(
        'User Sign In',
        () => saveSettingsToSql(prev.settings, matched.id),
        prev
      );
      return { ok: true, user: matched };
    },
    [enqueueSqlPersist, setState]
  );

  const upsertUser = useCallback(
    (u: ErpUser) => {
      const prev = stateRef.current;
      const exists = prev.users.some((x) => x.id === u.id);
      persistUserInAccessOverlay(u);
      const audit = makeAuditEntry(
        prev,
        'User Access Control',
        exists ? 'UPDATE_USER_ACCESS' : 'CREATE_USER',
        u.username || u.email,
        `${exists ? 'Updated' : 'Created'} user ${u.fullName} (${u.role}, ${u.status})${
          u.passwordHash ? ' · Password protected' : ''
        }`
      );
      setState({
        ...prev,
        users: exists ? prev.users.map((x) => (x.id === u.id ? u : x)) : [...prev.users, u],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist('Save User', () => saveUserToSql(u), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const deleteUser = useCallback(
    (userId: string): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const target = prev.users.find((u) => u.id === userId);
      if (!target) return { ok: false, error: 'User not found.' };
      if (target.id === prev.activeUserId) {
        return { ok: false, error: 'You cannot delete the currently signed-in user.' };
      }
      const remainingSuperAdmins = prev.users.filter(
        (u) => u.id !== userId && u.role === 'Super Admin' && u.status === 'Active'
      );
      if (target.role === 'Super Admin' && remainingSuperAdmins.length === 0) {
        return {
          ok: false,
          error: 'At least one active Super Admin account must remain in the system.',
        };
      }
      removeUserFromAccessOverlay(userId);
      const audit = makeAuditEntry(
        prev,
        'User Access Control',
        'DELETE_USER',
        target.username || target.email,
        `Deleted user ${target.fullName} (${target.role})`
      );
      setState({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist('Delete User', () => deleteUserFromSql(userId), prev);
      return { ok: true };
    },
    [enqueueSqlPersist, setState]
  );

  const upsertApprovalLimit = useCallback(
    (lim: ApprovalLimitConfig) => {
      const prev = stateRef.current;
      const exists = prev.approvalLimits.some((x) => x.id === lim.id);
      setState({
        ...prev,
        approvalLimits: exists
          ? prev.approvalLimits.map((x) => (x.id === lim.id ? lim : x))
          : [...prev.approvalLimits, lim],
      });
      enqueueSqlPersist('Save Approval Limit', () => saveApprovalLimitToSql(lim), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const recordImportBatch = useCallback(
    (batch: ImportBatchRecord) => {
      const prev = stateRef.current;
      const audit = makeAuditEntry(
        prev,
        'Excel Import Center',
        'EXCEL_IMPORT',
        batch.batchCode,
        `${batch.moduleName}: +${batch.insertedRows} new, ${batch.updatedRows} updated, ${batch.errorRows} errors`
      );
      setState({
        ...prev,
        importBatches: [batch, ...prev.importBatches],
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Record Import Batch',
        () => commitErpChangesToSql({ insertImportBatches: [batch], insertAuditLogs: [audit] }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const updateSettings = useCallback(
    (settings: ErpSettings) => {
      const prev = stateRef.current;
      const resolvedTheme = savePersistedErpTheme(settings.theme);
      savePersistedCompanyLogo(settings.companyLogoDataUri);
      const nextSettings: ErpSettings = {
        ...settings,
        theme: resolvedTheme,
      };
      const audit = makeAuditEntry(
        prev,
        'Company Settings',
        'UPDATE_SETTINGS',
        'SYS-CONFIG',
        'Updated Finance & Document Settings'
      );
      applyErpThemeToDom(nextSettings);
      setState({
        ...prev,
        settings: nextSettings,
        auditLogs: prependAudit(prev, audit),
      });
      enqueueSqlPersist(
        'Save Settings',
        () =>
          commitErpChangesToSql({
            settings: nextSettings,
            activeUserId: prev.activeUserId,
            insertAuditLogs: [audit],
          }),
        prev
      );
    },
    [enqueueSqlPersist, setState]
  );

  const addCustomer = useCallback(
    (customer: CustomerMaster) => {
      const prev = stateRef.current;
      setState({
        ...prev,
        settings: {
          ...prev.settings,
          customers: [...prev.settings.customers, customer],
        },
      });
      enqueueSqlPersist('Add Customer', () => saveCustomerToSql(customer), prev);
    },
    [enqueueSqlPersist, setState]
  );

  const restoreFullBackup = useCallback(
    async (payload: ErpDatabaseState): Promise<{ ok: boolean; error?: string }> => {
      const normalized = normalizeSqlDatabaseState(payload);
      setPendingWrites((c) => c + 1);
      try {
        const res = await restoreFullBackupToSql(normalized);
        if (!res.ok) {
          notify(res.error || 'Failed to restore JSON backup to SQL Server Express.', 'error');
          if (!res.connected) {
            setDbStatus('error');
            setDbError(res.error || 'SQL Server Express is unreachable.');
          }
          return { ok: false, error: res.error };
        }
        const restored = normalizeSqlDatabaseState(res.state || normalized);
        savePersistedCompanyLogo(restored.settings.companyLogoDataUri);
        setState(restored);
        setLastSavedAt(nowTimeString());
        notify('Full JSON backup restored directly to Microsoft SQL Server Express.', 'success');
        return { ok: true };
      } finally {
        setPendingWrites((c) => Math.max(0, c - 1));
      }
    },
    [notify, setState]
  );

  const resetWorkspaceForNewCompany = useCallback(
    async (options: {
      keepMasters: boolean;
      keepPriceBook: boolean;
      nextSettings?: ErpSettings;
    }): Promise<{ ok: boolean; error?: string }> => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      if (!user || user.role !== 'Super Admin') {
        const msg = 'Only Super Admin can execute a New Company Clean Reset.';
        notify(msg, 'error');
        return { ok: false, error: msg };
      }

      const baseSettings = options.nextSettings || prev.settings;
      const auditEntry = makeAuditEntry(
        prev,
        'App Settings',
        'NEW_COMPANY_CLEAN_RESET',
        'SYS-RESET',
        `Reset all transactional records for ${baseSettings.companyName} (keepMasters=${options.keepMasters}, keepPriceBook=${options.keepPriceBook})`
      );

      const nextState: ErpDatabaseState = normalizeSqlDatabaseState({
        ...createEmptyErpState(),
        settings: {
          ...baseSettings,
          customers: options.keepMasters ? baseSettings.customers : [],
          retailers: options.keepMasters ? baseSettings.retailers : [],
        },
        users: prev.users,
        activeUserId: prev.activeUserId,
        approvalLimits: prev.approvalLimits,
        productOptions: prev.productOptions,
        artworks: options.keepMasters ? prev.artworks : [],
        retailerMasters: options.keepMasters ? prev.retailerMasters : [],
        supplierMasters: options.keepMasters ? prev.supplierMasters : [],
        warehouses: options.keepMasters ? prev.warehouses : [],
        vehicles: options.keepMasters ? prev.vehicles : [],
        priceBook: options.keepPriceBook ? prev.priceBook : [],
        auditLogs: [auditEntry],
      });

      if (import.meta.env.DEV && dbStatusRef.current === 'preview-sandbox') {
        setState(nextState);
        setLastSavedAt(nowTimeString());
        notify('Workspace cleaned for new company deployment (Dev Sandbox).', 'success');
        return { ok: true };
      }

      setPendingWrites((c) => c + 1);
      try {
        const res = await restoreFullBackupToSql(nextState);
        if (!res.ok) {
          notify(res.error || 'Failed to clean workspace in SQL Server Express.', 'error');
          return { ok: false, error: res.error };
        }
        const cleaned = normalizeSqlDatabaseState(res.state || nextState);
        savePersistedCompanyLogo(cleaned.settings.companyLogoDataUri);
        setState(cleaned);
        setLastSavedAt(nowTimeString());
        notify('Workspace cleaned and prepared for the new company!', 'success');
        return { ok: true };
      } finally {
        setPendingWrites((c) => Math.max(0, c - 1));
      }
    },
    [notify, setState]
  );

  const reloadFromSqlServer = useCallback(async () => {
    const remote = await fetchFullStateFromSql();
    if (!remote.ok || !remote.state) {
      notify(remote.error || 'Failed to reload data from Microsoft SQL Server Express.', 'error');
      if (!remote.connected) {
        setDbStatus('error');
        setDbError(remote.error || 'SQL Server Express is unreachable.');
      }
      return { ok: false, error: remote.error };
    }
    setState(normalizeSqlDatabaseState(remote.state));
    setDbStatus('connected');
    setDbError(null);
    setLastSavedAt(nowTimeString());
    notify('Reloaded live ERP data from Microsoft SQL Server Express.', 'success');
    return { ok: true };
  }, [notify, setState]);

  const retrySqlConnection = useCallback(() => connectAndLoadFromSql(), [connectAndLoadFromSql]);

  const enterDevPreviewSandbox = useCallback(async () => {
    if (!import.meta.env.DEV) return;
    const { createSeedData } = await import('../data/seedData');
    const seed = createSeedData();
    const mergedUsers = mergeUsersWithAccessOverlay(seed.users);
    const openAdmin = mergedUsers.find(
      (u) => u.role === 'Super Admin' && u.status === 'Active' && !u.passwordHash
    );
    const nextActiveId = openAdmin
      ? openAdmin.id
      : mergedUsers.some((u) => u.id === seed.activeUserId)
      ? seed.activeUserId
      : mergedUsers[0]?.id || 'usr-1';
    const persistedTheme = loadPersistedErpTheme();
    const persistedLogo = loadPersistedCompanyLogo();
    setState({
      ...seed,
      settings: {
        ...seed.settings,
        companyLogoDataUri: persistedLogo ?? seed.settings.companyLogoDataUri,
        theme: persistedTheme || resolveErpTheme(seed.settings.theme),
      },
      users: mergedUsers,
      activeUserId: nextActiveId,
    });
    setIsAuthenticated(Boolean(openAdmin));
    dbStatusRef.current = 'preview-sandbox';
    setDbStatus('preview-sandbox');
    setLastSavedAt(nowTimeString());
    notify(
      openAdmin
        ? 'Opened Dev Preview Sandbox — Admin session is open (all other users require ID & Password).'
        : 'Opened Dev Preview Sandbox — Please sign in with your User ID & Password.',
      'info'
    );
  }, [notify, setState]);

  return (
    <ErpContext.Provider
      value={{
        state,
        dbStatus,
        dbError,
        sqlHealth,
        isSaving: pendingWrites > 0,
        stockLedger,
        notifications,
        approvalRequests,
        currentUser,
        isAuthenticated,
        isAdminOpenMode,
        can,
        getPageAccess,
        canViewPage,
        canWritePage,
        setActiveModuleForPermissions,
        lastSavedAt,
        toasts,
        notify,
        dismissToast,
        logAudit,
        upsertCustomerMaster,
        deleteCustomerMaster,
        upsertRetailerMaster,
        deleteRetailerMaster,
        upsertSupplierMaster,
        deleteSupplierMaster,
        upsertWarehouse,
        deleteWarehouse,
        upsertProductOption,
        deleteProductOption,
        upsertArtwork,
        deleteArtwork,
        importArtworks,
        upsertPriceBook,
        requestPriceBookChange,
        approvePriceBookChange,
        rejectPriceBookChange,
        deletePriceBook,
        importPriceBook,
        importPriceBookBatch,
        upsertCustomerPI,
        approvePiRevision,
        rejectPiRevision,
        deleteCustomerPI,
        upsertPurchaseRequisition,
        deletePurchaseRequisition,
        upsertSupplierPO,
        requestPoChange,
        approvePoChange,
        rejectPoChange,
        deleteSupplierPO,
        autoGeneratePurchaseReqsForPI,
        autoGenerateProcurementFromPI,
        addGrnRecord,
        postGrnValidated,
        verifyPostGrn,
        deleteGrnRecord,
        upsertQualityInspection,
        addStockMovement,
        upsertStockReservation,
        upsertSupplierBill,
        deleteSupplierBill,
        addSupplierPayment,
        postSupplierPaymentMulti,
        reverseSupplierPayment,
        addDeliveryChallan,
        updateDeliveryChallan,
        finalizeDeliveryChallan,
        logChallanPrint,
        updateDeliveryPod,
        updateDeliveryPodsBatch,
        recordDeliveryReturn,
        deleteDeliveryChallan,
        upsertVehicle,
        deleteVehicle,
        createCustomerInvoice,
        updateCustomerInvoiceStatus,
        postCustomerReceiptAction,
        reverseCustomerReceipt,
        setActiveUser,
        authenticateAndSwitchUser,
        logout,
        enterOpenAdminSession,
        upsertUser,
        deleteUser,
        upsertApprovalLimit,
        recordImportBatch,
        updateSettings,
        addCustomer,
        restoreFullBackup,
        resetWorkspaceForNewCompany,
        reloadFromSqlServer,
        retrySqlConnection,
        enterDevPreviewSandbox,
      }}
    >
      {children}
    </ErpContext.Provider>
  );
};

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
