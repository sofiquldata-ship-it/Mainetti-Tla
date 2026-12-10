import React, { useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  ArrowLeftRight,
  BookmarkCheck,
  CheckCircle2,
  ClipboardCheck,
  Download,
  PackagePlus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import {
  GrnRecord,
  GrnVerificationStatus,
  QualityInspection,
  StockLedgerRow,
  StockMovement,
  StockReservation,
} from '../types/erp';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getNextGrnNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { exportStockLedgerToExcel } from '../utils/excel';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';

type StoreTab = 'ledger' | 'qc' | 'movements' | 'reservations';

export const GrnStockView: React.FC = () => {
  const {
    state,
    stockLedger,
    currentUser,
    can,
    postGrnValidated,
    verifyPostGrn,
    deleteGrnRecord,
    upsertQualityInspection,
    addStockMovement,
    upsertStockReservation,
    notify,
  } = useErp();

  const [tab, setTab] = useState<StoreTab>('ledger');
  const [grnModalOpen, setGrnModalOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [supplierChallanNo, setSupplierChallanNo] = useState('');
  const [receiveDate, setReceiveDate] = useState('2026-11-14');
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
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Stock Adjustment Form state
  const [adjType, setAdjType] = useState<'Stock Adjustment (+)' | 'Stock Adjustment (-)'>(
    'Stock Adjustment (+)'
  );
  const [adjSkuKey, setAdjSkuKey] = useState('');
  const [adjQty, setAdjQty] = useState('0');
  const [adjReason, setAdjReason] = useState('');

  // Stock Reservation Form state (Approved PIs only)
  const approvedPIs = useMemo(
    () => state.customerPIs.filter(isCustomerPiApproved),
    [state.customerPIs]
  );
  const [resPiNumber, setResPiNumber] = useState(approvedPIs[0]?.piNumber || '');
  const [resSkuErp, setResSkuErp] = useState('');
  const [resQty, setResQty] = useState('0');

  const selectedPO = useMemo(
    () => state.supplierPOs.find((p) => p.id === selectedPoId),
    [state.supplierPOs, selectedPoId]
  );

  const priorAcceptedByPoLine = useMemo(() => {
    const m = new Map<string, number>();
    for (const g of state.grnStock) {
      if (g.verificationStatus === 'Pending Verification' || g.verificationStatus === 'Rejected') {
        continue;
      }
      for (const l of g.lines) {
        m.set(`${g.poId}__${l.poLineId}`, (m.get(`${g.poId}__${l.poLineId}`) || 0) + l.acceptedQty);
      }
    }
    return m;
  }, [state.grnStock]);

  const handleOpenGrnModal = (poIdDefault = '') => {
    if (!can('Create')) {
      notify('Current role cannot record GRNs.', 'error');
      return;
    }
    const targetPo =
      state.supplierPOs.find((p) => p.id === poIdDefault) ||
      state.supplierPOs.find((p) => p.status !== 'GRN Completed' && p.status !== 'Closed') ||
      state.supplierPOs[0];

    if (targetPo) {
      setSelectedPoId(targetPo.id);
      const init: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }> = {};
      for (const line of targetPo.lines) {
        const already = priorAcceptedByPoLine.get(`${targetPo.id}__${line.id}`) || 0;
        const remaining = Math.max(0, line.orderQty - already);
        init[line.id] = { receivedQty: remaining, rejectedQty: 0, damageQty: 0 };
      }
      setLineInputs(init);
    } else {
      setSelectedPoId('');
      setLineInputs({});
    }
    setSupplierChallanNo('');
    setReceiveDate('2026-11-14');
    setVerificationStatus('Verified & Posted');
    setAllowOverReceipt(false);
    setRemarks('');
    setGrnModalOpen(true);
  };

  const handleSelectPO = (poId: string) => {
    setSelectedPoId(poId);
    const po = state.supplierPOs.find((p) => p.id === poId);
    if (!po) {
      setLineInputs({});
      return;
    }
    const init: Record<string, { receivedQty: number; rejectedQty: number; damageQty: number }> = {};
    for (const line of po.lines) {
      const already = priorAcceptedByPoLine.get(`${po.id}__${line.id}`) || 0;
      const remaining = Math.max(0, line.orderQty - already);
      init[line.id] = { receivedQty: remaining, rejectedQty: 0, damageQty: 0 };
    }
    setLineInputs(init);
  };

  const handleSaveGRN = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO) {
      notify('Select a valid Supplier PO.', 'error');
      return;
    }
    if (allowOverReceipt && !can('Approve')) {
      notify('Over-receipt override requires Manager / Approve permission.', 'error');
      return;
    }

    const res = postGrnValidated({
      poId: selectedPO.id,
      supplierChallanNo,
      receiveDate,
      warehouseName,
      remarks,
      lineInputs,
      verificationStatus,
      allowOverReceipt,
    });

    if (!res.ok || !res.data) {
      notify(res.error || 'Failed to record GRN.', 'error');
      return;
    }

    notify(
      verificationStatus === 'Pending Verification'
        ? `Saved ${res.data.grnNumber} as Pending Verification (stock held until verified)`
        : `Posted ${res.data.grnNumber} (${formatNumber(res.data.totalAcceptedQty)} Pcs accepted into ${warehouseName})`,
      'success'
    );
    setGrnModalOpen(false);
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Approve')) {
      notify('Stock Adjustments require Manager / Approve permission.', 'error');
      return;
    }
    const targetRow = stockLedger.find((r) => r.key === adjSkuKey) || stockLedger[0];
    const qtyNum = Number(adjQty) || 0;
    if (!targetRow || qtyNum <= 0) {
      notify('Select a SKU and enter a positive adjustment quantity.', 'error');
      return;
    }
    if (adjType === 'Stock Adjustment (-)' && qtyNum > targetRow.currentStockQty) {
      notify(`Negative stock prevented: only ${formatNumber(targetRow.currentStockQty)} Pcs on hand.`, 'error');
      return;
    }
    const mv: StockMovement = {
      id: `sm-adj-${Date.now()}`,
      transactionDate: '2026-11-14',
      warehouse: warehouseName,
      location: 'ADJ-AUDIT',
      productCode: targetRow.productCode,
      productCodeErp: targetRow.productCodeErp,
      piNumber: targetRow.piNumber,
      poNumber: targetRow.poNumber,
      referenceDoc: `ADJ-${Date.now().toString().slice(-4)}${adjReason ? ` (${adjReason})` : ''}`,
      transactionType: adjType,
      inQty: adjType === 'Stock Adjustment (+)' ? qtyNum : 0,
      outQty: adjType === 'Stock Adjustment (-)' ? qtyNum : 0,
      unitCostUsd: targetRow.unitPriceUsd,
      createdBy: currentUser.fullName,
    };
    addStockMovement(mv);
    notify(`Logged ${adjType} of ${formatNumber(qtyNum)} Pcs for ${targetRow.productCode}.`, 'success');
    setAdjQty('0');
    setAdjReason('');
  };

  const handleCreateReservation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    const targetPi = approvedPIs.find((p) => p.piNumber === resPiNumber);
    if (!targetPi) {
      notify('Select an Approved Customer PI before reserving stock.', 'error');
      return;
    }
    const qtyNum = Number(resQty) || 0;
    const targetSku = resSkuErp || stockLedger[0]?.productCodeErp || '';
    const matchingStock = stockLedger
      .filter((s) => s.productCodeErp === targetSku)
      .reduce((sum, s) => sum + s.availableUnreservedQty, 0);

    if (qtyNum <= 0 || qtyNum > matchingStock) {
      notify(`Invalid reserve qty. Unreserved stock available: ${formatNumber(matchingStock)} Pcs.`, 'error');
      return;
    }
    const res: StockReservation = {
      id: `res-${Date.now()}`,
      piNumber: resPiNumber,
      productCodeErp: targetSku,
      warehouse: warehouseName,
      reservedQty: qtyNum,
      reservedBy: currentUser.fullName,
      reservedDate: '2026-11-14',
      status: 'Active',
    };
    upsertStockReservation(res);
    notify(`Reserved ${formatNumber(qtyNum)} Pcs of ${targetSku} for ${resPiNumber}.`, 'success');
    setResQty('0');
  };

  const filteredStock = useMemo(() => {
    if (statusFilter === 'ALL') return stockLedger;
    return stockLedger.filter((s) => s.status === statusFilter);
  }, [stockLedger, statusFilter]);

  const totals = useMemo(() => {
    return {
      stockQty: filteredStock.reduce((s, r) => s + r.currentStockQty, 0),
      reservedQty: filteredStock.reduce((s, r) => s + r.reservedQty, 0),
      pendingQty: filteredStock.reduce((s, r) => s + r.pendingBalanceQty, 0),
      stockUsd: filteredStock.reduce((s, r) => s + r.stockValueUsd, 0),
      stockBdt: filteredStock.reduce((s, r) => s + r.stockValueBdt, 0),
    };
  }, [filteredStock]);

  const stockColumns: DataColumn<StockLedgerRow>[] = [
    {
      key: 'piPo',
      header: 'PI / PO Reference',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular text-xs font-bold text-[#9E1B32]">{r.piNumber}</p>
          <p className="font-mono-tabular text-[11px] text-[#475569]">{r.poNumber}</p>
        </div>
      ),
    },
    {
      key: 'sku',
      header: 'SKU & Supplier',
      sortValue: (r) => r.productCodeErp,
      render: (r) => (
        <div className="max-w-[230px]">
          <p className="font-mono-tabular text-xs font-semibold text-[#0F172A] truncate">
            {r.productCodeErp}
          </p>
          <p className="text-[11px] text-[#64748B] truncate">
            {r.retailer} · {r.supplierName}
          </p>
        </div>
      ),
    },
    {
      key: 'orderQty',
      header: 'Order Qty',
      align: 'right',
      sortValue: (r) => r.orderQty,
      render: (r) => <span className="font-mono-tabular text-xs">{formatNumber(r.orderQty)}</span>,
    },
    {
      key: 'receivedQty',
      header: 'Accepted (GRN)',
      align: 'right',
      sortValue: (r) => r.acceptedQty,
      render: (r) => (
        <div className="tabular-nums text-xs">
          <p className="font-mono-tabular font-semibold text-[#0F172A]">
            {formatNumber(r.acceptedQty)}
          </p>
          {r.rejectedQty > 0 && (
            <p className="text-[10px] text-[#B91C1C]">Rej/Dmg: {formatNumber(r.rejectedQty)}</p>
          )}
        </div>
      ),
    },
    {
      key: 'deliveredQty',
      header: 'Delivered',
      align: 'right',
      sortValue: (r) => r.deliveredQty,
      render: (r) => (
        <span className="font-mono-tabular text-xs text-[#475569]">
          {formatNumber(r.deliveredQty)}
        </span>
      ),
    },
    {
      key: 'currentStockQty',
      header: 'On Hand / Resv',
      align: 'right',
      sortValue: (r) => r.currentStockQty,
      render: (r) => (
        <div className="font-mono-tabular text-xs">
          <p className="font-bold text-[#065F46]">{formatNumber(r.currentStockQty)}</p>
          {r.reservedQty > 0 && (
            <p className="text-[10px] text-[#4F46E5]">Resv: {formatNumber(r.reservedQty)}</p>
          )}
        </div>
      ),
    },
    {
      key: 'pendingBalanceQty',
      header: 'Pending Bal',
      align: 'right',
      sortValue: (r) => r.pendingBalanceQty,
      render: (r) => (
        <span className="font-mono-tabular text-xs font-semibold text-[#92400E]">
          {formatNumber(r.pendingBalanceQty)}
        </span>
      ),
    },
    {
      key: 'stockValue',
      header: 'Stock Value',
      align: 'right',
      sortValue: (r) => r.stockValueUsd,
      render: (r) => (
        <div className="tabular-nums text-xs">
          <p className="font-mono-tabular font-bold text-[#0F172A]">
            {formatCurrencyUsd(r.stockValueUsd)}
          </p>
          <p className="text-[11px] text-[#64748B]">{formatCurrencyBdt(r.stockValueBdt, 0)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Stock Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} tone={getToneForStatus(r.status)} />,
    },
  ];

  const grnColumns: DataColumn<GrnRecord>[] = [
    {
      key: 'grnNumber',
      header: 'GRN No & Warehouse',
      sortValue: (r) => r.receiveDate,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.grnNumber}</p>
          <p className="text-[11px] text-[#64748B]">
            {formatDate(r.receiveDate)} · {r.warehouseName || 'Dhamrai Central Store'}
          </p>
        </div>
      ),
    },
    {
      key: 'poNumber',
      header: 'PO & Supplier Challan',
      sortValue: (r) => r.poNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#0F172A]">{r.poNumber}</p>
          <p className="text-[11px] text-[#64748B]">
            {r.supplierName} · Challan: <span className="font-semibold">{r.supplierChallanNo}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Received / Rej / Accepted',
      align: 'right',
      sortValue: (r) => r.totalAcceptedQty,
      render: (r) => (
        <div className="font-mono-tabular text-xs">
          <span className="text-[#334155]">{formatNumber(r.totalReceivedQty)}</span>
          <span className="text-[#94A3B8]"> / </span>
          <span className="text-[#B91C1C]">{formatNumber(r.totalRejectedQty)}</span>
          <span className="text-[#94A3B8]"> / </span>
          <span className="font-bold text-[#065F46]">{formatNumber(r.totalAcceptedQty)}</span>
        </div>
      ),
    },
    {
      key: 'qc',
      header: 'Verification & QC',
      render: (r) => {
        const verStatus = r.verificationStatus || 'Verified & Posted';
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge
                label={verStatus}
                tone={
                  verStatus === 'Verified & Posted'
                    ? 'success'
                    : verStatus === 'Pending Verification'
                    ? 'warning'
                    : 'danger'
                }
              />
              <StatusBadge
                label={r.qcStatus || 'Passed'}
                tone={getToneForStatus(r.qcStatus || 'Passed')}
              />
            </div>
            <p className="text-[11px] text-[#475569]">{r.remarks || '—'}</p>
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
          {r.verificationStatus === 'Pending Verification' && (
            <button
              type="button"
              onClick={() => {
                if (!can('Approve') && !can('Post')) {
                  notify('Permission denied for GRN verification.', 'error');
                  return;
                }
                const res = verifyPostGrn(r.id);
                if (!res.ok) {
                  notify(res.error || 'Verification failed.', 'error');
                  return;
                }
                notify(`Verified & Posted ${r.grnNumber} into inventory.`, 'success');
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[#065F46] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#047857]"
              title="Verify & Post GRN to Stock Ledger"
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>Verify & Post</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!can('Delete Draft')) {
                notify('Permission denied.', 'error');
                return;
              }
              deleteGrnRecord(r.id);
              notify(`Deleted GRN ${r.grnNumber}`, 'info');
            }}
            className="p-1.5 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
            title="Delete GRN"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const qcColumns: DataColumn<QualityInspection>[] = [
    {
      key: 'grn',
      header: 'GRN / PO',
      sortValue: (r) => r.grnNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.grnNumber}</p>
          <p className="text-[11px] font-mono-tabular text-[#64748B]">{r.poNumber}</p>
        </div>
      ),
    },
    {
      key: 'sku',
      header: 'Supplier & Product',
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.supplierName}</p>
          <p className="text-[11px] font-mono-tabular text-[#475569]">{r.productCode}</p>
        </div>
      ),
    },
    {
      key: 'counts',
      header: 'Rec / Acc / Rej',
      align: 'right',
      render: (r) => (
        <span className="font-mono-tabular text-xs">
          {formatNumber(r.receivedQty)} /{' '}
          <strong className="text-[#065F46]">{formatNumber(r.acceptedQty)}</strong> /{' '}
          <strong className="text-[#9E1B32]">{formatNumber(r.rejectedQty)}</strong>
        </span>
      ),
    },
    {
      key: 'claim',
      header: '3-Day SLA / Claim Ref',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F172A]">{r.rejectionReason}</p>
          {r.replacementRequired && (
            <p className="text-[11px] font-mono-tabular text-[#B91C1C] font-semibold">
              Replacement Req · {r.claimReference}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'result',
      header: 'QC Result',
      render: (r) => (
        <select
          value={r.result}
          onChange={(e) => {
            if (!can('Approve')) {
              notify('QC update requires Inspector/Approve permission.', 'error');
              return;
            }
            const nextResult = e.target.value as QualityInspection['result'];
            upsertQualityInspection({
              ...r,
              result: nextResult,
              replacementRequired: nextResult !== 'Passed' && r.rejectedQty > 0,
            });
            notify(`Updated QC status for ${r.grnNumber} to ${nextResult}.`, 'success');
          }}
          className="h-8 px-2 text-xs rounded border border-[#CBD5E1] bg-white font-semibold"
        >
          <option value="Pending Inspection">Pending Inspection</option>
          <option value="Passed">Passed</option>
          <option value="Partially Passed">Partially Passed</option>
          <option value="Rejected">Rejected</option>
        </select>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0F172A]">
            Store Receiving (GRN), QC Inspection & Inventory Ledger
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportStockLedgerToExcel(filteredStock);
              notify('Exported Stock Ledger to .xlsx');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
          >
            <Download className="h-3.5 w-3.5 text-[#9E1B32]" />
            <span>Export Stock (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenGrnModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
          >
            <PackagePlus className="h-4 w-4" />
            <span>Record GRN</span>
          </button>
        </div>
      </div>

      {/* Quick Summary Strip */}
      <ArrangeableBlockGrid
        layoutId="grn-stock:kpis"
        gridClassName="grid grid-cols-2 lg:grid-cols-4 gap-3"
        items={[
          {
            key: 'storeStock',
            title: 'Current Store Stock',
            render: () => (
              <div className="bg-white border border-[#E5E7EB] rounded-lg p-3.5 h-full">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Current Store Stock</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[#065F46]">
                  {formatNumber(totals.stockQty)} Pcs
                </p>
                <p className="text-[11px] text-[#4F46E5] font-mono-tabular">
                  Reserved: {formatNumber(totals.reservedQty)} Pcs
                </p>
              </div>
            ),
          },
          {
            key: 'pendingOrder',
            title: 'Pending Order Balance',
            render: () => (
              <div className="bg-white border border-[#E5E7EB] rounded-lg p-3.5 h-full">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Pending Order Balance</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[#92400E]">
                  {formatNumber(totals.pendingQty)} Pcs
                </p>
              </div>
            ),
          },
          {
            key: 'stockUsd',
            title: 'Stock Value (USD)',
            render: () => (
              <div className="bg-white border border-[#E5E7EB] rounded-lg p-3.5 h-full">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Stock Value (USD)</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[#0F172A]">
                  {formatCurrencyUsd(totals.stockUsd)}
                </p>
              </div>
            ),
          },
          {
            key: 'stockBdt',
            title: 'Stock Value (BDT)',
            render: () => (
              <div className="bg-white border border-[#E5E7EB] rounded-lg p-3.5 h-full">
                <p className="text-[11px] font-semibold uppercase text-[#64748B]">Stock Value (BDT)</p>
                <p className="mt-1 font-mono-tabular text-xl font-bold text-[#9E1B32]">
                  {formatCurrencyBdt(totals.stockBdt, 0)}
                </p>
              </div>
            ),
          },
        ]}
      />

      {/* Store Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-lg border border-[#E5E7EB] w-fit">
        {(
          [
            { id: 'ledger', label: 'Stock Ledger & GRN Log', icon: PackagePlus },
            { id: 'qc', label: `Quality Inspection (${state.qualityInspections.length})`, icon: ClipboardCheck },
            { id: 'movements', label: `Movement Ledger (${state.stockMovements.length})`, icon: ArrowLeftRight },
            { id: 'reservations', label: `Reservations & Adjustments`, icon: BookmarkCheck },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'ledger' && (
        <ArrangeableBlockGrid
          layoutId="grn-stock:ledger-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'stockLedger',
              title: '01 · Master Stock Ledger',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title="Master Stock Ledger (Dhamrai Store)"
                  subtitle="Automatically calculated from PO Order Qty, GRN Accepted Qty, Reservations, Adjustments, and Dispatches"
                >
                  <DataTable
                    tableId="stock-ledger"
                    data={filteredStock}
                    columns={stockColumns}
                    rowKey={(r) => r.key}
                    searchPlaceholder="Search PI, PO, SKU, retailer, supplier..."
                    searchFilter={(r, q) =>
                      [r.piNumber, r.poNumber, r.productCodeErp, r.retailer, r.supplierName, r.status]
                        .join(' ')
                        .toLowerCase()
                        .includes(q)
                    }
                    filterToolbar={
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className={FILTER_CONTROL_CLS}
                      >
                        <option value="ALL">All Stock Statuses</option>
                        <option value="Full Stock">Full Stock</option>
                        <option value="Partial Stock">Partial Stock</option>
                        <option value="Low Stock">Low Stock</option>
                        <option value="Out of Stock">Out of Stock</option>
                        <option value="Delivered">Delivered</option>
                      </select>
                    }
                  />
                </MintSection>
              ),
            },
            {
              key: 'grnLog',
              title: '02 · Goods Received Notes (GRN) Log',
              render: () => (
                <MintSection
                  stepNumber="02"
                  title="Goods Received Notes (GRN) Log"
                  subtitle={`${state.grnStock.length} GRN receipts logged`}
                >
                  <DataTable
                    tableId="grn-log"
                    data={state.grnStock}
                    columns={grnColumns}
                    rowKey={(r) => r.id}
                    searchPlaceholder="Search GRN no, PO no, supplier challan..."
                    searchFilter={(r, q) =>
                      [r.grnNumber, r.poNumber, r.supplierName, r.supplierChallanNo, r.remarks]
                        .join(' ')
                        .toLowerCase()
                        .includes(q)
                    }
                  />
                </MintSection>
              ),
            },
          ]}
        />
      )}

      {tab === 'qc' && (
        <MintSection
          stepNumber="01"
          title="Incoming Quality Inspection (QC) & 3-Day Replacement Claims"
          subtitle="Tracks AQL 2.5 inspections, rejected quantities, and replacement claim references"
        >
          <DataTable
            tableId="qc-inspections"
            data={state.qualityInspections}
            columns={qcColumns}
            rowKey={(r) => r.id}
            searchPlaceholder="Search GRN, PO, supplier, product, claim ref..."
            searchFilter={(r, q) =>
              `${r.grnNumber} ${r.poNumber} ${r.supplierName} ${r.productCode} ${r.claimReference} ${r.result}`
                .toLowerCase()
                .includes(q)
            }
          />
        </MintSection>
      )}

      {tab === 'movements' && (
        <MintSection
          stepNumber="01"
          title={`Immutable Stock Movement Ledger (${state.stockMovements.length} Transactions)`}
          subtitle="Append-only audit trail of all In/Out/Adjustment events"
        >
          <DataTable
            compact
            tableId="stock-movements"
            data={state.stockMovements}
            rowKey={(m) => m.id}
            searchPlaceholder="Search date, warehouse, doc, PI, SKU..."
            searchFilter={(m, q) =>
              `${formatDate(m.transactionDate, '')} ${m.transactionDate} ${m.warehouse} ${m.transactionType} ${m.referenceDoc} ${m.piNumber} ${m.productCodeErp} ${m.createdBy}`
                .toLowerCase()
                .includes(q)
            }
            columns={[
              {
                key: 'date',
                header: 'Date',
                sortValue: (m) => m.transactionDate,
                render: (m) => <span className="font-mono-tabular text-xs">{formatDate(m.transactionDate)}</span>,
              },
              {
                key: 'warehouse',
                header: 'Warehouse / Rack',
                sortValue: (m) => m.warehouse,
                render: (m) => (
                  <div className="text-xs">
                    <p className="font-medium">{m.warehouse}</p>
                    <p className="text-[10px] font-mono-tabular text-[#64748B]">{m.location}</p>
                  </div>
                ),
              },
              {
                key: 'type',
                header: 'Type & Ref Doc',
                sortValue: (m) => m.transactionType,
                render: (m) => (
                  <div>
                    <StatusBadge label={m.transactionType} tone={getToneForStatus(m.transactionType)} />
                    <p className="text-[11px] font-mono-tabular text-[#475569] mt-0.5">{m.referenceDoc}</p>
                  </div>
                ),
              },
              {
                key: 'piSku',
                header: 'PI / SKU',
                sortValue: (m) => m.piNumber,
                render: (m) => (
                  <div className="font-mono-tabular text-xs">
                    <p className="font-semibold text-[#9E1B32]">{m.piNumber}</p>
                    <p className="text-[10px] text-[#64748B]">{m.productCodeErp}</p>
                  </div>
                ),
              },
              {
                key: 'inQty',
                header: 'In Qty',
                align: 'right',
                sortValue: (m) => m.inQty,
                render: (m) => (
                  <span className="font-mono-tabular text-xs font-bold text-[#059669]">
                    {m.inQty > 0 ? `+${formatNumber(m.inQty)}` : '—'}
                  </span>
                ),
              },
              {
                key: 'outQty',
                header: 'Out Qty',
                align: 'right',
                sortValue: (m) => m.outQty,
                render: (m) => (
                  <span className="font-mono-tabular text-xs font-bold text-[#9E1B32]">
                    {m.outQty > 0 ? `-${formatNumber(m.outQty)}` : '—'}
                  </span>
                ),
              },
              {
                key: 'by',
                header: 'By',
                sortValue: (m) => m.createdBy,
                render: (m) => <span className="text-xs text-[#475569]">{m.createdBy}</span>,
              },
            ]}
          />
        </MintSection>
      )}

      {tab === 'reservations' && (
        <ArrangeableBlockGrid
          layoutId="grn-stock:resv-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'reserveStock',
              title: '01 · Reserve Stock for Customer PI',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title="Reserve Stock for Customer PI"
                  subtitle="Lock unreserved Dhamrai stock against an approved Customer PI before dispatch"
                >
                  <form onSubmit={handleCreateReservation} className="space-y-3">
                    <ArrangeableFieldGrid
                      layoutId="grn-stock:reservation-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-3 gap-3"
                      items={[
                        {
                          key: 'resPiNumber',
                          label: 'PI Number',
                          render: () => (
                            <select
                              value={resPiNumber}
                              onChange={(e) => setResPiNumber(e.target.value)}
                              className={inputCls}
                            >
                              {approvedPIs.length === 0 ? (
                                <option value="">-- No Approved PIs --</option>
                              ) : (
                                approvedPIs.map((pi) => (
                                  <option key={pi.id} value={pi.piNumber}>
                                    {pi.piNumber} ({pi.customerName})
                                  </option>
                                ))
                              )}
                            </select>
                          ),
                        },
                        {
                          key: 'resSkuErp',
                          label: 'SKU (In Stock)',
                          render: () => (
                            <select
                              value={resSkuErp || stockLedger[0]?.productCodeErp || ''}
                              onChange={(e) => setResSkuErp(e.target.value)}
                              className={inputCls}
                            >
                              {stockLedger.map((r) => (
                                <option key={r.key} value={r.productCodeErp}>
                                  {r.productCodeErp} (Unresv: {formatNumber(r.availableUnreservedQty)})
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'resQty',
                          label: 'Reserve Qty (Pcs)',
                          render: () => (
                            <input
                              type="number"
                              min={1}
                              value={resQty}
                              onChange={(e) => setResQty(e.target.value)}
                              className={`${inputCls} font-mono-tabular`}
                            />
                          ),
                        },
                      ]}
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="h-9 px-5 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527]"
                      >
                        Reserve Stock
                      </button>
                    </div>
                  </form>

                  <div className="mt-4">
                    <DataTable
                      compact
                      tableId="stock-reservations"
                      data={state.stockReservations}
                      rowKey={(res) => res.id}
                      columns={[
                        {
                          key: 'piNumber',
                          header: 'PI Number',
                          sortValue: (res) => res.piNumber,
                          render: (res) => (
                            <span className="font-mono-tabular text-xs font-bold text-[#9E1B32]">
                              {res.piNumber}
                            </span>
                          ),
                        },
                        {
                          key: 'sku',
                          header: 'SKU',
                          sortValue: (res) => res.productCodeErp,
                          render: (res) => (
                            <span className="font-mono-tabular text-xs">{res.productCodeErp}</span>
                          ),
                        },
                        {
                          key: 'qty',
                          header: 'Reserved Qty',
                          align: 'right',
                          sortValue: (res) => res.reservedQty,
                          render: (res) => (
                            <span className="font-mono-tabular text-xs font-semibold">
                              {formatNumber(res.reservedQty)} Pcs
                            </span>
                          ),
                        },
                        {
                          key: 'status',
                          header: 'Status',
                          sortValue: (res) => res.status,
                          render: (res) => (
                            <StatusBadge label={res.status} tone={getToneForStatus(res.status)} />
                          ),
                        },
                        {
                          key: 'action',
                          header: 'Action',
                          align: 'right',
                          render: (res) =>
                            res.status === 'Active' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  upsertStockReservation({ ...res, status: 'Released' });
                                  notify(`Released reservation for ${res.piNumber}.`, 'info');
                                }}
                                className="text-xs font-semibold text-[#9E1B32] hover:underline"
                              >
                                Release
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#94A3B8]">—</span>
                            ),
                        },
                      ]}
                    />
                  </div>
                </MintSection>
              ),
            },
            {
              key: 'adjustStock',
              title: '02 · Authorized Stock Adjustment',
              render: () => (
                <MintSection
                  stepNumber="02"
                  title="Authorized Stock Adjustment (Cycle Count / Audit)"
                  subtitle="Requires Manager Approve permission; prevents negative stock"
                >
                  <form onSubmit={handleSaveAdjustment} className="space-y-3">
                    <ArrangeableFieldGrid
                      layoutId="grn-stock:adjustment-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-4 gap-3"
                      items={[
                        {
                          key: 'adjType',
                          label: 'Type',
                          render: () => (
                            <select
                              value={adjType}
                              onChange={(e) =>
                                setAdjType(
                                  e.target.value as 'Stock Adjustment (+)' | 'Stock Adjustment (-)'
                                )
                              }
                              className={inputCls}
                            >
                              <option value="Stock Adjustment (+)">Stock Adjustment (+)</option>
                              <option value="Stock Adjustment (-)">Stock Adjustment (-)</option>
                            </select>
                          ),
                        },
                        {
                          key: 'adjSkuKey',
                          label: 'Target SKU / PI',
                          className: 'sm:col-span-2',
                          render: () => (
                            <select
                              value={adjSkuKey || stockLedger[0]?.key || ''}
                              onChange={(e) => setAdjSkuKey(e.target.value)}
                              className={inputCls}
                            >
                              {stockLedger.map((r) => (
                                <option key={r.key} value={r.key}>
                                  {r.piNumber} · {r.productCodeErp} (On hand:{' '}
                                  {formatNumber(r.currentStockQty)})
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'adjQtyReason',
                          label: 'Qty & Reason',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="number"
                                min={1}
                                value={adjQty}
                                onChange={(e) => setAdjQty(e.target.value)}
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="text"
                                value={adjReason}
                                onChange={(e) => setAdjReason(e.target.value)}
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                      ]}
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="h-9 px-5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#334155] inline-flex items-center justify-center gap-1.5"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>Post Adjustment</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
          ]}
        />
      )}

      {/* Record GRN Modal */}
      <Modal
        open={grnModalOpen}
        onClose={() => setGrnModalOpen(false)}
        title="Record Goods Received Note (GRN)"
        subtitle="Accept supplier deliveries into Store Stock with damage & rejection QC tracking"
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSaveGRN} className="space-y-2">
          <ArrangeableFieldGrid
            layoutId="grn-stock:grn-modal-form"
            gridClassName="grid grid-cols-1 sm:grid-cols-4 gap-3"
            items={[
              {
                key: 'selectedPoId',
                label: 'Select Supplier PO *',
                className: 'sm:col-span-2',
                render: () => (
                  <select
                    value={selectedPoId}
                    onChange={(e) => handleSelectPO(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">-- Choose PO --</option>
                    {state.supplierPOs.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.poNumber} · {po.supplierName} ({po.status})
                      </option>
                    ))}
                  </select>
                ),
              },
              {
                key: 'warehouseName',
                label: 'Warehouse Location',
                render: () => (
                  <select
                    value={warehouseName}
                    onChange={(e) => setWarehouseName(e.target.value)}
                    className={inputCls}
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
                key: 'receiveDate',
                label: 'Receive Date *',
                render: () => (
                  <DateInput
                    required
                    value={receiveDate}
                    onChange={setReceiveDate}
                    className={inputCls}
                  />
                ),
              },
              {
                key: 'supplierChallanNo',
                label: 'Supplier Challan No *',
                render: () => (
                  <input
                    type="text"
                    required
                    value={supplierChallanNo}
                    onChange={(e) => setSupplierChallanNo(e.target.value)}
                    className={inputCls}
                  />
                ),
              },
              {
                key: 'remarks',
                label: 'QC Inspection Remarks',
                className: 'sm:col-span-2',
                render: () => (
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className={inputCls}
                  />
                ),
              },
              {
                key: 'verificationStatus',
                label: 'Posting Mode',
                render: () => (
                  <select
                    value={verificationStatus}
                    onChange={(e) =>
                      setVerificationStatus(e.target.value as GrnVerificationStatus)
                    }
                    className={`${inputCls} font-semibold`}
                  >
                    <option value="Verified & Posted">Verified & Posted (Add Stock Immediately)</option>
                    <option value="Pending Verification">Pending Verification (Hold Stock)</option>
                  </select>
                ),
              },
            ]}
          />
          <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2">
            <span className="text-[11px] text-[#475569]">
              Over-receipt above open PO balance is blocked by default to enforce procurement control.
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9E1B32] cursor-pointer">
              <input
                type="checkbox"
                checked={allowOverReceipt}
                disabled={!can('Approve')}
                onChange={(e) => setAllowOverReceipt(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#9E1B32]"
              />
              <span>Allow Over-Receipt (Manager Override)</span>
            </label>
          </div>

          {selectedPO && (
            <div className="border border-[#E2E8F0] rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD]">
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337]">
                      Product
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Ordered
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Prior Acc
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Open Bal
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Received
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Rejected
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Damage
                    </th>
                    <th className="px-2.5 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                      Accepted
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {selectedPO.lines.map((line) => {
                    const prior = priorAcceptedByPoLine.get(`${selectedPO.id}__${line.id}`) || 0;
                    const openBal = Math.max(0, line.orderQty - prior);
                    const inp = lineInputs[line.id] || {
                      receivedQty: 0,
                      rejectedQty: 0,
                      damageQty: 0,
                    };
                    const accepted = Math.max(0, inp.receivedQty - inp.rejectedQty - inp.damageQty);
                    const overLimit = accepted > openBal && !allowOverReceipt;

                    return (
                      <tr key={line.id}>
                        <td className="px-2.5 py-2 text-xs">
                          <p className="font-mono-tabular font-bold">{line.productCode}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {line.color} / {line.sizeMark}
                          </p>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular text-xs">
                          {formatNumber(line.orderQty)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular text-xs text-[#64748B]">
                          {formatNumber(prior)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular text-xs font-semibold text-[#92400E]">
                          {formatNumber(openBal)}
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={inp.receivedQty}
                            onChange={(e) =>
                              setLineInputs((prev) => ({
                                ...prev,
                                [line.id]: {
                                  ...inp,
                                  receivedQty: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className={`h-8 w-20 px-2 text-right text-xs font-mono-tabular rounded border ${
                              overLimit
                                ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                                : 'border-[#CBD5E1]'
                            }`}
                          />
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={inp.rejectedQty}
                            onChange={(e) =>
                              setLineInputs((prev) => ({
                                ...prev,
                                [line.id]: {
                                  ...inp,
                                  rejectedQty: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="h-8 w-16 px-2 text-right text-xs font-mono-tabular rounded border border-[#CBD5E1]"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={inp.damageQty}
                            onChange={(e) =>
                              setLineInputs((prev) => ({
                                ...prev,
                                [line.id]: {
                                  ...inp,
                                  damageQty: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="h-8 w-16 px-2 text-right text-xs font-mono-tabular rounded border border-[#CBD5E1]"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular text-xs font-bold text-[#065F46]">
                          {formatNumber(accepted)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGrnModalOpen(false)}
              className="rounded-lg border border-[#CBD5E1] px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
            >
              {verificationStatus === 'Pending Verification'
                ? 'Save GRN (Pending Verification)'
                : 'Confirm GRN & Update Stock'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
