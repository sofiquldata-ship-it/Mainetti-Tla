import type {
  ApprovalHistoryEntry,
  ApprovalLimitConfig,
  ArtworkItem,
  AuditLogEntry,
  CurrencyCode,
  CustomerInvoice,
  CustomerInvoiceLine,
  CustomerMaster,
  CustomerPI,
  CustomerPILine,
  CustomerReceipt,
  CustomerReceiptAllocation,
  DeliveryChallan,
  DeliveryChallanLine,
  ErpDatabaseState,
  ErpRole,
  ErpSettings,
  ErpUser,
  GrnLineItem,
  GrnRecord,
  ImportBatchRecord,
  PIRevisionEntry,
  POAmendmentEntry,
  PoVdsTdsMode,
  PriceBookItem,
  ProductOptionCategory,
  ProductOptionMaster,
  PurchaseRequisition,
  QualityInspection,
  RetailerMaster,
  StockMovement,
  StockReservation,
  SupplierBill,
  SupplierMaster,
  SupplierPO,
  SupplierPOLine,
  SupplierPayment,
  SupplierPaymentAllocation,
  TaxInclusionMode,
  VehicleMaster,
  WarehouseMaster,
} from '../../src/types/erp.ts';
import { getSqlPool, sql } from '../db/sqlServer.ts';

const str = (v: unknown, fallback = ''): string =>
  v === null || v === undefined ? fallback : String(v);
const optStr = (v: unknown): string | undefined =>
  v === null || v === undefined || v === '' ? undefined : String(v);
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const optNum = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const bool = (v: unknown): boolean => Boolean(v);

function resolveServerPoTaxModes(
  vdsModeRaw: unknown,
  tdsModeRaw: unknown,
  legacyRaw: unknown
): { vdsMode: TaxInclusionMode; tdsMode: TaxInclusionMode; vdsTdsMode: PoVdsTdsMode } {
  const legacy = str(legacyRaw, 'excluding').trim().toLowerCase();
  const fallback: TaxInclusionMode = legacy === 'including' ? 'including' : 'excluding';
  const vdsNorm = str(vdsModeRaw).trim().toLowerCase();
  const tdsNorm = str(tdsModeRaw).trim().toLowerCase();
  const vdsMode: TaxInclusionMode =
    vdsNorm === 'including' || vdsNorm === 'excluding' ? vdsNorm : fallback;
  const tdsMode: TaxInclusionMode =
    tdsNorm === 'including' || tdsNorm === 'excluding' ? tdsNorm : fallback;
  const vdsTdsMode: PoVdsTdsMode = vdsMode === tdsMode ? vdsMode : 'mixed';
  return { vdsMode, tdsMode, vdsTdsMode };
}

function parseJsonSafe<T>(raw: unknown): T | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

// ============================================================================
// INDIVIDUAL MASTER UPSERT / DELETE HELPERS (USING STORED PROCEDURES)
// ============================================================================

export async function upsertCustomerInSql(
  c: CustomerMaster,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(c.id))
    .input('CustomerCode', sql.NVarChar(40), str(c.customerCode))
    .input('CustomerName', sql.NVarChar(200), str(c.name))
    .input('BillingAddress', sql.NVarChar(400), str(c.billingAddress))
    .input('DeliveryAddress', sql.NVarChar(400), str(c.deliveryAddress))
    .input('City', sql.NVarChar(100), str(c.city, 'Dhaka'))
    .input('ContactPerson', sql.NVarChar(150), str(c.contactPerson))
    .input('Phone', sql.NVarChar(60), str(c.phone))
    .input('Email', sql.NVarChar(180), str(c.email))
    .input('TinNo', sql.NVarChar(80), str(c.tinNo))
    .input('BinNo', sql.NVarChar(80), str(c.binNo))
    .input('PaymentTerms', sql.NVarChar(200), str(c.paymentTerms))
    .input('CreditLimitUsd', sql.Decimal(18, 2), num(c.creditLimitUsd))
    .input('Currency', sql.NVarChar(10), str(c.currency, 'USD'))
    .input('Status', sql.NVarChar(20), str(c.status, 'Active'))
    .input('Remarks', sql.NVarChar(500), c.remarks ?? null)
    .input('IsDemo', sql.Bit, bool(c.isDemo))
    .execute('erp.usp_Master_UpsertCustomer');
}

export async function deleteCustomerInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target.request().input('Id', sql.NVarChar(64), id).execute('erp.usp_Master_DeleteCustomer');
}

export async function upsertRetailerInSql(
  r: RetailerMaster,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(r.id))
    .input('RetailerCode', sql.NVarChar(40), str(r.retailerCode))
    .input('RetailerName', sql.NVarChar(150), str(r.name))
    .input('Country', sql.NVarChar(100), str(r.country))
    .input('BrandReference', sql.NVarChar(200), str(r.brandReference))
    .input('Status', sql.NVarChar(20), str(r.status, 'Active'))
    .input('Remarks', sql.NVarChar(500), r.remarks ?? null)
    .input('IsDemo', sql.Bit, bool(r.isDemo))
    .execute('erp.usp_Master_UpsertRetailer');
}

export async function deleteRetailerInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target.request().input('Id', sql.NVarChar(64), id).execute('erp.usp_Master_DeleteRetailer');
}

export async function upsertSupplierInSql(
  s: SupplierMaster,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(s.id))
    .input('SupplierCode', sql.NVarChar(40), str(s.supplierCode))
    .input('SupplierName', sql.NVarChar(200), str(s.name))
    .input('Address', sql.NVarChar(400), str(s.address))
    .input('ContactPerson', sql.NVarChar(150), str(s.contactPerson))
    .input('Phone', sql.NVarChar(60), str(s.phone))
    .input('Email', sql.NVarChar(180), str(s.email))
    .input('CcEmails', sql.NVarChar(400), str(s.ccEmails))
    .input('BinNo', sql.NVarChar(80), str(s.binNo))
    .input('TinNo', sql.NVarChar(80), str(s.tinNo))
    .input('BankName', sql.NVarChar(160), str(s.bankName))
    .input('BankAccount', sql.NVarChar(100), str(s.bankAccount))
    .input('RoutingNumber', sql.NVarChar(60), str(s.routingNumber))
    .input('PaymentTerms', sql.NVarChar(200), str(s.paymentTerms))
    .input('Currency', sql.NVarChar(10), str(s.currency, 'BDT'))
    .input('LeadTimeWd', sql.Int, Math.round(num(s.leadTimeWd, 7)))
    .input('Rating', sql.Decimal(4, 2), num(s.rating, 4.5))
    .input('ApprovalStatus', sql.NVarChar(30), str(s.approvalStatus, 'Approved'))
    .input('DefaultVdsMode', sql.NVarChar(20), s.defaultVdsMode === 'including' ? 'including' : 'excluding')
    .input('DefaultTdsMode', sql.NVarChar(20), s.defaultTdsMode === 'including' ? 'including' : 'excluding')
    .input('Remarks', sql.NVarChar(500), s.remarks ?? null)
    .input('IsDemo', sql.Bit, bool(s.isDemo))
    .execute('erp.usp_Master_UpsertSupplier');
}

export async function deleteSupplierInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target.request().input('Id', sql.NVarChar(64), id).execute('erp.usp_Master_DeleteSupplier');
}

export async function upsertWarehouseInSql(
  w: WarehouseMaster,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(w.id))
    .input('WarehouseCode', sql.NVarChar(40), str(w.code))
    .input('WarehouseName', sql.NVarChar(160), str(w.name))
    .input('Address', sql.NVarChar(350), str(w.address))
    .input('LocationRackDefault', sql.NVarChar(80), str(w.locationRackDefault, 'RACK-A1-BIN01'))
    .input('ManagerName', sql.NVarChar(150), str(w.managerName))
    .input('Status', sql.NVarChar(20), str(w.status, 'Active'))
    .input('IsDemo', sql.Bit, bool(w.isDemo))
    .execute('erp.usp_Master_UpsertWarehouse');
}

export async function deleteWarehouseInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target.request().input('Id', sql.NVarChar(64), id).execute('erp.usp_Master_DeleteWarehouse');
}

export async function upsertVehicleInSql(
  v: VehicleMaster,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(v.id))
    .input('VehicleCode', sql.NVarChar(40), str(v.vehicleCode))
    .input('VehicleNumber', sql.NVarChar(60), str(v.vehicleNumber))
    .input('VehicleType', sql.NVarChar(40), str(v.vehicleType, 'Covered Van'))
    .input('DriverName', sql.NVarChar(150), str(v.driverName))
    .input('DriverPhone', sql.NVarChar(50), str(v.driverPhone))
    .input('CapacityKg', sql.Decimal(12, 2), num(v.capacityKg))
    .input('OwnershipType', sql.NVarChar(40), str(v.ownershipType, 'Company Owned'))
    .input('Status', sql.NVarChar(30), str(v.status, 'Available'))
    .input('IsDemo', sql.Bit, bool(v.isDemo))
    .execute('erp.usp_Master_UpsertVehicle');
}

export async function deleteVehicleInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target.request().input('Id', sql.NVarChar(64), id).execute('erp.usp_Master_DeleteVehicle');
}

export async function upsertProductOptionInSql(
  opt: ProductOptionMaster,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(opt.id))
    .input('Code', sql.NVarChar(40), str(opt.code))
    .input('Category', sql.NVarChar(60), str(opt.category))
    .input('Name', sql.NVarChar(160), str(opt.name))
    .input('DefaultHsCode', sql.NVarChar(50), opt.defaultHsCode ?? null)
    .input('Description', sql.NVarChar(350), opt.description ?? null)
    .input('Status', sql.NVarChar(20), str(opt.status, 'Active'))
    .input('IsDemo', sql.Bit, bool(opt.isDemo))
    .execute('erp.usp_Master_UpsertProductOption');
}

export async function deleteProductOptionInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .execute('erp.usp_Master_DeleteProductOption');
}

export async function upsertProductArtworkInSql(
  a: ArtworkItem,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), str(a.id))
    .input('ArtworkCode', sql.NVarChar(100), str(a.artworkCode))
    .input('FileName', sql.NVarChar(260), str(a.fileName))
    .input('LabelType', sql.NVarChar(120), str(a.labelType))
    .input('Retailer', sql.NVarChar(150), str(a.retailer))
    .input('Customer', sql.NVarChar(200), str(a.customer))
    .input('ProductCode', sql.NVarChar(120), str(a.productCode))
    .input('ProductName', sql.NVarChar(250), a.productName ?? null)
    .input('ProductCategory', sql.NVarChar(100), a.productCategory ?? null)
    .input('BarcodeNo', sql.NVarChar(120), str(a.barcodeNo))
    .input('Color', sql.NVarChar(120), str(a.color))
    .input('SizeMark', sql.NVarChar(100), str(a.sizeMark))
    .input('Unit', sql.NVarChar(30), str(a.unit, 'MM'))
    .input('Width', sql.Decimal(12, 3), num(a.width))
    .input('Length', sql.Decimal(12, 3), num(a.length))
    .input('FoldType', sql.NVarChar(100), str(a.foldType))
    .input('Material', sql.NVarChar(160), a.material ?? null)
    .input('FrontBackColor', sql.NVarChar(120), str(a.frontBackColor))
    .input('FrontColor', sql.NVarChar(100), a.frontColor ?? null)
    .input('BackColor', sql.NVarChar(100), a.backColor ?? null)
    .input('CylinderGearSize', sql.NVarChar(100), str(a.cylinderGearSize))
    .input('NoOfPlates', sql.Int, Math.round(num(a.noOfPlates)))
    .input('PlateThickness', sql.NVarChar(80), str(a.plateThickness))
    .input('PlatesUps', sql.Int, Math.round(num(a.platesUps)))
    .input('StitchingValue', sql.NVarChar(80), str(a.stitchingValue))
    .input('PlatesAvailable', sql.NVarChar(10), str(a.platesAvailable, 'No'))
    .input('Revision', sql.NVarChar(40), str(a.revision, 'Rev 1.0'))
    .input('PreviousRevisionId', sql.NVarChar(64), a.previousRevisionId ?? null)
    .input('WorkflowStatus', sql.NVarChar(40), str(a.workflowStatus, 'Approved'))
    .input('ProductStatus', sql.NVarChar(40), a.productStatus ?? null)
    .input('DefaultSellingPriceUsd', sql.Decimal(16, 6), a.defaultSellingPriceUsd ?? null)
    .input('CreatedBy', sql.NVarChar(120), a.createdBy ?? null)
    .input('CreatedDate', sql.NVarChar(30), a.createdDate ?? null)
    .input('EffectiveDate', sql.NVarChar(30), str(a.effectiveDate))
    .input('Remarks', sql.NVarChar(500), a.remarks ?? null)
    .input('CustomSpecsJson', sql.NVarChar(sql.MAX), a.customSpecs ? JSON.stringify(a.customSpecs) : null)
    .input('ProductCodeErp', sql.NVarChar(250), str(a.productCodeErp))
    .input('TechnicalDescription', sql.NVarChar(500), str(a.technicalDescription))
    .input('UpdatedAt', sql.NVarChar(50), str(a.updatedAt))
    .input('IsDemo', sql.Bit, bool(a.isDemo))
    .execute('erp.usp_Master_UpsertProductArtwork');
}

export async function deleteProductArtworkInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .execute('erp.usp_Master_DeleteProductArtwork');
}

const SUPER_ADMIN_ROLE = 'Super Admin';

class PriceBookGuardError extends Error {
  status: number;
  errorCode: 'PRICE_APPROVAL_REQUIRED';
  constructor(message: string) {
    super(message);
    this.name = 'PriceBookGuardError';
    this.status = 409;
    this.errorCode = 'PRICE_APPROVAL_REQUIRED';
  }
}

function hasSqlPriceBookPriceChanged(
  existing: Record<string, unknown>,
  incoming: PriceBookItem
): boolean {
  const normU = (v: unknown, fb = '') => str(v, fb).trim().toUpperCase();
  const numDiff = (a: unknown, b: number, eps = 0.000001) => Math.abs(num(a) - b) > eps;

  if (normU(existing.InputCurrency, 'BDT') !== normU(incoming.inputCurrency, 'BDT')) return true;
  if (normU(existing.TaxMode, 'Inclusive') !== normU(incoming.taxMode, 'Inclusive')) return true;
  if (numDiff(existing.BuyingPriceInVatTds, num(incoming.buyingPriceInVatTds))) return true;
  if (numDiff(existing.ConversionRate, num(incoming.conversionRate, 120), 0.0001)) return true;
  if (numDiff(existing.VatRatePct, num(incoming.vatRatePct, 15), 0.001)) return true;
  if (numDiff(existing.TdsRatePct, num(incoming.tdsRatePct, 5), 0.001)) return true;
  if (numDiff(existing.VdsRatePct, num(incoming.vdsRatePct, 10), 0.001)) return true;
  if (numDiff(existing.NetBuyingPriceBdt, num(incoming.netBuyingPriceBdt), 0.0001)) return true;
  if (numDiff(existing.NetPoUnitPriceUsd, num(incoming.netPoUnitPriceUsd), 0.000001)) return true;
  if (numDiff(existing.SellingPriceUsd, num(incoming.sellingPriceUsd), 0.000001)) return true;
  return false;
}

async function verifySqlSuperAdminUser(
  target: sql.Transaction | sql.ConnectionPool,
  userName: string,
  claimedRole: string
): Promise<boolean> {
  if (claimedRole.trim() !== SUPER_ADMIN_ROLE) return false;
  const usersCountRes = await target
    .request()
    .query('SELECT COUNT(1) AS Cnt FROM erp.Sys_Users WHERE Status = N\'Active\'');
  if (num(usersCountRes.recordset[0]?.Cnt) === 0) {
    return true;
  }
  const userRes = await target
    .request()
    .input('FullName', sql.NVarChar(150), userName.trim())
    .query(`
      SELECT TOP 1 RoleName
      FROM erp.Sys_Users
      WHERE FullName = @FullName AND Status = N'Active'
    `);
  if (!userRes.recordset[0]) return false;
  return str(userRes.recordset[0].RoleName).trim() === SUPER_ADMIN_ROLE;
}

