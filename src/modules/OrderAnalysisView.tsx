import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Mail,
  MessageSquarePlus,
  PackageCheck,
  Phone,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { DateInput } from '../components/ui/DateInput';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { getPiLinesRemainingBalance } from '../services/erpEngine';
import { CustomerPI, CustomerPILine } from '../types/erp';
import {
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import {
  createCsServiceRequest,
  CsRequesterNotification,
  CsRequestPriority,
  CsServiceRequest,
  loadCsRequesterNotifications,
  loadCsServiceRequests,
  markAllCsRequesterNotificationsRead,
  markCsRequesterNotificationRead,
} from '../utils/csRequestsStore';
import { generateCustomerPiPdf } from '../utils/generatePiPdf';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import { PrintPIModal } from './PrintPIModal';

export interface OrderAnalysisViewProps {
  onOpenPiPage?: () => void;
}

export type OrderPipelineStage =
  | 'Draft Approval'
  | 'Waiting PO Issue'
  | 'In Production'
  | 'Ready in Store'
  | 'Partially Delivered'
  | 'Delivered';

export type CsFollowUpTag =
  | 'On Track'
  | 'Ready to Ship - Confirm Delivery'
  | 'Call Customer - Update ETA'
  | 'Waiting Customer Confirmation'
  | 'Supplier Delay - Inform Customer'
  | 'Payment / LC Follow-Up'
  | 'Completed';

export interface CsFollowUpEntry {
  piId: string;
  tag: CsFollowUpTag;
  lastContactDate: string;
  nextFollowUpDate: string;
  contactedPerson: string;
  note: string;
  updatedBy: string;
  updatedAt: string;
  history: Array<{
    id: string;
    date: string;
    tag: CsFollowUpTag;
    note: string;
    actor: string;
  }>;
}

export interface OrderLineAnalysis {
  line: CustomerPILine;
  orderedQty: number;
  poOrderedQty: number;
  poPendingQty: number;
  grnReceivedQty: number;
  deliveredQty: number;
  readyInStoreQty: number;
  pendingDeliveryQty: number;
  invoicedQty: number;
  supplierNames: string[];
}

export interface OrderAnalysisRow {
  pi: CustomerPI;
  isApproved: boolean;
  customerContactPerson: string;
  customerPhone: string;
  customerEmail: string;
  customerDeliveryAddress: string;
  customerCity: string;
  totalSkus: number;
  orderedQty: number;
  orderedValueUsd: number;
  poOrderedQty: number;
  poPendingQty: number;
  poCoveragePct: number;
  grnReceivedQty: number;
  grnCoveragePct: number;
  deliveredQty: number;
  deliveryCoveragePct: number;
  readyInStoreQty: number;
  pendingDeliveryQty: number;
  invoicedQty: number;
  invoicedAmountUsd: number;
  collectedAmountUsd: number;
  stage: OrderPipelineStage;
  targetDeliveryDate: string;
  daysUntilDue: number | null;
  ageDays: number;
  isUrgentOrOverdue: boolean;
  linkedPoNumbers: string[];
  linkedGrnNumbers: string[];
  linkedChallanNumbers: string[];
  linkedInvoiceNumbers: string[];
  supplierNames: string[];
  lineAnalyses: OrderLineAnalysis[];
  followUp: CsFollowUpEntry;
  latestPoRequest?: CsServiceRequest;
  latestDispatchRequest?: CsServiceRequest;
}

type StageFilterTab =
  | 'all'
  | 'waiting-po'
  | 'in-production'
  | 'ready-in-store'
  | 'partial-delivery'
  | 'delivered'
  | 'urgent-followup';

const CS_FOLLOWUP_STORAGE_KEY = 'mainetti_erp_cs_order_followups_v1';

const getTodayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

const computeDaysBetween = (fromIso: string, toIso: string): number | null => {
  if (!fromIso || !toIso) return null;
  const f = fromIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const t = toIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!f || !t) return null;
  const d1 = Date.UTC(Number(f[1]), Number(f[2]) - 1, Number(f[3]));
  const d2 = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3]));
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
};

