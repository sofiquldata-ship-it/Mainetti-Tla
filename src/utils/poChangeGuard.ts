import {
  AuditLogEntry,
  ErpApprovalRequest,
  GrnRecord,
  SupplierBill,
  SupplierPO,
  SupplierPOLine,
} from '../types/erp';
import {
  formatCurrencyUsd,
  formatDateTime,
  formatNumber,
  resolvePoTaxModes,
} from './calculations';

export const PO_CHANGE_CONTROL_MODULE = 'PO Change Control';

export type PoChangeAuditEventType =
  | 'PO_CREATED'
  | 'PO_UPDATED'
  | 'PO_CHANGE_REQUESTED'
  | 'PO_CHANGE_APPROVED'
  | 'PO_CHANGE_REJECTED';

export interface PoChangeDiffItem {
  section: 'Header & Supplier' | 'Line Added' | 'Line Removed' | 'Line Modified' | 'Totals';
  field: string;
  oldValue: string;
  newValue: string;
  isCommercial: boolean;
}

export interface PoChangeDiffResult {
  hasChanges: boolean;
  hasCommercialChanges: boolean;
  changes: PoChangeDiffItem[];
  compactSummary: string;
  fullDetails: string;
}

export interface PoChangeMetaPayload {
  requestId: string;
  poId: string;
  poNumber: string;
  piNumber: string;
  supplierName: string;
  retailer?: string;
  eventType: PoChangeAuditEventType;
  reason?: string;
  remarks?: string;
  changes?: PoChangeDiffItem[];
  proposedPo?: SupplierPO;
  approvedFromRequestId?: string;
  previousTotalUsd?: number;
  proposedTotalUsd?: number;
}

export interface PendingPoChangeProposal {
  requestId: string;
  requestLogId: string;
  poId: string;
  poNumber: string;
  piNumber: string;
  supplierName: string;
  retailer: string;
  requestedBy: string;
  requestedByRole: string;
  requestedAt: string;
  reason: string;
  proposedPo: SupplierPO;
  changes: PoChangeDiffItem[];
  previousTotalUsd: number;
  proposedTotalUsd: number;
}

export interface PoDownstreamWarnings {
  hasGrn: boolean;
  hasBill: boolean;
  grnNumbers: string[];
  billRefs: string[];
}

const PO_META_START = '[PO_META_JSON]';
const PO_META_END = '[/PO_META_JSON]';

const normStr = (v?: string | null): string => (v || '').trim();
const normUpper = (v?: string | null): string => (v || '').trim().toUpperCase();
const numEq = (a?: number | null, b?: number | null, eps = 0.00001): boolean =>
  Math.abs(Number(a || 0) - Number(b || 0)) <= eps;

