import type {
  ApprovalLimitConfig,
  ArtworkItem,
  AuditLogEntry,
  CustomerInvoice,
  CustomerMaster,
  CustomerPI,
  CustomerReceipt,
  DeliveryChallan,
  ErpSettings,
  ErpUser,
  GrnRecord,
  ImportBatchRecord,
  PoVdsTdsMode,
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
  TaxInclusionMode,
  VehicleMaster,
  WarehouseMaster,
} from '../../src/types/erp.ts';
import { getSqlPool, sql } from '../db/sqlServer.ts';
import {
  deleteCustomerInSql,
  deletePriceBookInSql,
  deleteProductArtworkInSql,
  deleteProductOptionInSql,
  deleteRetailerInSql,
  deleteSupplierInSql,
  deleteVehicleInSql,
  deleteWarehouseInSql,
  upsertCustomerInSql,
  upsertPriceBookInSql,
  upsertProductArtworkInSql,
  upsertProductOptionInSql,
  upsertRetailerInSql,
  upsertSupplierInSql,
  upsertVehicleInSql,
  upsertWarehouseInSql,
} from './erpRepository.ts';

const str = (v: unknown, fallback = ''): string =>
  v === null || v === undefined ? fallback : String(v);
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const bool = (v: unknown): boolean => Boolean(v);
const normUpper = (v: unknown): string => str(v).trim().toUpperCase();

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

type SqlTarget = sql.Transaction | sql.ConnectionPool;

async function withTransaction<T>(
  txOrPool: SqlTarget | undefined,
  fn: (tx: sql.Transaction) => Promise<T>
): Promise<T> {
  if (txOrPool && txOrPool instanceof sql.Transaction) {
    return fn(txOrPool);
  }
  const pool = txOrPool ?? (await getSqlPool());
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // Ignore rollback errors if transaction already closed
    }
    throw err;
  }
}

// ============================================================================
// COMPANY SETTINGS
// ============================================================================

export function serializeExtendedSettings(cfg: ErpSettings): string {
  return JSON.stringify({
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
  });
}

export async function upsertCompanySettingsInSql(
  cfg: ErpSettings,
  activeUserId: string,
  txOrPool?: SqlTarget
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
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
    .input('ActiveUserId', sql.NVarChar(64), str(activeUserId, 'usr-1'))
    .execute('erp.usp_Sys_UpsertCompanySettings');

  await target.request().query(`
    IF COL_LENGTH(N'erp.Sys_CompanySettings', N'ExtendedConfigJson') IS NULL
      ALTER TABLE erp.Sys_CompanySettings ADD ExtendedConfigJson NVARCHAR(MAX) NULL;
  `);

  await target
    .request()
    .input('ExtendedConfigJson', sql.NVarChar(sql.MAX), serializeExtendedSettings(cfg))
    .query(`
      UPDATE erp.Sys_CompanySettings
         SET ExtendedConfigJson = @ExtendedConfigJson
       WHERE SettingKey = N'DEFAULT';
    `);
}

// ============================================================================
// CUSTOMER PI (HEADER + LINES + REVISIONS + APPROVAL HISTORY)
// ============================================================================

function createPiRuleError(
  errorCode: 'PI_LOCKED' | 'PI_APPROVAL_REQUIRED' | 'PO_APPROVAL_REQUIRED',
  message: string
): Error {
  return Object.assign(new Error(message), {
    status: 409,
    errorCode,
  });
}

