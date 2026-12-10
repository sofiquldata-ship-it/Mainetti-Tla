import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  History,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AuditLogEntry, PriceBookItem, SupplierPO } from '../../types/erp';
import { formatDateTime } from '../../utils/calculations';
import {
  PendingPriceChangeProposal,
  PriceBookChangeDiffItem,
  PriceBookHistoryTimelineItem,
  buildPriceBookHistory,
  computePriceBookChangeDiff,
  exportPriceBookHistoryToCsv,
  getLinkedPoIsolationSummary,
  getPendingPriceChangeProposal,
} from '../../utils/priceBookAuditGuard';
import {
  ChangeHistoryMatrixTable,
  HistoryEventTone,
  HistoryMatrixEvent,
} from '../history/ChangeHistoryMatrixTable';

function mapPbTone(eventType: PriceBookHistoryTimelineItem['eventType']): HistoryEventTone {
  switch (eventType) {
    case 'PRICE_CHANGE_APPROVED':
      return 'success';
    case 'PRICE_CHANGE_REQUESTED':
      return 'warning';
    case 'PRICE_CHANGE_REJECTED':
    case 'DELETED':
      return 'danger';
    case 'CREATED':
    case 'UPDATED':
      return 'indigo';
    default:
      return 'neutral';
  }
}

function shortPbActionLabel(ev: PriceBookHistoryTimelineItem['eventType']): string {
  switch (ev) {
    case 'CREATED':
      return 'Created';
    case 'UPDATED':
      return 'Updated';
    case 'PRICE_CHANGE_REQUESTED':
      return 'Requested';
    case 'PRICE_CHANGE_APPROVED':
      return 'Approved';
    case 'PRICE_CHANGE_REJECTED':
      return 'Rejected';
    case 'DELETED':
      return 'Deleted';
  }
}

// ============================================================================
// 1. PRICE BOOK CLEAN MATRIX CHANGE HISTORY MODAL
// ============================================================================
interface PriceBookHistoryModalProps {
  item: PriceBookItem | null;
  auditLogs: AuditLogEntry[];
  supplierPOs: SupplierPO[];
  canApprove: boolean;
  onClose: () => void;
  onReviewPending?: (item: PriceBookItem, proposal: PendingPriceChangeProposal) => void;
}

