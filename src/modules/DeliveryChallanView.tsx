import React, { useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Truck,
} from 'lucide-react';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { DeliveryChallan, DeliveryChallanLine, PODStatus, VehicleMaster } from '../types/erp';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatNumber,
  getAvailableStockForPILine,
  getNextChallanNumber,
  getPreviouslyDeliveredForPILine,
} from '../utils/calculations';
import { exportDailyDeliveryMisReport } from '../utils/excel';
import { PrintCartonSlipModal } from './PrintCartonSlipModal';
import { PrintChallanModal } from './PrintChallanModal';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { MintSection } from '../components/ui/MintSection';

type DispatchTab = 'challans' | 'fleet';

export const DeliveryChallanView: React.FC = () => {
  const {
    state,
    stockLedger,
    can,
    addDeliveryChallan,
    updateDeliveryPod,
    recordDeliveryReturn,
    deleteDeliveryChallan,
    upsertVehicle,
    deleteVehicle,
    notify,
  } = useErp();

  const [tab, setTab] = useState<DispatchTab>('challans');

  const [selectedPiId, setSelectedPiId] = useState('');
  const [challanNo, setChallanNo] = useState(() => getNextChallanNumber(state.deliveryChallans));
  const [gatePassNo, setGatePassNo] = useState(
    () => `GP/2026/${String(state.deliveryChallans.length + 101).padStart(4, '0')}`
  );
  const [deliveryDate, setDeliveryDate] = useState('2026-11-14');
  const gateExitTime = '14:30';
  const warehouseName = state.warehouses[0]?.name || 'Dhamrai Central Store';
  const [vehicleNo, setVehicleNo] = useState(state.vehicles[0]?.vehicleNumber || 'DM-MA-11-52-39');
  const [driverName, setDriverName] = useState(state.vehicles[0]?.driverName || '');
  const [driverPhone, setDriverPhone] = useState(state.vehicles[0]?.driverPhone || '');
  const [cartonCount, setCartonCount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [dispatchQtys, setDispatchQtys] = useState<Record<string, number>>({});
  const [packetQtys, setPacketQtys] = useState<Record<string, number>>({});

  // Vehicle Fleet form
  const [vForm, setVForm] = useState<Omit<VehicleMaster, 'id'>>({
    vehicleCode: `VEH-${String(state.vehicles.length + 1).padStart(2, '0')}`,
    vehicleNumber: '',
    vehicleType: 'Covered Van',
    driverName: '',
    driverPhone: '',
    capacityKg: 3000,
    ownershipType: 'Company Owned',
    status: 'Available',
  });



  const [printingChallan, setPrintingChallan] = useState<DeliveryChallan | null>(null);
  const [printingCartonSlip, setPrintingCartonSlip] = useState<DeliveryChallan | null>(null);

  // POD Confirmation Modal state
  const [podChallan, setPodChallan] = useState<DeliveryChallan | null>(null);
  const [podStatus, setPodStatus] = useState<PODStatus>('Delivered (POD Confirmed)');
  const [podDate, setPodDate] = useState('2026-11-14');
  const [podReceivedBy, setPodReceivedBy] = useState('');
  const [podRemarks, setPodRemarks] = useState('');

  // Delivery Return Modal state
  const [returnChallan, setReturnChallan] = useState<DeliveryChallan | null>(null);
  const [lineReturns, setLineReturns] = useState<Record<string, number>>({});
  const [returnRemarks, setReturnRemarks] = useState('');

  const dispatchablePIs = useMemo(() => {
    return state.customerPIs
      .filter(
        (pi) =>
          pi.status !== 'Draft' &&
          pi.status !== 'Rejected' &&
          pi.status !== 'Cancelled'
      )
      .map((pi) => {
        let totalDispatchableQty = 0;
        let readyLineCount = 0;
        for (const line of pi.lines) {
          const avail = getAvailableStockForPILine(
            stockLedger,
            pi.piNumber,
            line.productCodeErp
          );
          const prevDel = getPreviouslyDeliveredForPILine(
            state.deliveryChallans,
            pi.piNumber,
            line.id,
            line.productCodeErp
          );
          const remaining = Math.max(0, line.qty - prevDel);
          const lineDispatchable = Math.min(avail, remaining);
          if (lineDispatchable > 0) {
            readyLineCount += 1;
            totalDispatchableQty += lineDispatchable;
          }
        }
        return { pi, totalDispatchableQty, readyLineCount };
      })
      .filter((entry) => entry.totalDispatchableQty > 0);
  }, [state.customerPIs, stockLedger, state.deliveryChallans]);

  const selectedPI = useMemo(
    () => dispatchablePIs.find((e) => e.pi.id === selectedPiId)?.pi,
    [dispatchablePIs, selectedPiId]
  );

  const piLinesWithAvailability = useMemo(() => {
    if (!selectedPI) return [];
    return selectedPI.lines.map((line) => {
      const availableStockQty = getAvailableStockForPILine(
        stockLedger,
        selectedPI.piNumber,
        line.productCodeErp
      );
      const previouslyDeliveredQty = getPreviouslyDeliveredForPILine(
        state.deliveryChallans,
        selectedPI.piNumber,
        line.id,
        line.productCodeErp
      );
      const remainingOrderQty = Math.max(0, line.qty - previouslyDeliveredQty);
      return {
        ...line,
        availableStockQty,
        previouslyDeliveredQty,
        remainingOrderQty,
      };
    });
  }, [selectedPI, stockLedger, state.deliveryChallans]);

  const handleSelectPI = (piId: string) => {
    setSelectedPiId(piId);
    const pi = dispatchablePIs.find((e) => e.pi.id === piId)?.pi;
    if (!pi) {
      setDispatchQtys({});
      setPacketQtys({});
      return;
    }
    const init: Record<string, number> = {};
    for (const line of pi.lines) {
      const avail = getAvailableStockForPILine(stockLedger, pi.piNumber, line.productCodeErp);
      const prevDel = getPreviouslyDeliveredForPILine(
        state.deliveryChallans,
        pi.piNumber,
        line.id,
        line.productCodeErp
      );
      const remaining = Math.max(0, line.qty - prevDel);
      init[line.id] = Math.min(avail, remaining);
    }
    setDispatchQtys(init);
    setPacketQtys({});
  };

  const handleSelectVehicle = (vehNo: string) => {
    setVehicleNo(vehNo);
    const match = state.vehicles.find((v) => v.vehicleNumber === vehNo);
    if (match) {
      setDriverName(match.driverName);
      setDriverPhone(match.driverPhone);
    }
  };

  const handleSaveChallan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Post')) {
      notify('Current user role lacks Post permission for Delivery Challans.', 'error');
      return;
    }
    if (!selectedPI) {
      notify('Select a Customer PI first.', 'error');
      return;
    }
    if (
      selectedPI.status === 'Draft' ||
      selectedPI.status === 'Rejected' ||
      selectedPI.status === 'Cancelled'
    ) {
      notify(
        `Dispatch blocked: PI ${selectedPI.piNumber} is "${selectedPI.status}". Only approved/active PIs can be dispatched.`,
        'error'
      );
      return;
    }
    if (!challanNo.trim() || !vehicleNo.trim()) {
      notify('Challan No and Vehicle / Van No are required.', 'error');
      return;
    }

    const lines: DeliveryChallanLine[] = [];
    for (const row of piLinesWithAvailability) {
      const qty = dispatchQtys[row.id] || 0;
      if (qty <= 0) continue;
      if (qty > row.availableStockQty) {
        notify(
          `Cannot dispatch ${formatNumber(qty)} Pcs for ${row.productCode}: Only ${formatNumber(
            row.availableStockQty
          )} Pcs available in Store Stock.`,
          'error'
        );
        return;
      }
      if (qty > row.remainingOrderQty) {
        notify(
          `Over-delivery blocked for ${row.productCode}: Dispatch qty (${formatNumber(
            qty
          )}) exceeds remaining PI order balance (${formatNumber(row.remainingOrderQty)} Pcs).`,
          'error'
        );
        return;
      }

      const cumulativeDelivered = row.previouslyDeliveredQty + qty;
      const lineClassification =
        cumulativeDelivered >= row.qty ? ('Full Delivery' as const) : ('Part Delivery' as const);

      const pktQty = Math.max(0, Math.round(Number(packetQtys[row.id]) || 0));

      lines.push({
        piLineId: row.id,
        productCode: row.productCode,
        productCodeErp: row.productCodeErp,
        customerOrderRef: row.customerOrderRef || selectedPI.customerOrderRef || row.productCode,
        unit: row.unit || 'CM',
        description: row.description,
        color: row.color,
        sizeMark: row.sizeMark,
        piOrderQty: row.qty,
        previouslyDeliveredQty: row.previouslyDeliveredQty,
        dispatchQty: qty,
        packetQty: pktQty,
        unitPriceUsd: row.unitPriceUsd,
        lineValueUsd: qty * row.unitPriceUsd,
        lineClassification,
      });
    }

    if (lines.length === 0) {
      notify('Enter Dispatch Qty > 0 for at least one line with available stock.', 'error');
      return;
    }

    const totalDispatchQty = lines.reduce((s, l) => s + l.dispatchQty, 0);
    const sumPacketQty = lines.reduce((s, l) => s + (l.packetQty || 0), 0);
    const parsedCartonQty = Math.max(0, Math.round(Number(cartonCount) || 0));
    const effectivePacketQty = sumPacketQty > 0 ? sumPacketQty : 0;
    const effectiveCartonCount = sumPacketQty > 0 ? 0 : parsedCartonQty;
    const finalLines =
      effectivePacketQty > 0
        ? lines
        : lines.map((l) => ({ ...l, packetQty: 0 }));

    const totalValueUsd = finalLines.reduce((s, l) => s + l.lineValueUsd, 0);
    const totalValueBdt = totalValueUsd * state.settings.defaultUsdToBdtRate;

    const allLinesFull = selectedPI.lines.every((pl) => {
      const prev = getPreviouslyDeliveredForPILine(
        state.deliveryChallans,
        selectedPI.piNumber,
        pl.id,
        pl.productCodeErp
      );
      const curr = dispatchQtys[pl.id] || 0;
      return prev + curr >= pl.qty;
    });

    const existingPiChallansCount = state.deliveryChallans.filter(
      (c) => c.piNumber === selectedPI.piNumber
    ).length;

    const challan: DeliveryChallan = {
      id: `ch-${Date.now()}`,
      challanNo: challanNo.trim(),
      gatePassNo: gatePassNo.trim(),
      deliveryDate,
      gateExitTime,
      warehouseName,
      piId: selectedPI.id,
      piNumber: selectedPI.piNumber,
      retailer: selectedPI.retailer,
      customerName: selectedPI.customerName,
      deliveryToName: selectedPI.deliveryToName || selectedPI.customerName,
      customerBillingAddress: selectedPI.customerAddress,
      customerDeliveryAddress: selectedPI.customerDeliveryAddress || selectedPI.customerAddress,
      vehicleNo: vehicleNo.trim().toUpperCase(),
      driverName: driverName.trim(),
      driverPhone: driverPhone.trim(),
      cartonCount: effectiveCartonCount,
      totalPacketQty: effectivePacketQty,
      noOfDelivery: `D-${String(existingPiChallansCount + 1).padStart(2, '0')}`,
      productCategory: 'ACCESSORIES',
      remarks: remarks.trim(),
      lines: finalLines,
      totalDispatchQty,
      totalValueUsd,
      totalValueBdt,
      deliveryClassification: allLinesFull ? 'Full Delivery' : 'Part Delivery',
      createdAt: new Date().toISOString(),
    };

    addDeliveryChallan(challan);
    const pkgSummary =
      effectivePacketQty > 0
        ? ` · ${formatNumber(effectivePacketQty)} Pkts`
        : effectiveCartonCount > 0
        ? ` · ${formatNumber(effectiveCartonCount)} Ctn(s)`
        : '';
    notify(
      `Dispatched ${challan.challanNo} / ${challan.gatePassNo} (${formatNumber(totalDispatchQty)} Pcs${pkgSummary} · ${
        challan.deliveryClassification
      })`
    );

    setSelectedPiId('');
    setDispatchQtys({});
    setPacketQtys({});
    setCartonCount('');
    const nextList = [challan, ...state.deliveryChallans];
    setChallanNo(getNextChallanNumber(nextList));
    setGatePassNo(`GP/2026/${String(nextList.length + 101).padStart(4, '0')}`);
    setRemarks('');
  };

  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    if (!vForm.vehicleNumber.trim()) {
      notify('Vehicle Number is required.', 'error');
      return;
    }
    const veh: VehicleMaster = {
      ...vForm,
      id: `veh-${Date.now()}`,
      vehicleNumber: vForm.vehicleNumber.trim().toUpperCase(),
    };
    upsertVehicle(veh);
    notify(`Registered vehicle ${veh.vehicleNumber} into Logistics Fleet.`, 'success');
    setVForm({
      vehicleCode: `VEH-${String(state.vehicles.length + 2).padStart(2, '0')}`,
      vehicleNumber: '',
      vehicleType: 'Covered Van',
      driverName: '',
      driverPhone: '',
      capacityKg: 3000,
      ownershipType: 'Company Owned',
      status: 'Available',
    });
  };



  const columns: DataColumn<DeliveryChallan>[] = [
    {
      key: 'challanNo',
      header: 'Challan / Gate Pass',
      sortValue: (r) => r.deliveryDate,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.challanNo}</p>
          <p className="text-[11px] font-mono-tabular text-[#64748B]">
            {r.gatePassNo || '—'} · {r.deliveryDate} {r.gateExitTime || ''}
          </p>
        </div>
      ),
    },
    {
      key: 'piCustomer',
      header: 'PI / Customer / Retailer',
      sortValue: (r) => r.customerName,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.customerName}</p>
          <p className="text-[11px] text-[#64748B]">
            PI: <span className="font-mono-tabular font-semibold">{r.piNumber}</span> · {r.retailer}
          </p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle / Cartons / Packets',
      sortValue: (r) => r.vehicleNo,
      render: (r) => {
        const linePkts = r.lines.reduce((s, l) => s + (l.packetQty || 0), 0);
        const totalPkts = linePkts > 0 ? linePkts : r.totalPacketQty || 0;
        const pkgLabel =
          totalPkts > 0
            ? `${formatNumber(totalPkts)} Pkts`
            : r.cartonCount > 0
            ? `${formatNumber(r.cartonCount)} Ctns`
            : '';
        return (
          <div>
            <p className="font-mono-tabular text-xs font-bold text-[#0F172A]">{r.vehicleNo}</p>
            <p className="text-[11px] text-[#64748B]">
              {pkgLabel ? `${pkgLabel} · ` : ''}
              {r.driverName || 'Fleet Van'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'qty',
      header: 'Dispatch Qty & Value',
      align: 'right',
      sortValue: (r) => r.totalDispatchQty,
      render: (r) => (
        <div className="tabular-nums">
          <p className="font-mono-tabular text-xs font-bold text-[#0F172A]">
            {formatNumber(r.totalDispatchQty)} Pcs
          </p>
          <p className="text-[11px] text-[#065F46] font-semibold">
            {formatCurrencyUsd(r.totalValueUsd)} · {formatCurrencyBdt(r.totalValueBdt, 0)}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Status & POD',
      sortValue: (r) => r.deliveryClassification,
      render: (r) => {
        const pod = r.podStatus || 'Dispatched';
        const returnedTotal = r.lines.reduce((s, l) => s + (l.returnedQty || 0), 0);
        return (
          <div className="space-y-1">
            <StatusBadge
              label={r.deliveryClassification}
              tone={getToneForStatus(r.deliveryClassification)}
            />
            <div>
              <StatusBadge
                label={pod}
                tone={
                  pod === 'Delivered (POD Confirmed)'
                    ? 'success'
                    : pod === 'Returned'
                    ? 'danger'
                    : 'indigo'
                }
              />
            </div>
            {returnedTotal > 0 && (
              <p className="text-[10px] font-mono-tabular font-semibold text-[#B91C1C]">
                Returned: {formatNumber(returnedTotal)} Pcs
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'POD, Return & Print',
      align: 'right',
      render: (r) => (
        <div className="inline-flex flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => {
              setPodChallan(r);
              setPodStatus(r.podStatus || 'Delivered (POD Confirmed)');
              setPodDate(r.podDate || '2026-11-14');
              setPodReceivedBy(r.podReceivedBy || '');
              setPodRemarks(r.podRemarks || '');
            }}
            className="inline-flex items-center gap-1 rounded-md bg-[#065F46] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#047857]"
            title="Update Proof of Delivery (POD)"
          >
            <CheckCircle2 className="h-3 w-3" />
            <span>POD</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setReturnChallan(r);
              const init: Record<string, number> = {};
              r.lines.forEach((l) => {
                init[l.piLineId || l.productCodeErp] = 0;
              });
              setLineReturns(init);
              setReturnRemarks('');
            }}
            className="inline-flex items-center gap-1 rounded-md bg-[#F9EBEE] border border-[#F3C5CD] px-2 py-1 text-[11px] font-semibold text-[#881337] hover:bg-[#F3C5CD]/40"
            title="Log Delivery Return to Store"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Return</span>
          </button>
          <button
            type="button"
            onClick={() => setPrintingChallan(r)}
            className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#7D1527]"
            title="Print Gate Pass / Delivery Challan"
          >
            <Printer className="h-3 w-3" />
            <span>Gate Pass</span>
          </button>
          <button
            type="button"
            onClick={() => setPrintingCartonSlip(r)}
            className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#334155]"
            title="Print Carton Address Slip"
          >
            <Box className="h-3 w-3" />
            <span>Carton</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!can('Delete Draft')) {
                notify('Permission denied.', 'error');
                return;
              }
              deleteDeliveryChallan(r.id);
              notify(`Deleted Challan ${r.challanNo} and restored stock`, 'info');
            }}
            className="p-1 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
            title="Delete Challan"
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
      <div className="flex flex-wrap items-center justify-end gap-3">

        <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-[#E5E7EB]">
          <button
            type="button"
            onClick={() => setTab('challans')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              tab === 'challans' ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
            }`}
          >
            Challans & Daily MIS
          </button>
          <button
            type="button"
            onClick={() => setTab('fleet')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              tab === 'fleet' ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
            }`}
          >
            Vehicle & Logistics Register ({state.vehicles.length})
          </button>
        </div>
      </div>

      {tab === 'challans' && (
        <ArrangeableBlockGrid
          layoutId="delivery-challan:sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'createChallan',
              title: 'Section 01 — Create Delivery Challan & Gate Pass',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title={`Create Delivery Challan & Gate Pass (${challanNo} · ${gatePassNo})`}
                >
                  <form onSubmit={handleSaveChallan} className="space-y-2">
                    <ArrangeableFieldGrid
                      layoutId="delivery-challan:header-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 lg:gap-2 items-end"
                      items={[
                        {
                          key: 'selectedPi',
                          label: `Select Customer PI (${dispatchablePIs.length} In Stock) *`,
                          className: 'sm:col-span-2 lg:col-span-3',
                          render: () => (
                            <select
                              value={selectedPI ? selectedPiId : ''}
                              onChange={(e) => handleSelectPI(e.target.value)}
                              className={`${inputCls} min-w-0 !px-2`}
                            >
                              <option value="">
                                {dispatchablePIs.length > 0
                                  ? '-- Choose Received PI in Stock --'
                                  : '-- No Received Goods in Store Stock --'}
                              </option>
                              {dispatchablePIs.map(({ pi, totalDispatchableQty, readyLineCount }) => (
                                <option key={pi.id} value={pi.id}>
                                  {pi.piNumber} · {pi.customerName} ({pi.retailer} · {readyLineCount}/{pi.lines.length} SKU · Stock: {formatNumber(totalDispatchableQty)} Pcs)
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'challanGatePass',
                          label: 'Challan No *',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              required
                              value={challanNo}
                              onChange={(e) => setChallanNo(e.target.value)}
                              className={`${inputCls} min-w-0 !px-2 font-mono-tabular font-bold`}
                            />
                          ),
                        },
                        {
                          key: 'deliveryDate',
                          label: 'Delivery Date *',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="date"
                              required
                              value={deliveryDate}
                              onChange={(e) => setDeliveryDate(e.target.value)}
                              className={`${inputCls} min-w-0 !px-2`}
                            />
                          ),
                        },
                        {
                          key: 'vehicleNo',
                          label: 'Vehicle / Van No *',
                          className: 'lg:col-span-2',
                          render: () => (
                            <>
                              <input
                                type="text"
                                required
                                list="fleet-vehicles-list"
                                value={vehicleNo}
                                onChange={(e) => handleSelectVehicle(e.target.value)}
                                className={`${inputCls} min-w-0 !px-2 font-mono-tabular uppercase font-bold`}
                              />
                              <datalist id="fleet-vehicles-list">
                                {state.vehicles.map((v) => (
                                  <option key={v.id} value={v.vehicleNumber}>
                                    {v.vehicleType} — {v.driverName} ({v.status})
                                  </option>
                                ))}
                              </datalist>
                            </>
                          ),
                        },
                        {
                          key: 'cartonCount',
                          label: 'Cartons / Box',
                          className: 'lg:col-span-1',
                          render: () => (
                            <input
                              type="number"
                              min={0}
                              value={cartonCount}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCartonCount(val);
                                if ((Number(val) || 0) > 0) {
                                  setPacketQtys({});
                                }
                              }}
                              title="Enter total Cartons/Boxes (automatically clears per-line Packet Qty)"
                              className={`${inputCls} min-w-0 !px-2 font-mono-tabular`}
                            />
                          ),
                        },
                        {
                          key: 'remarks',
                          label: 'Dispatch Remarks',
                          className: 'sm:col-span-2 lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={remarks}
                              onChange={(e) => setRemarks(e.target.value)}
                              className={`${inputCls} min-w-0 !px-2`}
                            />
                          ),
                        },
                      ]}
                    />

                    {selectedPI && (
                      <div className="rounded-lg border border-[#A7F3D0] bg-white p-3.5 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs border-b border-[#E2E8F0] pb-2.5">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                              Billing Address
                            </span>
                            <span className="font-semibold text-[#0F172A]">
                              {selectedPI.customerName} — {selectedPI.customerAddress}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                              Delivery Address
                            </span>
                            <span className="font-semibold text-[#065F46]">
                              {selectedPI.customerDeliveryAddress || selectedPI.customerAddress}
                            </span>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD]">
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337]">
                                  Product Code-ERP
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  PI Order
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Prev Delivered
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  PI Balance
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Available Stock
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Dispatch Qty
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-right">
                                  Packet Qty
                                </th>
                                <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337] text-center">
                                  Classification
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F5F9]">
                              {piLinesWithAvailability.map((row) => {
                                const dQty = dispatchQtys[row.id] ?? 0;
                                const pQty = packetQtys[row.id] ?? 0;
                                const canDispatch =
                                  Math.min(row.availableStockQty, row.remainingOrderQty) > 0;
                                const exceedsLimit =
                                  dQty > row.availableStockQty || dQty > row.remainingOrderQty;
                                const willComplete = row.previouslyDeliveredQty + dQty >= row.qty;
                                return (
                                  <tr key={row.id}>
                                    <td className="px-2 py-2 text-xs">
                                      <p className="font-mono-tabular font-bold text-[#9E1B32]">
                                        {row.productCodeErp}
                                      </p>
                                      <p className="text-[11px] text-[#64748B]">
                                        {row.color} / {row.sizeMark}
                                      </p>
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-xs">
                                      {formatNumber(row.qty)}
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-xs text-[#64748B]">
                                      {formatNumber(row.previouslyDeliveredQty)}
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-xs font-semibold text-[#92400E]">
                                      {formatNumber(row.remainingOrderQty)}
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-xs font-bold text-[#065F46]">
                                      {formatNumber(row.availableStockQty)}
                                    </td>
                                    <td className="px-2 py-2 text-right">
                                      <input
                                        type="number"
                                        min={0}
                                        max={Math.min(row.availableStockQty, row.remainingOrderQty)}
                                        disabled={!canDispatch}
                                        value={dQty}
                                        onChange={(e) => {
                                          const nextQty = Math.max(0, Number(e.target.value) || 0);
                                          setDispatchQtys((prev) => ({
                                            ...prev,
                                            [row.id]: nextQty,
                                          }));
                                          if (nextQty <= 0) {
                                            setPacketQtys((prev) => ({ ...prev, [row.id]: 0 }));
                                          }
                                        }}
                                        className={`h-8 w-28 px-2 text-right text-xs font-mono-tabular rounded border ${
                                          !canDispatch
                                            ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                                            : exceedsLimit
                                            ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                                            : 'border-[#CBD5E1]'
                                        }`}
                                      />
                                    </td>
                                    <td className="px-2 py-2 text-right">
                                      <input
                                        type="number"
                                        min={0}
                                        disabled={!canDispatch || dQty <= 0}
                                        value={pQty || ''}
                                        onChange={(e) => {
                                          const nextPkt = Math.max(
                                            0,
                                            Math.round(Number(e.target.value) || 0)
                                          );
                                          setPacketQtys((prev) => ({
                                            ...prev,
                                            [row.id]: nextPkt,
                                          }));
                                          if (nextPkt > 0) {
                                            setCartonCount('');
                                          }
                                        }}
                                        title="Enter line Packet Qty (automatically clears top Cartons)"
                                        className={`h-8 w-20 px-2 text-right text-xs font-mono-tabular rounded border ${
                                          !canDispatch || dQty <= 0
                                            ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                                            : 'border-[#CBD5E1] bg-white text-[#0F172A]'
                                        }`}
                                      />
                                    </td>
                                    <td className="px-2 py-2 text-center">
                                      {dQty > 0 ? (
                                        <StatusBadge
                                          label={willComplete ? 'Full Delivery' : 'Part Delivery'}
                                          tone={willComplete ? 'success' : 'warning'}
                                        />
                                      ) : row.remainingOrderQty <= 0 ? (
                                        <StatusBadge label="Delivered" tone="success" />
                                      ) : row.availableStockQty <= 0 ? (
                                        <StatusBadge label="No Stock" tone="neutral" />
                                      ) : (
                                        <span className="text-[11px] text-[#94A3B8]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              {(() => {
                                const totalPcs = piLinesWithAvailability.reduce(
                                  (sum, r) => sum + (dispatchQtys[r.id] ?? 0),
                                  0
                                );
                                const totalPkts = piLinesWithAvailability.reduce(
                                  (sum, r) =>
                                    sum +
                                    ((dispatchQtys[r.id] ?? 0) > 0
                                      ? packetQtys[r.id] ?? 0
                                      : 0),
                                  0
                                );
                                const parsedCtns = Math.max(0, Math.round(Number(cartonCount) || 0));
                                return (
                                  <tr className="bg-[#F8FAFC] border-t border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                                    <td colSpan={5} className="px-2 py-2 text-right text-[11px] uppercase text-[#475569]">
                                      Challan Dispatch Total
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-[#9E1B32]">
                                      {formatNumber(totalPcs)} Pcs
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-[#065F46]">
                                      {totalPkts > 0 ? `${formatNumber(totalPkts)} Pkts` : '—'}
                                    </td>
                                    <td className="px-2 py-2 text-center text-[11px] font-mono-tabular text-[#065F46]">
                                      {totalPkts > 0
                                        ? 'Packet Mode'
                                        : parsedCtns > 0
                                        ? `${formatNumber(parsedCtns)} Ctn(s)`
                                        : '—'}
                                    </td>
                                  </tr>
                                );
                              })()}
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                      >
                        <Truck className="h-4 w-4" />
                        <span>Save Challan & Deduct Stock</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'challanTable',
              title: 'Section 02 — Issued Delivery Challans & Gate Passes',
              render: () => (
                <MintSection
                  stepNumber="02"
                  title="Issued Delivery Challans & Gate Passes"
                  subtitle={`${state.deliveryChallans.length} challans recorded`}
                >
                  <DataTable
                    tableId="delivery-challans"
                    data={state.deliveryChallans}
                    columns={columns}
                    rowKey={(r) => r.id}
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
                        .includes(q)
                    }
                  />
                </MintSection>
              ),
            },
          ]}
        />
      )}

      {tab === 'fleet' && (
        <ArrangeableBlockGrid
          layoutId="delivery-challan:fleet-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'fleetForm',
              title: 'Section 01 — Vehicle & Driver Registration Form',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title="Register Delivery Vehicle & Driver"
                  subtitle="Auto-populates driver phone and vehicle details on Delivery Challan & Gate Pass forms"
                >
                  <form onSubmit={handleSaveVehicle} className="space-y-3">
                    <ArrangeableFieldGrid
                      layoutId="delivery-challan:fleet-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                      items={[
                        {
                          key: 'codeReg',
                          label: 'Vehicle Code & Reg No *',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={vForm.vehicleCode}
                                onChange={(e) =>
                                  setVForm({ ...vForm, vehicleCode: e.target.value })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="text"
                                value={vForm.vehicleNumber}
                                onChange={(e) =>
                                  setVForm({ ...vForm, vehicleNumber: e.target.value })
                                }
                                className={`${inputCls} font-mono-tabular uppercase`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'typeCap',
                          label: 'Vehicle Type & Capacity (Kg)',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={vForm.vehicleType}
                                onChange={(e) =>
                                  setVForm({
                                    ...vForm,
                                    vehicleType: e.target.value as VehicleMaster['vehicleType'],
                                  })
                                }
                                className={inputCls}
                              >
                                <option value="Covered Van">Covered Van</option>
                                <option value="Pickup Truck">Pickup Truck</option>
                                <option value="Cargo Mini-Van">Cargo Mini-Van</option>
                              </select>
                              <input
                                type="number"
                                value={vForm.capacityKg}
                                onChange={(e) =>
                                  setVForm({ ...vForm, capacityKg: Number(e.target.value) })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'driver',
                          label: 'Driver Name & Phone',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={vForm.driverName}
                                onChange={(e) =>
                                  setVForm({ ...vForm, driverName: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
                                value={vForm.driverPhone}
                                onChange={(e) =>
                                  setVForm({ ...vForm, driverPhone: e.target.value })
                                }
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'ownership',
                          label: 'Ownership Type',
                          render: () => (
                            <select
                              value={vForm.ownershipType}
                              onChange={(e) =>
                                setVForm({
                                  ...vForm,
                                  ownershipType: e.target.value as VehicleMaster['ownershipType'],
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Company Owned">Company Owned</option>
                              <option value="3PL Contracted">3PL Contracted</option>
                            </select>
                          ),
                        },
                      ]}
                    />

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Van</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'fleetTable',
              title: 'Vehicle & Logistics Register Table',
              render: () => (
                <DataTable
                  tableId="fleet-vehicles"
                  data={state.vehicles}
                  rowKey={(v) => v.id}
                  searchPlaceholder="Search vehicle reg no, code, driver..."
                  searchFilter={(v, q) =>
                    `${v.vehicleCode} ${v.vehicleNumber} ${v.driverName} ${v.vehicleType}`
                      .toLowerCase()
                      .includes(q)
                  }
                  columns={
                    [
                      {
                        key: 'codeReg',
                        header: 'Code & Reg No',
                        sortValue: (v) => v.vehicleNumber,
                        render: (v) => (
                          <div className="font-mono-tabular">
                            <p className="font-bold text-[#9E1B32]">{v.vehicleNumber}</p>
                            <p className="text-[11px] text-[#64748B]">{v.vehicleCode}</p>
                          </div>
                        ),
                      },
                      {
                        key: 'typeOwnership',
                        header: 'Type & Ownership',
                        sortValue: (v) => v.vehicleType,
                        render: (v) => (
                          <div>
                            <p className="font-medium">{v.vehicleType}</p>
                            <p className="text-[11px] text-[#64748B]">{v.ownershipType}</p>
                          </div>
                        ),
                      },
                      {
                        key: 'driver',
                        header: 'Driver',
                        sortValue: (v) => v.driverName,
                        render: (v) => (
                          <div>
                            <p className="font-medium">{v.driverName}</p>
                            <p className="text-[11px] font-mono-tabular text-[#64748B]">
                              {v.driverPhone}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'capacity',
                        header: 'Capacity',
                        align: 'right',
                        sortValue: (v) => v.capacityKg,
                        render: (v) => (
                          <span className="font-mono-tabular">
                            {formatNumber(v.capacityKg)} Kg
                          </span>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        sortValue: (v) => v.status,
                        render: (v) => (
                          <StatusBadge label={v.status} tone={getToneForStatus(v.status)} />
                        ),
                      },
                      {
                        key: 'actions',
                        header: 'Actions',
                        align: 'right',
                        render: (v) => (
                          <button
                            type="button"
                            onClick={() => {
                              deleteVehicle(v.id);
                              notify(`Removed vehicle ${v.vehicleNumber}.`, 'info');
                            }}
                            className="p-1.5 rounded text-[#B91C1C] hover:bg-[#FEF2F2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ),
                      },
                    ] as DataColumn<VehicleMaster>[]
                  }
                />
              ),
            },
          ]}
        />
      )}

      <PrintChallanModal challan={printingChallan} onClose={() => setPrintingChallan(null)} />
      <PrintCartonSlipModal
        challan={printingCartonSlip}
        onClose={() => setPrintingCartonSlip(null)}
      />

      {/* Proof of Delivery (POD) Confirmation Modal */}
      <Modal
        open={Boolean(podChallan)}
        onClose={() => setPodChallan(null)}
        title={`Proof of Delivery (POD) — ${podChallan?.challanNo || ''}`}
        subtitle={`${podChallan?.customerName || ''} · ${podChallan?.piNumber || ''}`}
        maxWidthClass="max-w-lg"
      >
        {podChallan && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!can('Post') && !can('Edit')) {
                notify('Permission denied for POD update.', 'error');
                return;
              }
              updateDeliveryPod(podChallan.id, {
                podStatus,
                podDate,
                podReceivedBy: podReceivedBy.trim(),
                podRemarks: podRemarks.trim(),
              });
              notify(`Updated POD status for ${podChallan.challanNo} to ${podStatus}.`, 'success');
              setPodChallan(null);
            }}
            className="space-y-3.5 text-xs"
          >
            <div>
              <label className={labelCls}>POD Status</label>
              <select
                value={podStatus}
                onChange={(e) => setPodStatus(e.target.value as PODStatus)}
                className={inputCls}
              >
                <option value="Dispatched">Dispatched (In Transit)</option>
                <option value="Delivered (POD Confirmed)">Delivered (POD Confirmed)</option>
                <option value="Partial Return">Partial Return</option>
                <option value="Returned">Returned</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>POD Confirmation Date</label>
                <input
                  type="date"
                  value={podDate}
                  onChange={(e) => setPodDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Receiver Name</label>
                <input
                  type="text"
                  value={podReceivedBy}
                  onChange={(e) => setPodReceivedBy(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>POD Remarks</label>
              <input
                type="text"
                value={podRemarks}
                onChange={(e) => setPodRemarks(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPodChallan(null)}
                className="rounded-lg border border-[#CBD5E1] px-3.5 py-2 text-xs font-semibold text-[#334155]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
              >
                Save POD Confirmation
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delivery Return Modal */}
      <Modal
        open={Boolean(returnChallan)}
        onClose={() => setReturnChallan(null)}
        title={`Record Customer Delivery Return — ${returnChallan?.challanNo || ''}`}
        subtitle="Returned items automatically restore Store Inventory and open PI delivery balance"
        maxWidthClass="max-w-2xl"
      >
        {returnChallan && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!can('Post') && !can('Edit')) {
                notify('Permission denied for delivery returns.', 'error');
                return;
              }
              const totalRet = Object.values(lineReturns).reduce((s, n) => s + (Number(n) || 0), 0);
              if (totalRet <= 0) {
                notify('Enter Return Qty > 0 for at least one line item.', 'error');
                return;
              }
              for (const line of returnChallan.lines) {
                const key = line.piLineId || line.productCodeErp;
                const ret = lineReturns[key] || 0;
                if (ret > line.dispatchQty) {
                  notify(
                    `Return qty (${ret}) cannot exceed dispatched qty (${line.dispatchQty}) for ${line.productCode}.`,
                    'error'
                  );
                  return;
                }
              }
              recordDeliveryReturn(returnChallan.id, lineReturns, returnRemarks);
              notify(
                `Logged delivery return (${formatNumber(totalRet)} Pcs) for ${returnChallan.challanNo} and restored inventory.`,
                'warning'
              );
              setReturnChallan(null);
            }}
            className="space-y-2 text-xs"
          >
            <table className="w-full text-left border-collapse border border-[#E2E8F0]">
              <thead>
                <tr className="bg-[#F9EBEE] text-[#881337] border-b border-[#F3C5CD]">
                  <th className="px-2.5 py-2">SKU</th>
                  <th className="px-2.5 py-2 text-right">Dispatched</th>
                  <th className="px-2.5 py-2 text-right">Return Qty (Pcs)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {returnChallan.lines.map((line) => {
                  const key = line.piLineId || line.productCodeErp;
                  const val = lineReturns[key] || 0;
                  return (
                    <tr key={key}>
                      <td className="px-2.5 py-2 font-mono-tabular">
                        <p className="font-bold text-[#9E1B32]">{line.productCodeErp}</p>
                        <p className="text-[11px] text-[#64748B] font-sans">{line.description}</p>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono-tabular">
                        {formatNumber(line.dispatchQty)}
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={line.dispatchQty}
                          value={val}
                          onChange={(e) =>
                            setLineReturns((prev) => ({
                              ...prev,
                              [key]: Math.max(0, Math.min(line.dispatchQty, Number(e.target.value) || 0)),
                            }))
                          }
                          className="h-8 w-24 px-2 text-right font-mono-tabular rounded border border-[#CBD5E1]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div>
              <label className={labelCls}>Return Reason / QC Remarks *</label>
              <input
                type="text"
                required
                value={returnRemarks}
                onChange={(e) => setReturnRemarks(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnChallan(null)}
                className="rounded-lg border border-[#CBD5E1] px-3.5 py-2 text-xs font-semibold text-[#334155]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
              >
                Post Return & Restore Stock
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
