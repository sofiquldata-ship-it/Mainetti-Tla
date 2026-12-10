import React, { useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, Landmark, Package, Receipt, ShoppingBag, Truck } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataTable } from '../components/ui/DataTable';
import { DateInput } from '../components/ui/DateInput';
import { KpiCard } from '../components/ui/KpiCard';
import { useErp } from '../context/ErpContext';
import {
  computeAgingDays,
  computeCustomerReceivablesSummary,
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getAgingBucket,
  isCustomerPiApproved,
} from '../utils/calculations';
import {
  exportBillsToExcel,
  exportDailyDeliveryMisReport,
  exportGenericReportToExcel,
  exportStockLedgerToExcel,
} from '../utils/excel';
import { FILTER_CONTROL_CLS } from '../utils/uiStyles';

type ReportCategory = 'sales' | 'procurement' | 'inventory' | 'accounts' | 'ar-profit' | 'delivery';

export const ReportsCenterView: React.FC = () => {
  const { state, stockLedger, can, notify } = useErp();
  const [category, setCategory] = useState<ReportCategory>('sales');
  const [fromDate, setFromDate] = useState('2026-10-01');
  const [toDate, setToDate] = useState('2026-11-30');
  const [retailerFilter, setRetailerFilter] = useState('ALL');

  const inRange = (d: string) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);

  // Sales data (Approved / active PIs only)
  const filteredPIs = useMemo(
    () =>
      state.customerPIs.filter(
        (pi) =>
          isCustomerPiApproved(pi) &&
          inRange(pi.piDate) &&
          (retailerFilter === 'ALL' || pi.retailer === retailerFilter)
      ),
    [state.customerPIs, fromDate, toDate, retailerFilter]
  );

  // Procurement data
  const filteredPOs = useMemo(
    () =>
      state.supplierPOs.filter(
        (po) =>
          inRange(po.poDate) &&
          (retailerFilter === 'ALL' || po.retailer === retailerFilter)
      ),
    [state.supplierPOs, fromDate, toDate, retailerFilter]
  );

  // Delivery data
  const filteredChallans = useMemo(
    () =>
      state.deliveryChallans.filter(
        (ch) =>
          inRange(ch.deliveryDate) &&
          (retailerFilter === 'ALL' || ch.retailer === retailerFilter)
      ),
    [state.deliveryChallans, fromDate, toDate, retailerFilter]
  );

  const handleExport = (title: string, sheet: string, rows: Record<string, string | number | boolean>[]) => {
    if (!can('Export')) {
      notify('Current user role does not have Export permission.', 'error');
      return;
    }
    if (rows.length === 0) {
      notify('No rows match the selected filters to export.', 'warning');
      return;
    }
    exportGenericReportToExcel(title, sheet, rows);
    notify(`Exported ${title} (${rows.length} rows) to Excel.`, 'success');
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Reporting & Analytics Center
          </h1>
        </div>

        <div className="bg-white p-2.5 rounded-lg border border-[#E5E7EB] w-full md:w-auto md:min-w-[460px]">
          <ArrangeableFieldGrid
            layoutId="reports:filters"
            gridClassName="grid grid-cols-1 sm:grid-cols-3 gap-2"
            items={[
              {
                key: 'fromDate',
                label: 'From Date',
                render: () => (
                  <DateInput
                    value={fromDate}
                    onChange={setFromDate}
                    className={`${FILTER_CONTROL_CLS} w-full`}
                  />
                ),
              },
              {
                key: 'toDate',
                label: 'To Date',
                render: () => (
                  <DateInput
                    value={toDate}
                    onChange={setToDate}
                    className={`${FILTER_CONTROL_CLS} w-full`}
                  />
                ),
              },
              {
                key: 'retailerFilter',
                label: 'Retailer / Buyer',
                render: () => (
                  <select
                    value={retailerFilter}
                    onChange={(e) => setRetailerFilter(e.target.value)}
                    className={`${FILTER_CONTROL_CLS} w-full font-medium`}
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
            ]}
          />
        </div>
      </div>

      {/* Category Switcher */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'sales', label: 'Sales & PI Reports', icon: ShoppingBag },
            { id: 'procurement', label: 'Procurement & PO vs GRN', icon: BarChart3 },
            { id: 'inventory', label: 'Inventory & QC Aging', icon: Package },
            { id: 'accounts', label: 'AP Bills, VDS/TDS & Aging', icon: Receipt },
            { id: 'ar-profit', label: 'Customer AR & PI Profitability', icon: Landmark },
            { id: 'delivery', label: 'Daily Delivery MIS & Fleet', icon: Truck },
          ] as const
        ).map((c) => {
          const Icon = c.icon;
          const active = category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-[#9E1B32] text-white border-[#9E1B32]'
                  : 'bg-white text-[#334155] border-[#E5E7EB] hover:bg-[#F8FAFC]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{c.label}</span>
            </button>
          );
        })}
      </div>

      {/* Category 1: Sales */}
      {category === 'sales' && (
        <ArrangeableBlockGrid
          layoutId="reports:sales-sections"
          gridClassName="space-y-2"
          items={[
            {
              key: 'salesKpis',
              title: 'Sales KPI Cards',
              render: () => (
                <ArrangeableBlockGrid
                  layoutId="reports:sales-kpis"
                  gridClassName="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
                  items={[
                    {
                      key: 'pisInPeriod',
                      title: 'PIs in Period',
                      render: () => (
                        <KpiCard label="PIs in Period" value={filteredPIs.length} accent="crimson" />
                      ),
                    },
                    {
                      key: 'totalOrderQty',
                      title: 'Total Order Qty',
                      render: () => (
                        <KpiCard
                          label="Total Order Qty"
                          value={`${formatNumber(filteredPIs.reduce((s, p) => s + p.grandTotalQty, 0))} Pcs`}
                          accent="indigo"
                        />
                      ),
                    },
                    {
                      key: 'totalOrderValue',
                      title: 'Total Order Value',
                      render: () => (
                        <KpiCard
                          label="Total Order Value"
                          value={formatCurrencyUsd(
                            filteredPIs.reduce((s, p) => s + p.grandTotalAmountUsd, 0)
                          )}
                          accent="emerald"
                        />
                      ),
                    },
                    {
                      key: 'totalNetWeight',
                      title: 'Total Net Weight',
                      render: () => (
                        <KpiCard
                          label="Total Net Weight"
                          value={`${filteredPIs
                            .reduce((s, p) => s + p.totalNetWeightKgs, 0)
                            .toFixed(2)} Kgs`}
                          accent="amber"
                        />
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'salesTable',
              title: 'Customer Order & PI Register',
              render: () => (
                <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#0F172A]">Customer Order & PI Register</h3>
                    <button
                      type="button"
                      onClick={() =>
                        handleExport(
                          'Sales_PI_Register',
                          'PI Register',
                          filteredPIs.map((p) => ({
                            'PI Number': p.piNumber,
                            'PI Date': formatDate(p.piDate, ''),
                            Customer: p.customerName,
                            Retailer: p.retailer,
                            'Order Ref': p.customerOrderRef,
                            'Total Qty (Pcs)': p.grandTotalQty,
                            'Amount (USD)': Number(p.grandTotalAmountUsd.toFixed(2)),
                            'Net Weight (Kgs)': Number(p.totalNetWeightKgs.toFixed(2)),
                            Status: p.status,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export PI Register (.xlsx)</span>
                    </button>
                  </div>
                  <DataTable
                    compact
                    tableId="reports-sales-pis"
                    data={filteredPIs}
                    rowKey={(p) => p.id}
                    searchPlaceholder="Search PI #, customer, retailer..."
                    searchFilter={(p, q) =>
                      `${p.piNumber} ${p.customerName} ${p.retailer} ${p.status}`
                        .toLowerCase()
                        .includes(q)
                    }
                    columns={[
                      {
                        key: 'piNumber',
                        header: 'PI Number',
                        sortValue: (p) => p.piNumber,
                        render: (p) => (
                          <span className="font-mono-tabular text-xs font-semibold text-[#9E1B32]">
                            {p.piNumber}
                          </span>
                        ),
                      },
                      {
                        key: 'piDate',
                        header: 'Date',
                        sortValue: (p) => p.piDate,
                        render: (p) => <span className="font-mono-tabular text-xs">{formatDate(p.piDate)}</span>,
                      },
                      {
                        key: 'customerName',
                        header: 'Customer',
                        sortValue: (p) => p.customerName,
                        render: (p) => <span className="text-xs font-medium">{p.customerName}</span>,
                      },
                      {
                        key: 'retailer',
                        header: 'Retailer',
                        sortValue: (p) => p.retailer,
                        render: (p) => <span className="text-xs">{p.retailer}</span>,
                      },
                      {
                        key: 'qty',
                        header: 'Qty (Pcs)',
                        align: 'right',
                        sortValue: (p) => p.grandTotalQty,
                        render: (p) => (
                          <span className="font-mono-tabular text-xs">
                            {formatNumber(p.grandTotalQty)}
                          </span>
                        ),
                      },
                      {
                        key: 'value',
                        header: 'Value (USD)',
                        align: 'right',
                        sortValue: (p) => p.grandTotalAmountUsd,
                        render: (p) => (
                          <span className="font-mono-tabular text-xs font-semibold">
                            {formatCurrencyUsd(p.grandTotalAmountUsd)}
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        sortValue: (p) => p.status,
                        render: (p) => <span className="text-xs">{p.status}</span>,
                      },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Category 2: Procurement */}
      {category === 'procurement' && (
        <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">PO vs GRN Fulfillment & Late Delivery Report</h3>
              <p className="text-xs text-[#64748B]">Tracks ordered qty vs received/accepted/rejected qty and due dates</p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleExport(
                  'Procurement_PO_vs_GRN',
                  'PO vs GRN',
                  filteredPOs.map((po) => {
                    const grns = state.grnStock.filter((g) => g.poId === po.id);
                    const rec = grns.reduce((s, g) => s + g.totalReceivedQty, 0);
                    const acc = grns.reduce((s, g) => s + g.totalAcceptedQty, 0);
                    const rej = grns.reduce((s, g) => s + g.totalRejectedQty, 0);
                    return {
                      'PO Number': po.poNumber,
                      'PI Number': po.piNumber,
                      Supplier: po.supplierName,
                      'PO Date': formatDate(po.poDate, ''),
                      'Expected Date': formatDate(po.expectedDeliveryDate, ''),
                      'Ordered Qty': po.totalQty,
                      'Received Qty': rec,
                      'Accepted Qty': acc,
                      'Rejected Qty': rej,
                      'Open Balance': Math.max(0, po.totalQty - acc),
                      'PO Amount (USD)': Number(po.totalAmountUsd.toFixed(2)),
                      Status: po.status,
                    };
                  })
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export PO vs GRN (.xlsx)</span>
            </button>
          </div>
          <DataTable
            compact
            tableId="reports-procurement-po-grn"
            data={filteredPOs}
            rowKey={(po) => po.id}
            searchPlaceholder="Search PO #, supplier, status..."
            searchFilter={(po, q) =>
              `${po.poNumber} ${po.supplierName} ${po.piNumber} ${po.status}`
                .toLowerCase()
                .includes(q)
            }
            columns={[
              {
                key: 'poNumber',
                header: 'PO Number',
                sortValue: (po) => po.poNumber,
                render: (po) => (
                  <span className="font-mono-tabular text-xs font-semibold text-[#9E1B32]">
                    {po.poNumber}
                  </span>
                ),
              },
              {
                key: 'supplierName',
                header: 'Supplier',
                sortValue: (po) => po.supplierName,
                render: (po) => <span className="text-xs font-medium">{po.supplierName}</span>,
              },
              {
                key: 'dueDate',
                header: 'Due Date',
                sortValue: (po) => po.expectedDeliveryDate,
                render: (po) => {
                  const grns = state.grnStock.filter((g) => g.poId === po.id);
                  const acc = grns.reduce((s, g) => s + g.totalAcceptedQty, 0);
                  const bal = Math.max(0, po.totalQty - acc);
                  const isLate = bal > 0 && po.expectedDeliveryDate < '2026-11-14';
                  return (
                    <span className="font-mono-tabular text-xs">
                      {formatDate(po.expectedDeliveryDate)}{' '}
                      {isLate && <span className="text-[10px] font-bold text-[#9E1B32]">(LATE)</span>}
                    </span>
                  );
                },
              },
              {
                key: 'ordered',
                header: 'Ordered',
                align: 'right',
                sortValue: (po) => po.totalQty,
                render: (po) => (
                  <span className="font-mono-tabular text-xs">{formatNumber(po.totalQty)}</span>
                ),
              },
              {
                key: 'accepted',
                header: 'Accepted',
                align: 'right',
                sortValue: (po) =>
                  state.grnStock
                    .filter((g) => g.poId === po.id)
                    .reduce((s, g) => s + g.totalAcceptedQty, 0),
                render: (po) => {
                  const acc = state.grnStock
                    .filter((g) => g.poId === po.id)
                    .reduce((s, g) => s + g.totalAcceptedQty, 0);
                  return (
                    <span className="font-mono-tabular text-xs text-[#065F46]">
                      {formatNumber(acc)}
                    </span>
                  );
                },
              },
              {
                key: 'rejected',
                header: 'Rejected',
                align: 'right',
                sortValue: (po) =>
                  state.grnStock
                    .filter((g) => g.poId === po.id)
                    .reduce((s, g) => s + g.totalRejectedQty, 0),
                render: (po) => {
                  const rej = state.grnStock
                    .filter((g) => g.poId === po.id)
                    .reduce((s, g) => s + g.totalRejectedQty, 0);
                  return (
                    <span className="font-mono-tabular text-xs text-[#9E1B32]">
                      {formatNumber(rej)}
                    </span>
                  );
                },
              },
              {
                key: 'balance',
                header: 'Balance',
                align: 'right',
                sortValue: (po) => {
                  const acc = state.grnStock
                    .filter((g) => g.poId === po.id)
                    .reduce((s, g) => s + g.totalAcceptedQty, 0);
                  return Math.max(0, po.totalQty - acc);
                },
                render: (po) => {
                  const acc = state.grnStock
                    .filter((g) => g.poId === po.id)
                    .reduce((s, g) => s + g.totalAcceptedQty, 0);
                  return (
                    <span className="font-mono-tabular text-xs font-semibold">
                      {formatNumber(Math.max(0, po.totalQty - acc))}
                    </span>
                  );
                },
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (po) => po.status,
                render: (po) => <span className="text-xs">{po.status}</span>,
              },
            ]}
          />
        </div>
      )}

      {/* Category 3: Inventory */}
      {category === 'inventory' && (
        <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Stock Valuation & Warehouse Balance Report</h3>
              <p className="text-xs text-[#64748B]">
                Total Valuation: {formatCurrencyUsd(stockLedger.reduce((s, r) => s + r.stockValueUsd, 0))} /{' '}
                {formatCurrencyBdt(stockLedger.reduce((s, r) => s + r.stockValueBdt, 0), 0)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                exportStockLedgerToExcel(stockLedger);
                notify('Exported Stock Valuation Ledger to Excel.', 'success');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Stock Ledger (.xlsx)</span>
            </button>
          </div>
          <DataTable
            compact
            tableId="reports-inventory-valuation"
            data={stockLedger}
            rowKey={(r) => r.key}
            searchPlaceholder="Search PI, PO, SKU, status..."
            searchFilter={(r, q) =>
              `${r.piNumber} ${r.poNumber} ${r.productCodeErp} ${r.status}`
                .toLowerCase()
                .includes(q)
            }
            columns={[
              {
                key: 'piPo',
                header: 'PI / PO',
                sortValue: (r) => r.piNumber,
                render: (r) => (
                  <div className="font-mono-tabular text-xs">
                    <p className="font-semibold text-[#9E1B32]">{r.piNumber}</p>
                    <p className="text-[10px] text-[#64748B]">{r.poNumber}</p>
                  </div>
                ),
              },
              {
                key: 'sku',
                header: 'Product Code-ERP',
                sortValue: (r) => r.productCodeErp,
                render: (r) => <span className="font-mono-tabular text-xs">{r.productCodeErp}</span>,
              },
              {
                key: 'accepted',
                header: 'Accepted',
                align: 'right',
                sortValue: (r) => r.acceptedQty,
                render: (r) => (
                  <span className="font-mono-tabular text-xs">{formatNumber(r.acceptedQty)}</span>
                ),
              },
              {
                key: 'delivered',
                header: 'Delivered',
                align: 'right',
                sortValue: (r) => r.deliveredQty,
                render: (r) => (
                  <span className="font-mono-tabular text-xs">{formatNumber(r.deliveredQty)}</span>
                ),
              },
              {
                key: 'onHand',
                header: 'On Hand',
                align: 'right',
                sortValue: (r) => r.currentStockQty,
                render: (r) => (
                  <span className="font-mono-tabular text-xs font-bold">
                    {formatNumber(r.currentStockQty)}
                  </span>
                ),
              },
              {
                key: 'reserved',
                header: 'Reserved',
                align: 'right',
                sortValue: (r) => r.reservedQty,
                render: (r) => (
                  <span className="font-mono-tabular text-xs">{formatNumber(r.reservedQty)}</span>
                ),
              },
              {
                key: 'valueBdt',
                header: 'Value (BDT)',
                align: 'right',
                sortValue: (r) => r.stockValueBdt,
                render: (r) => (
                  <span className="font-mono-tabular text-xs font-semibold">
                    {formatCurrencyBdt(r.stockValueBdt, 0)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (r) => r.status,
                render: (r) => <span className="text-xs">{r.status}</span>,
              },
            ]}
          />
        </div>
      )}

      {/* Category 4: Accounts */}
      {category === 'accounts' && (
        <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">AP Aging, VDS/TDS Withholding & Bill Summary</h3>
              <p className="text-xs text-[#64748B]">Reference Aging Date: 2026-11-14</p>
            </div>
            <button
              type="button"
              onClick={() => {
                exportBillsToExcel(state.supplierBills);
                notify('Exported Supplier Bills & Withholding report.', 'success');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export AP Report (.xlsx)</span>
            </button>
          </div>
          <DataTable
            compact
            tableId="reports-accounts-ap"
            data={state.supplierBills}
            rowKey={(b) => b.id}
            searchPlaceholder="Search bill ref, PO, supplier, stage..."
            searchFilter={(b, q) =>
              `${b.billRefNo} ${b.poNumber} ${b.supplierName} ${b.stage}`
                .toLowerCase()
                .includes(q)
            }
            columns={[
              {
                key: 'billRef',
                header: 'Bill Ref / PO',
                sortValue: (b) => b.billRefNo,
                render: (b) => (
                  <div className="font-mono-tabular text-xs">
                    <p className="font-semibold text-[#9E1B32]">{b.billRefNo}</p>
                    <p className="text-[10px] text-[#64748B]">{b.poNumber}</p>
                  </div>
                ),
              },
              {
                key: 'supplier',
                header: 'Supplier',
                sortValue: (b) => b.supplierName,
                render: (b) => <span className="text-xs font-medium">{b.supplierName}</span>,
              },
              {
                key: 'aging',
                header: 'Aging Bucket',
                sortValue: (b) => computeAgingDays(b.grnDate || b.billDate),
                render: (b) => {
                  const days = computeAgingDays(b.grnDate || b.billDate);
                  return (
                    <span className="font-mono-tabular text-xs">
                      {days}d ({getAgingBucket(days)})
                    </span>
                  );
                },
              },
              {
                key: 'gross',
                header: 'Gross (BDT)',
                align: 'right',
                sortValue: (b) => b.grossBdt,
                render: (b) => (
                  <span className="font-mono-tabular text-xs">{formatCurrencyBdt(b.grossBdt, 0)}</span>
                ),
              },
              {
                key: 'withholding',
                header: 'VDS+TDS (BDT)',
                align: 'right',
                sortValue: (b) => b.vdsBdt + b.tdsBdt,
                render: (b) => (
                  <span className="font-mono-tabular text-xs text-[#9E1B32]">
                    {formatCurrencyBdt(b.vdsBdt + b.tdsBdt, 0)}
                  </span>
                ),
              },
              {
                key: 'netPayable',
                header: 'Net Payable',
                align: 'right',
                sortValue: (b) => b.netPayableBdt,
                render: (b) => (
                  <span className="font-mono-tabular text-xs font-semibold">
                    {formatCurrencyBdt(b.netPayableBdt, 0)}
                  </span>
                ),
              },
              {
                key: 'outstanding',
                header: 'Outstanding',
                align: 'right',
                sortValue: (b) => Math.max(0, b.netPayableBdt - (b.amountPaidBdt || 0)),
                render: (b) => (
                  <span className="font-mono-tabular text-xs font-bold">
                    {formatCurrencyBdt(Math.max(0, b.netPayableBdt - (b.amountPaidBdt || 0)), 0)}
                  </span>
                ),
              },
              {
                key: 'stage',
                header: 'Stage',
                sortValue: (b) => b.stage,
                render: (b) => <span className="text-xs">{b.stage}</span>,
              },
            ]}
          />
        </div>
      )}

      {/* Category 4B: Customer AR & PI Profitability */}
      {category === 'ar-profit' && (
        <ArrangeableBlockGrid
          layoutId="reports:ar-profit-sections"
          gridClassName="space-y-2"
          items={[
            {
              key: 'piProfitability',
              title: 'PI Gross Margin & Profitability Report',
              render: () => (
                <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">PI Gross Margin & Profitability Report</h3>
                      <p className="text-xs text-[#64748B]">Uses immutable PI snapshot selling vs purchase costs across all line items</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleExport(
                          'PI_Profitability_Report',
                          'PI Profitability',
                          filteredPIs.map((pi) => {
                            const costUsd = pi.lines.reduce(
                              (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                              0
                            );
                            const marginUsd = pi.grandTotalAmountUsd - costUsd;
                            return {
                              'PI Number': pi.piNumber,
                              Customer: pi.customerName,
                              Retailer: pi.retailer,
                              'Selling Total (USD)': Number(pi.grandTotalAmountUsd.toFixed(2)),
                              'Purchase Cost (USD)': Number(costUsd.toFixed(2)),
                              'Gross Margin (USD)': Number(marginUsd.toFixed(2)),
                              'Margin %':
                                pi.grandTotalAmountUsd > 0
                                  ? Number(((marginUsd / pi.grandTotalAmountUsd) * 100).toFixed(2))
                                  : 0,
                              Status: pi.status,
                            };
                          })
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export Profitability (.xlsx)</span>
                    </button>
                  </div>
                  <DataTable
                    compact
                    tableId="reports-pi-profitability"
                    data={filteredPIs}
                    rowKey={(pi) => pi.id}
                    searchPlaceholder="Search PI #, customer, retailer..."
                    searchFilter={(pi, q) =>
                      `${pi.piNumber} ${pi.customerName} ${pi.retailer}`.toLowerCase().includes(q)
                    }
                    columns={[
                      {
                        key: 'piNumber',
                        header: 'PI Number',
                        sortValue: (pi) => pi.piNumber,
                        render: (pi) => (
                          <span className="font-mono-tabular text-xs font-bold text-[#9E1B32]">
                            {pi.piNumber}
                          </span>
                        ),
                      },
                      {
                        key: 'customer',
                        header: 'Customer / Retailer',
                        sortValue: (pi) => pi.customerName,
                        render: (pi) => (
                          <span className="text-xs">
                            {pi.customerName} ({pi.retailer})
                          </span>
                        ),
                      },
                      {
                        key: 'selling',
                        header: 'Selling (USD)',
                        align: 'right',
                        sortValue: (pi) => pi.grandTotalAmountUsd,
                        render: (pi) => (
                          <span className="font-mono-tabular text-xs">
                            {formatCurrencyUsd(pi.grandTotalAmountUsd)}
                          </span>
                        ),
                      },
                      {
                        key: 'cost',
                        header: 'Buy Cost (USD)',
                        align: 'right',
                        sortValue: (pi) =>
                          pi.lines.reduce(
                            (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                            0
                          ),
                        render: (pi) => {
                          const costUsd = pi.lines.reduce(
                            (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                            0
                          );
                          return (
                            <span className="font-mono-tabular text-xs text-[#64748B]">
                              {formatCurrencyUsd(costUsd)}
                            </span>
                          );
                        },
                      },
                      {
                        key: 'margin',
                        header: 'Margin (USD)',
                        align: 'right',
                        sortValue: (pi) => {
                          const costUsd = pi.lines.reduce(
                            (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                            0
                          );
                          return pi.grandTotalAmountUsd - costUsd;
                        },
                        render: (pi) => {
                          const costUsd = pi.lines.reduce(
                            (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                            0
                          );
                          return (
                            <span className="font-mono-tabular text-xs font-bold text-[#065F46]">
                              {formatCurrencyUsd(pi.grandTotalAmountUsd - costUsd)}
                            </span>
                          );
                        },
                      },
                      {
                        key: 'marginPct',
                        header: 'Margin %',
                        align: 'right',
                        sortValue: (pi) => {
                          const costUsd = pi.lines.reduce(
                            (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                            0
                          );
                          const marginUsd = pi.grandTotalAmountUsd - costUsd;
                          return pi.grandTotalAmountUsd > 0
                            ? (marginUsd / pi.grandTotalAmountUsd) * 100
                            : 0;
                        },
                        render: (pi) => {
                          const costUsd = pi.lines.reduce(
                            (s, l) => s + l.qty * (l.purchasePriceUsd || l.unitPriceUsd * 0.65),
                            0
                          );
                          const marginUsd = pi.grandTotalAmountUsd - costUsd;
                          const marginPct =
                            pi.grandTotalAmountUsd > 0
                              ? (marginUsd / pi.grandTotalAmountUsd) * 100
                              : 0;
                          return (
                            <span className="font-mono-tabular text-xs font-semibold">
                              {marginPct.toFixed(1)}%
                            </span>
                          );
                        },
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'arAging',
              title: 'Customer Receivable Aging Summary',
              render: () => (
                <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">Customer Receivable Aging & Supplier Price Comparison</h3>
                      <p className="text-xs text-[#64748B]">Live AR outstanding summary per customer</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleExport(
                          'Customer_AR_Aging',
                          'AR Aging',
                          computeCustomerReceivablesSummary(
                            state.customerInvoices,
                            state.customerReceipts,
                            '2026-11-14'
                          ).map((r) => ({
                            Customer: r.customerName,
                            'Invoiced (USD)': r.totalInvoicedUsd,
                            'Collected (USD)': r.totalCollectedUsd,
                            'Outstanding (USD)': r.outstandingUsd,
                            'Overdue (USD)': r.overdueUsd,
                            'Advance Credit (USD)': r.unallocatedCreditUsd,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export AR Aging (.xlsx)</span>
                    </button>
                  </div>
                  <DataTable
                    compact
                    tableId="reports-ar-aging"
                    data={computeCustomerReceivablesSummary(
                      state.customerInvoices,
                      state.customerReceipts,
                      '2026-11-14'
                    )}
                    rowKey={(row) => row.customerName}
                    searchPlaceholder="Search customer..."
                    searchFilter={(row, q) => row.customerName.toLowerCase().includes(q)}
                    columns={[
                      {
                        key: 'customerName',
                        header: 'Customer',
                        sortValue: (row) => row.customerName,
                        render: (row) => (
                          <span className="text-xs font-semibold">{row.customerName}</span>
                        ),
                      },
                      {
                        key: 'invoiced',
                        header: 'Invoiced ($)',
                        align: 'right',
                        sortValue: (row) => row.totalInvoicedUsd,
                        render: (row) => (
                          <span className="font-mono-tabular text-xs">
                            {formatCurrencyUsd(row.totalInvoicedUsd)}
                          </span>
                        ),
                      },
                      {
                        key: 'collected',
                        header: 'Collected ($)',
                        align: 'right',
                        sortValue: (row) => row.totalCollectedUsd,
                        render: (row) => (
                          <span className="font-mono-tabular text-xs text-[#065F46]">
                            {formatCurrencyUsd(row.totalCollectedUsd)}
                          </span>
                        ),
                      },
                      {
                        key: 'outstanding',
                        header: 'Outstanding ($)',
                        align: 'right',
                        sortValue: (row) => row.outstandingUsd,
                        render: (row) => (
                          <span className="font-mono-tabular text-xs font-bold text-[#92400E]">
                            {formatCurrencyUsd(row.outstandingUsd)}
                          </span>
                        ),
                      },
                      {
                        key: 'overdue',
                        header: 'Overdue ($)',
                        align: 'right',
                        sortValue: (row) => row.overdueUsd,
                        render: (row) => (
                          <span className="font-mono-tabular text-xs font-bold text-[#B91C1C]">
                            {formatCurrencyUsd(row.overdueUsd)}
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Category 5: Delivery */}
      {category === 'delivery' && (
        <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">4-Sheet Daily Delivery MIS & Vehicle Dispatch Report</h3>
              <p className="text-xs text-[#64748B]">
                Exports Daily Summary, Delivery Details, Customer Summary, and Vehicle Summary sheets
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                exportDailyDeliveryMisReport({
                  challans: filteredChallans,
                  fromDate,
                  toDate,
                  usdToBdtRate: state.settings.defaultUsdToBdtRate,
                });
                notify('Exported 4-sheet Daily Delivery MIS Excel workbook.', 'success');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Export 4-Sheet Delivery MIS (.xlsx)</span>
            </button>
          </div>
          <DataTable
            compact
            tableId="reports-delivery-mis"
            data={filteredChallans}
            rowKey={(c) => c.id}
            searchPlaceholder="Search challan, gate pass, customer, vehicle..."
            searchFilter={(c, q) =>
              `${c.challanNo} ${c.gatePassNo || ''} ${c.customerName} ${c.piNumber} ${c.vehicleNo} ${c.driverName}`
                .toLowerCase()
                .includes(q)
            }
            columns={[
              {
                key: 'challan',
                header: 'Challan / Gate Pass',
                sortValue: (c) => c.challanNo,
                render: (c) => (
                  <div className="font-mono-tabular text-xs">
                    <p className="font-bold text-[#9E1B32]">{c.challanNo}</p>
                    <p className="text-[10px] text-[#64748B]">{c.gatePassNo || '-'}</p>
                  </div>
                ),
              },
              {
                key: 'date',
                header: 'Date',
                sortValue: (c) => c.deliveryDate,
                render: (c) => (
                  <span className="font-mono-tabular text-xs">{formatDate(c.deliveryDate)}</span>
                ),
              },
              {
                key: 'customerPi',
                header: 'Customer & PI',
                sortValue: (c) => c.customerName,
                render: (c) => (
                  <div className="text-xs">
                    <p className="font-semibold">{c.customerName}</p>
                    <p className="text-[11px] font-mono-tabular text-[#64748B]">{c.piNumber}</p>
                  </div>
                ),
              },
              {
                key: 'vehicleDriver',
                header: 'Vehicle & Driver',
                sortValue: (c) => c.vehicleNo,
                render: (c) => (
                  <div className="text-xs">
                    <p className="font-mono-tabular font-semibold">{c.vehicleNo}</p>
                    <p className="text-[11px] text-[#64748B]">{c.driverName}</p>
                  </div>
                ),
              },
              {
                key: 'qty',
                header: 'Qty (Pcs)',
                align: 'right',
                sortValue: (c) => c.totalDispatchQty,
                render: (c) => (
                  <span className="font-mono-tabular text-xs font-semibold">
                    {formatNumber(c.totalDispatchQty)}
                  </span>
                ),
              },
              {
                key: 'valueBdt',
                header: 'Value (BDT)',
                align: 'right',
                sortValue: (c) => c.totalValueBdt,
                render: (c) => (
                  <span className="font-mono-tabular text-xs">
                    {formatCurrencyBdt(c.totalValueBdt, 0)}
                  </span>
                ),
              },
              {
                key: 'type',
                header: 'Type',
                sortValue: (c) => c.deliveryClassification,
                render: (c) => <span className="text-xs">{c.deliveryClassification}</span>,
              },
            ]}
          />
        </div>
      )}
    </div>
  );
};
