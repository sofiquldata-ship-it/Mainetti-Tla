import React, { useMemo } from 'react';
import { Download, History, ShieldCheck, X } from 'lucide-react';
import { AuditLogEntry, SupplierPO } from '../../types/erp';
import { formatCurrencyUsd, formatDate } from '../../utils/calculations';
import {
  PendingPoChangeProposal,
  PoHistoryTimelineItem,
  buildPoHistory,
  exportPoHistoryToCsv,
  getPendingPoChangeProposal,
} from '../../utils/poChangeGuard';
import { ChangeHistoryMatrixTable, HistoryEventTone, HistoryMatrixEvent } from '../history/ChangeHistoryMatrixTable';

interface POHistoryModalProps {
  po: SupplierPO | null;
  auditLogs: AuditLogEntry[];
  canApprove?: boolean;
  onClose: () => void;
  onReviewPending?: (po: SupplierPO, proposal: PendingPoChangeProposal) => void;
}

function mapPoTone(actionType: PoHistoryTimelineItem['actionType']): HistoryEventTone {
  switch (actionType) {
    case 'CREATED':
    case 'CHANGE_APPROVED':
      return 'success';
    case 'CHANGE_REQUESTED':
      return 'warning';
    case 'CHANGE_REJECTED':
      return 'danger';
    case 'EDITED':
    case 'AMENDED':
    case 'STATUS_CHANGE':
      return 'indigo';
    default:
      return 'neutral';
  }
}

export const POHistoryModal: React.FC<POHistoryModalProps> = ({
  po,
  auditLogs,
  canApprove,
  onClose,
  onReviewPending,
}) => {
  const timeline = useMemo(() => {
    if (!po) return [];
    return buildPoHistory(po, auditLogs);
  }, [po, auditLogs]);

  const pendingProposal = useMemo(() => {
    if (!po) return null;
    return getPendingPoChangeProposal(po.id, auditLogs);
  }, [po, auditLogs]);

  const matrixEvents = useMemo<HistoryMatrixEvent[]>(() => {
    return timeline.map((ev) => ({
      id: ev.id,
      timestamp: ev.timestamp,
      userName: ev.userName,
      userRole: ev.userRole,
      actionLabel: ev.actionLabel,
      tone: mapPoTone(ev.actionType),
      note: ev.note,
      changes: ev.changes.map((c) => ({
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        highlight: c.isCommercial,
      })),
      summaryFallback: ev.summaryFallback,
    }));
  }, [timeline]);

  if (!po) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#9E1B32] text-white shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 shrink-0" />
              <h2 className="text-sm font-bold truncate">PO Change History — {po.poNumber}</h2>
            </div>
            <p className="text-[11px] text-white/85 truncate mt-0.5">
              {po.supplierName} · PI {po.piNumber} · {formatDate(po.poDate)} · {po.status} ·{' '}
              {formatCurrencyUsd(po.totalAmountUsd)}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportPoHistoryToCsv(po, timeline)}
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
            <div className="rounded-lg border border-[#F59E0B] bg-[#FFFBEB] px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#78350F]">
                Pending Super Admin Approval · {pendingProposal.requestedBy}
              </span>
              <button
                type="button"
                onClick={() => onReviewPending(po, pendingProposal)}
                className="inline-flex items-center gap-1 rounded bg-[#D97706] hover:bg-[#B45309] px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Review</span>
              </button>
            </div>
          )}

          <ChangeHistoryMatrixTable
            events={matrixEvents}
            emptyMessage="No change history recorded yet for this Purchase Order."
            searchPlaceholder="Filter PO field, SKU, value, user..."
          />
        </div>
      </div>
    </div>
  );
};
