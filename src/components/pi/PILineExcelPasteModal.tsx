import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { ArtworkItem, CustomerPILine, PriceBookItem, ProductOptionMaster } from '../../types/erp';
import { formatCurrencyUsd, formatNumber, isProductActiveForPI } from '../../utils/calculations';
import {
  PI_PASTE_FIELD_OPTIONS,
  PILinePasteColKey,
  applyGridToPILines,
  detectHeaderColumns,
  downloadPILineImportTemplate,
  parseClipboardTsvGrid,
  parseExcelFileToGrids,
} from '../../utils/piLinePaste';

interface PILineExcelPasteModalProps {
  open: boolean;
  onClose: () => void;
  existingLines: CustomerPILine[];
  lineColOrder: PILinePasteColKey[];
  artworks: ArtworkItem[];
  buyerActiveArtworks: ArtworkItem[];
  priceBook: PriceBookItem[];
  productOptions: ProductOptionMaster[];
  retailer: string;
  estCompletionDate: string;
  actorName: string;
  defaultArtworkId: string;
  onApply: (result: {
    lines: CustomerPILine[];
    addedCount: number;
    updatedCount: number;
    unmatchedProductCodes: string[];
    detectedRetailer?: string;
    mode: 'append' | 'replace';
  }) => void;
}

