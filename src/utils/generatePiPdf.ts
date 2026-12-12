import { jsPDF } from 'jspdf';
import autoTable, { RowInput } from 'jspdf-autotable';
import { CustomerPI, ErpSettings } from '../types/erp';
import {
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
  numberToEnglishWords,
} from './calculations';
import { MAINETTI_COMPANY_LOGO_DATA_URI, fitPdfLogoBox } from './companyLogo';
import {
  hexToRgbTuple,
  lightenHexToTint,
  resolveCompanyIdentity,
  resolveErpTheme,
} from './themeEngine';

type RgbTuple = [number, number, number];

const SLATE_900: RgbTuple = [15, 23, 42];
const SLATE_800: RgbTuple = [30, 41, 59];
const SLATE_700: RgbTuple = [51, 65, 85];
const SLATE_600: RgbTuple = [71, 85, 105];
const SLATE_500: RgbTuple = [100, 116, 139];
const SLATE_400: RgbTuple = [148, 163, 184];
const SLATE_300: RgbTuple = [203, 213, 225];
const SLATE_200: RgbTuple = [226, 232, 240];
const SLATE_100: RgbTuple = [241, 245, 249];
const SLATE_50: RgbTuple = [248, 250, 252];
const EMERALD_700: RgbTuple = [4, 120, 87];
const EMERALD_800: RgbTuple = [6, 95, 70];
const AMBER_700: RgbTuple = [180, 83, 9];
const AMBER_800: RgbTuple = [146, 64, 14];
const AMBER_500: RgbTuple = [245, 158, 11];
const AMBER_50: RgbTuple = [255, 251, 235];

function drawCompanyLogo(pdf: jsPDF, x: number, y: number, logoDataUri?: string): number {
  const activeLogo = logoDataUri || MAINETTI_COMPANY_LOGO_DATA_URI;
  try {
    if (activeLogo === MAINETTI_COMPANY_LOGO_DATA_URI) {
      pdf.addImage(activeLogo, 'PNG', x - 4.0, y - 2.6, 50, 11.25);
      return 10.2;
    }
    const fmt =
      activeLogo.startsWith('data:image/jpeg') || activeLogo.startsWith('data:image/jpg')
        ? 'JPEG'
        : 'PNG';
    const props = pdf.getImageProperties(activeLogo);
    const { w, h } = fitPdfLogoBox(props.width, props.height, 48, 11.5);
    pdf.addImage(activeLogo, fmt, x, y, w, h);
    return Math.max(h + 1.5, 9.5);
  } catch {
    pdf.addImage(MAINETTI_COMPANY_LOGO_DATA_URI, 'PNG', x - 4.0, y - 2.6, 50, 11.25);
    return 10.2;
  }
}

