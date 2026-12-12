import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ErpDatabaseState,
  PoVdsTdsMode,
  SupplierPO,
  SupplierPOLine,
  TaxInclusionMode,
} from '../types/erp';
import {
  deriveLegacyVdsTdsMode,
  formatNumber,
  formatPoTerm7Sentence,
  resolvePoTaxModes,
} from './calculations';
import { MAINETTI_COMPANY_LOGO_DATA_URI, fitPdfLogoBox } from './companyLogo';
import { hexToRgbTuple, resolveCompanyIdentity, resolveErpTheme } from './themeEngine';

export interface OfficialPOLineView {
  id: string;
  styleModel: string;
  product: string;
  productDescription: string;
  color: string;
  size: string;
  barcode: string;
  orderQty: number;
  orderQtyFormatted: string;
  unitPricePerPcs: string;
  totalPrice: string;
  mushakProductName: string;
  hsCode: string;
}

export interface OfficialPODocumentData {
  companyLegalName: string;
  companyShortInvoiceName: string;
  officeAddressLine1: string;
  officeAddressLine2: string;
  officePhone: string;
  officeWebsite: string;
  binNo: string;
  tinNo: string;
  companyLogoDataUri: string;
  accentRgb: [number, number, number];
  mispNo: string;
  orderNumber: string;
  orderDateFormatted: string;
  requiredDeliveryDateFormatted: string;
  piNumber: string;
  retailer: string;
  poStatus: string;
  supplierName: string;
  supplierAddress: string;
  supplierContact: string;
  supplierEmail: string;
  invoiceToCompany: string;
  invoiceToAddress: string;
  deliverToCompany: string;
  deliverToAddress: string;
  lines: OfficialPOLineView[];
  grandTotalQtyFormatted: string;
  grandTotalAmountFormatted: string;
  conversionRate: number;
  grandTotalBdtFormatted: string;
  createdBy: string;
  approvedBy: string;
  termsHeader: string;
  termsList: string[];
  vdsMode: TaxInclusionMode;
  tdsMode: TaxInclusionMode;
  vdsTdsMode: PoVdsTdsMode;
  packetLabelHeader: string;
  packetLabelItems: string[];
  suggestedFileName: string;
}

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatPoPdfDate(isoDate?: string): string {
  if (!isoDate || !isoDate.trim()) return '—';
  const clean = isoDate.trim();
  const match = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    const yyyy = match[1];
    const mm = match[2].padStart(2, '0');
    const dd = match[3].padStart(2, '0');
    return `${dd}-${mm}-${yyyy}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  }
  return clean;
}

export function extractMispFromPoNumber(poNumber: string): string {
  const match = (poNumber || '').trim().match(/^PO\/(\d+)\//i);
  if (match) return match[1];
  const fallbackDigits = (poNumber || '').match(/(\d+)/);
  return fallbackDigits ? fallbackDigits[1] : '—';
}

export function formatUnitPricePerPcs(unitPrice: number): string {
  const val = Number(unitPrice) || 0;
  const fixed5 = val.toFixed(5);
  return fixed5.endsWith('0') ? val.toFixed(4) : fixed5;
}

function resolveLineDetails(
  line: SupplierPOLine,
  po: SupplierPO,
  state: ErpDatabaseState
): OfficialPOLineView {
  const pi = state.customerPIs.find(
    (p) => p.id === po.piId || (po.piNumber && p.piNumber === po.piNumber)
  );
  const piLine = pi?.lines.find(
    (pl) =>
      pl.id === line.piLineId ||
      (pl.productCodeErp && pl.productCodeErp === line.productCodeErp) ||
      (pl.productCode === line.productCode &&
        pl.color === line.color &&
        pl.sizeMark === line.sizeMark)
  );

  const prodCodeUpper = (line.productCode || '').trim().toUpperCase();
  const artwork = state.artworks.find(
    (a) =>
      (piLine?.artworkId && a.id === piLine.artworkId) ||
      (line.artworkCode && a.artworkCode === line.artworkCode) ||
      a.productCode.trim().toUpperCase() === prodCodeUpper
  );

  const pb =
    state.priceBook.find(
      (p) =>
        p.supplierName.trim().toUpperCase() === po.supplierName.trim().toUpperCase() &&
        p.productCode.trim().toUpperCase() === prodCodeUpper
    ) ||
    state.priceBook.find(
      (p) =>
        p.productCode.trim().toUpperCase() === prodCodeUpper &&
        (!po.retailer || p.retailer.trim().toUpperCase() === po.retailer.trim().toUpperCase())
    ) ||
    state.priceBook.find((p) => p.productCode.trim().toUpperCase() === prodCodeUpper);

  const styleModel =
    line.customerOrderRef ||
    piLine?.customerOrderRef ||
    pi?.customerOrderRef ||
    line.productCode ||
    '—';

  const mushakName =
    (
      line.mushakProductName ||
      pb?.mushakProductType ||
      line.productType ||
      piLine?.productType ||
      artwork?.labelType ||
      '—'
    )
      .trim()
      .toUpperCase() || '—';

  const productLabel =
    (
      line.productType ||
      pb?.mushakProductType ||
      pb?.productType ||
      piLine?.productType ||
      artwork?.labelType ||
      line.productCode ||
      '—'
    )
      .trim()
      .toUpperCase() || '—';

  const barcode =
    line.barcodeNo || piLine?.barcodeNo || artwork?.barcodeNo || '—';

  const hsCode =
    line.hsCode ||
    piLine?.hsCode ||
    pb?.hsCode ||
    (productLabel.includes('CARE') || productLabel.includes('WOVEN')
      ? '5807.10.00'
      : '4821.10.00');

  const description = (line.description || piLine?.description || artwork?.technicalDescription || '—')
    .replace(/_Unfold\b/gi, '')
    .trim();

  return {
    id: line.id,
    styleModel,
    product: productLabel,
    productDescription: description || '—',
    color: line.color || piLine?.color || artwork?.color || '—',
    size: line.sizeMark || piLine?.sizeMark || artwork?.sizeMark || '—',
    barcode: barcode || '—',
    orderQty: line.orderQty || 0,
    orderQtyFormatted: formatNumber(line.orderQty || 0),
    unitPricePerPcs: formatUnitPricePerPcs(line.unitPriceUsd || 0),
    totalPrice: (line.lineTotalUsd || 0).toFixed(2),
    mushakProductName: mushakName,
    hsCode,
  };
}

export function buildOfficialPODocument(
  po: SupplierPO,
  state: ErpDatabaseState
): OfficialPODocumentData {
  const supMaster = state.supplierMasters.find(
    (s) => s.name.trim().toUpperCase() === po.supplierName.trim().toUpperCase()
  );
  const resolvedSupplierAddress =
    po.supplierAddress?.trim() || supMaster?.address?.trim() || '—';
  const resolvedSupplierContact =
    po.supplierContact?.trim() || supMaster?.contactPerson?.trim() || '';
  const resolvedSupplierEmail =
    po.supplierEmail?.trim() || supMaster?.email?.trim() || '';

  const identity = resolveCompanyIdentity(state.settings);
  const resolvedTheme = resolveErpTheme(state.settings.theme);
  const accentRgb = hexToRgbTuple(resolvedTheme.primaryColor);

  const rawDeliver = (po.deliverTo || '').trim();
  const deliverToAddress = rawDeliver
    ? rawDeliver.toUpperCase()
    : identity.storeAddress.toUpperCase();

  const lines = po.lines.map((l) => resolveLineDetails(l, po, state));

  const cleanPoPart = po.poNumber.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const cleanSupPart = po.supplierName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  const binNo = identity.binNo;
  const tinNo = identity.tinNo;
  const conversionRate = Number(po.conversionRate) || state.settings.defaultUsdToBdtRate || 120;
  const totalUsd = Number(po.totalAmountUsd) || 0;
  const totalBdt = totalUsd * conversionRate;

  const { vdsMode, tdsMode } = resolvePoTaxModes(po);
  const vdsTdsMode = deriveLegacyVdsTdsMode(vdsMode, tdsMode);

  const legalUpper = identity.companyName.toUpperCase();
  const extraPoTerm = (state.settings.poTermsNote || '').trim();
  const baseTerms = [
    '1. Quality should be as per approved specimen/sample.',
    '2. Challan copy with receiving signature should be attached with bill of exchange.',
    `3. Goods to be delivered at Store, ${identity.companyName}.`,
    '4. Require replacement within 3 days for any QC rejection.',
    `5. Use BIN # ${binNo} For MUSOK.`,
    `6. Use TIN # ${tinNo} for required statutory purpose.`,
    formatPoTerm7Sentence(vdsMode, tdsMode),
  ];
  if (extraPoTerm) {
    baseTerms.push(`8. ${extraPoTerm}`);
  }

  return {
    companyLegalName: legalUpper,
    companyShortInvoiceName: legalUpper,
    officeAddressLine1: identity.companyAddress.toUpperCase(),
    officeAddressLine2: identity.factoryCountry.toUpperCase(),
    officePhone: identity.officePhone || '—',
    officeWebsite: identity.websiteUrl || identity.officeEmail || '—',
    binNo,
    tinNo,
    companyLogoDataUri: state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_DATA_URI,
    accentRgb,
    mispNo: extractMispFromPoNumber(po.poNumber),
    orderNumber: po.poNumber,
    orderDateFormatted: formatPoPdfDate(po.poDate),
    requiredDeliveryDateFormatted: formatPoPdfDate(po.expectedDeliveryDate),
    piNumber: po.piNumber || 'DIRECT-PO',
    retailer: po.retailer || '—',
    poStatus: po.status,
    supplierName: po.supplierName.toUpperCase(),
    supplierAddress: resolvedSupplierAddress,
    supplierContact: resolvedSupplierContact,
    supplierEmail: resolvedSupplierEmail,
    invoiceToCompany: legalUpper,
    invoiceToAddress: `${identity.companyAddress.toUpperCase()}, ${identity.factoryCountry.toUpperCase()}`,
    deliverToCompany: legalUpper,
    deliverToAddress,
    lines,
    grandTotalQtyFormatted: formatNumber(po.totalQty || 0),
    grandTotalAmountFormatted: totalUsd.toFixed(2),
    conversionRate,
    grandTotalBdtFormatted: formatNumber(Math.round(totalBdt * 100) / 100),
    createdBy: po.createdBy || 'Procurement Team',
    approvedBy: po.approvedBy || identity.authorizedSignatory,
    termsHeader:
      'Final Transaction must be done at BDT which will be finalized by both Finance Team',
    vdsMode,
    tdsMode,
    vdsTdsMode,
    termsList: baseTerms,
    packetLabelHeader:
      'Packet label format — must mention the following information on every packet label',
    packetLabelItems: [
      '1. Order Number:',
      '2. Product:',
      '3. Product Description:',
      '4. Color:',
      '5. Size:',
      '6. Quantity:',
      '7. Packet No:',
    ],
    suggestedFileName: `${cleanPoPart}_${cleanSupPart}.pdf`,
  };
}

