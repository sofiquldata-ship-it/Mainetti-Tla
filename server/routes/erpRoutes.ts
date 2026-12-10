import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { ErpDatabaseState } from '../../src/types/erp.ts';
import {
  checkSqlHealth,
  getSqlPool,
  isSqlServerConfigured,
  testSaveAndMigrateSqlConfig,
} from '../db/sqlServer.ts';
import { getMachineConfigFilePath, resolveEffectiveSqlEnv } from '../db/sqlConfigStore.ts';
import {
  deleteCustomerInSql,
  deletePriceBookInSql,
  deleteProductArtworkInSql,
  deleteProductOptionInSql,
  deleteRetailerInSql,
  deleteSupplierInSql,
  deleteVehicleInSql,
  deleteWarehouseInSql,
  getDailyDeliveryReportFromSql,
  getPiTraceabilityReportFromSql,
  getSqlTableSummary,
  getStockLedgerReportFromSql,
  loadFullErpStateFromSql,
  saveFullErpStateToSql,
  upsertCustomerInSql,
  upsertPriceBookInSql,
  upsertProductArtworkInSql,
  upsertProductOptionInSql,
  upsertRetailerInSql,
  upsertSupplierInSql,
  upsertVehicleInSql,
  upsertWarehouseInSql,
} from '../repositories/erpRepository.ts';
import type { ErpChangeSet } from '../repositories/erpTransactionRepository.ts';
import {
  commitErpChangesInSql,
  deleteCustomerPIInSql,
  deleteDeliveryChallanInSql,
  deleteGrnRecordInSql,
  deletePurchaseRequisitionInSql,
  deleteSupplierBillInSql,
  deleteSupplierPOInSql,
  insertAuditLogInSql,
  insertImportBatchInSql,
  upsertApprovalLimitInSql,
  upsertCompanySettingsInSql,
  upsertCustomerInvoiceInSql,
  upsertCustomerPIInSql,
  upsertCustomerReceiptInSql,
  upsertDeliveryChallanInSql,
  upsertGrnRecordInSql,
  upsertPurchaseRequisitionInSql,
  upsertQualityInspectionInSql,
  upsertStockMovementInSql,
  upsertStockReservationInSql,
  upsertSupplierBillInSql,
  upsertSupplierPOInSql,
  upsertSupplierPaymentInSql,
  deleteUserInSql,
  upsertUserInSql,
} from '../repositories/erpTransactionRepository.ts';

export const erpRouter = express.Router();

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.trim().length > 0 && id.length <= 64;
}

interface SqlErrorLike {
  code?: string;
  errorCode?: string;
  status?: number;
  number?: number;
  message?: string;
}

function classifySqlError(err: unknown): {
  status: number;
  errorCode: string;
  message: string;
} {
  const sqlErr = (err && typeof err === 'object' ? err : {}) as SqlErrorLike;
  console.error('[Mainetti ERP API SQL Error]', err);

  if (
    sqlErr.errorCode === 'PI_LOCKED' ||
    sqlErr.errorCode === 'PI_APPROVAL_REQUIRED' ||
    sqlErr.errorCode === 'PRICE_APPROVAL_REQUIRED' ||
    sqlErr.errorCode === 'PO_APPROVAL_REQUIRED'
  ) {
    return {
      status: sqlErr.status || 409,
      errorCode: sqlErr.errorCode,
      message:
        sqlErr.message ||
        'Modification is blocked by ERP lifecycle lock or approval rules.',
    };
  }

  if (sqlErr.code === 'NOT_CONFIGURED') {
    return {
      status: 503,
      errorCode: 'NOT_CONFIGURED',
      message:
        'Microsoft SQL Server Express is not configured. Check DB_SERVER, DB_NAME, DB_USER, and DB_PASSWORD in .env.',
    };
  }

  const connectionCodes = new Set([
    'ESOCKET',
    'ELOGIN',
    'ETIMEOUT',
    'ECONNCLOSED',
    'ECONNREFUSED',
    'ENOTFOUND',
    'EINSTLOOKUP',
    'ENOTOPEN',
  ]);
  if (sqlErr.code && connectionCodes.has(sqlErr.code)) {
    return {
      status: 503,
      errorCode: 'UNREACHABLE',
      message:
        'Cannot connect to Microsoft SQL Server Express. Ensure the SQL Server Express service is running and reachable.',
    };
  }

  // SQL Server error numbers: 208 (invalid object / missing table), 2627/2601 (duplicate key), 547 (FK/check)
  if (sqlErr.number === 208) {
    return {
      status: 503,
      errorCode: 'SCHEMA_MISSING',
      message:
        'Required ERP tables were not found in SQL Server Express. Execute scripts 01–05 in /database/.',
    };
  }
  if (sqlErr.number === 2627 || sqlErr.number === 2601) {
    return {
      status: 409,
      errorCode: 'DUPLICATE_KEY',
      message: 'A record with the same unique code or document number already exists in SQL Server.',
    };
  }
  if (sqlErr.number === 547) {
    return {
      status: 409,
      errorCode: 'CONSTRAINT_VIOLATION',
      message: 'Operation blocked by a database integrity rule or linked record.',
    };
  }

  return {
    status: 500,
    errorCode: 'DB_ERROR',
    message: 'Database operation failed on SQL Server Express. Check server logs for details.',
  };
}

