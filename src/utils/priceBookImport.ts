import * as XLSX from 'xlsx';
import {
  ApprovalStatus,
  ArtworkItem,
  CurrencyCode,
  MushakProductType,
  PriceBookItem,
  ProductOptionMaster,
  RetailerMaster,
  SupplierMaster,
} from '../types/erp';
import {
  buildArtworkFormulas,
  calculateSupplierPriceTax,
  getNextSupplierCode,
} from './calculations';

export interface ParsedPriceBookRowResult {
  rowNumber: number;
  status: 'new' | 'existing' | 'error';
  errorMessage?: string;
  item?: PriceBookItem;
  measurementRaw?: string;
  customerLeadTimeRaw?: string;
}

export interface PriceBookImportSummary {
  totalRows: number;
  validNew: number;
  validExisting: number;
  errorCount: number;
  rows: ParsedPriceBookRowResult[];
}

const cleanUpper = (v: unknown): string =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

const cleanEmail = (v: unknown): string =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();

const normHeader = (h: string): string =>
  h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function getCell(
  row: Record<string, unknown>,
  aliases: string[],
  fuzzyKeywords: string[] = []
): string {
  const entries = Object.entries(row);
  // 1. Exact normalized match against aliases
  for (const alias of aliases) {
    const target = normHeader(alias);
    for (const [k, val] of entries) {
      if (normHeader(k) === target) {
        const s = String(val ?? '').trim();
        if (s !== '') return s;
      }
    }
  }
  // 2. Partial match against aliases
  for (const alias of aliases) {
    const target = normHeader(alias);
    for (const [k, val] of entries) {
      const nk = normHeader(k);
      if (nk.includes(target) || target.includes(nk)) {
        const s = String(val ?? '').trim();
        if (s !== '') return s;
      }
    }
  }
  // 3. Fuzzy keyword check (all keywords must exist in header)
  for (const kwGroup of fuzzyKeywords) {
    const words = kwGroup.toLowerCase().split(/\s+/).filter(Boolean);
    for (const [k, val] of entries) {
      const nk = normHeader(k);
      if (words.every((w) => nk.includes(w))) {
        const s = String(val ?? '').trim();
        if (s !== '') return s;
      }
    }
  }
  return '';
}

function parseNumeric(raw: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[,$৳\s]/g, '');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function parseLeadTimeDays(raw: string, fallback = 7): number {
  if (!raw) return fallback;
  const m = raw.match(/(\d+)/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n > 0) return n;
  }
  return fallback;
}

function parseMeasurement(raw: string): {
  width?: number;
  length?: number;
  height?: number;
  uom?: string;
} {
  const text = cleanUpper(raw);
  if (!text) return {};
  const uomMatch = text.match(/\b(MM|CM|INCH|INCHES|PCS|METER|MTR|YARD|YD|ROLL|SET)\b/);
  const uom = uomMatch
    ? uomMatch[1] === 'INCHES'
      ? 'INCH'
      : uomMatch[1] === 'MTR'
      ? 'METER'
      : uomMatch[1] === 'YD'
      ? 'YARD'
      : uomMatch[1]
    : undefined;

  const nums = text
    .replace(/\b(MM|CM|INCH|INCHES|PCS|METER|MTR|YARD|YD|ROLL|SET)\b/g, '')
    .split(/[*×xX/,]+/)
    .map((part) => {
      const m = part.trim().match(/^\d+(\.\d+)?$/);
      return m ? Number(m[0]) : NaN;
    })
    .filter((n) => Number.isFinite(n) && n > 0);

  if (nums.length >= 3) {
    return { width: nums[0], length: nums[1], height: nums[2], uom };
  }
  if (nums.length === 2) {
    return { width: nums[0], length: nums[1], uom };
  }
  if (nums.length === 1) {
    // Single measurement like "240 MM" -> store as length + UOM
    return { length: nums[0], uom };
  }
  return { uom };
}

