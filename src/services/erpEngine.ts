import {
  ApprovalHistoryEntry,
  ArtworkItem,
  CustomerInvoice,
  CustomerInvoiceLine,
  CustomerPI,
  CustomerPILine,
  CustomerReceipt,
  CustomerReceiptAllocation,
  DeliveryChallan,
  ErpDatabaseState,
  ErpRole,
  ErpUser,
  GrnLineItem,
  GrnRecord,
  GrnVerificationStatus,
  PriceBookItem,
  PurchaseRequisition,
  QualityInspection,
  StockLedgerRow,
  StockMovement,
  SupplierBill,
  SupplierPO,
  SupplierPOLine,
  SupplierPayment,
  SupplierPaymentAllocation,
} from '../types/erp';
import {
  buildArtworkFormulas,
  buildStockLedger,
  calculateBillPayable,
  getMissingComplianceDocs,
  getNextCustomerInvoiceNumber,
  getNextCustomerReceiptNumber,
  getNextGrnNumber,
  getNextPONumber,
  getNextPRNumber,
  getNextPaymentVoucherNumber,
  getPreviouslyDeliveredForPILine,
  isCustomerPiApproved,
  isProductActiveForPI,
  resolveProductSizeLabel,
} from '../utils/calculations';

export interface EngineResult<T = unknown> {
  ok: boolean;
  error?: string;
  data?: T;
  nextState?: ErpDatabaseState;
}

const makeAuditEntry = (
  user: ErpUser,
  module: string,
  action: string,
  documentRef: string,
  details: string
) => ({
  id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  timestamp: new Date().toISOString(),
  userName: user.fullName,
  userRole: user.role,
  module,
  action,
  documentRef,
  details,
});

// ============================================================================
// MODULE A: PRODUCT-SUPPLIER MAPPING & DUPLICATE VALIDATION
// ============================================================================

export function getApprovedSuppliersForProduct(
  priceBook: PriceBookItem[],
  productCode: string,
  retailer?: string
): PriceBookItem[] {
  const codeUpper = (productCode || '').trim().toUpperCase();
  const retUpper = (retailer || '').trim().toUpperCase();
  const approved = priceBook.filter(
    (p) =>
      p.approvalStatus === 'Approved' &&
      p.productCode.trim().toUpperCase() === codeUpper
  );
  // Prefer retailer-specific mappings first, then general mappings, then preferred, then lowest cost
  return approved.sort((a, b) => {
    const aRet = retUpper && a.retailer.trim().toUpperCase() === retUpper ? 1 : 0;
    const bRet = retUpper && b.retailer.trim().toUpperCase() === retUpper ? 1 : 0;
    if (aRet !== bRet) return bRet - aRet;
    const aPref = a.isPreferred ? 1 : 0;
    const bPref = b.isPreferred ? 1 : 0;
    if (aPref !== bPref) return bPref - aPref;
    return a.netPoUnitPriceUsd - b.netPoUnitPriceUsd;
  });
}

export function getPreferredSupplierMapping(
  priceBook: PriceBookItem[],
  productCode: string,
  retailer?: string
): PriceBookItem | undefined {
  return getApprovedSuppliersForProduct(priceBook, productCode, retailer)[0];
}

export function validateDuplicateActivePriceBook(
  priceBook: PriceBookItem[],
  candidate: {
    id?: string | null;
    supplierName: string;
    productCode: string;
    retailer: string;
    approvalStatus: string;
    effectiveFrom: string;
    effectiveTo: string;
  }
): string | null {
  if (candidate.approvalStatus !== 'Approved') return null;
  const sup = candidate.supplierName.trim().toUpperCase();
  const prod = candidate.productCode.trim().toUpperCase();
  const ret = candidate.retailer.trim().toUpperCase();
  const from = candidate.effectiveFrom || '2000-01-01';
  const to = candidate.effectiveTo || '2099-12-31';

  const clash = priceBook.find((existing) => {
    if (candidate.id && existing.id === candidate.id) return false;
    if (existing.approvalStatus !== 'Approved') return false;
    if (existing.supplierName.trim().toUpperCase() !== sup) return false;
    if (existing.productCode.trim().toUpperCase() !== prod) return false;
    if (existing.retailer.trim().toUpperCase() !== ret) return false;
    const exFrom = existing.effectiveFrom || '2000-01-01';
    const exTo = existing.effectiveTo || '2099-12-31';
    return from <= exTo && to >= exFrom;
  });

  if (clash) {
    return `Duplicate active mapping blocked: Approved rate already exists for ${clash.supplierName} / ${clash.productCode} (${clash.retailer}) overlapping ${clash.effectiveFrom} to ${clash.effectiveTo}.`;
  }
  return null;
}

// ============================================================================
// MODULE B: CUSTOMER PI LINE SNAPSHOT & HISTORICAL DATA PROTECTION
// ============================================================================

