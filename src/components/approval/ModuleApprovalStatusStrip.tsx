import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, ChevronDown, ChevronUp, ShieldCheck, XCircle } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { ApprovalRequestType, ErpApprovalRequest } from '../../types/erp';
import { formatDateTime } from '../../utils/calculations';

interface ModuleApprovalStatusStripProps {
  requestTypes: ApprovalRequestType[];
  title?: string;
  maxItems?: number;
}

export const ModuleApprovalStatusStrip: React.FC<ModuleApprovalStatusStripProps> = ({
  requestTypes,
  title = 'Super Admin Approval Status Tracker',
  maxItems = 8,
}) => {
  const { approvalRequests, currentUser } = useErp();
  const [expanded, setExpanded] = useState(true);

  const relevant = useMemo(() => {
    const typeSet = new Set(requestTypes);
    return approvalRequests.filter((r) => typeSet.has(r.requestType)).slice(0, maxItems);
  }, [approvalRequests, requestTypes, maxItems]);

  if (relevant.length === 0) return null;

  const pendingCount = relevant.filter((r) => r.status === 'Pending').length;
  const approvedCount = relevant.filter((r) => r.status === 'Approved').length;
  const rejectedCount = relevant.filter((r) => r.status === 'Rejected').length;

  const badgeStyle = (req: ErpApprovalRequest) => {
    if (req.status === 'Approved') {
      return 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]';
    }
    if (req.status === 'Rejected') {
      return 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]';
    }
    return 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]';
  };

  const StatusIcon = ({ status }: { status: ErpApprovalRequest['status'] }) => {
    if (status === 'Approved') return <CheckCircle2 className="h-3.5 w-3.5 text-[#059669] shrink-0" />;
    if (status === 'Rejected') return <XCircle className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />;
    return <Clock className="h-3.5 w-3.5 text-[#D97706] shrink-0" />;
  };

  return (
    <div className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 shadow-xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <ShieldCheck className="h-4 w-4 text-[#1D4ED8] shrink-0" />
          <span className="font-bold text-[#0F172A]">{title}</span>
          {pendingCount > 0 && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] tabular-nums">
              {pendingCount} Pending
            </span>
          )}
          {approvedCount > 0 && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] tabular-nums">
              {approvedCount} Approved
            </span>
          )}
          {rejectedCount > 0 && (
            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] tabular-nums">
              {rejectedCount} Rejected
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
        >
          <span>{expanded ? 'Hide' : 'Show'}</span>
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {relevant.map((req) => {
            const isMine =
              req.requestedBy.trim().toLowerCase() === currentUser.fullName.trim().toLowerCase();
            return (
              <div
                key={req.id}
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusIcon status={req.status} />
                    <span className="font-mono-tabular font-bold text-[#0F172A]">
                      {req.documentRef}
                    </span>
                    {req.poNumber && req.poNumber !== req.documentRef && (
                      <span className="rounded bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#1D4ED8]">
                        PO: {req.poNumber}
                      </span>
                    )}
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${badgeStyle(req)}`}
                    >
                      {req.status}
                    </span>
                    {isMine && (
                      <span className="rounded bg-[#E2E8F0] px-1.5 py-0.5 text-[9px] font-bold text-[#334155]">
                        Your Request
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#334155] truncate">{req.summary}</p>
                  <p className="text-[10px] text-[#64748B]">
                    By <strong>{req.requestedBy}</strong> ({formatDateTime(req.requestedAt)}) ·{' '}
                    <span className="italic">{req.reason}</span>
                  </p>
                  {(req.status === 'Approved' || req.status === 'Rejected') && (
                    <p
                      className={`text-[10px] font-semibold ${
                        req.status === 'Approved' ? 'text-[#047857]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {req.status} by {req.reviewedBy || 'Super Admin'} (
                      {formatDateTime(req.reviewedAt)})
                      {req.decisionRemarks ? ` — "${req.decisionRemarks}"` : ''}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