function parseFlexibleDate(raw: string, fallbackIso = '2026-11-14'): string {
  const s = raw.trim();
  if (!s) return fallbackIso;

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // Excel serial number (e.g., 45696)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    const utcDays = serial - 25569;
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }

  // DD-MM-YY or DD/MM/YY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${mm}-${dd}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallbackIso;
}

/**
 * Parses clipboard-pasted Excel / Google Sheets (TSV) or CSV text into row objects.
 */
export function parsePastedTabularText(text: string): {
  headers: string[];
  rows: Record<string, unknown>[];
} {
  const trimmed = text.trim();
  if (!trimmed) return { headers: [], rows: [] };

  const wb = XLSX.read(trimmed, {
    type: 'string',
    FS: trimmed.includes('\t') ? '\t' : ',',
    raw: false,
  });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return { headers: [], rows: [] };
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
    defval: '',
    raw: false,
  });
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

export async function parsePriceBookSpreadsheetFile(file: File): Promise<{
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[] }>;
}> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheets: Record<string, { headers: string[]; rows: Record<string, unknown>[] }> = {};
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], {
      defval: '',
      raw: false,
    });
    const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
    sheets[name] = { headers, rows };
  }
  return { fileName: file.name, sheetNames: wb.SheetNames, sheets };
}

/**
 * Maps raw spreadsheet/pasted rows (including exact format from user's Price Book sheet)
 * into clean, normalized PriceBookItem records.
 */
