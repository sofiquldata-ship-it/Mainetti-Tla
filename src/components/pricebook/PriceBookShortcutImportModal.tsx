import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { formatDate } from '../../utils/calculations';
import { downloadImportErrorsExcel } from '../../utils/excel';
import {
  PriceBookImportSummary,
  downloadPriceBookShortcutTemplate,
  mapAndValidatePriceBookRows,
  parsePastedTabularText,
  parsePriceBookSpreadsheetFile,
} from '../../utils/priceBookImport';

interface PriceBookShortcutImportModalProps {
  open: boolean;
  onClose: () => void;
}

const SAMPLE_PASTE_ROW = [
  [
    'Supplier Name',
    'Supplier Address',
    'Retailer',
    'Product Code',
    'Product Type',
    'Measurement',
    'Product Type-For Mushak',
    'HS Code',
    'Buying Price BDT Per Pcs IN-VAT & TDS',
    'Net Price for PO // Buying Price USD Per Pcs',
    'Buying Price USD Per Pcs In-Vat & TDS',
    'Conversion Rate (USD to BDT)',
    'Price Approved Date',
    'Product Development Status',
    'Product Approved Status',
    'Agreed Lead Time (Days)',
    'WEIGHT PER PCS (GRAMS)',
    'Customer Agreed Lead Time (Days)',
    'Contact Person Name',
    'Contact Person Email',
    'Contact Person Phone Number',
    'CC-mail address',
    'CC-mail address2',
    'CC-mail address3',
  ].join('\t'),
  [
    'TWOSUNS',
    '137/1 BASHON SHARAK, ADEPASHA, GAZIPUR-1704, BANGLADESH',
    'JAJU',
    'WHITE STRING',
    'TAG LOOP',
    '240 MM',
    'ANTI-COPY',
    '6217.10.00',
    '',
    '0.008',
    '0.009621053',
    'Current Bank Rate',
    '08-02-25',
    'Developed',
    'Approved',
    '12WD',
    '0.42',
    '14WD',
    'Asrifa Akter Lina',
    'asrifa@twosuns.asia',
    '01719-431017',
    'shiuli@twosuns.asia',
    '',
    '',
  ].join('\t'),
].join('\n');

