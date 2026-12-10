import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import { AuditLogEntry, CustomerPI } from '../../types/erp';
import { formatCurrencyUsd, formatDate, formatDateTime, formatNumber } from '../../utils/calculations';
import {
  PiHistoryTimelineItem,
  PiLifecycleLockInfo,
  buildUnifiedPiHistory,
  exportPiHistoryToCsv,
} from '../../utils/piAuditGuard';
import {
  ChangeHistoryMatrixTable,
  HistoryEventTone,
  HistoryMatrixEvent,
} from '../history/ChangeHistoryMatrixTable';

interface PIHistoryModalProps {
  pi: CustomerPI | null;
  lockInfo: PiLifecycleLockInfo | null;
  auditLogs: AuditLogEntry[];
  onClose: () => void;
}

function mapPiTone(actionType: PiHistoryTimelineItem['actionType']): HistoryEventTone {
  switch (actionType) {
    case 'CREATED':
    case 'REVISION_APPROVED':
      return 'success';
    case 'REVISION_REQUESTED':
      return 'warning';
    case 'REVISION_REJECTED':
    case 'CANCELLED':
      return 'danger';
    case 'EDITED':
    case 'REVISED':
    case 'STATUS_CHANGE':
      return 'indigo';
    default:
      return 'neutral';
  }
}

function shortPiActionLabel(entry: PiHistoryTimelineItem): string {
  switch (entry.actionType) {
    case 'CREATED':
      return 'Created';
    case 'EDITED':
      return 'Edited';
    case 'REVISED':
      return entry.revisionNo ? `Rev ${entry.revisionNo}` : 'Revised';
    case 'REVISION_REQUESTED':
      return 'Requested';
    case 'REVISION_APPROVED':
      return 'Approved';
    case 'REVISION_REJECTED':
      return 'Rejected';
    case 'CANCELLED':
      return 'Cancelled';
    case 'STATUS_CHANGE':
      return entry.newStatus || 'Status';
  }
}

