import {
  ArtworkItem,
  BillCompliance,
  CurrencyCode,
  CustomerInvoice,
  CustomerMaster,
  CustomerPI,
  CustomerReceipt,
  DeliveryChallan,
  ErpApprovalRequest,
  ErpDatabaseState,
  ErpNotification,
  ErpRole,
  FoldType,
  GrnRecord,
  LabelType,
  PIStatus,
  PermissionAction,
  PoVdsTdsMode,
  PriceBookItem,
  PurchaseRequisition,
  RetailerMaster,
  StockLedgerRow,
  StockMovement,
  StockReservation,
  StockStatus,
  SupplierBill,
  SupplierMaster,
  SupplierPO,
  SupplierPayment,
  TaxInclusionMode,
} from '../types/erp';

const APPROVED_PI_STATUSES: ReadonlySet<PIStatus> = new Set([
  'Approved',
  'Sent to Customer',
  'Confirmed',
  'Open',
  'In Production',
  'Partial Delivered',
  'Completed',
]);

/**
 * Returns true only after a Customer PI is approved/active.
 * Draft, Submitted, Under Approval, Rejected, Cancelled, and On Hold PIs must not hit downstream views or KPIs.
 */
export function isCustomerPiApproved(
  pi?: Pick<CustomerPI, 'status'> | null
): boolean {
  if (!pi) return false;
  return APPROVED_PI_STATUSES.has(pi.status);
}

export function buildArtworkFormulas(params: {
  productCode: string;
  color: string;
  sizeMark: string;
  barcodeNo: string;
  width: number;
  length: number;
  labelType: LabelType;
  foldType: FoldType;
}): { productCodeErp: string; technicalDescription: string } {
  const pc = (params.productCode || 'CODE').trim();
  const col = (params.color || 'CLR').trim();
  const sz = (params.sizeMark || 'SZ').trim();
  const bc = (params.barcodeNo || 'NO-BC').trim();
  const w = Number.isFinite(params.width) ? params.width : 0;
  const l = Number.isFinite(params.length) ? params.length : 0;

  const fold = (params.foldType || '').trim();
  const foldSuffix = fold && fold.toLowerCase() !== 'unfold' ? `_${fold}` : '';

  const productCodeErp = `${pc}_${col}_${sz}_${bc}`;
  const technicalDescription = `${productCodeErp}_W:${w}MM*L:${l}MM_${params.labelType}${foldSuffix}`;
  return { productCodeErp, technicalDescription };
}

export function resolveProductSizeLabel(
  artwork: Pick<ArtworkItem, 'productCode' | 'retailer' | 'width' | 'length' | 'unit' | 'sizeMark' | 'customSpecs'>,
  priceBook: PriceBookItem[],
  retailerOverride?: string
): string {
  const pcUpper = (artwork.productCode || '').trim().toUpperCase();
  const retUpper = (retailerOverride || artwork.retailer || '').trim().toUpperCase();
  const pbMatch =
    priceBook.find(
      (p) =>
        p.productCode.trim().toUpperCase() === pcUpper &&
        (!retUpper || p.retailer.trim().toUpperCase() === retUpper)
    ) || priceBook.find((p) => p.productCode.trim().toUpperCase() === pcUpper);

  const w = Number(pbMatch?.width || artwork.width || 0);
  const l = Number(pbMatch?.length || artwork.length || 0);
  const h = Number(pbMatch?.height || artwork.customSpecs?.height || 0);
  const dims = [w, l, h].filter((n) => Number.isFinite(n) && n > 0);
  const uom = (pbMatch?.uom || artwork.unit || 'MM').trim().toUpperCase();

  if (dims.length > 0) {
    return `${dims.join(' × ')}${uom ? ` ${uom}` : ''}`;
  }
  const sm = (artwork.sizeMark || '').trim();
  if (sm && sm.toUpperCase() !== 'STD') return sm;
  return '—';
}

export interface TaxCalculationResult {
  grossPriceBdt: number;
  baseValueBdt: number;
  vatAmountBdt: number;
  tdsAmountBdt: number;
  actualVdsBdt: number;
  netBuyingPriceBdt: number;
  netPoUnitPriceUsd: number;
}

