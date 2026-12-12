import React, { useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  AlertTriangle,
  CheckSquare,
  Copy,
  Download,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { evaluateThreeWayMatch } from '../services/erpEngine';
import { BillCompliance, BillStage, SupplierBill } from '../types/erp';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import {
  calculateBillPayable,
  computeAgingDays,
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  formatPoTaxSummary,
  getAgingBucket,
  getMissingComplianceDocs,
  resolvePoTaxModes,
} from '../utils/calculations';
import { exportBillsToExcel } from '../utils/excel';

const TODAY_ISO = '2026-11-14';

export const SupplierBillsView: React.FC = () => {
  const { state, currentUser, can, upsertSupplierBill, deleteSupplierBill, notify } = useErp();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [billRefNo, setBillRefNo] = useState('');
  const [billDate, setBillDate] = useState('2026-11-14');
  const [billedQty, setBilledQty] = useState('0');
  const [billedUnitPriceUsd, setBilledUnitPriceUsd] = useState('0');
  const [financeRate, setFinanceRate] = useState(
    String(state.settings.defaultUsdToBdtRate)
  );
  const [compliance, setCompliance] = useState<BillCompliance>({
    signedDhamraiChallan: false,
    mushak63Submitted: false,
    tinVerified: false,
    replacementSlaCleared: false,
  });
  const [requestedStage, setRequestedStage] = useState<BillStage>('Submitted to Finance');
  const [exceptionApproved, setExceptionApproved] = useState(false);
  const [exceptionRemarks, setExceptionRemarks] = useState('');
  const [notes, setNotes] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [printBill, setPrintBill] = useState<SupplierBill | null>(null);

  const getPoGrnSummary = (poId: string) => {
    const po = state.supplierPOs.find((p) => p.id === poId);
    if (!po) return null;

    const poGrns = state.grnStock.filter(
      (g) =>
        g.poId === poId &&
        g.verificationStatus !== 'Pending Verification' &&
        g.verificationStatus !== 'Rejected'
    );
    const grnAcceptedQty = poGrns.reduce((s, g) => s + g.totalAcceptedQty, 0);
    const latestGrnDate =
      poGrns.length > 0
        ? poGrns.map((g) => g.receiveDate).sort().slice(-1)[0]
        : po.poDate;
    const avgUnitPriceUsd =
      po.totalQty > 0
        ? po.totalAmountUsd / po.totalQty
        : po.lines[0]?.unitPriceUsd || 0;

    const pbSupplier = state.priceBook.find((pb) => pb.supplierName === po.supplierName);

    return {
      po,
      poOrderedQty: po.totalQty,
      grnAcceptedQty,
      latestGrnDate,
      avgUnitPriceUsd,
      supplierContact: pbSupplier?.contactPerson || po.supplierContact || po.supplierName,
      supplierPhone: pbSupplier?.phone || '',
      supplierEmail: pbSupplier?.email || po.supplierEmail || '',
    };
  };

  const selectedPoSummary = useMemo(
    () => (selectedPoId ? getPoGrnSummary(selectedPoId) : null),
    [selectedPoId, state.supplierPOs, state.grnStock, state.priceBook]
  );

  const missingDocs = useMemo(() => getMissingComplianceDocs(compliance), [compliance]);
  const allDocsComplete = missingDocs.length === 0;

  const threeWayMatch = useMemo(() => {
    const qty = Number(billedQty) || 0;
    const billUnit =
      Number(billedUnitPriceUsd) > 0
        ? Number(billedUnitPriceUsd)
        : selectedPoSummary?.avgUnitPriceUsd || 0;
    return evaluateThreeWayMatch({
      poOrderedQty: selectedPoSummary?.poOrderedQty || 0,
      poUnitPriceUsd: selectedPoSummary?.avgUnitPriceUsd || 0,
      grnAcceptedQty: selectedPoSummary?.grnAcceptedQty || 0,
      billedQty: qty,
      billedUnitPriceUsd: billUnit,
      complianceComplete: allDocsComplete,
      exceptionApprovedBy: exceptionApproved ? currentUser.fullName : undefined,
    });
  }, [billedQty, billedUnitPriceUsd, selectedPoSummary, allDocsComplete, exceptionApproved, currentUser.fullName]);

  const effectiveStage: BillStage = useMemo(() => {
    if (!allDocsComplete) return 'Docs Incomplete';
    if (requestedStage === 'Docs Incomplete') return 'Submitted to Finance';
    return requestedStage;
  }, [allDocsComplete, requestedStage]);

  const poTaxModes = useMemo(
    () => resolvePoTaxModes(selectedPoSummary?.po),
    [selectedPoSummary]
  );

  const liveCalc = useMemo(() => {
    const qty = Number(billedQty) || 0;
    const poUnitPrice = selectedPoSummary?.avgUnitPriceUsd || 0;
    const unitPrice = Number(billedUnitPriceUsd) > 0 ? Number(billedUnitPriceUsd) : poUnitPrice;
    const billedAmountUsd = qty * unitPrice;
    const rate = Number(financeRate) || 120;
    const payable = calculateBillPayable({
      billedAmountUsd,
      financeUsdToBdtRate: rate,
      vdsPct: state.settings.defaultVdsRatePct,
      tdsPct: state.settings.defaultTdsRatePct,
      applyVds: poTaxModes.vdsMode === 'including',
      applyTds: poTaxModes.tdsMode === 'including',
    });
    return { poUnitPrice, unitPrice, billedAmountUsd, ...payable };
  }, [billedQty, billedUnitPriceUsd, selectedPoSummary, financeRate, state.settings, poTaxModes]);

  // Aging Buckets Summary
  const agingBuckets = useMemo(() => {
    const map: Record<string, { count: number; amountBdt: number }> = {
      '0-3 Days': { count: 0, amountBdt: 0 },
      '4-7 Days': { count: 0, amountBdt: 0 },
      '8-15 Days': { count: 0, amountBdt: 0 },
      '16-30 Days': { count: 0, amountBdt: 0 },
      'Above 30 Days': { count: 0, amountBdt: 0 },
    };
    for (const b of state.supplierBills) {
      if (b.stage === 'Paid') continue;
      const out = Math.max(0, b.netPayableBdt - (b.amountPaidBdt || 0));
      const bucket = getAgingBucket(computeAgingDays(b.grnDate || b.billDate, TODAY_ISO));
      map[bucket].count += 1;
      map[bucket].amountBdt += out;
    }
    return map;
  }, [state.supplierBills]);

  const handleSelectPO = (poId: string) => {
    setSelectedPoId(poId);
    const summary = getPoGrnSummary(poId);
    if (summary) {
      setBilledQty(String(summary.grnAcceptedQty));
      setBilledUnitPriceUsd(summary.avgUnitPriceUsd.toFixed(5));
      setFinanceRate(String(summary.po.conversionRate || state.settings.defaultUsdToBdtRate));
      setExceptionApproved(false);
      setExceptionRemarks('');
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setSelectedPoId('');
    setBillRefNo('');
    setBillDate('2026-11-14');
    setBilledQty('0');
    setBilledUnitPriceUsd('0');
    setFinanceRate(String(state.settings.defaultUsdToBdtRate));
    setCompliance({
      signedDhamraiChallan: false,
      mushak63Submitted: false,
      tinVerified: false,
      replacementSlaCleared: false,
    });
    setRequestedStage('Submitted to Finance');
    setExceptionApproved(false);
    setExceptionRemarks('');
    setNotes('');
  };

  const handleSaveBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save Supplier Bills.', 'error');
      return;
    }
    if (!selectedPoSummary) {
      notify('Please select a Supplier PO.', 'error');
      return;
    }
    const qty = Number(billedQty) || 0;
    if (qty <= 0) {
      notify('Billed Qty must be greater than zero.', 'error');
      return;
    }
    if (qty > selectedPoSummary.grnAcceptedQty && !exceptionApproved) {
      notify(
        `3-Way Match blocked: Billed Qty (${formatNumber(qty)}) exceeds Verified GRN Accepted Qty (${formatNumber(
          selectedPoSummary.grnAcceptedQty
        )}). Check Manager Exception Override if authorized.`,
        'error'
      );
      return;
    }
    if (
      (threeWayMatch.status === 'Price Mismatch' || threeWayMatch.status === 'Qty Mismatch') &&
      effectiveStage === 'Approved' &&
      !exceptionApproved
    ) {
      notify(
        `3-Way Match failed (${threeWayMatch.status}): Resolve mismatch or apply Manager Exception Override before approving.`,
        'error'
      );
      return;
    }
    if (exceptionApproved && !can('Approve')) {
      notify('Only Manager/Finance Approver roles can authorize 3-Way Match exceptions.', 'error');
      return;
    }

    const refTrim = billRefNo.trim() || `BILL-${Date.now().toString().slice(-4)}`;
    const dup = state.supplierBills.some(
      (b) =>
        b.id !== editingId &&
        b.supplierName === selectedPoSummary.po.supplierName &&
        b.billRefNo.toLowerCase() === refTrim.toLowerCase()
    );
    if (dup) {
      notify(`Duplicate invoice number "${refTrim}" already exists for ${selectedPoSummary.po.supplierName}.`, 'error');
      return;
    }

    const existing = editingId ? state.supplierBills.find((b) => b.id === editingId) : undefined;
    const bill: SupplierBill = {
      id: editingId || `bill-${Date.now()}`,
      billRefNo: refTrim,
      poId: selectedPoSummary.po.id,
      poNumber: selectedPoSummary.po.poNumber,
      supplierName: selectedPoSummary.po.supplierName,
      supplierContact: selectedPoSummary.supplierContact,
      supplierPhone: selectedPoSummary.supplierPhone,
      supplierEmail: selectedPoSummary.supplierEmail,
      grnDate: selectedPoSummary.latestGrnDate,
      billDate,
      poOrderedQty: selectedPoSummary.poOrderedQty,
      billedQty: qty,
      grnAcceptedQty: selectedPoSummary.grnAcceptedQty,
      poUnitPriceUsd: liveCalc.poUnitPrice,
      billedUnitPriceUsd: liveCalc.unitPrice,
      billedAmountUsd: liveCalc.billedAmountUsd,
      financeUsdToBdtRate: Number(financeRate) || 120,
      grossBdt: liveCalc.grossBdt,
      vdsBdt: liveCalc.vdsBdt,
      tdsBdt: liveCalc.tdsBdt,
      netPayableBdt: liveCalc.netPayableBdt,
      amountPaidBdt: existing?.amountPaidBdt || (effectiveStage === 'Paid' ? liveCalc.netPayableBdt : 0),
      compliance,
      threeWayMatchStatus: threeWayMatch.status,
      exceptionApprovedBy: exceptionApproved ? currentUser.fullName : existing?.exceptionApprovedBy,
      exceptionRemarks: exceptionApproved ? exceptionRemarks.trim() : existing?.exceptionRemarks,
      stage: effectiveStage,
      notes: notes.trim(),
      paidDate: effectiveStage === 'Paid' ? TODAY_ISO : existing?.paidDate,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    upsertSupplierBill(bill);
    notify(
      effectiveStage === 'Docs Incomplete'
        ? `Saved ${bill.billRefNo} — Locked as Docs Incomplete / On Hold`
        : `Saved ${bill.billRefNo} (${effectiveStage} · 3-Way Match: ${threeWayMatch.status})`
    );
    resetForm();
  };

  const handleEditBill = (b: SupplierBill) => {
    setEditingId(b.id);
    setSelectedPoId(b.poId);
    setBillRefNo(b.billRefNo);
    setBillDate(b.billDate);
    setBilledQty(String(b.billedQty));
    setBilledUnitPriceUsd(String((b.billedUnitPriceUsd ?? b.poUnitPriceUsd).toFixed(5)));
    setFinanceRate(String(b.financeUsdToBdtRate));
    setCompliance(b.compliance);
    setRequestedStage(b.stage);
    setExceptionApproved(Boolean(b.exceptionApprovedBy));
    setExceptionRemarks(b.exceptionRemarks || '');
    setNotes(b.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyFollowup = async (b: SupplierBill) => {
    const missing = getMissingComplianceDocs(b.compliance);
    const contact = b.supplierContact || b.supplierName;
    const msg =
      missing.length > 0
        ? `Dear ${contact} (${b.supplierName}),\n\nRegarding our PO: ${b.poNumber} (Bill Ref: ${b.billRefNo}, GRN Accepted Qty: ${formatNumber(
            b.grnAcceptedQty
          )} Pcs on ${formatDate(b.grnDate)}), your payment is currently ON HOLD due to the following missing compliance documents:\n${missing
            .map((m, i) => `${i + 1}. ${m}`)
            .join(
              '\n'
            )}\n\nPlease ensure Mainetti BIN (004781902-0406) & TIN (565566959909) are clearly mentioned and submit the pending documents immediately so Finance can release your BDT ${formatNumber(
            Math.round(b.netPayableBdt)
          )} net payable.\n\nRegards,\nAccounts Payable & Supply Chain\nMainetti TLA Solutions Bangladesh Pvt. Ltd.`
        : `Dear ${contact} (${b.supplierName}),\n\nUpdate on PO: ${b.poNumber} (Bill Ref: ${b.billRefNo}, Accepted Qty: ${formatNumber(
            b.grnAcceptedQty
          )} Pcs): All compliance documents are verified. Current Finance Pipeline Stage: ${
            b.stage
          }. Net Payable: BDT ${formatNumber(
            Math.round(b.netPayableBdt)
          )}.\n\nRegards,\nMainetti TLA Solutions Bangladesh Pvt. Ltd.`;

    try {
      await navigator.clipboard.writeText(msg);
      notify(`Copied follow-up message for ${b.supplierName} (${b.poNumber}) to clipboard!`);
    } catch {
      notify('Clipboard permission blocked; message logged.', 'warning');
    }
  };

  const filteredBills = useMemo(() => {
    if (stageFilter === 'ALL') return state.supplierBills;
    return state.supplierBills.filter((b) => b.stage === stageFilter);
  }, [state.supplierBills, stageFilter]);

  const columns: DataColumn<SupplierBill>[] = [
    {
      key: 'billRef',
      header: 'Bill & PO Reference',
      sortValue: (r) => r.poNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.poNumber}</p>
          <p className="text-[11px] text-[#475569]">
            {r.billRefNo} · {formatDate(r.billDate)}
          </p>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier & Contact',
      sortValue: (r) => r.supplierName,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.supplierName}</p>
          <p className="text-[11px] text-[#64748B]">
            {r.supplierContact} · {r.supplierPhone || r.supplierEmail}
          </p>
        </div>
      ),
    },
    {
      key: 'qtyAmt',
      header: 'Billed Qty / USD',
      align: 'right',
      sortValue: (r) => r.billedAmountUsd,
      render: (r) => (
        <div className="tabular-nums text-xs">
          <p className="font-mono-tabular font-semibold">
            {formatNumber(r.billedQty)} / {formatNumber(r.grnAcceptedQty)} Pcs
          </p>
          <p className="text-[11px] text-[#64748B]">
            {formatCurrencyUsd(r.billedAmountUsd)} @ ৳{r.financeUsdToBdtRate}
          </p>
        </div>
      ),
    },
    {
      key: 'netPayable',
      header: 'Net Payable / Paid / Bal',
      align: 'right',
      sortValue: (r) => r.netPayableBdt,
      render: (r) => {
        const paid = r.amountPaidBdt || 0;
        const bal = Math.max(0, r.netPayableBdt - paid);
        return (
          <div className="tabular-nums">
            <p className="font-mono-tabular text-xs font-bold text-[#065F46]">
              {formatCurrencyBdt(r.netPayableBdt, 0)}
            </p>
            <p className="text-[10px] text-[#64748B]">
              Paid: ৳{paid.toFixed(0)} · Bal: ৳{bal.toFixed(0)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'aging',
      header: 'Aging Bucket',
      align: 'right',
      sortValue: (r) => computeAgingDays(r.grnDate, TODAY_ISO),
      render: (r) => {
        const days = computeAgingDays(r.grnDate, TODAY_ISO);
        return (
          <div className="font-mono-tabular text-right">
            <span
              className={`text-xs font-bold ${
                days >= 5 && r.stage !== 'Paid' ? 'text-[#B91C1C]' : 'text-[#334155]'
              }`}
            >
              {days}d
            </span>
            <p className="text-[10px] text-[#64748B]">{getAgingBucket(days)}</p>
          </div>
        );
      },
    },
    {
      key: 'compliance',
      header: 'Compliance, 3-Way Match & Stage',
      sortValue: (r) => r.stage,
      render: (r) => {
        const missing = getMissingComplianceDocs(r.compliance);
        const matchStatus = r.threeWayMatchStatus || 'Matched';
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge
                label={r.stage === 'Docs Incomplete' ? 'Docs Incomplete / On Hold' : r.stage}
                tone={getToneForStatus(r.stage)}
              />
              <StatusBadge
                label={`3W: ${matchStatus}`}
                tone={
                  matchStatus === 'Matched'
                    ? 'success'
                    : matchStatus === 'Exception Approved'
                    ? 'indigo'
                    : 'danger'
                }
              />
            </div>
            {missing.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {missing.map((m) => (
                  <span
                    key={m}
                    className="inline-block rounded bg-[#FEF2F2] border border-[#FECACA] px-1.5 py-0.5 text-[10px] font-semibold text-[#991B1B]"
                  >
                    Missing: {m}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPrintBill(r)}
            className="p-1.5 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
            title="Print Supplier Bill Summary"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleCopyFollowup(r)}
            className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#334155]"
            title="Copy WhatsApp/Email Follow-up Reminder"
          >
            <Copy className="h-3 w-3" />
            <span>Follow-up</span>
          </button>
          <button
            type="button"
            onClick={() => handleEditBill(r)}
            className="rounded-md border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              if (!can('Delete Draft')) {
                notify('Permission denied.', 'error');
                return;
              }
              deleteSupplierBill(r.id);
              notify(`Deleted Bill ${r.billRefNo}`, 'info');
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0F172A]">
            Supplier Bill Follow-up, Aging & Accounts Payable (AP)
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            exportBillsToExcel(filteredBills);
            notify('Exported Supplier Bills AP register to .xlsx');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
        >
          <Download className="h-3.5 w-3.5 text-[#9E1B32]" />
          <span>Export AP (.xlsx)</span>
        </button>
      </div>

      <ArrangeableBlockGrid
        layoutId="supplier-bills:sections"
        gridClassName="space-y-2.5"
        items={[
          {
            key: 'agingBuckets',
            title: 'AP Aging Buckets Strip',
            render: () => (
              <ArrangeableBlockGrid
                layoutId="supplier-bills:aging-buckets"
                gridClassName="grid grid-cols-2 sm:grid-cols-5 gap-3"
                items={Object.entries(agingBuckets).map(([bucket, stats]) => ({
                  key: bucket,
                  title: bucket,
                  render: () => (
                    <div className="bg-white border border-[#E5E7EB] rounded-lg p-3 h-full">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">{bucket}</p>
                      <p className="text-sm font-bold text-[#0F172A] font-mono-tabular mt-0.5">
                        {formatCurrencyBdt(stats.amountBdt, 0)}
                      </p>
                      <p className="text-[11px] text-[#64748B]">{stats.count} unpaid bill(s)</p>
                    </div>
                  ),
                }))}
              />
            ),
          },
          {
            key: 'billForm',
            title: '01 · Log & Audit Supplier Bill',
            render: () => (
              <MintSection
                stepNumber="01"
                title={editingId ? `Review Supplier Bill (${billRefNo})` : 'Log & Audit Supplier Bill'}
                subtitle="If any of the 4 compliance checkboxes is unchecked, bill is automatically locked as Docs Incomplete / On Hold"
              >
                <form onSubmit={handleSaveBill} className="space-y-2">
                  <ArrangeableFieldGrid
                    layoutId="supplier-bills:main-form"
                    gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                    items={[
                      {
                        key: 'selectedPoId',
                        label: 'Link Supplier PO *',
                        labelClassName: labelCls,
                        render: () => (
                          <select
                            value={selectedPoId}
                            onChange={(e) => handleSelectPO(e.target.value)}
                            className={inputCls}
                          >
                            <option value="">-- Select PO --</option>
                            {state.supplierPOs.map((po) => (
                              <option key={po.id} value={po.id}>
                                {po.poNumber} · {po.supplierName}
                              </option>
                            ))}
                          </select>
                        ),
                      },
                      {
                        key: 'billRefNo',
                        label: 'Supplier Bill / Invoice Ref *',
                        labelClassName: labelCls,
                        render: () => (
                          <input
                            type="text"
                            required
                            value={billRefNo}
                            onChange={(e) => setBillRefNo(e.target.value)}
                            className={inputCls}
                          />
                        ),
                      },
                      {
                        key: 'billDate',
                        label: 'Bill Date',
                        labelClassName: labelCls,
                        render: () => (
                          <DateInput
                            value={billDate}
                            onChange={setBillDate}
                            className={inputCls}
                          />
                        ),
                      },
                      {
                        key: 'billedQty',
                        label: `Billed Qty (GRN Verified: ${
                          selectedPoSummary ? formatNumber(selectedPoSummary.grnAcceptedQty) : 0
                        })`,
                        labelClassName: labelCls,
                        render: () => (
                          <input
                            type="number"
                            min={0}
                            value={billedQty}
                            onChange={(e) => setBilledQty(e.target.value)}
                            className={`${inputCls} font-mono-tabular font-bold`}
                          />
                        ),
                      },
                      {
                        key: 'billedUnitPriceUsd',
                        label: `Billed Unit Price ($)${
                          selectedPoSummary
                            ? ` (PO: $${selectedPoSummary.avgUnitPriceUsd.toFixed(5)})`
                            : ''
                        }`,
                        labelClassName: labelCls,
                        render: () => (
                          <input
                            type="number"
                            step="0.00001"
                            min={0}
                            value={billedUnitPriceUsd}
                            onChange={(e) => setBilledUnitPriceUsd(e.target.value)}
                            className={`${inputCls} font-mono-tabular`}
                          />
                        ),
                      },
                      {
                        key: 'financeRate',
                        label: 'Finance USD-to-BDT Rate',
                        labelClassName: labelCls,
                        render: () => (
                          <input
                            type="number"
                            step="0.01"
                            value={financeRate}
                            onChange={(e) => setFinanceRate(e.target.value)}
                            className={inputCls}
                          />
                        ),
                      },
                      {
                        key: 'stage',
                        label: 'Workflow Stage',
                        labelClassName: labelCls,
                        render: () => (
                          <select
                            value={effectiveStage}
                            disabled={!allDocsComplete}
                            onChange={(e) => setRequestedStage(e.target.value as BillStage)}
                            className={`${inputCls} ${
                              !allDocsComplete ? 'bg-[#FEF2F2] text-[#991B1B] font-semibold' : ''
                            }`}
                          >
                            <option value="GRN Done (Bill Pending)">GRN Done (Bill Pending)</option>
                            <option value="Docs Incomplete">Docs Incomplete / On Hold</option>
                            <option value="Submitted to Finance">Submitted to Finance</option>
                            <option value="Approved">Approved</option>
                            <option value="Partially Paid">Partially Paid</option>
                            <option value="Paid">Paid</option>
                          </select>
                        ),
                      },
                      {
                        key: 'notes',
                        label: 'Follow-up / Finance Notes',
                        labelClassName: labelCls,
                        render: () => (
                          <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className={inputCls}
                          />
                        ),
                      },
                    ]}
                  />

                  {/* 3-Way Match Live Panel */}
                  {selectedPoSummary && (
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                          <ShieldCheck className="h-4 w-4 text-[#9E1B32]" />
                          <span>Automated 3-Way Match (PO vs Verified GRN vs Supplier Bill)</span>
                        </div>
                        <StatusBadge
                          label={threeWayMatch.status}
                          tone={
                            threeWayMatch.status === 'Matched'
                              ? 'success'
                              : threeWayMatch.status === 'Exception Approved'
                              ? 'indigo'
                              : 'danger'
                          }
                        />
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-tabular">
                        <div className="rounded bg-white border border-[#E2E8F0] px-2.5 py-1.5">
                          <span className="text-[#64748B] block font-sans">PO Ordered Qty</span>
                          <strong>{formatNumber(selectedPoSummary.poOrderedQty)} Pcs</strong>
                        </div>
                        <div className="rounded bg-white border border-[#E2E8F0] px-2.5 py-1.5">
                          <span className="text-[#64748B] block font-sans">Verified GRN Qty</span>
                          <strong className="text-[#065F46]">
                            {formatNumber(selectedPoSummary.grnAcceptedQty)} Pcs
                          </strong>
                        </div>
                        <div className="rounded bg-white border border-[#E2E8F0] px-2.5 py-1.5">
                          <span className="text-[#64748B] block font-sans">PO Unit Price</span>
                          <strong>${selectedPoSummary.avgUnitPriceUsd.toFixed(5)}</strong>
                        </div>
                        <div className="rounded bg-white border border-[#E2E8F0] px-2.5 py-1.5">
                          <span className="text-[#64748B] block font-sans">Billed Unit Price</span>
                          <strong>${liveCalc.unitPrice.toFixed(5)}</strong>
                        </div>
                      </div>
                      {threeWayMatch.flags.length > 0 && (
                        <div className="text-[11px] text-[#991B1B] space-y-0.5">
                          {threeWayMatch.flags.map((f, i) => (
                            <p key={i}>• {f}</p>
                          ))}
                        </div>
                      )}
                      {(threeWayMatch.status !== 'Matched' || exceptionApproved) && (
                        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#E2E8F0]">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E1B32] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={exceptionApproved}
                              disabled={!can('Approve')}
                              onChange={(e) => setExceptionApproved(e.target.checked)}
                              className="h-3.5 w-3.5 accent-[#9E1B32]"
                            />
                            <span>Manager Exception Override</span>
                          </label>
                          {exceptionApproved && (
                            <input
                              type="text"
                              value={exceptionRemarks}
                              onChange={(e) => setExceptionRemarks(e.target.value)}
                              className="flex-1 min-w-[200px] h-8 px-2.5 text-xs rounded border border-[#CBD5E1] bg-white"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4 Mandatory Compliance Toggles */}
                  <div className="rounded-lg border border-[#A7F3D0] bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                        <CheckSquare className="h-4 w-4 text-[#10B981]" />
                        <span>4 Mandatory Accounts Payable Compliance Checks</span>
                      </div>
                      {!allDocsComplete && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 text-[11px] font-bold text-[#991B1B]">
                          <AlertTriangle className="h-3 w-3" />
                          <span>Locked: Docs Incomplete / On Hold</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {(
                        [
                          ['signedDhamraiChallan', 'Signed Dhamrai Store Delivery Challan Attached'],
                          ['mushak63Submitted', 'Mushak 6.3 Submitted with Mainetti BIN (004781902-0406)'],
                          ['tinVerified', 'TIN (565566959909) Verified on Bill'],
                          ['replacementSlaCleared', '3-Day Replacement SLA Cleared (No pending rejections)'],
                        ] as [keyof BillCompliance, string][]
                      ).map(([key, label]) => (
                        <label
                          key={key}
                          className={`flex items-center gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors text-xs font-medium ${
                            compliance[key]
                              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                              : 'border-[#FECACA] bg-[#FEF2F2]/60 text-[#7F1D1D]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={compliance[key]}
                            onChange={(e) =>
                              setCompliance((prev) => ({ ...prev, [key]: e.target.checked }))
                            }
                            className="h-4 w-4 accent-[#9E1B32] rounded"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>

                    {selectedPoSummary && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-[#334155]">
                        <span>
                          <strong className="text-[#0F172A]">PO Term #7 Applied:</strong>{' '}
                          {formatPoTaxSummary(poTaxModes.vdsMode, poTaxModes.tdsMode)}
                        </span>
                        <span className="font-mono-tabular text-[#475569]">
                          VDS:{' '}
                          {poTaxModes.vdsMode === 'including'
                            ? `${state.settings.defaultVdsRatePct}% Deducted`
                            : '0% (Excluded)'}{' '}
                          · TDS:{' '}
                          {poTaxModes.tdsMode === 'including'
                            ? `${state.settings.defaultTdsRatePct}% Deducted`
                            : '0% (Excluded)'}
                        </span>
                      </div>
                    )}

                    {/* Live Payable Math */}
                    <ArrangeableBlockGrid
                      layoutId="supplier-bills:payable-cards"
                      gridClassName="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-[#E2E8F0]"
                      items={[
                        {
                          key: 'billedUsd',
                          title: 'Billed USD',
                          render: () => (
                            <div className="rounded bg-[#F8FAFC] p-2.5 border border-[#E2E8F0] h-full">
                              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                                Billed USD
                              </span>
                              <span className="font-mono-tabular text-sm font-bold text-[#0F172A]">
                                {formatCurrencyUsd(liveCalc.billedAmountUsd)}
                              </span>
                            </div>
                          ),
                        },
                        {
                          key: 'grossBdt',
                          title: 'Gross BDT',
                          render: () => (
                            <div className="rounded bg-[#F8FAFC] p-2.5 border border-[#E2E8F0] h-full">
                              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                                Gross BDT
                              </span>
                              <span className="font-mono-tabular text-sm font-bold text-[#0F172A]">
                                {formatCurrencyBdt(liveCalc.grossBdt, 2)}
                              </span>
                            </div>
                          ),
                        },
                        {
                          key: 'vdsDeduct',
                          title: 'VDS Deduct',
                          render: () => (
                            <div className="rounded bg-[#F8FAFC] p-2.5 border border-[#E2E8F0] h-full">
                              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                                VDS Deduct (
                                {poTaxModes.vdsMode === 'including'
                                  ? `${state.settings.defaultVdsRatePct}%`
                                  : 'Excl · 0%'}
                                )
                              </span>
                              <span
                                className={`font-mono-tabular text-sm font-bold ${
                                  poTaxModes.vdsMode === 'including'
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {poTaxModes.vdsMode === 'including' ? '-' : ''}
                                {formatCurrencyBdt(liveCalc.vdsBdt, 2)}
                              </span>
                            </div>
                          ),
                        },
                        {
                          key: 'tdsDeduct',
                          title: 'TDS Deduct',
                          render: () => (
                            <div className="rounded bg-[#F8FAFC] p-2.5 border border-[#E2E8F0] h-full">
                              <span className="text-[10px] font-semibold uppercase text-[#64748B] block">
                                TDS Deduct (
                                {poTaxModes.tdsMode === 'including'
                                  ? `${state.settings.defaultTdsRatePct}%`
                                  : 'Excl · 0%'}
                                )
                              </span>
                              <span
                                className={`font-mono-tabular text-sm font-bold ${
                                  poTaxModes.tdsMode === 'including'
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {poTaxModes.tdsMode === 'including' ? '-' : ''}
                                {formatCurrencyBdt(liveCalc.tdsBdt, 2)}
                              </span>
                            </div>
                          ),
                        },
                        {
                          key: 'netPayableBdt',
                          title: 'Net Payable (BDT)',
                          render: () => (
                            <div className="rounded bg-[#ECFDF5] p-2.5 border border-[#A7F3D0] h-full">
                              <span className="text-[10px] font-semibold uppercase text-[#047857] block">
                                Net Payable (BDT)
                              </span>
                              <span className="font-mono-tabular text-sm font-bold text-[#065F46]">
                                {formatCurrencyBdt(liveCalc.netPayableBdt, 2)}
                              </span>
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetForm}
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
                      {editingId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      <span>{editingId ? 'Update Supplier Bill' : 'Save Supplier Bill'}</span>
                    </button>
                  </div>
                </form>
              </MintSection>
            ),
          },
          {
            key: 'billsPipeline',
            title: '02 · AP Compliance & Follow-up Queue',
            render: () => (
              <MintSection
                stepNumber="02"
                title="AP Compliance & Follow-up Queue"
                subtitle="Track aging days, missing Mushak/Challan items, and copy 1-click supplier reminders"
              >
                <DataTable
                  tableId="supplier-bills"
                  data={filteredBills}
                  columns={columns}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search PO number, bill ref, supplier name..."
                  searchFilter={(r, q) =>
                    [r.poNumber, r.billRefNo, r.supplierName, r.supplierContact, r.stage]
                      .join(' ')
                      .toLowerCase()
                      .includes(q)
                  }
                  filterToolbar={
                    <select
                      value={stageFilter}
                      onChange={(e) => setStageFilter(e.target.value)}
                      className={FILTER_CONTROL_CLS}
                    >
                      <option value="ALL">All Stages</option>
                      <option value="GRN Done (Bill Pending)">GRN Done (Bill Pending)</option>
                      <option value="Docs Incomplete">Docs Incomplete / On Hold</option>
                      <option value="Submitted to Finance">Submitted to Finance</option>
                      <option value="Approved">Approved</option>
                      <option value="Partially Paid">Partially Paid</option>
                      <option value="Paid">Paid</option>
                    </select>
                  }
                />
              </MintSection>
            ),
          },
        ]}
      />

      {/* Printable Supplier Bill Summary Modal */}
      <Modal
        open={Boolean(printBill)}
        onClose={() => setPrintBill(null)}
        title={`Supplier Bill Summary — ${printBill?.billRefNo || ''}`}
        subtitle={printBill?.supplierName}
        isPrintModal
        maxWidthClass="max-w-2xl"
        headerActions={
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Summary</span>
          </button>
        }
      >
        {printBill && (
          <div className="space-y-2 text-xs text-[#0F172A]">
            <div className="border-b-2 border-[#9E1B32] pb-3 flex justify-between items-start gap-3">
              <div className="space-y-1">
                <img
                  src={state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH}
                  alt={state.settings.companyName}
                  className={
                    state.settings.companyLogoDataUri
                      ? 'h-9 max-w-[200px] w-auto object-contain object-left select-none'
                      : 'h-9 w-auto object-contain -ml-2 select-none'
                  }
                />
                <h2 className="font-bold text-base text-[#9E1B32]">{state.settings.companyName}</h2>
                <p>BIN: {state.settings.binNo} | TIN: {state.settings.tinNo}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-sm">{printBill.billRefNo}</p>
                <p>PO: {printBill.poNumber}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 bg-[#FAFAFA] p-3 rounded border border-[#E5E7EB]">
              <div>
                <p className="text-[10px] uppercase text-[#64748B] font-bold">Supplier</p>
                <p className="font-bold">{printBill.supplierName}</p>
                <p>{printBill.supplierContact}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase text-[#64748B] font-bold">Dates & Stage</p>
                <p>GRN Date: {formatDate(printBill.grnDate)}</p>
                <p>Bill Date: {formatDate(printBill.billDate)}</p>
                <p className="font-bold">{printBill.stage}</p>
              </div>
            </div>
            <table className="w-full border-collapse border border-[#CBD5E1] font-mono-tabular">
              <tbody>
                <tr>
                  <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Billed Qty / Unit Price</td>
                  <td className="border border-[#CBD5E1] px-3 py-2 text-right">
                    {formatNumber(printBill.billedQty)} Pcs @ ${printBill.poUnitPriceUsd.toFixed(5)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Gross Amount (BDT @ {printBill.financeUsdToBdtRate})</td>
                  <td className="border border-[#CBD5E1] px-3 py-2 text-right">{formatCurrencyBdt(printBill.grossBdt)}</td>
                </tr>
                <tr>
                  <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Less VDS & TDS</td>
                  <td className="border border-[#CBD5E1] px-3 py-2 text-right text-[#9E1B32]">
                    - {formatCurrencyBdt(printBill.vdsBdt + printBill.tdsBdt)}
                  </td>
                </tr>
                <tr className="bg-[#ECFDF5] font-bold">
                  <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Net Payable (BDT)</td>
                  <td className="border border-[#CBD5E1] px-3 py-2 text-right">{formatCurrencyBdt(printBill.netPayableBdt)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
};