export function mapAndValidatePriceBookRows(params: {
  rawRows: Record<string, unknown>[];
  existingPriceBook: PriceBookItem[];
  defaults: {
    usdToBdtRate: number;
    vatRatePct: number;
    tdsRatePct: number;
    vdsRatePct: number;
  };
}): PriceBookImportSummary {
  const { rawRows, existingPriceBook, defaults } = params;
  const results: ParsedPriceBookRowResult[] = [];
  let validNew = 0;
  let validExisting = 0;
  let errorCount = 0;

  rawRows.forEach((r, idx) => {
    const rowNumber = idx + 2;

    const supplierName = cleanUpper(
      getCell(r, ['Supplier Name', 'Supplier'], ['supplier name'])
    );
    const productCode = cleanUpper(
      getCell(r, ['Product Code', 'SKU', 'Item Code'], ['product code'])
    );
    const retailer = cleanUpper(getCell(r, ['Retailer', 'Buyer'], ['retailer'])) || 'JAJU';

    if (!supplierName || !productCode) {
      errorCount++;
      results.push({
        rowNumber,
        status: 'error',
        errorMessage: !supplierName ? 'Missing Supplier Name' : 'Missing Product Code',
      });
      return;
    }

    const supplierAddress =
      cleanUpper(getCell(r, ['Supplier Address', 'Address'], ['supplier address'])) ||
      'DHAKA, BANGLADESH';
    const productType = cleanUpper(
      getCell(r, ['Product Type', 'Label Type'], [])
    );
    const mushakProductType = (cleanUpper(
      getCell(
        r,
        ['Product Type-For Mushak', 'Mushak Product Type', 'Product Type For Mushak'],
        ['mushak']
      )
    ) || 'PRINTED LABEL') as MushakProductType;
    const hsCode = cleanUpper(getCell(r, ['HS Code'], ['hs code']));
    const measurementRaw = getCell(r, ['Measurement', 'Size', 'Dimension'], ['measurement']);
    const parsedMeas = parseMeasurement(measurementRaw);

    const widthRaw = parseNumeric(getCell(r, ['Width', 'Width (MM)'], []));
    const lengthRaw = parseNumeric(getCell(r, ['Length', 'Length (MM)'], []));
    const heightRaw = parseNumeric(getCell(r, ['Height'], []));
    const uomExplicit = cleanUpper(getCell(r, ['UOM', 'Unit'], []));

    const width = widthRaw ?? parsedMeas.width;
    const length = lengthRaw ?? parsedMeas.length;
    const height = heightRaw ?? parsedMeas.height;
    const uom = uomExplicit || parsedMeas.uom;

    // Pricing fields: support BDT In-VAT & TDS, USD In-VAT & TDS, or direct Net PO USD
    const buyingBdtInVat = parseNumeric(
      getCell(
        r,
        [
          'Buying Price BDT Per Pcs IN-VAT & TDS',
          'Buying Price (In-VAT & TDS)',
          'Buying Price BDT',
        ],
        ['buying price bdt']
      )
    );
    const buyingUsdInVat = parseNumeric(
      getCell(
        r,
        ['Buying Price USD Per Pcs In-Vat & TDS', 'Buying Price USD'],
        ['buying price usd in vat', 'buying price usd per pcs in']
      )
    );
    const explicitNetPoUsd = parseNumeric(
      getCell(
        r,
        [
          'Net Price for PO // Buying Price USD Per Pcs',
          'Net PO Unit Price (USD)',
          'Net Price for PO',
        ],
        ['net price for po']
      )
    );
    const explicitNetBdt = parseNumeric(
      getCell(r, ['Net Buying Price BDT Per Pcs', 'Net Buying Price (BDT)'], ['net buying price bdt'])
    );
    const convRateRaw = getCell(
      r,
      ['Conversion Rate (USD to BDT)', 'Conv Rate', 'Conversion Rate'],
      ['conversion rate']
    );
    const convRateNum = parseNumeric(convRateRaw);
    const conversionRate =
      convRateNum && convRateNum > 0 ? convRateNum : defaults.usdToBdtRate || 120;

    const vatRatePct =
      parseNumeric(getCell(r, ['VAT %', 'Vat Rate'], [])) ?? (defaults.vatRatePct || 15);
    const tdsRatePct =
      parseNumeric(getCell(r, ['TDS %'], [])) ?? (defaults.tdsRatePct || 5);
    const vdsRatePct =
      parseNumeric(getCell(r, ['VDS %'], [])) ?? (defaults.vdsRatePct || 10);

    let inputCurrency: CurrencyCode = 'BDT';
    let taxMode: 'Inclusive' | 'Exclusive' = 'Inclusive';
    let buyingPriceInVatTds = 0;

    if (buyingBdtInVat && buyingBdtInVat > 0) {
      inputCurrency = 'BDT';
      taxMode = 'Inclusive';
      buyingPriceInVatTds = buyingBdtInVat;
    } else if (buyingUsdInVat && buyingUsdInVat > 0) {
      inputCurrency = 'USD';
      taxMode = 'Inclusive';
      buyingPriceInVatTds = buyingUsdInVat;
    } else if (explicitNetPoUsd && explicitNetPoUsd > 0) {
      inputCurrency = 'USD';
      taxMode = 'Exclusive';
      buyingPriceInVatTds = explicitNetPoUsd / Math.max(0.01, 1 - tdsRatePct / 100);
    } else if (explicitNetBdt && explicitNetBdt > 0) {
      inputCurrency = 'BDT';
      taxMode = 'Exclusive';
      buyingPriceInVatTds = explicitNetBdt / Math.max(0.01, 1 - tdsRatePct / 100);
    } else {
      errorCount++;
      results.push({
        rowNumber,
        status: 'error',
        errorMessage: `${supplierName} / ${productCode}: Missing positive Buying Price (BDT or USD)`,
      });
      return;
    }

    const calc = calculateSupplierPriceTax({
      buyingPriceInVatTds,
      inputCurrency,
      conversionRate,
      vatRatePct,
      tdsRatePct,
      vdsRatePct,
      taxMode,
    });

    const netPoUnitPriceUsd =
      explicitNetPoUsd && explicitNetPoUsd > 0 ? explicitNetPoUsd : calc.netPoUnitPriceUsd;
    const netBuyingPriceBdt =
      explicitNetBdt && explicitNetBdt > 0 ? explicitNetBdt : calc.netBuyingPriceBdt;

    const sellingPriceExplicit = parseNumeric(
      getCell(r, ['Customer Selling Price (USD)', 'Selling Price (USD)', 'Selling Price'], [])
    );
    const sellingPriceUsd =
      sellingPriceExplicit && sellingPriceExplicit > 0
        ? sellingPriceExplicit
        : Number((netPoUnitPriceUsd * 1.25).toFixed(5));

    const agreedLeadTimeWd = parseLeadTimeDays(
      getCell(
        r,
        ['Agreed Lead Time (Days)', 'Agreed Lead Time (WD)', 'Lead Time'],
        ['agreed lead time']
      ),
      7
    );
    const customerLeadTimeRaw = cleanUpper(
      getCell(r, ['Customer Agreed Lead Time (Days)'], ['customer agreed lead time'])
    );
    const weightPerPcsGrams =
      parseNumeric(
        getCell(
          r,
          ['WEIGHT PER PCS (GRAMS)', 'Weight/Pcs (g)', 'Weight per Pcs'],
          ['weight per pcs']
        )
      ) ?? 1.0;

    const approvedDateRaw = getCell(
      r,
      ['Price Approved Date', 'Effective From'],
      ['price approved date']
    );
    const effectiveFrom = parseFlexibleDate(approvedDateRaw, '2026-11-14');
    const effFromYear = Number(effectiveFrom.slice(0, 4)) || 2026;
    const effectiveTo =
      parseFlexibleDate(getCell(r, ['Effective To'], []), '') ||
      `${effFromYear + 1}-${effectiveFrom.slice(5)}`;

    const devStatus = cleanUpper(
      getCell(r, ['Product Development Status', 'Development Status'], ['development status'])
    );
    const appStatusRaw = cleanUpper(
      getCell(r, ['Product Approved Status', 'Approval Status'], ['approved status'])
    );
    const approvalStatus: ApprovalStatus =
      appStatusRaw.includes('UNDER') || appStatusRaw.includes('PEND')
        ? 'Under Development'
        : 'Approved';

    const contactPerson = cleanUpper(
      getCell(r, ['Contact Person Name', 'Contact Person'], ['contact person name'])
    );
    const email = cleanEmail(
      getCell(r, ['Contact Person Email', 'Email'], ['contact person email'])
    );
    const phone = cleanUpper(
      getCell(r, ['Contact Person Phone Number', 'Phone'], ['contact person phone'])
    );

    const ccParts = [
      getCell(r, ['CC-mail address', 'CC Emails'], []),
      getCell(r, ['CC-mail address2'], []),
      getCell(r, ['CC-mail address3'], []),
    ]
      .flatMap((chunk) => chunk.split(/[,;\s]+/))
      .map((s) => cleanEmail(s))
      .filter((s) => s.includes('@'));
    const ccEmails = Array.from(new Set(ccParts)).join(', ');

    const remarkParts: string[] = [];
    const rawRemarks = cleanUpper(getCell(r, ['Remarks'], []));
    if (rawRemarks) remarkParts.push(rawRemarks);
    if (measurementRaw && !rawRemarks.includes(cleanUpper(measurementRaw))) {
      remarkParts.push(`MEAS: ${cleanUpper(measurementRaw)}`);
    }
    if (customerLeadTimeRaw) {
      remarkParts.push(`CUST LEAD: ${customerLeadTimeRaw}`);
    }

    const existingMatch = existingPriceBook.find(
      (p) =>
        cleanUpper(p.supplierName) === supplierName &&
        cleanUpper(p.productCode) === productCode &&
        cleanUpper(p.retailer) === retailer
    );

    if (existingMatch) validExisting++;
    else validNew++;

    const item: PriceBookItem = {
      id: existingMatch?.id || `pb-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      supplierName,
      supplierAddress,
      contactPerson,
      phone,
      email,
      ccEmails,
      retailer,
      productCode,
      productType: productType || 'TAG LOOP',
      mushakProductType,
      hsCode,
      uom,
      width,
      length,
      height,
      isPreferred: existingMatch?.isPreferred ?? false,
      agreedLeadTimeWd,
      weightPerPcsGrams,
      developmentStatus: devStatus || undefined,
      approvalStatus,
      remarks: remarkParts.join(' | ') || undefined,
      inputCurrency,
      taxMode,
      buyingPriceInVatTds,
      conversionRate,
      vatRatePct,
      tdsRatePct,
      vdsRatePct,
      vatAmountBdt: calc.vatAmountBdt,
      tdsAmountBdt: calc.tdsAmountBdt,
      actualVdsBdt: calc.actualVdsBdt,
      netBuyingPriceBdt,
      netPoUnitPriceUsd,
      sellingPriceUsd,
      effectiveFrom,
      effectiveTo,
      updatedAt: new Date().toISOString(),
    };

    results.push({
      rowNumber,
      status: existingMatch ? 'existing' : 'new',
      item,
      measurementRaw,
      customerLeadTimeRaw,
    });
  });

  return {
    totalRows: rawRows.length,
    validNew,
    validExisting,
    errorCount,
    rows: results,
  };
}

/**
 * Creates Product Master (ArtworkItem) entries for any (Retailer, Product Code)
 * present in Price Book that does not yet exist in Product Master.
 */
export function buildMissingArtworksFromPriceBook(params: {
  items: PriceBookItem[];
  existingArtworks: ArtworkItem[];
  existingRetailers?: RetailerMaster[];
  existingOptions?: ProductOptionMaster[];
  defaultCustomer?: string;
}): ArtworkItem[] {
  const {
    items,
    existingArtworks,
    existingRetailers = [],
    existingOptions = [],
    defaultCustomer = '',
  } = params;

  const artKey = (retailer: string, productCode: string) =>
    `${cleanUpper(retailer)}__${cleanUpper(productCode)}`;

  const seen = new Set(existingArtworks.map((a) => artKey(a.retailer, a.productCode)));

  let maxPmSeq = existingArtworks.reduce((max, a) => {
    const m = /^PM-(\d+)$/i.exec((a.artworkCode || '').trim());
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, 0);

  const labelTypeByUpper = new Map<string, string>();
  existingOptions
    .filter((o) => o.category === 'Label / Product Type' || o.category === 'Material / Substrate')
    .forEach((o) => labelTypeByUpper.set(cleanUpper(o.name), o.name));

  const retailerByUpper = new Map<string, string>();
  existingRetailers.forEach((r) => retailerByUpper.set(cleanUpper(r.name), r.name));

  const newArtworks: ArtworkItem[] = [];

  items.forEach((item, idx) => {
    const productCode = cleanUpper(item.productCode);
    const retailerUpper = cleanUpper(item.retailer) || 'JAJU';
    if (!productCode) return;

    const k = artKey(retailerUpper, productCode);
    if (seen.has(k)) return;
    seen.add(k);

    maxPmSeq += 1;
    const artworkCode = `PM-${String(maxPmSeq).padStart(4, '0')}`;
    const safeFileSlug = productCode.replace(/[^A-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || artworkCode;

    const rawTypeUpper = cleanUpper(item.productType || item.mushakProductType || 'TAG LOOP');
    const labelType = labelTypeByUpper.get(rawTypeUpper) || rawTypeUpper || 'Tag Loop';
    const canonicalRetailer = retailerByUpper.get(retailerUpper) || item.retailer || retailerUpper;

    const width = item.width && item.width > 0 ? item.width : 0;
    const length = item.length && item.length > 0 ? item.length : 0;
    const dims = [item.width, item.length, item.height].filter(
      (v): v is number => v !== undefined && v > 0
    );
    const sizeMark = dims.length > 0 ? dims.join('x') : 'STD';
    const color = 'STD';
    const barcodeNo = '';
    const unit = cleanUpper(item.uom || '') || 'MM';
    const foldType =
      rawTypeUpper.includes('TAG') ||
      rawTypeUpper.includes('STICKER') ||
      rawTypeUpper.includes('CARD') ||
      rawTypeUpper.includes('BOX') ||
      rawTypeUpper.includes('CARTON')
        ? 'Unfold'
        : 'Fold';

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

    const isApproved = item.approvalStatus === 'Approved';

    newArtworks.push({
      id: `art-pb-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      artworkCode,
      fileName: `${safeFileSlug}.ai`,
      labelType,
      retailer: canonicalRetailer,
      customer: defaultCustomer,
      productCode,
      productName: productCode,
      productCategory: item.mushakProductType || labelType,
      barcodeNo,
      color,
      sizeMark,
      unit,
      width,
      length,
      foldType,
      frontBackColor: 'STD',
      frontColor: 'STD',
      backColor: 'Blank',
      cylinderGearSize: 'N/A',
      noOfPlates: 0,
      plateThickness: 'N/A',
      platesUps: 1,
      stitchingValue: 'N/A',
      platesAvailable: 'No',
      revision: 'Rev 1.0',
      workflowStatus: isApproved ? 'Approved' : 'Under Review',
      productStatus: isApproved ? 'Active' : 'Pending Approval',
      defaultSellingPriceUsd: item.sellingPriceUsd > 0 ? item.sellingPriceUsd : undefined,
      effectiveDate: item.effectiveFrom || new Date().toISOString().slice(0, 10),
      remarks: item.remarks || 'AUTO-SYNCED FROM SUPPLIER PRICE BOOK',
      ...(item.height && item.height > 0 ? { customSpecs: { height: String(item.height) } } : {}),
      ...formulas,
      updatedAt: item.updatedAt || new Date().toISOString(),
    });
  });

  return newArtworks;
}

