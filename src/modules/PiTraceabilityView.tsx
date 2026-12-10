import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GitBranch,
  Landmark,
  PackageCheck,
  Receipt,
  Truck,
} from 'lucide-react';
import { ArrangeableBlockGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { KpiCard } from '../components/ui/KpiCard';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { ModuleKey } from '../types/erp';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { FILTER_CONTROL_CLS } from '../utils/uiStyles';

interface PiTraceabilityViewProps {
  onNavigate: (module: ModuleKey) => void;
}

interface InspectedRecord {
  title: string;
  subtitle: string;
  targetModule: ModuleKey;
  rows: Array<{ label: string; value: string }>;
  items?: Array<{ col1: string; col2: string; col3: string; col4: string }>;
  itemsHeader?: [string, string, string, string];
}

export const PiTraceabilityView: React.FC<PiTraceabilityViewProps> = ({ onNavigate }) => {
  const { state, stockLedger, notifications } = useErp();
  const approvedPIs = useMemo(
    () => state.customerPIs.filter(isCustomerPiApproved),
    [state.customerPIs]
  );
  const [selectedPiId, setSelectedPiId] = useState<string>(approvedPIs[0]?.id || '');
  const [alertTab, setAlertTab] = useState<'All' | 'Procurement' | 'Store' | 'Finance' | 'Delivery'>('All');
  const [inspected, setInspected] = useState<InspectedRecord | null>(null);

  const selectedPi = useMemo(
    () => approvedPIs.find((p) => p.id === selectedPiId) || approvedPIs[0],
    [approvedPIs, selectedPiId]
  );

  const trace = useMemo(() => {
    if (!selectedPi) return null;
    const prs = state.purchaseRequisitions.filter(
      (r) => r.piId === selectedPi.id || r.piNumber === selectedPi.piNumber
    );
    const pos = state.supplierPOs.filter(
      (po) => po.piId === selectedPi.id || po.piNumber === selectedPi.piNumber
    );
    const poIds = new Set(pos.map((p) => p.id));
    const poNums = new Set(pos.map((p) => p.poNumber));
    const grns = state.grnStock.filter((g) => poIds.has(g.poId) || poNums.has(g.poNumber));
    const qis = state.qualityInspections.filter((q) => poNums.has(q.poNumber));
    const stockRows = stockLedger.filter((s) => s.piNumber === selectedPi.piNumber);
    const reservations = state.stockReservations.filter((r) => r.piNumber === selectedPi.piNumber);
    const challans = state.deliveryChallans.filter(
      (c) => c.piId === selectedPi.id || c.piNumber === selectedPi.piNumber
    );
    const bills = state.supplierBills.filter((b) => poIds.has(b.poId) || poNums.has(b.poNumber));
    const billIds = new Set(bills.map((b) => b.id));
    const payments = state.supplierPayments.filter(
      (p) =>
        billIds.has(p.billId) ||
        poNums.has(p.poNumber) ||
        (p.allocations && p.allocations.some((a) => billIds.has(a.billId)))
    );

    const customerInvoices = (state.customerInvoices || []).filter(
      (inv) => inv.piId === selectedPi.id || inv.piNumber === selectedPi.piNumber
    );
    const invIds = new Set(customerInvoices.map((i) => i.id));
    const customerReceipts = (state.customerReceipts || []).filter((rec) =>
      rec.allocations.some((a) => invIds.has(a.invoiceId) || a.piNumber === selectedPi.piNumber)
    );

    const totalOrderedQty = selectedPi.grandTotalQty;
    const totalPoQty = pos.reduce((s, p) => s + p.totalQty, 0);
    const totalGrnAccepted = grns
      .filter((g) => g.verificationStatus !== 'Pending Verification' && g.verificationStatus !== 'Rejected')
      .reduce((s, g) => s + g.totalAcceptedQty, 0);
    const totalDelivered = challans.reduce(
      (s, c) =>
        s + Math.max(0, c.totalDispatchQty - c.lines.reduce((ls, l) => ls + (l.returnedQty || 0), 0)),
      0
    );
    const currentStock = stockRows.reduce((s, r) => s + r.currentStockQty, 0);
    const totalBilledBdt = bills.reduce((s, b) => s + b.netPayableBdt, 0);
    const totalPaidBdt = payments
      .filter((p) => p.status === 'Posted')
      .reduce((s, p) => s + p.paidAmountBdt, 0);
    const totalArInvoicedUsd = customerInvoices
      .filter((i) => i.status !== 'Cancelled')
      .reduce((s, i) => s + i.netReceivableUsd, 0);
    const totalArCollectedUsd = customerInvoices
      .filter((i) => i.status !== 'Cancelled')
      .reduce((s, i) => s + (i.collectedAmountUsd || 0), 0);

    // Item-wise traceability matrix
    const itemMatrix = selectedPi.lines.map((piLine) => {
      const poQty = pos
        .filter((p) => p.status !== 'Cancelled')
        .flatMap((p) => p.lines)
        .filter((l) => l.piLineId === piLine.id || l.productCodeErp === piLine.productCodeErp)
        .reduce((s, l) => s + l.orderQty, 0);
      const grnQty = grns
        .filter((g) => g.verificationStatus !== 'Pending Verification' && g.verificationStatus !== 'Rejected')
        .flatMap((g) => g.lines)
        .filter((l) => l.productCodeErp === piLine.productCodeErp || l.productCode === piLine.productCode)
        .reduce((s, l) => s + l.acceptedQty, 0);
      const delQty = challans
        .flatMap((c) => c.lines)
        .filter((l) => l.piLineId === piLine.id || l.productCodeErp === piLine.productCodeErp)
        .reduce((s, l) => s + Math.max(0, l.dispatchQty - (l.returnedQty || 0)), 0);
      const invQty = customerInvoices
        .filter((i) => i.status !== 'Cancelled')
        .flatMap((i) => i.lines)
        .filter((l) => l.piLineId === piLine.id || l.productCodeErp === piLine.productCodeErp)
        .reduce((s, l) => s + l.qty, 0);

      return {
        piLine,
        poQty,
        grnQty,
        delQty,
        invQty,
        remainingDelivery: Math.max(0, piLine.qty - delQty),
      };
    });

    const timeline: Array<{ date: string; stage: string; doc: string; detail: string; module: ModuleKey }> = [
      {
        date: selectedPi.piDate,
        stage: 'Customer Order / PI Issued',
        doc: selectedPi.piNumber,
        detail: `${selectedPi.customerName} · ${formatNumber(selectedPi.grandTotalQty)} Pcs · ${formatCurrencyUsd(selectedPi.grandTotalAmountUsd)}`,
        module: 'customer-pi' as ModuleKey,
      },
      ...prs.map((pr) => ({
        date: pr.prDate,
        stage: 'Purchase Requisition',
        doc: pr.prNumber,
        detail: `${pr.productCode} (${pr.preferredSupplier}) · Buy Qty ${formatNumber(pr.requiredPurchaseQty)} Pcs`,
        module: 'purchase-req' as ModuleKey,
      })),
      ...pos.map((po) => ({
        date: po.poDate,
        stage: 'Supplier PO Placed',
        doc: po.poNumber,
        detail: `${po.supplierName} · ${formatNumber(po.totalQty)} Pcs · ${formatCurrencyUsd(po.totalAmountUsd)}`,
        module: 'supplier-po' as ModuleKey,
      })),
      ...grns.map((g) => ({
        date: g.receiveDate,
        stage: 'Store GRN & QC',
        doc: g.grnNumber,
        detail: `Accepted ${formatNumber(g.totalAcceptedQty)} Pcs · ${g.verificationStatus || 'Verified & Posted'}`,
        module: 'grn-stock' as ModuleKey,
      })),
      ...challans.map((c) => ({
        date: c.deliveryDate,
        stage: 'Customer Delivery & POD',
        doc: `${c.challanNo}${c.gatePassNo ? ` / ${c.gatePassNo}` : ''}`,
        detail: `Dispatched ${formatNumber(c.totalDispatchQty)} Pcs · ${c.podStatus || c.deliveryClassification}`,
        module: 'delivery-challan' as ModuleKey,
      })),
      ...bills.map((b) => ({
        date: b.billDate,
        stage: 'Supplier Bill (AP)',
        doc: b.billRefNo,
        detail: `Net Payable ${formatCurrencyBdt(b.netPayableBdt, 0)} · ${b.stage}`,
        module: 'supplier-bills' as ModuleKey,
      })),
      ...payments.map((p) => ({
        date: p.paymentDate,
        stage: 'Supplier Payment Voucher',
        doc: p.voucherNumber,
        detail: `${p.paymentMethod} · ${formatCurrencyBdt(p.paidAmountBdt, 0)} (${p.status})`,
        module: 'supplier-payments' as ModuleKey,
      })),
      ...customerInvoices.map((inv) => ({
        date: inv.invoiceDate,
        stage: 'Customer Invoice (AR)',
        doc: inv.invoiceNumber,
        detail: `${formatCurrencyUsd(inv.netReceivableUsd)} · Collected ${formatCurrencyUsd(inv.collectedAmountUsd)} (${inv.status})`,
        module: 'customer-invoices' as ModuleKey,
      })),
      ...customerReceipts.map((rec) => ({
        date: rec.receiptDate,
        stage: 'Customer Collection (AR)',
        doc: rec.receiptNumber,
        detail: `${rec.paymentMethod} · ${formatCurrencyUsd(rec.receivedAmountUsd)} (${rec.bankReference})`,
        module: 'customer-invoices' as ModuleKey,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      prs,
      pos,
      grns,
      qis,
      stockRows,
      reservations,
      challans,
      bills,
      payments,
      customerInvoices,
      customerReceipts,
      itemMatrix,
      totalOrderedQty,
      totalPoQty,
      totalGrnAccepted,
      totalDelivered,
      currentStock,
      totalBilledBdt,
      totalPaidBdt,
      totalArInvoicedUsd,
      totalArCollectedUsd,
      timeline,
    };
  }, [selectedPi, state, stockLedger]);

  const filteredAlerts = useMemo(() => {
    if (alertTab === 'All') return notifications;
    return notifications.filter((n) => n.category === alertTab);
  }, [notifications, alertTab]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            End-to-End PI Traceability & Operational Alerts
          </h1>
          <p className="text-xs text-[#64748B]">
            Click any linked PR, PO, GRN, Delivery Challan, AP Bill, Payment, AR Invoice, or Receipt to inspect line-level references
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[#475569]">Select PI:</label>
            <select
              value={selectedPi?.id || ''}
              onChange={(e) => setSelectedPiId(e.target.value)}
              className={`${FILTER_CONTROL_CLS} font-semibold`}
            >
              {approvedPIs.length === 0 ? (
                <option value="">-- No Approved PIs Available --</option>
              ) : (
                approvedPIs.map((pi) => (
                  <option key={pi.id} value={pi.id}>
                    {pi.piNumber} — {pi.customerName} ({pi.retailer})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      <ArrangeableBlockGrid
        layoutId="pi-traceability:sections"
        gridClassName="space-y-2.5"
        items={[
          ...(selectedPi && trace
            ? [
                {
                  key: 'kpis',
                  title: 'PI Traceability KPI Strip',
                  render: () => (
                    <ArrangeableBlockGrid
                      layoutId="pi-traceability:kpis"
                      gridClassName="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3"
                      items={[
                        {
                          key: 'piOrder',
                          title: 'PI Order Qty',
                          render: () => (
                            <KpiCard
                              label="PI Order Qty"
                              value={`${formatNumber(trace.totalOrderedQty)} Pcs`}
                              subValue={formatCurrencyUsd(selectedPi.grandTotalAmountUsd)}
                              accent="crimson"
                            />
                          ),
                        },
                        {
                          key: 'procured',
                          title: 'Procured (PO)',
                          render: () => (
                            <KpiCard
                              label="Procured (PO)"
                              value={`${formatNumber(trace.totalPoQty)} Pcs`}
                              subValue={`${trace.pos.length} PO(s) · ${trace.prs.length} PR(s)`}
                              accent="indigo"
                            />
                          ),
                        },
                        {
                          key: 'acceptedGrn',
                          title: 'Accepted GRN',
                          render: () => (
                            <KpiCard
                              label="Accepted GRN"
                              value={`${formatNumber(trace.totalGrnAccepted)} Pcs`}
                              subValue={`${trace.grns.length} GRN(s) · ${trace.qis.length} QC`}
                              accent="emerald"
                            />
                          ),
                        },
                        {
                          key: 'storeStock',
                          title: 'In Store Stock',
                          render: () => (
                            <KpiCard
                              label="In Store Stock"
                              value={`${formatNumber(trace.currentStock)} Pcs`}
                              subValue={`${trace.reservations.filter((r) => r.status === 'Active').length} Active Resv.`}
                              accent="amber"
                            />
                          ),
                        },
                        {
                          key: 'netDelivered',
                          title: 'Net Delivered',
                          render: () => (
                            <KpiCard
                              label="Net Delivered"
                              value={`${formatNumber(trace.totalDelivered)} Pcs`}
                              subValue={`${trace.challans.length} Challan(s)`}
                              accent="emerald"
                            />
                          ),
                        },
                        {
                          key: 'apBills',
                          title: 'AP Bills / Paid',
                          render: () => (
                            <KpiCard
                              label="AP Bills / Paid"
                              value={formatCurrencyBdt(trace.totalBilledBdt, 0)}
                              subValue={`Paid: ${formatCurrencyBdt(trace.totalPaidBdt, 0)}`}
                              accent="crimson"
                            />
                          ),
                        },
                        {
                          key: 'arInvoiced',
                          title: 'AR Invoiced / Col',
                          render: () => (
                            <KpiCard
                              label="AR Invoiced / Col"
                              value={formatCurrencyUsd(trace.totalArInvoicedUsd)}
                              subValue={`Col: ${formatCurrencyUsd(trace.totalArCollectedUsd)}`}
                              accent="indigo"
                            />
                          ),
                        },
                      ]}
                    />
                  ),
                },
                {
                  key: 'chainGraph',
                  title: 'Section 01 — Connected Supply Chain Graph & Balance Matrix',
                  render: () => (
                    <MintSection
                      stepNumber="01"
                      title={`Connected Supply Chain Graph — ${selectedPi.piNumber}`}
                      subtitle={`Customer: ${selectedPi.customerName} · Retailer: ${selectedPi.retailer} · Status: ${selectedPi.status}`}
                      rightSlot={
                        <StatusBadge
                          label={selectedPi.status}
                          tone={getToneForStatus(selectedPi.status)}
                        />
                      }
                    >
                      <ArrangeableBlockGrid
                        layoutId="pi-traceability:stages"
                        gridClassName="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3"
                        items={[
                          {
                            key: 'stage1',
                            title: '1. PI & PR',
                            render: () => (
              <div className="bg-white rounded-lg border border-[#E5E7EB] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9E1B32]">
                    <FileText className="h-3.5 w-3.5" />
                    1. PI & PR ({trace.prs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('customer-pi')}
                    className="text-[11px] font-semibold text-[#9E1B32] hover:underline"
                  >
                    Open →
                  </button>
                </div>
                <p className="text-xs font-semibold text-[#0F172A]">{selectedPi.piNumber}</p>
                <p className="text-[11px] text-[#64748B]">
                  Ref: {selectedPi.customerOrderRef} · Due {formatDate(selectedPi.estCompletionDate)}
                </p>
                <div className="pt-1 border-t border-[#F1F5F9] space-y-1">
                  {trace.prs.length === 0 ? (
                    <p className="text-[11px] text-[#94A3B8]">No Purchase Requisition linked</p>
                  ) : (
                    trace.prs.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() =>
                          setInspected({
                            title: `Purchase Requisition — ${pr.prNumber}`,
                            subtitle: `${pr.piNumber} · ${pr.preferredSupplier}`,
                            targetModule: 'purchase-req',
                            rows: [
                              { label: 'PR Number', value: pr.prNumber },
                              { label: 'PI Reference', value: pr.piNumber },
                              { label: 'Product Code', value: pr.productCodeErp },
                              { label: 'Preferred Supplier', value: pr.preferredSupplier },
                              { label: 'Required Qty', value: `${formatNumber(pr.requiredQty)} Pcs` },
                              { label: 'Purchase Qty', value: `${formatNumber(pr.requiredPurchaseQty)} Pcs` },
                              { label: 'Linked PO', value: pr.linkedPoNumber || 'Pending Conversion' },
                              { label: 'Status', value: pr.approvalStatus },
                            ],
                          })
                        }
                        className="w-full flex items-center justify-between text-[11px] p-1.5 rounded hover:bg-[#F8FAFC] border border-transparent hover:border-[#E2E8F0]"
                      >
                        <span className="font-mono-tabular font-semibold text-[#0F172A] inline-flex items-center gap-1">
                          <Eye className="h-3 w-3 text-[#64748B]" />
                          {pr.prNumber}
                        </span>
                        <StatusBadge label={pr.approvalStatus} tone={getToneForStatus(pr.approvalStatus)} />
                      </button>
                    ))
                  )}
                </div>
              </div>
                            ),
                          },
                          {
                            key: 'stage2',
                            title: '2. Supplier POs',
                            render: () => (
                              <div className="bg-white rounded-lg border border-[#E5E7EB] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6366F1]">
                    <GitBranch className="h-3.5 w-3.5" />
                    2. Supplier POs ({trace.pos.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('supplier-po')}
                    className="text-[11px] font-semibold text-[#6366F1] hover:underline"
                  >
                    Open →
                  </button>
                </div>
                {trace.pos.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No Supplier PO issued yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {trace.pos.map((po) => (
                      <button
                        key={po.id}
                        type="button"
                        onClick={() =>
                          setInspected({
                            title: `Supplier PO — ${po.poNumber}`,
                            subtitle: `${po.supplierName} · PI ${po.piNumber}`,
                            targetModule: 'supplier-po',
                            rows: [
                              { label: 'PO Number', value: po.poNumber },
                              { label: 'PI Reference', value: po.piNumber },
                              { label: 'Supplier', value: po.supplierName },
                              { label: 'PO Date / Expected', value: `${formatDate(po.poDate)} / ${formatDate(po.expectedDeliveryDate)}` },
                              { label: 'Total Qty / USD', value: `${formatNumber(po.totalQty)} Pcs / ${formatCurrencyUsd(po.totalAmountUsd)}` },
                              { label: 'Status', value: po.status },
                            ],
                            itemsHeader: ['Product', 'PI Line Ref', 'Order Qty', 'Buy $ / Total'],
                            items: po.lines.map((l) => ({
                              col1: l.productCodeErp,
                              col2: l.piLineId || po.piNumber,
                              col3: `${formatNumber(l.orderQty)} Pcs`,
                              col4: `$${l.unitPriceUsd.toFixed(5)} / ${formatCurrencyUsd(l.lineTotalUsd)}`,
                            })),
                          })
                        }
                        className="w-full text-left p-2 rounded bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#6366F1] text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-tabular font-bold text-[#0F172A]">{po.poNumber}</span>
                          <StatusBadge label={po.status} tone={getToneForStatus(po.status)} />
                        </div>
                        <p className="text-[#475569] mt-0.5 truncate">
                          {po.supplierName} · {formatNumber(po.totalQty)} Pcs
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
                            ),
                          },
                          {
                            key: 'stage3',
                            title: '3. GRN & Store',
                            render: () => (
                              <div className="bg-white rounded-lg border border-[#E5E7EB] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#10B981]">
                    <PackageCheck className="h-3.5 w-3.5" />
                    3. GRN & Store ({trace.grns.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('grn-stock')}
                    className="text-[11px] font-semibold text-[#059669] hover:underline"
                  >
                    Open →
                  </button>
                </div>
                {trace.grns.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">Awaiting supplier goods receipt.</p>
                ) : (
                  <div className="space-y-1.5">
                    {trace.grns.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setInspected({
                            title: `GRN Record — ${g.grnNumber}`,
                            subtitle: `${g.poNumber} · ${g.supplierName}`,
                            targetModule: 'grn-stock',
                            rows: [
                              { label: 'GRN Number', value: g.grnNumber },
                              { label: 'PO Reference', value: g.poNumber },
                              { label: 'Supplier Challan', value: g.supplierChallanNo },
                              { label: 'Receive Date', value: formatDate(g.receiveDate) },
                              { label: 'Verification', value: g.verificationStatus || 'Verified & Posted' },
                              { label: 'Accepted / Rejected', value: `${formatNumber(g.totalAcceptedQty)} / ${formatNumber(g.totalRejectedQty)} Pcs` },
                            ],
                            itemsHeader: ['Product', 'PO Line Ref', 'Received / Rej', 'Accepted'],
                            items: g.lines.map((l) => ({
                              col1: l.productCodeErp,
                              col2: l.poLineId,
                              col3: `${formatNumber(l.receivedQty)} / ${formatNumber(l.rejectedQty)}`,
                              col4: `${formatNumber(l.acceptedQty)} Pcs`,
                            })),
                          })
                        }
                        className="w-full text-left p-2 rounded bg-[#ECFDF5]/60 border border-[#D1FAE5] hover:border-[#059669] text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular font-bold text-[#065F46]">{g.grnNumber}</span>
                          <span className="font-mono-tabular text-[#047857]">{formatDate(g.receiveDate)}</span>
                        </div>
                        <p className="text-[#065F46] mt-0.5">
                          Acc: {formatNumber(g.totalAcceptedQty)} · {g.verificationStatus || 'Verified'}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
                            ),
                          },
                          {
                            key: 'stage4',
                            title: '4. Dispatch & AP',
                            render: () => (
                              <div className="bg-white rounded-lg border border-[#E5E7EB] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D97706]">
                    <Truck className="h-3.5 w-3.5" />
                    4. Dispatch ({trace.challans.length}) & AP ({trace.bills.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('delivery-challan')}
                    className="text-[11px] font-semibold text-[#D97706] hover:underline"
                  >
                    Open →
                  </button>
                </div>
                <div className="space-y-1.5">
                  {trace.challans.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setInspected({
                          title: `Delivery Challan — ${c.challanNo}`,
                          subtitle: `${c.customerName} · ${c.piNumber}`,
                          targetModule: 'delivery-challan',
                          rows: [
                            { label: 'Challan / Gate Pass', value: `${c.challanNo} / ${c.gatePassNo || '-'}` },
                            { label: 'Delivery Date / Van', value: `${formatDate(c.deliveryDate)} · ${c.vehicleNo}` },
                            { label: 'Dispatch Qty', value: `${formatNumber(c.totalDispatchQty)} Pcs` },
                            { label: 'POD Status', value: c.podStatus || 'Dispatched' },
                            {
                              label: 'Returned Qty',
                              value: `${formatNumber(
                                c.lines.reduce((s, l) => s + (l.returnedQty || 0), 0)
                              )} Pcs`,
                            },
                          ],
                          itemsHeader: ['SKU', 'PI Line Ref', 'Dispatched', 'Value ($)'],
                          items: c.lines.map((l) => ({
                            col1: l.productCodeErp,
                            col2: l.piLineId,
                            col3: `${formatNumber(l.dispatchQty)} Pcs`,
                            col4: formatCurrencyUsd(l.lineValueUsd),
                          })),
                        })
                      }
                      className="w-full text-left p-2 rounded bg-[#FFFBEB] border border-[#FDE68A] hover:border-[#D97706] text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular font-bold text-[#92400E]">{c.challanNo}</span>
                        <span className="text-[#B45309]">{c.vehicleNo}</span>
                      </div>
                      <p className="text-[#92400E]">
                        {formatNumber(c.totalDispatchQty)} Pcs · {c.podStatus || c.deliveryClassification}
                      </p>
                    </button>
                  ))}
                  {trace.bills.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        setInspected({
                          title: `Supplier Bill (AP) — ${b.billRefNo}`,
                          subtitle: `${b.supplierName} · PO ${b.poNumber}`,
                          targetModule: 'supplier-bills',
                          rows: [
                            { label: 'Bill Ref / PO', value: `${b.billRefNo} / ${b.poNumber}` },
                            { label: 'Billed / GRN Acc Qty', value: `${formatNumber(b.billedQty)} / ${formatNumber(b.grnAcceptedQty)} Pcs` },
                            { label: '3-Way Match', value: b.threeWayMatchStatus || 'Matched' },
                            { label: 'Net Payable (BDT)', value: formatCurrencyBdt(b.netPayableBdt, 2) },
                            { label: 'Paid (BDT)', value: formatCurrencyBdt(b.amountPaidBdt || 0, 2) },
                            { label: 'Stage', value: b.stage },
                          ],
                        })
                      }
                      className="w-full text-left p-2 rounded bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#9E1B32] text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular font-semibold">{b.billRefNo}</span>
                        <StatusBadge label={b.stage} tone={getToneForStatus(b.stage)} />
                      </div>
                      <p className="text-[#475569] mt-0.5">
                        Net {formatCurrencyBdt(b.netPayableBdt, 0)} · Paid {formatCurrencyBdt(b.amountPaidBdt || 0, 0)}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
                            ),
                          },
                          {
                            key: 'stage5',
                            title: '5. AR Invoices',
                            render: () => (
                              <div className="bg-white rounded-lg border border-[#E5E7EB] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669]">
                    <Landmark className="h-3.5 w-3.5" />
                    5. AR Invoices ({trace.customerInvoices.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('customer-invoices')}
                    className="text-[11px] font-semibold text-[#059669] hover:underline"
                  >
                    Open →
                  </button>
                </div>
                {trace.customerInvoices.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No Customer Invoice issued yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {trace.customerInvoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() =>
                          setInspected({
                            title: `Customer Invoice (AR) — ${inv.invoiceNumber}`,
                            subtitle: `${inv.customerName} · PI ${inv.piNumber}`,
                            targetModule: 'customer-invoices',
                            rows: [
                              { label: 'Invoice #', value: inv.invoiceNumber },
                              { label: 'Linked PI / Challan', value: `${inv.piNumber}${inv.challanNo ? ` / ${inv.challanNo}` : ''}` },
                              { label: 'Invoice / Due Date', value: `${formatDate(inv.invoiceDate)} / ${formatDate(inv.dueDate)}` },
                              { label: 'Net Receivable', value: formatCurrencyUsd(inv.netReceivableUsd) },
                              { label: 'Collected', value: formatCurrencyUsd(inv.collectedAmountUsd) },
                              { label: 'Status', value: inv.status },
                            ],
                            itemsHeader: ['SKU', 'PI Line Ref', 'Qty', 'Total ($)'],
                            items: inv.lines.map((l) => ({
                              col1: l.productCodeErp,
                              col2: l.piLineId,
                              col3: `${formatNumber(l.qty)} Pcs`,
                              col4: formatCurrencyUsd(l.lineTotalUsd),
                            })),
                          })
                        }
                        className="w-full text-left p-2 rounded bg-[#EEF2FF]/70 border border-[#C7D2FE] hover:border-[#4F46E5] text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-tabular font-bold text-[#3730A3]">{inv.invoiceNumber}</span>
                          <StatusBadge label={inv.status} tone={getToneForStatus(inv.status)} />
                        </div>
                        <p className="text-[#4338CA] mt-0.5">
                          {formatCurrencyUsd(inv.netReceivableUsd)} · Col {formatCurrencyUsd(inv.collectedAmountUsd)}
                        </p>
                      </button>
                    ))}
                    {trace.customerReceipts.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() =>
                          setInspected({
                            title: `Customer Receipt — ${rec.receiptNumber}`,
                            subtitle: `${rec.customerName} · ${rec.paymentMethod}`,
                            targetModule: 'customer-invoices',
                            rows: [
                              { label: 'Receipt #', value: rec.receiptNumber },
                              { label: 'Method / Ref', value: `${rec.paymentMethod} / ${rec.bankReference}` },
                              { label: 'Received Date', value: formatDate(rec.receiptDate) },
                              { label: 'Received Amount', value: formatCurrencyUsd(rec.receivedAmountUsd) },
                              { label: 'Status', value: rec.status },
                            ],
                          })
                        }
                        className="w-full text-left p-2 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular font-bold text-[#065F46]">{rec.receiptNumber}</span>
                          <span className="font-mono-tabular font-semibold">{formatCurrencyUsd(rec.receivedAmountUsd)}</span>
                        </div>
                        <p className="text-[#047857]">{rec.paymentMethod} · {rec.bankReference}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
                            ),
                          },
                        ]}
                      />

                      {/* Item-Wise PI Balance Matrix */}
                      <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                            Item-Wise Supply Chain Balance Matrix ({trace.itemMatrix.length} Line Items)
                          </h4>
                          <span className="text-[11px] text-[#64748B]">
                            Snapshot Prices Locked on PI Creation
                          </span>
                        </div>
                        <DataTable
                          compact
                          tableId="item-balance-matrix"
                          data={trace.itemMatrix}
                          rowKey={(r) => r.piLine.id}
                          columns={
                            [
                              {
                                key: 'skuSupplier',
                                header: 'SKU & Snapshot Supplier',
                                sortValue: (r) => r.piLine.productCodeErp,
                                render: (r) => (
                                  <div>
                                    <p className="font-mono-tabular font-bold text-[#9E1B32]">
                                      {r.piLine.productCodeErp}
                                    </p>
                                    <p className="text-[11px] text-[#64748B]">
                                      Supplier:{' '}
                                      {r.piLine.selectedSupplierName ||
                                        r.piLine.preferredSupplierName ||
                                        '—'}
                                    </p>
                                  </div>
                                ),
                              },
                              {
                                key: 'buySell',
                                header: 'Buy / Sell ($)',
                                align: 'right',
                                sortValue: (r) => r.piLine.unitPriceUsd,
                                render: (r) => (
                                  <span className="font-mono-tabular">
                                    <span className="text-[#475569]">
                                      ${(r.piLine.purchasePriceUsd || 0).toFixed(4)}
                                    </span>{' '}
                                    /{' '}
                                    <strong className="text-[#065F46]">
                                      ${r.piLine.unitPriceUsd.toFixed(4)}
                                    </strong>
                                  </span>
                                ),
                              },
                              {
                                key: 'piQty',
                                header: 'PI Qty',
                                align: 'right',
                                sortValue: (r) => r.piLine.qty,
                                render: (r) => (
                                  <span className="font-mono-tabular font-semibold">
                                    {formatNumber(r.piLine.qty)}
                                  </span>
                                ),
                              },
                              {
                                key: 'poQty',
                                header: 'PO Qty',
                                align: 'right',
                                sortValue: (r) => r.poQty,
                                render: (r) => (
                                  <span className="font-mono-tabular">{formatNumber(r.poQty)}</span>
                                ),
                              },
                              {
                                key: 'grnAcc',
                                header: 'GRN Acc',
                                align: 'right',
                                sortValue: (r) => r.grnQty,
                                render: (r) => (
                                  <span className="font-mono-tabular text-[#065F46]">
                                    {formatNumber(r.grnQty)}
                                  </span>
                                ),
                              },
                              {
                                key: 'netDeliv',
                                header: 'Net Deliv',
                                align: 'right',
                                sortValue: (r) => r.delQty,
                                render: (r) => (
                                  <span className="font-mono-tabular">{formatNumber(r.delQty)}</span>
                                ),
                              },
                              {
                                key: 'invoiced',
                                header: 'Invoiced',
                                align: 'right',
                                sortValue: (r) => r.invQty,
                                render: (r) => (
                                  <span className="font-mono-tabular text-[#4F46E5]">
                                    {formatNumber(r.invQty)}
                                  </span>
                                ),
                              },
                              {
                                key: 'openBal',
                                header: 'Open Bal',
                                align: 'right',
                                sortValue: (r) => r.remainingDelivery,
                                render: (r) => (
                                  <span className="font-mono-tabular font-bold text-[#92400E]">
                                    {formatNumber(r.remainingDelivery)}
                                  </span>
                                ),
                              },
                            ] as DataColumn<(typeof trace.itemMatrix)[number]>[]
                          }
                        />
                      </div>

                      {/* Chronological Audit Timeline */}
                      <div className="mt-4 bg-white rounded-lg border border-[#E5E7EB] p-4">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#475569] mb-3 flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-[#9E1B32]" />
                          Chronological Document Chain Timeline ({trace.timeline.length} Events)
                        </h4>
                        <div className="space-y-2">
                          {trace.timeline.map((ev, idx) => (
                            <div
                              key={`${ev.doc}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-3 py-2 px-3 rounded-lg bg-[#FAFAFA] border border-[#F1F5F9] text-xs"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="font-mono-tabular text-[11px] font-semibold text-[#64748B] w-24 shrink-0">
                                  {formatDate(ev.date)}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#F9EBEE] text-[#881337] font-semibold text-[11px] whitespace-nowrap">
                                  {ev.stage}
                                </span>
                                <span className="font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
                                  {ev.doc}
                                </span>
                                <span className="text-[#475569] truncate">{ev.detail}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onNavigate(ev.module)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9E1B32] hover:underline whitespace-nowrap"
                              >
                                <span>View Module</span>
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </MintSection>
                  ),
                },
              ]
            : []),
          {
            key: 'alerts',
            title: 'Live Exception & Action Alerts',
            render: () => (
              <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAFA]">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#9E1B32]" />
            <h3 className="text-sm font-bold text-[#0F172A]">
              Live Exception & Action Alerts ({filteredAlerts.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'Procurement', 'Store', 'Finance', 'Delivery'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setAlertTab(cat)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                  alertTab === cat
                    ? 'bg-[#9E1B32] text-white'
                    : 'bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="divide-y divide-[#F1F5F9]">
          {filteredAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B] flex flex-col items-center gap-2">
              <CheckCircle2 className="h-6 w-6 text-[#10B981]" />
              <span>No active exceptions in this category.</span>
            </div>
          ) : (
            filteredAlerts.map((al) => (
              <div
                key={al.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAFA]"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                      al.severity === 'critical'
                        ? 'bg-[#F9EBEE] text-[#9E1B32]'
                        : al.severity === 'warning'
                        ? 'bg-[#FFFBEB] text-[#D97706]'
                        : 'bg-[#EEF2FF] text-[#4F46E5]'
                    }`}
                  >
                    {al.category === 'Finance' ? (
                      <Receipt className="h-4 w-4" />
                    ) : (
                      <AlertTriangle className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                        {al.category}
                      </span>
                      <span className="text-xs font-bold text-[#0F172A]">{al.title}</span>
                    </div>
                    <p className="text-xs text-[#475569] mt-0.5">{al.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(al.targetModule)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] whitespace-nowrap"
                >
                  <span>Resolve</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#9E1B32]" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
            ),
          },
        ]}
      />

      {/* Record Detail Inspector Modal */}
      <Modal
        open={Boolean(inspected)}
        onClose={() => setInspected(null)}
        title={inspected?.title || ''}
        subtitle={inspected?.subtitle}
        maxWidthClass="max-w-2xl"
      >
        {inspected && (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[#FAFAFA] p-3 rounded-lg border border-[#E5E7EB]">
              {inspected.rows.map((r) => (
                <div key={r.label}>
                  <span className="text-[10px] uppercase font-bold text-[#64748B] block">
                    {r.label}
                  </span>
                  <span className="font-semibold text-[#0F172A] font-mono-tabular">{r.value}</span>
                </div>
              ))}
            </div>
            {inspected.items && inspected.items.length > 0 && inspected.itemsHeader && (
              <table className="w-full text-left border-collapse border border-[#E2E8F0]">
                <thead>
                  <tr className="bg-[#F9EBEE] text-[#881337]">
                    {inspected.itemsHeader.map((h) => (
                      <th key={h} className="px-2.5 py-2 text-[11px] font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] font-mono-tabular">
                  {inspected.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-2.5 py-1.5 font-bold text-[#9E1B32]">{item.col1}</td>
                      <td className="px-2.5 py-1.5 text-[#64748B]">{item.col2}</td>
                      <td className="px-2.5 py-1.5">{item.col3}</td>
                      <td className="px-2.5 py-1.5 font-semibold text-[#065F46]">{item.col4}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspected(null)}
                className="rounded-lg border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#334155]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const mod = inspected.targetModule;
                  setInspected(null);
                  onNavigate(mod);
                }}
                className="rounded-lg bg-[#9E1B32] px-3.5 py-1.5 font-semibold text-white hover:bg-[#7D1527]"
              >
                Open Full Module
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