function normalizeText(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

function normalizeMoney(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}

function hasCommercialPiChanged(
  existingHeader: Record<string, unknown>,
  existingLines: Array<Record<string, unknown>>,
  incoming: CustomerPI
): boolean {
  if (normalizeText(existingHeader.PiNumber) !== normalizeText(incoming.piNumber)) return true;
  if (normalizeText(existingHeader.PiDate) !== normalizeText(incoming.piDate)) return true;
  if (normalizeText(existingHeader.CustomerName) !== normalizeText(incoming.customerName)) return true;
  if (
    normalizeText(existingHeader.DeliveryToName) !==
    normalizeText(incoming.deliveryToName ?? '')
  ) {
    return true;
  }
  if (
    normalizeText(existingHeader.CustomerDeliveryAddress) !==
    normalizeText(incoming.customerDeliveryAddress)
  ) {
    return true;
  }
  if (normalizeText(existingHeader.Retailer) !== normalizeText(incoming.retailer)) return true;
  if (normalizeText(existingHeader.CustomerOrderRef) !== normalizeText(incoming.customerOrderRef)) {
    return true;
  }
  if (normalizeText(existingHeader.PaymentTerms) !== normalizeText(incoming.paymentTerms)) {
    return true;
  }
  if (normalizeText(existingHeader.ShippingTerm) !== normalizeText(incoming.shippingTerm)) {
    return true;
  }
  if (normalizeText(existingHeader.ShippingMode) !== normalizeText(incoming.shippingMode)) {
    return true;
  }
  if (normalizeText(existingHeader.EstCompletionDate) !== normalizeText(incoming.estCompletionDate)) {
    return true;
  }
  if (normalizeText(existingHeader.Salesperson) !== normalizeText(incoming.salesperson)) {
    return true;
  }
  if (normalizeMoney(existingHeader.DocumentCost) !== normalizeMoney(incoming.documentCost)) {
    return true;
  }
  if (normalizeMoney(existingHeader.TransportCost) !== normalizeMoney(incoming.transportCost)) {
    return true;
  }
  if (normalizeMoney(existingHeader.FreightCost) !== normalizeMoney(incoming.freightCost)) {
    return true;
  }
  if (
    normalizeMoney(existingHeader.GlobalDiscountUsd) !== normalizeMoney(incoming.globalDiscountUsd)
  ) {
    return true;
  }
  if (normalizeText(existingHeader.Remarks) !== normalizeText(incoming.remarks ?? '')) {
    return true;
  }
  if (Math.round(num(existingHeader.GrandTotalQty)) !== Math.round(num(incoming.grandTotalQty))) {
    return true;
  }
  if (
    Math.abs(
      normalizeMoney(existingHeader.GrandTotalAmountUsd) -
        normalizeMoney(incoming.grandTotalAmountUsd)
    ) > 0.005
  ) {
    return true;
  }
  if (Math.round(num(existingHeader.RevisionNo, 1)) !== Math.round(num(incoming.revisionNo, 1))) {
    return true;
  }

  const nextLines = incoming.lines || [];
  if (existingLines.length !== nextLines.length) return true;

  for (let i = 0; i < nextLines.length; i++) {
    const a = existingLines[i];
    const b = nextLines[i];
    if (normalizeText(a.Id) !== normalizeText(b.id)) return true;
    if (normalizeText(a.ProductCode) !== normalizeText(b.productCode)) return true;
    if (normalizeText(a.CustomerOrderRef) !== normalizeText(b.customerOrderRef ?? '')) return true;
    if (normalizeText(a.Color) !== normalizeText(b.color)) return true;
    if (normalizeText(a.SizeMark) !== normalizeText(b.sizeMark)) return true;
    if (normalizeText(a.BarcodeNo) !== normalizeText(b.barcodeNo ?? '')) return true;
    if (Math.round(num(a.Qty)) !== Math.round(num(b.qty))) return true;
    if (Math.abs(normalizeMoney(a.UnitPriceUsd) - normalizeMoney(b.unitPriceUsd)) > 0.0001) {
      return true;
    }
    if (Math.abs(normalizeMoney(a.DiscountPct) - normalizeMoney(b.discountPct)) > 0.001) {
      return true;
    }
  }

  return false;
}

async function getPiDownstreamLinks(
  tx: sql.Transaction,
  piId: string,
  piNumber: string
): Promise<{
  challanNo: string | null;
  grnNumber: string | null;
  stockRef: string | null;
  poNumber: string | null;
}> {
  const [chRes, grnRes, smRes, poRes] = await Promise.all([
    tx
      .request()
      .input('PiId', sql.NVarChar(64), piId)
      .input('PiNumber', sql.NVarChar(60), piNumber)
      .query(`
        SELECT TOP 1 ChallanNo
        FROM erp.Trans_DeliveryChallan_Header
        WHERE PiId = @PiId OR (@PiNumber <> N'' AND PiNumber = @PiNumber)
      `),
    tx
      .request()
      .input('PiId', sql.NVarChar(64), piId)
      .input('PiNumber', sql.NVarChar(60), piNumber)
      .query(`
        SELECT TOP 1 g.GrnNumber
        FROM erp.Trans_GRN_Header g
        INNER JOIN erp.Trans_SupplierPO_Header p
          ON (g.PoId = p.Id OR (g.PoNumber <> N'' AND g.PoNumber = p.PoNumber))
        WHERE (p.PiId = @PiId OR (@PiNumber <> N'' AND p.PiNumber = @PiNumber))
          AND ISNULL(g.VerificationStatus, N'') <> N'Rejected'
      `),
    tx
      .request()
      .input('PiNumber', sql.NVarChar(60), piNumber)
      .query(`
        SELECT TOP 1 ReferenceDoc
        FROM erp.Trans_StockMovements
        WHERE @PiNumber <> N'' AND PiNumber = @PiNumber
          AND (InQty > 0 OR TransactionType = N'GRN Receipt')
      `),
    tx
      .request()
      .input('PiId', sql.NVarChar(64), piId)
      .input('PiNumber', sql.NVarChar(60), piNumber)
      .query(`
        SELECT TOP 1 PoNumber
        FROM erp.Trans_SupplierPO_Header
        WHERE (PiId = @PiId OR (@PiNumber <> N'' AND PiNumber = @PiNumber))
          AND Status <> N'Cancelled'
      `),
  ]);

  return {
    challanNo: chRes.recordset[0]?.ChallanNo ? String(chRes.recordset[0].ChallanNo) : null,
    grnNumber: grnRes.recordset[0]?.GrnNumber ? String(grnRes.recordset[0].GrnNumber) : null,
    stockRef: smRes.recordset[0]?.ReferenceDoc ? String(smRes.recordset[0].ReferenceDoc) : null,
    poNumber: poRes.recordset[0]?.PoNumber ? String(poRes.recordset[0].PoNumber) : null,
  };
}

async function validatePiMutationGuard(
  tx: sql.Transaction,
  pi: CustomerPI
): Promise<{ consumedApprovedRevision: boolean }> {
  const existingHeaderRes = await tx
    .request()
    .input('PiId', sql.NVarChar(64), str(pi.id))
    .query('SELECT * FROM erp.Trans_CustomerPI_Header WHERE Id = @PiId');

  const existingHeader = existingHeaderRes.recordset[0] as Record<string, unknown> | undefined;
  if (!existingHeader) return { consumedApprovedRevision: false }; // Brand-new PI creation is always allowed

  const existingPiNumber = str(existingHeader.PiNumber);
  const existingLinesRes = await tx
    .request()
    .input('PiId', sql.NVarChar(64), str(pi.id))
    .query('SELECT * FROM erp.Trans_CustomerPI_Lines WHERE PiId = @PiId ORDER BY LineOrder');

  const commercialChanged = hasCommercialPiChanged(
    existingHeader,
    existingLinesRes.recordset as Array<Record<string, unknown>>,
    pi
  );
  const isCancelling =
    str(pi.status) === 'Cancelled' && str(existingHeader.Status) !== 'Cancelled';

  const existingHistRowsRes = await tx
    .request()
    .input('PiId', sql.NVarChar(64), str(pi.id))
    .query(`
      SELECT HistoryId, NewStatus, UserName, UserRole
      FROM erp.Trans_CustomerPI_ApprovalHistory
      WHERE PiId = @PiId
        AND NewStatus IN (N'Revision Requested', N'Revision Approved', N'Revision Rejected')
    `);
  const existingHistIds = new Set(
    existingHistRowsRes.recordset.map((r) => str(r.HistoryId))
  );
  const existingRevGateCount = existingHistRowsRes.recordset.filter(
    (r) => str(r.NewStatus) === 'Revision Requested' || str(r.NewStatus) === 'Revision Approved'
  ).length;
  const incomingRevGateCount = (pi.approvalHistory || []).filter(
    (h) => h.newStatus === 'Revision Requested' || h.newStatus === 'Revision Approved'
  ).length;
  const addingRevGate = incomingRevGateCount > existingRevGateCount;

  // Server-side Super Admin verification for any newly added Revision Approved / Rejected entry
  const newlyAddedRevDecisions = (pi.approvalHistory || []).filter(
    (h) =>
      (h.newStatus === 'Revision Approved' || h.newStatus === 'Revision Rejected') &&
      !existingHistIds.has(str(h.id))
  );
  if (newlyAddedRevDecisions.length > 0) {
    const activeUsersCountRes = await tx
      .request()
      .query('SELECT COUNT(1) AS Cnt FROM erp.Sys_Users WHERE Status = N\'Active\'');
    const hasUsersInDb = num(activeUsersCountRes.recordset[0]?.Cnt) > 0;
    for (const dec of newlyAddedRevDecisions) {
      if (str(dec.userRole).trim() !== 'Super Admin') {
        throw createPiRuleError(
          'PI_APPROVAL_REQUIRED',
          `Only Super Admin can approve or reject revision requests for PI ${existingPiNumber}.`
        );
      }
      if (hasUsersInDb) {
        const userRes = await tx
          .request()
          .input('FullName', sql.NVarChar(150), str(dec.userName).trim())
          .query(`
            SELECT TOP 1 RoleName
            FROM erp.Sys_Users
            WHERE FullName = @FullName AND Status = N'Active'
          `);
        if (!userRes.recordset[0] || str(userRes.recordset[0].RoleName).trim() !== 'Super Admin') {
          throw createPiRuleError(
            'PI_APPROVAL_REQUIRED',
            `Only Super Admin can approve or reject revision requests for PI ${existingPiNumber}.`
          );
        }
      }
    }
  }

  if (!commercialChanged && !isCancelling && !addingRevGate && newlyAddedRevDecisions.length === 0) {
    // Allow non-commercial automated status sync (e.g., PO -> In Production, Delivery -> Partial/Completed)
    return { consumedApprovedRevision: false };
  }

  const links = await getPiDownstreamLinks(tx, str(pi.id), existingPiNumber);

  if (links.challanNo) {
    throw createPiRuleError(
      'PI_LOCKED',
      `PI ${existingPiNumber} is permanently locked because Delivery Challan ${links.challanNo} has already been issued. Revisions and cancellations are not allowed.`
    );
  }

  if (links.grnNumber || links.stockRef) {
    const ref = links.grnNumber || links.stockRef;
    throw createPiRuleError(
      'PI_LOCKED',
      `PI ${existingPiNumber} is permanently locked because Goods Inventory (${ref}) has already been received. Revisions and cancellations are not allowed.`
    );
  }

  if (!commercialChanged && !isCancelling) {
    // Recording Revision Requested / Revision Approved / Revision Rejected on a PO-linked PI (no Goods/Delivery yet)
    return { consumedApprovedRevision: false };
  }

  if (links.poNumber) {
    if (isCancelling) {
      throw createPiRuleError(
        'PI_LOCKED',
        `Cannot cancel PI ${existingPiNumber} because active Supplier PO (${links.poNumber}) exists.`
      );
    }

    // Check whether existing DB ApprovalHistory has an active 'Revision Approved' gate granted by Super Admin
    const histRes = await tx
      .request()
      .input('PiId', sql.NVarChar(64), str(pi.id))
      .query(`
        SELECT ActionDate, HistoryId, NewStatus, UserRole
        FROM erp.Trans_CustomerPI_ApprovalHistory
        WHERE PiId = @PiId
          AND NewStatus IN (N'Revision Requested', N'Revision Approved', N'Revision Rejected', N'Revision Saved')
        ORDER BY ActionDate DESC, HistoryId DESC
      `);

    const latestGateStatus = histRes.recordset[0]?.NewStatus
      ? String(histRes.recordset[0].NewStatus)
      : '';
    const latestGateRole = histRes.recordset[0]?.UserRole
      ? String(histRes.recordset[0].UserRole).trim()
      : '';

    if (latestGateStatus !== 'Revision Approved' || latestGateRole !== 'Super Admin') {
      throw createPiRuleError(
        'PI_APPROVAL_REQUIRED',
        `PI ${existingPiNumber} has active Supplier PO (${links.poNumber}). Super Admin revision approval is required before making any changes.`
      );
    }

    return { consumedApprovedRevision: true };
  }

  return { consumedApprovedRevision: false };
}

export async function upsertCustomerPIInSql(pi: CustomerPI, txOrPool?: SqlTarget): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    // Server-side enforcement of PI lifecycle locks (Delivery / Goods Inventory / PO Approval Gate)
    const { consumedApprovedRevision } = await validatePiMutationGuard(tx, pi);

    // Ensure a single-use approved revision always re-locks in SQL Server even if client omitted Revision Saved
    let approvalHistoryToSave = [...(pi.approvalHistory || [])];
    if (consumedApprovedRevision) {
      const gateRows = approvalHistoryToSave
        .filter((h) =>
          ['Revision Requested', 'Revision Approved', 'Revision Rejected', 'Revision Saved'].includes(
            h.newStatus
          )
        )
        .sort((a, b) => Date.parse(b.date || '') - Date.parse(a.date || ''));
      if (gateRows[0]?.newStatus !== 'Revision Saved') {
        approvalHistoryToSave = [
          {
            id: `ah-pi-lock-${Date.now()}`,
            date: new Date().toISOString(),
            userName: pi.approvedBy || 'System',
            userRole: 'System Control',
            previousStatus: pi.status,
            newStatus: 'Revision Saved',
            remarks: `[REV_SAVED] Rev ${pi.revisionNo || 1} saved and re-locked by server`,
          },
          ...approvalHistoryToSave,
        ];
      }
    }

    // Delete existing child rows for THIS PI only (never touches other PIs)
    await tx
      .request()
      .input('PiId', sql.NVarChar(64), str(pi.id))
      .query(`
        DELETE FROM erp.Trans_CustomerPI_Lines WHERE PiId = @PiId;
        DELETE FROM erp.Trans_CustomerPI_Revisions WHERE PiId = @PiId;
        DELETE FROM erp.Trans_CustomerPI_ApprovalHistory WHERE PiId = @PiId;
        DELETE FROM erp.Trans_CustomerPI_Header WHERE Id = @PiId;
      `);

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
        .input('Summary', sql.NVarChar(500), str(rev.summary).slice(0, 500))
        .input('PreviousAmountUsd', sql.Decimal(18, 4), num(rev.previousAmountUsd))
        .query(`
          INSERT INTO erp.Trans_CustomerPI_Revisions (PiId, RevisionNo, RevisionDate, ChangedBy, Summary, PreviousAmountUsd)
          VALUES (@PiId, @RevisionNo, @RevisionDate, @ChangedBy, @Summary, @PreviousAmountUsd)
        `);
    }

    for (const h of approvalHistoryToSave) {
      await tx
        .request()
        .input('HistoryId', sql.NVarChar(64), str(h.id))
        .input('PiId', sql.NVarChar(64), str(pi.id))
        .input('ActionDate', sql.NVarChar(50), str(h.date))
        .input('UserName', sql.NVarChar(150), str(h.userName))
        .input('UserRole', sql.NVarChar(80), str(h.userRole))
        .input('PreviousStatus', sql.NVarChar(40), str(h.previousStatus))
        .input('NewStatus', sql.NVarChar(40), str(h.newStatus))
        .input('Remarks', sql.NVarChar(500), str(h.remarks).slice(0, 500))
        .query(`
          INSERT INTO erp.Trans_CustomerPI_ApprovalHistory (HistoryId, PiId, ActionDate, UserName, UserRole, PreviousStatus, NewStatus, Remarks)
          VALUES (@HistoryId, @PiId, @ActionDate, @UserName, @UserRole, @PreviousStatus, @NewStatus, @Remarks)
        `);
    }
  });
}