export function calculateSupplierPriceTax(params: {
  buyingPriceInVatTds: number;
  inputCurrency: CurrencyCode;
  conversionRate: number;
  vatRatePct: number;
  tdsRatePct?: number;
  vdsRatePct?: number;
  taxMode?: 'Inclusive' | 'Exclusive';
}): TaxCalculationResult {
  const rate = params.conversionRate > 0 ? params.conversionRate : 120;
  const vatRate = params.vatRatePct >= 0 ? params.vatRatePct : 15;
  const tdsRate = params.tdsRatePct !== undefined && params.tdsRatePct >= 0 ? params.tdsRatePct : 5;
  const vdsRate = params.vdsRatePct !== undefined && params.vdsRatePct >= 0 ? params.vdsRatePct : 10;
  const mode = params.taxMode || 'Inclusive';
  const raw = params.buyingPriceInVatTds > 0 ? params.buyingPriceInVatTds : 0;

  const enteredBdt = params.inputCurrency === 'USD' ? raw * rate : raw;

  let baseValueBdt = 0;
  let grossPriceBdt = 0;
  if (mode === 'Exclusive') {
    baseValueBdt = enteredBdt;
    grossPriceBdt = enteredBdt * (1 + vatRate / 100);
  } else {
    grossPriceBdt = enteredBdt;
    baseValueBdt = (grossPriceBdt / (100 + vatRate)) * 100;
  }

  const vatAmountBdt = baseValueBdt * (vatRate / 100);
  const tdsAmountBdt = baseValueBdt * (tdsRate / 100);
  const actualVdsBdt = baseValueBdt * (vdsRate / 100);
  const netBuyingPriceBdt = Math.max(0, grossPriceBdt - vatAmountBdt - tdsAmountBdt);
  const netPoUnitPriceUsd = rate > 0 ? netBuyingPriceBdt / rate : 0;

  return {
    grossPriceBdt,
    baseValueBdt,
    vatAmountBdt,
    tdsAmountBdt,
    actualVdsBdt,
    netBuyingPriceBdt,
    netPoUnitPriceUsd,
  };
}

export function resolveSupplierDefaultTaxModes(
  supplier?: Pick<SupplierMaster, 'defaultVdsMode' | 'defaultTdsMode'> | null
): { vdsMode: TaxInclusionMode; tdsMode: TaxInclusionMode } {
  return {
    vdsMode: supplier?.defaultVdsMode === 'including' ? 'including' : 'excluding',
    tdsMode: supplier?.defaultTdsMode === 'including' ? 'including' : 'excluding',
  };
}

export function resolvePoTaxModes(
  po?: Pick<SupplierPO, 'vdsMode' | 'tdsMode' | 'vdsTdsMode'> | null
): { vdsMode: TaxInclusionMode; tdsMode: TaxInclusionMode } {
  const legacyFallback: TaxInclusionMode =
    po?.vdsTdsMode === 'including' ? 'including' : 'excluding';
  const vdsMode: TaxInclusionMode =
    po?.vdsMode === 'including' || po?.vdsMode === 'excluding'
      ? po.vdsMode
      : legacyFallback;
  const tdsMode: TaxInclusionMode =
    po?.tdsMode === 'including' || po?.tdsMode === 'excluding'
      ? po.tdsMode
      : legacyFallback;
  return { vdsMode, tdsMode };
}

export function deriveLegacyVdsTdsMode(
  vdsMode: TaxInclusionMode,
  tdsMode: TaxInclusionMode
): PoVdsTdsMode {
  if (vdsMode === 'including' && tdsMode === 'including') return 'including';
  if (vdsMode === 'excluding' && tdsMode === 'excluding') return 'excluding';
  return 'mixed';
}

export function formatPoTaxSummary(
  vdsMode: TaxInclusionMode,
  tdsMode: TaxInclusionMode
): string {
  if (vdsMode === 'excluding' && tdsMode === 'excluding') return 'Excluding VDS & TDS';
  if (vdsMode === 'including' && tdsMode === 'including') return 'Including VDS & TDS';
  return `VDS ${vdsMode === 'including' ? 'Incl' : 'Excl'} · TDS ${
    tdsMode === 'including' ? 'Incl' : 'Excl'
  }`;
}

export function formatPoTerm7Sentence(
  vdsMode: TaxInclusionMode,
  tdsMode: TaxInclusionMode
): string {
  if (vdsMode === 'excluding' && tdsMode === 'excluding') {
    return '7. The price mentioned in this Purchase Order is excluding VDS & TDS.';
  }
  if (vdsMode === 'including' && tdsMode === 'including') {
    return '7. The price mentioned in this Purchase Order is including VDS & TDS.';
  }
  if (vdsMode === 'excluding' && tdsMode === 'including') {
    return '7. The price mentioned in this Purchase Order is excluding VDS and including TDS.';
  }
  return '7. The price mentioned in this Purchase Order is including VDS and excluding TDS.';
}