const loadStoredFollowUps = (): Record<string, CsFollowUpEntry> => {
  try {
    const raw = localStorage.getItem(CS_FOLLOWUP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const OrderAnalysisView: React.FC<OrderAnalysisViewProps> = ({ onOpenPiPage }) => {
  const { state, currentUser, notify } = useErp();

  const [followUpMap, setFollowUpMap] = useState<Record<string, CsFollowUpEntry>>(() =>
    loadStoredFollowUps()
  );

  const [csRequests, setCsRequests] = useState<CsServiceRequest[]>(() =>
    loadCsServiceRequests()
  );
  const [requesterNotifs, setRequesterNotifs] = useState<CsRequesterNotification[]>(() =>
    loadCsRequesterNotifications().filter((n) => !n.read)
  );
  const [showNotifTable, setShowNotifTable] = useState<boolean>(true);

  useEffect(() => {
    try {
      localStorage.setItem(CS_FOLLOWUP_STORAGE_KEY, JSON.stringify(followUpMap));
    } catch {
      // Ignore storage quota issues
    }
  }, [followUpMap]);

  useEffect(() => {
    const syncHandler = () => {
      setCsRequests(loadCsServiceRequests());
      setRequesterNotifs(loadCsRequesterNotifications().filter((n) => !n.read));
    };
    window.addEventListener('erp-cs-requests-updated', syncHandler);
    return () => window.removeEventListener('erp-cs-requests-updated', syncHandler);
  }, []);

  const [stageTab, setStageTab] = useState<StageFilterTab>('all');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [retailerFilter, setRetailerFilter] = useState<string>('ALL');
  const [followUpTagFilter, setFollowUpTagFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const [inspectRow, setInspectRow] = useState<OrderAnalysisRow | null>(null);
  const [followUpModalRow, setFollowUpModalRow] = useState<OrderAnalysisRow | null>(null);
  const [printingPI, setPrintingPI] = useState<CustomerPI | null>(null);
  const [requestsLogModalOpen, setRequestsLogModalOpen] = useState<boolean>(false);

  // CS Request Modals (PO Request & Dispatch Request — stays on this page, no navigation to PO/Delivery)
  const [poRequestTarget, setPoRequestTarget] = useState<OrderAnalysisRow | null>(null);
  const [poReqPriority, setPoReqPriority] = useState<CsRequestPriority>('High Priority');
  const [poReqTargetDate, setPoReqTargetDate] = useState<string>('');
  const [poReqRemarks, setPoReqRemarks] = useState<string>('');
  const [poReqLineQtys, setPoReqLineQtys] = useState<Record<string, number>>({});

  const [dispatchRequestTarget, setDispatchRequestTarget] = useState<OrderAnalysisRow | null>(
    null
  );
  const [dspReqPriority, setDspReqPriority] = useState<CsRequestPriority>('High Priority');
  const [dspReqTargetDate, setDspReqTargetDate] = useState<string>('');
  const [dspReqAddress, setDspReqAddress] = useState<string>('');
  const [dspReqContact, setDspReqContact] = useState<string>('');
  const [dspReqPhone, setDspReqPhone] = useState<string>('');
  const [dspReqRemarks, setDspReqRemarks] = useState<string>('');
  const [dspReqLineQtys, setDspReqLineQtys] = useState<Record<string, number>>({});

  // Follow-up form state
  const [draftTag, setDraftTag] = useState<CsFollowUpTag>('On Track');
  const [draftNextDate, setDraftNextDate] = useState<string>('');
  const [draftContactPerson, setDraftContactPerson] = useState<string>('');
  const [draftNote, setDraftNote] = useState<string>('');
  const [copiedMessage, setCopiedMessage] = useState<boolean>(false);

  const todayIso = useMemo(() => getTodayIso(), []);

  // Build comprehensive real-time Order Analysis rows across PI -> PO -> GRN -> Challan -> Invoice
  const orderRows = useMemo<OrderAnalysisRow[]>(() => {
    return state.customerPIs
      .map((pi) => {
        const isApproved = isCustomerPiApproved(pi);
        const customerMaster = (state.settings.customers || []).find(
          (c) => c.name.trim().toUpperCase() === pi.customerName.trim().toUpperCase()
        );

        // Linked Supplier POs
        const linkedPOs = state.supplierPOs.filter(
          (po) =>
            po.status !== 'Cancelled' &&
            (po.piId === pi.id ||
              (po.piNumber &&
                po.piNumber.trim().toUpperCase() === pi.piNumber.trim().toUpperCase()) ||
              po.lines.some(
                (l) =>
                  l.piNumber &&
                  l.piNumber.trim().toUpperCase() === pi.piNumber.trim().toUpperCase()
              ))
        );
        const poIds = new Set(linkedPOs.map((p) => p.id));
        const poNums = new Set(linkedPOs.map((p) => p.poNumber.trim().toUpperCase()));

        // Linked GRNs (Approved / Verified receipts)
        const linkedGRNs = state.grnStock.filter(
          (g) =>
            g.verificationStatus !== 'Rejected' &&
            (poIds.has(g.poId) || poNums.has(g.poNumber.trim().toUpperCase()))
        );

        // Linked Delivery Challans
        const linkedChallans = state.deliveryChallans.filter(
          (c) =>
            c.podStatus !== 'Returned' &&
            (c.piId === pi.id ||
              c.piNumber.trim().toUpperCase() === pi.piNumber.trim().toUpperCase())
        );

        // Linked Customer Commercial Invoices
        const linkedInvoices = (state.customerInvoices || []).filter(
          (inv) =>
            inv.status !== 'Cancelled' &&
            (inv.piId === pi.id ||
              inv.piNumber.trim().toUpperCase() === pi.piNumber.trim().toUpperCase())
        );

        // Remaining PO balance per line
        const poBalanceList = getPiLinesRemainingBalance(pi, state.supplierPOs);

        const supplierSet = new Set<string>();
        linkedPOs.forEach((po) => {
          if (po.supplierName?.trim()) supplierSet.add(po.supplierName.trim());
        });

        const lineAnalyses: OrderLineAnalysis[] = (pi.lines || []).map((piLine) => {
          const orderedQty = Number(piLine.qty) || 0;
          const cov = poBalanceList.find((b) => b.line.id === piLine.id);
          const poOrderedQty = cov ? cov.alreadyOrderedQty : 0;
          const poPendingQty = cov ? cov.remainingQty : orderedQty;

          const grnReceivedQty = linkedGRNs
            .flatMap((g) => g.lines)
            .filter(
              (gl) =>
                (gl.productCodeErp &&
                  piLine.productCodeErp &&
                  gl.productCodeErp.trim().toUpperCase() ===
                    piLine.productCodeErp.trim().toUpperCase()) ||
                gl.productCode.trim().toUpperCase() ===
                  piLine.productCode.trim().toUpperCase()
            )
            .reduce((s, gl) => s + (Number(gl.acceptedQty) || 0), 0);

          const deliveredQty = linkedChallans
            .flatMap((c) => c.lines)
            .filter(
              (cl) =>
                cl.piLineId === piLine.id ||
                (cl.productCodeErp &&
                  piLine.productCodeErp &&
                  cl.productCodeErp.trim().toUpperCase() ===
                    piLine.productCodeErp.trim().toUpperCase()) ||
                cl.productCode.trim().toUpperCase() ===
                  piLine.productCode.trim().toUpperCase()
            )
            .reduce(
              (s, cl) =>
                s + Math.max(0, (Number(cl.dispatchQty) || 0) - (Number(cl.returnedQty) || 0)),
              0
            );

          const invoicedQty = linkedInvoices
            .flatMap((inv) => inv.lines)
            .filter(
              (il) =>
                il.piLineId === piLine.id ||
                (il.productCodeErp &&
                  piLine.productCodeErp &&
                  il.productCodeErp.trim().toUpperCase() ===
                    piLine.productCodeErp.trim().toUpperCase()) ||
                il.productCode.trim().toUpperCase() ===
                  piLine.productCode.trim().toUpperCase()
            )
            .reduce((s, il) => s + (Number(il.qty) || 0), 0);

          const readyInStoreQty = Math.max(0, grnReceivedQty - deliveredQty);
          const pendingDeliveryQty = Math.max(0, orderedQty - deliveredQty);

          const lineSups: string[] = [];
          if (piLine.selectedSupplierName?.trim()) {
            lineSups.push(piLine.selectedSupplierName.trim());
            supplierSet.add(piLine.selectedSupplierName.trim());
          } else if (piLine.preferredSupplierName?.trim()) {
            lineSups.push(piLine.preferredSupplierName.trim());
            supplierSet.add(piLine.preferredSupplierName.trim());
          }

          return {
            line: piLine,
            orderedQty,
            poOrderedQty,
            poPendingQty,
            grnReceivedQty,
            deliveredQty,
            readyInStoreQty,
            pendingDeliveryQty,
            invoicedQty,
            supplierNames: lineSups,
          };
        });

        const orderedQty =
          lineAnalyses.reduce((s, l) => s + l.orderedQty, 0) || Number(pi.grandTotalQty) || 0;
        const orderedValueUsd =
          Number(pi.grandTotalAmountUsd) ||
          lineAnalyses.reduce((s, l) => s + (Number(l.line.lineTotalUsd) || 0), 0);

        const poOrderedQty = lineAnalyses.reduce((s, l) => s + l.poOrderedQty, 0);
        const poPendingQty = lineAnalyses.reduce((s, l) => s + l.poPendingQty, 0);
        const grnReceivedQty = lineAnalyses.reduce((s, l) => s + l.grnReceivedQty, 0);
        const deliveredQty = lineAnalyses.reduce((s, l) => s + l.deliveredQty, 0);
        const readyInStoreQty = Math.max(0, grnReceivedQty - deliveredQty);
        const pendingDeliveryQty = Math.max(0, orderedQty - deliveredQty);
        const invoicedQty = lineAnalyses.reduce((s, l) => s + l.invoicedQty, 0);
        const invoicedAmountUsd = linkedInvoices.reduce(
          (s, i) => s + (Number(i.netReceivableUsd) || 0),
          0
        );
        const collectedAmountUsd = linkedInvoices.reduce(
          (s, i) => s + (Number(i.collectedAmountUsd) || 0),
          0
        );

        const poCoveragePct =
          orderedQty > 0 ? Math.min(100, Math.round((poOrderedQty / orderedQty) * 100)) : 0;
        const grnCoveragePct =
          orderedQty > 0 ? Math.min(100, Math.round((grnReceivedQty / orderedQty) * 100)) : 0;
        const deliveryCoveragePct =
          orderedQty > 0 ? Math.min(100, Math.round((deliveredQty / orderedQty) * 100)) : 0;

        // Determine current pipeline stage
        let stage: OrderPipelineStage = 'Waiting PO Issue';
        if (!isApproved && pi.status !== 'Completed') {
          stage = 'Draft Approval';
        } else if (
          pi.status === 'Completed' ||
          (orderedQty > 0 && deliveredQty >= orderedQty)
        ) {
          stage = 'Delivered';
        } else if (deliveredQty > 0 && deliveredQty < orderedQty) {
          stage = 'Partially Delivered';
        } else if (readyInStoreQty > 0) {
          stage = 'Ready in Store';
        } else if (poOrderedQty > 0 && poPendingQty === 0) {
          stage = 'In Production';
        } else {
          stage = 'Waiting PO Issue';
        }

        const targetDeliveryDate =
          pi.estCompletionDate ||
          pi.lines.find((l) => l.deliverySchedule)?.deliverySchedule ||
          '';

        const daysUntilDue = targetDeliveryDate
          ? computeDaysBetween(todayIso, targetDeliveryDate)
          : null;
        const ageDays = Math.max(0, computeDaysBetween(pi.piDate, todayIso) ?? 0);

        // Default or stored CS Follow-Up entry
        const defaultTag: CsFollowUpTag =
          stage === 'Delivered'
            ? 'Completed'
            : stage === 'Ready in Store'
            ? 'Ready to Ship - Confirm Delivery'
            : daysUntilDue !== null && daysUntilDue < 0
            ? 'Supplier Delay - Inform Customer'
            : daysUntilDue !== null && daysUntilDue <= 3
            ? 'Call Customer - Update ETA'
            : 'On Track';

        const storedFollowUp = followUpMap[pi.id];
        const followUp: CsFollowUpEntry = storedFollowUp || {
          piId: pi.id,
          tag: defaultTag,
          lastContactDate: '',
          nextFollowUpDate: targetDeliveryDate || '',
          contactedPerson: customerMaster?.contactPerson || '',
          note:
            stage === 'Ready in Store'
              ? `${formatNumber(readyInStoreQty)} Pcs received in Store — confirm delivery slot with customer.`
              : stage === 'Waiting PO Issue'
              ? `Pending Supplier PO for ${formatNumber(poPendingQty)} Pcs.`
              : stage === 'Partially Delivered'
              ? `${formatNumber(deliveredQty)} Pcs delivered; follow up on balance ${formatNumber(
                  pendingDeliveryQty
                )} Pcs.`
              : '',
          updatedBy: 'System Auto',
          updatedAt: pi.piDate,
          history: [],
        };

        const isUrgentOrOverdue =
          stage !== 'Delivered' &&
          ((daysUntilDue !== null && daysUntilDue <= 3) ||
            followUp.tag === 'Supplier Delay - Inform Customer' ||
            followUp.tag === 'Call Customer - Update ETA' ||
            followUp.tag === 'Ready to Ship - Confirm Delivery' ||
            (Boolean(followUp.nextFollowUpDate) && followUp.nextFollowUpDate <= todayIso));

        const latestPoRequest = csRequests.find(
          (req) => req.piId === pi.id && req.requestType === 'PO_ISSUE_REQUEST'
        );
        const latestDispatchRequest = csRequests.find(
          (req) => req.piId === pi.id && req.requestType === 'DISPATCH_REQUEST'
        );

        return {
          pi,
          isApproved,
          customerContactPerson: customerMaster?.contactPerson || 'Merchandising Team',
          customerPhone: customerMaster?.phone || '',
          customerEmail: customerMaster?.email || '',
          customerDeliveryAddress:
            customerMaster?.deliveryAddress ||
            customerMaster?.billingAddress ||
            pi.customerAddress ||
            '',
          customerCity: customerMaster?.city || '',
          totalSkus: pi.lines.length,
          orderedQty,
          orderedValueUsd,
          poOrderedQty,
          poPendingQty,
          poCoveragePct,
          grnReceivedQty,
          grnCoveragePct,
          deliveredQty,
          deliveryCoveragePct,
          readyInStoreQty,
          pendingDeliveryQty,
          invoicedQty,
          invoicedAmountUsd,
          collectedAmountUsd,
          stage,
          targetDeliveryDate,
          daysUntilDue,
          ageDays,
          isUrgentOrOverdue,
          linkedPoNumbers: linkedPOs.map((p) => p.poNumber),
          linkedGrnNumbers: linkedGRNs.map((g) => g.grnNumber),
          linkedChallanNumbers: linkedChallans.map((c) => c.challanNo),
          linkedInvoiceNumbers: linkedInvoices.map((i) => i.invoiceNumber),
          supplierNames: Array.from(supplierSet),
          lineAnalyses,
          followUp,
          latestPoRequest,
          latestDispatchRequest,
        };
      })
      .sort((a, b) => {
        if (a.stage !== 'Delivered' && b.stage === 'Delivered') return -1;
        if (a.stage === 'Delivered' && b.stage !== 'Delivered') return 1;
        return b.pi.piDate.localeCompare(a.pi.piDate);
      });
  }, [
    state.customerPIs,
    state.settings.customers,
    state.supplierPOs,
    state.grnStock,
    state.deliveryChallans,
    state.customerInvoices,
    followUpMap,
    csRequests,
    todayIso,
  ]);

  // Stage counts & metrics for the interactive pipeline cards
  const pipelineMetrics = useMemo(() => {
    const waitingPo = orderRows.filter(
      (r) => r.stage === 'Waiting PO Issue' || r.stage === 'Draft Approval'
    );
    const inProd = orderRows.filter((r) => r.stage === 'In Production');
    const readyStore = orderRows.filter(
      (r) => r.stage === 'Ready in Store' || (r.readyInStoreQty > 0 && r.stage !== 'Delivered')
    );
    const partialDel = orderRows.filter((r) => r.stage === 'Partially Delivered');
    const delivered = orderRows.filter((r) => r.stage === 'Delivered');
    const urgent = orderRows.filter((r) => r.isUrgentOrOverdue);

    const activeOrders = orderRows.filter((r) => r.stage !== 'Delivered');
    const totalOrderedQty = orderRows.reduce((s, r) => s + r.orderedQty, 0);
    const totalDeliveredQty = orderRows.reduce((s, r) => s + r.deliveredQty, 0);
    const totalReadyInStoreQty = orderRows.reduce((s, r) => s + r.readyInStoreQty, 0);
    const totalOrderedValueUsd = orderRows.reduce((s, r) => s + r.orderedValueUsd, 0);
    const activePendingValueUsd = activeOrders.reduce((s, r) => s + r.orderedValueUsd, 0);
    const overallFulfillmentPct =
      totalOrderedQty > 0 ? Math.round((totalDeliveredQty / totalOrderedQty) * 100) : 0;

    return {
      allCount: orderRows.length,
      activeCount: activeOrders.length,
      waitingPoCount: waitingPo.length,
      waitingPoQty: waitingPo.reduce((s, r) => s + r.poPendingQty, 0),
      inProdCount: inProd.length,
      inProdQty: inProd.reduce((s, r) => s + r.pendingDeliveryQty, 0),
      readyStoreCount: readyStore.length,
      totalReadyInStoreQty,
      partialDelCount: partialDel.length,
      partialPendingQty: partialDel.reduce((s, r) => s + r.pendingDeliveryQty, 0),
      deliveredCount: delivered.length,
      urgentCount: urgent.length,
      overdueCount: orderRows.filter(
        (r) => r.stage !== 'Delivered' && r.daysUntilDue !== null && r.daysUntilDue < 0
      ).length,
      totalOrderedQty,
      totalDeliveredQty,
      totalOrderedValueUsd,
      activePendingValueUsd,
      overallFulfillmentPct,
    };
  }, [orderRows]);

  // Customer-wise summary cards for CS quick follow-up
  const customerSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        customerName: string;
        contactPerson: string;
        phone: string;
        email: string;
        totalOrders: number;
        activeOrders: number;
        orderedQty: number;
        deliveredQty: number;
        readyInStoreQty: number;
        pendingDeliveryQty: number;
        totalValueUsd: number;
        urgentCount: number;
      }
    >();

    for (const r of orderRows) {
      const key = r.pi.customerName.trim();
      const existing = map.get(key) || {
        customerName: key,
        contactPerson: r.customerContactPerson,
        phone: r.customerPhone,
        email: r.customerEmail,
        totalOrders: 0,
        activeOrders: 0,
        orderedQty: 0,
        deliveredQty: 0,
        readyInStoreQty: 0,
        pendingDeliveryQty: 0,
        totalValueUsd: 0,
        urgentCount: 0,
      };
      existing.totalOrders += 1;
      if (r.stage !== 'Delivered') existing.activeOrders += 1;
      existing.orderedQty += r.orderedQty;
      existing.deliveredQty += r.deliveredQty;
      existing.readyInStoreQty += r.readyInStoreQty;
      existing.pendingDeliveryQty += r.pendingDeliveryQty;
      existing.totalValueUsd += r.orderedValueUsd;
      if (r.isUrgentOrOverdue) existing.urgentCount += 1;
      map.set(key, existing);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.activeOrders !== a.activeOrders) return b.activeOrders - a.activeOrders;
      return b.totalValueUsd - a.totalValueUsd;
    });
  }, [orderRows]);

  const uniqueRetailers = useMemo(() => {
    const s = new Set<string>();
    orderRows.forEach((r) => {
      if (r.pi.retailer?.trim()) s.add(r.pi.retailer.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [orderRows]);

  // Filtered rows based on active stage tab & dropdown filters
  const filteredRows = useMemo(() => {
    return orderRows.filter((r) => {
      if (stageTab === 'waiting-po') {
        if (r.stage !== 'Waiting PO Issue' && r.stage !== 'Draft Approval') return false;
      } else if (stageTab === 'in-production') {
        if (r.stage !== 'In Production') return false;
      } else if (stageTab === 'ready-in-store') {
        if (r.stage !== 'Ready in Store' && !(r.readyInStoreQty > 0 && r.stage !== 'Delivered'))
          return false;
      } else if (stageTab === 'partial-delivery') {
        if (r.stage !== 'Partially Delivered') return false;
      } else if (stageTab === 'delivered') {
        if (r.stage !== 'Delivered') return false;
      } else if (stageTab === 'urgent-followup') {
        if (!r.isUrgentOrOverdue) return false;
      }

      if (customerFilter !== 'ALL' && r.pi.customerName !== customerFilter) return false;
      if (retailerFilter !== 'ALL' && r.pi.retailer !== retailerFilter) return false;
      if (followUpTagFilter !== 'ALL' && r.followUp.tag !== followUpTagFilter) return false;
      if (dateFrom && r.pi.piDate < dateFrom) return false;
      if (dateTo && r.pi.piDate > dateTo) return false;
      return true;
    });
  }, [
    orderRows,
    stageTab,
    customerFilter,
    retailerFilter,
    followUpTagFilter,
    dateFrom,
    dateTo,
  ]);

  // Open PO Issue Request Modal (stays on Order Analysis page)
  const openPoRequestModal = (row: OrderAnalysisRow) => {
    if (!row.isApproved) {
      notify(
        `PI ${row.pi.piNumber} is currently "${row.pi.status}". Only Approved PIs can request Supplier PO issue.`,
        'error'
      );
      return;
    }
    const initQtys: Record<string, number> = {};
    row.lineAnalyses.forEach((la) => {
      if (la.poPendingQty > 0) {
        initQtys[la.line.id] = la.poPendingQty;
      }
    });
    setPoRequestTarget(row);
    setPoReqPriority(row.isUrgentOrOverdue ? 'Urgent' : 'High Priority');
    setPoReqTargetDate(row.targetDeliveryDate || todayIso);
    setPoReqRemarks(
      row.latestPoRequest?.remarks ||
        `Please issue Supplier PO for ${row.pi.piNumber} (${row.pi.customerName} / Buyer: ${
          row.pi.retailer || '—'
        }) to meet customer delivery schedule.`
    );
    setPoReqLineQtys(initQtys);
  };

  const handleSubmitPoRequest = () => {
    if (!poRequestTarget) return;
    const reqLines = poRequestTarget.lineAnalyses
      .filter((la) => la.poPendingQty > 0 && (Number(poReqLineQtys[la.line.id]) || 0) > 0)
      .map((la) => {
        const reqQty = Math.min(
          la.poPendingQty,
          Math.max(0, Number(poReqLineQtys[la.line.id]) || 0)
        );
        return {
          piLineId: la.line.id,
          productCode: la.line.productCode,
          description: la.line.description || la.line.productType || la.line.productCode,
          orderedQty: la.orderedQty,
          availableOrUnissuedQty: la.poPendingQty,
          requestedQty: reqQty,
        };
      })
      .filter((l) => l.requestedQty > 0);

    const totalReqQty = reqLines.reduce((s, l) => s + l.requestedQty, 0);
    if (totalReqQty <= 0) {
      notify('Please specify at least 1 unissued SKU quantity to request PO issue.', 'error');
      return;
    }

    const created = createCsServiceRequest({
      requestType: 'PO_ISSUE_REQUEST',
      piId: poRequestTarget.pi.id,
      piNumber: poRequestTarget.pi.piNumber,
      customerName: poRequestTarget.pi.customerName,
      retailer: poRequestTarget.pi.retailer || '',
      customerOrderRef: poRequestTarget.pi.customerOrderRef || '',
      priority: poReqPriority,
      targetDate: poReqTargetDate || todayIso,
      totalRequestedQty: totalReqQty,
      remarks: poReqRemarks.trim(),
      lines: reqLines,
      requestedBy: currentUser.fullName,
    });

    setCsRequests(loadCsServiceRequests());
    notify(
      `PO Issue Request ${created.requestNo} submitted to Procurement for ${poRequestTarget.pi.piNumber} (${formatNumber(
        totalReqQty
      )} Pcs).`,
      'success'
    );
    setPoRequestTarget(null);
  };

  // Open Dispatch Request Modal (stays on Order Analysis page)
  const openDispatchRequestModal = (row: OrderAnalysisRow) => {
    const initQtys: Record<string, number> = {};
    row.lineAnalyses.forEach((la) => {
      const defaultCandidate =
        la.readyInStoreQty > 0 ? la.readyInStoreQty : la.pendingDeliveryQty;
      if (defaultCandidate > 0) {
        initQtys[la.line.id] = defaultCandidate;
      }
    });
    setDispatchRequestTarget(row);
    setDspReqPriority(row.readyInStoreQty > 0 ? 'Urgent' : 'High Priority');
    setDspReqTargetDate(row.targetDeliveryDate || todayIso);
    setDspReqAddress(row.customerDeliveryAddress || '');
    setDspReqContact(row.customerContactPerson || '');
    setDspReqPhone(row.customerPhone || '');
    setDspReqRemarks(
      row.latestDispatchRequest?.remarks ||
        `Customer confirmed delivery slot for ${row.pi.piNumber}. Please prepare Delivery Challan & dispatch.`
    );
    setDspReqLineQtys(initQtys);
  };

  const handleSubmitDispatchRequest = () => {
    if (!dispatchRequestTarget) return;
    const reqLines = dispatchRequestTarget.lineAnalyses
      .filter((la) => (Number(dspReqLineQtys[la.line.id]) || 0) > 0)
      .map((la) => {
        const maxAllowed =
          la.readyInStoreQty > 0 ? la.readyInStoreQty : la.pendingDeliveryQty;
        const reqQty = Math.min(
          maxAllowed,
          Math.max(0, Number(dspReqLineQtys[la.line.id]) || 0)
        );
        return {
          piLineId: la.line.id,
          productCode: la.line.productCode,
          description: la.line.description || la.line.productType || la.line.productCode,
          orderedQty: la.orderedQty,
          availableOrUnissuedQty: la.readyInStoreQty,
          requestedQty: reqQty,
        };
      })
      .filter((l) => l.requestedQty > 0);

    const totalReqQty = reqLines.reduce((s, l) => s + l.requestedQty, 0);
    if (totalReqQty <= 0) {
      notify('Please enter a valid dispatch request quantity (> 0).', 'error');
      return;
    }

    const created = createCsServiceRequest({
      requestType: 'DISPATCH_REQUEST',
      piId: dispatchRequestTarget.pi.id,
      piNumber: dispatchRequestTarget.pi.piNumber,
      customerName: dispatchRequestTarget.pi.customerName,
      retailer: dispatchRequestTarget.pi.retailer || '',
      customerOrderRef: dispatchRequestTarget.pi.customerOrderRef || '',
      priority: dspReqPriority,
      targetDate: dspReqTargetDate || todayIso,
      deliveryAddress: dspReqAddress.trim(),
      receiverContact: dspReqContact.trim(),
      receiverPhone: dspReqPhone.trim(),
      totalRequestedQty: totalReqQty,
      remarks: dspReqRemarks.trim(),
      lines: reqLines,
      requestedBy: currentUser.fullName,
    });

    setCsRequests(loadCsServiceRequests());
    notify(
      `Dispatch Request ${created.requestNo} sent to Store & Dispatch team for ${dispatchRequestTarget.pi.piNumber} (${formatNumber(
        totalReqQty
      )} Pcs).`,
      'success'
    );
    setDispatchRequestTarget(null);
  };

  const openFollowUpModal = (row: OrderAnalysisRow) => {
    setFollowUpModalRow(row);
    setDraftTag(row.followUp.tag);
    setDraftNextDate(row.followUp.nextFollowUpDate || row.targetDeliveryDate || todayIso);
    setDraftContactPerson(row.followUp.contactedPerson || row.customerContactPerson || '');
    setDraftNote(row.followUp.note || '');
    setCopiedMessage(false);
  };

  const handleSaveFollowUp = () => {
    if (!followUpModalRow) return;
    const piId = followUpModalRow.pi.id;
    const prev = followUpMap[piId];
    const nowStr = new Date().toISOString();
    const nextEntry: CsFollowUpEntry = {
      piId,
      tag: draftTag,
      lastContactDate: todayIso,
      nextFollowUpDate: draftNextDate,
      contactedPerson: draftContactPerson.trim() || followUpModalRow.customerContactPerson,
      note: draftNote.trim(),
      updatedBy: currentUser.fullName,
      updatedAt: nowStr,
      history: [
        {
          id: `fup-${Date.now()}`,
          date: todayIso,
          tag: draftTag,
          note: draftNote.trim() || `Status updated to "${draftTag}"`,
          actor: currentUser.fullName,
        },
        ...(prev?.history || []),
      ].slice(0, 15),
    };

    setFollowUpMap((curr) => ({
      ...curr,
      [piId]: nextEntry,
    }));
    notify(
      `Saved CS follow-up for ${followUpModalRow.pi.piNumber} (${followUpModalRow.pi.customerName}).`,
      'success'
    );
    setFollowUpModalRow(null);
  };

  const buildCustomerUpdateMessage = (row: OrderAnalysisRow): string => {
    const linesSummary = row.lineAnalyses
      .map(
        (la, i) =>
          `  ${i + 1}. ${la.line.productCode} (${
            la.line.description || la.line.productType || 'Label'
          }) — Ordered: ${formatNumber(la.orderedQty)} Pcs | Ready in Store: ${formatNumber(
            la.readyInStoreQty
          )} Pcs | Delivered: ${formatNumber(la.deliveredQty)} Pcs | Balance: ${formatNumber(
            la.pendingDeliveryQty
          )} Pcs`
      )
      .join('\n');

    return [
      `Dear ${draftContactPerson || row.customerContactPerson || row.pi.customerName},`,
      ``,
      `Greetings from Customer Service! Please find the latest live order status update for your order:`,
      `• Proforma Invoice (PI): ${row.pi.piNumber} (Dated: ${formatDate(row.pi.piDate)})`,
      `• Buyer / Retailer: ${row.pi.retailer || '—'} | Customer PO Ref: ${
        row.pi.customerOrderRef || '—'
      }`,
      `• Current Order Stage: ${row.stage}`,
      `• Total Ordered Qty: ${formatNumber(row.orderedQty)} Pcs`,
      `• Ready in Store (Available for Dispatch): ${formatNumber(row.readyInStoreQty)} Pcs`,
      `• Already Delivered Qty: ${formatNumber(row.deliveredQty)} Pcs (${
        row.deliveryCoveragePct
      }%)`,
      `• Remaining Balance to Deliver: ${formatNumber(row.pendingDeliveryQty)} Pcs`,
      `• Target Delivery Schedule: ${
        row.targetDeliveryDate ? formatDate(row.targetDeliveryDate) : 'As Scheduled'
      }`,
      ``,
      `Item-Wise Breakdown:`,
      linesSummary,
      draftNote.trim() ? `\nCS Note / Update: ${draftNote.trim()}` : '',
      ``,
      `Please let us know if you would like to schedule dispatch for the ready items or have any questions.`,
      `Best Regards,`,
      `${currentUser.fullName} — Customer Service Team`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyFollowUpMessage = (row: OrderAnalysisRow) => {
    const msg = buildCustomerUpdateMessage(row);
    navigator.clipboard.writeText(msg);
    setCopiedMessage(true);
    notify(`Customer status update copied to clipboard for ${row.pi.piNumber}.`, 'success');
  };

  const handleExportCsv = () => {
    const headers = [
      'PI Number',
      'PI Date',
      'Customer Name',
      'Contact Person',
      'Customer Phone',
      'Buyer / Retailer',
      'Customer PO Ref',
      'Current Stage',
      'Ordered Qty (Pcs)',
      'Order Value (USD)',
      'PO Issued Qty',
      'PO Coverage %',
      'Store GRN Qty',
      'Ready in Store Qty',
      'Delivered Qty',
      'Delivery %',
      'Pending Delivery Balance',
      'Target Delivery Date',
      'CS Follow-Up Status',
      'Next Follow-Up Date',
      'CS Follow-Up Note',
      'PO Request Status',
      'Dispatch Request Status',
    ];

    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const csvRows = [
      headers.join(','),
      ...filteredRows.map((r) =>
        [
          r.pi.piNumber,
          r.pi.piDate,
          r.pi.customerName,
          r.customerContactPerson,
          r.customerPhone,
          r.pi.retailer,
          r.pi.customerOrderRef || '',
          r.stage,
          r.orderedQty,
          r.orderedValueUsd.toFixed(2),
          r.poOrderedQty,
          `${r.poCoveragePct}%`,
          r.grnReceivedQty,
          r.readyInStoreQty,
          r.deliveredQty,
          `${r.deliveryCoveragePct}%`,
          r.pendingDeliveryQty,
          r.targetDeliveryDate,
          r.followUp.tag,
          r.followUp.nextFollowUpDate,
          r.followUp.note,
          r.latestPoRequest
            ? `${r.latestPoRequest.requestNo} (${r.latestPoRequest.totalRequestedQty} Pcs)`
            : 'None',
          r.latestDispatchRequest
            ? `${r.latestDispatchRequest.requestNo} (${r.latestDispatchRequest.totalRequestedQty} Pcs)`
            : 'None',
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CS_Order_Analysis_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${filteredRows.length} orders to CSV.`, 'success');
  };

  const getStageBadgeStyle = (stage: OrderPipelineStage): string => {
    switch (stage) {
      case 'Delivered':
        return 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]';
      case 'Ready in Store':
        return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
      case 'Partially Delivered':
        return 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]';
      case 'In Production':
        return 'bg-[#F3E8FF] text-[#7E22CE] border-[#E9D5FF]';
      case 'Waiting PO Issue':
        return 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]';
      case 'Draft Approval':
        return 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';
    }
  };

  const getFollowUpTagStyle = (tag: CsFollowUpTag): string => {
    switch (tag) {
      case 'Completed':
      case 'On Track':
        return 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]';
      case 'Ready to Ship - Confirm Delivery':
        return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
      case 'Call Customer - Update ETA':
      case 'Waiting Customer Confirmation':
      case 'Payment / LC Follow-Up':
        return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
      case 'Supplier Delay - Inform Customer':
        return 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]';
    }
  };

  const columns = useMemo<DataColumn<OrderAnalysisRow>[]>(
    () => [
      {
        key: 'orderCustomer',
        header: 'Order & Customer',
        sortValue: (r) => r.pi.piNumber,
        render: (r) => (
          <div className="space-y-0.5 py-1 min-w-[190px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInspectRow(r);
                }}
                className="font-bold text-[#9E1B32] hover:underline font-mono-tabular text-left cursor-pointer text-xs"
                title="Open 360° Order Status"
              >
                {r.pi.piNumber}
              </button>
              <StatusBadge tone={getToneForStatus(r.pi.status)} label={r.pi.status} />
            </div>
            <div className="text-[11px] text-[#334155] truncate">
              <strong className="text-[#0F172A]">{r.pi.customerName}</strong>
              <span className="text-[#64748B]"> ({r.pi.retailer || 'General'})</span>
            </div>
          </div>
        ),
      },
      {
        key: 'stage',
        header: 'Pipeline Stage',
        sortValue: (r) => r.deliveryCoveragePct,
        render: (r) => (
          <div className="space-y-1 py-1 min-w-[155px]">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-bold ${getStageBadgeStyle(
                  r.stage
                )}`}
              >
                {r.stage === 'Delivered' && <CheckCircle2 className="h-3 w-3" />}
                {r.stage === 'Ready in Store' && <PackageCheck className="h-3 w-3" />}
                {r.stage === 'Partially Delivered' && <Truck className="h-3 w-3" />}
                {r.stage === 'In Production' && <Clock className="h-3 w-3" />}
                {r.stage === 'Waiting PO Issue' && <AlertTriangle className="h-3 w-3" />}
                {r.stage}
              </span>
              <span className="text-[11px] font-bold font-mono-tabular text-[#0F172A]">
                {r.deliveryCoveragePct}%
              </span>
            </div>
            <div className="w-full bg-[#E2E8F0] rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-[#059669] h-1.5 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, r.deliveryCoveragePct))}%` }}
              />
            </div>
          </div>
        ),
      },
      {
        key: 'quantityValue',
        header: 'Quantity & Value',
        align: 'right',
        sortValue: (r) => r.orderedQty,
        render: (r) => (
          <div className="space-y-0.5 py-1 font-mono-tabular text-right min-w-[140px]">
            <div className="text-xs font-bold text-[#0F172A]">
              {formatNumber(r.orderedQty)} Pcs
              <span className="text-[#D97706] font-semibold text-[11px] ml-1.5">
                {r.pendingDeliveryQty > 0 ? `(Bal: ${formatNumber(r.pendingDeliveryQty)})` : '(Done)'}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-[#475569]">
              {formatCurrencyUsd(r.orderedValueUsd)}
            </div>
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Actions & CS Requests',
        align: 'right',
        render: (r) => (
          <div
            className="flex flex-wrap items-center justify-end gap-1.5 py-1 min-w-[210px]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => openFollowUpModal(r)}
              className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2.5 py-1 text-[11px] font-bold text-white shadow-xs hover:bg-[#881337] transition-colors cursor-pointer"
              title="Log Customer Follow-Up Note"
            >
              <MessageSquarePlus className="h-3 w-3" />
              <span>Follow-Up</span>
            </button>

            <button
              type="button"
              onClick={() => setInspectRow(r)}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
              title="View 360° SKU Breakdown"
            >
              <Eye className="h-3 w-3 text-[#1D4ED8]" />
              <span>360°</span>
            </button>

            {(r.readyInStoreQty > 0 || r.pendingDeliveryQty > 0) && r.stage !== 'Delivered' && (
              <button
                type="button"
                onClick={() => openDispatchRequestModal(r)}
                className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors cursor-pointer"
                title="Submit Dispatch Request"
              >
                <Truck className="h-3 w-3" />
                <span>Dispatch</span>
              </button>
            )}

            {r.poPendingQty > 0 && (
              <button
                type="button"
                onClick={() => openPoRequestModal(r)}
                className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-[11px] font-bold text-[#B45309] hover:bg-[#FEF3C7] transition-colors cursor-pointer"
                title="Submit PO Issue Request"
              >
                <Send className="h-3 w-3" />
                <span>PO</span>
              </button>
            )}
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-3">
      {/* Compact Hideable Table: Final Challan / Supplier PO Completion Notifications for CS Requesters */}
      {requesterNotifs.length > 0 && (
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/80 shadow-2xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#D1FAE5]/70 border-b border-[#A7F3D0]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#059669] px-1.5 text-[11px] font-extrabold text-white font-mono-tabular">
                {requesterNotifs.length}
              </span>
              <Bell className="h-4 w-4 text-[#047857] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#065F46] truncate">
                  Request Completed Alerts — Final Challan Saved / PO Issued
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  markAllCsRequesterNotificationsRead();
                  notify('Marked all CS completion alerts as seen.', 'success');
                }}
                className="inline-flex items-center gap-1 rounded border border-[#6EE7B7] bg-white px-2 py-1 text-[11px] font-bold text-[#047857] hover:bg-[#ECFDF5] cursor-pointer"
              >
                <Check className="h-3 w-3" />
                <span>Mark All Seen</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNotifTable((v) => !v)}
                className="inline-flex items-center gap-1 rounded border border-[#6EE7B7] bg-white px-2 py-1 text-[11px] font-bold text-[#065F46] hover:bg-[#ECFDF5] cursor-pointer"
              >
                {showNotifTable ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>Show ({requesterNotifs.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {showNotifTable && (
            <div className="overflow-x-auto bg-white">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-[#F0FDF4] border-b border-[#D1FAE5] text-[10px] font-bold uppercase text-[#065F46]">
                    <th className="px-2.5 py-1.5">Completed Action</th>
                    <th className="px-2.5 py-1.5">Notify (Requested By)</th>
                    <th className="px-2.5 py-1.5">PI & Customer</th>
                    <th className="px-2.5 py-1.5">Final Doc #</th>
                    <th className="px-2.5 py-1.5 text-right">Qty</th>
                    <th className="px-2.5 py-1.5">Done By</th>
                    <th className="px-2.5 py-1.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECFDF5]">
                  {requesterNotifs.map((n) => (
                    <tr key={n.id} className="hover:bg-[#F0FDF4]/60">
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                            n.requestType === 'DISPATCH_REQUEST'
                              ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                              : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {n.requestType === 'DISPATCH_REQUEST'
                            ? 'Final Challan Saved'
                            : 'Supplier PO Issued'}
                        </span>
                        <span className="ml-1.5 text-[10px] font-mono-tabular text-[#64748B]">
                          ({n.requestNo})
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap font-bold text-[#0F172A]">
                        {n.requestedBy}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <span className="font-bold text-[#9E1B32] font-mono-tabular">
                          {n.piNumber}
                        </span>
                        <span className="ml-1.5 text-[#334155]">{n.customerName}</span>
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap font-bold font-mono-tabular text-[#047857]">
                        {n.docNo}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-right font-mono-tabular font-bold text-[#0F172A]">
                        {formatNumber(n.completedQty)} Pcs
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-[11px] text-[#475569]">
                        {n.completedBy} · {formatDate(n.completedAt.slice(0, 10))}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => markCsRequesterNotificationRead(n.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#047857] hover:bg-[#D1FAE5] cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                          <span>Seen</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Top 4 Executive CS KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Orders & Fulfillment
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1F2] text-[#9E1B32]">
              <BarChart3 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <p className="text-2xl font-extrabold font-mono-tabular text-[#0F172A]">
              {formatNumber(pipelineMetrics.allCount)}{' '}
              <span className="text-xs font-semibold text-[#64748B]">
                ({pipelineMetrics.activeCount} Active)
              </span>
            </p>
            <span className="rounded bg-[#ECFDF5] px-1.5 py-0.5 text-xs font-bold text-[#059669] font-mono-tabular">
              {pipelineMetrics.overallFulfillmentPct}% Delivered
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#475569] font-mono-tabular">
            {formatNumber(pipelineMetrics.totalOrderedQty)} Pcs ·{' '}
            {formatCurrencyUsd(pipelineMetrics.totalOrderedValueUsd)}
          </p>
        </div>

        <div
          onClick={() =>
            setStageTab((curr) => (curr === 'ready-in-store' ? 'all' : 'ready-in-store'))
          }
          className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/60 p-3.5 shadow-2xs cursor-pointer hover:bg-[#EFF6FF] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E40AF]">
              Ready in Store (Request Dispatch)
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#DBEAFE] text-[#1D4ED8]">
              <PackageCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-extrabold font-mono-tabular text-[#1D4ED8]">
            {formatNumber(pipelineMetrics.totalReadyInStoreQty)}{' '}
            <span className="text-xs font-bold">Pcs</span>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-[#1E3A8A]">
            Across {pipelineMetrics.readyStoreCount} Orders ready to send Dispatch Request
          </p>
        </div>

        <div
          onClick={() =>
            setStageTab((curr) => (curr === 'in-production' ? 'all' : 'in-production'))
          }
          className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-2xs cursor-pointer hover:bg-[#F8FAFC] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              In Production & Pending PO
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3E8FF] text-[#7E22CE]">
              <ClipboardList className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-extrabold font-mono-tabular text-[#0F172A]">
            {formatNumber(pipelineMetrics.inProdCount + pipelineMetrics.waitingPoCount)}{' '}
            <span className="text-xs font-semibold text-[#64748B]">Orders</span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#475569]">
            <span className="font-semibold text-[#7E22CE]">
              {pipelineMetrics.inProdCount} In Supplier Prod
            </span>{' '}
            ·{' '}
            <span className="font-semibold text-[#DC2626]">
              {pipelineMetrics.waitingPoCount} Waiting PO
            </span>
          </p>
        </div>

        <div
          onClick={() =>
            setStageTab((curr) => (curr === 'urgent-followup' ? 'all' : 'urgent-followup'))
          }
          className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/65 p-3.5 shadow-2xs cursor-pointer hover:bg-[#FEF2F2] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
              CS Follow-Up Priority
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626]">
              <Phone className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-extrabold font-mono-tabular text-[#DC2626]">
            {formatNumber(pipelineMetrics.urgentCount)}{' '}
            <span className="text-xs font-bold">Orders</span>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-[#7F1D1D]">
            {pipelineMetrics.overdueCount} Overdue Target · Click to filter follow-up queue
          </p>
        </div>
      </div>

      {/* Interactive Live Order Stage Pipeline Funnel */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-3 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#9E1B32] text-white text-xs font-bold">
              CS
            </span>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#0F172A]">
                Live Order Pipeline, Customer Follow-Up & Service Requests
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenPiPage && (
              <button
                type="button"
                onClick={onOpenPiPage}
                className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-[#881337] cursor-pointer"
                title="Go to Proforma Invoices (PI) Page"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Go to PI Page</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setRequestsLogModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-bold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
              title="View all PO Issue Requests & Dispatch Requests sent by CS"
            >
              <Send className="h-3.5 w-3.5 text-[#1D4ED8]" />
              <span>CS Requests Sent ({csRequests.length})</span>
            </button>



            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#059669]" />
              <span>Export CS Report (CSV)</span>
            </button>
          </div>
        </div>

        {/* 7 Interactive Stage Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {[
            {
              key: 'all' as StageFilterTab,
              label: 'All Orders',
              count: pipelineMetrics.allCount,
              sub: `${formatNumber(pipelineMetrics.totalOrderedQty)} Pcs`,
              activeCls: 'border-[#0F172A] bg-[#0F172A] text-white',
              idleCls: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#94A3B8]',
            },
            {
              key: 'waiting-po' as StageFilterTab,
              label: '1. Waiting PO',
              count: pipelineMetrics.waitingPoCount,
              sub: `${formatNumber(pipelineMetrics.waitingPoQty)} Pcs Unissued`,
              activeCls: 'border-[#DC2626] bg-[#DC2626] text-white',
              idleCls: 'border-[#FECACA] bg-[#FEF2F2]/60 text-[#991B1B] hover:bg-[#FEF2F2]',
            },
            {
              key: 'in-production' as StageFilterTab,
              label: '2. In Production',
              count: pipelineMetrics.inProdCount,
              sub: 'At Supplier Factory',
              activeCls: 'border-[#7E22CE] bg-[#7E22CE] text-white',
              idleCls: 'border-[#E9D5FF] bg-[#FAF5FF] text-[#6B21A8] hover:bg-[#F3E8FF]',
            },
            {
              key: 'ready-in-store' as StageFilterTab,
              label: '3. Ready in Store',
              count: pipelineMetrics.readyStoreCount,
              sub: `${formatNumber(pipelineMetrics.totalReadyInStoreQty)} Pcs to Ship`,
              activeCls: 'border-[#1D4ED8] bg-[#1D4ED8] text-white',
              idleCls: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF] hover:bg-[#DBEAFE]',
            },
            {
              key: 'partial-delivery' as StageFilterTab,
              label: '4. Partial Delivery',
              count: pipelineMetrics.partialDelCount,
              sub: `${formatNumber(pipelineMetrics.partialPendingQty)} Pcs Balance`,
              activeCls: 'border-[#D97706] bg-[#D97706] text-white',
              idleCls: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]',
            },
            {
              key: 'delivered' as StageFilterTab,
              label: '5. Delivered (100%)',
              count: pipelineMetrics.deliveredCount,
              sub: 'Completed Orders',
              activeCls: 'border-[#059669] bg-[#059669] text-white',
              idleCls: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] hover:bg-[#D1FAE5]',
            },
            {
              key: 'urgent-followup' as StageFilterTab,
              label: 'Urgent Follow-Up',
              count: pipelineMetrics.urgentCount,
              sub: `${pipelineMetrics.overdueCount} Overdue`,
              activeCls: 'border-[#9E1B32] bg-[#9E1B32] text-white',
              idleCls: 'border-[#F3C5CD] bg-[#FFF1F2] text-[#881337] hover:bg-[#FFE4E6]',
            },
          ].map((st) => {
            const isActive = stageTab === st.key;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setStageTab(st.key)}
                className={`flex flex-col justify-between rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                  isActive ? `${st.activeCls} shadow-xs` : st.idleCls
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span className="text-[11px] font-bold truncate">{st.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-xs font-extrabold font-mono-tabular ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white/80'
                    }`}
                  >
                    {st.count}
                  </span>
                </div>
              </button>
            );
          })}
        </div>


      </div>

      {/* Main CS Order Analysis & Follow-Up Table */}
      <MintSection
        stepNumber="06.1"
        title="CS Order Analysis & Customer Follow-Up Board"
        subtitle="Monitor live order progress, follow up with customers, and submit PO Issue Requests or Dispatch Requests without leaving this dashboard."
      >
        <DataTable
          data={filteredRows}
          columns={columns}
          rowKey={(r) => r.pi.id}
          tableId="cs-order-analysis-board"
          searchPlaceholder="Search PI no, customer, buyer, PO ref, product code, or CS note..."
          onRowClick={(r) => setInspectRow(r)}
          rowClassName={(r) =>
            r.readyInStoreQty > 0 && r.stage !== 'Delivered'
              ? 'bg-[#EFF6FF]/35'
              : r.daysUntilDue !== null && r.daysUntilDue < 0 && r.stage !== 'Delivered'
              ? 'bg-[#FEF2F2]/40'
              : ''
          }
          searchFilter={(r, q) => {
            const hay = [
              r.pi.piNumber,
              r.pi.customerName,
              r.pi.retailer,
              r.pi.customerOrderRef || '',
              r.customerContactPerson,
              r.customerPhone,
              r.stage,
              r.followUp.tag,
              r.followUp.note,
              r.latestPoRequest?.requestNo || '',
              r.latestDispatchRequest?.requestNo || '',
              ...r.linkedPoNumbers,
              ...r.linkedChallanNumbers,
              ...r.pi.lines.map((l) => `${l.productCode} ${l.description}`),
            ]
              .join(' ')
              .toLowerCase();
            return hay.includes(q);
          }}
          filterToolbar={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <Filter className="h-3.5 w-3.5 text-[#64748B]" />
                <select
                  value={customerFilter}
                  onChange={(e) => setCustomerFilter(e.target.value)}
                  className={FILTER_CONTROL_CLS}
                  aria-label="Filter by Customer"
                >
                  <option value="ALL">All Customers</option>
                  {customerSummaries.map((c) => (
                    <option key={c.customerName} value={c.customerName}>
                      {c.customerName} ({c.totalOrders})
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={retailerFilter}
                onChange={(e) => setRetailerFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
                aria-label="Filter by Buyer"
              >
                <option value="ALL">All Buyers / Retailers</option>
                {uniqueRetailers.map((ret) => (
                  <option key={ret} value={ret}>
                    Buyer: {ret}
                  </option>
                ))}
              </select>

              <select
                value={followUpTagFilter}
                onChange={(e) => setFollowUpTagFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
                aria-label="Filter by CS Follow-Up Status"
              >
                <option value="ALL">All Follow-Up Statuses</option>
                <option value="Ready to Ship - Confirm Delivery">
                  Ready to Ship - Confirm Delivery
                </option>
                <option value="Call Customer - Update ETA">Call Customer - Update ETA</option>
                <option value="Supplier Delay - Inform Customer">
                  Supplier Delay - Inform Customer
                </option>
                <option value="Waiting Customer Confirmation">
                  Waiting Customer Confirmation
                </option>
                <option value="Payment / LC Follow-Up">Payment / LC Follow-Up</option>
                <option value="On Track">On Track</option>
                <option value="Completed">Completed</option>
              </select>

              <div className="flex items-center gap-1">
                <DateInput
                  value={dateFrom}
                  onChange={setDateFrom}
                  className={`${FILTER_CONTROL_CLS} w-[125px]`}
                  title="PI Date From"
                />
                <span className="text-xs text-[#64748B]">to</span>
                <DateInput
                  value={dateTo}
                  onChange={setDateTo}
                  className={`${FILTER_CONTROL_CLS} w-[125px]`}
                  title="PI Date To"
                />
              </div>

              {(stageTab !== 'all' ||
                customerFilter !== 'ALL' ||
                retailerFilter !== 'ALL' ||
                followUpTagFilter !== 'ALL' ||
                dateFrom ||
                dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setStageTab('all');
                    setCustomerFilter('ALL');
                    setRetailerFilter('ALL');
                    setFollowUpTagFilter('ALL');
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          }
          emptyTitle="No orders match your current filter"
          emptyDescription="Try switching the pipeline stage tab above or clearing your search filters."
        />
      </MintSection>

      {/* Modal 1: Customer Follow-Up Logger & Instant WhatsApp/Email Update Generator */}
      <Modal
        open={Boolean(followUpModalRow)}
        onClose={() => setFollowUpModalRow(null)}
        title={
          followUpModalRow
            ? `Customer Follow-Up & Status Message — ${followUpModalRow.pi.piNumber}`
            : 'Customer Follow-Up'
        }
        maxWidthClass="max-w-4xl"
      >
        {followUpModalRow && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748B]">Customer & Contact</p>
                <p className="text-sm font-bold text-[#0F172A]">
                  {followUpModalRow.pi.customerName}
                </p>
                <p className="text-xs text-[#334155]">
                  {followUpModalRow.customerContactPerson}
                  {followUpModalRow.customerPhone ? ` · ${followUpModalRow.customerPhone}` : ''}
                </p>
                {followUpModalRow.customerEmail && (
                  <p className="text-[11px] text-[#1D4ED8]">{followUpModalRow.customerEmail}</p>
                )}
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  Order & Buyer Info
                </p>
                <p className="text-sm font-bold text-[#9E1B32] font-mono-tabular">
                  {followUpModalRow.pi.piNumber}
                </p>
                <p className="text-xs text-[#334155]">
                  Buyer: <strong>{followUpModalRow.pi.retailer || '—'}</strong> · Ref:{' '}
                  {followUpModalRow.pi.customerOrderRef || '—'}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Target Date:{' '}
                  <strong>
                    {followUpModalRow.targetDeliveryDate
                      ? formatDate(followUpModalRow.targetDeliveryDate)
                      : 'Not Set'}
                  </strong>
                </p>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  Live Fulfillment Snapshot
                </p>
                <p className="text-xs font-mono-tabular text-[#0F172A]">
                  Ordered: <strong>{formatNumber(followUpModalRow.orderedQty)} Pcs</strong>
                </p>
                <p className="text-xs font-mono-tabular text-[#1D4ED8] font-bold">
                  Ready in Store: {formatNumber(followUpModalRow.readyInStoreQty)} Pcs
                </p>
                <p className="text-xs font-mono-tabular text-[#059669]">
                  Delivered: {formatNumber(followUpModalRow.deliveredQty)} Pcs (
                  {followUpModalRow.deliveryCoveragePct}%)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={FORM_LABEL_CLS}>CS Follow-Up Action Status</label>
                <select
                  value={draftTag}
                  onChange={(e) => setDraftTag(e.target.value as CsFollowUpTag)}
                  className={FORM_INPUT_CLS}
                >
                  <option value="On Track">On Track</option>
                  <option value="Ready to Ship - Confirm Delivery">
                    Ready to Ship - Confirm Delivery
                  </option>
                  <option value="Call Customer - Update ETA">Call Customer - Update ETA</option>
                  <option value="Waiting Customer Confirmation">
                    Waiting Customer Confirmation
                  </option>
                  <option value="Supplier Delay - Inform Customer">
                    Supplier Delay - Inform Customer
                  </option>
                  <option value="Payment / LC Follow-Up">Payment / LC Follow-Up</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div>
                <label className={FORM_LABEL_CLS}>Customer Contact Person</label>
                <input
                  type="text"
                  value={draftContactPerson}
                  onChange={(e) => setDraftContactPerson(e.target.value)}
                  placeholder="Contact person name..."
                  className={FORM_INPUT_CLS}
                />
              </div>

              <div>
                <label className={FORM_LABEL_CLS}>Next Follow-Up Reminder Date</label>
                <DateInput
                  value={draftNextDate}
                  onChange={setDraftNextDate}
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>
                CS Follow-Up Note / Customer Feedback / Delivery Slot Note
              </label>
              <textarea
                rows={2}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="Write customer conversation summary, confirmed delivery date, or factory remarks..."
                className={`${FORM_INPUT_CLS} h-auto py-2`}
              />
            </div>

            <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#9E1B32]" />
                  <span className="text-xs font-bold text-[#0F172A]">
                    Ready-to-Send Customer Status Message (WhatsApp / Email)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyFollowUpMessage(followUpModalRow)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-bold text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    {copiedMessage ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#059669]" />
                        <span className="text-[#059669]">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#1D4ED8]" />
                        <span>Copy for WhatsApp / Email</span>
                      </>
                    )}
                  </button>
                  {followUpModalRow.customerEmail && (
                    <a
                      href={`mailto:${encodeURIComponent(
                        followUpModalRow.customerEmail
                      )}?subject=${encodeURIComponent(
                        `Order Status Update: ${followUpModalRow.pi.piNumber} (${
                          followUpModalRow.pi.retailer || followUpModalRow.pi.customerName
                        })`
                      )}&body=${encodeURIComponent(buildCustomerUpdateMessage(followUpModalRow))}`}
                      className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#1E40AF]"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Open in Email</span>
                    </a>
                  )}
                </div>
              </div>
              <pre className="max-h-[160px] overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-[11px] font-mono text-[#334155] whitespace-pre-wrap leading-relaxed">
                {buildCustomerUpdateMessage(followUpModalRow)}
              </pre>
            </div>

            {followUpModalRow.followUp.history.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  Previous CS Follow-Up Log
                </p>
                <div className="max-h-[120px] overflow-y-auto space-y-1 rounded-lg border border-[#E2E8F0] bg-white p-2">
                  {followUpModalRow.followUp.history.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-start justify-between gap-2 border-b border-[#F1F5F9] last:border-b-0 pb-1 last:pb-0 text-xs"
                    >
                      <div>
                        <span className="font-bold text-[#0F172A]">{h.tag}</span>
                        <span className="text-[#475569]"> — {h.note}</span>
                      </div>
                      <span className="shrink-0 text-[10px] font-mono-tabular text-[#64748B]">
                        {formatDate(h.date)} · {h.actor}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setFollowUpModalRow(null)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveFollowUp}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#881337] cursor-pointer"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Save CS Follow-Up</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 2: CS PO Issue Request Modal (Submits Request to Procurement without opening PO Page) */}
      <Modal
        open={Boolean(poRequestTarget)}
        onClose={() => setPoRequestTarget(null)}
        title={
          poRequestTarget
            ? `Submit PO Issue Request to Procurement — ${poRequestTarget.pi.piNumber}`
            : 'Submit PO Issue Request'
        }
        subtitle="Request the Procurement team to issue Supplier Purchase Order(s) for unissued SKU items."
        maxWidthClass="max-w-3xl"
      >
        {poRequestTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#92400E]">Order / PI No</p>
                <p className="font-extrabold text-[#0F172A] font-mono-tabular">
                  {poRequestTarget.pi.piNumber}
                </p>
                <p className="text-[11px] text-[#78350F]">
                  PI Date: {formatDate(poRequestTarget.pi.piDate)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#92400E]">Customer & Buyer</p>
                <p className="font-bold text-[#0F172A]">{poRequestTarget.pi.customerName}</p>
                <p className="text-[11px] text-[#78350F]">
                  Buyer: {poRequestTarget.pi.retailer || '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#92400E]">
                  Unissued PO Balance
                </p>
                <p className="font-extrabold text-[#DC2626] font-mono-tabular">
                  {formatNumber(poRequestTarget.poPendingQty)} Pcs Pending PO
                </p>
                <p className="text-[11px] text-[#78350F]">
                  Out of {formatNumber(poRequestTarget.orderedQty)} Pcs Ordered
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={FORM_LABEL_CLS}>Request Priority</label>
                <select
                  value={poReqPriority}
                  onChange={(e) => setPoReqPriority(e.target.value as CsRequestPriority)}
                  className={FORM_INPUT_CLS}
                >
                  <option value="Normal">Normal</option>
                  <option value="High Priority">High Priority</option>
                  <option value="Urgent">Urgent — Customer Waiting</option>
                </select>
              </div>
              <div>
                <label className={FORM_LABEL_CLS}>Required Delivery / Factory Target Date</label>
                <DateInput
                  value={poReqTargetDate}
                  onChange={setPoReqTargetDate}
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>

            {/* Unissued SKU Lines Table */}
            <div className="rounded-xl border border-[#E2E8F0] overflow-hidden">
              <div className="bg-[#F8FAFC] px-3 py-2 border-b border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                Unissued SKU Items to Request for PO Issue
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                      <th className="px-3 py-2">Product Code / Description</th>
                      <th className="px-2.5 py-2 text-right">PI Ordered</th>
                      <th className="px-2.5 py-2 text-right">Already in PO</th>
                      <th className="px-2.5 py-2 text-right text-[#DC2626]">Unissued Balance</th>
                      <th className="px-3 py-2 text-right">Request PO Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {poRequestTarget.lineAnalyses
                      .filter((la) => la.poPendingQty > 0)
                      .map((la) => (
                        <tr key={la.line.id}>
                          <td className="px-3 py-2">
                            <p className="font-bold text-[#0F172A] font-mono-tabular">
                              {la.line.productCode}
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              {la.line.description || la.line.productType}
                            </p>
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono-tabular">
                            {formatNumber(la.orderedQty)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono-tabular text-[#059669]">
                            {formatNumber(la.poOrderedQty)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono-tabular font-bold text-[#DC2626]">
                            {formatNumber(la.poPendingQty)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              max={la.poPendingQty}
                              value={poReqLineQtys[la.line.id] ?? la.poPendingQty}
                              onChange={(e) =>
                                setPoReqLineQtys((prev) => ({
                                  ...prev,
                                  [la.line.id]: Math.min(
                                    la.poPendingQty,
                                    Math.max(0, Number(e.target.value) || 0)
                                  ),
                                }))
                              }
                              className="w-28 h-8 rounded border border-[#94A3B8] px-2 text-right font-mono-tabular text-xs font-bold text-[#0F172A]"
                            />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>
                CS Note / Instructions for Procurement Team
              </label>
              <textarea
                rows={2}
                value={poReqRemarks}
                onChange={(e) => setPoReqRemarks(e.target.value)}
                placeholder="Enter customer urgency note or supplier instruction for Procurement..."
                className={`${FORM_INPUT_CLS} h-auto py-2`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setPoRequestTarget(null)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitPoRequest}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#B45309] cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send PO Issue Request</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 3: CS Dispatch Request Modal (Submits Request to Store/Challan team without opening Delivery Page) */}
      <Modal
        open={Boolean(dispatchRequestTarget)}
        onClose={() => setDispatchRequestTarget(null)}
        title={
          dispatchRequestTarget
            ? `Submit Dispatch Request to Store & Delivery — ${dispatchRequestTarget.pi.piNumber}`
            : 'Submit Dispatch Request'
        }
        subtitle="Request the Store & Challan team to prepare and dispatch goods to the customer."
        maxWidthClass="max-w-3xl"
      >
        {dispatchRequestTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#1E40AF]">Order / PI No</p>
                <p className="font-extrabold text-[#0F172A] font-mono-tabular">
                  {dispatchRequestTarget.pi.piNumber}
                </p>
                <p className="text-[11px] text-[#1E3A8A]">
                  Buyer: {dispatchRequestTarget.pi.retailer || '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#1E40AF]">
                  Ready in Store Now
                </p>
                <p className="font-extrabold text-[#1D4ED8] font-mono-tabular">
                  {formatNumber(dispatchRequestTarget.readyInStoreQty)} Pcs Available
                </p>
                <p className="text-[11px] text-[#1E3A8A]">
                  Pending Delivery Bal: {formatNumber(dispatchRequestTarget.pendingDeliveryQty)} Pcs
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#1E40AF]">Customer</p>
                <p className="font-bold text-[#0F172A]">{dispatchRequestTarget.pi.customerName}</p>
                <p className="text-[11px] text-[#1E3A8A]">
                  {dispatchRequestTarget.customerContactPerson}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={FORM_LABEL_CLS}>Dispatch Priority</label>
                <select
                  value={dspReqPriority}
                  onChange={(e) => setDspReqPriority(e.target.value as CsRequestPriority)}
                  className={FORM_INPUT_CLS}
                >
                  <option value="Normal">Normal</option>
                  <option value="High Priority">High Priority</option>
                  <option value="Urgent">Urgent — Dispatch Immediately</option>
                </select>
              </div>
              <div>
                <label className={FORM_LABEL_CLS}>Customer Confirmed Delivery Date</label>
                <DateInput
                  value={dspReqTargetDate}
                  onChange={setDspReqTargetDate}
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={FORM_LABEL_CLS}>Customer Receiver Contact</label>
                <input
                  type="text"
                  value={dspReqContact}
                  onChange={(e) => setDspReqContact(e.target.value)}
                  placeholder="Receiver name..."
                  className={FORM_INPUT_CLS}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLS}>Receiver Phone</label>
                <input
                  type="text"
                  value={dspReqPhone}
                  onChange={(e) => setDspReqPhone(e.target.value)}
                  placeholder="Phone number..."
                  className={FORM_INPUT_CLS}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLS}>Delivery Destination Address</label>
                <input
                  type="text"
                  value={dspReqAddress}
                  onChange={(e) => setDspReqAddress(e.target.value)}
                  placeholder="Factory / Warehouse delivery address..."
                  className={FORM_INPUT_CLS}
                />
              </div>
            </div>

            {/* SKU Lines to Request Dispatch */}
            <div className="rounded-xl border border-[#E2E8F0] overflow-hidden">
              <div className="bg-[#F8FAFC] px-3 py-2 border-b border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                SKU Quantities to Request for Dispatch
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                      <th className="px-3 py-2">Product Code / Description</th>
                      <th className="px-2.5 py-2 text-right">PI Ordered</th>
                      <th className="px-2.5 py-2 text-right">Delivered</th>
                      <th className="px-2.5 py-2 text-right bg-[#EFF6FF] text-[#1D4ED8]">
                        Ready in Store
                      </th>
                      <th className="px-2.5 py-2 text-right">Pending Bal</th>
                      <th className="px-3 py-2 text-right">Request Dispatch Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {dispatchRequestTarget.lineAnalyses
                      .filter((la) => la.pendingDeliveryQty > 0 || la.readyInStoreQty > 0)
                      .map((la) => {
                        const maxCap =
                          la.readyInStoreQty > 0 ? la.readyInStoreQty : la.pendingDeliveryQty;
                        return (
                          <tr key={la.line.id}>
                            <td className="px-3 py-2">
                              <p className="font-bold text-[#0F172A] font-mono-tabular">
                                {la.line.productCode}
                              </p>
                              <p className="text-[11px] text-[#64748B]">
                                {la.line.description || la.line.productType}
                              </p>
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono-tabular">
                              {formatNumber(la.orderedQty)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono-tabular text-[#059669]">
                              {formatNumber(la.deliveredQty)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono-tabular bg-[#EFF6FF]/60 font-extrabold text-[#1D4ED8]">
                              {formatNumber(la.readyInStoreQty)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono-tabular font-semibold text-[#D97706]">
                              {formatNumber(la.pendingDeliveryQty)}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                max={maxCap}
                                value={dspReqLineQtys[la.line.id] ?? maxCap}
                                onChange={(e) =>
                                  setDspReqLineQtys((prev) => ({
                                    ...prev,
                                    [la.line.id]: Math.min(
                                      maxCap,
                                      Math.max(0, Number(e.target.value) || 0)
                                    ),
                                  }))
                                }
                                className="w-28 h-8 rounded border border-[#94A3B8] px-2 text-right font-mono-tabular text-xs font-bold text-[#0F172A]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <label className={FORM_LABEL_CLS}>
                CS Dispatch Instructions for Store & Challan Team
              </label>
              <textarea
                rows={2}
                value={dspReqRemarks}
                onChange={(e) => setDspReqRemarks(e.target.value)}
                placeholder="Enter customer delivery gate pass instructions, vehicle timing, or special packing notes..."
                className={`${FORM_INPUT_CLS} h-auto py-2`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setDispatchRequestTarget(null)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitDispatchRequest}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#1E40AF] cursor-pointer"
              >
                <Truck className="h-3.5 w-3.5" />
                <span>Send Dispatch Request</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 4: 360° Order Analysis & Item-Wise Fulfillment Breakdown */}
      <Modal
        open={Boolean(inspectRow)}
        onClose={() => setInspectRow(null)}
        title={
          inspectRow
            ? `360° Order Analysis — ${inspectRow.pi.piNumber} (${inspectRow.pi.customerName})`
            : '360° Order Analysis'
        }
        maxWidthClass="max-w-5xl"
      >
        {inspectRow && (
          <div className="space-y-4">
            {/* Step-by-Step Visual Order Lifecycle Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">1. Customer PI</p>
                <p className="text-xs font-extrabold text-[#0F172A] font-mono-tabular mt-0.5">
                  {inspectRow.pi.piNumber}
                </p>
                <p className="text-[11px] text-[#475569] font-mono-tabular">
                  {formatNumber(inspectRow.orderedQty)} Pcs ·{' '}
                  {formatCurrencyUsd(inspectRow.orderedValueUsd)}
                </p>
              </div>

              <div
                className={`rounded-lg border p-2.5 ${
                  inspectRow.poCoveragePct >= 100
                    ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                    : 'border-[#FECACA] bg-[#FEF2F2]/60'
                }`}
              >
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  2. Supplier PO ({inspectRow.poCoveragePct}%)
                </p>
                <p className="text-xs font-extrabold text-[#0F172A] font-mono-tabular mt-0.5">
                  {formatNumber(inspectRow.poOrderedQty)} Pcs Issued
                </p>
                <p className="text-[10px] text-[#475569] truncate">
                  {inspectRow.linkedPoNumbers.length > 0
                    ? inspectRow.linkedPoNumbers.join(', ')
                    : 'No PO Issued Yet'}
                </p>
              </div>

              <div
                className={`rounded-lg border p-2.5 ${
                  inspectRow.readyInStoreQty > 0
                    ? 'border-[#BFDBFE] bg-[#EFF6FF]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC]'
                }`}
              >
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  3. Store GRN ({inspectRow.grnCoveragePct}%)
                </p>
                <p className="text-xs font-extrabold text-[#1D4ED8] font-mono-tabular mt-0.5">
                  {formatNumber(inspectRow.grnReceivedQty)} Pcs Recv
                </p>
                <p className="text-[10px] font-bold text-[#1E40AF]">
                  Ready Now: {formatNumber(inspectRow.readyInStoreQty)} Pcs
                </p>
              </div>

              <div
                className={`rounded-lg border p-2.5 ${
                  inspectRow.deliveryCoveragePct >= 100
                    ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                    : inspectRow.deliveredQty > 0
                    ? 'border-[#FDE68A] bg-[#FFFBEB]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC]'
                }`}
              >
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  4. Delivered ({inspectRow.deliveryCoveragePct}%)
                </p>
                <p className="text-xs font-extrabold text-[#059669] font-mono-tabular mt-0.5">
                  {formatNumber(inspectRow.deliveredQty)} Pcs Sent
                </p>
                <p className="text-[10px] text-[#B45309] font-bold">
                  Balance: {formatNumber(inspectRow.pendingDeliveryQty)} Pcs
                </p>
              </div>

              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  5. Commercial Inv
                </p>
                <p className="text-xs font-extrabold text-[#0F172A] font-mono-tabular mt-0.5">
                  {formatCurrencyUsd(inspectRow.invoicedAmountUsd)}
                </p>
                <p className="text-[10px] text-[#059669] font-mono-tabular">
                  Paid: {formatCurrencyUsd(inspectRow.collectedAmountUsd)}
                </p>
              </div>
            </div>

            {/* Item-Wise SKU Matrix */}
            <div className="rounded-xl border border-[#E2E8F0] overflow-hidden">
              <div className="bg-[#F9EBEE] px-3 py-2 border-b border-[#F3C5CD] flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#881337]">
                  SKU-Wise Order Fulfillment & Store Availability Matrix
                </span>
                <span className="text-xs font-semibold text-[#881337]">
                  Buyer: {inspectRow.pi.retailer || '—'} · Target:{' '}
                  {inspectRow.targetDeliveryDate
                    ? formatDate(inspectRow.targetDeliveryDate)
                    : 'Not Set'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                      <th className="px-3 py-2">Product Code / Description</th>
                      <th className="px-2.5 py-2 text-right">PI Ordered</th>
                      <th className="px-2.5 py-2 text-right">PO Issued</th>
                      <th className="px-2.5 py-2 text-right">Store Recv (GRN)</th>
                      <th className="px-2.5 py-2 text-right bg-[#EFF6FF] text-[#1D4ED8]">
                        Ready in Store
                      </th>
                      <th className="px-2.5 py-2 text-right">Delivered</th>
                      <th className="px-3 py-2 text-right">Pending Delivery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {inspectRow.lineAnalyses.map((la) => (
                      <tr key={la.line.id} className="hover:bg-[#FAFAFA]">
                        <td className="px-3 py-2">
                          <p className="font-bold text-[#0F172A] font-mono-tabular">
                            {la.line.productCode}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate max-w-[230px]">
                            {la.line.description || la.line.productType}
                            {la.line.color ? ` · ${la.line.color}` : ''}
                            {la.line.sizeMark ? ` · ${la.line.sizeMark}` : ''}
                          </p>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular font-bold text-[#0F172A]">
                          {formatNumber(la.orderedQty)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular">
                          <span
                            className={
                              la.poPendingQty > 0
                                ? 'text-[#DC2626] font-bold'
                                : 'text-[#059669] font-semibold'
                            }
                          >
                            {formatNumber(la.poOrderedQty)}
                          </span>
                          {la.poPendingQty > 0 && (
                            <p className="text-[10px] text-[#DC2626]">
                              Unissued: {formatNumber(la.poPendingQty)}
                            </p>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular text-[#334155]">
                          {formatNumber(la.grnReceivedQty)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular bg-[#EFF6FF]/50 font-extrabold text-[#1D4ED8]">
                          {formatNumber(la.readyInStoreQty)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular font-semibold text-[#059669]">
                          {formatNumber(la.deliveredQty)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono-tabular font-bold ${
                            la.pendingDeliveryQty > 0 ? 'text-[#D97706]' : 'text-[#059669]'
                          }`}
                        >
                          {formatNumber(la.pendingDeliveryQty)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Linked ERP Documents */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-lg border border-[#E2E8F0] p-2.5">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  Linked Supplier POs ({inspectRow.linkedPoNumbers.length})
                </p>
                <p className="mt-1 font-mono-tabular text-[#0F172A]">
                  {inspectRow.linkedPoNumbers.length > 0
                    ? inspectRow.linkedPoNumbers.join(', ')
                    : 'No Supplier PO issued yet'}
                </p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] p-2.5">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  Linked Store GRNs ({inspectRow.linkedGrnNumbers.length})
                </p>
                <p className="mt-1 font-mono-tabular text-[#0F172A]">
                  {inspectRow.linkedGrnNumbers.length > 0
                    ? inspectRow.linkedGrnNumbers.join(', ')
                    : 'No GRN received yet'}
                </p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] p-2.5">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  Linked Delivery Challans ({inspectRow.linkedChallanNumbers.length})
                </p>
                <p className="mt-1 font-mono-tabular text-[#0F172A]">
                  {inspectRow.linkedChallanNumbers.length > 0
                    ? inspectRow.linkedChallanNumbers.join(', ')
                    : 'No Delivery Challan dispatched yet'}
                </p>
              </div>
            </div>

            {/* Footer Action Buttons (Only Requests & Go to PI Page — No navigation to PO or Delivery Page) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintingPI(inspectRow.pi)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Preview PI</span>
                </button>
                <button
                  type="button"
                  onClick={() => generateCustomerPiPdf(inspectRow.pi, state.settings)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PI PDF</span>
                </button>
                {onOpenPiPage && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectRow(null);
                      onOpenPiPage();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3C5CD] bg-[#FFF1F2] px-3 py-1.5 text-xs font-bold text-[#9E1B32] hover:bg-[#FFE4E6] cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Open PI Page</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectRow;
                    setInspectRow(null);
                    openFollowUpModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#881337] cursor-pointer"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>Customer Follow-Up & Message</span>
                </button>

                {(inspectRow.readyInStoreQty > 0 || inspectRow.pendingDeliveryQty > 0) &&
                  inspectRow.stage !== 'Delivered' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = inspectRow;
                        setInspectRow(null);
                        openDispatchRequestModal(target);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1E40AF] cursor-pointer"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      <span>Request Dispatch</span>
                    </button>
                  )}

                {inspectRow.poPendingQty > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectRow;
                      setInspectRow(null);
                      openPoRequestModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#B45309] cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Request PO Issue</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 5: CS Sent Requests Log (PO Issue Requests & Dispatch Requests) */}
      <Modal
        open={requestsLogModalOpen}
        onClose={() => setRequestsLogModalOpen(false)}
        title={`CS Submitted Service Requests (${csRequests.length})`}
        subtitle="Track all PO Issue Requests sent to Procurement and Dispatch Requests sent to Store & Delivery."
        maxWidthClass="max-w-4xl"
      >
        {csRequests.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-8 text-center space-y-1.5">
            <Send className="h-7 w-7 text-[#64748B] mx-auto" />
            <p className="text-sm font-bold text-[#0F172A]">No CS Requests Submitted Yet</p>
            <p className="text-xs text-[#64748B]">
              Use the &ldquo;Request PO&rdquo; or &ldquo;Request Dispatch&rdquo; buttons on any order row to submit a request.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD] text-[10px] font-bold uppercase text-[#881337]">
                  <th className="px-3 py-2">Request No & Type</th>
                  <th className="px-2.5 py-2">PI Number & Customer</th>
                  <th className="px-2.5 py-2 text-right">Requested Qty</th>
                  <th className="px-2.5 py-2">Status & Final Doc</th>
                  <th className="px-2.5 py-2">Priority & Target Date</th>
                  <th className="px-3 py-2">CS Remarks</th>
                  <th className="px-2.5 py-2">Requested By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {csRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-[#FAFAFA]">
                    <td className="px-3 py-2">
                      <p className="font-bold text-[#0F172A] font-mono-tabular">{req.requestNo}</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          req.requestType === 'PO_ISSUE_REQUEST'
                            ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                            : 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]'
                        }`}
                      >
                        {req.requestType === 'PO_ISSUE_REQUEST'
                          ? 'PO Issue Request'
                          : 'Dispatch Request'}
                      </span>
                    </td>
                    <td className="px-2.5 py-2">
                      <p className="font-bold text-[#9E1B32] font-mono-tabular">{req.piNumber}</p>
                      <p className="text-[11px] text-[#334155]">
                        {req.customerName} ({req.retailer || '—'})
                      </p>
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono-tabular font-bold text-[#0F172A]">
                      {formatNumber(req.totalRequestedQty)} Pcs
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      {req.status === 'Completed' ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-bold text-[#047857]">
                            <CheckCircle2 className="h-3 w-3" />
                            Completed
                          </span>
                          {req.completedDocNo && (
                            <p className="text-[11px] font-bold font-mono-tabular text-[#047857]">
                              {req.completedDocNo}
                            </p>
                          )}
                          {req.completedBy && (
                            <p className="text-[10px] text-[#64748B]">by {req.completedBy}</p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                          <Clock className="h-3 w-3" />
                          {req.status}
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-2">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          req.priority === 'Urgent'
                            ? 'bg-[#FEF2F2] text-[#DC2626]'
                            : 'bg-[#F1F5F9] text-[#334155]'
                        }`}
                      >
                        {req.priority}
                      </span>
                      <p className="text-[11px] text-[#64748B] font-mono-tabular mt-0.5">
                        Target: {formatDate(req.targetDate)}
                      </p>
                    </td>
                    <td className="px-3 py-2 max-w-[230px]">
                      <p className="text-[11px] text-[#334155] line-clamp-2">{req.remarks || '—'}</p>
                    </td>
                    <td className="px-2.5 py-2 text-[11px] text-[#64748B]">
                      <p className="font-semibold text-[#0F172A]">{req.requestedBy}</p>
                      <p className="font-mono-tabular">{formatDate(req.requestedAt.slice(0, 10))}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <PrintPIModal pi={printingPI} onClose={() => setPrintingPI(null)} />
    </div>
  );
};