/**
 * Collects any missing Suppliers, Retailers, Product Types, Mushak Types, UOMs,
 * and Product Master (ArtworkItem) entries so they are automatically registered in Master Data.
 */
export function buildMissingMastersForImport(params: {
  items: PriceBookItem[];
  existingSuppliers: SupplierMaster[];
  existingRetailers: RetailerMaster[];
  existingOptions: ProductOptionMaster[];
  existingArtworks?: ArtworkItem[];
  defaultCustomer?: string;
}): {
  newSuppliers: SupplierMaster[];
  newRetailers: RetailerMaster[];
  newOptions: ProductOptionMaster[];
  newArtworks: ArtworkItem[];
} {
  const {
    items,
    existingSuppliers,
    existingRetailers,
    existingOptions,
    existingArtworks = [],
    defaultCustomer = '',
  } = params;
  const newSuppliers: SupplierMaster[] = [];
  const newRetailers: RetailerMaster[] = [];
  const newOptions: ProductOptionMaster[] = [];

  const supSeen = new Set(existingSuppliers.map((s) => cleanUpper(s.name)));
  const retSeen = new Set(existingRetailers.map((r) => cleanUpper(r.name)));
  const optSeen = new Set(
    existingOptions.map((o) => `${o.category}__${cleanUpper(o.name)}`)
  );

  let runningSuppliers = [...existingSuppliers];
  let optSeq = existingOptions.length + 1;
  let retSeq = existingRetailers.length + 1;

  for (const item of items) {
    const supKey = cleanUpper(item.supplierName);
    if (supKey && !supSeen.has(supKey)) {
      supSeen.add(supKey);
      const code = getNextSupplierCode(runningSuppliers);
      const sup: SupplierMaster = {
        id: `sup-imp-${Date.now()}-${newSuppliers.length}`,
        supplierCode: code,
        name: item.supplierName,
        address: item.supplierAddress || 'DHAKA, BANGLADESH',
        contactPerson: item.contactPerson || '',
        phone: item.phone || '',
        email: item.email || '',
        ccEmails: item.ccEmails || '',
        binNo: '',
        tinNo: '',
        bankName: 'DUTCH-BANGLA BANK PLC',
        bankAccount: '',
        routingNumber: '',
        paymentTerms: '30 DAYS CREDIT FROM BILL SUBMISSION',
        currency: item.inputCurrency,
        leadTimeWd: item.agreedLeadTimeWd || 7,
        rating: 4.5,
        approvalStatus: 'Approved',
        remarks: 'AUTO-CREATED FROM PRICE BOOK SHORTCUT IMPORT',
      };
      newSuppliers.push(sup);
      runningSuppliers = [sup, ...runningSuppliers];
    }

    const retKey = cleanUpper(item.retailer);
    if (retKey && !retSeen.has(retKey)) {
      retSeen.add(retKey);
      newRetailers.push({
        id: `ret-imp-${Date.now()}-${newRetailers.length}`,
        retailerCode: `RET-${String(retSeq++).padStart(3, '0')}`,
        name: item.retailer,
        country: 'GLOBAL',
        brandReference: item.retailer,
        status: 'Active',
        remarks: 'AUTO-CREATED FROM IMPORT',
      });
    }

    if (item.productType) {
      const key = `Label / Product Type__${cleanUpper(item.productType)}`;
      if (!optSeen.has(key)) {
        optSeen.add(key);
        newOptions.push({
          id: `opt-imp-${Date.now()}-${newOptions.length}`,
          code: `OPT-${String(optSeq++).padStart(4, '0')}`,
          category: 'Label / Product Type',
          name: cleanUpper(item.productType),
          defaultHsCode: item.hsCode || undefined,
          status: 'Active',
        });
      }
    }

    if (item.mushakProductType) {
      const key = `Mushak Product Type__${cleanUpper(item.mushakProductType)}`;
      if (!optSeen.has(key)) {
        optSeen.add(key);
        newOptions.push({
          id: `opt-imp-${Date.now()}-${newOptions.length}`,
          code: `OPT-${String(optSeq++).padStart(4, '0')}`,
          category: 'Mushak Product Type',
          name: cleanUpper(item.mushakProductType),
          defaultHsCode: item.hsCode || undefined,
          status: 'Active',
        });
      }
    }

    if (item.uom) {
      const key = `Unit of Measure__${cleanUpper(item.uom)}`;
      if (!optSeen.has(key)) {
        optSeen.add(key);
        newOptions.push({
          id: `opt-imp-${Date.now()}-${newOptions.length}`,
          code: `OPT-${String(optSeq++).padStart(4, '0')}`,
          category: 'Unit of Measure',
          name: cleanUpper(item.uom),
          status: 'Active',
        });
      }
    }
  }

  const newArtworks = buildMissingArtworksFromPriceBook({
    items,
    existingArtworks,
    existingRetailers: [...newRetailers, ...existingRetailers],
    existingOptions: [...newOptions, ...existingOptions],
    defaultCustomer,
  });

  return { newSuppliers, newRetailers, newOptions, newArtworks };
}