export function calculateBillPayable(params: {
  billedAmountUsd: number;
  financeUsdToBdtRate: number;
  vdsPct?: number;
  tdsPct?: number;
  applyVds?: boolean;
  applyTds?: boolean;
}): {
  grossBdt: number;
  vdsBdt: number;
  tdsBdt: number;
  netPayableBdt: number;
} {
  const vdsRate = (params.vdsPct ?? 10) / 100;
  const tdsRate = (params.tdsPct ?? 5) / 100;
  const applyVds = params.applyVds !== false;
  const applyTds = params.applyTds !== false;
  const grossBdt = Math.max(0, params.billedAmountUsd) * Math.max(0, params.financeUsdToBdtRate);
  const vdsBdt = applyVds ? grossBdt * vdsRate : 0;
  const tdsBdt = applyTds ? grossBdt * tdsRate : 0;
  const netPayableBdt = Math.max(0, grossBdt - vdsBdt - tdsBdt);
  return { grossBdt, vdsBdt, tdsBdt, netPayableBdt };
}

export function getMissingComplianceDocs(compliance: BillCompliance): string[] {
  const missing: string[] = [];
  if (!compliance.signedDhamraiChallan) missing.push('Signed Dhamrai Store Delivery Challan');
  if (!compliance.mushak63Submitted) missing.push('Mushak 6.3 (BIN 004781902-0406)');
  if (!compliance.tinVerified) missing.push('TIN (565566959909) Verified on Bill');
  if (!compliance.replacementSlaCleared) missing.push('3-Day Replacement SLA Cleared');
  return missing;
}

export function computeAgingDays(fromDateIso: string, referenceDateIso = '2026-11-14'): number {
  if (!fromDateIso) return 0;
  const start = new Date(fromDateIso + 'T00:00:00');
  const end = new Date(referenceDateIso + 'T00:00:00');
  const diffMs = end.getTime() - start.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getAgingBucket(days: number): '0-3 Days' | '4-7 Days' | '8-15 Days' | '16-30 Days' | 'Above 30 Days' {
  if (days <= 3) return '0-3 Days';
  if (days <= 7) return '4-7 Days';
  if (days <= 15) return '8-15 Days';
  if (days <= 30) return '16-30 Days';
  return 'Above 30 Days';
}

export function numberToEnglishWords(num: number): string {
  if (num === 0) return 'US Dollars Zero Only';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const scales = ['', 'Thousand', 'Million', 'Billion'];

  function convertChunk(n: number): string {
    let str = '';
    if (n >= 100) {
      str += ones[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)] + (n % 10 > 0 ? ' ' + ones[n % 10] : '');
    } else if (n > 0) {
      str += ones[n];
    }
    return str.trim();
  }

  let whole = Math.floor(Math.abs(num));
  const cents = Math.round((Math.abs(num) - whole) * 100);

  if (whole === 0 && cents === 0) return 'US Dollars Zero Only';

  let words = '';
  let scaleIndex = 0;
  while (whole > 0) {
    const chunk = whole % 1000;
    if (chunk > 0) {
      const chunkWords = convertChunk(chunk);
      words = chunkWords + (scales[scaleIndex] ? ' ' + scales[scaleIndex] : '') + (words ? ' ' + words : '');
    }
    whole = Math.floor(whole / 1000);
    scaleIndex++;
  }

  const dollarPart = words ? `US Dollars ${words}` : 'US Dollars Zero';
  const centPart = cents > 0 ? ` and Cents ${convertChunk(cents)}` : '';
  return `${dollarPart}${centPart} Only`;
}