export const PriceBookShortcutImportModal: React.FC<PriceBookShortcutImportModalProps> = ({
  open,
  onClose,
}) => {
  const { state, can, notify, importPriceBookBatch } = useErp();
  const fileRef = useRef<HTMLInputElement>(null);

  const [modeTab, setModeTab] = useState<'paste' | 'excel'>('paste');
  const [pasteText, setPasteText] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<'update' | 'skip'>('update');

  const [loadedFileName, setLoadedFileName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [sheetsMap, setSheetsMap] = useState<
    Record<string, { headers: string[]; rows: Record<string, unknown>[] }>
  >({});

  const rawRowsInfo = useMemo(() => {
    if (modeTab === 'paste') {
      if (!pasteText.trim()) return { headers: [] as string[], rows: [] as Record<string, unknown>[] };
      return parsePastedTabularText(pasteText);
    }
    if (!selectedSheet || !sheetsMap[selectedSheet]) {
      return { headers: [] as string[], rows: [] as Record<string, unknown>[] };
    }
    return sheetsMap[selectedSheet];
  }, [modeTab, pasteText, selectedSheet, sheetsMap]);

  const preview: PriceBookImportSummary | null = useMemo(() => {
    if (rawRowsInfo.rows.length === 0) return null;
    return mapAndValidatePriceBookRows({
      rawRows: rawRowsInfo.rows,
      existingPriceBook: state.priceBook,
      defaults: {
        usdToBdtRate: state.settings.defaultUsdToBdtRate,
        vatRatePct: state.settings.defaultVatRatePct,
        tdsRatePct: state.settings.defaultTdsRatePct,
        vdsRatePct: state.settings.defaultVdsRatePct,
      },
    });
  }, [rawRowsInfo.rows, state.priceBook, state.settings]);

  if (!open) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parsePriceBookSpreadsheetFile(file);
      setLoadedFileName(parsed.fileName);
      setSheetNames(parsed.sheetNames);
      setSelectedSheet(parsed.sheetNames[0] || '');
      setSheetsMap(parsed.sheets);
      notify(`Loaded "${parsed.fileName}" (${parsed.sheetNames.length} sheet(s)).`, 'info');
    } catch {
      notify('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
    }
    e.target.value = '';
  };

  const handleCommitImport = () => {
    if (!can('Create')) {
      notify('Your current user role lacks permission to import Price Book entries.', 'error');
      return;
    }
    if (!preview) return;
    const validItems = preview.rows
      .filter((r) => r.status !== 'error' && r.item)
      .map((r) => r.item!);

    if (validItems.length === 0) {
      notify('No valid rows found to import. Check the validation errors below.', 'error');
      return;
    }

    const res = importPriceBookBatch({
      items: validItems,
      mode: duplicateMode,
      sourceLabel: modeTab === 'paste' ? 'Excel Copy-Paste Shortcut' : loadedFileName || 'Excel Upload',
      errorCount: preview.errorCount,
    });

    notify(
      `Imported Price Book: +${res.inserted} new, ${res.updated} updated${
        res.pendingApproval > 0
          ? `, ${res.pendingApproval} price change(s) sent for Super Admin approval`
          : ''
      }${res.skipped > 0 ? `, ${res.skipped} skipped` : ''}${
        res.createdMastersCount > 0 ? ` (+${res.createdMastersCount} Master records synced)` : ''
      }.`,
      res.pendingApproval > 0 ? 'warning' : 'success'
    );

    setPasteText('');
    setLoadedFileName('');
    setSheetNames([]);
    setSheetsMap({});
    onClose();
  };

  const errorRows = preview?.rows.filter((r) => r.status === 'error') || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-6xl rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden my-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#9E1B32] text-white">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4" />
            <div>
              <h2 className="text-sm font-bold">
                Quick Supplier Price Book Import (Excel Copy-Paste / .xlsx)
              </h2>
              <p className="text-[11px] text-white/85">
                Supports your exact Excel columns (BDT/USD VAT &amp; TDS, Measurement, Lead Time WD, CC Emails) with auto-uppercase &amp; Master Data sync
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                downloadPriceBookShortcutTemplate();
                notify('Downloaded sample Price Book template (.xlsx)', 'info');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Template (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-2 max-h-[82vh] overflow-y-auto">
          {/* Mode Tabs & Duplicate Option */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => setModeTab('paste')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  modeTab === 'paste'
                    ? 'bg-[#9E1B32] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Copy &amp; Paste from Excel (Fastest)</span>
              </button>
              <button
                type="button"
                onClick={() => setModeTab('excel')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  modeTab === 'excel'
                    ? 'bg-[#9E1B32] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Upload .xlsx / .xls / .csv</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[#475569]">If Supplier + Product + Retailer exists:</span>
              <select
                value={duplicateMode}
                onChange={(e) => setDuplicateMode(e.target.value as 'update' | 'skip')}
                className="h-8 px-2.5 text-xs font-semibold rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
              >
                <option value="update">Update Existing Price</option>
                <option value="skip">Skip Duplicates</option>
              </select>
            </div>
          </div>

          {/* Input Zone */}
          {modeTab === 'paste' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#334155]">
                  Select your Excel header row + data rows → press <strong>Ctrl+C</strong> → click below and press <strong>Ctrl+V</strong>:
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPasteText(SAMPLE_PASTE_ROW)}
                    className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#E2E8F0]"
                  >
                    Load Example Row
                  </button>
                  {pasteText && (
                    <button
                      type="button"
                      onClick={() => setPasteText('')}
                      className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                className="w-full rounded border border-[#94A3B8] bg-white p-3 font-mono text-[11px] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
              />
            </div>
          ) : (
            <div className="rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0F172A]">
                  {loadedFileName ? `Loaded: ${loadedFileName}` : 'Choose Excel (.xlsx / .xls) or CSV file'}
                </p>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Automatically detects columns like Supplier Name, Product Code, Measurement, Product Type-For Mushak, Buying Price BDT/USD, Lead Time (12WD), CC-mail address 1/2/3.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sheetNames.length > 1 && (
                  <select
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                    className="h-8 px-2.5 text-xs font-semibold rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
                  >
                    {sheetNames.map((s) => (
                      <option key={s} value={s}>
                        Sheet: {s} ({sheetsMap[s]?.rows.length || 0} rows)
                      </option>
                    ))}
                  </select>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Select Spreadsheet File</span>
                </button>
              </div>
            </div>
          )}

          {/* Live Validation & Preview */}
          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">Detected Rows</p>
                  <p className="text-base font-bold font-mono-tabular text-[#0F172A]">
                    {preview.totalRows}
                  </p>
                </div>
                <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[#047857]">Ready (New)</p>
                  <p className="text-base font-bold font-mono-tabular text-[#065F46]">
                    {preview.validNew}
                  </p>
                </div>
                <div className="rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[#4338CA]">
                    Existing ({duplicateMode === 'update' ? 'Will Update' : 'Will Skip'})
                  </p>
                  <p className="text-base font-bold font-mono-tabular text-[#3730A3]">
                    {preview.validExisting}
                  </p>
                </div>
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[#B91C1C]">Errors (Skipped)</p>
                  <p className="text-base font-bold font-mono-tabular text-[#991B1B]">
                    {preview.errorCount}
                  </p>
                </div>
              </div>

              {errorRows.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#991B1B]">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4" />
                    {errorRows.length} row(s) have missing Supplier, Product Code, or Buying Price and will be skipped.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      downloadImportErrorsExcel(
                        'Price_Book_Shortcut',
                        errorRows.map((e) => ({
                          rowNumber: e.rowNumber,
                          identifier: `Row ${e.rowNumber}`,
                          errorMessage: e.errorMessage || 'Invalid row',
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download Errors (.xlsx)</span>
                  </button>
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-lg border border-[#E5E7EB] overflow-x-auto max-h-64">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="sticky top-0 bg-[#F9EBEE] text-[#881337] border-b border-[#F3C5CD]">
                    <tr>
                      <th className="px-2.5 py-2">Row</th>
                      <th className="px-2.5 py-2">State</th>
                      <th className="px-2.5 py-2">Supplier &amp; Contact</th>
                      <th className="px-2.5 py-2">Retailer &amp; Product</th>
                      <th className="px-2.5 py-2">Meas / Mushak / HS</th>
                      <th className="px-2.5 py-2 text-right">Input &amp; Net PO ($)</th>
                      <th className="px-2.5 py-2">Lead &amp; Approval</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {preview.rows.slice(0, 50).map((row) => {
                      const it = row.item;
                      return (
                        <tr
                          key={row.rowNumber}
                          className={row.status === 'error' ? 'bg-[#FEF2F2]/70' : 'bg-white'}
                        >
                          <td className="px-2.5 py-2 font-mono-tabular">{row.rowNumber}</td>
                          <td className="px-2.5 py-2">
                            {row.status === 'error' ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[#FEE2E2] px-1.5 py-0.5 font-semibold text-[#991B1B]">
                                Error
                              </span>
                            ) : row.status === 'existing' ? (
                              <span className="inline-flex items-center gap-1 rounded bg-[#E0E7FF] px-1.5 py-0.5 font-semibold text-[#3730A3]">
                                {duplicateMode === 'update' ? 'Update' : 'Skip'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-[#D1FAE5] px-1.5 py-0.5 font-semibold text-[#065F46]">
                                New
                              </span>
                            )}
                          </td>
                          {it ? (
                            <>
                              <td className="px-2.5 py-2">
                                <p className="font-bold text-[#0F172A]">{it.supplierName}</p>
                                <p className="text-[10px] text-[#64748B] truncate max-w-[200px]">
                                  {it.contactPerson || '—'} · {it.email || it.phone || '—'}
                                </p>
                              </td>
                              <td className="px-2.5 py-2">
                                <p className="font-mono-tabular font-bold text-[#9E1B32]">
                                  {it.productCode}
                                </p>
                                <p className="text-[10px] text-[#475569]">
                                  {it.retailer} · {it.productType}
                                </p>
                              </td>
                              <td className="px-2.5 py-2">
                                <p>
                                  {row.measurementRaw || `${it.length || ''} ${it.uom || ''}`.trim() || '—'}
                                </p>
                                <p className="text-[10px] text-[#64748B]">
                                  {it.mushakProductType} · {it.hsCode || '—'}
                                </p>
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono-tabular">
                                <p className="font-semibold text-[#0F172A]">
                                  {it.inputCurrency} {it.buyingPriceInVatTds.toFixed(4)}
                                </p>
                                <p className="font-bold text-[#9E1B32]">
                                  PO: ${it.netPoUnitPriceUsd.toFixed(6)}
                                </p>
                              </td>
                              <td className="px-2.5 py-2">
                                <p>
                                  {it.agreedLeadTimeWd} WD · {it.approvalStatus}
                                </p>
                                <p className="text-[10px] text-[#64748B]">
                                  From {formatDate(it.effectiveFrom)}
                                </p>
                              </td>
                            </>
                          ) : (
                            <td colSpan={5} className="px-2.5 py-2 text-[#B91C1C] font-semibold">
                              {row.errorMessage}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {preview.rows.length > 50 && (
                  <p className="px-3 py-1.5 text-[11px] text-[#64748B] bg-[#F8FAFC] border-t border-[#E5E7EB]">
                    Showing first 50 of {preview.rows.length} rows. All valid rows will be imported.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E5E7EB]">
            <p className="text-[11px] text-[#64748B]">
              Missing Suppliers, Retailers, Product Types, Mushak Types &amp; UOMs are automatically created in Master Data.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!preview || preview.validNew + (duplicateMode === 'update' ? preview.validExisting : 0) === 0}
                onClick={handleCommitImport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  Import{' '}
                  {preview
                    ? preview.validNew + (duplicateMode === 'update' ? preview.validExisting : 0)
                    : 0}{' '}
                  Row(s) to Price Book
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