export function buildPILineSnapshot(params: {
  artwork: ArtworkItem;
  priceBook: PriceBookItem[];
  productOptions: ErpDatabaseState['productOptions'];
  retailer?: string;
  qty?: number;
  estDeliveryDate?: string;
  overrideSupplierName?: string;
  actorName?: string;
  customerOrderRef?: string;
  color?: string;
  sizeMark?: string;
  barcodeNo?: string;
  productSize?: string;
}): EngineResult<CustomerPILine> {
  const { artwork, priceBook, productOptions, retailer, qty = 10000, estDeliveryDate } = params;

  if (!isProductActiveForPI(artwork)) {
    return {
      ok: false,
      error: `Product ${artwork.artworkCode} (${artwork.productCode}) is "${artwork.productStatus || artwork.workflowStatus}" and cannot be selected until Active.`,
    };
  }

  const targetRetailer = retailer || artwork.retailer;
  const approvedMappings = getApprovedSuppliersForProduct(
    priceBook,
    artwork.productCode,
    targetRetailer
  );
  const preferredMapping = approvedMappings[0];

  const chosenMapping = params.overrideSupplierName
    ? approvedMappings.find(
        (m) => m.supplierName.toLowerCase() === params.overrideSupplierName!.toLowerCase()
      ) || preferredMapping
    : preferredMapping;

  const fallbackPb =
    chosenMapping ||
    priceBook.find(
      (p) =>
        p.productCode.toUpperCase() === artwork.productCode.toUpperCase() &&
        p.retailer.toUpperCase() === targetRetailer.toUpperCase()
    ) ||
    priceBook.find((p) => p.productCode.toUpperCase() === artwork.productCode.toUpperCase());

  const unitWeight = fallbackPb ? fallbackPb.weightPerPcsGrams : 1.5;
  const unitPriceUsd =
    fallbackPb && fallbackPb.sellingPriceUsd > 0
      ? fallbackPb.sellingPriceUsd
      : artwork.defaultSellingPriceUsd && artwork.defaultSellingPriceUsd > 0
      ? artwork.defaultSellingPriceUsd
      : 0.015;
  const optionHs = productOptions.find(
    (o) => o.category === 'Label / Product Type' && o.name === artwork.labelType
  )?.defaultHsCode;
  const hsCode =
    fallbackPb?.hsCode || optionHs || (artwork.labelType === 'Care Label' ? '5807.10.00' : '4821.10.00');

  const purchasePriceUsd = chosenMapping
    ? chosenMapping.netPoUnitPriceUsd
    : fallbackPb
    ? fallbackPb.netPoUnitPriceUsd
    : unitPriceUsd * 0.65;

  const resolvedColor = params.color !== undefined ? params.color : artwork.color;
  const resolvedSizeMark = params.sizeMark !== undefined ? params.sizeMark : artwork.sizeMark;
  const resolvedBarcode = params.barcodeNo !== undefined ? params.barcodeNo : artwork.barcodeNo;
  const hasCustomVariant =
    params.color !== undefined || params.sizeMark !== undefined || params.barcodeNo !== undefined;

  const formulas = hasCustomVariant
    ? buildArtworkFormulas({
        productCode: artwork.productCode,
        color: resolvedColor || 'STD',
        sizeMark: resolvedSizeMark || 'STD',
        barcodeNo: resolvedBarcode || 'NO-BC',
        width: Number(fallbackPb?.width || artwork.width || 0),
        length: Number(fallbackPb?.length || artwork.length || 0),
        labelType: artwork.labelType,
        foldType: artwork.foldType,
      })
    : {
        productCodeErp: artwork.productCodeErp,
        technicalDescription: artwork.technicalDescription,
      };

  const resolvedProductType = artwork.labelType || fallbackPb?.productType || '';
  const resolvedProductSize =
    params.productSize ?? resolveProductSizeLabel(artwork, priceBook, targetRetailer);

  const line: CustomerPILine = {
    id: `pil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    artworkId: artwork.id,
    artworkCode: artwork.artworkCode,
    productCode: artwork.productCode,
    productCodeErp: formulas.productCodeErp,
    productType: resolvedProductType,
    productSize: resolvedProductSize,
    customerOrderRef: params.customerOrderRef ?? '',
    barcodeNo: resolvedBarcode || '',
    description: formulas.technicalDescription,
    color: resolvedColor,
    sizeMark: resolvedSizeMark,
    unit: fallbackPb?.uom || artwork.unit || 'PCS',
    hsCode,
    unitWeightGrams: unitWeight,
    qty,
    unitPriceUsd,
    discountPct: 0,
    taxPct: 0,
    deliverySchedule: estDeliveryDate || '2026-11-24',
    lineTotalUsd: qty * unitPriceUsd,
    selectedSupplierName: chosenMapping?.supplierName || fallbackPb?.supplierName || '',
    preferredSupplierName: preferredMapping?.supplierName || fallbackPb?.supplierName || '',
    purchasePriceUsd,
    purchaseCurrency: chosenMapping?.inputCurrency || fallbackPb?.inputCurrency || 'USD',
    priceBookIdSnapshot: chosenMapping?.id || fallbackPb?.id,
    supplierOverrideBy:
      params.overrideSupplierName &&
      preferredMapping &&
      params.overrideSupplierName !== preferredMapping.supplierName
        ? params.actorName
        : undefined,
  };

  return { ok: true, data: line };
}

// ============================================================================
// MODULE C: AUTOMATIC PURCHASE REQS & SUPPLIER-GROUPED PO GENERATION (RULE 2)
// ============================================================================

export interface PiLineCoverageInfo {
  line: CustomerPILine;
  piQty: number;
  alreadyOrderedQty: number;
  remainingQty: number;
}

export function getPiLinesRemainingBalance(
  pi: CustomerPI,
  supplierPOs: SupplierPO[],
  ignorePoId?: string | null
): PiLineCoverageInfo[] {
  const activePOsForPi = supplierPOs.filter(
    (po) =>
      po.status !== 'Cancelled' &&
      po.id !== ignorePoId &&
      (po.piId === pi.id || po.piNumber === pi.piNumber)
  );

  const orderedByLineId = new Map<string, number>();
  const unlinkedOrderedByCode = new Map<string, number>();

  for (const po of activePOsForPi) {
    for (const pol of po.lines) {
      const qty = Math.max(0, Number(pol.orderQty) || 0);
      if (qty <= 0) continue;
      if (pol.piLineId) {
        orderedByLineId.set(pol.piLineId, (orderedByLineId.get(pol.piLineId) || 0) + qty);
      } else if (pol.productCodeErp || pol.productCode) {
        const key = (pol.productCodeErp || pol.productCode).trim().toUpperCase();
        unlinkedOrderedByCode.set(key, (unlinkedOrderedByCode.get(key) || 0) + qty);
      }
    }
  }

  return (pi.lines || []).map((line) => {
    const piQty = Math.max(0, Number(line.qty) || 0);
    let alreadyOrderedQty = line.id ? orderedByLineId.get(line.id) || 0 : 0;

    const codeKey = (line.productCodeErp || line.productCode || '').trim().toUpperCase();
    if (codeKey && alreadyOrderedQty < piQty) {
      const unlinkedPool = unlinkedOrderedByCode.get(codeKey) || 0;
      if (unlinkedPool > 0) {
        const take = Math.min(piQty - alreadyOrderedQty, unlinkedPool);
        alreadyOrderedQty += take;
        unlinkedOrderedByCode.set(codeKey, unlinkedPool - take);
      }
    }

    const remainingQty = Math.max(0, piQty - alreadyOrderedQty);
    return {
      line,
      piQty,
      alreadyOrderedQty,
      remainingQty,
    };
  });
}

export function generateSupplierGroupedPOsFromPI(
  state: ErpDatabaseState,
  piId: string,
  actor: ErpUser,
  options?: {
    todayIso?: string;
    expectedDeliveryDate?: string;
    checkStockNetting?: boolean;
  }
): EngineResult<{
  createdPOs: SupplierPO[];
  createdPRs: PurchaseRequisition[];
  skippedAlreadyCoveredLines: number;
}> {
  const pi = state.customerPIs.find((p) => p.id === piId);
  if (!pi) {
    return { ok: false, error: 'Proforma Invoice not found.' };
  }

  if (!isCustomerPiApproved(pi)) {
    return {
      ok: false,
      error: `Blocked: PI ${pi.piNumber} is "${pi.status}". Only Approved / Confirmed PIs can generate Supplier POs.`,
    };
  }

  if (!pi.lines || pi.lines.length === 0) {
    return { ok: false, error: `PI ${pi.piNumber} has no line items.` };
  }

  // Track already-generated active PO quantities per PI line (prevents duplicate PO generation — Test 10, while allowing balance POs for partial orders)
  const coverage = getPiLinesRemainingBalance(pi, state.supplierPOs);
  const uncoveredEntries = coverage.filter((c) => c.remainingQty > 0);
  const skippedAlreadyCoveredLines = coverage.length - uncoveredEntries.length;

  if (uncoveredEntries.length === 0) {
    return {
      ok: false,
      error: `Duplicate PO generation blocked: All ${pi.lines.length} item(s) of PI ${pi.piNumber} are already assigned to active Supplier PO(s).`,
    };
  }

  const todayIso = options?.todayIso || '2026-11-14';
  const stockLedger = buildStockLedger({
    customerPIs: state.customerPIs,
    supplierPOs: state.supplierPOs,
    grnStock: state.grnStock,
    deliveryChallans: state.deliveryChallans,
    stockMovements: state.stockMovements,
    stockReservations: state.stockReservations,
    usdToBdtRate: state.settings.defaultUsdToBdtRate,
  });

  // Group uncovered PI lines strictly by their saved Supplier snapshot (Rule 2)
  const groupsBySupplier = new Map<
    string,
    Array<{
      line: CustomerPILine;
      balanceQty: number;
      supplierName: string;
      purchasePriceUsd: number;
      conversionRate: number;
      leadTimeWd: number;
    }>
  >();

  for (const { line, remainingQty } of uncoveredEntries) {
    const preferred = getPreferredSupplierMapping(
      state.priceBook,
      line.productCode,
      pi.retailer
    );
    const resolvedSupplier =
      line.selectedSupplierName?.trim() ||
      line.preferredSupplierName?.trim() ||
      preferred?.supplierName ||
      '';

    if (!resolvedSupplier) {
      return {
        ok: false,
        error: `Missing approved supplier mapping for product ${line.productCode} on PI ${pi.piNumber}. Select a supplier on the PI line or approve a Price Book rate first.`,
      };
    }

    const supMaster = state.supplierMasters.find(
      (s) => s.name.toLowerCase() === resolvedSupplier.toLowerCase()
    );
    if (supMaster && supMaster.approvalStatus !== 'Approved') {
      return {
        ok: false,
        error: `Blocked: Assigned supplier "${supMaster.name}" for ${line.productCode} is "${supMaster.approvalStatus}" (must be Approved).`,
      };
    }

    // Rule 4: Use saved PI snapshot purchasePriceUsd if available!
    const pbForSupplier = state.priceBook.find(
      (p) =>
        p.supplierName.toLowerCase() === resolvedSupplier.toLowerCase() &&
        p.productCode.toUpperCase() === line.productCode.toUpperCase()
    );
    const purchasePriceUsd =
      typeof line.purchasePriceUsd === 'number' && line.purchasePriceUsd > 0
        ? line.purchasePriceUsd
        : pbForSupplier?.netPoUnitPriceUsd || line.unitPriceUsd * 0.65;

    const conversionRate =
      pbForSupplier?.conversionRate || state.settings.defaultUsdToBdtRate || 120;
    const leadTimeWd = pbForSupplier?.agreedLeadTimeWd || supMaster?.leadTimeWd || 7;

    const key = resolvedSupplier.trim();
    const list = groupsBySupplier.get(key) || [];
    list.push({
      line,
      balanceQty: remainingQty,
      supplierName: key,
      purchasePriceUsd,
      conversionRate,
      leadTimeWd,
    });
    groupsBySupplier.set(key, list);
  }

  const createdPOs: SupplierPO[] = [];
  const createdPRs: PurchaseRequisition[] = [];
  let runningPOs = [...state.supplierPOs];
  let runningPRs = [...state.purchaseRequisitions];

  for (const [supName, entries] of groupsBySupplier.entries()) {
    const supMaster = state.supplierMasters.find(
      (s) => s.name.toLowerCase() === supName.toLowerCase()
    );
    const pbSample = state.priceBook.find(
      (p) => p.supplierName.toLowerCase() === supName.toLowerCase()
    );

    const poNumber = getNextPONumber(runningPOs, state.settings.documentNumbers.financialYear);
    const poId = `po-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const maxLeadWd = Math.max(...entries.map((e) => e.leadTimeWd), 7);
    const dueDate =
      options?.expectedDeliveryDate ||
      entries[0]?.line.deliverySchedule ||
      pi.estCompletionDate ||
      todayIso;

    const poLines: SupplierPOLine[] = [];

    for (const entry of entries) {
      const { line, balanceQty, purchasePriceUsd } = entry;
      const availableQty = options?.checkStockNetting
        ? stockLedger
            .filter(
              (r) =>
                r.piNumber === pi.piNumber &&
                (r.productCodeErp === line.productCodeErp || r.productCode === line.productCode)
            )
            .reduce((s, r) => s + r.availableUnreservedQty, 0)
        : 0;
      const netQty = options?.checkStockNetting
        ? Math.max(0, balanceQty - availableQty)
        : balanceQty;

      if (netQty <= 0) continue;

      const pcsPerPacket = 2500;
      const totalPackets = Math.max(1, Math.ceil(netQty / pcsPerPacket));
      const lineTotalUsd = netQty * purchasePriceUsd;

      const pbMatch = state.priceBook.find(
        (p) =>
          p.supplierName.toLowerCase() === supName.toLowerCase() &&
          p.productCode.toUpperCase() === line.productCode.toUpperCase()
      );
      const artMatch = state.artworks.find(
        (a) =>
          (line.artworkId && a.id === line.artworkId) ||
          a.productCode.toUpperCase() === line.productCode.toUpperCase()
      );

      poLines.push({
        id: `pol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        piLineId: line.id,
        piNumber: pi.piNumber,
        artworkCode: line.artworkCode,
        productCode: line.productCode,
        productCodeErp: line.productCodeErp,
        customerOrderRef: line.customerOrderRef || pi.customerOrderRef || '',
        barcodeNo: line.barcodeNo || artMatch?.barcodeNo || '',
        productType: pbMatch?.productType || line.productType || artMatch?.labelType || '',
        mushakProductName: pbMatch?.mushakProductType || '',
        hsCode: line.hsCode || pbMatch?.hsCode || '',
        description: line.description,
        color: line.color,
        sizeMark: line.sizeMark,
        orderQty: netQty,
        unitPriceUsd: purchasePriceUsd,
        lineTotalUsd,
        pcsPerPacket,
        totalPackets,
      });

      // Ensure corresponding Purchase Requirement exists & is linked
      const existingPr = runningPRs.find(
        (pr) =>
          pr.piId === pi.id &&
          pr.productCodeErp === line.productCodeErp &&
          pr.preferredSupplier.toLowerCase() === supName.toLowerCase()
      );
      if (existingPr) {
        runningPRs = runningPRs.map((pr) =>
          pr.id === existingPr.id
            ? { ...pr, approvalStatus: 'Converted to PO', linkedPoNumber: poNumber }
            : pr
        );
      } else {
        const prNumber = getNextPRNumber(runningPRs, state.settings.documentNumbers.financialYear);
        const newPr: PurchaseRequisition = {
          id: `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          prNumber,
          prDate: todayIso,
          requiredDate: dueDate,
          requestedBy: actor.fullName,
          department: 'Sales & Procurement Auto-MRP',
          piId: pi.id,
          piNumber: pi.piNumber,
          retailer: pi.retailer,
          productCode: line.productCode,
          productCodeErp: line.productCodeErp,
          description: line.description,
          requiredQty: line.qty,
          availableStockQty: availableQty,
          requiredPurchaseQty: netQty,
          preferredSupplier: supName,
          approvalStatus: 'Converted to PO',
          linkedPoNumber: poNumber,
          remarks: `Auto-generated from ${pi.piNumber} (${maxLeadWd} WD lead time)`,
          createdAt: new Date().toISOString(),
        };
        createdPRs.push(newPr);
        runningPRs = [newPr, ...runningPRs];
      }
    }

    if (poLines.length === 0) continue;

    const totalQty = poLines.reduce((s, l) => s + l.orderQty, 0);
    const totalAmountUsd = poLines.reduce((s, l) => s + l.lineTotalUsd, 0);
    const totalPackets = poLines.reduce((s, l) => s + l.totalPackets, 0);

    const newPo: SupplierPO = {
      id: poId,
      poNumber,
      poDate: todayIso,
      piId: pi.id,
      piNumber: pi.piNumber,
      prNumber: createdPRs.find((pr) => pr.linkedPoNumber === poNumber)?.prNumber,
      retailer: pi.retailer,
      supplierName: supName,
      supplierAddress: supMaster?.address || pbSample?.supplierAddress || '',
      supplierContact: supMaster?.contactPerson || pbSample?.contactPerson || '',
      supplierEmail: supMaster?.email || pbSample?.email || '',
      deliverTo: state.settings.dhamraiStoreAddress,
      expectedDeliveryDate: dueDate,
      currency: 'USD',
      paymentTerms: supMaster?.paymentTerms || '60 Days Credit after Mushak 6.3',
      deliveryTerms: 'Dhamrai Central Store Delivery',
      conversionRate: entries[0].conversionRate,
      status: 'Approved',
      createdBy: actor.fullName,
      approvedBy: actor.fullName,
      approvalHistory: [
        {
          id: `ah-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          date: todayIso,
          userName: actor.fullName,
          userRole: actor.role,
          previousStatus: 'PI Approved',
          newStatus: 'Approved',
          remarks: `Auto-grouped ${poLines.length} item(s) for ${supName} from ${pi.piNumber}`,
        },
      ],
      lines: poLines,
      totalQty,
      totalAmountUsd,
      totalPackets,
      createdAt: new Date().toISOString(),
    };

    createdPOs.push(newPo);
    runningPOs = [newPo, ...runningPOs];
  }

  if (createdPOs.length === 0) {
    return {
      ok: false,
      error: `No PO generated for ${pi.piNumber}: Either all items are already covered by existing POs or stock is sufficient.`,
    };
  }

  const nextPIs = state.customerPIs.map((p) =>
    p.id === pi.id
      ? {
          ...p,
          status: p.status === 'Completed' || p.status === 'Partial Delivered' ? p.status : ('In Production' as const),
        }
      : p
  );

  const audit = makeAuditEntry(
    actor,
    'Supplier PO Auto-Grouping',
    'GENERATE_SUPPLIER_POS',
    pi.piNumber,
    `Generated ${createdPOs.length} supplier-grouped PO(s): ${createdPOs.map((p) => `${p.poNumber} (${p.supplierName})`).join(', ')}`
  );

  return {
    ok: true,
    data: { createdPOs, createdPRs, skippedAlreadyCoveredLines },
    nextState: {
      ...state,
      customerPIs: nextPIs,
      purchaseRequisitions: runningPRs,
      supplierPOs: runningPOs,
      auditLogs: [audit, ...(state.auditLogs || [])].slice(0, 3000),
    },
  };
}

export function generatePurchaseReqsFromPI(
  state: ErpDatabaseState,
  piId: string,
  actor: ErpUser,
  todayIso = '2026-11-14'
): EngineResult<PurchaseRequisition[]> {
  const pi = state.customerPIs.find((p) => p.id === piId);
  if (!pi) return { ok: false, error: 'PI not found.' };
  if (!isCustomerPiApproved(pi)) {
    return {
      ok: false,
      error: `Blocked: PI ${pi.piNumber} is "${pi.status}". Approve the PI before generating Purchase Requisitions.`,
    };
  }

  const stockLedger = buildStockLedger({
    customerPIs: state.customerPIs,
    supplierPOs: state.supplierPOs,
    grnStock: state.grnStock,
    deliveryChallans: state.deliveryChallans,
    stockMovements: state.stockMovements,
    stockReservations: state.stockReservations,
    usdToBdtRate: state.settings.defaultUsdToBdtRate,
  });

  const createdPRs: PurchaseRequisition[] = [];
  let runningPRs = [...state.purchaseRequisitions];

  for (const line of pi.lines) {
    const exists = runningPRs.some(
      (pr) => pr.piId === pi.id && pr.productCodeErp === line.productCodeErp
    );
    if (exists) continue;

    const preferred = getPreferredSupplierMapping(
      state.priceBook,
      line.productCode,
      pi.retailer
    );
    const supName =
      line.selectedSupplierName ||
      line.preferredSupplierName ||
      preferred?.supplierName ||
      '';
    if (!supName) continue;

    const avail = stockLedger
      .filter((r) => r.piNumber === pi.piNumber && r.productCodeErp === line.productCodeErp)
      .reduce((s, r) => s + r.availableUnreservedQty, 0);
    const reqBuy = Math.max(0, line.qty - avail);
    const prNumber = getNextPRNumber(runningPRs, state.settings.documentNumbers.financialYear);

    const newPr: PurchaseRequisition = {
      id: `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      prNumber,
      prDate: todayIso,
      requiredDate: line.deliverySchedule || pi.estCompletionDate || todayIso,
      requestedBy: actor.fullName,
      department: 'CS / TS Auto-Requirement',
      piId: pi.id,
      piNumber: pi.piNumber,
      retailer: pi.retailer,
      productCode: line.productCode,
      productCodeErp: line.productCodeErp,
      description: line.description,
      requiredQty: line.qty,
      availableStockQty: avail,
      requiredPurchaseQty: reqBuy,
      preferredSupplier: supName,
      approvalStatus: 'Approved',
      remarks: `Auto-generated upon approval of ${pi.piNumber}`,
      createdAt: new Date().toISOString(),
    };
    createdPRs.push(newPr);
    runningPRs = [newPr, ...runningPRs];
  }

  if (createdPRs.length === 0) {
    return { ok: true, data: [], nextState: state };
  }

  return {
    ok: true,
    data: createdPRs,
    nextState: {
      ...state,
      purchaseRequisitions: runningPRs,
      auditLogs: [
        makeAuditEntry(
          actor,
          'Purchase Requisition',
          'AUTO_CREATE_PRS',
          pi.piNumber,
          `Created ${createdPRs.length} Purchase Requirement(s) from ${pi.piNumber}`
        ),
        ...(state.auditLogs || []),
      ].slice(0, 3000),
    },
  };
}

// ============================================================================
// MODULE D: GRN OVER-RECEIPT PREVENTION & VERIFIED STOCK LEDGER
// ============================================================================

export function validateAndPostGRN(
  state: ErpDatabaseState,
  params: {
    poId: string;
    supplierChallanNo: string;
    receiveDate: string;
    warehouseName: string;
    remarks: string;
    lineInputs: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }>;
    verificationStatus?: GrnVerificationStatus;
    allowOverReceipt?: boolean;
  },
  actor: ErpUser
): EngineResult<GrnRecord> {
  const po = state.supplierPOs.find((p) => p.id === params.poId);
  if (!po) return { ok: false, error: 'Selected Supplier PO not found.' };
  if (po.status === 'Cancelled' || po.status === 'Draft') {
    return { ok: false, error: `Cannot receive GRN against PO ${po.poNumber} with status "${po.status}".` };
  }
  if (!params.supplierChallanNo.trim()) {
    return { ok: false, error: 'Supplier Challan No is required.' };
  }

  const dupChallan = state.grnStock.some(
    (g) =>
      g.supplierName === po.supplierName &&
      g.supplierChallanNo.toLowerCase() === params.supplierChallanNo.trim().toLowerCase()
  );
  if (dupChallan) {
    return {
      ok: false,
      error: `Duplicate detected: Supplier Challan "${params.supplierChallanNo.trim()}" already logged for ${po.supplierName}.`,
    };
  }

  const priorReceivedByLine = new Map<string, number>();
  const priorAcceptedByLine = new Map<string, number>();
  for (const g of state.grnStock) {
    if (g.poId !== po.id || g.verificationStatus === 'Rejected') continue;
    for (const l of g.lines) {
      priorReceivedByLine.set(l.poLineId, (priorReceivedByLine.get(l.poLineId) || 0) + l.receivedQty);
      priorAcceptedByLine.set(l.poLineId, (priorAcceptedByLine.get(l.poLineId) || 0) + l.acceptedQty);
    }
  }

  const grnLines: GrnLineItem[] = [];
  for (const poLine of po.lines) {
    const inp = params.lineInputs[poLine.id] || { receivedQty: 0, rejectedQty: 0, damageQty: 0 };
    if (inp.receivedQty <= 0) continue;
    if (inp.rejectedQty + inp.damageQty > inp.receivedQty) {
      return {
        ok: false,
        error: `Rejected + Damage qty cannot exceed received qty for ${poLine.productCode}.`,
      };
    }

    const prevAccepted = priorAcceptedByLine.get(poLine.id) || 0;
    const prevReceived = priorReceivedByLine.get(poLine.id) || 0;
    const acceptedQty = inp.receivedQty - inp.rejectedQty - inp.damageQty;
    const remainingOpen = Math.max(0, poLine.orderQty - prevAccepted);

    if (acceptedQty > remainingOpen && !params.allowOverReceipt) {
      return {
        ok: false,
        error: `Over-receipt blocked for ${poLine.productCode}: Accepting ${acceptedQty} Pcs exceeds remaining open PO balance (${remainingOpen} Pcs).`,
      };
    }

    grnLines.push({
      poLineId: poLine.id,
      productCode: poLine.productCode,
      productCodeErp: poLine.productCodeErp,
      description: poLine.description,
      color: poLine.color,
      sizeMark: poLine.sizeMark,
      orderedQty: poLine.orderQty,
      previouslyReceivedQty: prevReceived,
      receivedQty: inp.receivedQty,
      rejectedQty: inp.rejectedQty,
      damageQty: inp.damageQty,
      acceptedQty,
      balanceQty: Math.max(0, remainingOpen - acceptedQty),
      unitPriceUsd: poLine.unitPriceUsd,
    });
  }

  if (grnLines.length === 0) {
    return { ok: false, error: 'Enter Received Qty > 0 for at least one PO line.' };
  }

  const verificationStatus: GrnVerificationStatus = params.verificationStatus || 'Verified & Posted';
  const totalReceivedQty = grnLines.reduce((s, l) => s + l.receivedQty, 0);
  const totalRejectedQty = grnLines.reduce((s, l) => s + l.rejectedQty + (l.damageQty || 0), 0);
  const totalAcceptedQty = grnLines.reduce((s, l) => s + l.acceptedQty, 0);

  const grn: GrnRecord = {
    id: `grn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    grnNumber: getNextGrnNumber(state.grnStock, state.settings.documentNumbers.financialYear),
    poId: po.id,
    poNumber: po.poNumber,
    supplierName: po.supplierName,
    supplierChallanNo: params.supplierChallanNo.trim(),
    receiveDate: params.receiveDate,
    warehouseName: params.warehouseName,
    receivedBy: actor.fullName,
    verificationStatus,
    verifiedBy: verificationStatus === 'Verified & Posted' ? actor.fullName : undefined,
    verifiedAt: verificationStatus === 'Verified & Posted' ? params.receiveDate : undefined,
    overReceiptApprovedBy: params.allowOverReceipt ? actor.fullName : undefined,
    qcStatus:
      verificationStatus === 'Pending Verification'
        ? 'Pending Inspection'
        : totalRejectedQty > 0
        ? 'Partially Passed'
        : 'Passed',
    inspectorName: actor.fullName,
    remarks: params.remarks.trim(),
    lines: grnLines,
    totalReceivedQty,
    totalRejectedQty,
    totalAcceptedQty,
    createdAt: new Date().toISOString(),
  };

  const nextGrns = [grn, ...state.grnStock];

  // Only Verified & Posted GRNs update PO received status and Stock Movements
  const nextPOs =
    verificationStatus === 'Verified & Posted'
      ? state.supplierPOs.map((p) => {
          if (p.id !== po.id) return p;
          const accMap = new Map<string, number>();
          for (const g of nextGrns) {
            if (g.poId !== p.id || g.verificationStatus === 'Pending Verification' || g.verificationStatus === 'Rejected') {
              continue;
            }
            for (const l of g.lines) {
              accMap.set(l.poLineId, (accMap.get(l.poLineId) || 0) + l.acceptedQty);
            }
          }
          const sumAcc = p.lines.reduce((s, l) => s + (accMap.get(l.id) || 0), 0);
          const sumOrd = p.lines.reduce((s, l) => s + l.orderQty, 0);
          const nextStatus =
            sumAcc >= sumOrd
              ? ('GRN Completed' as const)
              : sumAcc > 0
              ? ('Partial GRN' as const)
              : p.status;
          return { ...p, status: nextStatus };
        })
      : state.supplierPOs;

  const newMovements: StockMovement[] =
    verificationStatus === 'Verified & Posted'
      ? grn.lines.map((l, idx) => ({
          id: `sm-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          transactionDate: grn.receiveDate,
          warehouse: grn.warehouseName || 'Dhamrai Central Store',
          location: 'RACK-A1-BIN04',
          productCode: l.productCode,
          productCodeErp: l.productCodeErp,
          piNumber: po.piNumber || 'DIRECT',
          poNumber: grn.poNumber,
          referenceDoc: grn.grnNumber,
          transactionType: 'GRN Receipt',
          inQty: l.acceptedQty,
          outQty: 0,
          unitCostUsd: l.unitPriceUsd,
          createdBy: actor.fullName,
        }))
      : [];

  const newInspections: QualityInspection[] = grn.lines.map((l, idx) => ({
    id: `qi-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    grnId: grn.id,
    grnNumber: grn.grnNumber,
    poNumber: grn.poNumber,
    supplierName: grn.supplierName,
    productCode: l.productCode,
    receivedQty: l.receivedQty,
    acceptedQty: l.acceptedQty,
    rejectedQty: l.rejectedQty + (l.damageQty || 0),
    inspectionDate: grn.receiveDate,
    inspector: actor.fullName,
    result:
      verificationStatus === 'Pending Verification'
        ? 'Pending Inspection'
        : l.rejectedQty + (l.damageQty || 0) === 0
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

  return {
    ok: true,
    data: grn,
    nextState: {
      ...state,
      grnStock: nextGrns,
      supplierPOs: nextPOs,
      stockMovements: [...newMovements, ...state.stockMovements],
      qualityInspections: [...newInspections, ...state.qualityInspections],
      auditLogs: [
        makeAuditEntry(
          actor,
          'GRN & Store',
          verificationStatus === 'Verified & Posted' ? 'POST_GRN' : 'SAVE_PENDING_GRN',
          grn.grnNumber,
          `${grn.poNumber} · Accepted ${grn.totalAcceptedQty} Pcs, Rejected ${grn.totalRejectedQty} Pcs (${verificationStatus})`
        ),
        ...(state.auditLogs || []),
      ].slice(0, 3000),
    },
  };
}

export function verifyAndPostPendingGrn(
  state: ErpDatabaseState,
  grnId: string,
  actor: ErpUser
): EngineResult<GrnRecord> {
  const target = state.grnStock.find((g) => g.id === grnId);
  if (!target) return { ok: false, error: 'GRN not found.' };
  if (target.verificationStatus === 'Verified & Posted') {
    return { ok: false, error: `${target.grnNumber} is already Verified & Posted.` };
  }

  const po = state.supplierPOs.find((p) => p.id === target.poId);
  const postedGrn: GrnRecord = {
    ...target,
    verificationStatus: 'Verified & Posted',
    verifiedBy: actor.fullName,
    verifiedAt: '2026-11-14',
    qcStatus: target.totalRejectedQty > 0 ? 'Partially Passed' : 'Passed',
  };

  const nextGrns = state.grnStock.map((g) => (g.id === grnId ? postedGrn : g));
  const nextPOs = state.supplierPOs.map((p) => {
    if (p.id !== target.poId) return p;
    const accMap = new Map<string, number>();
    for (const g of nextGrns) {
      if (g.poId !== p.id || g.verificationStatus === 'Pending Verification' || g.verificationStatus === 'Rejected') {
        continue;
      }
      for (const l of g.lines) {
        accMap.set(l.poLineId, (accMap.get(l.poLineId) || 0) + l.acceptedQty);
      }
    }
    const sumAcc = p.lines.reduce((s, l) => s + (accMap.get(l.id) || 0), 0);
    const sumOrd = p.lines.reduce((s, l) => s + l.orderQty, 0);
    const nextStatus =
      sumAcc >= sumOrd ? ('GRN Completed' as const) : sumAcc > 0 ? ('Partial GRN' as const) : p.status;
    return { ...p, status: nextStatus };
  });

  const newMovements: StockMovement[] = postedGrn.lines.map((l, idx) => ({
    id: `sm-ver-${Date.now()}-${idx}`,
    transactionDate: postedGrn.receiveDate,
    warehouse: postedGrn.warehouseName || 'Dhamrai Central Store',
    location: 'RACK-A1-BIN04',
    productCode: l.productCode,
    productCodeErp: l.productCodeErp,
    piNumber: po?.piNumber || 'DIRECT',
    poNumber: postedGrn.poNumber,
    referenceDoc: postedGrn.grnNumber,
    transactionType: 'GRN Receipt',
    inQty: l.acceptedQty,
    outQty: 0,
    unitCostUsd: l.unitPriceUsd,
    createdBy: actor.fullName,
  }));

  const nextQis = state.qualityInspections.map((q) =>
    q.grnId === grnId
      ? {
          ...q,
          result: q.rejectedQty > 0 ? ('Partially Passed' as const) : ('Passed' as const),
          inspector: actor.fullName,
        }
      : q
  );

  return {
    ok: true,
    data: postedGrn,
    nextState: {
      ...state,
      grnStock: nextGrns,
      supplierPOs: nextPOs,
      stockMovements: [...newMovements, ...state.stockMovements],
      qualityInspections: nextQis,
      auditLogs: [
        makeAuditEntry(
          actor,
          'GRN & Store',
          'VERIFY_POST_GRN',
          postedGrn.grnNumber,
          `Verified and posted ${postedGrn.totalAcceptedQty} Pcs to inventory`
        ),
        ...(state.auditLogs || []),
      ].slice(0, 3000),
    },
  };
}

// ============================================================================
// MODULE F: 3-WAY MATCHING & MULTI-BILL SUPPLIER PAYMENTS
// ============================================================================

export function evaluateThreeWayMatch(params: {
  poOrderedQty: number;
  poUnitPriceUsd: number;
  grnAcceptedQty: number;
  billedQty: number;
  billedUnitPriceUsd: number;
  complianceComplete: boolean;
  exceptionApprovedBy?: string;
}): {
  status: 'Matched' | 'Qty Mismatch' | 'Price Mismatch' | 'Exception Approved';
  flags: string[];
} {
  const flags: string[] = [];
  if (params.billedQty > params.grnAcceptedQty) {
    flags.push(`Billed Qty (${params.billedQty}) exceeds GRN Accepted Qty (${params.grnAcceptedQty})`);
  }
  if (params.billedQty > params.poOrderedQty) {
    flags.push(`Billed Qty (${params.billedQty}) exceeds PO Ordered Qty (${params.poOrderedQty})`);
  }
  const priceDiff = Math.abs(params.billedUnitPriceUsd - params.poUnitPriceUsd);
  if (priceDiff > 0.0001) {
    flags.push(
      `Unit price variance: Bill $${params.billedUnitPriceUsd.toFixed(5)} vs PO $${params.poUnitPriceUsd.toFixed(5)}`
    );
  }
  if (!params.complianceComplete) {
    flags.push('Mandatory compliance documents incomplete');
  }

  if (params.exceptionApprovedBy) {
    return { status: 'Exception Approved', flags };
  }
  if (params.billedQty > params.grnAcceptedQty || params.billedQty > params.poOrderedQty) {
    return { status: 'Qty Mismatch', flags };
  }
  if (priceDiff > 0.0001) {
    return { status: 'Price Mismatch', flags };
  }
  return { status: 'Matched', flags };
}

export function postSupplierPaymentAllocations(
  state: ErpDatabaseState,
  params: {
    supplierName: string;
    paymentDate: string;
    paymentMethod: SupplierPayment['paymentMethod'];
    transactionRef: string;
    remarks: string;
    allocations: Array<{ billId: string; amountBdt: number }>;
    advanceAmountBdt?: number;
  },
  actor: ErpUser
): EngineResult<SupplierPayment> {
  if (!params.transactionRef.trim()) {
    return { ok: false, error: 'Transaction / BEFTN / Cheque reference is required.' };
  }

  const validAllocs: SupplierPaymentAllocation[] = [];
  let totalAllocBdt = 0;
  let totalGrossBdt = 0;
  let totalWithheldBdt = 0;
  let totalNetPayableBdt = 0;
  let totalRemainingAfterBdt = 0;

  for (const alloc of params.allocations) {
    if (alloc.amountBdt <= 0) continue;
    const bill = state.supplierBills.find((b) => b.id === alloc.billId);
    if (!bill) return { ok: false, error: `Bill ${alloc.billId} not found.` };
    if (bill.stage !== 'Approved' && bill.stage !== 'Partially Paid') {
      return {
        ok: false,
        error: `Blocked: Bill ${bill.billRefNo} has stage "${bill.stage}" (must be Approved or Partially Paid).`,
      };
    }
    const outstanding = Math.max(0, bill.netPayableBdt - (bill.amountPaidBdt || 0));
    if (alloc.amountBdt > outstanding + 1) {
      return {
        ok: false,
        error: `Allocation ৳${alloc.amountBdt.toFixed(2)} exceeds outstanding balance ৳${outstanding.toFixed(2)} for bill ${bill.billRefNo}.`,
      };
    }
    validAllocs.push({
      billId: bill.id,
      billRefNo: bill.billRefNo,
      poNumber: bill.poNumber,
      allocatedAmountBdt: alloc.amountBdt,
    });
    totalAllocBdt += alloc.amountBdt;
    totalGrossBdt += bill.grossBdt;
    totalWithheldBdt += bill.vdsBdt + bill.tdsBdt;
    totalNetPayableBdt += bill.netPayableBdt;
    totalRemainingAfterBdt += Math.max(0, outstanding - alloc.amountBdt);
  }

  const advanceBdt = Math.max(0, params.advanceAmountBdt || 0);
  const totalPaidBdt = totalAllocBdt + advanceBdt;
  if (totalPaidBdt <= 0) {
    return { ok: false, error: 'Payment amount must be greater than zero.' };
  }

  const supMaster = state.supplierMasters.find((s) => s.name === params.supplierName);
  const primaryBill = validAllocs[0];

  const payment: SupplierPayment = {
    id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    voucherNumber: getNextPaymentVoucherNumber(
      state.supplierPayments,
      state.settings.documentNumbers.financialYear
    ),
    supplierName: params.supplierName,
    billId: primaryBill?.billId || 'ADVANCE',
    billRefNo:
      validAllocs.length > 1
        ? `${validAllocs.length} Bills (${validAllocs.map((a) => a.billRefNo).join(', ')})`
        : primaryBill?.billRefNo || 'ADVANCE',
    poNumber:
      validAllocs.length > 1
        ? validAllocs.map((a) => a.poNumber).join(', ')
        : primaryBill?.poNumber || 'ADVANCE',
    allocations: validAllocs,
    isAdvance: validAllocs.length === 0 && advanceBdt > 0,
    paymentDate: params.paymentDate,
    paymentMethod: params.paymentMethod,
    bankAccount: supMaster
      ? `${supMaster.bankName} (${supMaster.bankAccount})`
      : `${state.settings.bankName} (${state.settings.bankAccountNo})`,
    currency: 'BDT',
    grossBillBdt: totalGrossBdt,
    withholdingBdt: totalWithheldBdt,
    netPayableBdt: totalNetPayableBdt,
    paidAmountBdt: totalPaidBdt,
    remainingAmountBdt: totalRemainingAfterBdt,
    transactionRef: params.transactionRef.trim(),
    status: 'Posted',
    approvedBy: actor.fullName,
    remarks:
      params.remarks.trim() ||
      (validAllocs.length === 0 ? 'Advance payment to supplier' : `Settlement against ${validAllocs.map((a) => a.billRefNo).join(', ')}`),
    createdBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  const nextPayments = [payment, ...state.supplierPayments];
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

  const nextBills = state.supplierBills.map((b) => {
    const allocatedHere = validAllocs.some((a) => a.billId === b.id);
    if (!allocatedHere) return b;
    const totalPaid = allocByBillId.get(b.id) || 0;
    const isPaid = totalPaid >= b.netPayableBdt - 0.5;
    return {
      ...b,
      amountPaidBdt: totalPaid,
      stage: isPaid ? ('Paid' as const) : ('Partially Paid' as const),
      paidDate: isPaid ? params.paymentDate : b.paidDate,
    };
  });

  return {
    ok: true,
    data: payment,
    nextState: {
      ...state,
      supplierPayments: nextPayments,
      supplierBills: nextBills,
      auditLogs: [
        makeAuditEntry(
          actor,
          'Supplier Payment',
          'POST_PAYMENT',
          payment.voucherNumber,
          `${payment.supplierName} · Paid ৳${totalPaidBdt.toLocaleString()} (${validAllocs.length} bill allocation(s))`
        ),
        ...(state.auditLogs || []),
      ].slice(0, 3000),
    },
  };
}

// ============================================================================
// MODULE G: CUSTOMER INVOICE & COLLECTION (AR)
// ============================================================================

export function createCustomerInvoiceFromPI(
  state: ErpDatabaseState,
  params: {
    piId: string;
    challanId?: string;
    invoiceDate: string;
    dueDate: string;
    vatTaxPct?: number;
    lineQtys: Record<string, number>;
    remarks?: string;
  },
  actor: ErpUser
): EngineResult<CustomerInvoice> {
  const pi = state.customerPIs.find((p) => p.id === params.piId);
  if (!pi) return { ok: false, error: 'Customer PI not found.' };
  if (!isCustomerPiApproved(pi)) {
    return { ok: false, error: `Cannot invoice PI ${pi.piNumber} in status "${pi.status}".` };
  }

  const previouslyInvoicedByLine = new Map<string, number>();
  for (const inv of state.customerInvoices || []) {
    if (inv.piId !== pi.id || inv.status === 'Cancelled') continue;
    for (const l of inv.lines) {
      previouslyInvoicedByLine.set(
        l.piLineId,
        (previouslyInvoicedByLine.get(l.piLineId) || 0) + l.qty
      );
    }
  }

  const invLines: CustomerInvoiceLine[] = [];
  for (const piLine of pi.lines) {
    const qty = params.lineQtys[piLine.id] || 0;
    if (qty <= 0) continue;
    const prev = previouslyInvoicedByLine.get(piLine.id) || 0;
    const remaining = Math.max(0, piLine.qty - prev);
    if (qty > remaining) {
      return {
        ok: false,
        error: `Over-invoicing blocked for ${piLine.productCode}: Invoice Qty ${qty} exceeds remaining un-invoiced PI balance (${remaining}).`,
      };
    }
    const disc = Math.max(0, Math.min(100, piLine.discountPct || 0));
    const effectiveUnit = piLine.unitPriceUsd * (1 - disc / 100);
    invLines.push({
      id: `cil-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      piLineId: piLine.id,
      productCode: piLine.productCode,
      productCodeErp: piLine.productCodeErp,
      description: piLine.description,
      qty,
      unitPriceUsd: effectiveUnit,
      lineTotalUsd: qty * effectiveUnit,
    });
  }

  if (invLines.length === 0) {
    return { ok: false, error: 'Enter Invoice Qty > 0 for at least one PI line.' };
  }

  const challan = params.challanId
    ? state.deliveryChallans.find((c) => c.id === params.challanId)
    : undefined;
  const subtotalUsd = invLines.reduce((s, l) => s + l.lineTotalUsd, 0);
  const vatTaxPct = Math.max(0, params.vatTaxPct ?? 0);
  const vatTaxUsd = subtotalUsd * (vatTaxPct / 100);
  const netReceivableUsd = subtotalUsd + vatTaxUsd;
  const convRate = state.settings.defaultUsdToBdtRate || 120;

  const invoice: CustomerInvoice = {
    id: `cinv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    invoiceNumber: getNextCustomerInvoiceNumber(
      state.customerInvoices || [],
      state.settings.documentNumbers.financialYear
    ),
    piId: pi.id,
    piNumber: pi.piNumber,
    challanId: challan?.id,
    challanNo: challan?.challanNo,
    customerName: pi.customerName,
    retailer: pi.retailer,
    invoiceDate: params.invoiceDate,
    dueDate: params.dueDate,
    currency: pi.currency || 'USD',
    conversionRate: convRate,
    subtotalUsd,
    vatTaxPct,
    vatTaxUsd,
    netReceivableUsd,
    netReceivableBdt: netReceivableUsd * convRate,
    collectedAmountUsd: 0,
    status: 'Issued',
    lines: invLines,
    remarks: params.remarks?.trim(),
    createdBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  return {
    ok: true,
    data: invoice,
    nextState: {
      ...state,
      customerInvoices: [invoice, ...(state.customerInvoices || [])],
      auditLogs: [
        makeAuditEntry(
          actor,
          'Commercial AR',
          'ISSUE_CUSTOMER_INVOICE',
          invoice.invoiceNumber,
          `${invoice.customerName} · ${invoice.piNumber} · $${invoice.netReceivableUsd.toFixed(2)}`
        ),
        ...(state.auditLogs || []),
      ].slice(0, 3000),
    },
  };
}

export function postCustomerReceipt(
  state: ErpDatabaseState,
  params: {
    customerName: string;
    receiptDate: string;
    paymentMethod: CustomerReceipt['paymentMethod'];
    bankReference: string;
    receivedAmountUsd: number;
    allocations: Array<{ invoiceId: string; amountUsd: number }>;
    remarks?: string;
  },
  actor: ErpUser
): EngineResult<CustomerReceipt> {
  if (!params.bankReference.trim()) {
    return { ok: false, error: 'Bank / LC Realization reference is required.' };
  }
  if (params.receivedAmountUsd <= 0) {
    return { ok: false, error: 'Received amount must be greater than zero.' };
  }

  const validAllocs: CustomerReceiptAllocation[] = [];
  let allocatedTotal = 0;

  for (const alloc of params.allocations) {
    if (alloc.amountUsd <= 0) continue;
    const inv = (state.customerInvoices || []).find((i) => i.id === alloc.invoiceId);
    if (!inv) return { ok: false, error: `Customer invoice ${alloc.invoiceId} not found.` };
    if (inv.status === 'Cancelled' || inv.status === 'Draft') {
      return { ok: false, error: `Invoice ${inv.invoiceNumber} is ${inv.status} and cannot receive collections.` };
    }
    const outstanding = Math.max(0, inv.netReceivableUsd - (inv.collectedAmountUsd || 0));
    if (alloc.amountUsd > outstanding + 0.01) {
      return {
        ok: false,
        error: `Allocated $${alloc.amountUsd.toFixed(2)} exceeds outstanding $${outstanding.toFixed(2)} for ${inv.invoiceNumber}.`,
      };
    }
    validAllocs.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      piNumber: inv.piNumber,
      allocatedAmountUsd: alloc.amountUsd,
    });
    allocatedTotal += alloc.amountUsd;
  }

  if (allocatedTotal > params.receivedAmountUsd + 0.01) {
    return {
      ok: false,
      error: `Total allocated ($${allocatedTotal.toFixed(2)}) cannot exceed received amount ($${params.receivedAmountUsd.toFixed(2)}).`,
    };
  }

  const unallocatedAmountUsd = Math.max(0, params.receivedAmountUsd - allocatedTotal);
  const convRate = state.settings.defaultUsdToBdtRate || 120;

  const receipt: CustomerReceipt = {
    id: `crec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    receiptNumber: getNextCustomerReceiptNumber(
      state.customerReceipts || [],
      state.settings.documentNumbers.financialYear
    ),
    customerName: params.customerName,
    receiptDate: params.receiptDate,
    paymentMethod: params.paymentMethod,
    bankReference: params.bankReference.trim(),
    currency: 'USD',
    conversionRate: convRate,
    receivedAmountUsd: params.receivedAmountUsd,
    allocatedAmountUsd: allocatedTotal,
    unallocatedAmountUsd,
    isAdvance: validAllocs.length === 0,
    allocations: validAllocs,
    status: 'Posted',
    remarks: params.remarks?.trim(),
    createdBy: actor.fullName,
    createdAt: new Date().toISOString(),
  };

  const nextReceipts = [receipt, ...(state.customerReceipts || [])];
  const collectedByInv = new Map<string, number>();
  for (const rec of nextReceipts) {
    if (rec.status !== 'Posted') continue;
    for (const a of rec.allocations || []) {
      collectedByInv.set(a.invoiceId, (collectedByInv.get(a.invoiceId) || 0) + a.allocatedAmountUsd);
    }
  }

  const nextInvoices = (state.customerInvoices || []).map((inv) => {
    const touched = validAllocs.some((a) => a.invoiceId === inv.id);
    if (!touched) return inv;
    const collected = collectedByInv.get(inv.id) || 0;
    const isPaid = collected >= inv.netReceivableUsd - 0.01;
    return {
      ...inv,
      collectedAmountUsd: collected,
      status: isPaid ? ('Paid' as const) : ('Partially Paid' as const),
    };
  });

  return {
    ok: true,
    data: receipt,
    nextState: {
      ...state,
      customerReceipts: nextReceipts,
      customerInvoices: nextInvoices,
      auditLogs: [
        makeAuditEntry(
          actor,
          'Commercial AR',
          'POST_CUSTOMER_RECEIPT',
          receipt.receiptNumber,
          `${receipt.customerName} · Collected $${receipt.receivedAmountUsd.toFixed(2)} (${validAllocs.length} invoice(s))`
        ),
        ...(state.auditLogs || []),
      ].slice(0, 3000),
    },
  };
}

// Re-export helpers cleanly
export { calculateBillPayable, getMissingComplianceDocs, getPreviouslyDeliveredForPILine };
export type { ErpRole, StockLedgerRow };
