import { AuditLogEntry, ErpApprovalRequest, PriceBookItem, SupplierPO } from '../types/erp';
import { formatDate, formatDateTime, formatNumber } from './calculations';

export type PriceBookAuditEventType =
  | 'CREATED'
  | 'UPDATED'
  | 'PRICE_CHANGE_REQUESTED'
  | 'PRICE_CHANGE_APPROVED'
  | 'PRICE_CHANGE_REJECTED'
  | 'DELETED';

export interface PriceBookChangeDiffItem {
  section: 'Pricing & Tax' | 'Supplier & Contact' | 'Product & Specs' | 'Validity & Status';
  field: string;
  oldValue: string;
  newValue: string;
  isPriceSensitive?: boolean;
}

export interface PriceBookChangeDiffResult {
  hasChanges: boolean;
  hasPriceChanges: boolean;
  changes: PriceBookChangeDiffItem[];
  priceChanges: PriceBookChangeDiffItem[];
  compactSummary: string;
  fullDetails: string;
}

export interface PriceBookMetaPayload {
  pbId: string;
  supplierName: string;
  productCode: string;
  retailer: string;
  eventType: PriceBookAuditEventType;
  reason?: string;
  remarks?: string;
  changes?: PriceBookChangeDiffItem[];
  proposedItem?: PriceBookItem;
  approvedFromRequestId?: string;
  existingPoCount?: number;
  targetPoNumber?: string;
}

export interface PendingPriceChangeProposal {
  requestLogId: string;
  pbId: string;
  requestedBy: string;
  requestedByRole: string;
  requestedAt: string;
  reason: string;
  proposedItem: PriceBookItem;
  changes: PriceBookChangeDiffItem[];
  priceChanges: PriceBookChangeDiffItem[];
  targetPoNumber?: string;
}

export interface PriceBookHistoryTimelineItem {
  id: string;
  timestamp: string;
  userName: string;
  userRole: string;
  eventType: PriceBookAuditEventType;
  actionLabel: string;
  summary: string;
  reasonOrRemarks?: string;
  changes: PriceBookChangeDiffItem[];
  existingPoCount?: number;
  targetPoNumber?: string;
}

export interface LinkedPoIsolationSummary {
  totalLinkedPOs: number;
  completedOrReceivedPOs: number;
  openIssuedPOs: number;
  poNumbers: string[];
}

const PB_META_START = '[PB_META_JSON]';
const PB_META_END = '[/PB_META_JSON]';

const normStr = (v?: string | null): string => (v || '').trim();
const normUpper = (v?: string | null): string => (v || '').trim().toUpperCase();
const numEq = (a?: number | null, b?: number | null, eps = 0.000001): boolean => {
  const na = typeof a === 'number' && Number.isFinite(a) ? a : 0;
  const nb = typeof b === 'number' && Number.isFinite(b) ? b : 0;
  return Math.abs(na - nb) <= eps;
};

const fmtNum = (v?: number | null, decimals = 4): string => {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  return v.toFixed(decimals);
};

const fmtOptNum = (v?: number | null, decimals = 2): string => {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  return decimals === 0 ? formatNumber(v) : v.toFixed(decimals);
};

const fmtCurrencyRate = (currency: string | undefined, amount: number): string =>
  `${currency === 'USD' ? '$' : '৳'}${amount.toFixed(4)}`;

