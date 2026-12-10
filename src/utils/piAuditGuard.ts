import {
  ApprovalHistoryEntry,
  AuditLogEntry,
  CustomerPI,
  CustomerPILine,
  DeliveryChallan,
  ErpApprovalRequest,
  ErpRole,
  GrnRecord,
  PIRevisionEntry,
  StockMovement,
  SupplierPO,
} from '../types/erp';
import { formatCurrencyUsd, formatDate, formatDateTime, formatNumber } from './calculations';

export type PiLockLevel =
  | 'UNLOCKED'
  | 'PO_APPROVAL_REQUIRED'
  | 'PO_REVISION_PENDING'
  | 'PO_REVISION_APPROVED'
  | 'LOCKED_GOODS_RECEIVED'
  | 'LOCKED_DELIVERED';

export interface PiRevisionGateState {
  status: 'none' | 'pending_approval' | 'approved_for_edit' | 'rejected';
  requestedBy?: string;
  requestedByRole?: string;
  requestedAt?: string;
  requestReason?: string;
  approvedBy?: string;
  approvedByRole?: string;
  approvedAt?: string;
  approvalRemarks?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionRemarks?: string;
}

export interface PiLifecycleLockInfo {
  level: PiLockLevel;
  hardLocked: boolean;
  hasActivePO: boolean;
  hasGoodsInventory: boolean;
  hasDelivery: boolean;
  requiresApprovalToEdit: boolean;
  canEditNow: boolean;
  canRequestRevision: boolean;
  canApproveRevision: boolean;
  canCancel: boolean;
  canDelete: boolean;
  linkedPOs: Array<{ id: string; poNumber: string; status: string }>;
  linkedGRNs: Array<{ id: string; grnNumber: string; receiveDate: string; status: string }>;
  linkedStockInCount: number;
  linkedChallans: Array<{ id: string; challanNo: string; deliveryDate: string; podStatus?: string }>;
  revisionGate: PiRevisionGateState;
  badgeLabel: string;
  badgeTone: 'emerald' | 'amber' | 'rose' | 'blue' | 'slate';
  reasonText: string;
}

export interface PiChangeDiffItem {
  category: 'Header' | 'Line Added' | 'Line Removed' | 'Line Modified' | 'Status' | 'Totals';
  field: string;
  oldValue: string;
  newValue: string;
}

export interface PiChangeDiffResult {
  hasChanges: boolean;
  hasCommercialChanges: boolean;
  changes: PiChangeDiffItem[];
  compactSummary: string;
  fullDetails: string;
}

export interface PiHistoryTimelineItem {
  id: string;
  timestamp: string;
  userName: string;
  userRole: string;
  actionType:
    | 'CREATED'
    | 'EDITED'
    | 'REVISED'
    | 'REVISION_REQUESTED'
    | 'REVISION_APPROVED'
    | 'REVISION_REJECTED'
    | 'STATUS_CHANGE'
    | 'CANCELLED';
  actionLabel: string;
  revisionNo?: number;
  previousStatus?: string;
  newStatus?: string;
  summary: string;
  changes: PiChangeDiffItem[];
  previousAmountUsd?: number;
}

const norm = (val?: string | null): string => (val || '').trim().toUpperCase();
const cleanStr = (val?: string | number | null): string =>
  val === null || val === undefined ? '' : String(val).trim();

const REVISION_GATE_STATUSES = new Set([
  'Revision Requested',
  'Revision Approved',
  'Revision Rejected',
  'Revision Saved',
]);