export function getNextPINumber(pis: CustomerPI[], prefix = 'MTLA', year = '2026'): string {
  let maxSeq = 230;
  for (const pi of pis) {
    const match = pi.piNumber.match(/\/(\d+)\//i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}/${String(maxSeq + 1).padStart(4, '0')}/${year}`;
}

export function getNextPONumber(pos: SupplierPO[], year = '2026'): string {
  let maxPrefix = 42;
  let maxSeq = 27;
  for (const po of pos) {
    const match = po.poNumber.match(/PO\/(\d+)\/MTLA\/(\d+)\//i);
    if (match) {
      const p = parseInt(match[1], 10);
      const s = parseInt(match[2], 10);
      if (p > maxPrefix) maxPrefix = p;
      if (s > maxSeq) maxSeq = s;
    }
  }
  return `PO/${maxPrefix + 1}/MTLA/${String(maxSeq + 1).padStart(4, '0')}/${year}`;
}

export function getNextPRNumber(prs: PurchaseRequisition[], year = '2026'): string {
  let maxSeq = 100;
  for (const pr of prs) {
    const match = pr.prNumber.match(/PR\/\d+\/(\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `PR/${year}/${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextChallanNumber(challans: DeliveryChallan[], prefix = 'CH-'): string {
  let maxSeq = 305;
  for (const ch of challans) {
    const match = ch.challanNo.match(/(\d+)/);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextGrnNumber(grns: GrnRecord[], year = '2026'): string {
  let maxSeq = 100;
  for (const g of grns) {
    const match = g.grnNumber.match(/GRN[-/]\d+[-/](\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `GRN/${year}/${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextPaymentVoucherNumber(payments: SupplierPayment[], year = '2026'): string {
  let maxSeq = 100;
  for (const p of payments) {
    const match = p.voucherNumber.match(/PV\/\d+\/(\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `PV/${year}/${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextCustomerCode(customers: CustomerMaster[]): string {
  let maxSeq = 100;
  for (const c of customers) {
    const match = c.customerCode?.match(/CUS-(\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `CUS-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextSupplierCode(suppliers: SupplierMaster[]): string {
  let maxSeq = 100;
  for (const s of suppliers) {
    const match = s.supplierCode?.match(/SUP-(\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `SUP-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextRetailerCode(retailers: RetailerMaster[]): string {
  let maxSeq = 0;
  for (const r of retailers) {
    const match = /^RET-(\d+)$/i.exec(r.retailerCode?.trim() || '');
    if (match) {
      const seq = parseInt(match[1], 10);
      if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `RET-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function getNextCustomerInvoiceNumber(
  invoices: CustomerInvoice[],
  year = '2026'
): string {
  let maxSeq = 100;
  for (const inv of invoices) {
    const match = inv.invoiceNumber?.match(/INV\/\d+\/(\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `INV/${year}/${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getNextCustomerReceiptNumber(
  receipts: CustomerReceipt[],
  year = '2026'
): string {
  let maxSeq = 100;
  for (const rec of receipts) {
    const match = rec.receiptNumber?.match(/REC\/\d+\/(\d+)/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return `REC/${year}/${String(maxSeq + 1).padStart(4, '0')}`;
}

export function isProductActiveForPI(art: ArtworkItem): boolean {
  if (art.productStatus) {
    return art.productStatus === 'Active';
  }
  return art.workflowStatus === 'Approved';
}

export interface CustomerReceivableSummary {
  customerName: string;
  totalInvoicedUsd: number;
  totalCollectedUsd: number;
  outstandingUsd: number;
  overdueUsd: number;
  unallocatedCreditUsd: number;
}

export function computeCustomerReceivablesSummary(
  invoices: CustomerInvoice[],
  receipts: CustomerReceipt[],
  todayIso = '2026-11-14'
): CustomerReceivableSummary[] {
  const map = new Map<string, CustomerReceivableSummary>();
  const ensure = (customerName: string) => {
    let row = map.get(customerName);
    if (!row) {
      row = {
        customerName,
        totalInvoicedUsd: 0,
        totalCollectedUsd: 0,
        outstandingUsd: 0,
        overdueUsd: 0,
        unallocatedCreditUsd: 0,
      };
      map.set(customerName, row);
    }
    return row;
  };

  for (const inv of invoices) {
    if (inv.status === 'Cancelled' || inv.status === 'Draft') continue;
    const row = ensure(inv.customerName);
    const out = Math.max(0, inv.netReceivableUsd - (inv.collectedAmountUsd || 0));
    row.totalInvoicedUsd += inv.netReceivableUsd;
    row.totalCollectedUsd += inv.collectedAmountUsd || 0;
    row.outstandingUsd += out;
    if (out > 0.01 && inv.dueDate && inv.dueDate < todayIso) {
      row.overdueUsd += out;
    }
  }

  for (const rec of receipts) {
    if (rec.status !== 'Posted') continue;
    const row = ensure(rec.customerName);
    row.unallocatedCreditUsd += rec.unallocatedAmountUsd || 0;
  }

  return Array.from(map.values()).sort((a, b) => b.outstandingUsd - a.outstandingUsd);
}

export function buildStockLedger(params: {
  customerPIs: CustomerPI[];
  supplierPOs: SupplierPO[];
  grnStock: GrnRecord[];
  deliveryChallans: DeliveryChallan[];
  stockMovements?: StockMovement[];
  stockReservations?: StockReservation[];
  usdToBdtRate: number;
}): StockLedgerRow[] {
  const {
    customerPIs,
    supplierPOs,
    grnStock,
    deliveryChallans,
    stockMovements = [],
    stockReservations = [],
    usdToBdtRate,
  } = params;

  const deliveredByPiAndSku = new Map<string, number>();
  for (const ch of deliveryChallans) {
    for (const line of ch.lines) {
      const key = `${ch.piNumber}__${line.productCodeErp || line.productCode}`;
      const netDispatch = Math.max(0, line.dispatchQty - (line.returnedQty || 0));
      deliveredByPiAndSku.set(key, (deliveredByPiAndSku.get(key) || 0) + netDispatch);
    }
  }

  const grnByPoLine = new Map<
    string,
    { received: number; rejected: number; accepted: number; lastReceiveDate: string; lastChallanNo: string }
  >();
  for (const grn of grnStock) {
    if (grn.verificationStatus === 'Pending Verification' || grn.verificationStatus === 'Rejected') {
      continue;
    }
    for (const line of grn.lines) {
      const key = `${grn.poId}__${line.poLineId}`;
      const prev = grnByPoLine.get(key) || {
        received: 0,
        rejected: 0,
        accepted: 0,
        lastReceiveDate: '',
        lastChallanNo: '',
      };
      const isNewerDate = Boolean(grn.receiveDate && (!prev.lastReceiveDate || grn.receiveDate >= prev.lastReceiveDate));
      grnByPoLine.set(key, {
        received: prev.received + line.receivedQty,
        rejected: prev.rejected + line.rejectedQty + (line.damageQty || 0),
        accepted: prev.accepted + line.acceptedQty,
        lastReceiveDate: isNewerDate ? grn.receiveDate : prev.lastReceiveDate,
        lastChallanNo: isNewerDate ? grn.supplierChallanNo : prev.lastChallanNo,
      });
    }
  }

  const adjustmentByPiSku = new Map<string, number>();
  for (const mv of stockMovements) {
    if (
      mv.transactionType === 'Stock Adjustment (+)' ||
      mv.transactionType === 'Stock Adjustment (-)' ||
      mv.transactionType === 'Delivery Return'
    ) {
      const key = `${mv.piNumber}__${mv.productCodeErp || mv.productCode}`;
      adjustmentByPiSku.set(key, (adjustmentByPiSku.get(key) || 0) + mv.inQty - mv.outQty);
    }
  }

  const reservedByPiSku = new Map<string, number>();
  for (const res of stockReservations) {
    if (res.status === 'Active') {
      const key = `${res.piNumber}__${res.productCodeErp}`;
      reservedByPiSku.set(key, (reservedByPiSku.get(key) || 0) + res.reservedQty);
    }
  }

  const unapprovedPiNumbers = new Set<string>();
  const piLinePriceMap = new Map<string, number>();
  for (const pi of customerPIs) {
    if (!isCustomerPiApproved(pi)) {
      unapprovedPiNumbers.add(pi.piNumber);
      continue;
    }
    for (const line of pi.lines) {
      piLinePriceMap.set(`${pi.piNumber}__${line.productCodeErp || line.productCode}`, line.unitPriceUsd);
    }
  }

  const rows: StockLedgerRow[] = [];

  for (const po of supplierPOs) {
    if (po.piNumber && unapprovedPiNumbers.has(po.piNumber)) {
      continue;
    }
    for (const line of po.lines) {
      const skuKey = line.productCodeErp || line.productCode;
      const grnStats = grnByPoLine.get(`${po.id}__${line.id}`) || {
        received: 0,
        rejected: 0,
        accepted: 0,
        lastReceiveDate: '',
        lastChallanNo: '',
      };
      const piSkuKey = `${po.piNumber}__${skuKey}`;
      const deliveredQty = deliveredByPiAndSku.get(piSkuKey) || 0;
      const adjQty = adjustmentByPiSku.get(piSkuKey) || 0;
      const reservedQty = reservedByPiSku.get(piSkuKey) || 0;

      const currentStockQty = Math.max(0, grnStats.accepted + adjQty - deliveredQty);
      const availableUnreservedQty = Math.max(0, currentStockQty - reservedQty);
      const pendingBalanceQty = Math.max(0, line.orderQty - deliveredQty);

      let status: StockStatus = 'Out of Stock';
      if (pendingBalanceQty === 0 && deliveredQty > 0) {
        status = 'Delivered';
      } else if (currentStockQty >= pendingBalanceQty && pendingBalanceQty > 0) {
        status = 'Full Stock';
      } else if (currentStockQty > 0 && currentStockQty < pendingBalanceQty * 0.25) {
        status = 'Low Stock';
      } else if (currentStockQty > 0) {
        status = 'Partial Stock';
      } else {
        status = 'Low Stock';
      }

      const refUnitPrice = line.unitPriceUsd || piLinePriceMap.get(piSkuKey) || 0;
      const stockValueUsd = currentStockQty * refUnitPrice;
      const stockValueBdt = stockValueUsd * usdToBdtRate;

      rows.push({
        key: `${po.id}__${line.id}`,
        productCode: line.productCode,
        productCodeErp: line.productCodeErp,
        description: line.description,
        color: line.color,
        sizeMark: line.sizeMark,
        retailer: po.retailer,
        supplierName: po.supplierName,
        piNumber: po.piNumber,
        poNumber: po.poNumber,
        orderQty: line.orderQty,
        receivedQty: grnStats.received,
        rejectedQty: grnStats.rejected,
        acceptedQty: grnStats.accepted,
        reservedQty,
        deliveredQty,
        currentStockQty,
        availableUnreservedQty,
        pendingBalanceQty,
        unitPriceUsd: refUnitPrice,
        stockValueUsd,
        stockValueBdt,
        lastReceiveDate: grnStats.lastReceiveDate,
        lastChallanNo: grnStats.lastChallanNo,
        status,
      });
    }
  }

  return rows;
}

export function getAvailableStockForPILine(
  stockLedger: StockLedgerRow[],
  piNumber: string,
  productCodeErp: string
): number {
  return stockLedger
    .filter((r) => r.piNumber === piNumber && (r.productCodeErp === productCodeErp || r.productCode === productCodeErp))
    .reduce((sum, r) => sum + r.currentStockQty, 0);
}

export function getPreviouslyDeliveredForPILine(
  deliveryChallans: DeliveryChallan[],
  piNumber: string,
  piLineId: string,
  productCodeErp: string
): number {
  let total = 0;
  for (const ch of deliveryChallans) {
    if (ch.piNumber !== piNumber) continue;
    for (const l of ch.lines) {
      if (l.piLineId === piLineId || l.productCodeErp === productCodeErp) {
        total += Math.max(0, l.dispatchQty - (l.returnedQty || 0));
      }
    }
  }
  return total;
}

export function buildErpNotifications(
  state: ErpDatabaseState,
  stockLedger: StockLedgerRow[],
  todayIso = '2026-11-14',
  approvalRequests: ErpApprovalRequest[] = [],
  isSuperAdmin = false
): ErpNotification[] {
  const alerts: ErpNotification[] = [];

  // 0. Super Admin Approvals (Pending queue + recent Approved/Rejected decisions for requesters)
  const pendingReqs = approvalRequests.filter((r) => r.status === 'Pending');
  for (const req of pendingReqs) {
    alerts.push({
      id: `al-req-pend-${req.id}`,
      category: 'Procurement',
      severity: 'warning',
      title: `Approval Needed: ${req.title}`,
      description: `Requested by ${req.requestedBy}: ${req.reason}`,
      targetModule: isSuperAdmin ? 'super-admin' : req.targetModule,
      refNo: req.poNumber || req.documentRef,
    });
  }
  const decidedReqs = approvalRequests
    .filter((r) => r.status === 'Approved' || r.status === 'Rejected')
    .slice(0, 8);
  for (const req of decidedReqs) {
    alerts.push({
      id: `al-req-dec-${req.id}`,
      category: 'Procurement',
      severity: req.status === 'Rejected' ? 'critical' : 'info',
      title: `Super Admin ${req.status}: ${req.title}`,
      description: `${req.decisionRemarks || req.summary} (Requested by ${req.requestedBy})`,
      targetModule: req.targetModule,
      refNo: req.poNumber || req.documentRef,
    });
  }

  // 1. Finance: Missing Mushak / Incomplete Docs / Aging
  for (const b of state.supplierBills) {
    const missing = getMissingComplianceDocs(b.compliance);
    if (missing.length > 0 && b.stage !== 'Paid') {
      alerts.push({
        id: `al-bill-${b.id}`,
        category: 'Finance',
        severity: 'critical',
        title: `AP Docs Incomplete: ${b.poNumber}`,
        description: `${b.supplierName} missing ${missing.length} doc(s): ${missing.join(', ')}`,
        targetModule: 'supplier-bills',
        refNo: b.billRefNo,
      });
    }
  }

  // 2. Procurement: POs overdue or pending GRN
  for (const po of state.supplierPOs) {
    if (po.status !== 'GRN Completed' && po.status !== 'Closed' && po.status !== 'Cancelled') {
      if (po.expectedDeliveryDate < todayIso) {
        alerts.push({
          id: `al-po-late-${po.id}`,
          category: 'Procurement',
          severity: 'critical',
          title: `Supplier Delivery Overdue: ${po.poNumber}`,
          description: `${po.supplierName} due ${formatDate(po.expectedDeliveryDate)} (${po.status})`,
          targetModule: 'supplier-po',
          refNo: po.poNumber,
        });
      } else if (po.status === 'Open') {
        alerts.push({
          id: `al-po-open-${po.id}`,
          category: 'Procurement',
          severity: 'warning',
          title: `Open PO Awaiting GRN: ${po.poNumber}`,
          description: `${po.supplierName} · ${formatNumber(po.totalQty)} Pcs due ${formatDate(po.expectedDeliveryDate)}`,
          targetModule: 'grn-stock',
          refNo: po.poNumber,
        });
      }
    }
  }

  // 3. Store: Pending QC or Rejected goods replacement SLA
  for (const qi of state.qualityInspections || []) {
    if (qi.result === 'Pending Inspection') {
      alerts.push({
        id: `al-qc-${qi.id}`,
        category: 'Store',
        severity: 'warning',
        title: `GRN Pending Inspection: ${qi.grnNumber}`,
        description: `${qi.productCode} (${formatNumber(qi.receivedQty)} Pcs)`,
        targetModule: 'grn-stock',
        refNo: qi.grnNumber,
      });
    } else if (qi.replacementRequired && qi.rejectedQty > 0) {
      alerts.push({
        id: `al-rej-${qi.id}`,
        category: 'Store',
        severity: 'warning',
        title: `3-Day Replacement SLA Pending: ${qi.poNumber}`,
        description: `${formatNumber(qi.rejectedQty)} Pcs rejected (${qi.rejectionReason})`,
        targetModule: 'grn-stock',
        refNo: qi.claimReference || qi.grnNumber,
      });
    }
  }

  // 4. Delivery: Stock available ready for dispatch (approved PIs only)
  for (const row of stockLedger) {
    const linkedPi = state.customerPIs.find((p) => p.piNumber === row.piNumber);
    if (linkedPi && !isCustomerPiApproved(linkedPi)) continue;
    if (row.currentStockQty > 0 && row.pendingBalanceQty > 0) {
      alerts.push({
        id: `al-del-${row.key}`,
        category: 'Delivery',
        severity: 'info',
        title: `Ready for Dispatch: ${row.piNumber}`,
        description: `${formatNumber(row.currentStockQty)} Pcs of ${row.productCode} in Dhamrai Store`,
        targetModule: 'delivery-challan',
        refNo: row.piNumber,
      });
    }
  }

  // 5. Pending PI approvals
  for (const pi of state.customerPIs) {
    if (pi.status === 'Submitted' || pi.status === 'Under Approval') {
      alerts.push({
        id: `al-pi-app-${pi.id}`,
        category: 'Procurement',
        severity: 'warning',
        title: `PI Approval Pending: ${pi.piNumber}`,
        description: `${pi.customerName} (${pi.retailer}) · ${formatCurrencyUsd(pi.grandTotalAmountUsd)}`,
        targetModule: 'customer-pi',
        refNo: pi.piNumber,
      });
    }
  }

  // 6. Customer Invoices (AR) Overdue
  for (const inv of state.customerInvoices || []) {
    if (inv.status === 'Cancelled' || inv.status === 'Draft' || inv.status === 'Paid') continue;
    const balance = Math.max(0, inv.netReceivableUsd - (inv.collectedAmountUsd || 0));
    if (balance > 0.01 && inv.dueDate && inv.dueDate < todayIso) {
      alerts.push({
        id: `al-ar-due-${inv.id}`,
        category: 'Finance',
        severity: 'critical',
        title: `Customer Invoice Overdue: ${inv.invoiceNumber}`,
        description: `${inv.customerName} owes ${formatCurrencyUsd(balance)} (Due ${formatDate(inv.dueDate)})`,
        targetModule: 'customer-invoices',
        refNo: inv.invoiceNumber,
      });
    }
  }

  return alerts;
}

const ROLE_PERMISSIONS: Record<ErpRole, PermissionAction[]> = {
  'Super Admin': ['View', 'Create', 'Edit', 'Delete Draft', 'Submit', 'Approve', 'Reject', 'Post', 'Cancel', 'Export', 'Print', 'Manage Settings'],
  'ERP Administrator': ['View', 'Create', 'Edit', 'Delete Draft', 'Submit', 'Approve', 'Reject', 'Post', 'Cancel', 'Export', 'Print', 'Manage Settings'],
  Management: ['View', 'Approve', 'Reject', 'Export', 'Print'],
  'Product Development': ['View', 'Create', 'Edit', 'Delete Draft', 'Submit', 'Approve', 'Reject', 'Export', 'Print'],
  'Sales Executive': ['View', 'Create', 'Edit', 'Delete Draft', 'Submit', 'Export', 'Print'],
  'TS Executive': ['View', 'Create', 'Edit', 'Submit', 'Export', 'Print'],
  'Commercial Executive': ['View', 'Create', 'Edit', 'Submit', 'Approve', 'Export', 'Print'],
  'Procurement Officer': ['View', 'Create', 'Edit', 'Delete Draft', 'Submit', 'Export', 'Print'],
  'Procurement Manager': ['View', 'Create', 'Edit', 'Submit', 'Approve', 'Reject', 'Cancel', 'Export', 'Print'],
  'Store Officer': ['View', 'Create', 'Edit', 'Post', 'Export', 'Print'],
  'Store Manager': ['View', 'Create', 'Edit', 'Approve', 'Post', 'Export', 'Print'],
  'Quality Inspector': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Export'],
  'Logistics Officer': ['View', 'Create', 'Edit', 'Post', 'Export', 'Print'],
  'Accounts Executive': ['View', 'Create', 'Edit', 'Submit', 'Export', 'Print'],
  'Finance Manager': ['View', 'Create', 'Edit', 'Approve', 'Reject', 'Post', 'Cancel', 'Export', 'Print'],
  'Dispatch Officer': ['View', 'Create', 'Edit', 'Post', 'Export', 'Print'],
  'Security Officer': ['View', 'Post', 'Print'],
  'Read-Only Auditor': ['View', 'Export', 'Print'],
};

export function hasRolePermission(role: ErpRole, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export function canChangePiSupplier(role: ErpRole): boolean {
  return (
    role === 'Super Admin' ||
    role === 'ERP Administrator' ||
    role === 'Product Development' ||
    role === 'Management' ||
    role === 'Commercial Executive' ||
    role === 'Procurement Manager'
  );
}

export function getRolePermissionsList(role: ErpRole): PermissionAction[] {
  return ROLE_PERMISSIONS[role] || ['View'];
}

export function formatCurrencyUsd(val: number | undefined | null, decimals = 2): string {
  const safeVal = Number.isFinite(Number(val)) ? Number(val) : 0;
  return `$${safeVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatCurrencyBdt(val: number | undefined | null, decimals = 2): string {
  const safeVal = Number.isFinite(Number(val)) ? Number(val) : 0;
  return `৳${safeVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatNumber(val: number | undefined | null): string {
  const safeVal = Number.isFinite(Number(val)) ? Number(val) : 0;
  return safeVal.toLocaleString('en-US');
}

export function formatDate(value?: string | Date | null, fallback = '—'): string {
  if (value === null || value === undefined) return fallback;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    const dd = String(value.getDate()).padStart(2, '0');
    const mm = String(value.getMonth() + 1).padStart(2, '0');
    const yyyy = value.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  const raw = String(value).trim();
  if (!raw || raw === '—' || raw === '-') return fallback;

  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }

  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }

  return raw;
}

export function formatDateTime(value?: string | Date | null, fallback = '—'): string {
  if (value === null || value === undefined) return fallback;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    const datePart = formatDate(value, fallback);
    const hh = String(value.getHours()).padStart(2, '0');
    const mi = String(value.getMinutes()).padStart(2, '0');
    return `${datePart} ${hh}:${mi}`;
  }
  const raw = String(value).trim();
  if (!raw || raw === '—' || raw === '-') return fallback;

  const isoDateTime = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s](\d{1,2}):(\d{2})/);
  if (isoDateTime) {
    const [, y, m, d, hh, mi] = isoDateTime;
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y} ${hh.padStart(2, '0')}:${mi}`;
  }

  return formatDate(raw, fallback);
}

export function findArtworkDefaults(
  artworks: ArtworkItem[],
  artworkId: string
): ArtworkItem | undefined {
  return artworks.find((a) => a.id === artworkId);
}
