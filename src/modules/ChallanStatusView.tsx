import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageCircle,
  Printer,
  RotateCcw,
  Share2,
  Table2,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { DateInput } from '../components/ui/DateInput';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { DeliveryChallan, ModuleKey, PODStatus } from '../types/erp';
import {
  formatCurrencyUsd,
  formatDate,
  formatNumber,
} from '../utils/calculations';
import {
  ChallanCollectionPlan,
  CollectionPriority,
  buildMailtoShareUrl,
  buildPendingChallanEmailSubject,
  buildPendingChallanHtmlTable,
  buildPendingChallanShareText,
  buildWhatsAppShareUrl,
  downloadChallanListPdf,
  exportChallanStatusCsv,
  exportChallanStatusExcel,
  getPendingAgeDays,
  getTodayIsoDate,
  getTomorrowIsoDate,
  isChallanPendingReceiving,
  isChallanReceived,
  isChallanReturned,
  parsePodRemarks,
  renderPendingChallanTablePngBlob,
  serializePodRemarks,
} from '../utils/challanCollectionPlan';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';
import { resolveCompanyIdentity, resolveErpTheme } from '../utils/themeEngine';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import { PrintChallanModal } from './PrintChallanModal';

interface ChallanStatusViewProps {
  onNavigate?: (module: ModuleKey) => void;
}

type StatusTab =
  | 'all'
  | 'pending'
  | 'unplanned'
  | 'planned'
  | 'overdue'
  | 'received'
  | 'returned';

interface EnrichedChallanRow {
  challan: DeliveryChallan;
  received: boolean;
  returned: boolean;
  pending: boolean;
  ageDays: number;
  isOverdue: boolean;
  plan: ChallanCollectionPlan | null;
  note: string;
  isPlanOverdue: boolean;
  isPlanToday: boolean;
}

const OVERDUE_PENDING_DAYS = 7;
const WARNING_PENDING_DAYS = 3;

