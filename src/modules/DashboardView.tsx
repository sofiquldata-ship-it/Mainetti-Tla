import React, { useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import { ArrowRight, Filter, RotateCcw } from 'lucide-react';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { ModuleKey } from '../types/erp';
import {
  computeAgingDays,
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { FILTER_CONTROL_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataTable } from '../components/ui/DataTable';

type PresetRange = 'today' | 'yesterday' | 'last7' | 'month' | 'all';

const TODAY_ISO = '2026-11-14';
const YESTERDAY_ISO = '2026-11-13';
const SEVEN_DAYS_AGO_ISO = '2026-11-08';
const MONTH_START_ISO = '2026-11-01';

interface DashboardViewProps {
  onNavigate: (module: ModuleKey) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const { state, stockLedger } = useErp();

  const [preset, setPreset] = useState<PresetRange>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [retailerFilter, setRetailerFilter] = useState('ALL');
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');

  const applyPreset = (p: PresetRange) => {
    setPreset(p);
    if (p === 'today') {
      setFromDate(TODAY_ISO);
      setToDate(TODAY_ISO);
    } else if (p === 'yesterday') {
      setFromDate(YESTERDAY_ISO);
      setToDate(YESTERDAY_ISO);
    } else if (p === 'last7') {
      setFromDate(SEVEN_DAYS_AGO_ISO);
      setToDate(TODAY_ISO);
    } else if (p === 'month') {
      setFromDate(MONTH_START_ISO);
      setToDate(TODAY_ISO);
    } else {
      setFromDate('');
      setToDate('');
    }
  };

  const resetFilters = () => {
    applyPreset('all');
    setRetailerFilter('ALL');
    setCustomerFilter('ALL');
    setSupplierFilter('ALL');
    setProductFilter('ALL');
  };

  const uniqueSuppliers = useMemo(() => {
    const s = new Set<string>();
    state.priceBook.forEach((p) => s.add(p.supplierName));
    state.supplierPOs.forEach((p) => s.add(p.supplierName));
    return Array.from(s).sort();
  }, [state.priceBook, state.supplierPOs]);

  const approvedPIs = useMemo(
    () => state.customerPIs.filter(isCustomerPiApproved),
    [state.customerPIs]
  );

  const unapprovedPiNumbers = useMemo(
    () =>
      new Set(
        state.customerPIs.filter((pi) => !isCustomerPiApproved(pi)).map((pi) => pi.piNumber)
      ),
    [state.customerPIs]
  );

  const uniqueProducts = useMemo(() => {
    const s = new Set<string>();
    state.artworks.forEach((a) => s.add(a.productCode));
    approvedPIs.forEach((pi) => pi.lines.forEach((l) => s.add(l.productCode)));
    return Array.from(s).sort();
  }, [state.artworks, approvedPIs]);

  const inDateRange = (dateStr: string) => {
    if (!dateStr) return true;
    if (fromDate && dateStr < fromDate) return false;
    if (toDate && dateStr > toDate) return false;
    return true;
  };

  // Filtered datasets (Approved / active PIs only)
  const filteredPIs = useMemo(() => {
    return approvedPIs.filter((pi) => {
      if (!inDateRange(pi.piDate)) return false;
      if (retailerFilter !== 'ALL' && pi.retailer !== retailerFilter) return false;
      if (customerFilter !== 'ALL' && pi.customerName !== customerFilter) return false;
      if (productFilter !== 'ALL' && !pi.lines.some((l) => l.productCode === productFilter)) {
        return false;
      }
      if (supplierFilter !== 'ALL') {
        const hasSupplierPo = state.supplierPOs.some(
          (po) => po.piNumber === pi.piNumber && po.supplierName === supplierFilter
        );
        const hasSnapshotSup = pi.lines.some(
          (l) => l.selectedSupplierName === supplierFilter
        );
        if (!hasSupplierPo && !hasSnapshotSup) return false;
      }
      return true;
    });
  }, [approvedPIs, state.supplierPOs, fromDate, toDate, retailerFilter, customerFilter, supplierFilter, productFilter]);

  const filteredPOs = useMemo(() => {
    return state.supplierPOs.filter((po) => {
      if (po.piNumber && unapprovedPiNumbers.has(po.piNumber)) return false;
      if (!inDateRange(po.poDate)) return false;
      if (retailerFilter !== 'ALL' && po.retailer !== retailerFilter) return false;
      if (supplierFilter !== 'ALL' && po.supplierName !== supplierFilter) return false;
      if (productFilter !== 'ALL' && !po.lines.some((l) => l.productCode === productFilter)) {
        return false;
      }
      if (customerFilter !== 'ALL') {
        const linkedPi = approvedPIs.find((pi) => pi.piNumber === po.piNumber);
        if (!linkedPi || linkedPi.customerName !== customerFilter) return false;
      }
      return true;
    });
  }, [state.supplierPOs, approvedPIs, unapprovedPiNumbers, fromDate, toDate, retailerFilter, supplierFilter, customerFilter, productFilter]);

  const filteredStock = useMemo(() => {
    return stockLedger.filter((row) => {
      if (row.piNumber && unapprovedPiNumbers.has(row.piNumber)) return false;
      if (retailerFilter !== 'ALL' && row.retailer !== retailerFilter) return false;
      if (supplierFilter !== 'ALL' && row.supplierName !== supplierFilter) return false;
      if (productFilter !== 'ALL' && row.productCode !== productFilter) return false;
      if (customerFilter !== 'ALL') {
        const linkedPi = approvedPIs.find((pi) => pi.piNumber === row.piNumber);
        if (!linkedPi || linkedPi.customerName !== customerFilter) return false;
      }
      return true;
    });
  }, [stockLedger, approvedPIs, unapprovedPiNumbers, retailerFilter, supplierFilter, customerFilter, productFilter]);

  const filteredBills = useMemo(() => {
    return state.supplierBills.filter((b) => {
      if (!inDateRange(b.billDate || b.grnDate)) return false;
      if (supplierFilter !== 'ALL' && b.supplierName !== supplierFilter) return false;
      if (retailerFilter !== 'ALL' || customerFilter !== 'ALL' || productFilter !== 'ALL') {
        const po = state.supplierPOs.find((p) => p.id === b.poId || p.poNumber === b.poNumber);
        if (!po) return false;
        if (po.piNumber && unapprovedPiNumbers.has(po.piNumber)) return false;
        if (retailerFilter !== 'ALL' && po.retailer !== retailerFilter) return false;
        if (productFilter !== 'ALL' && !po.lines.some((l) => l.productCode === productFilter)) {
          return false;
        }
        if (customerFilter !== 'ALL') {
          const pi = approvedPIs.find((p) => p.piNumber === po.piNumber);
          if (!pi || pi.customerName !== customerFilter) return false;
        }
      }
      return true;
    });
  }, [state.supplierBills, state.supplierPOs, approvedPIs, unapprovedPiNumbers, fromDate, toDate, supplierFilter, retailerFilter, customerFilter, productFilter]);

  const filteredChallans = useMemo(() => {
    return state.deliveryChallans.filter((c) => {
      if (c.piNumber && unapprovedPiNumbers.has(c.piNumber)) return false;
      if (retailerFilter !== 'ALL' && c.retailer !== retailerFilter) return false;
      if (customerFilter !== 'ALL' && c.customerName !== customerFilter) return false;
      if (productFilter !== 'ALL' && !c.lines.some((l) => l.productCode === productFilter)) {
        return false;
      }
      if (supplierFilter !== 'ALL') {
        const hasSup = state.supplierPOs.some(
          (po) => po.piNumber === c.piNumber && po.supplierName === supplierFilter
        );
        if (!hasSup) return false;
      }
      return true;
    });
  }, [state.deliveryChallans, state.supplierPOs, unapprovedPiNumbers, retailerFilter, customerFilter, supplierFilter, productFilter]);

  // 8 Dynamic KPI Computations
  const kpis = useMemo(() => {
    const activePIsCount = filteredPIs.filter((p) => p.status !== 'Completed').length;
    const totalOrderVolume = filteredPIs.reduce((s, p) => s + p.grandTotalQty, 0);
    const totalOrderValueUsd = filteredPIs.reduce((s, p) => s + p.grandTotalAmountUsd, 0);

    const stockValueUsd = filteredStock.reduce((s, r) => s + r.stockValueUsd, 0);
    const stockValueBdt = filteredStock.reduce((s, r) => s + r.stockValueBdt, 0);
    const stockPcs = filteredStock.reduce((s, r) => s + r.currentStockQty, 0);

    const pendingDeliveryBalance = filteredStock.reduce((s, r) => s + r.pendingBalanceQty, 0);
    const openPOsCount = filteredPOs.filter(
      (p) => p.status === 'Open' || p.status === 'Partial GRN'
    ).length;

    const pendingOrHoldBillsCount = filteredBills.filter((b) => b.stage !== 'Paid').length;
    const holdBillsCount = filteredBills.filter((b) => b.stage === 'Docs Incomplete').length;

    // Today's dispatches (uses active date range if preset is Yesterday/Custom, else Today 2026-11-14)
    const targetDispatchChallans =
      preset === 'yesterday' || preset === 'last7' || preset === 'month' || (fromDate && toDate)
        ? filteredChallans.filter((c) => inDateRange(c.deliveryDate))
        : filteredChallans.filter((c) => c.deliveryDate === TODAY_ISO);

    const dispatchedVansCount = new Set(
      targetDispatchChallans.map((c) => c.vehicleNo.trim().toUpperCase())
    ).size;
    const dispatchedValueBdt = targetDispatchChallans.reduce((s, c) => s + c.totalValueBdt, 0);
    const dispatchedValueUsd = targetDispatchChallans.reduce((s, c) => s + c.totalValueUsd, 0);

    const arInvs = (state.customerInvoices || []).filter(
      (i) =>
        i.status !== 'Cancelled' &&
        (retailerFilter === 'ALL' || i.retailer === retailerFilter) &&
        (customerFilter === 'ALL' || i.customerName === customerFilter)
    );
    const arOutstandingUsd = arInvs.reduce(
      (s, i) => s + Math.max(0, i.netReceivableUsd - (i.collectedAmountUsd || 0)),
      0
    );
    const arOverdueCount = arInvs.filter(
      (i) => i.status === 'Overdue' || (i.status !== 'Paid' && i.dueDate < TODAY_ISO)
    ).length;

    return {
      activePIsCount,
      totalPIsCount: filteredPIs.length,
      totalOrderVolume,
      totalOrderValueUsd,
      stockValueUsd,
      stockValueBdt,
      stockPcs,
      pendingDeliveryBalance,
      openPOsCount,
      totalPOsCount: filteredPOs.length,
      pendingOrHoldBillsCount,
      holdBillsCount,
      dispatchedVansCount,
      dispatchedChallansCount: targetDispatchChallans.length,
      dispatchedValueBdt,
      dispatchedValueUsd,
      arOutstandingUsd,
      arOverdueCount,
      arInvoicesCount: arInvs.length,
    };
  }, [filteredPIs, filteredPOs, filteredStock, filteredBills, filteredChallans, state.customerInvoices, retailerFilter, customerFilter, preset, fromDate, toDate]);

  // Retailer Performance Breakdown
  const retailerSummary = useMemo(() => {
    const map = new Map<
      string,
      { retailer: string; orderedPcs: number; deliveredPcs: number; valueUsd: number }
    >();
    for (const pi of filteredPIs) {
      const curr = map.get(pi.retailer) || {
        retailer: pi.retailer,
        orderedPcs: 0,
        deliveredPcs: 0,
        valueUsd: 0,
      };
      curr.orderedPcs += pi.grandTotalQty;
      curr.valueUsd += pi.grandTotalAmountUsd;
      map.set(pi.retailer, curr);
    }
    for (const ch of filteredChallans) {
      if (!inDateRange(ch.deliveryDate)) continue;
      const curr = map.get(ch.retailer) || {
        retailer: ch.retailer,
        orderedPcs: 0,
        deliveredPcs: 0,
        valueUsd: 0,
      };
      curr.deliveredPcs += ch.totalDispatchQty;
      map.set(ch.retailer, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.orderedPcs - a.orderedPcs);
  }, [filteredPIs, filteredChallans, fromDate, toDate]);

  const dispatchLabelPrefix =
    preset === 'yesterday'
      ? "Yesterday's"
      : preset === 'last7'
      ? 'Last 7 Days'
      : preset === 'month'
      ? 'This Month'
      : fromDate || toDate
      ? 'Period'
      : "Today's";

  return (
    <div className="space-y-2.5">
      {/* Page Title & Operational Filter Bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-[#0F172A]">
              Executive MIS Operations Overview
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 bg-[#F1F5F9] p-1 rounded-lg">
            {(
              [
                ['today', 'Today'],
                ['yesterday', 'Yesterday'],
                ['last7', 'Last 7 days'],
                ['month', 'This month'],
                ['all', 'All Time'],
              ] as [PresetRange, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  preset === key
                    ? 'bg-[#9E1B32] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Multi-dimension filters — rearrangeable */}
        <div className="flex flex-wrap lg:flex-nowrap items-end gap-2 pt-2 border-t border-[#F1F5F9]">
          <div className="hidden md:flex items-center gap-1 text-[11px] font-semibold text-[#64748B] pb-2 whitespace-nowrap shrink-0">
            <Filter className="h-3.5 w-3.5 text-[#9E1B32] shrink-0" />
            <span className="hidden xl:inline">Filters:</span>
          </div>

          <div className="flex-1 min-w-0">
            <ArrangeableFieldGrid
              layoutId="dashboard:filters"
              gridClassName="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2"
              items={[
                {
                  key: 'fromDate',
                  label: 'From Date',
                  labelClassName: FORM_LABEL_CLS,
                  render: () => (
                    <DateInput
                      value={fromDate}
                      onChange={(val) => {
                        setFromDate(val);
                        setPreset('all');
                      }}
                      className={`${FILTER_CONTROL_CLS} w-full min-w-0 px-2`}
                    />
                  ),
                },
                {
                  key: 'toDate',
                  label: 'To Date',
                  labelClassName: FORM_LABEL_CLS,
                  render: () => (
                    <DateInput
                      value={toDate}
                      onChange={(val) => {
                        setToDate(val);
                        setPreset('all');
                      }}
                      className={`${FILTER_CONTROL_CLS} w-full min-w-0 px-2`}
                    />
                  ),
                },
                {
                  key: 'retailer',
                  label: 'Retailer / Buyer',
                  labelClassName: FORM_LABEL_CLS,
                  render: () => (
                    <select
                      value={retailerFilter}
                      onChange={(e) => setRetailerFilter(e.target.value)}
                      className={`${FILTER_CONTROL_CLS} w-full min-w-0 px-2 truncate`}
                    >
                      <option value="ALL">All Retailers</option>
                      {state.settings.retailers.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: 'customer',
                  label: 'Customer',
                  labelClassName: FORM_LABEL_CLS,
                  render: () => (
                    <select
                      value={customerFilter}
                      onChange={(e) => setCustomerFilter(e.target.value)}
                      className={`${FILTER_CONTROL_CLS} w-full min-w-0 px-2 truncate`}
                    >
                      <option value="ALL">All Customers</option>
                      {state.settings.customers.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: 'supplier',
                  label: 'Supplier',
                  labelClassName: FORM_LABEL_CLS,
                  render: () => (
                    <select
                      value={supplierFilter}
                      onChange={(e) => setSupplierFilter(e.target.value)}
                      className={`${FILTER_CONTROL_CLS} w-full min-w-0 px-2 truncate`}
                    >
                      <option value="ALL">All Suppliers</option>
                      {uniqueSuppliers.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: 'product',
                  label: 'Product',
                  labelClassName: FORM_LABEL_CLS,
                  render: () => (
                    <select
                      value={productFilter}
                      onChange={(e) => setProductFilter(e.target.value)}
                      className={`${FILTER_CONTROL_CLS} w-full min-w-0 px-2 truncate`}
                    >
                      <option value="ALL">All Products</option>
                      {uniqueProducts.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  ),
                },
              ]}
            />
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="h-8 inline-flex items-center justify-center gap-1 rounded border border-[#94A3B8] bg-white px-2.5 text-xs font-semibold text-[#475569] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Dashboard Sections (KPIs, Strips, Widgets) */}
      <ArrangeableBlockGrid
        layoutId="dashboard:sections"
        gridClassName="space-y-2.5"
        items={[
          {
            key: 'kpiStrip',
            title: 'Executive KPI Cards',
            render: () => (
              <ArrangeableBlockGrid
                layoutId="dashboard:kpis"
                gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"
                items={[
                  {
                    key: 'activePIs',
                    title: 'Active PIs',
                    render: () => (
                      <KpiCard
                        label="Active PIs"
                        value={kpis.activePIsCount}
                        subValue={`${kpis.totalPIsCount} total PIs in scope`}
                        accent="crimson"
                        onClick={() => onNavigate('customer-pi')}
                      />
                    ),
                  },
                  {
                    key: 'totalOrderVolume',
                    title: 'Total Order Volume',
                    render: () => (
                      <KpiCard
                        label="Total Order Volume (Pcs)"
                        value={formatNumber(kpis.totalOrderVolume)}
                        subValue={`Order Value: ${formatCurrencyUsd(kpis.totalOrderValueUsd)}`}
                        accent="indigo"
                        onClick={() => onNavigate('customer-pi')}
                      />
                    ),
                  },
                  {
                    key: 'stockValue',
                    title: 'Current Stock Value',
                    render: () => (
                      <KpiCard
                        label="Current Stock Value"
                        value={formatCurrencyUsd(kpis.stockValueUsd)}
                        subValue={`${formatCurrencyBdt(kpis.stockValueBdt, 0)} · ${formatNumber(kpis.stockPcs)} Pcs`}
                        accent="emerald"
                        onClick={() => onNavigate('grn-stock')}
                      />
                    ),
                  },
                  {
                    key: 'pendingDelivery',
                    title: 'Pending Delivery Balance',
                    render: () => (
                      <KpiCard
                        label="Pending Delivery Balance (Pcs)"
                        value={formatNumber(kpis.pendingDeliveryBalance)}
                        subValue="Unfulfilled customer order qty"
                        accent="amber"
                        onClick={() => onNavigate('delivery-challan')}
                      />
                    ),
                  },
                  {
                    key: 'openPOs',
                    title: 'Open Supplier POs',
                    render: () => (
                      <KpiCard
                        label="Open Supplier POs"
                        value={kpis.openPOsCount}
                        subValue={`${kpis.totalPOsCount} total POs issued`}
                        accent="indigo"
                        onClick={() => onNavigate('supplier-po')}
                      />
                    ),
                  },
                  {
                    key: 'pendingBills',
                    title: 'Bills Pending / On Hold',
                    render: () => (
                      <KpiCard
                        label="Bills Pending / On Hold"
                        value={kpis.pendingOrHoldBillsCount}
                        subValue={`${kpis.holdBillsCount} Docs Incomplete / On Hold`}
                        accent="amber"
                        onClick={() => onNavigate('supplier-bills')}
                      />
                    ),
                  },
                  {
                    key: 'dispatchedVans',
                    title: 'Dispatched Vans',
                    render: () => (
                      <KpiCard
                        label={`${dispatchLabelPrefix} Dispatched Vans`}
                        value={kpis.dispatchedVansCount}
                        subValue={`${kpis.dispatchedChallansCount} challans issued`}
                        accent="crimson"
                        onClick={() => onNavigate('delivery-challan')}
                      />
                    ),
                  },
                  {
                    key: 'deliveryValue',
                    title: 'Delivery Value (BDT)',
                    render: () => (
                      <KpiCard
                        label={`${dispatchLabelPrefix} Delivery Value (BDT)`}
                        value={formatCurrencyBdt(kpis.dispatchedValueBdt, 0)}
                        subValue={formatCurrencyUsd(kpis.dispatchedValueUsd)}
                        accent="emerald"
                        onClick={() => onNavigate('delivery-challan')}
                      />
                    ),
                  },
                ]}
              />
            ),
          },
          {
            key: 'overviewStrips',
            title: '5 Executive Overview Strips',
            render: () => (
              <ArrangeableBlockGrid
                layoutId="dashboard:strips"
                gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
                items={[
                  {
                    key: 'opOverview',
                    title: '1. Operational',
                    render: () => (
                      <button
                        type="button"
                        onClick={() => onNavigate('pi-traceability')}
                        className="w-full text-left bg-white border border-[#E5E7EB] rounded-lg p-3 hover:border-[#9E1B32] transition-colors"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#9E1B32]">
                          1. Operational Overview
                        </p>
                        <p className="text-xs font-semibold text-[#0F172A] mt-1">
                          {kpis.activePIsCount} Active PI · {state.artworks.length} Artworks
                        </p>
                      </button>
                    ),
                  },
                  {
                    key: 'procOverview',
                    title: '2. Procurement',
                    render: () => (
                      <button
                        type="button"
                        onClick={() => onNavigate('purchase-req')}
                        className="w-full text-left bg-white border border-[#E5E7EB] rounded-lg p-3 hover:border-[#6366F1] transition-colors"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#6366F1]">
                          2. Procurement Overview
                        </p>
                        <p className="text-xs font-semibold text-[#0F172A] mt-1">
                          {state.purchaseRequisitions.length} PRs · {kpis.openPOsCount} Open POs
                        </p>
                      </button>
                    ),
                  },
                  {
                    key: 'invOverview',
                    title: '3. Inventory & QC',
                    render: () => (
                      <button
                        type="button"
                        onClick={() => onNavigate('grn-stock')}
                        className="w-full text-left bg-white border border-[#E5E7EB] rounded-lg p-3 hover:border-[#10B981] transition-colors"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#059669]">
                          3. Inventory & QC Overview
                        </p>
                        <p className="text-xs font-semibold text-[#0F172A] mt-1">
                          {state.grnStock.length} GRNs ·{' '}
                          {state.qualityInspections.filter((q) => q.rejectedQty > 0).length} QC Claims
                        </p>
                      </button>
                    ),
                  },
                  {
                    key: 'arApOverview',
                    title: '4. Commercial AR & AP',
                    render: () => (
                      <button
                        type="button"
                        onClick={() => onNavigate('customer-invoices')}
                        className="w-full text-left bg-white border border-[#E5E7EB] rounded-lg p-3 hover:border-[#F59E0B] transition-colors"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#D97706]">
                          4. Commercial AR & AP
                        </p>
                        <p className="text-xs font-semibold text-[#0F172A] mt-1">
                          AR Due {formatCurrencyUsd(kpis.arOutstandingUsd)} · {kpis.arOverdueCount}{' '}
                          Overdue
                        </p>
                      </button>
                    ),
                  },
                  {
                    key: 'dispatchOverview',
                    title: '5. Dispatch & Reports',
                    render: () => (
                      <button
                        type="button"
                        onClick={() => onNavigate('reports')}
                        className="w-full text-left bg-white border border-[#E5E7EB] rounded-lg p-3 hover:border-[#0F172A] transition-colors"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#334155]">
                          5. Dispatch & Reports
                        </p>
                        <p className="text-xs font-semibold text-[#0F172A] mt-1">
                          {state.vehicles.length} Fleet Vans · {state.deliveryChallans.length}{' '}
                          Challans
                        </p>
                      </button>
                    ),
                  },
                ]}
              />
            ),
          },
          {
            key: 'operationalPanels',
            title: 'Operational Panels & Snapshots',
            render: () => (
              <ArrangeableBlockGrid
                layoutId="dashboard:widgets"
                gridClassName="grid grid-cols-1 lg:grid-cols-12 gap-2"
                items={[
                  {
                    key: 'retailerProgress',
                    title: 'Retailer Order & Fulfillment Progress',
                    className: 'lg:col-span-5',
                    render: () => (
                      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden h-full">
                        <div className="h-[3px] w-full bg-[#9E1B32]" />
                        <div className="p-4">
                          <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-bold text-[#0F172A]">
                              Retailer Order & Fulfillment Progress
                            </h2>
                            <span className="text-xs text-[#64748B]">By Pcs Volume</span>
                          </div>
                          {retailerSummary.length === 0 ? (
                            <p className="text-xs text-[#64748B] py-6 text-center">
                              No PI data matches active filters.
                            </p>
                          ) : (
                            <div className="space-y-3.5">
                              {retailerSummary.map((item) => {
                                const pct =
                                  item.orderedPcs > 0
                                    ? Math.min(
                                        100,
                                        Math.round((item.deliveredPcs / item.orderedPcs) * 100)
                                      )
                                    : 0;
                                return (
                                  <div key={item.retailer} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-bold text-[#0F172A]">
                                        {item.retailer}
                                      </span>
                                      <span className="text-[#475569] tabular-nums">
                                        {formatNumber(item.deliveredPcs)} /{' '}
                                        {formatNumber(item.orderedPcs)} Pcs ({pct}%) ·{' '}
                                        <span className="font-semibold text-[#0F172A]">
                                          {formatCurrencyUsd(item.valueUsd)}
                                        </span>
                                      </span>
                                    </div>
                                    <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-[#9E1B32] transition-all"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'apCompliance',
                    title: 'AP Compliance Watch & Pending Bills',
                    className: 'lg:col-span-7',
                    render: () => (
                      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden h-full">
                        <div className="h-[3px] w-full bg-[#F59E0B]" />
                        <div className="p-4">
                          <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-bold text-[#0F172A]">
                              AP Compliance Watch & Pending Supplier Bills
                            </h2>
                            <button
                              type="button"
                              onClick={() => onNavigate('supplier-bills')}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#9E1B32] hover:underline"
                            >
                              <span>Open AP Follow-up</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <DataTable
                            compact
                            tableId="dashboard-ap-watch"
                            data={filteredBills.slice(0, 5)}
                            rowKey={(bill) => bill.id}
                            emptyTitle="No supplier bills match active filters."
                            emptyDescription=""
                            columns={[
                              {
                                key: 'poBill',
                                header: 'PO / Bill',
                                sortValue: (bill) => bill.poNumber,
                                render: (bill) => (
                                  <div className="text-xs">
                                    <p className="font-mono-tabular font-semibold text-[#0F172A]">
                                      {bill.poNumber}
                                    </p>
                                    <p className="text-[11px] text-[#64748B]">{bill.billRefNo}</p>
                                  </div>
                                ),
                              },
                              {
                                key: 'supplier',
                                header: 'Supplier',
                                sortValue: (bill) => bill.supplierName,
                                render: (bill) => (
                                  <span className="text-xs font-medium text-[#334155]">
                                    {bill.supplierName}
                                  </span>
                                ),
                              },
                              {
                                key: 'netPayable',
                                header: 'Net Payable',
                                align: 'right',
                                sortValue: (bill) => bill.netPayableBdt,
                                render: (bill) => (
                                  <span className="text-xs font-semibold text-[#0F172A] tabular-nums">
                                    {formatCurrencyBdt(bill.netPayableBdt, 0)}
                                  </span>
                                ),
                              },
                              {
                                key: 'aging',
                                header: 'Aging',
                                align: 'right',
                                sortValue: (bill) => computeAgingDays(bill.grnDate, TODAY_ISO),
                                render: (bill) => (
                                  <span className="text-xs tabular-nums text-[#475569]">
                                    {computeAgingDays(bill.grnDate, TODAY_ISO)}d
                                  </span>
                                ),
                              },
                              {
                                key: 'status',
                                header: 'Status / Missing Docs',
                                sortValue: (bill) => bill.stage,
                                render: (bill) => (
                                  <StatusBadge
                                    label={
                                      bill.stage === 'Docs Incomplete'
                                        ? 'Docs Incomplete / On Hold'
                                        : bill.stage
                                    }
                                    tone={getToneForStatus(bill.stage)}
                                  />
                                ),
                              },
                            ]}
                          />
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'storeStock',
                    title: 'Dhamrai Store Stock Snapshot',
                    className: 'lg:col-span-7',
                    render: () => (
                      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden h-full">
                        <div className="h-[3px] w-full bg-[#10B981]" />
                        <div className="p-4">
                          <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-bold text-[#0F172A]">
                              Dhamrai Store Stock & Order Balance Snapshot
                            </h2>
                            <button
                              type="button"
                              onClick={() => onNavigate('grn-stock')}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#9E1B32] hover:underline"
                            >
                              <span>Full Stock Ledger</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <DataTable
                            compact
                            tableId="dashboard-store-stock"
                            data={filteredStock.slice(0, 6)}
                            rowKey={(row) => row.key}
                            columns={[
                              {
                                key: 'piSku',
                                header: 'PI / SKU',
                                sortValue: (row) => row.piNumber,
                                render: (row) => (
                                  <div className="text-xs">
                                    <p className="font-mono-tabular font-semibold text-[#0F172A]">
                                      {row.piNumber}
                                    </p>
                                    <p className="text-[11px] text-[#64748B] truncate max-w-[200px]">
                                      {row.productCodeErp}
                                    </p>
                                  </div>
                                ),
                              },
                              {
                                key: 'retailer',
                                header: 'Retailer',
                                sortValue: (row) => row.retailer,
                                render: (row) => (
                                  <span className="text-xs font-medium text-[#334155]">
                                    {row.retailer}
                                  </span>
                                ),
                              },
                              {
                                key: 'inStock',
                                header: 'In Stock',
                                align: 'right',
                                sortValue: (row) => row.currentStockQty,
                                render: (row) => (
                                  <span className="text-xs font-semibold text-[#0F172A] tabular-nums">
                                    {formatNumber(row.currentStockQty)}
                                  </span>
                                ),
                              },
                              {
                                key: 'pendingBal',
                                header: 'Pending Bal',
                                align: 'right',
                                sortValue: (row) => row.pendingBalanceQty,
                                render: (row) => (
                                  <span className="text-xs text-[#475569] tabular-nums">
                                    {formatNumber(row.pendingBalanceQty)}
                                  </span>
                                ),
                              },
                              {
                                key: 'status',
                                header: 'Status',
                                sortValue: (row) => row.status,
                                render: (row) => (
                                  <StatusBadge
                                    label={row.status}
                                    tone={getToneForStatus(row.status)}
                                  />
                                ),
                              },
                            ]}
                          />
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'recentDispatches',
                    title: 'Recent Gate Pass & Van Dispatches',
                    className: 'lg:col-span-5',
                    render: () => (
                      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden h-full">
                        <div className="h-[3px] w-full bg-[#6366F1]" />
                        <div className="p-4">
                          <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-bold text-[#0F172A]">
                              Recent Gate Pass & Van Dispatches
                            </h2>
                            <button
                              type="button"
                              onClick={() => onNavigate('delivery-challan')}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#9E1B32] hover:underline"
                            >
                              <span>Dispatch Console</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="space-y-2.5">
                            {filteredChallans.slice(0, 4).map((ch) => (
                              <div
                                key={ch.id}
                                className="rounded-lg border border-[#E5E7EB] p-3 flex items-center justify-between gap-3 hover:border-[#CBD5E1]"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono-tabular text-xs font-bold text-[#9E1B32]">
                                      {ch.challanNo}
                                    </span>
                                    <span className="text-xs text-[#64748B]">
                                      · {formatDate(ch.deliveryDate)}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-[#0F172A] truncate mt-0.5">
                                    {ch.customerName}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] truncate">
                                    Van: {ch.vehicleNo} · PI: {ch.piNumber}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-xs font-bold text-[#0F172A] tabular-nums">
                                    {formatNumber(ch.totalDispatchQty)} Pcs
                                  </p>
                                  <p className="text-[11px] text-[#475569] tabular-nums">
                                    {formatCurrencyBdt(ch.totalValueBdt, 0)}
                                  </p>
                                  <div className="mt-1">
                                    <StatusBadge
                                      label={ch.deliveryClassification}
                                      tone={getToneForStatus(ch.deliveryClassification)}
                                    />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ),
                  },
                ]}
              />
            ),
          },
        ]}
      />
    </div>
  );
};
