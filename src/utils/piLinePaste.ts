import * as XLSX from 'xlsx';
import { buildPILineSnapshot } from '../services/erpEngine';
import { ArtworkItem, CustomerPILine, PriceBookItem, ProductOptionMaster } from '../types/erp';
import { buildArtworkFormulas, isProductActiveForPI } from './calculations';

export type PILinePasteColKey =
  | 'customerOrderRef'
  | 'productCode'
  | 'color'
  | 'sizeMark'
  | 'barcodeNo'
  | 'qty'
  | 'unitPriceUsd'
  | 'discountPct'
  | 'lineTotalUsd';

export const PI_PASTE_FIELD_OPTIONS: Array<{
  key: PILinePasteColKey | 'ignore';
  label: string;
}> = [
  { key: 'customerOrderRef', label: 'Customer Order Ref' },
  { key: 'productCode', label: 'Product Code' },
  { key: 'color', label: 'Colour' },
  { key: 'sizeMark', label: 'Size Mark' },
  { key: 'barcodeNo', label: 'Barcode No' },
  { key: 'qty', label: 'Qty (Pcs)' },
  { key: 'unitPriceUsd', label: 'Sell Price ($)' },
  { key: 'discountPct', label: 'Disc %' },
  { key: 'ignore', label: 'Skip / Ignore' },
];

/**
 * Parses clipboard TSV text copied from Excel / Google Sheets into a 2D string grid.
 * Preserves quoted multiline/tabbed cells and trims trailing blank rows added by Excel.
 */
export function parseClipboardTsvGrid(rawText: string): string[][] {
  if (!rawText) return [];

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
      continue;
    }

    if (ch === '\t') {
      currentRow.push(currentCell);
      currentCell = '';
      continue;
    }

    if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
      continue;
    }

    if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      continue;
    }

    currentCell += ch;
  }

  currentRow.push(currentCell);
  rows.push(currentRow);

  // Drop trailing completely empty rows (Excel typically appends a final newline)
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c.trim() === '')) {
    rows.pop();
  }

  return rows;
}

/**
 * Reads an uploaded .xlsx, .xls, or .csv file into named 2D string grids.
 */
export async function parseExcelFileToGrids(file: File): Promise<{
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, string[][]>;
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheets: Record<string, string[][]> = {};

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: false,
      defval: '',
    });
    const normalized = aoa
      .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []))
      .filter((row) => row.some((c) => c !== ''));
    sheets[name] = normalized;
  }

  return {
    fileName: file.name,
    sheetNames: wb.SheetNames,
    sheets,
  };
}