export const ChallanStatusView: React.FC<ChallanStatusViewProps> = ({ onNavigate }) => {
  const { state, currentUser, updateDeliveryPod, updateDeliveryPodsBatch, notify } = useErp();
  const brandSlug = useMemo(
    () =>
      resolveCompanyIdentity(state.settings)
        .shortBrandName.replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'ERP',
    [state.settings]
  );

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  // Filter states
  const [activeTab, setActiveTab] = useState<StatusTab>('all');
  const [customerFilter, setCustomerFilter] = useState('');
  const [buyerFilter, setBuyerFilter] = useState('');
  const [collectorFilter, setCollectorFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Multi-select for bulk collection planning
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Print challan modal
  const [printingChallan, setPrintingChallan] = useState<DeliveryChallan | null>(null);

  // Print Collection Sheet modal
  const [printSheetOpen, setPrintSheetOpen] = useState(false);

  // Collection Plan Modal (supports single or multiple challans)
  const [planTargetIds, setPlanTargetIds] = useState<string[]>([]);
  const [planDate, setPlanDate] = useState<string>(() => getTomorrowIsoDate());
  const [planAssignedTo, setPlanAssignedTo] = useState('');
  const [planVehicleNo, setPlanVehicleNo] = useState('');
  const [planContactPerson, setPlanContactPerson] = useState('');
  const [planPriority, setPlanPriority] = useState<CollectionPriority>('Normal');
  const [planNotes, setPlanNotes] = useState('');

  // Receiving Confirmation Modal
  const [receivingChallan, setReceivingChallan] = useState<DeliveryChallan | null>(null);
  const [recStatus, setRecStatus] = useState<PODStatus>('Delivered (POD Confirmed)');
  const [recDate, setRecDate] = useState<string>(todayIso);
  const [recReceivedBy, setRecReceivedBy] = useState('');
  const [recRemarks, setRecRemarks] = useState('');

  // Confirm Remove Collection Plan Modal
  const [clearPlanTarget, setClearPlanTarget] = useState<DeliveryChallan | null>(null);

  // Share Pending Challans (WhatsApp / Email) Modal
  const [shareTargetIds, setShareTargetIds] = useState<string[]>([]);
  const [shareTitle, setShareTitle] = useState('');
  const [sharePhone, setSharePhone] = useState('');
  const [shareEmail, setShareEmail] = useState('');
  const [shareSubject, setShareSubject] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [sharePreviewMode, setSharePreviewMode] = useState<'table' | 'text'>('table');

  // Enrich finalized/dispatched delivery challans with parsed receiving status & collection plan
  const enrichedRows = useMemo<EnrichedChallanRow[]>(() => {
    return state.deliveryChallans
      .filter((challan) => challan.podStatus !== 'Draft')
      .map((challan) => {
        const received = isChallanReceived(challan);
        const returned = isChallanReturned(challan);
        const pending = isChallanPendingReceiving(challan);
        const ageDays = pending ? getPendingAgeDays(challan.deliveryDate, todayIso) : 0;
        const isOverdue = pending && ageDays >= OVERDUE_PENDING_DAYS;
        const { plan, note } = parsePodRemarks(challan.podRemarks);
        const activePlan = pending ? plan : null;
        const isPlanOverdue = Boolean(
          activePlan?.plannedDate && activePlan.plannedDate < todayIso
        );
        const isPlanToday = Boolean(
          activePlan?.plannedDate && activePlan.plannedDate === todayIso
        );
        return {
          challan,
          received,
          returned,
          pending,
          ageDays,
          isOverdue,
          plan: activePlan,
          note,
          isPlanOverdue,
          isPlanToday,
        };
      })
      .sort((a, b) => {
        // Default: newest delivery date first, then challan no desc
        const dCmp = (b.challan.deliveryDate || '').localeCompare(a.challan.deliveryDate || '');
        if (dCmp !== 0) return dCmp;
        return (b.challan.challanNo || '').localeCompare(a.challan.challanNo || '');
      });
  }, [state.deliveryChallans, todayIso]);

  // Distinct dropdown options
  const customerOptions = useMemo(
    () => Array.from(new Set(enrichedRows.map((r) => r.challan.customerName).filter(Boolean))).sort(),
    [enrichedRows]
  );

  const buyerOptions = useMemo(
    () => Array.from(new Set(enrichedRows.map((r) => r.challan.retailer).filter(Boolean))).sort(),
    [enrichedRows]
  );

  const collectorOptions = useMemo(
    () =>
      Array.from(
        new Set(enrichedRows.map((r) => r.plan?.assignedTo || '').filter(Boolean))
      ).sort(),
    [enrichedRows]
  );

  const staffSuggestions = useMemo(() => {
    const names = new Set<string>();
    state.vehicles.forEach((v) => {
      if (v.driverName?.trim()) names.add(v.driverName.trim());
    });
    state.users.forEach((u) => {
      if (u.status === 'Active' && u.fullName?.trim()) names.add(u.fullName.trim());
    });
    enrichedRows.forEach((r) => {
      if (r.challan.driverName?.trim()) names.add(r.challan.driverName.trim());
      if (r.plan?.assignedTo?.trim()) names.add(r.plan.assignedTo.trim());
    });
    return Array.from(names).sort();
  }, [state.vehicles, state.users, enrichedRows]);

  // Scope-filtered rows (before status tab) so tab counts stay accurate for current scope
  const scopeFilteredRows = useMemo(() => {
    return enrichedRows.filter((r) => {
      if (customerFilter && r.challan.customerName !== customerFilter) return false;
      if (buyerFilter && r.challan.retailer !== buyerFilter) return false;
      if (collectorFilter && (r.plan?.assignedTo || '') !== collectorFilter) return false;
      if (fromDate && r.challan.deliveryDate < fromDate) return false;
      if (toDate && r.challan.deliveryDate > toDate) return false;
      return true;
    });
  }, [enrichedRows, customerFilter, buyerFilter, collectorFilter, fromDate, toDate]);

  // Tab counts & KPI metrics
  const metrics = useMemo(() => {
    const total = scopeFilteredRows.length;
    const totalQty = scopeFilteredRows.reduce((s, r) => s + r.challan.totalDispatchQty, 0);
    const totalUsd = scopeFilteredRows.reduce((s, r) => s + r.challan.totalValueUsd, 0);

    const receivedRows = scopeFilteredRows.filter((r) => r.received);
    const returnedRows = scopeFilteredRows.filter((r) => r.returned);
    const pendingRows = scopeFilteredRows.filter((r) => r.pending);
    const plannedRows = pendingRows.filter((r) => Boolean(r.plan));
    const unplannedRows = pendingRows.filter((r) => !r.plan);
    const overdueRows = pendingRows.filter((r) => r.isOverdue);
    const dueTodayOrOverduePlans = plannedRows.filter((r) => r.isPlanToday || r.isPlanOverdue);

    const receivedPct = total > 0 ? Math.round((receivedRows.length / total) * 100) : 0;

    return {
      total,
      totalQty,
      totalUsd,
      receivedCount: receivedRows.length,
      receivedPct,
      returnedCount: returnedRows.length,
      pendingCount: pendingRows.length,
      pendingUsd: pendingRows.reduce((s, r) => s + r.challan.totalValueUsd, 0),
      plannedCount: plannedRows.length,
      unplannedCount: unplannedRows.length,
      overdueCount: overdueRows.length,
      dueTodayOrOverduePlansCount: dueTodayOrOverduePlans.length,
    };
  }, [scopeFilteredRows]);

  // Final filtered rows for main table
  const filteredRows = useMemo(() => {
    switch (activeTab) {
      case 'pending':
        return scopeFilteredRows.filter((r) => r.pending);
      case 'unplanned':
        return scopeFilteredRows.filter((r) => r.pending && !r.plan);
      case 'planned':
        return scopeFilteredRows.filter((r) => r.pending && Boolean(r.plan));
      case 'overdue':
        return scopeFilteredRows.filter((r) => r.isOverdue);
      case 'received':
        return scopeFilteredRows.filter((r) => r.received);
      case 'returned':
        return scopeFilteredRows.filter((r) => r.returned);
      default:
        return scopeFilteredRows;
    }
  }, [scopeFilteredRows, activeTab]);

  // Pending rows in current table view (eligible for bulk collection plan)
  const visiblePendingIds = useMemo(
    () => filteredRows.filter((r) => r.pending).map((r) => r.challan.id),
    [filteredRows]
  );

  const selectedPendingSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisiblePendingSelected =
    visiblePendingIds.length > 0 && visiblePendingIds.every((id) => selectedPendingSet.has(id));

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisiblePending = () => {
    if (allVisiblePendingSelected) {
      const visibleSet = new Set(visiblePendingIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visiblePendingIds])));
    }
  };

  // Active collection plan grouped by Planned Date
  const plannedGroups = useMemo(() => {
    const planned = scopeFilteredRows
      .filter((r) => r.pending && Boolean(r.plan))
      .sort((a, b) => {
        const dA = a.plan?.plannedDate || '9999-12-31';
        const dB = b.plan?.plannedDate || '9999-12-31';
        if (dA !== dB) return dA.localeCompare(dB);
        const prioRank = { Urgent: 0, High: 1, Normal: 2 };
        const pA = prioRank[a.plan?.priority || 'Normal'];
        const pB = prioRank[b.plan?.priority || 'Normal'];
        if (pA !== pB) return pA - pB;
        return a.challan.customerName.localeCompare(b.challan.customerName);
      });

    const map = new Map<string, EnrichedChallanRow[]>();
    planned.forEach((row) => {
      const key = row.plan?.plannedDate || 'Unscheduled';
      const list = map.get(key) || [];
      list.push(row);
      map.set(key, list);
    });
    return Array.from(map.entries()).map(([dateKey, items]) => ({
      dateKey,
      items,
      isOverdue: dateKey !== 'Unscheduled' && dateKey < todayIso,
      isToday: dateKey === todayIso,
    }));
  }, [scopeFilteredRows, todayIso]);

  // Helper: autofill contact person from customer master
  const lookupCustomerContact = (customerName: string): string => {
    const master = state.settings.customers.find(
      (c) => c.name.trim().toLowerCase() === customerName.trim().toLowerCase()
    );
    if (!master) return '';
    return [master.contactPerson, master.phone].filter(Boolean).join(' · ');
  };

  // Open Collection Plan modal for 1 or more challans
  const openCollectionPlanModal = (ids: string[]) => {
    const targetRows = enrichedRows.filter((r) => ids.includes(r.challan.id) && r.pending);
    if (targetRows.length === 0) {
      notify('Select at least one pending challan to plan collection.', 'warning');
      return;
    }
    const first = targetRows[0];
    const existingPlan = first.plan;

    setPlanTargetIds(targetRows.map((r) => r.challan.id));
    setPlanDate(existingPlan?.plannedDate || getTomorrowIsoDate());
    setPlanAssignedTo(
      existingPlan?.assignedTo ||
        first.challan.driverName ||
        currentUser.fullName ||
        ''
    );
    setPlanVehicleNo(
      existingPlan?.vehicleNo ||
        first.challan.vehicleNo ||
        state.vehicles[0]?.vehicleNumber ||
        ''
    );
    setPlanContactPerson(
      existingPlan?.contactPerson ||
        (new Set(targetRows.map((r) => r.challan.customerName)).size === 1
          ? lookupCustomerContact(first.challan.customerName)
          : '')
    );
    setPlanPriority(
      existingPlan?.priority ||
        (targetRows.some((r) => r.isOverdue)
          ? 'Urgent'
          : targetRows.some((r) => r.ageDays >= WARNING_PENDING_DAYS)
          ? 'High'
          : 'Normal')
    );
    setPlanNotes(existingPlan?.notes || '');
  };

  const handleSaveCollectionPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planDate) {
      notify('Please select a target collection date.', 'error');
      return;
    }
    if (!planAssignedTo.trim()) {
      notify('Please enter the collector / driver / staff name.', 'error');
      return;
    }

    const plan: ChallanCollectionPlan = {
      plannedDate: planDate,
      assignedTo: planAssignedTo.trim(),
      vehicleNo: planVehicleNo.trim(),
      contactPerson: planContactPerson.trim(),
      priority: planPriority,
      notes: planNotes.trim(),
    };

    const updates = planTargetIds
      .map((id) => {
        const row = enrichedRows.find((r) => r.challan.id === id);
        if (!row) return null;
        const nextPodStatus: PODStatus =
          row.challan.podStatus === 'In Transit' ? 'In Transit' : 'Dispatched';
        return {
          challanId: id,
          patch: {
            podStatus: nextPodStatus,
            podRemarks: serializePodRemarks(plan, row.note),
          },
        };
      })
      .filter((u): u is NonNullable<typeof u> => Boolean(u));

    if (updates.length === 0) return;

    updateDeliveryPodsBatch(
      updates,
      `Collection plan scheduled for ${formatDate(plan.plannedDate)} — Collector: ${plan.assignedTo} (${updates.length} challan${updates.length > 1 ? 's' : ''})`
    );

    notify(
      `Collection plan saved for ${updates.length} challan${updates.length > 1 ? 's' : ''} (${formatDate(plan.plannedDate)}).`,
      'success'
    );
    setPlanTargetIds([]);
    setSelectedIds((prev) => prev.filter((id) => !planTargetIds.includes(id)));
  };

  // Open Receiving Confirmation modal
  const openReceivingModal = (row: EnrichedChallanRow) => {
    setReceivingChallan(row.challan);
    setRecStatus('Delivered (POD Confirmed)');
    setRecDate(row.challan.podDate || todayIso);
    setRecReceivedBy(row.challan.podReceivedBy || '');
    setRecRemarks(row.note || '');
  };

  const handleSaveReceivingStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingChallan) return;

    if (recStatus === 'Delivered (POD Confirmed)') {
      if (!recDate) {
        notify('Please enter the receiving copy date.', 'error');
        return;
      }
      if (!recReceivedBy.trim()) {
        notify('Please enter who signed/received the challan at the customer end.', 'error');
        return;
      }
    }

    const existing = parsePodRemarks(receivingChallan.podRemarks);
    // Clear collection plan when marked Received or Returned; preserve existing plan if reverted to Pending
    const nextRemarks =
      recStatus === 'Delivered (POD Confirmed)' || recStatus === 'Returned'
        ? serializePodRemarks(null, recRemarks)
        : serializePodRemarks(existing.plan, recRemarks);

    updateDeliveryPod(receivingChallan.id, {
      podStatus: recStatus,
      podDate: recStatus === 'Delivered (POD Confirmed)' ? recDate : '',
      podReceivedBy: recStatus === 'Delivered (POD Confirmed)' ? recReceivedBy.trim() : '',
      podRemarks: nextRemarks,
    });

    notify(
      recStatus === 'Delivered (POD Confirmed)'
        ? `Challan ${receivingChallan.challanNo} marked as Receiving Copy Collected.`
        : `Challan ${receivingChallan.challanNo} status updated to ${recStatus}.`,
      'success'
    );
    setSelectedIds((prev) => prev.filter((id) => id !== receivingChallan.id));
    setReceivingChallan(null);
  };

  const handleConfirmClearPlan = () => {
    if (!clearPlanTarget) return;
    const { note } = parsePodRemarks(clearPlanTarget.podRemarks);
    updateDeliveryPod(clearPlanTarget.id, {
      podStatus: clearPlanTarget.podStatus || 'Dispatched',
      podDate: clearPlanTarget.podDate,
      podReceivedBy: clearPlanTarget.podReceivedBy,
      podRemarks: serializePodRemarks(null, note),
    });
    notify(`Collection plan removed for ${clearPlanTarget.challanNo}.`, 'info');
    setClearPlanTarget(null);
  };

  const handleResetFilters = () => {
    setActiveTab('all');
    setCustomerFilter('');
    setBuyerFilter('');
    setCollectorFilter('');
    setFromDate('');
    setToDate('');
  };

  const hasActiveFilters = Boolean(
    activeTab !== 'all' || customerFilter || buyerFilter || collectorFilter || fromDate || toDate
  );

  // Main table columns
  const columns: DataColumn<EnrichedChallanRow>[] = [
    {
      key: 'select',
      header: 'Pick',
      widthClass: 'w-10',
      align: 'center',
      render: (r) =>
        r.pending ? (
          <input
            type="checkbox"
            checked={selectedPendingSet.has(r.challan.id)}
            onChange={() => toggleSelectRow(r.challan.id)}
            aria-label={`Select challan ${r.challan.challanNo}`}
            className="h-4 w-4 rounded border-[#CBD5E1] text-[#1D4ED8] focus:ring-[#1D4ED8] cursor-pointer"
          />
        ) : (
          <span className="text-[#CBD5E1]" title="Already closed">
            —
          </span>
        ),
    },
    {
      key: 'deliveryDate',
      header: 'Delivery Date',
      sortValue: (r) => r.challan.deliveryDate || '',
      render: (r) => (
        <span className="font-mono-tabular text-xs font-medium text-[#0F172A] whitespace-nowrap">
          {formatDate(r.challan.deliveryDate)}
        </span>
      ),
    },
    {
      key: 'challanNo',
      header: 'Challan / Gate Pass',
      sortValue: (r) => r.challan.challanNo,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
            {r.challan.challanNo}
          </p>
          <p className="text-[10px] font-mono-tabular text-[#64748B]">
            {r.challan.gatePassNo || 'No GP'} · {r.challan.deliveryClassification}
          </p>
        </div>
      ),
    },
    {
      key: 'piNumber',
      header: 'PI Number',
      sortValue: (r) => r.challan.piNumber,
      render: (r) => (
        <span className="font-mono-tabular font-semibold text-[#1D4ED8] whitespace-nowrap">
          {r.challan.piNumber}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer & Delivery Point',
      sortValue: (r) => r.challan.customerName,
      render: (r) => (
        <div className="max-w-[230px]">
          <p className="font-semibold text-[#0F172A] truncate" title={r.challan.customerName}>
            {r.challan.customerName}
          </p>
          <p
            className="text-[10px] text-[#64748B] truncate"
            title={r.challan.customerDeliveryAddress || ''}
          >
            {r.challan.customerDeliveryAddress || 'Address not set'}
          </p>
        </div>
      ),
    },
    {
      key: 'buyer',
      header: 'Buyer',
      sortValue: (r) => r.challan.retailer,
      render: (r) => (
        <span className="text-xs font-medium text-[#334155] whitespace-nowrap">
          {r.challan.retailer}
        </span>
      ),
    },
    {
      key: 'qtyValue',
      header: 'Qty / Value',
      align: 'right',
      sortValue: (r) => r.challan.totalDispatchQty,
      render: (r) => (
        <div className="text-right whitespace-nowrap">
          <p className="font-mono-tabular font-bold text-[#0F172A]">
            {formatNumber(r.challan.totalDispatchQty)} Pcs
          </p>
          <p className="text-[10px] text-[#64748B] font-mono-tabular">
            {r.challan.cartonCount} Box · {formatCurrencyUsd(r.challan.totalValueUsd)}
          </p>
        </div>
      ),
    },
    {
      key: 'receivingStatus',
      header: 'Receiving Status',
      sortValue: (r) => (r.received ? '3-Received' : r.returned ? '2-Returned' : `1-Pending-${String(9999 - r.ageDays).padStart(4, '0')}`),
      render: (r) => {
        if (r.received) {
          return (
            <div className="space-y-0.5">
              <StatusBadge label="Received (POD)" tone="success" />
              <p className="text-[10px] text-[#059669] font-medium">Signed copy collected</p>
            </div>
          );
        }
        if (r.returned) {
          return (
            <div className="space-y-0.5">
              <StatusBadge label="Returned" tone="neutral" />
              <p className="text-[10px] text-[#64748B]">Goods returned</p>
            </div>
          );
        }
        return (
          <div className="space-y-0.5">
            <StatusBadge
              label={r.isOverdue ? 'Overdue Pending' : 'Pending Receiving'}
              tone={r.isOverdue ? 'danger' : 'warning'}
            />
            <p
              className={`text-[10px] font-semibold font-mono-tabular ${
                r.isOverdue
                  ? 'text-[#DC2626]'
                  : r.ageDays >= WARNING_PENDING_DAYS
                  ? 'text-[#D97706]'
                  : 'text-[#64748B]'
              }`}
            >
              {r.ageDays === 0 ? 'Dispatched Today' : `${r.ageDays} day${r.ageDays > 1 ? 's' : ''} pending`}
            </p>
          </div>
        );
      },
    },
    {
      key: 'receivedDetails',
      header: 'Customer Receiving Info',
      sortValue: (r) => r.challan.podDate || '',
      render: (r) => {
        if (r.received) {
          return (
            <div className="max-w-[180px]">
              <p className="font-mono-tabular text-xs font-semibold text-[#059669]">
                {formatDate(r.challan.podDate, 'Date N/A')}
              </p>
              <p className="text-[11px] font-medium text-[#0F172A] truncate" title={r.challan.podReceivedBy || ''}>
                By: {r.challan.podReceivedBy || '—'}
              </p>
              {r.note && (
                <p className="text-[10px] text-[#64748B] truncate" title={r.note}>
                  {r.note}
                </p>
              )}
            </div>
          );
        }
        return (
          <span className="text-xs italic text-[#94A3B8]">
            {r.returned ? r.note || 'Returned to store' : 'Not received yet'}
          </span>
        );
      },
    },
    {
      key: 'collectionPlan',
      header: 'Collection Plan',
      sortValue: (r) => r.plan?.plannedDate || (r.pending ? '9999-12-31' : '0000-00-00'),
      render: (r) => {
        if (!r.pending) {
          return <span className="text-xs text-[#94A3B8]">—</span>;
        }
        if (!r.plan) {
          return (
            <button
              type="button"
              onClick={() => openCollectionPlanModal([r.challan.id])}
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#D97706] bg-[#FFFBEB] px-2 py-1 text-[11px] font-semibold text-[#B45309] hover:bg-[#FEF3C7] transition-colors whitespace-nowrap"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Set Plan</span>
            </button>
          );
        }
        const prioCls =
          r.plan.priority === 'Urgent'
            ? 'bg-[#FEE2E2] text-[#B91C1C]'
            : r.plan.priority === 'High'
            ? 'bg-[#FEF3C7] text-[#B45309]'
            : 'bg-[#EFF6FF] text-[#1D4ED8]';
        return (
          <div className="max-w-[210px] space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`font-mono-tabular text-xs font-bold ${
                  r.isPlanOverdue
                    ? 'text-[#DC2626]'
                    : r.isPlanToday
                    ? 'text-[#1D4ED8]'
                    : 'text-[#0F172A]'
                }`}
              >
                {formatDate(r.plan.plannedDate)}
              </span>
              <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${prioCls}`}>
                {r.plan.priority}
              </span>
              {r.isPlanOverdue && (
                <span className="rounded bg-[#DC2626] px-1 py-0.5 text-[9px] font-bold text-white uppercase">
                  Overdue Plan
                </span>
              )}
            </div>
            <p className="text-[11px] font-medium text-[#334155] truncate" title={r.plan.assignedTo}>
              Collector: {r.plan.assignedTo}
            </p>
            {(r.plan.vehicleNo || r.plan.notes) && (
              <p
                className="text-[10px] text-[#64748B] truncate"
                title={[r.plan.vehicleNo, r.plan.notes].filter(Boolean).join(' · ')}
              >
                {[r.plan.vehicleNo, r.plan.notes].filter(Boolean).join(' · ')}
              </p>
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
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          {r.pending && (
            <>
              <button
                type="button"
                onClick={() => openCollectionPlanModal([r.challan.id])}
                title={r.plan ? 'Edit Collection Plan' : 'Create Collection Plan'}
                className="inline-flex items-center gap-1 rounded-md border border-[#1D4ED8] bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                <span>{r.plan ? 'Edit Plan' : 'Plan'}</span>
              </button>
              <button
                type="button"
                onClick={() => openReceivingModal(r)}
                title="Confirm Customer Receiving Copy Collected"
                className="inline-flex items-center gap-1 rounded-md bg-[#059669] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#047857] transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Received</span>
              </button>
              <button
                type="button"
                onClick={() => openShareModal([r.challan.id])}
                title="Share Pending Challan via WhatsApp or Email"
                className="inline-flex items-center justify-center rounded-md border border-[#16A34A] bg-[#F0FDF4] p-1.5 text-[#15803D] hover:bg-[#DCFCE7] transition-colors"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {!r.pending && (
            <button
              type="button"
              onClick={() => openReceivingModal(r)}
              title="Edit Receiving Status / Details"
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors"
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrintingChallan(r.challan)}
            title="Print Delivery Challan"
            className="inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const statusTabs: Array<{ key: StatusTab; label: string; count: number; tone?: string }> = [
    { key: 'all', label: 'All Challans', count: metrics.total },
    { key: 'pending', label: 'Pending Receiving', count: metrics.pendingCount, tone: 'amber' },
    { key: 'unplanned', label: 'Not Planned Yet', count: metrics.unplannedCount, tone: 'red' },
    { key: 'planned', label: 'Collection Planned', count: metrics.plannedCount, tone: 'blue' },
    { key: 'overdue', label: `Overdue (${OVERDUE_PENDING_DAYS}d+)`, count: metrics.overdueCount, tone: 'red' },
    { key: 'received', label: 'Received (POD)', count: metrics.receivedCount, tone: 'green' },
    { key: 'returned', label: 'Returned', count: metrics.returnedCount },
  ];

  const planTargetChallans = useMemo(
    () => enrichedRows.filter((r) => planTargetIds.includes(r.challan.id)),
    [enrichedRows, planTargetIds]
  );

  const shareTargetRows = useMemo(
    () => enrichedRows.filter((r) => shareTargetIds.includes(r.challan.id)),
    [enrichedRows, shareTargetIds]
  );

  const openShareModal = (ids: string[], customTitle?: string) => {
    const targetRows = enrichedRows
      .filter((r) => ids.includes(r.challan.id) && r.pending)
      .sort((a, b) => b.ageDays - a.ageDays);

    if (targetRows.length === 0) {
      notify('No pending challans available to share.', 'warning');
      return;
    }

    const challans = targetRows.map((r) => r.challan);
    // Pre-fill collector/driver phone or staff email if all selected share one collector
    const distinctCollectors = Array.from(
      new Set(targetRows.map((r) => r.plan?.assignedTo || r.challan.driverName || '').filter(Boolean))
    );
    let suggestedPhone = '';
    let suggestedEmail = '';
    if (distinctCollectors.length === 1) {
      const colName = distinctCollectors[0].toLowerCase();
      const matchedVehicle = state.vehicles.find(
        (v) => v.driverName?.trim().toLowerCase() === colName
      );
      if (matchedVehicle?.driverPhone) suggestedPhone = matchedVehicle.driverPhone;
      const matchedUser = state.users.find(
        (u) => u.fullName?.trim().toLowerCase() === colName
      );
      if (matchedUser?.email) suggestedEmail = matchedUser.email;
    }
    if (!suggestedPhone && challans.length === 1 && challans[0].driverPhone) {
      suggestedPhone = challans[0].driverPhone;
    }

    const heading =
      customTitle ||
      (challans.length === 1
        ? `Pending Challan — ${challans[0].challanNo}`
        : `Pending Challan List (${challans.length} Challans)`);

    setShareTargetIds(challans.map((c) => c.id));
    setShareTitle(heading);
    setSharePhone(suggestedPhone);
    setShareEmail(suggestedEmail);
    setShareSubject(buildPendingChallanEmailSubject(challans, todayIso));
    setSharePreviewMode('table');
    setShareMessage(
      buildPendingChallanShareText({
        challans,
        companyName: state.settings.companyName,
        title: customTitle,
        todayIso,
      })
    );
  };

  const handleCopyShareMessage = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareMessage);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareMessage;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      notify('Formatted text table copied — paste into WhatsApp or Email.', 'success');
    } catch {
      notify('Could not copy automatically. Please select and copy the text box.', 'warning');
    }
  };

  const handleCopyHtmlTable = async () => {
    const challans = shareTargetRows.map((r) => r.challan);
    if (challans.length === 0) return;
    const html = buildPendingChallanHtmlTable({
      challans,
      companyName: state.settings.companyName,
      title: shareTitle,
      todayIso,
    });
    try {
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([shareMessage], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
        notify('Formatted HTML Table copied — press Ctrl+V inside Gmail or Outlook!', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    await handleCopyShareMessage();
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadTablePng = async () => {
    const challans = shareTargetRows.map((r) => r.challan);
    if (challans.length === 0) return;
    try {
      const blob = await renderPendingChallanTablePngBlob({
        challans,
        companyName: state.settings.companyName,
        companyLogoDataUri: state.settings.companyLogoDataUri,
        accentColor: resolveErpTheme(state.settings.theme).primaryColor,
        title: shareTitle,
        todayIso,
      });
      triggerDownloadBlob(blob, `Pending_Challan_Table_${formatDate(todayIso)}.png`);
      notify('Table image (.png) downloaded — share directly on WhatsApp or Email.', 'success');
    } catch {
      notify('Could not generate table image.', 'error');
    }
  };

  const handleCopyTableImage = async () => {
    const challans = shareTargetRows.map((r) => r.challan);
    if (challans.length === 0) return;
    try {
      const blob = await renderPendingChallanTablePngBlob({
        challans,
        companyName: state.settings.companyName,
        companyLogoDataUri: state.settings.companyLogoDataUri,
        accentColor: resolveErpTheme(state.settings.theme).primaryColor,
        title: shareTitle,
        todayIso,
      });
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        notify('Table image copied — press Ctrl+V directly in WhatsApp or Email!', 'success');
        return;
      }
      triggerDownloadBlob(blob, `Pending_Challan_Table_${formatDate(todayIso)}.png`);
      notify('Browser blocked image clipboard — downloaded PNG table image instead.', 'info');
    } catch {
      await handleDownloadTablePng();
    }
  };

  const handleDownloadPdfList = (
    challans: DeliveryChallan[],
    title?: string,
    filePrefix = 'Pending_Challan_List'
  ) => {
    if (challans.length === 0) {
      notify('No challans available to export as PDF.', 'warning');
      return;
    }
    downloadChallanListPdf({
      challans,
      companyName: state.settings.companyName,
      companyAddress: state.settings.companyAddress,
      companyLogoDataUri: state.settings.companyLogoDataUri,
      accentColor: resolveErpTheme(state.settings.theme).primaryColor,
      preparedBy: currentUser.fullName,
      title,
      todayIso,
      filePrefix,
    });
    notify(
      `Downloaded PDF List (${challans.length} challan${challans.length > 1 ? 's' : ''}) — ready to attach on WhatsApp or Email.`,
      'success'
    );
  };

  const whatsAppShareUrl = useMemo(
    () => buildWhatsAppShareUrl(sharePhone, shareMessage),
    [sharePhone, shareMessage]
  );

  const mailtoShareUrl = useMemo(
    () => buildMailtoShareUrl(shareEmail, shareSubject, shareMessage),
    [shareEmail, shareSubject, shareMessage]
  );

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-[#1D4ED8]" />
            <span>Challan Status &amp; Collection Plan</span>
          </h1>
          <p className="text-xs text-[#64748B]">
            Track customer receiving copies (POD) and collection schedules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('delivery-challan')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors"
            >
              <Truck className="h-3.5 w-3.5 text-[#9E1B32]" />
              <span>Challan & Dispatch</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const targetIds =
                selectedIds.length > 0
                  ? selectedIds
                  : scopeFilteredRows.filter((r) => r.pending).map((r) => r.challan.id);
              openShareModal(targetIds);
            }}
            disabled={metrics.pendingCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>
              Share Pending ({selectedIds.length > 0 ? selectedIds.length : metrics.pendingCount})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPrintSheetOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Collection Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const targetChallans =
                selectedIds.length > 0
                  ? enrichedRows
                      .filter((r) => selectedIds.includes(r.challan.id))
                      .map((r) => r.challan)
                  : filteredRows.map((r) => r.challan);
              handleDownloadPdfList(
                targetChallans,
                activeTab === 'pending' || activeTab === 'overdue' || selectedIds.length > 0
                  ? 'PENDING CHALLAN RECEIVING LIST'
                  : 'CHALLAN RECEIVING STATUS REPORT',
                activeTab === 'pending' || activeTab === 'overdue' || selectedIds.length > 0
                  ? `${brandSlug}_Pending_Challan_List`
                  : `${brandSlug}_Challan_Status_Report`
              );
            }}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>Download PDF List</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportChallanStatusExcel(
                scopeFilteredRows.map((r) => r.challan),
                `${brandSlug}_Challan_Status`
              );
              notify(
                `Exported Challan Status Excel (${scopeFilteredRows.length} challans).`,
                'success'
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] transition-colors"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportChallanStatusCsv(
                filteredRows.map((r) => r.challan),
                `${brandSlug}_Challan_Status`
              );
              notify(`Exported ${filteredRows.length} challan status rows to CSV.`, 'success');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`text-left rounded-xl border p-3.5 bg-white transition-all hover:shadow-sm ${
            activeTab === 'all' ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20' : 'border-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Dispatched
            </span>
            <Truck className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#0F172A]">
            {formatNumber(metrics.total)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B] font-mono-tabular">
            {formatNumber(metrics.totalQty)} Pcs · {formatCurrencyUsd(metrics.totalUsd)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('received')}
          className={`text-left rounded-xl border p-3.5 bg-white transition-all hover:shadow-sm ${
            activeTab === 'received'
              ? 'border-[#059669] ring-1 ring-[#059669]/20'
              : 'border-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#059669]">
              Receiving Copy Received
            </span>
            <CheckCircle2 className="h-4 w-4 text-[#059669]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-mono-tabular text-2xl font-bold text-[#059669]">
              {formatNumber(metrics.receivedCount)}
            </p>
            <span className="text-xs font-semibold text-[#047857] font-mono-tabular">
              ({metrics.receivedPct}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#ECFDF5] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#059669] transition-all"
              style={{ width: `${metrics.receivedPct}%` }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`text-left rounded-xl border p-3.5 bg-white transition-all hover:shadow-sm ${
            activeTab === 'pending' || activeTab === 'overdue'
              ? 'border-[#DC2626] ring-1 ring-[#DC2626]/20'
              : metrics.overdueCount > 0
              ? 'border-[#FCA5A5] bg-[#FEF2F2]/40'
              : 'border-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#DC2626]">
              Pending Receiving
            </span>
            <AlertTriangle className="h-4 w-4 text-[#DC2626]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-mono-tabular text-2xl font-bold text-[#DC2626]">
              {formatNumber(metrics.pendingCount)}
            </p>
            {metrics.overdueCount > 0 && (
              <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                {metrics.overdueCount} Overdue ({OVERDUE_PENDING_DAYS}d+)
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B] font-mono-tabular">
            Value pending: {formatCurrencyUsd(metrics.pendingUsd)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('planned')}
          className={`text-left rounded-xl border p-3.5 bg-white transition-all hover:shadow-sm ${
            activeTab === 'planned'
              ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
              : 'border-[#E2E8F0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
              Collection Planned
            </span>
            <CalendarClock className="h-4 w-4 text-[#1D4ED8]" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="font-mono-tabular text-2xl font-bold text-[#1D4ED8]">
              {formatNumber(metrics.plannedCount)}
            </p>
            <span className="text-[11px] font-semibold text-[#D97706]">
              {metrics.unplannedCount} Not Planned
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            {metrics.dueTodayOrOverduePlansCount > 0
              ? `${metrics.dueTodayOrOverduePlansCount} due today / overdue`
              : 'All scheduled plans on track'}
          </p>
        </button>
      </div>

      {/* Section 01: Main Challan Receiving Status Register */}
      <MintSection
        stepNumber="01"
        title="Customer Challan Receiving Status Register"
        rightSlot={
          visiblePendingIds.length > 0 ? (
            <button
              type="button"
              onClick={toggleSelectAllVisiblePending}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              <input
                type="checkbox"
                readOnly
                checked={allVisiblePendingSelected}
                className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#1D4ED8] pointer-events-none"
              />
              <span>
                {allVisiblePendingSelected
                  ? 'Unselect Visible Pending'
                  : `Select All Pending (${visiblePendingIds.length})`}
              </span>
            </button>
          ) : undefined
        }
      >
        <div className="space-y-3">
          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2E8F0] pb-2.5">
            {statusTabs.map((t) => {
              const isActive = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] hover:bg-[#F1F5F9]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : t.tone === 'red' && t.count > 0
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : t.tone === 'amber' && t.count > 0
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : t.tone === 'green' && t.count > 0
                        ? 'bg-[#D1FAE5] text-[#047857]'
                        : t.tone === 'blue' && t.count > 0
                        ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                        : 'bg-[#E2E8F0] text-[#475569]'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Scope Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                Customer
              </label>
              <select
                value={customerFilter}
                onChange={(e) => setCustomerFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
              >
                <option value="">All Customers</option>
                {customerOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                Buyer / Retailer
              </label>
              <select
                value={buyerFilter}
                onChange={(e) => setBuyerFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
              >
                <option value="">All Buyers</option>
                {buyerOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                Assigned Collector
              </label>
              <select
                value={collectorFilter}
                onChange={(e) => setCollectorFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
              >
                <option value="">All Collectors</option>
                {collectorOptions.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                Delivery From
              </label>
              <DateInput
                value={fromDate}
                onChange={setFromDate}
                className={FILTER_CONTROL_CLS}
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                Delivery To
              </label>
              <DateInput
                value={toDate}
                onChange={setToDate}
                className={FILTER_CONTROL_CLS}
              />
            </div>

            <div>
              <button
                type="button"
                onClick={handleResetFilters}
                disabled={!hasActiveFilters}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>

          {/* Bulk Selection Action Bar */}
          {selectedIds.length > 0 && (
            <div className="rounded-lg border border-[#93C5FD] bg-[#EFF6FF] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1E3A8A]">
                <CalendarClock className="h-4 w-4 text-[#1D4ED8]" />
                <span>
                  {selectedIds.length} pending challan{selectedIds.length > 1 ? 's' : ''} selected
                  for collection planning
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openShareModal(selectedIds)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] transition-colors"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share via WhatsApp / Mail ({selectedIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCollectionPlanModal(selectedIds)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>Create / Update Collection Plan ({selectedIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E40AF] hover:bg-[#DBEAFE]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          )}

          {/* Main DataTable */}
          <DataTable
            tableId="challan-status-register-v1"
            data={filteredRows}
            columns={columns}
            rowKey={(r) => r.challan.id}
            defaultSortKey="deliveryDate"
            defaultSortDir="desc"
            searchPlaceholder="Search Challan No, Gate Pass, PI No, Customer, Buyer, Collector, Vehicle..."
            searchFilter={(r, q) => {
              const c = r.challan;
              const hay = [
                c.challanNo,
                c.gatePassNo,
                c.piNumber,
                c.customerName,
                c.customerDeliveryAddress,
                c.retailer,
                c.vehicleNo,
                c.driverName,
                c.podReceivedBy,
                r.note,
                r.plan?.assignedTo,
                r.plan?.vehicleNo,
                r.plan?.contactPerson,
                r.plan?.notes,
                formatDate(c.deliveryDate),
                r.plan?.plannedDate ? formatDate(r.plan.plannedDate) : '',
              ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
              return hay.includes(q);
            }}
            emptyTitle="No challans match the current filter"
            emptyDescription="Adjust status tabs, date range, or create a new delivery challan in Challan & Dispatch."
          />
        </div>
      </MintSection>

      {/* Section 02: Scheduled Challan Collection Plan Table */}
      <MintSection
        stepNumber="02"
        title={`Collection Plan Table (${metrics.plannedCount})`}
      >
        {plannedGroups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center">
            <CalendarClock className="h-7 w-7 text-[#94A3B8] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#334155]">
              No pending challans scheduled for collection yet
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Click <strong>Plan</strong> on any pending challan above or select multiple pending challans to assign a collector, date, and vehicle.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Section 02 Toolbar: Date-wise quick share + PDF/Excel/Print */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mr-1">
                  Planned Dates:
                </span>
                {plannedGroups.map((grp) => (
                  <button
                    key={grp.dateKey}
                    type="button"
                    onClick={() =>
                      openShareModal(
                        grp.items.map((i) => i.challan.id),
                        `CHALLAN COLLECTION PLAN (${formatDate(grp.dateKey)})`
                      )
                    }
                    title={`Share or download collection list for ${formatDate(grp.dateKey)}`}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      grp.isOverdue
                        ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]'
                        : grp.isToday
                        ? 'border-[#93C5FD] bg-[#DBEAFE] text-[#1E3A8A] hover:bg-[#BFDBFE]'
                        : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <CalendarClock className="h-3 w-3" />
                    <span className="font-mono-tabular">{formatDate(grp.dateKey)}</span>
                    <span className="rounded bg-black/10 px-1 font-mono-tabular text-[10px]">
                      {grp.items.length}
                    </span>
                    <Share2 className="h-3 w-3 text-[#16A34A]" />
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const allPlanned = plannedGroups.flatMap((g) => g.items.map((i) => i.challan));
                    openShareModal(
                      allPlanned.map((c) => c.id),
                      'CHALLAN COLLECTION PLAN LIST'
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#16A34A] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] transition-colors"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share All</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const allPlanned = plannedGroups.flatMap((g) => g.items.map((i) => i.challan));
                    handleDownloadPdfList(
                      allPlanned,
                      'CHALLAN COLLECTION PLAN LIST',
                      'Challan_Collection_Plan'
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const allPlanned = plannedGroups.flatMap((g) => g.items.map((i) => i.challan));
                    exportChallanStatusExcel(allPlanned, 'Challan_Collection_Plan');
                    notify(
                      `Downloaded Collection Plan Excel (${allPlanned.length} challan${allPlanned.length > 1 ? 's' : ''}).`,
                      'success'
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#059669] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] transition-colors"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintSheetOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Sheet</span>
                </button>
              </div>
            </div>

            {/* Clean Structured Collection Plan Table */}
            <DataTable
              tableId="challan-collection-plan-table-v1"
              data={plannedGroups.flatMap((g) => g.items)}
              rowKey={(r) => r.challan.id}
              defaultSortKey="plannedDate"
              defaultSortDir="asc"
              searchPlaceholder="Search planned challans by Challan No, PI, Customer, Collector, Vehicle..."
              searchFilter={(r, q) => {
                const hay = [
                  r.challan.challanNo,
                  r.challan.gatePassNo,
                  r.challan.piNumber,
                  r.challan.customerName,
                  r.challan.customerDeliveryAddress,
                  r.challan.retailer,
                  r.plan?.plannedDate ? formatDate(r.plan.plannedDate) : '',
                  r.plan?.assignedTo,
                  r.plan?.vehicleNo,
                  r.plan?.contactPerson,
                  r.plan?.notes,
                  r.plan?.priority,
                ]
                  .filter(Boolean)
                  .join(' ')
                  .toLowerCase();
                return hay.includes(q);
              }}
              columns={[
                {
                  key: 'plannedDate',
                  header: 'Collection Date',
                  sortValue: (r) => r.plan?.plannedDate || '9999-12-31',
                  render: (r) => {
                    const prioCls =
                      r.plan?.priority === 'Urgent'
                        ? 'bg-[#FEE2E2] text-[#B91C1C]'
                        : r.plan?.priority === 'High'
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#EFF6FF] text-[#1D4ED8]';
                    return (
                      <div className="whitespace-nowrap space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-mono-tabular text-xs font-bold ${
                              r.isPlanOverdue
                                ? 'text-[#DC2626]'
                                : r.isPlanToday
                                ? 'text-[#1D4ED8]'
                                : 'text-[#0F172A]'
                            }`}
                          >
                            {formatDate(r.plan?.plannedDate)}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${prioCls}`}>
                            {r.plan?.priority || 'Normal'}
                          </span>
                        </div>
                        {r.isPlanOverdue && (
                          <span className="inline-block rounded bg-[#DC2626] px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                            Overdue Plan
                          </span>
                        )}
                        {r.isPlanToday && (
                          <span className="inline-block rounded bg-[#1D4ED8] px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                            Today
                          </span>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: 'challanNo',
                  header: 'Challan / GP',
                  sortValue: (r) => r.challan.challanNo,
                  render: (r) => (
                    <div className="whitespace-nowrap">
                      <p className="font-mono-tabular font-bold text-[#0F172A]">
                        {r.challan.challanNo}
                      </p>
                      <p className="text-[10px] font-mono-tabular text-[#64748B]">
                        {r.challan.gatePassNo || 'No GP'}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'piNumber',
                  header: 'PI No',
                  sortValue: (r) => r.challan.piNumber,
                  render: (r) => (
                    <span className="font-mono-tabular font-semibold text-[#1D4ED8] whitespace-nowrap">
                      {r.challan.piNumber}
                    </span>
                  ),
                },
                {
                  key: 'customer',
                  header: 'Customer & Address',
                  sortValue: (r) => r.challan.customerName,
                  render: (r) => (
                    <div className="min-w-[180px] max-w-[240px]">
                      <p className="font-semibold text-[#0F172A] truncate" title={r.challan.customerName}>
                        {r.challan.customerName}
                      </p>
                      {r.challan.customerDeliveryAddress && (
                        <p
                          className="text-[10px] text-[#64748B] truncate flex items-center gap-1"
                          title={r.challan.customerDeliveryAddress}
                        >
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{r.challan.customerDeliveryAddress}</span>
                        </p>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'buyer',
                  header: 'Buyer',
                  sortValue: (r) => r.challan.retailer,
                  render: (r) => (
                    <span className="text-xs font-medium text-[#334155] whitespace-nowrap">
                      {r.challan.retailer}
                    </span>
                  ),
                },
                {
                  key: 'deliveryDate',
                  header: 'Delivery Date',
                  sortValue: (r) => r.challan.deliveryDate,
                  render: (r) => (
                    <span className="font-mono-tabular text-xs text-[#0F172A] whitespace-nowrap">
                      {formatDate(r.challan.deliveryDate)}
                    </span>
                  ),
                },
                {
                  key: 'pendingDays',
                  header: 'Pending Days',
                  align: 'center',
                  sortValue: (r) => r.ageDays,
                  render: (r) => (
                    <span
                      className={`inline-block rounded px-2 py-0.5 font-mono-tabular text-[11px] font-bold whitespace-nowrap ${
                        r.isOverdue
                          ? 'bg-[#FEE2E2] text-[#DC2626]'
                          : r.ageDays >= WARNING_PENDING_DAYS
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : 'bg-[#EFF6FF] text-[#1D4ED8]'
                      }`}
                    >
                      {r.ageDays === 0 ? 'Today (0d)' : `${r.ageDays}d pending`}
                    </span>
                  ),
                },
                {
                  key: 'qty',
                  header: 'Qty / Box',
                  align: 'right',
                  sortValue: (r) => r.challan.totalDispatchQty,
                  render: (r) => (
                    <div className="text-right whitespace-nowrap">
                      <p className="font-mono-tabular font-bold text-[#0F172A]">
                        {formatNumber(r.challan.totalDispatchQty)} Pcs
                      </p>
                      <p className="text-[10px] font-mono-tabular text-[#64748B]">
                        {r.challan.cartonCount} Box
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'collector',
                  header: 'Collector & Vehicle',
                  sortValue: (r) => r.plan?.assignedTo || '',
                  render: (r) => (
                    <div className="whitespace-nowrap">
                      <p className="text-xs font-semibold text-[#0F172A]">
                        {r.plan?.assignedTo || '—'}
                      </p>
                      <p className="text-[10px] font-mono-tabular text-[#64748B]">
                        {r.plan?.vehicleNo || 'No Vehicle'}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'contactNotes',
                  header: 'Contact & Notes',
                  render: (r) => (
                    <div className="min-w-[150px] max-w-[220px]">
                      <p
                        className="text-[11px] font-medium text-[#334155] truncate"
                        title={r.plan?.contactPerson || ''}
                      >
                        {r.plan?.contactPerson || '—'}
                      </p>
                      {r.plan?.notes && (
                        <p
                          className="text-[10px] italic text-[#64748B] truncate"
                          title={r.plan.notes}
                        >
                          {r.plan.notes}
                        </p>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'planActions',
                  header: 'Actions',
                  align: 'right',
                  render: (r) => (
                    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openShareModal([r.challan.id])}
                        title="Share via WhatsApp / Email / PDF"
                        className="inline-flex items-center justify-center rounded-md border border-[#16A34A] bg-[#F0FDF4] p-1.5 text-[#15803D] hover:bg-[#DCFCE7] transition-colors"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openReceivingModal(r)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#059669] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#047857] transition-colors"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Collected</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCollectionPlanModal([r.challan.id])}
                        className="inline-flex items-center rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setClearPlanTarget(r.challan)}
                        title="Remove Collection Plan"
                        className="inline-flex items-center justify-center rounded-md border border-[#FECACA] bg-[#FEF2F2] p-1.5 text-[#DC2626] hover:bg-[#FEE2E2] transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </MintSection>

      {/* Modal 1: Create / Edit Challan Collection Plan (Single or Bulk) */}
      <Modal
        open={planTargetIds.length > 0}
        onClose={() => setPlanTargetIds([])}
        title={
          planTargetIds.length > 1
            ? `Bulk Challan Collection Plan (${planTargetIds.length} Challans)`
            : `Challan Collection Plan — ${planTargetChallans[0]?.challan.challanNo || ''}`
        }
        subtitle={
          planTargetIds.length > 1
            ? 'Assign one collection schedule, collector, and vehicle to all selected pending challans.'
            : `${planTargetChallans[0]?.challan.customerName || ''} · Delivered ${formatDate(planTargetChallans[0]?.challan.deliveryDate)}`
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveCollectionPlan} className="space-y-4">
          {/* Selected Challans Summary */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
              Target Pending Challan{planTargetChallans.length > 1 ? 's' : ''} ({planTargetChallans.length})
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {planTargetChallans.map((r) => (
                <span
                  key={r.challan.id}
                  className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-medium text-[#0F172A]"
                >
                  <span className="font-mono-tabular font-bold text-[#1D4ED8]">
                    {r.challan.challanNo}
                  </span>
                  <span className="text-[#64748B]">· {r.challan.customerName}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={FORM_LABEL_CLS}>
                Planned Collection Date <span className="text-[#DC2626]">*</span>
              </label>
              <DateInput
                required
                autoFocus
                value={planDate}
                onChange={setPlanDate}
                className={FORM_INPUT_CLS}
              />
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Priority</label>
              <select
                value={planPriority}
                onChange={(e) => setPlanPriority(e.target.value as CollectionPriority)}
                className={FORM_INPUT_CLS}
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>
                Assigned Collector / Driver <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                list="challan-collector-suggestions"
                placeholder="e.g. Md. Kamal Hossain / Rider"
                value={planAssignedTo}
                onChange={(e) => setPlanAssignedTo(e.target.value)}
                className={FORM_INPUT_CLS}
              />
              <datalist id="challan-collector-suggestions">
                {staffSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Vehicle / Transport</label>
              <input
                type="text"
                list="challan-vehicle-suggestions"
                placeholder="e.g. DM-MA-11-52-39 or Motorbike"
                value={planVehicleNo}
                onChange={(e) => setPlanVehicleNo(e.target.value)}
                className={FORM_INPUT_CLS}
              />
              <datalist id="challan-vehicle-suggestions">
                {state.vehicles.map((v) => (
                  <option key={v.id} value={v.vehicleNumber}>
                    {v.vehicleType} — {v.driverName}
                  </option>
                ))}
                <option value="Motorbike / Courier" />
                <option value="Office Rider" />
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label className={FORM_LABEL_CLS}>Customer Contact Person / Phone</label>
              <input
                type="text"
                placeholder="e.g. Store In-charge / Gate Security phone number"
                value={planContactPerson}
                onChange={(e) => setPlanContactPerson(e.target.value)}
                className={FORM_INPUT_CLS}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={FORM_LABEL_CLS}>Collection Plan Notes / Instructions</label>
              <textarea
                rows={2}
                placeholder="e.g. Collect signed original challan copy from Factory Gate-2 before 4 PM"
                value={planNotes}
                onChange={(e) => setPlanNotes(e.target.value)}
                className={`${FORM_INPUT_CLS} h-auto py-2`}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setPlanTargetIds([])}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <CalendarClock className="h-4 w-4" />
              <span>Save Collection Plan</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Confirm Customer Receiving Copy (POD) */}
      <Modal
        open={Boolean(receivingChallan)}
        onClose={() => setReceivingChallan(null)}
        title={`Customer Receiving Status — ${receivingChallan?.challanNo || ''}`}
        subtitle={
          receivingChallan
            ? `${receivingChallan.customerName} · PI: ${receivingChallan.piNumber} · Delivered ${formatDate(receivingChallan.deliveryDate)}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveReceivingStatus} className="space-y-4">
          <div>
            <label className={FORM_LABEL_CLS}>Receiving Copy Status</label>
            <select
              value={recStatus}
              onChange={(e) => setRecStatus(e.target.value as PODStatus)}
              className={FORM_INPUT_CLS}
            >
              <option value="Delivered (POD Confirmed)">
                Received — Signed Copy Collected (POD Confirmed)
              </option>
              <option value="Dispatched">Pending Receiving (Dispatched)</option>
              <option value="In Transit">Pending Receiving (In Transit)</option>
              <option value="Returned">Returned</option>
            </select>
          </div>

          {recStatus === 'Delivered (POD Confirmed)' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={FORM_LABEL_CLS}>
                  Receiving Date <span className="text-[#DC2626]">*</span>
                </label>
                <DateInput
                  required
                  autoFocus
                  value={recDate}
                  onChange={setRecDate}
                  className={FORM_INPUT_CLS}
                />
              </div>

              <div>
                <label className={FORM_LABEL_CLS}>
                  Signed / Received By <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Customer Store Officer / Signatory"
                  value={recReceivedBy}
                  onChange={(e) => setRecReceivedBy(e.target.value)}
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>
          )}

          <div>
            <label className={FORM_LABEL_CLS}>Receiving Remarks</label>
            <textarea
              rows={2}
              placeholder="e.g. Original signed challan copy handed over to Commercial"
              value={recRemarks}
              onChange={(e) => setRecRemarks(e.target.value)}
              className={`${FORM_INPUT_CLS} h-auto py-2`}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setReceivingChallan(null)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Save Receiving Status</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: Confirm Remove Collection Plan */}
      <Modal
        open={Boolean(clearPlanTarget)}
        onClose={() => setClearPlanTarget(null)}
        title="Remove Collection Plan?"
        subtitle={
          clearPlanTarget
            ? `Challan ${clearPlanTarget.challanNo} — ${clearPlanTarget.customerName}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#475569] leading-relaxed">
            This will clear the scheduled collection date, collector, and notes from challan{' '}
            <strong className="text-[#0F172A]">{clearPlanTarget?.challanNo}</strong>. The challan
            will remain in <strong>Pending Receiving</strong> so you can reschedule it anytime.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setClearPlanTarget(null)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClearPlan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove Plan</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal 4: Printable Challan Collection Route Sheet */}
      <Modal
        open={printSheetOpen}
        onClose={() => setPrintSheetOpen(false)}
        title="Challan Receiving Collection Route Sheet"
        subtitle={`Prepared on ${formatDate(todayIso)} · ${metrics.plannedCount} Planned / ${metrics.pendingCount} Total Pending`}
        maxWidthClass="max-w-5xl"
        isPrintModal
        headerActions={
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / Save PDF</span>
          </button>
        }
      >
        <div className="space-y-4 text-[#0F172A]">
          <div className="border-b-2 border-[#0F172A] pb-3 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <img
                src={state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH}
                alt={state.settings.companyName}
                className={
                  state.settings.companyLogoDataUri
                    ? 'h-11 max-w-[200px] w-auto object-contain object-left select-none shrink-0'
                    : 'h-11 w-auto object-contain select-none shrink-0'
                }
              />
              <div>
                <h2 className="text-base font-bold uppercase tracking-tight">
                  {state.settings.companyName}
                </h2>
                <p className="text-xs text-[#475569]">{state.settings.companyAddress}</p>
                <p className="mt-1 text-sm font-bold text-[#1D4ED8]">
                  PENDING CHALLAN RECEIVING COLLECTION PLAN SHEET
                </p>
              </div>
            </div>
            <div className="text-right text-xs font-mono-tabular space-y-0.5">
              <p>
                <strong>Print Date:</strong> {formatDate(todayIso)}
              </p>
              <p>
                <strong>Prepared By:</strong> {currentUser.fullName}
              </p>
              <p>
                <strong>Total Pending:</strong> {metrics.pendingCount} ({metrics.plannedCount} Planned)
              </p>
            </div>
          </div>

          {plannedGroups.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">
              No active collection plans scheduled. Schedule pending challans first to generate a driver route sheet.
            </p>
          ) : (
            plannedGroups.map((grp) => (
              <div key={grp.dateKey} className="space-y-1.5">
                <div className="bg-[#F1F5F9] px-3 py-1.5 rounded font-bold text-xs flex items-center justify-between">
                  <span>Collection Date: {formatDate(grp.dateKey)}</span>
                  <span>{grp.items.length} Challan(s)</span>
                </div>
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-y border-[#CBD5E1] text-left">
                      <th className="py-1.5 px-2 font-bold">SL</th>
                      <th className="py-1.5 px-2 font-bold">Challan No</th>
                      <th className="py-1.5 px-2 font-bold">Delivery Date</th>
                      <th className="py-1.5 px-2 font-bold">PI No</th>
                      <th className="py-1.5 px-2 font-bold">Customer & Address</th>
                      <th className="py-1.5 px-2 font-bold">Collector / Vehicle</th>
                      <th className="py-1.5 px-2 font-bold">Contact / Notes</th>
                      <th className="py-1.5 px-2 font-bold text-center">Collected?</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {grp.items.map((r, idx) => (
                      <tr key={r.challan.id}>
                        <td className="py-1.5 px-2 font-mono-tabular">{idx + 1}</td>
                        <td className="py-1.5 px-2 font-mono-tabular font-bold">
                          {r.challan.challanNo}
                        </td>
                        <td className="py-1.5 px-2 font-mono-tabular whitespace-nowrap">
                          {formatDate(r.challan.deliveryDate)}
                        </td>
                        <td className="py-1.5 px-2 font-mono-tabular">{r.challan.piNumber}</td>
                        <td className="py-1.5 px-2">
                          <div className="font-semibold">{r.challan.customerName}</div>
                          <div className="text-[10px] text-[#475569]">
                            {r.challan.customerDeliveryAddress}
                          </div>
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="font-semibold">{r.plan?.assignedTo}</div>
                          <div className="text-[10px] text-[#475569] font-mono-tabular">
                            {r.plan?.vehicleNo || '—'} ({r.plan?.priority})
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-[10px]">
                          <div>{r.plan?.contactPerson || '—'}</div>
                          {r.plan?.notes && <div className="italic">{r.plan.notes}</div>}
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <span className="inline-block h-4 w-4 border border-[#0F172A] rounded-xs" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}

          <div className="grid grid-cols-3 gap-8 pt-10 text-center text-xs">
            <div className="border-t border-[#94A3B8] pt-1.5">Dispatch / Store Officer</div>
            <div className="border-t border-[#94A3B8] pt-1.5">Collector / Driver Signature</div>
            <div className="border-t border-[#94A3B8] pt-1.5">Verified By (Commercial / Accounts)</div>
          </div>
        </div>
      </Modal>

      {/* Modal 5: Share Pending Challan Table (WhatsApp / Email / Copy Table / PNG) */}
      <Modal
        open={shareTargetIds.length > 0}
        onClose={() => setShareTargetIds([])}
        title={`Share Pending Challans — ${shareTitle}`}
        subtitle="Share via WhatsApp, Email, PDF, or Excel."
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {/* Recipient Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={FORM_LABEL_CLS}>
                WhatsApp Number (Optional)
              </label>
              <input
                type="text"
                autoFocus
                placeholder="e.g. 01712345678 (or blank)"
                value={sharePhone}
                onChange={(e) => setSharePhone(e.target.value)}
                className={`${FORM_INPUT_CLS} font-mono-tabular`}
              />
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Recipient Email (Optional)</label>
              <input
                type="email"
                list="challan-share-email-suggestions"
                placeholder="e.g. logistics@company.com"
                value={shareEmail}
                onChange={(e) => setShareEmail(e.target.value)}
                className={FORM_INPUT_CLS}
              />
              <datalist id="challan-share-email-suggestions">
                {state.users
                  .filter((u) => u.status === 'Active' && u.email)
                  .map((u) => (
                    <option key={u.id} value={u.email}>
                      {u.fullName} ({u.role})
                    </option>
                  ))}
              </datalist>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>Email Subject</label>
              <input
                type="text"
                value={shareSubject}
                onChange={(e) => setShareSubject(e.target.value)}
                className={FORM_INPUT_CLS}
              />
            </div>
          </div>

          {/* Preview Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                onClick={() => setSharePreviewMode('table')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sharePreviewMode === 'table'
                    ? 'bg-[#0F172A] text-white shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>Formatted Table Preview ({shareTargetRows.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSharePreviewMode('text')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sharePreviewMode === 'text'
                    ? 'bg-[#0F172A] text-white shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp / Mail Text Table</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  handleDownloadPdfList(
                    shareTargetRows.map((r) => r.challan),
                    shareTitle,
                    'Pending_Challan_List'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-[#9E1B32] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors"
                title="Download A4 Landscape PDF List to share on WhatsApp or Email"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>Download PDF (.pdf)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const list = shareTargetRows.map((r) => r.challan);
                  exportChallanStatusExcel(list, 'Pending_Challan_List');
                  notify(
                    `Downloaded Excel List (${list.length} pending challan${list.length > 1 ? 's' : ''}).`,
                    'success'
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#059669] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] transition-colors"
                title="Download Excel (.xlsx) workbook for these pending challans"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Download Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={handleCopyHtmlTable}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8] bg-[#EFF6FF] px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
                title="Copy full styled HTML table to paste directly into Gmail or Outlook"
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>Copy Table (Email)</span>
              </button>
              <button
                type="button"
                onClick={handleCopyTableImage}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#16A34A] bg-[#F0FDF4] px-2.5 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-[#DCFCE7] transition-colors"
                title="Copy HD PNG image of this table to paste (Ctrl+V) directly into WhatsApp"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Copy PNG (WhatsApp)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadTablePng}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors"
                title="Download HD PNG table image"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PNG</span>
              </button>
            </div>
          </div>

          {/* Formatted Table View OR Monospace Text View */}
          {sharePreviewMode === 'table' ? (
            <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
              <div className="border-t-4 border-t-[#9E1B32] px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-[#0F172A]">{state.settings.companyName}</p>
                  <p className="text-xs font-bold text-[#1D4ED8] uppercase">{shareTitle}</p>
                </div>
                <div className="text-right text-[11px] font-mono-tabular text-[#475569]">
                  <p>
                    Report Date: <strong className="text-[#0F172A]">{formatDate(todayIso)}</strong>
                  </p>
                  <p>
                    Total Pending:{' '}
                    <strong className="text-[#DC2626]">{shareTargetRows.length} Challan(s)</strong>
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[340px]">
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-[#0F172A] text-white text-left">
                      <th className="py-2 px-2.5 text-center font-semibold border-r border-white/15">
                        SL
                      </th>
                      <th className="py-2 px-2.5 font-semibold whitespace-nowrap border-r border-white/15">
                        Delivery Date
                      </th>
                      <th className="py-2 px-2.5 font-semibold whitespace-nowrap border-r border-white/15">
                        Challan No
                      </th>
                      <th className="py-2 px-2.5 font-semibold whitespace-nowrap border-r border-white/15">
                        PI No
                      </th>
                      <th className="py-2 px-2.5 font-semibold border-r border-white/15">
                        Customer &amp; Address
                      </th>
                      <th className="py-2 px-2.5 font-semibold whitespace-nowrap border-r border-white/15">
                        Buyer
                      </th>
                      <th className="py-2 px-2.5 text-right font-semibold whitespace-nowrap border-r border-white/15">
                        Qty (Pcs)
                      </th>
                      <th className="py-2 px-2.5 text-center font-semibold border-r border-white/15">
                        Box
                      </th>
                      <th className="py-2 px-2.5 text-center font-semibold whitespace-nowrap border-r border-white/15">
                        Pending Days
                      </th>
                      <th className="py-2 px-2.5 font-semibold whitespace-nowrap">
                        Collection Plan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {shareTargetRows.map((r, idx) => (
                      <tr
                        key={r.challan.id}
                        className={idx % 2 === 0 ? 'bg-white' : 'bg-[#F8FAFC]'}
                      >
                        <td className="py-2 px-2.5 text-center font-mono-tabular text-[#64748B] border-r border-[#E2E8F0]">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5 font-mono-tabular whitespace-nowrap text-[#0F172A] border-r border-[#E2E8F0]">
                          {formatDate(r.challan.deliveryDate)}
                        </td>
                        <td className="py-2 px-2.5 font-mono-tabular font-bold whitespace-nowrap text-[#0F172A] border-r border-[#E2E8F0]">
                          {r.challan.challanNo}
                        </td>
                        <td className="py-2 px-2.5 font-mono-tabular font-semibold whitespace-nowrap text-[#1D4ED8] border-r border-[#E2E8F0]">
                          {r.challan.piNumber}
                        </td>
                        <td className="py-2 px-2.5 border-r border-[#E2E8F0] min-w-[170px]">
                          <p className="font-semibold text-[#0F172A]">{r.challan.customerName}</p>
                          {r.challan.customerDeliveryAddress && (
                            <p className="text-[10px] text-[#64748B] line-clamp-1">
                              {r.challan.customerDeliveryAddress}
                            </p>
                          )}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap text-[#334155] border-r border-[#E2E8F0]">
                          {r.challan.retailer}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-tabular font-semibold whitespace-nowrap text-[#0F172A] border-r border-[#E2E8F0]">
                          {formatNumber(r.challan.totalDispatchQty)}
                        </td>
                        <td className="py-2 px-2.5 text-center font-mono-tabular text-[#334155] border-r border-[#E2E8F0]">
                          {r.challan.cartonCount}
                        </td>
                        <td className="py-2 px-2.5 text-center whitespace-nowrap border-r border-[#E2E8F0]">
                          <span
                            className={`inline-block rounded px-2 py-0.5 font-mono-tabular text-[11px] font-bold ${
                              r.isOverdue
                                ? 'bg-[#FEE2E2] text-[#DC2626]'
                                : r.ageDays >= WARNING_PENDING_DAYS
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#EFF6FF] text-[#1D4ED8]'
                            }`}
                          >
                            {r.ageDays === 0
                              ? 'Today (0d)'
                              : `${r.ageDays} day${r.ageDays > 1 ? 's' : ''}`}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-[11px] text-[#334155] whitespace-nowrap">
                          {r.plan?.plannedDate ? (
                            <span>
                              <strong className="font-mono-tabular text-[#0F172A]">
                                {formatDate(r.plan.plannedDate)}
                              </strong>
                              {r.plan.assignedTo ? ` · ${r.plan.assignedTo}` : ''}
                            </span>
                          ) : (
                            <span className="italic text-[#94A3B8]">Not Planned</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#F1F5F9] font-bold text-[#0F172A] border-t border-[#CBD5E1]">
                      <td colSpan={6} className="py-2 px-2.5 text-right">
                        TOTAL ({shareTargetRows.length} Pending Challan
                        {shareTargetRows.length > 1 ? 's' : ''})
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-tabular">
                        {formatNumber(
                          shareTargetRows.reduce((s, r) => s + r.challan.totalDispatchQty, 0)
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-center font-mono-tabular">
                        {formatNumber(
                          shareTargetRows.reduce((s, r) => s + r.challan.cartonCount, 0)
                        )}
                      </td>
                      <td colSpan={2} className="py-2 px-2.5 text-[11px] font-medium text-[#475569]">
                        Collect signed receiving copies
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={FORM_LABEL_CLS}>
                  Aligned Monospace Table (Sent via WhatsApp / Email Links)
                </label>
                <button
                  type="button"
                  onClick={handleCopyShareMessage}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                >
                  <Copy className="h-3 w-3" />
                  <span>Copy Text Table</span>
                </button>
              </div>
              <textarea
                rows={11}
                value={shareMessage}
                onChange={(e) => setShareMessage(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-[#FAFAFA] p-3 text-[11px] font-mono-tabular whitespace-pre overflow-x-auto leading-relaxed text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15"
              />
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setShareTargetIds([])}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Close
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareMessage}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
              >
                <Copy className="h-4 w-4 text-[#475569]" />
                <span>Copy Text Table</span>
              </button>

              <a
                href={mailtoShareUrl}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors"
              >
                <Mail className="h-4 w-4" />
                <span>Send via Email</span>
              </a>

              <a
                href={whatsAppShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15803D] transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Send via WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </Modal>

      {/* Print Official Delivery Challan Modal */}
      <PrintChallanModal challan={printingChallan} onClose={() => setPrintingChallan(null)} />
    </div>
  );
};