function handleSqlError(res: Response, err: unknown): void {
  const { status, errorCode, message } = classifySqlError(err);
  res.status(status).json({
    ok: false,
    connected: status !== 503,
    errorCode,
    error: message,
  });
}

function requireSqlConfigured(_req: Request, res: Response, next: NextFunction): void {
  if (!isSqlServerConfigured()) {
    res.status(503).json({
      ok: false,
      connected: false,
      errorCode: 'NOT_CONFIGURED',
      error:
        'Microsoft SQL Server Express is not configured. Set DB_SERVER, DB_NAME, DB_USER, and DB_PASSWORD in .env.',
    });
    return;
  }
  next();
}

function isLocalMachineRequest(req: Request): boolean {
  const host = (req.hostname || '').toLowerCase();
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return false;
  const remote = (req.socket?.remoteAddress || req.ip || '').replace(/^::ffff:/, '');
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const isLocalIp = remote === '127.0.0.1' || remote === '::1' || remote === '';
  return isLocalHost && isLocalIp;
}

// ----------------------------------------------------------------------------
// 1. HEALTH & LOCAL SQL SERVER SETUP ENDPOINTS
// ----------------------------------------------------------------------------
erpRouter.get('/health', async (_req: Request, res: Response) => {
  const status = await checkSqlHealth();
  res.status(status.connected ? 200 : 503).json({
    ok: status.connected,
    ...status,
  });
});

erpRouter.get('/db-config', (req: Request, res: Response) => {
  const cfg = resolveEffectiveSqlEnv();
  res.json({
    ok: true,
    localMode: isLocalMachineRequest(req),
    configured: cfg.configured,
    configSource: cfg.configSource,
    machineConfigPath: isLocalMachineRequest(req) ? getMachineConfigFilePath() : undefined,
    server: cfg.server,
    instance: cfg.instance,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    encrypt: cfg.encrypt,
    trustServerCertificate: cfg.trustServerCertificate,
    hasPassword: Boolean(cfg.password),
  });
});

