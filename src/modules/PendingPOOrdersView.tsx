import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Printer,
  Search,
} from 'lucide-react';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { DateInput } from '../components/ui/DateInput';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { getPiLinesRemainingBalance, getPreferredSupplierMapping } from '../services/erpEngine';
import { CustomerPI, CustomerPILine, ModuleKey } from '../types/erp';
import {
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { generateCustomerPiPdf } from '../utils/generatePiPdf';
import { FILTER_CONTROL_CLS } from '../utils/uiStyles';
import { PrintPIModal } from './PrintPIModal';

export interface PendingPOOrdersViewProps {
  onNavigate: (module: ModuleKey) => void;
  onIssuePoForPi?: (piId: string) => void;
}

type FilterTab = 'all' | 'zero_po' | 'partial_po' | 'ready_approved' | 'draft_pi';
type DisplayMode = 'orders' | 'lines';

interface EnrichedUnissuedOrder {
  id: string;
  pi: CustomerPI;
  totalLinesCount: number;
  unissuedLinesCount: number;
  totalPiQty: number;
  orderedQty: number;
  remainingQty: number;
  unissuedSalesValueUsd: number;
  unissuedEstPoCostUsd: number;
  coveragePct: number;
  poIssueState: 'No PO Issued' | 'Partial PO Issued';
  isApproved: boolean;
  isUrgentOrOverdue: boolean;
  daysUntilCompletion: number | null;
  suppliersList: string[];
  linkedPoNumbers: string[];
}

interface EnrichedUnissuedLine {
  id: string;
  pi: CustomerPI;
  line: CustomerPILine;
  piQty: number;
  alreadyOrderedQty: number;
  remainingQty: number;
  unissuedSalesUsd: number;
  estSupplierRateUsd: number;
  estSupplierCostUsd: number;
  preferredSupplier: string;
  isApproved: boolean;
  isUrgentOrOverdue: boolean;
}

const getTodayIso = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const computeDaysBetween = (fromIso: string, toIso: string | undefined): number | null => {
  if (!toIso || !/^\d{4}-\d{2}-\d{2}/.test(toIso.trim())) return null;
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toIso.trim().slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
};

export const PendingPOOrdersView: React.FC<PendingPOOrdersViewProps> = ({
  onNavigate,
  onIssuePoForPi,
}) => {
  const { state, notify } = useErp();

  const [displayMode, setDisplayMode] = useState<DisplayMode>('orders');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [buyerFilter, setBuyerFilter] = useState<string>('ALL');
  const [supplierFilter, setSupplierFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [quickSearch, setQuickSearch] = useState<string>('');
  const [printingPI, setPrintingPI] = useState<CustomerPI | null>(null);

  const todayIso = useMemo(() => getTodayIso(), []);

  // Build enriched list of all orders (PIs) and SKU lines where PO is NOT issued (or partially unissued)
  const { unissuedOrders, unissuedLines, allBuyers, allSuppliers } = useMemo(() => {
    const orders: EnrichedUnissuedOrder[] = [];
    const linesList: EnrichedUnissuedLine[] = [];
    const buyerSet = new Set<string>();
    const supplierSet = new Set<string>();

    for (const pi of state.customerPIs) {
      if (pi.status === 'Cancelled' || pi.status === 'Completed') continue;

      const coverage = getPiLinesRemainingBalance(pi, state.supplierPOs);
      const activePOsForPi = state.supplierPOs.filter(
        (po) =>
          po.status !== 'Cancelled' &&
          (po.piId === pi.id || po.piNumber === pi.piNumber)
      );
      const linkedPoNumbers = activePOsForPi.map((p) => p.poNumber);

      let totalPiQty = 0;
      let orderedQty = 0;
      let remainingQty = 0;
      let unissuedLinesCount = 0;
      let unissuedSalesValueUsd = 0;
      let unissuedEstPoCostUsd = 0;
      const orderSuppliers = new Set<string>();

      const isApproved = isCustomerPiApproved(pi);
      const daysUntilCompletion = computeDaysBetween(todayIso, pi.estCompletionDate);
      const isUrgentOrOverdue =
        daysUntilCompletion !== null && daysUntilCompletion <= 7;

      for (const entry of coverage) {
        const { line, piQty, alreadyOrderedQty, remainingQty: rem } = entry;
        totalPiQty += piQty;
        orderedQty += alreadyOrderedQty;
        remainingQty += rem;

        if (rem > 0) {
          unissuedLinesCount += 1;
          const unitSalesRate = Number(line.unitPriceUsd) || 0;
          const lineUnissuedSales = rem * unitSalesRate;
          unissuedSalesValueUsd += lineUnissuedSales;

          const prefMapping = getPreferredSupplierMapping(
            state.priceBook,
            line.productCode,
            pi.retailer
          );
          const resolvedSupplier =
            (line.selectedSupplierName || '').trim() ||
            (line.preferredSupplierName || '').trim() ||
            (prefMapping?.supplierName || '').trim() ||
            'Unassigned';

          const estSupplierRate =
            prefMapping?.netPoUnitPriceUsd ??
            (typeof line.purchasePriceUsd === 'number' && line.purchasePriceUsd > 0
              ? line.purchasePriceUsd
              : 0);
          const estSupplierCost = rem * estSupplierRate;
          unissuedEstPoCostUsd += estSupplierCost;

          orderSuppliers.add(resolvedSupplier);
          supplierSet.add(resolvedSupplier);
          if (pi.retailer?.trim()) buyerSet.add(pi.retailer.trim());

          linesList.push({
            id: `${pi.id}__${line.id}`,
            pi,
            line,
            piQty,
            alreadyOrderedQty,
            remainingQty: rem,
            unissuedSalesUsd: lineUnissuedSales,
            estSupplierRateUsd: estSupplierRate,
            estSupplierCostUsd: estSupplierCost,
            preferredSupplier: resolvedSupplier,
            isApproved,
            isUrgentOrOverdue,
          });
        }
      }

      // Include order if it has any unissued quantity OR if zero POs have been issued for it
      const hasNoPoAtAll = activePOsForPi.length === 0 && orderedQty === 0;
      if (remainingQty > 0 || hasNoPoAtAll) {
        if (pi.retailer?.trim()) buyerSet.add(pi.retailer.trim());
        const coveragePct =
          totalPiQty > 0 ? Math.min(100, Math.round((orderedQty / totalPiQty) * 100)) : 0;
        const poIssueState: 'No PO Issued' | 'Partial PO Issued' =
          orderedQty === 0 ? 'No PO Issued' : 'Partial PO Issued';

        orders.push({
          id: pi.id,
          pi,
          totalLinesCount: (pi.lines || []).length,
          unissuedLinesCount,
          totalPiQty,
          orderedQty,
          remainingQty,
          unissuedSalesValueUsd,
          unissuedEstPoCostUsd,
          coveragePct,
          poIssueState,
          isApproved,
          isUrgentOrOverdue,
          daysUntilCompletion,
          suppliersList: Array.from(orderSuppliers),
          linkedPoNumbers,
        });
      }
    }

    return {
      unissuedOrders: orders,
      unissuedLines: linesList,
      allBuyers: Array.from(buyerSet).sort((a, b) => a.localeCompare(b)),
      allSuppliers: Array.from(supplierSet).sort((a, b) => a.localeCompare(b)),
    };
  }, [state.customerPIs, state.supplierPOs, state.priceBook, todayIso]);

  // Tab counts
  const tabCounts = useMemo(() => {
    let zeroPo = 0;
    let partialPo = 0;
    let readyApproved = 0;
    let draftPi = 0;
    for (const o of unissuedOrders) {
      if (o.poIssueState === 'No PO Issued') zeroPo++;
      else partialPo++;
      if (o.isApproved) readyApproved++;
      else draftPi++;
    }
    return {
      all: unissuedOrders.length,
      zeroPo,
      partialPo,
      readyApproved,
      draftPi,
    };
  }, [unissuedOrders]);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    return unissuedOrders.filter((o) => {
      if (filterTab === 'zero_po' && o.poIssueState !== 'No PO Issued') return false;
      if (filterTab === 'partial_po' && o.poIssueState !== 'Partial PO Issued') return false;
      if (filterTab === 'ready_approved' && !o.isApproved) return false;
      if (filterTab === 'draft_pi' && o.isApproved) return false;

      if (buyerFilter !== 'ALL' && o.pi.retailer !== buyerFilter) return false;
      if (
        supplierFilter !== 'ALL' &&
        !o.suppliersList.some((s) => s.toLowerCase() === supplierFilter.toLowerCase())
      ) {
        return false;
      }
      if (fromDate && o.pi.piDate < fromDate) return false;
      if (toDate && o.pi.piDate > toDate) return false;

      if (q) {
        const hay = [
          o.pi.piNumber,
          o.pi.customerName,
          o.pi.retailer,
          o.pi.customerOrderRef,
          ...o.suppliersList,
          ...o.pi.lines.map((l) => `${l.productCode} ${l.description} ${l.customerOrderRef || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unissuedOrders, filterTab, buyerFilter, supplierFilter, fromDate, toDate, quickSearch]);

  // Filtered Lines
  const filteredLines = useMemo(() => {
    const allowedPiIds = new Set(filteredOrders.map((o) => o.id));
    const q = quickSearch.trim().toLowerCase();
    return unissuedLines.filter((item) => {
      if (!allowedPiIds.has(item.pi.id)) return false;
      if (
        supplierFilter !== 'ALL' &&
        item.preferredSupplier.toLowerCase() !== supplierFilter.toLowerCase()
      ) {
        return false;
      }
      if (q) {
        const hay = [
          item.pi.piNumber,
          item.pi.customerName,
          item.pi.retailer,
          item.line.productCode,
          item.line.artworkCode,
          item.line.description,
          item.line.customerOrderRef || item.pi.customerOrderRef,
          item.preferredSupplier,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unissuedLines, filteredOrders, supplierFilter, quickSearch]);

  // Top 4 KPI Metrics
  const kpis = useMemo(() => {
    const totalOrders = unissuedOrders.length;
    const zeroPoOrders = unissuedOrders.filter((o) => o.poIssueState === 'No PO Issued').length;
    const partialPoOrders = totalOrders - zeroPoOrders;
    const totalPendingSkus = unissuedLines.length;
    const totalPendingQty = unissuedOrders.reduce((s, o) => s + o.remainingQty, 0);
    const totalPendingSalesUsd = unissuedOrders.reduce((s, o) => s + o.unissuedSalesValueUsd, 0);
    const urgentCount = unissuedOrders.filter((o) => o.isUrgentOrOverdue || !o.isApproved).length;
    const overdueCount = unissuedOrders.filter(
      (o) => o.daysUntilCompletion !== null && o.daysUntilCompletion < 0
    ).length;

    return {
      totalOrders,
      zeroPoOrders,
      partialPoOrders,
      totalPendingSkus,
      totalPendingQty,
      totalPendingSalesUsd,
      urgentCount,
      overdueCount,
    };
  }, [unissuedOrders, unissuedLines]);

  const handleIssuePoClick = (pi: CustomerPI) => {
    if (!isCustomerPiApproved(pi)) {
      notify(
        `PI ${pi.piNumber} is currently "${pi.status}". Opening Proforma Invoices so you can approve it first.`,
        'warning'
      );
      onNavigate('customer-pi');
      return;
    }
    if (onIssuePoForPi) {
      onIssuePoForPi(pi.id);
    } else {
      onNavigate('po-issue');
    }
  };

  const handleExportCsv = () => {
    if (displayMode === 'orders') {
      const headers = [
        'PI Number',
        'PI Date',
        'Est. Completion',
        'Customer (Invoice To)',
        'Buyer / Retailer',
        'Customer PO Ref',
        'PI Status',
        'PO Issue Status',
        'Unissued SKUs',
        'Total PI Qty (Pcs)',
        'Ordered PO Qty (Pcs)',
        'Unissued Balance Qty (Pcs)',
        'Unissued Sales Value (USD)',
        'Assigned / Preferred Suppliers',
      ];
      const rows = filteredOrders.map((o) => [
        o.pi.piNumber,
        o.pi.piDate,
        o.pi.estCompletionDate || '',
        o.pi.customerName,
        o.pi.retailer,
        o.pi.customerOrderRef || '',
        o.pi.status,
        o.poIssueState,
        `${o.unissuedLinesCount} / ${o.totalLinesCount}`,
        String(o.totalPiQty),
        String(o.orderedQty),
        String(o.remainingQty),
        o.unissuedSalesValueUsd.toFixed(2),
        o.suppliersList.join('; '),
      ]);
      const csv = [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Pending_PO_Orders_${todayIso}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`Exported ${filteredOrders.length} unissued order(s) to CSV.`, 'success');
    } else {
      const headers = [
        'PI Number',
        'PI Date',
        'Customer',
        'Buyer / Retailer',
        'Customer PO Ref',
        'Product Code',
        'Description',
        'PI Qty (Pcs)',
        'Ordered PO Qty (Pcs)',
        'Unissued Qty (Pcs)',
        'Unissued Sales (USD)',
        'Preferred Supplier',
        'Est. PO Rate (USD)',
        'Est. PO Value (USD)',
      ];
      const rows = filteredLines.map((l) => [
        l.pi.piNumber,
        l.pi.piDate,
        l.pi.customerName,
        l.pi.retailer,
        l.line.customerOrderRef || l.pi.customerOrderRef || '',
        l.line.productCode,
        l.line.description,
        String(l.piQty),
        String(l.alreadyOrderedQty),
        String(l.remainingQty),
        l.unissuedSalesUsd.toFixed(2),
        l.preferredSupplier,
        l.estSupplierRateUsd.toFixed(4),
        l.estSupplierCostUsd.toFixed(2),
      ]);
      const csv = [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Pending_PO_SKU_Lines_${todayIso}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`Exported ${filteredLines.length} unissued SKU line(s) to CSV.`, 'success');
    }
  };

  const orderColumns: DataColumn<EnrichedUnissuedOrder>[] = [
    {
      key: 'piNumber',
      header: 'PI Number & Date',
      sortValue: (r) => r.pi.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.pi.piNumber}</p>
          <p className="text-[10.5px] text-[#64748B] font-mono-tabular">
            Issued: {formatDate(r.pi.piDate)}
          </p>
        </div>
      ),
    },
    {
      key: 'customerBuyer',
      header: 'Customer & Buyer / Retailer',
      sortValue: (r) => r.pi.customerName,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.pi.customerName}</p>
          <p className="text-[10.5px] text-[#475569]">
            Buyer: <span className="font-bold text-[#0F172A]">{r.pi.retailer || '—'}</span>
            {r.pi.customerOrderRef ? ` · PO Ref: ${r.pi.customerOrderRef}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'poIssueStatus',
      header: 'PI & PO Issue Status',
      sortValue: (r) => r.coveragePct,
      render: (r) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge label={r.pi.status} tone={getToneForStatus(r.pi.status)} />
            <span
              className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                r.poIssueState === 'No PO Issued'
                  ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                  : 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]'
              }`}
            >
              {r.poIssueState}
            </span>
          </div>
          <p className="text-[10px] text-[#64748B] font-mono-tabular">
            {r.unissuedLinesCount} of {r.totalLinesCount} SKU(s) Pending PO ({100 - r.coveragePct}% Unissued)
          </p>
        </div>
      ),
    },
    {
      key: 'quantities',
      header: 'PI Qty vs Unissued Qty',
      align: 'right',
      sortValue: (r) => r.remainingQty,
      render: (r) => (
        <div className="text-right font-mono-tabular">
          <p className="text-xs font-extrabold text-[#DC2626]">
            {formatNumber(r.remainingQty)} Pcs Unissued
          </p>
          <p className="text-[10px] text-[#64748B]">
            Total PI: {formatNumber(r.totalPiQty)} · Ordered: {formatNumber(r.orderedQty)}
          </p>
        </div>
      ),
    },
    {
      key: 'unissuedValue',
      header: 'Unissued Value',
      align: 'right',
      sortValue: (r) => r.unissuedSalesValueUsd,
      render: (r) => (
        <div className="text-right font-mono-tabular">
          <p className="text-xs font-bold text-[#0F172A]">
            {formatCurrencyUsd(r.unissuedSalesValueUsd)}
          </p>
          <p className="text-[10px] text-[#065F46]">
            Est. PO Cost: {formatCurrencyUsd(r.unissuedEstPoCostUsd)}
          </p>
        </div>
      ),
    },
    {
      key: 'suppliers',
      header: 'Preferred Supplier(s)',
      sortValue: (r) => r.suppliersList.join(', '),
      render: (r) => (
        <div className="max-w-[200px]">
          {r.suppliersList.map((sup) => (
            <span
              key={sup}
              className={`inline-block mr-1 mb-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                sup === 'Unassigned'
                  ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                  : 'bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]'
              }`}
            >
              {sup}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'estCompletion',
      header: 'Delivery Target',
      sortValue: (r) => r.pi.estCompletionDate || '9999-99-99',
      render: (r) => {
        const days = r.daysUntilCompletion;
        const isOverdue = days !== null && days < 0;
        const isSoon = days !== null && days >= 0 && days <= 7;
        return (
          <div>
            <p className="font-mono-tabular font-semibold text-[#0F172A]">
              {formatDate(r.pi.estCompletionDate)}
            </p>
            {days !== null && (
              <p
                className={`text-[10px] font-bold ${
                  isOverdue
                    ? 'text-[#DC2626]'
                    : isSoon
                    ? 'text-[#D97706]'
                    : 'text-[#059669]'
                }`}
              >
                {isOverdue
                  ? `Overdue by ${Math.abs(days)}d`
                  : days === 0
                  ? 'Due Today'
                  : `${days}d remaining`}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => handleIssuePoClick(r.pi)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs transition-colors cursor-pointer ${
              r.isApproved
                ? 'bg-[#047857] hover:bg-[#065F46]'
                : 'bg-[#D97706] hover:bg-[#B45309]'
            }`}
            title={
              r.isApproved
                ? `Issue Supplier PO for ${r.pi.piNumber}`
                : `PI ${r.pi.piNumber} is ${r.pi.status} — Open PI to Approve first`
            }
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>{r.isApproved ? 'Issue PO' : 'Approve PI First'}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setPrintingPI(r.pi)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            title="Preview & Print PI (A4)"
          >
            <Printer className="h-3 w-3 text-[#9E1B32]" />
            <span>PI</span>
          </button>
          <button
            type="button"
            onClick={() => generateCustomerPiPdf(r.pi, state.settings)}
            className="inline-flex items-center gap-1 rounded-md bg-[#1E293B] px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0F172A]"
            title="Download PI PDF (A4)"
          >
            <Download className="h-3 w-3" />
            <span>PDF</span>
          </button>
        </div>
      ),
    },
  ];

  const lineColumns: DataColumn<EnrichedUnissuedLine>[] = [
    {
      key: 'piNumber',
      header: 'PI Number & Customer',
      sortValue: (r) => r.pi.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.pi.piNumber}</p>
          <p className="text-[10.5px] text-[#334155] font-medium truncate max-w-[180px]">
            {r.pi.customerName}
          </p>
        </div>
      ),
    },
    {
      key: 'buyerRef',
      header: 'Buyer & PO Ref',
      sortValue: (r) => r.pi.retailer,
      render: (r) => (
        <div>
          <p className="font-bold text-[#0F172A]">{r.pi.retailer || '—'}</p>
          <p className="text-[10px] font-mono-tabular text-[#64748B]">
            {r.line.customerOrderRef || r.pi.customerOrderRef || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'productSku',
      header: 'Product Code / Description',
      sortValue: (r) => r.line.productCode,
      render: (r) => (
        <div className="max-w-[260px]">
          <p className="font-mono-tabular font-bold text-[#0F172A]">{r.line.productCode}</p>
          <p className="text-[10.5px] text-[#475569] truncate" title={r.line.description}>
            {r.line.description}
          </p>
        </div>
      ),
    },
    {
      key: 'quantities',
      header: 'PI Qty / Unissued Balance',
      align: 'right',
      sortValue: (r) => r.remainingQty,
      render: (r) => (
        <div className="text-right font-mono-tabular">
          <p className="text-xs font-extrabold text-[#DC2626]">
            {formatNumber(r.remainingQty)} Pcs Pending
          </p>
          <p className="text-[10px] text-[#64748B]">
            PI: {formatNumber(r.piQty)} · Ordered: {formatNumber(r.alreadyOrderedQty)}
          </p>
        </div>
      ),
    },
    {
      key: 'supplierMapping',
      header: 'Preferred Supplier & Est. Cost',
      sortValue: (r) => r.preferredSupplier,
      render: (r) => (
        <div>
          <p
            className={`text-xs font-bold ${
              r.preferredSupplier === 'Unassigned' ? 'text-[#DC2626]' : 'text-[#0F172A]'
            }`}
          >
            {r.preferredSupplier}
          </p>
          <p className="text-[10px] font-mono-tabular text-[#065F46]">
            Rate: ${r.estSupplierRateUsd.toFixed(4)} · Total: {formatCurrencyUsd(r.estSupplierCostUsd)}
          </p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => handleIssuePoClick(r.pi)}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs transition-colors cursor-pointer ${
            r.isApproved
              ? 'bg-[#047857] hover:bg-[#065F46]'
              : 'bg-[#D97706] hover:bg-[#B45309]'
          }`}
        >
          <ClipboardList className="h-3.5 w-3.5" />
          <span>{r.isApproved ? 'Issue PO' : 'Approve PI'}</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Unissued Orders (PIs)
            </span>
            <FileText className="h-4 w-4 text-[#9E1B32]" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold font-mono-tabular text-[#0F172A]">
            {formatNumber(kpis.totalOrders)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#475569]">
            <span className="font-bold text-[#DC2626]">{kpis.zeroPoOrders} No PO (0%)</span> ·{' '}
            <span className="font-semibold text-[#D97706]">{kpis.partialPoOrders} Partial PO</span>
          </p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Unissued SKU Lines
            </span>
            <Layers className="h-4 w-4 text-[#047857]" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold font-mono-tabular text-[#0F172A]">
            {formatNumber(kpis.totalPendingSkus)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#475569]">
            Individual product lines awaiting Supplier PO
          </p>
        </div>

        <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Pending PO Qty &amp; Value
            </span>
            <ClipboardList className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold font-mono-tabular text-[#DC2626]">
            {formatNumber(kpis.totalPendingQty)} Pcs
          </p>
          <p className="mt-0.5 text-[11px] font-mono-tabular font-semibold text-[#0F172A]">
            PI Value: {formatCurrencyUsd(kpis.totalPendingSalesUsd)}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 shadow-2xs ${
            kpis.urgentCount > 0
              ? 'border-[#FECACA] bg-[#FEF2F2]/60'
              : 'border-[#CBD5E1] bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
              Exceptions &amp; Urgency
            </span>
            <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold font-mono-tabular text-[#DC2626]">
            {formatNumber(kpis.urgentCount)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#7F1D1D]">
            {kpis.overdueCount} Overdue Target · {tabCounts.draftPi} Draft PI Pending Approval
          </p>
        </div>
      </div>

      {/* Main Register Section */}
      <MintSection
        stepNumber="06.1"
        title="Orders Without Supplier PO Issued (Pending PO Backlog)"
        subtitle="Real-time tracker of all Proforma Invoices & SKU lines where Supplier Purchase Orders have not been issued yet."
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setDisplayMode('orders')}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  displayMode === 'orders'
                    ? 'bg-[#9E1B32] text-white'
                    : 'text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                Orders / PI View ({filteredOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('lines')}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  displayMode === 'lines'
                    ? 'bg-[#9E1B32] text-white'
                    : 'text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                SKU Lines View ({filteredLines.length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#047857]" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E293B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF</span>
            </button>
          </div>
        }
      >
        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: `All Unissued Orders (${tabCounts.all})` },
                { key: 'zero_po', label: `No PO Issued — 0% (${tabCounts.zeroPo})` },
                { key: 'partial_po', label: `Partial PO Issued (${tabCounts.partialPo})` },
                { key: 'ready_approved', label: `Ready to Issue PO (${tabCounts.readyApproved})` },
                { key: 'draft_pi', label: `Draft PI — Needs Approval (${tabCounts.draftPi})` },
              ] as Array<{ key: FilterTab; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setFilterTab(t.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  filterTab === t.key
                    ? 'bg-[#9E1B32] text-white shadow-2xs'
                    : 'bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Multi-column Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 py-3">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Search PI #, Customer, SKU, PO Ref..."
              className={`${FILTER_CONTROL_CLS} w-full pl-8`}
            />
          </div>

          <select
            value={buyerFilter}
            onChange={(e) => setBuyerFilter(e.target.value)}
            className={FILTER_CONTROL_CLS}
          >
            <option value="ALL">All Buyers / Retailers ({allBuyers.length})</option>
            {allBuyers.map((b) => (
              <option key={b} value={b}>
                Buyer: {b}
              </option>
            ))}
          </select>

          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className={FILTER_CONTROL_CLS}
          >
            <option value="ALL">All Preferred Suppliers ({allSuppliers.length})</option>
            {allSuppliers.map((s) => (
              <option key={s} value={s}>
                Supplier: {s}
              </option>
            ))}
          </select>

          <DateInput
            value={fromDate}
            onChange={setFromDate}
            placeholder="PI Date From"
            className={FILTER_CONTROL_CLS}
          />

          <DateInput
            value={toDate}
            onChange={setToDate}
            placeholder="PI Date To"
            className={FILTER_CONTROL_CLS}
          />
        </div>

        {/* Main Table */}
        {displayMode === 'orders' ? (
          filteredOrders.length === 0 ? (
            <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-[#059669] mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">
                All matching Proforma Invoices have Supplier POs issued!
              </p>
              <p className="text-xs text-[#64748B]">
                No unissued or pending PO orders match the active filter criteria.
              </p>
            </div>
          ) : (
            <DataTable
              tableId="pending-po-orders-table"
              data={filteredOrders}
              columns={orderColumns}
              rowKey={(r) => r.id}
              searchPlaceholder="Quick filter unissued orders..."
              rowClassName={(r) =>
                r.daysUntilCompletion !== null && r.daysUntilCompletion < 0
                  ? 'bg-[#FEF2F2]/70'
                  : r.poIssueState === 'No PO Issued' && !r.isApproved
                  ? 'bg-[#FFFBEB]/60'
                  : ''
              }
            />
          )
        ) : filteredLines.length === 0 ? (
          <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center space-y-2">
            <CheckCircle2 className="h-8 w-8 text-[#059669] mx-auto" />
            <p className="text-sm font-bold text-[#0F172A]">
              No unissued SKU lines match your current filter.
            </p>
          </div>
        ) : (
          <DataTable
            tableId="pending-po-sku-lines-table"
            data={filteredLines}
            columns={lineColumns}
            rowKey={(r) => r.id}
            searchPlaceholder="Quick filter unissued SKU lines..."
            rowClassName={(r) =>
              r.preferredSupplier === 'Unassigned' ? 'bg-[#FEF2F2]/60' : ''
            }
          />
        )}
      </MintSection>

      <PrintPIModal pi={printingPI} onClose={() => setPrintingPI(null)} />
    </div>
  );
};