export function hasPriceBookPriceFieldsChanged(
  prev: PriceBookItem,
  next: PriceBookItem
): boolean {
  if (normUpper(prev.inputCurrency || 'BDT') !== normUpper(next.inputCurrency || 'BDT')) return true;
  if (normUpper(prev.taxMode || 'Inclusive') !== normUpper(next.taxMode || 'Inclusive')) return true;
  if (!numEq(prev.buyingPriceInVatTds, next.buyingPriceInVatTds)) return true;
  if (!numEq(prev.conversionRate, next.conversionRate, 0.0001)) return true;
  if (!numEq(prev.vatRatePct, next.vatRatePct, 0.001)) return true;
  if (!numEq(prev.tdsRatePct ?? 5, next.tdsRatePct ?? 5, 0.001)) return true;
  if (!numEq(prev.vdsRatePct ?? 10, next.vdsRatePct ?? 10, 0.001)) return true;
  if (!numEq(prev.netBuyingPriceBdt, next.netBuyingPriceBdt, 0.0001)) return true;
  if (!numEq(prev.netPoUnitPriceUsd, next.netPoUnitPriceUsd, 0.000001)) return true;
  if (!numEq(prev.sellingPriceUsd, next.sellingPriceUsd, 0.000001)) return true;
  return false;
}