erpRouter.post('/db-config/test-and-save', async (req: Request, res: Response) => {
  if (!isLocalMachineRequest(req)) {
    res.status(403).json({
      ok: false,
      error:
        'Local SQL Server configuration API is only enabled when running directly on localhost.',
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const current = resolveEffectiveSqlEnv();
  const server = typeof body.server === 'string' ? body.server.trim() : current.server;
  const instance = typeof body.instance === 'string' ? body.instance.trim() : current.instance;
  const port = typeof body.port === 'string' ? body.port.trim() : current.port;
  const database = typeof body.database === 'string' ? body.database.trim() : current.database;
  const user = typeof body.user === 'string' ? body.user.trim() : current.user;
  const rawPassword = typeof body.password === 'string' ? body.password : '';
  const password = rawPassword || current.password;
  const encrypt =
    typeof body.encrypt === 'boolean' ? body.encrypt : current.encrypt;
  const trustServerCertificate =
    typeof body.trustServerCertificate === 'boolean'
      ? body.trustServerCertificate
      : current.trustServerCertificate;

  if (!server || !database || !user || !password) {
    res.status(400).json({
      ok: false,
      error: 'Server, Database Name, SQL Username, and Password are required.',
    });
    return;
  }

  const result = await testSaveAndMigrateSqlConfig({
    server,
    instance,
    port,
    database,
    user,
    password,
    encrypt,
    trustServerCertificate,
  });

  res.status(result.ok ? 200 : 400).json(result);
});

// All business endpoints below require SQL Server Express configuration
erpRouter.use('/erp', requireSqlConfigured);

// ----------------------------------------------------------------------------
// 2. INITIAL STATE LOAD, ATOMIC TRANSACTION COMMIT & EXPLICIT BACKUP RESTORE
// ----------------------------------------------------------------------------
erpRouter.get('/erp/state', async (_req: Request, res: Response) => {
  try {
    const state = await loadFullErpStateFromSql();
    res.json({ ok: true, state });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/transactions/commit', async (req: Request, res: Response) => {
  const body = req.body as ErpChangeSet | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ ok: false, error: 'Valid change set payload is required.' });
    return;
  }
  try {
    await commitErpChangesInSql(body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/backup/restore', async (req: Request, res: Response) => {
  const body = req.body as Partial<ErpDatabaseState> | null;
  if (!body || typeof body !== 'object' || !body.settings || !Array.isArray(body.artworks)) {
    res.status(400).json({ ok: false, error: 'Invalid ERP JSON backup payload.' });
    return;
  }
  try {
    await saveFullErpStateToSql(body as ErpDatabaseState);
    const freshState = await loadFullErpStateFromSql();
    res.json({ ok: true, restoredAt: new Date().toISOString(), state: freshState });
  } catch (err) {
    handleSqlError(res, err);
  }
});

// ----------------------------------------------------------------------------
// 3. INDIVIDUAL MASTER DATA ENDPOINTS (DEDICATED SQL SERVER TABLES)
// ----------------------------------------------------------------------------
erpRouter.get('/erp/masters/customers', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Customers ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/customers', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid customer record with id is required.' });
    return;
  }
  try {
    await upsertCustomerInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/customers/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteCustomerInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/retailers', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Retailers ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/retailers', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid retailer record with id is required.' });
    return;
  }
  try {
    await upsertRetailerInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/retailers/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteRetailerInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/suppliers', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Suppliers ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/suppliers', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid supplier record with id is required.' });
    return;
  }
  try {
    await upsertSupplierInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/suppliers/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteSupplierInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/warehouses', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Warehouses ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/warehouses', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid warehouse record with id is required.' });
    return;
  }
  try {
    await upsertWarehouseInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/warehouses/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteWarehouseInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/vehicles', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Vehicles ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/vehicles', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid vehicle record with id is required.' });
    return;
  }
  try {
    await upsertVehicleInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/vehicles/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteVehicleInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/product-options', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool
      .request()
      .query('SELECT * FROM erp.vw_Master_AllProductOptions ORDER BY Category, Code');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/product-options', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid product option record with id is required.' });
    return;
  }
  try {
    await upsertProductOptionInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/product-options/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteProductOptionInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/products', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool
      .request()
      .query('SELECT * FROM erp.Master_ProductsArtworks ORDER BY CreatedAtUtc DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/products', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid product/artwork record with id is required.' });
    return;
  }
  try {
    await upsertProductArtworkInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/products/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteProductArtworkInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/masters/price-book', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool
      .request()
      .query('SELECT * FROM erp.Master_SupplierPriceBook ORDER BY CreatedAtUtc DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/masters/price-book', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid price book record with id is required.' });
    return;
  }
  try {
    await upsertPriceBookInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/masters/price-book/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deletePriceBookInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

// ----------------------------------------------------------------------------
// 4. GRANULAR TRANSACTIONAL & SYSTEM ENDPOINTS (MULTI-USER SAFE)
// ----------------------------------------------------------------------------
erpRouter.post('/erp/pis', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Customer PI record with id is required.' });
    return;
  }
  try {
    await upsertCustomerPIInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/pis/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteCustomerPIInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/prs', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Purchase Requisition with id is required.' });
    return;
  }
  try {
    await upsertPurchaseRequisitionInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/prs/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deletePurchaseRequisitionInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/pos', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Supplier PO record with id is required.' });
    return;
  }
  try {
    await upsertSupplierPOInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/pos/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteSupplierPOInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/grns', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid GRN record with id is required.' });
    return;
  }
  try {
    await upsertGrnRecordInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/grns/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteGrnRecordInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/qc', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Quality Inspection record with id is required.' });
    return;
  }
  try {
    await upsertQualityInspectionInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/stock/movements', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Stock Movement record with id is required.' });
    return;
  }
  try {
    await upsertStockMovementInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/stock/reservations', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Stock Reservation record with id is required.' });
    return;
  }
  try {
    await upsertStockReservationInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/challans', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Delivery Challan record with id is required.' });
    return;
  }
  try {
    await upsertDeliveryChallanInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/challans/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteDeliveryChallanInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/supplier-bills', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Supplier Bill record with id is required.' });
    return;
  }
  try {
    await upsertSupplierBillInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/supplier-bills/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteSupplierBillInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/supplier-payments', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Supplier Payment record with id is required.' });
    return;
  }
  try {
    await upsertSupplierPaymentInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/customer-invoices', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Customer Invoice record with id is required.' });
    return;
  }
  try {
    await upsertCustomerInvoiceInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/customer-receipts', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid Customer Receipt record with id is required.' });
    return;
  }
  try {
    await upsertCustomerReceiptInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.put('/erp/settings', async (req, res) => {
  const { settings, activeUserId } = req.body || {};
  if (!settings || typeof settings !== 'object') {
    res.status(400).json({ ok: false, error: 'Valid settings object is required.' });
    return;
  }
  try {
    await upsertCompanySettingsInSql(settings, typeof activeUserId === 'string' ? activeUserId : 'usr-1');
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/users', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid user record with id is required.' });
    return;
  }
  try {
    await upsertUserInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.delete('/erp/users/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Valid user id is required.' });
    return;
  }
  try {
    await deleteUserInSql(req.params.id);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/approval-limits', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid approval limit record with id is required.' });
    return;
  }
  try {
    await upsertApprovalLimitInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/audit-logs', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid audit log record with id is required.' });
    return;
  }
  try {
    await insertAuditLogInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.post('/erp/import-batches', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid import batch record with id is required.' });
    return;
  }
  try {
    await insertImportBatchInSql(req.body);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    handleSqlError(res, err);
  }
});

