import express, { Request, Response } from 'express';
import { ErpDatabaseState } from '../../src/types/erp';
import { checkSqlHealth, getSqlPool, isSqlServerConfigured } from '../db/sqlServer';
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
} from '../repositories/erpRepository';

export const erpRouter = express.Router();

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.trim().length > 0 && id.length <= 64;
}

function getSafeErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'Unexpected database error.';
}

// ----------------------------------------------------------------------------
// 1. HEALTH & SQL SERVER EXPRESS STATUS
// ----------------------------------------------------------------------------
erpRouter.get('/health', async (_req: Request, res: Response) => {
  const status = await checkSqlHealth();
  let tableCount = 0;
  if (status.connected) {
    try {
      const summary = await getSqlTableSummary();
      tableCount = summary.length;
    } catch {
      tableCount = 0;
    }
  }
  res.json({
    ok: true,
    ...status,
    tableCount,
  });
});

// ----------------------------------------------------------------------------
// 2. FULL ERP STATE SYNC (LOAD / SAVE ALL 40 NORMALIZED TABLES)
// ----------------------------------------------------------------------------
erpRouter.get('/erp/state', async (_req: Request, res: Response) => {
  if (!isSqlServerConfigured()) {
    res.status(503).json({ ok: false, connected: false, error: 'SQL Server Express is not configured.' });
    return;
  }
  try {
    const state = await loadFullErpStateFromSql();
    res.json({ ok: true, empty: state === null, state });
  } catch (err) {
    res.status(503).json({ ok: false, connected: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.put('/erp/state', async (req: Request, res: Response) => {
  if (!isSqlServerConfigured()) {
    res.status(503).json({ ok: false, connected: false, error: 'SQL Server Express is not configured.' });
    return;
  }
  const body = req.body as Partial<ErpDatabaseState> | null;
  if (!body || typeof body !== 'object' || !body.settings || !Array.isArray(body.artworks)) {
    res.status(400).json({ ok: false, error: 'Invalid ERP database payload.' });
    return;
  }
  try {
    await saveFullErpStateToSql(body as ErpDatabaseState);
    res.json({ ok: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

// ----------------------------------------------------------------------------
// 3. INDIVIDUAL MASTER DATA ENDPOINTS (DEDICATED TABLES)
// ----------------------------------------------------------------------------
erpRouter.get('/erp/masters/customers', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Customers ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/customers', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid customer record with id is required.' });
    return;
  }
  try {
    await upsertCustomerInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/customers/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteCustomerInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.get('/erp/masters/retailers', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Retailers ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/retailers', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid retailer record with id is required.' });
    return;
  }
  try {
    await upsertRetailerInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/retailers/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteRetailerInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.get('/erp/masters/suppliers', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Suppliers ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/suppliers', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid supplier record with id is required.' });
    return;
  }
  try {
    await upsertSupplierInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/suppliers/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteSupplierInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.get('/erp/masters/warehouses', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Warehouses ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/warehouses', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid warehouse record with id is required.' });
    return;
  }
  try {
    await upsertWarehouseInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/warehouses/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteWarehouseInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.get('/erp/masters/vehicles', async (_req, res) => {
  try {
    const pool = await getSqlPool();
    const result = await pool.request().query('SELECT * FROM erp.Master_Vehicles ORDER BY CreatedAt DESC');
    res.json({ ok: true, data: result.recordset });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/vehicles', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid vehicle record with id is required.' });
    return;
  }
  try {
    await upsertVehicleInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/vehicles/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteVehicleInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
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
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/product-options', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid product option record with id is required.' });
    return;
  }
  try {
    await upsertProductOptionInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/product-options/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteProductOptionInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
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
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/products', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid product/artwork record with id is required.' });
    return;
  }
  try {
    await upsertProductArtworkInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/products/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deleteProductArtworkInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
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
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.post('/erp/masters/price-book', async (req, res) => {
  if (!req.body || !isValidId(req.body.id)) {
    res.status(400).json({ ok: false, error: 'Valid price book record with id is required.' });
    return;
  }
  try {
    await upsertPriceBookInSql(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.delete('/erp/masters/price-book/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ ok: false, error: 'Invalid id.' });
    return;
  }
  try {
    await deletePriceBookInSql(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

// ----------------------------------------------------------------------------
// 4. MIS REPORTING & SQL TABLE AUDIT ENDPOINTS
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
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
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
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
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
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});

erpRouter.get('/erp/reports/table-summary', async (_req, res) => {
  try {
    const data = await getSqlTableSummary();
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ ok: false, error: getSafeErrorMessage(err) });
  }
});
