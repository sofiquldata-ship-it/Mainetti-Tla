import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DeliveryChallan, ErpDatabaseState } from '../types/erp';
import { formatNumber } from './calculations';
import { MAINETTI_COMPANY_LOGO_DATA_URI, fitPdfLogoBox } from './companyLogo';
import { formatPoPdfDate } from './poDocument';
import { resolveCompanyIdentity } from './themeEngine';

export interface OfficialChallanLineView {
  slNo: number;
  styleNo: string;
  modelProduct: string;
  description: string;
  orderQty: number;
  orderQtyFormatted: string;
  deliveredQty: number;
  deliveredQtyFormatted: string;
  deliveryQty: number;
  deliveryQtyFormatted: string;
  pktBox: number;
  pktBoxFormatted: string;
  balanceQty: number;
  balanceQtyFormatted: string;
  isZeroDelivery?: boolean;
}

export type ChallanCopyMode = 'draft' | 'final';

export interface OfficialChallanDocumentData {
  isDraftCopy: boolean;
  companyLegalName: string;
  factoryAddressLine1: string;
  factoryAddressLine2: string;
  officePhone: string;
  companyLogoDataUri: string;
  deliveryDateFormatted: string;
  piNumber: string;
  challanNumber: string;
  retailer: string;
  productsCategory: string;
  noOfDelivery: string;
  deliveryVanNo: string;
  invoiceToName: string;
  invoiceToAddress: string;
  deliverToName: string;
  deliverToAddress: string;
  measurementUnit: string;
  lines: OfficialChallanLineView[];
  isSharedCartonMode: boolean;
  sharedCartonCountFormatted: string;
  totalOrderQtyFormatted: string;
  totalDeliveredQtyFormatted: string;
  totalDeliveryQtyFormatted: string;
  totalPktBoxFormatted: string;
  totalBalanceQtyFormatted: string;
  noteLeft: string;
  noteRight: string;
  consigneeSignLabel: string;
  authorisedSignLabel: string;
  suggestedFileName: string;
}

