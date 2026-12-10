import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  History,
  Mail,
  Printer,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ModuleApprovalStatusStrip } from '../components/approval/ModuleApprovalStatusStrip';
import { SpecificPoChangeRequestModal } from '../components/po/POChangeApprovalModals';
import { POHistoryModal } from '../components/po/POHistoryModal';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { validateMandatoryDomFields, getFieldRule } from '../utils/fieldConfig';
import {
  CurrencyCode,
  CustomerPI,
  POStatus,
  PriceBookItem,
  SupplierPO,
  SupplierPOLine,
} from '../types/erp';
import {
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getNextSupplierCode,
  isCustomerPiApproved,
} from '../utils/calculations';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import { getPiLinesRemainingBalance } from '../services/erpEngine';
import {
  completeCsRequestsAndNotifyRequesters,
  CsServiceRequest,
  loadCsServiceRequests,
  updateCsServiceRequestStatus,
} from '../utils/csRequestsStore';
import { computePoChangeDiff, isPoApprovalLocked } from '../utils/poChangeGuard';
import { downloadSupplierPOPdf } from '../utils/poDocument';
import { PrintPOModal } from './PrintPOModal';

interface DraftPOLine extends SupplierPOLine {
  assignedSupplierName: string;
  included: boolean;
  piQty?: number;
  alreadyOrderedQty?: number;
  balanceQty?: number;
}

interface DevelopedSupplierOption {
  supplierName: string;
  netPoUnitPriceUsd: number;
  agreedLeadTimeWd: number;
  isPreferred: boolean;
  approvalStatus: PriceBookItem['approvalStatus'];
  productType: string;
  mushakProductType: string;
  hsCode: string;
}

const getTodayLocalIsoDate = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const subtractDaysFromIso = (isoDate: string | undefined, days: number): string => {
  if (!isoDate || !isoDate.trim()) return '';
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
};

const getNextPOSerial = (pos: SupplierPO[]): number => {
  let maxSerial = 380;
  for (const po of pos) {
    const match = po.poNumber.match(/^PO\/(\d+)\//i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (Number.isFinite(seq) && seq > maxSerial) {
        maxSerial = seq;
      }
    }
  }
  return maxSerial + 1;
};