async function hasValidPriceApprovalAudit(
  target: sql.Transaction | sql.ConnectionPool,
  pbId: string,
  logs?: AuditLogEntry[]
): Promise<boolean> {
  if (!logs || logs.length === 0) return false;
  for (const log of logs) {
    if (log.action !== 'PRICE_CHANGE_APPROVED') continue;
    let matchesPb = str(log.documentRef).trim() === pbId;
    if (!matchesPb) {
      const raw = str(log.details);
      const sIdx = raw.indexOf('[PB_META_JSON]');
      const eIdx = raw.indexOf('[/PB_META_JSON]');
      if (sIdx !== -1 && eIdx > sIdx) {
        try {
          const meta = JSON.parse(raw.slice(sIdx + '[PB_META_JSON]'.length, eIdx)) as {
            pbId?: string;
            eventType?: string;
          };
          if (meta.pbId === pbId && meta.eventType === 'PRICE_CHANGE_APPROVED') {
            matchesPb = true;
          }
        } catch {
          // Ignore malformed metadata
        }
      }
    }
    if (!matchesPb) continue;
    const isSuperAdmin = await verifySqlSuperAdminUser(
      target,
      str(log.userName),
      str(log.userRole)
    );
    if (isSuperAdmin) return true;
  }
  return false;
}

export async function upsertPriceBookInSql(
  p: PriceBookItem,
  txOrPool?: sql.Transaction | sql.ConnectionPool,
  options?: { pendingAuditLogs?: AuditLogEntry[]; skipPriceApprovalGuard?: boolean }
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());

  if (!options?.skipPriceApprovalGuard) {
    const existingRes = await target
      .request()
      .input('Id', sql.NVarChar(64), str(p.id))
      .query(`
        SELECT TOP 1
          InputCurrency, TaxMode, BuyingPriceInVatTds, ConversionRate,
          VatRatePct, TdsRatePct, VdsRatePct, NetBuyingPriceBdt,
          NetPoUnitPriceUsd, SellingPriceUsd
        FROM erp.Master_SupplierPriceBook
        WHERE Id = @Id
      `);
    const existingRow = existingRes.recordset[0] as Record<string, unknown> | undefined;
    if (existingRow && hasSqlPriceBookPriceChanged(existingRow, p)) {
      const approved = await hasValidPriceApprovalAudit(
        target,
        str(p.id),
        options?.pendingAuditLogs
      );
      if (!approved) {
        throw new PriceBookGuardError(
          `Only Super Admin can approve Supplier Price Book price changes for ${str(p.productCode)} (${str(p.supplierName)}). Submit a Price Change Request for Super Admin approval.`
        );
      }
    }
  }

  await target
    .request()
    .input('Id', sql.NVarChar(64), str(p.id))
    .input('SupplierName', sql.NVarChar(200), str(p.supplierName))
    .input('SupplierAddress', sql.NVarChar(400), str(p.supplierAddress))
    .input('ContactPerson', sql.NVarChar(150), str(p.contactPerson))
    .input('Phone', sql.NVarChar(60), str(p.phone))
    .input('Email', sql.NVarChar(180), str(p.email))
    .input('CcEmails', sql.NVarChar(400), str(p.ccEmails))
    .input('Retailer', sql.NVarChar(150), str(p.retailer))
    .input('ProductCode', sql.NVarChar(120), str(p.productCode))
    .input('SupplierProductCode', sql.NVarChar(120), p.supplierProductCode ?? null)
    .input('ProductType', sql.NVarChar(120), str(p.productType))
    .input('MushakProductType', sql.NVarChar(120), str(p.mushakProductType))
    .input('HsCode', sql.NVarChar(50), str(p.hsCode))
    .input('Uom', sql.NVarChar(30), p.uom ?? null)
    .input('Width', sql.Decimal(12, 3), p.width ?? null)
    .input('Length', sql.Decimal(12, 3), p.length ?? null)
    .input('Height', sql.Decimal(12, 3), p.height ?? null)
    .input('Moq', sql.Int, p.moq !== undefined ? Math.round(num(p.moq)) : null)
    .input('IsPreferred', sql.Bit, bool(p.isPreferred))
    .input('AgreedLeadTimeWd', sql.Int, Math.round(num(p.agreedLeadTimeWd, 7)))
    .input('WeightPerPcsGrams', sql.Decimal(12, 4), num(p.weightPerPcsGrams))
    .input('DevelopmentStatus', sql.NVarChar(60), p.developmentStatus ?? null)
    .input('ApprovalStatus', sql.NVarChar(40), str(p.approvalStatus, 'Approved'))
    .input('Remarks', sql.NVarChar(500), p.remarks ?? null)
    .input('InputCurrency', sql.NVarChar(10), str(p.inputCurrency, 'BDT'))
    .input('TaxMode', sql.NVarChar(20), str(p.taxMode, 'Inclusive'))
    .input('BuyingPriceInVatTds', sql.Decimal(16, 6), num(p.buyingPriceInVatTds))
    .input('ConversionRate', sql.Decimal(12, 4), num(p.conversionRate, 120))
    .input('VatRatePct', sql.Decimal(6, 2), num(p.vatRatePct, 15))
    .input('TdsRatePct', sql.Decimal(6, 2), num(p.tdsRatePct, 5))
    .input('VdsRatePct', sql.Decimal(6, 2), num(p.vdsRatePct, 10))
    .input('VatAmountBdt', sql.Decimal(16, 6), num(p.vatAmountBdt))
    .input('TdsAmountBdt', sql.Decimal(16, 6), num(p.tdsAmountBdt))
    .input('ActualVdsBdt', sql.Decimal(16, 6), num(p.actualVdsBdt))
    .input('NetBuyingPriceBdt', sql.Decimal(16, 6), num(p.netBuyingPriceBdt))
    .input('NetPoUnitPriceUsd', sql.Decimal(16, 6), num(p.netPoUnitPriceUsd))
    .input('SellingPriceUsd', sql.Decimal(16, 6), num(p.sellingPriceUsd))
    .input('EffectiveFrom', sql.NVarChar(30), str(p.effectiveFrom))
    .input('EffectiveTo', sql.NVarChar(30), str(p.effectiveTo))
    .input('UpdatedAt', sql.NVarChar(50), str(p.updatedAt))
    .input('IsDemo', sql.Bit, bool(p.isDemo))
    .execute('erp.usp_Master_UpsertPriceBook');
}

export async function deletePriceBookInSql(
  id: string,
  txOrPool?: sql.Transaction | sql.ConnectionPool
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target.request().input('Id', sql.NVarChar(64), id).execute('erp.usp_Master_DeletePriceBook');
}

// ============================================================================
// LOAD COMPLETE ERP STATE FROM ALL 40 NORMALIZED SQL SERVER TABLES
// ============================================================================