export const PIHistoryModal: React.FC<PIHistoryModalProps> = ({
  pi,
  lockInfo,
  auditLogs,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'timeline' | 'revisions' | 'snapshots'>('timeline');

  const timeline = useMemo(() => {
    if (!pi) return [];
    return buildUnifiedPiHistory(pi, auditLogs);
  }, [pi, auditLogs]);

  const matrixEvents = useMemo<HistoryMatrixEvent[]>(() => {
    return timeline.map((entry) => {
      const changes = entry.changes.map((c) => ({
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        highlight: c.category !== 'Status',
      }));
      if (
        changes.length === 0 &&
        entry.previousStatus &&
        entry.newStatus &&
        entry.previousStatus !== entry.newStatus &&
        entry.previousStatus !== 'New'
      ) {
        changes.push({
          field: 'PI Status',
          oldValue: entry.previousStatus,
          newValue: entry.newStatus,
          highlight: false,
        });
      }
      return {
        id: entry.id,
        timestamp: entry.timestamp,
        userName: entry.userName,
        userRole: entry.userRole,
        actionLabel: shortPiActionLabel(entry),
        tone: mapPiTone(entry.actionType),
        note:
          entry.changes.length > 0 && entry.summary !== entry.actionLabel && !entry.summary.includes('CHANGES(')
            ? entry.summary
            : undefined,
        changes,
        summaryFallback: entry.summary,
      };
    });
  }, [timeline]);

  if (!pi) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#9E1B32] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <History className="h-4 w-4 shrink-0" />
              <h3 className="text-sm font-bold truncate">PI Change History — {pi.piNumber}</h3>
              <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold font-mono-tabular">
                Rev {pi.revisionNo || 1}
              </span>
              {lockInfo && (
                <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-semibold">
                  {lockInfo.badgeLabel}
                </span>
              )}
            </div>
            <p className="text-[11px] text-rose-100 mt-0.5 truncate">
              {pi.customerName} ({pi.retailer}) · {formatDate(pi.piDate)} · {pi.status} ·{' '}
              {formatCurrencyUsd(pi.grandTotalAmountUsd)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => exportPiHistoryToCsv(pi, timeline, pi.revisions || [])}
              className="inline-flex items-center gap-1 rounded-md bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md hover:bg-white/15 transition-colors"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-5 pt-2 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('timeline')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
                activeTab === 'timeline'
                  ? 'border-[#9E1B32] text-[#9E1B32]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Change History ({timeline.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('revisions')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
                activeTab === 'revisions'
                  ? 'border-[#9E1B32] text-[#9E1B32]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Revisions ({(pi.revisions || []).length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('snapshots')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
                activeTab === 'snapshots'
                  ? 'border-[#9E1B32] text-[#9E1B32]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Line Items ({pi.lines.length})
            </button>
          </div>
          {lockInfo && (
            <div className="flex flex-wrap items-center gap-1.5 pb-1.5 text-[10px] font-semibold text-[#475569]">
              {lockInfo.linkedPOs.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1]">
                  PO: {lockInfo.linkedPOs.map((p) => p.poNumber).join(', ')}
                </span>
              )}
              {lockInfo.linkedGRNs.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1]">
                  GRN: {lockInfo.linkedGRNs.map((g) => g.grnNumber).join(', ')}
                </span>
              )}
              {lockInfo.linkedChallans.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-white border border-[#CBD5E1]">
                  Challan: {lockInfo.linkedChallans.map((c) => c.challanNo).join(', ')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3 bg-white">
          {activeTab === 'timeline' && (
            <ChangeHistoryMatrixTable
              events={matrixEvents}
              emptyMessage="No change history recorded yet for this Proforma Invoice."
              searchPlaceholder="Filter PI field, SKU, value, user..."
            />
          )}

          {activeTab === 'revisions' && (
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                  <tr>
                    <th className="px-3 py-2">Rev #</th>
                    <th className="px-3 py-2">Date &amp; Time</th>
                    <th className="px-3 py-2">Changed By</th>
                    <th className="px-3 py-2 text-right">Prev Amount ($)</th>
                    <th className="px-3 py-2">Summary of Changes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(pi.revisions || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                        No formal revisions recorded yet (Original Rev 1).
                      </td>
                    </tr>
                  ) : (
                    [...(pi.revisions || [])]
                      .sort((a, b) => b.revisionNo - a.revisionNo)
                      .map((rev, idx) => (
                        <tr key={`rev-row-${rev.revisionNo}-${idx}`} className="hover:bg-[#F8FAFC]">
                          <td className="px-3 py-2 font-mono-tabular font-bold text-[#9E1B32] whitespace-nowrap">
                            Rev {rev.revisionNo}
                          </td>
                          <td className="px-3 py-2 font-mono-tabular text-[#475569] whitespace-nowrap">
                            {formatDateTime(rev.date)}
                          </td>
                          <td className="px-3 py-2 font-semibold text-[#0F172A] whitespace-nowrap">
                            {rev.changedBy}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-[#334155] whitespace-nowrap">
                            {formatCurrencyUsd(rev.previousAmountUsd)}
                          </td>
                          <td className="px-3 py-2 text-[#334155]">{rev.summary}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'snapshots' && (
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                  <tr>
                    <th className="px-2.5 py-2 text-center w-8">#</th>
                    <th className="px-2.5 py-2">SKU / Product Code</th>
                    <th className="px-2.5 py-2">Order Ref</th>
                    <th className="px-2.5 py-2">Colour / Size</th>
                    <th className="px-2.5 py-2 text-right">Qty (Pcs)</th>
                    <th className="px-2.5 py-2 text-right">Selling ($)</th>
                    <th className="px-2.5 py-2 text-right">Line Total ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {pi.lines.map((l, idx) => (
                    <tr key={l.id}>
                      <td className="px-2.5 py-2 text-center font-mono-tabular text-[#64748B]">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 py-2 font-mono-tabular font-semibold text-[#9E1B32]">
                        {l.productCode}
                      </td>
                      <td className="px-2.5 py-2 font-mono-tabular text-[#334155]">
                        {l.customerOrderRef || '—'}
                      </td>
                      <td className="px-2.5 py-2 text-[#334155]">
                        {[l.color, l.sizeMark].filter(Boolean).join(' / ') || '—'}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-tabular">
                        {formatNumber(l.qty)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-tabular font-bold text-[#065F46]">
                        ${l.unitPriceUsd.toFixed(4)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-tabular font-bold text-[#0F172A]">
                        {formatCurrencyUsd(l.lineTotalUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface PIRevisionRequestModalProps {
  pi: CustomerPI | null;
  lockInfo: PiLifecycleLockInfo | null;
  onClose: () => void;
  onSubmitRequest: (pi: CustomerPI, reason: string) => void;
}

export const PIRevisionRequestModal: React.FC<PIRevisionRequestModalProps> = ({
  pi,
  lockInfo,
  onClose,
  onSubmitRequest,
}) => {
  const [reason, setReason] = useState('');

  if (!pi || !lockInfo) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    onSubmitRequest(pi, reason.trim());
    setReason('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#B45309] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            <div>
              <h3 className="text-sm font-bold">PO Issued — Revision Approval Required</h3>
              <p className="text-[11px] text-amber-100">
                PI {pi.piNumber} · Rev {pi.revisionNo || 1} ({pi.customerName})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/15"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E] space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Supplier PO Already Issued</span>
            </div>
            <p className="leading-relaxed">
              Active PO(s):{' '}
              <span className="font-mono-tabular font-bold">
                {lockInfo.linkedPOs.map((p) => `${p.poNumber} (${p.status})`).join(', ')}
              </span>
              . No edits or revisions can be saved until <strong>Super Admin</strong> grants{' '}
              <strong>Revision Approval</strong> (no other role can approve).
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Reason for Revision &amp; Proposed Changes *
            </label>
            <textarea
              required
              autoFocus
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain clearly what needs to be changed (e.g., Buyer revised order qty for SKU X from 5,000 to 6,500 Pcs)..."
              className="w-full rounded-lg border border-[#94A3B8] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!reason.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-4 py-2 text-xs font-semibold text-white hover:bg-[#92400E] disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Submit Revision Approval Request</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface PIRevisionDecisionModalProps {
  pi: CustomerPI | null;
  lockInfo: PiLifecycleLockInfo | null;
  mode: 'approve' | 'reject';
  onClose: () => void;
  onConfirm: (pi: CustomerPI, mode: 'approve' | 'reject', remarks: string) => void;
}

export const PIRevisionDecisionModal: React.FC<PIRevisionDecisionModalProps> = ({
  pi,
  lockInfo,
  mode,
  onClose,
  onConfirm,
}) => {
  const [remarks, setRemarks] = useState('');

  if (!pi || !lockInfo) return null;

  const isApprove = mode === 'approve';
  const gate = lockInfo.revisionGate;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(pi, mode, remarks.trim());
    setRemarks('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xl w-full max-w-lg overflow-hidden">
        <div
          className={`px-5 py-3.5 text-white flex items-center justify-between ${
            isApprove ? 'bg-[#047857]' : 'bg-[#B91C1C]'
          }`}
        >
          <div className="flex items-center gap-2">
            {isApprove ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            <div>
              <h3 className="text-sm font-bold">
                {isApprove
                  ? 'Super Admin: Approve PI Revision Request'
                  : 'Super Admin: Reject PI Revision Request'}
              </h3>
              <p className="text-[11px] text-white/85">
                PI {pi.piNumber} · Rev {pi.revisionNo || 1} ({pi.customerName})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/15"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[#475569]">
              <span>
                Requested By:{' '}
                <strong className="text-[#0F172A]">{gate.requestedBy || 'User'}</strong>{' '}
                {gate.requestedByRole ? `(${gate.requestedByRole})` : ''}
              </span>
              <span className="font-mono-tabular text-[11px]">
                {formatDateTime(gate.requestedAt)}
              </span>
            </div>
            <p className="text-[#334155]">
              <strong>Linked PO(s):</strong>{' '}
              <span className="font-mono-tabular">
                {lockInfo.linkedPOs.map((p) => p.poNumber).join(', ')}
              </span>
            </p>
            <div className="pt-1 border-t border-[#E2E8F0]">
              <p className="text-[11px] font-bold uppercase text-[#64748B]">Request Reason:</p>
              <p className="text-[#0F172A] mt-0.5">{gate.requestReason || 'No reason provided.'}</p>
            </div>
          </div>

          {isApprove ? (
            <p className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3 py-2">
              Approving unlocks <strong>one controlled revision</strong> for {pi.piNumber}. Every
              field &amp; line change will be logged in PI History, and the PI will automatically
              re-lock right after saving.
            </p>
          ) : (
            <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              Rejecting keeps {pi.piNumber} locked against changes while Supplier PO(s) are active.
            </p>
          )}

          <div>
            <label className="block text-xs font-bold text-[#334155] mb-1">
              Super Admin Remarks {isApprove ? '(Optional)' : '*'}
            </label>
            <textarea
              required={!isApprove}
              autoFocus
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={
                isApprove
                  ? 'e.g., Approved qty revision — notify procurement to amend PO accordingly.'
                  : 'Explain why this revision request is rejected...'
              }
              className="w-full rounded-lg border border-[#94A3B8] px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isApprove && !remarks.trim()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                isApprove
                  ? 'bg-[#047857] hover:bg-[#065F46]'
                  : 'bg-[#B91C1C] hover:bg-[#991B1B]'
              }`}
            >
              {isApprove ? (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Approve &amp; Unlock Revision</span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Reject Revision Request</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
