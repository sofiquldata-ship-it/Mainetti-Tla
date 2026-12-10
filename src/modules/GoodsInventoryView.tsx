import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Download,
  PackageCheck,
  PackagePlus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import {
  GrnRecord,
  GrnVerificationStatus,
  StockLedgerRow,
  SupplierPO,
} from '../types/erp';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
} from '../utils/calculations';
import { exportStockLedgerToExcel } from '../utils/excel';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';

type ReceiptStatusLabel = 'Not Received' | 'Partial Received' | 'Fully Received';
type ReceiptFilter = 'ALL' | ReceiptStatusLabel;
type TrackerMode = 'item' | 'po';
type BottomTab = 'stock' | 'grns';

interface PoItemReceiptRow {
  id: string;
  poId: string;
  poNumber: string;
  poDate: string;
  expectedDeliveryDate: string;
  poStatus: SupplierPO['status'];
  piId: string;
  piNumber: string;
  retailer: string;
  supplierName: string;
  poLineId: string;
  productCode: string;
  productCodeErp: string;
  description: string;
  color: string;
  sizeMark: string;
  orderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  pendingQty: number;
  lastReceiveDate: string;
  lastChallanNo: string;
  receiptStatus: ReceiptStatusLabel;
  canReceive: boolean;
}

interface PoSummaryReceiptRow {
  poId: string;
  poNumber: string;
  poDate: string;
  expectedDeliveryDate: string;
  poStatus: SupplierPO['status'];
  piNumber: string;
  retailer: string;
  supplierName: string;
  totalSkus: number;
  fullyReceivedSkus: number;
  orderedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  pendingQty: number;
  pctReceived: number;
  lastReceiveDate: string;
  receiptStatus: ReceiptStatusLabel;
  canReceive: boolean;
}

