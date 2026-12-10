import {
  ApprovalLimitConfig,
  ArtworkItem,
  AuditLogEntry,
  CustomerInvoice,
  CustomerMaster,
  CustomerPI,
  CustomerReceipt,
  DeliveryChallan,
  ErpDatabaseState,
  ErpSettings,
  ErpUser,
  GrnRecord,
  ImportBatchRecord,
  PriceBookItem,
  ProductOptionMaster,
  PurchaseRequisition,
  QualityInspection,
  RetailerMaster,
  StockMovement,
  StockReservation,
  SupplierBill,
  SupplierMaster,
  SupplierPO,
  SupplierPayment,
  VehicleMaster,
  WarehouseMaster,
} from '../types/erp';

export type SqlErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNREACHABLE'
  | 'SCHEMA_MISSING'
  | 'DUPLICATE_KEY'
  | 'CONSTRAINT_VIOLATION'
  | 'PI_LOCKED'
  | 'PI_APPROVAL_REQUIRED'
  | 'DB_ERROR'
  | 'NETWORK_ERROR';

export interface SqlHealthResponse {
  ok: boolean;
  configured: boolean;
  connected: boolean;
  storageMode: 'sqlserver';
  server: string;
  database: string;
  configSource?: 'env' | 'machine-store' | 'none';
  autoMigrated?: boolean;
  appliedScripts?: string[];
  message: string;
  tableCount: number;
  errorCode?: SqlErrorCode;
}

export interface LocalDbConfigInfo {
  ok: boolean;
  localMode: boolean;
  configured: boolean;
  configSource: 'env' | 'machine-store' | 'none';
  machineConfigPath?: string;
  server: string;
  instance: string;
  port: string;
  database: string;
  user: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
  hasPassword: boolean;
}

export async function fetchLocalDbConfig(): Promise<LocalDbConfigInfo | null> {
  try {
    const res = await fetch('/api/db-config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as LocalDbConfigInfo;
  } catch {
    return null;
  }
}

export async function saveAndAutoMigrateDbConfig(payload: {
  server: string;
  instance: string;
  port: string;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
}): Promise<{ ok: boolean; error?: string; health?: SqlHealthResponse }> {
  try {
    const res = await fetch('/api/db-config/test-and-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      health?: SqlHealthResponse;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      error: data.error,
      health: data.health,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error while saving SQL config.',
    };
  }
}

export interface SqlTableSummaryRow {
  TableName: string;
  TotalRows: number;
}

export interface SqlMutationResult {
  ok: boolean;
  connected: boolean;
  savedAt?: string;
  errorCode?: SqlErrorCode;
  error?: string;
}

export interface ErpChangeSet {
  settings?: ErpSettings;
  activeUserId?: string;
  upsertCustomers?: CustomerMaster[];
  deleteCustomerIds?: string[];
  upsertRetailers?: RetailerMaster[];
  deleteRetailerIds?: string[];
  upsertSuppliers?: SupplierMaster[];
  deleteSupplierIds?: string[];
  upsertWarehouses?: WarehouseMaster[];
  deleteWarehouseIds?: string[];
  upsertVehicles?: VehicleMaster[];
  deleteVehicleIds?: string[];
  upsertProductOptions?: ProductOptionMaster[];
  deleteProductOptionIds?: string[];
  upsertArtworks?: ArtworkItem[];
  deleteArtworkIds?: string[];
  upsertPriceBooks?: PriceBookItem[];
  deletePriceBookIds?: string[];
  upsertCustomerPIs?: CustomerPI[];
  deleteCustomerPIIds?: string[];
  upsertPurchaseRequisitions?: PurchaseRequisition[];
  deletePurchaseRequisitionIds?: string[];
  upsertSupplierPOs?: SupplierPO[];
  deleteSupplierPOIds?: string[];
  upsertGrnRecords?: GrnRecord[];
  deleteGrnRecordIds?: string[];
  upsertQualityInspections?: QualityInspection[];
  upsertStockMovements?: StockMovement[];
  deleteStockMovementIds?: string[];
  upsertStockReservations?: StockReservation[];
  upsertDeliveryChallans?: DeliveryChallan[];
  deleteDeliveryChallanIds?: string[];
  upsertSupplierBills?: SupplierBill[];
  deleteSupplierBillIds?: string[];
  upsertSupplierPayments?: SupplierPayment[];
  upsertCustomerInvoices?: CustomerInvoice[];
  upsertCustomerReceipts?: CustomerReceipt[];
  upsertUsers?: ErpUser[];
  upsertApprovalLimits?: ApprovalLimitConfig[];
  insertAuditLogs?: AuditLogEntry[];
  insertImportBatches?: ImportBatchRecord[];
}

async function apiRequest(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  body?: unknown
): Promise<SqlMutationResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      connected?: boolean;
      savedAt?: string;
      restoredAt?: string;
      errorCode?: SqlErrorCode;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        connected: res.status !== 503 && data.connected !== false,
        errorCode: data.errorCode || (res.status === 503 ? 'UNREACHABLE' : 'DB_ERROR'),
        error: data.error || `SQL Server API request failed (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      connected: true,
      savedAt: data.savedAt || data.restoredAt || new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      connected: false,
      errorCode: 'NETWORK_ERROR',
      error:
        err instanceof Error
          ? `Backend API unreachable: ${err.message}`
          : 'Backend API server is unreachable.',
    };
  }
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchSqlHealth(): Promise<SqlHealthResponse> {
  try {
    const res = await fetchWithTimeout(
      '/api/health',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      8000
    );
    const data = (await res.json().catch(() => null)) as SqlHealthResponse | null;
    if (data && typeof data === 'object' && typeof data.connected === 'boolean') {
      return data;
    }
    return {
      ok: false,
      configured: false,
      connected: false,
      storageMode: 'sqlserver',
      server: 'Unknown',
      database: 'MainettiTlaErp',
      tableCount: 0,
      errorCode: 'UNREACHABLE',
      message: `Unexpected health response from ERP backend (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: false,
      connected: false,
      storageMode: 'sqlserver',
      server: 'Unknown',
      database: 'MainettiTlaErp',
      tableCount: 0,
      errorCode: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? `Cannot reach ERP backend server: ${err.message}`
          : 'Cannot reach ERP backend server.',
    };
  }
}