const parseSerialFromPoNumber = (poNo: string, fallback: number): number => {
  const match = poNo.trim().match(/^PO\/(\d+)\//i);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
};

const formatIssuePONumber = (
  serial: number,
  piNumber?: string,
  financialYear = '2026'
): string => {
  if (piNumber && piNumber.trim()) {
    return `PO/${serial}/${piNumber.trim()}`;
  }
  return `PO/${serial}/MTLA/DIRECT/${financialYear}`;
};

export interface POIssueViewProps {
  initialPiId?: string | null;
  onClearInitialPiId?: () => void;
}

export const POIssueView: React.FC<POIssueViewProps> = ({
  initialPiId,
  onClearInitialPiId,
}) => {
  const {
    state,
    currentUser,
    can,
    approvalRequests,
    upsertSupplierMaster,
    upsertSupplierPO,
    requestPoChange,
    deleteSupplierPO,
    notify,
  } = useErp();

  const financialYear = state.settings.documentNumbers?.financialYear || '2026';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [poNumber, setPoNumber] = useState(() =>
    formatIssuePONumber(getNextPOSerial(state.supplierPOs), undefined, financialYear)
  );
  const [poDate, setPoDate] = useState(() => getTodayLocalIsoDate());
  const [selectedPiId, setSelectedPiId] = useState('');
  const [piDropdownOpen, setPiDropdownOpen] = useState(false);
  const [piSearchQuery, setPiSearchQuery] = useState('');
  const piDropdownRef = useRef<HTMLDivElement | null>(null);
  const piSearchInputRef = useRef<HTMLInputElement | null>(null);
  const poFormRef = useRef<HTMLFormElement | null>(null);

  const [retailer, setRetailer] = useState('');
  const [editingSupplierName, setEditingSupplierName] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [deliverTo, setDeliverTo] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [conversionRate, setConversionRate] = useState(() =>
    String(state.settings.defaultUsdToBdtRate || 120)
  );
  const [paymentTerms, setPaymentTerms] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [vdsTdsMode, setVdsTdsMode] = useState<'excluding' | 'including'>('excluding');
  const [status, setStatus] = useState<POStatus>('Draft');
  const [lines, setLines] = useState<DraftPOLine[]>([]);
  const [allPiLinesCovered, setAllPiLinesCovered] = useState(false);
  const [editQtyPriceMode, setEditQtyPriceMode] = useState(false);

  const [printingPO, setPrintingPO] = useState<SupplierPO | null>(null);
  const [mailModalPO, setMailModalPO] = useState<SupplierPO | null>(null);
  const [mailRecipientName, setMailRecipientName] = useState('');
  const [mailBodyText, setMailBodyText] = useState('');
  const [copiedMailPoId, setCopiedMailPoId] = useState<string | null>(null);
  const [poChangeDraft, setPoChangeDraft] = useState<{
    existing: SupplierPO;
    proposed: SupplierPO;
  } | null>(null);
  const [standalonePoChangeOpen, setStandalonePoChangeOpen] = useState(false);
  const [standaloneTargetPo, setStandaloneTargetPo] = useState<SupplierPO | null>(null);
  const [historyPoId, setHistoryPoId] = useState<string | null>(null);

  const [csPoRequests, setCsPoRequests] = useState<CsServiceRequest[]>(() =>
    loadCsServiceRequests().filter(
      (r) => r.requestType === 'PO_ISSUE_REQUEST' && r.status === 'Pending'
    )
  );
  const [showCsPoTable, setShowCsPoTable] = useState<boolean>(true);

  useEffect(() => {
    const sync = () =>
      setCsPoRequests(
        loadCsServiceRequests().filter(
          (r) => r.requestType === 'PO_ISSUE_REQUEST' && r.status === 'Pending'
        )
      );
    window.addEventListener('erp-cs-requests-updated', sync);
    return () => window.removeEventListener('erp-cs-requests-updated', sync);
  }, []);

  const handleLoadCsPoRequest = (req: CsServiceRequest) => {
    handleSelectPi(req.piId);
    if (req.targetDate) {
      setExpectedDeliveryDate(req.targetDate);
    }
    if (req.lines.length > 0) {
      setLines((prev) =>
        prev.map((l) => {
          const matchedReqLine = req.lines.find(
            (rl) =>
              rl.piLineId === l.piLineId ||
              rl.productCode.trim().toUpperCase() === l.productCode.trim().toUpperCase()
          );
          if (!matchedReqLine) return l;
          const nextOrderQty = Math.min(
            l.balanceQty ?? l.orderQty,
            matchedReqLine.requestedQty
          );
          const pktSize = Math.max(1, l.pcsPerPacket || 1000);
          return {
            ...l,
            orderQty: nextOrderQty,
            lineTotalUsd: nextOrderQty * (l.unitPriceUsd || 0),
            totalPackets: nextOrderQty > 0 ? Math.max(1, Math.ceil(nextOrderQty / pktSize)) : 0,
          };
        })
      );
    }
    notify(
      `Loaded CS PO Request ${req.requestNo} (${req.piNumber}) into PO form.`,
      'info'
    );
  };

  const historyPo = useMemo(
    () => (historyPoId ? state.supplierPOs.find((p) => p.id === historyPoId) || null : null),
    [historyPoId, state.supplierPOs]
  );

  const poLatestRequestMap = useMemo(() => {
    const map = new Map<string, (typeof approvalRequests)[number]>();
    for (const req of approvalRequests) {
      if (req.requestType !== 'PO_CHANGE') continue;
      if (!map.has(req.documentId)) {
        map.set(req.documentId, req);
      }
    }
    return map;
  }, [approvalRequests]);

  useEffect(() => {
    if (!piDropdownOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (piDropdownRef.current && !piDropdownRef.current.contains(ev.target as Node)) {
        setPiDropdownOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setPiDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    const timer = window.setTimeout(() => piSearchInputRef.current?.focus(), 20);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.clearTimeout(timer);
    };
  }, [piDropdownOpen]);

  const uniqueSuppliers = useMemo(() => {
    const map = new Map<
      string,
      { name: string; address: string; contact: string; email: string; paymentTerms?: string }
    >();
    for (const s of state.supplierMasters) {
      map.set(s.name, {
        name: s.name,
        address: s.address,
        contact: s.contactPerson,
        email: s.email,
        paymentTerms: s.paymentTerms,
      });
    }
    for (const p of state.priceBook) {
      if (!map.has(p.supplierName)) {
        map.set(p.supplierName, {
          name: p.supplierName,
          address: p.supplierAddress,
          contact: p.contactPerson,
          email: p.email,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [state.priceBook, state.supplierMasters]);

  const selectedPi = useMemo(
    () => state.customerPIs.find((p) => p.id === selectedPiId) || null,
    [state.customerPIs, selectedPiId]
  );

  const getDevelopedSuppliersForProduct = (
    productCode: string,
    buyer?: string
  ): DevelopedSupplierOption[] => {
    const codeUpper = (productCode || '').trim().toUpperCase();
    if (!codeUpper) return [];
    const buyerUpper = (buyer || '').trim().toUpperCase();

    const matching = state.priceBook.filter(
      (p) => p.productCode.trim().toUpperCase() === codeUpper
    );

    const sorted = [...matching].sort((a, b) => {
      const aApproved = a.approvalStatus === 'Approved' ? 1 : 0;
      const bApproved = b.approvalStatus === 'Approved' ? 1 : 0;
      if (aApproved !== bApproved) return bApproved - aApproved;

      const aBuyer = buyerUpper && a.retailer.trim().toUpperCase() === buyerUpper ? 1 : 0;
      const bBuyer = buyerUpper && b.retailer.trim().toUpperCase() === buyerUpper ? 1 : 0;
      if (aBuyer !== bBuyer) return bBuyer - aBuyer;

      const aPref = a.isPreferred ? 1 : 0;
      const bPref = b.isPreferred ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;

      return a.netPoUnitPriceUsd - b.netPoUnitPriceUsd;
    });

    const deduped = new Map<string, DevelopedSupplierOption>();
    for (const entry of sorted) {
      const supKey = entry.supplierName.trim().toUpperCase();
      if (!supKey || deduped.has(supKey)) continue;
      deduped.set(supKey, {
        supplierName: entry.supplierName.trim(),
        netPoUnitPriceUsd: entry.netPoUnitPriceUsd,
        agreedLeadTimeWd: entry.agreedLeadTimeWd,
        isPreferred: Boolean(entry.isPreferred),
        approvalStatus: entry.approvalStatus,
        productType: entry.productType || '',
        mushakProductType: entry.mushakProductType || '',
        hsCode: entry.hsCode || '',
      });
    }

    return Array.from(deduped.values());
  };

  const getUncoveredPiLines = (pi: CustomerPI, ignorePoId?: string | null) =>
    getPiLinesRemainingBalance(pi, state.supplierPOs, ignorePoId).filter(
      (entry) => entry.remainingQty > 0
    );

  const buildPiDraftLines = (
    pi: CustomerPI,
    filterSupplierName?: string
  ): { mapped: DraftPOLine[]; developedSupplierNames: string[]; hadUncovered: boolean } => {
    const uncovered = getUncoveredPiLines(pi, editingId);
    if (uncovered.length === 0) {
      return { mapped: [], developedSupplierNames: [], hadUncovered: false };
    }

    const devSupplierSet = new Set<string>();
    const filterUpper = filterSupplierName?.trim().toUpperCase() || '';

    const mapped: DraftPOLine[] = [];
    uncovered.forEach((coverage, idx) => {
      const { line: l, piQty, alreadyOrderedQty, remainingQty } = coverage;
      const devOptions = getDevelopedSuppliersForProduct(l.productCode, pi.retailer);
      devOptions.forEach((d) => devSupplierSet.add(d.supplierName));
      if (l.selectedSupplierName?.trim()) devSupplierSet.add(l.selectedSupplierName.trim());
      if (l.preferredSupplierName?.trim()) devSupplierSet.add(l.preferredSupplierName.trim());

      if (filterUpper) {
        const matchedDev = devOptions.find(
          (d) => d.supplierName.toUpperCase() === filterUpper
        );
        const matchesLineSnapshot =
          (l.selectedSupplierName || '').trim().toUpperCase() === filterUpper ||
          (l.preferredSupplierName || '').trim().toUpperCase() === filterUpper;

        if (!matchedDev && !matchesLineSnapshot) {
          return;
        }
      }

      const defaultOption = filterUpper
        ? devOptions.find((d) => d.supplierName.toUpperCase() === filterUpper)
        : devOptions.find(
            (d) =>
              d.supplierName.toUpperCase() ===
              (l.selectedSupplierName || l.preferredSupplierName || '').trim().toUpperCase()
          ) || devOptions[0];

      const chosenSupplier = filterUpper
        ? defaultOption?.supplierName || filterSupplierName!.trim()
        : l.selectedSupplierName?.trim() ||
          l.preferredSupplierName?.trim() ||
          defaultOption?.supplierName ||
          '';

      const unitPriceUsd = defaultOption
        ? defaultOption.netPoUnitPriceUsd
        : typeof l.purchasePriceUsd === 'number' && l.purchasePriceUsd > 0
        ? l.purchasePriceUsd
        : 0;

      const pktSize = 1000;
      const orderQty = remainingQty;
      const linkedArt = state.artworks.find(
        (a) =>
          (l.artworkId && a.id === l.artworkId) ||
          a.productCode.trim().toUpperCase() === l.productCode.trim().toUpperCase()
      );

      mapped.push({
        id: `pol-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        piLineId: l.id,
        piNumber: pi.piNumber,
        artworkCode: l.artworkCode || l.productCode,
        productCode: l.productCode,
        productCodeErp: l.productCodeErp || l.productCode,
        customerOrderRef: l.customerOrderRef || pi.customerOrderRef || '',
        barcodeNo: l.barcodeNo || linkedArt?.barcodeNo || '',
        productType: defaultOption?.productType || l.productType || linkedArt?.labelType || '',
        mushakProductName: defaultOption?.mushakProductType || '',
        hsCode: l.hsCode || defaultOption?.hsCode || '',
        description: (
          l.description ||
          `${l.productType || ''} ${l.productSize || ''}`.trim() ||
          l.productCode
        ).replace(/_Unfold\b/gi, ''),
        color: l.color || '',
        sizeMark: l.sizeMark || '',
        orderQty,
        unitPriceUsd,
        lineTotalUsd: orderQty * unitPriceUsd,
        pcsPerPacket: pktSize,
        totalPackets: orderQty > 0 ? Math.max(1, Math.ceil(orderQty / pktSize)) : 0,
        assignedSupplierName: chosenSupplier,
        included: true,
        piQty,
        alreadyOrderedQty,
        balanceQty: remainingQty,
      });
    });

    return {
      mapped,
      developedSupplierNames: Array.from(devSupplierSet).sort((a, b) => a.localeCompare(b)),
      hadUncovered: true,
    };
  };

  const pendingApprovedPIs = useMemo(() => {
    return state.customerPIs
      .map((pi) => {
        const uncovered = getUncoveredPiLines(pi, editingId);
        const uncoveredCount = uncovered.length;
        const remainingBalanceQty = uncovered.reduce((s, c) => s + c.remainingQty, 0);
        const totalPiQty = (pi.lines || []).reduce((s, l) => s + (Number(l.qty) || 0), 0);
        const isApprovedStatus = isCustomerPiApproved(pi) && pi.status !== 'Completed';
        const isEligible =
          (isApprovedStatus && uncoveredCount > 0 && remainingBalanceQty > 0) ||
          (Boolean(editingId) && pi.id === selectedPiId);
        return isEligible
          ? {
              pi,
              pendingCount: uncoveredCount,
              totalCount: pi.lines.length,
              remainingBalanceQty,
              totalPiQty,
            }
          : null;
      })
      .filter(
        (
          entry
        ): entry is {
          pi: CustomerPI;
          pendingCount: number;
          totalCount: number;
          remainingBalanceQty: number;
          totalPiQty: number;
        } => entry !== null
      );
  }, [state.customerPIs, state.supplierPOs, editingId, selectedPiId]);

  const filteredPendingPIs = useMemo(() => {
    const q = piSearchQuery.trim().toLowerCase();
    if (!q) return pendingApprovedPIs;
    return pendingApprovedPIs.filter(({ pi }) => {
      const hay = [
        pi.piNumber,
        pi.customerName,
        pi.retailer,
        pi.customerOrderRef,
        ...pi.lines.map((l) => `${l.productCode} ${l.customerOrderRef || ''}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [pendingApprovedPIs, piSearchQuery]);

  const lookupUnitPriceUsd = (prodCode: string, supName: string, buyer: string) => {
    const cleanProd = prodCode.trim().toUpperCase();
    if (!cleanProd) return 0;
    const devs = getDevelopedSuppliersForProduct(cleanProd, buyer);
    if (supName) {
      const exact = devs.find(
        (d) => d.supplierName.toUpperCase() === supName.trim().toUpperCase()
      );
      if (exact) return exact.netPoUnitPriceUsd;
    }
    return devs[0]?.netPoUnitPriceUsd || 0;
  };

  const applySupplierMeta = (name: string) => {
    const found = uniqueSuppliers.find((s) => s.name === name);
    if (found) {
      setSupplierAddress(found.address || '');
      setSupplierContact(found.contact || '');
      setSupplierEmail(found.email || '');
      if (found.paymentTerms) {
        setPaymentTerms(found.paymentTerms);
      }
    } else {
      setSupplierAddress('');
      setSupplierContact('');
      setSupplierEmail('');
    }
  };

  const handleSelectPi = (piId: string) => {
    setSelectedPiId(piId);
    setAllPiLinesCovered(false);
    setPiDropdownOpen(false);
    setPiSearchQuery('');

    const nextSerial = getNextPOSerial(state.supplierPOs);

    if (!piId) {
      if (!editingId) {
        setPoNumber(formatIssuePONumber(nextSerial, undefined, financialYear));
      }
      setRetailer('');
      setExpectedDeliveryDate('');
      applySupplierMeta('');
      setLines([]);
      return;
    }

    const pi = state.customerPIs.find((p) => p.id === piId);
    if (!pi) return;
    if (!isCustomerPiApproved(pi) && !editingId) {
      notify(`Blocked: PI ${pi.piNumber} is "${pi.status}". Only Approved PIs can be issued to suppliers.`, 'error');
      return;
    }

    if (!editingId) {
      setPoNumber(formatIssuePONumber(nextSerial, pi.piNumber, financialYear));
    }
    setRetailer(pi.retailer || '');
    if (!deliverTo) {
      setDeliverTo(state.settings.dhamraiStoreAddress || '');
    }

    // Auto-calculate Expected Delivery Date = PI Customer Required Date (estCompletionDate) - 2 days
    const piRequiredDate = pi.estCompletionDate || pi.lines[0]?.deliverySchedule || '';
    const autoDueDate = subtractDaysFromIso(piRequiredDate, 2);
    setExpectedDeliveryDate(autoDueDate);

    const { mapped, developedSupplierNames, hadUncovered } = buildPiDraftLines(pi);
    if (!hadUncovered) {
      setAllPiLinesCovered(true);
      applySupplierMeta('');
      setLines([]);
      notify(`All items of PI ${pi.piNumber} already have active POs.`, 'warning');
      return;
    }

    setLines(mapped);
    if (developedSupplierNames.length === 1) {
      applySupplierMeta(developedSupplierNames[0]);
    } else {
      applySupplierMeta('');
    }
  };

  useEffect(() => {
    if (initialPiId) {
      handleSelectPi(initialPiId);
      onClearInitialPiId?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPiId]);

  const handleLineSupplierChange = (lineId: string, newSup: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const devOption =
          l.productCode && newSup
            ? getDevelopedSuppliersForProduct(l.productCode, retailer).find(
                (d) => d.supplierName.toUpperCase() === newSup.trim().toUpperCase()
              )
            : undefined;
        const unitPriceUsd = devOption?.netPoUnitPriceUsd ??
          (l.productCode && newSup
            ? lookupUnitPriceUsd(l.productCode, newSup, retailer) || l.unitPriceUsd
            : l.unitPriceUsd);
        return {
          ...l,
          assignedSupplierName: newSup,
          productType: devOption?.productType || l.productType,
          mushakProductName: devOption?.mushakProductType || l.mushakProductName,
          hsCode: l.hsCode || devOption?.hsCode,
          unitPriceUsd,
          lineTotalUsd: (l.orderQty || 0) * (unitPriceUsd || 0),
        };
      })
    );
  };

  const handleToggleLineIncluded = (lineId: string) => {
    setLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, included: !l.included } : l))
    );
  };

  const handleLineQtyOrPriceChange = (
    lineId: string,
    patch: { orderQty?: number; unitPriceUsd?: number }
  ) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const nextQty =
          patch.orderQty !== undefined ? Math.max(0, patch.orderQty) : l.orderQty;
        const nextUnit =
          patch.unitPriceUsd !== undefined
            ? Math.max(0, patch.unitPriceUsd)
            : l.unitPriceUsd;
        const pktSize = Math.max(1, l.pcsPerPacket || 1000);
        return {
          ...l,
          orderQty: nextQty,
          unitPriceUsd: nextUnit,
          lineTotalUsd: nextQty * nextUnit,
          totalPackets: nextQty > 0 ? Math.max(1, Math.ceil(nextQty / pktSize)) : 0,
        };
      })
    );
  };

  const activeLines = useMemo(() => lines.filter((l) => l.included !== false), [lines]);

  const totals = useMemo(() => {
    const totalQty = activeLines.reduce((s, l) => s + (Number(l.orderQty) || 0), 0);
    const totalAmountUsd = activeLines.reduce((s, l) => s + (Number(l.lineTotalUsd) || 0), 0);
    const totalPackets = activeLines.reduce((s, l) => s + (Number(l.totalPackets) || 0), 0);
    const rate = Number(conversionRate) || 120;
    return {
      totalQty,
      totalAmountUsd,
      totalAmountBdt: totalAmountUsd * rate,
      totalPackets,
    };
  }, [activeLines, conversionRate]);

  // Live Auto-PO Split Preview when creating POs
  const autoPoPlan = useMemo(() => {
    if (editingId) return [];
    const groups = new Map<string, { supplierName: string; lines: DraftPOLine[]; totalUsd: number }>();

    for (const l of activeLines) {
      if (!l.productCode.trim() || (l.orderQty || 0) <= 0) continue;
      const sup = (l.assignedSupplierName || '').trim();
      if (!sup) continue;
      const cur = groups.get(sup) || { supplierName: sup, lines: [], totalUsd: 0 };
      cur.lines.push(l);
      cur.totalUsd += l.lineTotalUsd || 0;
      groups.set(sup, cur);
    }

    const baseSerial = parseSerialFromPoNumber(poNumber, getNextPOSerial(state.supplierPOs));
    return Array.from(groups.values()).map((g, idx) => ({
      ...g,
      poNumber:
        idx === 0 && !selectedPi
          ? poNumber.trim() || formatIssuePONumber(baseSerial, undefined, financialYear)
          : formatIssuePONumber(baseSerial + idx, selectedPi?.piNumber, financialYear),
    }));
  }, [editingId, activeLines, poNumber, selectedPi, state.supplierPOs, financialYear]);

  const resetForm = (nextPos = state.supplierPOs) => {
    setEditingId(null);
    setPoNumber(
      formatIssuePONumber(getNextPOSerial(nextPos), undefined, financialYear)
    );
    setPoDate(getTodayLocalIsoDate());
    setSelectedPiId('');
    setPiDropdownOpen(false);
    setPiSearchQuery('');
    setRetailer('');
    setEditingSupplierName('');
    setSupplierAddress('');
    setSupplierContact('');
    setSupplierEmail('');
    setDeliverTo('');
    setExpectedDeliveryDate('');
    setCurrency('USD');
    setConversionRate(String(state.settings.defaultUsdToBdtRate || 120));
    setPaymentTerms('');
    setDeliveryTerms('');
    setVdsTdsMode('excluding');
    setStatus('Draft');
    setAllPiLinesCovered(false);
    setEditQtyPriceMode(false);
    setLines([]);
  };

  const handleSavePO = (e?: React.FormEvent, targetStatus?: POStatus) => {
    if (e) e.preventDefault();
    if (!can(editingId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to issue or edit POs.', 'error');
      return;
    }
    const missingFieldLabel = validateMandatoryDomFields(poFormRef.current);
    if (missingFieldLabel) {
      notify(`"${missingFieldLabel}" is mandatory (*). Please enter a value before saving.`, 'error');
      return;
    }
    const poNumberRule = getFieldRule(state.settings, 'po-issue:header-form-v2:poNumber', true);
    if (poNumberRule.mandatory && !poNumberRule.hidden && !poNumber.trim()) {
      notify('PO Number is required.', 'error');
      return;
    }
    if (allPiLinesCovered && selectedPi && !editingId) {
      notify(`All line items of ${selectedPi.piNumber} already have active POs.`, 'warning');
      return;
    }

    const validLines = activeLines.filter((l) => l.productCode.trim() && (l.orderQty || 0) > 0);
    if (validLines.length === 0) {
      notify('Select an Approved PI above so line items auto-populate before issuing.', 'error');
      return;
    }

    // Edit existing single PO
    if (editingId) {
      const resolvedSup = validLines[0]?.assignedSupplierName || editingSupplierName.trim();
      if (!resolvedSup) {
        notify('Select a Supplier before saving the PO.', 'error');
        return;
      }
      const duplicateNumber = state.supplierPOs.some(
        (p) =>
          p.id !== editingId &&
          p.poNumber.trim().toUpperCase() === poNumber.trim().toUpperCase()
      );
      if (duplicateNumber) {
        notify(`PO Number ${poNumber.trim()} already exists.`, 'error');
        return;
      }

      const existing = state.supplierPOs.find((p) => p.id === editingId);
      const resolvedStatus: POStatus = targetStatus ?? existing?.status ?? 'Draft';
      const todayIso = getTodayLocalIsoDate();

      const cleanLines: SupplierPOLine[] = validLines.map(
        ({
          assignedSupplierName: _sup,
          included: _inc,
          piQty: _piq,
          alreadyOrderedQty: _aoq,
          balanceQty: _bq,
          ...rest
        }) => rest
      );

      const po: SupplierPO = {
        id: editingId,
        poNumber: poNumber.trim(),
        poDate: poDate || todayIso,
        piId: selectedPi?.id || existing?.piId || '',
        piNumber: selectedPi?.piNumber || existing?.piNumber || 'DIRECT-PO',
        retailer: retailer || selectedPi?.retailer || existing?.retailer || '',
        supplierName: resolvedSup,
        supplierAddress: supplierAddress.trim(),
        supplierContact: supplierContact.trim(),
        supplierEmail: supplierEmail.trim(),
        deliverTo: deliverTo.trim() || state.settings.dhamraiStoreAddress,
        expectedDeliveryDate: expectedDeliveryDate || todayIso,
        currency,
        paymentTerms: paymentTerms.trim(),
        deliveryTerms: deliveryTerms.trim(),
        vdsTdsMode,
        conversionRate: Number(conversionRate) || 120,
        status: resolvedStatus,
        createdBy: existing?.createdBy || currentUser.fullName,
        approvedBy:
          resolvedStatus === 'Issued to Supplier' || resolvedStatus === 'Approved'
            ? currentUser.fullName
            : existing?.approvedBy,
        issuedAt: resolvedStatus === 'Issued to Supplier' ? todayIso : existing?.issuedAt,
        approvalHistory: [
          {
            id: `ah-po-${Date.now()}`,
            date: todayIso,
            userName: currentUser.fullName,
            userRole: currentUser.role,
            previousStatus: existing?.status || 'New',
            newStatus: resolvedStatus,
            remarks:
              resolvedStatus === 'Issued to Supplier'
                ? 'PO Issued from PO Issue Page'
                : `PO updated as ${resolvedStatus}`,
          },
          ...(existing?.approvalHistory || []),
        ],
        amendments: existing?.amendments || [],
        reprintCount: existing?.reprintCount || 0,
        lines: cleanLines,
        totalQty: cleanLines.reduce((s, l) => s + (l.orderQty || 0), 0),
        totalAmountUsd: cleanLines.reduce((s, l) => s + (l.lineTotalUsd || 0), 0),
        totalPackets: cleanLines.reduce((s, l) => s + (l.totalPackets || 0), 0),
        createdAt: existing?.createdAt || new Date().toISOString(),
      };

      if (existing && isPoApprovalLocked(existing)) {
        const diff = computePoChangeDiff(existing, po);
        if (diff.hasCommercialChanges) {
          setPoChangeDraft({ existing, proposed: po });
          return;
        }
      }

      const saveRes = upsertSupplierPO(po);
      if (!saveRes.ok) {
        notify(saveRes.error || 'Could not save PO changes.', 'error');
        return;
      }
      notify(`Updated PO ${po.poNumber} (${po.status}).`, 'success');
      resetForm([po, ...state.supplierPOs.filter((p) => p.id !== po.id)]);
      return;
    }

    // Create new PO(s): group by assigned supplier so multi-supplier PIs auto-create 1 PO per supplier
    const missingSupplierLine = validLines.find((l) => !(l.assignedSupplierName || '').trim());
    if (missingSupplierLine) {
      notify(
        `No developed supplier selected for Product "${missingSupplierLine.productCode}". Select a supplier or add a Price Book entry first.`,
        'error'
      );
      return;
    }

    const groupsMap = new Map<string, DraftPOLine[]>();
    for (const line of validLines) {
      const sup = (line.assignedSupplierName || '').trim();
      const arr = groupsMap.get(sup) || [];
      arr.push(line);
      groupsMap.set(sup, arr);
    }

    const groupEntries = Array.from(groupsMap.entries());
    const baseSerial = parseSerialFromPoNumber(poNumber, getNextPOSerial(state.supplierPOs));
    const resolvedStatus: POStatus = targetStatus ?? 'Draft';
    const todayIso = getTodayLocalIsoDate();

    const createdPOs: SupplierPO[] = [];
    for (let idx = 0; idx < groupEntries.length; idx++) {
      const [supName, groupLines] = groupEntries[idx];
      const generatedNo =
        idx === 0 && !selectedPi
          ? poNumber.trim()
          : formatIssuePONumber(baseSerial + idx, selectedPi?.piNumber, financialYear);

      const existsDuplicate =
        state.supplierPOs.some(
          (p) => p.poNumber.trim().toUpperCase() === generatedNo.toUpperCase()
        ) ||
        createdPOs.some(
          (p) => p.poNumber.trim().toUpperCase() === generatedNo.toUpperCase()
        );
      if (existsDuplicate) {
        notify(`PO Number ${generatedNo} already exists.`, 'error');
        return;
      }

      const supMeta = uniqueSuppliers.find(
        (s) => s.name.toUpperCase() === supName.toUpperCase()
      );
      const cleanLines: SupplierPOLine[] = groupLines.map(
        ({
          assignedSupplierName: _sup,
          included: _inc,
          piQty: _piq,
          alreadyOrderedQty: _aoq,
          balanceQty: _bq,
          ...rest
        }) => rest
      );

      const po: SupplierPO = {
        id: `po-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        poNumber: generatedNo,
        poDate: poDate || todayIso,
        piId: selectedPi?.id || '',
        piNumber: selectedPi?.piNumber || 'DIRECT-PO',
        retailer: retailer || selectedPi?.retailer || '',
        supplierName: supName,
        supplierAddress: supMeta?.address || supplierAddress.trim(),
        supplierContact: supMeta?.contact || supplierContact.trim(),
        supplierEmail: supMeta?.email || supplierEmail.trim(),
        deliverTo: deliverTo.trim() || state.settings.dhamraiStoreAddress,
        expectedDeliveryDate: expectedDeliveryDate || todayIso,
        currency,
        paymentTerms: supMeta?.paymentTerms || paymentTerms.trim(),
        deliveryTerms: deliveryTerms.trim(),
        vdsTdsMode,
        conversionRate: Number(conversionRate) || 120,
        status: resolvedStatus,
        createdBy: currentUser.fullName,
        approvedBy:
          resolvedStatus === 'Issued to Supplier' || resolvedStatus === 'Approved'
            ? currentUser.fullName
            : undefined,
        issuedAt: resolvedStatus === 'Issued to Supplier' ? todayIso : undefined,
        approvalHistory: [
          {
            id: `ah-po-${Date.now()}-${idx}`,
            date: todayIso,
            userName: currentUser.fullName,
            userRole: currentUser.role,
            previousStatus: 'New',
            newStatus: resolvedStatus,
            remarks:
              resolvedStatus === 'Issued to Supplier'
                ? `Auto-created & Issued from PO Issue${selectedPi ? ` (${selectedPi.piNumber})` : ''}`
                : `Saved as ${resolvedStatus}`,
          },
        ],
        amendments: [],
        reprintCount: 0,
        lines: cleanLines,
        totalQty: cleanLines.reduce((s, l) => s + (l.orderQty || 0), 0),
        totalAmountUsd: cleanLines.reduce((s, l) => s + (l.lineTotalUsd || 0), 0),
        totalPackets: cleanLines.reduce((s, l) => s + (l.totalPackets || 0), 0),
        createdAt: new Date().toISOString(),
      };
      createdPOs.push(po);
    }

    for (const po of createdPOs) {
      upsertSupplierPO(po);
    }

    let poNotifiedSuffix = '';
    if (selectedPi && resolvedStatus === 'Issued to Supplier') {
      const poNums = createdPOs.map((p) => p.poNumber).join(', ');
      const totalIssuedQty = createdPOs.reduce((s, p) => s + (p.totalQty || 0), 0);
      const sentNotifs = completeCsRequestsAndNotifyRequesters({
        requestType: 'PO_ISSUE_REQUEST',
        piId: selectedPi.id,
        piNumber: selectedPi.piNumber,
        docNo: poNums,
        completedQty: totalIssuedQty,
        completedBy: currentUser.fullName,
      });
      if (sentNotifs.length > 0) {
        const requesters = Array.from(new Set(sentNotifs.map((n) => n.requestedBy))).join(', ');
        poNotifiedSuffix = ` · Notified ${requesters}`;
      }
    }

    notify(
      createdPOs.length > 1
        ? `Auto-created & ${resolvedStatus === 'Issued to Supplier' ? 'Issued' : 'Saved'} ${createdPOs.length} POs: ${createdPOs
            .map((p) => `${p.poNumber} (${p.supplierName})`)
            .join(', ')}${poNotifiedSuffix}`
        : `${resolvedStatus === 'Issued to Supplier' ? 'Issued' : 'Saved'} PO ${createdPOs[0].poNumber} (${createdPOs[0].supplierName})${poNotifiedSuffix}.`,
      'success'
    );
    resetForm([...createdPOs, ...state.supplierPOs]);
  };

  const handleEditPO = (po: SupplierPO) => {
    setEditingId(po.id);
    setPoNumber(po.poNumber);
    setPoDate(po.poDate);
    setSelectedPiId(po.piId || '');
    setPiDropdownOpen(false);
    setPiSearchQuery('');
    setRetailer(po.retailer || '');
    setEditingSupplierName(po.supplierName);
    setSupplierAddress(po.supplierAddress || '');
    setSupplierContact(po.supplierContact || '');
    setSupplierEmail(po.supplierEmail || '');
    setDeliverTo(po.deliverTo || '');
    setExpectedDeliveryDate(po.expectedDeliveryDate || '');
    setCurrency(po.currency || 'USD');
    setConversionRate(String(po.conversionRate || state.settings.defaultUsdToBdtRate || 120));
    setPaymentTerms(po.paymentTerms || '');
    setDeliveryTerms(po.deliveryTerms || '');
    setVdsTdsMode(po.vdsTdsMode === 'including' ? 'including' : 'excluding');
    setStatus(po.status);
    setAllPiLinesCovered(false);
    setEditQtyPriceMode(true);
    setLines(
      po.lines.map((l) => ({
        ...l,
        assignedSupplierName: po.supplierName,
        included: true,
      }))
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickStatus = (po: SupplierPO, nextStatus: POStatus) => {
    if (nextStatus === 'Cancelled') {
      const hasGrn = state.grnStock.some(
        (g) => g.poId === po.id && g.verificationStatus !== 'Rejected'
      );
      if (hasGrn) {
        notify(`Cannot cancel ${po.poNumber}: GRN receipts already logged.`, 'error');
        return;
      }
    }
    const todayIso = getTodayLocalIsoDate();
    upsertSupplierPO({
      ...po,
      status: nextStatus,
      issuedAt: nextStatus === 'Issued to Supplier' ? todayIso : po.issuedAt,
      approvedBy:
        nextStatus === 'Issued to Supplier' || nextStatus === 'Approved'
          ? currentUser.fullName
          : po.approvedBy,
      approvalHistory: [
        {
          id: `ah-po-${Date.now()}`,
          date: todayIso,
          userName: currentUser.fullName,
          userRole: currentUser.role,
          previousStatus: po.status,
          newStatus: nextStatus,
          remarks: `Status changed to ${nextStatus}`,
        },
        ...(po.approvalHistory || []),
      ],
    });
    notify(`PO ${po.poNumber} marked as ${nextStatus}.`, 'success');
  };

  const formatPoMailDate = (isoDate?: string): string => formatDate(isoDate);

  const resolveSupplierSalutationName = (po: SupplierPO): string => {
    const supMeta = uniqueSuppliers.find(
      (s) => s.name.trim().toUpperCase() === po.supplierName.trim().toUpperCase()
    );
    const raw = (supMeta?.contact || po.supplierContact || '').replace(/\(.*?\)/g, '').trim();
    if (!raw) return `Mr. ${po.supplierName}`;
    if (/^(mr\.?|mrs\.?|ms\.?|dr\.?|engr\.?)\s+/i.test(raw)) {
      return raw;
    }
    const withoutMd = raw.replace(/^md\.?\s+/i, '').trim();
    return `Mr. ${withoutMd || raw}`;
  };

  const saveSupplierGreetingPermanently = (
    po: SupplierPO,
    rawName: string,
    showToast = false
  ) => {
    const cleanName = rawName.trim();
    if (!cleanName) return;
    const normSupplier = po.supplierName.trim().toUpperCase();
    const existingMaster = state.supplierMasters.find(
      (s) => s.name.trim().toUpperCase() === normSupplier
    );
    if (existingMaster) {
      upsertSupplierMaster({
        ...existingMaster,
        contactPerson: cleanName,
      });
    } else {
      const supMeta = uniqueSuppliers.find(
        (s) => s.name.trim().toUpperCase() === normSupplier
      );
      upsertSupplierMaster({
        id: `sup-${Date.now()}`,
        supplierCode: getNextSupplierCode(state.supplierMasters),
        name: po.supplierName.trim(),
        address: po.supplierAddress || supMeta?.address || 'Dhaka, Bangladesh',
        contactPerson: cleanName,
        phone: '',
        email: po.supplierEmail || supMeta?.email || '',
        ccEmails: '',
        binNo: '',
        tinNo: '',
        bankName: '',
        bankAccount: '',
        routingNumber: '',
        paymentTerms: po.paymentTerms || supMeta?.paymentTerms || '60 Days Credit',
        currency: po.currency || 'USD',
        leadTimeWd: 5,
        rating: 5,
        approvalStatus: 'Approved',
      });
    }
    if (showToast) {
      notify(
        `Saved "${cleanName}" permanently for all POs of ${po.supplierName}.`,
        'success'
      );
    }
  };

  const composeSupplierMailBody = (po: SupplierPO, customRecipient?: string): string => {
    const recipient = (customRecipient ?? resolveSupplierSalutationName(po)).trim();
    const poUnderscore = po.poNumber.trim().replace(/\//g, '_');
    const delivDate = formatPoMailDate(po.expectedDeliveryDate || po.poDate);
    return `Dear ${recipient},\n \nPlease find the attached ${poUnderscore} for your ref.\n\nPlease arrange the delivery within ${delivDate}.`;
  };

  const copyTextToClipboard = async (text: string, successMessage: string, poId?: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (poId) {
      setCopiedMailPoId(poId);
      window.setTimeout(() => {
        setCopiedMailPoId((prev) => (prev === poId ? null : prev));
      }, 2500);
    }
    notify(successMessage, 'success');
  };

  const handleOpenAndCopySupplierMail = (po: SupplierPO) => {
    const recipient = resolveSupplierSalutationName(po);
    const body = composeSupplierMailBody(po, recipient);
    setMailRecipientName(recipient);
    setMailBodyText(body);
    setMailModalPO(po);
    void copyTextToClipboard(
      body,
      `Copied supplier mail for ${po.poNumber.replace(/\//g, '_')} to clipboard.`,
      po.id
    );
  };

  const columns: DataColumn<SupplierPO>[] = [
    {
      key: 'poNumber',
      header: 'PO Number & Date',
      sortValue: (r) => r.poNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.poNumber}</p>
          <p className="text-[11px] text-[#64748B]">Date: {formatDate(r.poDate)}</p>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier',
      sortValue: (r) => r.supplierName,
      render: (r) => {
        const supMeta = uniqueSuppliers.find(
          (s) => s.name.trim().toUpperCase() === r.supplierName.trim().toUpperCase()
        );
        return (
          <div>
            <p className="font-semibold text-[#0F172A]">{r.supplierName}</p>
            <p className="text-[11px] text-[#64748B] truncate max-w-[220px]">
              {supMeta?.contact || r.supplierContact || r.supplierEmail || '—'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'piRef',
      header: 'Linked PI & Buyer',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-semibold text-[#334155]">
            {r.piNumber || 'DIRECT-PO'}
          </p>
          <p className="text-[11px] text-[#64748B]">
            {r.retailer || '—'} · {r.lines.length} SKU(s)
          </p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty & Packets',
      align: 'right',
      sortValue: (r) => r.totalQty,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A]">
            {formatNumber(r.totalQty)} Pcs
          </p>
          <p className="text-[11px] text-[#64748B] tabular-nums">
            {formatNumber(r.totalPackets)} Pkt(s)
          </p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'PO Value (USD / BDT)',
      align: 'right',
      sortValue: (r) => r.totalAmountUsd,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#065F46]">
            {formatCurrencyUsd(r.totalAmountUsd)}
          </p>
          <p className="text-[11px] text-[#64748B] font-mono-tabular">
            {formatCurrencyBdt(r.totalAmountUsd * (r.conversionRate || 120))}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      render: (r) => {
        const latestReq = poLatestRequestMap.get(r.id);
        return (
          <div className="space-y-1">
            <StatusBadge label={r.status} tone={getToneForStatus(r.status)} />
            {latestReq && (
              <div>
                <span
                  className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                    latestReq.status === 'Pending'
                      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                      : latestReq.status === 'Approved'
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  }`}
                  title={latestReq.decisionRemarks || latestReq.summary}
                >
                  PO Change: {latestReq.status}
                </span>
              </div>
            )}
            {r.status === 'Draft' && can('Approve') && (
              <div>
                <button
                  type="button"
                  onClick={() => handleQuickStatus(r, 'Issued to Supplier')}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#047857] hover:underline"
                >
                  <Send className="h-3 w-3" />
                  Issue PO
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
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleOpenAndCopySupplierMail(r)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              copiedMailPoId === r.id
                ? 'border-[#047857] bg-[#ECFDF5] text-[#047857]'
                : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#9E1B32] hover:bg-[#FFF1F2] hover:text-[#9E1B32]'
            }`}
            title="Auto-generate & copy Supplier PO Mail"
          >
            {copiedMailPoId === r.id ? (
              <Check className="h-3 w-3 text-[#047857]" />
            ) : (
              <Mail className="h-3 w-3 text-[#9E1B32]" />
            )}
            <span>{copiedMailPoId === r.id ? 'Copied' : 'Mail'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPrintingPO(r)}
            className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#7D1527]"
            title="Preview & Print Official PO"
          >
            <Printer className="h-3 w-3" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSupplierPOPdf(r, state)}
            className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46]"
            title="Download PO PDF"
          >
            <Download className="h-3 w-3" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setHistoryPoId(r.id)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            title="View PO Change History Table"
          >
            <History className="h-3 w-3 text-[#1D4ED8]" />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() => handleEditPO(r)}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            title="Edit PO"
          >
            <Edit3 className="h-3 w-3" />
            <span>Edit</span>
          </button>
          {r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => {
                setStandaloneTargetPo(r);
                setStandalonePoChangeOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
              title="Request Price / Product Change for this specific PO (Super Admin approval)"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>Req. Change</span>
            </button>
          )}
          {r.status !== 'Cancelled' && r.status !== 'Closed' && (
            <button
              type="button"
              onClick={() => handleQuickStatus(r, 'Cancelled')}
              className="p-1 rounded-md border border-[#FDE68A] text-[#B45309] hover:bg-[#FFFBEB]"
              title="Cancel PO"
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!can('Delete Draft')) {
                notify('Only authorized roles can delete POs.', 'error');
                return;
              }
              const hasGrn = state.grnStock.some(
                (g) => g.poId === r.id && g.verificationStatus !== 'Rejected'
              );
              if (hasGrn) {
                notify(`Cannot delete ${r.poNumber}: Linked GRN exists.`, 'error');
                return;
              }
              deleteSupplierPO(r.id);
              notify(`Deleted PO ${r.poNumber}.`, 'info');
            }}
            className="p-1 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
            title="Delete PO"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  const headerFieldItems = [
    {
      key: 'piRef',
      label: `Reference PI (${pendingApprovedPIs.length} Pending)`,
      labelClassName: labelCls,
      className: 'sm:col-span-2 lg:col-span-3',
      render: () => (
        <div ref={piDropdownRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setPiDropdownOpen((prev) => !prev)}
            className={`${inputCls} min-w-0 flex items-center justify-between gap-1.5 text-left`}
          >
            <span className="truncate">
              {selectedPi ? (
                <span className="font-medium text-[#0F172A]">
                  <span className="font-mono-tabular font-bold text-[#9E1B32]">
                    {selectedPi.piNumber}
                  </span>{' '}
                  · {selectedPi.customerName} ({selectedPi.retailer})
                </span>
              ) : (
                <span className="text-[#64748B]">-- Search Pending PI --</span>
              )}
            </span>
            <span className="inline-flex items-center gap-0.5 shrink-0">
              {selectedPi && (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectPi('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.stopPropagation();
                      handleSelectPi('');
                    }
                  }}
                  className="rounded p-0.5 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A]"
                  title="Clear selected PI"
                >
                  <X className="h-3.5 w-3.5" />
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
            </span>
          </button>

          {piDropdownOpen && (
            <div className="absolute left-0 z-50 mt-1 w-full sm:w-[380px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#CBD5E1] bg-white shadow-lg">
              <div className="p-2 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={piSearchInputRef}
                    type="text"
                    value={piSearchQuery}
                    onChange={(e) => setPiSearchQuery(e.target.value)}
                    className="h-8 w-full rounded border border-[#CBD5E1] bg-white pl-8 pr-7 text-xs text-[#0F172A] focus:outline-none focus:border-[#047857]"
                  />
                  {piSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPiSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-[#F1F5F9]">
                {filteredPendingPIs.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[#64748B]">
                    No Approved PIs with pending POs match your search.
                  </div>
                ) : (
                  filteredPendingPIs.map(
                    ({ pi, pendingCount, totalCount, remainingBalanceQty, totalPiQty }) => {
                      const isSelected = pi.id === selectedPiId;
                      const isPartial = remainingBalanceQty < totalPiQty;
                      return (
                        <button
                          key={pi.id}
                          type="button"
                          onClick={() => handleSelectPi(pi.id)}
                          className={`w-full px-3 py-2 text-left text-xs transition-colors flex items-start justify-between gap-2 ${
                            isSelected
                              ? 'bg-[#ECFDF5] text-[#065F46]'
                              : 'hover:bg-[#F8FAFC] text-[#0F172A]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-tabular font-bold text-[#9E1B32]">
                                {pi.piNumber}
                              </span>
                              <span className="text-[11px] font-semibold text-[#334155]">
                                · {pi.retailer}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#475569] truncate">
                              {pi.customerName}
                              {pi.estCompletionDate ? ` · Req: ${formatDate(pi.estCompletionDate)}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 text-right rounded border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#065F46]">
                            {isPartial
                              ? `Bal: ${formatNumber(remainingBalanceQty)} Pcs`
                              : `${pendingCount}/${totalCount} pending`}
                          </span>
                        </button>
                      );
                    }
                  )
                )}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'poNumber',
      label: 'PO Number (Auto) *',
      labelClassName: labelCls,
      className: 'sm:col-span-2 lg:col-span-3',
      render: () => (
        <input
          type="text"
          value={poNumber}
          onChange={(e) => setPoNumber(e.target.value)}
          className={`${inputCls} min-w-0 font-mono-tabular font-bold text-[#9E1B32]`}
        />
      ),
    },
    {
      key: 'poDate',
      label: 'PO Date *',
      labelClassName: labelCls,
      className: 'lg:col-span-2',
      render: () => (
        <DateInput
          value={poDate}
          onChange={setPoDate}
          className={`${inputCls} min-w-0 !px-2`}
        />
      ),
    },
    {
      key: 'expectedDeliveryDate',
      label: 'Expected Delivery Date',
      labelClassName: labelCls,
      className: 'lg:col-span-2',
      render: () => (
        <DateInput
          value={expectedDeliveryDate}
          onChange={setExpectedDeliveryDate}
          className={`${inputCls} min-w-0 !px-2`}
        />
      ),
    },
    {
      key: 'currency',
      label: 'Currency',
      labelClassName: labelCls,
      className: 'lg:col-span-1',
      render: () => (
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          className={`${inputCls} min-w-0 !px-1.5`}
        >
          <option value="USD">USD ($)</option>
          <option value="BDT">BDT (৳)</option>
        </select>
      ),
    },
    {
      key: 'conversionRate',
      label: 'USD → BDT Rate',
      labelClassName: labelCls,
      className: 'lg:col-span-1',
      render: () => (
        <input
          type="number"
          min={1}
          step="0.01"
          value={conversionRate}
          onChange={(e) => setConversionRate(e.target.value)}
          className={`${inputCls} min-w-0 !px-1.5 font-mono-tabular`}
        />
      ),
    },
  ];

  const pageSections = [
    {
      key: 'issue-form',
      title: '01 Issue Purchase Order',
      render: () => (
        <MintSection
          compact
          allowOverflow
          stepNumber="01"
          title={editingId ? `Edit Purchase Order — ${poNumber}` : 'Issue New Purchase Order'}
        >
          <form ref={poFormRef} onSubmit={(e) => handleSavePO(e, editingId ? status : 'Draft')} className="space-y-3">
            <ArrangeableFieldGrid
              layoutId="po-issue:header-form-v2"
              items={headerFieldItems}
              gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 lg:gap-2 items-end"
            />

            {selectedPi && allPiLinesCovered && !editingId && (
              <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs font-semibold text-[#92400E]">
                All items of PI <span className="font-mono-tabular">{selectedPi.piNumber}</span> already
                have active POs.
              </div>
            )}

            {!editingId && autoPoPlan.length > 0 && (
              <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 flex flex-wrap items-center gap-2 text-[11px] text-[#065F46]">
                <span className="font-bold">
                  Auto-PO Plan ({autoPoPlan.length}{' '}
                  {autoPoPlan.length === 1 ? 'PO' : 'POs'}):
                </span>
                {autoPoPlan.map((g) => (
                  <span
                    key={g.poNumber}
                    className="inline-flex items-center gap-1 rounded bg-white border border-[#A7F3D0] px-2 py-0.5 font-medium"
                  >
                    <span className="font-mono-tabular font-bold text-[#9E1B32]">
                      {g.poNumber}
                    </span>
                    <span>→ {g.supplierName}</span>
                    <span className="text-[#475569]">
                      ({g.lines.length} SKU · {formatCurrencyUsd(g.totalUsd)})
                    </span>
                  </span>
                ))}
              </div>
            )}

            {/* Auto-Filled PO Line Items */}
            <div className="rounded-lg border border-[#A7F3D0] bg-white p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-[#0F172A]">
                    PO Line Items (Auto-Filled from PI & Price Book)
                  </h3>
                  <span className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-mono-tabular font-semibold text-[#334155]">
                    {activeLines.length} Line(s) · Qty: {formatNumber(totals.totalQty)} Pcs
                  </span>
                  <span className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-mono-tabular font-bold text-[#065F46]">
                    Total: {formatCurrencyUsd(totals.totalAmountUsd)} (
                    {formatCurrencyBdt(totals.totalAmountBdt)})
                  </span>
                </div>
                {lines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setEditQtyPriceMode((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                      editQtyPriceMode
                        ? 'border-[#047857] bg-[#047857] text-white hover:bg-[#065F46]'
                        : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {editQtyPriceMode ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Done Editing</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-3 w-3" />
                        <span>Edit Qty / Price</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {lines.length === 0 ? (
                <div className="rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-5 text-center text-xs text-[#64748B]">
                  Select a Reference PI above — Product Codes, Developed Suppliers, Quantities, and
                  Unit Prices will auto-fill here automatically.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F9EBEE] text-[#881337] text-[10px] font-bold uppercase tracking-wider">
                        <th className="px-2 py-1.5 text-center w-10">#</th>
                        <th className="px-2 py-1.5 text-left min-w-[125px]">Product Code</th>
                        <th className="px-2 py-1.5 text-left min-w-[160px]">
                          Developed Supplier
                        </th>
                        <th className="px-2 py-1.5 text-left min-w-[170px]">Description</th>
                        <th className="px-2 py-1.5 text-left w-20">Colour</th>
                        <th className="px-2 py-1.5 text-left w-16">Size</th>
                        <th className="px-2 py-1.5 text-right w-24 whitespace-nowrap">Qty (Pcs)</th>
                        <th className="px-2 py-1.5 text-right w-24 whitespace-nowrap">Unit ($)</th>
                        <th className="px-2 py-1.5 text-right w-24 whitespace-nowrap">TOTAL PRICE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {lines.map((line, idx) => {
                        const lineDevSuppliers = getDevelopedSuppliersForProduct(
                          line.productCode,
                          retailer
                        );
                        const isIncluded = line.included !== false;
                        const singleDevMatch =
                          lineDevSuppliers.length === 1 &&
                          line.assignedSupplierName === lineDevSuppliers[0].supplierName;

                        return (
                          <tr
                            key={line.id}
                            className={
                              isIncluded ? 'hover:bg-[#F8FAFC]' : 'bg-[#F8FAFC]/60 opacity-50'
                            }
                          >
                            <td className="px-2 py-1.5 align-middle text-center font-mono-tabular text-[#64748B]">
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isIncluded}
                                  onChange={() => handleToggleLineIncluded(line.id)}
                                  className="h-3.5 w-3.5 accent-[#9E1B32]"
                                  title="Include / exclude this PI line in PO issue"
                                />
                                <span>{idx + 1}</span>
                              </label>
                            </td>
                            <td className="px-2 py-1.5 align-middle font-mono-tabular font-semibold text-[#0F172A]">
                              {line.productCode}
                            </td>
                            <td className="px-2 py-1.5 align-middle">
                              {singleDevMatch ? (
                                <span className="inline-flex items-center gap-1 rounded bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[11px] font-semibold text-[#065F46]">
                                  {line.assignedSupplierName}
                                </span>
                              ) : (
                                <select
                                  value={line.assignedSupplierName}
                                  onChange={(e) =>
                                    handleLineSupplierChange(line.id, e.target.value)
                                  }
                                  className={`${inputCls} ${
                                    !line.assignedSupplierName
                                      ? 'border-[#FCA5A5] bg-[#FEF2F2]'
                                      : ''
                                  }`}
                                >
                                  <option value="">
                                    {lineDevSuppliers.length === 0
                                      ? '-- Not in Price Book (Pick Supplier) --'
                                      : '-- Select Developed Supplier --'}
                                  </option>
                                  {lineDevSuppliers.length > 0
                                    ? lineDevSuppliers.map((d) => (
                                        <option key={d.supplierName} value={d.supplierName}>
                                          {d.supplierName}
                                        </option>
                                      ))
                                    : uniqueSuppliers.map((s) => (
                                        <option key={s.name} value={s.name}>
                                          {s.name}
                                        </option>
                                      ))}
                                </select>
                              )}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-[#334155]">
                              <div>{(line.description || '—').replace(/_Unfold\b/gi, '')}</div>
                              {!editingId && (line.alreadyOrderedQty || 0) > 0 && (
                                <div className="text-[10px] font-medium text-[#B45309] mt-0.5 whitespace-nowrap">
                                  PI {formatNumber(line.piQty || 0)} · PO{' '}
                                  {formatNumber(line.alreadyOrderedQty || 0)} · Bal{' '}
                                  {formatNumber(line.balanceQty || 0)}
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-[#334155]">
                              {line.color || '—'}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-[#334155]">
                              {line.sizeMark || '—'}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right font-mono-tabular font-semibold text-[#0F172A]">
                              {editQtyPriceMode ? (
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={line.orderQty}
                                  onChange={(e) =>
                                    handleLineQtyOrPriceChange(line.id, {
                                      orderQty: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="h-7 w-24 rounded border border-[#94A3B8] bg-white px-2 text-right font-mono-tabular text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#047857]"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditQtyPriceMode(true)}
                                  title="Click to edit Qty or Unit Price"
                                  className="h-7 inline-flex items-center justify-end hover:text-[#9E1B32] hover:underline decoration-dashed underline-offset-2 cursor-pointer"
                                >
                                  {formatNumber(line.orderQty || 0)}
                                </button>
                              )}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right font-mono-tabular text-[#334155]">
                              {editQtyPriceMode ? (
                                <input
                                  type="number"
                                  min={0}
                                  step="0.00001"
                                  value={line.unitPriceUsd}
                                  onChange={(e) =>
                                    handleLineQtyOrPriceChange(line.id, {
                                      unitPriceUsd: Number(e.target.value) || 0,
                                    })
                                  }
                                  className="h-7 w-24 rounded border border-[#94A3B8] bg-white px-2 text-right font-mono-tabular text-xs text-[#0F172A] focus:outline-none focus:border-[#047857]"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditQtyPriceMode(true)}
                                  title="Click to edit Qty or Unit Price"
                                  className="h-7 inline-flex items-center justify-end hover:text-[#9E1B32] hover:underline decoration-dashed underline-offset-2 cursor-pointer"
                                >
                                  ${(line.unitPriceUsd || 0).toFixed(5)}
                                </button>
                              )}
                            </td>
                            <td className="px-2 py-1.5 align-middle text-right font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
                              <span className="h-7 inline-flex items-center justify-end">
                                {formatCurrencyUsd(line.lineTotalUsd || 0)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs text-[#334155]">
                <span className="font-semibold text-[#475569]">PO Term #7 (VDS &amp; TDS):</span>
                <div className="inline-flex items-center rounded-md border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setVdsTdsMode('excluding')}
                    className={`rounded px-2.5 py-1 transition-colors cursor-pointer ${
                      vdsTdsMode === 'excluding'
                        ? 'bg-[#9E1B32] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Excluding VDS &amp; TDS
                  </button>
                  <button
                    type="button"
                    onClick={() => setVdsTdsMode('including')}
                    className={`rounded px-2.5 py-1 transition-colors cursor-pointer ${
                      vdsTdsMode === 'including'
                        ? 'bg-[#047857] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Including VDS &amp; TDS
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetForm()}
                    className="inline-flex items-center gap-1.5 rounded border border-[#94A3B8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Cancel Edit</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded border border-[#9E1B32] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#9E1B32] hover:bg-[#FFF1F2]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{editingId ? 'Update PO' : 'Save as Draft'}</span>
                </button>
                {can('Approve') && (
                  <button
                    type="button"
                    onClick={() => handleSavePO(undefined, 'Issued to Supplier')}
                    className="inline-flex items-center gap-1.5 rounded bg-[#047857] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>
                      {autoPoPlan.length > 1 && !editingId
                        ? `Issue ${autoPoPlan.length} Auto-POs`
                        : 'Issue PO'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </MintSection>
      ),
    },
    {
      key: 'po-register',
      title: '02 Purchase Order Register',
      render: () => (
        <MintSection
          compact
          stepNumber="02"
          title={`Issued Purchase Orders (${state.supplierPOs.length})`}
          rightSlot={
            <button
              type="button"
              onClick={() => {
                setStandaloneTargetPo(null);
                setStandalonePoChangeOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Request PO Price / Product Change</span>
            </button>
          }
        >
          <div className="space-y-2.5">
            <ModuleApprovalStatusStrip
              requestTypes={['PO_CHANGE']}
              title="Specific PO Change Request Status (Pending / Approved / Rejected)"
            />
            <DataTable
              compact
              tableId="po-issue-register"
              data={state.supplierPOs}
              columns={columns}
              rowKey={(r) => r.id}
              searchPlaceholder="Search PO number, supplier, PI ref, buyer..."
              searchFilter={(r, q) =>
                `${r.poNumber} ${r.supplierName} ${r.piNumber} ${r.retailer} ${r.status}`
                  .toLowerCase()
                  .includes(q)
              }
              emptyTitle="No Purchase Orders Issued Yet"
              emptyDescription="Select an Approved PI above — PO numbers and developed suppliers auto-populate cleanly."
            />
          </div>
        </MintSection>
      ),
    },
  ];

  return (
    <div className="space-y-2.5">
      {csPoRequests.length > 0 && (
        <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] overflow-hidden shadow-2xs">
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#FEF3C7]/80 border-b border-[#FDE68A]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-5 min-w-[20px] px-1 items-center justify-center rounded bg-[#D97706] text-white text-[11px] font-extrabold font-mono-tabular shrink-0">
                {csPoRequests.length}
              </span>
              <h3 className="text-xs font-bold text-[#78350F] truncate">
                Incoming CS PO Issue Requests
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowCsPoTable((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded border border-[#FCD34D] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#B45309] hover:bg-[#FFFBEB] shrink-0 cursor-pointer"
            >
              {showCsPoTable ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Show ({csPoRequests.length})</span>
                </>
              )}
            </button>
          </div>

          {showCsPoTable && (
            <div className="overflow-x-auto bg-white">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-bold uppercase text-[#475569]">
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Req # / Priority</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">PI &amp; Customer</th>
                    <th className="px-2.5 py-1.5 text-right whitespace-nowrap">Req Qty</th>
                    <th className="px-2.5 py-1.5 whitespace-nowrap">Target Date &amp; Requester</th>
                    <th className="px-2.5 py-1.5">CS Note</th>
                    <th className="px-2.5 py-1.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {csPoRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-[#FFFBEB]/50">
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <p className="font-mono-tabular font-bold text-[#B45309]">
                          {req.requestNo}
                        </p>
                        <span
                          className={`inline-block rounded px-1 py-0.2 text-[9.5px] font-bold ${
                            req.priority === 'Urgent'
                              ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                              : 'bg-[#F1F5F9] text-[#334155]'
                          }`}
                        >
                          {req.priority}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5">
                        <p className="font-mono-tabular font-bold text-[#9E1B32] whitespace-nowrap">
                          {req.piNumber}
                        </p>
                        <p className="text-[#0F172A] font-medium truncate max-w-[180px]">
                          {req.customerName}
                        </p>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-extrabold text-[#B45309] whitespace-nowrap">
                        {formatNumber(req.totalRequestedQty)} Pcs
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <p className="font-mono-tabular font-semibold text-[#0F172A]">
                          {formatDate(req.targetDate)}
                        </p>
                        <p className="text-[10px] text-[#64748B] truncate max-w-[130px]">
                          By: {req.requestedBy}
                        </p>
                      </td>
                      <td className="px-2.5 py-1.5 max-w-[240px]">
                        <p className="text-[#475569] truncate" title={req.remarks}>
                          {req.remarks || '—'}
                        </p>
                      </td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleLoadCsPoRequest(req)}
                            className="inline-flex items-center gap-1 rounded bg-[#D97706] px-2 py-1 text-[10.5px] font-bold text-white hover:bg-[#B45309] cursor-pointer"
                            title="Load PI & Issue PO"
                          >
                            <Send className="h-3 w-3" />
                            <span>Load</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateCsServiceRequestStatus(req.id, 'Completed');
                              notify(`Marked CS request ${req.requestNo} as completed.`, 'success');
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

      <ArrangeableBlockGrid
        layoutId="po-issue:sections"
        items={pageSections}
        gridClassName="space-y-2"
      />

      <PrintPOModal po={printingPO} onClose={() => setPrintingPO(null)} />

      <Modal
        open={Boolean(mailModalPO)}
        onClose={() => setMailModalPO(null)}
        title={
          mailModalPO
            ? `Auto-Generated Supplier Mail — ${mailModalPO.poNumber.replace(/\//g, '_')}`
            : 'Supplier PO Mail'
        }
        subtitle={
          mailModalPO
            ? `${mailModalPO.supplierName} · Delivery Target: ${formatPoMailDate(
                mailModalPO.expectedDeliveryDate || mailModalPO.poDate
              )}`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {mailModalPO && (
          <div className="space-y-3.5 text-xs">
            <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-medium text-[#065F46] flex items-center justify-between gap-2">
              <span>Mail text has been auto-generated and copied to your clipboard.</span>
              <span className="font-mono-tabular font-bold shrink-0">
                {mailModalPO.poNumber.replace(/\//g, '_')}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className={labelCls}>
                  Supplier Contact Name (Permanent for {mailModalPO.supplierName})
                </label>
                <span className="text-[10px] font-medium text-[#047857]">
                  Set once · Auto-applies to all POs of this supplier
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={mailRecipientName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setMailRecipientName(nextName);
                    setMailBodyText(composeSupplierMailBody(mailModalPO, nextName));
                  }}
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() =>
                    saveSupplierGreetingPermanently(mailModalPO, mailRecipientName, true)
                  }
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#047857] bg-[#ECFDF5] px-3 py-1.5 text-[11px] font-semibold text-[#047857] hover:bg-[#047857] hover:text-white transition-colors cursor-pointer"
                  title={`Save this greeting name permanently for all POs of ${mailModalPO.supplierName}`}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save for Supplier</span>
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={labelCls}>Auto-Generated Email Body</label>
                <button
                  type="button"
                  onClick={() => {
                    saveSupplierGreetingPermanently(mailModalPO, mailRecipientName, false);
                    void copyTextToClipboard(
                      mailBodyText,
                      `Saved greeting for ${mailModalPO.supplierName} & copied mail body.`,
                      mailModalPO.id
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46] cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                  <span>Copy Mail Text</span>
                </button>
              </div>
              <textarea
                rows={6}
                value={mailBodyText}
                onChange={(e) => setMailBodyText(e.target.value)}
                className="w-full rounded-lg border border-[#94A3B8] bg-white p-3 font-sans text-xs leading-relaxed text-[#0F172A] focus:outline-none focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMailModalPO(null)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  saveSupplierGreetingPermanently(mailModalPO, mailRecipientName, false);
                  void copyTextToClipboard(
                    mailBodyText,
                    `Saved "${mailRecipientName.trim()}" for ${mailModalPO.supplierName} & copied mail!`,
                    mailModalPO.id
                  );
                  setMailModalPO(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Save &amp; Copy Mail</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <SpecificPoChangeRequestModal
        open={Boolean(poChangeDraft) || standalonePoChangeOpen}
        supplierPOs={state.supplierPOs}
        artworks={state.artworks}
        suppliers={state.supplierMasters}
        grnStock={state.grnStock}
        supplierBills={state.supplierBills}
        initialPo={poChangeDraft?.existing || standaloneTargetPo || null}
        initialProposedPo={poChangeDraft?.proposed || null}
        onClose={() => {
          setPoChangeDraft(null);
          setStandalonePoChangeOpen(false);
          setStandaloneTargetPo(null);
        }}
        onSubmitRequest={({ poId, proposedPo, reason }) => {
          const res = requestPoChange({ poId, proposedPo, reason });
          if (!res.ok) {
            notify(res.error || 'Could not submit PO change request.', 'error');
            return;
          }
          notify(
            `PO change request for ${proposedPo.poNumber} sent to Super Admin. Existing PO remains unchanged until approved.`,
            'warning'
          );
          if (poChangeDraft) {
            resetForm();
          }
          setPoChangeDraft(null);
          setStandalonePoChangeOpen(false);
          setStandaloneTargetPo(null);
        }}
      />

      <POHistoryModal
        po={historyPo}
        auditLogs={state.auditLogs}
        onClose={() => setHistoryPoId(null)}
      />
    </div>
  );
};