export async function deleteCustomerPIInSql(id: string, txOrPool?: SqlTarget): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    const existingRes = await tx
      .request()
      .input('Id', sql.NVarChar(64), id)
      .query('SELECT PiNumber FROM erp.Trans_CustomerPI_Header WHERE Id = @Id');

    const piNumber = existingRes.recordset[0]?.PiNumber
      ? String(existingRes.recordset[0].PiNumber)
      : '';

    if (existingRes.recordset.length > 0) {
      const links = await getPiDownstreamLinks(tx, id, piNumber);
      if (links.challanNo) {
        throw createPiRuleError(
          'PI_LOCKED',
          `Cannot delete PI ${piNumber}: Delivery Challan ${links.challanNo} already exists.`
        );
      }
      if (links.grnNumber || links.stockRef) {
        throw createPiRuleError(
          'PI_LOCKED',
          `Cannot delete PI ${piNumber}: Goods Inventory (${links.grnNumber || links.stockRef}) already exists.`
        );
      }
      if (links.poNumber) {
        throw createPiRuleError(
          'PI_LOCKED',
          `Cannot delete PI ${piNumber}: Active Supplier PO (${links.poNumber}) exists.`
        );
      }
    }

    await tx
      .request()
      .input('Id', sql.NVarChar(64), id)
      .query('DELETE FROM erp.Trans_CustomerPI_Header WHERE Id = @Id');
  });
}