function parseTimestampMs(dateStr?: string): number {
  if (!dateStr) return 0;
  const parsed = Date.parse(dateStr);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function sortHistoryNewestFirst(
  entries: ApprovalHistoryEntry[] | undefined
): ApprovalHistoryEntry[] {
  if (!entries || entries.length === 0) return [];
  return [...entries].sort((a, b) => {
    const diff = parseTimestampMs(b.date) - parseTimestampMs(a.date);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

export function extractRevisionGateState(pi: CustomerPI): PiRevisionGateState {
  const sorted = sortHistoryNewestFirst(pi.approvalHistory);
  const latestGateIdx = sorted.findIndex((e) => REVISION_GATE_STATUSES.has(e.newStatus));

  if (latestGateIdx === -1) {
    return { status: 'none' };
  }

  const latest = sorted[latestGateIdx];

  if (latest.newStatus === 'Revision Saved') {
    return { status: 'none' };
  }

  // Look back to find the associated Revision Requested entry
  const reqEntry = sorted
    .slice(latestGateIdx)
    .find((e) => e.newStatus === 'Revision Requested');

  if (latest.newStatus === 'Revision Requested') {
    return {
      status: 'pending_approval',
      requestedBy: latest.userName,
      requestedByRole: latest.userRole,
      requestedAt: latest.date,
      requestReason: latest.remarks.replace(/^\[REV_REQ\]\s*/i, '').trim(),
    };
  }

  if (latest.newStatus === 'Revision Approved' && (latest.userRole || '').trim() === 'Super Admin') {
    return {
      status: 'approved_for_edit',
      requestedBy: reqEntry?.userName,
      requestedByRole: reqEntry?.userRole,
      requestedAt: reqEntry?.date,
      requestReason: reqEntry?.remarks.replace(/^\[REV_REQ\]\s*/i, '').trim(),
      approvedBy: latest.userName,
      approvedByRole: latest.userRole,
      approvedAt: latest.date,
      approvalRemarks: latest.remarks.replace(/^\[REV_APPROVED\]\s*/i, '').trim(),
    };
  }

  return {
    status: 'rejected',
    requestedBy: reqEntry?.userName,
    requestedByRole: reqEntry?.userRole,
    requestedAt: reqEntry?.date,
    requestReason: reqEntry?.remarks.replace(/^\[REV_REQ\]\s*/i, '').trim(),
    rejectedBy: latest.userName,
    rejectedAt: latest.date,
    rejectionRemarks: latest.remarks.replace(/^\[REV_REJECTED\]\s*/i, '').trim(),
  };
}

export function extractPiApprovalRequests(
  customerPIs: CustomerPI[],
  supplierPOs: SupplierPO[]
): ErpApprovalRequest[] {
  const requests: ErpApprovalRequest[] = [];

  for (const pi of customerPIs || []) {
    const linkedPOs = (supplierPOs || [])
      .filter(
        (po) =>
          po.status !== 'Cancelled' &&
          (po.piId === pi.id || (norm(pi.piNumber) !== '' && norm(po.piNumber) === norm(pi.piNumber)))
      )
      .map((po) => po.poNumber);
    const poListText = linkedPOs.join(', ');

    const chronological = [...(pi.approvalHistory || [])].sort((a, b) => {
      const diff = parseTimestampMs(a.date) - parseTimestampMs(b.date);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

    let activeReq: ErpApprovalRequest | null = null;
    let lastApprovedReq: ErpApprovalRequest | null = null;

    for (const entry of chronological) {
      if (entry.newStatus === 'Revision Requested') {
        if (activeReq) {
          requests.push(activeReq);
        }
        const reasonText = (entry.remarks || '').replace(/^\[REV_REQ\]\s*/i, '').trim();
        activeReq = {
          id: entry.id,
          requestType: 'PI_REVISION',
          status: 'Pending',
          documentId: pi.id,
          documentRef: pi.piNumber,
          piNumber: pi.piNumber,
          poNumber: poListText || undefined,
          customerName: pi.customerName,
          retailer: pi.retailer,
          title: `PI Revision · ${pi.piNumber}`,
          summary: `${pi.customerName} (${pi.retailer})${
            poListText ? ` · Linked PO(s): ${poListText}` : ''
          } · ${formatCurrencyUsd(pi.grandTotalAmountUsd)}`,
          reason: reasonText || 'Proforma Invoice revision requested after PO issue',
          changes: [
            {
              section: 'PI Status',
              field: 'PI Value & Rev',
              oldValue: `Rev ${pi.revisionNo || 1} (${formatCurrencyUsd(pi.grandTotalAmountUsd)})`,
              newValue: 'Revision Requested (Awaiting Super Admin)',
              highlight: true,
            },
          ],
          requestedBy: entry.userName || 'System User',
          requestedByRole: (entry.userRole as ErpRole) || 'Sales Executive',
          requestedAt: entry.date,
          targetModule: 'customer-pi',
        };
        lastApprovedReq = null;
      } else if (entry.newStatus === 'Revision Approved') {
        const rem = (entry.remarks || '').replace(/^\[REV_APPROVED\]\s*/i, '').trim();
        if (activeReq) {
          activeReq.status = 'Approved';
          activeReq.reviewedBy = entry.userName;
          activeReq.reviewedByRole = entry.userRole as ErpRole | undefined;
          activeReq.reviewedAt = entry.date;
          activeReq.decisionRemarks = rem || 'Approved for 1 revision by Super Admin';
          activeReq.changes = [
            {
              section: 'Decision',
              field: 'PI Revision Gate',
              oldValue: 'PO Locked',
              newValue: 'Approved for Edit (Ready to Save Revision)',
              highlight: true,
            },
          ];
          requests.push(activeReq);
          lastApprovedReq = activeReq;
          activeReq = null;
        }
      } else if (entry.newStatus === 'Revision Rejected') {
        const rem = (entry.remarks || '').replace(/^\[REV_REJECTED\]\s*/i, '').trim();
        if (activeReq) {
          activeReq.status = 'Rejected';
          activeReq.reviewedBy = entry.userName;
          activeReq.reviewedByRole = entry.userRole as ErpRole | undefined;
          activeReq.reviewedAt = entry.date;
          activeReq.decisionRemarks = rem || 'Rejected by Super Admin';
          activeReq.changes = [
            {
              section: 'Decision',
              field: 'PI Revision Gate',
              oldValue: 'Revision Requested',
              newValue: 'Rejected (PO Lock Retained)',
              highlight: true,
            },
          ];
          requests.push(activeReq);
          activeReq = null;
          lastApprovedReq = null;
        }
      } else if (entry.newStatus === 'Revision Saved' && lastApprovedReq) {
        const savedText = (entry.remarks || '').replace(/^\[REV_SAVED\]\s*/i, '').trim();
        const parsedDiffs = parseDiffTextToItems(savedText);
        if (parsedDiffs.length > 0) {
          lastApprovedReq.changes = parsedDiffs.map((d) => ({
            section: d.category,
            field: d.field,
            oldValue: d.oldValue,
            newValue: d.newValue,
            highlight: true,
          }));
        }
        lastApprovedReq.summary = `${lastApprovedReq.summary} · Revision Saved`;
        lastApprovedReq = null;
      }
    }

    if (activeReq) {
      requests.push(activeReq);
    }
  }

  return requests.sort((a, b) => {
    const diff = parseTimestampMs(b.requestedAt) - parseTimestampMs(a.requestedAt);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

export function evaluatePiLifecycleLock(params: {
  pi: CustomerPI;
  supplierPOs: SupplierPO[];
  grnStock: GrnRecord[];
  stockMovements: StockMovement[];
  deliveryChallans: DeliveryChallan[];
}): PiLifecycleLockInfo {
  const { pi, supplierPOs, grnStock, stockMovements, deliveryChallans } = params;
  const piId = pi.id;
  const piNumNorm = norm(pi.piNumber);

  // 1. Linked Active POs (any PO not Cancelled)
  const linkedPOs = supplierPOs
    .filter(
      (po) =>
        po.status !== 'Cancelled' &&
        (po.piId === piId || (piNumNorm !== '' && norm(po.piNumber) === piNumNorm))
    )
    .map((po) => ({ id: po.id, poNumber: po.poNumber, status: po.status }));

  const linkedPoIds = new Set(linkedPOs.map((p) => p.id));
  const linkedPoNumbers = new Set(linkedPOs.map((p) => norm(p.poNumber)));

  // Also include cancelled POs only if a GRN somehow exists against them, or non-rejected GRNs for any PO of this PI
  const allPiPoIds = new Set(
    supplierPOs
      .filter((po) => po.piId === piId || (piNumNorm !== '' && norm(po.piNumber) === piNumNorm))
      .map((po) => po.id)
  );
  const allPiPoNumbers = new Set(
    supplierPOs
      .filter((po) => po.piId === piId || (piNumNorm !== '' && norm(po.piNumber) === piNumNorm))
      .map((po) => norm(po.poNumber))
  );

  // 2. Linked Goods Inventory (GRN Receipts + Stock IN Movements)
  const linkedGRNs = grnStock
    .filter((g) => {
      if (g.verificationStatus === 'Rejected') return false;
      return (
        linkedPoIds.has(g.poId) ||
        allPiPoIds.has(g.poId) ||
        linkedPoNumbers.has(norm(g.poNumber)) ||
        allPiPoNumbers.has(norm(g.poNumber))
      );
    })
    .map((g) => ({
      id: g.id,
      grnNumber: g.grnNumber,
      receiveDate: g.receiveDate,
      status: g.verificationStatus || 'Verified & Posted',
    }));

  const linkedStockInCount = stockMovements.filter(
    (sm) =>
      piNumNorm !== '' &&
      norm(sm.piNumber) === piNumNorm &&
      (sm.inQty > 0 || sm.transactionType === 'GRN Receipt')
  ).length;

  // 3. Linked Delivery Challans
  const linkedChallans = deliveryChallans
    .filter(
      (ch) => ch.piId === piId || (piNumNorm !== '' && norm(ch.piNumber) === piNumNorm)
    )
    .map((ch) => ({
      id: ch.id,
      challanNo: ch.challanNo,
      deliveryDate: ch.deliveryDate,
      podStatus: ch.podStatus,
    }));

  const hasActivePO = linkedPOs.length > 0;
  const hasGoodsInventory = linkedGRNs.length > 0 || linkedStockInCount > 0;
  const hasDelivery = linkedChallans.length > 0;
  const revisionGate = extractRevisionGateState(pi);

  // Priority 1: Delivery Issued -> HARD PERMANENT LOCK
  if (hasDelivery) {
    const chList = linkedChallans.map((c) => c.challanNo).join(', ');
    return {
      level: 'LOCKED_DELIVERED',
      hardLocked: true,
      hasActivePO,
      hasGoodsInventory,
      hasDelivery: true,
      requiresApprovalToEdit: false,
      canEditNow: false,
      canRequestRevision: false,
      canApproveRevision: false,
      canCancel: false,
      canDelete: false,
      linkedPOs,
      linkedGRNs,
      linkedStockInCount,
      linkedChallans,
      revisionGate,
      badgeLabel: `Locked · Delivered (${linkedChallans.length})`,
      badgeTone: 'rose',
      reasonText: `Delivery Challan already issued (${chList}). This PI is permanently locked and cannot be edited, revised, or cancelled.`,
    };
  }

  // Priority 2: Goods Inventory / GRN Received -> HARD PERMANENT LOCK
  if (hasGoodsInventory) {
    const grnList =
      linkedGRNs.length > 0
        ? linkedGRNs.map((g) => g.grnNumber).join(', ')
        : `${linkedStockInCount} Stock Receipt(s)`;
    return {
      level: 'LOCKED_GOODS_RECEIVED',
      hardLocked: true,
      hasActivePO,
      hasGoodsInventory: true,
      hasDelivery: false,
      requiresApprovalToEdit: false,
      canEditNow: false,
      canRequestRevision: false,
      canApproveRevision: false,
      canCancel: false,
      canDelete: false,
      linkedPOs,
      linkedGRNs,
      linkedStockInCount,
      linkedChallans,
      revisionGate,
      badgeLabel: `Locked · Goods Inventory`,
      badgeTone: 'rose',
      reasonText: `Goods Inventory / GRN already posted (${grnList}). This PI is permanently locked and cannot be revised or cancelled.`,
    };
  }

  // Priority 3: Active Supplier PO Issued (No Goods / No Delivery yet) -> APPROVAL REQUIRED
  if (hasActivePO) {
    const poList = linkedPOs.map((p) => p.poNumber).join(', ');

    if (revisionGate.status === 'approved_for_edit') {
      return {
        level: 'PO_REVISION_APPROVED',
        hardLocked: false,
        hasActivePO: true,
        hasGoodsInventory: false,
        hasDelivery: false,
        requiresApprovalToEdit: false,
        canEditNow: true,
        canRequestRevision: false,
        canApproveRevision: false,
        canCancel: false,
        canDelete: false,
        linkedPOs,
        linkedGRNs,
        linkedStockInCount,
        linkedChallans,
        revisionGate,
        badgeLabel: 'Revision Approved · Ready',
        badgeTone: 'emerald',
        reasonText: `Revision approved by Super Admin ${revisionGate.approvedBy || ''} (${formatDateTime(
          revisionGate.approvedAt
        )}) for PO-linked PI (${poList}). Save your revision now; PI will automatically re-lock after saving.`,
      };
    }

    if (revisionGate.status === 'pending_approval') {
      return {
        level: 'PO_REVISION_PENDING',
        hardLocked: false,
        hasActivePO: true,
        hasGoodsInventory: false,
        hasDelivery: false,
        requiresApprovalToEdit: true,
        canEditNow: false,
        canRequestRevision: false,
        canApproveRevision: true,
        canCancel: false,
        canDelete: false,
        linkedPOs,
        linkedGRNs,
        linkedStockInCount,
        linkedChallans,
        revisionGate,
        badgeLabel: 'Super Admin Approval Pending',
        badgeTone: 'blue',
        reasonText: `Active PO exists (${poList}). Revision requested by ${
          revisionGate.requestedBy || 'User'
        } on ${formatDateTime(revisionGate.requestedAt)} — awaiting Super Admin approval only.`,
      };
    }

    return {
      level: 'PO_APPROVAL_REQUIRED',
      hardLocked: false,
      hasActivePO: true,
      hasGoodsInventory: false,
      hasDelivery: false,
      requiresApprovalToEdit: true,
      canEditNow: false,
      canRequestRevision: true,
      canApproveRevision: false,
      canCancel: false,
      canDelete: false,
      linkedPOs,
      linkedGRNs,
      linkedStockInCount,
      linkedChallans,
      revisionGate,
      badgeLabel: `PO Issued · Super Admin Req.`,
      badgeTone: 'amber',
      reasonText: `Supplier PO already issued (${poList}). No changes or revisions are allowed without Super Admin revision approval first.`,
    };
  }

  // Priority 4: Unlocked (No PO, No Goods Inventory, No Delivery)
  return {
    level: 'UNLOCKED',
    hardLocked: false,
    hasActivePO: false,
    hasGoodsInventory: false,
    hasDelivery: false,
    requiresApprovalToEdit: false,
    canEditNow: true,
    canRequestRevision: false,
    canApproveRevision: false,
    canCancel: pi.status !== 'Cancelled' && pi.status !== 'Completed',
    canDelete: true,
    linkedPOs,
    linkedGRNs,
    linkedStockInCount,
    linkedChallans,
    revisionGate,
    badgeLabel: 'Open / Editable',
    badgeTone: 'slate',
    reasonText: 'No Supplier PO, Goods Inventory, or Delivery exists yet. Edits are tracked in PI History.',
  };
}

function lineLabel(l: CustomerPILine, idx?: number): string {
  const parts = [l.productCode || `Line #${(idx ?? 0) + 1}`];
  const variant = [l.color, l.sizeMark].filter(Boolean).join('/');
  if (variant) parts.push(`(${variant})`);
  return parts.join(' ');
}

export function computePiChangeDiff(prev: CustomerPI, next: CustomerPI): PiChangeDiffResult {
  const changes: PiChangeDiffItem[] = [];
  let hasCommercialChanges = false;

  const checkField = (
    label: string,
    oldVal: unknown,
    newVal: unknown,
    opts?: { isDate?: boolean; isMoney?: boolean; isStatus?: boolean; commercial?: boolean }
  ) => {
    const a = cleanStr(oldVal as string | number | null | undefined);
    const b = cleanStr(newVal as string | number | null | undefined);
    if (opts?.isMoney) {
      const na = Number(oldVal || 0);
      const nb = Number(newVal || 0);
      if (Math.abs(na - nb) < 0.0001) return;
      if (opts.commercial !== false) hasCommercialChanges = true;
      changes.push({
        category: 'Header',
        field: label,
        oldValue: formatCurrencyUsd(na),
        newValue: formatCurrencyUsd(nb),
      });
      return;
    }
    if (a === b) return;
    if (opts?.commercial !== false) hasCommercialChanges = true;
    changes.push({
      category: opts?.isStatus ? 'Status' : 'Header',
      field: label,
      oldValue: opts?.isDate ? (a ? formatDate(a) : '—') : a || '—',
      newValue: opts?.isDate ? (b ? formatDate(b) : '—') : b || '—',
    });
  };

  checkField('PI Number', prev.piNumber, next.piNumber);
  checkField('PI Date', prev.piDate, next.piDate, { isDate: true });
  checkField('Invoice To', prev.customerName, next.customerName);
  checkField('Delivery To', prev.deliveryToName || prev.customerName, next.deliveryToName || next.customerName);
  checkField('Delivery Address', prev.customerDeliveryAddress, next.customerDeliveryAddress);
  checkField('Retailer / Buyer', prev.retailer, next.retailer);
  checkField('Customer Order Ref', prev.customerOrderRef, next.customerOrderRef);
  checkField('Payment Terms', prev.paymentTerms, next.paymentTerms);
  checkField('Shipping Term', prev.shippingTerm, next.shippingTerm);
  checkField('Shipping Mode', prev.shippingMode, next.shippingMode);
  checkField('Lead Time (Days)', prev.leadTimeDays ?? '', next.leadTimeDays ?? '');
  checkField('Est. Completion', prev.estCompletionDate, next.estCompletionDate, { isDate: true });
  checkField('Salesperson', prev.salesperson, next.salesperson);
  checkField('Document Cost', prev.documentCost || 0, next.documentCost || 0, { isMoney: true });
  checkField('Transport Cost', prev.transportCost || 0, next.transportCost || 0, { isMoney: true });
  checkField('Freight Cost', prev.freightCost || 0, next.freightCost || 0, { isMoney: true });
  checkField('Global Discount', prev.globalDiscountUsd || 0, next.globalDiscountUsd || 0, {
    isMoney: true,
  });
  checkField('Remarks', prev.remarks || '', next.remarks || '');
  checkField('Status', prev.status, next.status, { isStatus: true, commercial: false });

  // Line-by-line comparison by line ID
  const prevLinesMap = new Map<string, CustomerPILine>();
  (prev.lines || []).forEach((l) => prevLinesMap.set(l.id, l));
  const nextLinesMap = new Map<string, CustomerPILine>();
  (next.lines || []).forEach((l) => nextLinesMap.set(l.id, l));

  // Removed lines
  (prev.lines || []).forEach((oldLine, idx) => {
    if (!nextLinesMap.has(oldLine.id)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Removed',
        field: lineLabel(oldLine, idx),
        oldValue: `Qty ${formatNumber(oldLine.qty)} @ $${oldLine.unitPriceUsd.toFixed(4)} (${formatCurrencyUsd(oldLine.lineTotalUsd)})`,
        newValue: 'Removed',
      });
    }
  });

  // Added or Modified lines
  (next.lines || []).forEach((newLine, idx) => {
    const oldLine = prevLinesMap.get(newLine.id);
    if (!oldLine) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Added',
        field: lineLabel(newLine, idx),
        oldValue: '—',
        newValue: `Qty ${formatNumber(newLine.qty)} @ $${newLine.unitPriceUsd.toFixed(4)} (${formatCurrencyUsd(newLine.lineTotalUsd)})`,
      });
      return;
    }

    const prefix = lineLabel(newLine, idx);

    if (cleanStr(oldLine.productCode) !== cleanStr(newLine.productCode)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Product Code`,
        oldValue: oldLine.productCode || '—',
        newValue: newLine.productCode || '—',
      });
    }
    if (cleanStr(oldLine.customerOrderRef) !== cleanStr(newLine.customerOrderRef)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Order Ref`,
        oldValue: oldLine.customerOrderRef || '—',
        newValue: newLine.customerOrderRef || '—',
      });
    }
    if (cleanStr(oldLine.color) !== cleanStr(newLine.color)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Colour`,
        oldValue: oldLine.color || '—',
        newValue: newLine.color || '—',
      });
    }
    if (cleanStr(oldLine.sizeMark) !== cleanStr(newLine.sizeMark)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Size Mark`,
        oldValue: oldLine.sizeMark || '—',
        newValue: newLine.sizeMark || '—',
      });
    }
    if (cleanStr(oldLine.barcodeNo) !== cleanStr(newLine.barcodeNo)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Barcode`,
        oldValue: oldLine.barcodeNo || '—',
        newValue: newLine.barcodeNo || '—',
      });
    }
    if ((oldLine.qty || 0) !== (newLine.qty || 0)) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Qty`,
        oldValue: `${formatNumber(oldLine.qty)} Pcs`,
        newValue: `${formatNumber(newLine.qty)} Pcs`,
      });
    }
    if (Math.abs((oldLine.unitPriceUsd || 0) - (newLine.unitPriceUsd || 0)) > 0.000001) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Sell Price`,
        oldValue: `$${(oldLine.unitPriceUsd || 0).toFixed(5)}`,
        newValue: `$${(newLine.unitPriceUsd || 0).toFixed(5)}`,
      });
    }
    if (Math.abs((oldLine.discountPct || 0) - (newLine.discountPct || 0)) > 0.001) {
      hasCommercialChanges = true;
      changes.push({
        category: 'Line Modified',
        field: `${prefix} · Disc %`,
        oldValue: `${oldLine.discountPct || 0}%`,
        newValue: `${newLine.discountPct || 0}%`,
      });
    }
  });

  // Grand Totals Summary
  if ((prev.grandTotalQty || 0) !== (next.grandTotalQty || 0)) {
    changes.push({
      category: 'Totals',
      field: 'Total Qty',
      oldValue: `${formatNumber(prev.grandTotalQty)} Pcs`,
      newValue: `${formatNumber(next.grandTotalQty)} Pcs`,
    });
  }
  if (Math.abs((prev.grandTotalAmountUsd || 0) - (next.grandTotalAmountUsd || 0)) > 0.005) {
    changes.push({
      category: 'Totals',
      field: 'Grand Total',
      oldValue: formatCurrencyUsd(prev.grandTotalAmountUsd),
      newValue: formatCurrencyUsd(next.grandTotalAmountUsd),
    });
  }

  const formattedSegments = changes.map(
    (c) => `${c.field}: ${c.oldValue} -> ${c.newValue}`
  );
  const fullDetails =
    changes.length > 0
      ? `CHANGES(${changes.length}) | ${changes
          .map((c) => `[${c.category}] ${c.field}: ${c.oldValue} -> ${c.newValue}`)
          .join(' || ')}`
      : 'No field changes detected';

  let compactSummary = formattedSegments.join(' | ');
  if (compactSummary.length > 460) {
    compactSummary = `${compactSummary.slice(0, 445)}... (+${changes.length} changes)`;
  }

  return {
    hasChanges: changes.length > 0,
    hasCommercialChanges,
    changes,
    compactSummary: compactSummary || 'PI updated',
    fullDetails,
  };
}

const DIFF_SEGMENT_REGEX = /^\[([^\]]+)\]\s*(.+?):\s*(.+?)\s*->\s*(.+)$/;
const SIMPLE_SEGMENT_REGEX = /^(.+?):\s*(.+?)\s*->\s*(.+)$/;

export function parseDiffTextToItems(text: string): PiChangeDiffItem[] {
  if (!text) return [];
  const cleaned = text.replace(/^CHANGES\(\d+\)\s*\|\s*/i, '').trim();
  const separator = cleaned.includes(' || ') ? ' || ' : ' | ';
  const parts = cleaned
    .split(separator)
    .map((p) => p.trim())
    .filter(Boolean);

  const items: PiChangeDiffItem[] = [];
  for (const part of parts) {
    const m = part.match(DIFF_SEGMENT_REGEX);
    if (m) {
      const cat = m[1] as PiChangeDiffItem['category'];
      const validCat: PiChangeDiffItem['category'] =
        cat === 'Header' ||
        cat === 'Line Added' ||
        cat === 'Line Removed' ||
        cat === 'Line Modified' ||
        cat === 'Status' ||
        cat === 'Totals'
          ? cat
          : 'Header';
      items.push({
        category: validCat,
        field: m[2].trim(),
        oldValue: m[3].trim(),
        newValue: m[4].trim(),
      });
      continue;
    }
    const sm = part.match(SIMPLE_SEGMENT_REGEX);
    if (sm) {
      items.push({
        category: 'Header',
        field: sm[1].trim(),
        oldValue: sm[2].trim(),
        newValue: sm[3].trim(),
      });
    }
  }
  return items;
}

export function buildUnifiedPiHistory(
  pi: CustomerPI,
  auditLogs: AuditLogEntry[]
): PiHistoryTimelineItem[] {
  const items: PiHistoryTimelineItem[] = [];
  const piAuditLogs = (auditLogs || []).filter(
    (log) =>
      norm(log.documentRef) === norm(pi.piNumber) &&
      (log.module === 'Customer PI' || log.module === 'Proforma Invoice')
  );

  // Match an audit log near a timestamp (within 15 seconds) to enrich truncated 500-char SQL remarks with full NVARCHAR(MAX) diffs
  const usedAuditIds = new Set<string>();
  const findMatchingAudit = (isoDate: string): AuditLogEntry | undefined => {
    const targetMs = parseTimestampMs(isoDate);
    if (!targetMs) return undefined;
    const match = piAuditLogs.find(
      (a) => !usedAuditIds.has(a.id) && Math.abs(parseTimestampMs(a.timestamp) - targetMs) <= 15000
    );
    if (match) usedAuditIds.add(match.id);
    return match;
  };

  for (const entry of pi.approvalHistory || []) {
    const auditMatch = findMatchingAudit(entry.date);
    const rawRemarks = entry.remarks || '';
    const enrichedDiffSource =
      auditMatch && auditMatch.details.includes('CHANGES(')
        ? auditMatch.details
        : rawRemarks;
    const parsedChanges = parseDiffTextToItems(enrichedDiffSource);

    let actionType: PiHistoryTimelineItem['actionType'] = 'STATUS_CHANGE';
    let actionLabel = `${entry.previousStatus} → ${entry.newStatus}`;

    if (entry.previousStatus === 'New') {
      actionType = 'CREATED';
      actionLabel = 'PI Created';
    } else if (entry.newStatus === 'Revision Requested') {
      actionType = 'REVISION_REQUESTED';
      actionLabel = 'Revision Approval Requested';
    } else if (entry.newStatus === 'Revision Approved') {
      actionType = 'REVISION_APPROVED';
      actionLabel = 'Revision Approved (Unlocked)';
    } else if (entry.newStatus === 'Revision Rejected') {
      actionType = 'REVISION_REJECTED';
      actionLabel = 'Revision Request Rejected';
    } else if (entry.newStatus === 'Revision Saved' || rawRemarks.startsWith('[REV_SAVED]')) {
      actionType = 'REVISED';
      actionLabel = 'PI Revised & Saved';
    } else if (entry.newStatus === 'Cancelled') {
      actionType = 'CANCELLED';
      actionLabel = 'PI Cancelled';
    } else if (
      entry.newStatus === 'Edited' ||
      rawRemarks.startsWith('[PI_EDIT]') ||
      parsedChanges.length > 0
    ) {
      actionType = 'EDITED';
      actionLabel = 'PI Edited';
    }

    const revMatch = rawRemarks.match(/Rev\s+(\d+)/i);
    const cleanSummary = rawRemarks
      .replace(/^\[(REV_REQ|REV_APPROVED|REV_REJECTED|REV_SAVED|PI_EDIT)\]\s*/i, '')
      .trim();

    items.push({
      id: entry.id,
      timestamp: entry.date,
      userName: entry.userName || 'System User',
      userRole: entry.userRole || 'ERP User',
      actionType,
      actionLabel,
      revisionNo: revMatch ? Number(revMatch[1]) : undefined,
      previousStatus: entry.previousStatus,
      newStatus: entry.newStatus,
      summary: cleanSummary || actionLabel,
      changes: parsedChanges,
    });
  }

  // Add any Revision Ledger entries not already represented by a nearby approvalHistory entry
  for (const rev of pi.revisions || []) {
    const revMs = parseTimestampMs(rev.date);
    const alreadyCovered = items.some(
      (it) =>
        (it.revisionNo === rev.revisionNo &&
          (it.actionType === 'REVISED' || it.actionType === 'EDITED')) ||
        (revMs > 0 && Math.abs(parseTimestampMs(it.timestamp) - revMs) <= 15000)
    );
    if (!alreadyCovered) {
      const parsedChanges = parseDiffTextToItems(rev.summary);
      items.push({
        id: `rev-${rev.revisionNo}-${rev.date}`,
        timestamp: rev.date,
        userName: rev.changedBy || 'System User',
        userRole: 'Revision Log',
        actionType: 'REVISED',
        actionLabel: `Revision ${rev.revisionNo}`,
        revisionNo: rev.revisionNo,
        summary: rev.summary,
        changes: parsedChanges,
        previousAmountUsd: rev.previousAmountUsd,
      });
    }
  }

  // Add any remaining unmatched auditLogs for this PI
  for (const log of piAuditLogs) {
    if (usedAuditIds.has(log.id)) continue;
    const parsedChanges = parseDiffTextToItems(log.details);
    items.push({
      id: log.id,
      timestamp: log.timestamp,
      userName: log.userName,
      userRole: log.userRole,
      actionType:
        log.action === 'CREATE_PI'
          ? 'CREATED'
          : log.action.includes('REVIS')
          ? 'REVISED'
          : 'EDITED',
      actionLabel: log.action.replace(/_/g, ' '),
      summary: log.details,
      changes: parsedChanges,
    });
  }

  // Sort newest first
  return items.sort((a, b) => {
    const diff = parseTimestampMs(b.timestamp) - parseTimestampMs(a.timestamp);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

export function exportPiHistoryToCsv(
  pi: CustomerPI,
  timeline: PiHistoryTimelineItem[],
  revisions: PIRevisionEntry[]
): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const headers = [
    'PI Number',
    'Date & Time (dd-mm-yyyy HH:mm)',
    'Action',
    'Rev No',
    'Changed By',
    'Role',
    'Status Transition',
    'Changed Fields / Details',
  ];

  const rows: string[][] = timeline.map((t) => [
    pi.piNumber,
    formatDateTime(t.timestamp),
    t.actionLabel,
    t.revisionNo ? `Rev ${t.revisionNo}` : `Rev ${pi.revisionNo || 1}`,
    t.userName,
    t.userRole,
    t.previousStatus && t.newStatus ? `${t.previousStatus} -> ${t.newStatus}` : '—',
    t.changes.length > 0
      ? t.changes.map((c) => `${c.field}: ${c.oldValue} -> ${c.newValue}`).join('; ')
      : t.summary,
  ]);

  if (rows.length === 0 && revisions.length > 0) {
    for (const r of revisions) {
      rows.push([
        pi.piNumber,
        formatDateTime(r.date),
        `Revision ${r.revisionNo}`,
        `Rev ${r.revisionNo}`,
        r.changedBy,
        'Revision Log',
        '—',
        r.summary,
      ]);
    }
  }

  const csvContent =
    '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PI_History_${pi.piNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
