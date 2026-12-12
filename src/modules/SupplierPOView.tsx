import React, { useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  Ban,
  Check,
  CheckCircle2,
  FileDown,
  History,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { ModuleApprovalStatusStrip } from '../components/approval/ModuleApprovalStatusStrip';
import { SpecificPoChangeRequestModal } from '../components/po/POChangeApprovalModals';
import { POHistoryModal } from '../components/po/POHistoryModal';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { getPiLinesRemainingBalance, getPreferredSupplierMapping } from '../services/erpEngine';
import { POStatus, SupplierPO, SupplierPOLine } from '../types/erp';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import {
  canChangePiSupplier,
  deriveLegacyVdsTdsMode,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getNextPONumber,
  isCustomerPiApproved,
  resolvePoTaxModes,
  resolveSupplierDefaultTaxModes,
} from '../utils/calculations';
import { computePoChangeDiff, isPoApprovalLocked } from '../utils/poChangeGuard';
import { downloadSupplierPOPdf } from '../utils/poDocument';
import { PrintPOModal } from './PrintPOModal';
import { PrintPacketStickersModal } from './PrintPacketStickersModal';

export const SupplierPOView: React.FC = () => {
  const {
    state,
    currentUser,
    can,
    approvalRequests,
    upsertSupplierPO,
    requestPoChange,
    deleteSupplierPO,
    autoGenerateProcurementFromPI,
    notify,
  } = useErp();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [poNumber, setPoNumber] = useState(() => getNextPONumber(state.supplierPOs));
  const [poDate, setPoDate] = useState('2026-11-14');
  const [selectedPiId, setSelectedPiId] = useState('');
  const [checkStockNetting, setCheckStockNetting] = useState(false);
  const [retailer, setRetailer] = useState(state.settings.retailers[0] || 'JAJU');
  const [supplierName, setSupplierName] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [deliverTo, setDeliverTo] = useState(state.settings.dhamraiStoreAddress);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('2026-11-21');
  const [conversionRate, setConversionRate] = useState(
    String(state.settings.defaultUsdToBdtRate)
  );
  const [amendmentReason, setAmendmentReason] = useState('');
  const [lines, setLines] = useState<SupplierPOLine[]>([]);

  const [printingPO, setPrintingPO] = useState<SupplierPO | null>(null);
  const [printingStickersPO, setPrintingStickersPO] = useState<SupplierPO | null>(null);
  const [ackModalPO, setAckModalPO] = useState<SupplierPO | null>(null);
  const [ackRef, setAckRef] = useState('');
  const [ackDate, setAckDate] = useState('2026-11-14');
  const [poChangeDraft, setPoChangeDraft] = useState<{
    existing: SupplierPO;
    proposed: SupplierPO;
  } | null>(null);
  const [standalonePoChangeOpen, setStandalonePoChangeOpen] = useState(false);
  const [standaloneTargetPo, setStandaloneTargetPo] = useState<SupplierPO | null>(null);
  const [historyPoId, setHistoryPoId] = useState<string | null>(null);

  const historyPo = useMemo(
    () => (historyPoId ? state.supplierPOs.find((p) => p.id === historyPoId) || null : null),
    [historyPoId, state.supplierPOs]
  );

  const poLatestRequestMap = useMemo(() => {
    const map = new Map<string, (typeof approvalRequests)[number]>();
    for (const req of approvalRequests) {
      if (req.requestType !== 'PO_CHANGE') continue;
      if (!map.has(req.documentId)) {
        map.set(req.documentId, req);
      }
    }
    return map;
  }, [approvalRequests]);

  const allowSupplierChange = useMemo(
    () => canChangePiSupplier(currentUser.role),
    [currentUser.role]
  );

  const uniqueSuppliers = useMemo(() => {
    const map = new Map<string, { name: string; address: string; contact: string; email: string }>();
    for (const s of state.supplierMasters) {
      map.set(s.name, {
        name: s.name,
        address: s.address,
        contact: s.contactPerson,
        email: s.email,
      });
    }
    for (const p of state.priceBook) {
      if (!map.has(p.supplierName)) {
        map.set(p.supplierName, {
          name: p.supplierName,
          address: p.supplierAddress,
          contact: p.contactPerson,
          email: p.email,
        });
      }
    }
    return Array.from(map.values());
  }, [state.priceBook, state.supplierMasters]);

  const approvedPIs = useMemo(
    () => state.customerPIs.filter(isCustomerPiApproved),
    [state.customerPIs]
  );

  // Live preview of Rule 2 Supplier Grouping for the selected PI
  const piPreview = useMemo(() => {
    if (!selectedPiId) return null;
    const pi = approvedPIs.find((p) => p.id === selectedPiId);
    if (!pi) return null;

    const activePOsForPI = state.supplierPOs.filter(
      (po) => po.status !== 'Cancelled' && (po.piId === pi.id || po.piNumber === pi.piNumber)
    );
    const coverage = getPiLinesRemainingBalance(pi, state.supplierPOs);

    const groups = new Map<string, { count: number; totalQty: number }>();
    let coveredCount = 0;
    for (const { line, remainingQty } of coverage) {
      if (remainingQty <= 0) {
        coveredCount++;
        continue;
      }
      const pref = getPreferredSupplierMapping(state.priceBook, line.productCode, pi.retailer);
      const sup =
        line.selectedSupplierName || line.preferredSupplierName || pref?.supplierName || 'Unassigned';
      const cur = groups.get(sup) || { count: 0, totalQty: 0 };
      cur.count += 1;
      cur.totalQty += remainingQty;
      groups.set(sup, cur);
    }

    return {
      pi,
      existingPoCount: activePOsForPI.length,
      coveredCount,
      groups: Array.from(groups.entries()).map(([sup, stats]) => ({ sup, ...stats })),
    };
  }, [selectedPiId, approvedPIs, state.supplierPOs, state.priceBook]);

  const handleAutoGenerateGroupedPOs = () => {
    if (!selectedPiId) {
      notify('Select a Customer PI first.', 'error');
      return;
    }
    const res = autoGenerateProcurementFromPI(selectedPiId, {
      expectedDeliveryDate,
      checkStockNetting,
    });
    if (!res.ok) {
      notify(res.error || 'Duplicate or invalid PO generation blocked.', 'error');
      return;
    }
    const createdPOs = res.createdPOs || [];
    notify(
      `Generated ${createdPOs.length} supplier-grouped PO(s): ${createdPOs
        .map((p) => `${p.poNumber} (${p.supplierName})`)
        .join(', ')}`,
      'success'
    );
    setSelectedPiId('');
  };

  const handleSelectSupplier = (name: string) => {
    if (editingId && selectedPiId && !allowSupplierChange) {
      notify(
        'Purchase Team cannot manually change the approved supplier on a PI-linked PO without Manager / PD approval.',
        'error'
      );
      return;
    }
    setSupplierName(name);
    const found = uniqueSuppliers.find((s) => s.name === name);
    if (found) {
      setSupplierAddress(found.address);
      setSupplierContact(found.contact);
      setSupplierEmail(found.email);
    }
    const editingPo = editingId
      ? state.supplierPOs.find((p) => p.id === editingId)
      : undefined;
    const isLockedIssuedPo =
      Boolean(editingPo) &&
      ['Issued to Supplier', 'Supplier Confirmed', 'Partially Received', 'Fully Received', 'Closed'].includes(
        editingPo!.status
      );
    if (!isLockedIssuedPo) {
      setLines((prev) =>
        prev.map((l) => {
          const pb = state.priceBook.find(
            (p) => p.supplierName === name && p.productCode === l.productCode
          );
          if (!pb) return l;
          return {
            ...l,
            unitPriceUsd: pb.netPoUnitPriceUsd,
            lineTotalUsd: l.orderQty * pb.netPoUnitPriceUsd,
          };
        })
      );
    }
  };

  const updateLine = (lineId: string, patch: Partial<SupplierPOLine>) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const next = { ...l, ...patch };
        const pktSize = Math.max(1, next.pcsPerPacket || 1);
        next.totalPackets = Math.max(1, Math.ceil((next.orderQty || 0) / pktSize));
        next.lineTotalUsd = (next.orderQty || 0) * (next.unitPriceUsd || 0);
        return next;
      })
    );
  };

  const totals = useMemo(() => {
    return {
      totalQty: lines.reduce((s, l) => s + (l.orderQty || 0), 0),
      totalAmountUsd: lines.reduce((s, l) => s + (l.lineTotalUsd || 0), 0),
      totalPackets: lines.reduce((s, l) => s + (l.totalPackets || 0), 0),
    };
  }, [lines]);

  const resetForm = (nextList = state.supplierPOs) => {
    setEditingId(null);
    setPoNumber(getNextPONumber(nextList));
    setPoDate('2026-11-14');
    setSelectedPiId('');
    setRetailer(state.settings.retailers[0] || 'JAJU');
    setSupplierName('');
    setSupplierAddress('');
    setSupplierContact('');
    setSupplierEmail('');
    setDeliverTo(state.settings.dhamraiStoreAddress);
    setExpectedDeliveryDate('2026-11-21');
    setConversionRate(String(state.settings.defaultUsdToBdtRate));
    setAmendmentReason('');
    setLines([]);
  };

  const handleSavePO = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to issue or edit Supplier POs.', 'error');
      return;
    }
    if (!poNumber.trim() || !supplierName.trim()) {
      notify('PO Number and Supplier Name are required.', 'error');
      return;
    }
    if (lines.length === 0) {
      notify('Use Auto-Generate POs above or edit an existing PO.', 'error');
      return;
    }

    const supMaster = state.supplierMasters.find(
      (s) => s.name.trim().toUpperCase() === supplierName.trim().toUpperCase()
    );
    if (supMaster && supMaster.approvalStatus !== 'Approved') {
      notify(`Blocked: Supplier ${supMaster.name} is "${supMaster.approvalStatus}" (must be Approved).`, 'error');
      return;
    }

    const linkedPi = approvedPIs.find((p) => p.id === selectedPiId);
    const existing = editingId ? state.supplierPOs.find((p) => p.id === editingId) : undefined;
    const isAmendment =
      existing &&
      (existing.totalQty !== totals.totalQty ||
        Math.abs(existing.totalAmountUsd - totals.totalAmountUsd) > 0.01);

    const nextAmendments = isAmendment
      ? [
          ...(existing.amendments || []),
          {
            amendmentNo: (existing.amendments?.length || 0) + 1,
            date: '2026-11-14',
            amendedBy: currentUser.fullName,
            reason: amendmentReason.trim() || 'Qty / Price revision',
            previousTotalUsd: existing.totalAmountUsd,
            previousTotalQty: existing.totalQty,
          },
        ]
      : existing?.amendments || [];

    const resolvedTax = existing
      ? resolvePoTaxModes(existing)
      : resolveSupplierDefaultTaxModes(supMaster);

    const po: SupplierPO = {
      id: editingId || `po-${Date.now()}`,
      poNumber: poNumber.trim(),
      poDate,
      piId: linkedPi?.id || existing?.piId || '',
      piNumber: linkedPi?.piNumber || existing?.piNumber || 'DIRECT-PO',
      prNumber: existing?.prNumber,
      retailer,
      supplierName: supplierName.trim(),
      supplierAddress: supplierAddress.trim(),
      supplierContact: supplierContact.trim(),
      supplierEmail: supplierEmail.trim(),
      deliverTo: deliverTo.trim(),
      expectedDeliveryDate,
      vdsMode: resolvedTax.vdsMode,
      tdsMode: resolvedTax.tdsMode,
      vdsTdsMode: deriveLegacyVdsTdsMode(resolvedTax.vdsMode, resolvedTax.tdsMode),
      conversionRate: Number(conversionRate) || 120,
      status: existing?.status || 'Draft',
      createdBy: existing?.createdBy || currentUser.fullName,
      approvedBy: existing?.approvedBy,
      issuedAt: existing?.issuedAt,
      acknowledgedAt: existing?.acknowledgedAt,
      supplierConfirmRef: existing?.supplierConfirmRef,
      approvalHistory: existing?.approvalHistory || [],
      amendments: nextAmendments,
      reprintCount: existing?.reprintCount || 0,
      lines,
      totalQty: totals.totalQty,
      totalAmountUsd: totals.totalAmountUsd,
      totalPackets: totals.totalPackets,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    if (existing && isPoApprovalLocked(existing)) {
      const diff = computePoChangeDiff(existing, po);
      if (diff.hasCommercialChanges) {
        setPoChangeDraft({ existing, proposed: po });
        return;
      }
    }

    const saveRes = upsertSupplierPO(po);
    if (!saveRes.ok) {
      notify(saveRes.error || 'Could not save Supplier PO.', 'error');
      return;
    }
    notify(
      editingId
        ? `Updated PO ${po.poNumber}${isAmendment ? ' (Amendment Logged)' : ''}`
        : `Saved Supplier PO ${po.poNumber}`
    );
    resetForm([po, ...state.supplierPOs]);
  };

  const handleEditPO = (po: SupplierPO) => {
    setEditingId(po.id);
    setPoNumber(po.poNumber);
    setPoDate(po.poDate);
    setSelectedPiId(po.piId);
    setRetailer(po.retailer);
    setSupplierName(po.supplierName);
    setSupplierAddress(po.supplierAddress);
    setSupplierContact(po.supplierContact);
    setSupplierEmail(po.supplierEmail);
    setDeliverTo(po.deliverTo);
    setExpectedDeliveryDate(po.expectedDeliveryDate);
    setConversionRate(String(po.conversionRate));
    setLines(po.lines);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWorkflowStep = (po: SupplierPO, nextStatus: POStatus, extra?: Partial<SupplierPO>) => {
    if ((nextStatus === 'Approved' || nextStatus === 'Closed') && !can('Approve')) {
      notify('Current user role lacks Approve permission.', 'error');
      return;
    }
    if (nextStatus === 'Cancelled') {
      const hasGrn = state.grnStock.some(
        (g) => g.poId === po.id && g.verificationStatus !== 'Rejected'
      );
      if (hasGrn) {
        notify(`Cannot cancel ${po.poNumber}: GRN receipts already logged.`, 'error');
        return;
      }
    }
    if (nextStatus === 'Closed') {
      const grnAccepted = state.grnStock
        .filter((g) => g.poId === po.id && g.verificationStatus !== 'Rejected')
        .reduce((s, g) => s + g.totalAcceptedQty, 0);
      if (grnAccepted < po.totalQty) {
        notify(
          `Warning: Closing ${po.poNumber} with open balance (${formatNumber(po.totalQty - grnAccepted)} Pcs not GRN-accepted).`,
          'warning'
        );
      }
    }

    const historyEntry = {
      id: `ah-po-${Date.now()}`,
      date: '2026-11-14',
      userName: currentUser.fullName,
      userRole: currentUser.role,
      previousStatus: po.status,
      newStatus: nextStatus,
      remarks: extra?.supplierConfirmRef
        ? `Supplier Confirmation Ref: ${extra.supplierConfirmRef}`
        : `Transitioned to ${nextStatus}`,
    };

    upsertSupplierPO({
      ...po,
      ...extra,
      status: nextStatus,
      approvedBy: nextStatus === 'Approved' ? currentUser.fullName : po.approvedBy,
      issuedAt: nextStatus === 'Issued to Supplier' ? '2026-11-14' : po.issuedAt,
      approvalHistory: [historyEntry, ...(po.approvalHistory || [])],
    });
    notify(`PO ${po.poNumber} moved to ${nextStatus}.`, 'success');
  };

  const handleConfirmAck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ackModalPO) return;
    handleWorkflowStep(ackModalPO, 'Acknowledged', {
      acknowledgedAt: ackDate,
      supplierConfirmRef: ackRef.trim() || 'CONFIRMED-BY-EMAIL',
    });
    setAckModalPO(null);
    setAckRef('');
  };

  const columns: DataColumn<SupplierPO>[] = [
    {
      key: 'poNumber',
      header: 'PO Number & Date',
      sortValue: (r) => r.poNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.poNumber}</p>
          <p className="text-[11px] text-[#64748B]">
            {formatDate(r.poDate)} · PI: <span className="font-mono-tabular font-semibold">{r.piNumber}</span>
          </p>
          {(r.amendments?.length || 0) > 0 && (
            <span className="text-[10px] font-semibold text-[#4F46E5]">
              {r.amendments!.length} Amendment(s)
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier & Buyer',
      sortValue: (r) => r.supplierName,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.supplierName}</p>
          <p className="text-[11px] text-[#64748B]">
            {r.retailer} · {r.lines.length} SKU(s) · Due: {formatDate(r.expectedDeliveryDate)}
          </p>
          {r.supplierConfirmRef && (
            <p className="text-[10px] text-[#047857] font-mono-tabular">
              Ack Ref: {r.supplierConfirmRef}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Order Qty / Packets',
      align: 'right',
      sortValue: (r) => r.totalQty,
      render: (r) => (
        <div className="tabular-nums">
          <p className="font-mono-tabular font-bold text-[#0F172A]">
            {formatNumber(r.totalQty)} Pcs
          </p>
          <p className="text-[11px] text-[#64748B]">
            {r.totalPackets} Packets · Prints: {r.reprintCount || 0}
          </p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Net PO Value',
      align: 'right',
      sortValue: (r) => r.totalAmountUsd,
      render: (r) => (
        <span className="font-mono-tabular font-bold text-[#065F46]">
          {formatCurrencyUsd(r.totalAmountUsd)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'PO Workflow Status',
      sortValue: (r) => r.status,
      render: (r) => {
        const latestReq = poLatestRequestMap.get(r.id);
        return (
          <div className="space-y-1">
            <StatusBadge label={r.status} tone={getToneForStatus(r.status)} />
            {latestReq && (
              <div>
                <span
                  className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                    latestReq.status === 'Pending'
                      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                      : latestReq.status === 'Approved'
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  }`}
                  title={latestReq.decisionRemarks || latestReq.summary}
                >
                  PO Change: {latestReq.status}
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
            {r.status === 'Draft' && (
              <button
                type="button"
                onClick={() => handleWorkflowStep(r, 'Submitted')}
                className="text-[10px] font-semibold text-[#4F46E5] hover:underline"
              >
                Submit →
              </button>
            )}
            {(r.status === 'Submitted' || r.status === 'Procurement Review' || r.status === 'Finance Approval') && (
              <button
                type="button"
                onClick={() => handleWorkflowStep(r, 'Approved')}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#059669] hover:underline"
              >
                <Check className="h-3 w-3" />
                Approve
              </button>
            )}
            {(r.status === 'Approved' || r.status === 'Open') && (
              <button
                type="button"
                onClick={() => handleWorkflowStep(r, 'Issued to Supplier')}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#9E1B32] hover:underline"
              >
                <Send className="h-3 w-3" />
                Issue to Supplier
              </button>
            )}
            {r.status === 'Issued to Supplier' && (
              <button
                type="button"
                onClick={() => {
                  setAckModalPO(r);
                  setAckRef('');
                  setAckDate('2026-11-14');
                }}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#047857] hover:underline"
              >
                <CheckCircle2 className="h-3 w-3" />
                Supplier Ack
              </button>
            )}
            {r.status === 'GRN Completed' && (
              <button
                type="button"
                onClick={() => handleWorkflowStep(r, 'Closed')}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#334155] hover:underline"
              >
                <Lock className="h-3 w-3" />
                Close PO
              </button>
            )}
          </div>
        </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Print & Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPrintingPO(r)}
            className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#7D1527]"
            title="Preview & Print PO"
          >
            <Printer className="h-3 w-3" />
            <span>PO</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSupplierPOPdf(r, state)}
            className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46]"
            title="Download PO PDF"
          >
            <FileDown className="h-3 w-3" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setPrintingStickersPO(r)}
            className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#334155]"
            title="Generate 7-Point Packet Labels"
          >
            <Tag className="h-3 w-3" />
            <span>7-Pt</span>
          </button>
          <button
            type="button"
            onClick={() => setHistoryPoId(r.id)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            title="View PO Change History Table"
          >
            <History className="h-3 w-3 text-[#1D4ED8]" />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() => handleEditPO(r)}
            className="rounded-md border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          {r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => {
                setStandaloneTargetPo(r);
                setStandalonePoChangeOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
              title="Request Price / Product Change for this PO (Super Admin approval)"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>Change</span>
            </button>
          )}
          {r.status !== 'Cancelled' && r.status !== 'Closed' && r.status !== 'GRN Completed' && (
            <button
              type="button"
              onClick={() => handleWorkflowStep(r, 'Cancelled')}
              className="p-1 rounded-md border border-[#FDE68A] text-[#B45309] hover:bg-[#FFFBEB]"
              title="Cancel PO"
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!can('Delete Draft')) {
                notify('Permission denied.', 'error');
                return;
              }
              const hasGrn = state.grnStock.some((g) => g.poId === r.id);
              if (hasGrn) {
                notify(`Cannot delete ${r.poNumber}: GRN receipts already logged.`, 'error');
                return;
              }
              deleteSupplierPO(r.id);
              notify(`Deleted PO ${r.poNumber}`, 'info');
            }}
            className="p-1 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  return (
    <div className="space-y-2.5">
      <div>
        <h1 className="text-lg font-bold text-[#0F172A]">
          Supplier Purchase Order (PO) — Automatic Supplier Grouping & 7-Point Labels
        </h1>
        <p className="text-xs text-[#64748B]">
          Rule 2 Enforced: 1 Approved PI automatically generates 1 PO per unique Supplier for that PI (never mixes suppliers or different PIs, and blocks duplicate PO generation).
        </p>
      </div>

      <ArrangeableBlockGrid
        layoutId="supplier-po:sections"
        gridClassName="space-y-2.5"
        items={[
          {
            key: 'generatorForm',
            title: 'Section 01 — Auto-Generate & Edit Supplier PO',
            render: () => (
              <MintSection
                stepNumber="01"
                title={
                  editingId
                    ? `Edit / Amend Supplier PO (${poNumber})`
                    : `Auto-Generate Supplier-Grouped POs (${poNumber})`
                }
                subtitle="Select an Approved Customer PI to preview & auto-generate one PO per supplier, or edit an existing PO"
              >
                <div className="space-y-2">
                  {/* Rule 2: Supplier-Grouped PO Generator */}
                  {!editingId && (
                    <div className="rounded-lg border border-[#A7F3D0] bg-white p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <FileDown className="h-4 w-4 text-[#10B981]" />
                          <div>
                            <p className="text-xs font-bold text-[#065F46]">
                              Auto-Generate Supplier-Grouped POs from PI (Rule 2)
                            </p>
                            <p className="text-[11px] text-[#475569]">
                              Reads frozen supplier & purchase price snapshots from the selected PI and creates 1 PO per Supplier
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#334155] mr-2">
                            <input
                              type="checkbox"
                              checked={checkStockNetting}
                              onChange={(e) => setCheckStockNetting(e.target.checked)}
                            />
                            <span>Net available stock</span>
                          </label>
                          <select
                            value={selectedPiId}
                            onChange={(e) => setSelectedPiId(e.target.value)}
                            className="h-10 sm:h-9 px-3 text-sm sm:text-xs font-semibold rounded-lg border border-[#10B981] bg-[#ECFDF5] text-[#065F46] w-full sm:w-auto sm:min-w-[280px] max-w-full"
                          >
                            <option value="">-- Select Approved Customer PI to Generate POs --</option>
                            {approvedPIs.map((pi) => (
                              <option key={pi.id} value={pi.id}>
                                {pi.piNumber} · {pi.customerName} ({pi.retailer} · {pi.status} ·{' '}
                                {pi.lines.length} SKUs)
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!selectedPiId}
                            onClick={handleAutoGenerateGroupedPOs}
                            className="h-9 px-3.5 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] disabled:opacity-50 inline-flex items-center gap-1.5"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Generate Supplier POs</span>
                          </button>
                        </div>
                      </div>

                      {piPreview && (
                        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#0F172A]">
                              Grouping Preview for {piPreview.pi.piNumber} (
                              {piPreview.pi.lines.length} PI lines):
                            </span>
                            <span className="text-[11px] text-[#64748B]">
                              Existing active POs for this PI:{' '}
                              <strong>{piPreview.existingPoCount}</strong> · Covered lines:{' '}
                              <strong>{piPreview.coveredCount}</strong>
                            </span>
                          </div>
                          {piPreview.groups.length === 0 ? (
                            <p className="text-[#B91C1C] font-semibold">
                              Duplicate Blocked: All lines of {piPreview.pi.piNumber} already have
                              active Supplier POs.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {piPreview.groups.map((g) => (
                                <span
                                  key={g.sup}
                                  className="inline-flex items-center gap-1.5 rounded-md bg-white border border-[#CBD5E1] px-2.5 py-1 text-[11px]"
                                >
                                  <strong className="text-[#9E1B32]">{g.sup}</strong>
                                  <span className="text-[#475569]">
                                    → {g.count} line(s) · {formatNumber(g.totalQty)} Pcs
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Edit / Manual PO Details Form */}
                  {(editingId || lines.length > 0) && (
                    <form onSubmit={handleSavePO} className="space-y-2">
                      <ArrangeableFieldGrid
                        layoutId="supplier-po:po-form"
                        gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                        items={[
                          {
                            key: 'poNumber',
                            label: 'PO Number',
                            render: () => (
                              <input
                                type="text"
                                required
                                value={poNumber}
                                onChange={(e) => setPoNumber(e.target.value)}
                                className={`${inputCls} font-mono-tabular font-bold`}
                              />
                            ),
                          },
                          {
                            key: 'poDate',
                            label: 'PO Date',
                            render: () => (
                              <DateInput
                                value={poDate}
                                onChange={setPoDate}
                                className={inputCls}
                              />
                            ),
                          },
                          {
                            key: 'supplierName',
                            label: 'Supplier *',
                            extraLabelActions:
                              editingId && selectedPiId && !allowSupplierChange ? (
                                <Lock className="h-3 w-3 text-[#64748B]" />
                              ) : undefined,
                            render: () => (
                              <select
                                value={supplierName}
                                disabled={Boolean(editingId && selectedPiId && !allowSupplierChange)}
                                onChange={(e) => handleSelectSupplier(e.target.value)}
                                className={`${inputCls} disabled:bg-[#F8FAFC]`}
                              >
                                <option value="">-- Select Supplier --</option>
                                {uniqueSuppliers.map((s) => (
                                  <option key={s.name} value={s.name}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            ),
                          },
                          {
                            key: 'retailer',
                            label: 'Retailer / Buyer',
                            render: () => (
                              <select
                                value={retailer}
                                onChange={(e) => setRetailer(e.target.value)}
                                className={inputCls}
                              >
                                {state.settings.retailers.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            ),
                          },
                          {
                            key: 'supplierAddress',
                            label: 'Supplier Address',
                            className: 'sm:col-span-2',
                            render: () => (
                              <input
                                type="text"
                                value={supplierAddress}
                                onChange={(e) => setSupplierAddress(e.target.value)}
                                className={inputCls}
                              />
                            ),
                          },
                          {
                            key: 'expectedDeliveryDate',
                            label: 'Expected Delivery Date',
                            render: () => (
                              <DateInput
                                value={expectedDeliveryDate}
                                onChange={setExpectedDeliveryDate}
                                className={inputCls}
                              />
                            ),
                          },
                          {
                            key: 'conversionRate',
                            label: 'Conv Rate (BDT/USD)',
                            render: () => (
                              <input
                                type="number"
                                step="0.01"
                                value={conversionRate}
                                onChange={(e) => setConversionRate(e.target.value)}
                                className={inputCls}
                              />
                            ),
                          },
                          {
                            key: 'deliverTo',
                            label: 'Deliver To Address',
                            className: 'sm:col-span-2',
                            render: () => (
                              <input
                                type="text"
                                value={deliverTo}
                                onChange={(e) => setDeliverTo(e.target.value)}
                                className={inputCls}
                              />
                            ),
                          },
                          {
                            key: 'supplierContact',
                            label: 'Supplier Contact',
                            render: () => (
                              <input
                                type="text"
                                value={supplierContact}
                                onChange={(e) => setSupplierContact(e.target.value)}
                                className={inputCls}
                              />
                            ),
                          },
                          {
                            key: 'supplierEmail',
                            label: 'Supplier Email',
                            render: () => (
                              <input
                                type="email"
                                value={supplierEmail}
                                onChange={(e) => setSupplierEmail(e.target.value)}
                                className={inputCls}
                              />
                            ),
                          },
                        ]}
                      />

                      {editingId && (
                        <div>
                          <label className={labelCls}>
                            Amendment Reason (logged in PO Revision History if qty/price changes)
                          </label>
                          <input
                            type="text"
                            value={amendmentReason}
                            onChange={(e) => setAmendmentReason(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      )}

                      <div className="rounded-lg border border-[#A7F3D0] bg-white p-3.5">
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD]">
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337]">
                                  Product / Description
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Order Qty
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Net Price ($)
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Pcs / Packet
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-center">
                                  Total Packets
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Line Total ($)
                                </th>
                                <th className="px-2 py-2" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F5F9]">
                              {lines.map((line) => (
                                <tr key={line.id}>
                                  <td className="px-2 py-2 text-xs max-w-[260px]">
                                    <p className="font-mono-tabular font-bold text-[#9E1B32]">
                                      {line.productCode} ({line.color}/{line.sizeMark})
                                    </p>
                                    <p
                                      className="text-[11px] text-[#475569] truncate"
                                      title={line.description}
                                    >
                                      {line.description}
                                    </p>
                                  </td>
                                  <td className="px-2 py-2 text-right">
                                    <input
                                      type="number"
                                      min={1}
                                      value={line.orderQty}
                                      onChange={(e) =>
                                        updateLine(line.id, {
                                          orderQty: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      className="h-8 w-24 px-2 text-xs text-right font-mono-tabular rounded border border-[#CBD5E1]"
                                    />
                                  </td>
                                  <td className="px-2 py-2 text-right">
                                    <input
                                      type="number"
                                      step="0.00001"
                                      min={0}
                                      value={line.unitPriceUsd}
                                      onChange={(e) =>
                                        updateLine(line.id, {
                                          unitPriceUsd: Math.max(0, Number(e.target.value) || 0),
                                        })
                                      }
                                      className="h-8 w-24 px-2 text-xs text-right font-mono-tabular rounded border border-[#CBD5E1]"
                                    />
                                  </td>
                                  <td className="px-2 py-2 text-right">
                                    <input
                                      type="number"
                                      min={1}
                                      value={line.pcsPerPacket}
                                      onChange={(e) =>
                                        updateLine(line.id, {
                                          pcsPerPacket: Math.max(1, Number(e.target.value) || 1),
                                        })
                                      }
                                      className="h-8 w-20 px-2 text-xs text-right font-mono-tabular rounded border border-[#CBD5E1]"
                                    />
                                  </td>
                                  <td className="px-2 py-2 text-center font-mono-tabular text-xs font-bold text-[#0F172A]">
                                    {line.totalPackets}
                                  </td>
                                  <td className="px-2 py-2 text-right font-mono-tabular text-xs font-bold text-[#065F46]">
                                    {formatCurrencyUsd(line.lineTotalUsd)}
                                  </td>
                                  <td className="px-2 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLines((prev) => prev.filter((x) => x.id !== line.id))
                                      }
                                      className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span>
                            Total Qty:{' '}
                            <strong className="font-mono-tabular">
                              {formatNumber(totals.totalQty)} Pcs
                            </strong>
                          </span>
                          <span>
                            Total Packets:{' '}
                            <strong className="font-mono-tabular">{totals.totalPackets}</strong>
                          </span>
                          <span>
                            Net PO Value:{' '}
                            <strong className="font-mono-tabular text-[#9E1B32]">
                              {formatCurrencyUsd(totals.totalAmountUsd)}
                            </strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {editingId && (
                            <button
                              type="button"
                              onClick={() => resetForm()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Cancel Edit</span>
                            </button>
                          )}
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                          >
                            {editingId ? (
                              <Save className="h-3.5 w-3.5" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            <span>{editingId ? 'Update Supplier PO' : 'Save Supplier PO'}</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              </MintSection>
            ),
          },
          {
            key: 'poRegister',
            title: 'Section 02 — Supplier Purchase Orders Register',
            render: () => (
              <MintSection
                stepNumber="02"
                title="Supplier Purchase Orders Register"
                subtitle="Print Official POs, track supplier acknowledgements, or generate 7-Point Thermal Packet Labels"
                rightSlot={
                  <button
                    type="button"
                    onClick={() => {
                      setStandaloneTargetPo(null);
                      setStandalonePoChangeOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Request PO Price / Product Change</span>
                  </button>
                }
              >
                <div className="space-y-3">
                  <ModuleApprovalStatusStrip
                    requestTypes={['PO_CHANGE']}
                    title="Specific PO Change Request Status (Pending / Approved / Rejected)"
                  />
                  <DataTable
                    tableId="supplier-pos"
                    data={state.supplierPOs}
                    columns={columns}
                    rowKey={(r) => r.id}
                    searchPlaceholder="Search PO number, PI number, supplier, retailer..."
                    searchFilter={(r, q) =>
                      [r.poNumber, r.piNumber, r.supplierName, r.retailer, r.status]
                        .join(' ')
                        .toLowerCase()
                        .includes(q)
                    }
                  />
                </div>
              </MintSection>
            ),
          },
        ]}
      />

      <PrintPOModal po={printingPO} onClose={() => setPrintingPO(null)} />
      <PrintPacketStickersModal
        po={printingStickersPO}
        onPrinted={(targetPo) => {
          upsertSupplierPO({
            ...targetPo,
            reprintCount: (targetPo.reprintCount || 0) + 1,
          });
        }}
        onClose={() => setPrintingStickersPO(null)}
      />

      {/* Supplier Acknowledgement Modal */}
      {ackModalPO && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmAck}
            className="bg-white rounded-xl border border-[#E2E8F0] shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#9E1B32] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Supplier PO Acknowledgement — {ackModalPO.poNumber}</h3>
              <button type="button" onClick={() => setAckModalPO(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-[#475569]">
                Confirm acknowledgement from <strong>{ackModalPO.supplierName}</strong> for{' '}
                <strong>{formatNumber(ackModalPO.totalQty)} Pcs</strong>.
              </p>
              <div>
                <label className={labelCls}>Acknowledgement Date</label>
                <DateInput
                  required
                  value={ackDate}
                  onChange={setAckDate}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Supplier Confirmation Reference *</label>
                <input
                  type="text"
                  required
                  value={ackRef}
                  onChange={(e) => setAckRef(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAckModalPO(null)}
                  className="h-8 px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527]"
                >
                  Confirm Acknowledgement
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <SpecificPoChangeRequestModal
        open={Boolean(poChangeDraft) || standalonePoChangeOpen}
        supplierPOs={state.supplierPOs}
        artworks={state.artworks}
        suppliers={state.supplierMasters}
        grnStock={state.grnStock}
        supplierBills={state.supplierBills}
        initialPo={poChangeDraft?.existing || standaloneTargetPo || null}
        initialProposedPo={poChangeDraft?.proposed || null}
        onClose={() => {
          setPoChangeDraft(null);
          setStandalonePoChangeOpen(false);
          setStandaloneTargetPo(null);
        }}
        onSubmitRequest={({ poId, proposedPo, reason }) => {
          const res = requestPoChange({ poId, proposedPo, reason });
          if (!res.ok) {
            notify(res.error || 'Could not submit PO change request.', 'error');
            return;
          }
          notify(
            `PO change request for ${proposedPo.poNumber} sent to Super Admin. Existing PO remains unchanged until approved.`,
            'warning'
          );
          if (poChangeDraft) {
            resetForm();
          }
          setPoChangeDraft(null);
          setStandalonePoChangeOpen(false);
          setStandaloneTargetPo(null);
        }}
      />

      <POHistoryModal
        po={historyPo}
        auditLogs={state.auditLogs}
        onClose={() => setHistoryPoId(null)}
      />
    </div>
  );
};
