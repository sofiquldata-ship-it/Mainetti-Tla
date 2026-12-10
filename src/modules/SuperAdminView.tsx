import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileText,
  Search,
  ShieldCheck,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import { PIRevisionDecisionModal } from '../components/pi/PIHistoryAndApprovalModals';
import { PoChangeDecisionModal } from '../components/po/POChangeApprovalModals';
import { PriceChangeDecisionModal } from '../components/pricebook/PriceBookHistoryAndApprovalModals';
import { StatusBadge, StatusTone } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import {
  ApprovalRequestStatus,
  ApprovalRequestType,
  ErpApprovalRequest,
  PriceBookItem,
  SupplierPO,
} from '../types/erp';
import { formatDateTime } from '../utils/calculations';
import { evaluatePiLifecycleLock } from '../utils/piAuditGuard';
import { PendingPoChangeProposal, getPendingPoChangeProposal } from '../utils/poChangeGuard';
import {
  PendingPriceChangeProposal,
  getPendingPriceChangeProposal,
} from '../utils/priceBookAuditGuard';

type StatusTab = 'Pending' | 'Approved' | 'Rejected' | 'All';
type TypeFilter = 'ALL' | ApprovalRequestType;

export const SuperAdminView: React.FC = () => {
  const {
    state,
    currentUser,
    approvalRequests,
    notify,
    approvePoChange,
    rejectPoChange,
    approvePriceBookChange,
    rejectPriceBookChange,
    approvePiRevision,
    rejectPiRevision,
  } = useErp();

  const isSuperAdmin = currentUser.role === 'Super Admin';

  const [statusTab, setStatusTab] = useState<StatusTab>('Pending');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [search, setSearch] = useState('');

  // Inspect Diff modal when there are many changes
  const [inspectReq, setInspectReq] = useState<ErpApprovalRequest | null>(null);

  // Decision modals (Super Admin only)
  const [poDecisionTarget, setPoDecisionTarget] = useState<{
    po: SupplierPO;
    proposal: PendingPoChangeProposal;
  } | null>(null);
  const [pbDecisionTarget, setPbDecisionTarget] = useState<{
    item: PriceBookItem;
    proposal: PendingPriceChangeProposal;
  } | null>(null);
  const [piDecisionTarget, setPiDecisionTarget] = useState<{
    piId: string;
    mode: 'approve' | 'reject';
  } | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of approvalRequests) {
      if (r.status === 'Pending') pending++;
      else if (r.status === 'Approved') approved++;
      else if (r.status === 'Rejected') rejected++;
    }
    return {
      pending,
      approved,
      rejected,
      total: approvalRequests.length,
    };
  }, [approvalRequests]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approvalRequests.filter((r) => {
      if (statusTab !== 'All' && r.status !== statusTab) return false;
      if (typeFilter !== 'ALL' && r.requestType !== typeFilter) return false;
      if (q) {
        const hay = [
          r.documentRef,
          r.poNumber || '',
          r.piNumber || '',
          r.supplierName || '',
          r.customerName || '',
          r.retailer || '',
          r.summary,
          r.reason,
          r.requestedBy,
          ...r.changes.map((c) => `${c.field} ${c.oldValue} ${c.newValue}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [approvalRequests, statusTab, typeFilter, search]);

  const piDecisionRecord = useMemo(() => {
    if (!piDecisionTarget) return null;
    const pi = state.customerPIs.find((p) => p.id === piDecisionTarget.piId) || null;
    if (!pi) return null;
    const lockInfo = evaluatePiLifecycleLock({
      pi,
      supplierPOs: state.supplierPOs,
      grnStock: state.grnStock,
      stockMovements: state.stockMovements,
      deliveryChallans: state.deliveryChallans,
    });
    return { pi, lockInfo };
  }, [
    piDecisionTarget,
    state.customerPIs,
    state.supplierPOs,
    state.grnStock,
    state.stockMovements,
    state.deliveryChallans,
  ]);

  if (!isSuperAdmin) {
    return null;
  }

  const handleOpenDecision = (req: ErpApprovalRequest, mode: 'approve' | 'reject') => {
    if (req.requestType === 'PO_CHANGE') {
      const po = state.supplierPOs.find((p) => p.id === req.documentId);
      const proposal = getPendingPoChangeProposal(req.documentId, state.auditLogs);
      if (!po || !proposal) {
        notify('This PO request is no longer pending.', 'warning');
        return;
      }
      setPoDecisionTarget({ po, proposal });
      return;
    }
    if (req.requestType === 'PRICE_BOOK_CHANGE') {
      const item = state.priceBook.find((p) => p.id === req.documentId);
      const proposal = getPendingPriceChangeProposal(req.documentId, state.auditLogs);
      if (!item || !proposal) {
        notify('This Price Book request is no longer pending.', 'warning');
        return;
      }
      setPbDecisionTarget({ item, proposal });
      return;
    }
    if (req.requestType === 'PI_REVISION') {
      setPiDecisionTarget({ piId: req.documentId, mode });
    }
  };

  const typeBadge = (t: ApprovalRequestType) => {
    if (t === 'PO_CHANGE') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
          <ClipboardList className="h-3 w-3" />
          PO Change
        </span>
      );
    }
    if (t === 'PRICE_BOOK_CHANGE') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-[#FFFBEB] border border-[#FDE68A] px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">
          <Tag className="h-3 w-3" />
          Price Book
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded bg-[#FDF2F8] border border-[#FBCFE8] px-1.5 py-0.5 text-[10px] font-bold text-[#9D174D]">
        <FileText className="h-3 w-3" />
        PI Revision
      </span>
    );
  };

  const statusTone = (s: ApprovalRequestStatus): StatusTone =>
    s === 'Approved' ? 'success' : s === 'Rejected' ? 'danger' : 'warning';

  return (
    <div className="space-y-3">
      {/* Compact Header & Filter Strip */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="h-5 w-5 text-[#1D4ED8] shrink-0" />
            <h1 className="text-base font-bold text-[#0F172A] truncate">
              Super Admin Approvals
            </h1>
            <span className="inline-flex items-center gap-1 rounded bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[11px] font-bold text-[#047857] shrink-0">
              <CheckCircle2 className="h-3 w-3" />
              {currentUser.fullName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              className="h-8 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="ALL">All Types</option>
              <option value="PO_CHANGE">PO Change</option>
              <option value="PRICE_BOOK_CHANGE">Price Book</option>
              <option value="PI_REVISION">PI Revision</option>
            </select>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PO, PI, SKU, user..."
                className="h-8 w-52 sm:w-60 rounded-md border border-[#CBD5E1] bg-white pl-8 pr-7 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Status Tabs */}
        <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center gap-1.5">
          {(['Pending', 'Approved', 'Rejected', 'All'] as StatusTab[]).map((tab) => {
            const cnt =
              tab === 'Pending'
                ? counts.pending
                : tab === 'Approved'
                ? counts.approved
                : tab === 'Rejected'
                ? counts.rejected
                : counts.total;
            const active = statusTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusTab(tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                    : 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                <span>{tab}</span>
                <span
                  className={`rounded px-1.5 text-[10px] font-bold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused Change-Only Approval Table */}
        <div className="overflow-x-auto max-h-[72vh] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F1F5F9] border-b border-[#E2E8F0]">
              <tr className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                <th className="py-2.5 px-3 text-left whitespace-nowrap">Document / PO</th>
                <th className="py-2.5 px-3 text-left">Changed Details (Previous → New)</th>
                <th className="py-2.5 px-3 text-left whitespace-nowrap">Requested By &amp; Reason</th>
                <th className="py-2.5 px-3 text-left whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#64748B]">
                    No {statusTab === 'All' ? '' : statusTab.toLowerCase() + ' '}requests found.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => (
                  <tr
                    key={`${req.requestType}-${req.id}`}
                    className={
                      req.status === 'Pending'
                        ? 'bg-[#FFFBEB]/35 hover:bg-[#FFFBEB]/65'
                        : 'hover:bg-[#F8FAFC]'
                    }
                  >
                    <td className="py-2.5 px-3 align-top whitespace-nowrap">
                      <div className="space-y-1">
                        {typeBadge(req.requestType)}
                        <p className="font-mono-tabular font-bold text-[#9E1B32]">
                          {req.documentRef}
                        </p>
                        {req.poNumber && req.poNumber !== req.documentRef && (
                          <p className="inline-flex items-center rounded bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#1D4ED8]">
                            PO: {req.poNumber}
                          </p>
                        )}
                        {(req.supplierName || req.customerName) && (
                          <p className="text-[11px] font-semibold text-[#334155]">
                            {req.supplierName || req.customerName}
                          </p>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-top min-w-[260px] max-w-[420px]">
                      {req.changes.length > 0 ? (
                        <div className="space-y-1">
                          {req.changes.slice(0, 5).map((c, idx) => (
                            <div
                              key={idx}
                              className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] leading-snug"
                            >
                              <span className="font-semibold text-[#0F172A]">{c.field}:</span>
                              <span className="font-mono-tabular text-[#64748B] line-through">
                                {c.oldValue}
                              </span>
                              <span className="text-[#94A3B8]">→</span>
                              <span className="font-mono-tabular font-bold text-[#065F46]">
                                {c.newValue}
                              </span>
                            </div>
                          ))}
                          {req.changes.length > 5 && (
                            <button
                              type="button"
                              onClick={() => setInspectReq(req)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline pt-0.5"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View all {req.changes.length} changes</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] font-semibold text-[#0F172A]">{req.summary}</p>
                      )}
                    </td>

                    <td className="py-2.5 px-3 align-top min-w-[180px] max-w-[260px]">
                      <p className="font-semibold text-[#0F172A]">{req.requestedBy}</p>
                      <p className="font-mono-tabular text-[10px] text-[#64748B]">
                        {formatDateTime(req.requestedAt)}
                      </p>
                      <p className="mt-1 text-[11px] text-[#334155]">{req.reason}</p>
                    </td>

                    <td className="py-2.5 px-3 align-top whitespace-nowrap">
                      <StatusBadge label={req.status} tone={statusTone(req.status)} />
                      {req.status === 'Pending' ? (
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#B45309] block">
                          <Clock className="h-3 w-3 inline" /> Awaiting Approval
                        </p>
                      ) : (
                        <div className="mt-1 text-[10px] text-[#475569] space-y-0.5 whitespace-normal max-w-[180px]">
                          {req.reviewedBy && <p className="font-semibold">{req.reviewedBy}</p>}
                          {req.reviewedAt && (
                            <p className="font-mono-tabular">{formatDateTime(req.reviewedAt)}</p>
                          )}
                          {req.decisionRemarks && <p className="italic">"{req.decisionRemarks}"</p>}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                      {req.status === 'Pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenDecision(req, 'approve')}
                            className="inline-flex items-center gap-1 rounded bg-[#059669] hover:bg-[#047857] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDecision(req, 'reject')}
                            className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C]"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : (
                        req.changes.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setInspectReq(req)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                          >
                            <Eye className="h-3 w-3 text-[#1D4ED8]" />
                            <span>View Changes</span>
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* All Changes Modal (only opened if user clicks View all / View Changes) */}
      {inspectReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4">
            <div className="flex items-center justify-between px-5 py-3 bg-[#0F172A] text-white">
              <div>
                <h2 className="text-sm font-bold">{inspectReq.documentRef} — Changed Fields</h2>
                <p className="text-[11px] text-white/80">
                  {inspectReq.requestedBy} · {formatDateTime(inspectReq.requestedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectReq(null)}
                className="p-1.5 rounded-lg hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] max-h-72 overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#F1F5F9]">
                    <tr className="text-[10px] uppercase text-[#475569]">
                      <th className="py-1.5 px-2.5 text-left">Changed Field</th>
                      <th className="py-1.5 px-2.5 text-left">Previous</th>
                      <th className="py-1.5 px-2.5 text-left">New</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {inspectReq.changes.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 px-2.5 font-semibold text-[#0F172A]">{c.field}</td>
                        <td className="py-1.5 px-2.5 font-mono-tabular text-[#64748B]">
                          {c.oldValue}
                        </td>
                        <td className="py-1.5 px-2.5 font-mono-tabular font-bold text-[#065F46]">
                          {c.newValue}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setInspectReq(null)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-4 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PO Change Decision Modal */}
      <PoChangeDecisionModal
        po={poDecisionTarget?.po || null}
        proposal={poDecisionTarget?.proposal || null}
        grnStock={state.grnStock}
        supplierBills={state.supplierBills}
        onClose={() => setPoDecisionTarget(null)}
        onApprove={(remarks) => {
          if (!poDecisionTarget) return;
          const res = approvePoChange(poDecisionTarget.po.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not approve PO change.', 'error');
            return;
          }
          notify(`Approved changes for PO ${poDecisionTarget.po.poNumber}.`, 'success');
          setPoDecisionTarget(null);
        }}
        onReject={(remarks) => {
          if (!poDecisionTarget) return;
          const res = rejectPoChange(poDecisionTarget.po.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not reject PO change.', 'error');
            return;
          }
          notify(
            `Rejected change request for PO ${poDecisionTarget.po.poNumber}. Original PO kept intact.`,
            'info'
          );
          setPoDecisionTarget(null);
        }}
      />

      {/* Price Book Decision Modal */}
      <PriceChangeDecisionModal
        item={pbDecisionTarget?.item || null}
        proposal={pbDecisionTarget?.proposal || null}
        supplierPOs={state.supplierPOs}
        onClose={() => setPbDecisionTarget(null)}
        onApprove={(remarks) => {
          if (!pbDecisionTarget) return;
          const res = approvePriceBookChange(pbDecisionTarget.item.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not approve Price Book change.', 'error');
            return;
          }
          notify(
            `Approved Price Book change for ${pbDecisionTarget.item.productCode} (New POs only).`,
            'success'
          );
          setPbDecisionTarget(null);
        }}
        onReject={(remarks) => {
          if (!pbDecisionTarget) return;
          const res = rejectPriceBookChange(pbDecisionTarget.item.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not reject Price Book change.', 'error');
            return;
          }
          notify(
            `Rejected Price Book change request for ${pbDecisionTarget.item.productCode}.`,
            'info'
          );
          setPbDecisionTarget(null);
        }}
      />

      {/* PI Revision Decision Modal */}
      <PIRevisionDecisionModal
        pi={piDecisionRecord?.pi || null}
        lockInfo={piDecisionRecord?.lockInfo || null}
        mode={piDecisionTarget?.mode || 'approve'}
        onClose={() => setPiDecisionTarget(null)}
        onConfirm={(pi, mode, remarks) => {
          const res =
            mode === 'approve'
              ? approvePiRevision(pi.id, remarks)
              : rejectPiRevision(pi.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not process PI revision decision.', 'error');
            return;
          }
          notify(
            mode === 'approve'
              ? `Approved PI revision request for ${pi.piNumber}.`
              : `Rejected PI revision request for ${pi.piNumber}.`,
            mode === 'approve' ? 'success' : 'info'
          );
          setPiDecisionTarget(null);
        }}
      />
    </div>
  );
};