export const PriceBookHistoryModal: React.FC<PriceBookHistoryModalProps> = ({
  item,
  auditLogs,
  canApprove,
  onClose,
  onReviewPending,
}) => {
  const timeline = useMemo(() => {
    if (!item) return [];
    return buildPriceBookHistory(item, auditLogs);
  }, [item, auditLogs]);

  const pendingProposal = useMemo(() => {
    if (!item) return null;
    return getPendingPriceChangeProposal(item.id, auditLogs);
  }, [item, auditLogs]);

  const matrixEvents = useMemo<HistoryMatrixEvent[]>(() => {
    return timeline.map((ev) => ({
      id: ev.id,
      timestamp: ev.timestamp,
      userName: ev.userName,
      userRole: ev.userRole,
      actionLabel: shortPbActionLabel(ev.eventType),
      tone: mapPbTone(ev.eventType),
      note: ev.reasonOrRemarks,
      changes: ev.changes.map((c) => ({
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        highlight: c.isPriceSensitive,
      })),
      summaryFallback: ev.summary,
    }));
  }, [timeline]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#9E1B32] text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight truncate">
                Price Book History — {item.productCode}
              </h2>
              <p className="text-[11px] text-white/85 truncate">
                {item.supplierName} · {item.retailer} · Net PO: ${item.netPoUnitPriceUsd.toFixed(5)} · Sell: $
                {item.sellingPriceUsd.toFixed(5)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportPriceBookHistoryToCsv(item, timeline)}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
          {pendingProposal && canApprove && onReviewPending && (
            <div className="rounded-lg border border-[#F59E0B] bg-[#FFFBEB] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#78350F]">
                Pending: ${item.netPoUnitPriceUsd.toFixed(5)} → $
                {pendingProposal.proposedItem.netPoUnitPriceUsd.toFixed(5)} ({pendingProposal.requestedBy})
              </span>
              <button
                type="button"
                onClick={() => onReviewPending(item, pendingProposal)}
                className="inline-flex items-center gap-1 rounded-md bg-[#D97706] hover:bg-[#B45309] px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Review</span>
              </button>
            </div>
          )}

          <ChangeHistoryMatrixTable
            events={matrixEvents}
            emptyMessage="No change history recorded yet for this Price Book item."
            searchPlaceholder="Filter field, price, user..."
          />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. PRICE CHANGE APPROVAL REQUEST MODAL (TRIGGERED WHEN USER EDITS PRICE)
// ============================================================================
interface PriceChangeRequestModalProps {
  existingItem: PriceBookItem | null;
  proposedItem: PriceBookItem | null;
  supplierPOs: SupplierPO[];
  onClose: () => void;
  onSubmitRequest: (reason: string, targetPoNumber?: string) => void;
}

export const PriceChangeRequestModal: React.FC<PriceChangeRequestModalProps> = ({
  existingItem,
  proposedItem,
  supplierPOs,
  onClose,
  onSubmitRequest,
}) => {
  const [reason, setReason] = useState('');
  const [targetPoNumber, setTargetPoNumber] = useState('');
  const [error, setError] = useState('');

  const diff = useMemo(() => {
    if (!existingItem || !proposedItem) return null;
    return computePriceBookChangeDiff(existingItem, proposedItem);
  }, [existingItem, proposedItem]);

  const poIsolation = useMemo(() => {
    if (!existingItem) return null;
    return getLinkedPoIsolationSummary(existingItem, supplierPOs);
  }, [existingItem, supplierPOs]);

  if (!existingItem || !proposedItem || !diff) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = reason.trim();
    if (clean.length < 3) {
      setError('Please enter a clear reason for changing the price (min 3 characters).');
      return;
    }
    setError('');
    onSubmitRequest(clean, targetPoNumber.trim() || undefined);
    setReason('');
    setTargetPoNumber('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#B45309] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold">
                Approval Required — Supplier Price Change Request
              </h2>
              <p className="text-[11px] text-white/90">
                {existingItem.productCode} · {existingItem.supplierName} ({existingItem.retailer})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#78350F] space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-[#D97706] shrink-0" />
              Direct price change is locked until approved by Super Admin (no other role can approve).
            </p>
            <p className="text-[11px]">
              Your current live price (<strong className="font-mono-tabular">${existingItem.netPoUnitPriceUsd.toFixed(5)}</strong>) will remain unchanged until approved. Once approved, the new price will apply{' '}
              <strong>ONLY to NEW POs</strong>
              {poIsolation && poIsolation.totalLinkedPOs > 0
                ? ` — ${poIsolation.totalLinkedPOs} existing/completed PO(s) will NOT be affected.`
                : ' — existing or completed POs will never be affected.'}
            </p>
          </div>

          {/* Comparison Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase text-[#64748B]">Current Live Price</p>
              <p className="mt-1 font-mono-tabular text-base font-bold text-[#334155]">
                Net PO: ${existingItem.netPoUnitPriceUsd.toFixed(5)}
              </p>
              <p className="text-[11px] font-mono-tabular text-[#64748B]">
                Net ৳{existingItem.netBuyingPriceBdt.toFixed(4)} · Selling $
                {existingItem.sellingPriceUsd.toFixed(5)}
              </p>
            </div>
            <div className="rounded-lg border border-[#F59E0B] bg-[#FFFBEB] p-3">
              <p className="text-[10px] font-bold uppercase text-[#B45309]">Proposed New Price</p>
              <p className="mt-1 font-mono-tabular text-base font-bold text-[#9E1B32] flex items-center gap-1.5">
                <ArrowRight className="h-4 w-4 shrink-0" />
                Net PO: ${proposedItem.netPoUnitPriceUsd.toFixed(5)}
              </p>
              <p className="text-[11px] font-mono-tabular text-[#92400E]">
                Net ৳{proposedItem.netBuyingPriceBdt.toFixed(4)} · Selling $
                {proposedItem.sellingPriceUsd.toFixed(5)}
              </p>
            </div>
          </div>

          {/* Detailed Changes Table */}
          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] max-h-56 overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-[#F1F5F9]">
                <tr className="text-[10px] uppercase text-[#475569]">
                  <th className="py-1.5 px-2.5 text-left">Section</th>
                  <th className="py-1.5 px-2.5 text-left">Field</th>
                  <th className="py-1.5 px-2.5 text-left">Current</th>
                  <th className="py-1.5 px-2.5 text-left">Proposed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {diff.changes.map((c: PriceBookChangeDiffItem, i: number) => (
                  <tr key={i} className={c.isPriceSensitive ? 'bg-[#FFFBEB]/50' : ''}>
                    <td className="py-1.5 px-2.5 text-[11px] text-[#64748B]">{c.section}</td>
                    <td className="py-1.5 px-2.5 font-semibold text-[#0F172A]">{c.field}</td>
                    <td className="py-1.5 px-2.5 font-mono-tabular text-[#64748B]">{c.oldValue}</td>
                    <td className="py-1.5 px-2.5 font-mono-tabular font-bold text-[#9E1B32]">
                      {c.newValue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Optional Specific PO Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Mention Specific PO No. (Optional)
              </label>
              <select
                value={targetPoNumber}
                onChange={(e) => setTargetPoNumber(e.target.value)}
                className="w-full h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus:border-[#B45309] focus:outline-none"
              >
                <option value="">-- New POs Only (Standard Price Book Update) --</option>
                {(supplierPOs || [])
                  .filter((p) => p.status !== 'Cancelled')
                  .map((p) => (
                    <option key={p.id} value={p.poNumber}>
                      {p.poNumber} · {p.supplierName} ({p.status})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Or Type PO Ref Note
              </label>
              <input
                type="text"
                value={targetPoNumber}
                onChange={(e) => setTargetPoNumber(e.target.value)}
                placeholder="e.g. PO-2026-0014"
                className="w-full h-9 rounded-md border border-[#CBD5E1] px-2.5 text-xs font-mono-tabular text-[#0F172A] focus:border-[#B45309] focus:outline-none"
              />
            </div>
          </div>

          {/* Reason Input */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">
              Reason for Price Change *
            </label>
            <textarea
              autoFocus
              required
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., Supplier revised raw material yarn cost effective Nov 2026 (new quote ref #Q-441)..."
              className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:border-[#B45309] focus:outline-none"
            />
            {error && <p className="mt-1 text-xs font-semibold text-[#DC2626]">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#B45309] hover:bg-[#92400E] px-4 py-1.5 text-xs font-semibold text-white"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Submit Price Change for Approval</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 3. APPROVER DECISION MODAL (APPROVE OR REJECT PENDING PRICE CHANGE)
// ============================================================================
interface PriceChangeDecisionModalProps {
  item: PriceBookItem | null;
  proposal: PendingPriceChangeProposal | null;
  supplierPOs: SupplierPO[];
  onClose: () => void;
  onApprove: (remarks: string) => void;
  onReject: (remarks: string) => void;
}

export const PriceChangeDecisionModal: React.FC<PriceChangeDecisionModalProps> = ({
  item,
  proposal,
  supplierPOs,
  onClose,
  onApprove,
  onReject,
}) => {
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');

  const poIsolation = useMemo(() => {
    if (!item) return null;
    return getLinkedPoIsolationSummary(item, supplierPOs);
  }, [item, supplierPOs]);

  if (!item || !proposal) return null;

  const handleApproveClick = () => {
    setError('');
    onApprove(remarks.trim());
    setRemarks('');
  };

  const handleRejectClick = () => {
    if (remarks.trim().length < 3) {
      setError('Please enter a rejection reason/remark before rejecting.');
      return;
    }
    setError('');
    onReject(remarks.trim());
    setRemarks('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#065F46] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold">
                Super Admin Approval — Supplier Price Change ({item.productCode})
              </h2>
              <p className="text-[11px] text-white/85">
                {item.supplierName} · Retailer: {item.retailer}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Request Meta */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#0F172A]">
                Requested By: {proposal.requestedBy}{' '}
                <span className="font-normal text-[#64748B]">({proposal.requestedByRole})</span>
              </span>
              <span className="font-mono-tabular text-[11px] font-semibold text-[#475569]">
                {formatDateTime(proposal.requestedAt)}
              </span>
            </div>
            <p className="text-[#334155]">
              <span className="font-semibold">Reason:</span> {proposal.reason}
            </p>
          </div>

          {/* Old PO Protection Box */}
          {poIsolation && (
            <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-xs text-[#1E3A8A] flex items-start gap-2">
              <Lock className="h-4 w-4 text-[#1D4ED8] mt-0.5 shrink-0" />
              <div>
                <p className="font-bold">New POs Only — Existing/Completed POs Are Protected</p>
                <p className="text-[11px] text-[#1E40AF]">
                  Approving this change updates the Supplier Price Book for <strong>NEW POs only</strong>.{' '}
                  {poIsolation.totalLinkedPOs > 0
                    ? `${poIsolation.totalLinkedPOs} existing PO(s) (${poIsolation.completedOrReceivedPOs} completed/received, ${poIsolation.openIssuedPOs} open) will remain locked at their original PO rate.`
                    : 'No previously issued or completed POs will be modified.'}
                </p>
              </div>
            </div>
          )}

          {/* Side-by-side price cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase text-[#64748B]">Current Active Rate</p>
              <p className="mt-1 font-mono-tabular text-base font-bold text-[#334155]">
                Net PO: ${item.netPoUnitPriceUsd.toFixed(5)}
              </p>
              <p className="text-[11px] font-mono-tabular text-[#64748B]">
                Entered: {item.inputCurrency === 'USD' ? '$' : '৳'}
                {item.buyingPriceInVatTds.toFixed(4)} ({item.taxMode}) · Selling: $
                {item.sellingPriceUsd.toFixed(5)}
              </p>
            </div>
            <div className="rounded-lg border border-[#6EE7B7] bg-[#ECFDF5] p-3">
              <p className="text-[10px] font-bold uppercase text-[#065F46]">
                Proposed Rate (If Approved)
              </p>
              <p className="mt-1 font-mono-tabular text-base font-bold text-[#065F46]">
                Net PO: ${proposal.proposedItem.netPoUnitPriceUsd.toFixed(5)}
              </p>
              <p className="text-[11px] font-mono-tabular text-[#047857]">
                Entered: {proposal.proposedItem.inputCurrency === 'USD' ? '$' : '৳'}
                {proposal.proposedItem.buyingPriceInVatTds.toFixed(4)} (
                {proposal.proposedItem.taxMode}) · Selling: $
                {proposal.proposedItem.sellingPriceUsd.toFixed(5)}
              </p>
            </div>
          </div>

          {/* Diff Table */}
          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] max-h-52 overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-[#F1F5F9]">
                <tr className="text-[10px] uppercase text-[#475569]">
                  <th className="py-1.5 px-2.5 text-left">Section</th>
                  <th className="py-1.5 px-2.5 text-left">Field</th>
                  <th className="py-1.5 px-2.5 text-left">Previous Value</th>
                  <th className="py-1.5 px-2.5 text-left">Proposed Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {proposal.changes.map((c, idx) => (
                  <tr key={idx} className={c.isPriceSensitive ? 'bg-[#ECFDF5]/40' : ''}>
                    <td className="py-1.5 px-2.5 text-[11px] text-[#64748B]">{c.section}</td>
                    <td className="py-1.5 px-2.5 font-semibold text-[#0F172A]">{c.field}</td>
                    <td className="py-1.5 px-2.5 font-mono-tabular text-[#64748B]">{c.oldValue}</td>
                    <td className="py-1.5 px-2.5 font-mono-tabular font-bold text-[#065F46]">
                      {c.newValue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Super Admin Remarks */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">
              Super Admin Remarks (optional for Approve, required for Reject)
            </label>
            <textarea
              autoFocus
              rows={2}
              value={remarks}
              onChange={(e) => {
                setRemarks(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., Verified updated supplier quotation; approved for upcoming POs..."
              className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:border-[#065F46] focus:outline-none"
            />
            {error && <p className="mt-1 text-xs font-semibold text-[#DC2626]">{error}</p>}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRejectClick}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Reject & Keep Old Price</span>
            </button>
            <button
              type="button"
              onClick={handleApproveClick}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#059669] hover:bg-[#047857] px-4 py-1.5 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Approve & Apply (New POs Only)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