// ============================================================================
// PURCHASE REQUISITIONS
// ============================================================================

export async function upsertPurchaseRequisitionInSql(
  pr: PurchaseRequisition,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(pr.id))
      .query('DELETE FROM erp.Trans_PurchaseRequisitions WHERE Id = @Id');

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
  });
}

export async function deletePurchaseRequisitionInSql(
  id: string,
  txOrPool?: SqlTarget
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .query('DELETE FROM erp.Trans_PurchaseRequisitions WHERE Id = @Id');
}

// ============================================================================
// SUPPLIER PO (HEADER + LINES + AMENDMENTS + APPROVAL HISTORY)
// ============================================================================

const LOCKED_PO_STATUSES_SQL = new Set([
  'Approved',
  'Open',
  'Procurement Review',
  'Finance Approval',
  'Issued to Supplier',
  'Acknowledged',
  'Supplier Confirmed',
  'Partial GRN',
  'Partially Received',
  'GRN Completed',
  'Fully Received',
  'Closed',
]);

function hasCommercialPoChangedSql(
  existingHeader: Record<string, unknown>,
  existingLines: Array<Record<string, unknown>>,
  po: SupplierPO
): boolean {
  if (normUpper(existingHeader.SupplierName) !== normUpper(po.supplierName)) return true;
  if (normUpper(existingHeader.Currency || 'USD') !== normUpper(po.currency || 'USD')) return true;
  const prevTax = resolveServerPoTaxModes(
    existingHeader.VdsMode,
    existingHeader.TdsMode,
    existingHeader.VdsTdsMode
  );
  const nextTax = resolveServerPoTaxModes(po.vdsMode, po.tdsMode, po.vdsTdsMode);
  if (prevTax.vdsMode !== nextTax.vdsMode || prevTax.tdsMode !== nextTax.tdsMode) {
    return true;
  }

  const nextLines = po.lines || [];
  if (existingLines.length !== nextLines.length) return true;

  for (let i = 0; i < existingLines.length; i++) {
    const o = existingLines[i];
    const n = nextLines[i];
    if (normUpper(o.ProductCode) !== normUpper(n.productCode)) return true;
    if (str(o.Description).trim() !== str(n.description).trim()) return true;
    if (str(o.Color).trim() !== str(n.color).trim()) return true;
    if (str(o.SizeMark).trim() !== str(n.sizeMark).trim()) return true;
    if (Math.round(num(o.OrderQty)) !== Math.round(num(n.orderQty))) return true;
    if (Math.abs(num(o.UnitPriceUsd) - num(n.unitPriceUsd)) > 0.000001) return true;
  }
  return false;
}

