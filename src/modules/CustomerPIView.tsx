import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Building2,
  Check,
  ChevronDown,
  ClipboardPaste,
  CopyPlus,
  Download,
  Edit3,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Lock,
  Mail,
  Move,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { ModuleApprovalStatusStrip } from '../components/approval/ModuleApprovalStatusStrip';
import {
  PIHistoryModal,
  PIRevisionDecisionModal,
  PIRevisionRequestModal,
} from '../components/pi/PIHistoryAndApprovalModals';
import { PILineExcelPasteModal } from '../components/pi/PILineExcelPasteModal';
import { PIShortMailModal } from '../components/pi/PIShortMailModal';
import {
  PI_SHORT_MAIL_EVENT,
  PiShortMailLogEntry,
  loadPiShortMailConfig,
  loadPiShortMailLogs,
} from '../utils/piShortMail';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { ExpandableClampText } from '../components/ui/ExpandableClampText';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useArrangeUiContext } from '../context/ArrangeUiContext';
import { useErp } from '../context/ErpContext';
import { buildPILineSnapshot } from '../services/erpEngine';
import {
  applyGridToPILines,
  detectHeaderColumns,
  parseClipboardTsvGrid,
} from '../utils/piLinePaste';
import {
  PiLifecycleLockInfo,
  buildUnifiedPiHistory,
  computePiChangeDiff,
  evaluatePiLifecycleLock,
} from '../utils/piAuditGuard';
import {
  getFieldRule,
  isAdminRole,
  stripTrailingAsterisk,
  validateMandatoryDomFields,
} from '../utils/fieldConfig';
import {
  ApprovalHistoryEntry,
  ArtworkItem,
  CurrencyCode,
  CustomerMaster,
  CustomerPI,
  CustomerPILine,
  PIStatus,
  ProductOptionCategory,
  ProductOptionMaster,
} from '../types/erp';
import {
  buildArtworkFormulas,
  formatCurrencyUsd,
  formatDate,
  formatDateTime,
  formatNumber,
  getNextCustomerCode,
  getNextPINumber,
  isProductActiveForPI,
  numberToEnglishWords,
  resolveProductSizeLabel,
} from '../utils/calculations';
import { generateCustomerPiPdf } from '../utils/generatePiPdf';
import { PrintPIModal } from './PrintPIModal';

const getTodayLocalIsoDate = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const EMPTY_CUSTOMER_FORM: Omit<CustomerMaster, 'id' | 'customerCode'> = {
  name: '',
  billingAddress: '',
  deliveryAddress: '',
  city: '',
  contactPerson: '',
  phone: '',
  email: '',
  tinNo: '',
  binNo: '',
  paymentTerms: 'LC at 30 Days Sight from Delivery Date',
  creditLimitUsd: 50000,
  currency: 'USD',
  status: 'Active',
  remarks: '',
};

type HeaderFieldKey =
  | 'piDate'
  | 'piNumber'
  | 'invoiceTo'
  | 'deliveryTo'
  | 'paymentTerms'
  | 'shippingTerm'
  | 'shippingMode'
  | 'leadTimeDays'
  | 'estCompletion'
  | 'salesperson';

type LineColKey =
  | 'customerOrderRef'
  | 'productCode'
  | 'color'
  | 'sizeMark'
  | 'barcodeNo'
  | 'qty'
  | 'unitPriceUsd'
  | 'discountPct'
  | 'lineTotalUsd';

type RegisterColKey = 'piNumber' | 'customer' | 'qty' | 'amount' | 'status' | 'actions';

const PI_LAYOUT_STORAGE_KEY = 'mainetti_tla_pi_layout_v3';

const DEFAULT_HEADER_FIELD_ORDER: HeaderFieldKey[] = [
  'piDate',
  'piNumber',
  'invoiceTo',
  'deliveryTo',
  'paymentTerms',
  'shippingTerm',
  'shippingMode',
  'leadTimeDays',
  'estCompletion',
  'salesperson',
];

const DEFAULT_LINE_COL_ORDER: LineColKey[] = [
  'customerOrderRef',
  'productCode',
  'color',
  'sizeMark',
  'barcodeNo',
  'qty',
  'unitPriceUsd',
  'discountPct',
  'lineTotalUsd',
];

const DEFAULT_REGISTER_COL_ORDER: RegisterColKey[] = [
  'piNumber',
  'customer',
  'qty',
  'amount',
  'status',
  'actions',
];

const LINE_COL_META: Record<LineColKey, { label: string; align?: 'right' }> = {
  customerOrderRef: { label: 'Customer Order Ref' },
  productCode: { label: 'Product Code · Type & Size' },
  color: { label: 'Colour' },
  sizeMark: { label: 'Size Mark' },
  barcodeNo: { label: 'Barcode No' },
  qty: { label: 'Qty (Pcs)', align: 'right' },
  unitPriceUsd: { label: 'Sell Price ($)', align: 'right' },
  discountPct: { label: 'Disc %', align: 'right' },
  lineTotalUsd: { label: 'Line Total ($)', align: 'right' },
};

function mergeOrder<T extends string>(saved: unknown, defaults: readonly T[]): T[] {
  if (!Array.isArray(saved)) return [...defaults];
  const valid = saved.filter((k): k is T => typeof k === 'string' && defaults.includes(k as T));
  const unique = Array.from(new Set(valid));
  const missing = defaults.filter((d) => !unique.includes(d));
  return [...unique, ...missing];
}

function reorderItems<T extends string>(list: T[], fromKey: T, toKey: T): T[] {
  if (fromKey === toKey) return list;
  const fromIdx = list.indexOf(fromKey);
  const toIdx = list.indexOf(toKey);
  if (fromIdx === -1 || toIdx === -1) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

function nudgeItem<T extends string>(list: T[], key: T, delta: -1 | 1): T[] {
  const idx = list.indexOf(key);
  if (idx === -1) return list;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

const normalizeProductCodeStr = (val: string) =>
  val.replace(/\s+/g, ' ').trim().toUpperCase();

export const createBlankPILine = (batchIdBase = Date.now(), index = 0): CustomerPILine => ({
  id: `pil-${batchIdBase}-${index}-${Math.random().toString(36).slice(2, 6)}`,
  artworkId: '',
  artworkCode: '',
  productCode: '',
  productCodeErp: '',
  productType: '',
  productSize: '',
  customerOrderRef: '',
  barcodeNo: '',
  description: '',
  color: '',
  sizeMark: '',
  unit: 'Pcs',
  hsCode: '',
  unitWeightGrams: 0,
  qty: 0,
  unitPriceUsd: 0,
  discountPct: 0,
  lineTotalUsd: 0,
});

const addDaysToDate = (dateStr: string, days: number) => {
  if (!dateStr || isNaN(days)) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

interface LineProductCodeInputProps {
  line: CustomerPILine;
  buyerActiveArtworks: ArtworkItem[];
  datalistId: string;
  onSelectArtwork: (artworkId: string) => void;
  onPasteCells: (e: React.ClipboardEvent) => void;
}

const LineProductCodeInput: React.FC<LineProductCodeInputProps> = ({
  line,
  buyerActiveArtworks,
  datalistId,
  onSelectArtwork,
  onPasteCells,
}) => {
  const [draft, setDraft] = useState(line.productCode || '');

  useEffect(() => {
    setDraft(line.productCode || '');
  }, [line.id, line.productCode]);

  const tryMatchAndSwitch = (val: string) => {
    const norm = normalizeProductCodeStr(val);
    if (!norm) {
      if (line.artworkId || line.productCode) {
        onSelectArtwork('');
      }
      return true;
    }
    const match = buyerActiveArtworks.find(
      (a) => normalizeProductCodeStr(a.productCode) === norm
    );
    if (match) {
      if (match.id !== line.artworkId) {
        onSelectArtwork(match.id);
      }
      setDraft(match.productCode);
      return true;
    }
    return false;
  };

  return (
    <div
      className="flex items-center h-8 w-full rounded border border-[#94A3B8] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus-within:border-[#9E1B32] focus-within:ring-2 focus-within:ring-[#9E1B32]/20 transition-colors overflow-hidden"
      title={
        line.productCode
          ? `${line.productCode} — Click box & press Ctrl+V to paste from Excel, type to search, or click ▾ to pick`
          : 'Click box & type or click ▾ to select Product Code'
      }
    >
      <input
        type="text"
        list={datalistId}
        value={draft}
        onChange={(e) => {
          const val = e.target.value;
          setDraft(val);
          tryMatchAndSwitch(val);
        }}
        onBlur={() => {
          if (!tryMatchAndSwitch(draft)) {
            setDraft(line.productCode || '');
          }
        }}
        onPaste={onPasteCells}
        className="flex-1 min-w-0 h-full px-2 bg-transparent font-mono-tabular text-[11px] font-bold text-[#9E1B32] placeholder:text-[#94A3B8] placeholder:font-normal focus:outline-none"
      />
      <div className="relative w-6 h-full shrink-0 border-l border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] flex items-center justify-center">
        <ChevronDown className="h-3.5 w-3.5 text-[#475569] pointer-events-none" />
        <select
          aria-label="Select Product Code"
          value={line.artworkId || ''}
          disabled={buyerActiveArtworks.length === 0}
          onChange={(e) => onSelectArtwork(e.target.value)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <option value="">-- Select Product Code --</option>
          {buyerActiveArtworks.map((a) => (
            <option key={a.id} value={a.id}>
              {a.productCode}
            </option>
          ))}
          {line.artworkId && !buyerActiveArtworks.some((a) => a.id === line.artworkId) && (
            <option value={line.artworkId}>{line.productCode}</option>
          )}
        </select>
      </div>
    </div>
  );
};

interface LineSellPriceInputProps {
  unitPriceUsd: number;
  onChangePrice: (nextPrice: number) => void;
  onPasteCells: (e: React.ClipboardEvent) => void;
  className: string;
}

const formatUnitPriceDraft = (val: number): string => {
  if (!Number.isFinite(val) || val <= 0) return '';
  return String(Number(val.toFixed(6)));
};

const LineSellPriceInput: React.FC<LineSellPriceInputProps> = ({
  unitPriceUsd,
  onChangePrice,
  onPasteCells,
  className,
}) => {
  const [draft, setDraft] = useState<string>(() => formatUnitPriceDraft(unitPriceUsd));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatUnitPriceDraft(unitPriceUsd));
    }
  }, [unitPriceUsd, focused]);

  return (
    <input
      type="number"
      step="any"
      min={0}
      value={draft}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        const parsed = Math.max(0, Number(draft) || 0);
        onChangePrice(parsed);
        setDraft(formatUnitPriceDraft(parsed));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = raw.trim() === '' ? 0 : Math.max(0, Number(raw));
        if (Number.isFinite(parsed)) {
          onChangePrice(parsed);
        }
      }}
      onPaste={onPasteCells}
      className={className}
    />
  );
};