export async function fetchFullStateFromSql(): Promise<{
  ok: boolean;
  connected: boolean;
  state: ErpDatabaseState | null;
  errorCode?: SqlErrorCode;
  error?: string;
}> {
  try {
    const res = await fetchWithTimeout(
      '/api/erp/state',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      15000
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      connected?: boolean;
      state?: ErpDatabaseState;
      errorCode?: SqlErrorCode;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.state) {
      return {
        ok: false,
        connected: res.status !== 503 && data.connected !== false,
        state: null,
        errorCode: data.errorCode || (res.status === 503 ? 'UNREACHABLE' : 'DB_ERROR'),
        error: data.error || `Failed to load ERP data from SQL Server (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      connected: true,
      state: data.state,
    };
  } catch (err) {
    return {
      ok: false,
      connected: false,
      state: null,
      errorCode: 'NETWORK_ERROR',
      error:
        err instanceof Error
          ? `Cannot reach ERP backend server: ${err.message}`
          : 'Cannot reach ERP backend server.',
    };
  }
}

export async function commitErpChangesToSql(changes: ErpChangeSet): Promise<SqlMutationResult> {
  return apiRequest('/api/erp/transactions/commit', 'POST', changes);
}

export async function restoreFullBackupToSql(payload: ErpDatabaseState): Promise<{
  ok: boolean;
  connected: boolean;
  state?: ErpDatabaseState;
  error?: string;
}> {
  try {
    const res = await fetch('/api/erp/backup/restore', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      connected?: boolean;
      state?: ErpDatabaseState;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        connected: res.status !== 503 && data.connected !== false,
        error: data.error || `SQL Server restore failed (HTTP ${res.status}).`,
      };
    }
    return { ok: true, connected: true, state: data.state };
  } catch (err) {
    return {
      ok: false,
      connected: false,
      error: err instanceof Error ? err.message : 'Network error during SQL restore.',
    };
  }
}

// ============================================================================
// INDIVIDUAL MASTER DATA REST CLIENT METHODS
// ============================================================================
export const saveCustomerToSql = (c: CustomerMaster) =>
  apiRequest('/api/erp/masters/customers', 'POST', c);
export const deleteCustomerFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/customers/${encodeURIComponent(id)}`, 'DELETE');

export const saveRetailerToSql = (r: RetailerMaster) =>
  apiRequest('/api/erp/masters/retailers', 'POST', r);
export const deleteRetailerFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/retailers/${encodeURIComponent(id)}`, 'DELETE');

export const saveSupplierToSql = (s: SupplierMaster) =>
  apiRequest('/api/erp/masters/suppliers', 'POST', s);
export const deleteSupplierFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/suppliers/${encodeURIComponent(id)}`, 'DELETE');

export const saveWarehouseToSql = (w: WarehouseMaster) =>
  apiRequest('/api/erp/masters/warehouses', 'POST', w);
export const deleteWarehouseFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/warehouses/${encodeURIComponent(id)}`, 'DELETE');

export const saveVehicleToSql = (v: VehicleMaster) =>
  apiRequest('/api/erp/masters/vehicles', 'POST', v);
export const deleteVehicleFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/vehicles/${encodeURIComponent(id)}`, 'DELETE');

export const saveProductOptionToSql = (opt: ProductOptionMaster) =>
  apiRequest('/api/erp/masters/product-options', 'POST', opt);
export const deleteProductOptionFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/product-options/${encodeURIComponent(id)}`, 'DELETE');

export const saveArtworkToSql = (a: ArtworkItem) =>
  apiRequest('/api/erp/masters/products', 'POST', a);
export const deleteArtworkFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/products/${encodeURIComponent(id)}`, 'DELETE');