function drawMainettiLogoVector(pdf: jsPDF, x: number, y: number, logoDataUri?: string) {
  const activeLogo = logoDataUri || MAINETTI_COMPANY_LOGO_DATA_URI;
  try {
    if (activeLogo === MAINETTI_COMPANY_LOGO_DATA_URI) {
      // Draw the user's official uploaded Mainetti company logo (271x61 PNG; content starts at x=23px, y=20px)
      pdf.addImage(activeLogo, 'PNG', x - 4.4, y - 3.6, 52, 11.7);
    } else {
      const fmt = activeLogo.startsWith('data:image/jpeg') || activeLogo.startsWith('data:image/jpg')
        ? 'JPEG'
        : 'PNG';
      const props = pdf.getImageProperties(activeLogo);
      const { w, h } = fitPdfLogoBox(props.width, props.height, 46, 11.2);
      pdf.addImage(activeLogo, fmt, x, y - 1.2 + (11.2 - h) / 2, w, h);
    }
  } catch {
    pdf.addImage(MAINETTI_COMPANY_LOGO_DATA_URI, 'PNG', x - 4.4, y - 3.6, 52, 11.7);
  }
}

function drawPageHeaderAndParties(pdf: jsPDF, doc: OfficialPODocumentData) {
  const [ar, ag, ab] = doc.accentRgb;
  // Top corporate accent bar
  pdf.setFillColor(ar, ag, ab);
  pdf.rect(10, 5.5, 190, 1.4, 'F');

  // Left Letterhead
  drawMainettiLogoVector(pdf, 10, 9.8, doc.companyLogoDataUri);

  pdf.setTextColor(22, 101, 52);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.text(doc.companyLegalName, 10, 22.0);

  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.7);
  pdf.text(`${doc.officeAddressLine1}, ${doc.officeAddressLine2}`, 10, 25.6);
  pdf.text(`Tel: ${doc.officePhone}  ·  Web: ${doc.officeWebsite}`, 10, 29.0);
  pdf.text(`BIN #: ${doc.binNo}  ·  TIN #: ${doc.tinNo}`, 10, 32.4);

  // Right: Branded PURCHASE ORDER header + clean metadata card
  const metaX = 128;
  const metaW = 72;
  pdf.setFillColor(ar, ag, ab);
  pdf.setDrawColor(ar, ag, ab);
  pdf.roundedRect(metaX, 9.8, metaW, 7.0, 0.8, 0.8, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('PURCHASE ORDER', metaX + metaW / 2, 14.5, { align: 'center' });

  const metaRows: [string, string, boolean][] = [
    ['MISP', doc.mispNo, false],
    ['ORDER NUMBER', doc.orderNumber, true],
    ['ORDER DATE', doc.orderDateFormatted, false],
    ['REQUIRED DELIVERY DATE', doc.requiredDeliveryDateFormatted, false],
  ];

  const rowH = 4.9;
  const labelW = 31;
  const valW = metaW - labelW;
  let metaY = 17.8;

  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.2);
  for (const [label, value, highlight] of metaRows) {
    pdf.setFillColor(248, 250, 252);
    pdf.rect(metaX, metaY, labelW, rowH, 'FD');
    pdf.setFillColor(255, 255, 255);
    pdf.rect(metaX + labelW, metaY, valW, rowH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(5.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text(label, metaX + 1.5, metaY + 3.4);

    pdf.setFont('helvetica', highlight ? 'bold' : 'normal');
    pdf.setFontSize(highlight ? 6.8 : 6.5);
    if (highlight) {
      pdf.setTextColor(ar, ag, ab);
    } else {
      pdf.setTextColor(15, 23, 42);
    }
    pdf.text(value, metaX + labelW + valW - 1.5, metaY + 3.4, { align: 'right' });

    metaY += rowH;
  }

  // 3-Column Party Cards: Purchase From | Invoice To | Deliver To
  const partyY = 40.5;
  const gap = 2.5;
  const colWidths = [59, 63, 63]; // 59 + 2.5 + 63 + 2.5 + 63 = 190
  const partyHeaders = ['PURCHASE FROM', 'INVOICE TO', 'DELIVER TO'];
  const headerH = 5.0;
  const bodyH = 14.0;

  let curX = 10;
  for (let i = 0; i < 3; i++) {
    pdf.setFillColor(241, 245, 249);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(curX, partyY, colWidths[i], headerH, 'FD');
    // Subtle accent left tick on party header
    pdf.setFillColor(ar, ag, ab);
    pdf.rect(curX, partyY, 0.9, headerH, 'F');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.2);
    pdf.setTextColor(51, 65, 85);
    pdf.text(partyHeaders[i], curX + 2.4, partyY + 3.4);

    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(curX, partyY + headerH, colWidths[i], bodyH, 'FD');
    curX += colWidths[i] + gap;
  }

  // Purchase From content
  const pfX = 10;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.supplierName, pfX + 2, partyY + headerH + 3.8, {
    maxWidth: colWidths[0] - 4,
  });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.6);
  pdf.setTextColor(71, 85, 105);
  const pfAddrLines = doc.supplierContact
    ? `${doc.supplierAddress}\nAttn: ${doc.supplierContact}`
    : doc.supplierAddress;
  pdf.text(pfAddrLines, pfX + 2, partyY + headerH + 7.4, {
    maxWidth: colWidths[0] - 4,
  });

  // Invoice To content
  const invX = 10 + colWidths[0] + gap;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.2);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.invoiceToCompany, invX + 2, partyY + headerH + 3.8, {
    maxWidth: colWidths[1] - 4,
  });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.6);
  pdf.setTextColor(71, 85, 105);
  pdf.text(doc.invoiceToAddress, invX + 2, partyY + headerH + 8.6, {
    maxWidth: colWidths[1] - 4,
  });

  // Deliver To content
  const delX = invX + colWidths[1] + gap;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.2);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.deliverToCompany, delX + 2, partyY + headerH + 3.8, {
    maxWidth: colWidths[2] - 4,
  });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.6);
  pdf.setTextColor(71, 85, 105);
  pdf.text(doc.deliverToAddress, delX + 2, partyY + headerH + 8.6, {
    maxWidth: colWidths[2] - 4,
  });
}