const LOCKED_PO_STATUSES = new Set<string>([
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

export function isPoApprovalLocked(po: SupplierPO | undefined | null): boolean {
  if (!po) return false;
  return LOCKED_PO_STATUSES.has(normStr(po.status));
}

function lineLabel(l: SupplierPOLine, idx: number): string {
  const variant = [l.color, l.sizeMark].filter(Boolean).join('/');
  return `${l.productCode || `Line #${idx + 1}`}${variant ? ` (${variant})` : ''}`;
}

export function computePoChangeDiff(prev: SupplierPO, next: SupplierPO): PoChangeDiffResult {
  const changes: PoChangeDiffItem[] = [];
  let hasCommercialChanges = false;

  if (normUpper(prev.supplierName) !== normUpper(next.supplierName)) {
    hasCommercialChanges = true;
    changes.push({
      section: 'Header & Supplier',
      field: 'Supplier',
      oldValue: prev.supplierName || '—',
      newValue: next.supplierName || '—',
      isCommercial: true,
    });
  }

  if (normUpper(prev.currency || 'USD') !== normUpper(next.currency || 'USD')) {
    hasCommercialChanges = true;
    changes.push({
      section: 'Header & Supplier',
      field: 'Currency',
      oldValue: prev.currency || 'USD',
      newValue: next.currency || 'USD',
      isCommercial: true,
    });
  }

  if (!numEq(prev.conversionRate, next.conversionRate, 0.001)) {
    changes.push({
      section: 'Header & Supplier',
      field: 'Conv Rate (BDT/USD)',
      oldValue: String(prev.conversionRate || 120),
      newValue: String(next.conversionRate || 120),
      isCommercial: false,
    });
  }

  if (normStr(prev.expectedDeliveryDate) !== normStr(next.expectedDeliveryDate)) {
    changes.push({
      section: 'Header & Supplier',
      field: 'Expected Delivery Date',
      oldValue: prev.expectedDeliveryDate || '—',
      newValue: next.expectedDeliveryDate || '—',
      isCommercial: false,
    });
  }

  const prevTax = resolvePoTaxModes(prev);
  const nextTax = resolvePoTaxModes(next);
  if (prevTax.vdsMode !== nextTax.vdsMode) {
    hasCommercialChanges = true;
    changes.push({
      section: 'Header & Supplier',
      field: 'PO VDS Mode',
      oldValue: prevTax.vdsMode,
      newValue: nextTax.vdsMode,
      isCommercial: true,
    });
  }
  if (prevTax.tdsMode !== nextTax.tdsMode) {
    hasCommercialChanges = true;
    changes.push({
      section: 'Header & Supplier',
      field: 'PO TDS Mode',
      oldValue: prevTax.tdsMode,
      newValue: nextTax.tdsMode,
      isCommercial: true,
    });
  }

  const prevMap = new Map<string, SupplierPOLine>();
  (prev.lines || []).forEach((l) => prevMap.set(l.id, l));
  const nextMap = new Map<string, SupplierPOLine>();
  (next.lines || []).forEach((l) => nextMap.set(l.id, l));

  (prev.lines || []).forEach((oldLine, idx) => {
    if (!nextMap.has(oldLine.id)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Removed',
        field: lineLabel(oldLine, idx),
        oldValue: `${formatNumber(oldLine.orderQty)} Pcs @ $${oldLine.unitPriceUsd.toFixed(5)} (${formatCurrencyUsd(oldLine.lineTotalUsd)})`,
        newValue: 'Removed',
        isCommercial: true,
      });
    }
  });

  (next.lines || []).forEach((newLine, idx) => {
    const oldLine = prevMap.get(newLine.id);
    if (!oldLine) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Added',
        field: lineLabel(newLine, idx),
        oldValue: '—',
        newValue: `${formatNumber(newLine.orderQty)} Pcs @ $${newLine.unitPriceUsd.toFixed(5)} (${formatCurrencyUsd(newLine.lineTotalUsd)})`,
        isCommercial: true,
      });
      return;
    }

    const prefix = lineLabel(newLine, idx);

    if (normUpper(oldLine.productCode) !== normUpper(newLine.productCode)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Modified',
        field: `${prefix} · Product Code`,
        oldValue: oldLine.productCode || '—',
        newValue: newLine.productCode || '—',
        isCommercial: true,
      });
    }
    if (normStr(oldLine.description) !== normStr(newLine.description)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Modified',
        field: `${prefix} · Description`,
        oldValue: oldLine.description || '—',
        newValue: newLine.description || '—',
        isCommercial: true,
      });
    }
    if (normStr(oldLine.color) !== normStr(newLine.color)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Modified',
        field: `${prefix} · Colour`,
        oldValue: oldLine.color || '—',
        newValue: newLine.color || '—',
        isCommercial: true,
      });
    }
    if (normStr(oldLine.sizeMark) !== normStr(newLine.sizeMark)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Modified',
        field: `${prefix} · Size`,
        oldValue: oldLine.sizeMark || '—',
        newValue: newLine.sizeMark || '—',
        isCommercial: true,
      });
    }
    if (Math.round(oldLine.orderQty || 0) !== Math.round(newLine.orderQty || 0)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Modified',
        field: `${prefix} · Order Qty`,
        oldValue: `${formatNumber(oldLine.orderQty)} Pcs`,
        newValue: `${formatNumber(newLine.orderQty)} Pcs`,
        isCommercial: true,
      });
    }
    if (!numEq(oldLine.unitPriceUsd, newLine.unitPriceUsd, 0.000001)) {
      hasCommercialChanges = true;
      changes.push({
        section: 'Line Modified',
        field: `${prefix} · Unit Price ($)`,
        oldValue: `$${Number(oldLine.unitPriceUsd || 0).toFixed(5)}`,
        newValue: `$${Number(newLine.unitPriceUsd || 0).toFixed(5)}`,
        isCommercial: true,
      });
    }
  });

  const prevQty = (prev.lines || []).reduce((s, l) => s + (l.orderQty || 0), 0);
  const nextQty = (next.lines || []).reduce((s, l) => s + (l.orderQty || 0), 0);
  const prevTotal = (prev.lines || []).reduce((s, l) => s + (l.lineTotalUsd || 0), 0);
  const nextTotal = (next.lines || []).reduce((s, l) => s + (l.lineTotalUsd || 0), 0);

  if (prevQty !== nextQty) {
    changes.push({
      section: 'Totals',
      field: 'Total PO Qty',
      oldValue: `${formatNumber(prevQty)} Pcs`,
      newValue: `${formatNumber(nextQty)} Pcs`,
      isCommercial: true,
    });
  }
  if (!numEq(prevTotal, nextTotal, 0.005)) {
    changes.push({
      section: 'Totals',
      field: 'Total PO Value (USD)',
      oldValue: formatCurrencyUsd(prevTotal),
      newValue: formatCurrencyUsd(nextTotal),
      isCommercial: true,
    });
  }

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
    hasCommercialChanges,
    changes,
    compactSummary,
    fullDetails,
  };
}

