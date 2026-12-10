import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Landmark,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { CONFIGURABLE_ERP_FIELDS } from '../utils/fieldConfig';
import { KpiCard } from '../components/ui/KpiCard';
import { Modal } from '../components/ui/Modal';
import { useErp } from '../context/ErpContext';
import {
  ArtworkItem,
  ErpDatabaseState,
  ErpSettings,
  ErpThemeConfig,
  PriceBookItem,
} from '../types/erp';
import {
  buildArtworkFormulas,
  calculateSupplierPriceTax,
  getNextCustomerCode,
} from '../utils/calculations';
import { MAINETTI_COMPANY_LOGO_PATH, normalizeUploadedLogoDataUrl } from '../utils/companyLogo';
import { exportFullBackupJson, parseMasterExcelFile } from '../utils/excel';
import {
  DEFAULT_ERP_THEME,
  ERP_THEME_PRESETS,
  applyErpThemeToDom,
  darkenHex,
  getContrastRatio,
  getContrastTextHex,
  lightenHexToTint,
  normalizeHex,
  resolveCompanyIdentity,
  resolveErpTheme,
  savePersistedErpTheme,
} from '../utils/themeEngine';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';

type SettingsTabKey = 'identity' | 'theme' | 'finance' | 'documents' | 'handover' | 'fields';

function getCoreSettingsKey(settings: ErpSettings): string {
  const { customers: _customers, retailers: _retailers, ...rest } = settings;
  return JSON.stringify({
    ...rest,
    theme: resolveErpTheme(rest.theme),
    documentNumbers: { ...rest.documentNumbers },
  });
}