export const CustomerPIView: React.FC = () => {
  const {
    state,
    currentUser,
    can,
    upsertCustomerPI,
    deleteCustomerPI,
    upsertCustomerMaster,
    deleteCustomerMaster,
    upsertProductOption,
    updateSettings,
    notify,
  } = useErp();

  const piFormRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [piNumber, setPiNumber] = useState(() => getNextPINumber(state.customerPIs));
  const [piDate, setPiDate] = useState(() => getTodayLocalIsoDate());
  const [customerName, setCustomerName] = useState('');
  const [deliveryToName, setDeliveryToName] = useState('');
  const [retailer, setRetailer] = useState('');
  const [customerOrderRef, setCustomerOrderRef] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [shippingTerm, setShippingTerm] = useState('');
  const [shippingMode, setShippingMode] = useState('');
  const [estCompletionDate, setEstCompletionDate] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState<number | ''>('');

  const handleLeadTimeChange = (val: string) => {
    const num = val === '' ? '' : Math.max(0, parseInt(val, 10) || 0);
    setLeadTimeDays(num);
    if (num !== '' && piDate) {
      const calculated = addDaysToDate(piDate, Number(num));
      if (calculated) {
        setEstCompletionDate(calculated);
      }
    }
  };

  useEffect(() => {
    if (leadTimeDays !== '' && typeof leadTimeDays === 'number' && piDate) {
      const calculated = addDaysToDate(piDate, leadTimeDays);
      if (calculated) {
        setEstCompletionDate(calculated);
      }
    }
  }, [piDate, leadTimeDays]);

  const [globalDiscountUsd, setGlobalDiscountUsd] = useState<number | ''>('');

  const handleGlobalDiscountUsdChange = (val: string) => {
    const disc = val === '' ? '' : Math.max(0, Number(val) || 0);
    setGlobalDiscountUsd(disc);
    if (disc !== '' && typeof disc === 'number') {
      setLines((prev) => {
        const baseTotals = prev.map((l) => (l.qty || 0) * (l.unitPriceUsd || 0) * (1 - (l.discountPct || 0) / 100));
        const subtotalAll = baseTotals.reduce((a, b) => a + b, 0);
        if (subtotalAll <= 0) return prev;
        const totalDisc = Math.min(subtotalAll, disc);
        return prev.map((l, idx) => {
          const baseLineTot = baseTotals[idx];
          const share = totalDisc * (baseLineTot / subtotalAll);
          const nextLineTot = Math.max(0, baseLineTot - share);
          return {
            ...l,
            lineTotalUsd: nextLineTot,
          };
        });
      });
      notify(`Applied overall $${disc.toFixed(2)} discount across lines.`, 'success');
    } else {
      setLines((prev) =>
        prev.map((l) => ({
          ...l,
          lineTotalUsd: (l.qty || 0) * (l.unitPriceUsd || 0) * (1 - (l.discountPct || 0) / 100),
        }))
      );
    }
  };

  const [salesperson, setSalesperson] = useState('');
  const [documentCost, setDocumentCost] = useState<number | ''>('');
  const [transportCost, setTransportCost] = useState<number | ''>('');
  const [freightCost, setFreightCost] = useState<number | ''>('');
  const [showCosts, setShowCosts] = useState(false);
  const [status, setStatus] = useState<PIStatus>('Draft');
  const [remarks, setRemarks] = useState('');
  const [lines, setLines] = useState<CustomerPILine[]>([]);
  const [artworkSearch, setArtworkSearch] = useState('');
  const [lastSelectedArtworkId, setLastSelectedArtworkId] = useState('');
  const orderRefInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const sizeMarkInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const [printingPI, setPrintingPI] = useState<CustomerPI | null>(null);
  const [shortMailState, setShortMailState] = useState<{
    pi: CustomerPI;
    justCreated: boolean;
  } | null>(null);
  const [piMailLogs, setPiMailLogs] = useState<Record<string, PiShortMailLogEntry>>(() =>
    loadPiShortMailLogs()
  );
  const [historyPiId, setHistoryPiId] = useState<string | null>(null);

  useEffect(() => {
    const syncLogs = () => setPiMailLogs(loadPiShortMailLogs());
    window.addEventListener(PI_SHORT_MAIL_EVENT, syncLogs);
    return () => window.removeEventListener(PI_SHORT_MAIL_EVENT, syncLogs);
  }, []);
  const [revRequestPiId, setRevRequestPiId] = useState<string | null>(null);
  const [revDecisionState, setRevDecisionState] = useState<{
    piId: string;
    mode: 'approve' | 'reject';
  } | null>(null);
  const [editChangeReason, setEditChangeReason] = useState('');
  const [excelPasteModalOpen, setExcelPasteModalOpen] = useState(false);
  const [bulkRowCount, setBulkRowCount] = useState('10');
  const [confirmClearLines, setConfirmClearLines] = useState(false);

  const piLockMap = useMemo(() => {
    const map = new Map<string, PiLifecycleLockInfo>();
    for (const pi of state.customerPIs) {
      map.set(
        pi.id,
        evaluatePiLifecycleLock({
          pi,
          supplierPOs: state.supplierPOs,
          grnStock: state.grnStock,
          stockMovements: state.stockMovements,
          deliveryChallans: state.deliveryChallans,
        })
      );
    }
    return map;
  }, [
    state.customerPIs,
    state.supplierPOs,
    state.grnStock,
    state.stockMovements,
    state.deliveryChallans,
  ]);

  const pendingRevisionPIs = useMemo(
    () =>
      state.customerPIs.filter(
        (pi) => piLockMap.get(pi.id)?.level === 'PO_REVISION_PENDING'
      ),
    [state.customerPIs, piLockMap]
  );

  const editingPiRecord = useMemo(
    () => (editingId ? state.customerPIs.find((p) => p.id === editingId) || null : null),
    [editingId, state.customerPIs]
  );

  const editingLockInfo = useMemo(
    () => (editingPiRecord ? piLockMap.get(editingPiRecord.id) || null : null),
    [editingPiRecord, piLockMap]
  );

  const historyPI = useMemo(
    () => (historyPiId ? state.customerPIs.find((p) => p.id === historyPiId) || null : null),
    [historyPiId, state.customerPIs]
  );

  const revRequestPI = useMemo(
    () => (revRequestPiId ? state.customerPIs.find((p) => p.id === revRequestPiId) || null : null),
    [revRequestPiId, state.customerPIs]
  );

  const revDecisionPI = useMemo(
    () =>
      revDecisionState
        ? state.customerPIs.find((p) => p.id === revDecisionState.piId) || null
        : null,
    [revDecisionState, state.customerPIs]
  );

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerModalTarget, setCustomerModalTarget] = useState<'invoice' | 'delivery'>('invoice');
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState(false);
  const [custForm, setCustForm] = useState<Omit<CustomerMaster, 'id' | 'customerCode'>>(
    EMPTY_CUSTOMER_FORM
  );

  const [newOptionModalCategory, setNewOptionModalCategory] = useState<ProductOptionCategory | null>(null);
  const [newOptionNameInput, setNewOptionNameInput] = useState('');

  const handleOpenNewOptionModal = (cat: ProductOptionCategory) => {
    if (!can('Create')) {
      notify('Current user role lacks permission to create product options.', 'error');
      return;
    }
    setNewOptionModalCategory(cat);
    setNewOptionNameInput('');
  };

  const handleSaveNewOptionModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOptionModalCategory) return;
    const trimmed = newOptionNameInput.trim();
    if (!trimmed) {
      notify('Option name is required.', 'error');
      return;
    }
    const exists = state.productOptions.some(
      (o) => o.category === newOptionModalCategory && o.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      notify(`"${trimmed}" already exists in ${newOptionModalCategory}.`, 'error');
      return;
    }

    const newId = `opt-${Date.now()}`;
    const newCode = `OPT-${Math.floor(1000 + Math.random() * 9000)}`;
    const payload: ProductOptionMaster = {
      id: newId,
      code: newCode,
      category: newOptionModalCategory,
      name: trimmed,
      status: 'Active',
      description: '',
    };

    upsertProductOption(payload);

    if (newOptionModalCategory === 'Payment Term') {
      setPaymentTerms(trimmed);
    } else if (newOptionModalCategory === 'Shipping Term') {
      setShippingTerm(trimmed);
    } else if (newOptionModalCategory === 'Shipping Mode') {
      setShippingMode(trimmed);
    }

    notify(`Created and selected new ${newOptionModalCategory}: ${trimmed}.`, 'success');
    setNewOptionModalCategory(null);
    setNewOptionNameInput('');
  };

  const { arrangeMode, setArrangeMode, fieldRulesMode, registerModuleReset } = useArrangeUiContext();
  const isAdminUser = isAdminRole(currentUser);
  const isFieldRulesActive = isAdminUser && fieldRulesMode;

  const updatePiHeaderFieldRule = (
    fieldKey: string,
    cleanLabel: string,
    patch: { hidden?: boolean; readOnly?: boolean; mandatory?: boolean }
  ) => {
    const existing = state.settings.fieldCustomizations?.[fieldKey] || {};
    updateSettings({
      ...state.settings,
      fieldCustomizations: {
        ...(state.settings.fieldCustomizations || {}),
        [fieldKey]: { ...existing, ...patch },
      },
    });
    if (typeof patch.hidden === 'boolean') {
      notify(
        patch.hidden
          ? `Field "${cleanLabel}" is now hidden.`
          : `Field "${cleanLabel}" is now visible.`,
        'info'
      );
    } else if (typeof patch.readOnly === 'boolean') {
      notify(
        patch.readOnly
          ? `Field "${cleanLabel}" locked (View Only).`
          : `Field "${cleanLabel}" set to Full Access (Editable).`,
        'info'
      );
    } else if (typeof patch.mandatory === 'boolean') {
      notify(
        patch.mandatory
          ? `Field "${cleanLabel}" marked Mandatory (*).`
          : `Field "${cleanLabel}" set to Optional.`,
        'info'
      );
    }
  };
  const [headerFieldOrder, setHeaderFieldOrder] = useState<HeaderFieldKey[]>(() => {
    try {
      const raw = localStorage.getItem(PI_LAYOUT_STORAGE_KEY);
      return raw
        ? mergeOrder(JSON.parse(raw).headerFieldOrder, DEFAULT_HEADER_FIELD_ORDER)
        : [...DEFAULT_HEADER_FIELD_ORDER];
    } catch {
      return [...DEFAULT_HEADER_FIELD_ORDER];
    }
  });
  const [lineColOrder, setLineColOrder] = useState<LineColKey[]>(() => {
    try {
      const raw = localStorage.getItem(PI_LAYOUT_STORAGE_KEY);
      return raw
        ? mergeOrder(JSON.parse(raw).lineColOrder, DEFAULT_LINE_COL_ORDER)
        : [...DEFAULT_LINE_COL_ORDER];
    } catch {
      return [...DEFAULT_LINE_COL_ORDER];
    }
  });
  const [registerColOrder, setRegisterColOrder] = useState<RegisterColKey[]>(() => {
    try {
      const raw = localStorage.getItem(PI_LAYOUT_STORAGE_KEY);
      return raw
        ? mergeOrder(JSON.parse(raw).registerColOrder, DEFAULT_REGISTER_COL_ORDER)
        : [...DEFAULT_REGISTER_COL_ORDER];
    } catch {
      return [...DEFAULT_REGISTER_COL_ORDER];
    }
  });
  const [dragHeaderKey, setDragHeaderKey] = useState<HeaderFieldKey | null>(null);
  const [dragOverHeaderKey, setDragOverHeaderKey] = useState<HeaderFieldKey | null>(null);
  const [dragLineColKey, setDragLineColKey] = useState<LineColKey | null>(null);
  const [dragOverLineColKey, setDragOverLineColKey] = useState<LineColKey | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        PI_LAYOUT_STORAGE_KEY,
        JSON.stringify({ headerFieldOrder, lineColOrder, registerColOrder })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [headerFieldOrder, lineColOrder, registerColOrder]);

  const isLayoutCustomized = useMemo(
    () =>
      headerFieldOrder.some((k, i) => k !== DEFAULT_HEADER_FIELD_ORDER[i]) ||
      lineColOrder.some((k, i) => k !== DEFAULT_LINE_COL_ORDER[i]) ||
      registerColOrder.some((k, i) => k !== DEFAULT_REGISTER_COL_ORDER[i]),
    [headerFieldOrder, lineColOrder, registerColOrder]
  );

  const handleResetLayout = useCallback(() => {
    setHeaderFieldOrder([...DEFAULT_HEADER_FIELD_ORDER]);
    setLineColOrder([...DEFAULT_LINE_COL_ORDER]);
    setRegisterColOrder([...DEFAULT_REGISTER_COL_ORDER]);
    setArrangeMode(false);
    try {
      localStorage.removeItem(PI_LAYOUT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    notify('UI layout reset to default positions.', 'info');
  }, [notify, setArrangeMode]);

  useEffect(() => {
    registerModuleReset('customer-pi', {
      isCustomized: isLayoutCustomized,
      onReset: handleResetLayout,
    });
    return () => registerModuleReset('customer-pi', null);
  }, [registerModuleReset, isLayoutCustomized, handleResetLayout]);

  const selectedCustomer = useMemo(
    () => state.settings.customers.find((c) => c.name === customerName),
    [state.settings.customers, customerName]
  );

  const selectedDeliveryCustomer = useMemo(
    () => state.settings.customers.find((c) => c.name === deliveryToName),
    [state.settings.customers, deliveryToName]
  );

  const nextCustomerCode = useMemo(
    () => getNextCustomerCode(state.settings.customers),
    [state.settings.customers]
  );

  const buyerKey = (retailer || '').trim().toUpperCase();

  const buyerActiveArtworks = useMemo(() => {
    if (!buyerKey) return [];
    return state.artworks
      .filter((a) => isProductActiveForPI(a))
      .filter((a) => (a.retailer || '').trim().toUpperCase() === buyerKey)
      .slice()
      .sort((a, b) => a.productCode.localeCompare(b.productCode));
  }, [state.artworks, buyerKey]);

  const searchableArtworks = useMemo(() => {
    const q = artworkSearch.trim().toLowerCase();
    if (!q) return buyerActiveArtworks;
    return buyerActiveArtworks.filter((a) => a.productCode.toLowerCase().includes(q));
  }, [buyerActiveArtworks, artworkSearch]);

  const handleSelectProduct = (artId: string) => {
    if (!artId) return;
    const art = buyerActiveArtworks.find((a) => a.id === artId);
    if (!art) return;

    const snap = buildPILineSnapshot({
      artwork: art,
      priceBook: state.priceBook,
      productOptions: state.productOptions,
      retailer,
      qty: 0,
      estDeliveryDate: estCompletionDate,
      actorName: currentUser.fullName,
      customerOrderRef: '',
      color: '',
      sizeMark: '',
      barcodeNo: '',
    });

    if (!snap.ok || !snap.data) {
      notify(snap.error || 'Cannot add inactive product to PI.', 'error');
      return;
    }

    const newLine = snap.data;
    setLastSelectedArtworkId(art.id);
    setLines((prev) => {
      // If there is only one blank row without a product code, replace it
      if (prev.length === 1 && !prev[0].productCode) {
        return [{ ...newLine, id: prev[0].id }];
      }
      return [...prev, newLine];
    });
    setArtworkSearch('');
    notify(`Added ${art.productCode} — enter Order Ref, Colour, Size Mark, Barcode & QTY.`, 'success');
    setTimeout(() => {
      orderRefInputsRef.current[newLine.id]?.focus();
    }, 0);
  };

  const handleSearchChange = (rawQuery: string) => {
    setArtworkSearch(rawQuery);
    const cleanQ = rawQuery.trim().toUpperCase();
    if (!cleanQ) return;
    const exactMatch = buyerActiveArtworks.find(
      (a) => a.productCode.trim().toUpperCase() === cleanQ
    );
    if (exactMatch) {
      handleSelectProduct(exactMatch.id);
    }
  };

  const handleRetailerChange = (nextRetailer: string) => {
    setRetailer(nextRetailer);
    setArtworkSearch('');
    setLastSelectedArtworkId('');
    if (nextRetailer) {
      // Start with a clean blank line item row so user can pick or search their product code
      setLines([createBlankPILine()]);
    } else {
      setLines([]);
    }
  };

  const handleDuplicateVariantLine = (source: CustomerPILine) => {
    const art = state.artworks.find((a) => a.id === source.artworkId);
    const pb =
      state.priceBook.find(
        (p) =>
          p.productCode.toUpperCase() === source.productCode.toUpperCase() &&
          (!retailer || p.retailer.toUpperCase() === retailer.toUpperCase())
      ) ||
      state.priceBook.find((p) => p.productCode.toUpperCase() === source.productCode.toUpperCase());

    const formulas = art
      ? buildArtworkFormulas({
          productCode: source.productCode,
          color: source.color || 'STD',
          sizeMark: 'STD',
          barcodeNo: 'NO-BC',
          width: Number(pb?.width || art.width || 0),
          length: Number(pb?.length || art.length || 0),
          labelType: art.labelType,
          foldType: art.foldType,
        })
      : null;

    const clone: CustomerPILine = {
      ...source,
      id: `pil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sizeMark: '',
      barcodeNo: '',
      productCodeErp: formulas ? formulas.productCodeErp : source.productCodeErp,
      description: formulas ? formulas.technicalDescription : source.description,
      qty: 0,
      lineTotalUsd: 0,
    };
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.id === source.id);
      if (idx === -1) return [...prev, clone];
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    notify(`Added variant row for ${source.productCode} — update Size Mark, Colour, Barcode & QTY.`, 'info');
    setTimeout(() => {
      sizeMarkInputsRef.current[clone.id]?.focus();
    }, 0);
  };

  const updateLine = (lineId: string, patch: Partial<CustomerPILine>) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const updated = { ...l, ...patch };
        if (
          patch.color !== undefined ||
          patch.sizeMark !== undefined ||
          patch.barcodeNo !== undefined
        ) {
          const art = state.artworks.find((a) => a.id === updated.artworkId);
          const pb =
            state.priceBook.find(
              (p) =>
                p.productCode.toUpperCase() === updated.productCode.toUpperCase() &&
                (!retailer || p.retailer.toUpperCase() === retailer.toUpperCase())
            ) ||
            state.priceBook.find(
              (p) => p.productCode.toUpperCase() === updated.productCode.toUpperCase()
            );
          if (art) {
            const formulas = buildArtworkFormulas({
              productCode: updated.productCode,
              color: updated.color || 'STD',
              sizeMark: updated.sizeMark || 'STD',
              barcodeNo: updated.barcodeNo || 'NO-BC',
              width: Number(pb?.width || art.width || 0),
              length: Number(pb?.length || art.length || 0),
              labelType: art.labelType,
              foldType: art.foldType,
            });
            updated.productCodeErp = formulas.productCodeErp;
            updated.description = formulas.technicalDescription;
          }
        }
        const disc = Math.max(0, Math.min(100, updated.discountPct || 0));
        updated.lineTotalUsd = updated.qty * updated.unitPriceUsd * (1 - disc / 100);
        return updated;
      })
    );
  };

  const removeLine = (lineId: string) => {
    setLines((prev) => prev.filter((l) => l.id !== lineId));
  };

  const handleChangeLineProduct = (lineId: string, nextArtId: string) => {
    const currentLine = lines.find((l) => l.id === lineId);
    if (!currentLine) return;

    if (!nextArtId) {
      setLines((prev) =>
        prev.map((l) =>
          l.id === lineId
            ? {
                ...l,
                artworkId: '',
                artworkCode: '',
                productCode: '',
                productCodeErp: '',
                productType: '',
                productSize: '',
                description: '',
                unitPriceUsd: 0,
                lineTotalUsd: 0,
              }
            : l
        )
      );
      return;
    }

    if (currentLine.artworkId === nextArtId) return;

    const art =
      buyerActiveArtworks.find((a) => a.id === nextArtId) ||
      state.artworks.find((a) => a.id === nextArtId);
    if (!art) return;

    const snap = buildPILineSnapshot({
      artwork: art,
      priceBook: state.priceBook,
      productOptions: state.productOptions,
      retailer,
      qty: currentLine.qty || 0,
      estDeliveryDate: estCompletionDate,
      actorName: currentUser.fullName,
      customerOrderRef: currentLine.customerOrderRef || '',
      color: currentLine.color || '',
      sizeMark: currentLine.sizeMark || '',
      barcodeNo: currentLine.barcodeNo || '',
    });

    if (!snap.ok || !snap.data) {
      notify(snap.error || 'Cannot switch to an inactive product.', 'error');
      return;
    }

    const disc = Math.max(0, Math.min(100, currentLine.discountPct || 0));
    const nextQty = currentLine.qty || 0;
    const nextUnitPrice =
      snap.data.unitPriceUsd > 0
        ? snap.data.unitPriceUsd
        : currentLine.unitPriceUsd > 0
        ? currentLine.unitPriceUsd
        : 0;
    const nextLine: CustomerPILine = {
      ...snap.data,
      id: currentLine.id,
      unitPriceUsd: nextUnitPrice,
      discountPct: currentLine.discountPct,
      lineTotalUsd: nextQty * nextUnitPrice * (1 - disc / 100),
    };

    setLines((prev) => prev.map((l) => (l.id === lineId ? nextLine : l)));
    notify(`Updated line product to ${art.productCode} ($${nextUnitPrice.toFixed(5)}).`, 'success');
  };

  const handleBulkAddRows = (requestedCount: number) => {
    const count = Math.max(1, Math.min(500, Math.floor(requestedCount || 0)));
    if (!Number.isFinite(count) || count <= 0) {
      notify('Enter a valid number of rows (1 to 500).', 'error');
      return;
    }

    const batchIdBase = Date.now();
    const created: CustomerPILine[] = [];
    for (let i = 0; i < count; i++) {
      created.push(createBlankPILine(batchIdBase, i));
    }

    setLines((prev) => [...prev, ...created]);
    setConfirmClearLines(false);
    notify(
      `Added ${created.length} new line item row(s). Select or type Product Code for each row.`,
      'success'
    );
  };

  const handleLineCellPaste = (
    e: React.ClipboardEvent,
    startRowIndex: number,
    startColKey: LineColKey
  ) => {
    const rawText = e.clipboardData.getData('text/plain');
    if (!rawText) return;
    const grid = parseClipboardTsvGrid(rawText);
    if (grid.length === 0) return;

    const maxCols = Math.max(...grid.map((r) => r.length));
    // Single-cell paste: handle Product Code direct paste matching, otherwise keep native browser input paste
    if (grid.length === 1 && maxCols <= 1) {
      if (startColKey !== 'productCode') return;
    }

    e.preventDefault();

    const headerCheck = detectHeaderColumns(grid[0]);
    const dataRows = headerCheck.isHeader ? grid.slice(1) : grid;
    if (dataRows.length === 0) return;

    const startColIdx = Math.max(0, lineColOrder.indexOf(startColKey));
    const columnMapping = headerCheck.isHeader
      ? headerCheck.mapping
      : Array.from({ length: maxCols }, (_, c) => lineColOrder[startColIdx + c] || 'ignore');

    const res = applyGridToPILines({
      grid: dataRows,
      columnMapping,
      existingLines: lines,
      startRowIndex,
      artworks: state.artworks,
      buyerActiveArtworks,
      priceBook: state.priceBook,
      productOptions: state.productOptions,
      retailer,
      estCompletionDate,
      actorName: currentUser.fullName,
      fallbackArtworkId: lastSelectedArtworkId,
      mode: lines.length === 0 ? 'replace' : 'merge-at-row',
    });

    if (!res.ok) {
      notify(res.error || 'Could not paste Excel cells.', 'error');
      return;
    }

    setLines(res.lines);
    if (!retailer && res.detectedRetailer) {
      setRetailer(res.detectedRetailer);
    }

    const parts: string[] = [];
    if (res.updatedCount > 0) parts.push(`${res.updatedCount} row(s) updated`);
    if (res.addedCount > 0) parts.push(`${res.addedCount} new row(s) added`);
    notify(
      `Pasted from Excel: ${parts.join(', ')}${
        res.unmatchedProductCodes.length > 0
          ? ` (Unmatched codes: ${res.unmatchedProductCodes.join(', ')})`
          : ''
      }.`,
      res.unmatchedProductCodes.length > 0 ? 'warning' : 'success'
    );
  };

  const totals = useMemo(() => {
    const grandTotalQty = lines.reduce((s, l) => s + (l.qty || 0), 0);
    const linesTotalAmountUsd = lines.reduce((s, l) => s + (l.lineTotalUsd || 0), 0);
    const doc = Number(documentCost) || 0;
    const transport = Number(transportCost) || 0;
    const freight = Number(freightCost) || 0;
    const totalAdditionalCosts = doc + transport + freight;
    const grandTotalAmountUsd = linesTotalAmountUsd + totalAdditionalCosts;
    const totalEstimatedCostUsd = lines.reduce(
      (s, l) => s + (l.qty || 0) * (l.purchasePriceUsd || 0),
      0
    );
    const totalNetWeightKgs = lines.reduce(
      (s, l) => s + ((l.qty || 0) * (l.unitWeightGrams || 0)) / 1000,
      0
    );
    const amountInWords = numberToEnglishWords(grandTotalAmountUsd);
    return {
      grandTotalQty,
      grandTotalAmountUsd,
      totalEstimatedCostUsd,
      totalNetWeightKgs,
      amountInWords,
    };
  }, [lines, documentCost, transportCost, freightCost]);

  const resetForm = (nextList = state.customerPIs) => {
    setEditingId(null);
    setPiNumber(getNextPINumber(nextList));
    setPiDate(getTodayLocalIsoDate());
    setCustomerName('');
    setDeliveryToName('');
    setRetailer('');
    setCustomerOrderRef('');
    setPaymentTerms('');
    setShippingTerm('');
    setShippingMode('');
    setEstCompletionDate('');
    setLeadTimeDays('');
    setGlobalDiscountUsd('');
    setSalesperson('');
    setDocumentCost('');
    setTransportCost('');
    setFreightCost('');
    setShowCosts(false);
    setStatus('Draft');
    setRemarks('');
    setEditChangeReason('');
    setLines([]);
    setLastSelectedArtworkId('');
    setArtworkSearch('');
  };

  const handleInvoiceToChange = (nextName: string) => {
    if (nextName === '__ADD_NEW__') {
      handleOpenNewCustomerModal('invoice');
      return;
    }
    setCustomerName(nextName);
    if (!deliveryToName || deliveryToName === customerName) {
      setDeliveryToName(nextName);
    }
  };

  const handleOpenNewCustomerModal = (target: 'invoice' | 'delivery' = 'invoice') => {
    if (!can('Create')) {
      notify('Current user role lacks permission to create customers.', 'error');
      return;
    }
    setCustomerModalTarget(target);
    setEditingCustomerId(null);
    setConfirmDeleteCustomer(false);
    setCustForm(EMPTY_CUSTOMER_FORM);
    setCustomerModalOpen(true);
  };

  const handleOpenEditCustomerModal = (
    target: 'invoice' | 'delivery' = 'invoice',
    customerToEdit?: CustomerMaster
  ) => {
    const record = customerToEdit || (target === 'delivery' ? selectedDeliveryCustomer : selectedCustomer);
    if (!record) return;
    setCustomerModalTarget(target);
    setEditingCustomerId(record.id);
    setConfirmDeleteCustomer(false);
    setCustForm({
      name: record.name,
      billingAddress: record.billingAddress,
      deliveryAddress: record.deliveryAddress,
      city: record.city,
      contactPerson: record.contactPerson,
      phone: record.phone,
      email: record.email,
      tinNo: record.tinNo,
      binNo: record.binNo,
      paymentTerms: record.paymentTerms,
      creditLimitUsd: record.creditLimitUsd,
      currency: record.currency,
      status: record.status,
      remarks: record.remarks || '',
    });
    setCustomerModalOpen(true);
  };

  const handleCloseCustomerModal = () => {
    setCustomerModalOpen(false);
    setEditingCustomerId(null);
    setConfirmDeleteCustomer(false);
  };

  const handleSaveCustomerModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingCustomerId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save customers.', 'error');
      return;
    }
    const trimmedName = custForm.name.trim();
    if (!trimmedName) {
      notify('Customer Name is required.', 'error');
      return;
    }
    const duplicate = state.settings.customers.find(
      (c) => c.id !== editingCustomerId && c.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      notify(`Customer "${duplicate.name}" already exists (${duplicate.customerCode}).`, 'error');
      return;
    }

    const existing = state.settings.customers.find((c) => c.id === editingCustomerId);
    const payload: CustomerMaster = {
      ...custForm,
      name: trimmedName,
      billingAddress: custForm.billingAddress.trim(),
      deliveryAddress: custForm.deliveryAddress.trim(),
      city: custForm.city.trim(),
      contactPerson: custForm.contactPerson.trim(),
      phone: custForm.phone.trim(),
      email: custForm.email.trim(),
      tinNo: custForm.tinNo.trim(),
      binNo: custForm.binNo.trim(),
      paymentTerms: custForm.paymentTerms.trim(),
      remarks: (custForm.remarks || '').trim(),
      id: editingCustomerId || `cus-${Date.now()}`,
      customerCode: existing?.customerCode || nextCustomerCode,
    };

    upsertCustomerMaster(payload);
    if (customerModalTarget === 'delivery') {
      setDeliveryToName(payload.name);
      if (existing && customerName === existing.name) {
        setCustomerName(payload.name);
      }
    } else {
      setCustomerName(payload.name);
      if (!deliveryToName || (existing && deliveryToName === existing.name)) {
        setDeliveryToName(payload.name);
      }
    }
    notify(
      editingCustomerId
        ? `Updated customer ${payload.name} (${payload.customerCode}).`
        : `Created and selected customer ${payload.name} (${payload.customerCode}).`,
      'success'
    );
    handleCloseCustomerModal();
  };

  const handleDeleteCustomerModal = () => {
    if (!editingCustomerId) return;
    if (!can('Delete Draft')) {
      notify('Only authorized roles can delete master customer records.', 'error');
      return;
    }
    const target = state.settings.customers.find((c) => c.id === editingCustomerId);
    if (!target) return;

    const hasPI = state.customerPIs.some((p) => p.customerName === target.name);
    const hasChallan = state.deliveryChallans.some((c) => c.customerName === target.name);
    const hasInvoice = (state.customerInvoices || []).some(
      (inv) => inv.customerName === target.name
    );
    if (hasPI || hasChallan || hasInvoice) {
      notify(
        `Cannot delete ${target.name}: linked PI, Challan, or Invoice records exist. Set status to Inactive instead.`,
        'error'
      );
      setConfirmDeleteCustomer(false);
      return;
    }

    deleteCustomerMaster(target.id);
    if (customerName === target.name) {
      setCustomerName('');
    }
    if (deliveryToName === target.name) {
      setDeliveryToName('');
    }
    notify(`Deleted customer ${target.name}.`, 'info');
    handleCloseCustomerModal();
  };

  const handleSavePI = (e?: React.FormEvent, targetStatus?: 'Draft' | 'Approved') => {
    if (e) e.preventDefault();
    if (!can(editingId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save Proforma Invoices.', 'error');
      return;
    }
    if (targetStatus === 'Approved' && !can('Approve')) {
      notify('Current user role lacks Approve permission for Proforma Invoices.', 'error');
      return;
    }
    const missingFieldLabel = validateMandatoryDomFields(piFormRef.current);
    if (missingFieldLabel) {
      notify(`"${missingFieldLabel}" is mandatory (*). Please enter a value before saving.`, 'error');
      return;
    }
    const piNumberRule = getFieldRule(state.settings, 'customer-pi:header:piNumber', true);
    const invoiceToRule = getFieldRule(state.settings, 'customer-pi:header:invoiceTo', true);
    if (
      (piNumberRule.mandatory && !piNumberRule.hidden && !piNumber.trim()) ||
      (invoiceToRule.mandatory && !invoiceToRule.hidden && !customerName) ||
      !retailer
    ) {
      notify('PI Number, Invoice To, and Retailer / Buyer are required.', 'error');
      return;
    }
    if (lines.length === 0) {
      notify('Add at least one active product line from Product Master.', 'error');
      return;
    }
    const unselectedLineIndex = lines.findIndex((l) => !l.productCode?.trim() || !l.artworkId);
    if (unselectedLineIndex !== -1) {
      notify(`Please select a Product Code for Line #${unselectedLineIndex + 1}.`, 'error');
      return;
    }
    if (lines.some((l) => !Number.isFinite(l.qty) || l.qty <= 0)) {
      notify('Enter a valid QTY (greater than 0) for every line item.', 'error');
      return;
    }

    const effectivePiDate = piDate || getTodayLocalIsoDate();
    const nowIso = new Date().toISOString();
    const existing = editingId ? state.customerPIs.find((p) => p.id === editingId) : undefined;
    const existingLock = existing ? piLockMap.get(existing.id) : undefined;

    // Enforce lifecycle guardrails before building payload
    if (existing && existingLock) {
      if (existingLock.hardLocked) {
        notify(existingLock.reasonText, 'error');
        return;
      }
      if (existingLock.hasActivePO && existingLock.level !== 'PO_REVISION_APPROVED') {
        notify(existingLock.reasonText, 'error');
        if (existingLock.canRequestRevision) {
          setRevRequestPiId(existing.id);
        }
        return;
      }
    }

    const resolvedStatus: PIStatus = targetStatus ?? (existing ? status : 'Draft');
    const derivedLineOrderRefs = Array.from(
      new Set(lines.map((l) => (l.customerOrderRef || '').trim()).filter(Boolean))
    ).join(', ');

    const deliveryTarget = selectedDeliveryCustomer || selectedCustomer;
    const resolvedDeliveryAddress = selectedDeliveryCustomer
      ? selectedDeliveryCustomer.deliveryAddress ||
        selectedDeliveryCustomer.billingAddress ||
        selectedDeliveryCustomer.name
      : deliveryToName.trim() ||
        selectedCustomer?.deliveryAddress ||
        selectedCustomer?.billingAddress ||
        '';

    const candidatePi: CustomerPI = {
      id: editingId || `pi-${Date.now()}`,
      piNumber: piNumber.trim(),
      piDate: effectivePiDate,
      customerName,
      deliveryToName: deliveryTarget?.name || deliveryToName.trim() || customerName,
      customerAddress: selectedCustomer?.billingAddress || '',
      customerDeliveryAddress: resolvedDeliveryAddress,
      customerBin: selectedCustomer?.binNo || '',
      retailer,
      customerOrderRef: customerOrderRef.trim() || derivedLineOrderRefs,
      currency: 'USD',
      paymentTerms,
      shippingTerm,
      shippingMode,
      leadTimeDays: leadTimeDays === '' ? undefined : Number(leadTimeDays),
      globalDiscountUsd: globalDiscountUsd === '' ? undefined : Number(globalDiscountUsd),
      estCompletionDate,
      salesperson: salesperson.trim(),
      documentCost: documentCost === '' ? undefined : Number(documentCost),
      transportCost: transportCost === '' ? undefined : Number(transportCost),
      freightCost: freightCost === '' ? undefined : Number(freightCost),
      status: resolvedStatus,
      revisionNo: existing?.revisionNo || 1,
      revisions: existing?.revisions || [],
      approvalHistory: existing?.approvalHistory || [],
      approvedBy:
        resolvedStatus === 'Approved' ? currentUser.fullName : existing?.approvedBy,
      approvedAt:
        resolvedStatus === 'Approved' ? effectivePiDate : existing?.approvedAt,
      createdBy: existing?.createdBy || currentUser.fullName,
      lines,
      grandTotalQty: totals.grandTotalQty,
      grandTotalAmountUsd: totals.grandTotalAmountUsd,
      totalNetWeightKgs: totals.totalNetWeightKgs,
      amountInWords: totals.amountInWords,
      remarks: remarks.trim(),
      createdAt: existing?.createdAt || nowIso,
    };

    const isPoApprovedRevision = existingLock?.level === 'PO_REVISION_APPROVED';
    let nextRevisionNo = existing?.revisionNo || 1;
    let nextRevisions = [...(existing?.revisions || [])];
    let nextApprovalHistory: ApprovalHistoryEntry[] = [...(existing?.approvalHistory || [])];
    let auditAction = existing ? 'EDIT_PI' : 'CREATE_PI';
    let auditDetails = `${candidatePi.customerName} · ${formatCurrencyUsd(
      candidatePi.grandTotalAmountUsd
    )} · ${lines.length} line(s) (${resolvedStatus})`;

    if (existing) {
      const diff = computePiChangeDiff(existing, candidatePi);
      if (!diff.hasChanges && !isPoApprovedRevision) {
        notify('No changes detected on this Proforma Invoice.', 'info');
        return;
      }

      const shouldBumpRevision =
        isPoApprovedRevision ||
        (diff.hasCommercialChanges && existing.status !== 'Draft');

      nextRevisionNo = shouldBumpRevision
        ? (existing.revisionNo || 1) + 1
        : existing.revisionNo || 1;

      const reasonNote = editChangeReason.trim();
      const approverTag = isPoApprovedRevision
        ? `Approved by ${existingLock?.revisionGate.approvedBy || 'Approver'}`
        : '';
      const prefixParts = [
        `Rev ${nextRevisionNo}`,
        approverTag,
        reasonNote ? `Note: ${reasonNote}` : '',
      ].filter(Boolean);
      const compactMsg = `${prefixParts.join(' · ')} | ${diff.compactSummary}`.slice(0, 495);

      if (shouldBumpRevision || diff.hasCommercialChanges) {
        nextRevisions = [
          ...nextRevisions,
          {
            revisionNo: nextRevisionNo,
            date: nowIso,
            changedBy: currentUser.fullName,
            summary: compactMsg,
            previousAmountUsd: existing.grandTotalAmountUsd,
          },
        ];
      }

      const historyStatusLabel = isPoApprovedRevision
        ? 'Revision Saved'
        : targetStatus && targetStatus !== existing.status
        ? resolvedStatus
        : 'Edited';
      const historyTag = isPoApprovedRevision ? '[REV_SAVED]' : '[PI_EDIT]';

      nextApprovalHistory = [
        {
          id: `ah-pi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          date: nowIso,
          userName: currentUser.fullName,
          userRole: currentUser.role,
          previousStatus: existing.status,
          newStatus: historyStatusLabel,
          remarks: `${historyTag} ${compactMsg}`.slice(0, 495),
        },
        ...nextApprovalHistory,
      ];

      auditAction = isPoApprovedRevision
        ? 'REVISE_PI_APPROVED'
        : shouldBumpRevision
        ? 'REVISE_PI'
        : 'EDIT_PI';
      auditDetails = `${prefixParts.join(' · ')} || ${diff.fullDetails}`;
    } else {
      nextApprovalHistory = [
        {
          id: `ah-pi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          date: nowIso,
          userName: currentUser.fullName,
          userRole: currentUser.role,
          previousStatus: 'New',
          newStatus: resolvedStatus,
          remarks: `PI created as ${resolvedStatus} with ${lines.length} line(s) · Total ${formatNumber(
            totals.grandTotalQty
          )} Pcs / ${formatCurrencyUsd(totals.grandTotalAmountUsd)}`,
        },
      ];
    }

    const pi: CustomerPI = {
      ...candidatePi,
      revisionNo: nextRevisionNo,
      revisions: nextRevisions,
      approvalHistory: nextApprovalHistory,
    };

    const result = upsertCustomerPI(pi, { action: auditAction, details: auditDetails });
    if (!result.ok) {
      return;
    }

    const wasNewPi = !editingId;
    notify(
      editingId
        ? isPoApprovedRevision
          ? `Saved Approved Revision (Rev ${pi.revisionNo}) for ${pi.piNumber}. PI is now re-locked.`
          : `Updated PI ${pi.piNumber} (${pi.status}) · Rev ${pi.revisionNo} logged in History.`
        : `Saved PI ${pi.piNumber} as ${pi.status}`,
      'success'
    );
    resetForm([pi, ...state.customerPIs]);

    if (wasNewPi && loadPiShortMailConfig().autoOpenAfterSave) {
      setShortMailState({ pi, justCreated: true });
    }
  };

  const loadPiIntoEditor = (pi: CustomerPI, initialReason = '') => {
    setEditingId(pi.id);
    setPiNumber(pi.piNumber);
    setPiDate(pi.piDate);
    setCustomerName(pi.customerName);
    const matchedDeliveryCustomer = pi.deliveryToName
      ? state.settings.customers.find((c) => c.name === pi.deliveryToName)
      : state.settings.customers.find(
          (c) =>
            pi.customerDeliveryAddress &&
            (c.deliveryAddress === pi.customerDeliveryAddress ||
              c.billingAddress === pi.customerDeliveryAddress)
        );
    setDeliveryToName(
      pi.deliveryToName ||
        matchedDeliveryCustomer?.name ||
        pi.customerDeliveryAddress ||
        pi.customerName
    );
    setRetailer(pi.retailer);
    setCustomerOrderRef(pi.customerOrderRef);
    setPaymentTerms(pi.paymentTerms);
    setShippingTerm(pi.shippingTerm);
    setShippingMode(pi.shippingMode);
    setLeadTimeDays(pi.leadTimeDays ?? '');
    setGlobalDiscountUsd(pi.globalDiscountUsd ?? '');
    setEstCompletionDate(pi.estCompletionDate);
    setSalesperson(pi.salesperson);
    setDocumentCost(pi.documentCost ?? '');
    setTransportCost(pi.transportCost ?? '');
    setFreightCost(pi.freightCost ?? '');
    if ((pi.documentCost || 0) > 0 || (pi.transportCost || 0) > 0 || (pi.freightCost || 0) > 0) {
      setShowCosts(true);
    } else {
      setShowCosts(false);
    }
    setStatus(pi.status);
    setRemarks(pi.remarks || '');
    setEditChangeReason(initialReason);
    setLines(pi.lines);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditPI = (pi: CustomerPI) => {
    const lock = piLockMap.get(pi.id);
    if (lock?.hardLocked) {
      notify(lock.reasonText, 'error');
      return;
    }
    if (lock?.hasActivePO && lock.level !== 'PO_REVISION_APPROVED') {
      if (lock.level === 'PO_REVISION_PENDING') {
        if (currentUser.role === 'Super Admin') {
          setRevDecisionState({ piId: pi.id, mode: 'approve' });
        } else {
          notify(
            `Revision approval for ${pi.piNumber} is pending (requested by ${
              lock.revisionGate.requestedBy || 'User'
            }). Only Super Admin can approve before editing.`,
            'warning'
          );
        }
      } else {
        setRevRequestPiId(pi.id);
      }
      return;
    }

    loadPiIntoEditor(pi, lock?.revisionGate.requestReason || '');
  };

  const handleSubmitRevisionRequest = (pi: CustomerPI, reason: string) => {
    const lock = piLockMap.get(pi.id);
    if (lock?.hardLocked) {
      notify(lock.reasonText, 'error');
      setRevRequestPiId(null);
      return;
    }
    const nowIso = new Date().toISOString();
    const entry: ApprovalHistoryEntry = {
      id: `ah-pi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: nowIso,
      userName: currentUser.fullName,
      userRole: currentUser.role,
      previousStatus: pi.status,
      newStatus: 'Revision Requested',
      remarks: `[REV_REQ] ${reason}`.slice(0, 495),
    };

    const res = upsertCustomerPI(
      {
        ...pi,
        approvalHistory: [entry, ...(pi.approvalHistory || [])],
      },
      {
        action: 'PI_REVISION_REQUESTED',
        details: `Revision Approval requested for PO-linked PI ${pi.piNumber}: ${reason}`,
      }
    );

    setRevRequestPiId(null);
    if (res.ok) {
      notify(
        `Revision approval request submitted for ${pi.piNumber}. Only Super Admin can approve before changes can be saved.`,
        'info'
      );
    }
  };

  const handleConfirmRevisionDecision = (
    pi: CustomerPI,
    mode: 'approve' | 'reject',
    decisionRemarks: string
  ) => {
    if (currentUser.role !== 'Super Admin') {
      notify('Only Super Admin can approve or reject PI revision requests.', 'error');
      return;
    }
    const lock = piLockMap.get(pi.id);
    if (lock?.hardLocked) {
      notify(lock.reasonText, 'error');
      setRevDecisionState(null);
      return;
    }

    const nowIso = new Date().toISOString();
    const isApprove = mode === 'approve';
    const entry: ApprovalHistoryEntry = {
      id: `ah-pi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: nowIso,
      userName: currentUser.fullName,
      userRole: currentUser.role,
      previousStatus: 'Revision Requested',
      newStatus: isApprove ? 'Revision Approved' : 'Revision Rejected',
      remarks: (isApprove
        ? `[REV_APPROVED] ${decisionRemarks || 'Approved for one controlled revision'}`
        : `[REV_REJECTED] ${decisionRemarks || 'Revision request rejected'}`
      ).slice(0, 495),
    };

    const res = upsertCustomerPI(
      {
        ...pi,
        approvalHistory: [entry, ...(pi.approvalHistory || [])],
      },
      {
        action: isApprove ? 'PI_REVISION_APPROVED' : 'PI_REVISION_REJECTED',
        details: isApprove
          ? `Revision approved by ${currentUser.fullName} (${currentUser.role}) for ${pi.piNumber}. ${decisionRemarks}`
          : `Revision rejected by ${currentUser.fullName} (${currentUser.role}) for ${pi.piNumber}. ${decisionRemarks}`,
      }
    );

    setRevDecisionState(null);
    if (res.ok) {
      notify(
        isApprove
          ? `Revision approved for ${pi.piNumber}. You can now click "Edit Revision" to apply changes (PI will auto-lock after saving).`
          : `Revision request rejected for ${pi.piNumber}. PI remains locked.`,
        isApprove ? 'success' : 'warning'
      );
    }
  };

  const handleWorkflowTransition = (pi: CustomerPI, nextStatus: PIStatus, note?: string) => {
    if ((nextStatus === 'Approved' || nextStatus === 'Rejected') && !can('Approve')) {
      notify('Current user role lacks Approve/Reject permission for PIs.', 'error');
      return;
    }
    const lock = piLockMap.get(pi.id);
    if (nextStatus === 'Cancelled' && lock && !lock.canCancel) {
      notify(lock.reasonText, 'error');
      return;
    }

    const todayIso = getTodayLocalIsoDate();
    const nowIso = new Date().toISOString();
    const historyEntry: ApprovalHistoryEntry = {
      id: `ah-pi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: nowIso,
      userName: currentUser.fullName,
      userRole: currentUser.role,
      previousStatus: pi.status,
      newStatus: nextStatus,
      remarks: note || `Status changed from ${pi.status} to ${nextStatus}`,
    };

    const res = upsertCustomerPI(
      {
        ...pi,
        status: nextStatus,
        approvedBy: nextStatus === 'Approved' ? currentUser.fullName : pi.approvedBy,
        approvedAt: nextStatus === 'Approved' ? todayIso : pi.approvedAt,
        approvalHistory: [historyEntry, ...(pi.approvalHistory || [])],
      },
      {
        action: nextStatus === 'Cancelled' ? 'CANCEL_PI' : 'PI_STATUS_CHANGE',
        details: `[Status] Status: ${pi.status} -> ${nextStatus}${note ? ` (${note})` : ''}`,
      }
    );

    if (!res.ok) return;

    if (nextStatus === 'Approved') {
      notify(`PI ${pi.piNumber} Approved.`, 'success');
    } else {
      notify(
        `PI ${pi.piNumber} moved to ${nextStatus}.`,
        nextStatus === 'Rejected' || nextStatus === 'Cancelled' ? 'warning' : 'success'
      );
    }
  };

  const handleCreateRevision = (pi: CustomerPI) => {
    if (!can('Edit')) {
      notify('Permission denied.', 'error');
      return;
    }
    const lock = piLockMap.get(pi.id);
    if (lock?.hardLocked) {
      notify(lock.reasonText, 'error');
      return;
    }
    if (lock?.hasActivePO) {
      if (lock.level === 'PO_REVISION_APPROVED') {
        loadPiIntoEditor(pi, lock.revisionGate.requestReason || '');
        notify(
          `Loaded ${pi.piNumber} in Approved Revision mode. Save to record Rev ${(pi.revisionNo || 1) + 1}.`,
          'info'
        );
        return;
      }
      if (lock.level === 'PO_REVISION_PENDING') {
        if (currentUser.role === 'Super Admin') {
          setRevDecisionState({ piId: pi.id, mode: 'approve' });
        } else {
          notify('Only Super Admin can approve pending PI revision requests.', 'warning');
        }
        return;
      }
      setRevRequestPiId(pi.id);
      return;
    }

    loadPiIntoEditor(pi);
    notify(
      `Loaded ${pi.piNumber} for editing/revision — every field & line change will be saved to PI History.`,
      'info'
    );
  };

  const columns: DataColumn<CustomerPI>[] = [
    {
      key: 'piNumber',
      header: 'PI Number & Rev',
      sortValue: (r) => r.piNumber,
      render: (r) => {
        const lock = piLockMap.get(r.id);
        return (
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-tabular font-bold text-[#9E1B32]">{r.piNumber}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[10px] font-bold text-[#334155]">
                Rev {r.revisionNo || 1}
              </span>
              {lock?.hardLocked && (
                <span
                  title={lock.reasonText}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[10px] font-bold text-[#B91C1C]"
                >
                  <Lock className="h-2.5 w-2.5" />
                  {lock.hasDelivery ? 'Delivered' : 'Goods Recv.'}
                </span>
              )}
              {!lock?.hardLocked && lock?.hasActivePO && (
                <span
                  title={lock.reasonText}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                    lock.level === 'PO_REVISION_APPROVED'
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                      : lock.level === 'PO_REVISION_PENDING'
                      ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                      : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                  }`}
                >
                  {lock.level === 'PO_REVISION_APPROVED' ? (
                    <Unlock className="h-2.5 w-2.5" />
                  ) : (
                    <ShieldAlert className="h-2.5 w-2.5" />
                  )}
                  {lock.level === 'PO_REVISION_APPROVED'
                    ? 'Rev Approved'
                    : lock.level === 'PO_REVISION_PENDING'
                    ? 'Rev Pending'
                    : 'PO Locked'}
                </span>
              )}
            </div>
            <ExpandableClampText
              text={`${formatDate(r.piDate)} · Ref: ${r.customerOrderRef || '—'}`}
              maxLines={2}
              className="text-[11px] text-[#64748B]"
            />
          </div>
        );
      },
    },
    {
      key: 'customer',
      header: 'Invoice To / Retailer',
      sortValue: (r) => r.customerName,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.customerName}</p>
          {r.deliveryToName && r.deliveryToName !== r.customerName && (
            <p className="text-[11px] text-[#047857] font-medium">
              Deliver To: {r.deliveryToName}
            </p>
          )}
          <p className="text-[11px] text-[#64748B]">
            <span className="font-bold text-[#334155]">{r.retailer}</span> · {r.lines.length}{' '}
            SKU(s)
          </p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Total Qty (Pcs)',
      align: 'right',
      sortValue: (r) => r.grandTotalQty,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#0F172A]">
            {formatNumber(r.grandTotalQty)}
          </p>
          <p className="text-[11px] text-[#64748B] tabular-nums">
            {r.totalNetWeightKgs.toFixed(2)} Kgs
          </p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount (USD)',
      align: 'right',
      sortValue: (r) => r.grandTotalAmountUsd,
      render: (r) => (
        <span className="font-mono-tabular font-bold text-[#065F46]">
          {formatCurrencyUsd(r.grandTotalAmountUsd)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Workflow & Control',
      sortValue: (r) => r.status,
      render: (r) => {
        const lock = piLockMap.get(r.id);
        const canApproveRow = ['Draft', 'Open', 'Submitted', 'Under Approval'].includes(r.status);
        return (
          <div className="space-y-1">
            <StatusBadge label={r.status} tone={getToneForStatus(r.status)} />
            {lock && lock.level !== 'UNLOCKED' && (
              <p
                className={`text-[10px] font-semibold leading-tight ${
                  lock.hardLocked
                    ? 'text-[#B91C1C]'
                    : lock.level === 'PO_REVISION_APPROVED'
                    ? 'text-[#047857]'
                    : lock.level === 'PO_REVISION_PENDING'
                    ? 'text-[#1D4ED8]'
                    : 'text-[#B45309]'
                }`}
                title={lock.reasonText}
              >
                {lock.badgeLabel}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {canApproveRow && can('Approve') && (
                <button
                  type="button"
                  onClick={() => handleWorkflowTransition(r, 'Approved')}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#059669] hover:underline"
                >
                  <Check className="h-3 w-3" />
                  Approve
                </button>
              )}
              {(r.status === 'Submitted' || r.status === 'Under Approval') && can('Approve') && (
                <button
                  type="button"
                  onClick={() => handleWorkflowTransition(r, 'Rejected', 'Rejected on review')}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#B91C1C] hover:underline"
                >
                  <X className="h-3 w-3" />
                  Reject
                </button>
              )}
              {lock?.level === 'PO_REVISION_PENDING' && currentUser.role === 'Super Admin' && (
                <>
                  <button
                    type="button"
                    onClick={() => setRevDecisionState({ piId: r.id, mode: 'approve' })}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#047857] hover:underline"
                  >
                    <Unlock className="h-3 w-3" />
                    Approve Rev
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevDecisionState({ piId: r.id, mode: 'reject' })}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#B91C1C] hover:underline"
                  >
                    <X className="h-3 w-3" />
                    Reject Rev
                  </button>
                </>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => {
        const lock = piLockMap.get(r.id);
        const historyCount = buildUnifiedPiHistory(r, state.auditLogs).length;
        const isHardLocked = Boolean(lock?.hardLocked);
        const isPoLocked = Boolean(lock?.hasActivePO && lock?.level === 'PO_APPROVAL_REQUIRED');
        const isRevPending = lock?.level === 'PO_REVISION_PENDING';
        const isRevApproved = lock?.level === 'PO_REVISION_APPROVED';

        const mailLog = piMailLogs[r.id];
        const sentCount =
          (mailLog?.customerSentAt ? 1 : 0) + (mailLog?.factorySentAt ? 1 : 0);

        return (
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <button
              type="button"
              onClick={() => setShortMailState({ pi: r, justCreated: false })}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                sentCount === 2
                  ? 'bg-[#059669] text-white hover:bg-[#047857]'
                  : sentCount === 1
                  ? 'bg-[#D97706] text-white hover:bg-[#B45309]'
                  : 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
              }`}
              title={
                sentCount === 2
                  ? 'Short Mail sent to both Customer & Factory Operations (click to view/resend)'
                  : sentCount === 1
                  ? '1 of 2 Short Mails sent (click to send remaining Customer / Factory Ops mail)'
                  : 'Send Short Mail to Customer & Factory Operations'
              }
            >
              <Mail className="h-3 w-3" />
              <span>{sentCount === 2 ? 'Mailed ✓' : sentCount === 1 ? 'Mail (1/2)' : 'Mail'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintingPI(r)}
              className="inline-flex items-center gap-1 rounded-md bg-[#9E1B32] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#7D1527]"
              title="Preview & Print PI (A4)"
            >
              <Printer className="h-3 w-3" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => generateCustomerPiPdf(r, state.settings)}
              className="inline-flex items-center gap-1 rounded-md bg-[#1E293B] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#0F172A]"
              title="Download PI PDF (A4)"
            >
              <Download className="h-3 w-3" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryPiId(r.id)}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
              title="View Complete PI Change & Revision History (Who, When, What Changed)"
            >
              <History className="h-3 w-3 text-[#9E1B32]" />
              <span>History</span>
              {historyCount > 0 && (
                <span className="px-1 rounded bg-[#F1F5F9] text-[10px] font-mono-tabular font-bold text-[#0F172A]">
                  {historyCount}
                </span>
              )}
            </button>

            {isHardLocked ? (
              <button
                type="button"
                onClick={() => notify(lock?.reasonText || 'PI is permanently locked.', 'error')}
                className="inline-flex items-center gap-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] font-semibold text-[#B91C1C] cursor-not-allowed"
                title={lock?.reasonText}
              >
                <Lock className="h-3 w-3" />
                <span>Locked</span>
              </button>
            ) : isPoLocked ? (
              <button
                type="button"
                onClick={() => setRevRequestPiId(r.id)}
                className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-1 text-[11px] font-semibold text-[#B45309] hover:bg-[#FEF3C7]"
                title={lock?.reasonText}
              >
                <ShieldAlert className="h-3 w-3" />
                <span>Req. Revision</span>
              </button>
            ) : isRevPending ? (
              <button
                type="button"
                onClick={() => handleEditPI(r)}
                className="inline-flex items-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
                title={lock?.reasonText}
              >
                <ShieldCheck className="h-3 w-3" />
                <span>{currentUser.role === 'Super Admin' ? 'Review Rev' : 'Super Admin Req.'}</span>
              </button>
            ) : isRevApproved ? (
              <button
                type="button"
                onClick={() => handleEditPI(r)}
                className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46]"
                title={lock?.reasonText}
              >
                <Unlock className="h-3 w-3" />
                <span>Edit Rev</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleCreateRevision(r)}
                  className="p-1.5 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
                  title="Revise PI (Records full change history)"
                >
                  <CopyPlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleEditPI(r)}
                  className="rounded-md border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Edit
                </button>
              </>
            )}

            {r.status !== 'Cancelled' && r.status !== 'Completed' && (
              <button
                type="button"
                onClick={() => {
                  if (lock && !lock.canCancel) {
                    notify(lock.reasonText, 'error');
                    return;
                  }
                  handleWorkflowTransition(r, 'Cancelled', 'Cancelled by user');
                }}
                className={`p-1 rounded-md border ${
                  lock && !lock.canCancel
                    ? 'border-[#E2E8F0] text-[#94A3B8] bg-[#F8FAFC] cursor-not-allowed'
                    : 'border-[#FDE68A] text-[#B45309] hover:bg-[#FFFBEB]'
                }`}
                title={lock && !lock.canCancel ? lock.reasonText : 'Cancel PI'}
              >
                <Ban className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!can('Delete Draft')) {
                  notify('Only authorized roles can delete PIs.', 'error');
                  return;
                }
                if (lock && !lock.canDelete) {
                  notify(lock.reasonText, 'error');
                  return;
                }
                const res = deleteCustomerPI(r.id);
                if (res.ok) {
                  notify(`Deleted PI ${r.piNumber}`, 'info');
                }
              }}
              className={`p-1 rounded-md border ${
                lock && !lock.canDelete
                  ? 'border-[#E2E8F0] text-[#94A3B8] bg-[#F8FAFC] cursor-not-allowed'
                  : 'border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]'
              }`}
              title={lock && !lock.canDelete ? lock.reasonText : 'Delete PI'}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  const orderedRegisterColumns = useMemo(
    () =>
      registerColOrder
        .map((k) => columns.find((c) => c.key === k))
        .filter((c): c is DataColumn<CustomerPI> => Boolean(c)),
    [columns, registerColOrder]
  );

  const inputCls =
    'w-full min-w-0 h-8 px-2 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors';
  const tableInputBase =
    'h-8 px-2 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors';
  const labelCls = 'block text-[11px] font-semibold text-[#334155] truncate';

  const renderHeaderField = (key: HeaderFieldKey, index: number) => {
    const canMoveLeft = index > 0;
    const canMoveRight = index < headerFieldOrder.length - 1;
    const isDropTarget = dragHeaderKey !== null && dragOverHeaderKey === key && dragHeaderKey !== key;

    const colSpanCls = 'col-span-1 min-w-0 w-full';
    let labelText = '';
    let extraLabelActions: React.ReactNode = null;
    let control: React.ReactNode = null;

    switch (key) {
      case 'piNumber':
        labelText = 'PI Number (Auto) *';
        control = (
          <input
            type="text"
            value={piNumber}
            onChange={(e) => setPiNumber(e.target.value)}
            className={`${inputCls} font-mono-tabular font-bold`}
          />
        );
        break;
      case 'piDate':
        labelText = 'PI Date';
        control = (
          <DateInput
            value={piDate}
            onChange={setPiDate}
            className={inputCls}
          />
        );
        break;
      case 'invoiceTo':
        labelText = 'Invoice To *';
        extraLabelActions = (
          <div className="inline-flex items-center gap-2 shrink-0">
            {selectedCustomer && (
              <button
                type="button"
                onClick={() => handleOpenEditCustomerModal('invoice')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#334155] hover:text-[#9E1B32] hover:underline whitespace-nowrap"
                title={`Edit or Delete ${selectedCustomer.name}`}
              >
                <Edit3 className="h-3 w-3" />
                <span>Edit</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenNewCustomerModal('invoice')}
              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
              title="Add New Customer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        );
        control = (
          <select
            value={customerName}
            onChange={(e) => handleInvoiceToChange(e.target.value)}
            className={inputCls}
            title={customerName}
          >
            <option value="" />
            <option value="__ADD_NEW__">+ Add New Customer...</option>
            {state.settings.customers.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
            {customerName && !state.settings.customers.some((c) => c.name === customerName) && (
              <option value={customerName}>{customerName}</option>
            )}
          </select>
        );
        break;
      case 'deliveryTo':
        labelText = 'Delivery To';
        extraLabelActions = (
          <div className="inline-flex items-center gap-2 shrink-0">
            {selectedDeliveryCustomer && (
              <button
                type="button"
                onClick={() => handleOpenEditCustomerModal('delivery')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#334155] hover:text-[#9E1B32] hover:underline whitespace-nowrap"
                title={`Edit or Delete ${selectedDeliveryCustomer.name}`}
              >
                <Edit3 className="h-3 w-3" />
                <span>Edit</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenNewCustomerModal('delivery')}
              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
              title="Add New Delivery Party / Address"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        );
        control = (
          <select
            value={deliveryToName}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__ADD_NEW__') {
                handleOpenNewCustomerModal('delivery');
                return;
              }
              setDeliveryToName(val);
            }}
            className={inputCls}
            title={
              selectedDeliveryCustomer
                ? `${selectedDeliveryCustomer.name}${
                    selectedDeliveryCustomer.deliveryAddress || selectedDeliveryCustomer.billingAddress
                      ? ` — ${selectedDeliveryCustomer.deliveryAddress || selectedDeliveryCustomer.billingAddress}`
                      : ''
                  }`
                : deliveryToName
            }
          >
            <option value="" />
            <option value="__ADD_NEW__">+ Add New Delivery Party...</option>
            {state.settings.customers.map((c) => {
              const addr = c.deliveryAddress || c.billingAddress;
              return (
                <option key={c.id} value={c.name}>
                  {addr ? `${c.name} — ${addr}` : c.name}
                </option>
              );
            })}
            {deliveryToName &&
              !state.settings.customers.some((c) => c.name === deliveryToName) && (
                <option value={deliveryToName}>{deliveryToName}</option>
              )}
          </select>
        );
        break;
      case 'paymentTerms': {
        labelText = 'Payment Terms';
        extraLabelActions = (
          <button
            type="button"
            onClick={() => handleOpenNewOptionModal('Payment Term')}
            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
            title="Add New Payment Term"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        );
        const dbOptions = state.productOptions.filter(
          (o) => o.category === 'Payment Term' && o.status === 'Active'
        );
        control = (
          <select
            value={paymentTerms}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__ADD_NEW__') {
                handleOpenNewOptionModal('Payment Term');
                return;
              }
              setPaymentTerms(val);
            }}
            className={inputCls}
          >
            <option value="" />
            <option value="__ADD_NEW__">+ Add New Payment Term...</option>
            {dbOptions.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name}
              </option>
            ))}
            {paymentTerms && !dbOptions.some((o) => o.name === paymentTerms) && (
              <option value={paymentTerms}>{paymentTerms}</option>
            )}
          </select>
        );
        break;
      }
      case 'shippingTerm': {
        labelText = 'Shipping Term';
        extraLabelActions = (
          <button
            type="button"
            onClick={() => handleOpenNewOptionModal('Shipping Term')}
            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
            title="Add New Shipping Term"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        );
        const dbOptions = state.productOptions.filter(
          (o) => o.category === 'Shipping Term' && o.status === 'Active'
        );
        control = (
          <select
            value={shippingTerm}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__ADD_NEW__') {
                handleOpenNewOptionModal('Shipping Term');
                return;
              }
              setShippingTerm(val);
            }}
            className={inputCls}
          >
            <option value="" />
            <option value="__ADD_NEW__">+ Add New Shipping Term...</option>
            {dbOptions.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name}
              </option>
            ))}
            {shippingTerm && !dbOptions.some((o) => o.name === shippingTerm) && (
              <option value={shippingTerm}>{shippingTerm}</option>
            )}
          </select>
        );
        break;
      }
      case 'shippingMode': {
        labelText = 'Shipping Mode';
        extraLabelActions = (
          <button
            type="button"
            onClick={() => handleOpenNewOptionModal('Shipping Mode')}
            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
            title="Add New Shipping Mode"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        );
        const dbOptions = state.productOptions.filter(
          (o) => o.category === 'Shipping Mode' && o.status === 'Active'
        );
        control = (
          <select
            value={shippingMode}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__ADD_NEW__') {
                handleOpenNewOptionModal('Shipping Mode');
                return;
              }
              setShippingMode(val);
            }}
            className={inputCls}
          >
            <option value="" />
            <option value="__ADD_NEW__">+ Add New Shipping Mode...</option>
            {dbOptions.map((o) => (
              <option key={o.id} value={o.name}>
                {o.name}
              </option>
            ))}
            {shippingMode && !dbOptions.some((o) => o.name === shippingMode) && (
              <option value={shippingMode}>{shippingMode}</option>
            )}
          </select>
        );
        break;
      }
      case 'leadTimeDays':
        labelText = 'Lead Time (Days)';
        control = (
          <input
            type="number"
            min={0}
            step={1}
            value={leadTimeDays}
            onChange={(e) => handleLeadTimeChange(e.target.value)}
            className={`${inputCls} font-mono-tabular`}
          />
        );
        break;
      case 'estCompletion':
        labelText = 'Est. Completion';
        control = (
          <DateInput
            value={estCompletionDate}
            onChange={setEstCompletionDate}
            className={inputCls}
          />
        );
        break;
      case 'salesperson':
        labelText = 'Salesperson';
        control = (
          <input
            type="text"
            value={salesperson}
            onChange={(e) => setSalesperson(e.target.value)}
            className={inputCls}
          />
        );
        break;
    }

    const fieldKey = `customer-pi:header:${key}`;
    const defaultMandatory = /\*\s*$/.test(labelText.trim());
    const rule = getFieldRule(state.settings, fieldKey, defaultMandatory);
    const cleanLabel = stripTrailingAsterisk(labelText);

    if (rule.hidden && !isFieldRulesActive) {
      return null;
    }

    const isLocked = rule.readOnly && !isFieldRulesActive;

    return (
      <div
        key={key}
        data-field-key={fieldKey}
        data-field-label={cleanLabel}
        data-field-mandatory={rule.mandatory && !rule.hidden && !rule.readOnly ? 'true' : undefined}
        data-field-readonly={isLocked ? 'true' : undefined}
        onDragOver={(e) => {
          if (!dragHeaderKey) return;
          e.preventDefault();
          if (dragOverHeaderKey !== key) setDragOverHeaderKey(key);
        }}
        onDrop={(e) => {
          if (!dragHeaderKey) return;
          e.preventDefault();
          if (dragHeaderKey !== key) {
            setHeaderFieldOrder((prev) => reorderItems(prev, dragHeaderKey, key));
          }
          setDragHeaderKey(null);
          setDragOverHeaderKey(null);
        }}
        className={`min-w-0 ${colSpanCls} transition-all ${
          isFieldRulesActive
            ? rule.hidden
              ? 'rounded-md border border-dashed border-[#EF4444]/60 bg-[#FEF2F2]/70 p-1.5 opacity-75'
              : 'rounded-md border border-dashed border-[#3B82F6]/60 bg-[#EFF6FF]/40 p-1.5'
            : arrangeMode
            ? 'rounded-md border border-dashed border-[#9E1B32]/40 bg-white/80 p-1.5'
            : ''
        } ${isDropTarget ? 'ring-2 ring-[#9E1B32] bg-[#FFF1F2]/70 rounded-md' : ''}`}
      >
        <div
          draggable
          onDragStart={(e) => {
            setDragHeaderKey(key);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', key);
          }}
          onDragEnd={() => {
            setDragHeaderKey(null);
            setDragOverHeaderKey(null);
          }}
          title="Drag label to rearrange field position"
          className="flex items-center justify-between gap-1.5 mb-0.5 cursor-grab active:cursor-grabbing select-none"
        >
          <div className="flex items-center gap-1 min-w-0">
            <GripVertical
              className={`h-3 w-3 shrink-0 transition-opacity ${
                arrangeMode ? 'text-[#9E1B32] opacity-90' : 'text-[#94A3B8] opacity-50 hover:opacity-100'
              }`}
            />
            <label className={`${labelCls} cursor-grab`}>
              {cleanLabel}
              {rule.mandatory && !rule.hidden && (
                <span className="text-[#DC2626] font-extrabold ml-0.5">*</span>
              )}
            </label>
            {isLocked && (
              <span
                title="Locked by Admin (View Only)"
                className="inline-flex items-center gap-0.5 rounded bg-[#F1F5F9] px-1 py-0.5 text-[9px] font-bold text-[#64748B] shrink-0"
              >
                <Lock className="h-2.5 w-2.5" />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!isLocked && extraLabelActions}
            {isFieldRulesActive && (
              <div className="inline-flex items-center gap-0.5 ml-0.5">
                <button
                  type="button"
                  onClick={() =>
                    updatePiHeaderFieldRule(fieldKey, cleanLabel, { hidden: !rule.hidden })
                  }
                  title={rule.hidden ? 'Hidden — Click to Show Field' : 'Visible — Click to Hide Field'}
                  className={`inline-flex items-center gap-0.5 rounded border px-1 py-0.5 text-[9.5px] font-bold cursor-pointer ${
                    rule.hidden
                      ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]'
                      : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {rule.hidden ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                  {rule.hidden && <span>HIDDEN</span>}
                </button>
                <button
                  type="button"
                  disabled={rule.hidden}
                  onClick={() =>
                    updatePiHeaderFieldRule(fieldKey, cleanLabel, { readOnly: !rule.readOnly })
                  }
                  title={
                    rule.readOnly
                      ? 'View Only (Locked) — Click to allow Edit Access'
                      : 'Full Access (Editable) — Click to Lock View Only'
                  }
                  className={`inline-flex items-center rounded border px-1 py-0.5 text-[9.5px] font-bold cursor-pointer disabled:opacity-40 ${
                    rule.readOnly
                      ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
                      : 'border-[#CBD5E1] bg-white text-[#047857] hover:bg-[#ECFDF5]'
                  }`}
                >
                  {rule.readOnly ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                </button>
                <button
                  type="button"
                  disabled={rule.hidden}
                  onClick={() =>
                    updatePiHeaderFieldRule(fieldKey, cleanLabel, { mandatory: !rule.mandatory })
                  }
                  title={
                    rule.mandatory
                      ? 'Mandatory (*) — Click to make Optional'
                      : 'Optional — Click to mark Mandatory (*)'
                  }
                  className={`inline-flex items-center justify-center min-w-[18px] rounded border px-1 py-0.5 text-[10px] font-extrabold leading-none cursor-pointer disabled:opacity-40 ${
                    rule.mandatory
                      ? 'border-[#DC2626] bg-[#DC2626] text-white'
                      : 'border-[#CBD5E1] bg-white text-[#64748B] hover:bg-[#F1F5F9]'
                  }`}
                >
                  *
                </button>
              </div>
            )}
            {arrangeMode && (
              <div className="inline-flex items-center gap-0.5 ml-1">
                <button
                  type="button"
                  disabled={!canMoveLeft}
                  onClick={() => setHeaderFieldOrder((prev) => nudgeItem(prev, key, -1))}
                  className="p-0.5 rounded border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30"
                  title="Move Left"
                >
                  <ArrowLeft className="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveRight}
                  onClick={() => setHeaderFieldOrder((prev) => nudgeItem(prev, key, 1))}
                  className="p-0.5 rounded border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30"
                  title="Move Right"
                >
                  <ArrowRight className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
          </div>
        </div>
        <div
          className={
            isLocked
              ? 'pointer-events-none opacity-75 select-none rounded bg-[#F8FAFC]'
              : rule.hidden && isFieldRulesActive
              ? 'pointer-events-none opacity-50'
              : undefined
          }
          aria-disabled={isLocked ? true : undefined}
          onFocusCapture={(e) => {
            if (isLocked) {
              (e.target as HTMLElement).blur();
            }
          }}
        >
          {control}
        </div>
      </div>
    );
  };

  const renderLineCell = (
    colKey: LineColKey,
    line: CustomerPILine,
    rowIndex: number,
    displayType: string,
    displaySize: string
  ) => {
    switch (colKey) {
      case 'customerOrderRef':
        return (
          <td key={colKey} className="px-1.5 py-1.5 align-top">
            <input
              ref={(el) => {
                orderRefInputsRef.current[line.id] = el;
              }}
              type="text"
              value={line.customerOrderRef || ''}
              onChange={(e) =>
                updateLine(line.id, {
                  customerOrderRef: e.target.value.toUpperCase(),
                })
              }
              onPaste={(e) => handleLineCellPaste(e, rowIndex, 'customerOrderRef')}
              className={`${tableInputBase} w-full min-w-[115px] font-mono-tabular uppercase`}
            />
          </td>
        );
      case 'productCode':
        return (
          <td
            key={colKey}
            onPaste={(e) => handleLineCellPaste(e, rowIndex, 'productCode')}
            className="px-1.5 py-1.5 text-xs align-top min-w-[215px]"
          >
            <LineProductCodeInput
              line={line}
              buyerActiveArtworks={buyerActiveArtworks}
              datalistId={`pi-line-artworks-${buyerKey || 'ALL'}`}
              onSelectArtwork={(artId) => handleChangeLineProduct(line.id, artId)}
              onPasteCells={(e) => handleLineCellPaste(e, rowIndex, 'productCode')}
            />
            {line.productCode ? (
              <p className="mt-0.5 px-0.5 text-[10px] font-semibold text-[#065F46] whitespace-normal leading-tight break-words">
                {displayType} · <span className="font-mono-tabular">{displaySize}</span>
              </p>
            ) : null}
          </td>
        );
      case 'color':
        return (
          <td key={colKey} className="px-1.5 py-1.5 align-top">
            <input
              type="text"
              value={line.color || ''}
              onChange={(e) => updateLine(line.id, { color: e.target.value.toUpperCase() })}
              onPaste={(e) => handleLineCellPaste(e, rowIndex, 'color')}
              className={`${tableInputBase} w-full min-w-[82px] uppercase`}
            />
          </td>
        );
      case 'sizeMark':
        return (
          <td key={colKey} className="px-1.5 py-1.5 align-top">
            <input
              ref={(el) => {
                sizeMarkInputsRef.current[line.id] = el;
              }}
              type="text"
              value={line.sizeMark || ''}
              onChange={(e) => updateLine(line.id, { sizeMark: e.target.value.toUpperCase() })}
              onPaste={(e) => handleLineCellPaste(e, rowIndex, 'sizeMark')}
              className={`${tableInputBase} w-full min-w-[54px] uppercase`}
            />
          </td>
        );
      case 'barcodeNo':
        return (
          <td key={colKey} className="px-1.5 py-1.5 align-top">
            <input
              type="text"
              value={line.barcodeNo || ''}
              onChange={(e) => updateLine(line.id, { barcodeNo: e.target.value })}
              onPaste={(e) => handleLineCellPaste(e, rowIndex, 'barcodeNo')}
              className={`${tableInputBase} w-full min-w-[115px] font-mono-tabular`}
            />
          </td>
        );
      case 'qty':
        return (
          <td key={colKey} className="px-1.5 py-1.5 text-right align-top">
            <input
              type="number"
              min={1}
              value={line.qty > 0 ? line.qty : ''}
              onChange={(e) =>
                updateLine(line.id, { qty: Math.max(0, Number(e.target.value) || 0) })
              }
              onPaste={(e) => handleLineCellPaste(e, rowIndex, 'qty')}
              className={`${tableInputBase} w-full min-w-[68px] text-right font-mono-tabular`}
            />
          </td>
        );
      case 'unitPriceUsd':
        return (
          <td key={colKey} className="px-1.5 py-1.5 text-right align-top">
            <LineSellPriceInput
              unitPriceUsd={line.unitPriceUsd || 0}
              onChangePrice={(nextPrice) => updateLine(line.id, { unitPriceUsd: nextPrice })}
              onPasteCells={(e) => handleLineCellPaste(e, rowIndex, 'unitPriceUsd')}
              className={`${tableInputBase} w-full min-w-[78px] text-right font-mono-tabular`}
            />
          </td>
        );
      case 'discountPct':
        return (
          <td key={colKey} className="px-1.5 py-1.5 text-right align-top">
            <input
              type="number"
              step="0.5"
              min={0}
              max={100}
              value={line.discountPct || 0}
              onChange={(e) =>
                updateLine(line.id, {
                  discountPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                })
              }
              onPaste={(e) => handleLineCellPaste(e, rowIndex, 'discountPct')}
              className={`${tableInputBase} w-14 text-right font-mono-tabular`}
            />
          </td>
        );
      case 'lineTotalUsd':
        return (
          <td
            key={colKey}
            className="px-2 py-2.5 text-right font-mono-tabular text-xs font-bold text-[#0F172A] whitespace-nowrap align-top"
          >
            {line.qty > 0 && line.unitPriceUsd > 0 ? formatCurrencyUsd(line.lineTotalUsd) : '—'}
          </td>
        );
    }
  };

  return (
    <div className="space-y-3 min-w-0">
      {/* Section 01: Create / Edit PI */}
      <MintSection
        compact
        stepNumber="01"
        title={
          editingId
            ? 'Edit Proforma Invoice'
            : 'Create New Proforma Invoice'
        }
        rightSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setArrangeMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                arrangeMode
                  ? 'border-[#9E1B32] bg-[#9E1B32] text-white'
                  : 'border-[#A7F3D0] bg-white text-[#065F46] hover:bg-[#ECFDF5]'
              }`}
              title="Rearrange input fields and table columns"
            >
              <Move className="h-3 w-3" />
              <span>{arrangeMode ? 'Done Arranging' : 'Arrange UI'}</span>
            </button>
            <button
              type="button"
              onClick={handleResetLayout}
              disabled={!isLayoutCustomized}
              className="inline-flex items-center gap-1 rounded-md border border-[#A7F3D0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#065F46] hover:bg-[#ECFDF5] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              title="Reset input fields and table columns back to default positions"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset UI</span>
            </button>
          </div>
        }
      >
        <form ref={piFormRef} onSubmit={handleSavePI} className="space-y-3 min-w-0">
          {editingPiRecord && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                editingLockInfo?.level === 'PO_REVISION_APPROVED'
                  ? 'border-[#6EE7B7] bg-[#ECFDF5] text-[#065F46]'
                  : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {editingLockInfo?.level === 'PO_REVISION_APPROVED' ? (
                  <Unlock className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <History className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-bold">
                    {editingLockInfo?.level === 'PO_REVISION_APPROVED'
                      ? `Approved Revision Mode — ${editingPiRecord.piNumber} (Rev ${
                          editingPiRecord.revisionNo || 1
                        } → Rev ${(editingPiRecord.revisionNo || 1) + 1})`
                      : `Editing Existing PI — ${editingPiRecord.piNumber} (Rev ${
                          editingPiRecord.revisionNo || 1
                        })`}
                  </p>
                  <p className="text-[11px] opacity-90">
                    {editingLockInfo?.level === 'PO_REVISION_APPROVED'
                      ? `Approved by ${
                          editingLockInfo.revisionGate.approvedBy || 'Approver'
                        } on ${formatDateTime(
                          editingLockInfo.revisionGate.approvedAt
                        )}. Linked PO(s): ${editingLockInfo.linkedPOs
                          .map((p) => p.poNumber)
                          .join(', ')}. Saving logs full field/line diff and re-locks this PI.`
                      : 'All field & line item changes will be automatically tracked in PI History (who, when, what changed).'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto">
                <input
                  type="text"
                  value={editChangeReason}
                  onChange={(e) => setEditChangeReason(e.target.value)}
                  placeholder="Change / Revision reason note (logged in History)..."
                  className="h-7 flex-1 sm:w-72 px-2.5 text-xs rounded border border-current/25 bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {headerFieldOrder.map((key, idx) => renderHeaderField(key, idx))}
          </div>

          {/* Buyer-Filtered Product Picker & Fast Variant Entry */}
          <div className="rounded border border-[#A7F3D0] bg-white p-3 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-[#065F46] whitespace-nowrap">
                  Add Active Products & Line Items
                </p>
                <div className="relative inline-flex items-center">
                  <select
                    aria-label="Select Buyer"
                    value={retailer}
                    onChange={(e) => handleRetailerChange(e.target.value)}
                    className="h-7 rounded border border-[#047857] bg-[#ECFDF5] px-2 text-[11px] font-bold text-[#047857] focus:outline-none focus:ring-2 focus:ring-[#047857]/20 cursor-pointer"
                  >
                    <option value="">-- Select Buyer * --</option>
                    {state.retailerMasters.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                    {retailer && !state.retailerMasters.some((r) => r.name === retailer) && (
                      <option value={retailer}>{retailer}</option>
                    )}
                  </select>
                </div>
                {retailer && (
                  <span className="inline-flex items-center rounded bg-[#ECFDF5] border border-[#A7F3D0] px-1.5 py-0.5 text-[10px] font-bold text-[#047857] whitespace-nowrap">
                    {buyerActiveArtworks.length} Active
                  </span>
                )}
              </div>

              {/* Responsive Single-Line Toolbar */}
              <div className="flex flex-nowrap items-center gap-1.5 min-w-0 shrink-0 justify-end">
                <div className="min-h-8 py-1 inline-flex items-center gap-1 rounded bg-[#F8FAFC] border border-[#94A3B8] px-2 text-[11px] whitespace-nowrap shrink-0">
                  <span className="font-semibold uppercase text-[#64748B] text-[10px]">Qty:</span>
                  <span className="font-mono-tabular font-bold text-[#0F172A]">
                    {formatNumber(totals.grandTotalQty)} Pcs
                  </span>
                </div>
                <div className="min-h-8 py-1 inline-flex items-center gap-1 rounded bg-[#ECFDF5] border border-[#A7F3D0] px-2 text-[11px] whitespace-nowrap shrink-0">
                  <span className="font-semibold uppercase text-[#047857] text-[10px]">Total:</span>
                  <span className="font-mono-tabular font-bold text-[#065F46]">
                    {formatCurrencyUsd(totals.grandTotalAmountUsd)}
                  </span>
                </div>

                <div className="relative w-40 shrink-0">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]" />
                  <input
                    type="text"
                    disabled={!retailer}
                    value={artworkSearch}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    className="w-full h-8 pl-8 pr-2.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] disabled:bg-[#F8FAFC] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleBulkAddRows(1)}
                  className="inline-flex items-center gap-1 h-8 rounded border border-[#047857] bg-[#047857] px-2.5 text-xs font-bold text-white hover:bg-[#065F46] transition-colors whitespace-nowrap shrink-0 shadow-sm"
                  title="Add a new line item row"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ Add Line</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExcelPasteModalOpen(true)}
                  className="inline-flex items-center gap-1 h-8 rounded border border-[#065F46] bg-[#ECFDF5] px-2 text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5] transition-colors whitespace-nowrap shrink-0"
                  title="Copy-paste multiple rows from Excel"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Paste Excel</span>
                </button>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD]">
                      <th className="px-2 py-2 text-[10px] font-bold uppercase text-[#881337] text-center w-8">
                        #
                      </th>
                      {lineColOrder.map((colKey, idx) => {
                        const meta = LINE_COL_META[colKey];
                        const isDropTarget =
                          dragLineColKey !== null &&
                          dragOverLineColKey === colKey &&
                          dragLineColKey !== colKey;
                        return (
                          <th
                            key={colKey}
                            draggable
                            onDragStart={(e) => {
                              setDragLineColKey(colKey);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', colKey);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragOverLineColKey !== colKey) setDragOverLineColKey(colKey);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const fromKey =
                                dragLineColKey ||
                                (e.dataTransfer.getData('text/plain') as LineColKey);
                              if (fromKey && fromKey !== colKey) {
                                setLineColOrder((prev) => reorderItems(prev, fromKey, colKey));
                              }
                              setDragLineColKey(null);
                              setDragOverLineColKey(null);
                            }}
                            onDragEnd={() => {
                              setDragLineColKey(null);
                              setDragOverLineColKey(null);
                            }}
                            title="Drag column header to reorder"
                            className={`px-1.5 py-2 text-[10px] font-bold uppercase text-[#881337] whitespace-nowrap select-none cursor-grab active:cursor-grabbing ${
                              meta.align === 'right' ? 'text-right' : 'text-left'
                            } ${isDropTarget ? 'ring-2 ring-inset ring-[#9E1B32] bg-[#F5DCE1]' : ''}`}
                          >
                            <div
                              className={`inline-flex items-center gap-1 ${
                                meta.align === 'right' ? 'justify-end w-full' : 'justify-start'
                              }`}
                            >
                              <GripVertical
                                className={`h-3 w-3 shrink-0 ${
                                  arrangeMode ? 'text-[#9E1B32]' : 'text-[#9E1B32]/40'
                                }`}
                              />
                              <span>{meta.label}</span>
                              {arrangeMode && (
                                <span className="inline-flex items-center gap-0.5 ml-0.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      setLineColOrder((prev) => nudgeItem(prev, colKey, -1))
                                    }
                                    className="p-0.5 rounded border border-[#F3C5CD] bg-white text-[#881337] hover:bg-[#FFF1F2] disabled:opacity-30"
                                    title="Move Column Left"
                                  >
                                    <ArrowLeft className="h-2.5 w-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === lineColOrder.length - 1}
                                    onClick={() =>
                                      setLineColOrder((prev) => nudgeItem(prev, colKey, 1))
                                    }
                                    className="p-0.5 rounded border border-[#F3C5CD] bg-white text-[#881337] hover:bg-[#FFF1F2] disabled:opacity-30"
                                    title="Move Column Right"
                                  >
                                    <ArrowRight className="h-2.5 w-2.5" />
                                  </button>
                                </span>
                              )}
                            </div>
                          </th>
                        );
                      })}
                      <th className="px-1.5 py-2 text-right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {lines.length === 0 ? (
                      <tr>
                        <td
                          colSpan={lineColOrder.length + 2}
                          tabIndex={0}
                          onPaste={(e) => handleLineCellPaste(e, 0, lineColOrder[0] || 'customerOrderRef')}
                          className="py-10 text-center text-xs text-[#64748B] bg-white border-b border-[#CBD5E1]"
                        >
                          <div className="flex flex-col items-center justify-center gap-2">
                            <p className="font-semibold text-xs text-[#334155]">
                              {retailer
                                ? `No line items added yet for ${retailer}. Click below to add the first row.`
                                : 'Select a Retailer / Buyer above or click Add Line to begin.'}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleBulkAddRows(1)}
                                className="inline-flex items-center gap-1.5 h-8 rounded-md bg-[#047857] px-3.5 text-xs font-bold text-white hover:bg-[#065F46] transition-colors shadow-sm"
                              >
                                <Plus className="h-4 w-4" />
                                <span>+ Add Line Item</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setExcelPasteModalOpen(true)}
                                className="inline-flex items-center gap-1.5 h-8 rounded-md border border-[#065F46] bg-[#ECFDF5] px-3 text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5] transition-colors"
                              >
                                <ClipboardPaste className="h-3.5 w-3.5" />
                                <span>Paste from Excel</span>
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      lines.map((line, rowIdx) => {
                        const matchedArt = state.artworks.find((a) => a.id === line.artworkId);
                        const displayType = line.productType || matchedArt?.labelType || '—';
                        const displaySize =
                          line.productSize ||
                          (matchedArt
                            ? resolveProductSizeLabel(matchedArt, state.priceBook, retailer)
                            : '—');
                        return (
                          <tr key={line.id}>
                            <td className="px-2 py-2.5 text-center font-mono-tabular text-[11px] font-semibold text-[#64748B] align-top">
                              {rowIdx + 1}
                            </td>
                            {lineColOrder.map((colKey) =>
                              renderLineCell(colKey, line, rowIdx, displayType, displaySize)
                            )}
                            <td className="px-1.5 py-2 text-right whitespace-nowrap align-top">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDuplicateVariantLine(line)}
                                  title="Add another Size / Colour / Barcode for this Product Code"
                                  className="p-1 text-[#047857] hover:bg-[#ECFDF5] rounded"
                                >
                                  <CopyPlus className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeLine(line.id)}
                                  title="Remove Line"
                                  className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                <datalist id={`pi-line-artworks-${buyerKey || 'ALL'}`}>
                  {buyerActiveArtworks.map((a) => (
                    <option key={a.id} value={a.productCode} />
                  ))}
                </datalist>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold text-[#334155]">
                    {lines.length} {lines.length === 1 ? 'line' : 'lines'}
                  </span>
                  <span className="text-[#CBD5E1]">|</span>
                  <span className="text-[11px] font-semibold text-[#475569]">Bulk Add:</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={bulkRowCount}
                    onChange={(e) => setBulkRowCount(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleBulkAddRows(Number(bulkRowCount));
                      }
                    }}
                    className="w-16 h-7 px-2 text-xs text-center font-mono-tabular rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                    title="Number of rows to add at once (1–500)"
                  />
                  <button
                    type="button"
                    onClick={() => handleBulkAddRows(Number(bulkRowCount))}
                    className="inline-flex items-center gap-1 h-7 rounded border border-[#065F46] bg-[#ECFDF5] px-2.5 text-[11px] font-semibold text-[#065F46] hover:bg-[#D1FAE5] transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add {Math.max(1, Math.min(500, Math.floor(Number(bulkRowCount) || 1)))} Rows</span>
                  </button>
                  {[10, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleBulkAddRows(preset)}
                      className="h-7 rounded border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
                      title={`Add ${preset} blank variant rows at once`}
                    >
                      +{preset}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {!showCosts && !Number(documentCost) && !Number(transportCost) && !Number(freightCost) ? (
                    <button
                      type="button"
                      onClick={() => setShowCosts(true)}
                      className="inline-flex items-center gap-1 h-7 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shadow-sm"
                      title="Add document, transport, or freight costs to this PI"
                    >
                      <Plus className="h-3 w-3" />
                      <span>+ Costs</span>
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded p-1.5 shadow-sm">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-[#64748B]">Doc ($):</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={documentCost}
                          onChange={(e) => setDocumentCost(e.target.value === '' ? '' : Number(e.target.value) || 0)}
                          className="w-16 h-6 px-1 text-xs text-right font-mono-tabular rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                          title="Document Cost"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-[#64748B]">Transport ($):</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={transportCost}
                          onChange={(e) => setTransportCost(e.target.value === '' ? '' : Number(e.target.value) || 0)}
                          className="w-16 h-6 px-1 text-xs text-right font-mono-tabular rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                          title="Transport Cost"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-[#64748B]">Freight ($):</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={freightCost}
                          onChange={(e) => setFreightCost(e.target.value === '' ? '' : Number(e.target.value) || 0)}
                          className="w-16 h-6 px-1 text-xs text-right font-mono-tabular rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                          title="Freight Cost"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDocumentCost('');
                          setTransportCost('');
                          setFreightCost('');
                          setShowCosts(false);
                        }}
                        className="text-[#64748B] hover:text-[#B91C1C] p-0.5"
                        title="Remove costs"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 shrink-0 bg-[#F8FAFC] border border-[#94A3B8] rounded px-2 py-0.5 shadow-sm">
                    <span className="text-[11px] font-semibold text-[#475569]">Total Disc ($):</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={globalDiscountUsd}
                      onChange={(e) => handleGlobalDiscountUsdChange(e.target.value)}
                      className="w-20 h-6 px-1.5 text-xs text-right font-mono-tabular rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                      title="Apply flat overall discount amount ($ USD) distributed proportionally across all line items in this PI"
                    />
                  </div>

                  {lines.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {!confirmClearLines ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClearLines(true)}
                        className="inline-flex items-center gap-1 h-7 rounded border border-[#FECACA] bg-white px-2.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Clear All Lines</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setLines([]);
                            setConfirmClearLines(false);
                            notify('Cleared all PI line items.', 'info');
                          }}
                          className="h-7 rounded bg-[#B91C1C] px-2.5 text-[11px] font-semibold text-white hover:bg-[#991B1B] whitespace-nowrap"
                        >
                          Confirm Clear ({lines.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearLines(false)}
                          className="h-7 rounded border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                        >
                          Keep
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className={`${inputCls} flex-1 min-w-[200px]`}
            />
            <div className="flex flex-wrap items-center gap-2">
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
              {(!editingId || status === 'Draft') ? (
                <>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded border border-[#9E1B32] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#9E1B32] hover:bg-[#FFF1F2]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save as Draft</span>
                  </button>
                  {can('Approve') && (
                    <button
                      type="button"
                      onClick={() => handleSavePI(undefined, 'Approved')}
                      className="inline-flex items-center gap-1.5 rounded bg-[#047857] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save &amp; Approve</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded bg-[#9E1B32] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {editingLockInfo?.level === 'PO_REVISION_APPROVED'
                        ? `Save Approved Revision (Rev ${(editingPiRecord?.revisionNo || 1) + 1})`
                        : 'Update Proforma Invoice'}
                    </span>
                  </button>
                  {status !== 'Approved' && can('Approve') && (
                    <button
                      type="button"
                      onClick={() => handleSavePI(undefined, 'Approved')}
                      className="inline-flex items-center gap-1.5 rounded bg-[#047857] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve PI</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </form>
      </MintSection>

      {/* Section 02: PI Directory */}
      <MintSection
        compact
        stepNumber="02"
        title="Proforma Invoice Register"
        rightSlot={
          registerColOrder.some((k, i) => k !== DEFAULT_REGISTER_COL_ORDER[i]) ? (
            <button
              type="button"
              onClick={handleResetLayout}
              className="inline-flex items-center gap-1 rounded-md border border-[#A7F3D0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#065F46] hover:bg-[#ECFDF5] transition-colors whitespace-nowrap"
              title="Reset table columns to default order"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset UI</span>
            </button>
          ) : undefined
        }
      >
        {pendingRevisionPIs.length > 0 && (
          <div className="mb-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E40AF]">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Pending PI Revision Approval Requests ({pendingRevisionPIs.length})
                </span>
              </div>
              <span className="text-[10px] font-semibold text-[#1D4ED8]">
                PO Issued — Approval required before changes
              </span>
            </div>
            <div className="space-y-1.5">
              {pendingRevisionPIs.map((pi) => {
                const lock = piLockMap.get(pi.id);
                const gate = lock?.revisionGate;
                return (
                  <div
                    key={`pending-rev-${pi.id}`}
                    className="rounded-md border border-[#DBEAFE] bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular font-bold text-[#9E1B32]">
                          {pi.piNumber}
                        </span>
                        <span className="font-semibold text-[#0F172A]">{pi.customerName}</span>
                        <span className="text-[11px] text-[#64748B]">
                          PO(s): {lock?.linkedPOs.map((p) => p.poNumber).join(', ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#334155] mt-0.5">
                        Requested by <strong>{gate?.requestedBy || 'User'}</strong> (
                        {formatDateTime(gate?.requestedAt)}):{' '}
                        <span className="italic">{gate?.requestReason || 'No reason provided'}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setHistoryPiId(pi.id)}
                        className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                      >
                        History
                      </button>
                      {currentUser.role === 'Super Admin' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setRevDecisionState({ piId: pi.id, mode: 'approve' })}
                            className="inline-flex items-center gap-1 rounded bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46]"
                          >
                            <Unlock className="h-3 w-3" />
                            <span>Approve Revision</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevDecisionState({ piId: pi.id, mode: 'reject' })}
                            className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
                          >
                            <X className="h-3 w-3" />
                            <span>Reject</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#1D4ED8]">
                          Awaiting Super Admin Only
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="mb-3">
          <ModuleApprovalStatusStrip
            requestTypes={['PI_REVISION']}
            title="PI Revision Approval Status (Pending / Approved / Rejected)"
          />
        </div>

        <DataTable
          data={state.customerPIs}
          columns={orderedRegisterColumns}
          rowKey={(r) => r.id}
          onReorderColumns={(fromKey, toKey) =>
            setRegisterColOrder((prev) =>
              reorderItems(prev, fromKey as RegisterColKey, toKey as RegisterColKey)
            )
          }
          searchPlaceholder="Search PI number, invoice to, delivery to, retailer, PO ref..."
          searchFilter={(r, q) =>
            [
              r.piNumber,
              r.customerName,
              r.deliveryToName || '',
              r.customerDeliveryAddress || '',
              r.retailer,
              r.customerOrderRef,
              r.status,
              piLockMap.get(r.id)?.badgeLabel || '',
            ]
              .join(' ')
              .toLowerCase()
              .includes(q)
          }
        />
      </MintSection>

      <PrintPIModal
        pi={printingPI}
        onClose={() => setPrintingPI(null)}
        onOpenShortMail={(targetPi) => {
          setPrintingPI(null);
          setShortMailState({ pi: targetPi, justCreated: false });
        }}
      />

      {/* Post-PI Customer & Factory Operations Short Mail Modal */}
      <PIShortMailModal
        pi={shortMailState?.pi || null}
        justCreated={Boolean(shortMailState?.justCreated)}
        onClose={() => setShortMailState(null)}
      />

      {/* Complete PI Change, Revision & Lifecycle History Modal */}
      <PIHistoryModal
        pi={historyPI}
        lockInfo={historyPI ? piLockMap.get(historyPI.id) || null : null}
        auditLogs={state.auditLogs}
        onClose={() => setHistoryPiId(null)}
      />

      {/* PO-Issued PI Revision Approval Request Modal */}
      <PIRevisionRequestModal
        pi={revRequestPI}
        lockInfo={revRequestPI ? piLockMap.get(revRequestPI.id) || null : null}
        onClose={() => setRevRequestPiId(null)}
        onSubmitRequest={handleSubmitRevisionRequest}
      />

      {/* Approver Decision Modal (Approve / Reject PO-Linked PI Revision) */}
      <PIRevisionDecisionModal
        pi={revDecisionPI}
        lockInfo={revDecisionPI ? piLockMap.get(revDecisionPI.id) || null : null}
        mode={revDecisionState?.mode || 'approve'}
        onClose={() => setRevDecisionState(null)}
        onConfirm={handleConfirmRevisionDecision}
      />
      {/* Customer Master Quick-Add / Edit / Delete Modal */}
      {customerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">
                    {editingCustomerId ? 'Edit Customer Master' : 'Add New Customer Master'}
                  </h2>
                  <p className="text-[11px] text-white/80 font-mono-tabular">
                    Customer Code:{' '}
                    {editingCustomerId
                      ? state.settings.customers.find((c) => c.id === editingCustomerId)
                          ?.customerCode
                      : nextCustomerCode}{' '}
                    — Synced across Master Data &amp; Proforma Invoices
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseCustomerModal}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomerModal} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Customer Name *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={custForm.name}
                    onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>City / Industrial Zone</label>
                  <input
                    type="text"
                    value={custForm.city}
                    onChange={(e) => setCustForm({ ...custForm, city: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Contact Person</label>
                  <input
                    type="text"
                    value={custForm.contactPerson}
                    onChange={(e) => setCustForm({ ...custForm, contactPerson: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Phone</label>
                  <input
                    type="text"
                    value={custForm.phone}
                    onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Email</label>
                  <input
                    type="email"
                    value={custForm.email}
                    onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Billing Address</label>
                  <input
                    type="text"
                    value={custForm.billingAddress}
                    onChange={(e) => setCustForm({ ...custForm, billingAddress: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Factory Delivery Address</label>
                  <input
                    type="text"
                    value={custForm.deliveryAddress}
                    onChange={(e) =>
                      setCustForm({ ...custForm, deliveryAddress: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>BIN No</label>
                  <input
                    type="text"
                    value={custForm.binNo}
                    onChange={(e) => setCustForm({ ...custForm, binNo: e.target.value })}
                    className={`${inputCls} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className={labelCls}>TIN No</label>
                  <input
                    type="text"
                    value={custForm.tinNo}
                    onChange={(e) => setCustForm({ ...custForm, tinNo: e.target.value })}
                    className={`${inputCls} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Credit Limit (USD) &amp; Currency</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={custForm.creditLimitUsd}
                      onChange={(e) =>
                        setCustForm({ ...custForm, creditLimitUsd: Number(e.target.value) || 0 })
                      }
                      className={`${inputCls} col-span-2 font-mono-tabular`}
                    />
                    <select
                      value={custForm.currency}
                      onChange={(e) =>
                        setCustForm({ ...custForm, currency: e.target.value as CurrencyCode })
                      }
                      className={inputCls}
                    >
                      <option value="USD">USD</option>
                      <option value="BDT">BDT</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Status</label>
                  <select
                    value={custForm.status}
                    onChange={(e) =>
                      setCustForm({ ...custForm, status: e.target.value as 'Active' | 'Inactive' })
                    }
                    className={inputCls}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Default Payment Terms</label>
                  <input
                    type="text"
                    value={custForm.paymentTerms}
                    onChange={(e) => setCustForm({ ...custForm, paymentTerms: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E7EB]">
                <div>
                  {editingCustomerId &&
                    (!confirmDeleteCustomer ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCustomer(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Customer</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDeleteCustomerModal}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#B91C1C] px-3 py-2 text-xs font-semibold text-white hover:bg-[#991B1B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Confirm Delete</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCustomer(false)}
                          className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                        >
                          Keep
                        </button>
                      </div>
                    ))}
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={handleCloseCustomerModal}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {editingCustomerId ? 'Update & Select Customer' : 'Save & Select Customer'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Product Option Modal */}
      {newOptionModalCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4" />
                <h2 className="text-sm font-bold">Add New {newOptionModalCategory}</h2>
              </div>
              <button
                type="button"
                onClick={() => setNewOptionModalCategory(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveNewOptionModal} className="p-5 space-y-4">
              <div>
                <label className={labelCls}>{newOptionModalCategory} Name *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newOptionNameInput}
                  onChange={(e) => setNewOptionNameInput(e.target.value)}
                  placeholder={`Enter new ${newOptionModalCategory}...`}
                  className={inputCls}
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setNewOptionModalCategory(null)}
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

      <PILineExcelPasteModal
        open={excelPasteModalOpen}
        onClose={() => setExcelPasteModalOpen(false)}
        existingLines={lines}
        lineColOrder={lineColOrder}
        artworks={state.artworks}
        buyerActiveArtworks={buyerActiveArtworks}
        priceBook={state.priceBook}
        productOptions={state.productOptions}
        retailer={retailer}
        estCompletionDate={estCompletionDate}
        actorName={currentUser.fullName}
        defaultArtworkId={lastSelectedArtworkId}
        onApply={(res) => {
          setLines(res.lines);
          if (!retailer && res.detectedRetailer) {
            setRetailer(res.detectedRetailer);
          }
          notify(
            `${res.mode === 'replace' ? 'Loaded' : 'Added'} ${
              res.mode === 'replace' ? res.lines.length : res.addedCount
            } line(s) from Excel${
              res.unmatchedProductCodes.length > 0
                ? ` (Unmatched codes: ${res.unmatchedProductCodes.join(', ')})`
                : ''
            }.`,
            res.unmatchedProductCodes.length > 0 ? 'warning' : 'success'
          );
        }}
      />
    </div>
  );
};