function auditEntryMatchesPoApproval(log: AuditLogEntry, poId: string): boolean {
  if (str(log.action) !== 'PO_CHANGE_APPROVED') return false;
  if (str(log.userRole).trim() !== 'Super Admin') return false;
  const details = str(log.details);
  const start = details.indexOf('[PO_META_JSON]');
  const end = details.indexOf('[/PO_META_JSON]');
  if (start === -1 || end === -1 || end <= start) return false;
  try {
    const parsed = JSON.parse(details.slice(start + '[PO_META_JSON]'.length, end)) as {
      poId?: string;
      eventType?: string;
    };
    return parsed?.poId === poId && parsed?.eventType === 'PO_CHANGE_APPROVED';
  } catch {
    return false;
  }
}

async function verifySuperAdminUserInDb(
  tx: sql.Transaction,
  userName: string
): Promise<boolean> {
  const activeCountRes = await tx
    .request()
    .query("SELECT COUNT(1) AS Cnt FROM erp.Sys_Users WHERE Status = N'Active'");
  if (num(activeCountRes.recordset[0]?.Cnt) === 0) {
    return true;
  }
  const userRes = await tx
    .request()
    .input('FullName', sql.NVarChar(150), str(userName).trim())
    .query(`
      SELECT TOP 1 RoleName
      FROM erp.Sys_Users
      WHERE FullName = @FullName AND Status = N'Active'
    `);
  return Boolean(userRes.recordset[0] && str(userRes.recordset[0].RoleName).trim() === 'Super Admin');
}