export const AppSettingsView: React.FC = () => {
  const {
    state,
    currentUser,
    can,
    updateSettings,
    addCustomer,
    restoreFullBackup,
    resetWorkspaceForNewCompany,
    importArtworks,
    importPriceBook,
    notify,
  } = useErp();

  const canManage = can('Manage Settings');
  const isSuperAdmin = currentUser.role === 'Super Admin';
  const isAdminUser =
    currentUser.role === 'Super Admin' || currentUser.role === 'ERP Administrator';

  const tabsList = useMemo(() => {
    const list: Array<{
      key: SettingsTabKey;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      { key: 'identity', label: 'Company Info & Logo', icon: Building2 },
      { key: 'theme', label: 'Theme & Colors', icon: Palette },
      { key: 'finance', label: 'Finance & Bank', icon: Landmark },
      { key: 'documents', label: 'Documents & Terms', icon: FileText },
      { key: 'handover', label: 'Backup & Reset', icon: Database },
    ];
    if (isAdminUser) {
      list.push({ key: 'fields', label: 'Form Fields & Rules', icon: SlidersHorizontal });
    }
    return list;
  }, [isAdminUser]);

  const [activeTab, setActiveTab] = useState<SettingsTabKey>('identity');

  useEffect(() => {
    if (activeTab === 'fields' && !isAdminUser) {
      setActiveTab('identity');
    }
  }, [activeTab, isAdminUser]);
  const [draft, setDraft] = useState<ErpSettings>(() => ({
    ...state.settings,
    theme: resolveErpTheme(state.settings.theme),
    documentNumbers: { ...state.settings.documentNumbers },
  }));

  const savedSettingsRef = useRef<ErpSettings>(state.settings);
  const prevSavedCoreKeyRef = useRef<string>(getCoreSettingsKey(state.settings));

  useEffect(() => {
    savedSettingsRef.current = state.settings;
  }, [state.settings]);

  useEffect(() => {
    const nextCoreKey = getCoreSettingsKey(state.settings);
    if (nextCoreKey !== prevSavedCoreKeyRef.current) {
      prevSavedCoreKeyRef.current = nextCoreKey;
      setDraft({
        ...state.settings,
        theme: resolveErpTheme(state.settings.theme),
        documentNumbers: { ...state.settings.documentNumbers },
      });
      return;
    }

    // Only customers/retailers changed (e.g. Quick Add Customer) — keep unsaved edits intact
    setDraft((prev) => ({
      ...prev,
      customers: state.settings.customers,
      retailers: state.settings.retailers,
    }));
  }, [state.settings]);

  const pendingThemeSaveTimerRef = useRef<number | null>(null);
  const pendingThemeSettingsRef = useRef<ErpSettings | null>(null);

  // Flush any pending theme color save on unmount so user's chosen UI color NEVER reverts
  useEffect(() => {
    return () => {
      if (pendingThemeSaveTimerRef.current !== null) {
        window.clearTimeout(pendingThemeSaveTimerRef.current);
        pendingThemeSaveTimerRef.current = null;
      }
      if (pendingThemeSettingsRef.current) {
        const toFlush = pendingThemeSettingsRef.current;
        pendingThemeSettingsRef.current = null;
        savePersistedErpTheme(toFlush.theme);
        applyErpThemeToDom(toFlush);
        updateSettings(toFlush);
      }
    };
  }, [updateSettings]);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const fullJsonRef = useRef<HTMLInputElement>(null);
  const profileJsonRef = useRef<HTMLInputElement>(null);
  const excelImportRef = useRef<HTMLInputElement>(null);

  // Quick Add Customer state
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerAddr, setNewCustomerAddr] = useState('');
  const [newCustomerBin, setNewCustomerBin] = useState('');

  // New Company Clean Reset Modal state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [keepMastersOnReset, setKeepMastersOnReset] = useState(false);
  const [keepPriceBookOnReset, setKeepPriceBookOnReset] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const draftTheme = useMemo(() => resolveErpTheme(draft.theme), [draft.theme]);
  const draftIdentity = useMemo(() => resolveCompanyIdentity(draft), [draft]);

  const hasUnsavedChanges = useMemo(() => {
    return JSON.stringify(draft) !== JSON.stringify({
      ...state.settings,
      theme: resolveErpTheme(state.settings.theme),
      documentNumbers: { ...state.settings.documentNumbers },
    });
  }, [draft, state.settings]);

  const activePreset = useMemo(
    () => ERP_THEME_PRESETS.find((p) => p.id === draftTheme.presetId),
    [draftTheme.presetId]
  );

  // Contrast telemetry (real WCAG contrast calculation)
  const primaryBtnText = getContrastTextHex(draftTheme.primaryColor);
  const primaryContrast = getContrastRatio(draftTheme.primaryColor, primaryBtnText);
  const sidebarText = getContrastTextHex(draftTheme.sidebarBgColor);
  const sidebarContrast = getContrastRatio(draftTheme.sidebarBgColor, sidebarText);

  const updateDraftTheme = (nextTheme: ErpThemeConfig, immediatePersist = false) => {
    const resolved = resolveErpTheme(nextTheme);
    const nextDraft: ErpSettings = { ...draft, theme: resolved };
    setDraft(nextDraft);
    applyErpThemeToDom(nextDraft, resolved);
    savePersistedErpTheme(resolved);

    if (!canManage) return;

    const mergedSaved: ErpSettings = {
      ...savedSettingsRef.current,
      companyLogoDataUri: draft.companyLogoDataUri,
      theme: resolved,
    };

    if (immediatePersist) {
      if (pendingThemeSaveTimerRef.current !== null) {
        window.clearTimeout(pendingThemeSaveTimerRef.current);
        pendingThemeSaveTimerRef.current = null;
      }
      pendingThemeSettingsRef.current = null;
      prevSavedCoreKeyRef.current = getCoreSettingsKey(mergedSaved);
      savedSettingsRef.current = mergedSaved;
      updateSettings(mergedSaved);
      return;
    }

    pendingThemeSettingsRef.current = mergedSaved;
    if (pendingThemeSaveTimerRef.current !== null) {
      window.clearTimeout(pendingThemeSaveTimerRef.current);
    }
    pendingThemeSaveTimerRef.current = window.setTimeout(() => {
      pendingThemeSaveTimerRef.current = null;
      const latest = pendingThemeSettingsRef.current;
      pendingThemeSettingsRef.current = null;
      if (latest) {
        prevSavedCoreKeyRef.current = getCoreSettingsKey(latest);
        savedSettingsRef.current = latest;
        updateSettings(latest);
      }
    }, 350);
  };

  const handleSelectPreset = (presetId: string) => {
    const found = ERP_THEME_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    updateDraftTheme({ ...found.theme }, true);
    notify(`Applied & saved "${found.name}" UI color theme.`, 'success');
  };

  const handlePrimaryColorChange = (rawHex: string, autoDerive = true) => {
    const primary = normalizeHex(rawHex, draftTheme.primaryColor);
    updateDraftTheme({
      ...draftTheme,
      presetId: 'custom',
      primaryColor: primary,
      primaryHoverColor: autoDerive ? darkenHex(primary, 0.2) : draftTheme.primaryHoverColor,
      primarySoftColor: autoDerive ? lightenHexToTint(primary, 0.9) : draftTheme.primarySoftColor,
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const normalizedUri = await normalizeUploadedLogoDataUrl(file);
      setDraft((prev) => ({
        ...prev,
        companyLogoDataUri: normalizedUri,
      }));
      if (canManage) {
        const nextSaved: ErpSettings = {
          ...savedSettingsRef.current,
          companyLogoDataUri: normalizedUri,
        };
        prevSavedCoreKeyRef.current = getCoreSettingsKey(nextSaved);
        savedSettingsRef.current = nextSaved;
        updateSettings(nextSaved);
        notify('Company logo uploaded & applied across the full ERP.', 'success');
      } else {
        notify('Logo loaded into preview. Switch to Admin to save across the ERP.', 'info');
      }
    } catch {
      notify('Could not read uploaded logo image.', 'error');
    }
  };

  const handleResetLogo = () => {
    setDraft((prev) => ({ ...prev, companyLogoDataUri: undefined }));
    if (canManage) {
      const nextSaved: ErpSettings = {
        ...savedSettingsRef.current,
        companyLogoDataUri: undefined,
      };
      prevSavedCoreKeyRef.current = getCoreSettingsKey(nextSaved);
      savedSettingsRef.current = nextSaved;
      updateSettings(nextSaved);
      notify('Reverted to default company logo across the ERP.', 'info');
    }
  };

  const buildSanitizedDraft = (): ErpSettings | null => {
    if (!draft.companyName.trim()) {
      notify('Company Legal Name is required.', 'error');
      setActiveTab('identity');
      return null;
    }

    const fxRate = Number(draft.defaultUsdToBdtRate);
    const vatRate = Number(draft.defaultVatRatePct);
    const tdsRate = Number(draft.defaultTdsRatePct);
    const vdsRate = Number(draft.defaultVdsRatePct);

    return {
      ...draft,
      companyName: draft.companyName.trim(),
      shortBrandName: (draft.shortBrandName || '').trim() || undefined,
      appSubtitle: (draft.appSubtitle || '').trim() || undefined,
      companyAddress: draft.companyAddress.trim(),
      dhamraiStoreAddress: draft.dhamraiStoreAddress.trim(),
      factoryCountry: (draft.factoryCountry || '').trim() || undefined,
      officePhone: (draft.officePhone || '').trim() || undefined,
      officeEmail: (draft.officeEmail || '').trim() || undefined,
      websiteUrl: (draft.websiteUrl || '').trim() || undefined,
      authorizedSignatory: (draft.authorizedSignatory || '').trim() || undefined,
      binNo: draft.binNo.trim(),
      tinNo: draft.tinNo.trim(),
      poTermsNote: (draft.poTermsNote || '').trim() || undefined,
      piTermsNote: (draft.piTermsNote || '').trim() || undefined,
      challanReceiptNote: (draft.challanReceiptNote || '').trim() || undefined,
      challanDeclarationNote: (draft.challanDeclarationNote || '').trim() || undefined,
      theme: resolveErpTheme(draft.theme),
      defaultUsdToBdtRate: Number.isFinite(fxRate) && fxRate > 0 ? fxRate : 120,
      defaultVatRatePct: Number.isFinite(vatRate) && vatRate >= 0 ? vatRate : 0,
      defaultTdsRatePct: Number.isFinite(tdsRate) && tdsRate >= 0 ? tdsRate : 0,
      defaultVdsRatePct: Number.isFinite(vdsRate) && vdsRate >= 0 ? vdsRate : 0,
      documentNumbers: {
        piPrefix: (draft.documentNumbers.piPrefix || 'PI').trim() || 'PI',
        poPrefix: (draft.documentNumbers.poPrefix || 'PO').trim() || 'PO',
        grnPrefix: (draft.documentNumbers.grnPrefix || 'GRN').trim() || 'GRN',
        challanPrefix: (draft.documentNumbers.challanPrefix || 'CH').trim() || 'CH',
        gatePassPrefix: (draft.documentNumbers.gatePassPrefix || 'GP').trim() || 'GP',
        billPrefix: (draft.documentNumbers.billPrefix || 'BILL').trim() || 'BILL',
        paymentPrefix: (draft.documentNumbers.paymentPrefix || 'PV').trim() || 'PV',
        invoicePrefix: (draft.documentNumbers.invoicePrefix || 'INV').trim() || 'INV',
        receiptPrefix: (draft.documentNumbers.receiptPrefix || 'CR').trim() || 'CR',
        financialYear:
          (draft.documentNumbers.financialYear || String(new Date().getFullYear())).trim() ||
          String(new Date().getFullYear()),
      },
    };
  };

  const handleSaveSettings = () => {
    if (!canManage) {
      notify('Only Super Admin or ERP Administrator can update App Settings.', 'error');
      return;
    }
    const sanitized = buildSanitizedDraft();
    if (!sanitized) return;

    updateSettings(sanitized);
    applyErpThemeToDom(sanitized);
    notify(`Saved App Settings for "${sanitized.companyName}".`, 'success');
  };

  const handleRevertUnsaved = () => {
    const reverted: ErpSettings = {
      ...state.settings,
      theme: resolveErpTheme(state.settings.theme),
      documentNumbers: { ...state.settings.documentNumbers },
    };
    setDraft(reverted);
    applyErpThemeToDom(reverted);
    notify('Reverted unsaved changes back to saved settings.', 'info');
  };

  const handleAddCustomerQuick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      notify('Insufficient permission to add customers.', 'error');
      return;
    }
    if (!newCustomerName.trim()) return;
    addCustomer({
      id: `cust-${Date.now()}`,
      customerCode: getNextCustomerCode(state.settings.customers),
      name: newCustomerName.trim(),
      billingAddress: newCustomerAddr.trim() || 'Dhaka, Bangladesh',
      deliveryAddress: newCustomerAddr.trim() || 'Dhaka, Bangladesh',
      city: 'Dhaka',
      binNo: newCustomerBin.trim() || 'N/A',
      tinNo: '',
      contactPerson: 'Merchandising Dept',
      phone: '',
      email: '',
      paymentTerms: 'LC at 30 Days Sight from Delivery Date',
      creditLimitUsd: 50000,
      currency: 'USD',
      status: 'Active',
    });
    notify(`Added customer "${newCustomerName.trim()}" to Master Directory.`, 'success');
    setNewCustomerName('');
    setNewCustomerAddr('');
    setNewCustomerBin('');
  };

  const handleExportCompanyProfileJson = () => {
    const profilePayload = {
      exportedAt: new Date().toISOString(),
      type: 'ERP_WHITE_LABEL_COMPANY_PROFILE',
      version: 1,
      settings: draft,
    };
    const blob = new Blob([JSON.stringify(profilePayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeBrand = draftIdentity.shortBrandName.replace(/[^A-Za-z0-9]+/g, '_');
    a.href = url;
    a.download = `${safeBrand}_AppSettings_Profile_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('Exported Company Profile & Theme Settings (.json).', 'success');
  };

  const handleImportCompanyProfileJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { settings?: Partial<ErpSettings> } & Partial<ErpSettings>;
      const incoming = parsed.settings || parsed;
      if (!incoming || !incoming.companyName) {
        notify('Invalid Company Settings Profile JSON file.', 'error');
        return;
      }
      const merged: ErpSettings = {
        ...draft,
        ...incoming,
        theme: resolveErpTheme(incoming.theme || draft.theme),
        documentNumbers: {
          ...draft.documentNumbers,
          ...(incoming.documentNumbers || {}),
        },
        customers: Array.isArray(incoming.customers) && incoming.customers.length > 0
          ? incoming.customers
          : draft.customers,
      };
      setDraft(merged);
      applyErpThemeToDom(merged);
      notify(
        `Loaded profile for "${merged.companyName}" into preview. Click Save Changes to apply permanently.`,
        'success'
      );
    } catch {
      notify('Failed to parse Company Profile JSON.', 'error');
    }
  };

  const handleRestoreFullJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ErpDatabaseState;
      if (!parsed.artworks || !parsed.priceBook || !parsed.settings) {
        notify('Invalid ERP Full JSON backup structure.', 'error');
        return;
      }
      await restoreFullBackup(parsed);
    } catch {
      notify('Could not parse JSON backup file.', 'error');
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await parseMasterExcelFile(file);
      if (result.artworks && result.artworks.length > 0) {
        const formatted: ArtworkItem[] = result.artworks.map((a, idx) => {
          const width = a.width ?? 30;
          const length = a.length ?? 60;
          const labelType = a.labelType ?? 'Care Label';
          const foldType = a.foldType ?? 'Fold';
          const productCode = a.productCode || `IMP-${idx + 1}`;
          const color = a.color || 'STD';
          const sizeMark = a.sizeMark || 'FREE';
          const barcodeNo = a.barcodeNo || '';
          const formulas = buildArtworkFormulas({
            productCode,
            color,
            sizeMark,
            barcodeNo,
            width,
            length,
            labelType,
            foldType,
          });
          return {
            id: `art-imp-${Date.now()}-${idx}`,
            artworkCode: a.artworkCode || `ART-IMP-${idx + 1}`,
            fileName: a.fileName || '',
            labelType,
            retailer: a.retailer || 'JAJU',
            customer: a.customer || state.settings.customers[0]?.name || '',
            productCode,
            barcodeNo,
            color,
            sizeMark,
            unit: a.unit || 'MM',
            width,
            length,
            foldType,
            frontBackColor: a.frontBackColor || '1C',
            cylinderGearSize: a.cylinderGearSize || '100T',
            noOfPlates: a.noOfPlates ?? 2,
            plateThickness: a.plateThickness || '1.14mm',
            platesUps: a.platesUps ?? 4,
            stitchingValue: a.stitchingValue || '4mm',
            platesAvailable: a.platesAvailable || 'Yes',
            revision: a.revision || 'Rev 1.0',
            workflowStatus: a.workflowStatus || 'Approved',
            effectiveDate: a.effectiveDate || new Date().toISOString().slice(0, 10),
            ...formulas,
            updatedAt: new Date().toISOString(),
          };
        });
        importArtworks(formatted);
      }

      if (result.priceBook && result.priceBook.length > 0) {
        const formattedPb: PriceBookItem[] = result.priceBook.map((p, idx) => {
          const buyingPriceInVatTds = p.buyingPriceInVatTds ?? 1.5;
          const conversionRate = p.conversionRate ?? draft.defaultUsdToBdtRate;
          const vatRatePct = p.vatRatePct ?? draft.defaultVatRatePct;
          const tdsRatePct = p.tdsRatePct ?? draft.defaultTdsRatePct;
          const vdsRatePct = p.vdsRatePct ?? draft.defaultVdsRatePct;
          const taxMode = p.taxMode ?? 'Inclusive';
          const inputCurrency = p.inputCurrency ?? 'BDT';
          const tax = calculateSupplierPriceTax({
            buyingPriceInVatTds,
            inputCurrency,
            taxMode,
            conversionRate,
            vatRatePct,
            tdsRatePct,
            vdsRatePct,
          });
          return {
            id: `pb-imp-${Date.now()}-${idx}`,
            supplierName: p.supplierName || 'Imported Supplier',
            supplierAddress: p.supplierAddress || '',
            contactPerson: p.contactPerson || '',
            phone: p.phone || '',
            email: p.email || '',
            ccEmails: p.ccEmails || '',
            retailer: p.retailer || 'JAJU',
            productCode: p.productCode || `PB-${idx + 1}`,
            productType: p.productType || 'Label',
            mushakProductType: p.mushakProductType || 'PRINTED LABEL',
            hsCode: p.hsCode || '5807.10.00',
            agreedLeadTimeWd: p.agreedLeadTimeWd ?? 7,
            weightPerPcsGrams: p.weightPerPcsGrams ?? 1,
            approvalStatus: p.approvalStatus || 'Approved',
            inputCurrency,
            taxMode,
            buyingPriceInVatTds,
            conversionRate,
            vatRatePct,
            tdsRatePct,
            vdsRatePct,
            vatAmountBdt: tax.vatAmountBdt,
            tdsAmountBdt: tax.tdsAmountBdt,
            actualVdsBdt: tax.actualVdsBdt,
            netBuyingPriceBdt: tax.netBuyingPriceBdt,
            netPoUnitPriceUsd: tax.netPoUnitPriceUsd,
            sellingPriceUsd: p.sellingPriceUsd ?? tax.netPoUnitPriceUsd * 1.4,
            effectiveFrom: p.effectiveFrom || '2026-01-01',
            effectiveTo: p.effectiveTo || '2026-12-31',
            updatedAt: new Date().toISOString(),
          };
        });
        importPriceBook(formattedPb);
      }

      notify(result.summaryMessage, 'success');
    } catch {
      notify('Failed to parse Excel (.xlsx) file. Check sheet headers.', 'error');
    }
  };

  const handleConfirmCompanyReset = async () => {
    if (!isSuperAdmin || resetConfirmText.trim().toUpperCase() !== 'RESET') return;
    const sanitized = hasUnsavedChanges ? buildSanitizedDraft() : undefined;
    if (hasUnsavedChanges && !sanitized) {
      setResetModalOpen(false);
      return;
    }
    setIsResetting(true);
    try {
      const res = await resetWorkspaceForNewCompany({
        keepMasters: keepMastersOnReset,
        keepPriceBook: keepPriceBookOnReset,
        nextSettings: sanitized || undefined,
      });
      if (res.ok) {
        if (sanitized) applyErpThemeToDom(sanitized);
        setResetModalOpen(false);
        setResetConfirmText('');
      }
    } finally {
      setIsResetting(false);
    }
  };

  const activeLogoUri = draft.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH;
  const fy = draft.documentNumbers.financialYear || String(new Date().getFullYear());

  return (
    <div className="space-y-4">
      {/* Top Executive Control Header */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-lg bg-[#F9EBEE] border border-[#E2E8F0] flex items-center justify-center shrink-0">
            <SlidersHorizontal className="h-5 w-5 text-[#9E1B32]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight truncate">
              App Settings
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleRevertUnsaved}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Revert Unsaved</span>
            </button>
          )}
          <button
            type="button"
            disabled={!canManage}
            onClick={handleSaveSettings}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              canManage
                ? 'bg-[#9E1B32] text-white hover:bg-[#7D1527] cursor-pointer shadow-xs'
                : 'bg-[#CBD5E1] text-[#64748B] cursor-not-allowed'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            <span>{hasUnsavedChanges ? 'Save & Apply Changes' : 'Save Settings'}</span>
          </button>
        </div>
      </div>

      {!canManage && (
        <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-2.5 flex items-center gap-2.5 text-xs text-[#92400E]">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
          <span>View-only: Switch to Super Admin or ERP Administrator to save settings.</span>
        </div>
      )}

      {/* 4 Compact Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiCard
          label="Company Brand"
          value={draftIdentity.shortBrandName}
          subValue={`BIN: ${draftIdentity.binNo} · TIN: ${draftIdentity.tinNo}`}
          accent="crimson"
        />
        <KpiCard
          label="Active Theme"
          value={activePreset?.name || 'Custom Theme'}
          subValue={`Primary ${draftTheme.primaryColor}`}
          accent="crimson"
        />
        <KpiCard
          label="FY & Tax Defaults"
          value={`FY ${fy}`}
          subValue={`1 USD = ৳${draft.defaultUsdToBdtRate} · VAT ${draft.defaultVatRatePct}%`}
          accent="emerald"
        />
        <KpiCard
          label="Master Records"
          value={`${state.settings.customers.length} Customers`}
          subValue={`${state.supplierMasters.length} Suppliers · ${state.priceBook.length} Price Book`}
          accent="indigo"
        />
      </div>

      {/* Horizontal Tab Bar */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 sm:px-4 flex items-center gap-1 overflow-x-auto">
          {tabsList.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#9E1B32] text-[#9E1B32] bg-white'
                    : 'border-transparent text-[#475569] hover:text-[#0F172A] hover:bg-white/60'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-4 sm:p-5">
          {/* ============================================================== */}
          {/* TAB 1: COMPANY IDENTITY & LOGO                                  */}
          {/* ============================================================== */}
          {activeTab === 'identity' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Left Form Fields */}
              <div className="xl:col-span-7 space-y-4">
                {/* Logo Upload Bar */}
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-14 w-32 rounded-lg border border-[#CBD5E1] bg-white px-2 flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={activeLogoUri}
                        alt={draftIdentity.companyName}
                        className="max-h-11 max-w-full w-auto object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0F172A]">Company Logo</p>
                      <p className="text-[11px] text-[#64748B]">
                        Used on navigation, PO, PI, Challan &amp; PDFs.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>Upload Logo</span>
                    </button>
                    {draft.companyLogoDataUri && (
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={handleResetLogo}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Legal & Brand Details Grid */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    Company Details &amp; Addresses
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className={FORM_LABEL_CLS}>Legal Company Name *</label>
                      <input
                        type="text"
                        autoFocus
                        disabled={!canManage}
                        value={draft.companyName}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, companyName: e.target.value }))
                        }
                        placeholder="e.g. Acme Packaging Industries Ltd."
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Short Brand Name</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.shortBrandName || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, shortBrandName: e.target.value }))
                        }
                        placeholder="e.g. Acme Packaging"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>App Tagline</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.appSubtitle || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, appSubtitle: e.target.value }))
                        }
                        placeholder="e.g. Manufacturing & Ops ERP"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={FORM_LABEL_CLS}>Head Office Address *</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.companyAddress}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, companyAddress: e.target.value }))
                        }
                        placeholder="Head office street, area, city"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={FORM_LABEL_CLS}>Factory / Store Address *</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.dhamraiStoreAddress}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, dhamraiStoreAddress: e.target.value }))
                        }
                        placeholder="Factory or central warehouse address"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Country</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.factoryCountry || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, factoryCountry: e.target.value }))
                        }
                        placeholder="BANGLADESH"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Office Phone</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.officePhone || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, officePhone: e.target.value }))
                        }
                        placeholder="+8802-XXXXXXX"
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Email</label>
                      <input
                        type="email"
                        disabled={!canManage}
                        value={draft.officeEmail || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, officeEmail: e.target.value }))
                        }
                        placeholder="procurement@company.com"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Website URL</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.websiteUrl || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, websiteUrl: e.target.value }))
                        }
                        placeholder="www.yourcompany.com"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>BIN / VAT Reg #</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.binNo}
                        onChange={(e) => setDraft((prev) => ({ ...prev, binNo: e.target.value }))}
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>TIN #</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.tinNo}
                        onChange={(e) => setDraft((prev) => ({ ...prev, tinNo: e.target.value }))}
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={FORM_LABEL_CLS}>Authorized Signatory</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.authorizedSignatory || ''}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, authorizedSignatory: e.target.value }))
                        }
                        placeholder="Authorised Signatory"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Live Print Letterhead & App Shell Preview */}
              <div className="xl:col-span-5 space-y-4">
                <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#334155]">
                      Print Letterhead Preview
                    </span>
                    <span className="text-[11px] font-mono-tabular text-[#64748B]">
                      PO · PI · CHALLAN
                    </span>
                  </div>
                  <div className="h-1.5 w-full" style={{ backgroundColor: draftTheme.primaryColor }} />
                  <div className="p-4 space-y-3 text-[11px]">
                    <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                      <div className="space-y-1 min-w-0">
                        <img
                          src={activeLogoUri}
                          alt={draftIdentity.companyName}
                          className="h-9 w-auto max-w-[180px] object-contain object-left"
                        />
                        <p
                          className="text-xs font-extrabold tracking-tight"
                          style={{ color: draftTheme.primaryColor }}
                        >
                          {draftIdentity.companyName.toUpperCase()}
                        </p>
                        <p className="text-[10px] text-[#475569]">
                          HQ: {draftIdentity.companyAddress}
                        </p>
                        <p className="text-[10px] text-[#475569]">
                          Store: {draftIdentity.storeAddress} ({draftIdentity.factoryCountry})
                        </p>
                        <p className="text-[10px] text-[#64748B] font-mono-tabular">
                          Tel: {draftIdentity.officePhone || '—'}
                          {draftIdentity.websiteUrl ? ` · ${draftIdentity.websiteUrl}` : ''}
                        </p>
                        <p className="text-[10px] text-[#334155] font-mono-tabular">
                          BIN: {draftIdentity.binNo} · TIN: {draftIdentity.tinNo}
                        </p>
                      </div>
                      <div className="shrink-0 w-32 rounded border border-[#CBD5E1] overflow-hidden">
                        <div
                          className="px-2 py-1 text-center text-[9.5px] font-extrabold tracking-wider uppercase"
                          style={{
                            backgroundColor: draftTheme.primaryColor,
                            color: primaryBtnText,
                          }}
                        >
                          PURCHASE ORDER
                        </div>
                        <div className="px-2 py-1.5 text-[9.5px] space-y-1 bg-white">
                          <div className="flex justify-between">
                            <span className="text-[#64748B]">PO Prefix</span>
                            <span className="font-mono-tabular font-bold">
                              {draft.documentNumbers.poPrefix}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#64748B]">FY</span>
                            <span className="font-mono-tabular font-bold">{fy}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 text-[10px] text-[#64748B]">
                      <span>For {draftIdentity.companyName}</span>
                      <span className="font-semibold text-[#0F172A]">
                        {draftIdentity.authorizedSignatory}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Sidebar Preview */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    Sidebar Preview
                  </p>
                  <div
                    className="rounded-lg p-3 flex items-center gap-2.5"
                    style={{
                      backgroundColor: draftTheme.sidebarBgColor,
                      color: sidebarText,
                    }}
                  >
                    <div className="rounded bg-white px-1.5 py-0.5 shrink-0">
                      <img
                        src={activeLogoUri}
                        alt={draftIdentity.shortBrandName}
                        className="h-6 w-auto max-w-[78px] object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{draftIdentity.shortBrandName}</p>
                      <p className="text-[10px] opacity-80 truncate">{draftIdentity.appSubtitle}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: THEME & APP COLORS                                       */}
          {/* ============================================================== */}
          {activeTab === 'theme' && (
            <div className="space-y-5">
              {/* Executive Presets */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#0F172A]">Color Presets</h2>
                  <button
                    type="button"
                    disabled={!canManage}
                    onClick={() => updateDraftTheme({ ...DEFAULT_ERP_THEME })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Default</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {ERP_THEME_PRESETS.map((preset) => {
                    const selected = draftTheme.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!canManage}
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 ${
                          selected
                            ? 'border-[#0F172A] bg-[#F8FAFC] ring-2 ring-[#0F172A]/15'
                            : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">{preset.name}</span>
                          {selected && (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0F172A] text-white shrink-0">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748B] mt-0.5 line-clamp-1">
                          {preset.description}
                        </p>
                        <div className="mt-3 flex items-center gap-1.5">
                          <span
                            className="h-5 w-8 rounded border border-black/10"
                            style={{ backgroundColor: preset.theme.sidebarBgColor }}
                            title="Sidebar BG"
                          />
                          <span
                            className="h-5 w-8 rounded border border-black/10"
                            style={{ backgroundColor: preset.theme.primaryColor }}
                            title="Primary Brand"
                          />
                          <span
                            className="h-5 w-8 rounded border border-black/10"
                            style={{ backgroundColor: preset.theme.primarySoftColor }}
                            title="Soft Tint"
                          />
                          <span
                            className="h-5 w-8 rounded border border-black/10"
                            style={{ backgroundColor: preset.theme.sectionStepBg }}
                            title="Section Accent"
                          />
                          <span className="ml-auto text-[10px] font-mono-tabular text-[#64748B]">
                            {preset.theme.primaryColor}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Fine-Grained Color Pickers + Live UI Preview */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-7 rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0F172A]">Custom Colors</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* Primary Color */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                      <label className={FORM_LABEL_CLS}>Primary Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canManage}
                          value={draftTheme.primaryColor}
                          onChange={(e) => handlePrimaryColorChange(e.target.value, true)}
                          className="h-9 w-11 rounded border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                        />
                        <input
                          type="text"
                          disabled={!canManage}
                          value={draftTheme.primaryColor}
                          onChange={(e) => handlePrimaryColorChange(e.target.value, true)}
                          className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                        />
                      </div>
                    </div>

                    {/* Primary Hover */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                      <label className={FORM_LABEL_CLS}>Primary Hover Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canManage}
                          value={draftTheme.primaryHoverColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              primaryHoverColor: normalizeHex(
                                e.target.value,
                                draftTheme.primaryHoverColor
                              ),
                            })
                          }
                          className="h-9 w-11 rounded border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                        />
                        <input
                          type="text"
                          disabled={!canManage}
                          value={draftTheme.primaryHoverColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              primaryHoverColor: normalizeHex(
                                e.target.value,
                                draftTheme.primaryHoverColor
                              ),
                            })
                          }
                          className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                        />
                      </div>
                    </div>

                    {/* Sidebar BG */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                      <label className={FORM_LABEL_CLS}>Sidebar Background Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canManage}
                          value={draftTheme.sidebarBgColor}
                          onChange={(e) => {
                            const bg = normalizeHex(e.target.value, draftTheme.sidebarBgColor);
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              sidebarBgColor: bg,
                            });
                          }}
                          className="h-9 w-11 rounded border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                        />
                        <input
                          type="text"
                          disabled={!canManage}
                          value={draftTheme.sidebarBgColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              sidebarBgColor: normalizeHex(
                                e.target.value,
                                draftTheme.sidebarBgColor
                              ),
                            })
                          }
                          className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                        />
                      </div>
                    </div>

                    {/* Sidebar Active */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                      <label className={FORM_LABEL_CLS}>Sidebar Active Highlight</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canManage}
                          value={draftTheme.sidebarActiveColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              sidebarActiveColor: normalizeHex(
                                e.target.value,
                                draftTheme.sidebarActiveColor
                              ),
                            })
                          }
                          className="h-9 w-11 rounded border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                        />
                        <input
                          type="text"
                          disabled={!canManage}
                          value={draftTheme.sidebarActiveColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              sidebarActiveColor: normalizeHex(
                                e.target.value,
                                draftTheme.sidebarActiveColor
                              ),
                            })
                          }
                          className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                        />
                      </div>
                    </div>

                    {/* Soft Tint */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                      <label className={FORM_LABEL_CLS}>Soft Accent Tint</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canManage}
                          value={draftTheme.primarySoftColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              primarySoftColor: normalizeHex(
                                e.target.value,
                                draftTheme.primarySoftColor
                              ),
                            })
                          }
                          className="h-9 w-11 rounded border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                        />
                        <input
                          type="text"
                          disabled={!canManage}
                          value={draftTheme.primarySoftColor}
                          onChange={(e) =>
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              primarySoftColor: normalizeHex(
                                e.target.value,
                                draftTheme.primarySoftColor
                              ),
                            })
                          }
                          className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                        />
                      </div>
                    </div>

                    {/* Section Header Accent */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                      <label className={FORM_LABEL_CLS}>Section Accent</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canManage}
                          value={draftTheme.sectionStepBg}
                          onChange={(e) => {
                            const step = normalizeHex(e.target.value, draftTheme.sectionStepBg);
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              sectionStepBg: step,
                              sectionHeaderBg: lightenHexToTint(step, 0.93),
                              sectionBorderColor: lightenHexToTint(step, 0.78),
                            });
                          }}
                          className="h-9 w-11 rounded border border-[#CBD5E1] cursor-pointer p-0.5 bg-white shrink-0"
                        />
                        <input
                          type="text"
                          disabled={!canManage}
                          value={draftTheme.sectionStepBg}
                          onChange={(e) => {
                            const step = normalizeHex(e.target.value, draftTheme.sectionStepBg);
                            updateDraftTheme({
                              ...draftTheme,
                              presetId: 'custom',
                              sectionStepBg: step,
                              sectionHeaderBg: lightenHexToTint(step, 0.93),
                              sectionBorderColor: lightenHexToTint(step, 0.78),
                            });
                          }}
                          className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Accessibility & Component Preview */}
                <div className="xl:col-span-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0F172A]">Live Preview</h3>
                    <Sparkles className="h-4 w-4 text-[#9E1B32]" />
                  </div>

                  {/* Readability Contrast Check */}
                  <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#475569]">Button Contrast:</span>
                      <span
                        className={`font-mono-tabular font-bold ${
                          primaryContrast >= 4.5 ? 'text-[#059669]' : 'text-[#D97706]'
                        }`}
                      >
                        {primaryContrast.toFixed(1)}:1 ({primaryContrast >= 4.5 ? 'Good' : 'Low'})
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#475569]">Sidebar Contrast:</span>
                      <span
                        className={`font-mono-tabular font-bold ${
                          sidebarContrast >= 4.5 ? 'text-[#059669]' : 'text-[#D97706]'
                        }`}
                      >
                        {sidebarContrast.toFixed(1)}:1 ({sidebarContrast >= 4.5 ? 'Good' : 'Low'})
                      </span>
                    </div>
                  </div>

                  {/* Sample UI Controls */}
                  <div
                    className="rounded-xl border p-3.5 space-y-3"
                    style={{
                      backgroundColor: draftTheme.sectionHeaderBg,
                      borderColor: draftTheme.sectionBorderColor,
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[11px] font-bold text-white font-mono-tabular"
                        style={{ backgroundColor: draftTheme.sectionStepBg }}
                      >
                        01
                      </span>
                      <span className="text-xs font-bold text-[#0F172A]">Section Header</span>
                    </div>
                    <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: draftTheme.primaryColor,
                          color: primaryBtnText,
                        }}
                      >
                        Primary Action Button
                      </span>
                      <span
                        className="rounded-md px-2.5 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: draftTheme.primarySoftColor,
                          color: draftTheme.primaryColor,
                        }}
                      >
                        Highlighted Ref
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: FINANCE, TAX & BANK                                      */}
          {/* ============================================================== */}
          {activeTab === 'finance' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Statutory & Costing Defaults */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                  <h2 className="text-sm font-bold text-[#0F172A]">Currency, Tax &amp; Costing</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={FORM_LABEL_CLS}>Default USD to BDT Rate</label>
                      <input
                        type="number"
                        step="0.01"
                        disabled={!canManage}
                        value={draft.defaultUsdToBdtRate}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultUsdToBdtRate: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Inventory Costing Method</label>
                      <select
                        disabled={!canManage}
                        value={draft.costingMethod}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            costingMethod: e.target.value as ErpSettings['costingMethod'],
                          }))
                        }
                        className={FORM_INPUT_CLS}
                      >
                        <option value="Weighted Average Cost">Weighted Average Cost</option>
                        <option value="FIFO">FIFO (First-In, First-Out)</option>
                      </select>
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Default VAT Rate (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        disabled={!canManage}
                        value={draft.defaultVatRatePct}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultVatRatePct: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Default TDS Rate (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        disabled={!canManage}
                        value={draft.defaultTdsRatePct}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultTdsRatePct: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Default VDS Rate (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        disabled={!canManage}
                        value={draft.defaultVdsRatePct}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            defaultVdsRatePct: Number(e.target.value) || 0,
                          }))
                        }
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                  </div>
                </div>

                {/* Beneficiary Bank Details */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                  <h2 className="text-sm font-bold text-[#0F172A]">Beneficiary Bank Account</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className={FORM_LABEL_CLS}>Bank Name</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.bankName}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, bankName: e.target.value }))
                        }
                        placeholder="e.g. Standard Chartered Bank"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={FORM_LABEL_CLS}>Bank Branch Address</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.bankBranch}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, bankBranch: e.target.value }))
                        }
                        placeholder="e.g. Gulshan Branch, Dhaka"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Account Number</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.bankAccountNo}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, bankAccountNo: e.target.value }))
                        }
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>SWIFT / BIC Code</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={draft.bankSwift}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, bankSwift: e.target.value }))
                        }
                        className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Add Customer */}
              <form
                onSubmit={handleAddCustomerQuick}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0F172A]">
                    Quick Add Customer ({state.settings.customers.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className={FORM_LABEL_CLS}>Customer Name *</label>
                    <input
                      type="text"
                      required
                      disabled={!canManage}
                      value={newCustomerName}
                      onChange={(e) => setNewCustomerName(e.target.value)}
                      placeholder="Garments / Factory Name"
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Factory / Delivery Address</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={newCustomerAddr}
                      onChange={(e) => setNewCustomerAddr(e.target.value)}
                      placeholder="Savar / Gazipur / Dhaka"
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1 min-w-0">
                      <label className={FORM_LABEL_CLS}>Customer BIN</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={newCustomerBin}
                        onChange={(e) => setNewCustomerBin(e.target.value)}
                        placeholder="00XXXXXXX-XXXX"
                        className={`${FORM_INPUT_CLS} font-mono-tabular`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!canManage}
                      className="h-10 sm:h-8 shrink-0 inline-flex items-center gap-1 rounded bg-[#9E1B32] px-3.5 text-xs font-semibold text-white hover:bg-[#7D1527] cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: DOCUMENT RULES & TERMS                                   */}
          {/* ============================================================== */}
          {activeTab === 'documents' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Prefixes & Financial Year */}
              <div className="xl:col-span-6 rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                <h2 className="text-sm font-bold text-[#0F172A]">Document Number Prefixes</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={FORM_LABEL_CLS}>Financial Year</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={draft.documentNumbers.financialYear}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          documentNumbers: {
                            ...prev.documentNumbers,
                            financialYear: e.target.value,
                          },
                        }))
                      }
                      className={`${FORM_INPUT_CLS} font-mono-tabular`}
                    />
                  </div>
                  {(
                    [
                      ['piPrefix', 'PI Prefix', '0001'],
                      ['poPrefix', 'PO Prefix', '0001'],
                      ['grnPrefix', 'GRN Prefix', '0001'],
                      ['challanPrefix', 'Delivery Challan Prefix', '0001'],
                      ['gatePassPrefix', 'Gate Pass Prefix', '0001'],
                      ['billPrefix', 'Supplier Bill Prefix', '0001'],
                      ['paymentPrefix', 'Payment Voucher Prefix', '0001'],
                      ['invoicePrefix', 'Customer Invoice Prefix', '0001'],
                      ['receiptPrefix', 'Customer Receipt Prefix', '0001'],
                    ] as const
                  ).map(([fieldKey, label, sampleSeq]) => {
                    const val = draft.documentNumbers[fieldKey] || '';
                    return (
                      <div key={fieldKey}>
                        <div className="flex items-center justify-between gap-2">
                          <label className={FORM_LABEL_CLS}>{label}</label>
                          <span className="text-[10px] font-mono-tabular text-[#64748B]">
                            e.g. {val || 'DOC'}/{fy}/{sampleSeq}
                          </span>
                        </div>
                        <input
                          type="text"
                          disabled={!canManage}
                          value={val}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              documentNumbers: {
                                ...prev.documentNumbers,
                                [fieldKey]: e.target.value,
                              },
                            }))
                          }
                          className={`${FORM_INPUT_CLS} font-mono-tabular`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Print Terms & Notes */}
              <div className="xl:col-span-6 rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                <h2 className="text-sm font-bold text-[#0F172A]">Custom Print Terms</h2>

                <div className="space-y-3">
                  <div>
                    <label className={FORM_LABEL_CLS}>Extra PO Term (#8)</label>
                    <textarea
                      rows={2}
                      disabled={!canManage}
                      value={draft.poTermsNote || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, poTermsNote: e.target.value }))
                      }
                      placeholder="Optional extra term on PO PDF..."
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                    />
                  </div>

                  <div>
                    <label className={FORM_LABEL_CLS}>Extra PI Term (#11)</label>
                    <textarea
                      rows={2}
                      disabled={!canManage}
                      value={draft.piTermsNote || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, piTermsNote: e.target.value }))
                      }
                      placeholder="Optional extra term on PI PDF..."
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                    />
                  </div>

                  <div>
                    <label className={FORM_LABEL_CLS}>Challan Receipt Note</label>
                    <textarea
                      rows={2}
                      disabled={!canManage}
                      value={draft.challanReceiptNote || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, challanReceiptNote: e.target.value }))
                      }
                      placeholder="Leave blank for default receipt note..."
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                    />
                  </div>

                  <div>
                    <label className={FORM_LABEL_CLS}>Challan Declaration Note</label>
                    <textarea
                      rows={2}
                      disabled={!canManage}
                      value={draft.challanDeclarationNote || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          challanDeclarationNote: e.target.value,
                        }))
                      }
                      placeholder="Leave blank for default declaration note..."
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] focus:outline-none focus:border-[#9E1B32]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: BACKUP, PROFILE & NEW COMPANY HANDOVER                   */}
          {/* ============================================================== */}
          {activeTab === 'handover' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Company Profile Export / Import */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#0F172A]">Company Profile (.json)</h2>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Export or import company info, logo, theme, and prefixes.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleExportCompanyProfileJson}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#047857] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#065F46] cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      <span>Export Profile</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => profileJsonRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="h-4 w-4 text-[#047857]" />
                      <span>Import Profile</span>
                    </button>
                    <input
                      ref={profileJsonRef}
                      type="file"
                      accept=".json"
                      onChange={handleImportCompanyProfileJson}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* Full Database Backup & Excel Master Import */}
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#0F172A]">
                      Database Backup &amp; Excel Import
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Backup/restore full database or import Artwork / Price Book Excel sheets.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        exportFullBackupJson(state);
                        notify('Downloaded full JSON ERP backup.');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#7D1527] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Full JSON Backup</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => fullJsonRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#9E1B32]" />
                      <span>Restore JSON</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => excelImportRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2.5 text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5] cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span>Import Excel</span>
                    </button>
                    <input
                      ref={fullJsonRef}
                      type="file"
                      accept=".json"
                      onChange={handleRestoreFullJson}
                      className="hidden"
                    />
                    <input
                      ref={excelImportRef}
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleImportExcel}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Super Admin Only: New Company Clean Reset */}
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-lg bg-[#FEE2E2] border border-[#FCA5A5] flex items-center justify-center shrink-0">
                      <AlertTriangle className="h-5 w-5 text-[#DC2626]" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#991B1B]">New Company Clean Reset</h3>
                      <p className="text-xs text-[#7F1D1D] mt-0.5">
                        Clears all transactions (PI, PO, GRN, Challans, Stock, Bills &amp; Invoices) while preserving company settings, logo, theme, and users.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        exportFullBackupJson(state);
                        notify('Downloaded safety backup JSON before reset.', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Backup</span>
                    </button>
                    <button
                      type="button"
                      disabled={!isSuperAdmin}
                      onClick={() => {
                        if (!draft.companyName.trim()) {
                          notify('Company Legal Name is required before reset.', 'error');
                          setActiveTab('identity');
                          return;
                        }
                        setResetConfirmText('');
                        setResetModalOpen(true);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                        isSuperAdmin
                          ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C] cursor-pointer'
                          : 'bg-[#E2E8F0] text-[#64748B] cursor-not-allowed'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clean Reset</span>
                    </button>
                  </div>
                </div>
                {!isSuperAdmin && (
                  <p className="text-[11px] font-semibold text-[#991B1B] flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Only Super Admin can run a clean reset.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 6 (ADMIN ONLY): ENTRY FIELD CUSTOMIZER & MANDATORY RULES   */}
          {/* ============================================================== */}
          {activeTab === 'fields' && isAdminUser && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#93C5FD] bg-[#EFF6FF] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#1E3A8A]">
                    Admin Entry Field Access, Visibility &amp; Mandatory (*) Rules
                  </h2>
                  <p className="text-xs text-[#1D4ED8] mt-0.5">
                    Only visible to Admin accounts. Hide any entry field, lock it to Read-Only, grant Full Access, or mark it Mandatory (*). Click &ldquo;Save &amp; Apply Changes&rdquo; above to save.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraft((prev) => ({ ...prev, fieldCustomizations: {} }));
                    notify('Reset all entry field rules to default in draft. Click Save & Apply Changes.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#93C5FD] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Defaults</span>
                </button>
              </div>

              <div className="space-y-3">
                {(
                  [
                    'Customer PI',
                    'Purchase Order',
                    'Delivery Challan',
                    'Customer Master',
                    'Supplier Master',
                    'Warehouse & Vehicle',
                  ] as const
                ).map((mod) => {
                  const modFields = CONFIGURABLE_ERP_FIELDS.filter((f) => f.module === mod);
                  return (
                    <div
                      key={mod}
                      className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden"
                    >
                      <div className="bg-[#F8FAFC] border-b border-[#E2E8F0] px-4 py-2.5 flex items-center justify-between">
                        <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                          {mod} Entry Fields
                        </span>
                        <span className="text-[11px] font-mono-tabular text-[#64748B]">
                          {modFields.length} fields
                        </span>
                      </div>
                      <div className="divide-y divide-[#F1F5F9]">
                        {modFields.map((field) => {
                          const currentRule = draft.fieldCustomizations?.[field.key] || {};
                          const accessMode: 'editable' | 'readonly' | 'hidden' = currentRule.hidden
                            ? 'hidden'
                            : currentRule.readOnly
                            ? 'readonly'
                            : 'editable';
                          const isMandatory =
                            typeof currentRule.mandatory === 'boolean'
                              ? currentRule.mandatory
                              : Boolean(field.defaultMandatory);

                          return (
                            <div
                              key={field.key}
                              className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 hover:bg-[#F8FAFC]/60"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#0F172A]">
                                  {field.label}
                                  {isMandatory && !currentRule.hidden && (
                                    <span className="ml-1 text-[#DC2626] font-extrabold">*</span>
                                  )}
                                </p>
                                <p className="text-[10.5px] text-[#64748B] font-mono-tabular">
                                  {field.key}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 shrink-0">
                                <select
                                  value={accessMode}
                                  onChange={(e) => {
                                    const nextMode = e.target.value as
                                      | 'editable'
                                      | 'readonly'
                                      | 'hidden';
                                    setDraft((prev) => ({
                                      ...prev,
                                      fieldCustomizations: {
                                        ...(prev.fieldCustomizations || {}),
                                        [field.key]: {
                                          ...(prev.fieldCustomizations?.[field.key] || {}),
                                          hidden: nextMode === 'hidden',
                                          readOnly: nextMode === 'readonly',
                                        },
                                      },
                                    }));
                                  }}
                                  className="h-8 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/20"
                                >
                                  <option value="editable">Full Access (Editable)</option>
                                  <option value="readonly">View Only (Locked)</option>
                                  <option value="hidden">Hide Field</option>
                                </select>

                                <label
                                  className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                                    accessMode === 'hidden'
                                      ? 'opacity-40 pointer-events-none text-[#94A3B8]'
                                      : 'text-[#334155]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={accessMode === 'hidden'}
                                    checked={isMandatory}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setDraft((prev) => ({
                                        ...prev,
                                        fieldCustomizations: {
                                          ...(prev.fieldCustomizations || {}),
                                          [field.key]: {
                                            ...(prev.fieldCustomizations?.[field.key] || {}),
                                            mandatory: checked,
                                          },
                                        },
                                      }));
                                    }}
                                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#9E1B32] focus:ring-[#9E1B32]"
                                  />
                                  <span>Mandatory (*)</span>
                                </label>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for New Company Clean Reset */}
      <Modal
        open={resetModalOpen}
        onClose={() => !isResetting && setResetModalOpen(false)}
        title="Clean Reset for New Company"
        subtitle={`Company: ${draftIdentity.companyName}`}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-[#7F1D1D] space-y-1">
            <p className="font-bold">Warning: Irreversible Transactional Wipe</p>
            <p>
              Deletes all PIs, Requisitions, POs, GRNs, QC, Stock Movements, Bills, Payments, Challans, Invoices &amp; Receipts. Keeps company settings, logo, theme, users &amp; approval limits.
            </p>
            {hasUnsavedChanges && (
              <p className="font-semibold">Unsaved company &amp; theme edits will be applied during reset.</p>
            )}
          </div>

          <div className="space-y-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={keepMastersOnReset}
                onChange={(e) => setKeepMastersOnReset(e.target.checked)}
                className="rounded border-[#94A3B8]"
              />
              <span className="font-semibold text-[#0F172A]">
                Keep Master Data (Artworks, Customers, Suppliers, Warehouses, Vehicles, Retailers)
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={keepPriceBookOnReset}
                onChange={(e) => setKeepPriceBookOnReset(e.target.checked)}
                className="rounded border-[#94A3B8]"
              />
              <span className="font-semibold text-[#0F172A]">
                Keep Supplier Price Book Rates
              </span>
            </label>
          </div>

          <div>
            <label className={FORM_LABEL_CLS}>
              Type <span className="font-mono-tabular font-bold text-[#DC2626]">RESET</span> to confirm
            </label>
            <input
              type="text"
              autoFocus
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder="Type RESET"
              className={`${FORM_INPUT_CLS} font-mono-tabular uppercase`}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              disabled={isResetting}
              onClick={() => setResetModalOpen(false)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isResetting || resetConfirmText.trim().toUpperCase() !== 'RESET'}
              onClick={handleConfirmCompanyReset}
              className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
            >
              {isResetting ? 'Cleaning Workspace...' : 'Confirm Reset'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
