import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createSeedData } from '../data/seedData';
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
  ErpDatabaseState,
  ErpNotification,
  ErpSettings,
  ErpUser,
  GrnRecord,
  GrnVerificationStatus,
  ImportBatchRecord,
  PODStatus,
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
} from '../utils/calculations';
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
  fetchFullStateFromSql,
  fetchSqlHealth,
  pushFullStateToSql,
} from '../services/sqlApiClient';

const STORAGE_KEY = 'mainetti_tla_erp_v1';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface ErpContextValue {
  state: ErpDatabaseState;
  stockLedger: StockLedgerRow[];
  notifications: ErpNotification[];
  currentUser: ErpUser;
  can: (action: PermissionAction) => boolean;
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
  upsertPriceBook: (item: PriceBookItem) => void;
  deletePriceBook: (id: string) => void;
  importPriceBook: (items: PriceBookItem[]) => void;
  importPriceBookBatch: (params: {
    items: PriceBookItem[];
    mode: 'skip' | 'update';
    sourceLabel: string;
    errorCount?: number;
  }) => { inserted: number; updated: number; skipped: number; createdMastersCount: number };

  // Sales & PI
  upsertCustomerPI: (pi: CustomerPI) => void;
  deleteCustomerPI: (id: string) => void;

  // Procurement
  upsertPurchaseRequisition: (pr: PurchaseRequisition) => void;
  deletePurchaseRequisition: (id: string) => void;
  upsertSupplierPO: (po: SupplierPO) => void;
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
  updateDeliveryPod: (
    challanId: string,
    patch: { podStatus: PODStatus; podDate?: string; podReceivedBy?: string; podRemarks?: string }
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
  upsertUser: (u: ErpUser) => void;
  upsertApprovalLimit: (lim: ApprovalLimitConfig) => void;
  recordImportBatch: (batch: ImportBatchRecord) => void;

  // Settings & Master Backup
  updateSettings: (settings: ErpSettings) => void;
  addCustomer: (customer: CustomerMaster) => void;
  restoreFullBackup: (payload: ErpDatabaseState) => void;
  resetToSeedData: () => void;
  syncNowToSqlServer: () => Promise<{ ok: boolean; error?: string }>;
  reloadFromSqlServer: () => Promise<{ ok: boolean; error?: string }>;
}

const ErpContext = createContext<ErpContextValue | null>(null);

function hydrateDatabaseState(
  parsed: Partial<ErpDatabaseState>,
  seed: ErpDatabaseState
): ErpDatabaseState {
  const rawSettings = (parsed.settings || {}) as Partial<ErpSettings>;
  const rawCustomers = Array.isArray(rawSettings.customers)
    ? rawSettings.customers
    : seed.settings.customers;

  const hydratedCustomers: CustomerMaster[] = rawCustomers.map((c, idx) => {
    const seedMatch = seed.settings.customers.find(
      (sc) => sc.id === c.id || sc.name.toLowerCase() === (c.name || '').toLowerCase()
    );
    return {
      id: c.id || `cust-${idx + 1}`,
      customerCode:
        c.customerCode ||
        seedMatch?.customerCode ||
        `CUS-${String(idx + 1).padStart(4, '0')}`,
      name: c.name || seedMatch?.name || `Customer ${idx + 1}`,
      billingAddress: c.billingAddress || seedMatch?.billingAddress || 'Dhaka, Bangladesh',
      deliveryAddress: c.deliveryAddress || seedMatch?.deliveryAddress || c.billingAddress || 'Dhaka, Bangladesh',
      city: c.city || seedMatch?.city || 'Dhaka',
      contactPerson: c.contactPerson ?? seedMatch?.contactPerson ?? 'Merchandising Dept',
      phone: c.phone ?? seedMatch?.phone ?? '',
      email: c.email ?? seedMatch?.email ?? '',
      tinNo: c.tinNo ?? seedMatch?.tinNo ?? '',
      binNo: c.binNo ?? seedMatch?.binNo ?? 'N/A',
      paymentTerms:
        c.paymentTerms ||
        seedMatch?.paymentTerms ||
        'LC at 30 Days Sight from Delivery Date',
      creditLimitUsd:
        typeof c.creditLimitUsd === 'number' && Number.isFinite(c.creditLimitUsd)
          ? c.creditLimitUsd
          : seedMatch?.creditLimitUsd ?? 50000,
      currency: c.currency || seedMatch?.currency || 'USD',
      status: c.status || seedMatch?.status || 'Active',
      remarks: c.remarks ?? seedMatch?.remarks,
      isDemo: c.isDemo ?? seedMatch?.isDemo,
    };
  });

  const hydratedSettings: ErpSettings = {
    ...seed.settings,
    ...rawSettings,
    documentNumbers: {
      ...seed.settings.documentNumbers,
      ...(rawSettings.documentNumbers || {}),
    },
    customers: hydratedCustomers,
  };

  const hydratedArtworks: ArtworkItem[] = (
    Array.isArray(parsed.artworks) ? parsed.artworks : seed.artworks
  ).map((a) => ({
    ...a,
    revision: a.revision || 'Rev 1.0',
    workflowStatus: a.workflowStatus || 'Approved',
    effectiveDate: a.effectiveDate || (a.updatedAt ? a.updatedAt.slice(0, 10) : '2026-01-01'),
  }));

  const hydratedPriceBook: PriceBookItem[] = (
    Array.isArray(parsed.priceBook) ? parsed.priceBook : seed.priceBook
  ).map((p) => ({
    ...p,
    taxMode: p.taxMode || 'Inclusive',
    tdsRatePct:
      typeof p.tdsRatePct === 'number' && Number.isFinite(p.tdsRatePct)
        ? p.tdsRatePct
        : hydratedSettings.defaultTdsRatePct,
    vdsRatePct:
      typeof p.vdsRatePct === 'number' && Number.isFinite(p.vdsRatePct)
        ? p.vdsRatePct
        : hydratedSettings.defaultVdsRatePct,
    effectiveFrom: p.effectiveFrom || '2026-01-01',
    effectiveTo: p.effectiveTo || '2026-12-31',
  }));

  const hydratedBills: SupplierBill[] = (
    Array.isArray(parsed.supplierBills) ? parsed.supplierBills : seed.supplierBills
  ).map((b) => ({
    ...b,
    amountPaidBdt:
      typeof b.amountPaidBdt === 'number' && Number.isFinite(b.amountPaidBdt)
        ? b.amountPaidBdt
        : b.stage === 'Paid'
        ? b.netPayableBdt
        : 0,
  }));

  const hydratedProductOptions =
    Array.isArray(parsed.productOptions) && parsed.productOptions.length > 0
      ? parsed.productOptions
      : seed.productOptions;

  const hydratedRetailerMasters = Array.isArray(parsed.retailerMasters)
    ? parsed.retailerMasters
    : seed.retailerMasters;

  const hydratedSupplierMasters = Array.isArray(parsed.supplierMasters)
    ? parsed.supplierMasters
    : seed.supplierMasters;

  const missingFromHydration = buildMissingMastersForImport({
    items: hydratedPriceBook,
    existingSuppliers: hydratedSupplierMasters,
    existingRetailers: hydratedRetailerMasters,
    existingOptions: hydratedProductOptions,
    existingArtworks: hydratedArtworks,
    defaultCustomer: hydratedCustomers[0]?.name || '',
  });

  const syncedRetailerMasters = [...missingFromHydration.newRetailers, ...hydratedRetailerMasters];
  const syncedRetailerNames = Array.from(
    new Set([
      ...(hydratedSettings.retailers || []),
      ...syncedRetailerMasters.filter((m) => m.status === 'Active').map((m) => m.name),
    ])
  );

  return {
    artworks: [...missingFromHydration.newArtworks, ...hydratedArtworks],
    priceBook: hydratedPriceBook,
    productOptions: [...missingFromHydration.newOptions, ...hydratedProductOptions],
    retailerMasters: syncedRetailerMasters,
    supplierMasters: [...missingFromHydration.newSuppliers, ...hydratedSupplierMasters],
    warehouses: Array.isArray(parsed.warehouses) ? parsed.warehouses : seed.warehouses,
    customerPIs: Array.isArray(parsed.customerPIs) ? parsed.customerPIs : seed.customerPIs,
    purchaseRequisitions: Array.isArray(parsed.purchaseRequisitions)
      ? parsed.purchaseRequisitions
      : seed.purchaseRequisitions,
    supplierPOs: Array.isArray(parsed.supplierPOs) ? parsed.supplierPOs : seed.supplierPOs,
    grnStock: Array.isArray(parsed.grnStock) ? parsed.grnStock : seed.grnStock,
    qualityInspections: Array.isArray(parsed.qualityInspections)
      ? parsed.qualityInspections
      : seed.qualityInspections,
    stockMovements: Array.isArray(parsed.stockMovements)
      ? parsed.stockMovements
      : seed.stockMovements,
    stockReservations: Array.isArray(parsed.stockReservations)
      ? parsed.stockReservations
      : seed.stockReservations,
    supplierBills: hydratedBills,
    supplierPayments: Array.isArray(parsed.supplierPayments)
      ? parsed.supplierPayments
      : seed.supplierPayments,
    deliveryChallans: Array.isArray(parsed.deliveryChallans)
      ? parsed.deliveryChallans
      : seed.deliveryChallans,
    customerInvoices: Array.isArray(parsed.customerInvoices)
      ? parsed.customerInvoices
      : seed.customerInvoices,
    customerReceipts: Array.isArray(parsed.customerReceipts)
      ? parsed.customerReceipts
      : seed.customerReceipts,
    vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : seed.vehicles,
    users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : seed.users,
    activeUserId: parsed.activeUserId || seed.activeUserId,
    approvalLimits: Array.isArray(parsed.approvalLimits)
      ? parsed.approvalLimits
      : seed.approvalLimits,
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : seed.auditLogs,
    importBatches: Array.isArray(parsed.importBatches) ? parsed.importBatches : seed.importBatches,
    settings: {
      ...hydratedSettings,
      retailers: syncedRetailerNames,
    },
  };
}

function loadInitialState(): ErpDatabaseState {
  const seed = createSeedData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<ErpDatabaseState>;
    return hydrateDatabaseState(parsed, seed);
  } catch {
    return seed;
  }
}