function buildCustomerPiJsPdf(
  pi: CustomerPI,
  settings: ErpSettings
): { doc: jsPDF; fileName: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 10;
  const contentW = pageWidth - marginX * 2; // 190mm
  const bottomLimit = pageHeight - 14; // Reserve space for page footer

  const identity = resolveCompanyIdentity(settings);
  const theme = resolveErpTheme(settings.theme);
  const primaryRgb = hexToRgbTuple(theme.primaryColor);
  const primarySoftRgb = hexToRgbTuple(lightenHexToTint(theme.primaryColor, 0.93));
  const primaryBorderRgb = hexToRgbTuple(lightenHexToTint(theme.primaryColor, 0.7));

  const approved = isCustomerPiApproved(pi);
  const currency = pi.currency || 'USD';
  const deliverToCompany =
    pi.deliveryToName && pi.deliveryToName.trim().length > 0 ? pi.deliveryToName : pi.customerName;
  const deliverToAddress = pi.customerDeliveryAddress || pi.customerAddress || '—';
  const invoiceToAddress = pi.customerAddress || '—';

  const grandTotalQty =
    Number.isFinite(pi.grandTotalQty) && pi.grandTotalQty > 0
      ? pi.grandTotalQty
      : (pi.lines || []).reduce((acc, l) => acc + (Number(l.qty) || 0), 0);
  const computedLinesTotal = (pi.lines || []).reduce(
    (acc, l) => acc + (Number(l.lineTotalUsd) || 0),
    0
  );
  const grandTotalAmountUsd = Number.isFinite(pi.grandTotalAmountUsd)
    ? pi.grandTotalAmountUsd
    : computedLinesTotal +
      (pi.documentCost || 0) +
      (pi.transportCost || 0) +
      (pi.freightCost || 0) -
      (pi.globalDiscountUsd || 0);
  const totalNetWeightKgs = Number.isFinite(pi.totalNetWeightKgs) ? pi.totalNetWeightKgs : 0;
  const amountInWords =
    (pi.amountInWords || '').trim() || numberToEnglishWords(grandTotalAmountUsd);

  // ─── 1. TOP ACCENT BAR OR UNAPPROVED WARNING BANNER ────────────────────────
  let topY = 7;
  if (!approved) {
    doc.setFillColor(...AMBER_50);
    doc.setDrawColor(...AMBER_500);
    doc.setLineWidth(0.25);
    doc.rect(marginX, topY, contentW, 6.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...AMBER_800);
    doc.text(
      `${pi.status.toUpperCase()} PROFORMA INVOICE — NOT APPROVED FOR PO / STOCK / DISPATCH`,
      pageWidth / 2,
      topY + 4.1,
      { align: 'center' }
    );
    topY += 8.6;
  } else {
    doc.setFillColor(...primaryRgb);
    doc.rect(marginX, topY, contentW, 1.6, 'F');
    topY += 4.2;
  }

  // ─── 2. LETTERHEAD (LEFT) & DOCUMENT REFERENCE BOX (RIGHT) ─────────────────
  const leftMaxW = 112;
  let leftY = topY;
  const logoH = drawCompanyLogo(doc, marginX, leftY, settings.companyLogoDataUri);
  leftY += logoH + 1.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(...primaryRgb);
  const companyNameLines = doc.splitTextToSize(identity.companyName, leftMaxW);
  doc.text(companyNameLines, marginX, leftY);
  leftY += companyNameLines.length * 3.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...SLATE_600);
  const officeAddrLines = doc.splitTextToSize(identity.companyAddress, leftMaxW);
  doc.text(officeAddrLines, marginX, leftY);
  leftY += officeAddrLines.length * 3.3;

  const storeAddrLines = doc.splitTextToSize(`Central Store: ${identity.storeAddress}`, leftMaxW);
  doc.text(storeAddrLines, marginX, leftY);
  leftY += storeAddrLines.length * 3.3 + 0.5;

  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_700);
  doc.setFont('helvetica', 'bold');
  doc.text('BIN #:', marginX, leftY);
  doc.setFont('helvetica', 'normal');
  doc.text(identity.binNo, marginX + 9.2, leftY);
  const tinStartX = marginX + 9.2 + doc.getTextWidth(identity.binNo) + 5;
  doc.setFont('helvetica', 'bold');
  doc.text('TIN #:', tinStartX, leftY);
  doc.setFont('helvetica', 'normal');
  doc.text(identity.tinNo, tinStartX + 8.8, leftY);
  leftY += 2.6;

  // Right Document Reference Card
  const metaW = 72;
  const metaX = pageWidth - marginX - metaW; // 128mm
  const metaHeaderH = 6.8;
  const metaRowH = 5.4;
  const metaLabelW = 29;
  const metaValW = metaW - metaLabelW;

  const metaRows: Array<{ label: string; value: string; color: RgbTuple; bold: boolean }> = [
    { label: 'PI NUMBER', value: pi.piNumber || '—', color: primaryRgb, bold: true },
    { label: 'PI DATE', value: formatDate(pi.piDate), color: SLATE_900, bold: true },
    { label: 'BUYER / RETAILER', value: pi.retailer || '—', color: SLATE_900, bold: true },
    {
      label: 'EST. COMPLETION',
      value: formatDate(pi.estCompletionDate),
      color: EMERALD_800,
      bold: true,
    },
  ];

  // Header box
  doc.setFillColor(...(!approved ? AMBER_700 : SLATE_800));
  doc.setDrawColor(...(!approved ? AMBER_700 : SLATE_800));
  doc.setLineWidth(0.2);
  doc.rect(metaX, topY, metaW, metaHeaderH, 'FD');

  doc.setFont('helvetica', 'bold');
  const titleText = !approved
    ? `PROFORMA INVOICE (${pi.status.toUpperCase()})`
    : 'PROFORMA INVOICE';
  doc.setFontSize(titleText.length > 22 ? 7.6 : 9.4);
  doc.setTextColor(255, 255, 255);
  doc.text(titleText, metaX + metaW / 2, topY + 4.6, { align: 'center' });

  let metaY = topY + metaHeaderH;
  doc.setDrawColor(...SLATE_300);
  doc.setLineWidth(0.2);

  for (const row of metaRows) {
    doc.setFillColor(...SLATE_50);
    doc.rect(metaX, metaY, metaLabelW, metaRowH, 'FD');
    doc.setFillColor(255, 255, 255);
    doc.rect(metaX + metaLabelW, metaY, metaValW, metaRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_500);
    doc.text(row.label, metaX + 2.2, metaY + 3.6);

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...row.color);
    const valStr = doc.splitTextToSize(row.value, metaValW - 4)[0] || row.value;
    doc.text(valStr, metaX + metaW - 2.2, metaY + 3.6, { align: 'right' });

    metaY += metaRowH;
  }

  // Divider below letterhead
  let y = Math.max(leftY, metaY) + 3.2;
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.25);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 3.5;

  // ─── 3. 2-CARD PARTY BLOCK: INVOICE TO & DELIVER TO ────────────────────────
  const cardGap = 3;
  const cardW = (contentW - cardGap) / 2; // 93.5mm
  const cardHeaderH = 5.6;
  const cardPadX = 2.8;
  const cardTextW = cardW - cardPadX * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  const invNameLines = doc.splitTextToSize(pi.customerName || '—', cardTextW);
  const delNameLines = doc.splitTextToSize(deliverToCompany || '—', cardTextW);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  const invAddrLines = doc.splitTextToSize(invoiceToAddress, cardTextW);
  const delAddrLines = doc.splitTextToSize(deliverToAddress, cardTextW);

  const leftPartyH = invNameLines.length * 3.7 + invAddrLines.length * 3.2 + 6.8;
  const rightPartyH = delNameLines.length * 3.7 + delAddrLines.length * 3.2 + 6.8;
  const partyBodyH = Math.max(leftPartyH, rightPartyH, 16.5);

  const drawPartyCard = (
    x: number,
    title: string,
    stripeRgb: RgbTuple,
    nameLines: string[],
    addrLines: string[],
    metaLabel: string,
    metaValue: string
  ) => {
    // Header
    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_300);
    doc.setLineWidth(0.2);
    doc.rect(x, y, cardW, cardHeaderH, 'FD');
    doc.setFillColor(...stripeRgb);
    doc.rect(x, y, 1.1, cardHeaderH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_700);
    doc.text(title, x + 3.2, y + 3.8);

    // Body
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...SLATE_300);
    doc.rect(x, y + cardHeaderH, cardW, partyBodyH, 'FD');

    let cy = y + cardHeaderH + 4.0;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE_900);
    doc.text(nameLines, x + cardPadX, cy);
    cy += nameLines.length * 3.7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_600);
    doc.text(addrLines, x + cardPadX, cy);
    cy += addrLines.length * 3.2 + 1.4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(...SLATE_500);
    doc.text(metaLabel, x + cardPadX, cy);
    const labelOffset = doc.getTextWidth(metaLabel) + 1.4;
    doc.setTextColor(...SLATE_900);
    const trimmedVal = doc.splitTextToSize(metaValue, cardTextW - labelOffset)[0] || metaValue;
    doc.text(trimmedVal, x + cardPadX + labelOffset, cy);
  };

  drawPartyCard(
    marginX,
    'INVOICE TO / APPLICANT',
    primaryRgb,
    invNameLines,
    invAddrLines,
    'Customer BIN:',
    pi.customerBin || 'N/A'
  );
  drawPartyCard(
    marginX + cardW + cardGap,
    'DELIVER TO / CONSIGNEE',
    EMERALD_700,
    delNameLines,
    delAddrLines,
    'Salesperson:',
    pi.salesperson || '—'
  );

  y += cardHeaderH + partyBodyH + 3.5;

  // ─── 4. LINE ITEMS TABLE (EXACT 8 COLUMNS FROM PRINT PREVIEW) ──────────────
  const bodyRows: RowInput[] = (pi.lines || []).map((line, idx) => {
    const poRef = line.customerOrderRef || pi.customerOrderRef || '—';
    const skuText =
      line.artworkCode && line.artworkCode !== line.productCode
        ? `${line.productCode || '—'}\n${line.artworkCode}`
        : line.productCode || line.artworkCode || '—';

    const cleanedDesc = (line.description || '').replace(/_Unfold\b/gi, '');
    const specMeta = [
      line.productType,
      line.productSize,
      line.color ? `Color: ${line.color}` : '',
      line.sizeMark ? `Size: ${line.sizeMark}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const descParts: string[] = [];
    if (specMeta) descParts.push(specMeta);
    if (cleanedDesc) descParts.push(cleanedDesc);
    if (line.barcodeNo) descParts.push(`Barcode: ${line.barcodeNo}`);

    return [
      String(idx + 1),
      poRef,
      skuText,
      descParts.join('\n') || '—',
      line.hsCode || '—',
      formatNumber(line.qty || 0),
      `$${Number(line.unitPriceUsd || 0).toFixed(4)}`,
      formatCurrencyUsd(line.lineTotalUsd || 0),
    ];
  });

  // Footer rows matching PrintPIModal exactly
  const footRows: RowInput[] = [];
  if ((pi.documentCost || 0) > 0) {
    footRows.push([
      {
        content: 'Document Cost',
        colSpan: 7,
        styles: { halign: 'right', fontStyle: 'normal', textColor: SLATE_600, fillColor: [250, 250, 250] },
      },
      {
        content: formatCurrencyUsd(pi.documentCost || 0),
        styles: { halign: 'right', fontStyle: 'bold', textColor: SLATE_900, fillColor: [250, 250, 250] },
      },
    ]);
  }
  if ((pi.transportCost || 0) > 0) {
    footRows.push([
      {
        content: 'Transport Cost',
        colSpan: 7,
        styles: { halign: 'right', fontStyle: 'normal', textColor: SLATE_600, fillColor: [250, 250, 250] },
      },
      {
        content: formatCurrencyUsd(pi.transportCost || 0),
        styles: { halign: 'right', fontStyle: 'bold', textColor: SLATE_900, fillColor: [250, 250, 250] },
      },
    ]);
  }
  if ((pi.freightCost || 0) > 0) {
    footRows.push([
      {
        content: 'Freight Cost',
        colSpan: 7,
        styles: { halign: 'right', fontStyle: 'normal', textColor: SLATE_600, fillColor: [250, 250, 250] },
      },
      {
        content: formatCurrencyUsd(pi.freightCost || 0),
        styles: { halign: 'right', fontStyle: 'bold', textColor: SLATE_900, fillColor: [250, 250, 250] },
      },
    ]);
  }
  if ((pi.globalDiscountUsd || 0) > 0) {
    footRows.push([
      {
        content: 'Discount',
        colSpan: 7,
        styles: { halign: 'right', fontStyle: 'normal', textColor: EMERALD_700, fillColor: [250, 250, 250] },
      },
      {
        content: `-${formatCurrencyUsd(pi.globalDiscountUsd || 0)}`,
        styles: { halign: 'right', fontStyle: 'bold', textColor: EMERALD_700, fillColor: [250, 250, 250] },
      },
    ]);
  }

  footRows.push([
    {
      content: `GRAND TOTAL  (Net Weight: ${totalNetWeightKgs.toFixed(2)} Kgs)`,
      colSpan: 5,
      styles: { halign: 'right', fontStyle: 'bold', textColor: SLATE_900, fillColor: SLATE_50, fontSize: 7.4 },
    },
    {
      content: formatNumber(grandTotalQty),
      styles: { halign: 'right', fontStyle: 'bold', textColor: SLATE_900, fillColor: SLATE_50, fontSize: 7.4 },
    },
    {
      content: '—',
      styles: { halign: 'right', fontStyle: 'normal', textColor: SLATE_400, fillColor: SLATE_50, fontSize: 7.4 },
    },
    {
      content: formatCurrencyUsd(grandTotalAmountUsd),
      styles: { halign: 'right', fontStyle: 'bold', textColor: primaryRgb, fillColor: SLATE_50, fontSize: 7.8 },
    },
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX, top: 12, bottom: 14 },
    theme: 'grid',
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 6.9,
      cellPadding: { top: 2.0, right: 1.8, bottom: 2.0, left: 1.8 },
      lineColor: SLATE_200,
      lineWidth: 0.2,
      textColor: SLATE_900,
      valign: 'middle',
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: SLATE_50,
    },
    headStyles: {
      fillColor: SLATE_800,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.3,
      lineColor: SLATE_700,
      lineWidth: 0.2,
      cellPadding: { top: 2.2, right: 1.6, bottom: 2.2, left: 1.6 },
    },
    footStyles: {
      fillColor: SLATE_50,
      textColor: SLATE_900,
      lineColor: SLATE_300,
      lineWidth: 0.25,
      cellPadding: { top: 2.0, right: 1.8, bottom: 2.0, left: 1.8 },
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center', textColor: SLATE_500 },
      1: { cellWidth: 23, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 26, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: 62, halign: 'left', textColor: SLATE_700 },
      4: { cellWidth: 17, halign: 'center', textColor: SLATE_700 },
      5: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 18, halign: 'right', textColor: SLATE_700 },
      7: { cellWidth: 19, halign: 'right', fontStyle: 'bold' },
    },
    head: [
      [
        { content: '#', styles: { halign: 'center' } },
        { content: 'CUSTOMER PO REF', styles: { halign: 'left' } },
        { content: 'PRODUCT / SKU', styles: { halign: 'left' } },
        { content: 'TECHNICAL DESCRIPTION', styles: { halign: 'left' } },
        { content: 'HS CODE', styles: { halign: 'center' } },
        { content: 'QTY (PCS)', styles: { halign: 'right' } },
        { content: `UNIT PRICE (${currency})`, styles: { halign: 'right' } },
        { content: `TOTAL (${currency})`, styles: { halign: 'right' } },
      ],
    ],
    body: bodyRows,
    foot: footRows,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY ?? y + 30) + 3.2;

  // ─── 5. AMOUNT IN WORDS BANNER ─────────────────────────────────────────────
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  const aiwPrefix = 'AMOUNT IN WORDS: ';
  const aiwPrefixW = doc.getTextWidth(aiwPrefix);
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(7.5);
  const aiwLines = doc.splitTextToSize(amountInWords, contentW - 8 - aiwPrefixW);
  const aiwBoxH = Math.max(7.2, aiwLines.length * 3.5 + 3.6);

  if (y + aiwBoxH > bottomLimit) {
    doc.addPage();
    y = 14;
  }

  doc.setFillColor(...primarySoftRgb);
  doc.setDrawColor(...primaryBorderRgb);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentW, aiwBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...primaryRgb);
  doc.text(aiwPrefix, marginX + 3, y + 4.7);

  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_900);
  doc.text(aiwLines, marginX + 3 + aiwPrefixW, y + 4.7);

  y += aiwBoxH + 3.5;

  // ─── 6. 2-CARD PAYMENT & SHIPPING TERMS + BENEFICIARY BANK DETAILS ─────────
  interface KvRow {
    label: string;
    value: string;
    valueColor?: RgbTuple;
  }

  const shippingCombined = [pi.shippingTerm, pi.shippingMode].filter(Boolean).join(' · ') || '—';
  const leftKvRows: KvRow[] = [
    { label: 'Payment Terms', value: pi.paymentTerms || '—' },
    { label: 'Shipping Term / Mode', value: shippingCombined },
    { label: 'Currency', value: currency },
    { label: 'Country of Origin', value: 'Bangladesh' },
    ...(pi.leadTimeDays ? [{ label: 'Lead Time', value: `${pi.leadTimeDays} Days` }] : []),
    ...(pi.remarks?.trim() ? [{ label: 'Remarks', value: pi.remarks.trim() }] : []),
  ];

  const rightKvRows: KvRow[] = [
    { label: 'Beneficiary', value: identity.companyName },
    {
      label: 'Bank & Branch',
      value: [settings.bankName, settings.bankBranch].filter(Boolean).join(' — ') || '—',
    },
    { label: 'Account No.', value: settings.bankAccountNo || '—' },
    { label: 'SWIFT Code', value: settings.bankSwift || '—', valueColor: primaryRgb },
  ];

  const kvLabelW = 33;
  const kvValW = cardW - kvLabelW - 4;

  const measureKvCard = (rows: KvRow[]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    const measured = rows.map((r) => {
      const lines = doc.splitTextToSize(r.value, kvValW);
      const rowH = Math.max(5.4, lines.length * 3.2 + 2.2);
      return { ...r, lines, rowH };
    });
    const totalH = measured.reduce((sum, r) => sum + r.rowH, 0);
    return { measured, totalH };
  };

  const leftMeasured = measureKvCard(leftKvRows);
  const rightMeasured = measureKvCard(rightKvRows);
  const kvBodyH = Math.max(leftMeasured.totalH, rightMeasured.totalH);
  const kvCardTotalH = cardHeaderH + kvBodyH;

  if (y + kvCardTotalH > bottomLimit) {
    doc.addPage();
    y = 14;
  }

  const drawKvCard = (
    x: number,
    title: string,
    stripeRgb: RgbTuple,
    rows: Array<KvRow & { lines: string[]; rowH: number }>
  ) => {
    // Card Header
    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_300);
    doc.setLineWidth(0.2);
    doc.rect(x, y, cardW, cardHeaderH, 'FD');
    doc.setFillColor(...stripeRgb);
    doc.rect(x, y, 1.1, cardHeaderH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_700);
    doc.text(title, x + 3.2, y + 3.8);

    // Outer Body Box
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...SLATE_300);
    doc.rect(x, y + cardHeaderH, cardW, kvBodyH, 'FD');

    let ry = y + cardHeaderH;
    rows.forEach((row, idx) => {
      if (idx > 0) {
        doc.setDrawColor(...SLATE_100);
        doc.setLineWidth(0.18);
        doc.line(x + 0.5, ry, x + cardW - 0.5, ry);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(...SLATE_500);
      doc.text(row.label, x + 2.6, ry + 3.6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...(row.valueColor || SLATE_900));
      doc.text(row.lines, x + kvLabelW + 1.5, ry + 3.6);

      ry += row.rowH;
    });
  };

  drawKvCard(marginX, 'PAYMENT & SHIPPING TERMS', primaryRgb, leftMeasured.measured);
  drawKvCard(
    marginX + cardW + cardGap,
    'BENEFICIARY BANK DETAILS',
    SLATE_800,
    rightMeasured.measured
  );

  y += kvCardTotalH + 3.5;

  // ─── 7. TERMS & CONDITIONS (EXACT 2-COLUMN BOX FROM PRINT PREVIEW) ─────────
  const commercialTerms = [
    '1. Validity: This Proforma Invoice is valid for 15 (fifteen) days from the date of issue.',
    `2. Payment: Irrevocable Letter of Credit (L/C) at 30 days sight from delivery date / approved TT in favor of ${identity.companyName}.`,
    '3. Bank Charges: All bank charges outside beneficiary bank (including advising, confirmation, and discrepancy fees) are on applicant account.',
    '4. Tolerance: Quantity & value tolerance of +/- 5% is acceptable for custom-manufactured trims and labels.',
    '5. Lead Time: Production commences upon receipt of confirmed L/C or Purchase Order and approved artwork sign-off.',
    '6. Inspection & Claims: Any quality or quantity discrepancy must be reported in writing within 3 (three) working days of goods receipt at factory.',
    '7. Partial Shipment & Transshipment: Allowed unless expressly prohibited in the L/C.',
    `8. Taxes & Duties: VAT / Mushak 6.3 will be issued in compliance with NBR regulations against BIN ${identity.binNo} where applicable.`,
    '9. Force Majeure: Seller shall not be liable for delays caused by customs, port congestion, strikes, or events beyond reasonable control.',
    '10. Governing Law: This Proforma Invoice is governed by the laws of the People’s Republic of Bangladesh and ICC UCP 600.',
    ...(settings.piTermsNote?.trim()
      ? [`11. Special Note: ${settings.piTermsNote.trim()}`]
      : []),
  ];

  const termsColGap = 5;
  const termsColW = (contentW - 6 - termsColGap) / 2; // 89.5mm
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);

  const termRows: Array<{ left: string[]; right: string[]; rowH: number }> = [];
  for (let i = 0; i < commercialTerms.length; i += 2) {
    const leftLines = doc.splitTextToSize(commercialTerms[i], termsColW);
    const rightLines = commercialTerms[i + 1]
      ? doc.splitTextToSize(commercialTerms[i + 1], termsColW)
      : [];
    const maxLines = Math.max(leftLines.length, rightLines.length, 1);
    termRows.push({
      left: leftLines,
      right: rightLines,
      rowH: maxLines * 2.9 + 1.1,
    });
  }

  const termsBoxH = 7.2 + termRows.reduce((s, r) => s + r.rowH, 0) + 2.0;

  if (y + termsBoxH > bottomLimit) {
    doc.addPage();
    y = 14;
  }

  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.2);
  doc.roundedRect(marginX, y, contentW, termsBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.0);
  doc.setTextColor(...SLATE_700);
  doc.text('TERMS & CONDITIONS', marginX + 3, y + 4.4);

  let ty = y + 8.0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...SLATE_700);
  for (const row of termRows) {
    doc.text(row.left, marginX + 3, ty);
    if (row.right.length > 0) {
      doc.text(row.right, marginX + 3 + termsColW + termsColGap, ty);
    }
    ty += row.rowH;
  }

  y += termsBoxH + 14;

  // ─── 8. AUTHORIZED SIGNATURES ──────────────────────────────────────────────
  if (y + 12 > bottomLimit) {
    doc.addPage();
    y = 32;
  }

  const sigW = 76;
  const leftSigX = marginX;
  const rightSigX = pageWidth - marginX - sigW;

  doc.setDrawColor(...SLATE_400);
  doc.setLineWidth(0.28);
  doc.line(leftSigX, y, leftSigX + sigW, y);
  doc.line(rightSigX, y, rightSigX + sigW, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_900);
  doc.text('Buyer / Applicant Acceptance', leftSigX + sigW / 2, y + 4.2, { align: 'center' });
  doc.setTextColor(...primaryRgb);
  doc.text(`For ${identity.companyName}`, rightSigX + sigW / 2, y + 4.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(...SLATE_500);
  doc.text(pi.customerName || '—', leftSigX + sigW / 2, y + 7.8, { align: 'center' });
  doc.text(identity.authorizedSignatory, rightSigX + sigW / 2, y + 7.8, { align: 'center' });

  // ─── 9. PAGE FOOTERS ON EVERY PAGE ─────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 9.5, pageWidth - marginX, pageHeight - 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...SLATE_500);
    doc.text(
      `Proforma Invoice: ${pi.piNumber}  ·  ${identity.companyName}`,
      marginX,
      pageHeight - 5.8
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 5.8, {
      align: 'right',
    });
  }

  const safeFileName = `PI-${(pi.piNumber || 'Document').replace(/[^a-zA-Z0-9_-]+/g, '-')}.pdf`;
  return { doc, fileName: safeFileName };
}

export const buildCustomerPiPdfBlob = (
  pi: CustomerPI,
  settings: ErpSettings
): { blob: Blob; fileName: string } => {
  const { doc, fileName } = buildCustomerPiJsPdf(pi, settings);
  return { blob: doc.output('blob'), fileName };
};

export const generateCustomerPiPdf = (pi: CustomerPI, settings: ErpSettings) => {
  const { doc, fileName } = buildCustomerPiJsPdf(pi, settings);
  doc.save(fileName);
};