export const PILineExcelPasteModal: React.FC<PILineExcelPasteModalProps> = ({
  open,
  onClose,
  existingLines,
  lineColOrder,
  artworks,
  buyerActiveArtworks,
  priceBook,
  productOptions,
  retailer,
  estCompletionDate,
  actorName,
  defaultArtworkId,
  onApply,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [sourceTab, setSourceTab] = useState<'paste' | 'file'>('paste');
  const [pasteText, setPasteText] = useState('');
  const [loadedFileName, setLoadedFileName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [sheetsMap, setSheetsMap] = useState<Record<string, string[][]>>({});
  const [fileError, setFileError] = useState('');

  const [hasHeaderRow, setHasHeaderRow] = useState(true);
  const [startColKey, setStartColKey] = useState<PILinePasteColKey>('color');
  const [customColumnMap, setCustomColumnMap] = useState<
    Record<number, PILinePasteColKey | 'ignore'>
  >({});
  const [fallbackArtworkId, setFallbackArtworkId] = useState(defaultArtworkId);
  const [applyMode, setApplyMode] = useState<'append' | 'replace'>(
    existingLines.length > 0 ? 'append' : 'replace'
  );

  useEffect(() => {
    if (!open) return;
    setFallbackArtworkId(
      defaultArtworkId || existingLines[existingLines.length - 1]?.artworkId || ''
    );
    setApplyMode(existingLines.length > 0 ? 'append' : 'replace');
  }, [open, defaultArtworkId, existingLines]);

  const rawGrid = useMemo(() => {
    if (sourceTab === 'paste') {
      return parseClipboardTsvGrid(pasteText);
    }
    if (!selectedSheet || !sheetsMap[selectedSheet]) return [];
    return sheetsMap[selectedSheet];
  }, [sourceTab, pasteText, selectedSheet, sheetsMap]);

  const autoDetection = useMemo(() => {
    if (rawGrid.length === 0) {
      return { isHeader: false, mapping: [] as Array<PILinePasteColKey | null> };
    }
    return detectHeaderColumns(rawGrid[0]);
  }, [rawGrid]);

  useEffect(() => {
    if (rawGrid.length === 0) return;
    setHasHeaderRow(autoDetection.isHeader);
    setCustomColumnMap({});
    if (!autoDetection.isHeader) {
      const colCount = Math.max(...rawGrid.map((r) => r.length));
      if (colCount <= 4 && lineColOrder.includes('color')) {
        setStartColKey('color');
      } else {
        setStartColKey(lineColOrder[0] || 'customerOrderRef');
      }
    }
  }, [rawGrid, autoDetection.isHeader, lineColOrder]);

  const dataRows = useMemo(() => {
    if (rawGrid.length === 0) return [];
    return hasHeaderRow ? rawGrid.slice(1) : rawGrid;
  }, [rawGrid, hasHeaderRow]);

  const maxColCount = useMemo(
    () => (rawGrid.length > 0 ? Math.max(...rawGrid.map((r) => r.length)) : 0),
    [rawGrid]
  );

  const effectiveColumnMapping = useMemo<Array<PILinePasteColKey | 'ignore' | null>>(() => {
    const startIdx = Math.max(0, lineColOrder.indexOf(startColKey));
    const list: Array<PILinePasteColKey | 'ignore' | null> = [];
    for (let c = 0; c < maxColCount; c++) {
      if (customColumnMap[c] !== undefined) {
        list.push(customColumnMap[c]);
      } else if (hasHeaderRow && autoDetection.mapping[c]) {
        list.push(autoDetection.mapping[c]);
      } else {
        list.push(lineColOrder[startIdx + c] || 'ignore');
      }
    }
    return list;
  }, [maxColCount, customColumnMap, hasHeaderRow, autoDetection.mapping, lineColOrder, startColKey]);

  const activeArtworksList = useMemo(
    () =>
      buyerActiveArtworks.length > 0
        ? buyerActiveArtworks
        : artworks
            .filter((a) => isProductActiveForPI(a))
            .slice()
            .sort((a, b) => a.productCode.localeCompare(b.productCode)),
    [buyerActiveArtworks, artworks]
  );

  const previewResult = useMemo(() => {
    if (dataRows.length === 0) return null;
    return applyGridToPILines({
      grid: dataRows,
      columnMapping: effectiveColumnMapping,
      existingLines: [],
      startRowIndex: 0,
      artworks,
      buyerActiveArtworks,
      priceBook,
      productOptions,
      retailer,
      estCompletionDate,
      actorName,
      fallbackArtworkId,
      mode: 'replace',
    });
  }, [
    dataRows,
    effectiveColumnMapping,
    artworks,
    buyerActiveArtworks,
    priceBook,
    productOptions,
    retailer,
    estCompletionDate,
    actorName,
    fallbackArtworkId,
  ]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError('');
    try {
      const parsed = await parseExcelFileToGrids(file);
      setLoadedFileName(parsed.fileName);
      setSheetNames(parsed.sheetNames);
      setSelectedSheet(parsed.sheetNames[0] || '');
      setSheetsMap(parsed.sheets);
    } catch {
      setFileError('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.');
    }
    e.target.value = '';
  };

  const handleConfirmApply = () => {
    if (dataRows.length === 0) return;
    const res = applyGridToPILines({
      grid: dataRows,
      columnMapping: effectiveColumnMapping,
      existingLines,
      startRowIndex: 0,
      artworks,
      buyerActiveArtworks,
      priceBook,
      productOptions,
      retailer,
      estCompletionDate,
      actorName,
      fallbackArtworkId,
      mode: applyMode,
    });

    if (!res.ok) {
      setFileError(res.error || 'Could not apply Excel rows.');
      return;
    }

    onApply({
      lines: res.lines,
      addedCount: res.addedCount,
      updatedCount: res.updatedCount,
      unmatchedProductCodes: res.unmatchedProductCodes,
      detectedRetailer: res.detectedRetailer,
      mode: applyMode,
    });
    setPasteText('');
    setLoadedFileName('');
    setSheetNames([]);
    setSheetsMap({});
    setFileError('');
    onClose();
  };

  const handleDownloadTemplate = () => {
    downloadPILineImportTemplate({
      retailer,
      activeArtworks: activeArtworksList,
      defaultArtworkId: fallbackArtworkId || defaultArtworkId,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden my-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#9E1B32] text-white">
          <div className="flex items-center gap-2.5">
            <ClipboardPaste className="h-4 w-4" />
            <div>
              <h2 className="text-sm font-bold">
                Excel Copy-Paste / Upload PI Line Items
              </h2>
              <p className="text-[11px] text-white/85">
                Copy cells directly from Excel (with or without headers) or upload an .xlsx / .csv sheet to populate all rows at once
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25 transition-colors"
              title="Download ready-to-use Excel template (.xlsx)"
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
          {/* Source Toggle & Options */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => setSourceTab('paste')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sourceTab === 'paste'
                    ? 'bg-[#9E1B32] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste from Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('file')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sourceTab === 'file'
                    ? 'bg-[#9E1B32] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Upload .xlsx / .csv</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-medium text-[#334155]">
                <input
                  type="checkbox"
                  checked={hasHeaderRow}
                  onChange={(e) => setHasHeaderRow(e.target.checked)}
                  className="rounded border-[#94A3B8] text-[#9E1B32] focus:ring-[#9E1B32]"
                />
                <span>First row is header</span>
              </label>

              {existingLines.length > 0 && (
                <div className="inline-flex rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setApplyMode('append')}
                    className={`px-2.5 py-1 rounded font-semibold ${
                      applyMode === 'append'
                        ? 'bg-[#065F46] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Append ({existingLines.length} existing)
                  </button>
                  <button
                    type="button"
                    onClick={() => setApplyMode('replace')}
                    className={`px-2.5 py-1 rounded font-semibold ${
                      applyMode === 'replace'
                        ? 'bg-[#9E1B32] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Replace All
                  </button>
                </div>
              )}
            </div>
          </div>

          {sourceTab === 'paste' ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#334155]">
                  Paste your copied Excel cells below (Ctrl+V / Cmd+V):
                </span>
                <span className="text-[11px] text-[#64748B]">
                  Tip: You can also press <strong>Ctrl+V</strong> directly inside any cell in the Line Items table!
                </span>
              </div>
              <textarea
                rows={5}
                autoFocus
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  setFileError('');
                }}
                className="w-full rounded-lg border border-[#94A3B8] bg-[#F8FAFC] p-3 font-mono-tabular text-xs text-[#0F172A] focus:bg-white focus:border-[#9E1B32] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/20"
              />
            </div>
          ) : (
            <div className="rounded-lg border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-center space-y-2">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{loadedFileName ? `Change File (${loadedFileName})` : 'Choose Excel / CSV File'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#065F46] bg-white px-3.5 py-2 text-xs font-semibold text-[#065F46] hover:bg-[#ECFDF5] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Template (.xlsx)</span>
                </button>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Template includes columns (Order Ref, Product Code, Colour, Size Mark, Barcode No, Qty, Disc %)
                {retailer ? ` and an Active Product Codes reference sheet for ${retailer}.` : '.'}
              </p>
              {sheetNames.length > 1 && (
                <div className="flex items-center justify-center gap-2 pt-1 text-xs">
                  <span className="font-semibold text-[#334155]">Sheet:</span>
                  <select
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                    className="h-8 rounded border border-[#94A3B8] bg-white px-2 text-xs text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
                  >
                    {sheetNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Fallback Product + Column Start Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                Default Product Code (used when Excel has no Product Code column)
              </label>
              <select
                value={fallbackArtworkId}
                onChange={(e) => setFallbackArtworkId(e.target.value)}
                className="w-full h-8 px-2.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
              >
                <option value="">-- Use Product Code Column Only --</option>
                {activeArtworksList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.productCode} ({a.retailer} · {a.labelType})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#334155] mb-1">
                Starting Column (when pasting without headers)
              </label>
              <select
                value={startColKey}
                disabled={hasHeaderRow}
                onChange={(e) => {
                  setStartColKey(e.target.value as PILinePasteColKey);
                  setCustomColumnMap({});
                }}
                className="w-full h-8 px-2.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] disabled:bg-[#F1F5F9] disabled:text-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
              >
                {lineColOrder
                  .filter((k) => k !== 'unitPriceUsd' && k !== 'lineTotalUsd')
                  .map((k) => (
                    <option key={k} value={k}>
                      {PI_PASTE_FIELD_OPTIONS.find((o) => o.key === k)?.label || k}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Column Mapping & Live Preview */}
          {rawGrid.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#0F172A]">
                  Column Mapping &amp; Preview ({dataRows.length} data row{dataRows.length === 1 ? '' : 's'})
                </span>
                {previewResult?.ok && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#065F46]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ready to add {previewResult.lines.length} line(s)
                  </span>
                )}
              </div>

              {previewResult && previewResult.unmatchedProductCodes.length > 0 && (
                <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Unmatched Product Code(s) in active Product Master:{' '}
                    <strong>{previewResult.unmatchedProductCodes.join(', ')}</strong>. Those rows will fall back to the selected Default Product Code if set.
                  </span>
                </div>
              )}

              {previewResult && !previewResult.ok && (
                <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                  {previewResult.error}
                </div>
              )}

              <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto max-h-60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F9EBEE] border-b border-[#F3C5CD] sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-[#881337]">
                        #
                      </th>
                      {Array.from({ length: maxColCount }).map((_, colIdx) => {
                        const assigned = effectiveColumnMapping[colIdx] || 'ignore';
                        return (
                          <th key={colIdx} className="px-1.5 py-1.5 min-w-[125px]">
                            <div className="text-[10px] font-semibold text-[#64748B] truncate mb-0.5">
                              {hasHeaderRow ? rawGrid[0]?.[colIdx] || `Col ${colIdx + 1}` : `Col ${colIdx + 1}`}
                            </div>
                            <select
                              value={assigned === 'unitPriceUsd' || assigned === 'lineTotalUsd' ? 'ignore' : assigned}
                              onChange={(e) =>
                                setCustomColumnMap((prev) => ({
                                  ...prev,
                                  [colIdx]: e.target.value as PILinePasteColKey | 'ignore',
                                }))
                              }
                              className="w-full h-7 px-1.5 text-[11px] font-semibold rounded border border-[#94A3B8] bg-white text-[#0F172A]"
                            >
                              {PI_PASTE_FIELD_OPTIONS.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </th>
                        );
                      })}
                      {previewResult?.ok && (
                        <th className="px-2 py-1.5 text-[10px] font-bold uppercase text-[#065F46] text-right whitespace-nowrap">
                          Resolved Total
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {dataRows.slice(0, 50).map((row, rIdx) => {
                      const resolvedLine = previewResult?.ok ? previewResult.lines[rIdx] : undefined;
                      return (
                        <tr key={rIdx} className="hover:bg-[#F8FAFC]">
                          <td className="px-2 py-1.5 font-mono-tabular text-[11px] text-[#64748B]">
                            {rIdx + 1}
                          </td>
                          {Array.from({ length: maxColCount }).map((_, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-2 py-1.5 font-mono-tabular text-[11px] text-[#0F172A] whitespace-nowrap"
                            >
                              {row[cIdx] ?? ''}
                            </td>
                          ))}
                          {previewResult?.ok && (
                            <td className="px-2 py-1.5 text-right font-mono-tabular text-[11px] whitespace-nowrap">
                              {resolvedLine ? (
                                <span className="font-semibold text-[#065F46]">
                                  {resolvedLine.productCode} · {formatNumber(resolvedLine.qty)} pcs ·{' '}
                                  {formatCurrencyUsd(resolvedLine.lineTotalUsd)}
                                </span>
                              ) : (
                                <span className="text-[#B91C1C]">No product</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {dataRows.length > 50 && (
                <p className="text-[11px] text-[#64748B]">
                  Showing first 50 rows in preview — all {dataRows.length} rows will be applied.
                </p>
              )}
            </div>
          )}

          {fileError && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {fileError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!previewResult?.ok || previewResult.lines.length === 0}
              onClick={handleConfirmApply}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>
                {applyMode === 'replace'
                  ? `Load ${previewResult?.lines.length || 0} Line(s) to PI`
                  : `Add ${previewResult?.lines.length || 0} Line(s) to PI`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
