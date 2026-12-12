import React, { useMemo, useRef, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import { Building2, Calculator, Clock, CopyPlus, Download, Edit3, Globe, History, Lock, Package, Plus, RotateCcw, Save, Scale, ShieldCheck, Star, Tags, Trash2, Upload, UserPlus, X } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { ModuleApprovalStatusStrip } from '../components/approval/ModuleApprovalStatusStrip';
import { PriceBookShortcutImportModal } from '../components/pricebook/PriceBookShortcutImportModal';
import {
  PriceBookHistoryModal,
  PriceChangeDecisionModal,
  PriceChangeRequestModal,
} from '../components/pricebook/PriceBookHistoryAndApprovalModals';
import { useErp } from '../context/ErpContext';
import {
  ApprovalStatus,
  CurrencyCode,
  MushakProductType,
  PriceBookItem,
  ProductOptionMaster,
  RetailerMaster,
  SupplierMaster,
} from '../types/erp';
import {
  calculateSupplierPriceTax,
  formatDate,
  formatDateTime,
  getNextRetailerCode,
  getNextSupplierCode,
} from '../utils/calculations';
import { validateDuplicateActivePriceBook } from '../services/erpEngine';
import { exportPriceBookToExcel } from '../utils/excel';
import {
  PendingPriceChangeProposal,
  computePriceBookChangeDiff,
  countPriceBookHistoryEvents,
  getAllPendingPriceChangeProposals,
} from '../utils/priceBookAuditGuard';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';

const cleanTypingUpper = (value: string): string =>
  value.replace(/^\s+/, '').replace(/\s{2,}/g, ' ').toUpperCase();

const cleanFinalUpper = (value: string): string =>
  value.replace(/\s+/g, ' ').trim().toUpperCase();

const cleanEmailTyping = (value: string): string =>
  value.replace(/\s+/g, '');

const cleanEmailFinal = (value: string): string =>
  value.replace(/\s+/g, '').trim().toLowerCase();

const cleanCcEmailsFinal = (value: string): string =>
  value
    .split(',')
    .map((part) => part.replace(/\s+/g, '').trim().toLowerCase())
    .filter(Boolean)
    .join(', ');

interface PriceBookFormState {
  id: string | null;
  supplierName: string;
  supplierAddress: string;
  contactPerson: string;
  phone: string;
  email: string;
  ccEmails: string;
  retailer: string;
  productCode: string;
  supplierProductCode: string;
  productType: string;
  mushakProductType: MushakProductType;
  hsCode: string;
  uom: string;
  width: string;
  length: string;
  height: string;
  moq: string;
  isPreferred: boolean;
  agreedLeadTimeWd: string;
  weightPerPcsGrams: string;
  developmentStatus: string;
  approvalStatus: ApprovalStatus | '';
  remarks: string;
  inputCurrency: CurrencyCode;
  taxMode: 'Inclusive' | 'Exclusive';
  buyingPriceInVatTds: string;
  conversionRate: string;
  vatRatePct: string;
  tdsRatePct: string;
  vdsRatePct: string;
  sellingPriceUsd: string;
  effectiveFrom: string;
  effectiveTo: string;
}

const EMPTY_PB = (): PriceBookFormState => ({
  id: null,
  supplierName: '',
  supplierAddress: '',
  contactPerson: '',
  phone: '',
  email: '',
  ccEmails: '',
  retailer: '',
  productCode: '',
  supplierProductCode: '',
  productType: '',
  mushakProductType: '',
  hsCode: '',
  uom: '',
  width: '',
  length: '',
  height: '',
  moq: '',
  isPreferred: false,
  agreedLeadTimeWd: '',
  weightPerPcsGrams: '',
  developmentStatus: '',
  approvalStatus: '',
  remarks: '',
  inputCurrency: 'BDT',
  taxMode: 'Inclusive',
  buyingPriceInVatTds: '',
  conversionRate: '',
  vatRatePct: '',
  tdsRatePct: '',
  vdsRatePct: '',
  sellingPriceUsd: '',
  effectiveFrom: '',
  effectiveTo: '',
});

const buildClonedSupplierForm = (
  source: Pick<
    PriceBookFormState,
    | 'supplierName'
    | 'supplierAddress'
    | 'contactPerson'
    | 'phone'
    | 'email'
    | 'ccEmails'
    | 'retailer'
    | 'agreedLeadTimeWd'
    | 'approvalStatus'
    | 'inputCurrency'
    | 'taxMode'
    | 'conversionRate'
    | 'vatRatePct'
    | 'tdsRatePct'
    | 'vdsRatePct'
    | 'effectiveFrom'
    | 'effectiveTo'
  >
): PriceBookFormState => ({
  ...EMPTY_PB(),
  supplierName: source.supplierName,
  supplierAddress: source.supplierAddress,
  contactPerson: source.contactPerson,
  phone: source.phone,
  email: source.email,
  ccEmails: source.ccEmails,
  retailer: source.retailer,
  agreedLeadTimeWd: source.agreedLeadTimeWd,
  approvalStatus: source.approvalStatus,
  inputCurrency: source.inputCurrency,
  taxMode: source.taxMode,
  conversionRate: source.conversionRate,
  vatRatePct: source.vatRatePct,
  tdsRatePct: source.tdsRatePct,
  vdsRatePct: source.vdsRatePct,
  effectiveFrom: source.effectiveFrom,
  effectiveTo: source.effectiveTo,
});

export const PriceBookView: React.FC = () => {
  const {
    state,
    currentUser,
    can,
    upsertPriceBook,
    requestPriceBookChange,
    approvePriceBookChange,
    rejectPriceBookChange,
    deletePriceBook,
    upsertSupplierMaster,
    upsertRetailerMaster,
    upsertProductOption,
    notify,
  } = useErp();
  const isSuperAdmin = currentUser.role === 'Super Admin';
  const [form, setForm] = useState<PriceBookFormState>(() => EMPTY_PB());
  const [clonedFromInfo, setClonedFromInfo] = useState<{
    supplierName: string;
    sourceProductCode?: string;
  } | null>(null);
  const productCodeInputRef = useRef<HTMLInputElement | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [retailerFilter, setRetailerFilter] = useState('ALL');
  const [compareProductCode, setCompareProductCode] = useState<string | null>(null);
  const [historyItemId, setHistoryItemId] = useState<string | null>(null);
  const [pendingRequestDraft, setPendingRequestDraft] = useState<{
    existing: PriceBookItem;
    proposed: PriceBookItem;
  } | null>(null);
  const [decisionTarget, setDecisionTarget] = useState<{
    item: PriceBookItem;
    proposal: PendingPriceChangeProposal;
  } | null>(null);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<PriceBookItem | null>(null);
  const [newSupplierModalOpen, setNewSupplierModalOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [newSupForm, setNewSupForm] = useState<Omit<SupplierMaster, 'id' | 'supplierCode'>>({
    name: '',
    address: '',
    contactPerson: '',
    phone: '',
    email: '',
    ccEmails: '',
    binNo: '',
    tinNo: '',
    bankName: 'Dutch-Bangla Bank PLC',
    bankAccount: '',
    routingNumber: '',
    paymentTerms: '30 Days Credit from Bill Submission',
    currency: 'BDT',
    leadTimeWd: 7,
    rating: 4.5,
    approvalStatus: 'Approved',
    defaultVdsMode: 'excluding',
    defaultTdsMode: 'excluding',
  });
  const [newRetailerModalOpen, setNewRetailerModalOpen] = useState(false);
  const [newRetForm, setNewRetForm] = useState({
    retailerCode: '',
    name: '',
    country: 'South Korea',
    brandReference: '',
  });
  const [newMushakModalOpen, setNewMushakModalOpen] = useState(false);
  const [editingMushakId, setEditingMushakId] = useState<string | null>(null);
  const [newMushakForm, setNewMushakForm] = useState({
    name: '',
    defaultHsCode: '',
    description: '',
  });
  const [newProductTypeModalOpen, setNewProductTypeModalOpen] = useState(false);
  const [editingProductTypeId, setEditingProductTypeId] = useState<string | null>(null);
  const [newProductTypeForm, setNewProductTypeForm] = useState<{
    category: 'Label / Product Type' | 'Material / Substrate';
    name: string;
    defaultHsCode: string;
    description: string;
  }>({
    category: 'Label / Product Type',
    name: '',
    defaultHsCode: '',
    description: '',
  });
  const [newUomModalOpen, setNewUomModalOpen] = useState(false);
  const [newUomForm, setNewUomForm] = useState({ name: '', description: '' });
  const [shortcutImportOpen, setShortcutImportOpen] = useState(false);
  const [showAllBuyerOptions, setShowAllBuyerOptions] = useState(false);

  const nextSupplierCode = useMemo(
    () => getNextSupplierCode(state.supplierMasters),
    [state.supplierMasters]
  );

  const nextRetailerCode = useMemo(
    () => getNextRetailerCode(state.retailerMasters),
    [state.retailerMasters]
  );

  const nextOptionCode = useMemo(() => {
    const maxNum = state.productOptions.reduce((max, o) => {
      const n = Number(o.code.replace(/\D/g, '')) || 0;
      return Math.max(max, n);
    }, 0);
    return `OPT-${String(maxNum + 1).padStart(4, '0')}`;
  }, [state.productOptions]);

  const matchedSupplier = useMemo(
    () =>
      state.supplierMasters.find(
        (s) => cleanFinalUpper(s.name) === cleanFinalUpper(form.supplierName)
      ),
    [state.supplierMasters, form.supplierName]
  );

  const selectedBuyerKey = cleanFinalUpper(form.retailer);

  const buyerArtworks = useMemo(() => {
    if (!selectedBuyerKey) return state.artworks;
    return state.artworks.filter((a) => cleanFinalUpper(a.retailer) === selectedBuyerKey);
  }, [state.artworks, selectedBuyerKey]);

  const buyerPriceBook = useMemo(() => {
    if (!selectedBuyerKey) return state.priceBook;
    return state.priceBook.filter((p) => cleanFinalUpper(p.retailer) === selectedBuyerKey);
  }, [state.priceBook, selectedBuyerKey]);

  const allProductTypeOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<ProductOptionMaster & { upperName: string }> = [];
    state.productOptions
      .filter(
        (o) =>
          (o.category === 'Label / Product Type' || o.category === 'Material / Substrate') &&
          o.status === 'Active'
      )
      .forEach((o) => {
        const upperName = cleanFinalUpper(o.name);
        if (!upperName || seen.has(upperName)) return;
        seen.add(upperName);
        list.push({ ...o, upperName });
      });
    return list;
  }, [state.productOptions]);

  const allMushakTypeOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    state.productOptions
      .filter((o) => o.category === 'Mushak Product Type' && o.status === 'Active')
      .forEach((o) => {
        const upper = cleanFinalUpper(o.name);
        if (!upper || seen.has(upper)) return;
        seen.add(upper);
        list.push(upper);
      });
    return list;
  }, [state.productOptions]);

  const inferMushakFromLabelType = (
    labelType: string,
    candidates: string[] = allMushakTypeOptions
  ): MushakProductType => {
    const upper = cleanFinalUpper(labelType);
    if (!upper) return '';
    const exact = candidates.find((m) => cleanFinalUpper(m) === upper);
    if (exact) return exact;
    const findOptionContaining = (needle: string) =>
      candidates.find((m) => cleanFinalUpper(m).includes(needle));
    if (upper.includes('HANG TAG') || upper.includes('PRICE') || upper.includes('BARCODE TAG')) {
      return findOptionContaining('HANG TAG') || findOptionContaining('TAG') || '';
    }
    if (upper.includes('TAG LOOP') || upper.includes('LOOP')) {
      return findOptionContaining('TAG LOOP') || findOptionContaining('LOOP') || '';
    }
    if (upper.includes('POLYBAG') || upper.includes('BAG')) {
      return findOptionContaining('POLYBAG') || '';
    }
    if (
      upper.includes('CARTON') ||
      upper.includes('BOX') ||
      upper.includes('SLEEVE') ||
      upper.includes('TISSUE')
    ) {
      return findOptionContaining('CARTON') || findOptionContaining('PACKAGING') || '';
    }
    if (upper.includes('LABEL') || upper.includes('STICKER') || upper.includes('HEAT TRANSFER')) {
      return findOptionContaining('PRINTED LABEL') || findOptionContaining('LABEL') || '';
    }
    return '';
  };

  const allUomOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    state.productOptions
      .filter((o) => o.category === 'Unit of Measure' && o.status === 'Active')
      .forEach((o) => {
        const upper = cleanFinalUpper(o.name);
        if (!upper || seen.has(upper)) return;
        seen.add(upper);
        list.push(upper);
      });
    return list;
  }, [state.productOptions]);

  const buyerProductTypeNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    buyerArtworks.forEach((a) => {
      const upper = cleanFinalUpper(a.labelType);
      if (upper && !seen.has(upper)) {
        seen.add(upper);
        list.push(upper);
      }
    });
    buyerPriceBook.forEach((p) => {
      const upper = cleanFinalUpper(p.productType);
      if (upper && !seen.has(upper)) {
        seen.add(upper);
        list.push(upper);
      }
    });
    return list;
  }, [buyerArtworks, buyerPriceBook]);

  const isProductTypeBuyerFiltered =
    Boolean(selectedBuyerKey) && !showAllBuyerOptions && buyerProductTypeNames.length > 0;

  const productTypeOptions = useMemo(() => {
    const optionMap = new Map(allProductTypeOptions.map((o) => [o.upperName, o]));
    if (isProductTypeBuyerFiltered) {
      return buyerProductTypeNames.map((upperName) => {
        const master = optionMap.get(upperName);
        if (master) return master;
        const pbMatch = buyerPriceBook.find((p) => cleanFinalUpper(p.productType) === upperName);
        return {
          id: `buyer-pt-${upperName}`,
          code: '',
          category: 'Label / Product Type' as const,
          name: upperName,
          defaultHsCode: pbMatch?.hsCode ? cleanFinalUpper(pbMatch.hsCode) : undefined,
          status: 'Active' as const,
          upperName,
        };
      });
    }
    const seen = new Set(allProductTypeOptions.map((o) => o.upperName));
    const merged = [...allProductTypeOptions];
    if (selectedBuyerKey) {
      buyerProductTypeNames.forEach((upperName) => {
        if (seen.has(upperName)) return;
        seen.add(upperName);
        const pbMatch = buyerPriceBook.find((p) => cleanFinalUpper(p.productType) === upperName);
        merged.push({
          id: `buyer-pt-${upperName}`,
          code: '',
          category: 'Label / Product Type',
          name: upperName,
          defaultHsCode: pbMatch?.hsCode ? cleanFinalUpper(pbMatch.hsCode) : undefined,
          status: 'Active',
          upperName,
        });
      });
    }
    return merged;
  }, [
    allProductTypeOptions,
    isProductTypeBuyerFiltered,
    buyerProductTypeNames,
    buyerPriceBook,
    selectedBuyerKey,
  ]);

  const hasHiddenMasterProductTypes =
    isProductTypeBuyerFiltered &&
    allProductTypeOptions.some((o) => !buyerProductTypeNames.includes(o.upperName));

  const matchedProductTypeOption = useMemo(
    () => allProductTypeOptions.find((o) => o.upperName === cleanFinalUpper(form.productType)),
    [allProductTypeOptions, form.productType]
  );

  const buyerMushakTypeNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    buyerPriceBook.forEach((p) => {
      const upper = cleanFinalUpper(p.mushakProductType);
      if (upper && !seen.has(upper)) {
        seen.add(upper);
        list.push(upper);
      }
    });
    buyerArtworks.forEach((a) => {
      const inferred = cleanFinalUpper(inferMushakFromLabelType(a.labelType, allMushakTypeOptions));
      if (inferred && !seen.has(inferred)) {
        seen.add(inferred);
        list.push(inferred);
      }
    });
    return list;
  }, [buyerPriceBook, buyerArtworks, allMushakTypeOptions]);

  const isMushakBuyerFiltered =
    Boolean(selectedBuyerKey) && !showAllBuyerOptions && buyerMushakTypeNames.length > 0;

  const mushakTypeOptions = useMemo(() => {
    const base = isMushakBuyerFiltered ? [...buyerMushakTypeNames] : [...allMushakTypeOptions];
    const seen = new Set(base);
    if (!isMushakBuyerFiltered && selectedBuyerKey) {
      buyerMushakTypeNames.forEach((mt) => {
        if (!seen.has(mt)) {
          seen.add(mt);
          base.push(mt);
        }
      });
    }
    if (form.mushakProductType) {
      const upperForm = cleanFinalUpper(form.mushakProductType);
      if (upperForm && !seen.has(upperForm)) {
        base.push(upperForm);
      }
    }
    return base;
  }, [
    isMushakBuyerFiltered,
    buyerMushakTypeNames,
    allMushakTypeOptions,
    selectedBuyerKey,
    form.mushakProductType,
  ]);

  const hasHiddenMasterMushakTypes =
    isMushakBuyerFiltered &&
    allMushakTypeOptions.some((m) => !buyerMushakTypeNames.includes(m));

  const matchedMushakOption = useMemo(
    () =>
      state.productOptions.find(
        (o) =>
          o.category === 'Mushak Product Type' &&
          o.status === 'Active' &&
          cleanFinalUpper(o.name) === cleanFinalUpper(form.mushakProductType)
      ),
    [state.productOptions, form.mushakProductType]
  );

  const buyerUomNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    buyerArtworks.forEach((a) => {
      const upper = cleanFinalUpper(a.unit);
      if (upper && !seen.has(upper)) {
        seen.add(upper);
        list.push(upper);
      }
    });
    buyerPriceBook.forEach((p) => {
      const upper = cleanFinalUpper(p.uom || '');
      if (upper && !seen.has(upper)) {
        seen.add(upper);
        list.push(upper);
      }
    });
    return list;
  }, [buyerArtworks, buyerPriceBook]);

  const isUomBuyerFiltered =
    Boolean(selectedBuyerKey) && !showAllBuyerOptions && buyerUomNames.length > 0;

  const uomOptions = useMemo(() => {
    const base = isUomBuyerFiltered ? [...buyerUomNames] : [...allUomOptions];
    const seen = new Set(base);
    if (!isUomBuyerFiltered && selectedBuyerKey) {
      buyerUomNames.forEach((u) => {
        if (!seen.has(u)) {
          seen.add(u);
          base.push(u);
        }
      });
    }
    if (form.uom) {
      const upperForm = cleanFinalUpper(form.uom);
      if (upperForm && !seen.has(upperForm)) {
        base.push(upperForm);
      }
    }
    return base;
  }, [isUomBuyerFiltered, buyerUomNames, allUomOptions, selectedBuyerKey, form.uom]);

  const hasHiddenMasterUoms =
    isUomBuyerFiltered && allUomOptions.some((u) => !buyerUomNames.includes(u));

  const productCodeDirectory = useMemo(() => {
    const selectedPt = cleanFinalUpper(form.productType);
    const matchesSelectedPt = (typeStr: string) =>
      !selectedPt || cleanFinalUpper(typeStr) === selectedPt;

    const buildList = (filterByType: boolean) => {
      const seen = new Set<string>();
      const list: Array<{ code: string; hint: string }> = [];
      buyerArtworks.forEach((a) => {
        if (filterByType && !matchesSelectedPt(a.labelType)) return;
        const code = cleanFinalUpper(a.productCode);
        if (!code || seen.has(code)) return;
        seen.add(code);
        list.push({
          code,
          hint: `${cleanFinalUpper(a.artworkCode)} — ${cleanFinalUpper(a.labelType)} (${cleanFinalUpper(a.retailer)})`,
        });
      });
      buyerPriceBook.forEach((p) => {
        if (filterByType && !matchesSelectedPt(p.productType)) return;
        const code = cleanFinalUpper(p.productCode);
        if (!code || seen.has(code)) return;
        seen.add(code);
        list.push({
          code,
          hint: `${cleanFinalUpper(p.productType)} (${cleanFinalUpper(p.retailer)})`,
        });
      });
      return list;
    };

    if (selectedPt) {
      const filtered = buildList(true);
      if (filtered.length > 0) return filtered;
    }
    return buildList(false);
  }, [buyerArtworks, buyerPriceBook, form.productType]);

  const hsCodeDirectory = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ code: string; hint: string }> = [];
    buyerPriceBook.forEach((p) => {
      const code = cleanFinalUpper(p.hsCode);
      if (!code || seen.has(code)) return;
      seen.add(code);
      list.push({
        code,
        hint: `${cleanFinalUpper(p.productCode)} — ${cleanFinalUpper(p.productType || p.mushakProductType)}`,
      });
    });
    if (!selectedBuyerKey || showAllBuyerOptions || list.length === 0) {
      productTypeOptions.forEach((o) => {
        const code = cleanFinalUpper(o.defaultHsCode || '');
        if (!code || seen.has(code)) return;
        seen.add(code);
        list.push({ code, hint: o.upperName });
      });
      state.productOptions
        .filter(
          (o) =>
            o.category === 'Mushak Product Type' &&
            o.status === 'Active' &&
            mushakTypeOptions.includes(cleanFinalUpper(o.name))
        )
        .forEach((o) => {
          const code = cleanFinalUpper(o.defaultHsCode || '');
          if (!code || seen.has(code)) return;
          seen.add(code);
          list.push({ code, hint: cleanFinalUpper(o.name) });
        });
    }
    return list;
  }, [
    buyerPriceBook,
    selectedBuyerKey,
    showAllBuyerOptions,
    productTypeOptions,
    state.productOptions,
    mushakTypeOptions,
  ]);

  const resolvedConversionRate =
    form.conversionRate.trim() !== '' && Number(form.conversionRate) > 0
      ? Number(form.conversionRate)
      : state.settings.defaultUsdToBdtRate || 120;
  const resolvedVatRate =
    form.vatRatePct.trim() !== '' ? Math.max(0, Number(form.vatRatePct) || 0) : 0;
  const resolvedTdsRate =
    form.tdsRatePct.trim() !== '' ? Math.max(0, Number(form.tdsRatePct) || 0) : 0;
  const resolvedVdsRate =
    form.vdsRatePct.trim() !== '' ? Math.max(0, Number(form.vdsRatePct) || 0) : 0;

  const liveTax = useMemo(
    () =>
      calculateSupplierPriceTax({
        buyingPriceInVatTds: Number(form.buyingPriceInVatTds) || 0,
        inputCurrency: form.inputCurrency,
        conversionRate: resolvedConversionRate,
        vatRatePct: resolvedVatRate,
        tdsRatePct: resolvedTdsRate,
        vdsRatePct: resolvedVdsRate,
        taxMode: form.taxMode,
      }),
    [
      form.buyingPriceInVatTds,
      form.inputCurrency,
      resolvedConversionRate,
      resolvedVatRate,
      resolvedTdsRate,
      resolvedVdsRate,
      form.taxMode,
    ]
  );

  const focusProductCodeField = () => {
    window.setTimeout(() => {
      productCodeInputRef.current?.focus();
    }, 120);
  };

  const savePriceBookEntry = (keepSupplierAfterSave: boolean) => {
    if (!can(form.id ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save Price Book entries.', 'error');
      return;
    }
    const cleanSupplier = cleanFinalUpper(form.supplierName);
    const cleanProductCode = cleanFinalUpper(form.productCode);
    const cleanRetailer = cleanFinalUpper(form.retailer);
    const cleanMushak = cleanFinalUpper(form.mushakProductType);
    const cleanApproval = form.approvalStatus || 'Approved';

    if (!cleanSupplier || !cleanProductCode) {
      notify('Supplier Name and Product Code are required.', 'error');
      return;
    }
    if (!cleanRetailer) {
      notify('Please select a Retailer.', 'error');
      return;
    }
    if (!cleanMushak) {
      notify('Please select a Mushak Product Type.', 'error');
      return;
    }

    const existingSupplier = state.supplierMasters.find(
      (s) => cleanFinalUpper(s.name) === cleanSupplier
    );
    const cleanAddress = cleanFinalUpper(form.supplierAddress);
    const cleanContact = cleanFinalUpper(form.contactPerson);
    const cleanPhone = cleanFinalUpper(form.phone);
    const cleanEmail = cleanEmailFinal(form.email);
    const cleanCc = cleanCcEmailsFinal(form.ccEmails);

    let createdSupplierCode: string | null = null;
    if (!existingSupplier) {
      createdSupplierCode = nextSupplierCode;
      upsertSupplierMaster({
        id: `sup-${Date.now()}`,
        supplierCode: createdSupplierCode,
        name: cleanSupplier,
        address: cleanAddress,
        contactPerson: cleanContact,
        phone: cleanPhone,
        email: cleanEmail,
        ccEmails: cleanCc,
        binNo: '',
        tinNo: '',
        bankName: 'DUTCH-BANGLA BANK PLC',
        bankAccount: '',
        routingNumber: '',
        paymentTerms: '30 DAYS CREDIT FROM BILL SUBMISSION',
        currency: form.inputCurrency,
        leadTimeWd: Number(form.agreedLeadTimeWd) || 7,
        rating: 4.5,
        approvalStatus: cleanApproval === 'Approved' ? 'Approved' : 'Under Review',
      });
    }

    const dupError = validateDuplicateActivePriceBook(state.priceBook, {
      id: form.id,
      supplierName: existingSupplier ? cleanFinalUpper(existingSupplier.name) : cleanSupplier,
      productCode: cleanProductCode,
      retailer: cleanRetailer,
      approvalStatus: cleanApproval,
      effectiveFrom: form.effectiveFrom.trim(),
      effectiveTo: form.effectiveTo.trim(),
    });
    if (dupError) {
      notify(dupError, 'error');
      return;
    }

    const item: PriceBookItem = {
      id: form.id || `pb-${Date.now()}`,
      supplierName: existingSupplier ? cleanFinalUpper(existingSupplier.name) : cleanSupplier,
      supplierAddress: cleanAddress,
      contactPerson: cleanContact,
      phone: cleanPhone,
      email: cleanEmail,
      ccEmails: cleanCc,
      retailer: cleanRetailer,
      productCode: cleanProductCode,
      supplierProductCode: cleanFinalUpper(form.supplierProductCode) || undefined,
      productType: cleanFinalUpper(form.productType),
      mushakProductType: cleanMushak as MushakProductType,
      hsCode: cleanFinalUpper(form.hsCode),
      uom: cleanFinalUpper(form.uom) || undefined,
      width: form.width !== '' ? Number(form.width) : undefined,
      length: form.length !== '' ? Number(form.length) : undefined,
      height: form.height !== '' ? Number(form.height) : undefined,
      moq: form.moq !== '' ? Number(form.moq) : undefined,
      isPreferred: form.isPreferred,
      agreedLeadTimeWd: Number(form.agreedLeadTimeWd) || 7,
      weightPerPcsGrams: Number(form.weightPerPcsGrams) || 1,
      developmentStatus: form.developmentStatus || undefined,
      approvalStatus: cleanApproval,
      remarks: cleanFinalUpper(form.remarks) || undefined,
      inputCurrency: form.inputCurrency,
      taxMode: form.taxMode,
      buyingPriceInVatTds: Number(form.buyingPriceInVatTds) || 0,
      conversionRate: resolvedConversionRate,
      vatRatePct: resolvedVatRate,
      tdsRatePct: resolvedTdsRate,
      vdsRatePct: resolvedVdsRate,
      vatAmountBdt: liveTax.vatAmountBdt,
      tdsAmountBdt: liveTax.tdsAmountBdt,
      actualVdsBdt: liveTax.actualVdsBdt,
      netBuyingPriceBdt: liveTax.netBuyingPriceBdt,
      netPoUnitPriceUsd: liveTax.netPoUnitPriceUsd,
      sellingPriceUsd: Number(form.sellingPriceUsd) || 0,
      effectiveFrom: form.effectiveFrom.trim(),
      effectiveTo: form.effectiveTo.trim(),
      updatedAt: new Date().toISOString(),
    };

    if (form.id) {
      const existingEntry = state.priceBook.find((p) => p.id === form.id);
      if (existingEntry) {
        const diff = computePriceBookChangeDiff(existingEntry, item);
        if (diff.hasPriceChanges) {
          // Price/tax changes on existing Price Book entries MUST go through approval workflow
          setPendingRequestDraft({ existing: existingEntry, proposed: item });
          return;
        }
      }
    }

    if (item.isPreferred) {
      state.priceBook
        .filter(
          (p) =>
            p.id !== item.id &&
            p.isPreferred &&
            cleanFinalUpper(p.productCode) === cleanProductCode &&
            cleanFinalUpper(p.retailer) === cleanRetailer
        )
        .forEach((other) => {
          upsertPriceBook({ ...other, isPreferred: false });
        });
    }

    const res = upsertPriceBook(item);
    if (!res.ok) {
      if (res.requiresApproval && form.id) {
        const existingEntry = state.priceBook.find((p) => p.id === form.id);
        if (existingEntry) {
          setPendingRequestDraft({ existing: existingEntry, proposed: item });
          return;
        }
      }
      notify(res.error || 'Could not save Price Book entry.', 'error');
      return;
    }

    notify(
      keepSupplierAfterSave
        ? `Saved ${item.productCode} for ${item.supplierName}. Supplier info kept — enter next product.`
        : form.id
        ? `Updated Price Book details for ${item.productCode} (logged to database history)`
        : createdSupplierCode
        ? `Added new supplier ${item.supplierName} (${createdSupplierCode}) & saved Price Book (${item.productCode})`
        : `Saved Price Book entry for ${item.supplierName} (${item.productCode})`
    );
    setShowAllBuyerOptions(false);
    if (keepSupplierAfterSave) {
      setForm(
        buildClonedSupplierForm({
          supplierName: item.supplierName,
          supplierAddress: item.supplierAddress,
          contactPerson: item.contactPerson,
          phone: item.phone,
          email: item.email,
          ccEmails: item.ccEmails,
          retailer: item.retailer,
          agreedLeadTimeWd: String(item.agreedLeadTimeWd),
          approvalStatus: item.approvalStatus,
          inputCurrency: item.inputCurrency,
          taxMode: item.taxMode || 'Inclusive',
          conversionRate: form.conversionRate || String(item.conversionRate),
          vatRatePct: form.vatRatePct || String(item.vatRatePct),
          tdsRatePct: form.tdsRatePct || String(item.tdsRatePct ?? 5),
          vdsRatePct: form.vdsRatePct || String(item.vdsRatePct ?? 10),
          effectiveFrom: item.effectiveFrom || '',
          effectiveTo: item.effectiveTo || '',
        })
      );
      setClonedFromInfo({
        supplierName: item.supplierName,
        sourceProductCode: item.productCode,
      });
      focusProductCodeField();
    } else {
      setClonedFromInfo(null);
      setForm(EMPTY_PB());
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    savePriceBookEntry(false);
  };

  const handleCloneKeepSupplier = (row: PriceBookItem) => {
    if (!can('Create')) {
      notify('Current user role lacks permission to create Price Book entries.', 'error');
      return;
    }
    const matchedSup = state.supplierMasters.find(
      (s) => cleanFinalUpper(s.name) === cleanFinalUpper(row.supplierName)
    );
    const matchedRet = state.settings.retailers.find(
      (r) => cleanFinalUpper(r) === cleanFinalUpper(row.retailer)
    );
    const resolvedSupplierName = matchedSup ? matchedSup.name : cleanFinalUpper(row.supplierName);
    setShowAllBuyerOptions(false);
    setForm(
      buildClonedSupplierForm({
        supplierName: resolvedSupplierName,
        supplierAddress: matchedSup ? matchedSup.address : row.supplierAddress,
        contactPerson: matchedSup ? matchedSup.contactPerson : row.contactPerson,
        phone: matchedSup ? matchedSup.phone : row.phone,
        email: matchedSup ? matchedSup.email : row.email,
        ccEmails: matchedSup ? matchedSup.ccEmails : row.ccEmails,
        retailer: matchedRet || cleanFinalUpper(row.retailer),
        agreedLeadTimeWd: String(row.agreedLeadTimeWd || matchedSup?.leadTimeWd || 7),
        approvalStatus: row.approvalStatus,
        inputCurrency: row.inputCurrency,
        taxMode: row.taxMode || 'Inclusive',
        conversionRate: String(row.conversionRate),
        vatRatePct: String(row.vatRatePct),
        tdsRatePct: String(row.tdsRatePct ?? 5),
        vdsRatePct: String(row.vdsRatePct ?? 10),
        effectiveFrom: row.effectiveFrom || '',
        effectiveTo: row.effectiveTo || '',
      })
    );
    setClonedFromInfo({
      supplierName: resolvedSupplierName,
      sourceProductCode: cleanFinalUpper(row.productCode),
    });
    notify(
      `Cloned supplier "${resolvedSupplierName}" — enter new Product Code, Specs & Price to save.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
    focusProductCodeField();
  };

  const handleCloneFromCurrentForm = () => {
    if (!can('Create')) {
      notify('Current user role lacks permission to create Price Book entries.', 'error');
      return;
    }
    const resolvedSupplierName = cleanFinalUpper(form.supplierName);
    if (!resolvedSupplierName) {
      notify('Select a Supplier first to clone supplier info.', 'error');
      return;
    }
    const sourceCode = cleanFinalUpper(form.productCode);
    setShowAllBuyerOptions(false);
    setForm(
      buildClonedSupplierForm({
        supplierName: form.supplierName,
        supplierAddress: form.supplierAddress,
        contactPerson: form.contactPerson,
        phone: form.phone,
        email: form.email,
        ccEmails: form.ccEmails,
        retailer: form.retailer,
        agreedLeadTimeWd: form.agreedLeadTimeWd,
        approvalStatus: form.approvalStatus,
        inputCurrency: form.inputCurrency,
        taxMode: form.taxMode,
        conversionRate: form.conversionRate,
        vatRatePct: form.vatRatePct,
        tdsRatePct: form.tdsRatePct,
        vdsRatePct: form.vdsRatePct,
        effectiveFrom: form.effectiveFrom,
        effectiveTo: form.effectiveTo,
      })
    );
    setClonedFromInfo({
      supplierName: resolvedSupplierName,
      sourceProductCode: sourceCode || undefined,
    });
    notify(`Supplier info kept for "${resolvedSupplierName}" — enter new Product details & save.`);
    focusProductCodeField();
  };

  const handleEdit = (row: PriceBookItem) => {
    const matchedSup = state.supplierMasters.find(
      (s) => cleanFinalUpper(s.name) === cleanFinalUpper(row.supplierName)
    );
    const matchedRet = state.settings.retailers.find(
      (r) => cleanFinalUpper(r) === cleanFinalUpper(row.retailer)
    );
    setShowAllBuyerOptions(false);
    setClonedFromInfo(null);
    setForm({
      id: row.id,
      supplierName: matchedSup ? matchedSup.name : cleanFinalUpper(row.supplierName),
      supplierAddress: row.supplierAddress,
      contactPerson: row.contactPerson,
      phone: row.phone,
      email: row.email,
      ccEmails: row.ccEmails,
      retailer: matchedRet || cleanFinalUpper(row.retailer),
      productCode: cleanFinalUpper(row.productCode),
      supplierProductCode: cleanFinalUpper(row.supplierProductCode || ''),
      productType: cleanFinalUpper(row.productType),
      mushakProductType: cleanFinalUpper(row.mushakProductType),
      hsCode: cleanFinalUpper(row.hsCode),
      uom: cleanFinalUpper(row.uom || ''),
      width: row.width !== undefined ? String(row.width) : '',
      length: row.length !== undefined ? String(row.length) : '',
      height: row.height !== undefined ? String(row.height) : '',
      moq: row.moq !== undefined ? String(row.moq) : '',
      isPreferred: Boolean(row.isPreferred),
      agreedLeadTimeWd: String(row.agreedLeadTimeWd),
      weightPerPcsGrams: String(row.weightPerPcsGrams),
      developmentStatus: row.developmentStatus || '',
      approvalStatus: row.approvalStatus,
      remarks: cleanFinalUpper(row.remarks || ''),
      inputCurrency: row.inputCurrency,
      taxMode: row.taxMode || 'Inclusive',
      buyingPriceInVatTds: String(row.buyingPriceInVatTds),
      conversionRate: String(row.conversionRate),
      vatRatePct: String(row.vatRatePct),
      tdsRatePct: String(row.tdsRatePct ?? 5),
      vdsRatePct: String(row.vdsRatePct ?? 10),
      sellingPriceUsd: String(row.sellingPriceUsd),
      effectiveFrom: row.effectiveFrom || '',
      effectiveTo: row.effectiveTo || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectSupplierMaster = (name: string) => {
    const sup = state.supplierMasters.find(
      (s) => cleanFinalUpper(s.name) === cleanFinalUpper(name)
    );
    setForm((prev) => {
      const prevMatched = state.supplierMasters.find(
        (s) => cleanFinalUpper(s.name) === cleanFinalUpper(prev.supplierName)
      );
      if (sup) {
        return {
          ...prev,
          supplierName: sup.name,
          supplierAddress: sup.address,
          contactPerson: sup.contactPerson,
          phone: sup.phone,
          email: sup.email,
          ccEmails: sup.ccEmails,
          agreedLeadTimeWd: String(sup.leadTimeWd),
        };
      }
      // If user clears or types away from a previously auto-filled master supplier, clear stale master details
      if (prevMatched) {
        return {
          ...prev,
          supplierName: cleanTypingUpper(name),
          supplierAddress: '',
          contactPerson: '',
          phone: '',
          email: '',
          ccEmails: '',
          agreedLeadTimeWd: '',
        };
      }
      return {
        ...prev,
        supplierName: cleanTypingUpper(name),
      };
    });
  };

  const handleRetailerChange = (val: string) => {
    if (val === '__ADD_NEW__') {
      handleOpenNewRetailerModal();
      return;
    }
    setShowAllBuyerOptions(false);
    const nextBuyerKey = cleanFinalUpper(val);
    setForm((prev) => {
      if (prev.id || !nextBuyerKey) {
        return { ...prev, retailer: val };
      }
      const nextArtworks = state.artworks.filter(
        (a) => cleanFinalUpper(a.retailer) === nextBuyerKey
      );
      const nextPriceBook = state.priceBook.filter(
        (p) => cleanFinalUpper(p.retailer) === nextBuyerKey
      );

      const prevCode = cleanFinalUpper(prev.productCode);
      const codeExistsForNext =
        !prevCode ||
        nextArtworks.some((a) => cleanFinalUpper(a.productCode) === prevCode) ||
        nextPriceBook.some((p) => cleanFinalUpper(p.productCode) === prevCode);
      const codeExistsInOtherBuyer =
        Boolean(prevCode) &&
        (state.artworks.some(
          (a) =>
            cleanFinalUpper(a.productCode) === prevCode &&
            cleanFinalUpper(a.retailer) !== nextBuyerKey
        ) ||
          state.priceBook.some(
            (p) =>
              cleanFinalUpper(p.productCode) === prevCode &&
              cleanFinalUpper(p.retailer) !== nextBuyerKey
          ));
      const shouldClearCode = Boolean(prevCode) && !codeExistsForNext && codeExistsInOtherBuyer;

      const nextPtSet = new Set(
        [
          ...nextArtworks.map((a) => cleanFinalUpper(a.labelType)),
          ...nextPriceBook.map((p) => cleanFinalUpper(p.productType)),
        ].filter(Boolean)
      );
      const prevPt = cleanFinalUpper(prev.productType);
      const keepPt = !shouldClearCode && prevPt && (nextPtSet.size === 0 || nextPtSet.has(prevPt));

      const nextMushakSet = new Set(
        [
          ...nextPriceBook.map((p) => cleanFinalUpper(p.mushakProductType)),
          ...nextArtworks.map((a) =>
            cleanFinalUpper(inferMushakFromLabelType(a.labelType, allMushakTypeOptions))
          ),
        ].filter(Boolean)
      );
      const prevMushak = cleanFinalUpper(prev.mushakProductType);
      const keepMushak =
        !shouldClearCode && prevMushak && (nextMushakSet.size === 0 || nextMushakSet.has(prevMushak));

      const nextHsSet = new Set(
        nextPriceBook.map((p) => cleanFinalUpper(p.hsCode)).filter(Boolean)
      );
      const prevHs = cleanFinalUpper(prev.hsCode);
      const keepHs = !shouldClearCode && prevHs && (nextHsSet.size === 0 || nextHsSet.has(prevHs));

      const nextUomSet = new Set(
        [
          ...nextArtworks.map((a) => cleanFinalUpper(a.unit)),
          ...nextPriceBook.map((p) => cleanFinalUpper(p.uom || '')),
        ].filter(Boolean)
      );
      const prevUom = cleanFinalUpper(prev.uom);
      const keepUom =
        !shouldClearCode && prevUom && (nextUomSet.size === 0 || nextUomSet.has(prevUom));

      return {
        ...prev,
        retailer: val,
        productCode: shouldClearCode ? '' : prev.productCode,
        productType: keepPt ? prev.productType : '',
        mushakProductType: (keepMushak ? prev.mushakProductType : '') as MushakProductType,
        hsCode: keepHs ? prev.hsCode : '',
        uom: keepUom ? prev.uom : '',
      };
    });
  };

  const handleProductCodeChange = (rawVal: string) => {
    const typingCode = cleanTypingUpper(rawVal);
    const lookupCode = cleanFinalUpper(rawVal);
    setForm((prev) => {
      if (prev.id || !lookupCode) {
        return { ...prev, productCode: typingCode };
      }
      const buyerKey = cleanFinalUpper(prev.retailer);
      const scopedArtworks = buyerKey
        ? state.artworks.filter((a) => cleanFinalUpper(a.retailer) === buyerKey)
        : state.artworks;
      const scopedPriceBook = buyerKey
        ? state.priceBook.filter((p) => cleanFinalUpper(p.retailer) === buyerKey)
        : state.priceBook;

      const artMatch = scopedArtworks.find(
        (a) => cleanFinalUpper(a.productCode) === lookupCode
      );
      const pbMatch =
        scopedPriceBook.find(
          (p) =>
            cleanFinalUpper(p.productCode) === lookupCode &&
            prev.supplierName &&
            cleanFinalUpper(p.supplierName) === cleanFinalUpper(prev.supplierName)
        ) || scopedPriceBook.find((p) => cleanFinalUpper(p.productCode) === lookupCode);

      if (!artMatch && !pbMatch) {
        return { ...prev, productCode: typingCode };
      }

      const rawRetailer = artMatch?.retailer || pbMatch?.retailer || '';
      const matchedRetailer =
        state.settings.retailers.find(
          (r) => cleanFinalUpper(r) === cleanFinalUpper(rawRetailer)
        ) || cleanFinalUpper(rawRetailer);

      const resolvedProductType = cleanFinalUpper(
        pbMatch?.productType || artMatch?.labelType || prev.productType
      );
      const productTypeOpt = allProductTypeOptions.find(
        (o) => o.upperName === resolvedProductType
      );

      const rawMushak =
        pbMatch?.mushakProductType ||
        inferMushakFromLabelType(resolvedProductType, allMushakTypeOptions);
      const matchedMushak =
        allMushakTypeOptions.find((m) => cleanFinalUpper(m) === cleanFinalUpper(rawMushak)) ||
        cleanFinalUpper(rawMushak);
      const mushakOpt = state.productOptions.find(
        (o) =>
          o.category === 'Mushak Product Type' &&
          o.status === 'Active' &&
          cleanFinalUpper(o.name) === cleanFinalUpper(matchedMushak)
      );

      const resolvedHs = cleanFinalUpper(
        pbMatch?.hsCode || productTypeOpt?.defaultHsCode || mushakOpt?.defaultHsCode || prev.hsCode
      );
      const resolvedUom = cleanFinalUpper(pbMatch?.uom || artMatch?.unit || '');

      return {
        ...prev,
        productCode: typingCode,
        retailer: prev.retailer || matchedRetailer,
        productType: resolvedProductType || prev.productType,
        mushakProductType: (matchedMushak || prev.mushakProductType) as MushakProductType,
        hsCode: resolvedHs || prev.hsCode,
        uom: resolvedUom || prev.uom,
        width:
          prev.width ||
          (pbMatch?.width !== undefined
            ? String(pbMatch.width)
            : artMatch?.width
            ? String(artMatch.width)
            : ''),
        length:
          prev.length ||
          (pbMatch?.length !== undefined
            ? String(pbMatch.length)
            : artMatch?.length
            ? String(artMatch.length)
            : ''),
        height:
          prev.height ||
          (pbMatch?.height !== undefined
            ? String(pbMatch.height)
            : artMatch?.customSpecs?.height || ''),
        weightPerPcsGrams:
          prev.weightPerPcsGrams ||
          (pbMatch?.weightPerPcsGrams ? String(pbMatch.weightPerPcsGrams) : ''),
        agreedLeadTimeWd:
          prev.agreedLeadTimeWd ||
          (pbMatch?.agreedLeadTimeWd ? String(pbMatch.agreedLeadTimeWd) : ''),
        developmentStatus:
          prev.developmentStatus ||
          pbMatch?.developmentStatus ||
          (artMatch?.workflowStatus === 'Approved' ? 'Developed' : artMatch ? 'Under Development' : ''),
        approvalStatus:
          prev.approvalStatus ||
          pbMatch?.approvalStatus ||
          (artMatch?.workflowStatus === 'Approved' ? 'Approved' : 'Under Development'),
        remarks:
          prev.remarks ||
          cleanFinalUpper(pbMatch?.remarks || artMatch?.remarks || ''),
      };
    });
  };

  const handleOpenNewSupplierModal = () => {
    setEditingSupplierId(null);
    const prefillNewName = matchedSupplier ? '' : form.supplierName.trim();
    setNewSupForm({
      name: prefillNewName,
      address: prefillNewName ? form.supplierAddress.trim() : '',
      contactPerson: prefillNewName ? form.contactPerson.trim() : '',
      phone: prefillNewName ? form.phone.trim() : '',
      email: prefillNewName ? form.email.trim() : '',
      ccEmails: prefillNewName ? form.ccEmails.trim() : '',
      binNo: '',
      tinNo: '',
      bankName: 'Dutch-Bangla Bank PLC',
      bankAccount: '',
      routingNumber: '',
      paymentTerms: '30 Days Credit from Bill Submission',
      currency: form.inputCurrency,
      leadTimeWd: Number(form.agreedLeadTimeWd) || 7,
      rating: 4.5,
      approvalStatus: 'Approved',
      defaultVdsMode: 'excluding',
      defaultTdsMode: 'excluding',
    });
    setNewSupplierModalOpen(true);
  };

  const handleOpenEditSupplierModal = () => {
    if (!matchedSupplier) return;
    setEditingSupplierId(matchedSupplier.id);
    setNewSupForm({
      name: matchedSupplier.name,
      address: matchedSupplier.address,
      contactPerson: matchedSupplier.contactPerson,
      phone: matchedSupplier.phone,
      email: matchedSupplier.email,
      ccEmails: matchedSupplier.ccEmails,
      binNo: matchedSupplier.binNo,
      tinNo: matchedSupplier.tinNo,
      bankName: matchedSupplier.bankName,
      bankAccount: matchedSupplier.bankAccount,
      routingNumber: matchedSupplier.routingNumber,
      paymentTerms: matchedSupplier.paymentTerms,
      currency: matchedSupplier.currency,
      leadTimeWd: matchedSupplier.leadTimeWd,
      rating: matchedSupplier.rating,
      approvalStatus: matchedSupplier.approvalStatus,
      defaultVdsMode: matchedSupplier.defaultVdsMode === 'including' ? 'including' : 'excluding',
      defaultTdsMode: matchedSupplier.defaultTdsMode === 'including' ? 'including' : 'excluding',
    });
    setNewSupplierModalOpen(true);
  };

  const handleSaveNewSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingSupplierId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save suppliers.', 'error');
      return;
    }
    const cleanName = cleanFinalUpper(newSupForm.name);
    if (!cleanName) {
      notify('Supplier Name is required.', 'error');
      return;
    }
    const duplicate = state.supplierMasters.find(
      (s) => s.id !== editingSupplierId && cleanFinalUpper(s.name) === cleanName
    );
    if (duplicate) {
      handleSelectSupplierMaster(duplicate.name);
      setNewSupplierModalOpen(false);
      setEditingSupplierId(null);
      notify(`Supplier "${duplicate.name}" (${duplicate.supplierCode}) already exists and was selected.`, 'info');
      return;
    }
    const existingSup = editingSupplierId
      ? state.supplierMasters.find((s) => s.id === editingSupplierId)
      : undefined;
    const payload: SupplierMaster = {
      ...newSupForm,
      name: cleanName,
      address: cleanFinalUpper(newSupForm.address),
      contactPerson: cleanFinalUpper(newSupForm.contactPerson),
      phone: cleanFinalUpper(newSupForm.phone),
      email: cleanEmailFinal(newSupForm.email),
      ccEmails: cleanCcEmailsFinal(newSupForm.ccEmails),
      binNo: cleanFinalUpper(newSupForm.binNo),
      tinNo: cleanFinalUpper(newSupForm.tinNo),
      bankName: cleanFinalUpper(newSupForm.bankName),
      bankAccount: cleanFinalUpper(newSupForm.bankAccount),
      routingNumber: cleanFinalUpper(newSupForm.routingNumber),
      paymentTerms: cleanFinalUpper(newSupForm.paymentTerms),
      id: existingSup?.id || `sup-${Date.now()}`,
      supplierCode: existingSup?.supplierCode || nextSupplierCode,
    };
    upsertSupplierMaster(payload);
    setForm((prev) => ({
      ...prev,
      supplierName: payload.name,
      supplierAddress: payload.address,
      contactPerson: payload.contactPerson,
      phone: payload.phone,
      email: payload.email,
      ccEmails: payload.ccEmails,
      agreedLeadTimeWd: String(payload.leadTimeWd),
    }));
    setNewSupplierModalOpen(false);
    setEditingSupplierId(null);
    notify(
      existingSup
        ? `Updated supplier ${payload.name} (${payload.supplierCode}).`
        : `Added new supplier ${payload.name} (${payload.supplierCode}) to Master Data.`,
      'success'
    );
  };

  const handleOpenNewRetailerModal = () => {
    setNewRetForm({
      retailerCode: nextRetailerCode,
      name: '',
      country: '',
      brandReference: '',
    });
    setNewRetailerModalOpen(true);
  };

  const handleSaveNewRetailer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Create')) {
      notify('Current user role lacks permission to add retailers.', 'error');
      return;
    }
    const cleanName = cleanFinalUpper(newRetForm.name);
    const cleanCode = nextRetailerCode;
    if (!cleanName) {
      notify('Retailer Name is required.', 'error');
      return;
    }
    const duplicate = state.retailerMasters.find(
      (r) => cleanFinalUpper(r.name) === cleanName
    );
    if (duplicate) {
      if (duplicate.status !== 'Active') {
        upsertRetailerMaster({ ...duplicate, status: 'Active' });
      }
      setForm((prev) => ({ ...prev, retailer: duplicate.name }));
      setNewRetailerModalOpen(false);
      notify(`Retailer "${duplicate.name}" (${duplicate.retailerCode}) already exists and was selected.`, 'info');
      return;
    }
    const payload: RetailerMaster = {
      id: `ret-${Date.now()}`,
      retailerCode: cleanCode,
      name: cleanName,
      country: cleanFinalUpper(newRetForm.country),
      brandReference: cleanFinalUpper(newRetForm.brandReference) || cleanName,
      status: 'Active',
    };
    upsertRetailerMaster(payload);
    setForm((prev) => ({ ...prev, retailer: payload.name }));
    setNewRetailerModalOpen(false);
    notify(`Added new retailer ${payload.name} (${payload.retailerCode}) to Master Data.`, 'success');
  };

  const handleOpenNewMushakModal = () => {
    setEditingMushakId(null);
    setNewMushakForm({
      name: '',
      defaultHsCode: cleanFinalUpper(form.hsCode),
      description: '',
    });
    setNewMushakModalOpen(true);
  };

  const handleOpenEditMushakModal = () => {
    if (!matchedMushakOption) return;
    setEditingMushakId(matchedMushakOption.id);
    setNewMushakForm({
      name: cleanFinalUpper(matchedMushakOption.name),
      defaultHsCode: cleanFinalUpper(matchedMushakOption.defaultHsCode || ''),
      description: cleanFinalUpper(matchedMushakOption.description || ''),
    });
    setNewMushakModalOpen(true);
  };

  const handleSaveNewMushak = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingMushakId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save Mushak product types.', 'error');
      return;
    }
    const cleanName = cleanFinalUpper(newMushakForm.name);
    if (!cleanName) {
      notify('Mushak Product Type Name is required.', 'error');
      return;
    }
    const duplicate = state.productOptions.find(
      (o) =>
        o.id !== editingMushakId &&
        o.category === 'Mushak Product Type' &&
        cleanFinalUpper(o.name) === cleanName
    );
    if (duplicate) {
      if (duplicate.status !== 'Active') {
        upsertProductOption({ ...duplicate, status: 'Active' });
      }
      setForm((prev) => ({
        ...prev,
        mushakProductType: cleanFinalUpper(duplicate.name) as MushakProductType,
        hsCode:
          !prev.id && duplicate.defaultHsCode
            ? cleanFinalUpper(duplicate.defaultHsCode)
            : prev.hsCode,
      }));
      setNewMushakModalOpen(false);
      setEditingMushakId(null);
      notify(`Mushak Product Type "${duplicate.name}" already exists and was selected.`, 'info');
      return;
    }
    const existingOpt = editingMushakId
      ? state.productOptions.find((o) => o.id === editingMushakId)
      : undefined;
    const cleanHs = cleanFinalUpper(newMushakForm.defaultHsCode);
    const cleanDesc = cleanFinalUpper(newMushakForm.description);
    const payload: ProductOptionMaster = {
      id: existingOpt?.id || `opt-${Date.now()}`,
      code: existingOpt?.code || nextOptionCode,
      category: 'Mushak Product Type',
      name: cleanName,
      defaultHsCode: cleanHs || undefined,
      description: cleanDesc || undefined,
      status: 'Active',
    };
    upsertProductOption(payload);
    setForm((prev) => ({
      ...prev,
      mushakProductType: payload.name as MushakProductType,
      hsCode: cleanHs || prev.hsCode,
    }));
    setNewMushakModalOpen(false);
    setEditingMushakId(null);
    notify(
      existingOpt
        ? `Updated Mushak Product Type "${payload.name}" (${payload.code}).`
        : `Added Mushak Product Type "${payload.name}" (${payload.code}) to Product Master.`,
      'success'
    );
  };

  const handleOpenNewProductTypeModal = () => {
    setEditingProductTypeId(null);
    setNewProductTypeForm({
      category: 'Label / Product Type',
      name: '',
      defaultHsCode: cleanFinalUpper(form.hsCode),
      description: '',
    });
    setNewProductTypeModalOpen(true);
  };

  const handleOpenEditProductTypeModal = () => {
    if (!matchedProductTypeOption) return;
    setEditingProductTypeId(matchedProductTypeOption.id);
    setNewProductTypeForm({
      category:
        matchedProductTypeOption.category === 'Material / Substrate'
          ? 'Material / Substrate'
          : 'Label / Product Type',
      name: cleanFinalUpper(matchedProductTypeOption.name),
      defaultHsCode: cleanFinalUpper(matchedProductTypeOption.defaultHsCode || ''),
      description: cleanFinalUpper(matchedProductTypeOption.description || ''),
    });
    setNewProductTypeModalOpen(true);
  };

  const handleSaveNewProductType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingProductTypeId ? 'Edit' : 'Create')) {
      notify('Current user role lacks permission to save Product Types.', 'error');
      return;
    }
    const cleanName = cleanFinalUpper(newProductTypeForm.name);
    if (!cleanName) {
      notify('Product Type Name is required.', 'error');
      return;
    }
    const duplicate = state.productOptions.find(
      (o) =>
        o.id !== editingProductTypeId &&
        (o.category === 'Label / Product Type' || o.category === 'Material / Substrate') &&
        cleanFinalUpper(o.name) === cleanName
    );
    if (duplicate) {
      if (duplicate.status !== 'Active') {
        upsertProductOption({ ...duplicate, status: 'Active' });
      }
      setForm((prev) => ({
        ...prev,
        productType: cleanFinalUpper(duplicate.name),
        hsCode:
          !prev.id && duplicate.defaultHsCode
            ? cleanFinalUpper(duplicate.defaultHsCode)
            : prev.hsCode,
      }));
      setNewProductTypeModalOpen(false);
      setEditingProductTypeId(null);
      notify(`Product Type "${cleanFinalUpper(duplicate.name)}" already exists and was selected.`, 'info');
      return;
    }
    const existingOpt = editingProductTypeId
      ? state.productOptions.find((o) => o.id === editingProductTypeId)
      : undefined;
    const cleanHs = cleanFinalUpper(newProductTypeForm.defaultHsCode);
    const cleanDesc = cleanFinalUpper(newProductTypeForm.description);
    const payload: ProductOptionMaster = {
      id: existingOpt?.id || `opt-${Date.now()}`,
      code: existingOpt?.code || nextOptionCode,
      category: newProductTypeForm.category,
      name: cleanName,
      defaultHsCode: cleanHs || undefined,
      description: cleanDesc || undefined,
      status: 'Active',
    };
    upsertProductOption(payload);
    setForm((prev) => ({
      ...prev,
      productType: payload.name,
      hsCode: cleanHs || prev.hsCode,
    }));
    setNewProductTypeModalOpen(false);
    setEditingProductTypeId(null);
    notify(
      existingOpt
        ? `Updated Product Type "${payload.name}" (${payload.code}).`
        : `Added Product Type "${payload.name}" (${payload.code}) to Product Master.`,
      'success'
    );
  };

  const handleOpenNewUomModal = () => {
    setNewUomForm({ name: '', description: '' });
    setNewUomModalOpen(true);
  };

  const handleSaveNewUom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Create')) {
      notify('Current user role lacks permission to add UOM options.', 'error');
      return;
    }
    const cleanName = cleanFinalUpper(newUomForm.name);
    if (!cleanName) {
      notify('UOM Name is required.', 'error');
      return;
    }
    const duplicate = state.productOptions.find(
      (o) => o.category === 'Unit of Measure' && cleanFinalUpper(o.name) === cleanName
    );
    if (duplicate) {
      if (duplicate.status !== 'Active') {
        upsertProductOption({ ...duplicate, status: 'Active' });
      }
      setForm((prev) => ({ ...prev, uom: cleanFinalUpper(duplicate.name) }));
      setNewUomModalOpen(false);
      notify(`UOM "${cleanFinalUpper(duplicate.name)}" already exists and was selected.`, 'info');
      return;
    }
    const payload: ProductOptionMaster = {
      id: `opt-${Date.now()}`,
      code: nextOptionCode,
      category: 'Unit of Measure',
      name: cleanName,
      description: cleanFinalUpper(newUomForm.description) || undefined,
      status: 'Active',
    };
    upsertProductOption(payload);
    setForm((prev) => ({ ...prev, uom: payload.name }));
    setNewUomModalOpen(false);
    notify(`Added UOM "${payload.name}" (${payload.code}) to Product Master.`, 'success');
  };

  const pendingApprovals = useMemo(
    () => getAllPendingPriceChangeProposals(state.priceBook, state.auditLogs),
    [state.priceBook, state.auditLogs]
  );

  const pendingProposalById = useMemo(() => {
    const map = new Map<string, PendingPriceChangeProposal>();
    for (const entry of pendingApprovals) {
      map.set(entry.item.id, entry.proposal);
    }
    return map;
  }, [pendingApprovals]);

  const historyCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const pb of state.priceBook) {
      map.set(pb.id, countPriceBookHistoryEvents(pb, state.auditLogs));
    }
    return map;
  }, [state.priceBook, state.auditLogs]);

  const activeHistoryItem = useMemo(
    () => (historyItemId ? state.priceBook.find((p) => p.id === historyItemId) || null : null),
    [historyItemId, state.priceBook]
  );

  const filteredItems = useMemo(() => {
    return state.priceBook.filter((p) => {
      if (statusFilter === 'PENDING_PRICE') {
        if (!pendingProposalById.has(p.id)) return false;
      } else if (statusFilter !== 'ALL' && p.approvalStatus !== statusFilter) {
        return false;
      }
      if (retailerFilter !== 'ALL' && p.retailer !== retailerFilter) return false;
      return true;
    });
  }, [state.priceBook, statusFilter, retailerFilter, pendingProposalById]);

  const columns: DataColumn<PriceBookItem>[] = [
    {
      key: 'supplier',
      header: 'Supplier & Contact',
      sortValue: (r) => r.supplierName,
      render: (r) => (
        <div className="max-w-[205px]">
          <div className="flex items-center gap-1.5">
            <p className="font-bold text-[#0F172A] truncate">{r.supplierName}</p>
            {r.isPreferred && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[9px] font-bold text-[#065F46]">
                <Star className="h-2.5 w-2.5 fill-current" />
                Preferred
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#475569] truncate">
            {r.contactPerson} · {r.phone}
          </p>
          <p className="text-[11px] text-[#64748B] truncate">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product & Mushak',
      sortValue: (r) => r.productCode,
      render: (r) => {
        const dims = [r.width, r.length, r.height].filter((v) => v !== undefined && v > 0);
        return (
          <div>
            <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.productCode}</p>
            <p className="text-[11px] text-[#334155]">
              {r.retailer} · {r.productType ? `${r.productType} · ` : ''}
              {r.mushakProductType}
            </p>
            <p className="text-[11px] text-[#64748B] tabular-nums">
              HS: {r.hsCode}
              {dims.length > 0 ? ` · ${dims.join('×')}${r.uom ? ` ${r.uom}` : ''}` : r.uom ? ` · ${r.uom}` : ''}
              {` · ${r.weightPerPcsGrams}g · ${r.agreedLeadTimeWd} WD`}
              {r.moq ? ` · MOQ ${r.moq.toLocaleString()}` : ''}
            </p>
            {(r.developmentStatus || r.remarks) && (
              <p className="text-[10px] text-[#64748B] truncate max-w-[230px]">
                {r.developmentStatus ? `${r.developmentStatus}` : ''}
                {r.developmentStatus && r.remarks ? ' · ' : ''}
                {r.remarks || ''}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'grossPrice',
      header: 'Entered Rate & Tax Mode',
      align: 'right',
      sortValue: (r) => r.buyingPriceInVatTds,
      render: (r) => (
        <div className="tabular-nums text-xs">
          <p className="font-semibold text-[#0F172A]">
            {r.inputCurrency === 'BDT' ? '৳' : '$'}
            {r.buyingPriceInVatTds.toFixed(4)} ({r.taxMode || 'Inclusive'})
          </p>
          <p className="text-[11px] text-[#64748B]">
            VAT {r.vatRatePct}% · Rate {r.conversionRate}
          </p>
        </div>
      ),
    },
    {
      key: 'taxBreakdown',
      header: 'VAT / TDS / VDS (BDT)',
      align: 'right',
      render: (r) => (
        <div className="tabular-nums text-[11px] text-[#475569]">
          <p>VAT: ৳{r.vatAmountBdt.toFixed(4)}</p>
          <p>
            TDS({r.tdsRatePct ?? 5}%): ৳{r.tdsAmountBdt.toFixed(4)} · VDS({r.vdsRatePct ?? 10}%): ৳{r.actualVdsBdt.toFixed(4)}
          </p>
        </div>
      ),
    },
    {
      key: 'netPoPrice',
      header: 'Net PO Unit Price',
      align: 'right',
      sortValue: (r) => r.netPoUnitPriceUsd,
      render: (r) => (
        <div className="tabular-nums">
          <p className="font-mono-tabular text-xs font-bold text-[#065F46]">
            ${r.netPoUnitPriceUsd.toFixed(5)}
          </p>
          <p className="text-[11px] text-[#64748B]">Net ৳{r.netBuyingPriceBdt.toFixed(4)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Approval & Validity',
      sortValue: (r) => r.approvalStatus,
      render: (r) => {
        const pending = pendingProposalById.get(r.id);
        return (
          <div>
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge label={r.approvalStatus} tone={getToneForStatus(r.approvalStatus)} />
              {pending && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#F59E0B] text-[9px] font-bold text-[#B45309]">
                  <Clock className="h-2.5 w-2.5" />
                  Price Approval Pending
                </span>
              )}
            </div>
            {pending && (
              <p className="text-[10px] font-mono-tabular font-semibold text-[#B45309] mt-0.5">
                Proposed: ${pending.proposedItem.netPoUnitPriceUsd.toFixed(5)}
              </p>
            )}
            <p className="text-[10px] font-mono-tabular text-[#64748B] mt-0.5">
              {formatDate(r.effectiveFrom)} → {formatDate(r.effectiveTo)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => {
        const pending = pendingProposalById.get(r.id);
        const histCount = historyCountById.get(r.id) || 0;
        return (
          <div className="inline-flex items-center gap-1">
            {pending && isSuperAdmin && (
              <button
                type="button"
                onClick={() => setDecisionTarget({ item: r, proposal: pending })}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#059669] text-white text-[10px] font-bold hover:bg-[#047857]"
                title="Super Admin: Review & Approve / Reject Pending Price Change"
              >
                <ShieldCheck className="h-3 w-3" />
                <span>Review</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHistoryItemId(r.id)}
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9] text-[10px] font-semibold"
              title="View Complete Database Change & Price Approval History"
            >
              <History className="h-3.5 w-3.5 text-[#1D4ED8]" />
              {histCount > 0 && <span className="tabular-nums">{histCount}</span>}
            </button>
            <button
              type="button"
              onClick={() => setCompareProductCode(r.productCode)}
              className="p-1.5 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
              title="Compare Suppliers for this Product"
            >
              <Scale className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleCloneKeepSupplier(r)}
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE] text-[10px] font-semibold"
              title="Clone Supplier Info & Add New Product"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              <span>Clone</span>
            </button>
            <button
              type="button"
              onClick={() => handleEdit(r)}
              className="p-1.5 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
              title="Edit Price Book (Price edits require Approval)"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!can('Delete Draft')) {
                  notify('Permission denied.', 'error');
                  return;
                }
                setDeleteConfirmItem(r);
              }}
              className="p-1.5 rounded-md border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
              title="Delete Entry"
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
  const isEditing = Boolean(form.id);

  const selectedSupplierValue = matchedSupplier ? matchedSupplier.name : form.supplierName;
  const hasExactSupplierOption = state.supplierMasters.some(
    (s) => s.name === selectedSupplierValue
  );
  const selectedRetailerValue =
    state.settings.retailers.find((r) => cleanFinalUpper(r) === cleanFinalUpper(form.retailer)) ||
    form.retailer;

  const mainFormFieldItems = [
    {
      key: 'supplierName',
      label: 'Supplier Name *',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      extraLabelActions: (
        <div className="inline-flex items-center gap-1.5 shrink-0">
          {matchedSupplier && (
            <button
              type="button"
              onClick={handleOpenEditSupplierModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#334155] hover:text-[#9E1B32] hover:underline whitespace-nowrap"
            >
              <Edit3 className="h-3 w-3" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenNewSupplierModal}
            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
          >
            <UserPlus className="h-3 w-3" />
            <span>+ New</span>
          </button>
        </div>
      ),
      render: () => (
        <>
          <select
            required
            value={selectedSupplierValue}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__ADD_NEW__') {
                handleOpenNewSupplierModal();
                return;
              }
              handleSelectSupplierMaster(val);
            }}
            className={inputCls}
          >
            <option value="" />
            <option value="__ADD_NEW__">+ Add New Supplier...</option>
            {state.supplierMasters.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name} ({s.supplierCode})
              </option>
            ))}
            {selectedSupplierValue.trim() && !hasExactSupplierOption && (
              <option value={selectedSupplierValue}>{selectedSupplierValue} (New)</option>
            )}
          </select>
          {form.supplierName.trim() && !matchedSupplier && (
            <p className="mt-1 text-[10px] font-semibold text-[#047857] truncate">
              New ({nextSupplierCode}) — auto saved
            </p>
          )}
        </>
      ),
    },
    {
      key: 'retailer',
      label: 'Retailer *',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      extraLabelActions: (
        <button
          type="button"
          onClick={handleOpenNewRetailerModal}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap shrink-0"
        >
          <Plus className="h-3 w-3" />
          <span>+ New</span>
        </button>
      ),
      render: () => (
        <select
          required
          value={selectedRetailerValue}
          onChange={(e) => handleRetailerChange(e.target.value)}
          className={inputCls}
        >
          <option value="" />
          <option value="__ADD_NEW__">+ Add New Retailer...</option>
          {state.settings.retailers.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
          {selectedRetailerValue && !state.settings.retailers.includes(selectedRetailerValue) && (
            <option value={selectedRetailerValue}>{selectedRetailerValue}</option>
          )}
        </select>
      ),
    },
    {
      key: 'productType',
      label: 'Product Type',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      extraLabelActions: (
        <div className="inline-flex items-center gap-1 shrink-0">
          {matchedProductTypeOption && (
            <button
              type="button"
              onClick={handleOpenEditProductTypeModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#334155] hover:text-[#9E1B32] hover:underline whitespace-nowrap"
            >
              <Edit3 className="h-3 w-3" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenNewProductTypeModal}
            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            <span>+ New</span>
          </button>
        </div>
      ),
      render: () => (
        <select
          value={cleanFinalUpper(form.productType)}
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__ADD_NEW__') {
              handleOpenNewProductTypeModal();
              return;
            }
            if (val === '__SHOW_ALL__') {
              setShowAllBuyerOptions(true);
              return;
            }
            const upperVal = cleanFinalUpper(val);
            const buyerPbMatch = buyerPriceBook.find(
              (p) => cleanFinalUpper(p.productType) === upperVal
            );
            const match = productTypeOptions.find((o) => o.upperName === upperVal);
            const resolvedHs = cleanFinalUpper(
              buyerPbMatch?.hsCode || match?.defaultHsCode || ''
            );
            const resolvedMushak = cleanFinalUpper(
              buyerPbMatch?.mushakProductType ||
                inferMushakFromLabelType(upperVal, allMushakTypeOptions)
            );
            const resolvedUom = cleanFinalUpper(buyerPbMatch?.uom || '');
            setForm((prev) => ({
              ...prev,
              productType: val,
              hsCode: !prev.id && resolvedHs ? resolvedHs : prev.hsCode,
              mushakProductType: (!prev.id && !prev.mushakProductType && resolvedMushak
                ? resolvedMushak
                : prev.mushakProductType) as MushakProductType,
              uom: !prev.id && !prev.uom && resolvedUom ? resolvedUom : prev.uom,
            }));
          }}
          className={inputCls}
        >
          <option value="" />
          <option value="__ADD_NEW__">+ Add New Product Type...</option>
          {productTypeOptions.map((o) => (
            <option key={o.id} value={o.upperName}>
              {o.upperName}
            </option>
          ))}
          {form.productType &&
            !productTypeOptions.some((o) => o.upperName === cleanFinalUpper(form.productType)) && (
              <option value={cleanFinalUpper(form.productType)}>
                {cleanFinalUpper(form.productType)}
              </option>
            )}
          {hasHiddenMasterProductTypes && (
            <option value="__SHOW_ALL__">Show All Master Options...</option>
          )}
        </select>
      ),
    },
    {
      key: 'productCode',
      label: 'Product Code *',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      extraLabelActions: selectedBuyerKey ? (
        <span className="text-[10px] font-semibold text-[#047857] truncate">
          {productCodeDirectory.length} items
        </span>
      ) : null,
      render: () => (
        <>
          <input
            ref={productCodeInputRef}
            type="text"
            required
            list="artwork-product-codes"
            value={form.productCode}
            onChange={(e) => handleProductCodeChange(e.target.value)}
            onBlur={(e) =>
              setForm((prev) => ({ ...prev, productCode: cleanFinalUpper(e.target.value) }))
            }
            placeholder={clonedFromInfo ? 'Enter new Product Code...' : undefined}
            className={`${inputCls} uppercase font-mono-tabular ${
              clonedFromInfo && !form.productCode
                ? 'border-[#2563EB] ring-1 ring-[#93C5FD] bg-[#EFF6FF]/40'
                : ''
            }`}
          />
          <datalist id="artwork-product-codes">
            {productCodeDirectory.map((item) => (
              <option key={item.code} value={item.code}>
                {item.hint}
              </option>
            ))}
          </datalist>
        </>
      ),
    },
    {
      key: 'mushakProductType',
      label: 'Mushak Product Type *',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      extraLabelActions: (
        <div className="inline-flex items-center gap-1 shrink-0">
          {matchedMushakOption && (
            <button
              type="button"
              onClick={handleOpenEditMushakModal}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#334155] hover:text-[#9E1B32] hover:underline whitespace-nowrap"
            >
              <Edit3 className="h-3 w-3" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenNewMushakModal}
            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            <span>+ New</span>
          </button>
        </div>
      ),
      render: () => (
        <select
          required
          value={cleanFinalUpper(form.mushakProductType)}
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__ADD_NEW__') {
              handleOpenNewMushakModal();
              return;
            }
            if (val === '__SHOW_ALL__') {
              setShowAllBuyerOptions(true);
              return;
            }
            const upperVal = cleanFinalUpper(val);
            const buyerPbMatch = buyerPriceBook.find(
              (p) => cleanFinalUpper(p.mushakProductType) === upperVal && p.hsCode
            );
            const match = state.productOptions.find(
              (o) =>
                o.category === 'Mushak Product Type' &&
                o.status === 'Active' &&
                cleanFinalUpper(o.name) === upperVal
            );
            const resolvedHs = cleanFinalUpper(
              buyerPbMatch?.hsCode || match?.defaultHsCode || ''
            );
            setForm((prev) => ({
              ...prev,
              mushakProductType: val as MushakProductType,
              hsCode: !prev.id && resolvedHs ? resolvedHs : prev.hsCode,
            }));
          }}
          className={inputCls}
        >
          <option value="" />
          <option value="__ADD_NEW__">+ Add New Mushak Type...</option>
          {mushakTypeOptions.map((mt) => (
            <option key={mt} value={mt}>
              {mt}
            </option>
          ))}
          {hasHiddenMasterMushakTypes && (
            <option value="__SHOW_ALL__">Show All Master Options...</option>
          )}
        </select>
      ),
    },
    {
      key: 'hsCode',
      label: 'HS Code',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <>
          <input
            type="text"
            list="buyer-hs-codes"
            value={form.hsCode}
            onChange={(e) => setForm({ ...form, hsCode: cleanTypingUpper(e.target.value) })}
            onBlur={(e) =>
              setForm((prev) => ({ ...prev, hsCode: cleanFinalUpper(e.target.value) }))
            }
            className={`${inputCls} uppercase font-mono-tabular`}
          />
          <datalist id="buyer-hs-codes">
            {hsCodeDirectory.map((item) => (
              <option key={item.code} value={item.code}>
                {item.hint}
              </option>
            ))}
          </datalist>
        </>
      ),
    },
    {
      key: 'uom',
      label: 'UOM',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      extraLabelActions: (
        <button
          type="button"
          onClick={handleOpenNewUomModal}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9E1B32] hover:underline whitespace-nowrap shrink-0"
        >
          <Plus className="h-3 w-3" />
          <span>+ New</span>
        </button>
      ),
      render: () => (
        <select
          value={cleanFinalUpper(form.uom)}
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__ADD_NEW__') {
              handleOpenNewUomModal();
              return;
            }
            if (val === '__SHOW_ALL__') {
              setShowAllBuyerOptions(true);
              return;
            }
            setForm({ ...form, uom: val });
          }}
          className={inputCls}
        >
          <option value="" />
          <option value="__ADD_NEW__">+ Add New UOM...</option>
          {uomOptions.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
          {hasHiddenMasterUoms && (
            <option value="__SHOW_ALL__">Show All Master Options...</option>
          )}
        </select>
      ),
    },
    {
      key: 'width',
      label: 'Width',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="number"
          step="0.01"
          min="0"
          value={form.width}
          onChange={(e) => setForm({ ...form, width: e.target.value })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'length',
      label: 'Length',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="number"
          step="0.01"
          min="0"
          value={form.length}
          onChange={(e) => setForm({ ...form, length: e.target.value })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'height',
      label: 'Height',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="number"
          step="0.01"
          min="0"
          value={form.height}
          onChange={(e) => setForm({ ...form, height: e.target.value })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'approvalStatus',
      label: 'Approval Status *',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <select
          required
          value={form.approvalStatus}
          onChange={(e) =>
            setForm({ ...form, approvalStatus: e.target.value as ApprovalStatus | '' })
          }
          className={inputCls}
        >
          <option value="" />
          <option value="Approved">Approved</option>
          <option value="Under Development">Under Development</option>
        </select>
      ),
    },
    {
      key: 'agreedLeadTimeWd',
      label: 'Agreed Lead Time (WD)',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="number"
          min="1"
          value={form.agreedLeadTimeWd}
          onChange={(e) => setForm({ ...form, agreedLeadTimeWd: e.target.value })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'sellingPriceUsd',
      label: 'Customer Selling Price (USD)',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="number"
          step="0.0001"
          value={form.sellingPriceUsd}
          onChange={(e) => setForm({ ...form, sellingPriceUsd: e.target.value })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'effectiveFrom',
      label: 'Effective From',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <DateInput
          value={form.effectiveFrom}
          onChange={(val) => setForm({ ...form, effectiveFrom: val })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'effectiveTo',
      label: 'Effective To',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <DateInput
          value={form.effectiveTo}
          onChange={(val) => setForm({ ...form, effectiveTo: val })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'moq',
      label: 'MOQ (Pcs)',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="number"
          min="0"
          value={form.moq}
          onChange={(e) => setForm({ ...form, moq: e.target.value })}
          className={inputCls}
        />
      ),
    },
    {
      key: 'supplierProductCode',
      label: 'Supplier Item Ref',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="text"
          value={form.supplierProductCode}
          onChange={(e) =>
            setForm({ ...form, supplierProductCode: cleanTypingUpper(e.target.value) })
          }
          onBlur={(e) =>
            setForm((prev) => ({
              ...prev,
              supplierProductCode: cleanFinalUpper(e.target.value),
            }))
          }
          className={`${inputCls} uppercase`}
        />
      ),
    },
    {
      key: 'remarks',
      label: 'Remarks',
      labelClassName: 'block text-[11px] font-semibold text-[#334155]',
      render: () => (
        <input
          type="text"
          value={form.remarks}
          onChange={(e) => setForm({ ...form, remarks: cleanTypingUpper(e.target.value) })}
          onBlur={(e) =>
            setForm((prev) => ({ ...prev, remarks: cleanFinalUpper(e.target.value) }))
          }
          className={`${inputCls} uppercase`}
        />
      ),
    },
  ];

  const taxEnginePanel = (
    <div className="rounded-md border border-[#A7F3D0] bg-white p-3 space-y-2">
      {isEditing && (
        <div className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#78350F] flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 text-[#D97706] shrink-0" />
          <span>
            <strong>Price Change Control (Super Admin Only):</strong> Modifying any buying price, currency, FX rate, tax %, or selling price on an existing item submits a{' '}
            <strong>Pending Approval Request</strong> for <strong>Super Admin</strong>. Approved prices apply <strong>ONLY to NEW POs</strong> — existing & completed POs keep their original rate.
          </span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-bold text-[#065F46]">
          <Calculator className="h-4 w-4 text-[#10B981]" />
          <span>Live Tax & Currency Engine (Bangladesh VAT / TDS / VDS)</span>
        </div>
        <div className="flex items-center gap-1.5">
          {(['Inclusive', 'Exclusive'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setForm({ ...form, taxMode: m })}
              className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
                form.taxMode === m
                  ? 'bg-[#10B981] text-white border-[#10B981]'
                  : 'bg-white text-[#334155] border-[#94A3B8]'
              }`}
            >
              {m} VAT
            </button>
          ))}
        </div>
      </div>

      <ArrangeableFieldGrid
        layoutId="pricebook:tax-inputs"
        gridClassName="grid grid-cols-2 sm:grid-cols-6 gap-2.5"
        items={[
          {
            key: 'currency',
            label: 'Currency',
            labelClassName: labelCls,
            render: () => (
              <select
                value={form.inputCurrency}
                onChange={(e) =>
                  setForm({ ...form, inputCurrency: e.target.value as CurrencyCode })
                }
                className={inputCls}
              >
                <option value="BDT">BDT (৳)</option>
                <option value="USD">USD ($)</option>
              </select>
            ),
          },
          {
            key: 'buyingPrice',
            label: 'Buying Price',
            labelClassName: labelCls,
            render: () => (
              <input
                type="number"
                step="0.0001"
                value={form.buyingPriceInVatTds}
                onChange={(e) => setForm({ ...form, buyingPriceInVatTds: e.target.value })}
                className={inputCls}
              />
            ),
          },
          {
            key: 'convRate',
            label: 'Conv Rate',
            labelClassName: labelCls,
            render: () => (
              <input
                type="number"
                step="0.01"
                value={form.conversionRate}
                onChange={(e) => setForm({ ...form, conversionRate: e.target.value })}
                className={inputCls}
              />
            ),
          },
          {
            key: 'vatPct',
            label: 'VAT %',
            labelClassName: labelCls,
            render: () => (
              <input
                type="number"
                step="0.1"
                value={form.vatRatePct}
                onChange={(e) => setForm({ ...form, vatRatePct: e.target.value })}
                className={inputCls}
              />
            ),
          },
          {
            key: 'tdsPct',
            label: 'TDS %',
            labelClassName: labelCls,
            render: () => (
              <input
                type="number"
                step="0.1"
                value={form.tdsRatePct}
                onChange={(e) => setForm({ ...form, tdsRatePct: e.target.value })}
                className={inputCls}
              />
            ),
          },
          {
            key: 'vdsPct',
            label: 'VDS %',
            labelClassName: labelCls,
            render: () => (
              <input
                type="number"
                step="0.1"
                value={form.vdsRatePct}
                onChange={(e) => setForm({ ...form, vdsRatePct: e.target.value })}
                className={inputCls}
              />
            ),
          },
        ]}
      />

      <ArrangeableBlockGrid
        layoutId="pricebook:tax-cards"
        gridClassName="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1.5 border-t border-[#E2E8F0]"
        items={[
          {
            key: 'vatAmount',
            title: 'VAT Amount',
            render: () => (
              <div className="rounded bg-[#F8FAFC] p-2 border border-[#CBD5E1] h-full">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">VAT Amount</p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#0F172A]">
                  ৳{liveTax.vatAmountBdt.toFixed(4)}
                </p>
              </div>
            ),
          },
          {
            key: 'tdsAmount',
            title: 'TDS Amount',
            render: () => (
              <div className="rounded bg-[#F8FAFC] p-2 border border-[#CBD5E1] h-full">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                  TDS ({form.tdsRatePct !== '' ? `${form.tdsRatePct}%` : '0%'})
                </p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#0F172A]">
                  ৳{liveTax.tdsAmountBdt.toFixed(4)}
                </p>
              </div>
            ),
          },
          {
            key: 'actualVds',
            title: 'Actual VDS',
            render: () => (
              <div className="rounded bg-[#F8FAFC] p-2 border border-[#CBD5E1] h-full">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                  Actual VDS ({form.vdsRatePct !== '' ? `${form.vdsRatePct}%` : '0%'})
                </p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#0F172A]">
                  ৳{liveTax.actualVdsBdt.toFixed(4)}
                </p>
              </div>
            ),
          },
          {
            key: 'netBuyingBdt',
            title: 'Net Buying Price (BDT)',
            render: () => (
              <div className="rounded bg-[#ECFDF5] p-2 border border-[#6EE7B7] h-full">
                <p className="text-[10px] font-semibold uppercase text-[#047857]">
                  Net Buying Price (BDT)
                </p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#065F46]">
                  ৳{liveTax.netBuyingPriceBdt.toFixed(4)}
                </p>
              </div>
            ),
          },
          {
            key: 'netPoUsd',
            title: 'Net PO Unit Price (USD)',
            render: () => (
              <div className="rounded bg-[#F9EBEE] p-2 border border-[#F3C5CD] h-full">
                <p className="text-[10px] font-semibold uppercase text-[#881337]">
                  Net PO Unit Price (USD)
                </p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#9E1B32]">
                  ${liveTax.netPoUnitPriceUsd.toFixed(6)}
                </p>
              </div>
            ),
          },
        ]}
      />
    </div>
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-[#0F172A]">
            Supplier & Price Book Master
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShortcutImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#065F46] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] shadow-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Quick Import (Excel / Paste)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportPriceBookToExcel(filteredItems);
              notify('Exported Supplier Price Book to .xlsx');
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
          >
            <Download className="h-3.5 w-3.5 text-[#9E1B32]" />
            <span>Export Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Section 01: Supplier & Tax Calculator */}
      <MintSection
        compact
        stepNumber="01"
        title={
          form.id
            ? `Edit Price Book (${form.supplierName} — ${form.productCode})`
            : clonedFromInfo
            ? `Clone Product Entry (Supplier Kept: ${clonedFromInfo.supplierName})`
            : 'Supplier Master & Auto Tax/Currency Pricing'
        }
      >
        <form onSubmit={handleSubmit} className="space-y-2.5">
          {clonedFromInfo && !form.id && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E3A8A]">
              <div className="flex items-center gap-2 min-w-0">
                <CopyPlus className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                <p className="leading-snug">
                  <span className="font-bold">Supplier info cloned for {clonedFromInfo.supplierName}</span>
                  {clonedFromInfo.sourceProductCode ? (
                    <span className="text-[#3B82F6] font-mono-tabular">
                      {' '}
                      (from {clonedFromInfo.sourceProductCode})
                    </span>
                  ) : null}
                  <span className="text-[#1E40AF]">
                    {' '}
                    — Supplier, tax & currency settings are pre-filled. Just enter the new Product details & save.
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClonedFromInfo(null);
                  setShowAllBuyerOptions(false);
                  setForm(EMPTY_PB());
                }}
                className="inline-flex items-center gap-1 rounded border border-[#93C5FD] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] shrink-0"
              >
                <X className="h-3 w-3" />
                <span>Clear All</span>
              </button>
            </div>
          )}
          {/* Main 6-Column Grid: 3 Rows of 6 Uniform Equal-Width Fields */}
          <ArrangeableFieldGrid
            layoutId="pricebook:main-form"
            gridClassName="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5"
            items={mainFormFieldItems}
          />

          {/* Supplier Contact Info Panel (Editable when modifying supplier / existing entry) */}
          {isEditing && (
            <div className="rounded-md border border-[#A7F3D0] bg-white p-3 space-y-2">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[#047857]" />
                  <h3 className="text-xs font-bold text-[#065F46]">
                    Supplier Contact Details ({form.supplierName})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleOpenEditSupplierModal}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9E1B32] hover:underline"
                >
                  <Edit3 className="h-3 w-3" />
                  <span>Edit in Master Modal</span>
                </button>
              </div>
              <ArrangeableFieldGrid
                layoutId="pricebook:contact-form"
                gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
                items={[
                  {
                    key: 'supplierAddress',
                    label: 'Supplier Address',
                    labelClassName: labelCls,
                    className: 'sm:col-span-2',
                    render: () => (
                      <input
                        type="text"
                        value={form.supplierAddress}
                        onChange={(e) =>
                          setForm({ ...form, supplierAddress: cleanTypingUpper(e.target.value) })
                        }
                        onBlur={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            supplierAddress: cleanFinalUpper(e.target.value),
                          }))
                        }
                        className={inputCls}
                      />
                    ),
                  },
                  {
                    key: 'contactPerson',
                    label: 'Contact Person',
                    labelClassName: labelCls,
                    render: () => (
                      <input
                        type="text"
                        value={form.contactPerson}
                        onChange={(e) =>
                          setForm({ ...form, contactPerson: cleanTypingUpper(e.target.value) })
                        }
                        onBlur={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            contactPerson: cleanFinalUpper(e.target.value),
                          }))
                        }
                        className={inputCls}
                      />
                    ),
                  },
                  {
                    key: 'phone',
                    label: 'Phone',
                    labelClassName: labelCls,
                    render: () => (
                      <input
                        type="text"
                        value={form.phone}
                        onChange={(e) =>
                          setForm({ ...form, phone: cleanTypingUpper(e.target.value) })
                        }
                        onBlur={(e) =>
                          setForm((prev) => ({ ...prev, phone: cleanFinalUpper(e.target.value) }))
                        }
                        className={inputCls}
                      />
                    ),
                  },
                  {
                    key: 'email',
                    label: 'Email',
                    labelClassName: labelCls,
                    render: () => (
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) =>
                          setForm({ ...form, email: cleanEmailTyping(e.target.value) })
                        }
                        onBlur={(e) =>
                          setForm((prev) => ({ ...prev, email: cleanEmailFinal(e.target.value) }))
                        }
                        className={inputCls}
                      />
                    ),
                  },
                  {
                    key: 'ccEmails',
                    label: 'CC Emails',
                    labelClassName: labelCls,
                    className: 'sm:col-span-2',
                    render: () => (
                      <input
                        type="text"
                        value={form.ccEmails}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            ccEmails: e.target.value
                              .replace(/^\s+/, '')
                              .replace(/\s{2,}/g, ' '),
                          })
                        }
                        onBlur={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            ccEmails: cleanCcEmailsFinal(e.target.value),
                          }))
                        }
                        className={inputCls}
                      />
                    ),
                  },
                ]}
              />
            </div>
          )}

          {/* Live Tax & Currency Engine Panel */}
          {taxEnginePanel}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {(form.id ||
              clonedFromInfo ||
              form.supplierName ||
              form.productCode ||
              form.retailer ||
              form.productType ||
              form.mushakProductType ||
              form.hsCode ||
              form.uom ||
              form.width ||
              form.length ||
              form.height ||
              form.agreedLeadTimeWd ||
              form.sellingPriceUsd ||
              form.effectiveFrom ||
              form.effectiveTo ||
              form.approvalStatus ||
              form.developmentStatus ||
              form.remarks ||
              form.buyingPriceInVatTds ||
              form.conversionRate ||
              form.vatRatePct ||
              form.tdsRatePct ||
              form.vdsRatePct) && (
              <button
                type="button"
                onClick={() => {
                  setShowAllBuyerOptions(false);
                  setClonedFromInfo(null);
                  setForm(EMPTY_PB());
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#94A3B8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{form.id ? 'Cancel Edit' : 'Clear Form'}</span>
              </button>
            )}
            {form.id && form.supplierName && (
              <button
                type="button"
                onClick={handleCloneFromCurrentForm}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
                title="Keep Supplier info and clear Product details to add another product"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                <span>Clone Supplier (New Product)</span>
              </button>
            )}
            {!form.id && form.supplierName && (
              <button
                type="button"
                onClick={() => savePriceBookEntry(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors"
                title="Save this product and keep Supplier info pre-filled for the next product"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                <span>Save &amp; Add Next Product</span>
              </button>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#9E1B32] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors"
            >
              {form.id ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{form.id ? 'Update Price Book' : 'Save to Price Book'}</span>
            </button>
          </div>
        </form>
      </MintSection>

      {/* Pending Price Change Approvals Queue */}
      {pendingApprovals.length > 0 && (
        <div className="rounded-lg border border-[#F59E0B] bg-[#FFFBEB] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#D97706]" />
              <div>
                <h3 className="text-xs font-bold text-[#78350F]">
                  Pending Supplier Price Change Approvals ({pendingApprovals.length})
                </h3>
              </div>
            </div>
            {!isSuperAdmin && (
              <span className="text-[11px] font-semibold text-[#B45309] bg-white border border-[#FDE68A] rounded px-2 py-0.5">
                Awaiting Super Admin Approval Only
              </span>
            )}
          </div>
          <div className="overflow-x-auto rounded-md border border-[#FDE68A] bg-white">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#FEF3C7]/60 text-[10px] uppercase text-[#78350F] border-b border-[#FDE68A]">
                  <th className="py-1.5 px-2.5 text-left">Product & Supplier</th>
                  <th className="py-1.5 px-2.5 text-right">Current Net PO</th>
                  <th className="py-1.5 px-2.5 text-right">Proposed Net PO</th>
                  <th className="py-1.5 px-2.5 text-left">Requested By & Time</th>
                  <th className="py-1.5 px-2.5 text-left">Reason</th>
                  <th className="py-1.5 px-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FEF3C7]">
                {pendingApprovals.map(({ item, proposal }) => (
                  <tr key={proposal.requestLogId} className="hover:bg-[#FFFBEB]/50">
                    <td className="py-2 px-2.5">
                      <p className="font-mono-tabular font-bold text-[#9E1B32]">{item.productCode}</p>
                      <p className="text-[11px] text-[#334155]">
                        {item.supplierName} · {item.retailer}
                      </p>
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono-tabular text-[#475569]">
                      <p>${item.netPoUnitPriceUsd.toFixed(5)}</p>
                      <p className="text-[10px] text-[#64748B]">
                        Sell ${item.sellingPriceUsd.toFixed(5)}
                      </p>
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono-tabular font-bold text-[#065F46]">
                      <p>${proposal.proposedItem.netPoUnitPriceUsd.toFixed(5)}</p>
                      <p className="text-[10px] text-[#047857]">
                        Sell ${proposal.proposedItem.sellingPriceUsd.toFixed(5)}
                      </p>
                    </td>
                    <td className="py-2 px-2.5 text-[11px]">
                      <p className="font-semibold text-[#0F172A]">{proposal.requestedBy}</p>
                      <p className="font-mono-tabular text-[10px] text-[#64748B]">
                        {formatDateTime(proposal.requestedAt)}
                      </p>
                    </td>
                    <td className="py-2 px-2.5 text-[11px] text-[#334155] max-w-[240px]">
                      {proposal.reason}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHistoryItemId(item.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#CBD5E1] text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                        >
                          <History className="h-3 w-3 text-[#1D4ED8]" />
                          <span>History</span>
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => setDecisionTarget({ item, proposal })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-semibold"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Approve / Reject</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ModuleApprovalStatusStrip
        requestTypes={['PRICE_BOOK_CHANGE']}
        title="Price Book Change Request Status (Pending / Approved / Rejected)"
      />

      {/* Section 02: Price Book Table */}
      <MintSection
        compact
        stepNumber="02"
        title="Approved Supplier Price Book"
      >
        <DataTable
          compact
          data={filteredItems}
          columns={columns}
          rowKey={(r) => r.id}
          searchPlaceholder="Search supplier, product code, HS code, Mushak type..."
          searchFilter={(r, q) =>
            [
              r.supplierName,
              r.contactPerson,
              r.productCode,
              r.productType,
              r.mushakProductType,
              r.hsCode,
              r.retailer,
              r.uom || '',
              r.developmentStatus || '',
              r.remarks || '',
            ]
              .join(' ')
              .toLowerCase()
              .includes(q)
          }
          filterToolbar={
            <>
              <select
                value={retailerFilter}
                onChange={(e) => setRetailerFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
              >
                <option value="ALL">All Retailers</option>
                {state.settings.retailers.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={FILTER_CONTROL_CLS}
              >
                <option value="ALL">All Statuses</option>
                <option value="Approved">Approved</option>
                <option value="Under Development">Under Development</option>
                <option value="PENDING_PRICE">
                  Pending Price Approval ({pendingApprovals.length})
                </option>
              </select>
            </>
          }
        />
      </MintSection>

      {/* Supplier Price Comparison Modal */}
      {compareProductCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">
                    Supplier Price & Lead Time Comparison — {compareProductCode}
                  </h2>
                  <p className="text-[11px] text-white/80">
                    Compare approved & under-development suppliers and set the preferred supplier for Customer PI & PO routing
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompareProductCode(null)}
                className="p-1.5 rounded-lg hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-y border-[#E2E8F0] text-[#475569]">
                    <th className="py-2 px-3 text-left">Supplier</th>
                    <th className="py-2 px-3 text-left">Retailer</th>
                    <th className="py-2 px-3 text-right">Net PO ($/pc)</th>
                    <th className="py-2 px-3 text-right">Net BDT</th>
                    <th className="py-2 px-3 text-right">Lead Time</th>
                    <th className="py-2 px-3 text-right">MOQ</th>
                    <th className="py-2 px-3 text-left">Validity</th>
                    <th className="py-2 px-3 text-center">Status</th>
                    <th className="py-2 px-3 text-right">Preferred</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {state.priceBook
                    .filter(
                      (p) => cleanFinalUpper(p.productCode) === cleanFinalUpper(compareProductCode)
                    )
                    .sort((a, b) => a.netPoUnitPriceUsd - b.netPoUnitPriceUsd)
                    .map((row) => (
                      <tr key={row.id} className={row.isPreferred ? 'bg-[#ECFDF5]/60' : ''}>
                        <td className="py-2.5 px-3 font-semibold text-[#0F172A]">
                          {row.supplierName}
                          {row.supplierProductCode && (
                            <p className="text-[10px] font-mono-tabular text-[#64748B]">
                              Ref: {row.supplierProductCode}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{row.retailer}</td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-[#9E1B32]">
                          ${row.netPoUnitPriceUsd.toFixed(5)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tabular">
                          ৳{row.netBuyingPriceBdt.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {row.agreedLeadTimeWd} WD
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {(row.moq || 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular text-[11px] text-[#64748B]">
                          {formatDate(row.effectiveFrom)} → {formatDate(row.effectiveTo)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <StatusBadge
                            label={row.approvalStatus}
                            tone={getToneForStatus(row.approvalStatus)}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {row.isPreferred ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#059669]">
                              <Star className="h-3.5 w-3.5 fill-current" /> Preferred
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                state.priceBook
                                  .filter(
                                    (other) =>
                                      cleanFinalUpper(other.productCode) === cleanFinalUpper(row.productCode) &&
                                      cleanFinalUpper(other.retailer) === cleanFinalUpper(row.retailer) &&
                                      other.isPreferred
                                  )
                                  .forEach((other) => upsertPriceBook({ ...other, isPreferred: false }));
                                upsertPriceBook({ ...row, isPreferred: true });
                                notify(`Set ${row.supplierName} as Preferred Supplier for ${row.productCode}`, 'success');
                              }}
                              className="px-2.5 py-1 rounded border border-[#CBD5E1] text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                            >
                              Make Preferred
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Quick-Add New Supplier Master Modal */}
      {newSupplierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">
                    {editingSupplierId ? 'Edit Supplier Master' : 'Add New Supplier Master'}
                  </h2>
                  <p className="text-[11px] text-white/80 font-mono-tabular">
                    Supplier Code:{' '}
                    {editingSupplierId
                      ? state.supplierMasters.find((s) => s.id === editingSupplierId)?.supplierCode
                      : nextSupplierCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewSupplierModalOpen(false);
                  setEditingSupplierId(null);
                }}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewSupplier} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Supplier Legal Name *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newSupForm.name}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, name: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        name: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Factory / Office Address</label>
                  <input
                    type="text"
                    value={newSupForm.address}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, address: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        address: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Contact Person</label>
                  <input
                    type="text"
                    value={newSupForm.contactPerson}
                    onChange={(e) =>
                      setNewSupForm({
                        ...newSupForm,
                        contactPerson: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        contactPerson: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Phone</label>
                  <input
                    type="text"
                    value={newSupForm.phone}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, phone: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        phone: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Primary Email</label>
                  <input
                    type="email"
                    value={newSupForm.email}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, email: cleanEmailTyping(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        email: cleanEmailFinal(e.target.value),
                      }))
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>CC Emails</label>
                  <input
                    type="text"
                    value={newSupForm.ccEmails}
                    onChange={(e) =>
                      setNewSupForm({
                        ...newSupForm,
                        ccEmails: e.target.value.replace(/^\s+/, '').replace(/\s{2,}/g, ' '),
                      })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        ccEmails: cleanCcEmailsFinal(e.target.value),
                      }))
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>BIN No</label>
                  <input
                    type="text"
                    value={newSupForm.binNo}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, binNo: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        binNo: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} font-mono-tabular uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>TIN No</label>
                  <input
                    type="text"
                    value={newSupForm.tinNo}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, tinNo: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        tinNo: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} font-mono-tabular uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Bank Name</label>
                  <input
                    type="text"
                    value={newSupForm.bankName}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, bankName: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        bankName: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Bank Account No</label>
                  <input
                    type="text"
                    value={newSupForm.bankAccount}
                    onChange={(e) =>
                      setNewSupForm({
                        ...newSupForm,
                        bankAccount: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewSupForm((prev) => ({
                        ...prev,
                        bankAccount: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} font-mono-tabular uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Agreed Lead Time (WD)</label>
                  <input
                    type="number"
                    min={1}
                    value={newSupForm.leadTimeWd}
                    onChange={(e) =>
                      setNewSupForm({ ...newSupForm, leadTimeWd: Number(e.target.value) || 7 })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Currency & Approval Status</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={newSupForm.currency}
                      onChange={(e) =>
                        setNewSupForm({ ...newSupForm, currency: e.target.value as CurrencyCode })
                      }
                      className={inputCls}
                    >
                      <option value="BDT">BDT</option>
                      <option value="USD">USD</option>
                    </select>
                    <select
                      value={newSupForm.approvalStatus}
                      onChange={(e) =>
                        setNewSupForm({
                          ...newSupForm,
                          approvalStatus: e.target.value as SupplierMaster['approvalStatus'],
                        })
                      }
                      className={inputCls}
                    >
                      <option value="Approved">Approved</option>
                      <option value="Under Review">Under Review</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2">
                  <span className="text-xs font-semibold text-[#334155]">Default PO VDS</span>
                  <div className="inline-flex rounded border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
                    {(['excluding', 'including'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setNewSupForm({ ...newSupForm, defaultVdsMode: m })}
                        className={`rounded px-2.5 py-0.5 whitespace-nowrap cursor-pointer transition-colors ${
                          (newSupForm.defaultVdsMode || 'excluding') === m
                            ? m === 'including'
                              ? 'bg-[#047857] text-white'
                              : 'bg-[#9E1B32] text-white'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {m === 'excluding' ? 'Excluding' : 'Including'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2">
                  <span className="text-xs font-semibold text-[#334155]">Default PO TDS</span>
                  <div className="inline-flex rounded border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
                    {(['excluding', 'including'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setNewSupForm({ ...newSupForm, defaultTdsMode: m })}
                        className={`rounded px-2.5 py-0.5 whitespace-nowrap cursor-pointer transition-colors ${
                          (newSupForm.defaultTdsMode || 'excluding') === m
                            ? m === 'including'
                              ? 'bg-[#047857] text-white'
                              : 'bg-[#9E1B32] text-white'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        {m === 'excluding' ? 'Excluding' : 'Including'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => {
                    setNewSupplierModalOpen(false);
                    setEditingSupplierId(null);
                  }}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{editingSupplierId ? 'Update & Select Supplier' : 'Save & Select Supplier'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Add New Retailer Master Modal */}
      {newRetailerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">Add New Retailer Master</h2>
                  <p className="text-[11px] text-white/80 font-mono-tabular">
                    Retailer Code: {nextRetailerCode} (Auto) — Synced across Master Data, Product Master &amp; Price Book
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNewRetailerModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewRetailer} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Retailer Code (Auto)</label>
                  <input
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={nextRetailerCode}
                    className={`${inputCls} font-mono-tabular uppercase bg-[#F8FAFC] text-[#475569] cursor-not-allowed`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Retailer Name *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newRetForm.name}
                    onChange={(e) =>
                      setNewRetForm({ ...newRetForm, name: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewRetForm((prev) => ({ ...prev, name: cleanFinalUpper(e.target.value) }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Country / Origin</label>
                  <input
                    type="text"
                    value={newRetForm.country}
                    onChange={(e) =>
                      setNewRetForm({ ...newRetForm, country: cleanTypingUpper(e.target.value) })
                    }
                    onBlur={(e) =>
                      setNewRetForm((prev) => ({
                        ...prev,
                        country: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Brand Group / Reference</label>
                  <input
                    type="text"
                    value={newRetForm.brandReference}
                    onChange={(e) =>
                      setNewRetForm({
                        ...newRetForm,
                        brandReference: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewRetForm((prev) => ({
                        ...prev,
                        brandReference: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setNewRetailerModalOpen(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save & Select Retailer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Add / Edit Mushak Product Type Modal */}
      {newMushakModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Tags className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">
                    {editingMushakId ? 'Edit Mushak Product Type' : 'Add New Mushak Product Type'}
                  </h2>
                  <p className="text-[11px] text-white/80 font-mono-tabular">
                    Option Code:{' '}
                    {editingMushakId
                      ? state.productOptions.find((o) => o.id === editingMushakId)?.code
                      : nextOptionCode}{' '}
                    — Synced to Product Master & VAT Reporting
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewMushakModalOpen(false);
                  setEditingMushakId(null);
                }}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewMushak} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Mushak Product Type Name *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newMushakForm.name}
                    onChange={(e) =>
                      setNewMushakForm({
                        ...newMushakForm,
                        name: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewMushakForm((prev) => ({
                        ...prev,
                        name: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Default HS Code (Optional)</label>
                  <input
                    type="text"
                    value={newMushakForm.defaultHsCode}
                    onChange={(e) =>
                      setNewMushakForm({
                        ...newMushakForm,
                        defaultHsCode: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewMushakForm((prev) => ({
                        ...prev,
                        defaultHsCode: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} font-mono-tabular uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Description / Notes</label>
                  <input
                    type="text"
                    value={newMushakForm.description}
                    onChange={(e) =>
                      setNewMushakForm({
                        ...newMushakForm,
                        description: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewMushakForm((prev) => ({
                        ...prev,
                        description: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => {
                    setNewMushakModalOpen(false);
                    setEditingMushakId(null);
                  }}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{editingMushakId ? 'Update & Select Type' : 'Save & Select Type'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Add / Edit Product Type Modal */}
      {newProductTypeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Tags className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">
                    {editingProductTypeId ? 'Edit Product Type Option' : 'Add New Product Type'}
                  </h2>
                  <p className="text-[11px] text-white/80 font-mono-tabular">
                    Option Code:{' '}
                    {editingProductTypeId
                      ? state.productOptions.find((o) => o.id === editingProductTypeId)?.code
                      : nextOptionCode}{' '}
                    — Synced to Product Master & Price Book
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewProductTypeModalOpen(false);
                  setEditingProductTypeId(null);
                }}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewProductType} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Option Category *</label>
                  <select
                    value={newProductTypeForm.category}
                    onChange={(e) =>
                      setNewProductTypeForm({
                        ...newProductTypeForm,
                        category: e.target.value as 'Label / Product Type' | 'Material / Substrate',
                      })
                    }
                    className={inputCls}
                  >
                    <option value="Label / Product Type">Label / Product Type</option>
                    <option value="Material / Substrate">Material / Substrate</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Default HS Code (Optional)</label>
                  <input
                    type="text"
                    value={newProductTypeForm.defaultHsCode}
                    onChange={(e) =>
                      setNewProductTypeForm({
                        ...newProductTypeForm,
                        defaultHsCode: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewProductTypeForm((prev) => ({
                        ...prev,
                        defaultHsCode: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} font-mono-tabular uppercase`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Product Type Name *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newProductTypeForm.name}
                    onChange={(e) =>
                      setNewProductTypeForm({
                        ...newProductTypeForm,
                        name: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewProductTypeForm((prev) => ({
                        ...prev,
                        name: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Description / Usage Notes</label>
                  <input
                    type="text"
                    value={newProductTypeForm.description}
                    onChange={(e) =>
                      setNewProductTypeForm({
                        ...newProductTypeForm,
                        description: cleanTypingUpper(e.target.value),
                      })
                    }
                    onBlur={(e) =>
                      setNewProductTypeForm((prev) => ({
                        ...prev,
                        description: cleanFinalUpper(e.target.value),
                      }))
                    }
                    className={`${inputCls} uppercase`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => {
                    setNewProductTypeModalOpen(false);
                    setEditingProductTypeId(null);
                  }}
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
                    {editingProductTypeId ? 'Update & Select Product Type' : 'Save & Select Product Type'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick-Add New UOM Modal */}
      {newUomModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#9E1B32] text-white">
              <div className="flex items-center gap-2">
                <Tags className="h-4 w-4" />
                <div>
                  <h2 className="text-sm font-bold">Add New Unit of Measure (UOM)</h2>
                  <p className="text-[11px] text-white/80 font-mono-tabular">
                    Option Code: {nextOptionCode} — Synced to Product Master
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNewUomModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewUom} className="p-5 space-y-3.5">
              <div>
                <label className={labelCls}>UOM Name / Code *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newUomForm.name}
                  onChange={(e) =>
                    setNewUomForm({ ...newUomForm, name: cleanTypingUpper(e.target.value) })
                  }
                  onBlur={(e) =>
                    setNewUomForm((prev) => ({ ...prev, name: cleanFinalUpper(e.target.value) }))
                  }
                  className={`${inputCls} font-mono-tabular uppercase`}
                />
              </div>
              <div>
                <label className={labelCls}>Description (Optional)</label>
                <input
                  type="text"
                  value={newUomForm.description}
                  onChange={(e) =>
                    setNewUomForm({
                      ...newUomForm,
                      description: cleanTypingUpper(e.target.value),
                    })
                  }
                  onBlur={(e) =>
                    setNewUomForm((prev) => ({
                      ...prev,
                      description: cleanFinalUpper(e.target.value),
                    }))
                  }
                  className={`${inputCls} uppercase`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setNewUomModalOpen(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save & Select UOM</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PriceBookShortcutImportModal
        open={shortcutImportOpen}
        onClose={() => setShortcutImportOpen(false)}
      />

      <PriceBookHistoryModal
        item={activeHistoryItem}
        auditLogs={state.auditLogs}
        supplierPOs={state.supplierPOs}
        canApprove={isSuperAdmin}
        onClose={() => setHistoryItemId(null)}
        onReviewPending={(item, proposal) => {
          setHistoryItemId(null);
          setDecisionTarget({ item, proposal });
        }}
      />

      <PriceChangeRequestModal
        existingItem={pendingRequestDraft?.existing || null}
        proposedItem={pendingRequestDraft?.proposed || null}
        supplierPOs={state.supplierPOs}
        onClose={() => setPendingRequestDraft(null)}
        onSubmitRequest={(reason, targetPoNumber) => {
          if (!pendingRequestDraft) return;
          const res = requestPriceBookChange({
            pbId: pendingRequestDraft.existing.id,
            proposedItem: pendingRequestDraft.proposed,
            reason,
            targetPoNumber,
          });
          if (!res.ok) {
            notify(res.error || 'Could not submit price change request.', 'error');
            return;
          }
          notify(
            `Price change request submitted for ${pendingRequestDraft.existing.productCode} (${pendingRequestDraft.existing.supplierName})${targetPoNumber ? ` referencing PO ${targetPoNumber}` : ''}. Current price stays active until Super Admin approves.`,
            'warning'
          );
          setPendingRequestDraft(null);
          setShowAllBuyerOptions(false);
          setForm(EMPTY_PB());
        }}
      />

      <PriceChangeDecisionModal
        item={decisionTarget?.item || null}
        proposal={decisionTarget?.proposal || null}
        supplierPOs={state.supplierPOs}
        onClose={() => setDecisionTarget(null)}
        onApprove={(remarks) => {
          if (!decisionTarget) return;
          const res = approvePriceBookChange(decisionTarget.item.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not approve price change.', 'error');
            return;
          }
          notify(
            `Approved new price ($${decisionTarget.proposal.proposedItem.netPoUnitPriceUsd.toFixed(5)}) for ${decisionTarget.item.productCode} — effective for NEW POs only. Old POs remain locked at original rate.`,
            'success'
          );
          setDecisionTarget(null);
        }}
        onReject={(remarks) => {
          if (!decisionTarget) return;
          const res = rejectPriceBookChange(decisionTarget.item.id, remarks);
          if (!res.ok) {
            notify(res.error || 'Could not reject price change.', 'error');
            return;
          }
          notify(
            `Rejected price change request for ${decisionTarget.item.productCode}. Original price retained.`,
            'info'
          );
          setDecisionTarget(null);
        }}
      />

      {deleteConfirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#B91C1C] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Confirm Price Book Deletion</h3>
              <button
                type="button"
                onClick={() => setDeleteConfirmItem(null)}
                className="p-1 rounded hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#334155]">
              <p>
                Remove <strong className="text-[#0F172A]">{deleteConfirmItem.productCode}</strong> (
                {deleteConfirmItem.supplierName} · {deleteConfirmItem.retailer}) from the Supplier
                Price Book?
              </p>
              <p className="text-[11px] text-[#64748B]">
                Existing/completed POs using this item will NOT be affected, and this deletion will
                be permanently logged in the SQL Server audit trail.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmItem(null)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deletePriceBook(deleteConfirmItem.id);
                    notify(
                      `Removed ${deleteConfirmItem.productCode} (${deleteConfirmItem.supplierName}) from Price Book (logged to database history).`,
                      'info'
                    );
                    setDeleteConfirmItem(null);
                  }}
                  className="rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
