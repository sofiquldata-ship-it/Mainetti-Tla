import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  ArtworkItem,
  GrnRecord,
  SupplierBill,
  SupplierMaster,
  SupplierPO,
  SupplierPOLine,
} from '../../types/erp';
import { formatCurrencyUsd, formatDateTime, formatNumber } from '../../utils/calculations';
import {
  PendingPoChangeProposal,
  computePoChangeDiff,
  getPoDownstreamWarnings,
} from '../../utils/poChangeGuard';

// ============================================================================
// 1. SPECIFIC PO PRICE / PRODUCT CHANGE REQUEST MODAL (PRE-FILLED OR STANDALONE)
// ============================================================================
interface SpecificPoChangeRequestModalProps {
  open: boolean;
  supplierPOs: SupplierPO[];
  artworks: ArtworkItem[];
  suppliers: SupplierMaster[];
  grnStock: GrnRecord[];
  supplierBills: SupplierBill[];
  initialPo?: SupplierPO | null;
  initialProposedPo?: SupplierPO | null;
  onClose: () => void;
  onSubmitRequest: (params: { poId: string; proposedPo: SupplierPO; reason: string }) => void;
}

export const SpecificPoChangeRequestModal: React.FC<SpecificPoChangeRequestModalProps> = ({
  open,
  supplierPOs,
  artworks,
  suppliers,
  grnStock,
  supplierBills,
  initialPo,
  initialProposedPo,
  onClose,
  onSubmitRequest,
}) => {
  const [selectedPoId, setSelectedPoId] = useState<string>('');
  const [draftSupplier, setDraftSupplier] = useState<string>('');
  const [draftLines, setDraftLines] = useState<SupplierPOLine[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const selectablePOs = useMemo(
    () => (supplierPOs || []).filter((p) => p.status !== 'Cancelled'),
    [supplierPOs]
  );

  const existingPo = useMemo(() => {
    if (initialPo) return initialPo;
    return selectablePOs.find((p) => p.id === selectedPoId) || null;
  }, [initialPo, selectablePOs, selectedPoId]);

  useEffect(() => {
    if (!open) return;
    if (initialPo && initialProposedPo) {
      setSelectedPoId(initialPo.id);
      setDraftSupplier(initialProposedPo.supplierName);
      setDraftLines(initialProposedPo.lines.map((l) => ({ ...l })));
    } else if (initialPo) {
      setSelectedPoId(initialPo.id);
      setDraftSupplier(initialPo.supplierName);
      setDraftLines(initialPo.lines.map((l) => ({ ...l })));
    } else {
      const first = selectablePOs[0] || null;
      setSelectedPoId(first?.id || '');
      setDraftSupplier(first?.supplierName || '');
      setDraftLines(first ? first.lines.map((l) => ({ ...l })) : []);
    }
    setReason('');
    setError('');
  }, [open, initialPo, initialProposedPo, selectablePOs]);

  const handleSelectPo = (poId: string) => {
    setSelectedPoId(poId);
    const found = selectablePOs.find((p) => p.id === poId);
    if (found) {
      setDraftSupplier(found.supplierName);
      setDraftLines(found.lines.map((l) => ({ ...l })));
    } else {
      setDraftSupplier('');
      setDraftLines([]);
    }
    setError('');
  };

  const handleLineUpdate = (lineId: string, patch: Partial<SupplierPOLine>) => {
    setDraftLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const next = { ...l, ...patch };
        if (patch.productCode && patch.productCode !== l.productCode) {
          const art = artworks.find(
            (a) => a.productCode.trim().toUpperCase() === patch.productCode!.trim().toUpperCase()
          );
          if (art) {
            next.productCodeErp = art.productCodeErp;
            next.description = art.technicalDescription || art.labelType || next.description;
            next.color = art.color || next.color;
            next.sizeMark = art.sizeMark || next.sizeMark;
            next.barcodeNo = art.barcodeNo || next.barcodeNo;
          }
        }
        const qty = Math.max(0, Math.round(Number(next.orderQty) || 0));
        const rate = Math.max(0, Number(next.unitPriceUsd) || 0);
        const pcsPkt = Math.max(1, Math.round(Number(next.pcsPerPacket) || 2500));
        next.orderQty = qty;
        next.unitPriceUsd = rate;
        next.lineTotalUsd = qty * rate;
        next.totalPackets = Math.max(1, Math.ceil(qty / pcsPkt));
        return next;
      })
    );
  };

  const proposedPo = useMemo<SupplierPO | null>(() => {
    if (!existingPo) return null;
    const base = initialProposedPo ? { ...initialProposedPo } : { ...existingPo };
    return {
      ...base,
      id: existingPo.id,
      poNumber: existingPo.poNumber,
      supplierName: draftSupplier || existingPo.supplierName,
      lines: draftLines,
      totalQty: draftLines.reduce((s, l) => s + (l.orderQty || 0), 0),
      totalAmountUsd: draftLines.reduce((s, l) => s + (l.lineTotalUsd || 0), 0),
      totalPackets: draftLines.reduce((s, l) => s + (l.totalPackets || 0), 0),
    };
  }, [existingPo, initialProposedPo, draftSupplier, draftLines]);

  const diff = useMemo(() => {
    if (!existingPo || !proposedPo) return null;
    return computePoChangeDiff(existingPo, proposedPo);
  }, [existingPo, proposedPo]);

  const warnings = useMemo(
    () => getPoDownstreamWarnings(existingPo, grnStock, supplierBills),
    [existingPo, grnStock, supplierBills]
  );

  if (!open) return null;

  const uniqueProductCodes = Array.from(
    new Set(artworks.map((a) => a.productCode).filter(Boolean))
  ).sort();
  const uniqueSuppliers = Array.from(
    new Set([
      ...suppliers.map((s) => s.name).filter(Boolean),
      ...(existingPo ? [existingPo.supplierName] : []),
    ])
  ).sort();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!existingPo || !proposedPo) {
      setError('Select a specific Purchase Order first.');
      return;
    }
    if (!diff?.hasChanges) {
      setError('Change at least one line (Product, Qty, Unit Price $) or Supplier before submitting.');
      return;
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setError('Please enter a clear reason for this specific PO change (min 3 characters).');
      return;
    }
    setError('');
    onSubmitRequest({
      poId: existingPo.id,
      proposedPo,
      reason: cleanReason,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#1D4ED8] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold">
                Specific PO Price / Product Change Request (Super Admin Approval)
              </h2>
              <p className="text-[11px] text-white/90">
                Changes apply ONLY to the mentioned Purchase Order — never affects other POs or master price lists.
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
          {/* Specific PO Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Mention Specific PO Number *
              </label>
              <select
                value={existingPo?.id || ''}
                disabled={Boolean(initialPo)}
                onChange={(e) => handleSelectPo(e.target.value)}
                className="w-full h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none disabled:bg-[#F8FAFC]"
              >
                <option value="">-- Select Purchase Order --</option>
                {selectablePOs.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} · {po.supplierName} · PI {po.piNumber} ({po.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Supplier Name
              </label>
              <select
                value={draftSupplier}
                onChange={(e) => setDraftSupplier(e.target.value)}
                className="w-full h-9 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                {uniqueSuppliers.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {existingPo && (warnings.hasGrn || warnings.hasBill) && (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#78350F] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
              <div className="text-[11px]">
                <strong>Downstream Activity Notice for {existingPo.poNumber}:</strong>{' '}
                {warnings.hasGrn && `GRN logged (${warnings.grnNumbers.join(', ')}). `}
                {warnings.hasBill && `Supplier Bill logged (${warnings.billRefs.join(', ')}). `}
                Super Admin will review this impact before approving.
              </div>
            </div>
          )}

          {/* Editable Line Items for this Specific PO */}
          {existingPo && proposedPo && (
            <>
              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] max-h-60 overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#F1F5F9]">
                    <tr className="text-[10px] uppercase text-[#475569]">
                      <th className="py-1.5 px-2 text-left">Product Code</th>
                      <th className="py-1.5 px-2 text-left">Description</th>
                      <th className="py-1.5 px-2 text-right">Order Qty</th>
                      <th className="py-1.5 px-2 text-right">Unit Price ($)</th>
                      <th className="py-1.5 px-2 text-right">Line Total ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {draftLines.map((line) => (
                      <tr key={line.id}>
                        <td className="py-1.5 px-2">
                          <select
                            value={line.productCode}
                            onChange={(e) =>
                              handleLineUpdate(line.id, { productCode: e.target.value })
                            }
                            className="h-8 w-full min-w-[140px] rounded border border-[#CBD5E1] bg-white px-2 font-mono-tabular text-xs font-semibold text-[#0F172A]"
                          >
                            {!uniqueProductCodes.includes(line.productCode) && (
                              <option value={line.productCode}>{line.productCode}</option>
                            )}
                            {uniqueProductCodes.map((pc) => (
                              <option key={pc} value={pc}>
                                {pc}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={line.description}
                            onChange={(e) =>
                              handleLineUpdate(line.id, { description: e.target.value })
                            }
                            className="h-8 w-full min-w-[170px] rounded border border-[#CBD5E1] px-2 text-xs text-[#0F172A]"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            min={1}
                            value={line.orderQty}
                            onChange={(e) =>
                              handleLineUpdate(line.id, { orderQty: Number(e.target.value) || 0 })
                            }
                            className="h-8 w-24 rounded border border-[#CBD5E1] px-2 text-right font-mono-tabular text-xs font-semibold text-[#0F172A]"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.00001"
                            value={line.unitPriceUsd}
                            onChange={(e) =>
                              handleLineUpdate(line.id, {
                                unitPriceUsd: Number(e.target.value) || 0,
                              })
                            }
                            className="h-8 w-24 rounded border border-[#CBD5E1] px-2 text-right font-mono-tabular text-xs font-bold text-[#9E1B32]"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular font-bold text-[#0F172A]">
                          {formatCurrencyUsd(line.lineTotalUsd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">
                    Current PO ({existingPo.poNumber})
                  </p>
                  <p className="mt-1 font-mono-tabular text-sm font-bold text-[#334155]">
                    {formatNumber(existingPo.totalQty)} Pcs ·{' '}
                    {formatCurrencyUsd(existingPo.totalAmountUsd)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#93C5FD] bg-[#EFF6FF] p-3">
                  <p className="text-[10px] font-bold uppercase text-[#1D4ED8]">
                    Proposed PO Revision
                  </p>
                  <p className="mt-1 font-mono-tabular text-sm font-bold text-[#1E3A8A] flex items-center gap-1.5">
                    <ArrowRight className="h-4 w-4 shrink-0" />
                    {formatNumber(proposedPo.totalQty)} Pcs ·{' '}
                    {formatCurrencyUsd(proposedPo.totalAmountUsd)}
                  </p>
                </div>
              </div>

              {diff && diff.changes.length > 0 && (
                <div className="rounded-lg border border-[#DBEAFE] bg-[#EFF6FF]/60 p-2.5 text-[11px] text-[#1E3A8A]">
                  <p className="font-bold mb-1">
                    Detected Changes ({diff.changes.length}):
                  </p>
                  <ul className="space-y-0.5">
                    {diff.changes.map((c, idx) => (
                      <li key={idx}>
                        <span className="font-semibold">{c.field}:</span>{' '}
                        <span className="text-[#64748B]">{c.oldValue}</span> →{' '}
                        <span className="font-bold text-[#9E1B32]">{c.newValue}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {/* Reason Input */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">
              Reason for Specific PO Change *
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
              placeholder="e.g., Buyer approved revised thread/print surcharge or product swap specifically for this PO..."
              className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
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
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Send to Super Admin</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 2. SUPER ADMIN PO CHANGE DECISION MODAL (APPROVE OR REJECT)
// ============================================================================
interface PoChangeDecisionModalProps {
  po: SupplierPO | null;
  proposal: PendingPoChangeProposal | null;
  grnStock: GrnRecord[];
  supplierBills: SupplierBill[];
  onClose: () => void;
  onApprove: (remarks: string) => void;
  onReject: (remarks: string) => void;
}

export const PoChangeDecisionModal: React.FC<PoChangeDecisionModalProps> = ({
  po,
  proposal,
  grnStock,
  supplierBills,
  onClose,
  onApprove,
  onReject,
}) => {
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');

  const warnings = useMemo(
    () => getPoDownstreamWarnings(po, grnStock, supplierBills),
    [po, grnStock, supplierBills]
  );

  if (!po || !proposal) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0F172A] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#10B981] shrink-0" />
            <div>
              <h2 className="text-sm font-bold">
                Super Admin Review — Specific PO Change ({po.poNumber})
              </h2>
              <p className="text-[11px] text-white/80">
                {po.supplierName} · PI {po.piNumber} · Requested by {proposal.requestedBy} (
                {formatDateTime(proposal.requestedAt)})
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
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs space-y-1">
            <p className="font-bold text-[#0F172A]">Requester Reason:</p>
            <p className="text-[#334155] italic">{proposal.reason}</p>
          </div>

          {(warnings.hasGrn || warnings.hasBill) && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-[#DC2626] shrink-0 mt-0.5" />
              <div className="text-[11px]">
                <strong>Warning — Downstream Documents Found:</strong>{' '}
                {warnings.hasGrn && `GRN (${warnings.grnNumbers.join(', ')}). `}
                {warnings.hasBill && `Supplier Bill (${warnings.billRefs.join(', ')}). `}
                Approving will amend PO {po.poNumber} ONLY.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase text-[#64748B]">Current PO Value</p>
              <p className="mt-1 font-mono-tabular text-base font-bold text-[#334155]">
                {formatCurrencyUsd(proposal.previousTotalUsd)} ({formatNumber(po.totalQty)} Pcs)
              </p>
            </div>
            <div className="rounded-lg border border-[#10B981] bg-[#ECFDF5] p-3">
              <p className="text-[10px] font-bold uppercase text-[#047857]">Proposed PO Value</p>
              <p className="mt-1 font-mono-tabular text-base font-bold text-[#065F46]">
                {formatCurrencyUsd(proposal.proposedTotalUsd)} (
                {formatNumber(proposal.proposedPo.totalQty)} Pcs)
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] max-h-52 overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-[#F1F5F9]">
                <tr className="text-[10px] uppercase text-[#475569]">
                  <th className="py-1.5 px-2.5 text-left">Section</th>
                  <th className="py-1.5 px-2.5 text-left">Field</th>
                  <th className="py-1.5 px-2.5 text-left">Current PO</th>
                  <th className="py-1.5 px-2.5 text-left">Proposed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {proposal.changes.map((c, idx) => (
                  <tr key={idx}>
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

          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">
              Super Admin Remarks (Required if Rejecting)
            </label>
            <textarea
              autoFocus
              rows={2}
              value={remarks}
              onChange={(e) => {
                setRemarks(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter approval note or rejection reason..."
              className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:border-[#047857] focus:outline-none"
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
              onClick={() => {
                const clean = remarks.trim();
                if (clean.length < 3) {
                  setError('Please enter a rejection reason before rejecting.');
                  return;
                }
                setError('');
                onReject(clean);
                setRemarks('');
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] px-3.5 py-1.5 text-xs font-semibold text-[#B91C1C]"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Reject Request</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                onApprove(remarks.trim());
                setRemarks('');
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#059669] hover:bg-[#047857] px-4 py-1.5 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Approve Change for {po.poNumber}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