async function validatePoMutationGuard(
  tx: sql.Transaction,
  po: SupplierPO,
  pendingAuditLogs?: AuditLogEntry[]
): Promise<void> {
  const headerRes = await tx
    .request()
    .input('PoId', sql.NVarChar(64), str(po.id))
    .query(`
      SELECT TOP 1 PoNumber, SupplierName, Currency, VdsTdsMode, VdsMode, TdsMode, Status
      FROM erp.Trans_SupplierPO_Header
      WHERE Id = @PoId
    `);
  const existingHeader = headerRes.recordset[0] as Record<string, unknown> | undefined;
  if (!existingHeader) return;

  if (!LOCKED_PO_STATUSES_SQL.has(str(existingHeader.Status).trim())) {
    return;
  }

  const linesRes = await tx
    .request()
    .input('PoId', sql.NVarChar(64), str(po.id))
    .query(`
      SELECT Id, ProductCode, Description, Color, SizeMark, OrderQty, UnitPriceUsd
      FROM erp.Trans_SupplierPO_Lines
      WHERE PoId = @PoId
      ORDER BY LineOrder
    `);

  if (!hasCommercialPoChangedSql(existingHeader, linesRes.recordset as Array<Record<string, unknown>>, po)) {
    return;
  }

  const matchingPending = (pendingAuditLogs || []).filter((l) =>
    auditEntryMatchesPoApproval(l, str(po.id))
  );
  for (const log of matchingPending) {
    if (await verifySuperAdminUserInDb(tx, log.userName)) {
      return;
    }
  }

  const dbLogsRes = await tx
    .request()
    .input('PoNum', sql.NVarChar(120), str(existingHeader.PoNumber))
    .query(`
      SELECT TOP 20 Id, Timestamp, UserName, UserRole, ModuleName, ActionName, DocumentRef, Details
      FROM erp.Sys_AuditLogs
      WHERE ActionName = N'PO_CHANGE_APPROVED'
        AND DocumentRef = @PoNum
      ORDER BY Timestamp DESC
    `);
  for (const row of dbLogsRes.recordset) {
    const entry: AuditLogEntry = {
      id: str(row.Id),
      timestamp: str(row.Timestamp),
      userName: str(row.UserName),
      userRole: str(row.UserRole) as AuditLogEntry['userRole'],
      module: str(row.ModuleName),
      action: str(row.ActionName),
      documentRef: str(row.DocumentRef),
      details: str(row.Details),
    };
    if (auditEntryMatchesPoApproval(entry, str(po.id)) && (await verifySuperAdminUserInDb(tx, entry.userName))) {
      return;
    }
  }

  throw createPiRuleError(
    'PO_APPROVAL_REQUIRED',
    `PO ${str(existingHeader.PoNumber)} is already ${str(existingHeader.Status)}. Super Admin approval is required before changing supplier, product, qty, or unit price.`
  );
}

export async function upsertSupplierPOInSql(
  po: SupplierPO,
  txOrPool?: SqlTarget,
  options?: { pendingAuditLogs?: AuditLogEntry[] }
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await validatePoMutationGuard(tx, po, options?.pendingAuditLogs);

    await tx
      .request()
      .input('PoId', sql.NVarChar(64), str(po.id))
      .query(`
        DELETE FROM erp.Trans_SupplierPO_Lines WHERE PoId = @PoId;
        DELETE FROM erp.Trans_SupplierPO_Amendments WHERE PoId = @PoId;
        DELETE FROM erp.Trans_SupplierPO_ApprovalHistory WHERE PoId = @PoId;
        DELETE FROM erp.Trans_SupplierPO_Header WHERE Id = @PoId;
      `);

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
  });
}

export async function deleteSupplierPOInSql(id: string, txOrPool?: SqlTarget): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .query('DELETE FROM erp.Trans_SupplierPO_Header WHERE Id = @Id');
}

// ============================================================================
// GRN (HEADER + LINES)
// ============================================================================

export async function upsertGrnRecordInSql(g: GrnRecord, txOrPool?: SqlTarget): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('GrnId', sql.NVarChar(64), str(g.id))
      .query(`
        DELETE FROM erp.Trans_GRN_Lines WHERE GrnId = @GrnId;
        DELETE FROM erp.Trans_GRN_Header WHERE Id = @GrnId;
      `);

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
  });
}

export async function deleteGrnRecordInSql(id: string, txOrPool?: SqlTarget): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .query('DELETE FROM erp.Trans_GRN_Header WHERE Id = @Id');
}

// ============================================================================
// QUALITY INSPECTIONS, STOCK MOVEMENTS & RESERVATIONS
// ============================================================================

export async function upsertQualityInspectionInSql(
  q: QualityInspection,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(q.id))
      .query('DELETE FROM erp.Trans_QualityInspections WHERE Id = @Id');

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
  });
}

export async function upsertStockMovementInSql(
  sm: StockMovement,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(sm.id))
      .query('DELETE FROM erp.Trans_StockMovements WHERE Id = @Id');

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
  });
}

export async function upsertStockReservationInSql(
  sr: StockReservation,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(sr.id))
      .query('DELETE FROM erp.Trans_StockReservations WHERE Id = @Id');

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
  });
}

// ============================================================================
// DELIVERY CHALLAN (HEADER + LINES)
// ============================================================================

export async function upsertDeliveryChallanInSql(
  ch: DeliveryChallan,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('ChallanId', sql.NVarChar(64), str(ch.id))
      .query(`
        DELETE FROM erp.Trans_DeliveryChallan_Lines WHERE ChallanId = @ChallanId;
        DELETE FROM erp.Trans_DeliveryChallan_Header WHERE Id = @ChallanId;
      `);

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
  });
}

export async function deleteDeliveryChallanInSql(id: string, txOrPool?: SqlTarget): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .query('DELETE FROM erp.Trans_DeliveryChallan_Header WHERE Id = @Id');
}

// ============================================================================
// SUPPLIER BILLS & PAYMENTS (AP)
// ============================================================================

export async function upsertSupplierBillInSql(
  b: SupplierBill,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(b.id))
      .query('DELETE FROM erp.Trans_SupplierBills WHERE Id = @Id');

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
  });
}

export async function deleteSupplierBillInSql(id: string, txOrPool?: SqlTarget): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
    .request()
    .input('Id', sql.NVarChar(64), id)
    .query('DELETE FROM erp.Trans_SupplierBills WHERE Id = @Id');
}