export function computePriceBookChangeDiff(
  prev: PriceBookItem,
  next: PriceBookItem
): PriceBookChangeDiffResult {
  const changes: PriceBookChangeDiffItem[] = [];

  const pushStr = (
    section: PriceBookChangeDiffItem['section'],
    field: string,
    oldVal?: string | null,
    newVal?: string | null,
    isPriceSensitive = false,
    isDate = false
  ) => {
    const o = normStr(oldVal);
    const n = normStr(newVal);
    if (o !== n) {
      changes.push({
        section,
        field,
        oldValue: o ? (isDate ? formatDate(o) : o) : '—',
        newValue: n ? (isDate ? formatDate(n) : n) : '—',
        isPriceSensitive,
      });
    }
  };

  const pushNum = (
    section: PriceBookChangeDiffItem['section'],
    field: string,
    oldVal: number | undefined,
    newVal: number | undefined,
    formatter: (v?: number) => string,
    eps = 0.000001,
    isPriceSensitive = false
  ) => {
    const oUndef = oldVal === undefined || oldVal === null;
    const nUndef = newVal === undefined || newVal === null;
    if (oUndef && nUndef) return;
    if (oUndef !== nUndef || !numEq(oldVal, newVal, eps)) {
      changes.push({
        section,
        field,
        oldValue: oUndef ? '—' : formatter(oldVal),
        newValue: nUndef ? '—' : formatter(newVal),
        isPriceSensitive,
      });
    }
  };

  // 1. Pricing & Tax (Approval-Gated)
  pushStr(
    'Pricing & Tax',
    'Input Currency',
    prev.inputCurrency || 'BDT',
    next.inputCurrency || 'BDT',
    true
  );
  pushStr(
    'Pricing & Tax',
    'Tax Mode',
    prev.taxMode || 'Inclusive',
    next.taxMode || 'Inclusive',
    true
  );
  if (
    !numEq(prev.buyingPriceInVatTds, next.buyingPriceInVatTds) ||
    normUpper(prev.inputCurrency) !== normUpper(next.inputCurrency)
  ) {
    changes.push({
      section: 'Pricing & Tax',
      field: 'Entered Buying Price',
      oldValue: fmtCurrencyRate(prev.inputCurrency, prev.buyingPriceInVatTds),
      newValue: fmtCurrencyRate(next.inputCurrency, next.buyingPriceInVatTds),
      isPriceSensitive: true,
    });
  }
  pushNum(
    'Pricing & Tax',
    'Conversion Rate (BDT/USD)',
    prev.conversionRate,
    next.conversionRate,
    (v) => fmtNum(v, 2),
    0.0001,
    true
  );
  pushNum(
    'Pricing & Tax',
    'VAT %',
    prev.vatRatePct,
    next.vatRatePct,
    (v) => `${fmtNum(v, 2)}%`,
    0.001,
    true
  );
  pushNum(
    'Pricing & Tax',
    'TDS %',
    prev.tdsRatePct ?? 5,
    next.tdsRatePct ?? 5,
    (v) => `${fmtNum(v, 2)}%`,
    0.001,
    true
  );
  pushNum(
    'Pricing & Tax',
    'VDS %',
    prev.vdsRatePct ?? 10,
    next.vdsRatePct ?? 10,
    (v) => `${fmtNum(v, 2)}%`,
    0.001,
    true
  );
  pushNum(
    'Pricing & Tax',
    'Net Buying Price (BDT)',
    prev.netBuyingPriceBdt,
    next.netBuyingPriceBdt,
    (v) => `৳${fmtNum(v, 4)}`,
    0.0001,
    true
  );
  pushNum(
    'Pricing & Tax',
    'Net PO Unit Price (USD)',
    prev.netPoUnitPriceUsd,
    next.netPoUnitPriceUsd,
    (v) => `$${fmtNum(v, 5)}`,
    0.000001,
    true
  );
  pushNum(
    'Pricing & Tax',
    'Customer Selling Price (USD)',
    prev.sellingPriceUsd,
    next.sellingPriceUsd,
    (v) => `$${fmtNum(v, 5)}`,
    0.000001,
    true
  );

  // 2. Supplier & Contact
  pushStr('Supplier & Contact', 'Supplier Name', prev.supplierName, next.supplierName);
  pushStr('Supplier & Contact', 'Supplier Address', prev.supplierAddress, next.supplierAddress);
  pushStr('Supplier & Contact', 'Contact Person', prev.contactPerson, next.contactPerson);
  pushStr('Supplier & Contact', 'Phone', prev.phone, next.phone);
  pushStr('Supplier & Contact', 'Email', prev.email, next.email);
  pushStr('Supplier & Contact', 'CC Emails', prev.ccEmails, next.ccEmails);

  // 3. Product & Specs
  pushStr('Product & Specs', 'Retailer', prev.retailer, next.retailer);
  pushStr('Product & Specs', 'Product Code', prev.productCode, next.productCode);
  pushStr(
    'Product & Specs',
    'Supplier Item Ref',
    prev.supplierProductCode,
    next.supplierProductCode
  );
  pushStr('Product & Specs', 'Product Type', prev.productType, next.productType);
  pushStr(
    'Product & Specs',
    'Mushak Product Type',
    prev.mushakProductType,
    next.mushakProductType
  );
  pushStr('Product & Specs', 'HS Code', prev.hsCode, next.hsCode);
  pushStr('Product & Specs', 'UOM', prev.uom, next.uom);
  pushNum('Product & Specs', 'Width', prev.width, next.width, (v) => fmtOptNum(v, 2), 0.001);
  pushNum('Product & Specs', 'Length', prev.length, next.length, (v) => fmtOptNum(v, 2), 0.001);
  pushNum('Product & Specs', 'Height', prev.height, next.height, (v) => fmtOptNum(v, 2), 0.001);
  pushNum('Product & Specs', 'MOQ (Pcs)', prev.moq, next.moq, (v) => fmtOptNum(v, 0), 0.5);
  pushNum(
    'Product & Specs',
    'Agreed Lead Time (WD)',
    prev.agreedLeadTimeWd,
    next.agreedLeadTimeWd,
    (v) => `${Math.round(v || 0)} WD`,
    0.5
  );
  pushNum(
    'Product & Specs',
    'Weight / Pcs (g)',
    prev.weightPerPcsGrams,
    next.weightPerPcsGrams,
    (v) => `${fmtNum(v, 2)} g`,
    0.001
  );

  // 4. Validity & Status
  if (Boolean(prev.isPreferred) !== Boolean(next.isPreferred)) {
    changes.push({
      section: 'Validity & Status',
      field: 'Preferred Supplier',
      oldValue: prev.isPreferred ? 'Yes' : 'No',
      newValue: next.isPreferred ? 'Yes' : 'No',
    });
  }
  pushStr('Validity & Status', 'Development Status', prev.developmentStatus, next.developmentStatus);
  pushStr('Validity & Status', 'Approval Status', prev.approvalStatus, next.approvalStatus);
  pushStr('Validity & Status', 'Effective From', prev.effectiveFrom, next.effectiveFrom, false, true);
  pushStr('Validity & Status', 'Effective To', prev.effectiveTo, next.effectiveTo, false, true);
  pushStr('Validity & Status', 'Remarks', prev.remarks, next.remarks);

  const priceChanges = changes.filter((c) => c.isPriceSensitive);
  const hasPriceChanges = priceChanges.length > 0 || hasPriceBookPriceFieldsChanged(prev, next);

  const compactSummary =
    changes.length === 0
      ? 'No field changes detected'
      : changes
          .slice(0, 4)
          .map((c) => `${c.field}: ${c.oldValue} -> ${c.newValue}`)
          .join(' | ') + (changes.length > 4 ? ` (+${changes.length - 4} more)` : '');

  const fullDetails =
    changes.length === 0
      ? 'No field changes detected'
      : changes.map((c) => `[${c.section}] ${c.field}: ${c.oldValue} -> ${c.newValue}`).join('; ');

  return {
    hasChanges: changes.length > 0,
    hasPriceChanges,
    changes,
    priceChanges,
    compactSummary,
    fullDetails,
  };
}