function resolveNoOfDelivery(challan: DeliveryChallan, state: ErpDatabaseState): string {
  if (challan.noOfDelivery && challan.noOfDelivery.trim()) {
    return challan.noOfDelivery.trim();
  }
  const samePiChallans = state.deliveryChallans
    .filter((c) => c.piNumber === challan.piNumber)
    .slice()
    .sort((a, b) => {
      const dateCmp = (a.deliveryDate || '').localeCompare(b.deliveryDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  const idx = samePiChallans.findIndex((c) => c.id === challan.id);
  const seq = idx >= 0 ? idx + 1 : 1;
  return `D-${String(seq).padStart(2, '0')}`;
}

export function buildOfficialChallanDocument(
  challan: DeliveryChallan,
  state: ErpDatabaseState,
  copyMode?: ChallanCopyMode,
  includeAllPiLines = true
): OfficialChallanDocumentData {
  const isDraftCopy = copyMode ? copyMode === 'draft' : challan.podStatus === 'Draft';
  const pi = state.customerPIs.find(
    (p) => p.id === challan.piId || (challan.piNumber && p.piNumber === challan.piNumber)
  );

  // Earlier challans for this PI (to calculate accurate historical balance for undispatched PI lines)
  const samePiChallansSorted = state.deliveryChallans
    .filter((c) => c.piNumber === challan.piNumber)
    .slice()
    .sort((a, b) => {
      const dateCmp = (a.deliveryDate || '').localeCompare(b.deliveryDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  const currentChallanIdx = samePiChallansSorted.findIndex((c) => c.id === challan.id);
  const earlierChallans =
    currentChallanIdx >= 0
      ? samePiChallansSorted.slice(0, currentChallanIdx)
      : samePiChallansSorted.filter((c) => c.id !== challan.id);

  const getEarlierDeliveredQty = (
    piLineId?: string,
    productCodeErp?: string,
    productCode?: string,
    color?: string,
    sizeMark?: string
  ): number => {
    let sum = 0;
    for (const prevCh of earlierChallans) {
      for (const pl of prevCh.lines) {
        const matches =
          (piLineId && pl.piLineId === piLineId) ||
          (productCodeErp && pl.productCodeErp === productCodeErp) ||
          (productCode &&
            pl.productCode === productCode &&
            (color || '') === (pl.color || '') &&
            (sizeMark || '') === (pl.sizeMark || ''));
        if (matches) {
          sum += Math.max(0, (Number(pl.dispatchQty) || 0) - (Number(pl.returnedQty) || 0));
        }
      }
    }
    return sum;
  };

  let detectedUnit = '';
  const lines: OfficialChallanLineView[] = [];

  const matchedChallanLineIndices = new Set<number>();

  if (includeAllPiLines && pi && pi.lines.length > 0) {
    for (const piLine of pi.lines) {
      const matchedIdx = challan.lines.findIndex(
        (cl, idx) =>
          !matchedChallanLineIndices.has(idx) &&
          (cl.piLineId === piLine.id ||
            (piLine.productCodeErp && cl.productCodeErp === piLine.productCodeErp) ||
            (cl.productCode === piLine.productCode &&
              cl.color === piLine.color &&
              cl.sizeMark === piLine.sizeMark))
      );
      const matchedLine = matchedIdx >= 0 ? challan.lines[matchedIdx] : undefined;

      if (matchedIdx >= 0) {
        matchedChallanLineIndices.add(matchedIdx);
      }

      const prodUpper = (matchedLine?.productCode || piLine.productCode || '').trim().toUpperCase();
      const artwork = state.artworks.find(
        (a) =>
          (piLine.artworkId && a.id === piLine.artworkId) ||
          a.productCode.trim().toUpperCase() === prodUpper
      );

      if (!detectedUnit) {
        detectedUnit = (
          matchedLine?.unit ||
          piLine.unit ||
          artwork?.unit ||
          ''
        )
          .trim()
          .toUpperCase();
      }

      const styleNo =
        (
          matchedLine?.customerOrderRef ||
          piLine.customerOrderRef ||
          pi.customerOrderRef ||
          piLine.productCode ||
          '—'
        ).trim() || '—';

      const modelProduct = (matchedLine?.productCode || piLine.productCode || '—').trim() || '—';

      const description =
        (
          matchedLine?.description ||
          piLine.description ||
          artwork?.technicalDescription ||
          '—'
        )
          .replace(/_Unfold\b/gi, '')
          .trim() || '—';

      const orderQty = Number(matchedLine?.piOrderQty ?? piLine.qty) || 0;
      const deliveryQty = matchedLine ? Number(matchedLine.dispatchQty) || 0 : 0;

      const storedPrev = matchedLine ? Number(matchedLine.previouslyDeliveredQty) || 0 : 0;
      const prevDelivered =
        storedPrev > 0
          ? storedPrev
          : getEarlierDeliveredQty(
              piLine.id,
              piLine.productCodeErp,
              piLine.productCode,
              piLine.color,
              piLine.sizeMark
            );

      const balanceQty = Math.max(0, orderQty - (prevDelivered + deliveryQty));
      const pktBox = matchedLine ? Number(matchedLine.packetQty) || 0 : 0;

      lines.push({
        slNo: lines.length + 1,
        styleNo,
        modelProduct,
        description,
        orderQty,
        orderQtyFormatted: orderQty > 0 ? formatNumber(orderQty) : '-',
        deliveredQty: prevDelivered,
        deliveredQtyFormatted: prevDelivered > 0 ? formatNumber(prevDelivered) : '-',
        deliveryQty,
        deliveryQtyFormatted: deliveryQty > 0 ? formatNumber(deliveryQty) : '-',
        pktBox,
        pktBoxFormatted: pktBox > 0 ? formatNumber(pktBox) : '-',
        balanceQty,
        balanceQtyFormatted: balanceQty > 0 ? formatNumber(balanceQty) : '-',
        isZeroDelivery: deliveryQty <= 0,
      });
    }
  }

  // Append any remaining challan lines (or all challan lines when includeAllPiLines is false or PI not found)
  const remainingChallanLines =
    includeAllPiLines && pi && pi.lines.length > 0
      ? challan.lines.filter((_, idx) => !matchedChallanLineIndices.has(idx))
      : challan.lines;

  for (const line of remainingChallanLines) {
    const piLine = pi?.lines.find(
      (pl) =>
        pl.id === line.piLineId ||
        (pl.productCodeErp && pl.productCodeErp === line.productCodeErp) ||
        (pl.productCode === line.productCode &&
          pl.color === line.color &&
          pl.sizeMark === line.sizeMark)
    );
    const prodUpper = (line.productCode || '').trim().toUpperCase();
    const artwork = state.artworks.find(
      (a) =>
        (piLine?.artworkId && a.id === piLine.artworkId) ||
        a.productCode.trim().toUpperCase() === prodUpper
    );

    if (!detectedUnit) {
      detectedUnit = (line.unit || piLine?.unit || artwork?.unit || '').trim().toUpperCase();
    }

    const styleNo =
      (
        line.customerOrderRef ||
        piLine?.customerOrderRef ||
        pi?.customerOrderRef ||
        line.productCode ||
        '—'
      ).trim() || '—';

    const modelProduct = (line.productCode || piLine?.productCode || '—').trim() || '—';

    const description =
      (line.description || piLine?.description || artwork?.technicalDescription || '—')
        .replace(/_Unfold\b/gi, '')
        .trim() || '—';

    const orderQty = Number(line.piOrderQty) || 0;
    const deliveryQty = Number(line.dispatchQty) || 0;
    const storedPrev = Number(line.previouslyDeliveredQty) || 0;
    const prevDelivered =
      storedPrev > 0
        ? storedPrev
        : getEarlierDeliveredQty(
            line.piLineId,
            line.productCodeErp,
            line.productCode,
            line.color,
            line.sizeMark
          );
    const balanceQty = Math.max(0, orderQty - (prevDelivered + deliveryQty));
    const pktBox = Number(line.packetQty) || 0;

    lines.push({
      slNo: lines.length + 1,
      styleNo,
      modelProduct,
      description,
      orderQty,
      orderQtyFormatted: orderQty > 0 ? formatNumber(orderQty) : '-',
      deliveredQty: prevDelivered,
      deliveredQtyFormatted: prevDelivered > 0 ? formatNumber(prevDelivered) : '-',
      deliveryQty,
      deliveryQtyFormatted: deliveryQty > 0 ? formatNumber(deliveryQty) : '-',
      pktBox,
      pktBoxFormatted: pktBox > 0 ? formatNumber(pktBox) : '-',
      balanceQty,
      balanceQtyFormatted: balanceQty > 0 ? formatNumber(balanceQty) : '-',
      isZeroDelivery: deliveryQty <= 0,
    });
  }

  const totalOrderQty = lines.reduce((s, l) => s + l.orderQty, 0);
  const totalDeliveredQty = lines.reduce((s, l) => s + l.deliveredQty, 0);
  const totalDeliveryQty = lines.reduce((s, l) => s + l.deliveryQty, 0);
  const linePacketSum = lines.reduce((s, l) => s + l.pktBox, 0);
  const hasPerLinePackets = linePacketSum > 0;
  const cartonQty = Math.max(0, Number(challan.cartonCount) || 0);
  const isSharedCartonMode = !hasPerLinePackets && cartonQty > 0;
  const totalPktBox = hasPerLinePackets
    ? linePacketSum
    : cartonQty > 0
    ? cartonQty
    : Math.max(0, Number(challan.totalPacketQty) || 0);
  const totalBalanceQty = lines.reduce((s, l) => s + l.balanceQty, 0);

  const invoiceToName = (challan.customerName || pi?.customerName || '—').trim();
  const invoiceToAddress = (
    challan.customerBillingAddress ||
    pi?.customerAddress ||
    '—'
  )
    .trim()
    .toUpperCase();

  const deliverToName = (
    challan.deliveryToName ||
    pi?.deliveryToName ||
    challan.customerName ||
    '—'
  ).trim();
  const deliverToAddress = (
    challan.customerDeliveryAddress ||
    pi?.customerDeliveryAddress ||
    invoiceToAddress ||
    '—'
  )
    .trim()
    .toUpperCase();

  const cleanCust = invoiceToName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const cleanChallan = challan.challanNo.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  const identity = resolveCompanyIdentity(state.settings);
  const receiptNote =
    (state.settings.challanReceiptNote || '').trim() ||
    'Please Note: Delivery challan has to be signed back (with company chop/seal) upon delivery based on packet/carton quantity written on this challan.';
  const declarationNote =
    (state.settings.challanDeclarationNote || '').trim() ||
    'We certify that the goods stated above have been inspected and dispatched in sound and good condition.';

  return {
    isDraftCopy,
    companyLegalName: identity.companyName.toUpperCase(),
    factoryAddressLine1: identity.storeAddress.toUpperCase(),
    factoryAddressLine2: identity.factoryCountry.toUpperCase(),
    officePhone: identity.officePhone || '—',
    companyLogoDataUri: state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_DATA_URI,
    deliveryDateFormatted: formatPoPdfDate(challan.deliveryDate),
    piNumber: (challan.piNumber || '—').trim(),
    challanNumber: (challan.challanNo || '—').trim(),
    retailer: (challan.retailer || '—').trim().toUpperCase(),
    productsCategory: (challan.productCategory || 'ACCESSORIES').trim().toUpperCase(),
    noOfDelivery: resolveNoOfDelivery(challan, state),
    deliveryVanNo: (challan.vehicleNo || '—').trim().toUpperCase(),
    invoiceToName,
    invoiceToAddress,
    deliverToName,
    deliverToAddress,
    measurementUnit: detectedUnit || 'CM',
    lines,
    isSharedCartonMode,
    sharedCartonCountFormatted: cartonQty > 0 ? formatNumber(cartonQty) : '-',
    totalOrderQtyFormatted: totalOrderQty > 0 ? formatNumber(totalOrderQty) : '-',
    totalDeliveredQtyFormatted: totalDeliveredQty > 0 ? formatNumber(totalDeliveredQty) : '-',
    totalDeliveryQtyFormatted: totalDeliveryQty > 0 ? formatNumber(totalDeliveryQty) : '-',
    totalPktBoxFormatted:
      hasPerLinePackets && cartonQty > 0
        ? `${formatNumber(linePacketSum)} (${formatNumber(cartonQty)} Box)`
        : totalPktBox > 0
        ? formatNumber(totalPktBox)
        : '-',
    totalBalanceQtyFormatted: totalBalanceQty > 0 ? formatNumber(totalBalanceQty) : '-',
    noteLeft: receiptNote,
    noteRight: declarationNote,
    consigneeSignLabel: 'For Consignee / Receiver',
    authorisedSignLabel: `For ${identity.companyName}`,
    suggestedFileName: `${cleanCust}_${cleanChallan}${isDraftCopy ? '_DRAFT' : ''}.pdf`,
  };
}

function drawChallanLogo(pdf: jsPDF, x: number, y: number, logoDataUri: string) {
  try {
    if (logoDataUri === MAINETTI_COMPANY_LOGO_DATA_URI) {
      pdf.addImage(logoDataUri, 'PNG', x - 4.4, y - 3.6, 52, 11.7);
    } else {
      const fmt =
        logoDataUri.startsWith('data:image/jpeg') || logoDataUri.startsWith('data:image/jpg')
          ? 'JPEG'
          : 'PNG';
      const props = pdf.getImageProperties(logoDataUri);
      const { w, h } = fitPdfLogoBox(props.width, props.height, 46, 11.2);
      pdf.addImage(logoDataUri, fmt, x, y - 1.2 + (11.2 - h) / 2, w, h);
    }
  } catch {
    pdf.addImage(MAINETTI_COMPANY_LOGO_DATA_URI, 'PNG', x - 4.4, y - 3.6, 52, 11.7);
  }
}

function drawChallanHeaderAndParties(
  pdf: jsPDF,
  doc: OfficialChallanDocumentData,
  showMeasurementBar = true
) {
  // Left: Company logo & Dhanrai Dispatch address
  drawChallanLogo(pdf, 10, 9.8, doc.companyLogoDataUri);

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.text(doc.companyLegalName, 10, 22.0);

  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.7);
  pdf.text(doc.factoryAddressLine1, 10, 25.8);
  pdf.text(doc.factoryAddressLine2, 10, 29.3);
  pdf.text(doc.officePhone, 10, 32.8);

  // Right: Title & Clean Metadata Card
  const metaX = 128;
  const metaW = 72;
  if (doc.isDraftCopy) {
    pdf.setFillColor(180, 83, 9);
  } else {
    pdf.setFillColor(30, 41, 59);
  }
  pdf.roundedRect(metaX, 9.8, metaW, 6.8, 0.8, 0.8, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(doc.isDraftCopy ? 8.4 : 9.5);
  pdf.text(
    doc.isDraftCopy ? 'DELIVERY CHALLAN — DRAFT COPY' : 'DELIVERY CHALLAN/GATE PASS',
    metaX + metaW / 2,
    14.3,
    { align: 'center' }
  );

  const metaRows: [string, string, boolean][] = [
    ['DELIVERY DATE', doc.deliveryDateFormatted, false],
    ['PI-NUMBER', doc.piNumber, false],
    ['CHALLAN NUMBER', doc.challanNumber, true],
    ['RETAILER', doc.retailer, false],
    ['PRODUCTS', doc.productsCategory, false],
    ['NO OF DELIVERY', doc.noOfDelivery, false],
    ['DELIVERY VAN NO', doc.deliveryVanNo, false],
  ];

  const rowH = 4.3;
  const labelW = 31;
  const valW = metaW - labelW;
  let metaY = 17.5;

  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.2);
  for (const [label, value, highlight] of metaRows) {
    pdf.setFillColor(248, 250, 252);
    pdf.rect(metaX, metaY, labelW, rowH, 'FD');
    pdf.setFillColor(255, 255, 255);
    pdf.rect(metaX + labelW, metaY, valW, rowH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(5.4);
    pdf.setTextColor(71, 85, 105);
    pdf.text(label, metaX + 1.5, metaY + 3.0);

    pdf.setFont('helvetica', highlight ? 'bold' : 'normal');
    pdf.setFontSize(highlight ? 6.6 : 6.3);
    pdf.setTextColor(15, 23, 42);
    pdf.text(value, metaX + labelW + valW - 1.5, metaY + 3.0, { align: 'right' });

    metaY += rowH;
  }

  // 2-Column Party Block: Invoice To | Deliver To
  const partyY = 44.0;
  const gap = 3;
  const colW = (190 - gap) / 2;
  const headerH = 5.2;
  const bodyH = 14.5;

  const parties = [
    {
      title: 'INVOICE TO (COMPANY NAME & ADDRESS)',
      name: doc.invoiceToName,
      addr: doc.invoiceToAddress,
      x: 10,
    },
    {
      title: 'DELIVER TO (COMPANY NAME & ADDRESS)',
      name: doc.deliverToName,
      addr: doc.deliverToAddress,
      x: 10 + colW + gap,
    },
  ];

  for (const p of parties) {
    pdf.setFillColor(241, 245, 249);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(p.x, partyY, colW, headerH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.2);
    pdf.setTextColor(51, 65, 85);
    pdf.text(p.title, p.x + 2.2, partyY + 3.5);

    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(p.x, partyY + headerH, colW, bodyH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    pdf.setTextColor(15, 23, 42);
    pdf.text(p.name, p.x + 2.2, partyY + headerH + 4.2, { maxWidth: colW - 4.4 });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5.9);
    pdf.setTextColor(71, 85, 105);
    pdf.text(p.addr, p.x + 2.2, partyY + headerH + 8.0, { maxWidth: colW - 4.4 });
  }

  // Measurement strip right above table
  if (showMeasurementBar) {
    const measY = partyY + headerH + bodyH + 1.5;
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(203, 213, 225);
    pdf.rect(10, measY, 190, 4.8, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.0);
    pdf.setTextColor(51, 65, 85);
    pdf.text(`MEASUREMENT : ${doc.measurementUnit}`, 105, measY + 3.3, { align: 'center' });
  }
}

function drawChallanFooter(pdf: jsPDF, doc: OfficialChallanDocumentData, startY: number) {
  const boxW = 190;
  const boxH = 6.0;
  const boxX = 10;
  const boxY = startY;

  // 1. Dual-compartment Notes Card with rounded borders and subtle fill (Compact 50% height)
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.2);
  pdf.roundedRect(boxX, boxY, boxW, boxH, 1.0, 1.0, 'FD');

  // Center vertical divider
  pdf.setDrawColor(226, 232, 240);
  pdf.line(boxX + 105, boxY, boxX + 105, boxY + boxH);

  // Left side: Receipt Acknowledgement Note
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(4.7);
  pdf.setTextColor(15, 23, 42);
  pdf.text('RECEIPT NOTE:', boxX + 2.5, boxY + 2.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(4.1);
  pdf.setTextColor(51, 65, 85);
  pdf.text(doc.noteLeft, boxX + 2.5, boxY + 4.5, { maxWidth: 99 });

  // Right side: Goods Condition Certification
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(4.7);
  pdf.setTextColor(15, 23, 42);
  pdf.text('DECLARATION & CERTIFICATION:', boxX + 107.5, boxY + 2.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(4.1);
  pdf.setTextColor(51, 65, 85);
  pdf.text(doc.noteRight, boxX + 107.5, boxY + 4.5, { maxWidth: 80 });

  // 2. Symmetrical Signature Section
  const sigY = boxY + boxH + 23;
  const lineWidth = 70;
  const leftCenter = 55;
  const rightCenter = 155;

  pdf.setDrawColor(100, 116, 139);
  pdf.setLineWidth(0.35);

  // Left line: center 55, width 70 -> from 20 to 90
  pdf.line(leftCenter - lineWidth / 2, sigY, leftCenter + lineWidth / 2, sigY);
  // Right line: center 155, width 70 -> from 120 to 190
  pdf.line(rightCenter - lineWidth / 2, sigY, rightCenter + lineWidth / 2, sigY);

  // Left Labels
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.0);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.consigneeSignLabel, leftCenter, sigY + 4.0, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text('(Signature, Date & Company Chop / Seal)', leftCenter, sigY + 7.2, { align: 'center' });

  // Right Labels
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.0);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.authorisedSignLabel, rightCenter, sigY + 4.0, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text('Authorised Signatory', rightCenter, sigY + 7.2, { align: 'center' });
}

export function downloadDeliveryChallanPdf(
  challan: DeliveryChallan,
  state: ErpDatabaseState,
  copyMode?: ChallanCopyMode,
  includeAllPiLines = true
) {
  const doc = buildOfficialChallanDocument(challan, state, copyMode, includeAllPiLines);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const tableStartY = 71.5;
  const footerNeededHeight = 25;

  const bodyRows = doc.lines.map((line, idx) => {
    const baseRow: Array<
      | string
      | {
          content: string;
          rowSpan?: number;
          styles?: Record<string, unknown>;
        }
    > = [
      String(line.slNo),
      line.styleNo,
      line.modelProduct,
      line.description,
      line.orderQtyFormatted,
      line.deliveredQtyFormatted,
      line.deliveryQtyFormatted,
    ];

    if (doc.isSharedCartonMode) {
      if (idx === 0) {
        baseRow.push({
          content: doc.sharedCartonCountFormatted,
          rowSpan: doc.lines.length,
          styles: { halign: 'center', valign: 'middle', fontStyle: 'bold' },
        });
      } else {
        baseRow.push('');
      }
    } else {
      baseRow.push(line.pktBoxFormatted);
    }

    baseRow.push(line.balanceQtyFormatted);
    return baseRow;
  });

  autoTable(pdf, {
    startY: tableStartY,
    margin: { top: tableStartY, left: 10, right: 10, bottom: footerNeededHeight + 6 },
    theme: 'grid',
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 6.2,
      cellPadding: { top: 0.9, right: 1.2, bottom: 0.9, left: 1.2 },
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
      fontSize: 6.2,
      halign: 'center',
      valign: 'middle',
      lineColor: [30, 41, 59],
      lineWidth: 0.2,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 6.7,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 25, halign: 'left' },
      2: { cellWidth: 29, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: 47, halign: 'left' },
      4: { cellWidth: 16, halign: 'right' },
      5: { cellWidth: 17, halign: 'right' },
      6: { cellWidth: 17, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 14, halign: 'right' },
      8: { cellWidth: 16, halign: 'right' },
    },
    head: [
      [
        'SL NO',
        'STYLE NO',
        'MODEL/PRODUCT',
        'DESCRIPTION',
        'ORDER\nQTY',
        'DELIVERED\nQTY',
        'DELIVERY\nQTY',
        'PKT/BOX',
        'BALANCE\nQTY',
      ],
    ],
    body: bodyRows,
    foot: [
      [
        {
          content: 'TOTAL',
          colSpan: 4,
          styles: { halign: 'center', fontStyle: 'bold' },
        },
        {
          content: doc.totalOrderQtyFormatted,
          styles: { halign: 'right', fontStyle: 'bold' },
        },
        {
          content: doc.totalDeliveredQtyFormatted,
          styles: { halign: 'right', fontStyle: 'bold', textColor: [71, 85, 105] },
        },
        {
          content: doc.totalDeliveryQtyFormatted,
          styles: { halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] },
        },
        {
          content: doc.totalPktBoxFormatted,
          styles: { halign: 'right', fontStyle: 'bold', textColor: [6, 95, 70] },
        },
        {
          content: doc.totalBalanceQtyFormatted,
          styles: { halign: 'right', fontStyle: 'bold' },
        },
      ],
    ],
    didDrawPage: () => {
      drawChallanHeaderAndParties(pdf, doc, true);
    },
  });

  const finalY =
    (pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
    tableStartY;

  let footerY = finalY + 3.5;
  const pageHeight = pdf.internal.pageSize.getHeight();
  if (footerY + footerNeededHeight > pageHeight - 8) {
    pdf.addPage();
    drawChallanHeaderAndParties(pdf, doc, false);
    footerY = 66;
  }

  drawChallanFooter(pdf, doc, footerY);

  pdf.save(doc.suggestedFileName);
}