// ----------------------------------------------------------------------------
// 5. MIS REPORTING & SQL TABLE AUDIT ENDPOINTS
// ----------------------------------------------------------------------------
erpRouter.get('/erp/reports/daily-delivery', async (req, res) => {
  try {
    const data = await getDailyDeliveryReportFromSql({
      fromDate: typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined,
      toDate: typeof req.query.toDate === 'string' ? req.query.toDate : undefined,
      retailer: typeof req.query.retailer === 'string' ? req.query.retailer : undefined,
    });
    res.json({ ok: true, data });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/reports/stock-ledger', async (req, res) => {
  try {
    const data = await getStockLedgerReportFromSql({
      warehouse: typeof req.query.warehouse === 'string' ? req.query.warehouse : undefined,
      piNumber: typeof req.query.piNumber === 'string' ? req.query.piNumber : undefined,
    });
    res.json({ ok: true, data });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/reports/pi-traceability', async (req, res) => {
  try {
    const data = await getPiTraceabilityReportFromSql({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      retailer: typeof req.query.retailer === 'string' ? req.query.retailer : undefined,
    });
    res.json({ ok: true, data });
  } catch (err) {
    handleSqlError(res, err);
  }
});

erpRouter.get('/erp/reports/table-summary', async (_req, res) => {
  try {
    const data = await getSqlTableSummary();
    res.json({ ok: true, data });
  } catch (err) {
    handleSqlError(res, err);
  }
});