export function encodePriceBookAuditDetails(
  humanSummary: string,
  meta: PriceBookMetaPayload
): string {
  return `${humanSummary.trim()}\n${PB_META_START}${JSON.stringify(meta)}${PB_META_END}`;
}

export function parsePriceBookAuditDetails(details?: string): {
  cleanText: string;
  meta: PriceBookMetaPayload | null;
} {
  const raw = details || '';
  const startIdx = raw.indexOf(PB_META_START);
  const endIdx = raw.indexOf(PB_META_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return { cleanText: raw.trim(), meta: null };
  }
  const cleanText = `${raw.slice(0, startIdx)}${raw.slice(endIdx + PB_META_END.length)}`.trim();
  const jsonText = raw.slice(startIdx + PB_META_START.length, endIdx).trim();
  try {
    const parsed = JSON.parse(jsonText) as PriceBookMetaPayload;
    if (parsed && typeof parsed === 'object' && typeof parsed.pbId === 'string') {
      return { cleanText, meta: parsed };
    }
    return { cleanText, meta: null };
  } catch {
    return { cleanText, meta: null };
  }
}

export function stripPriceBookMetaFromDetails(details?: string): string {
  return parsePriceBookAuditDetails(details).cleanText;
}

function parseTimestampMs(ts?: string): number {
  if (!ts) return 0;
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

function isPriceBookAuditModule(mod?: string): boolean {
  const m = normUpper(mod);
  return (
    m === 'SUPPLIER PRICE BOOK' ||
    m === 'PRICE BOOK' ||
    m === 'PRICE BOOK SHORTCUT IMPORT' ||
    m === 'EXCEL IMPORT'
  );
}

export function getPendingPriceChangeProposal(
  pbId: string,
  auditLogs: AuditLogEntry[]
): PendingPriceChangeProposal | null {
  const matching = (auditLogs || [])
    .filter((l) => isPriceBookAuditModule(l.module))
    .map((l) => ({ log: l, parsed: parsePriceBookAuditDetails(l.details) }))
    .filter(
      ({ parsed }) =>
        parsed.meta?.pbId === pbId &&
        (parsed.meta.eventType === 'PRICE_CHANGE_REQUESTED' ||
          parsed.meta.eventType === 'PRICE_CHANGE_APPROVED' ||
          parsed.meta.eventType === 'PRICE_CHANGE_REJECTED')
    )
    .sort((a, b) => {
      const diff = parseTimestampMs(b.log.timestamp) - parseTimestampMs(a.log.timestamp);
      if (diff !== 0) return diff;
      return b.log.id.localeCompare(a.log.id);
    });

  if (matching.length === 0) return null;
  const latest = matching[0];
  if (
    latest.parsed.meta?.eventType !== 'PRICE_CHANGE_REQUESTED' ||
    !latest.parsed.meta.proposedItem
  ) {
    return null;
  }

  const allChanges = latest.parsed.meta.changes || [];
  return {
    requestLogId: latest.log.id,
    pbId,
    requestedBy: latest.log.userName,
    requestedByRole: latest.log.userRole,
    requestedAt: latest.log.timestamp,
    reason: latest.parsed.meta.reason || 'Price revision requested',
    proposedItem: latest.parsed.meta.proposedItem,
    changes: allChanges,
    priceChanges: allChanges.filter((c) => c.isPriceSensitive),
    targetPoNumber: latest.parsed.meta.targetPoNumber,
  };
}

export function getAllPendingPriceChangeProposals(
  priceBook: PriceBookItem[],
  auditLogs: AuditLogEntry[]
): Array<{ item: PriceBookItem; proposal: PendingPriceChangeProposal }> {
  const result: Array<{ item: PriceBookItem; proposal: PendingPriceChangeProposal }> = [];
  for (const item of priceBook) {
    const proposal = getPendingPriceChangeProposal(item.id, auditLogs);
    if (proposal) {
      result.push({ item, proposal });
    }
  }
  return result.sort(
    (a, b) => parseTimestampMs(b.proposal.requestedAt) - parseTimestampMs(a.proposal.requestedAt)
  );
}

export function extractPriceBookApprovalRequests(
  priceBook: PriceBookItem[],
  auditLogs: AuditLogEntry[]
): ErpApprovalRequest[] {
  const pbById = new Map(priceBook.map((p) => [p.id, p]));
  const parsedLogs = (auditLogs || [])
    .filter((l) => isPriceBookAuditModule(l.module))
    .map((log) => ({ log, ...parsePriceBookAuditDetails(log.details) }))
    .filter(
      (x): x is { log: AuditLogEntry; cleanText: string; meta: PriceBookMetaPayload } =>
        x.meta !== null &&
        (x.meta.eventType === 'PRICE_CHANGE_REQUESTED' ||
          x.meta.eventType === 'PRICE_CHANGE_APPROVED' ||
          x.meta.eventType === 'PRICE_CHANGE_REJECTED')
    )
    .sort((a, b) => {
      const diff = parseTimestampMs(a.log.timestamp) - parseTimestampMs(b.log.timestamp);
      if (diff !== 0) return diff;
      return a.log.id.localeCompare(b.log.id);
    });

  const decisionByReqId = new Map<
    string,
    { log: AuditLogEntry; meta: PriceBookMetaPayload; status: 'Approved' | 'Rejected' }
  >();
  const legacyDecisionQueueByPb = new Map<
    string,
    Array<{ log: AuditLogEntry; meta: PriceBookMetaPayload; status: 'Approved' | 'Rejected' }>
  >();

  for (const entry of parsedLogs) {
    if (
      entry.meta.eventType === 'PRICE_CHANGE_APPROVED' ||
      entry.meta.eventType === 'PRICE_CHANGE_REJECTED'
    ) {
      const dec = {
        log: entry.log,
        meta: entry.meta,
        status:
          entry.meta.eventType === 'PRICE_CHANGE_APPROVED'
            ? ('Approved' as const)
            : ('Rejected' as const),
      };
      if (entry.meta.approvedFromRequestId) {
        decisionByReqId.set(entry.meta.approvedFromRequestId, dec);
      } else {
        const arr = legacyDecisionQueueByPb.get(entry.meta.pbId) || [];
        arr.push(dec);
        legacyDecisionQueueByPb.set(entry.meta.pbId, arr);
      }
    }
  }

  const requests: ErpApprovalRequest[] = [];
  for (const entry of parsedLogs) {
    if (entry.meta.eventType !== 'PRICE_CHANGE_REQUESTED') continue;
    let decision = decisionByReqId.get(entry.log.id);
    if (!decision) {
      const queue = legacyDecisionQueueByPb.get(entry.meta.pbId);
      if (queue && queue.length > 0) {
        const nextDec = queue.find(
          (d) => parseTimestampMs(d.log.timestamp) >= parseTimestampMs(entry.log.timestamp)
        );
        if (nextDec) {
          decision = nextDec;
        }
      }
    }

    const livePb = pbById.get(entry.meta.pbId);
    const changes = (entry.meta.changes || []).map((c) => ({
      section: c.section,
      field: c.field,
      oldValue: c.oldValue,
      newValue: c.newValue,
      highlight: c.isPriceSensitive,
    }));

    const proposedNet = entry.meta.proposedItem?.netPoUnitPriceUsd;
    const oldNet = livePb?.netPoUnitPriceUsd;
    const priceSnippet =
      proposedNet !== undefined && oldNet !== undefined
        ? ` · Net PO $${oldNet.toFixed(5)} → $${proposedNet.toFixed(5)}`
        : '';

    requests.push({
      id: entry.log.id,
      requestType: 'PRICE_BOOK_CHANGE',
      status: decision ? decision.status : 'Pending',
      documentId: entry.meta.pbId,
      documentRef: entry.meta.productCode || livePb?.productCode || entry.log.documentRef,
      poNumber: entry.meta.targetPoNumber,
      supplierName: entry.meta.supplierName || livePb?.supplierName,
      retailer: entry.meta.retailer || livePb?.retailer,
      title: `Price Book · ${entry.meta.productCode || entry.log.documentRef}`,
      summary: `${entry.meta.supplierName || livePb?.supplierName || ''} (${
        entry.meta.retailer || livePb?.retailer || ''
      })${priceSnippet}`,
      reason: entry.meta.reason || 'Supplier price change requested',
      changes,
      requestedBy: entry.log.userName,
      requestedByRole: entry.log.userRole,
      requestedAt: entry.log.timestamp,
      reviewedBy: decision?.log.userName,
      reviewedByRole: decision?.log.userRole,
      reviewedAt: decision?.log.timestamp,
      decisionRemarks: decision?.meta.remarks,
      targetModule: 'pricebook',
    });
  }

  return requests.sort((a, b) => {
    const diff = parseTimestampMs(b.requestedAt) - parseTimestampMs(a.requestedAt);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

export function getLinkedPoIsolationSummary(
  item: PriceBookItem,
  supplierPOs: SupplierPO[]
): LinkedPoIsolationSummary {
  const targetSup = normUpper(item.supplierName);
  const targetProd = normUpper(item.productCode);

  const linked = (supplierPOs || []).filter((po) => {
    if (po.status === 'Cancelled') return false;
    if (normUpper(po.supplierName) !== targetSup) return false;
    return (po.lines || []).some((l) => normUpper(l.productCode) === targetProd);
  });

  const completedStatuses = new Set(['Fully Received', 'Closed']);
  let completedOrReceivedPOs = 0;
  let openIssuedPOs = 0;
  for (const po of linked) {
    if (completedStatuses.has(po.status)) {
      completedOrReceivedPOs++;
    } else {
      openIssuedPOs++;
    }
  }

  return {
    totalLinkedPOs: linked.length,
    completedOrReceivedPOs,
    openIssuedPOs,
    poNumbers: linked.map((p) => p.poNumber),
  };
}

function mapActionToEventType(action: string, meta?: PriceBookMetaPayload | null): PriceBookAuditEventType {
  if (meta?.eventType) return meta.eventType;
  const a = normUpper(action);
  if (a === 'PRICE_CHANGE_REQUESTED') return 'PRICE_CHANGE_REQUESTED';
  if (a === 'PRICE_CHANGE_APPROVED') return 'PRICE_CHANGE_APPROVED';
  if (a === 'PRICE_CHANGE_REJECTED') return 'PRICE_CHANGE_REJECTED';
  if (a.includes('DELETE')) return 'DELETED';
  if (a.includes('CREATE') || a.includes('IMPORT')) return 'CREATED';
  return 'UPDATED';
}

function getActionLabel(ev: PriceBookAuditEventType): string {
  switch (ev) {
    case 'CREATED':
      return 'Price Book Created';
    case 'UPDATED':
      return 'Master Details Updated';
    case 'PRICE_CHANGE_REQUESTED':
      return 'Price Change Requested (Pending Approval)';
    case 'PRICE_CHANGE_APPROVED':
      return 'Price Change Approved & Applied (New POs Only)';
    case 'PRICE_CHANGE_REJECTED':
      return 'Price Change Request Rejected';
    case 'DELETED':
      return 'Price Book Entry Deleted';
  }
}

export function buildPriceBookHistory(
  item: PriceBookItem,
  auditLogs: AuditLogEntry[]
): PriceBookHistoryTimelineItem[] {
  const targetSup = normUpper(item.supplierName);
  const targetProd = normUpper(item.productCode);

  const items: PriceBookHistoryTimelineItem[] = [];

  for (const log of auditLogs || []) {
    if (!isPriceBookAuditModule(log.module)) continue;
    const { cleanText, meta } = parsePriceBookAuditDetails(log.details);

    const matchedById = meta?.pbId === item.id;
    const matchedLegacy =
      !meta &&
      normUpper(log.documentRef) === targetProd &&
      normUpper(cleanText).includes(targetSup);

    if (!matchedById && !matchedLegacy) continue;

    const eventType = mapActionToEventType(log.action, meta);
    items.push({
      id: log.id,
      timestamp: log.timestamp,
      userName: log.userName || 'System User',
      userRole: log.userRole || 'User',
      eventType,
      actionLabel: getActionLabel(eventType),
      summary: cleanText || getActionLabel(eventType),
      reasonOrRemarks: meta?.remarks || meta?.reason,
      changes: meta?.changes || [],
      existingPoCount: meta?.existingPoCount,
      targetPoNumber: meta?.targetPoNumber,
    });
  }

  return items.sort((a, b) => {
    const diff = parseTimestampMs(b.timestamp) - parseTimestampMs(a.timestamp);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

export function countPriceBookHistoryEvents(
  item: PriceBookItem,
  auditLogs: AuditLogEntry[]
): number {
  return buildPriceBookHistory(item, auditLogs).length;
}

export function exportPriceBookHistoryToCsv(
  item: PriceBookItem,
  timeline: PriceBookHistoryTimelineItem[]
): void {
  const esc = (val: string | number | undefined) => {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };
  const headers = [
    'Supplier',
    'Product Code',
    'Retailer',
    'Date & Time',
    'Changed By',
    'Role',
    'Action',
    'Section',
    'Field',
    'Previous Value',
    'Updated Value',
    'Reason / Remarks',
  ];
  const rows: string[] = [headers.map(esc).join(',')];

  for (const ev of timeline) {
    const dt = formatDateTime(ev.timestamp);
    if (ev.changes.length === 0) {
      rows.push(
        [
          item.supplierName,
          item.productCode,
          item.retailer,
          dt,
          ev.userName,
          ev.userRole,
          ev.actionLabel,
          'Summary',
          'Event',
          '—',
          ev.summary,
          ev.reasonOrRemarks || '',
        ]
          .map(esc)
          .join(',')
      );
    } else {
      for (const ch of ev.changes) {
        rows.push(
          [
            item.supplierName,
            item.productCode,
            item.retailer,
            dt,
            ev.userName,
            ev.userRole,
            ev.actionLabel,
            ch.section,
            ch.field,
            ch.oldValue,
            ch.newValue,
            ev.reasonOrRemarks || '',
          ]
            .map(esc)
            .join(',')
        );
      }
    }
  }

  const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCode = item.productCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  link.href = url;
  link.setAttribute('download', `PriceBook_History_${safeCode}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
