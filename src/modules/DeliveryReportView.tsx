import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Truck,
  Calendar,
  Printer,
  Download,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { MintSection } from '../components/ui/MintSection';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { DataTable, DataColumn } from '../components/ui/DataTable';
import { DateInput } from '../components/ui/DateInput';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
} from '../utils/calculations';
import { exportDailyDeliveryMisReport } from '../utils/excel';
import { getChallanTotalPacketQty } from '../utils/challanAuditGuard';
import { FILTER_CONTROL_CLS } from '../utils/uiStyles';
import { DeliveryChallan } from '../types/erp';

export const DeliveryReportView: React.FC = () => {
  const { state, notify } = useErp();

  const [reportFromDate, setReportFromDate] = useState('2026-11-01');
  const [reportToDate, setReportToDate] = useState('2026-11-14');

  const reportChallans = useMemo(() => {
    return state.deliveryChallans.filter((c) => {
      if (c.podStatus === 'Draft') return false;
      if (reportFromDate && c.deliveryDate < reportFromDate) return false;
      if (reportToDate && c.deliveryDate > reportToDate) return false;
      return true;
    });
  }, [state.deliveryChallans, reportFromDate, reportToDate]);

  const misSummary = useMemo(() => {
    const buyers = new Set(reportChallans.map((c) => c.retailer)).size;
    const pis = new Set(reportChallans.map((c) => c.piNumber)).size;
    const customers = new Set(reportChallans.map((c) => c.customerName)).size;
    const vans = new Set(reportChallans.map((c) => c.vehicleNo.trim().toUpperCase())).size;
    const volumePcs = reportChallans.reduce((s, c) => s + c.totalDispatchQty, 0);
    const valueUsd = reportChallans.reduce((s, c) => s + c.totalValueUsd, 0);
    const valueBdt = reportChallans.reduce((s, c) => s + c.totalValueBdt, 0);
    const fullCount = reportChallans.filter((c) => c.deliveryClassification === 'Full Delivery').length;
    const partCount = reportChallans.filter((c) => c.deliveryClassification === 'Part Delivery').length;
    return { buyers, pis, customers, vans, volumePcs, valueUsd, valueBdt, fullCount, partCount };
  }, [reportChallans]);

  const columns: DataColumn<DeliveryChallan>[] = [
    {
      key: 'challanNo',
      header: 'Challan / Gate Pass',
      sortValue: (r) => r.deliveryDate,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A]">{r.challanNo}</p>
          <p className="text-[10px] text-[#64748B] font-mono-tabular">{r.gatePassNo} · {formatDate(r.deliveryDate)}</p>
        </div>
      ),
    },
    {
      key: 'piCustomer',
      header: 'PI / Customer / Retailer',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.piNumber}</p>
          <p className="text-[10px] text-[#64748B]">{r.customerName} ({r.retailer})</p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle / Packets & Boxes',
      sortValue: (r) => r.vehicleNo,
      render: (r) => {
        const pkts = getChallanTotalPacketQty(r);
        const boxes = Math.max(0, Number(r.cartonCount) || 0);
        const packText = [
          boxes > 0 ? `Boxes: ${formatNumber(boxes)}` : '',
          pkts > 0 ? `Packets: ${formatNumber(pkts)}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <div>
            <p className="font-mono-tabular text-[#0F172A] font-medium">{r.vehicleNo}</p>
            <p className="text-[10px] text-[#64748B]">
              {packText || 'Packets: 0'} · Driver: {r.driverName || 'N/A'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'qtyValue',
      header: 'Dispatch Qty & Value',
      sortValue: (r) => r.totalDispatchQty,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A]">{formatNumber(r.totalDispatchQty)} Pcs</p>
          <p className="text-[10px] text-[#065F46] font-mono-tabular">
            {formatCurrencyUsd(r.totalValueUsd)} ({formatCurrencyBdt(r.totalValueBdt, 0)})
          </p>
        </div>
      ),
    },
    {
      key: 'statusPod',
      header: 'Status & POD',
      sortValue: (r) => r.podStatus || '',
      render: (r) => {
        const status = r.podStatus || 'Delivered (POD Confirmed)';
        return (
          <div className="space-y-0.5">
            <StatusBadge label={status} tone={getToneForStatus(status)} />
            <p className="text-[10px] text-[#64748B]">Classification: {r.deliveryClassification}</p>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0F172A] tracking-tight">Delivery Report & Dispatch MIS</h1>
          <p className="text-xs text-[#64748B]">Comprehensive daily delivery analytics, MIS export reports, and logistics tracking.</p>
        </div>
      </div>

      <ArrangeableBlockGrid
        layoutId="delivery-report:sections"
        gridClassName="space-y-3"
        items={[
          {
            key: 'dailyMis',
            title: 'Daily Delivery Report & Dispatch MIS',
            render: () => (
              <MintSection
                stepNumber="01"
                title="Daily Delivery Report & Dispatch MIS (.xlsx)"
                rightSlot={
                  <button
                    type="button"
                    onClick={() => {
                      exportDailyDeliveryMisReport({
                        challans: reportChallans,
                        fromDate: reportFromDate,
                        toDate: reportToDate,
                        usdToBdtRate: state.settings.defaultUsdToBdtRate,
                      });
                      notify(
                        `Downloaded 4-sheet Daily Delivery Report (${reportChallans.length} challans)`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#065F46] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>Daily Delivery Report (4-Sheet .xlsx)</span>
                  </button>
                }
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-end gap-3">
                    <ArrangeableFieldGrid
                      layoutId="delivery-report:mis-filters"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 gap-2"
                      items={[
                        {
                          key: 'fromDate',
                          label: 'Report From Date',
                          render: () => (
                            <DateInput
                              value={reportFromDate}
                              onChange={setReportFromDate}
                              className={FILTER_CONTROL_CLS}
                            />
                          ),
                        },
                        {
                          key: 'toDate',
                          label: 'Report To Date',
                          render: () => (
                            <DateInput
                              value={reportToDate}
                              onChange={setReportToDate}
                              className={FILTER_CONTROL_CLS}
                            />
                          ),
                        },
                      ]}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setReportFromDate('2026-11-14');
                        setReportToDate('2026-11-14');
                      }}
                      className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                    >
                      Today Only (14-11-2026)
                    </button>
                  </div>

                  <ArrangeableBlockGrid
                    layoutId="delivery-report:mis-kpis"
                    gridClassName="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2"
                    items={[
                      {
                        key: 'buyers',
                        title: 'Total Buyers',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Total Buyers
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0F172A]">
                              {misSummary.buyers}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'pis',
                        title: 'Total PIs',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Total PIs
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0F172A]">
                              {misSummary.pis}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'customers',
                        title: 'Customers',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Customers
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0F172A]">
                              {misSummary.customers}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'volume',
                        title: 'Volume (Pcs)',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Volume (Pcs)
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#9E1B32]">
                              {formatNumber(misSummary.volumePcs)}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'value',
                        title: 'Value (USD/BDT)',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Value (USD/BDT)
                            </p>
                            <p className="font-mono-tabular text-xs font-bold text-[#065F46]">
                              {formatCurrencyUsd(misSummary.valueUsd)}
                            </p>
                            <p className="font-mono-tabular text-[11px] text-[#475569]">
                              {formatCurrencyBdt(misSummary.valueBdt, 0)}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'fullPart',
                        title: 'Full vs Part',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Full vs Part
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0F172A]">
                              {misSummary.fullCount} / {misSummary.partCount}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'vans',
                        title: 'Total Vans',
                        render: () => (
                          <div className="rounded-lg bg-white border border-[#E2E8F0] p-2.5 h-full">
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                              Total Vans
                            </p>
                            <p className="font-mono-tabular text-base font-bold text-[#0F172A]">
                              {misSummary.vans}
                            </p>
                          </div>
                        ),
                      },
                    ]}
                  />

                  <div className="pt-2">
                    <DataTable
                      data={reportChallans}
                      columns={columns}
                      rowKey={(r) => r.id}
                      tableId="delivery-report"
                      searchPlaceholder="Search challan no, gate pass, vehicle no, PI number, customer..."
                      searchFilter={(r, q) =>
                        [
                          r.challanNo,
                          r.gatePassNo || '',
                          r.vehicleNo,
                          r.piNumber,
                          r.customerName,
                          r.retailer,
                        ]
                          .join(' ')
                          .toLowerCase()
                          .includes(q.toLowerCase())
                      }
                      emptyTitle="No delivery challans recorded"
                      emptyDescription="No challans match the selected date filter."
                    />
                  </div>
                </div>
              </MintSection>
            ),
          },
        ]}
      />
    </div>
  );
};
