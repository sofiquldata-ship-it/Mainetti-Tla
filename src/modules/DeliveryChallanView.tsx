import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  ChallanHistoryModal,
  FinalizeChallanPacketModal,
} from '../components/challan/ChallanActionModals';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { DateInput } from '../components/ui/DateInput';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { getFieldRule } from '../utils/fieldConfig';
import { DeliveryChallan, DeliveryChallanLine, VehicleMaster } from '../types/erp';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getAvailableStockForPILine,
  getNextChallanNumber,
  getPreviouslyDeliveredForPILine,
  isCustomerPiApproved,
} from '../utils/calculations';
import { getChallanTotalPacketQty, isDraftChallan } from '../utils/challanAuditGuard';
import { getTodayIsoDate } from '../utils/challanCollectionPlan';
import { ChallanCopyMode } from '../utils/challanDocument';
import {
  completeCsRequestsAndNotifyRequesters,
  CsServiceRequest,
  loadCsServiceRequests,
  updateCsServiceRequestStatus,
} from '../utils/csRequestsStore';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import { PrintChallanModal } from './PrintChallanModal';

type DispatchTab = 'challans' | 'fleet';
type SummaryStageFilter = 'all' | 'draft' | 'final';

export const DeliveryChallanView: React.FC = () => {
  const {
    state,
    currentUser,
    stockLedger,
    can,
    addDeliveryChallan,
    updateDeliveryChallan,
    finalizeDeliveryChallan,
    recordDeliveryReturn,
    deleteDeliveryChallan,
    upsertVehicle,
    deleteVehicle,
    notify,
  } = useErp();

  const [tab, setTab] = useState<DispatchTab>('challans');
  const [stageFilter, setStageFilter] = useState<SummaryStageFilter>('all');

  const challanPrefixRaw = (state.settings.documentNumbers?.challanPrefix || 'CH').trim();
  const resolvedChallanPrefix = /[-/]$/.test(challanPrefixRaw)
    ? challanPrefixRaw
    : `${challanPrefixRaw}-`;
  const gpPrefixRaw = (state.settings.documentNumbers?.gatePassPrefix || 'GP').trim();
  const gpFy = (state.settings.documentNumbers?.financialYear || String(new Date().getFullYear())).trim();
  const buildGatePassNo = (listLen: number) =>
    `${gpPrefixRaw}/${gpFy}/${String(listLen + 101).padStart(4, '0')}`;

  // Form / Edit state
  const [editingChallanId, setEditingChallanId] = useState<string | null>(null);
  const [selectedPiId, setSelectedPiId] = useState('');
  const [challanNo, setChallanNo] = useState(() =>
    getNextChallanNumber(state.deliveryChallans, resolvedChallanPrefix)
  );
  const [gatePassNo, setGatePassNo] = useState(() => buildGatePassNo(state.deliveryChallans.length));
  const [deliveryDate, setDeliveryDate] = useState(() => getTodayIsoDate());
  const gateExitTime = '14:30';
  const warehouseName =
    state.warehouses[0]?.name || state.settings.dhamraiStoreAddress || 'Central Store';
  const [vehicleNo, setVehicleNo] = useState(state.vehicles[0]?.vehicleNumber || 'DM-MA-11-52-39');
  const [driverName, setDriverName] = useState(state.vehicles[0]?.driverName || '');
  const [driverPhone, setDriverPhone] = useState(state.vehicles[0]?.driverPhone || '');
  const [cartonCount, setCartonCount] = useState<number>(0);
  const [remarks, setRemarks] = useState('');
  const [dispatchQtys, setDispatchQtys] = useState<Record<string, number>>({});
  const [packetQtys, setPacketQtys] = useState<Record<string, number>>({});

  const challanNoInputRef = useRef<HTMLInputElement>(null);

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

  const [newVehicleModalOpen, setNewVehicleModalOpen] = useState(false);
  const [newVehForm, setNewVehForm] = useState<Omit<VehicleMaster, 'id'>>({
    vehicleCode: `VEH-${String(state.vehicles.length + 1).padStart(2, '0')}`,
    vehicleNumber: '',
    vehicleType: 'Covered Van',
    driverName: '',
    driverPhone: '',
    capacityKg: 3000,
    ownershipType: 'Company Owned',
    status: 'Available',
  });

  // Modals
  const [printTarget, setPrintTarget] = useState<{
    challan: DeliveryChallan;
    mode?: ChallanCopyMode;
  } | null>(null);
  const [finalizeTarget, setFinalizeTarget] = useState<DeliveryChallan | null>(null);
  const [historyTarget, setHistoryTarget] = useState<DeliveryChallan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeliveryChallan | null>(null);

  // Delivery Return Modal state
  const [returnChallan, setReturnChallan] = useState<DeliveryChallan | null>(null);
  const [lineReturns, setLineReturns] = useState<Record<string, number>>({});
  const [returnRemarks, setReturnRemarks] = useState('');

  const [csDispatchRequests, setCsDispatchRequests] = useState<CsServiceRequest[]>(() =>
    loadCsServiceRequests().filter(
      (r) => r.requestType === 'DISPATCH_REQUEST' && r.status === 'Pending'
    )
  );
  const [showCsDispatchTable, setShowCsDispatchTable] = useState<boolean>(true);

  React.useEffect(() => {
    const sync = () =>
      setCsDispatchRequests(
        loadCsServiceRequests().filter(
          (r) => r.requestType === 'DISPATCH_REQUEST' && r.status === 'Pending'
        )
      );
    window.addEventListener('erp-cs-requests-updated', sync);
    return () => window.removeEventListener('erp-cs-requests-updated', sync);
  }, []);

  const editingChallan = useMemo(
    () => (editingChallanId ? state.deliveryChallans.find((c) => c.id === editingChallanId) || null : null),
    [editingChallanId, state.deliveryChallans]
  );

  // Other challans excluding the one currently being edited (for accurate balance & stock checks)
  const otherChallans = useMemo(
    () =>
      editingChallanId
        ? state.deliveryChallans.filter((c) => c.id !== editingChallanId)
        : state.deliveryChallans,
    [editingChallanId, state.deliveryChallans]
  );

  const dispatchablePIs = useMemo(() => {
    return state.customerPIs
      .filter((pi) => isCustomerPiApproved(pi) && pi.status !== 'Cancelled')
      .map((pi) => {
        let totalDispatchableQty = 0;
        let totalRemainingOrderQty = 0;
        let readyLineCount = 0;
        for (const line of pi.lines) {
          const currentLedgerAvail = getAvailableStockForPILine(
            stockLedger,
            pi.piNumber,
            line.productCodeErp
          );
          const selfLine = editingChallan?.lines.find(
            (l) => l.piLineId === line.id || l.productCodeErp === line.productCodeErp
          );
          const selfNet = selfLine
            ? Math.max(0, selfLine.dispatchQty - (selfLine.returnedQty || 0))
            : 0;
          const avail = currentLedgerAvail + selfNet;
          const prevDel = getPreviouslyDeliveredForPILine(
            otherChallans,
            pi.piNumber,
            line.id,
            line.productCodeErp
          );
          const remaining = Math.max(0, line.qty - prevDel);
          totalRemainingOrderQty += remaining;
          const lineDispatchable = Math.min(avail, remaining);
          if (lineDispatchable > 0) {
            readyLineCount += 1;
            totalDispatchableQty += lineDispatchable;
          }
        }
        return { pi, totalDispatchableQty, totalRemainingOrderQty, readyLineCount };
      })
      .filter(
        (entry) =>
          entry.totalDispatchableQty > 0 ||
          (editingChallan &&
            (entry.pi.id === editingChallan.piId || entry.pi.piNumber === editingChallan.piNumber))
      )
      .sort((a, b) => (b.pi.piDate || '').localeCompare(a.pi.piDate || ''));
  }, [state.customerPIs, stockLedger, otherChallans, editingChallan]);

  const selectedPI = useMemo(() => {
    const fromDispatchable = dispatchablePIs.find((e) => e.pi.id === selectedPiId)?.pi;
    if (fromDispatchable) return fromDispatchable;
    if (editingChallan) {
      return state.customerPIs.find(
        (p) => p.id === editingChallan.piId || p.piNumber === editingChallan.piNumber
      );
    }
    return undefined;
  }, [dispatchablePIs, selectedPiId, editingChallan, state.customerPIs]);

  const piLinesWithAvailability = useMemo(() => {
    if (!selectedPI) return [];
    return selectedPI.lines.map((line) => {
      const currentLedgerAvail = getAvailableStockForPILine(
        stockLedger,
        selectedPI.piNumber,
        line.productCodeErp
      );
      const selfLine = editingChallan?.lines.find(
        (l) => l.piLineId === line.id || l.productCodeErp === line.productCodeErp
      );
      const selfNet = selfLine
        ? Math.max(0, selfLine.dispatchQty - (selfLine.returnedQty || 0))
        : 0;
      const availableStockQty = currentLedgerAvail + selfNet;
      const previouslyDeliveredQty = getPreviouslyDeliveredForPILine(
        otherChallans,
        selectedPI.piNumber,
        line.id,
        line.productCodeErp
      );
      const remainingOrderQty = Math.max(0, line.qty - previouslyDeliveredQty);
      const minReturnedQty = selfLine ? Math.max(0, selfLine.returnedQty || 0) : 0;
      return {
        ...line,
        availableStockQty,
        previouslyDeliveredQty,
        remainingOrderQty,
        minReturnedQty,
      };
    });
  }, [selectedPI, stockLedger, otherChallans, editingChallan]);

  const resetFormToNew = (challansList = state.deliveryChallans) => {
    setEditingChallanId(null);
    setSelectedPiId('');
    setDispatchQtys({});
    setPacketQtys({});
    setChallanNo(getNextChallanNumber(challansList, resolvedChallanPrefix));
    setGatePassNo(buildGatePassNo(challansList.length));
    setDeliveryDate(getTodayIsoDate());
    setVehicleNo(state.vehicles[0]?.vehicleNumber || 'DM-MA-11-52-39');
    setDriverName(state.vehicles[0]?.driverName || '');
    setDriverPhone(state.vehicles[0]?.driverPhone || '');
    setCartonCount(0);
    setRemarks('');
  };

  const handleStartEditChallan = (ch: DeliveryChallan) => {
    if (!can('Edit') && !can('Post')) {
      notify('Current user role lacks Edit permission for Delivery Challans.', 'error');
      return;
    }
    const matchedPi = state.customerPIs.find(
      (p) => p.id === ch.piId || p.piNumber === ch.piNumber
    );
    setEditingChallanId(ch.id);
    setSelectedPiId(matchedPi?.id || ch.piId);
    setChallanNo(ch.challanNo);
    setGatePassNo(ch.gatePassNo || buildGatePassNo(state.deliveryChallans.length));
    setDeliveryDate(ch.deliveryDate);
    setVehicleNo(ch.vehicleNo);
    setDriverName(ch.driverName || '');
    setDriverPhone(ch.driverPhone || '');
    setCartonCount(Math.max(0, Number(ch.cartonCount) || 0));
    setRemarks(ch.remarks || '');

    const initQty: Record<string, number> = {};
    const initPkt: Record<string, number> = {};
    if (matchedPi) {
      for (const pl of matchedPi.lines) {
        const matchLine = ch.lines.find(
          (cl) => cl.piLineId === pl.id || cl.productCodeErp === pl.productCodeErp
        );
        initQty[pl.id] = matchLine ? matchLine.dispatchQty : 0;
        initPkt[pl.id] = matchLine ? Number(matchLine.packetQty) || 0 : 0;
      }
    } else {
      for (const cl of ch.lines) {
        initQty[cl.piLineId] = cl.dispatchQty;
        initPkt[cl.piLineId] = Number(cl.packetQty) || 0;
      }
    }
    setDispatchQtys(initQty);
    setPacketQtys(initPkt);
    setTab('challans');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => challanNoInputRef.current?.focus(), 60);
  };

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

  const handleLoadCsDispatchRequest = (req: CsServiceRequest) => {
    setTab('challans');
    setEditingChallanId(null);
    setSelectedPiId(req.piId);
    if (req.targetDate) {
      setDeliveryDate(req.targetDate);
    }
    const noteParts = [
      req.remarks ? `CS Note: ${req.remarks}` : '',
      req.receiverContact
        ? `Receiver: ${req.receiverContact}${req.receiverPhone ? ` (${req.receiverPhone})` : ''}`
        : '',
      req.deliveryAddress ? `Address: ${req.deliveryAddress}` : '',
    ].filter(Boolean);
    setRemarks(noteParts.join(' | '));

    const pi = state.customerPIs.find((p) => p.id === req.piId);
    if (pi) {
      const init: Record<string, number> = {};
      for (const line of pi.lines) {
        const reqLine = req.lines.find(
          (rl) =>
            rl.piLineId === line.id ||
            rl.productCode.trim().toUpperCase() === line.productCode.trim().toUpperCase()
        );
        const avail = getAvailableStockForPILine(stockLedger, pi.piNumber, line.productCodeErp);
        const prevDel = getPreviouslyDeliveredForPILine(
          state.deliveryChallans,
          pi.piNumber,
          line.id,
          line.productCodeErp
        );
        const remaining = Math.max(0, line.qty - prevDel);
        const maxPossible = avail > 0 ? Math.min(avail, remaining) : remaining;
        init[line.id] = reqLine ? Math.min(maxPossible, reqLine.requestedQty) : maxPossible;
      }
      setDispatchQtys(init);
      setPacketQtys({});
    }
    notify(
      `Loaded CS Dispatch Request ${req.requestNo} (${req.piNumber}) into Delivery Challan form.`,
      'info'
    );
  };

  const handleSelectVehicle = (vehNo: string) => {
    setVehicleNo(vehNo);
    const match = state.vehicles.find((v) => v.vehicleNumber === vehNo);
    if (match) {
      setDriverName(match.driverName);
      setDriverPhone(match.driverPhone);
    }
  };

  const submitChallanForm = (mode: 'draft' | 'final' | 'keep') => {
    if (!can('Post') && !can('Edit')) {
      notify('Current user role lacks permission for Delivery Challans.', 'error');
      return;
    }
    if (!selectedPI) {
      notify('Select a Customer PI first.', 'error');
      return;
    }
    if (!isCustomerPiApproved(selectedPI)) {
      notify(
        `Dispatch blocked: PI ${selectedPI.piNumber} is "${selectedPI.status}". Only approved/active PIs can be dispatched.`,
        'error'
      );
      return;
    }
    const cleanChallanNo = challanNo.trim();
    const challanRule = getFieldRule(state.settings, 'delivery-challan:header-form:challanGatePass', true);
    const vehicleRule = getFieldRule(state.settings, 'delivery-challan:header-form:vehicleNo', true);
    if (
      (challanRule.mandatory && !challanRule.hidden && !cleanChallanNo) ||
      (vehicleRule.mandatory && !vehicleRule.hidden && !vehicleNo.trim())
    ) {
      notify('Challan No and Vehicle / Van No are required.', 'error');
      return;
    }

    const duplicateChallan = state.deliveryChallans.find(
      (c) =>
        c.id !== editingChallanId &&
        c.challanNo.trim().toUpperCase() === cleanChallanNo.toUpperCase()
    );
    if (duplicateChallan) {
      notify(`Challan No "${cleanChallanNo}" already exists.`, 'error');
      return;
    }

    const lines: DeliveryChallanLine[] = [];
    for (const row of piLinesWithAvailability) {
      const qty = dispatchQtys[row.id] || 0;
      if (qty <= 0) {
        if (row.minReturnedQty > 0) {
          notify(
            `Cannot zero out ${row.productCode}: ${formatNumber(row.minReturnedQty)} Pcs already recorded as returned.`,
            'error'
          );
          return;
        }
        continue;
      }
      if (qty < row.minReturnedQty) {
        notify(
          `Dispatch qty for ${row.productCode} cannot be less than returned qty (${formatNumber(
            row.minReturnedQty
          )} Pcs).`,
          'error'
        );
        return;
      }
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
          )}) exceeds remaining PI balance (${formatNumber(row.remainingOrderQty)} Pcs).`,
          'error'
        );
        return;
      }

      const existingLine = editingChallan?.lines.find(
        (cl) => cl.piLineId === row.id || cl.productCodeErp === row.productCodeErp
      );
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
        returnedQty: existingLine?.returnedQty,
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
    const totalPacketQty = lines.reduce((s, l) => s + (l.packetQty || 0), 0);
    const finalCartonCount = Math.max(0, Math.round(Number(cartonCount) || 0));

    const targetPodStatus =
      mode === 'draft'
        ? 'Draft'
        : mode === 'final'
        ? editingChallan?.podStatus && editingChallan.podStatus !== 'Draft'
          ? editingChallan.podStatus
          : 'Dispatched'
        : editingChallan?.podStatus || 'Draft';

    if (targetPodStatus !== 'Draft' && totalPacketQty <= 0 && finalCartonCount <= 0) {
      notify(
        'Enter Packet Qty or Total Carton / Box (> 0) before finalizing for Final Challan print, or save as Draft Copy first.',
        'error'
      );
      return;
    }

    const totalValueUsd = lines.reduce((s, l) => s + l.lineValueUsd, 0);
    const totalValueBdt = totalValueUsd * state.settings.defaultUsdToBdtRate;

    const allLinesFull = selectedPI.lines.every((pl) => {
      const prev = getPreviouslyDeliveredForPILine(
        otherChallans,
        selectedPI.piNumber,
        pl.id,
        pl.productCodeErp
      );
      const curr = dispatchQtys[pl.id] || 0;
      return prev + curr >= pl.qty;
    });

    if (editingChallan) {
      const updated: DeliveryChallan = {
        ...editingChallan,
        challanNo: cleanChallanNo,
        gatePassNo: gatePassNo.trim(),
        deliveryDate,
        gateExitTime,
        warehouseName,
        retailer: selectedPI.retailer,
        customerName: selectedPI.customerName,
        deliveryToName: selectedPI.deliveryToName || selectedPI.customerName,
        customerBillingAddress: selectedPI.customerAddress,
        customerDeliveryAddress: selectedPI.customerDeliveryAddress || selectedPI.customerAddress,
        vehicleNo: vehicleNo.trim().toUpperCase(),
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        cartonCount: finalCartonCount,
        totalPacketQty,
        remarks: remarks.trim(),
        lines,
        totalDispatchQty,
        totalValueUsd,
        totalValueBdt,
        deliveryClassification: allLinesFull ? 'Full Delivery' : 'Part Delivery',
        podStatus: targetPodStatus,
      };
      updateDeliveryChallan(updated);
      let notifiedMsg = '';
      if (mode === 'final') {
        const sentNotifs = completeCsRequestsAndNotifyRequesters({
          requestType: 'DISPATCH_REQUEST',
          piId: updated.piId,
          piNumber: updated.piNumber,
          docNo: updated.challanNo,
          completedQty: updated.totalDispatchQty,
          completedBy: currentUser.fullName,
          extraDetail:
            finalCartonCount > 0
              ? `${formatNumber(finalCartonCount)} Box`
              : `${formatNumber(totalPacketQty)} Pkts`,
        });
        if (sentNotifs.length > 0) {
          const requesters = Array.from(new Set(sentNotifs.map((n) => n.requestedBy))).join(', ');
          notifiedMsg = ` · Notified ${requesters}`;
        }
      }
      notify(
        mode === 'final'
          ? `Finalized ${updated.challanNo} (${
              finalCartonCount > 0
                ? `${formatNumber(finalCartonCount)} Box`
                : `${formatNumber(totalPacketQty)} Pkts`
            }) — ready for Final Challan print${notifiedMsg}.`
          : `Updated Delivery Challan ${updated.challanNo}.`,
        'success'
      );
      resetFormToNew();
      if (mode === 'final') {
        setPrintTarget({ challan: updated, mode: 'final' });
      }
      return;
    }

    const existingPiChallansCount = state.deliveryChallans.filter(
      (c) => c.piNumber === selectedPI.piNumber
    ).length;

    const challan: DeliveryChallan = {
      id: `ch-${Date.now()}`,
      challanNo: cleanChallanNo,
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
      cartonCount: finalCartonCount,
      totalPacketQty,
      noOfDelivery: `D-${String(existingPiChallansCount + 1).padStart(2, '0')}`,
      productCategory: 'ACCESSORIES',
      remarks: remarks.trim(),
      lines,
      totalDispatchQty,
      totalValueUsd,
      totalValueBdt,
      deliveryClassification: allLinesFull ? 'Full Delivery' : 'Part Delivery',
      podStatus: targetPodStatus,
      createdAt: new Date().toISOString(),
    };

    addDeliveryChallan(challan);
    let notifiedRequestersSuffix = '';
    if (challan.podStatus !== 'Draft') {
      const sentNotifs = completeCsRequestsAndNotifyRequesters({
        requestType: 'DISPATCH_REQUEST',
        piId: selectedPI.id,
        piNumber: selectedPI.piNumber,
        docNo: challan.challanNo,
        completedQty: totalDispatchQty,
        completedBy: currentUser.fullName,
        extraDetail:
          finalCartonCount > 0
            ? `${formatNumber(finalCartonCount)} Box`
            : `${formatNumber(totalPacketQty)} Pkts`,
      });
      if (sentNotifs.length > 0) {
        const requesters = Array.from(new Set(sentNotifs.map((n) => n.requestedBy))).join(', ');
        notifiedRequestersSuffix = ` · Notified ${requesters}`;
      }
    }
    notify(
      challan.podStatus === 'Draft'
        ? `Saved Draft Challan ${challan.challanNo} (${formatNumber(totalDispatchQty)} Pcs) — Draft Copy ready to print.`
        : `Finalized ${challan.challanNo} (${formatNumber(totalDispatchQty)} Pcs · ${
            finalCartonCount > 0
              ? `${formatNumber(finalCartonCount)} Box`
              : `${formatNumber(totalPacketQty)} Pkts`
          })${notifiedRequestersSuffix}.`,
      challan.podStatus === 'Draft' ? 'info' : 'success'
    );

    const nextList = [challan, ...state.deliveryChallans];
    resetFormToNew(nextList);
    setPrintTarget({
      challan,
      mode: challan.podStatus === 'Draft' ? 'draft' : 'final',
    });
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

  const stageCounts = useMemo(() => {
    let draft = 0;
    let finalCount = 0;
    for (const c of state.deliveryChallans) {
      if (isDraftChallan(c)) draft++;
      else finalCount++;
    }
    return { all: state.deliveryChallans.length, draft, final: finalCount };
  }, [state.deliveryChallans]);

  const filteredChallans = useMemo(() => {
    if (stageFilter === 'draft') return state.deliveryChallans.filter((c) => isDraftChallan(c));
    if (stageFilter === 'final') return state.deliveryChallans.filter((c) => !isDraftChallan(c));
    return state.deliveryChallans;
  }, [state.deliveryChallans, stageFilter]);

  const columns: DataColumn<DeliveryChallan>[] = [
    {
      key: 'challanNo',
      header: 'Challan / Date',
      sortValue: (r) => r.deliveryDate,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.challanNo}</p>
          <p className="text-[11px] font-mono-tabular text-[#64748B]">
            {r.gatePassNo || '—'} · {formatDate(r.deliveryDate)}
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
      header: 'Vehicle & Qty / Box',
      sortValue: (r) => r.vehicleNo,
      render: (r) => {
        const totalPkts = getChallanTotalPacketQty(r);
        const totalBoxes = Math.max(0, Number(r.cartonCount) || 0);
        const packLabel = [
          totalBoxes > 0 ? `${formatNumber(totalBoxes)} Box` : '',
          totalPkts > 0 ? `${formatNumber(totalPkts)} Pkts` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <div>
            <p className="font-mono-tabular text-xs font-bold text-[#0F172A]">{r.vehicleNo}</p>
            <p className="text-[11px] font-semibold text-[#065F46]">
              {packLabel || 'Packet / Box Pending'}
              {r.driverName ? (
                <span className="font-normal text-[#64748B]"> · {r.driverName}</span>
              ) : null}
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
      key: 'stage',
      header: 'Stage & Type',
      sortValue: (r) => (isDraftChallan(r) ? 'Draft' : 'Finalized'),
      render: (r) => {
        const isDraft = isDraftChallan(r);
        const returnedTotal = r.lines.reduce((s, l) => s + (l.returnedQty || 0), 0);
        return (
          <div className="space-y-1">
            <div>
              <StatusBadge
                label={isDraft ? 'Draft Copy' : 'Finalized'}
                tone={isDraft ? 'warning' : 'success'}
              />
            </div>
            <div>
              <StatusBadge
                label={r.deliveryClassification}
                tone={getToneForStatus(r.deliveryClassification)}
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
      header: 'Print, Edit & History',
      align: 'right',
      render: (r) => {
        const isDraft = isDraftChallan(r);
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1">
            {isDraft ? (
              <>
                <button
                  type="button"
                  onClick={() => setPrintTarget({ challan: r, mode: 'draft' })}
                  className="inline-flex items-center gap-1 rounded-md border border-[#F59E0B] bg-[#FFFBEB] px-2 py-1 text-[11px] font-semibold text-[#B45309] hover:bg-[#FEF3C7]"
                  title="Print Draft Copy"
                >
                  <Printer className="h-3 w-3" />
                  <span>Draft Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFinalizeTarget(r)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#059669] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#047857]"
                  title="Enter Packet Qty & Print Final Challan"
                >
                  <PackageCheck className="h-3 w-3" />
                  <span>Finalize</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setPrintTarget({ challan: r, mode: 'final' })}
                className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#7D1527]"
                title="Print Final Delivery Challan with Packet Qty"
              >
                <Printer className="h-3 w-3" />
                <span>Final Print</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleStartEditChallan(r)}
              className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
              title="Edit Delivery Challan"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryTarget(r)}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
              title="View Challan Change History"
            >
              <History className="h-3 w-3 text-[#64748B]" />
              <span>History</span>
            </button>

            {!isDraft && (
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
            )}

            <button
              type="button"
              onClick={() => {
                if (!can('Delete Draft')) {
                  notify('Permission denied.', 'error');
                  return;
                }
                setDeleteTarget(r);
              }}
              className="p-1 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
              title="Delete Challan"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  return (
    <div className="space-y-2.5">
      {csDispatchRequests.length > 0 && (
        <div className="rounded-lg border border-[#93C5FD] bg-[#EFF6FF] overflow-hidden shadow-2xs">
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#DBEAFE]/70 border-b border-[#BFDBFE]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-5 min-w-[20px] px-1 items-center justify-center rounded bg-[#1D4ED8] text-white text-[11px] font-extrabold font-mono-tabular shrink-0">
                {csDispatchRequests.length}
              </span>
              <h3 className="text-xs font-bold text-[#1E3A8A] truncate">
                Incoming CS Dispatch Requests
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowCsDispatchTable((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded border border-[#93C5FD] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF] shrink-0 cursor-pointer"
            >
              {showCsDispatchTable ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Show ({csDispatchRequests.length})</span>
                </>
              )}
            </button>
          </div>

          {showCsDispatchTable && (
            <div className="overflow-x-auto max-h-[185px] overflow-y-auto bg-white">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Req #</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Priority</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">PI No</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Customer</th>
                    <th className="px-2.5 py-1.5 text-right whitespace-nowrap">Req Qty</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Target Date</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Requested By</th>
                    <th className="px-2.5 py-1.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {csDispatchRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-[#EFF6FF]/40">
                      <td className="px-2.5 py-1.5 whitespace-nowrap font-mono-tabular font-bold text-[#1D4ED8]">
                        {req.requestNo}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                            req.priority === 'Urgent'
                              ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                              : 'bg-[#F1F5F9] text-[#334155]'
                          }`}
                        >
                          {req.priority}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap font-mono-tabular font-bold text-[#9E1B32]">
                        {req.piNumber}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-[#0F172A] font-medium max-w-[200px] truncate" title={req.customerName}>
                        {req.customerName}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-extrabold text-[#1D4ED8] whitespace-nowrap">
                        {formatNumber(req.totalRequestedQty)} Pcs
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap font-mono-tabular font-semibold text-[#0F172A]">
                        {formatDate(req.targetDate)}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-[#475569] max-w-[160px] truncate" title={req.requestedBy}>
                        {req.requestedBy}
                      </td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleLoadCsDispatchRequest(req)}
                            className="inline-flex items-center gap-1 rounded bg-[#1D4ED8] px-2 py-1 text-[10.5px] font-bold text-white hover:bg-[#1E40AF] cursor-pointer"
                            title="Load into Challan Form"
                          >
                            <Truck className="h-3 w-3" />
                            <span>Load</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateCsServiceRequestStatus(req.id, 'Completed');
                              notify(
                                `Marked CS Dispatch Request ${req.requestNo} as completed.`,
                                'success'
                              );
                            }}
                            className="rounded border border-[#CBD5E1] bg-white px-1.5 py-1 text-[10.5px] font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                            title="Mark Completed"
                          >
                            Done
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-[#E5E7EB]">
          <button
            type="button"
            onClick={() => setTab('challans')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              tab === 'challans' ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
            }`}
          >
            Delivery Challans
          </button>
          <button
            type="button"
            onClick={() => setTab('fleet')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              tab === 'fleet' ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
            }`}
          >
            Vehicle &amp; Logistics Register ({state.vehicles.length})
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
              title: editingChallan
                ? `Edit Delivery Challan — ${editingChallan.challanNo}`
                : 'Section 01 — Create Delivery Challan',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title={
                    editingChallan
                      ? `Edit Delivery Challan — ${editingChallan.challanNo} (${
                          isDraftChallan(editingChallan) ? 'Draft' : 'Finalized'
                        })`
                      : `Create Delivery Challan (${challanNo} · ${gatePassNo})`
                  }
                  rightSlot={
                    editingChallan ? (
                      <button
                        type="button"
                        onClick={() => resetFormToNew()}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Cancel Edit</span>
                      </button>
                    ) : undefined
                  }
                >
                  {editingChallan && (
                    <div className="mb-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5 text-xs text-[#1E3A8A]">
                      Editing <strong>{editingChallan.challanNo}</strong> · {editingChallan.customerName} · PI{' '}
                      <span className="font-mono-tabular font-bold">{editingChallan.piNumber}</span>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitChallanForm(editingChallan ? 'keep' : 'draft');
                    }}
                    className="space-y-2"
                  >
                    <ArrangeableFieldGrid
                      layoutId="delivery-challan:header-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 lg:gap-2 items-end"
                      items={[
                        {
                          key: 'selectedPi',
                          label: editingChallan
                            ? 'Customer PI (Locked)'
                            : `Select Customer PI (${dispatchablePIs.length} In Stock) *`,
                          className: 'sm:col-span-2 lg:col-span-3',
                          render: () => (
                            <select
                              disabled={Boolean(editingChallan)}
                              value={selectedPI ? selectedPI.id : ''}
                              onChange={(e) => handleSelectPI(e.target.value)}
                              className={`${inputCls} min-w-0 !px-2 ${
                                editingChallan ? 'bg-[#F8FAFC] cursor-not-allowed' : ''
                              }`}
                            >
                              <option value="">
                                {dispatchablePIs.length > 0
                                  ? '-- Choose Received PI in Stock --'
                                  : '-- No Received Goods in Store Stock --'}
                              </option>
                              {dispatchablePIs.map(
                                ({ pi, totalDispatchableQty }) => (
                                  <option key={pi.id} value={pi.id}>
                                    {pi.piNumber} · Stock: {formatNumber(totalDispatchableQty)} Pcs
                                  </option>
                                )
                              )}
                            </select>
                          ),
                        },
                        {
                          key: 'challanGatePass',
                          label: 'Challan No *',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              ref={challanNoInputRef}
                              type="text"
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
                            <DateInput
                              value={deliveryDate}
                              onChange={setDeliveryDate}
                              className={`${inputCls} min-w-0 !px-2`}
                            />
                          ),
                        },
                        {
                          key: 'vehicleNo',
                          label: 'Vehicle / Van No *',
                          extraLabelActions: (
                            <button
                              type="button"
                              onClick={() => setNewVehicleModalOpen(true)}
                              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
                              title="Add New Vehicle"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>New</span>
                            </button>
                          ),
                          className: 'lg:col-span-2',
                          render: () => (
                            <select
                              value={vehicleNo}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '__ADD_NEW__') {
                                  setNewVehicleModalOpen(true);
                                  return;
                                }
                                handleSelectVehicle(val);
                              }}
                              className={`${inputCls} min-w-0 !px-2 font-mono-tabular font-bold`}
                            >
                              <option value="" />
                              <option value="__ADD_NEW__">+ Add New Vehicle...</option>
                              {state.vehicles.map((v) => (
                                <option key={v.id} value={v.vehicleNumber}>
                                  {v.vehicleNumber}
                                </option>
                              ))}
                              {vehicleNo && !state.vehicles.some((v) => v.vehicleNumber === vehicleNo) && (
                                <option value={vehicleNo}>{vehicleNo}</option>
                              )}
                            </select>
                          ),
                        },
                        {
                          key: 'cartonCount',
                          label: 'Carton / Box',
                          className: 'lg:col-span-1',
                          render: () => (
                            <input
                              type="number"
                              min={0}
                              value={cartonCount || ''}
                              placeholder="0"
                              onChange={(e) =>
                                setCartonCount(Math.max(0, Math.round(Number(e.target.value) || 0)))
                              }
                              title="Enter Total Carton / Box count for the whole challan"
                              className={`${inputCls} min-w-0 !px-2 font-mono-tabular font-bold text-[#065F46]`}
                            />
                          ),
                        },
                        {
                          key: 'remarks',
                          label: 'Dispatch Remarks',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={remarks}
                              placeholder="Optional remarks..."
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

                        {(() => {
                          const inStockRows = piLinesWithAvailability.filter(
                            (r) =>
                              r.availableStockQty > 0 ||
                              (dispatchQtys[r.id] ?? 0) > 0 ||
                              r.minReturnedQty > 0
                          );
                          const hiddenZeroStockCount =
                            piLinesWithAvailability.length - inStockRows.length;
                          return (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-[#334155]">
                                  Showing <strong>{inStockRows.length}</strong> in-stock product(s)
                                  for dispatch
                                  {hiddenZeroStockCount > 0 && (
                                    <span className="text-[#64748B] font-normal">
                                      {' '}
                                      · {hiddenZeroStockCount} zero-stock item(s) hidden here (all{' '}
                                      {piLinesWithAvailability.length} PI products will appear on
                                      Challan Print &amp; PDF)
                                    </span>
                                  )}
                                </span>
                                <span className="rounded bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 font-mono-tabular font-bold text-[#065F46]">
                                  {inStockRows.length} / {piLinesWithAvailability.length} SKU In
                                  Stock
                                </span>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD]">
                                      <th className="px-2 py-2 text-[11px] font-bold uppercase text-[#881337]">
                                        PI Product Details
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
                                    {inStockRows.map((row) => {
                                      const dQty = dispatchQtys[row.id] ?? 0;
                                      const pQty = packetQtys[row.id] ?? 0;
                                      const canDispatch =
                                        Math.min(row.availableStockQty, row.remainingOrderQty) > 0;
                                      const exceedsLimit =
                                        dQty > row.availableStockQty ||
                                        dQty > row.remainingOrderQty ||
                                        dQty < row.minReturnedQty;
                                      const willComplete =
                                        row.previouslyDeliveredQty + dQty >= row.qty;
                                      return (
                                        <tr key={row.id} className="bg-white">
                                    <td className="px-2 py-2 text-xs">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-mono-tabular font-bold text-[#9E1B32]">
                                          {row.productCodeErp || row.productCode}
                                        </span>
                                        {row.customerOrderRef && (
                                          <span className="rounded bg-[#F1F5F9] border border-[#E2E8F0] px-1.5 py-0.2 text-[10px] font-mono-tabular font-semibold text-[#334155]">
                                            Ref: {row.customerOrderRef}
                                          </span>
                                        )}
                                      </div>
                                      {row.description && (
                                        <p className="text-[11px] text-[#334155] leading-snug mt-0.5">
                                          {row.description}
                                        </p>
                                      )}
                                      <p className="text-[10.5px] text-[#64748B]">
                                        {row.productCode && row.productCode !== row.productCodeErp
                                          ? `Code: ${row.productCode} · `
                                          : ''}
                                        Color: {row.color || '—'} · Size: {row.sizeMark || '—'}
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
                                    <td
                                      className={`px-2 py-2 text-right font-mono-tabular text-xs font-bold ${
                                        row.availableStockQty <= 0
                                          ? 'text-[#DC2626]'
                                          : 'text-[#065F46]'
                                      }`}
                                    >
                                      {formatNumber(row.availableStockQty)}
                                    </td>
                                    <td className="px-2 py-2 text-right">
                                      <input
                                        type="number"
                                        min={row.minReturnedQty}
                                        max={Math.min(row.availableStockQty, row.remainingOrderQty)}
                                        disabled={!canDispatch && dQty === 0}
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
                                          !canDispatch && dQty === 0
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
                                        disabled={dQty <= 0}
                                        value={pQty || ''}
                                        placeholder="0"
                                        onChange={(e) => {
                                          const nextPkt = Math.max(
                                            0,
                                            Math.round(Number(e.target.value) || 0)
                                          );
                                          setPacketQtys((prev) => ({
                                            ...prev,
                                            [row.id]: nextPkt,
                                          }));
                                        }}
                                        title="Enter Packet Qty (can be added now or later when finalizing)"
                                        className={`h-8 w-20 px-2 text-right text-xs font-mono-tabular rounded border ${
                                          dQty <= 0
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
                                return (
                                  <tr className="bg-[#F8FAFC] border-t border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                                    <td
                                      colSpan={5}
                                      className="px-2 py-2 text-right text-[11px] uppercase text-[#475569]"
                                    >
                                      Challan Dispatch Total
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-[#9E1B32]">
                                      {formatNumber(totalPcs)} Pcs
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono-tabular text-[#065F46]">
                                      {totalPkts > 0 ? `${formatNumber(totalPkts)} Pkts` : '0 Pkts'}
                                      {cartonCount > 0 ? ` · ${formatNumber(cartonCount)} Box` : ''}
                                    </td>
                                    <td className="px-2 py-2 text-center text-[11px] text-[#64748B]">
                                      {totalPkts > 0 || cartonCount > 0 ? 'Ready for Final' : 'Draft First'}
                                    </td>
                                  </tr>
                                );
                              })()}
                            </tfoot>
                          </table>
                        </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {editingChallan ? (
                        <>
                          <button
                            type="button"
                            onClick={() => resetFormToNew()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Cancel Edit</span>
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                          >
                            <Save className="h-3.5 w-3.5" />
                            <span>Save Changes</span>
                          </button>
                          {isDraftChallan(editingChallan) && (
                            <button
                              type="button"
                              onClick={() => submitChallanForm('final')}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Finalize &amp; Print Final Challan</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => submitChallanForm('final')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#059669] bg-white px-3.5 py-2 text-xs font-semibold text-[#065F46] hover:bg-[#ECFDF5]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Finalize &amp; Print Final Challan</span>
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                          >
                            <Truck className="h-4 w-4" />
                            <span>Save Draft &amp; Print Draft Copy</span>
                          </button>
                        </>
                      )}
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'challanTable',
              title: 'Section 02 — Challan Summary',
              render: () => (
                <MintSection
                  stepNumber="02"
                  title="Challan Summary"
                  subtitle={`${stageCounts.draft} Draft · ${stageCounts.final} Finalized`}
                  rightSlot={
                    <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-lg border border-[#CBD5E1]">
                      {(
                        [
                          { id: 'all', label: `All (${stageCounts.all})` },
                          { id: 'draft', label: `Draft (${stageCounts.draft})` },
                          { id: 'final', label: `Finalized (${stageCounts.final})` },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setStageFilter(t.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                            stageFilter === t.id
                              ? 'bg-[#9E1B32] text-white'
                              : 'text-[#475569] hover:bg-[#F1F5F9]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  }
                >
                  <DataTable
                    tableId="delivery-challans"
                    data={filteredChallans}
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

      {/* Print Draft Copy / Final Challan Modal */}
      <PrintChallanModal
        challan={printTarget?.challan || null}
        initialCopyMode={printTarget?.mode}
        onClose={() => setPrintTarget(null)}
        onRequestFinalize={(ch) => setFinalizeTarget(ch)}
      />

      {/* Finalize Draft Challan + Enter Packet Qty Modal */}
      <FinalizeChallanPacketModal
        challan={finalizeTarget}
        vehicles={state.vehicles}
        onClose={() => setFinalizeTarget(null)}
        onConfirmFinalize={({
          challanId,
          linePacketQtys,
          cartonCount: finCartonCount,
          deliveryDate: finDate,
          vehicleNo: finVeh,
          driverName: finDriver,
          driverPhone: finPhone,
          remarks: finRemarks,
          openPrintAfter,
        }) => {
          const res = finalizeDeliveryChallan(challanId, {
            linePacketQtys,
            cartonCount: finCartonCount,
            deliveryDate: finDate,
            vehicleNo: finVeh,
            driverName: finDriver,
            driverPhone: finPhone,
            remarks: finRemarks,
          });
          if (!res.ok || !res.data) {
            notify(res.error || 'Could not finalize Delivery Challan.', 'error');
            return;
          }
          const finSummary = [
            res.data.cartonCount > 0 ? `${formatNumber(res.data.cartonCount)} Carton/Box` : '',
            (res.data.totalPacketQty || 0) > 0
              ? `${formatNumber(res.data.totalPacketQty || 0)} Packet(s)`
              : '',
          ]
            .filter(Boolean)
            .join(' · ');

          const sentNotifs = completeCsRequestsAndNotifyRequesters({
            requestType: 'DISPATCH_REQUEST',
            piId: res.data.piId,
            piNumber: res.data.piNumber,
            docNo: res.data.challanNo,
            completedQty: res.data.totalDispatchQty,
            completedBy: currentUser.fullName,
            extraDetail: finSummary || undefined,
          });
          const notifiedSuffix =
            sentNotifs.length > 0
              ? ` · Notified ${Array.from(new Set(sentNotifs.map((n) => n.requestedBy))).join(
                  ', '
                )}`
              : '';

          notify(
            `Finalized ${res.data.challanNo} (${finSummary}). Ready to print Final Challan${notifiedSuffix}.`,
            'success'
          );
          setFinalizeTarget(null);
          if (openPrintAfter) {
            setPrintTarget({ challan: res.data, mode: 'final' });
          }
        }}
      />

      {/* Delivery Challan History Modal */}
      <ChallanHistoryModal
        challan={historyTarget}
        auditLogs={state.auditLogs}
        onClose={() => setHistoryTarget(null)}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete Delivery Challan — ${deleteTarget?.challanNo || ''}`}
        subtitle="This will remove the challan and restore store stock & PI balance."
        maxWidthClass="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            <p className="text-[#334155]">
              Are you sure you want to delete{' '}
              <strong>
                {deleteTarget.challanNo} ({deleteTarget.customerName})
              </strong>
              ?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#CBD5E1] px-3.5 py-2 text-xs font-semibold text-[#334155]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (editingChallanId === deleteTarget.id) {
                    resetFormToNew();
                  }
                  deleteDeliveryChallan(deleteTarget.id);
                  notify(`Deleted Challan ${deleteTarget.challanNo} and restored stock`, 'info');
                  setDeleteTarget(null);
                }}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
              >
                Confirm Delete
              </button>
            </div>
          </div>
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
                Post Return &amp; Restore Stock
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Add Vehicle Modal */}
      {newVehicleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4" />
                <h2 className="text-sm font-bold">Add New Fleet Vehicle / Van</h2>
              </div>
              <button
                type="button"
                onClick={() => setNewVehicleModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmedNum = newVehForm.vehicleNumber.trim().toUpperCase();
                if (!trimmedNum) {
                  notify('Vehicle Number is required.', 'error');
                  return;
                }
                const exists = state.vehicles.some(
                  (v) => v.vehicleNumber.trim().toUpperCase() === trimmedNum
                );
                if (exists) {
                  notify(`Vehicle "${trimmedNum}" already exists.`, 'error');
                  return;
                }

                const vehId = `veh-${Date.now()}`;
                const payload: VehicleMaster = {
                  ...newVehForm,
                  id: vehId,
                  vehicleNumber: trimmedNum,
                  vehicleCode: `VEH-${String(state.vehicles.length + 1).padStart(2, '0')}`,
                };
                upsertVehicle(payload);
                setVehicleNo(trimmedNum);
                setDriverName(payload.driverName);
                setDriverPhone(payload.driverPhone);
                notify(`Added and selected vehicle ${trimmedNum}.`, 'success');
                setNewVehicleModalOpen(false);
                setNewVehForm({
                  vehicleCode: `VEH-${String(state.vehicles.length + 2).padStart(2, '0')}`,
                  vehicleNumber: '',
                  vehicleType: 'Covered Van',
                  driverName: '',
                  driverPhone: '',
                  capacityKg: 3000,
                  ownershipType: 'Company Owned',
                  status: 'Available',
                });
              }}
              className="p-5 space-y-3.5 text-xs"
            >
              <div>
                <label className={labelCls}>Vehicle Number / Plate *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. DM-HA-11-9988"
                  value={newVehForm.vehicleNumber}
                  onChange={(e) => setNewVehForm({ ...newVehForm, vehicleNumber: e.target.value })}
                  className={`${inputCls} uppercase font-mono-tabular font-bold`}
                />
              </div>
              <div>
                <label className={labelCls}>Vehicle Type</label>
                <select
                  value={newVehForm.vehicleType}
                  onChange={(e) =>
                    setNewVehForm({
                      ...newVehForm,
                      vehicleType: e.target.value as VehicleMaster['vehicleType'],
                    })
                  }
                  className={inputCls}
                >
                  <option value="Covered Van">Covered Van</option>
                  <option value="Pickup Truck">Pickup Truck</option>
                  <option value="Cargo Mini-Van">Cargo Mini-Van</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Driver Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Md. Rahim"
                    value={newVehForm.driverName}
                    onChange={(e) => setNewVehForm({ ...newVehForm, driverName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Driver Phone</label>
                  <input
                    type="text"
                    placeholder="e.g. 01711..."
                    value={newVehForm.driverPhone}
                    onChange={(e) => setNewVehForm({ ...newVehForm, driverPhone: e.target.value })}
                    className={`${inputCls} font-mono-tabular`}
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setNewVehicleModalOpen(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save &amp; Select</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