export async function loadFullErpStateFromSql(): Promise<ErpDatabaseState> {
  const pool = await getSqlPool();

  const [
    settingsRes,
    customersRes,
    retailersRes,
    suppliersRes,
    warehousesRes,
    vehiclesRes,
    optionsRes,
    artworksRes,
    priceBookRes,
    piHeadersRes,
    piLinesRes,
    piRevsRes,
    piHistRes,
    prsRes,
    poHeadersRes,
    poLinesRes,
    poAmendsRes,
    poHistRes,
    grnHeadersRes,
    grnLinesRes,
    qisRes,
    stockMovRes,
    stockResvRes,
    challanHeadersRes,
    challanLinesRes,
    billsRes,
    supPayRes,
    supPayAllocRes,
    custInvRes,
    custInvLinesRes,
    custRecRes,
    custRecAllocRes,
    usersRes,
    limitsRes,
    auditRes,
    importsRes,
  ] = await Promise.all([
    pool.request().query('SELECT TOP 1 * FROM erp.Sys_CompanySettings WHERE SettingKey = N\'DEFAULT\''),
    pool.request().query('SELECT * FROM erp.Master_Customers ORDER BY CreatedAt DESC'),
    pool.request().query('SELECT * FROM erp.Master_Retailers ORDER BY CreatedAt DESC'),
    pool.request().query('SELECT * FROM erp.Master_Suppliers ORDER BY CreatedAt DESC'),
    pool.request().query('SELECT * FROM erp.Master_Warehouses ORDER BY CreatedAt DESC'),
    pool.request().query('SELECT * FROM erp.Master_Vehicles ORDER BY CreatedAt DESC'),
    pool.request().query('SELECT * FROM erp.vw_Master_AllProductOptions ORDER BY Category, Code'),
    pool.request().query('SELECT * FROM erp.Master_ProductsArtworks ORDER BY CreatedAtUtc DESC'),
    pool.request().query('SELECT * FROM erp.Master_SupplierPriceBook ORDER BY CreatedAtUtc DESC'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerPI_Header ORDER BY PiDate DESC, PiNumber DESC'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerPI_Lines ORDER BY PiId, LineOrder'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerPI_Revisions ORDER BY RevisionRowId'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerPI_ApprovalHistory ORDER BY ActionDate'),
    pool.request().query('SELECT * FROM erp.Trans_PurchaseRequisitions ORDER BY PrDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierPO_Header ORDER BY PoDate DESC, PoNumber DESC'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierPO_Lines ORDER BY PoId, LineOrder'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierPO_Amendments ORDER BY AmendmentRowId'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierPO_ApprovalHistory ORDER BY ActionDate'),
    pool.request().query('SELECT * FROM erp.Trans_GRN_Header ORDER BY ReceiveDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_GRN_Lines ORDER BY GrnLineRowId'),
    pool.request().query('SELECT * FROM erp.Trans_QualityInspections ORDER BY InspectionDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_StockMovements ORDER BY TransactionDate DESC, CreatedAtUtc DESC'),
    pool.request().query('SELECT * FROM erp.Trans_StockReservations ORDER BY ReservedDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_DeliveryChallan_Header ORDER BY DeliveryDate DESC, ChallanNo DESC'),
    pool.request().query('SELECT * FROM erp.Trans_DeliveryChallan_Lines ORDER BY ChallanLineRowId'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierBills ORDER BY BillDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierPayments ORDER BY PaymentDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_SupplierPayment_Allocations ORDER BY AllocationRowId'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerInvoices ORDER BY InvoiceDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerInvoice_Lines ORDER BY InvoiceId'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerReceipts ORDER BY ReceiptDate DESC'),
    pool.request().query('SELECT * FROM erp.Trans_CustomerReceipt_Allocations ORDER BY AllocationRowId'),
    pool.request().query('SELECT * FROM erp.Sys_Users ORDER BY FullName'),
    pool.request().query('SELECT * FROM erp.Sys_ApprovalLimits ORDER BY DocumentType'),
    pool.request().query(`
      SELECT *
      FROM erp.Sys_AuditLogs
      WHERE ModuleName IN (
        N'Supplier Price Book',
        N'Price Book',
        N'Price Book Shortcut Import',
        N'Customer PI',
        N'Supplier PO',
        N'PO Change Control',
        N'Super Admin'
      )
         OR Id IN (SELECT TOP 500 Id FROM erp.Sys_AuditLogs ORDER BY Timestamp DESC)
      ORDER BY Timestamp DESC
    `),
    pool.request().query('SELECT * FROM erp.Sys_ImportBatches ORDER BY ImportedAt DESC'),
  ]);

  // Fresh SQL Server Express databases return clean empty collections with structural defaults
  // rather than injecting frontend mock/demo seed data.

  const customers: CustomerMaster[] = customersRes.recordset.map((r) => ({
    id: str(r.Id),
    customerCode: str(r.CustomerCode),
    name: str(r.CustomerName),
    billingAddress: str(r.BillingAddress),
    deliveryAddress: str(r.DeliveryAddress),
    city: str(r.City),
    contactPerson: str(r.ContactPerson),
    phone: str(r.Phone),
    email: str(r.Email),
    tinNo: str(r.TinNo),
    binNo: str(r.BinNo),
    paymentTerms: str(r.PaymentTerms),
    creditLimitUsd: num(r.CreditLimitUsd),
    currency: (str(r.Currency, 'USD') as CurrencyCode),
    status: (str(r.Status, 'Active') as 'Active' | 'Inactive'),
    remarks: optStr(r.Remarks),
    isDemo: bool(r.IsDemo),
  }));

  const retailerMasters: RetailerMaster[] = retailersRes.recordset.map((r) => ({
    id: str(r.Id),
    retailerCode: str(r.RetailerCode),
    name: str(r.RetailerName),
    country: str(r.Country),
    brandReference: str(r.BrandReference),
    status: (str(r.Status, 'Active') as 'Active' | 'Inactive'),
    remarks: optStr(r.Remarks),
    isDemo: bool(r.IsDemo),
  }));

  const supplierMasters: SupplierMaster[] = suppliersRes.recordset.map((r) => ({
    id: str(r.Id),
    supplierCode: str(r.SupplierCode),
    name: str(r.SupplierName),
    address: str(r.Address),
    contactPerson: str(r.ContactPerson),
    phone: str(r.Phone),
    email: str(r.Email),
    ccEmails: str(r.CcEmails),
    binNo: str(r.BinNo),
    tinNo: str(r.TinNo),
    bankName: str(r.BankName),
    bankAccount: str(r.BankAccount),
    routingNumber: str(r.RoutingNumber),
    paymentTerms: str(r.PaymentTerms),
    currency: (str(r.Currency, 'BDT') as CurrencyCode),
    leadTimeWd: num(r.LeadTimeWd, 7),
    rating: num(r.Rating, 4.5),
    approvalStatus: (str(r.ApprovalStatus, 'Approved') as SupplierMaster['approvalStatus']),
    defaultVdsMode: (str(r.DefaultVdsMode, 'excluding') === 'including' ? 'including' : 'excluding') as TaxInclusionMode,
    defaultTdsMode: (str(r.DefaultTdsMode, 'excluding') === 'including' ? 'including' : 'excluding') as TaxInclusionMode,
    remarks: optStr(r.Remarks),
    isDemo: bool(r.IsDemo),
  }));

  const warehouses: WarehouseMaster[] = warehousesRes.recordset.map((r) => ({
    id: str(r.Id),
    code: str(r.WarehouseCode),
    name: str(r.WarehouseName),
    address: str(r.Address),
    locationRackDefault: str(r.LocationRackDefault),
    managerName: str(r.ManagerName),
    status: (str(r.Status, 'Active') as 'Active' | 'Inactive'),
    isDemo: bool(r.IsDemo),
  }));

  const vehicles: VehicleMaster[] = vehiclesRes.recordset.map((r) => ({
    id: str(r.Id),
    vehicleCode: str(r.VehicleCode),
    vehicleNumber: str(r.VehicleNumber),
    vehicleType: (str(r.VehicleType, 'Covered Van') as VehicleMaster['vehicleType']),
    driverName: str(r.DriverName),
    driverPhone: str(r.DriverPhone),
    capacityKg: num(r.CapacityKg),
    ownershipType: (str(r.OwnershipType, 'Company Owned') as VehicleMaster['ownershipType']),
    status: (str(r.Status, 'Available') as VehicleMaster['status']),
    isDemo: bool(r.IsDemo),
  }));

  const productOptions: ProductOptionMaster[] = optionsRes.recordset.map((r) => ({
    id: str(r.Id),
    code: str(r.Code),
    category: (str(r.Category) as ProductOptionCategory),
    name: str(r.Name),
    defaultHsCode: optStr(r.DefaultHsCode),
    description: optStr(r.Description),
    status: (str(r.Status, 'Active') as 'Active' | 'Inactive'),
    isDemo: bool(r.IsDemo),
  }));

  const artworks: ArtworkItem[] = artworksRes.recordset.map((r) => ({
    id: str(r.Id),
    artworkCode: str(r.ArtworkCode),
    fileName: str(r.FileName),
    labelType: str(r.LabelType),
    retailer: str(r.Retailer),
    customer: str(r.Customer),
    productCode: str(r.ProductCode),
    productName: optStr(r.ProductName),
    productCategory: optStr(r.ProductCategory),
    barcodeNo: str(r.BarcodeNo),
    color: str(r.Color),
    sizeMark: str(r.SizeMark),
    unit: str(r.Unit, 'MM'),
    width: num(r.Width),
    length: num(r.Length),
    foldType: str(r.FoldType),
    material: optStr(r.Material),
    frontBackColor: str(r.FrontBackColor),
    frontColor: optStr(r.FrontColor),
    backColor: optStr(r.BackColor),
    cylinderGearSize: str(r.CylinderGearSize),
    noOfPlates: num(r.NoOfPlates),
    plateThickness: str(r.PlateThickness),
    platesUps: num(r.PlatesUps),
    stitchingValue: str(r.StitchingValue),
    platesAvailable: (str(r.PlatesAvailable, 'No') as 'Yes' | 'No'),
    revision: str(r.Revision, 'Rev 1.0'),
    previousRevisionId: optStr(r.PreviousRevisionId),
    workflowStatus: (str(r.WorkflowStatus, 'Approved') as ArtworkItem['workflowStatus']),
    productStatus: (optStr(r.ProductStatus) as ArtworkItem['productStatus']),
    defaultSellingPriceUsd: optNum(r.DefaultSellingPriceUsd),
    createdBy: optStr(r.CreatedBy),
    createdDate: optStr(r.CreatedDate),
    effectiveDate: str(r.EffectiveDate),
    remarks: optStr(r.Remarks),
    customSpecs: parseJsonSafe<Record<string, string>>(r.CustomSpecsJson),
    productCodeErp: str(r.ProductCodeErp),
    technicalDescription: str(r.TechnicalDescription),
    updatedAt: str(r.UpdatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const priceBook: PriceBookItem[] = priceBookRes.recordset.map((r) => ({
    id: str(r.Id),
    supplierName: str(r.SupplierName),
    supplierAddress: str(r.SupplierAddress),
    contactPerson: str(r.ContactPerson),
    phone: str(r.Phone),
    email: str(r.Email),
    ccEmails: str(r.CcEmails),
    retailer: str(r.Retailer),
    productCode: str(r.ProductCode),
    supplierProductCode: optStr(r.SupplierProductCode),
    productType: str(r.ProductType),
    mushakProductType: str(r.MushakProductType),
    hsCode: str(r.HsCode),
    uom: optStr(r.Uom),
    width: optNum(r.Width),
    length: optNum(r.Length),
    height: optNum(r.Height),
    moq: optNum(r.Moq),
    isPreferred: bool(r.IsPreferred),
    agreedLeadTimeWd: num(r.AgreedLeadTimeWd, 7),
    weightPerPcsGrams: num(r.WeightPerPcsGrams),
    developmentStatus: optStr(r.DevelopmentStatus),
    approvalStatus: (str(r.ApprovalStatus, 'Approved') as PriceBookItem['approvalStatus']),
    remarks: optStr(r.Remarks),
    inputCurrency: (str(r.InputCurrency, 'BDT') as CurrencyCode),
    taxMode: (str(r.TaxMode, 'Inclusive') as 'Inclusive' | 'Exclusive'),
    buyingPriceInVatTds: num(r.BuyingPriceInVatTds),
    conversionRate: num(r.ConversionRate, 120),
    vatRatePct: num(r.VatRatePct, 15),
    tdsRatePct: num(r.TdsRatePct, 5),
    vdsRatePct: num(r.VdsRatePct, 10),
    vatAmountBdt: num(r.VatAmountBdt),
    tdsAmountBdt: num(r.TdsAmountBdt),
    actualVdsBdt: num(r.ActualVdsBdt),
    netBuyingPriceBdt: num(r.NetBuyingPriceBdt),
    netPoUnitPriceUsd: num(r.NetPoUnitPriceUsd),
    sellingPriceUsd: num(r.SellingPriceUsd),
    effectiveFrom: str(r.EffectiveFrom),
    effectiveTo: str(r.EffectiveTo),
    updatedAt: str(r.UpdatedAt),
    isDemo: bool(r.IsDemo),
  }));

  // Group child rows cleanly
  const piLinesByPi = new Map<string, CustomerPILine[]>();
  for (const l of piLinesRes.recordset) {
    const piId = str(l.PiId);
    const list = piLinesByPi.get(piId) || [];
    list.push({
      id: str(l.Id),
      artworkId: str(l.ArtworkId),
      artworkCode: str(l.ArtworkCode),
      productCode: str(l.ProductCode),
      productCodeErp: str(l.ProductCodeErp),
      productType: optStr(l.ProductType),
      productSize: optStr(l.ProductSize),
      customerOrderRef: optStr(l.CustomerOrderRef),
      barcodeNo: optStr(l.BarcodeNo),
      description: str(l.Description),
      color: str(l.Color),
      sizeMark: str(l.SizeMark),
      unit: optStr(l.Unit),
      hsCode: str(l.HsCode),
      unitWeightGrams: num(l.UnitWeightGrams),
      qty: num(l.Qty),
      unitPriceUsd: num(l.UnitPriceUsd),
      discountPct: optNum(l.DiscountPct),
      taxPct: optNum(l.TaxPct),
      deliverySchedule: optStr(l.DeliverySchedule),
      lineTotalUsd: num(l.LineTotalUsd),
      selectedSupplierName: optStr(l.SelectedSupplierName),
      preferredSupplierName: optStr(l.PreferredSupplierName),
      purchasePriceUsd: optNum(l.PurchasePriceUsd),
      purchaseCurrency: (optStr(l.PurchaseCurrency) as CurrencyCode | undefined),
      supplierOverrideReason: optStr(l.SupplierOverrideReason),
      supplierOverrideBy: optStr(l.SupplierOverrideBy),
      priceBookIdSnapshot: optStr(l.PriceBookIdSnapshot),
    });
    piLinesByPi.set(piId, list);
  }

  const piRevsByPi = new Map<string, PIRevisionEntry[]>();
  for (const r of piRevsRes.recordset) {
    const piId = str(r.PiId);
    const list = piRevsByPi.get(piId) || [];
    list.push({
      revisionNo: num(r.RevisionNo),
      date: str(r.RevisionDate),
      changedBy: str(r.ChangedBy),
      summary: str(r.Summary),
      previousAmountUsd: num(r.PreviousAmountUsd),
    });
    piRevsByPi.set(piId, list);
  }

  const piHistByPi = new Map<string, ApprovalHistoryEntry[]>();
  for (const h of piHistRes.recordset) {
    const piId = str(h.PiId);
    const list = piHistByPi.get(piId) || [];
    list.push({
      id: str(h.HistoryId),
      date: str(h.ActionDate),
      userName: str(h.UserName),
      userRole: str(h.UserRole),
      previousStatus: str(h.PreviousStatus),
      newStatus: str(h.NewStatus),
      remarks: str(h.Remarks),
    });
    piHistByPi.set(piId, list);
  }

  const customerPIs: CustomerPI[] = piHeadersRes.recordset.map((r) => ({
    id: str(r.Id),
    piNumber: str(r.PiNumber),
    piDate: str(r.PiDate),
    customerName: str(r.CustomerName),
    deliveryToName: optStr(r.DeliveryToName),
    customerAddress: str(r.CustomerAddress),
    customerDeliveryAddress: str(r.CustomerDeliveryAddress),
    customerBin: str(r.CustomerBin),
    retailer: str(r.Retailer),
    customerOrderRef: str(r.CustomerOrderRef),
    currency: (str(r.Currency, 'USD') as CurrencyCode),
    paymentTerms: str(r.PaymentTerms),
    shippingTerm: str(r.ShippingTerm),
    shippingMode: str(r.ShippingMode),
    leadTimeDays: optNum(r.LeadTimeDays),
    globalDiscountUsd: optNum(r.GlobalDiscountUsd),
    estCompletionDate: str(r.EstCompletionDate),
    salesperson: str(r.Salesperson),
    documentCost: optNum(r.DocumentCost),
    transportCost: optNum(r.TransportCost),
    freightCost: optNum(r.FreightCost),
    status: (str(r.Status, 'Draft') as CustomerPI['status']),
    revisionNo: optNum(r.RevisionNo),
    revisions: piRevsByPi.get(str(r.Id)) || [],
    approvalHistory: piHistByPi.get(str(r.Id)) || [],
    approvedBy: optStr(r.ApprovedBy),
    approvedAt: optStr(r.ApprovedAt),
    createdBy: optStr(r.CreatedBy),
    lines: piLinesByPi.get(str(r.Id)) || [],
    grandTotalQty: num(r.GrandTotalQty),
    grandTotalAmountUsd: num(r.GrandTotalAmountUsd),
    totalNetWeightKgs: num(r.TotalNetWeightKgs),
    amountInWords: str(r.AmountInWords),
    remarks: optStr(r.Remarks),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const purchaseRequisitions: PurchaseRequisition[] = prsRes.recordset.map((r) => ({
    id: str(r.Id),
    prNumber: str(r.PrNumber),
    prDate: str(r.PrDate),
    requiredDate: str(r.RequiredDate),
    requestedBy: str(r.RequestedBy),
    department: str(r.Department),
    piId: str(r.PiId),
    piNumber: str(r.PiNumber),
    retailer: str(r.Retailer),
    productCode: str(r.ProductCode),
    productCodeErp: str(r.ProductCodeErp),
    description: str(r.Description),
    requiredQty: num(r.RequiredQty),
    availableStockQty: num(r.AvailableStockQty),
    requiredPurchaseQty: num(r.RequiredPurchaseQty),
    preferredSupplier: str(r.PreferredSupplier),
    approvalStatus: (str(r.ApprovalStatus, 'Draft') as PurchaseRequisition['approvalStatus']),
    linkedPoNumber: optStr(r.LinkedPoNumber),
    remarks: optStr(r.Remarks),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const poLinesByPo = new Map<string, SupplierPOLine[]>();
  for (const l of poLinesRes.recordset) {
    const poId = str(l.PoId);
    const list = poLinesByPo.get(poId) || [];
    list.push({
      id: str(l.Id),
      piLineId: str(l.PiLineId),
      piNumber: optStr(l.PiNumber),
      artworkCode: str(l.ArtworkCode),
      productCode: str(l.ProductCode),
      productCodeErp: str(l.ProductCodeErp),
      customerOrderRef: optStr(l.CustomerOrderRef),
      barcodeNo: optStr(l.BarcodeNo),
      productType: optStr(l.ProductType),
      mushakProductName: optStr(l.MushakProductName),
      hsCode: optStr(l.HsCode),
      description: str(l.Description),
      color: str(l.Color),
      sizeMark: str(l.SizeMark),
      orderQty: num(l.OrderQty),
      unitPriceUsd: num(l.UnitPriceUsd),
      lineTotalUsd: num(l.LineTotalUsd),
      pcsPerPacket: num(l.PcsPerPacket, 2500),
      totalPackets: num(l.TotalPackets, 1),
    });
    poLinesByPo.set(poId, list);
  }

  const poAmendsByPo = new Map<string, POAmendmentEntry[]>();
  for (const a of poAmendsRes.recordset) {
    const poId = str(a.PoId);
    const list = poAmendsByPo.get(poId) || [];
    list.push({
      amendmentNo: num(a.AmendmentNo),
      date: str(a.AmendmentDate),
      amendedBy: str(a.AmendedBy),
      reason: str(a.Reason),
      previousTotalUsd: num(a.PreviousTotalUsd),
      previousTotalQty: num(a.PreviousTotalQty),
    });
    poAmendsByPo.set(poId, list);
  }

  const poHistByPo = new Map<string, ApprovalHistoryEntry[]>();
  for (const h of poHistRes.recordset) {
    const poId = str(h.PoId);
    const list = poHistByPo.get(poId) || [];
    list.push({
      id: str(h.HistoryId),
      date: str(h.ActionDate),
      userName: str(h.UserName),
      userRole: str(h.UserRole),
      previousStatus: str(h.PreviousStatus),
      newStatus: str(h.NewStatus),
      remarks: str(h.Remarks),
    });
    poHistByPo.set(poId, list);
  }

  const supplierPOs: SupplierPO[] = poHeadersRes.recordset.map((r) => ({
    id: str(r.Id),
    poNumber: str(r.PoNumber),
    poDate: str(r.PoDate),
    piId: str(r.PiId),
    piNumber: str(r.PiNumber),
    prNumber: optStr(r.PrNumber),
    retailer: str(r.Retailer),
    supplierName: str(r.SupplierName),
    supplierAddress: str(r.SupplierAddress),
    supplierContact: str(r.SupplierContact),
    supplierEmail: str(r.SupplierEmail),
    deliverTo: str(r.DeliverTo),
    expectedDeliveryDate: str(r.ExpectedDeliveryDate),
    currency: (str(r.Currency, 'USD') as CurrencyCode),
    paymentTerms: optStr(r.PaymentTerms),
    deliveryTerms: optStr(r.DeliveryTerms),
    ...resolveServerPoTaxModes(r.VdsMode, r.TdsMode, r.VdsTdsMode),
    conversionRate: num(r.ConversionRate, 120),
    status: (str(r.Status, 'Draft') as SupplierPO['status']),
    createdBy: optStr(r.CreatedBy),
    approvedBy: optStr(r.ApprovedBy),
    issuedAt: optStr(r.IssuedAt),
    acknowledgedAt: optStr(r.AcknowledgedAt),
    supplierConfirmRef: optStr(r.SupplierConfirmRef),
    approvalHistory: poHistByPo.get(str(r.Id)) || [],
    amendments: poAmendsByPo.get(str(r.Id)) || [],
    reprintCount: optNum(r.ReprintCount),
    lines: poLinesByPo.get(str(r.Id)) || [],
    totalQty: num(r.TotalQty),
    totalAmountUsd: num(r.TotalAmountUsd),
    totalPackets: num(r.TotalPackets),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const grnLinesByGrn = new Map<string, GrnLineItem[]>();
  for (const l of grnLinesRes.recordset) {
    const grnId = str(l.GrnId);
    const list = grnLinesByGrn.get(grnId) || [];
    list.push({
      poLineId: str(l.PoLineId),
      productCode: str(l.ProductCode),
      productCodeErp: str(l.ProductCodeErp),
      description: str(l.Description),
      color: str(l.Color),
      sizeMark: str(l.SizeMark),
      orderedQty: num(l.OrderedQty),
      previouslyReceivedQty: optNum(l.PreviouslyReceivedQty),
      receivedQty: num(l.ReceivedQty),
      rejectedQty: num(l.RejectedQty),
      damageQty: optNum(l.DamageQty),
      acceptedQty: num(l.AcceptedQty),
      balanceQty: optNum(l.BalanceQty),
      unitPriceUsd: num(l.UnitPriceUsd),
    });
    grnLinesByGrn.set(grnId, list);
  }

  const grnStock: GrnRecord[] = grnHeadersRes.recordset.map((r) => ({
    id: str(r.Id),
    grnNumber: str(r.GrnNumber),
    poId: str(r.PoId),
    poNumber: str(r.PoNumber),
    supplierName: str(r.SupplierName),
    supplierChallanNo: str(r.SupplierChallanNo),
    receiveDate: str(r.ReceiveDate),
    warehouseName: optStr(r.WarehouseName),
    receivedBy: optStr(r.ReceivedBy),
    verificationStatus: (optStr(r.VerificationStatus) as GrnRecord['verificationStatus']),
    verifiedBy: optStr(r.VerifiedBy),
    verifiedAt: optStr(r.VerifiedAt),
    overReceiptApprovedBy: optStr(r.OverReceiptApprovedBy),
    qcStatus: (optStr(r.QcStatus) as GrnRecord['qcStatus']),
    inspectorName: optStr(r.InspectorName),
    remarks: str(r.Remarks),
    lines: grnLinesByGrn.get(str(r.Id)) || [],
    totalReceivedQty: num(r.TotalReceivedQty),
    totalRejectedQty: num(r.TotalRejectedQty),
    totalAcceptedQty: num(r.TotalAcceptedQty),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const qualityInspections: QualityInspection[] = qisRes.recordset.map((r) => ({
    id: str(r.Id),
    grnId: str(r.GrnId),
    grnNumber: str(r.GrnNumber),
    poNumber: str(r.PoNumber),
    supplierName: str(r.SupplierName),
    productCode: str(r.ProductCode),
    receivedQty: num(r.ReceivedQty),
    acceptedQty: num(r.AcceptedQty),
    rejectedQty: num(r.RejectedQty),
    inspectionDate: str(r.InspectionDate),
    inspector: str(r.Inspector),
    result: (str(r.Result, 'Pending Inspection') as QualityInspection['result']),
    rejectionReason: str(r.RejectionReason),
    replacementRequired: bool(r.ReplacementRequired),
    claimReference: str(r.ClaimReference),
    createdAt: str(r.CreatedAt),
  }));

  const stockMovements: StockMovement[] = stockMovRes.recordset.map((r) => ({
    id: str(r.Id),
    transactionDate: str(r.TransactionDate),
    warehouse: str(r.Warehouse),
    location: str(r.Location),
    productCode: str(r.ProductCode),
    productCodeErp: str(r.ProductCodeErp),
    piNumber: str(r.PiNumber),
    poNumber: str(r.PoNumber),
    referenceDoc: str(r.ReferenceDoc),
    transactionType: (str(r.TransactionType, 'GRN Receipt') as StockMovement['transactionType']),
    inQty: num(r.InQty),
    outQty: num(r.OutQty),
    unitCostUsd: num(r.UnitCostUsd),
    createdBy: str(r.CreatedBy),
  }));

  const stockReservations: StockReservation[] = stockResvRes.recordset.map((r) => ({
    id: str(r.Id),
    piNumber: str(r.PiNumber),
    productCodeErp: str(r.ProductCodeErp),
    warehouse: str(r.Warehouse),
    reservedQty: num(r.ReservedQty),
    reservedBy: str(r.ReservedBy),
    reservedDate: str(r.ReservedDate),
    status: (str(r.Status, 'Active') as StockReservation['status']),
  }));

  const chLinesByCh = new Map<string, DeliveryChallanLine[]>();
  for (const l of challanLinesRes.recordset) {
    const chId = str(l.ChallanId);
    const list = chLinesByCh.get(chId) || [];
    list.push({
      piLineId: str(l.PiLineId),
      productCode: str(l.ProductCode),
      productCodeErp: str(l.ProductCodeErp),
      customerOrderRef: optStr(l.CustomerOrderRef),
      unit: optStr(l.Unit),
      description: str(l.Description),
      color: str(l.Color),
      sizeMark: str(l.SizeMark),
      piOrderQty: num(l.PiOrderQty),
      previouslyDeliveredQty: num(l.PreviouslyDeliveredQty),
      dispatchQty: num(l.DispatchQty),
      packetQty: optNum(l.PacketQty),
      returnedQty: optNum(l.ReturnedQty),
      unitPriceUsd: num(l.UnitPriceUsd),
      lineValueUsd: num(l.LineValueUsd),
      lineClassification: (str(l.LineClassification, 'Part Delivery') as DeliveryChallanLine['lineClassification']),
    });
    chLinesByCh.set(chId, list);
  }

  const deliveryChallans: DeliveryChallan[] = challanHeadersRes.recordset.map((r) => ({
    id: str(r.Id),
    challanNo: str(r.ChallanNo),
    gatePassNo: optStr(r.GatePassNo),
    deliveryDate: str(r.DeliveryDate),
    gateExitTime: optStr(r.GateExitTime),
    warehouseName: optStr(r.WarehouseName),
    piId: str(r.PiId),
    piNumber: str(r.PiNumber),
    retailer: str(r.Retailer),
    customerName: str(r.CustomerName),
    deliveryToName: optStr(r.DeliveryToName),
    customerBillingAddress: str(r.CustomerBillingAddress),
    customerDeliveryAddress: str(r.CustomerDeliveryAddress),
    vehicleNo: str(r.VehicleNo),
    driverName: str(r.DriverName),
    driverPhone: str(r.DriverPhone),
    cartonCount: num(r.CartonCount),
    totalPacketQty: optNum(r.TotalPacketQty),
    noOfDelivery: optStr(r.NoOfDelivery),
    productCategory: optStr(r.ProductCategory),
    remarks: str(r.Remarks),
    lines: chLinesByCh.get(str(r.Id)) || [],
    totalDispatchQty: num(r.TotalDispatchQty),
    totalValueUsd: num(r.TotalValueUsd),
    totalValueBdt: num(r.TotalValueBdt),
    deliveryClassification: (str(r.DeliveryClassification, 'Part Delivery') as DeliveryChallan['deliveryClassification']),
    podStatus: (optStr(r.PodStatus) as DeliveryChallan['podStatus']),
    podDate: optStr(r.PodDate),
    podReceivedBy: optStr(r.PodReceivedBy),
    podRemarks: optStr(r.PodRemarks),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const supplierBills: SupplierBill[] = billsRes.recordset.map((r) => ({
    id: str(r.Id),
    billRefNo: str(r.BillRefNo),
    poId: str(r.PoId),
    poNumber: str(r.PoNumber),
    supplierName: str(r.SupplierName),
    supplierContact: str(r.SupplierContact),
    supplierPhone: str(r.SupplierPhone),
    supplierEmail: str(r.SupplierEmail),
    grnDate: str(r.GrnDate),
    billDate: str(r.BillDate),
    dueDate: optStr(r.DueDate),
    billedQty: num(r.BilledQty),
    poOrderedQty: optNum(r.PoOrderedQty),
    grnAcceptedQty: num(r.GrnAcceptedQty),
    poUnitPriceUsd: num(r.PoUnitPriceUsd),
    billedUnitPriceUsd: optNum(r.BilledUnitPriceUsd),
    billedAmountUsd: num(r.BilledAmountUsd),
    additionalChargesBdt: optNum(r.AdditionalChargesBdt),
    financeUsdToBdtRate: num(r.FinanceUsdToBdtRate, 120),
    grossBdt: num(r.GrossBdt),
    vdsBdt: num(r.VdsBdt),
    tdsBdt: num(r.TdsBdt),
    netPayableBdt: num(r.NetPayableBdt),
    amountPaidBdt: optNum(r.AmountPaidBdt),
    threeWayMatchStatus: (optStr(r.ThreeWayMatchStatus) as SupplierBill['threeWayMatchStatus']),
    exceptionApprovedBy: optStr(r.ExceptionApprovedBy),
    exceptionRemarks: optStr(r.ExceptionRemarks),
    compliance: {
      signedDhamraiChallan: bool(r.SignedDhamraiChallan),
      mushak63Submitted: bool(r.Mushak63Submitted),
      tinVerified: bool(r.TinVerified),
      replacementSlaCleared: bool(r.ReplacementSlaCleared),
    },
    stage: (str(r.Stage, 'Docs Incomplete') as SupplierBill['stage']),
    notes: str(r.Notes),
    paidDate: optStr(r.PaidDate),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const payAllocsByPay = new Map<string, SupplierPaymentAllocation[]>();
  for (const a of supPayAllocRes.recordset) {
    const payId = str(a.PaymentId);
    const list = payAllocsByPay.get(payId) || [];
    list.push({
      billId: str(a.BillId),
      billRefNo: str(a.BillRefNo),
      poNumber: str(a.PoNumber),
      allocatedAmountBdt: num(a.AllocatedAmountBdt),
    });
    payAllocsByPay.set(payId, list);
  }

  const supplierPayments: SupplierPayment[] = supPayRes.recordset.map((r) => ({
    id: str(r.Id),
    voucherNumber: str(r.VoucherNumber),
    supplierName: str(r.SupplierName),
    billId: str(r.BillId),
    billRefNo: str(r.BillRefNo),
    poNumber: str(r.PoNumber),
    allocations: payAllocsByPay.get(str(r.Id)) || [],
    isAdvance: bool(r.IsAdvance),
    paymentDate: str(r.PaymentDate),
    paymentMethod: (str(r.PaymentMethod, 'BEFTN') as SupplierPayment['paymentMethod']),
    bankAccount: str(r.BankAccount),
    currency: (str(r.Currency, 'BDT') as CurrencyCode),
    grossBillBdt: num(r.GrossBillBdt),
    withholdingBdt: num(r.WithholdingBdt),
    netPayableBdt: num(r.NetPayableBdt),
    paidAmountBdt: num(r.PaidAmountBdt),
    remainingAmountBdt: num(r.RemainingAmountBdt),
    transactionRef: str(r.TransactionRef),
    status: (str(r.Status, 'Posted') as SupplierPayment['status']),
    approvedBy: optStr(r.ApprovedBy),
    remarks: str(r.Remarks),
    createdBy: str(r.CreatedBy),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const invLinesByInv = new Map<string, CustomerInvoiceLine[]>();
  for (const l of custInvLinesRes.recordset) {
    const invId = str(l.InvoiceId);
    const list = invLinesByInv.get(invId) || [];
    list.push({
      id: str(l.Id),
      piLineId: str(l.PiLineId),
      productCode: str(l.ProductCode),
      productCodeErp: str(l.ProductCodeErp),
      description: str(l.Description),
      qty: num(l.Qty),
      unitPriceUsd: num(l.UnitPriceUsd),
      lineTotalUsd: num(l.LineTotalUsd),
    });
    invLinesByInv.set(invId, list);
  }

  const customerInvoices: CustomerInvoice[] = custInvRes.recordset.map((r) => ({
    id: str(r.Id),
    invoiceNumber: str(r.InvoiceNumber),
    piId: str(r.PiId),
    piNumber: str(r.PiNumber),
    challanId: optStr(r.ChallanId),
    challanNo: optStr(r.ChallanNo),
    customerName: str(r.CustomerName),
    retailer: str(r.Retailer),
    invoiceDate: str(r.InvoiceDate),
    dueDate: str(r.DueDate),
    currency: (str(r.Currency, 'USD') as CurrencyCode),
    conversionRate: num(r.ConversionRate, 120),
    subtotalUsd: num(r.SubtotalUsd),
    vatTaxPct: num(r.VatTaxPct),
    vatTaxUsd: num(r.VatTaxUsd),
    netReceivableUsd: num(r.NetReceivableUsd),
    netReceivableBdt: num(r.NetReceivableBdt),
    collectedAmountUsd: num(r.CollectedAmountUsd),
    status: (str(r.Status, 'Issued') as CustomerInvoice['status']),
    lines: invLinesByInv.get(str(r.Id)) || [],
    remarks: optStr(r.Remarks),
    createdBy: str(r.CreatedBy),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const recAllocsByRec = new Map<string, CustomerReceiptAllocation[]>();
  for (const a of custRecAllocRes.recordset) {
    const recId = str(a.ReceiptId);
    const list = recAllocsByRec.get(recId) || [];
    list.push({
      invoiceId: str(a.InvoiceId),
      invoiceNumber: str(a.InvoiceNumber),
      piNumber: str(a.PiNumber),
      allocatedAmountUsd: num(a.AllocatedAmountUsd),
    });
    recAllocsByRec.set(recId, list);
  }

  const customerReceipts: CustomerReceipt[] = custRecRes.recordset.map((r) => ({
    id: str(r.Id),
    receiptNumber: str(r.ReceiptNumber),
    customerName: str(r.CustomerName),
    receiptDate: str(r.ReceiptDate),
    paymentMethod: (str(r.PaymentMethod, 'LC Realization') as CustomerReceipt['paymentMethod']),
    bankReference: str(r.BankReference),
    currency: (str(r.Currency, 'USD') as CurrencyCode),
    conversionRate: num(r.ConversionRate, 120),
    receivedAmountUsd: num(r.ReceivedAmountUsd),
    allocatedAmountUsd: num(r.AllocatedAmountUsd),
    unallocatedAmountUsd: num(r.UnallocatedAmountUsd),
    isAdvance: bool(r.IsAdvance),
    allocations: recAllocsByRec.get(str(r.Id)) || [],
    status: (str(r.Status, 'Posted') as CustomerReceipt['status']),
    remarks: optStr(r.Remarks),
    createdBy: str(r.CreatedBy),
    createdAt: str(r.CreatedAt),
    isDemo: bool(r.IsDemo),
  }));

  const users: ErpUser[] = usersRes.recordset.map((r) => {
    let parsedPerms: ErpUser['pagePermissions'];
    const rawPerms = optStr(r.PagePermissionsJson);
    if (rawPerms) {
      try {
        const obj = JSON.parse(rawPerms);
        if (obj && typeof obj === 'object') parsedPerms = obj as ErpUser['pagePermissions'];
      } catch {
        parsedPerms = undefined;
      }
    }
    return {
      id: str(r.Id),
      fullName: str(r.FullName),
      username: optStr(r.Username),
      email: str(r.Email),
      department: str(r.Department),
      role: (str(r.RoleName, 'Read-Only Auditor') as ErpRole),
      status: (str(r.Status, 'Active') as 'Active' | 'Inactive'),
      passwordHash: optStr(r.PasswordHash),
      passwordUpdatedAt: optStr(r.PasswordUpdatedAt),
      pagePermissions: parsedPerms,
    };
  });

  const approvalLimits: ApprovalLimitConfig[] = limitsRes.recordset.map((r) => ({
    id: str(r.Id),
    documentType: (str(r.DocumentType) as ApprovalLimitConfig['documentType']),
    role: (str(r.RoleName) as ErpRole),
    maxAmountUsd: num(r.MaxAmountUsd),
    requireMakerChecker: bool(r.RequireMakerChecker),
  }));

  const auditLogs: AuditLogEntry[] = auditRes.recordset.map((r) => ({
    id: str(r.Id),
    timestamp: str(r.Timestamp),
    userName: str(r.UserName),
    userRole: (str(r.UserRole, 'Super Admin') as ErpRole),
    module: str(r.ModuleName),
    action: str(r.ActionName),
    documentRef: str(r.DocumentRef),
    details: str(r.Details),
  }));

  const importBatches: ImportBatchRecord[] = importsRes.recordset.map((r) => ({
    id: str(r.Id),
    batchCode: str(r.BatchCode),
    moduleName: str(r.ModuleName),
    fileName: str(r.FileName),
    importedAt: str(r.ImportedAt),
    importedBy: str(r.ImportedBy),
    totalRows: num(r.TotalRows),
    insertedRows: num(r.InsertedRows),
    updatedRows: num(r.UpdatedRows),
    errorRows: num(r.ErrorRows),
  }));

  const s = settingsRes.recordset[0] || {};
  let extendedSettings: Partial<ErpSettings> = {};
  const rawExtended = optStr(s.ExtendedConfigJson);
  if (rawExtended) {
    try {
      extendedSettings = JSON.parse(rawExtended) as Partial<ErpSettings>;
    } catch {
      extendedSettings = {};
    }
  }
  const settings: ErpSettings = {
    companyName: str(s.CompanyName, 'MAINETTI TLA SOLUTIONS BANGLADESH PVT. LTD.'),
    shortBrandName: extendedSettings.shortBrandName || undefined,
    appSubtitle: extendedSettings.appSubtitle || undefined,
    companyAddress: str(s.CompanyAddress, 'MOMIN NAGAR, GORAI, MIRZAPUR, TANGAIL, BANGLADESH'),
    dhamraiStoreAddress: str(s.DhamraiStoreAddress, 'VATARKHOLA, NAOGAON BAZAR-1800 DHAMRAI, DHAKA-1350'),
    factoryCountry: extendedSettings.factoryCountry || undefined,
    officePhone: extendedSettings.officePhone || undefined,
    officeEmail: extendedSettings.officeEmail || undefined,
    websiteUrl: extendedSettings.websiteUrl || undefined,
    authorizedSignatory: extendedSettings.authorizedSignatory || undefined,
    binNo: str(s.BinNo, '004781902-0406'),
    tinNo: str(s.TinNo, '565566959909'),
    companyLogoDataUri: optStr(s.CompanyLogoDataUri),
    poTermsNote: extendedSettings.poTermsNote || undefined,
    piTermsNote: extendedSettings.piTermsNote || undefined,
    challanReceiptNote: extendedSettings.challanReceiptNote || undefined,
    challanDeclarationNote: extendedSettings.challanDeclarationNote || undefined,
    theme: extendedSettings.theme || undefined,
    fieldCustomizations: extendedSettings.fieldCustomizations || undefined,
    defaultUsdToBdtRate: num(s.DefaultUsdToBdtRate, 120),
    defaultVatRatePct: num(s.DefaultVatRatePct, 15),
    defaultTdsRatePct: num(s.DefaultTdsRatePct, 5),
    defaultVdsRatePct: num(s.DefaultVdsRatePct, 10),
    costingMethod: (str(s.CostingMethod, 'Weighted Average Cost') as ErpSettings['costingMethod']),
    bankName: str(s.BankName),
    bankBranch: str(s.BankBranch),
    bankAccountNo: str(s.BankAccountNo),
    bankSwift: str(s.BankSwift),
    documentNumbers: {
      piPrefix: str(s.PiPrefix, 'MTLA'),
      poPrefix: str(s.PoPrefix, 'PO'),
      grnPrefix: str(s.GrnPrefix, 'GRN'),
      challanPrefix: str(s.ChallanPrefix, 'CH'),
      gatePassPrefix: str(s.GatePassPrefix, 'GP'),
      billPrefix: str(s.BillPrefix, 'BILL'),
      paymentPrefix: str(s.PaymentPrefix, 'PV'),
      invoicePrefix: optStr(s.InvoicePrefix),
      receiptPrefix: optStr(s.ReceiptPrefix),
      financialYear: str(s.FinancialYear, '2026'),
    },
    retailers: retailerMasters.filter((r) => r.status === 'Active').map((r) => r.name),
    customers,
  };

  return {
    artworks,
    priceBook,
    productOptions,
    retailerMasters,
    supplierMasters,
    warehouses,
    customerPIs,
    purchaseRequisitions,
    supplierPOs,
    grnStock,
    qualityInspections,
    stockMovements,
    stockReservations,
    supplierBills,
    supplierPayments,
    deliveryChallans,
    customerInvoices,
    customerReceipts,
    vehicles,
    users,
    activeUserId: str(s.ActiveUserId, users[0]?.id || 'usr-1'),
    approvalLimits,
    auditLogs,
    importBatches,
    settings,
  };
}

// ============================================================================
// ATOMIC FULL-STATE SYNC TO ALL 40 INDIVIDUAL SQL SERVER TABLES
// ============================================================================

export async function saveFullErpStateToSql(state: ErpDatabaseState): Promise<void> {
  const pool = await getSqlPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    // 1. Company Settings (Stored Procedure)
    const cfg = state.settings;
    await tx
      .request()
      .input('CompanyName', sql.NVarChar(250), str(cfg.companyName))
      .input('CompanyAddress', sql.NVarChar(400), str(cfg.companyAddress))
      .input('DhamraiStoreAddress', sql.NVarChar(400), str(cfg.dhamraiStoreAddress))
      .input('BinNo', sql.NVarChar(80), str(cfg.binNo))
      .input('TinNo', sql.NVarChar(80), str(cfg.tinNo))
      .input('CompanyLogoDataUri', sql.NVarChar(sql.MAX), cfg.companyLogoDataUri ?? null)
      .input('DefaultUsdToBdtRate', sql.Decimal(12, 4), num(cfg.defaultUsdToBdtRate, 120))
      .input('DefaultVatRatePct', sql.Decimal(6, 2), num(cfg.defaultVatRatePct, 15))
      .input('DefaultTdsRatePct', sql.Decimal(6, 2), num(cfg.defaultTdsRatePct, 5))
      .input('DefaultVdsRatePct', sql.Decimal(6, 2), num(cfg.defaultVdsRatePct, 10))
      .input('CostingMethod', sql.NVarChar(50), str(cfg.costingMethod, 'Weighted Average Cost'))
      .input('BankName', sql.NVarChar(160), str(cfg.bankName))
      .input('BankBranch', sql.NVarChar(160), str(cfg.bankBranch))
      .input('BankAccountNo', sql.NVarChar(100), str(cfg.bankAccountNo))
      .input('BankSwift', sql.NVarChar(60), str(cfg.bankSwift))
      .input('PiPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.piPrefix, 'MTLA'))
      .input('PoPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.poPrefix, 'PO'))
      .input('GrnPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.grnPrefix, 'GRN'))
      .input('ChallanPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.challanPrefix, 'CH'))
      .input('GatePassPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.gatePassPrefix, 'GP'))
      .input('BillPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.billPrefix, 'BILL'))
      .input('PaymentPrefix', sql.NVarChar(40), str(cfg.documentNumbers?.paymentPrefix, 'PV'))
      .input('InvoicePrefix', sql.NVarChar(40), cfg.documentNumbers?.invoicePrefix ?? null)
      .input('ReceiptPrefix', sql.NVarChar(40), cfg.documentNumbers?.receiptPrefix ?? null)
      .input('FinancialYear', sql.NVarChar(20), str(cfg.documentNumbers?.financialYear, '2026'))
      .input('ActiveUserId', sql.NVarChar(64), str(state.activeUserId, 'usr-1'))
      .execute('erp.usp_Sys_UpsertCompanySettings');

    await tx.request().query(`
      IF COL_LENGTH(N'erp.Sys_CompanySettings', N'ExtendedConfigJson') IS NULL
        ALTER TABLE erp.Sys_CompanySettings ADD ExtendedConfigJson NVARCHAR(MAX) NULL;
    `);

    await tx
      .request()
      .input(
        'ExtendedConfigJson',
        sql.NVarChar(sql.MAX),
        JSON.stringify({
          shortBrandName: cfg.shortBrandName ?? '',
          appSubtitle: cfg.appSubtitle ?? '',
          factoryCountry: cfg.factoryCountry ?? '',
          officePhone: cfg.officePhone ?? '',
          officeEmail: cfg.officeEmail ?? '',
          websiteUrl: cfg.websiteUrl ?? '',
          authorizedSignatory: cfg.authorizedSignatory ?? '',
          poTermsNote: cfg.poTermsNote ?? '',
          piTermsNote: cfg.piTermsNote ?? '',
          challanReceiptNote: cfg.challanReceiptNote ?? '',
          challanDeclarationNote: cfg.challanDeclarationNote ?? '',
          theme: cfg.theme ?? null,
          fieldCustomizations: cfg.fieldCustomizations ?? null,
        })
      )
      .query(`
        UPDATE erp.Sys_CompanySettings
           SET ExtendedConfigJson = @ExtendedConfigJson
         WHERE SettingKey = N'DEFAULT';
      `);

    // 2. Refresh Master Tables cleanly inside transaction so deletes & edits both stay in sync
    await tx.request().query(`
      DELETE FROM erp.Master_Customers;
      DELETE FROM erp.Master_Retailers;
      DELETE FROM erp.Master_Suppliers;
      DELETE FROM erp.Master_Warehouses;
      DELETE FROM erp.Master_Vehicles;
      DELETE FROM erp.Master_LabelProductTypes;
      DELETE FROM erp.Master_FoldFinishTypes;
      DELETE FROM erp.Master_MushakProductTypes;
      DELETE FROM erp.Master_UnitsOfMeasure;
      DELETE FROM erp.Master_MaterialsSubstrates;
      DELETE FROM erp.Master_ProductsArtworks;
      DELETE FROM erp.Master_SupplierPriceBook;
    `);

    for (const c of cfg.customers || []) await upsertCustomerInSql(c, tx);
    for (const r of state.retailerMasters || []) await upsertRetailerInSql(r, tx);
    for (const s of state.supplierMasters || []) await upsertSupplierInSql(s, tx);
    for (const w of state.warehouses || []) await upsertWarehouseInSql(w, tx);
    for (const v of state.vehicles || []) await upsertVehicleInSql(v, tx);
    for (const o of state.productOptions || []) await upsertProductOptionInSql(o, tx);
    for (const a of state.artworks || []) await upsertProductArtworkInSql(a, tx);
    for (const p of state.priceBook || [])
      await upsertPriceBookInSql(p, tx, { skipPriceApprovalGuard: true });

    // 3. Refresh Transactional Tables (Header deletions cascade cleanly to child lines)
    await tx.request().query(`
      DELETE FROM erp.Trans_CustomerPI_Header;
      DELETE FROM erp.Trans_PurchaseRequisitions;
      DELETE FROM erp.Trans_SupplierPO_Header;
      DELETE FROM erp.Trans_GRN_Header;
      DELETE FROM erp.Trans_QualityInspections;
      DELETE FROM erp.Trans_StockMovements;
      DELETE FROM erp.Trans_StockReservations;
      DELETE FROM erp.Trans_DeliveryChallan_Header;
      DELETE FROM erp.Trans_SupplierBills;
      DELETE FROM erp.Trans_SupplierPayments;
      DELETE FROM erp.Trans_CustomerInvoices;
      DELETE FROM erp.Trans_CustomerReceipts;
      DELETE FROM erp.Sys_Users;
      DELETE FROM erp.Sys_ApprovalLimits;
      DELETE FROM erp.Sys_AuditLogs;
      DELETE FROM erp.Sys_ImportBatches;
    `);

    // 3A. Customer PIs + Lines + Revisions + Approval History
    for (const pi of state.customerPIs || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(pi.id))
        .input('PiNumber', sql.NVarChar(60), str(pi.piNumber))
        .input('PiDate', sql.NVarChar(30), str(pi.piDate))
        .input('CustomerName', sql.NVarChar(200), str(pi.customerName))
        .input('DeliveryToName', sql.NVarChar(200), pi.deliveryToName ?? null)
        .input('CustomerAddress', sql.NVarChar(400), str(pi.customerAddress))
        .input('CustomerDeliveryAddress', sql.NVarChar(400), str(pi.customerDeliveryAddress))
        .input('CustomerBin', sql.NVarChar(80), str(pi.customerBin))
        .input('Retailer', sql.NVarChar(150), str(pi.retailer))
        .input('CustomerOrderRef', sql.NVarChar(160), str(pi.customerOrderRef))
        .input('Currency', sql.NVarChar(10), str(pi.currency, 'USD'))
        .input('PaymentTerms', sql.NVarChar(220), str(pi.paymentTerms))
        .input('ShippingTerm', sql.NVarChar(100), str(pi.shippingTerm))
        .input('ShippingMode', sql.NVarChar(100), str(pi.shippingMode))
        .input('LeadTimeDays', sql.Int, pi.leadTimeDays !== undefined ? Math.round(num(pi.leadTimeDays)) : null)
        .input('GlobalDiscountUsd', sql.Decimal(16, 4), pi.globalDiscountUsd ?? null)
        .input('EstCompletionDate', sql.NVarChar(30), str(pi.estCompletionDate))
        .input('Salesperson', sql.NVarChar(150), str(pi.salesperson))
        .input('DocumentCost', sql.Decimal(16, 4), pi.documentCost ?? null)
        .input('TransportCost', sql.Decimal(16, 4), pi.transportCost ?? null)
        .input('FreightCost', sql.Decimal(16, 4), pi.freightCost ?? null)
        .input('Status', sql.NVarChar(40), str(pi.status, 'Draft'))
        .input('RevisionNo', sql.Int, pi.revisionNo !== undefined ? Math.round(num(pi.revisionNo)) : null)
        .input('ApprovedBy', sql.NVarChar(150), pi.approvedBy ?? null)
        .input('ApprovedAt', sql.NVarChar(50), pi.approvedAt ?? null)
        .input('CreatedBy', sql.NVarChar(150), pi.createdBy ?? null)
        .input('GrandTotalQty', sql.Int, Math.round(num(pi.grandTotalQty)))
        .input('GrandTotalAmountUsd', sql.Decimal(18, 4), num(pi.grandTotalAmountUsd))
        .input('TotalNetWeightKgs', sql.Decimal(14, 4), num(pi.totalNetWeightKgs))
        .input('AmountInWords', sql.NVarChar(500), str(pi.amountInWords))
        .input('Remarks', sql.NVarChar(500), pi.remarks ?? null)
        .input('CreatedAt', sql.NVarChar(50), str(pi.createdAt))
        .input('IsDemo', sql.Bit, bool(pi.isDemo))
        .query(`
          INSERT INTO erp.Trans_CustomerPI_Header (
            Id, PiNumber, PiDate, CustomerName, DeliveryToName, CustomerAddress, CustomerDeliveryAddress,
            CustomerBin, Retailer, CustomerOrderRef, Currency, PaymentTerms, ShippingTerm, ShippingMode,
            LeadTimeDays, GlobalDiscountUsd, EstCompletionDate, Salesperson, DocumentCost, TransportCost,
            FreightCost, Status, RevisionNo, ApprovedBy, ApprovedAt, CreatedBy, GrandTotalQty,
            GrandTotalAmountUsd, TotalNetWeightKgs, AmountInWords, Remarks, CreatedAt, IsDemo
          ) VALUES (
            @Id, @PiNumber, @PiDate, @CustomerName, @DeliveryToName, @CustomerAddress, @CustomerDeliveryAddress,
            @CustomerBin, @Retailer, @CustomerOrderRef, @Currency, @PaymentTerms, @ShippingTerm, @ShippingMode,
            @LeadTimeDays, @GlobalDiscountUsd, @EstCompletionDate, @Salesperson, @DocumentCost, @TransportCost,
            @FreightCost, @Status, @RevisionNo, @ApprovedBy, @ApprovedAt, @CreatedBy, @GrandTotalQty,
            @GrandTotalAmountUsd, @TotalNetWeightKgs, @AmountInWords, @Remarks, @CreatedAt, @IsDemo
          )
        `);

      for (let i = 0; i < (pi.lines || []).length; i++) {
        const l = pi.lines[i];
        await tx
          .request()
          .input('Id', sql.NVarChar(64), str(l.id))
          .input('PiId', sql.NVarChar(64), str(pi.id))
          .input('LineOrder', sql.Int, i + 1)
          .input('ArtworkId', sql.NVarChar(64), str(l.artworkId))
          .input('ArtworkCode', sql.NVarChar(100), str(l.artworkCode))
          .input('ProductCode', sql.NVarChar(120), str(l.productCode))
          .input('ProductCodeErp', sql.NVarChar(250), str(l.productCodeErp))
          .input('ProductType', sql.NVarChar(120), l.productType ?? null)
          .input('ProductSize', sql.NVarChar(120), l.productSize ?? null)
          .input('CustomerOrderRef', sql.NVarChar(160), l.customerOrderRef ?? null)
          .input('BarcodeNo', sql.NVarChar(120), l.barcodeNo ?? null)
          .input('Description', sql.NVarChar(500), str(l.description))
          .input('Color', sql.NVarChar(120), str(l.color))
          .input('SizeMark', sql.NVarChar(100), str(l.sizeMark))
          .input('Unit', sql.NVarChar(30), l.unit ?? null)
          .input('HsCode', sql.NVarChar(50), str(l.hsCode))
          .input('UnitWeightGrams', sql.Decimal(12, 4), num(l.unitWeightGrams))
          .input('Qty', sql.Int, Math.round(num(l.qty)))
          .input('UnitPriceUsd', sql.Decimal(16, 6), num(l.unitPriceUsd))
          .input('DiscountPct', sql.Decimal(6, 2), l.discountPct ?? null)
          .input('TaxPct', sql.Decimal(6, 2), l.taxPct ?? null)
          .input('DeliverySchedule', sql.NVarChar(40), l.deliverySchedule ?? null)
          .input('LineTotalUsd', sql.Decimal(18, 4), num(l.lineTotalUsd))
          .input('SelectedSupplierName', sql.NVarChar(200), l.selectedSupplierName ?? null)
          .input('PreferredSupplierName', sql.NVarChar(200), l.preferredSupplierName ?? null)
          .input('PurchasePriceUsd', sql.Decimal(16, 6), l.purchasePriceUsd ?? null)
          .input('PurchaseCurrency', sql.NVarChar(10), l.purchaseCurrency ?? null)
          .input('SupplierOverrideReason', sql.NVarChar(300), l.supplierOverrideReason ?? null)
          .input('SupplierOverrideBy', sql.NVarChar(150), l.supplierOverrideBy ?? null)
          .input('PriceBookIdSnapshot', sql.NVarChar(64), l.priceBookIdSnapshot ?? null)
          .query(`
            INSERT INTO erp.Trans_CustomerPI_Lines (
              Id, PiId, LineOrder, ArtworkId, ArtworkCode, ProductCode, ProductCodeErp, ProductType,
              ProductSize, CustomerOrderRef, BarcodeNo, Description, Color, SizeMark, Unit, HsCode,
              UnitWeightGrams, Qty, UnitPriceUsd, DiscountPct, TaxPct, DeliverySchedule, LineTotalUsd,
              SelectedSupplierName, PreferredSupplierName, PurchasePriceUsd, PurchaseCurrency,
              SupplierOverrideReason, SupplierOverrideBy, PriceBookIdSnapshot
            ) VALUES (
              @Id, @PiId, @LineOrder, @ArtworkId, @ArtworkCode, @ProductCode, @ProductCodeErp, @ProductType,
              @ProductSize, @CustomerOrderRef, @BarcodeNo, @Description, @Color, @SizeMark, @Unit, @HsCode,
              @UnitWeightGrams, @Qty, @UnitPriceUsd, @DiscountPct, @TaxPct, @DeliverySchedule, @LineTotalUsd,
              @SelectedSupplierName, @PreferredSupplierName, @PurchasePriceUsd, @PurchaseCurrency,
              @SupplierOverrideReason, @SupplierOverrideBy, @PriceBookIdSnapshot
            )
          `);
      }

      for (const rev of pi.revisions || []) {
        await tx
          .request()
          .input('PiId', sql.NVarChar(64), str(pi.id))
          .input('RevisionNo', sql.Int, Math.round(num(rev.revisionNo)))
          .input('RevisionDate', sql.NVarChar(50), str(rev.date))
          .input('ChangedBy', sql.NVarChar(150), str(rev.changedBy))
          .input('Summary', sql.NVarChar(500), str(rev.summary))
          .input('PreviousAmountUsd', sql.Decimal(18, 4), num(rev.previousAmountUsd))
          .query(`
            INSERT INTO erp.Trans_CustomerPI_Revisions (PiId, RevisionNo, RevisionDate, ChangedBy, Summary, PreviousAmountUsd)
            VALUES (@PiId, @RevisionNo, @RevisionDate, @ChangedBy, @Summary, @PreviousAmountUsd)
          `);
      }

      for (const h of pi.approvalHistory || []) {
        await tx
          .request()
          .input('HistoryId', sql.NVarChar(64), str(h.id))
          .input('PiId', sql.NVarChar(64), str(pi.id))
          .input('ActionDate', sql.NVarChar(50), str(h.date))
          .input('UserName', sql.NVarChar(150), str(h.userName))
          .input('UserRole', sql.NVarChar(80), str(h.userRole))
          .input('PreviousStatus', sql.NVarChar(40), str(h.previousStatus))
          .input('NewStatus', sql.NVarChar(40), str(h.newStatus))
          .input('Remarks', sql.NVarChar(500), str(h.remarks))
          .query(`
            INSERT INTO erp.Trans_CustomerPI_ApprovalHistory (HistoryId, PiId, ActionDate, UserName, UserRole, PreviousStatus, NewStatus, Remarks)
            VALUES (@HistoryId, @PiId, @ActionDate, @UserName, @UserRole, @PreviousStatus, @NewStatus, @Remarks)
          `);
      }
    }

    // 3B. Purchase Requisitions
    for (const pr of state.purchaseRequisitions || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(pr.id))
        .input('PrNumber', sql.NVarChar(60), str(pr.prNumber))
        .input('PrDate', sql.NVarChar(30), str(pr.prDate))
        .input('RequiredDate', sql.NVarChar(30), str(pr.requiredDate))
        .input('RequestedBy', sql.NVarChar(150), str(pr.requestedBy))
        .input('Department', sql.NVarChar(120), str(pr.department))
        .input('PiId', sql.NVarChar(64), str(pr.piId))
        .input('PiNumber', sql.NVarChar(60), str(pr.piNumber))
        .input('Retailer', sql.NVarChar(150), str(pr.retailer))
        .input('ProductCode', sql.NVarChar(120), str(pr.productCode))
        .input('ProductCodeErp', sql.NVarChar(250), str(pr.productCodeErp))
        .input('Description', sql.NVarChar(500), str(pr.description))
        .input('RequiredQty', sql.Int, Math.round(num(pr.requiredQty)))
        .input('AvailableStockQty', sql.Int, Math.round(num(pr.availableStockQty)))
        .input('RequiredPurchaseQty', sql.Int, Math.round(num(pr.requiredPurchaseQty)))
        .input('PreferredSupplier', sql.NVarChar(200), str(pr.preferredSupplier))
        .input('ApprovalStatus', sql.NVarChar(40), str(pr.approvalStatus, 'Draft'))
        .input('LinkedPoNumber', sql.NVarChar(60), pr.linkedPoNumber ?? null)
        .input('Remarks', sql.NVarChar(500), pr.remarks ?? null)
        .input('CreatedAt', sql.NVarChar(50), str(pr.createdAt))
        .input('IsDemo', sql.Bit, bool(pr.isDemo))
        .query(`
          INSERT INTO erp.Trans_PurchaseRequisitions (
            Id, PrNumber, PrDate, RequiredDate, RequestedBy, Department, PiId, PiNumber, Retailer,
            ProductCode, ProductCodeErp, Description, RequiredQty, AvailableStockQty, RequiredPurchaseQty,
            PreferredSupplier, ApprovalStatus, LinkedPoNumber, Remarks, CreatedAt, IsDemo
          ) VALUES (
            @Id, @PrNumber, @PrDate, @RequiredDate, @RequestedBy, @Department, @PiId, @PiNumber, @Retailer,
            @ProductCode, @ProductCodeErp, @Description, @RequiredQty, @AvailableStockQty, @RequiredPurchaseQty,
            @PreferredSupplier, @ApprovalStatus, @LinkedPoNumber, @Remarks, @CreatedAt, @IsDemo
          )
        `);
    }

    // 3C. Supplier POs + Lines + Amendments + Approval History
    for (const po of state.supplierPOs || []) {
      const poTax = resolveServerPoTaxModes(po.vdsMode, po.tdsMode, po.vdsTdsMode);
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(po.id))
        .input('PoNumber', sql.NVarChar(60), str(po.poNumber))
        .input('PoDate', sql.NVarChar(30), str(po.poDate))
        .input('PiId', sql.NVarChar(64), str(po.piId))
        .input('PiNumber', sql.NVarChar(60), str(po.piNumber))
        .input('PrNumber', sql.NVarChar(60), po.prNumber ?? null)
        .input('Retailer', sql.NVarChar(150), str(po.retailer))
        .input('SupplierName', sql.NVarChar(200), str(po.supplierName))
        .input('SupplierAddress', sql.NVarChar(400), str(po.supplierAddress))
        .input('SupplierContact', sql.NVarChar(150), str(po.supplierContact))
        .input('SupplierEmail', sql.NVarChar(180), str(po.supplierEmail))
        .input('DeliverTo', sql.NVarChar(400), str(po.deliverTo))
        .input('ExpectedDeliveryDate', sql.NVarChar(30), str(po.expectedDeliveryDate))
        .input('Currency', sql.NVarChar(10), str(po.currency, 'USD'))
        .input('PaymentTerms', sql.NVarChar(220), po.paymentTerms ?? null)
        .input('DeliveryTerms', sql.NVarChar(220), po.deliveryTerms ?? null)
        .input('VdsTdsMode', sql.NVarChar(20), poTax.vdsTdsMode)
        .input('VdsMode', sql.NVarChar(20), poTax.vdsMode)
        .input('TdsMode', sql.NVarChar(20), poTax.tdsMode)
        .input('ConversionRate', sql.Decimal(12, 4), num(po.conversionRate, 120))
        .input('Status', sql.NVarChar(40), str(po.status, 'Draft'))
        .input('CreatedBy', sql.NVarChar(150), po.createdBy ?? null)
        .input('ApprovedBy', sql.NVarChar(150), po.approvedBy ?? null)
        .input('IssuedAt', sql.NVarChar(50), po.issuedAt ?? null)
        .input('AcknowledgedAt', sql.NVarChar(50), po.acknowledgedAt ?? null)
        .input('SupplierConfirmRef', sql.NVarChar(150), po.supplierConfirmRef ?? null)
        .input('ReprintCount', sql.Int, po.reprintCount !== undefined ? Math.round(num(po.reprintCount)) : null)
        .input('TotalQty', sql.Int, Math.round(num(po.totalQty)))
        .input('TotalAmountUsd', sql.Decimal(18, 4), num(po.totalAmountUsd))
        .input('TotalPackets', sql.Int, Math.round(num(po.totalPackets)))
        .input('CreatedAt', sql.NVarChar(50), str(po.createdAt))
        .input('IsDemo', sql.Bit, bool(po.isDemo))
        .query(`
          INSERT INTO erp.Trans_SupplierPO_Header (
            Id, PoNumber, PoDate, PiId, PiNumber, PrNumber, Retailer, SupplierName, SupplierAddress,
            SupplierContact, SupplierEmail, DeliverTo, ExpectedDeliveryDate, Currency, PaymentTerms,
            DeliveryTerms, VdsTdsMode, VdsMode, TdsMode, ConversionRate, Status, CreatedBy, ApprovedBy, IssuedAt,
            AcknowledgedAt, SupplierConfirmRef, ReprintCount, TotalQty, TotalAmountUsd, TotalPackets,
            CreatedAt, IsDemo
          ) VALUES (
            @Id, @PoNumber, @PoDate, @PiId, @PiNumber, @PrNumber, @Retailer, @SupplierName, @SupplierAddress,
            @SupplierContact, @SupplierEmail, @DeliverTo, @ExpectedDeliveryDate, @Currency, @PaymentTerms,
            @DeliveryTerms, @VdsTdsMode, @VdsMode, @TdsMode, @ConversionRate, @Status, @CreatedBy, @ApprovedBy, @IssuedAt,
            @AcknowledgedAt, @SupplierConfirmRef, @ReprintCount, @TotalQty, @TotalAmountUsd, @TotalPackets,
            @CreatedAt, @IsDemo
          )
        `);

      for (let i = 0; i < (po.lines || []).length; i++) {
        const l = po.lines[i];
        await tx
          .request()
          .input('Id', sql.NVarChar(64), str(l.id))
          .input('PoId', sql.NVarChar(64), str(po.id))
          .input('LineOrder', sql.Int, i + 1)
          .input('PiLineId', sql.NVarChar(64), str(l.piLineId))
          .input('PiNumber', sql.NVarChar(60), l.piNumber ?? null)
          .input('ArtworkCode', sql.NVarChar(100), str(l.artworkCode))
          .input('ProductCode', sql.NVarChar(120), str(l.productCode))
          .input('ProductCodeErp', sql.NVarChar(250), str(l.productCodeErp))
          .input('CustomerOrderRef', sql.NVarChar(160), l.customerOrderRef ?? null)
          .input('BarcodeNo', sql.NVarChar(120), l.barcodeNo ?? null)
          .input('ProductType', sql.NVarChar(120), l.productType ?? null)
          .input('MushakProductName', sql.NVarChar(160), l.mushakProductName ?? null)
          .input('HsCode', sql.NVarChar(50), l.hsCode ?? null)
          .input('Description', sql.NVarChar(500), str(l.description))
          .input('Color', sql.NVarChar(120), str(l.color))
          .input('SizeMark', sql.NVarChar(100), str(l.sizeMark))
          .input('OrderQty', sql.Int, Math.round(num(l.orderQty)))
          .input('UnitPriceUsd', sql.Decimal(16, 6), num(l.unitPriceUsd))
          .input('LineTotalUsd', sql.Decimal(18, 4), num(l.lineTotalUsd))
          .input('PcsPerPacket', sql.Int, Math.round(num(l.pcsPerPacket, 2500)))
          .input('TotalPackets', sql.Int, Math.round(num(l.totalPackets, 1)))
          .query(`
            INSERT INTO erp.Trans_SupplierPO_Lines (
              Id, PoId, LineOrder, PiLineId, PiNumber, ArtworkCode, ProductCode, ProductCodeErp,
              CustomerOrderRef, BarcodeNo, ProductType, MushakProductName, HsCode, Description,
              Color, SizeMark, OrderQty, UnitPriceUsd, LineTotalUsd, PcsPerPacket, TotalPackets
            ) VALUES (
              @Id, @PoId, @LineOrder, @PiLineId, @PiNumber, @ArtworkCode, @ProductCode, @ProductCodeErp,
              @CustomerOrderRef, @BarcodeNo, @ProductType, @MushakProductName, @HsCode, @Description,
              @Color, @SizeMark, @OrderQty, @UnitPriceUsd, @LineTotalUsd, @PcsPerPacket, @TotalPackets
            )
          `);
      }

      for (const am of po.amendments || []) {
        await tx
          .request()
          .input('PoId', sql.NVarChar(64), str(po.id))
          .input('AmendmentNo', sql.Int, Math.round(num(am.amendmentNo)))
          .input('AmendmentDate', sql.NVarChar(50), str(am.date))
          .input('AmendedBy', sql.NVarChar(150), str(am.amendedBy))
          .input('Reason', sql.NVarChar(500), str(am.reason))
          .input('PreviousTotalUsd', sql.Decimal(18, 4), num(am.previousTotalUsd))
          .input('PreviousTotalQty', sql.Int, Math.round(num(am.previousTotalQty)))
          .query(`
            INSERT INTO erp.Trans_SupplierPO_Amendments (PoId, AmendmentNo, AmendmentDate, AmendedBy, Reason, PreviousTotalUsd, PreviousTotalQty)
            VALUES (@PoId, @AmendmentNo, @AmendmentDate, @AmendedBy, @Reason, @PreviousTotalUsd, @PreviousTotalQty)
          `);
      }

      for (const h of po.approvalHistory || []) {
        await tx
          .request()
          .input('HistoryId', sql.NVarChar(64), str(h.id))
          .input('PoId', sql.NVarChar(64), str(po.id))
          .input('ActionDate', sql.NVarChar(50), str(h.date))
          .input('UserName', sql.NVarChar(150), str(h.userName))
          .input('UserRole', sql.NVarChar(80), str(h.userRole))
          .input('PreviousStatus', sql.NVarChar(40), str(h.previousStatus))
          .input('NewStatus', sql.NVarChar(40), str(h.newStatus))
          .input('Remarks', sql.NVarChar(500), str(h.remarks))
          .query(`
            INSERT INTO erp.Trans_SupplierPO_ApprovalHistory (HistoryId, PoId, ActionDate, UserName, UserRole, PreviousStatus, NewStatus, Remarks)
            VALUES (@HistoryId, @PoId, @ActionDate, @UserName, @UserRole, @PreviousStatus, @NewStatus, @Remarks)
          `);
      }
    }

    // 3D. GRN Header & Lines
    for (const g of state.grnStock || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(g.id))
        .input('GrnNumber', sql.NVarChar(60), str(g.grnNumber))
        .input('PoId', sql.NVarChar(64), str(g.poId))
        .input('PoNumber', sql.NVarChar(60), str(g.poNumber))
        .input('SupplierName', sql.NVarChar(200), str(g.supplierName))
        .input('SupplierChallanNo', sql.NVarChar(100), str(g.supplierChallanNo))
        .input('ReceiveDate', sql.NVarChar(30), str(g.receiveDate))
        .input('WarehouseName', sql.NVarChar(160), g.warehouseName ?? null)
        .input('ReceivedBy', sql.NVarChar(150), g.receivedBy ?? null)
        .input('VerificationStatus', sql.NVarChar(40), g.verificationStatus ?? null)
        .input('VerifiedBy', sql.NVarChar(150), g.verifiedBy ?? null)
        .input('VerifiedAt', sql.NVarChar(50), g.verifiedAt ?? null)
        .input('OverReceiptApprovedBy', sql.NVarChar(150), g.overReceiptApprovedBy ?? null)
        .input('QcStatus', sql.NVarChar(40), g.qcStatus ?? null)
        .input('InspectorName', sql.NVarChar(150), g.inspectorName ?? null)
        .input('Remarks', sql.NVarChar(500), str(g.remarks))
        .input('TotalReceivedQty', sql.Int, Math.round(num(g.totalReceivedQty)))
        .input('TotalRejectedQty', sql.Int, Math.round(num(g.totalRejectedQty)))
        .input('TotalAcceptedQty', sql.Int, Math.round(num(g.totalAcceptedQty)))
        .input('CreatedAt', sql.NVarChar(50), str(g.createdAt))
        .input('IsDemo', sql.Bit, bool(g.isDemo))
        .query(`
          INSERT INTO erp.Trans_GRN_Header (
            Id, GrnNumber, PoId, PoNumber, SupplierName, SupplierChallanNo, ReceiveDate, WarehouseName,
            ReceivedBy, VerificationStatus, VerifiedBy, VerifiedAt, OverReceiptApprovedBy, QcStatus,
            InspectorName, Remarks, TotalReceivedQty, TotalRejectedQty, TotalAcceptedQty, CreatedAt, IsDemo
          ) VALUES (
            @Id, @GrnNumber, @PoId, @PoNumber, @SupplierName, @SupplierChallanNo, @ReceiveDate, @WarehouseName,
            @ReceivedBy, @VerificationStatus, @VerifiedBy, @VerifiedAt, @OverReceiptApprovedBy, @QcStatus,
            @InspectorName, @Remarks, @TotalReceivedQty, @TotalRejectedQty, @TotalAcceptedQty, @CreatedAt, @IsDemo
          )
        `);

      for (const l of g.lines || []) {
        await tx
          .request()
          .input('GrnId', sql.NVarChar(64), str(g.id))
          .input('PoLineId', sql.NVarChar(64), str(l.poLineId))
          .input('ProductCode', sql.NVarChar(120), str(l.productCode))
          .input('ProductCodeErp', sql.NVarChar(250), str(l.productCodeErp))
          .input('Description', sql.NVarChar(500), str(l.description))
          .input('Color', sql.NVarChar(120), str(l.color))
          .input('SizeMark', sql.NVarChar(100), str(l.sizeMark))
          .input('OrderedQty', sql.Int, Math.round(num(l.orderedQty)))
          .input('PreviouslyReceivedQty', sql.Int, l.previouslyReceivedQty !== undefined ? Math.round(num(l.previouslyReceivedQty)) : null)
          .input('ReceivedQty', sql.Int, Math.round(num(l.receivedQty)))
          .input('RejectedQty', sql.Int, Math.round(num(l.rejectedQty)))
          .input('DamageQty', sql.Int, l.damageQty !== undefined ? Math.round(num(l.damageQty)) : null)
          .input('AcceptedQty', sql.Int, Math.round(num(l.acceptedQty)))
          .input('BalanceQty', sql.Int, l.balanceQty !== undefined ? Math.round(num(l.balanceQty)) : null)
          .input('UnitPriceUsd', sql.Decimal(16, 6), num(l.unitPriceUsd))
          .query(`
            INSERT INTO erp.Trans_GRN_Lines (
              GrnId, PoLineId, ProductCode, ProductCodeErp, Description, Color, SizeMark, OrderedQty,
              PreviouslyReceivedQty, ReceivedQty, RejectedQty, DamageQty, AcceptedQty, BalanceQty, UnitPriceUsd
            ) VALUES (
              @GrnId, @PoLineId, @ProductCode, @ProductCodeErp, @Description, @Color, @SizeMark, @OrderedQty,
              @PreviouslyReceivedQty, @ReceivedQty, @RejectedQty, @DamageQty, @AcceptedQty, @BalanceQty, @UnitPriceUsd
            )
          `);
      }
    }

    // 3E. Quality Inspections, Stock Movements, Stock Reservations
    for (const q of state.qualityInspections || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(q.id))
        .input('GrnId', sql.NVarChar(64), str(q.grnId))
        .input('GrnNumber', sql.NVarChar(60), str(q.grnNumber))
        .input('PoNumber', sql.NVarChar(60), str(q.poNumber))
        .input('SupplierName', sql.NVarChar(200), str(q.supplierName))
        .input('ProductCode', sql.NVarChar(120), str(q.productCode))
        .input('ReceivedQty', sql.Int, Math.round(num(q.receivedQty)))
        .input('AcceptedQty', sql.Int, Math.round(num(q.acceptedQty)))
        .input('RejectedQty', sql.Int, Math.round(num(q.rejectedQty)))
        .input('InspectionDate', sql.NVarChar(30), str(q.inspectionDate))
        .input('Inspector', sql.NVarChar(150), str(q.inspector))
        .input('Result', sql.NVarChar(40), str(q.result, 'Pending Inspection'))
        .input('RejectionReason', sql.NVarChar(400), str(q.rejectionReason))
        .input('ReplacementRequired', sql.Bit, bool(q.replacementRequired))
        .input('ClaimReference', sql.NVarChar(100), str(q.claimReference))
        .input('CreatedAt', sql.NVarChar(50), str(q.createdAt))
        .query(`
          INSERT INTO erp.Trans_QualityInspections (
            Id, GrnId, GrnNumber, PoNumber, SupplierName, ProductCode, ReceivedQty, AcceptedQty,
            RejectedQty, InspectionDate, Inspector, Result, RejectionReason, ReplacementRequired,
            ClaimReference, CreatedAt
          ) VALUES (
            @Id, @GrnId, @GrnNumber, @PoNumber, @SupplierName, @ProductCode, @ReceivedQty, @AcceptedQty,
            @RejectedQty, @InspectionDate, @Inspector, @Result, @RejectionReason, @ReplacementRequired,
            @ClaimReference, @CreatedAt
          )
        `);
    }

    for (const sm of state.stockMovements || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(sm.id))
        .input('TransactionDate', sql.NVarChar(30), str(sm.transactionDate))
        .input('Warehouse', sql.NVarChar(160), str(sm.warehouse))
        .input('Location', sql.NVarChar(100), str(sm.location))
        .input('ProductCode', sql.NVarChar(120), str(sm.productCode))
        .input('ProductCodeErp', sql.NVarChar(250), str(sm.productCodeErp))
        .input('PiNumber', sql.NVarChar(60), str(sm.piNumber))
        .input('PoNumber', sql.NVarChar(60), str(sm.poNumber))
        .input('ReferenceDoc', sql.NVarChar(100), str(sm.referenceDoc))
        .input('TransactionType', sql.NVarChar(50), str(sm.transactionType))
        .input('InQty', sql.Int, Math.round(num(sm.inQty)))
        .input('OutQty', sql.Int, Math.round(num(sm.outQty)))
        .input('UnitCostUsd', sql.Decimal(16, 6), num(sm.unitCostUsd))
        .input('CreatedBy', sql.NVarChar(150), str(sm.createdBy))
        .query(`
          INSERT INTO erp.Trans_StockMovements (
            Id, TransactionDate, Warehouse, Location, ProductCode, ProductCodeErp, PiNumber, PoNumber,
            ReferenceDoc, TransactionType, InQty, OutQty, UnitCostUsd, CreatedBy
          ) VALUES (
            @Id, @TransactionDate, @Warehouse, @Location, @ProductCode, @ProductCodeErp, @PiNumber, @PoNumber,
            @ReferenceDoc, @TransactionType, @InQty, @OutQty, @UnitCostUsd, @CreatedBy
          )
        `);
    }

    for (const sr of state.stockReservations || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(sr.id))
        .input('PiNumber', sql.NVarChar(60), str(sr.piNumber))
        .input('ProductCodeErp', sql.NVarChar(250), str(sr.productCodeErp))
        .input('Warehouse', sql.NVarChar(160), str(sr.warehouse))
        .input('ReservedQty', sql.Int, Math.round(num(sr.reservedQty)))
        .input('ReservedBy', sql.NVarChar(150), str(sr.reservedBy))
        .input('ReservedDate', sql.NVarChar(30), str(sr.reservedDate))
        .input('Status', sql.NVarChar(30), str(sr.status, 'Active'))
        .query(`
          INSERT INTO erp.Trans_StockReservations (Id, PiNumber, ProductCodeErp, Warehouse, ReservedQty, ReservedBy, ReservedDate, Status)
          VALUES (@Id, @PiNumber, @ProductCodeErp, @Warehouse, @ReservedQty, @ReservedBy, @ReservedDate, @Status)
        `);
    }

    // 3F. Delivery Challans & Lines
    for (const ch of state.deliveryChallans || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(ch.id))
        .input('ChallanNo', sql.NVarChar(60), str(ch.challanNo))
        .input('GatePassNo', sql.NVarChar(60), ch.gatePassNo ?? null)
        .input('DeliveryDate', sql.NVarChar(30), str(ch.deliveryDate))
        .input('GateExitTime', sql.NVarChar(30), ch.gateExitTime ?? null)
        .input('WarehouseName', sql.NVarChar(160), ch.warehouseName ?? null)
        .input('PiId', sql.NVarChar(64), str(ch.piId))
        .input('PiNumber', sql.NVarChar(60), str(ch.piNumber))
        .input('Retailer', sql.NVarChar(150), str(ch.retailer))
        .input('CustomerName', sql.NVarChar(200), str(ch.customerName))
        .input('DeliveryToName', sql.NVarChar(200), ch.deliveryToName ?? null)
        .input('CustomerBillingAddress', sql.NVarChar(400), str(ch.customerBillingAddress))
        .input('CustomerDeliveryAddress', sql.NVarChar(400), str(ch.customerDeliveryAddress))
        .input('VehicleNo', sql.NVarChar(60), str(ch.vehicleNo))
        .input('DriverName', sql.NVarChar(150), str(ch.driverName))
        .input('DriverPhone', sql.NVarChar(50), str(ch.driverPhone))
        .input('CartonCount', sql.Int, Math.round(num(ch.cartonCount)))
        .input('TotalPacketQty', sql.Int, ch.totalPacketQty !== undefined ? Math.round(num(ch.totalPacketQty)) : null)
        .input('NoOfDelivery', sql.NVarChar(30), ch.noOfDelivery ?? null)
        .input('ProductCategory', sql.NVarChar(120), ch.productCategory ?? null)
        .input('Remarks', sql.NVarChar(500), str(ch.remarks))
        .input('TotalDispatchQty', sql.Int, Math.round(num(ch.totalDispatchQty)))
        .input('TotalValueUsd', sql.Decimal(18, 4), num(ch.totalValueUsd))
        .input('TotalValueBdt', sql.Decimal(18, 2), num(ch.totalValueBdt))
        .input('DeliveryClassification', sql.NVarChar(40), str(ch.deliveryClassification, 'Part Delivery'))
        .input('PodStatus', sql.NVarChar(40), ch.podStatus ?? null)
        .input('PodDate', sql.NVarChar(30), ch.podDate ?? null)
        .input('PodReceivedBy', sql.NVarChar(150), ch.podReceivedBy ?? null)
        .input('PodRemarks', sql.NVarChar(400), ch.podRemarks ?? null)
        .input('CreatedAt', sql.NVarChar(50), str(ch.createdAt))
        .input('IsDemo', sql.Bit, bool(ch.isDemo))
        .query(`
          INSERT INTO erp.Trans_DeliveryChallan_Header (
            Id, ChallanNo, GatePassNo, DeliveryDate, GateExitTime, WarehouseName, PiId, PiNumber, Retailer,
            CustomerName, DeliveryToName, CustomerBillingAddress, CustomerDeliveryAddress, VehicleNo,
            DriverName, DriverPhone, CartonCount, TotalPacketQty, NoOfDelivery, ProductCategory, Remarks,
            TotalDispatchQty, TotalValueUsd, TotalValueBdt, DeliveryClassification, PodStatus, PodDate,
            PodReceivedBy, PodRemarks, CreatedAt, IsDemo
          ) VALUES (
            @Id, @ChallanNo, @GatePassNo, @DeliveryDate, @GateExitTime, @WarehouseName, @PiId, @PiNumber, @Retailer,
            @CustomerName, @DeliveryToName, @CustomerBillingAddress, @CustomerDeliveryAddress, @VehicleNo,
            @DriverName, @DriverPhone, @CartonCount, @TotalPacketQty, @NoOfDelivery, @ProductCategory, @Remarks,
            @TotalDispatchQty, @TotalValueUsd, @TotalValueBdt, @DeliveryClassification, @PodStatus, @PodDate,
            @PodReceivedBy, @PodRemarks, @CreatedAt, @IsDemo
          )
        `);

      for (const l of ch.lines || []) {
        await tx
          .request()
          .input('ChallanId', sql.NVarChar(64), str(ch.id))
          .input('PiLineId', sql.NVarChar(64), str(l.piLineId))
          .input('ProductCode', sql.NVarChar(120), str(l.productCode))
          .input('ProductCodeErp', sql.NVarChar(250), str(l.productCodeErp))
          .input('CustomerOrderRef', sql.NVarChar(160), l.customerOrderRef ?? null)
          .input('Unit', sql.NVarChar(30), l.unit ?? null)
          .input('Description', sql.NVarChar(500), str(l.description))
          .input('Color', sql.NVarChar(120), str(l.color))
          .input('SizeMark', sql.NVarChar(100), str(l.sizeMark))
          .input('PiOrderQty', sql.Int, Math.round(num(l.piOrderQty)))
          .input('PreviouslyDeliveredQty', sql.Int, Math.round(num(l.previouslyDeliveredQty)))
          .input('DispatchQty', sql.Int, Math.round(num(l.dispatchQty)))
          .input('PacketQty', sql.Int, l.packetQty !== undefined ? Math.round(num(l.packetQty)) : null)
          .input('ReturnedQty', sql.Int, l.returnedQty !== undefined ? Math.round(num(l.returnedQty)) : null)
          .input('UnitPriceUsd', sql.Decimal(16, 6), num(l.unitPriceUsd))
          .input('LineValueUsd', sql.Decimal(18, 4), num(l.lineValueUsd))
          .input('LineClassification', sql.NVarChar(40), str(l.lineClassification, 'Part Delivery'))
          .query(`
            INSERT INTO erp.Trans_DeliveryChallan_Lines (
              ChallanId, PiLineId, ProductCode, ProductCodeErp, CustomerOrderRef, Unit, Description,
              Color, SizeMark, PiOrderQty, PreviouslyDeliveredQty, DispatchQty, PacketQty, ReturnedQty,
              UnitPriceUsd, LineValueUsd, LineClassification
            ) VALUES (
              @ChallanId, @PiLineId, @ProductCode, @ProductCodeErp, @CustomerOrderRef, @Unit, @Description,
              @Color, @SizeMark, @PiOrderQty, @PreviouslyDeliveredQty, @DispatchQty, @PacketQty, @ReturnedQty,
              @UnitPriceUsd, @LineValueUsd, @LineClassification
            )
          `);
      }
    }

    // 3G. Supplier Bills & Payments
    for (const b of state.supplierBills || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(b.id))
        .input('BillRefNo', sql.NVarChar(100), str(b.billRefNo))
        .input('PoId', sql.NVarChar(64), str(b.poId))
        .input('PoNumber', sql.NVarChar(60), str(b.poNumber))
        .input('SupplierName', sql.NVarChar(200), str(b.supplierName))
        .input('SupplierContact', sql.NVarChar(150), str(b.supplierContact))
        .input('SupplierPhone', sql.NVarChar(60), str(b.supplierPhone))
        .input('SupplierEmail', sql.NVarChar(180), str(b.supplierEmail))
        .input('GrnDate', sql.NVarChar(30), str(b.grnDate))
        .input('BillDate', sql.NVarChar(30), str(b.billDate))
        .input('DueDate', sql.NVarChar(30), b.dueDate ?? null)
        .input('BilledQty', sql.Int, Math.round(num(b.billedQty)))
        .input('PoOrderedQty', sql.Int, b.poOrderedQty !== undefined ? Math.round(num(b.poOrderedQty)) : null)
        .input('GrnAcceptedQty', sql.Int, Math.round(num(b.grnAcceptedQty)))
        .input('PoUnitPriceUsd', sql.Decimal(16, 6), num(b.poUnitPriceUsd))
        .input('BilledUnitPriceUsd', sql.Decimal(16, 6), b.billedUnitPriceUsd ?? null)
        .input('BilledAmountUsd', sql.Decimal(18, 4), num(b.billedAmountUsd))
        .input('AdditionalChargesBdt', sql.Decimal(18, 2), b.additionalChargesBdt ?? null)
        .input('FinanceUsdToBdtRate', sql.Decimal(12, 4), num(b.financeUsdToBdtRate, 120))
        .input('GrossBdt', sql.Decimal(18, 2), num(b.grossBdt))
        .input('VdsBdt', sql.Decimal(18, 2), num(b.vdsBdt))
        .input('TdsBdt', sql.Decimal(18, 2), num(b.tdsBdt))
        .input('NetPayableBdt', sql.Decimal(18, 2), num(b.netPayableBdt))
        .input('AmountPaidBdt', sql.Decimal(18, 2), b.amountPaidBdt ?? null)
        .input('ThreeWayMatchStatus', sql.NVarChar(40), b.threeWayMatchStatus ?? null)
        .input('ExceptionApprovedBy', sql.NVarChar(150), b.exceptionApprovedBy ?? null)
        .input('ExceptionRemarks', sql.NVarChar(400), b.exceptionRemarks ?? null)
        .input('SignedDhamraiChallan', sql.Bit, bool(b.compliance?.signedDhamraiChallan))
        .input('Mushak63Submitted', sql.Bit, bool(b.compliance?.mushak63Submitted))
        .input('TinVerified', sql.Bit, bool(b.compliance?.tinVerified))
        .input('ReplacementSlaCleared', sql.Bit, bool(b.compliance?.replacementSlaCleared))
        .input('Stage', sql.NVarChar(50), str(b.stage, 'Docs Incomplete'))
        .input('Notes', sql.NVarChar(500), str(b.notes))
        .input('PaidDate', sql.NVarChar(30), b.paidDate ?? null)
        .input('CreatedAt', sql.NVarChar(50), str(b.createdAt))
        .input('IsDemo', sql.Bit, bool(b.isDemo))
        .query(`
          INSERT INTO erp.Trans_SupplierBills (
            Id, BillRefNo, PoId, PoNumber, SupplierName, SupplierContact, SupplierPhone, SupplierEmail,
            GrnDate, BillDate, DueDate, BilledQty, PoOrderedQty, GrnAcceptedQty, PoUnitPriceUsd,
            BilledUnitPriceUsd, BilledAmountUsd, AdditionalChargesBdt, FinanceUsdToBdtRate, GrossBdt,
            VdsBdt, TdsBdt, NetPayableBdt, AmountPaidBdt, ThreeWayMatchStatus, ExceptionApprovedBy,
            ExceptionRemarks, SignedDhamraiChallan, Mushak63Submitted, TinVerified,
            ReplacementSlaCleared, Stage, Notes, PaidDate, CreatedAt, IsDemo
          ) VALUES (
            @Id, @BillRefNo, @PoId, @PoNumber, @SupplierName, @SupplierContact, @SupplierPhone, @SupplierEmail,
            @GrnDate, @BillDate, @DueDate, @BilledQty, @PoOrderedQty, @GrnAcceptedQty, @PoUnitPriceUsd,
            @BilledUnitPriceUsd, @BilledAmountUsd, @AdditionalChargesBdt, @FinanceUsdToBdtRate, @GrossBdt,
            @VdsBdt, @TdsBdt, @NetPayableBdt, @AmountPaidBdt, @ThreeWayMatchStatus, @ExceptionApprovedBy,
            @ExceptionRemarks, @SignedDhamraiChallan, @Mushak63Submitted, @TinVerified,
            @ReplacementSlaCleared, @Stage, @Notes, @PaidDate, @CreatedAt, @IsDemo
          )
        `);
    }

    for (const pay of state.supplierPayments || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(pay.id))
        .input('VoucherNumber', sql.NVarChar(60), str(pay.voucherNumber))
        .input('SupplierName', sql.NVarChar(200), str(pay.supplierName))
        .input('BillId', sql.NVarChar(64), str(pay.billId))
        .input('BillRefNo', sql.NVarChar(250), str(pay.billRefNo))
        .input('PoNumber', sql.NVarChar(250), str(pay.poNumber))
        .input('IsAdvance', sql.Bit, bool(pay.isAdvance))
        .input('PaymentDate', sql.NVarChar(30), str(pay.paymentDate))
        .input('PaymentMethod', sql.NVarChar(40), str(pay.paymentMethod, 'BEFTN'))
        .input('BankAccount', sql.NVarChar(250), str(pay.bankAccount))
        .input('Currency', sql.NVarChar(10), str(pay.currency, 'BDT'))
        .input('GrossBillBdt', sql.Decimal(18, 2), num(pay.grossBillBdt))
        .input('WithholdingBdt', sql.Decimal(18, 2), num(pay.withholdingBdt))
        .input('NetPayableBdt', sql.Decimal(18, 2), num(pay.netPayableBdt))
        .input('PaidAmountBdt', sql.Decimal(18, 2), num(pay.paidAmountBdt))
        .input('RemainingAmountBdt', sql.Decimal(18, 2), num(pay.remainingAmountBdt))
        .input('TransactionRef', sql.NVarChar(150), str(pay.transactionRef))
        .input('Status', sql.NVarChar(30), str(pay.status, 'Posted'))
        .input('ApprovedBy', sql.NVarChar(150), pay.approvedBy ?? null)
        .input('Remarks', sql.NVarChar(500), str(pay.remarks))
        .input('CreatedBy', sql.NVarChar(150), str(pay.createdBy))
        .input('CreatedAt', sql.NVarChar(50), str(pay.createdAt))
        .input('IsDemo', sql.Bit, bool(pay.isDemo))
        .query(`
          INSERT INTO erp.Trans_SupplierPayments (
            Id, VoucherNumber, SupplierName, BillId, BillRefNo, PoNumber, IsAdvance, PaymentDate,
            PaymentMethod, BankAccount, Currency, GrossBillBdt, WithholdingBdt, NetPayableBdt,
            PaidAmountBdt, RemainingAmountBdt, TransactionRef, Status, ApprovedBy, Remarks,
            CreatedBy, CreatedAt, IsDemo
          ) VALUES (
            @Id, @VoucherNumber, @SupplierName, @BillId, @BillRefNo, @PoNumber, @IsAdvance, @PaymentDate,
            @PaymentMethod, @BankAccount, @Currency, @GrossBillBdt, @WithholdingBdt, @NetPayableBdt,
            @PaidAmountBdt, @RemainingAmountBdt, @TransactionRef, @Status, @ApprovedBy, @Remarks,
            @CreatedBy, @CreatedAt, @IsDemo
          )
        `);

      for (const a of pay.allocations || []) {
        await tx
          .request()
          .input('PaymentId', sql.NVarChar(64), str(pay.id))
          .input('BillId', sql.NVarChar(64), str(a.billId))
          .input('BillRefNo', sql.NVarChar(100), str(a.billRefNo))
          .input('PoNumber', sql.NVarChar(60), str(a.poNumber))
          .input('AllocatedAmountBdt', sql.Decimal(18, 2), num(a.allocatedAmountBdt))
          .query(`
            INSERT INTO erp.Trans_SupplierPayment_Allocations (PaymentId, BillId, BillRefNo, PoNumber, AllocatedAmountBdt)
            VALUES (@PaymentId, @BillId, @BillRefNo, @PoNumber, @AllocatedAmountBdt)
          `);
      }
    }

    // 3H. Customer Invoices & Receipts
    for (const inv of state.customerInvoices || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(inv.id))
        .input('InvoiceNumber', sql.NVarChar(60), str(inv.invoiceNumber))
        .input('PiId', sql.NVarChar(64), str(inv.piId))
        .input('PiNumber', sql.NVarChar(60), str(inv.piNumber))
        .input('ChallanId', sql.NVarChar(64), inv.challanId ?? null)
        .input('ChallanNo', sql.NVarChar(60), inv.challanNo ?? null)
        .input('CustomerName', sql.NVarChar(200), str(inv.customerName))
        .input('Retailer', sql.NVarChar(150), str(inv.retailer))
        .input('InvoiceDate', sql.NVarChar(30), str(inv.invoiceDate))
        .input('DueDate', sql.NVarChar(30), str(inv.dueDate))
        .input('Currency', sql.NVarChar(10), str(inv.currency, 'USD'))
        .input('ConversionRate', sql.Decimal(12, 4), num(inv.conversionRate, 120))
        .input('SubtotalUsd', sql.Decimal(18, 4), num(inv.subtotalUsd))
        .input('VatTaxPct', sql.Decimal(6, 2), num(inv.vatTaxPct))
        .input('VatTaxUsd', sql.Decimal(18, 4), num(inv.vatTaxUsd))
        .input('NetReceivableUsd', sql.Decimal(18, 4), num(inv.netReceivableUsd))
        .input('NetReceivableBdt', sql.Decimal(18, 2), num(inv.netReceivableBdt))
        .input('CollectedAmountUsd', sql.Decimal(18, 4), num(inv.collectedAmountUsd))
        .input('Status', sql.NVarChar(40), str(inv.status, 'Issued'))
        .input('Remarks', sql.NVarChar(500), inv.remarks ?? null)
        .input('CreatedBy', sql.NVarChar(150), str(inv.createdBy))
        .input('CreatedAt', sql.NVarChar(50), str(inv.createdAt))
        .input('IsDemo', sql.Bit, bool(inv.isDemo))
        .query(`
          INSERT INTO erp.Trans_CustomerInvoices (
            Id, InvoiceNumber, PiId, PiNumber, ChallanId, ChallanNo, CustomerName, Retailer,
            InvoiceDate, DueDate, Currency, ConversionRate, SubtotalUsd, VatTaxPct, VatTaxUsd,
            NetReceivableUsd, NetReceivableBdt, CollectedAmountUsd, Status, Remarks, CreatedBy, CreatedAt, IsDemo
          ) VALUES (
            @Id, @InvoiceNumber, @PiId, @PiNumber, @ChallanId, @ChallanNo, @CustomerName, @Retailer,
            @InvoiceDate, @DueDate, @Currency, @ConversionRate, @SubtotalUsd, @VatTaxPct, @VatTaxUsd,
            @NetReceivableUsd, @NetReceivableBdt, @CollectedAmountUsd, @Status, @Remarks, @CreatedBy, @CreatedAt, @IsDemo
          )
        `);

      for (const l of inv.lines || []) {
        await tx
          .request()
          .input('Id', sql.NVarChar(64), str(l.id))
          .input('InvoiceId', sql.NVarChar(64), str(inv.id))
          .input('PiLineId', sql.NVarChar(64), str(l.piLineId))
          .input('ProductCode', sql.NVarChar(120), str(l.productCode))
          .input('ProductCodeErp', sql.NVarChar(250), str(l.productCodeErp))
          .input('Description', sql.NVarChar(500), str(l.description))
          .input('Qty', sql.Int, Math.round(num(l.qty)))
          .input('UnitPriceUsd', sql.Decimal(16, 6), num(l.unitPriceUsd))
          .input('LineTotalUsd', sql.Decimal(18, 4), num(l.lineTotalUsd))
          .query(`
            INSERT INTO erp.Trans_CustomerInvoice_Lines (Id, InvoiceId, PiLineId, ProductCode, ProductCodeErp, Description, Qty, UnitPriceUsd, LineTotalUsd)
            VALUES (@Id, @InvoiceId, @PiLineId, @ProductCode, @ProductCodeErp, @Description, @Qty, @UnitPriceUsd, @LineTotalUsd)
          `);
      }
    }

    for (const rec of state.customerReceipts || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(rec.id))
        .input('ReceiptNumber', sql.NVarChar(60), str(rec.receiptNumber))
        .input('CustomerName', sql.NVarChar(200), str(rec.customerName))
        .input('ReceiptDate', sql.NVarChar(30), str(rec.receiptDate))
        .input('PaymentMethod', sql.NVarChar(40), str(rec.paymentMethod, 'LC Realization'))
        .input('BankReference', sql.NVarChar(180), str(rec.bankReference))
        .input('Currency', sql.NVarChar(10), str(rec.currency, 'USD'))
        .input('ConversionRate', sql.Decimal(12, 4), num(rec.conversionRate, 120))
        .input('ReceivedAmountUsd', sql.Decimal(18, 4), num(rec.receivedAmountUsd))
        .input('AllocatedAmountUsd', sql.Decimal(18, 4), num(rec.allocatedAmountUsd))
        .input('UnallocatedAmountUsd', sql.Decimal(18, 4), num(rec.unallocatedAmountUsd))
        .input('IsAdvance', sql.Bit, bool(rec.isAdvance))
        .input('Status', sql.NVarChar(30), str(rec.status, 'Posted'))
        .input('Remarks', sql.NVarChar(500), rec.remarks ?? null)
        .input('CreatedBy', sql.NVarChar(150), str(rec.createdBy))
        .input('CreatedAt', sql.NVarChar(50), str(rec.createdAt))
        .input('IsDemo', sql.Bit, bool(rec.isDemo))
        .query(`
          INSERT INTO erp.Trans_CustomerReceipts (
            Id, ReceiptNumber, CustomerName, ReceiptDate, PaymentMethod, BankReference, Currency,
            ConversionRate, ReceivedAmountUsd, AllocatedAmountUsd, UnallocatedAmountUsd, IsAdvance,
            Status, Remarks, CreatedBy, CreatedAt, IsDemo
          ) VALUES (
            @Id, @ReceiptNumber, @CustomerName, @ReceiptDate, @PaymentMethod, @BankReference, @Currency,
            @ConversionRate, @ReceivedAmountUsd, @AllocatedAmountUsd, @UnallocatedAmountUsd, @IsAdvance,
            @Status, @Remarks, @CreatedBy, @CreatedAt, @IsDemo
          )
        `);

      for (const a of rec.allocations || []) {
        await tx
          .request()
          .input('ReceiptId', sql.NVarChar(64), str(rec.id))
          .input('InvoiceId', sql.NVarChar(64), str(a.invoiceId))
          .input('InvoiceNumber', sql.NVarChar(60), str(a.invoiceNumber))
          .input('PiNumber', sql.NVarChar(60), str(a.piNumber))
          .input('AllocatedAmountUsd', sql.Decimal(18, 4), num(a.allocatedAmountUsd))
          .query(`
            INSERT INTO erp.Trans_CustomerReceipt_Allocations (ReceiptId, InvoiceId, InvoiceNumber, PiNumber, AllocatedAmountUsd)
            VALUES (@ReceiptId, @InvoiceId, @InvoiceNumber, @PiNumber, @AllocatedAmountUsd)
          `);
      }
    }

    // 3I. Users, Approval Limits, Audit Logs, Import Batches
    for (const u of state.users || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(u.id))
        .input('FullName', sql.NVarChar(150), str(u.fullName))
        .input('Email', sql.NVarChar(180), str(u.email))
        .input('Department', sql.NVarChar(120), str(u.department))
        .input('RoleName', sql.NVarChar(80), str(u.role))
        .input('Status', sql.NVarChar(20), str(u.status, 'Active'))
        .query(`
          INSERT INTO erp.Sys_Users (Id, FullName, Email, Department, RoleName, Status)
          VALUES (@Id, @FullName, @Email, @Department, @RoleName, @Status)
        `);
    }

    for (const lim of state.approvalLimits || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(lim.id))
        .input('DocumentType', sql.NVarChar(60), str(lim.documentType))
        .input('RoleName', sql.NVarChar(80), str(lim.role))
        .input('MaxAmountUsd', sql.Decimal(18, 2), num(lim.maxAmountUsd))
        .input('RequireMakerChecker', sql.Bit, bool(lim.requireMakerChecker))
        .query(`
          INSERT INTO erp.Sys_ApprovalLimits (Id, DocumentType, RoleName, MaxAmountUsd, RequireMakerChecker)
          VALUES (@Id, @DocumentType, @RoleName, @MaxAmountUsd, @RequireMakerChecker)
        `);
    }

    for (const log of (state.auditLogs || []).slice(0, 250)) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(log.id))
        .input('Timestamp', sql.NVarChar(50), str(log.timestamp))
        .input('UserName', sql.NVarChar(150), str(log.userName))
        .input('UserRole', sql.NVarChar(80), str(log.userRole))
        .input('ModuleName', sql.NVarChar(100), str(log.module))
        .input('ActionName', sql.NVarChar(100), str(log.action))
        .input('DocumentRef', sql.NVarChar(120), str(log.documentRef))
        .input('Details', sql.NVarChar(sql.MAX), str(log.details))
        .query(`
          INSERT INTO erp.Sys_AuditLogs (Id, Timestamp, UserName, UserRole, ModuleName, ActionName, DocumentRef, Details)
          VALUES (@Id, @Timestamp, @UserName, @UserRole, @ModuleName, @ActionName, @DocumentRef, @Details)
        `);
    }

    for (const b of state.importBatches || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), str(b.id))
        .input('BatchCode', sql.NVarChar(60), str(b.batchCode))
        .input('ModuleName', sql.NVarChar(100), str(b.moduleName))
        .input('FileName', sql.NVarChar(260), str(b.fileName))
        .input('ImportedAt', sql.NVarChar(50), str(b.importedAt))
        .input('ImportedBy', sql.NVarChar(150), str(b.importedBy))
        .input('TotalRows', sql.Int, Math.round(num(b.totalRows)))
        .input('InsertedRows', sql.Int, Math.round(num(b.insertedRows)))
        .input('UpdatedRows', sql.Int, Math.round(num(b.updatedRows)))
        .input('ErrorRows', sql.Int, Math.round(num(b.errorRows)))
        .query(`
          INSERT INTO erp.Sys_ImportBatches (Id, BatchCode, ModuleName, FileName, ImportedAt, ImportedBy, TotalRows, InsertedRows, UpdatedRows, ErrorRows)
          VALUES (@Id, @BatchCode, @ModuleName, @FileName, @ImportedAt, @ImportedBy, @TotalRows, @InsertedRows, @UpdatedRows, @ErrorRows)
        `);
    }

    await tx.commit();
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

// ============================================================================
// REPORTING & TABLE AUDIT STORED PROCEDURE CALLS
// ============================================================================

export async function getDailyDeliveryReportFromSql(params: {
  fromDate?: string;
  toDate?: string;
  retailer?: string;
}) {
  const pool = await getSqlPool();
  const res = await pool
    .request()
    .input('FromDate', sql.NVarChar(30), params.fromDate || null)
    .input('ToDate', sql.NVarChar(30), params.toDate || null)
    .input('Retailer', sql.NVarChar(150), params.retailer || null)
    .execute('erp.usp_Report_DailyDelivery');
  return res.recordset;
}

export async function getStockLedgerReportFromSql(params: {
  warehouse?: string;
  piNumber?: string;
}) {
  const pool = await getSqlPool();
  const res = await pool
    .request()
    .input('Warehouse', sql.NVarChar(160), params.warehouse || null)
    .input('PiNumber', sql.NVarChar(60), params.piNumber || null)
    .execute('erp.usp_Report_StockLedger');
  return res.recordset;
}

export async function getPiTraceabilityReportFromSql(params: {
  status?: string;
  retailer?: string;
}) {
  const pool = await getSqlPool();
  const res = await pool
    .request()
    .input('Status', sql.NVarChar(40), params.status || null)
    .input('Retailer', sql.NVarChar(150), params.retailer || null)
    .execute('erp.usp_Report_PiTraceability');
  return res.recordset;
}

export async function getSqlTableSummary() {
  const pool = await getSqlPool();
  const res = await pool.request().execute('erp.usp_Sys_GetTableSummary');
  return res.recordset as Array<{ TableName: string; TotalRows: number }>;
}