function createSupplierPOPdfDocument(
  po: SupplierPO,
  state: ErpDatabaseState
): { pdf: jsPDF; fileName: string } {
  const doc = buildOfficialPODocument(po, state);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const tableStartY = 62.5;

  const bodyRows = doc.lines.map((line) => [
    line.styleModel,
    line.product,
    line.productDescription,
    line.color,
    line.size,
    line.barcode,
    line.orderQtyFormatted,
    line.unitPricePerPcs,
    `$${line.totalPrice}`,
    line.mushakProductName,
    line.hsCode,
  ]);

  autoTable(pdf, {
    startY: tableStartY,
    margin: { top: tableStartY, left: 10, right: 10, bottom: 14 },
    theme: 'grid',
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 6.1,
      cellPadding: { top: 1.5, right: 1.1, bottom: 1.5, left: 1.1 },
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.0,
      halign: 'center',
      valign: 'middle',
      lineColor: [30, 41, 59],
      lineWidth: 0.2,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.5,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'left' },
      1: { cellWidth: 16, halign: 'left' },
      2: { cellWidth: 37, halign: 'left' },
      3: { cellWidth: 15, halign: 'left' },
      4: { cellWidth: 14, halign: 'left' },
      5: { cellWidth: 17, halign: 'center' },
      6: { cellWidth: 12, halign: 'right' },
      7: { cellWidth: 14, halign: 'right' },
      8: { cellWidth: 14, halign: 'right', fontStyle: 'bold' },
      9: { cellWidth: 15, halign: 'left' },
      10: { cellWidth: 12, halign: 'center' },
    },
    head: [
      [
        'Style/Model',
        'Product',
        'Product Description',
        'Color',
        'Size',
        'Barcode',
        'Order Qty',
        'Unit Price\nPer Pcs',
        'Total Price',
        'Product Name\n(Only For Mushok)',
        'HS Code',
      ],
    ],
    body: bodyRows,
    foot: [
      [
        {
          content: 'Grand Total',
          colSpan: 6,
          styles: { halign: 'right', fontStyle: 'bold' },
        },
        {
          content: doc.grandTotalQtyFormatted,
          styles: { halign: 'right', fontStyle: 'bold' },
        },
        {
          content: 'USD',
          styles: { halign: 'right', fontStyle: 'bold', textColor: [71, 85, 105] },
        },
        {
          content: `$${doc.grandTotalAmountFormatted}`,
          styles: { halign: 'right', fontStyle: 'bold', textColor: doc.accentRgb },
        },
        {
          content: '',
          colSpan: 2,
        },
      ],
    ],
    didDrawPage: () => {
      drawPageHeaderAndParties(pdf, doc);
    },
  });

  const finalY =
    (pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
    tableStartY;

  let boxY = finalY + 5;
  const boxH = 36;
  const sigH = 16;
  if (boxY + boxH + sigH > 285) {
    pdf.addPage();
    drawPageHeaderAndParties(pdf, doc);
    boxY = tableStartY + 2;
  }

  // Left Box: Terms & Conditions
  const leftX = 10;
  const leftW = 97;
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.22);
  pdf.setFillColor(248, 250, 252);
  pdf.rect(leftX, boxY, leftW, 6.2, 'FD');
  pdf.setFillColor(255, 255, 255);
  pdf.rect(leftX, boxY + 6.2, leftW, boxH - 6.2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.0);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.termsHeader, leftX + 2, boxY + 4.1, { maxWidth: leftW - 4 });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.1);
  pdf.setTextColor(51, 65, 85);
  let termY = boxY + 10.2;
  for (const term of doc.termsList) {
    pdf.text(term, leftX + 2, termY, { maxWidth: leftW - 4 });
    termY += 3.6;
  }

  // Right Box: Packet Label Format
  const rightX = 111;
  const rightW = 89;
  pdf.setFillColor(248, 250, 252);
  pdf.rect(rightX, boxY, rightW, 6.2, 'FD');
  pdf.setFillColor(255, 255, 255);
  pdf.rect(rightX, boxY + 6.2, rightW, boxH - 6.2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.0);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.packetLabelHeader, rightX + 2, boxY + 4.1, { maxWidth: rightW - 4 });

  let pktY = boxY + 10.2;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.1);
  pdf.setTextColor(51, 65, 85);
  for (const item of doc.packetLabelItems) {
    pdf.text(item, rightX + 2, pktY);
    pktY += 3.6;
  }

  // Bottom Signature Strip
  const sigY = boxY + boxH + 11;
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.25);
  const sigCols = [
    { x: 10, w: 54, title: 'Prepared / Issued By', sub: doc.createdBy },
    { x: 78, w: 54, title: 'Authorized Signatory', sub: `For ${doc.companyLegalName}` },
    { x: 146, w: 54, title: 'Supplier Acceptance & Seal', sub: doc.supplierName },
  ];
  for (const sc of sigCols) {
    pdf.line(sc.x, sigY, sc.x + sc.w, sigY);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.3);
    pdf.setTextColor(15, 23, 42);
    pdf.text(sc.title, sc.x + sc.w / 2, sigY + 3.4, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(sc.sub, sc.x + sc.w / 2, sigY + 6.6, { align: 'center', maxWidth: sc.w });
  }

  return { pdf, fileName: doc.suggestedFileName };
}

export function buildSupplierPOPdfBlob(
  po: SupplierPO,
  state: ErpDatabaseState
): { blob: Blob; fileName: string } {
  const { pdf, fileName } = createSupplierPOPdfDocument(po, state);
  return { blob: pdf.output('blob'), fileName };
}

export function downloadSupplierPOPdf(po: SupplierPO, state: ErpDatabaseState) {
  const { pdf, fileName } = createSupplierPOPdfDocument(po, state);
  pdf.save(fileName);
}