const getTodayLocalIsoDate = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const GoodsInventoryView: React.FC = () => {
  const {
    state,
    stockLedger,
    can,
    postGrnValidated,
    verifyPostGrn,
    deleteGrnRecord,
    notify,
  } = useErp();

  const [selectedPoId, setSelectedPoId] = useState('');
  const [poDropdownOpen, setPoDropdownOpen] = useState(false);
  const [poSearchQuery, setPoSearchQuery] = useState('');
  const poDropdownRef = useRef<HTMLDivElement | null>(null);
  const poSearchInputRef = useRef<HTMLInputElement | null>(null);

  const [supplierChallanNo, setSupplierChallanNo] = useState('');
  const [receiveDate, setReceiveDate] = useState(() => getTodayLocalIsoDate());
  const [warehouseName, setWarehouseName] = useState(
    state.warehouses[0]?.name || 'Dhamrai Central Store'
  );
  const [verificationStatus, setVerificationStatus] =
    useState<GrnVerificationStatus>('Verified & Posted');
  const [allowOverReceipt, setAllowOverReceipt] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [lineInputs, setLineInputs] = useState<
    Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }>
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [trackerMode, setTrackerMode] = useState<TrackerMode>('item');
  const [receiptFilter, setReceiptFilter] = useState<ReceiptFilter>('ALL');
  const [bottomTab, setBottomTab] = useState<BottomTab>('stock');

  useEffect(() => {
    if (!poDropdownOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (poDropdownRef.current && !poDropdownRef.current.contains(ev.target as Node)) {
        setPoDropdownOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setPoDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    const timer = window.setTimeout(() => poSearchInputRef.current?.focus(), 20);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.clearTimeout(timer);
    };
  }, [poDropdownOpen]);

  // Aggregate accepted / received / rejected quantities per PO Line across active GRNs
  const grnStatsByPoLine = useMemo(() => {
    const map = new Map<
      string,
      {
        receivedQty: number;
        acceptedQty: number;
        rejectedQty: number;
        lastReceiveDate: string;
        lastChallanNo: string;
      }
    >();

    // Sort newest first so first date/challan captured is most recent
    const sortedGrns = [...state.grnStock].sort((a, b) =>
      b.receiveDate.localeCompare(a.receiveDate)
    );

    for (const g of sortedGrns) {
      if (g.verificationStatus === 'Rejected') continue;
      const isPendingHold = g.verificationStatus === 'Pending Verification';

      for (const l of g.lines) {
        const key = `${g.poId}__${l.poLineId}`;
        const cur = map.get(key) || {
          receivedQty: 0,
          acceptedQty: 0,
          rejectedQty: 0,
          lastReceiveDate: '',
          lastChallanNo: '',
        };
        if (!isPendingHold) {
          cur.receivedQty += l.receivedQty || 0;
          cur.acceptedQty += l.acceptedQty || 0;
          cur.rejectedQty += (l.rejectedQty || 0) + (l.damageQty || 0);
        }
        if (!cur.lastReceiveDate && g.receiveDate) {
          cur.lastReceiveDate = g.receiveDate;
          cur.lastChallanNo = g.supplierChallanNo;
        }
        map.set(key, cur);
      }
    }
    return map;
  }, [state.grnStock]);

  // Build PO & PI Wise Item Receipt Tracker
  const itemTrackerRows = useMemo<PoItemReceiptRow[]>(() => {
    const rows: PoItemReceiptRow[] = [];
    for (const po of state.supplierPOs) {
      if (po.status === 'Cancelled') continue;
      for (const line of po.lines) {
        const stats = grnStatsByPoLine.get(`${po.id}__${line.id}`) || {
          receivedQty: 0,
          acceptedQty: 0,
          rejectedQty: 0,
          lastReceiveDate: '',
          lastChallanNo: '',
        };
        const orderedQty = Math.max(0, Number(line.orderQty) || 0);
        const acceptedQty = stats.acceptedQty;
        const pendingQty = Math.max(0, orderedQty - acceptedQty);

        const receiptStatus: ReceiptStatusLabel =
          acceptedQty === 0
            ? 'Not Received'
            : pendingQty === 0
            ? 'Fully Received'
            : 'Partial Received';

        const canReceive = po.status !== 'Draft' && pendingQty > 0;

        rows.push({
          id: `${po.id}__${line.id}`,
          poId: po.id,
          poNumber: po.poNumber,
          poDate: po.poDate,
          expectedDeliveryDate: po.expectedDeliveryDate || '',
          poStatus: po.status,
          piId: po.piId || '',
          piNumber: po.piNumber || 'DIRECT-PO',
          retailer: po.retailer || '—',
          supplierName: po.supplierName,
          poLineId: line.id,
          productCode: line.productCode,
          productCodeErp: line.productCodeErp,
          description: line.description || line.productCode,
          color: line.color || '—',
          sizeMark: line.sizeMark || '—',
          orderedQty,
          receivedQty: stats.receivedQty,
          acceptedQty,
          rejectedQty: stats.rejectedQty,
          pendingQty,
          lastReceiveDate: stats.lastReceiveDate,
          lastChallanNo: stats.lastChallanNo,
          receiptStatus,
          canReceive,
        });
      }
    }
    return rows;
  }, [state.supplierPOs, grnStatsByPoLine]);

  // Build PO / PI Summary Rows
  const poSummaryRows = useMemo<PoSummaryReceiptRow[]>(() => {
    const map = new Map<string, PoSummaryReceiptRow>();
    for (const r of itemTrackerRows) {
      const cur = map.get(r.poId) || {
        poId: r.poId,
        poNumber: r.poNumber,
        poDate: r.poDate,
        expectedDeliveryDate: r.expectedDeliveryDate,
        poStatus: r.poStatus,
        piNumber: r.piNumber,
        retailer: r.retailer,
        supplierName: r.supplierName,
        totalSkus: 0,
        fullyReceivedSkus: 0,
        orderedQty: 0,
        acceptedQty: 0,
        rejectedQty: 0,
        pendingQty: 0,
        pctReceived: 0,
        lastReceiveDate: '',
        receiptStatus: 'Not Received' as ReceiptStatusLabel,
        canReceive: false,
      };
      cur.totalSkus += 1;
      if (r.pendingQty === 0) cur.fullyReceivedSkus += 1;
      cur.orderedQty += r.orderedQty;
      cur.acceptedQty += r.acceptedQty;
      cur.rejectedQty += r.rejectedQty;
      cur.pendingQty += r.pendingQty;
      if (r.lastReceiveDate && (!cur.lastReceiveDate || r.lastReceiveDate > cur.lastReceiveDate)) {
        cur.lastReceiveDate = r.lastReceiveDate;
      }
      map.set(r.poId, cur);
    }

    return Array.from(map.values()).map((row) => {
      const pctReceived =
        row.orderedQty > 0 ? Math.min(100, Math.round((row.acceptedQty / row.orderedQty) * 100)) : 0;
      const receiptStatus: ReceiptStatusLabel =
        row.acceptedQty === 0
          ? 'Not Received'
          : row.pendingQty === 0
          ? 'Fully Received'
          : 'Partial Received';
      const canReceive = row.poStatus !== 'Draft' && row.pendingQty > 0;
      return { ...row, pctReceived, receiptStatus, canReceive };
    });
  }, [itemTrackerRows]);

  const receivablePOs = useMemo(
    () => poSummaryRows.filter((p) => p.poStatus !== 'Draft' && p.pendingQty > 0),
    [poSummaryRows]
  );

  const filteredReceivablePOs = useMemo(() => {
    const q = poSearchQuery.trim().toLowerCase();
    const list = q
      ? poSummaryRows.filter((p) => p.poStatus !== 'Draft')
      : receivablePOs;
    if (!q) return list;
    return list.filter((p) =>
      `${p.poNumber} ${p.piNumber} ${p.supplierName} ${p.retailer}`
        .toLowerCase()
        .includes(q)
    );
  }, [poSummaryRows, receivablePOs, poSearchQuery]);

  const selectedPO = useMemo(
    () => state.supplierPOs.find((p) => p.id === selectedPoId) || null,
    [state.supplierPOs, selectedPoId]
  );

  const handleSelectPO = (poId: string) => {
    setSelectedPoId(poId);
    setPoDropdownOpen(false);
    setPoSearchQuery('');
    const po = state.supplierPOs.find((p) => p.id === poId);
    if (!po) {
      setLineInputs({});
      return;
    }
    const init: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }> = {};
    for (const line of po.lines) {
      const stats = grnStatsByPoLine.get(`${po.id}__${line.id}`);
      const already = stats?.acceptedQty || 0;
      const remaining = Math.max(0, line.orderQty - already);
      init[line.id] = { receivedQty: remaining, rejectedQty: 0, damageQty: 0 };
    }
    setLineInputs(init);
  };

  const handleFillRemaining = () => {
    if (!selectedPO) return;
    const next: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }> = {};
    for (const line of selectedPO.lines) {
      const stats = grnStatsByPoLine.get(`${selectedPO.id}__${line.id}`);
      const already = stats?.acceptedQty || 0;
      const remaining = Math.max(0, line.orderQty - already);
      next[line.id] = { receivedQty: remaining, rejectedQty: 0, damageQty: 0 };
    }
    setLineInputs(next);
  };

  const handleClearQtys = () => {
    if (!selectedPO) return;
    const next: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }> = {};
    for (const line of selectedPO.lines) {
      next[line.id] = { receivedQty: 0, rejectedQty: 0, damageQty: 0 };
    }
    setLineInputs(next);
  };

  const handleResetForm = () => {
    setSelectedPoId('');
    setSupplierChallanNo('');
    setReceiveDate(getTodayLocalIsoDate());
    setVerificationStatus('Verified & Posted');
    setAllowOverReceipt(false);
    setRemarks('');
    setLineInputs({});
  };

  const handlePostReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!can('Create')) {
      notify('Current user role lacks permission to log Goods Inventory receipts.', 'error');
      return;
    }
    if (!selectedPO) {
      notify('Select a Purchase Order first.', 'error');
      return;
    }
    if (!supplierChallanNo.trim()) {
      notify('Enter the Supplier Challan No from the delivery document.', 'error');
      return;
    }
    if (allowOverReceipt && !can('Approve')) {
      notify('Over-receipt override requires Manager / Approve permission.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = postGrnValidated({
        poId: selectedPO.id,
        supplierChallanNo: supplierChallanNo.trim(),
        receiveDate: receiveDate || getTodayLocalIsoDate(),
        warehouseName,
        remarks,
        lineInputs,
        verificationStatus,
        allowOverReceipt,
      });

      if (!res.ok || !res.data) {
        notify(res.error || 'Failed to record goods receipt.', 'error');
        return;
      }

      notify(
        verificationStatus === 'Pending Verification'
          ? `Logged ${res.data.grnNumber} (${formatNumber(res.data.totalReceivedQty)} Pcs) — Pending Store Verification.`
          : `Inventory Updated (${res.data.grnNumber}): ${formatNumber(res.data.totalAcceptedQty)} Pcs received into ${warehouseName}.`,
        'success'
      );
      handleResetForm();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Entry preview totals for Section 01
  const entrySummary = useMemo(() => {
    if (!selectedPO) return { receiveNow: 0, rejDmg: 0, acceptNow: 0 };
    let receiveNow = 0;
    let rejDmg = 0;
    for (const line of selectedPO.lines) {
      const inp = lineInputs[line.id] || { receivedQty: 0, rejectedQty: 0, damageQty: 0 };
      receiveNow += Number(inp.receivedQty) || 0;
      rejDmg += (Number(inp.rejectedQty) || 0) + (Number(inp.damageQty) || 0);
    }
    return {
      receiveNow,
      rejDmg,
      acceptNow: Math.max(0, receiveNow - rejDmg),
    };
  }, [selectedPO, lineInputs]);

  // Top KPI Metrics
  const kpiStats = useMemo(() => {
    const totalOrdered = poSummaryRows.reduce((s, r) => s + r.orderedQty, 0);
    const totalAccepted = poSummaryRows.reduce((s, r) => s + r.acceptedQty, 0);
    const totalPending = poSummaryRows.reduce((s, r) => s + r.pendingQty, 0);
    const notReceivedCount = itemTrackerRows.filter(
      (r) => r.receiptStatus === 'Not Received'
    ).length;
    const partialCount = itemTrackerRows.filter(
      (r) => r.receiptStatus === 'Partial Received'
    ).length;
    const fullyReceivedCount = itemTrackerRows.filter(
      (r) => r.receiptStatus === 'Fully Received'
    ).length;
    const stockOnHand = stockLedger.reduce((s, r) => s + r.currentStockQty, 0);
    const stockUsd = stockLedger.reduce((s, r) => s + r.stockValueUsd, 0);
    const stockBdt = stockLedger.reduce((s, r) => s + r.stockValueBdt, 0);
    const pct = totalOrdered > 0 ? Math.round((totalAccepted / totalOrdered) * 100) : 0;

    return {
      totalOrdered,
      totalAccepted,
      totalPending,
      pct,
      pendingPoCount: receivablePOs.length,
      notReceivedCount,
      partialCount,
      fullyReceivedCount,
      stockOnHand,
      stockUsd,
      stockBdt,
    };
  }, [poSummaryRows, itemTrackerRows, stockLedger, receivablePOs]);

  const filteredItemTracker = useMemo(() => {
    if (receiptFilter === 'ALL') return itemTrackerRows;
    return itemTrackerRows.filter((r) => r.receiptStatus === receiptFilter);
  }, [itemTrackerRows, receiptFilter]);

  const filteredPoSummary = useMemo(() => {
    if (receiptFilter === 'ALL') return poSummaryRows;
    return poSummaryRows.filter((r) => r.receiptStatus === receiptFilter);
  }, [poSummaryRows, receiptFilter]);

  const kpiCardItems = [
    {
      key: 'kpi-ordered',
      title: 'Total PO Ordered',
      render: () => (
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Total PO Ordered
          </p>
          <p className="mt-1 text-xl font-extrabold font-mono-tabular text-[#0F172A]">
            {formatNumber(kpiStats.totalOrdered)}{' '}
            <span className="text-xs font-semibold text-[#64748B]">Pcs</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            {poSummaryRows.length} Active Purchase Order(s)
          </p>
        </div>
      ),
    },
    {
      key: 'kpi-received',
      title: 'Goods Received (Store)',
      render: () => (
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">
            Goods Received (Store)
          </p>
          <p className="mt-1 text-xl font-extrabold font-mono-tabular text-[#065F46]">
            {formatNumber(kpiStats.totalAccepted)}{' '}
            <span className="text-xs font-semibold text-[#047857]">Pcs</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#047857]">
            {kpiStats.pct}% fulfilled · {kpiStats.fullyReceivedCount} SKU(s) complete
          </p>
        </div>
      ),
    },
    {
      key: 'kpi-pending',
      title: 'Pending / Not Received',
      render: () => (
        <div className="rounded-xl border border-[#F3C5CD] bg-[#FFF1F2]/70 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#881337]">
            Pending / Not Received
          </p>
          <p className="mt-1 text-xl font-extrabold font-mono-tabular text-[#9E1B32]">
            {formatNumber(kpiStats.totalPending)}{' '}
            <span className="text-xs font-semibold text-[#9E1B32]">Pcs</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#881337]">
            {kpiStats.pendingPoCount} PO(s) · {kpiStats.notReceivedCount} Not Rcvd,{' '}
            {kpiStats.partialCount} Partial
          </p>
        </div>
      ),
    },
    {
      key: 'kpi-stock',
      title: 'Store Stock On Hand',
      render: () => (
        <div className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/60 p-3.5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#3730A3]">
            Store Stock On Hand
          </p>
          <p className="mt-1 text-xl font-extrabold font-mono-tabular text-[#1E1B4B]">
            {formatNumber(kpiStats.stockOnHand)}{' '}
            <span className="text-xs font-semibold text-[#4338CA]">Pcs</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#4338CA] font-mono-tabular">
            {formatCurrencyUsd(kpiStats.stockUsd)} · {formatCurrencyBdt(kpiStats.stockBdt)}
          </p>
        </div>
      ),
    },
  ];

  const getReceiptTone = (status: ReceiptStatusLabel) =>
    status === 'Fully Received'
      ? 'success'
      : status === 'Partial Received'
      ? 'warning'
      : 'danger';

  const triggerReceiveForPo = (poId: string) => {
    handleSelectPO(poId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Columns for Item-Wise Tracker (Section 02)
  const itemTrackerColumns: DataColumn<PoItemReceiptRow>[] = [
    {
      key: 'poInfo',
      header: 'PO Number & Date',
      sortValue: (r) => r.poNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.poNumber}</p>
          <p className="text-[11px] text-[#64748B]">
            PO: {formatDate(r.poDate)}
            {r.expectedDeliveryDate ? ` · Due: ${formatDate(r.expectedDeliveryDate)}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'piInfo',
      header: 'Linked PI & Buyer',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#0F172A]">{r.piNumber}</p>
          <p className="text-[11px] text-[#64748B]">{r.retailer}</p>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier',
      sortValue: (r) => r.supplierName,
      render: (r) => (
        <span className="font-semibold text-[#0F172A]">{r.supplierName}</span>
      ),
    },
    {
      key: 'product',
      header: 'Product / Spec',
      sortValue: (r) => r.productCode,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#0F172A]">{r.productCode}</p>
          <p className="text-[11px] text-[#64748B] truncate max-w-[200px]">
            {r.color !== '—' ? `${r.color} · ` : ''}
            {r.sizeMark !== '—' ? r.sizeMark : r.description}
          </p>
        </div>
      ),
    },
    {
      key: 'orderedQty',
      header: 'PO Qty',
      align: 'right',
      sortValue: (r) => r.orderedQty,
      render: (r) => (
        <span className="font-mono-tabular font-semibold text-[#334155]">
          {formatNumber(r.orderedQty)}
        </span>
      ),
    },
    {
      key: 'acceptedQty',
      header: 'Received (Store)',
      align: 'right',
      sortValue: (r) => r.acceptedQty,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#065F46]">
            {formatNumber(r.acceptedQty)}
          </p>
          {r.rejectedQty > 0 && (
            <p className="text-[10px] text-[#B91C1C]">Rej/Dmg: {formatNumber(r.rejectedQty)}</p>
          )}
        </div>
      ),
    },
    {
      key: 'pendingQty',
      header: 'Pending Balance',
      align: 'right',
      sortValue: (r) => r.pendingQty,
      render: (r) => (
        <span
          className={`font-mono-tabular font-bold ${
            r.pendingQty > 0 ? 'text-[#9E1B32]' : 'text-[#047857]'
          }`}
        >
          {formatNumber(r.pendingQty)} Pcs
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Receipt Status',
      sortValue: (r) => r.receiptStatus,
      render: (r) => (
        <div>
          <StatusBadge label={r.receiptStatus} tone={getReceiptTone(r.receiptStatus)} />
          {r.lastChallanNo && (
            <p className="text-[10px] text-[#64748B] mt-0.5 truncate max-w-[140px]">
              Ch: {r.lastChallanNo} ({formatDate(r.lastReceiveDate)})
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Store Action',
      align: 'right',
      render: (r) =>
        r.canReceive ? (
          <button
            type="button"
            onClick={() => triggerReceiveForPo(r.poId)}
            className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46] whitespace-nowrap"
          >
            <PackagePlus className="h-3 w-3" />
            <span>Receive</span>
          </button>
        ) : r.poStatus === 'Draft' ? (
          <span
            className="text-[11px] font-medium text-[#64748B] whitespace-nowrap"
            title="Issue this PO from PO Issue page before receiving goods"
          >
            Draft PO
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857] whitespace-nowrap">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Done</span>
          </span>
        ),
    },
  ];

  // Columns for PO Summary Tracker (Section 02)
  const poSummaryColumns: DataColumn<PoSummaryReceiptRow>[] = [
    {
      key: 'poNumber',
      header: 'PO Number & Date',
      sortValue: (r) => r.poNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.poNumber}</p>
          <p className="text-[11px] text-[#64748B]">
            Date: {formatDate(r.poDate)}
            {r.expectedDeliveryDate ? ` · Due: ${formatDate(r.expectedDeliveryDate)}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'piNumber',
      header: 'Linked PI & Buyer',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#0F172A]">{r.piNumber}</p>
          <p className="text-[11px] text-[#64748B]">
            {r.retailer} · {r.fullyReceivedSkus}/{r.totalSkus} SKU(s) complete
          </p>
        </div>
      ),
    },
    {
      key: 'supplierName',
      header: 'Supplier',
      sortValue: (r) => r.supplierName,
      render: (r) => <span className="font-semibold text-[#0F172A]">{r.supplierName}</span>,
    },
    {
      key: 'orderedQty',
      header: 'PO Total Qty',
      align: 'right',
      sortValue: (r) => r.orderedQty,
      render: (r) => (
        <span className="font-mono-tabular font-semibold">{formatNumber(r.orderedQty)} Pcs</span>
      ),
    },
    {
      key: 'acceptedQty',
      header: 'Received (Store)',
      align: 'right',
      sortValue: (r) => r.acceptedQty,
      render: (r) => (
        <span className="font-mono-tabular font-bold text-[#065F46]">
          {formatNumber(r.acceptedQty)} Pcs
        </span>
      ),
    },
    {
      key: 'pendingQty',
      header: 'Pending Balance',
      align: 'right',
      sortValue: (r) => r.pendingQty,
      render: (r) => (
        <span
          className={`font-mono-tabular font-bold ${
            r.pendingQty > 0 ? 'text-[#9E1B32]' : 'text-[#047857]'
          }`}
        >
          {formatNumber(r.pendingQty)} Pcs
        </span>
      ),
    },
    {
      key: 'progress',
      header: 'Receipt Progress',
      sortValue: (r) => r.pctReceived,
      render: (r) => (
        <div className="min-w-[130px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge label={r.receiptStatus} tone={getReceiptTone(r.receiptStatus)} />
            <span className="text-[11px] font-mono-tabular font-semibold text-[#334155]">
              {r.pctReceived}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
            <div
              className={`h-full transition-all ${
                r.pctReceived >= 100
                  ? 'bg-[#047857]'
                  : r.pctReceived > 0
                  ? 'bg-[#D97706]'
                  : 'bg-[#CBD5E1]'
              }`}
              style={{ width: `${r.pctReceived}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Store Action',
      align: 'right',
      render: (r) =>
        r.canReceive ? (
          <button
            type="button"
            onClick={() => triggerReceiveForPo(r.poId)}
            className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46] whitespace-nowrap"
          >
            <PackagePlus className="h-3 w-3" />
            <span>Receive</span>
          </button>
        ) : r.poStatus === 'Draft' ? (
          <span className="text-[11px] text-[#64748B]">Draft PO</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Done</span>
          </span>
        ),
    },
  ];

  // Stock On Hand Columns (Section 03 Tab A)
  const stockColumns: DataColumn<StockLedgerRow>[] = [
    {
      key: 'sku',
      header: 'Product Code & Spec',
      sortValue: (r) => r.productCode,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A]">{r.productCode}</p>
          <p className="text-[11px] text-[#64748B]">
            {r.color || '—'} · {r.sizeMark || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'refs',
      header: 'PI & PO Link',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#9E1B32]">PI: {r.piNumber}</p>
          <p className="text-[11px] font-mono-tabular text-[#64748B]">
            PO: {r.poNumber || '—'} · {r.supplierName}
          </p>
        </div>
      ),
    },
    {
      key: 'ordered',
      header: 'Ordered',
      align: 'right',
      sortValue: (r) => r.orderQty,
      render: (r) => <span className="font-mono-tabular">{formatNumber(r.orderQty)}</span>,
    },
    {
      key: 'accepted',
      header: 'Received (Acc)',
      align: 'right',
      sortValue: (r) => r.acceptedQty,
      render: (r) => (
        <span className="font-mono-tabular font-semibold text-[#065F46]">
          {formatNumber(r.acceptedQty)}
        </span>
      ),
    },
    {
      key: 'delivered',
      header: 'Dispatched',
      align: 'right',
      sortValue: (r) => r.deliveredQty,
      render: (r) => (
        <span className="font-mono-tabular text-[#475569]">{formatNumber(r.deliveredQty)}</span>
      ),
    },
    {
      key: 'onHand',
      header: 'Available Stock',
      align: 'right',
      sortValue: (r) => r.currentStockQty,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A]">
            {formatNumber(r.currentStockQty)} Pcs
          </p>
          {r.reservedQty > 0 && (
            <p className="text-[10px] text-[#6366F1]">
              Free: {formatNumber(r.availableUnreservedQty)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'value',
      header: 'Stock Value',
      align: 'right',
      sortValue: (r) => r.stockValueUsd,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#0F172A]">
            {formatCurrencyUsd(r.stockValueUsd)}
          </p>
          <p className="text-[10px] text-[#64748B] font-mono-tabular">
            {formatCurrencyBdt(r.stockValueBdt)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} tone={getToneForStatus(r.status)} />,
    },
  ];

  // GRN History Columns (Section 03 Tab B)
  const grnColumns: DataColumn<GrnRecord>[] = [
    {
      key: 'grnNo',
      header: 'GRN No & Date',
      sortValue: (r) => r.grnNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#065F46]">{r.grnNumber}</p>
          <p className="text-[11px] text-[#64748B]">{formatDate(r.receiveDate)}</p>
        </div>
      ),
    },
    {
      key: 'challan',
      header: 'Supplier & Challan',
      sortValue: (r) => r.supplierChallanNo,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.supplierName}</p>
          <p className="text-[11px] font-mono-tabular text-[#64748B]">
            Challan: {r.supplierChallanNo}
          </p>
        </div>
      ),
    },
    {
      key: 'poRef',
      header: 'PO & PI Link',
      sortValue: (r) => r.poNumber,
      render: (r) => {
        const linkedPo = state.supplierPOs.find((p) => p.id === r.poId);
        return (
          <div>
            <p className="font-mono-tabular font-semibold text-[#9E1B32]">{r.poNumber}</p>
            <p className="text-[11px] font-mono-tabular text-[#64748B]">
              PI: {linkedPo?.piNumber || '—'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'warehouse',
      header: 'Store / Receiver',
      sortValue: (r) => r.warehouseName || 'Dhamrai Central Store',
      render: (r) => (
        <div>
          <p className="font-medium text-[#334155]">
            {r.warehouseName || 'Dhamrai Central Store'}
          </p>
          <p className="text-[11px] text-[#64748B]">By: {r.receivedBy}</p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Received / Accepted',
      align: 'right',
      sortValue: (r) => r.totalAcceptedQty,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#065F46]">
            {formatNumber(r.totalAcceptedQty)} Acc
          </p>
          <p className="text-[11px] text-[#64748B] font-mono-tabular">
            Rcvd: {formatNumber(r.totalReceivedQty)}
            {r.totalRejectedQty > 0 ? ` · Rej: ${formatNumber(r.totalRejectedQty)}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Verification Status',
      sortValue: (r) => r.verificationStatus || 'Verified & Posted',
      render: (r) => {
        const vStatus = r.verificationStatus || 'Verified & Posted';
        return (
          <div className="space-y-1">
            <StatusBadge
              label={vStatus}
              tone={
                vStatus === 'Verified & Posted'
                  ? 'success'
                  : vStatus === 'Pending Verification'
                  ? 'warning'
                  : 'danger'
              }
            />
            {vStatus === 'Pending Verification' && can('Approve') && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    const res = verifyPostGrn(r.id);
                    if (!res.ok) {
                      notify(res.error || 'Failed to verify GRN.', 'error');
                    } else {
                      notify(`Verified & Posted ${r.grnNumber} to Store Inventory.`, 'success');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#047857] hover:underline"
                >
                  <ClipboardCheck className="h-3 w-3" />
                  <span>Verify & Post</span>
                </button>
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
        <button
          type="button"
          onClick={() => {
            if (!can('Delete Draft')) {
              notify('Current role lacks permission to delete GRNs.', 'error');
              return;
            }
            deleteGrnRecord(r.id);
            notify(`Deleted GRN ${r.grnNumber} and reversed stock entries.`, 'info');
          }}
          className="p-1 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
          title="Delete GRN Record"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  const selectedPoSummary = useMemo(
    () => poSummaryRows.find((p) => p.poId === selectedPoId) || null,
    [poSummaryRows, selectedPoId]
  );

  const receiveFormFields = [
    {
      key: 'poSelect',
      label: `Select PO / PI Delivery (${receivablePOs.length} Pending) *`,
      labelClassName: labelCls,
      className: 'sm:col-span-2 lg:col-span-4',
      render: () => (
        <div ref={poDropdownRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setPoDropdownOpen((v) => !v)}
            className={`${inputCls} min-w-0 flex items-center justify-between gap-1.5 text-left`}
          >
            <span className="truncate">
              {selectedPoSummary ? (
                <span className="font-medium text-[#0F172A]">
                  <span className="font-mono-tabular font-bold text-[#9E1B32]">
                    {selectedPoSummary.poNumber}
                  </span>{' '}
                  · {selectedPoSummary.piNumber} ({selectedPoSummary.supplierName})
                </span>
              ) : (
                <span className="text-[#64748B]">-- Search PO / PI / Supplier --</span>
              )}
            </span>
            <span className="inline-flex items-center gap-0.5 shrink-0">
              {selectedPoSummary && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleResetForm();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.stopPropagation();
                      handleResetForm();
                    }
                  }}
                  className="rounded p-0.5 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                  title="Clear selected PO"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
            </span>
          </button>

          {poDropdownOpen && (
            <div className="absolute left-0 z-50 mt-1 w-full sm:w-[440px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#CBD5E1] bg-white shadow-lg">
              <div className="p-2 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={poSearchInputRef}
                    type="text"
                    value={poSearchQuery}
                    onChange={(e) => setPoSearchQuery(e.target.value)}
                    className="h-8 w-full rounded border border-[#CBD5E1] bg-white pl-8 pr-7 text-xs text-[#0F172A] focus:outline-none focus:border-[#047857]"
                  />
                  {poSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPoSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-[#F1F5F9]">
                {filteredReceivablePOs.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[#64748B]">
                    No pending or matching POs found for goods receipt.
                  </div>
                ) : (
                  filteredReceivablePOs.map((poRow) => {
                    const isSelected = poRow.poId === selectedPoId;
                    return (
                      <button
                        key={poRow.poId}
                        type="button"
                        onClick={() => handleSelectPO(poRow.poId)}
                        className={`w-full px-3 py-2 text-left text-xs transition-colors flex items-start justify-between gap-2 ${
                          isSelected
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : 'hover:bg-[#F8FAFC] text-[#0F172A]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular font-bold text-[#9E1B32]">
                              {poRow.poNumber}
                            </span>
                            <span className="text-[11px] font-semibold text-[#334155]">
                              · PI: {poRow.piNumber}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#475569] truncate">
                            {poRow.supplierName} · {poRow.retailer}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            poRow.pendingQty > 0
                              ? 'border-[#F3C5CD] bg-[#FFF1F2] text-[#9E1B32]'
                              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                          }`}
                        >
                          {poRow.pendingQty > 0
                            ? `Bal: ${formatNumber(poRow.pendingQty)} Pcs`
                            : 'Completed'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'challanNo',
      label: 'Supplier Challan No *',
      labelClassName: labelCls,
      className: 'lg:col-span-2',
      render: () => (
        <input
          type="text"
          required
          value={supplierChallanNo}
          onChange={(e) => setSupplierChallanNo(e.target.value)}
          className={`${inputCls} min-w-0 font-mono-tabular`}
        />
      ),
    },
    {
      key: 'receiveDate',
      label: 'Receive Date *',
      labelClassName: labelCls,
      className: 'lg:col-span-2',
      render: () => (
        <DateInput
          required
          value={receiveDate}
          onChange={setReceiveDate}
          className={`${inputCls} min-w-0 !px-2`}
        />
      ),
    },
    {
      key: 'warehouse',
      label: 'Store / Warehouse',
      labelClassName: labelCls,
      className: 'lg:col-span-2',
      render: () => (
        <select
          value={warehouseName}
          onChange={(e) => setWarehouseName(e.target.value)}
          className={`${inputCls} min-w-0`}
        >
          {state.warehouses.map((w) => (
            <option key={w.id} value={w.name}>
              {w.name}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: 'verification',
      label: 'Posting Mode',
      labelClassName: labelCls,
      className: 'lg:col-span-2',
      render: () => (
        <select
          value={verificationStatus}
          onChange={(e) => setVerificationStatus(e.target.value as GrnVerificationStatus)}
          className={`${inputCls} min-w-0`}
        >
          <option value="Verified & Posted">Verified & Post Stock</option>
          <option value="Pending Verification">Pending Verification</option>
        </select>
      ),
    },
  ];

  const pageSections = [
    {
      key: 'kpis',
      title: 'Store Inventory KPIs',
      render: () => (
        <ArrangeableBlockGrid
          layoutId="goods-inventory:kpis"
          items={kpiCardItems}
          gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        />
      ),
    },
    {
      key: 'receive-entry',
      title: '01 Log Goods Received (Store Entry)',
      render: () => (
        <MintSection
          compact
          allowOverflow
          stepNumber="01"
          title="Log Supplier Delivery / Goods Received (PO & PI Wise)"
        >
          <form onSubmit={handlePostReceipt} className="space-y-3">
            <ArrangeableFieldGrid
              layoutId="goods-inventory:receive-form"
              items={receiveFormFields}
              gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 lg:gap-2 items-end"
            />

            {selectedPO ? (
              <div className="rounded-lg border border-[#A7F3D0] bg-white p-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[#0F172A]">
                      {selectedPO.supplierName}
                    </span>
                    <span className="rounded bg-[#F8FAFC] border border-[#CBD5E1] px-2 py-0.5 text-[11px] font-mono-tabular font-semibold text-[#334155]">
                      PO: {selectedPO.poNumber}
                    </span>
                    <span className="rounded bg-[#FFF1F2] border border-[#F3C5CD] px-2 py-0.5 text-[11px] font-mono-tabular font-semibold text-[#9E1B32]">
                      PI: {selectedPO.piNumber || 'DIRECT-PO'}
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      Buyer: {selectedPO.retailer || '—'} · Due:{' '}
                      {formatDate(selectedPO.expectedDeliveryDate)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleFillRemaining}
                      className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#065F46] hover:bg-[#D1FAE5]"
                    >
                      Fill All Remaining
                    </button>
                    <button
                      type="button"
                      onClick={handleClearQtys}
                      className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
                    >
                      Clear Qtys
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F9EBEE] text-[#881337] text-[10px] font-bold uppercase tracking-wider">
                        <th className="px-2 py-1.5 text-center w-9">#</th>
                        <th className="px-2 py-1.5 text-left min-w-[130px]">Product Code</th>
                        <th className="px-2 py-1.5 text-left min-w-[160px]">Description</th>
                        <th className="px-2 py-1.5 text-left w-20">Colour</th>
                        <th className="px-2 py-1.5 text-left w-16">Size</th>
                        <th className="px-2 py-1.5 text-right w-20">PO Qty</th>
                        <th className="px-2 py-1.5 text-right w-24">Already Rcvd</th>
                        <th className="px-2 py-1.5 text-right w-24">Balance Due</th>
                        <th className="px-2 py-1.5 text-right w-28">Receive Now *</th>
                        <th className="px-2 py-1.5 text-right w-24">Reject / Dmg</th>
                        <th className="px-2 py-1.5 text-center w-28">After Entry</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {selectedPO.lines.map((line, idx) => {
                        const stats = grnStatsByPoLine.get(`${selectedPO.id}__${line.id}`);
                        const prevAccepted = stats?.acceptedQty || 0;
                        const balanceDue = Math.max(0, line.orderQty - prevAccepted);
                        const inp = lineInputs[line.id] || {
                          receivedQty: 0,
                          rejectedQty: 0,
                          damageQty: 0,
                        };
                        const badQty = (Number(inp.rejectedQty) || 0) + (Number(inp.damageQty) || 0);
                        const acceptNow = Math.max(0, (Number(inp.receivedQty) || 0) - badQty);
                        const newBalance = Math.max(0, balanceDue - acceptNow);
                        const nextLabel: ReceiptStatusLabel =
                          prevAccepted + acceptNow === 0
                            ? 'Not Received'
                            : newBalance === 0
                            ? 'Fully Received'
                            : 'Partial Received';

                        return (
                          <tr key={line.id} className="hover:bg-[#F8FAFC]">
                            <td className="px-2 py-1.5 align-middle text-center font-mono-tabular text-[#64748B]">
                              {idx + 1}
                            </td>
                            <td className="px-2 py-1.5 align-middle font-mono-tabular font-semibold text-[#0F172A]">
                              {line.productCode}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-[#334155]">
                              {line.description || '—'}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-[#334155]">
                              {line.color || '—'}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-[#334155]">
                              {line.sizeMark || '—'}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right font-mono-tabular font-semibold text-[#334155]">
                              {formatNumber(line.orderQty)}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right font-mono-tabular font-semibold text-[#065F46]">
                              {formatNumber(prevAccepted)}
                            </td>
                            <td
                              className={`px-2 py-1.5 align-middle text-right font-mono-tabular font-bold ${
                                balanceDue > 0 ? 'text-[#9E1B32]' : 'text-[#047857]'
                              }`}
                            >
                              {formatNumber(balanceDue)}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right">
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={inp.receivedQty}
                                onChange={(e) =>
                                  setLineInputs((prev) => ({
                                    ...prev,
                                    [line.id]: {
                                      ...(prev[line.id] || {
                                        receivedQty: 0,
                                        rejectedQty: 0,
                                        damageQty: 0,
                                      }),
                                      receivedQty: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  }))
                                }
                                className="h-7 w-24 rounded border border-[#94A3B8] bg-white px-2 text-right font-mono-tabular text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#047857]"
                              />
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right">
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={badQty}
                                onChange={(e) =>
                                  setLineInputs((prev) => ({
                                    ...prev,
                                    [line.id]: {
                                      ...(prev[line.id] || {
                                        receivedQty: 0,
                                        rejectedQty: 0,
                                        damageQty: 0,
                                      }),
                                      rejectedQty: Math.max(0, Number(e.target.value) || 0),
                                      damageQty: 0,
                                    },
                                  }))
                                }
                                className="h-7 w-20 rounded border border-[#CBD5E1] bg-white px-2 text-right font-mono-tabular text-xs text-[#B91C1C] focus:outline-none focus:border-[#9E1B32]"
                              />
                            </td>
                            <td className="px-2 py-1.5 align-middle text-center">
                              <StatusBadge label={nextLabel} tone={getReceiptTone(nextLabel)} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#E2E8F0]">
                  <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className={`${inputCls} max-w-md`}
                    />
                    {can('Approve') && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#475569] cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={allowOverReceipt}
                          onChange={(e) => setAllowOverReceipt(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[#9E1B32]"
                        />
                        <span>Allow Over-Receipt</span>
                      </label>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-mono-tabular font-bold text-[#065F46]">
                      Receive: {formatNumber(entrySummary.receiveNow)} Pcs
                      {entrySummary.rejDmg > 0
                        ? ` · Accept: ${formatNumber(entrySummary.acceptNow)} Pcs`
                        : ''}
                    </span>
                    <button
                      type="button"
                      onClick={handleResetForm}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset</span>
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || entrySummary.receiveNow <= 0}
                      className="inline-flex items-center gap-1.5 rounded bg-[#047857] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-50"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      <span>Confirm & Update Inventory</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-4 text-center text-xs text-[#64748B]">
                Select a pending PO above (or click <strong>Receive</strong> on any row in Section 02
                below) to log incoming goods from the supplier.
              </div>
            )}
          </form>
        </MintSection>
      ),
    },
    {
      key: 'receipt-tracker',
      title: '02 PO & PI Wise Receipt Status (Received vs Pending)',
      render: () => (
        <MintSection
          compact
          stepNumber="02"
          title="PO & PI Wise Goods Receipt Tracker (Received vs Not Received)"
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTrackerMode('item')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    trackerMode === 'item'
                      ? 'bg-[#9E1B32] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Item-Wise ({itemTrackerRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTrackerMode('po')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    trackerMode === 'po'
                      ? 'bg-[#9E1B32] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  PO Summary ({poSummaryRows.length})
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center rounded-lg border border-[#CBD5E1] bg-white p-0.5 gap-0.5">
                {(
                  [
                    { key: 'ALL', label: `All (${itemTrackerRows.length})` },
                    {
                      key: 'Not Received',
                      label: `Not Received (${kpiStats.notReceivedCount})`,
                    },
                    {
                      key: 'Partial Received',
                      label: `Partial Received (${kpiStats.partialCount})`,
                    },
                    {
                      key: 'Fully Received',
                      label: `Fully Received (${kpiStats.fullyReceivedCount})`,
                    },
                  ] as const
                ).map((tabBtn) => {
                  const active = receiptFilter === tabBtn.key;
                  return (
                    <button
                      key={tabBtn.key}
                      type="button"
                      onClick={() => setReceiptFilter(tabBtn.key)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#047857] text-white'
                          : 'text-[#334155] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {tabBtn.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  exportStockLedgerToExcel(stockLedger, state.grnStock);
                  notify('Exported Store Stock & Receipt summary to Excel.', 'success');
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
              >
                <Download className="h-3.5 w-3.5 text-[#047857]" />
                <span>Export Inventory</span>
              </button>
            </div>

            {trackerMode === 'item' ? (
              <DataTable
                compact
                tableId="goods-inventory-tracker"
                data={filteredItemTracker}
                columns={itemTrackerColumns}
                rowKey={(r) => r.id}
                searchPlaceholder="Search PO no, PI no, supplier, product, buyer..."
                searchFilter={(r, q) =>
                  `${r.poNumber} ${r.piNumber} ${r.supplierName} ${r.productCode} ${r.retailer} ${r.receiptStatus} ${r.lastChallanNo}`
                    .toLowerCase()
                    .includes(q)
                }
                emptyTitle="No Matching PO / PI Items"
                emptyDescription="Issued Supplier POs and their item-level received vs pending status will appear here."
              />
            ) : (
              <DataTable
                compact
                tableId="goods-inventory-po-summary"
                data={filteredPoSummary}
                columns={poSummaryColumns}
                rowKey={(r) => r.poId}
                searchPlaceholder="Search PO no, PI no, supplier, buyer..."
                searchFilter={(r, q) =>
                  `${r.poNumber} ${r.piNumber} ${r.supplierName} ${r.retailer} ${r.receiptStatus}`
                    .toLowerCase()
                    .includes(q)
                }
                emptyTitle="No Matching Purchase Orders"
                emptyDescription="Issued Supplier POs will appear here with overall receipt progress."
              />
            )}
          </div>
        </MintSection>
      ),
    },
    {
      key: 'stock-and-history',
      title: '03 Store Stock On Hand & Received Challan Log',
      render: () => (
        <MintSection
          compact
          stepNumber="03"
          title={
            bottomTab === 'stock'
              ? `Current Store Stock On Hand (${stockLedger.length})`
              : `Received Challan / GRN Log (${state.grnStock.length})`
          }
          rightSlot={
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setBottomTab('stock')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  bottomTab === 'stock'
                    ? 'bg-[#047857] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Store Stock ({stockLedger.length})
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('grns')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  bottomTab === 'grns'
                    ? 'bg-[#047857] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                GRN Log ({state.grnStock.length})
              </button>
            </div>
          }
        >
          {bottomTab === 'stock' ? (
            <DataTable
              compact
              tableId="goods-inventory-stock"
              data={stockLedger}
              columns={stockColumns}
              rowKey={(r) => r.key}
              searchPlaceholder="Search product, PI, PO, supplier..."
              searchFilter={(r, q) =>
                `${r.productCode} ${r.piNumber} ${r.poNumber} ${r.supplierName} ${r.status}`
                  .toLowerCase()
                  .includes(q)
              }
              emptyTitle="No Store Stock On Hand Yet"
              emptyDescription="Log incoming goods in Section 01 above to update live PI & PO stock balances."
            />
          ) : (
            <DataTable
              compact
              tableId="goods-inventory-grns"
              data={state.grnStock}
              columns={grnColumns}
              rowKey={(r) => r.id}
              searchPlaceholder="Search GRN no, challan, PO no, supplier..."
              searchFilter={(r, q) =>
                `${r.grnNumber} ${r.supplierChallanNo} ${r.poNumber} ${r.supplierName} ${r.verificationStatus}`
                  .toLowerCase()
                  .includes(q)
              }
              emptyTitle="No GRN Receipts Logged Yet"
              emptyDescription="Every supplier delivery recorded in Section 01 is tracked here with challan & verification details."
            />
          )}
        </MintSection>
      ),
    },
  ];

  return (
    <div className="space-y-2">
      <ArrangeableBlockGrid
        layoutId="goods-inventory:sections"
        items={pageSections}
        gridClassName="space-y-2"
      />
    </div>
  );
};