export function downloadPriceBookShortcutTemplate() {
  const sampleRows = [
    {
      'Supplier Name': 'TWOSUNS',
      'Supplier Address': '137/1 BASHON SHARAK, ADEPASHA, GAZIPUR-1704, BANGLADESH',
      Retailer: 'JAJU',
      'Product Code': 'WHITE STRING',
      'Product Type': 'TAG LOOP',
      Measurement: '240 MM',
      'Product Type-For Mushak': 'ANTI-COPY',
      'HS Code': '6217.10.00',
      'Buying Price BDT Per Pcs IN-VAT & TDS': '',
      'Net Price for PO // Buying Price USD Per Pcs': 0.008,
      'Buying Price USD Per Pcs In-Vat & TDS': 0.009621053,
      'Conversion Rate (USD to BDT)': 'Current Bank Rate',
      'Price Approved Date': '08-02-25',
      'Product Development Status': 'Developed',
      'Product Approved Status': 'Approved',
      'Agreed Lead Time (Days)': '12WD',
      'WEIGHT PER PCS (GRAMS)': 0.42,
      'Customer Agreed Lead Time (Days)': '14WD',
      'Contact Person Name': 'Asrifa Akter Lina',
      'Contact Person Email': 'asrifa@twosuns.asia',
      'Contact Person Phone Number': '01719-431017',
      'CC-mail address': 'shiuli@twosuns.asia',
      'CC-mail address2': '',
      'CC-mail address3': '',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Supplier Price Book');
  XLSX.writeFile(wb, 'Mainetti_PriceBook_Shortcut_Template.xlsx');
}