function normalizeHeaderToken(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function matchHeaderTokenToCol(headerText: string): PILinePasteColKey | null {
  const h = normalizeHeaderToken(headerText);
  if (!h) return null;

  if (
    h === 'customer order ref' ||
    h === 'order ref' ||
    h === 'po ref' ||
    h === 'po no' ||
    h === 'po number' ||
    h === 'customer po' ||
    h === 'order no' ||
    h === 'ref'
  ) {
    return 'customerOrderRef';
  }
  if (
    h === 'product code' ||
    h === 'product' ||
    h === 'item code' ||
    h === 'sku' ||
    h === 'style' ||
    h === 'style code' ||
    h === 'code' ||
    h.startsWith('product code')
  ) {
    return 'productCode';
  }
  if (h === 'colour' || h === 'color' || h === 'shade' || h === 'clr') {
    return 'color';
  }
  if (h === 'size mark' || h === 'size' || h === 'sz' || h === 'garment size') {
    return 'sizeMark';
  }
  if (
    h === 'barcode' ||
    h === 'barcode no' ||
    h === 'barcode number' ||
    h === 'ean' ||
    h === 'upc' ||
    h === 'gtin' ||
    h === 'bar code'
  ) {
    return 'barcodeNo';
  }
  if (
    h === 'qty' ||
    h === 'qty pcs' ||
    h === 'quantity' ||
    h === 'order qty' ||
    h === 'pcs' ||
    h === 'total qty'
  ) {
    return 'qty';
  }
  if (h === 'disc' || h === 'disc pct' || h === 'discount' || h === 'discount pct') {
    return 'discountPct';
  }
  if (h === 'sell price' || h === 'unit price' || h === 'price' || h === 'rate') {
    return 'unitPriceUsd';
  }
  if (h === 'line total' || h === 'total' || h === 'amount' || h === 'total usd') {
    return 'lineTotalUsd';
  }
  return null;
}

export function detectHeaderColumns(firstRow: string[]): {
  isHeader: boolean;
  mapping: Array<PILinePasteColKey | null>;
} {
  const mapping = firstRow.map((cell) => matchHeaderTokenToCol(cell));
  const matchedCount = mapping.filter(Boolean).length;
  const hasAnyPureNumber = firstRow.some((cell) => /^\d+([.,]\d+)?$/.test(cell.trim()));
  const isHeader = matchedCount >= 2 && !hasAnyPureNumber;
  return { isHeader, mapping };
}

export function parseNumericCell(raw: string): number {
  const cleaned = raw.replace(/[$,%\s]/g, '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export interface ApplyPasteGridParams {
  grid: string[][];
  columnMapping: Array<PILinePasteColKey | 'ignore' | null>;
  existingLines: CustomerPILine[];
  startRowIndex: number;
  artworks: ArtworkItem[];
  buyerActiveArtworks: ArtworkItem[];
  priceBook: PriceBookItem[];
  productOptions: ProductOptionMaster[];
  retailer: string;
  estCompletionDate: string;
  actorName: string;
  fallbackArtworkId?: string;
  mode?: 'merge-at-row' | 'append' | 'replace';
}

export interface ApplyPasteGridResult {
  ok: boolean;
  lines: CustomerPILine[];
  updatedCount: number;
  addedCount: number;
  unmatchedProductCodes: string[];
  detectedRetailer?: string;
  error?: string;
}

export function applyGridToPILines(params: ApplyPasteGridParams): ApplyPasteGridResult {
  const {
    grid,
    columnMapping,
    existingLines,
    startRowIndex,
    artworks,
    buyerActiveArtworks,
    priceBook,
    productOptions,
    retailer,
    estCompletionDate,
    actorName,
    fallbackArtworkId,
    mode = 'merge-at-row',
  } = params;

  if (grid.length === 0) {
    return {
      ok: false,
      lines: existingLines,
      updatedCount: 0,
      addedCount: 0,
      unmatchedProductCodes: [],
      error: 'No rows found in pasted data.',
    };
  }

  const allActiveArtworks = artworks.filter((a) => isProductActiveForPI(a));
  const normalizeCode = (v: string) => v.replace(/\s+/g, ' ').trim().toUpperCase();
  const findArtworkByCode = (rawCode: string): ArtworkItem | undefined => {
    const clean = normalizeCode(rawCode);
    if (!clean) return undefined;
    return (
      buyerActiveArtworks.find((a) => normalizeCode(a.productCode) === clean) ||
      allActiveArtworks.find((a) => normalizeCode(a.productCode) === clean)
    );
  };

  const baseLines = mode === 'replace' ? [] : [...existingLines];
  const effectiveStartRow = mode === 'append' ? baseLines.length : Math.max(0, startRowIndex);

  const templateLine =
    baseLines[effectiveStartRow] ||
    baseLines[baseLines.length - 1] ||
    existingLines[existingLines.length - 1];

  const fallbackArtwork =
    (templateLine &&
      (buyerActiveArtworks.find((a) => a.id === templateLine.artworkId) ||
        allActiveArtworks.find((a) => a.id === templateLine.artworkId))) ||
    (fallbackArtworkId &&
      (buyerActiveArtworks.find((a) => a.id === fallbackArtworkId) ||
        allActiveArtworks.find((a) => a.id === fallbackArtworkId))) ||
    undefined;

  const hasProductCodeColumn = columnMapping.some((c) => c === 'productCode');
  const hasOrderRefColumn = columnMapping.some((c) => c === 'customerOrderRef');

  if (!templateLine && !fallbackArtwork && !hasProductCodeColumn) {
    return {
      ok: false,
      lines: existingLines,
      updatedCount: 0,
      addedCount: 0,
      unmatchedProductCodes: [],
      error: 'Select a Buyer & Product Code first (or include a Product Code column in your Excel data).',
    };
  }

  let updatedCount = 0;
  let addedCount = 0;
  const unmatchedSet = new Set<string>();
  let detectedRetailer: string | undefined;

  for (let r = 0; r < grid.length; r++) {
    const rowCells = grid[r];
    if (rowCells.every((c) => c.trim() === '')) continue;

    const targetRowIdx = effectiveStartRow + r;
    const isNewRow = targetRowIdx >= baseLines.length;

    // Extract mapped values for this row
    const patchValues: Partial<Record<PILinePasteColKey, string>> = {};
    for (let c = 0; c < rowCells.length; c++) {
      const colKey = columnMapping[c];
      if (!colKey || colKey === 'ignore') continue;
      if (colKey === 'lineTotalUsd') continue;
      patchValues[colKey] = rowCells[c] ?? '';
    }

    // Resolve artwork if productCode cell is present
    let matchedArt: ArtworkItem | undefined;
    if (patchValues.productCode !== undefined && patchValues.productCode.trim() !== '') {
      matchedArt = findArtworkByCode(patchValues.productCode);
      if (!matchedArt) {
        unmatchedSet.add(patchValues.productCode.trim().toUpperCase());
      } else if (!retailer && !detectedRetailer) {
        detectedRetailer = matchedArt.retailer;
      }
    }

    let workingLine: CustomerPILine | undefined = !isNewRow ? { ...baseLines[targetRowIdx] } : undefined;

    if (!workingLine) {
      const sourceArt = matchedArt || fallbackArtwork;
      if (sourceArt) {
        const snap = buildPILineSnapshot({
          artwork: sourceArt,
          priceBook,
          productOptions,
          retailer: retailer || detectedRetailer || sourceArt.retailer,
          qty: 0,
          estDeliveryDate: estCompletionDate,
          actorName,
          customerOrderRef: !hasOrderRefColumn ? templateLine?.customerOrderRef || '' : '',
          color: '',
          sizeMark: '',
          barcodeNo: '',
        });
        if (snap.ok && snap.data) {
          workingLine = {
            ...snap.data,
            id: `pil-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 6)}`,
          };
        }
      } else if (templateLine) {
        workingLine = {
          ...templateLine,
          id: `pil-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 6)}`,
          customerOrderRef: !hasOrderRefColumn ? templateLine.customerOrderRef || '' : '',
          color: '',
          sizeMark: '',
          barcodeNo: '',
          qty: 0,
          discountPct: 0,
          lineTotalUsd: 0,
        };
      }
    } else if (matchedArt && matchedArt.id !== workingLine.artworkId) {
      const snap = buildPILineSnapshot({
        artwork: matchedArt,
        priceBook,
        productOptions,
        retailer: retailer || detectedRetailer || matchedArt.retailer,
        qty: workingLine.qty || 0,
        estDeliveryDate: estCompletionDate,
        actorName,
        customerOrderRef: workingLine.customerOrderRef || '',
        color: workingLine.color || '',
        sizeMark: workingLine.sizeMark || '',
        barcodeNo: workingLine.barcodeNo || '',
      });
      if (snap.ok && snap.data) {
        workingLine = {
          ...snap.data,
          id: workingLine.id,
          discountPct: workingLine.discountPct,
        };
      }
    }

    if (!workingLine) {
      continue;
    }

    if (patchValues.customerOrderRef !== undefined) {
      workingLine.customerOrderRef = patchValues.customerOrderRef.trim().toUpperCase();
    }
    if (patchValues.color !== undefined) {
      workingLine.color = patchValues.color.trim().toUpperCase();
    }
    if (patchValues.sizeMark !== undefined) {
      workingLine.sizeMark = patchValues.sizeMark.trim().toUpperCase();
    }
    if (patchValues.barcodeNo !== undefined) {
      workingLine.barcodeNo = patchValues.barcodeNo.trim();
    }
    if (patchValues.qty !== undefined) {
      workingLine.qty = Math.max(0, parseNumericCell(patchValues.qty));
    }
    if (patchValues.unitPriceUsd !== undefined && patchValues.unitPriceUsd.trim() !== '') {
      const parsedPrice = parseNumericCell(patchValues.unitPriceUsd);
      if (parsedPrice >= 0) {
        workingLine.unitPriceUsd = parsedPrice;
      }
    }
    if (patchValues.discountPct !== undefined) {
      workingLine.discountPct = Math.max(
        0,
        Math.min(100, parseNumericCell(patchValues.discountPct))
      );
    }

    // Recompute ERP code, description, and line total
    const art = artworks.find((a) => a.id === workingLine!.artworkId);
    const pb =
      priceBook.find(
        (p) =>
          p.productCode.toUpperCase() === workingLine!.productCode.toUpperCase() &&
          (!retailer || p.retailer.toUpperCase() === retailer.toUpperCase())
      ) ||
      priceBook.find((p) => p.productCode.toUpperCase() === workingLine!.productCode.toUpperCase());

    if (art) {
      const formulas = buildArtworkFormulas({
        productCode: workingLine.productCode,
        color: workingLine.color || 'STD',
        sizeMark: workingLine.sizeMark || 'STD',
        barcodeNo: workingLine.barcodeNo || 'NO-BC',
        width: Number(pb?.width || art.width || 0),
        length: Number(pb?.length || art.length || 0),
        labelType: art.labelType,
        foldType: art.foldType,
      });
      workingLine.productCodeErp = formulas.productCodeErp;
      workingLine.description = formulas.technicalDescription;
    }

    const disc = Math.max(0, Math.min(100, workingLine.discountPct || 0));
    workingLine.lineTotalUsd = (workingLine.qty || 0) * (workingLine.unitPriceUsd || 0) * (1 - disc / 100);

    if (isNewRow) {
      baseLines.push(workingLine);
      addedCount++;
    } else {
      baseLines[targetRowIdx] = workingLine;
      updatedCount++;
    }
  }

  return {
    ok: true,
    lines: baseLines,
    updatedCount,
    addedCount,
    unmatchedProductCodes: Array.from(unmatchedSet),
    detectedRetailer,
  };
}

/**
 * Generates and downloads a ready-to-upload Excel (.xlsx) template for PI Line Items.
 * Includes a second reference sheet listing the active Product Codes for the selected buyer.
 */
export function downloadPILineImportTemplate(params: {
  retailer?: string;
  activeArtworks: ArtworkItem[];
  defaultArtworkId?: string;
}) {
  const { retailer, activeArtworks, defaultArtworkId } = params;
  const preferred =
    (defaultArtworkId && activeArtworks.find((a) => a.id === defaultArtworkId)) ||
    activeArtworks[0];
  const secondary = activeArtworks.find((a) => a.id !== preferred?.id) || preferred;

  const sampleCode1 = preferred?.productCode || 'SAMPLE-PRODUCT-CODE';
  const sampleCode2 = secondary?.productCode || sampleCode1;

  const templateRows = [
    {
      'Customer Order Ref': '4500731137_01',
      'Product Code': sampleCode1,
      Colour: 'BLACK',
      'Size Mark': 'M',
      'Barcode No': '8806076364541',
      'Qty (Pcs)': 500,
      'Disc %': 0,
    },
    {
      'Customer Order Ref': '4500731137_02',
      'Product Code': sampleCode2,
      Colour: 'IVORY',
      'Size Mark': 'L',
      'Barcode No': '8806076364542',
      'Qty (Pcs)': 1000,
      'Disc %': 0,
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(templateRows);
  ws['!cols'] = [
    { wch: 24 },
    { wch: 30 },
    { wch: 16 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 10 },
  ];
  // Force Barcode No cells to stay string-formatted so Excel doesn't switch to scientific notation
  ['E2', 'E3'].forEach((ref) => {
    if (ws[ref]) ws[ref].t = 's';
  });
  XLSX.utils.book_append_sheet(wb, ws, 'PI Line Items');

  if (activeArtworks.length > 0) {
    const refRows = activeArtworks.map((a) => ({
      'Product Code': a.productCode,
      Retailer: a.retailer,
      'Label Type': a.labelType,
      'Width (MM)': a.width || '',
      'Length (MM)': a.length || '',
    }));
    const refWs = XLSX.utils.json_to_sheet(refRows);
    refWs['!cols'] = [{ wch: 32 }, { wch: 14 }, { wch: 22 }, { wch: 12 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, refWs, 'Active Product Codes');
  }

  const safeRetailer = (retailer || 'General').replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `Mainetti_PI_Line_Items_Template_${safeRetailer}.xlsx`);
}