export const ErpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setRawState] = useState<ErpDatabaseState>(loadInitialState);
  const stateRef = useRef<ErpDatabaseState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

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
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const sqlConnectedRef = useRef<boolean>(false);
  const skipNextSqlPushRef = useRef<boolean>(false);
  const sqlSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // On initial mount: check if local SQL Server Express is connected via Express backend.
  // If connected & populated, hydrate state from SQL Server; if fresh & empty, seed SQL Server.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const health = await fetchSqlHealth();
      if (cancelled || !health?.connected) {
        sqlConnectedRef.current = false;
        return;
      }
      sqlConnectedRef.current = true;
      const remote = await fetchFullStateFromSql();
      if (cancelled || !remote.connected) return;
      if (remote.empty || !remote.state) {
        await pushFullStateToSql(stateRef.current);
      } else {
        skipNextSqlPushRef.current = true;
        setState(hydrateDatabaseState(remote.state, createSeedData()));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setState]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setLastSavedAt(
        new Date().toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch {
      notify('Browser storage quota reached. Export a JSON backup.', 'error');
    }

    if (!sqlConnectedRef.current) return;
    if (skipNextSqlPushRef.current) {
      skipNextSqlPushRef.current = false;
      return;
    }

    if (sqlSyncTimerRef.current) {
      clearTimeout(sqlSyncTimerRef.current);
    }
    sqlSyncTimerRef.current = setTimeout(() => {
      void pushFullStateToSql(stateRef.current);
    }, 700);

    return () => {
      if (sqlSyncTimerRef.current) {
        clearTimeout(sqlSyncTimerRef.current);
      }
    };
  }, [state, notify]);

  const currentUser = useMemo<ErpUser>(() => {
    return (
      state.users.find((u) => u.id === state.activeUserId) ||
      state.users[0] || {
        id: 'usr-1',
        fullName: 'Sofiqul Islam',
        email: 'sofiquldata@gmail.com',
        department: 'Administration',
        role: 'Super Admin',
        status: 'Active',
      }
    );
  }, [state.users, state.activeUserId]);

  const can = useCallback(
    (action: PermissionAction) => hasRolePermission(currentUser.role, action),
    [currentUser.role]
  );

  const appendAudit = (
    prev: ErpDatabaseState,
    module: string,
    action: string,
    documentRef: string,
    details: string
  ): AuditLogEntry[] => {
    const user =
      prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      userName: user?.fullName || 'System User',
      userRole: user?.role || 'Super Admin',
      module,
      action,
      documentRef,
      details,
    };
    return [entry, ...(prev.auditLogs || [])].slice(0, 250);
  };

  const logAudit = useCallback(
    (module: string, action: string, documentRef: string, details: string) => {
      setState((prev) => ({
        ...prev,
        auditLogs: appendAudit(prev, module, action, documentRef, details),
      }));
    },
    []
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

  const notifications = useMemo(
    () => buildErpNotifications(state, stockLedger),
    [state, stockLedger]
  );

  // Master Data CRUD
  const upsertCustomerMaster = useCallback((c: CustomerMaster) => {
    setState((prev) => {
      const exists = prev.settings.customers.some((x) => x.id === c.id);
      const customers = exists
        ? prev.settings.customers.map((x) => (x.id === c.id ? c : x))
        : [c, ...prev.settings.customers];
      return {
        ...prev,
        settings: { ...prev.settings, customers },
        auditLogs: appendAudit(
          prev,
          'Customer Master',
          exists ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER',
          c.customerCode,
          `${c.name} (${c.city})`
        ),
      };
    });
  }, []);

  const deleteCustomerMaster = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.settings.customers.find((c) => c.id === id);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          customers: prev.settings.customers.filter((c) => c.id !== id),
        },
        auditLogs: appendAudit(
          prev,
          'Customer Master',
          'DELETE_CUSTOMER',
          target?.customerCode || id,
          `Removed ${target?.name || id}`
        ),
      };
    });
  }, []);

  const upsertRetailerMaster = useCallback((r: RetailerMaster) => {
    setState((prev) => {
      const exists = prev.retailerMasters.some((x) => x.id === r.id);
      const retailerMasters = exists
        ? prev.retailerMasters.map((x) => (x.id === r.id ? r : x))
        : [r, ...prev.retailerMasters];
      const retailers = Array.from(
        new Set([...retailerMasters.filter((m) => m.status === 'Active').map((m) => m.name)])
      );
      return {
        ...prev,
        retailerMasters,
        settings: { ...prev.settings, retailers },
        auditLogs: appendAudit(
          prev,
          'Retailer Master',
          exists ? 'UPDATE_RETAILER' : 'CREATE_RETAILER',
          r.retailerCode,
          `${r.name} (${r.country})`
        ),
      };
    });
  }, []);

  const deleteRetailerMaster = useCallback((id: string) => {
    setState((prev) => {
      const retailerMasters = prev.retailerMasters.filter((r) => r.id !== id);
      const retailers = retailerMasters.filter((m) => m.status === 'Active').map((m) => m.name);
      return {
        ...prev,
        retailerMasters,
        settings: { ...prev.settings, retailers },
      };
    });
  }, []);

  const upsertSupplierMaster = useCallback((s: SupplierMaster) => {
    setState((prev) => {
      const exists = prev.supplierMasters.some((x) => x.id === s.id);
      const supplierMasters = exists
        ? prev.supplierMasters.map((x) => (x.id === s.id ? s : x))
        : [s, ...prev.supplierMasters];
      const normName = s.name.trim().toUpperCase();
      const nextContact = s.contactPerson?.trim();
      const supplierPOs = nextContact
        ? prev.supplierPOs.map((po) =>
            po.supplierName.trim().toUpperCase() === normName
              ? { ...po, supplierContact: nextContact }
              : po
          )
        : prev.supplierPOs;
      const priceBook = nextContact
        ? prev.priceBook.map((pb) =>
            pb.supplierName.trim().toUpperCase() === normName
              ? { ...pb, contactPerson: nextContact }
              : pb
          )
        : prev.priceBook;
      return {
        ...prev,
        supplierMasters,
        supplierPOs,
        priceBook,
        auditLogs: appendAudit(
          prev,
          'Supplier Master',
          exists ? 'UPDATE_SUPPLIER' : 'CREATE_SUPPLIER',
          s.supplierCode,
          `${s.name} · Contact: ${s.contactPerson} (${s.approvalStatus})`
        ),
      };
    });
  }, []);

  const deleteSupplierMaster = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      supplierMasters: prev.supplierMasters.filter((s) => s.id !== id),
    }));
  }, []);

  const upsertWarehouse = useCallback((w: WarehouseMaster) => {
    setState((prev) => {
      const exists = prev.warehouses.some((x) => x.id === w.id);
      const warehouses = exists
        ? prev.warehouses.map((x) => (x.id === w.id ? w : x))
        : [w, ...prev.warehouses];
      return { ...prev, warehouses };
    });
  }, []);

  const deleteWarehouse = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      warehouses: prev.warehouses.filter((w) => w.id !== id),
    }));
  }, []);

  const upsertProductOption = useCallback((opt: ProductOptionMaster) => {
    setState((prev) => {
      const exists = prev.productOptions.some((x) => x.id === opt.id);
      const productOptions = exists
        ? prev.productOptions.map((x) => (x.id === opt.id ? opt : x))
        : [opt, ...prev.productOptions];
      return {
        ...prev,
        productOptions,
        auditLogs: appendAudit(
          prev,
          'Product Options Master',
          exists ? 'UPDATE_OPTION' : 'CREATE_OPTION',
          opt.code,
          `${opt.category}: ${opt.name} (${opt.status})`
        ),
      };
    });
  }, []);

  const deleteProductOption = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.productOptions.find((x) => x.id === id);
      return {
        ...prev,
        productOptions: prev.productOptions.filter((x) => x.id !== id),
        auditLogs: appendAudit(
          prev,
          'Product Options Master',
          'DELETE_OPTION',
          target?.code || id,
          `Removed ${target?.category || 'Option'}: ${target?.name || id}`
        ),
      };
    });
  }, []);

  // Artwork CRUD
  const upsertArtwork = useCallback((item: ArtworkItem) => {
    setState((prev) => {
      const exists = prev.artworks.some((a) => a.id === item.id);
      return {
        ...prev,
        artworks: exists
          ? prev.artworks.map((a) => (a.id === item.id ? item : a))
          : [item, ...prev.artworks],
        auditLogs: appendAudit(
          prev,
          'Artwork Master',
          exists ? 'UPDATE_ARTWORK' : 'CREATE_ARTWORK',
          item.artworkCode,
          `${item.productCodeErp} (${item.workflowStatus})`
        ),
      };
    });
  }, []);

  const deleteArtwork = useCallback((id: string) => {
    setState((prev) => ({ ...prev, artworks: prev.artworks.filter((a) => a.id !== id) }));
  }, []);

  const importArtworks = useCallback((items: ArtworkItem[]) => {
    setState((prev) => ({
      ...prev,
      artworks: [...items, ...prev.artworks],
      auditLogs: appendAudit(
        prev,
        'Excel Import',
        'IMPORT_ARTWORKS',
        `BATCH-${items.length}`,
        `Imported ${items.length} artwork records`
      ),
    }));
  }, []);

  // Price Book CRUD
  const upsertPriceBook = useCallback((item: PriceBookItem) => {
    setState((prev) => {
      const exists = prev.priceBook.some((p) => p.id === item.id);
      const newArtworks = buildMissingArtworksFromPriceBook({
        items: [item],
        existingArtworks: prev.artworks,
        existingRetailers: prev.retailerMasters,
        existingOptions: prev.productOptions,
        defaultCustomer: prev.settings.customers[0]?.name || '',
      });
      return {
        ...prev,
        artworks:
          newArtworks.length > 0 ? [...newArtworks, ...prev.artworks] : prev.artworks,
        priceBook: exists
          ? prev.priceBook.map((p) => (p.id === item.id ? item : p))
          : [item, ...prev.priceBook],
        auditLogs: appendAudit(
          prev,
          'Price Book',
          exists ? 'UPDATE_PRICE' : 'CREATE_PRICE',
          item.productCode,
          `${item.supplierName} · Net $${item.netPoUnitPriceUsd.toFixed(5)}${
            newArtworks.length > 0 ? ` · Synced ${newArtworks[0].artworkCode} to Product Master` : ''
          }`
        ),
      };
    });
  }, []);

  const deletePriceBook = useCallback((id: string) => {
    setState((prev) => ({ ...prev, priceBook: prev.priceBook.filter((p) => p.id !== id) }));
  }, []);

  const importPriceBook = useCallback((items: PriceBookItem[]) => {
    setState((prev) => {
      const newArtworks = buildMissingArtworksFromPriceBook({
        items,
        existingArtworks: prev.artworks,
        existingRetailers: prev.retailerMasters,
        existingOptions: prev.productOptions,
        defaultCustomer: prev.settings.customers[0]?.name || '',
      });
      return {
        ...prev,
        artworks:
          newArtworks.length > 0 ? [...newArtworks, ...prev.artworks] : prev.artworks,
        priceBook: [...items, ...prev.priceBook],
        auditLogs: appendAudit(
          prev,
          'Excel Import',
          'IMPORT_PRICEBOOK',
          `BATCH-${items.length}`,
          `Imported ${items.length} price book entries (+${newArtworks.length} Product Master synced)`
        ),
      };
    });
  }, []);

  const importPriceBookBatch = useCallback(
    (params: {
      items: PriceBookItem[];
      mode: 'skip' | 'update';
      sourceLabel: string;
      errorCount?: number;
    }) => {
      const summary = { inserted: 0, updated: 0, skipped: 0, createdMastersCount: 0 };
      const keyOf = (p: { supplierName: string; productCode: string; retailer: string }) =>
        `${p.supplierName.trim().toUpperCase()}__${p.productCode.trim().toUpperCase()}__${p.retailer
          .trim()
          .toUpperCase()}`;

      setState((prev) => {
        const nextPb = [...prev.priceBook];
        const indexByKey = new Map<string, number>();
        nextPb.forEach((p, idx) => indexByKey.set(keyOf(p), idx));

        const committedItems: PriceBookItem[] = [];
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
              nextPb[existingIdx] = merged;
              committedItems.push(merged);
              summary.updated++;
            } else {
              summary.skipped++;
            }
          } else {
            nextPb.unshift(incoming);
            indexByKey.set(k, 0);
            committedItems.push(incoming);
            summary.inserted++;
            // Re-index shifted positions after unshift
            nextPb.forEach((p, idx) => indexByKey.set(keyOf(p), idx));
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

        return {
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
          auditLogs: appendAudit(
            prev,
            'Price Book Shortcut Import',
            'IMPORT_PRICEBOOK_BATCH',
            batch.batchCode,
            `${params.sourceLabel}: +${summary.inserted} new, ${summary.updated} updated, ${summary.skipped} skipped, +${summary.createdMastersCount} auto-masters`
          ),
        };
      });

      return summary;
    },
    []
  );

  // Customer PI CRUD
  const upsertCustomerPI = useCallback((pi: CustomerPI) => {
    setState((prev) => {
      const exists = prev.customerPIs.some((p) => p.id === pi.id);
      return {
        ...prev,
        customerPIs: exists
          ? prev.customerPIs.map((p) => (p.id === pi.id ? pi : p))
          : [pi, ...prev.customerPIs],
        auditLogs: appendAudit(
          prev,
          'Customer PI',
          exists ? 'UPDATE_PI' : 'CREATE_PI',
          pi.piNumber,
          `${pi.customerName} · $${pi.grandTotalAmountUsd.toFixed(2)} (${pi.status})`
        ),
      };
    });
  }, []);

  const deleteCustomerPI = useCallback((id: string) => {
    setState((prev) => ({ ...prev, customerPIs: prev.customerPIs.filter((p) => p.id !== id) }));
  }, []);

  // Purchase Requisitions
  const upsertPurchaseRequisition = useCallback((pr: PurchaseRequisition) => {
    setState((prev) => {
      const exists = prev.purchaseRequisitions.some((x) => x.id === pr.id);
      return {
        ...prev,
        purchaseRequisitions: exists
          ? prev.purchaseRequisitions.map((x) => (x.id === pr.id ? pr : x))
          : [pr, ...prev.purchaseRequisitions],
        auditLogs: appendAudit(
          prev,
          'Purchase Requisition',
          exists ? 'UPDATE_PR' : 'CREATE_PR',
          pr.prNumber,
          `${pr.productCode} · Req ${pr.requiredPurchaseQty} Pcs (${pr.approvalStatus})`
        ),
      };
    });
  }, []);

  const deletePurchaseRequisition = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      purchaseRequisitions: prev.purchaseRequisitions.filter((x) => x.id !== id),
    }));
  }, []);

  // Supplier PO CRUD
  const upsertSupplierPO = useCallback((po: SupplierPO) => {
    setState((prev) => {
      const exists = prev.supplierPOs.some((p) => p.id === po.id);
      const nextPOs = exists
        ? prev.supplierPOs.map((p) => (p.id === po.id ? po : p))
        : [po, ...prev.supplierPOs];
      const nextPIs = prev.customerPIs.map((pi) =>
        pi.id === po.piId && (pi.status === 'Open' || pi.status === 'Approved')
          ? { ...pi, status: 'In Production' as const }
          : pi
      );
      const nextPRs = po.prNumber
        ? prev.purchaseRequisitions.map((pr) =>
            pr.prNumber === po.prNumber
              ? { ...pr, approvalStatus: 'Converted to PO' as const, linkedPoNumber: po.poNumber }
              : pr
          )
        : prev.purchaseRequisitions;
      return {
        ...prev,
        supplierPOs: nextPOs,
        customerPIs: nextPIs,
        purchaseRequisitions: nextPRs,
        auditLogs: appendAudit(
          prev,
          'Supplier PO',
          exists ? 'UPDATE_PO' : 'ISSUE_PO',
          po.poNumber,
          `${po.supplierName} · $${po.totalAmountUsd.toFixed(2)} (${po.status})`
        ),
      };
    });
  }, []);

  const deleteSupplierPO = useCallback((id: string) => {
    setState((prev) => ({ ...prev, supplierPOs: prev.supplierPOs.filter((p) => p.id !== id) }));
  }, []);

  const autoGeneratePurchaseReqsForPI = useCallback(
    (piId: string) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = generatePurchaseReqsFromPI(prev, piId, user);
      if (res.ok && res.nextState) {
        stateRef.current = res.nextState;
        setState(res.nextState);
      }
      return {
        ok: res.ok,
        error: res.error,
        createdCount: res.data?.length || 0,
      };
    },
    []
  );

  const autoGenerateProcurementFromPI = useCallback(
    (
      piId: string,
      options?: { expectedDeliveryDate?: string; checkStockNetting?: boolean }
    ) => {
      const prev = stateRef.current;
      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const res = generateSupplierGroupedPOsFromPI(prev, piId, user, options);
      if (res.ok && res.nextState) {
        stateRef.current = res.nextState;
        setState(res.nextState);
      }
      return {
        ok: res.ok,
        error: res.error,
        createdPOs: res.data?.createdPOs,
        createdPRs: res.data?.createdPRs,
      };
    },
    []
  );

  // GRN + Quality Inspection + Stock Movement Ledger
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
        stateRef.current = res.nextState;
        setState(res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    []
  );

  const verifyPostGrn = useCallback((grnId: string) => {
    const prev = stateRef.current;
    const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
    const res = verifyAndPostPendingGrn(prev, grnId, user);
    if (res.ok && res.nextState) {
      stateRef.current = res.nextState;
      setState(res.nextState);
    }
    return { ok: res.ok, error: res.error };
  }, []);

  const addGrnRecord = useCallback((grn: GrnRecord) => {
    setState((prev) => {
      const isVerified = grn.verificationStatus !== 'Pending Verification' && grn.verificationStatus !== 'Rejected';
      const nextGrns = [grn, ...prev.grnStock];
      const linkedPo = prev.supplierPOs.find((p) => p.id === grn.poId);

      const nextPOs = isVerified
        ? prev.supplierPOs.map((po) => {
            if (po.id !== grn.poId) return po;
            const acceptedByLine = new Map<string, number>();
            for (const g of nextGrns) {
              if (g.poId !== po.id || g.verificationStatus === 'Pending Verification' || g.verificationStatus === 'Rejected') continue;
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
            return { ...po, status: newStatus };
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
          l.rejectedQty + (l.damageQty || 0) > 0
            ? `CLM-${Date.now().toString().slice(-4)}`
            : '',
        createdAt: new Date().toISOString(),
      }));

      return {
        ...prev,
        grnStock: nextGrns,
        supplierPOs: nextPOs,
        stockMovements: [...newMovements, ...prev.stockMovements],
        qualityInspections: [...newInspections, ...prev.qualityInspections],
        auditLogs: appendAudit(
          prev,
          'GRN & Store',
          'RECORD_GRN',
          grn.grnNumber,
          `${grn.poNumber} · Accepted ${grn.totalAcceptedQty} Pcs, Rejected ${grn.totalRejectedQty} Pcs`
        ),
      };
    });
  }, []);

  const deleteGrnRecord = useCallback((id: string) => {
    setState((prev) => ({ ...prev, grnStock: prev.grnStock.filter((g) => g.id !== id) }));
  }, []);

  const upsertQualityInspection = useCallback((qi: QualityInspection) => {
    setState((prev) => {
      const exists = prev.qualityInspections.some((x) => x.id === qi.id);
      return {
        ...prev,
        qualityInspections: exists
          ? prev.qualityInspections.map((x) => (x.id === qi.id ? qi : x))
          : [qi, ...prev.qualityInspections],
      };
    });
  }, []);

  const addStockMovement = useCallback((mv: StockMovement) => {
    setState((prev) => ({
      ...prev,
      stockMovements: [mv, ...prev.stockMovements],
      auditLogs: appendAudit(
        prev,
        'Inventory Ledger',
        mv.transactionType.toUpperCase(),
        mv.referenceDoc,
        `${mv.productCode} · In: ${mv.inQty} / Out: ${mv.outQty} (${mv.warehouse})`
      ),
    }));
  }, []);

  const upsertStockReservation = useCallback((res: StockReservation) => {
    setState((prev) => {
      const exists = prev.stockReservations.some((x) => x.id === res.id);
      return {
        ...prev,
        stockReservations: exists
          ? prev.stockReservations.map((x) => (x.id === res.id ? res : x))
          : [res, ...prev.stockReservations],
      };
    });
  }, []);

  // Supplier Bills & Payments
  const upsertSupplierBill = useCallback((bill: SupplierBill) => {
    setState((prev) => {
      const exists = prev.supplierBills.some((b) => b.id === bill.id);
      return {
        ...prev,
        supplierBills: exists
          ? prev.supplierBills.map((b) => (b.id === bill.id ? bill : b))
          : [bill, ...prev.supplierBills],
        auditLogs: appendAudit(
          prev,
          'Accounts Payable',
          exists ? 'UPDATE_BILL' : 'CREATE_BILL',
          bill.billRefNo,
          `${bill.supplierName} · Net ৳${Math.round(bill.netPayableBdt)} (${bill.stage})`
        ),
      };
    });
  }, []);

  const deleteSupplierBill = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      supplierBills: prev.supplierBills.filter((b) => b.id !== id),
    }));
  }, []);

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
        stateRef.current = res.nextState;
        setState(res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    []
  );

  const addSupplierPayment = useCallback((payment: SupplierPayment) => {
    setState((prev) => {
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

      const nextBills = prev.supplierBills.map((b) => {
        if (!touchedBillIds.has(b.id)) return b;
        const totalPaid = allocByBillId.get(b.id) || 0;
        const isPaid = totalPaid >= b.netPayableBdt - 0.5;
        return {
          ...b,
          amountPaidBdt: totalPaid,
          stage: isPaid ? ('Paid' as const) : ('Partially Paid' as const),
          paidDate: isPaid ? payment.paymentDate : b.paidDate,
        };
      });
      return {
        ...prev,
        supplierPayments: nextPayments,
        supplierBills: nextBills,
        auditLogs: appendAudit(
          prev,
          'Supplier Payment',
          'POST_PAYMENT',
          payment.voucherNumber,
          `${payment.supplierName} · Paid ৳${payment.paidAmountBdt.toLocaleString()} via ${payment.paymentMethod}`
        ),
      };
    });
  }, []);

  const reverseSupplierPayment = useCallback((paymentId: string) => {
    setState((prev) => {
      const target = prev.supplierPayments.find((p) => p.id === paymentId);
      if (!target) return prev;
      const nextPayments = prev.supplierPayments.map((p) =>
        p.id === paymentId ? { ...p, status: 'Reversed' as const } : p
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
      const nextBills = prev.supplierBills.map((b) => {
        if (!touchedBillIds.has(b.id)) return b;
        const totalPaid = allocByBillId.get(b.id) || 0;
        return {
          ...b,
          amountPaidBdt: totalPaid,
          stage:
            totalPaid <= 0
              ? ('Approved' as const)
              : totalPaid >= b.netPayableBdt - 0.5
              ? ('Paid' as const)
              : ('Partially Paid' as const),
        };
      });
      return {
        ...prev,
        supplierPayments: nextPayments,
        supplierBills: nextBills,
        auditLogs: appendAudit(
          prev,
          'Supplier Payment',
          'REVERSE_PAYMENT',
          target.voucherNumber,
          `Reversed voucher ${target.voucherNumber} (৳${target.paidAmountBdt})`
        ),
      };
    });
  }, []);

  // Delivery Challan + Stock Out Movement + POD + Returns
  const addDeliveryChallan = useCallback((challan: DeliveryChallan) => {
    setState((prev) => {
      const enrichedChallan: DeliveryChallan = {
        ...challan,
        podStatus: challan.podStatus || 'Dispatched',
      };
      const nextChallans = [enrichedChallan, ...prev.deliveryChallans];
      const nextPIs = prev.customerPIs.map((pi) => {
        if (pi.id !== challan.piId && pi.piNumber !== challan.piNumber) return pi;
        const deliveredBySku = new Map<string, number>();
        for (const ch of nextChallans) {
          if (ch.piNumber !== pi.piNumber) continue;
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
        return {
          ...pi,
          status: allLinesComplete ? ('Completed' as const) : ('Partial Delivered' as const),
        };
      });

      const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
      const outMovements: StockMovement[] = challan.lines.map((l, idx) => ({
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

      return {
        ...prev,
        deliveryChallans: nextChallans,
        customerPIs: nextPIs,
        stockMovements: [...outMovements, ...prev.stockMovements],
        auditLogs: appendAudit(
          prev,
          'Delivery Challan',
          'DISPATCH_CHALLAN',
          challan.challanNo,
          `${challan.customerName} · ${challan.totalDispatchQty} Pcs · Van ${challan.vehicleNo}`
        ),
      };
    });
  }, []);

  const updateDeliveryPod = useCallback(
    (
      challanId: string,
      patch: { podStatus: PODStatus; podDate?: string; podReceivedBy?: string; podRemarks?: string }
    ) => {
      setState((prev) => {
        const target = prev.deliveryChallans.find((c) => c.id === challanId);
        if (!target) return prev;
        const nextChallans = prev.deliveryChallans.map((c) =>
          c.id === challanId ? { ...c, ...patch } : c
        );
        return {
          ...prev,
          deliveryChallans: nextChallans,
          auditLogs: appendAudit(
            prev,
            'Logistics & POD',
            'UPDATE_POD',
            target.challanNo,
            `POD status: ${patch.podStatus}${patch.podReceivedBy ? ` (Received by ${patch.podReceivedBy})` : ''}`
          ),
        };
      });
    },
    []
  );

  const recordDeliveryReturn = useCallback(
    (challanId: string, lineReturns: Record<string, number>, remarks: string) => {
      setState((prev) => {
        const target = prev.deliveryChallans.find((c) => c.id === challanId);
        if (!target) return prev;
        const user = prev.users.find((u) => u.id === prev.activeUserId) || prev.users[0];
        const returnMovements: StockMovement[] = [];
        let totalReturnedNow = 0;

        const nextLines = target.lines.map((l) => {
          const addReturn = Math.max(0, Math.min(l.dispatchQty - (l.returnedQty || 0), lineReturns[l.piLineId] || 0));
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

        if (totalReturnedNow <= 0) return prev;

        const nextChallans = prev.deliveryChallans.map((c) =>
          c.id === challanId
            ? {
                ...c,
                lines: nextLines,
                podStatus: 'Returned' as const,
                podRemarks: remarks || c.podRemarks,
              }
            : c
        );

        const nextPIs = prev.customerPIs.map((pi) => {
          if (pi.id !== target.piId && pi.piNumber !== target.piNumber) return pi;
          const deliveredBySku = new Map<string, number>();
          for (const ch of nextChallans) {
            if (ch.piNumber !== pi.piNumber) continue;
            for (const l of ch.lines) {
              const net = Math.max(0, l.dispatchQty - (l.returnedQty || 0));
              deliveredBySku.set(l.productCodeErp, (deliveredBySku.get(l.productCodeErp) || 0) + net);
            }
          }
          const allDone = pi.lines.every((l) => (deliveredBySku.get(l.productCodeErp) || 0) >= l.qty);
          const anyDelivered = pi.lines.some((l) => (deliveredBySku.get(l.productCodeErp) || 0) > 0);
          return {
            ...pi,
            status: allDone
              ? ('Completed' as const)
              : anyDelivered
              ? ('Partial Delivered' as const)
              : ('In Production' as const),
          };
        });

        return {
          ...prev,
          deliveryChallans: nextChallans,
          customerPIs: nextPIs,
          stockMovements: [...returnMovements, ...prev.stockMovements],
          auditLogs: appendAudit(
            prev,
            'Logistics & POD',
            'DELIVERY_RETURN',
            target.challanNo,
            `Returned ${totalReturnedNow} Pcs back into ${target.warehouseName || 'Dhamrai Central Store'}`
          ),
        };
      });
    },
    []
  );

  const deleteDeliveryChallan = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      deliveryChallans: prev.deliveryChallans.filter((c) => c.id !== id),
    }));
  }, []);

  // Commercial AR (Customer Invoices & Receipts)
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
        stateRef.current = res.nextState;
        setState(res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    []
  );

  const updateCustomerInvoiceStatus = useCallback(
    (id: string, status: CustomerInvoiceStatus) => {
      setState((prev) => {
        const target = prev.customerInvoices.find((i) => i.id === id);
        if (!target) return prev;
        return {
          ...prev,
          customerInvoices: prev.customerInvoices.map((i) =>
            i.id === id ? { ...i, status } : i
          ),
          auditLogs: appendAudit(
            prev,
            'Commercial AR',
            'UPDATE_INVOICE_STATUS',
            target.invoiceNumber,
            `${target.status} -> ${status}`
          ),
        };
      });
    },
    []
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
        stateRef.current = res.nextState;
        setState(res.nextState);
      }
      return { ok: res.ok, error: res.error, data: res.data };
    },
    []
  );

  const reverseCustomerReceipt = useCallback((receiptId: string) => {
    setState((prev) => {
      const target = prev.customerReceipts.find((r) => r.id === receiptId);
      if (!target) return prev;
      const nextReceipts = prev.customerReceipts.map((r) =>
        r.id === receiptId ? { ...r, status: 'Reversed' as const } : r
      );
      const collectedByInv = new Map<string, number>();
      for (const rec of nextReceipts) {
        if (rec.status !== 'Posted') continue;
        for (const a of rec.allocations || []) {
          collectedByInv.set(a.invoiceId, (collectedByInv.get(a.invoiceId) || 0) + a.allocatedAmountUsd);
        }
      }
      const touched = new Set((target.allocations || []).map((a) => a.invoiceId));
      const nextInvoices = prev.customerInvoices.map((inv) => {
        if (!touched.has(inv.id)) return inv;
        const collected = collectedByInv.get(inv.id) || 0;
        const isPaid = collected >= inv.netReceivableUsd - 0.01;
        return {
          ...inv,
          collectedAmountUsd: collected,
          status:
            collected <= 0
              ? ('Issued' as const)
              : isPaid
              ? ('Paid' as const)
              : ('Partially Paid' as const),
        };
      });
      return {
        ...prev,
        customerReceipts: nextReceipts,
        customerInvoices: nextInvoices,
        auditLogs: appendAudit(
          prev,
          'Commercial AR',
          'REVERSE_CUSTOMER_RECEIPT',
          target.receiptNumber,
          `Reversed receipt ${target.receiptNumber} ($${target.receivedAmountUsd.toFixed(2)})`
        ),
      };
    });
  }, []);

  const upsertVehicle = useCallback((v: VehicleMaster) => {
    setState((prev) => {
      const exists = prev.vehicles.some((x) => x.id === v.id);
      return {
        ...prev,
        vehicles: exists ? prev.vehicles.map((x) => (x.id === v.id ? v : x)) : [v, ...prev.vehicles],
      };
    });
  }, []);

  const deleteVehicle = useCallback((id: string) => {
    setState((prev) => ({ ...prev, vehicles: prev.vehicles.filter((v) => v.id !== id) }));
  }, []);

  // RBAC & Admin
  const setActiveUser = useCallback((userId: string) => {
    setState((prev) => ({ ...prev, activeUserId: userId }));
  }, []);

  const upsertUser = useCallback((u: ErpUser) => {
    setState((prev) => {
      const exists = prev.users.some((x) => x.id === u.id);
      return {
        ...prev,
        users: exists ? prev.users.map((x) => (x.id === u.id ? u : x)) : [...prev.users, u],
      };
    });
  }, []);

  const upsertApprovalLimit = useCallback((lim: ApprovalLimitConfig) => {
    setState((prev) => {
      const exists = prev.approvalLimits.some((x) => x.id === lim.id);
      return {
        ...prev,
        approvalLimits: exists
          ? prev.approvalLimits.map((x) => (x.id === lim.id ? lim : x))
          : [...prev.approvalLimits, lim],
      };
    });
  }, []);

  const recordImportBatch = useCallback((batch: ImportBatchRecord) => {
    setState((prev) => ({
      ...prev,
      importBatches: [batch, ...prev.importBatches],
      auditLogs: appendAudit(
        prev,
        'Excel Import Center',
        'EXCEL_IMPORT',
        batch.batchCode,
        `${batch.moduleName}: +${batch.insertedRows} new, ${batch.updatedRows} updated, ${batch.errorRows} errors`
      ),
    }));
  }, []);

  const updateSettings = useCallback((settings: ErpSettings) => {
    setState((prev) => ({
      ...prev,
      settings,
      auditLogs: appendAudit(
        prev,
        'Company Settings',
        'UPDATE_SETTINGS',
        'SYS-CONFIG',
        `Updated Finance & Document Settings`
      ),
    }));
  }, []);

  const addCustomer = useCallback((customer: CustomerMaster) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        customers: [...prev.settings.customers, customer],
      },
    }));
  }, []);

  const restoreFullBackup = useCallback(
    (payload: ErpDatabaseState) => {
      setState(hydrateDatabaseState(payload, createSeedData()));
      notify('Full JSON backup restored to Local DB.', 'success');
    },
    [notify]
  );

  const resetToSeedData = useCallback(() => {
    const seed = createSeedData();
    setState(seed);
    notify('Database reset to Mainetti TLA DEMO seed data.', 'info');
  }, [notify, setState]);

  const syncNowToSqlServer = useCallback(async () => {
    const res = await pushFullStateToSql(stateRef.current);
    if (res.ok) {
      sqlConnectedRef.current = true;
      notify('All 40 ERP tables synced to SQL Server Express successfully.', 'success');
    } else {
      notify(res.error || 'SQL Server Express sync failed. Check .env and SQL service.', 'error');
    }
    return res;
  }, [notify]);

  const reloadFromSqlServer = useCallback(async () => {
    const remote = await fetchFullStateFromSql();
    if (!remote.connected) {
      notify(remote.error || 'SQL Server Express is not connected.', 'error');
      return { ok: false, error: remote.error };
    }
    if (remote.empty || !remote.state) {
      notify('SQL Server Express tables are empty. Use Push to SQL Server to initialize them.', 'warning');
      return { ok: false, error: 'Database is empty' };
    }
    sqlConnectedRef.current = true;
    skipNextSqlPushRef.current = true;
    setState(hydrateDatabaseState(remote.state, createSeedData()));
    notify('Reloaded live ERP data from SQL Server Express.', 'success');
    return { ok: true };
  }, [notify, setState]);

  return (
    <ErpContext.Provider
      value={{
        state,
        stockLedger,
        notifications,
        currentUser,
        can,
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
        deletePriceBook,
        importPriceBook,
        importPriceBookBatch,
        upsertCustomerPI,
        deleteCustomerPI,
        upsertPurchaseRequisition,
        deletePurchaseRequisition,
        upsertSupplierPO,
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
        updateDeliveryPod,
        recordDeliveryReturn,
        deleteDeliveryChallan,
        upsertVehicle,
        deleteVehicle,
        createCustomerInvoice,
        updateCustomerInvoiceStatus,
        postCustomerReceiptAction,
        reverseCustomerReceipt,
        setActiveUser,
        upsertUser,
        upsertApprovalLimit,
        recordImportBatch,
        updateSettings,
        addCustomer,
        restoreFullBackup,
        resetToSeedData,
        syncNowToSqlServer,
        reloadFromSqlServer,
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