export const savePriceBookToSql = (p: PriceBookItem) =>
  apiRequest('/api/erp/masters/price-book', 'POST', p);
export const deletePriceBookFromSql = (id: string) =>
  apiRequest(`/api/erp/masters/price-book/${encodeURIComponent(id)}`, 'DELETE');

// ============================================================================
// INDIVIDUAL TRANSACTIONAL & SYSTEM REST CLIENT METHODS
// ============================================================================
export const saveCustomerPIToSql = (pi: CustomerPI) => apiRequest('/api/erp/pis', 'POST', pi);
export const deleteCustomerPIFromSql = (id: string) =>
  apiRequest(`/api/erp/pis/${encodeURIComponent(id)}`, 'DELETE');

export const savePurchaseReqToSql = (pr: PurchaseRequisition) =>
  apiRequest('/api/erp/prs', 'POST', pr);
export const deletePurchaseReqFromSql = (id: string) =>
  apiRequest(`/api/erp/prs/${encodeURIComponent(id)}`, 'DELETE');

export const saveSupplierPOToSql = (po: SupplierPO) => apiRequest('/api/erp/pos', 'POST', po);
export const deleteSupplierPOFromSql = (id: string) =>
  apiRequest(`/api/erp/pos/${encodeURIComponent(id)}`, 'DELETE');

export const saveGrnToSql = (g: GrnRecord) => apiRequest('/api/erp/grns', 'POST', g);
export const deleteGrnFromSql = (id: string) =>
  apiRequest(`/api/erp/grns/${encodeURIComponent(id)}`, 'DELETE');

export const saveQualityInspectionToSql = (q: QualityInspection) =>
  apiRequest('/api/erp/qc', 'POST', q);

export const saveStockMovementToSql = (sm: StockMovement) =>
  apiRequest('/api/erp/stock/movements', 'POST', sm);

export const saveStockReservationToSql = (sr: StockReservation) =>
  apiRequest('/api/erp/stock/reservations', 'POST', sr);

export const saveDeliveryChallanToSql = (ch: DeliveryChallan) =>
  apiRequest('/api/erp/challans', 'POST', ch);
export const deleteDeliveryChallanFromSql = (id: string) =>
  apiRequest(`/api/erp/challans/${encodeURIComponent(id)}`, 'DELETE');

export const saveSupplierBillToSql = (b: SupplierBill) =>
  apiRequest('/api/erp/supplier-bills', 'POST', b);
export const deleteSupplierBillFromSql = (id: string) =>
  apiRequest(`/api/erp/supplier-bills/${encodeURIComponent(id)}`, 'DELETE');

export const saveSupplierPaymentToSql = (pay: SupplierPayment) =>
  apiRequest('/api/erp/supplier-payments', 'POST', pay);

export const saveCustomerInvoiceToSql = (inv: CustomerInvoice) =>
  apiRequest('/api/erp/customer-invoices', 'POST', inv);

export const saveCustomerReceiptToSql = (rec: CustomerReceipt) =>
  apiRequest('/api/erp/customer-receipts', 'POST', rec);

export const saveSettingsToSql = (settings: ErpSettings, activeUserId: string) =>
  apiRequest('/api/erp/settings', 'PUT', { settings, activeUserId });

export const saveUserToSql = (u: ErpUser) => apiRequest('/api/erp/users', 'POST', u);
export const deleteUserFromSql = (id: string) =>
  apiRequest(`/api/erp/users/${encodeURIComponent(id)}`, 'DELETE');

export const saveApprovalLimitToSql = (lim: ApprovalLimitConfig) =>
  apiRequest('/api/erp/approval-limits', 'POST', lim);

export const saveAuditLogToSql = (log: AuditLogEntry) =>
  apiRequest('/api/erp/audit-logs', 'POST', log);

export const saveImportBatchToSql = (batch: ImportBatchRecord) =>
  apiRequest('/api/erp/import-batches', 'POST', batch);

// ============================================================================
// SQL SERVER REPORTING & TABLE AUDIT
// ============================================================================
export async function fetchSqlTableSummary(): Promise<{
  ok: boolean;
  data: SqlTableSummaryRow[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/erp/reports/table-summary', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      data?: SqlTableSummaryRow[];
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, data: [], error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, data: data.data || [] };
  } catch (err) {
    return {
      ok: false,
      data: [],
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