export async function upsertSupplierPaymentInSql(
  pay: SupplierPayment,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('PaymentId', sql.NVarChar(64), str(pay.id))
      .query(`
        DELETE FROM erp.Trans_SupplierPayment_Allocations WHERE PaymentId = @PaymentId;
        DELETE FROM erp.Trans_SupplierPayments WHERE Id = @PaymentId;
      `);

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
  });
}

// ============================================================================
// CUSTOMER INVOICES & RECEIPTS (AR)
// ============================================================================

export async function upsertCustomerInvoiceInSql(
  inv: CustomerInvoice,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('InvoiceId', sql.NVarChar(64), str(inv.id))
      .query(`
        DELETE FROM erp.Trans_CustomerInvoice_Lines WHERE InvoiceId = @InvoiceId;
        DELETE FROM erp.Trans_CustomerInvoices WHERE Id = @InvoiceId;
      `);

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
  });
}

export async function upsertCustomerReceiptInSql(
  rec: CustomerReceipt,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('ReceiptId', sql.NVarChar(64), str(rec.id))
      .query(`
        DELETE FROM erp.Trans_CustomerReceipt_Allocations WHERE ReceiptId = @ReceiptId;
        DELETE FROM erp.Trans_CustomerReceipts WHERE Id = @ReceiptId;
      `);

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
  });
}

// ============================================================================
// SYSTEM TABLES: USERS, APPROVAL LIMITS, AUDIT LOGS, IMPORT BATCHES
// ============================================================================

async function ensureSysUsersAccessColumns(tx: SqlTarget): Promise<void> {
  await tx.request().query(`
    IF COL_LENGTH(N'erp.Sys_Users', N'Username') IS NULL
      ALTER TABLE erp.Sys_Users ADD Username NVARCHAR(80) NULL;
    IF COL_LENGTH(N'erp.Sys_Users', N'PasswordHash') IS NULL
      ALTER TABLE erp.Sys_Users ADD PasswordHash NVARCHAR(300) NULL;
    IF COL_LENGTH(N'erp.Sys_Users', N'PasswordUpdatedAt') IS NULL
      ALTER TABLE erp.Sys_Users ADD PasswordUpdatedAt NVARCHAR(50) NULL;
    IF COL_LENGTH(N'erp.Sys_Users', N'PagePermissionsJson') IS NULL
      ALTER TABLE erp.Sys_Users ADD PagePermissionsJson NVARCHAR(MAX) NULL;
  `);
}

export async function upsertUserInSql(u: ErpUser, txOrPool?: SqlTarget): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await ensureSysUsersAccessColumns(tx);
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(u.id))
      .query('DELETE FROM erp.Sys_Users WHERE Id = @Id');

    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(u.id))
      .input('FullName', sql.NVarChar(150), str(u.fullName))
      .input('Username', sql.NVarChar(80), u.username ? str(u.username) : null)
      .input('Email', sql.NVarChar(180), str(u.email))
      .input('Department', sql.NVarChar(120), str(u.department))
      .input('RoleName', sql.NVarChar(80), str(u.role))
      .input('Status', sql.NVarChar(20), str(u.status, 'Active'))
      .input('PasswordHash', sql.NVarChar(300), u.passwordHash ? str(u.passwordHash) : null)
      .input(
        'PasswordUpdatedAt',
        sql.NVarChar(50),
        u.passwordUpdatedAt ? str(u.passwordUpdatedAt) : null
      )
      .input(
        'PagePermissionsJson',
        sql.NVarChar(sql.MAX),
        u.pagePermissions ? JSON.stringify(u.pagePermissions) : null
      )
      .query(`
        INSERT INTO erp.Sys_Users (
          Id, FullName, Username, Email, Department, RoleName, Status,
          PasswordHash, PasswordUpdatedAt, PagePermissionsJson
        )
        VALUES (
          @Id, @FullName, @Username, @Email, @Department, @RoleName, @Status,
          @PasswordHash, @PasswordUpdatedAt, @PagePermissionsJson
        )
      `);
  });
}

export async function deleteUserInSql(id: string, txOrPool?: SqlTarget): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(id))
      .query('DELETE FROM erp.Sys_Users WHERE Id = @Id');
  });
}

export async function upsertApprovalLimitInSql(
  lim: ApprovalLimitConfig,
  txOrPool?: SqlTarget
): Promise<void> {
  await withTransaction(txOrPool, async (tx) => {
    await tx
      .request()
      .input('Id', sql.NVarChar(64), str(lim.id))
      .query('DELETE FROM erp.Sys_ApprovalLimits WHERE Id = @Id');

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
  });
}

export async function insertAuditLogInSql(
  log: AuditLogEntry,
  txOrPool?: SqlTarget
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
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
      IF NOT EXISTS (SELECT 1 FROM erp.Sys_AuditLogs WHERE Id = @Id)
      INSERT INTO erp.Sys_AuditLogs (Id, Timestamp, UserName, UserRole, ModuleName, ActionName, DocumentRef, Details)
      VALUES (@Id, @Timestamp, @UserName, @UserRole, @ModuleName, @ActionName, @DocumentRef, @Details)
    `);
}

export async function insertImportBatchInSql(
  b: ImportBatchRecord,
  txOrPool?: SqlTarget
): Promise<void> {
  const target = txOrPool ?? (await getSqlPool());
  await target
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
      IF NOT EXISTS (SELECT 1 FROM erp.Sys_ImportBatches WHERE Id = @Id)
      INSERT INTO erp.Sys_ImportBatches (Id, BatchCode, ModuleName, FileName, ImportedAt, ImportedBy, TotalRows, InsertedRows, UpdatedRows, ErrorRows)
      VALUES (@Id, @BatchCode, @ModuleName, @FileName, @ImportedAt, @ImportedBy, @TotalRows, @InsertedRows, @UpdatedRows, @ErrorRows)
    `);
}