export function encodePoAuditDetails(humanSummary: string, meta: PoChangeMetaPayload): string {
  return `${humanSummary.trim()}\n${PO_META_START}${JSON.stringify(meta)}${PO_META_END}`;
}

export function parsePoAuditDetails(details?: string): {
  cleanText: string;
  meta: PoChangeMetaPayload | null;
} {
  const raw = details || '';
  const startIdx = raw.indexOf(PO_META_START);
  const endIdx = raw.indexOf(PO_META_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return { cleanText: raw.trim(), meta: null };
  }
  const cleanText = `${raw.slice(0, startIdx)}${raw.slice(endIdx + PO_META_END.length)}`.trim();
  const jsonText = raw.slice(startIdx + PO_META_START.length, endIdx).trim();
  try {
    const parsed = JSON.parse(jsonText) as PoChangeMetaPayload;
    if (parsed && typeof parsed === 'object' && typeof parsed.poId === 'string') {
      return { cleanText, meta: parsed };
    }
    return { cleanText, meta: null };
  } catch {
    return { cleanText, meta: null };
  }
}

export function stripPoMetaFromDetails(details?: string): string {
  return parsePoAuditDetails(details).cleanText;
}

function parseTimestampMs(ts?: string): number {
  if (!ts) return 0;
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

function isPoChangeAuditModule(mod?: string): boolean {
  const m = normUpper(mod);
  return m === 'PO CHANGE CONTROL' || m === 'SUPPLIER PO';
}

export function extractPoApprovalRequests(
  supplierPOs: SupplierPO[],
  auditLogs: AuditLogEntry[]
): ErpApprovalRequest[] {
  const poById = new Map(supplierPOs.map((p) => [p.id, p]));
  const parsedLogs = (auditLogs || [])
    .filter((l) => isPoChangeAuditModule(l.module))
    .map((log) => ({ log, ...parsePoAuditDetails(log.details) }))
    .filter((x) => x.meta !== null) as Array<{
    log: AuditLogEntry;
    cleanText: string;
    meta: PoChangeMetaPayload;
  }>;

  const decisionsByReqId = new Map<
    string,
    { log: AuditLogEntry; meta: PoChangeMetaPayload; status: 'Approved' | 'Rejected' }
  >();

  // Sort oldest -> newest to cleanly pair decisions
  const chronological = [...parsedLogs].sort((a, b) => {
    const diff = parseTimestampMs(a.log.timestamp) - parseTimestampMs(b.log.timestamp);
    if (diff !== 0) return diff;
    return a.log.id.localeCompare(b.log.id);
  });

  for (const entry of chronological) {
    if (
      entry.meta.eventType === 'PO_CHANGE_APPROVED' ||
      entry.meta.eventType === 'PO_CHANGE_REJECTED'
    ) {
      const refId = entry.meta.approvedFromRequestId || '';
      if (refId) {
        decisionsByReqId.set(refId, {
          log: entry.log,
          meta: entry.meta,
          status: entry.meta.eventType === 'PO_CHANGE_APPROVED' ? 'Approved' : 'Rejected',
        });
      }
    }
  }

  const requests: ErpApprovalRequest[] = [];
  for (const entry of chronological) {
    if (entry.meta.eventType !== 'PO_CHANGE_REQUESTED') continue;
    const reqKey = entry.meta.requestId || entry.log.id;
    const decision =
      decisionsByReqId.get(reqKey) || decisionsByReqId.get(entry.log.id) || undefined;
    const livePo = poById.get(entry.meta.poId);
    const changes = (entry.meta.changes || []).map((c) => ({
      section: c.section,
      field: c.field,
      oldValue: c.oldValue,
      newValue: c.newValue,
      highlight: c.isCommercial,
    }));

    const prevUsd =
      entry.meta.previousTotalUsd ?? livePo?.totalAmountUsd ?? 0;
    const nextUsd =
      entry.meta.proposedTotalUsd ?? entry.meta.proposedPo?.totalAmountUsd ?? prevUsd;

    requests.push({
      id: reqKey,
      requestType: 'PO_CHANGE',
      status: decision ? decision.status : 'Pending',
      documentId: entry.meta.poId,
      documentRef: entry.meta.poNumber || livePo?.poNumber || entry.log.documentRef,
      poNumber: entry.meta.poNumber || livePo?.poNumber,
      piNumber: entry.meta.piNumber || livePo?.piNumber,
      supplierName: entry.meta.supplierName || livePo?.supplierName,
      retailer: entry.meta.retailer || livePo?.retailer,
      title: `PO Change · ${entry.meta.poNumber || entry.log.documentRef}`,
      summary: `${entry.meta.supplierName || livePo?.supplierName || ''} · ${formatCurrencyUsd(prevUsd)} → ${formatCurrencyUsd(nextUsd)}`,
      reason: entry.meta.reason || 'Specific PO price / product change requested',
      changes,
      requestedBy: entry.log.userName,
      requestedByRole: entry.log.userRole,
      requestedAt: entry.log.timestamp,
      reviewedBy: decision?.log.userName,
      reviewedByRole: decision?.log.userRole,
      reviewedAt: decision?.log.timestamp,
      decisionRemarks: decision?.meta.remarks,
      targetModule: 'po-issue',
    });
  }

  return requests.sort((a, b) => {
    const diff = parseTimestampMs(b.requestedAt) - parseTimestampMs(a.requestedAt);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

export function getPendingPoChangeProposal(
  poId: string,
  auditLogs: AuditLogEntry[]
): PendingPoChangeProposal | null {
  const parsedLogs = (auditLogs || [])
    .filter((l) => isPoChangeAuditModule(l.module))
    .map((log) => ({ log, ...parsePoAuditDetails(log.details) }))
    .filter(
      (x): x is { log: AuditLogEntry; cleanText: string; meta: PoChangeMetaPayload } =>
        x.meta !== null && x.meta.poId === poId
    )
    .sort((a, b) => {
      const diff = parseTimestampMs(b.log.timestamp) - parseTimestampMs(a.log.timestamp);
      if (diff !== 0) return diff;
      return b.log.id.localeCompare(a.log.id);
    });

  if (parsedLogs.length === 0) return null;

  const decidedReqIds = new Set<string>();
  for (const item of parsedLogs) {
    if (
      item.meta.eventType === 'PO_CHANGE_APPROVED' ||
      item.meta.eventType === 'PO_CHANGE_REJECTED'
    ) {
      if (item.meta.approvedFromRequestId) {
        decidedReqIds.add(item.meta.approvedFromRequestId);
      }
    }
  }

  const latestPending = parsedLogs.find((item) => {
    if (item.meta.eventType !== 'PO_CHANGE_REQUESTED' || !item.meta.proposedPo) return false;
    const reqKey = item.meta.requestId || item.log.id;
    return !decidedReqIds.has(reqKey) && !decidedReqIds.has(item.log.id);
  });

  if (!latestPending || !latestPending.meta.proposedPo) return null;

  const prevUsd = latestPending.meta.previousTotalUsd ?? 0;
  const nextUsd =
    latestPending.meta.proposedTotalUsd ?? latestPending.meta.proposedPo.totalAmountUsd ?? prevUsd;

  return {
    requestId: latestPending.meta.requestId || latestPending.log.id,
    requestLogId: latestPending.log.id,
    poId: latestPending.meta.poId,
    poNumber: latestPending.meta.poNumber,
    piNumber: latestPending.meta.piNumber,
    supplierName: latestPending.meta.supplierName,
    retailer: latestPending.meta.retailer || latestPending.meta.proposedPo.retailer || '',
    requestedBy: latestPending.log.userName,
    requestedByRole: latestPending.log.userRole,
    requestedAt: latestPending.log.timestamp,
    reason: latestPending.meta.reason || 'Specific PO price / product change requested',
    proposedPo: latestPending.meta.proposedPo,
    changes: latestPending.meta.changes || [],
    previousTotalUsd: prevUsd,
    proposedTotalUsd: nextUsd,
  };
}

export function getAllPendingPoChangeProposals(
  supplierPOs: SupplierPO[],
  auditLogs: AuditLogEntry[]
): Array<{ po: SupplierPO; proposal: PendingPoChangeProposal }> {
  const result: Array<{ po: SupplierPO; proposal: PendingPoChangeProposal }> = [];
  for (const po of supplierPOs) {
    const proposal = getPendingPoChangeProposal(po.id, auditLogs);
    if (proposal) {
      result.push({ po, proposal });
    }
  }
  return result.sort(
    (a, b) => parseTimestampMs(b.proposal.requestedAt) - parseTimestampMs(a.proposal.requestedAt)
  );
}

export function getPoDownstreamWarnings(
  po: SupplierPO | undefined | null,
  grnStock: GrnRecord[],
  supplierBills: SupplierBill[]
): PoDownstreamWarnings {
  if (!po) return { hasGrn: false, hasBill: false, grnNumbers: [], billRefs: [] };
  const poNumNorm = normUpper(po.poNumber);
  const grnNumbers = (grnStock || [])
    .filter(
      (g) =>
        g.verificationStatus !== 'Rejected' &&
        (g.poId === po.id || (poNumNorm !== '' && normUpper(g.poNumber) === poNumNorm))
    )
    .map((g) => g.grnNumber);
  const billRefs = (supplierBills || [])
    .filter(
      (b) => b.poId === po.id || (poNumNorm !== '' && normUpper(b.poNumber) === poNumNorm)
    )
    .map((b) => b.billRefNo);
  return {
    hasGrn: grnNumbers.length > 0,
    hasBill: billRefs.length > 0,
    grnNumbers,
    billRefs,
  };
}

export interface PoHistoryTimelineItem {
  id: string;
  timestamp: string;
  userName: string;
  userRole: string;
  actionType: 'CREATED' | 'EDITED' | 'CHANGE_REQUESTED' | 'CHANGE_APPROVED' | 'CHANGE_REJECTED' | 'AMENDED' | 'STATUS_CHANGE';
  actionLabel: string;
  note?: string;
  changes: PoChangeDiffItem[];
  summaryFallback?: string;
}

export function buildPoHistory(
  po: SupplierPO,
  auditLogs: AuditLogEntry[]
): PoHistoryTimelineItem[] {
  const items: PoHistoryTimelineItem[] = [];
  const poNumNorm = normUpper(po.poNumber);

  const matchingAudits = (auditLogs || []).filter((l) => {
    if (!isPoChangeAuditModule(l.module)) return false;
    const { meta } = parsePoAuditDetails(l.details);
    if (meta?.poId === po.id) return true;
    return poNumNorm !== '' && normUpper(l.documentRef) === poNumNorm;
  });

  const usedTs: number[] = [];

  for (const log of matchingAudits) {
    const { cleanText, meta } = parsePoAuditDetails(log.details);
    const ts = parseTimestampMs(log.timestamp);
    if (ts) usedTs.push(ts);

    const evType = meta?.eventType;
    let actionType: PoHistoryTimelineItem['actionType'] = 'EDITED';
    let actionLabel = 'Edited';

    if (evType === 'PO_CHANGE_REQUESTED') {
      actionType = 'CHANGE_REQUESTED';
      actionLabel = 'Requested';
    } else if (evType === 'PO_CHANGE_APPROVED') {
      actionType = 'CHANGE_APPROVED';
      actionLabel = 'Approved';
    } else if (evType === 'PO_CHANGE_REJECTED') {
      actionType = 'CHANGE_REJECTED';
      actionLabel = 'Rejected';
    } else if (evType === 'PO_CREATED' || log.action === 'ISSUE_PO' || log.action === 'CREATE_PO') {
      actionType = 'CREATED';
      actionLabel = 'Created';
    } else if (evType === 'PO_UPDATED' || log.action === 'UPDATE_PO') {
      actionType = 'EDITED';
      actionLabel = 'Edited';
    } else {
      actionLabel = log.action.replace(/_/g, ' ');
    }

    items.push({
      id: log.id,
      timestamp: log.timestamp,
      userName: log.userName || 'System User',
      userRole: log.userRole || 'User',
      actionType,
      actionLabel,
      note: meta?.remarks || meta?.reason,
      changes: meta?.changes || [],
      summaryFallback: cleanText || `${actionLabel} · ${formatCurrencyUsd(po.totalAmountUsd)}`,
    });
  }

  for (const ah of po.approvalHistory || []) {
    const remarks = (ah.remarks || '').trim();
    if (remarks.startsWith('[PO_CHANGE_APPROVED]')) continue;
    const ts = parseTimestampMs(ah.date);
    const isNearAudit = ts > 0 && usedTs.some((u) => Math.abs(u - ts) <= 86400000);
    if (ah.previousStatus === 'New' && isNearAudit) continue;

    const isCreated = ah.previousStatus === 'New';
    const changes: PoChangeDiffItem[] =
      !isCreated && ah.previousStatus !== ah.newStatus
        ? [
            {
              section: 'Header & Supplier',
              field: 'PO Status',
              oldValue: ah.previousStatus,
              newValue: ah.newStatus,
              isCommercial: false,
            },
          ]
        : [];

    if (!isCreated && changes.length === 0 && isNearAudit) continue;

    items.push({
      id: `poah-${ah.id}`,
      timestamp: ah.date,
      userName: ah.userName || 'System User',
      userRole: ah.userRole || 'User',
      actionType: isCreated ? 'CREATED' : 'STATUS_CHANGE',
      actionLabel: isCreated ? 'Created' : ah.newStatus,
      note: remarks || undefined,
      changes,
      summaryFallback: isCreated
        ? `PO Created (${ah.newStatus}) · ${formatCurrencyUsd(po.totalAmountUsd)}`
        : `${ah.previousStatus} → ${ah.newStatus}`,
    });
  }

  for (const am of po.amendments || []) {
    if ((am.amendedBy || '').includes('(Super Admin)')) continue;
    const changes: PoChangeDiffItem[] = [];
    if (typeof am.previousTotalQty === 'number') {
      changes.push({
        section: 'Totals',
        field: 'Total PO Qty',
        oldValue: `${formatNumber(am.previousTotalQty)} Pcs`,
        newValue: `${formatNumber(po.totalQty)} Pcs`,
        isCommercial: true,
      });
    }
    if (typeof am.previousTotalUsd === 'number') {
      changes.push({
        section: 'Totals',
        field: 'Total PO Value (USD)',
        oldValue: formatCurrencyUsd(am.previousTotalUsd),
        newValue: formatCurrencyUsd(po.totalAmountUsd),
        isCommercial: true,
      });
    }
    items.push({
      id: `poam-${am.amendmentNo}-${am.date}`,
      timestamp: am.date,
      userName: am.amendedBy || 'System User',
      userRole: 'Amendment',
      actionType: 'AMENDED',
      actionLabel: `Amended #${am.amendmentNo}`,
      note: am.reason,
      changes,
      summaryFallback: am.reason,
    });
  }

  return items.sort((a, b) => {
    const diff = parseTimestampMs(a.timestamp) - parseTimestampMs(b.timestamp);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
}

export function exportPoHistoryToCsv(
  po: SupplierPO,
  timeline: PoHistoryTimelineItem[]
): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Step #',
    'PO Number',
    'Date & Time',
    'User',
    'Action',
    'Field',
    'Previous Value',
    'Updated Value',
    'Reason / Note',
  ];
  const rows: string[] = [headers.map(esc).join(',')];

  timeline.forEach((ev, idx) => {
    const step = String(idx + 1).padStart(2, '0');
    const dt = formatDateTime(ev.timestamp);
    if (ev.changes.length === 0) {
      rows.push(
        [
          step,
          po.poNumber,
          dt,
          ev.userName,
          ev.actionLabel,
          'Event',
          '—',
          ev.summaryFallback || ev.actionLabel,
          ev.note || '',
        ]
          .map(esc)
          .join(',')
      );
    } else {
      ev.changes.forEach((ch) => {
        rows.push(
          [
            step,
            po.poNumber,
            dt,
            ev.userName,
            ev.actionLabel,
            ch.field,
            ch.oldValue,
            ch.newValue,
            ev.note || '',
          ]
            .map(esc)
            .join(',')
        );
      });
    }
  });

  const blob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safePo = po.poNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  a.href = url;
  a.setAttribute('download', `PO_History_${safePo}.csv`);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
