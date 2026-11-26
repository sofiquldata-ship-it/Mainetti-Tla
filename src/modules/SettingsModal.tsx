import React, { useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { useErp } from '../context/ErpContext';
import { ArtworkItem, ErpDatabaseState, PriceBookItem } from '../types/erp';
import {
  buildArtworkFormulas,
  calculateSupplierPriceTax,
  getNextCustomerCode,
} from '../utils/calculations';
import { exportFullBackupJson, parseMasterExcelFile } from '../utils/excel';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const {
    state,
    updateSettings,
    addCustomer,
    restoreFullBackup,
    resetToSeedData,
    importArtworks,
    importPriceBook,
    notify,
  } = useErp();

  const jsonFileRef = useRef<HTMLInputElement>(null);
  const excelFileRef = useRef<HTMLInputElement>(null);
  const logoFileRef = useRef<HTMLInputElement>(null);

  const handleUploadCompanyLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSettings({
          ...state.settings,
          companyLogoDataUri: reader.result,
        });
        notify('Company logo saved! It will appear on all PO Prints and PDFs.', 'success');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const [usdRate, setUsdRate] = useState(String(state.settings.defaultUsdToBdtRate));
  const [vatRate, setVatRate] = useState(String(state.settings.defaultVatRatePct));
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerAddr, setNewCustomerAddr] = useState('');
  const [newCustomerBin, setNewCustomerBin] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSaveRates = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      ...state.settings,
      defaultUsdToBdtRate: Number(usdRate) || 120,
      defaultVatRatePct: Number(vatRate) || 15,
    });
    notify('Updated default Finance USD-to-BDT & VAT settings.');
  };

  const handleAddCustomer = (e: React.FormEvent) => {
    e.preventDefault();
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
    notify(`Added customer ${newCustomerName.trim()}`);
    setNewCustomerName('');
    setNewCustomerAddr('');
    setNewCustomerBin('');
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ErpDatabaseState;
      if (!parsed.artworks || !parsed.priceBook || !parsed.settings) {
        notify('Invalid Mainetti ERP JSON backup structure.', 'error');
        return;
      }
      restoreFullBackup(parsed);
      onClose();
    } catch {
      notify('Could not parse JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
          const conversionRate = p.conversionRate ?? state.settings.defaultUsdToBdtRate;
          const vatRatePct = p.vatRatePct ?? state.settings.defaultVatRatePct;
          const tdsRatePct = p.tdsRatePct ?? state.settings.defaultTdsRatePct;
          const vdsRatePct = p.vdsRatePct ?? state.settings.defaultVdsRatePct;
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
    } finally {
      e.target.value = '';
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Settings, Master Excel Import & Local DB Backup"
      subtitle="Namespace: localStorage['mainetti_tla_erp_v1']"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-2.5 text-xs">
        {/* Company Logo Upload Section */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                Company Logo (PO Print &amp; PDF Letterhead)
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Upload your company logo (PNG / JPG). It automatically appears on Official PO Prints &amp; Downloaded PDFs.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={logoFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleUploadCompanyLogo}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => logoFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#065F46] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Company Logo</span>
              </button>
              {state.settings.companyLogoDataUri && (
                <button
                  type="button"
                  onClick={() => {
                    updateSettings({
                      ...state.settings,
                      companyLogoDataUri: undefined,
                    });
                    notify('Reverted to default Mainetti logo.', 'info');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reset Default</span>
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Active Logo:
            </span>
            <img
              src={state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH}
              alt="Active Company Logo"
              className="h-10 w-auto max-w-[240px] object-contain"
            />
          </div>
        </div>

        {/* Backup & Restore Actions */}
        <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0F172A]">
            Database Backup, Restore & Excel Import
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                exportFullBackupJson(state);
                notify('Downloaded full JSON ERP backup.');
              }}
              className="flex items-center justify-center gap-2 rounded-lg bg-[#9E1B32] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
            >
              <Download className="h-4 w-4" />
              <span>Export Full JSON Backup</span>
            </button>

            <button
              type="button"
              onClick={() => jsonFileRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <Upload className="h-4 w-4 text-[#9E1B32]" />
              <span>Restore JSON Backup</span>
            </button>
            <input
              ref={jsonFileRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleRestoreJson}
            />

            <button
              type="button"
              onClick={() => excelFileRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5]"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Import Master Excel (.xlsx)</span>
            </button>
            <input
              ref={excelFileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleImportExcel}
            />

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex items-center justify-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Reset to Seed Data</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetToSeedData();
                    setConfirmReset(false);
                    onClose();
                  }}
                  className="flex-1 rounded-lg bg-[#DC2626] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2.5 text-xs font-semibold text-[#334155]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <p className="text-[11px] text-[#64748B]">
            Excel Import supports sheets exported from Artwork Master or Supplier Price Book (`.xlsx`).
          </p>
        </div>

        {/* Finance Rates */}
        <form
          onSubmit={handleSaveRates}
          className="rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-[#0F172A]">
            Global Finance & Statutory Defaults
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className={FORM_LABEL_CLS}>
                Default USD-to-BDT Rate
              </label>
              <input
                type="number"
                step="0.01"
                value={usdRate}
                onChange={(e) => setUsdRate(e.target.value)}
                className={`${FORM_INPUT_CLS} font-mono-tabular`}
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLS}>
                Default VAT Rate %
              </label>
              <input
                type="number"
                step="0.1"
                value={vatRate}
                onChange={(e) => setVatRate(e.target.value)}
                className={`${FORM_INPUT_CLS} font-mono-tabular`}
              />
            </div>
            <button
              type="submit"
              className="h-8 inline-flex items-center justify-center gap-1.5 rounded bg-[#0F172A] px-4 text-xs font-semibold text-white hover:bg-[#334155]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save Defaults</span>
            </button>
          </div>
        </form>

        {/* Quick Add Customer */}
        <form
          onSubmit={handleAddCustomer}
          className="rounded-xl border border-[#E5E7EB] bg-white p-4 space-y-3"
        >
          <h3 className="text-sm font-bold text-[#0F172A]">
            Quick Add Customer Master ({state.settings.customers.length} active)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className={FORM_LABEL_CLS}>
                Customer Name *
              </label>
              <input
                type="text"
                required
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                className={FORM_INPUT_CLS}
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLS}>
                Factory / Delivery Address
              </label>
              <input
                type="text"
                value={newCustomerAddr}
                onChange={(e) => setNewCustomerAddr(e.target.value)}
                className={FORM_INPUT_CLS}
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCustomerBin}
                onChange={(e) => setNewCustomerBin(e.target.value)}
                className={FORM_INPUT_CLS}
              />
              <button
                type="submit"
                className="h-8 shrink-0 inline-flex items-center gap-1 rounded bg-[#9E1B32] px-3 text-xs font-semibold text-white hover:bg-[#7D1527]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};