// ============================================================================
// ATOMIC GRANULAR TRANSACTION COMMIT (MULTI-USER SAFE — NEVER WIPES TABLES)
// ============================================================================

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

export async function commitErpChangesInSql(changes: ErpChangeSet): Promise<void> {
  await withTransaction(undefined, async (tx) => {
    if (changes.settings) {
      await upsertCompanySettingsInSql(changes.settings, changes.activeUserId || 'usr-1', tx);
    }

    for (const c of changes.upsertCustomers || []) await upsertCustomerInSql(c, tx);
    for (const id of changes.deleteCustomerIds || []) await deleteCustomerInSql(id, tx);

    for (const r of changes.upsertRetailers || []) await upsertRetailerInSql(r, tx);
    for (const id of changes.deleteRetailerIds || []) await deleteRetailerInSql(id, tx);

    for (const s of changes.upsertSuppliers || []) await upsertSupplierInSql(s, tx);
    for (const id of changes.deleteSupplierIds || []) await deleteSupplierInSql(id, tx);

    for (const w of changes.upsertWarehouses || []) await upsertWarehouseInSql(w, tx);
    for (const id of changes.deleteWarehouseIds || []) await deleteWarehouseInSql(id, tx);

    for (const v of changes.upsertVehicles || []) await upsertVehicleInSql(v, tx);
    for (const id of changes.deleteVehicleIds || []) await deleteVehicleInSql(id, tx);

    for (const o of changes.upsertProductOptions || []) await upsertProductOptionInSql(o, tx);
    for (const id of changes.deleteProductOptionIds || []) await deleteProductOptionInSql(id, tx);

    for (const a of changes.upsertArtworks || []) await upsertProductArtworkInSql(a, tx);
    for (const id of changes.deleteArtworkIds || []) await deleteProductArtworkInSql(id, tx);

    for (const p of changes.upsertPriceBooks || [])
      await upsertPriceBookInSql(p, tx, { pendingAuditLogs: changes.insertAuditLogs });
    for (const id of changes.deletePriceBookIds || []) await deletePriceBookInSql(id, tx);

    for (const pi of changes.upsertCustomerPIs || []) await upsertCustomerPIInSql(pi, tx);
    for (const id of changes.deleteCustomerPIIds || []) await deleteCustomerPIInSql(id, tx);

    for (const pr of changes.upsertPurchaseRequisitions || [])
      await upsertPurchaseRequisitionInSql(pr, tx);
    for (const id of changes.deletePurchaseRequisitionIds || [])
      await deletePurchaseRequisitionInSql(id, tx);

    for (const po of changes.upsertSupplierPOs || [])
      await upsertSupplierPOInSql(po, tx, { pendingAuditLogs: changes.insertAuditLogs });
    for (const id of changes.deleteSupplierPOIds || []) await deleteSupplierPOInSql(id, tx);

    for (const grn of changes.upsertGrnRecords || []) await upsertGrnRecordInSql(grn, tx);
    for (const id of changes.deleteGrnRecordIds || []) await deleteGrnRecordInSql(id, tx);

    for (const qi of changes.upsertQualityInspections || [])
      await upsertQualityInspectionInSql(qi, tx);
    for (const sm of changes.upsertStockMovements || []) await upsertStockMovementInSql(sm, tx);
    for (const id of changes.deleteStockMovementIds || []) {
      await tx
        .request()
        .input('Id', sql.NVarChar(64), id)
        .query('DELETE FROM erp.Trans_StockMovements WHERE Id = @Id');
    }
    for (const sr of changes.upsertStockReservations || [])
      await upsertStockReservationInSql(sr, tx);

    for (const ch of changes.upsertDeliveryChallans || []) await upsertDeliveryChallanInSql(ch, tx);
    for (const id of changes.deleteDeliveryChallanIds || [])
      await deleteDeliveryChallanInSql(id, tx);

    for (const bill of changes.upsertSupplierBills || []) await upsertSupplierBillInSql(bill, tx);
    for (const id of changes.deleteSupplierBillIds || []) await deleteSupplierBillInSql(id, tx);

    for (const pay of changes.upsertSupplierPayments || [])
      await upsertSupplierPaymentInSql(pay, tx);
    for (const inv of changes.upsertCustomerInvoices || [])
      await upsertCustomerInvoiceInSql(inv, tx);
    for (const rec of changes.upsertCustomerReceipts || [])
      await upsertCustomerReceiptInSql(rec, tx);

    for (const u of changes.upsertUsers || []) await upsertUserInSql(u, tx);
    for (const lim of changes.upsertApprovalLimits || []) await upsertApprovalLimitInSql(lim, tx);
    for (const log of changes.insertAuditLogs || []) await insertAuditLogInSql(log, tx);
    for (const batch of changes.insertImportBatches || [])
      await insertImportBatchInSql(batch, tx);
  });
}
