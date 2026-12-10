import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { DeliveryChallan } from '../types/erp';
import { formatDate } from './calculations';
import { MAINETTI_COMPANY_LOGO_DATA_URI, fitPdfLogoBox } from './companyLogo';
import { hexToRgbTuple } from './themeEngine';

export type CollectionPriority = 'Urgent' | 'High' | 'Normal';

export interface ChallanCollectionPlan {
  plannedDate: string; // YYYY-MM-DD
  assignedTo: string;
  vehicleNo: string;
  contactPerson: string;
  priority: CollectionPriority;
  notes: string;
}

const PLAN_PREFIX = '[PLAN|';
const MAX_SQL_POD_REMARKS_LEN = 395;

function sanitizeToken(val: string, maxLen: number): string {
  return (val || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[|\]]/g, '/')
    .trim()
    .slice(0, maxLen);
}

export function parsePodRemarks(raw?: string): {
  plan: ChallanCollectionPlan | null;
  note: string;
} {
  const text = (raw || '').trim();
  if (!text) return { plan: null, note: '' };

  if (text.startsWith(PLAN_PREFIX)) {
    const closeIdx = text.indexOf(']');
    if (closeIdx > PLAN_PREFIX.length) {
      const inner = text.slice(PLAN_PREFIX.length, closeIdx);
      const parts = inner.split('|');
      const [plannedDate = '', assignedTo = '', vehicleNo = '', priorityRaw = 'Normal', contactPerson = '', notes = ''] =
        parts;
      const priority: CollectionPriority =
        priorityRaw === 'Urgent' || priorityRaw === 'High' || priorityRaw === 'Normal'
          ? priorityRaw
          : 'Normal';
      const remainingNote = text.slice(closeIdx + 1).trim();
      if (plannedDate || assignedTo) {
        return {
          plan: {
            plannedDate: plannedDate.trim(),
            assignedTo: assignedTo.trim(),
            vehicleNo: vehicleNo.trim(),
            contactPerson: contactPerson.trim(),
            priority,
            notes: notes.trim(),
          },
          note: remainingNote,
        };
      }
      return { plan: null, note: remainingNote };
    }
  }

  return { plan: null, note: text };
}

export function serializePodRemarks(
  plan: ChallanCollectionPlan | null,
  note: string
): string {
  const cleanNote = (note || '').replace(/[\r\n]+/g, ' ').trim();
  if (!plan || (!plan.plannedDate && !plan.assignedTo)) {
    return cleanNote.slice(0, MAX_SQL_POD_REMARKS_LEN);
  }

  const pDate = sanitizeToken(plan.plannedDate, 16);
  const pAssigned = sanitizeToken(plan.assignedTo, 55);
  const pVehicle = sanitizeToken(plan.vehicleNo, 35);
  const pPriority: CollectionPriority =
    plan.priority === 'Urgent' || plan.priority === 'High' || plan.priority === 'Normal'
      ? plan.priority
      : 'Normal';
  const pContact = sanitizeToken(plan.contactPerson, 55);
  const pNotes = sanitizeToken(plan.notes, 90);

  const header = `[PLAN|${pDate}|${pAssigned}|${pVehicle}|${pPriority}|${pContact}|${pNotes}]`;
  if (!cleanNote) {
    return header.slice(0, MAX_SQL_POD_REMARKS_LEN);
  }
  const availableForNote = Math.max(0, MAX_SQL_POD_REMARKS_LEN - header.length - 1);
  if (availableForNote === 0) return header.slice(0, MAX_SQL_POD_REMARKS_LEN);
  return `${header} ${cleanNote.slice(0, availableForNote)}`.trim();
}

export function isChallanReceived(challan: DeliveryChallan): boolean {
  return challan.podStatus === 'Delivered (POD Confirmed)';
}

export function isChallanReturned(challan: DeliveryChallan): boolean {
  return challan.podStatus === 'Returned';
}

export function isChallanPendingReceiving(challan: DeliveryChallan): boolean {
  if (challan.podStatus === 'Draft') return false;
  return !isChallanReceived(challan) && !isChallanReturned(challan);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTomorrowIsoDate(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoToUtcMidday(dateStr?: string): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  return Date.UTC(y, m, d, 12, 0, 0);
}

export function getPendingAgeDays(deliveryDate: string, referenceIso?: string): number {
  const startMs = parseIsoToUtcMidday(deliveryDate);
  const endMs = parseIsoToUtcMidday(referenceIso || getTodayIsoDate());
  if (startMs === null || endMs === null) return 0;
  return Math.max(0, Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24)));
}

export function exportChallanStatusExcel(
  challans: DeliveryChallan[],
  filePrefix = 'Challan_Status'
): void {
  const todayIso = getTodayIsoDate();

  const buildRow = (c: DeliveryChallan) => {
    const { plan, note } = parsePodRemarks(c.podRemarks);
    const received = isChallanReceived(c);
    const returned = isChallanReturned(c);
    const pending = isChallanPendingReceiving(c);
    const ageDays = pending ? getPendingAgeDays(c.deliveryDate, todayIso) : 0;

    return {
      'Delivery Date': formatDate(c.deliveryDate),
      'Challan No': c.challanNo,
      'Gate Pass No': c.gatePassNo || '',
      'PI Number': c.piNumber,
      Customer: c.customerName,
      'Delivery Address': c.customerDeliveryAddress || '',
      'Buyer / Retailer': c.retailer,
      'Dispatch Qty (Pcs)': c.totalDispatchQty,
      Cartons: c.cartonCount,
      'Value (USD)': Number(c.totalValueUsd.toFixed(2)),
      'Dispatch Vehicle': c.vehicleNo || '',
      'Dispatch Driver': c.driverName || '',
      'Receiving Status': received
        ? 'Received (POD Confirmed)'
        : returned
        ? 'Returned'
        : 'Pending Receiving',
      'Pending Days': pending ? ageDays : 0,
      'Received Date': received ? formatDate(c.podDate, '—') : '—',
      'Received By': received ? c.podReceivedBy || '—' : '—',
      'Receiving Remarks': note || '',
      'Collection Plan Status': pending
        ? plan
          ? 'Planned'
          : 'Not Planned'
        : received
        ? 'Completed'
        : 'Closed',
      'Planned Collection Date': plan?.plannedDate ? formatDate(plan.plannedDate) : '—',
      'Assigned Collector': plan?.assignedTo || '—',
      'Collection Vehicle': plan?.vehicleNo || '—',
      'Collection Priority': plan?.priority || '—',
      'Customer Contact': plan?.contactPerson || '—',
      'Collection Plan Notes': plan?.notes || '',
    };
  };

  const allRows = challans.map(buildRow);
  const pendingRows = challans.filter(isChallanPendingReceiving).map(buildRow);
  const plannedRows = challans
    .filter((c) => isChallanPendingReceiving(c) && Boolean(parsePodRemarks(c.podRemarks).plan))
    .sort((a, b) => {
      const pa = parsePodRemarks(a.podRemarks).plan?.plannedDate || '9999-12-31';
      const pb = parsePodRemarks(b.podRemarks).plan?.plannedDate || '9999-12-31';
      return pa.localeCompare(pb) || a.customerName.localeCompare(b.customerName);
    })
    .map(buildRow);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allRows), 'Challan Status');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      pendingRows.length > 0 ? pendingRows : [{ Info: 'No pending challans' }]
    ),
    'Pending Receiving'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      plannedRows.length > 0 ? plannedRows : [{ Info: 'No active collection plans' }]
    ),
    'Collection Plan'
  );

  XLSX.writeFile(wb, `${filePrefix}_${formatDate(todayIso)}.xlsx`);
}

export function exportChallanStatusCsv(
  challans: DeliveryChallan[],
  filePrefix = 'Challan_Status'
): void {
  const todayIso = getTodayIsoDate();
  const headers = [
    'Delivery Date',
    'Challan No',
    'Gate Pass No',
    'PI Number',
    'Customer',
    'Delivery Address',
    'Buyer',
    'Dispatch Qty',
    'Cartons',
    'Value (USD)',
    'Receiving Status',
    'Pending Days',
    'Received Date',
    'Received By',
    'Planned Collection Date',
    'Assigned Collector',
    'Collection Vehicle',
    'Priority',
    'Customer Contact',
    'Collection Notes',
  ];

  const escapeCsv = (v: string | number) => {
    const s = String(v ?? '');
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [
    headers.map(escapeCsv).join(','),
    ...challans.map((c) => {
      const { plan } = parsePodRemarks(c.podRemarks);
      const received = isChallanReceived(c);
      const returned = isChallanReturned(c);
      const pending = isChallanPendingReceiving(c);
      const ageDays = pending ? getPendingAgeDays(c.deliveryDate, todayIso) : 0;
      return [
        formatDate(c.deliveryDate),
        c.challanNo,
        c.gatePassNo || '',
        c.piNumber,
        c.customerName,
        c.customerDeliveryAddress || '',
        c.retailer,
        c.totalDispatchQty,
        c.cartonCount,
        c.totalValueUsd.toFixed(2),
        received ? 'Received' : returned ? 'Returned' : 'Pending Receiving',
        pending ? ageDays : 0,
        received ? formatDate(c.podDate, '') : '',
        received ? c.podReceivedBy || '' : '',
        plan?.plannedDate ? formatDate(plan.plannedDate) : '',
        plan?.assignedTo || '',
        plan?.vehicleNo || '',
        plan?.priority || '',
        plan?.contactPerson || '',
        plan?.notes || '',
      ]
        .map(escapeCsv)
        .join(',');
    }),
  ];

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filePrefix}_${formatDate(todayIso)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildPendingChallanEmailSubject(
  challans: DeliveryChallan[],
  todayIso: string = getTodayIsoDate()
): string {
  if (challans.length === 1) {
    const c = challans[0];
    const age = getPendingAgeDays(c.deliveryDate, todayIso);
    return `Pending Challan Receiving: ${c.challanNo} (${c.customerName}) - ${age} day${age === 1 ? '' : 's'} pending`;
  }
  return `Pending Challan Receiving List (${challans.length} Challans) - ${formatDate(todayIso)}`;
}

function padCell(text: string, width: number, align: 'left' | 'right' = 'left'): string {
  const clean = (text || '').replace(/[\r\n]+/g, ' ').trim();
  const truncated =
    clean.length > width ? `${clean.slice(0, Math.max(1, width - 1))}…` : clean;
  return align === 'right'
    ? truncated.padStart(width, ' ')
    : truncated.padEnd(width, ' ');
}

function escapeHtml(val: string): string {
  return (val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPendingChallanShareText(params: {
  challans: DeliveryChallan[];
  companyName: string;
  title?: string;
  todayIso?: string;
}): string {
  const { challans, companyName, title, todayIso = getTodayIsoDate() } = params;
  const isSingle = challans.length === 1;
  const heading =
    title || (isSingle ? 'PENDING CHALLAN RECEIVING STATUS' : 'PENDING CHALLAN RECEIVING LIST');

  const rows = challans.map((c, idx) => {
    const ageDays = getPendingAgeDays(c.deliveryDate, todayIso);
    const { plan } = parsePodRemarks(c.podRemarks);
    return {
      sl: String(idx + 1),
      delDate: formatDate(c.deliveryDate),
      challanNo: c.challanNo || '—',
      piNo: c.piNumber || '—',
      customer: c.customerName || '—',
      buyer: c.retailer || '—',
      qty: c.totalDispatchQty.toLocaleString('en-US'),
      pending: ageDays === 0 ? 'Today' : `${ageDays}d`,
      planInfo: plan?.plannedDate
        ? `${formatDate(plan.plannedDate)}${plan.assignedTo ? ` (${plan.assignedTo})` : ''}`
        : 'Not Planned',
    };
  });

  const cols: Array<{
    key: keyof (typeof rows)[number];
    label: string;
    maxW: number;
    align?: 'left' | 'right';
  }> = [
    { key: 'sl', label: 'SL', maxW: 3, align: 'right' },
    { key: 'delDate', label: 'Del. Date', maxW: 10 },
    { key: 'challanNo', label: 'Challan No', maxW: 16 },
    { key: 'piNo', label: 'PI No', maxW: 14 },
    { key: 'customer', label: 'Customer', maxW: 20 },
    { key: 'buyer', label: 'Buyer', maxW: 12 },
    { key: 'qty', label: 'Qty', maxW: 9, align: 'right' },
    { key: 'pending', label: 'Pending', maxW: 7, align: 'right' },
    { key: 'planInfo', label: 'Collection Plan', maxW: 22 },
  ];

  const widths = cols.map((col) => {
    const maxData = rows.reduce((m, r) => Math.max(m, r[col.key].length), col.label.length);
    return Math.min(col.maxW, Math.max(col.label.length, maxData));
  });

  const headerLine = cols
    .map((col, i) => padCell(col.label, widths[i], col.align))
    .join(' | ');
  const sepLine = widths.map((w) => '-'.repeat(w)).join('-+-');
  const bodyLines = rows.map((r) =>
    cols.map((col, i) => padCell(r[col.key], widths[i], col.align)).join(' | ')
  );

  const totalQty = challans.reduce((s, c) => s + c.totalDispatchQty, 0);
  const totalCartons = challans.reduce((s, c) => s + c.cartonCount, 0);

  return [
    `*${companyName}*`,
    `*${heading}*`,
    `Report Date: ${formatDate(todayIso)} | Total Pending: ${challans.length} Challan${challans.length === 1 ? '' : 's'} | Qty: ${totalQty.toLocaleString('en-US')} Pcs (${totalCartons} Box)`,
    '```',
    headerLine,
    sepLine,
    ...bodyLines,
    '```',
    'Please collect the signed receiving challan copy and submit to Store/Accounts.',
  ].join('\n');
}

export function buildPendingChallanHtmlTable(params: {
  challans: DeliveryChallan[];
  companyName: string;
  title?: string;
  todayIso?: string;
}): string {
  const { challans, companyName, title, todayIso = getTodayIsoDate() } = params;
  const heading =
    title ||
    (challans.length === 1
      ? 'PENDING CHALLAN RECEIVING STATUS'
      : 'PENDING CHALLAN RECEIVING LIST');
  const totalQty = challans.reduce((s, c) => s + c.totalDispatchQty, 0);
  const totalCartons = challans.reduce((s, c) => s + c.cartonCount, 0);

  const rowsHtml = challans
    .map((c, idx) => {
      const ageDays = getPendingAgeDays(c.deliveryDate, todayIso);
      const { plan } = parsePodRemarks(c.podRemarks);
      const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      const pendingColor =
        ageDays >= 7 ? '#DC2626' : ageDays >= 3 ? '#D97706' : '#1D4ED8';
      const pendingBg =
        ageDays >= 7 ? '#FEE2E2' : ageDays >= 3 ? '#FEF3C7' : '#EFF6FF';
      const pendingLabel =
        ageDays === 0 ? 'Today (0d)' : `${ageDays} day${ageDays === 1 ? '' : 's'}`;
      const planLabel = plan?.plannedDate
        ? `${formatDate(plan.plannedDate)}${plan.assignedTo ? ` — ${plan.assignedTo}` : ''}${
            plan.vehicleNo ? ` (${plan.vehicleNo})` : ''
          }`
        : 'Not Planned';

      return `<tr style="background:${bg};">
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;font-family:monospace;">${idx + 1}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;white-space:nowrap;font-family:monospace;">${escapeHtml(formatDate(c.deliveryDate))}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;white-space:nowrap;font-family:monospace;font-weight:700;color:#0F172A;">${escapeHtml(c.challanNo)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;white-space:nowrap;font-family:monospace;color:#1D4ED8;font-weight:600;">${escapeHtml(c.piNumber)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;font-weight:600;color:#0F172A;">${escapeHtml(c.customerName)}${
          c.customerDeliveryAddress
            ? `<div style="font-size:10px;font-weight:400;color:#64748B;">${escapeHtml(c.customerDeliveryAddress)}</div>`
            : ''
        }</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;white-space:nowrap;">${escapeHtml(c.retailer)}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;white-space:nowrap;font-family:monospace;font-weight:600;">${c.totalDispatchQty.toLocaleString('en-US')}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;font-family:monospace;">${c.cartonCount}</td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;white-space:nowrap;">
          <span style="display:inline-block;padding:2px 7px;border-radius:4px;background:${pendingBg};color:${pendingColor};font-weight:700;font-family:monospace;font-size:11px;">${escapeHtml(pendingLabel)}</span>
        </td>
        <td style="border:1px solid #CBD5E1;padding:6px 8px;font-size:11px;color:#334155;">${escapeHtml(planLabel)}</td>
      </tr>`;
    })
    .join('');

  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#0F172A;font-size:12px;">
    <div style="margin-bottom:8px;">
      <div style="font-size:14px;font-weight:700;color:#0F172A;">${escapeHtml(companyName)}</div>
      <div style="font-size:12px;font-weight:700;color:#1D4ED8;margin-top:2px;">${escapeHtml(heading)}</div>
      <div style="font-size:11px;color:#475569;margin-top:2px;">Report Date: <strong>${escapeHtml(formatDate(todayIso))}</strong> &nbsp;|&nbsp; Total Pending: <strong>${challans.length} Challan${challans.length === 1 ? '' : 's'}</strong> &nbsp;|&nbsp; Total Qty: <strong>${totalQty.toLocaleString('en-US')} Pcs (${totalCartons} Box)</strong></div>
    </div>
    <table style="border-collapse:collapse;width:100%;font-size:11px;">
      <thead>
        <tr style="background:#0F172A;color:#FFFFFF;">
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:center;">SL</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:left;">Delivery Date</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:left;">Challan No</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:left;">PI No</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:left;">Customer &amp; Address</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:left;">Buyer</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:right;">Qty (Pcs)</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:center;">Box</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:center;">Pending Days</th>
          <th style="border:1px solid #0F172A;padding:7px 8px;text-align:left;">Collection Plan</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr style="background:#F1F5F9;font-weight:700;">
          <td colspan="6" style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;">TOTAL (${challans.length} Pending Challan${challans.length === 1 ? '' : 's'})</td>
          <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:right;font-family:monospace;">${totalQty.toLocaleString('en-US')}</td>
          <td style="border:1px solid #CBD5E1;padding:6px 8px;text-align:center;font-family:monospace;">${totalCartons}</td>
          <td colspan="2" style="border:1px solid #CBD5E1;padding:6px 8px;color:#475569;font-weight:500;">Please collect signed receiving copies</td>
        </tr>
      </tfoot>
    </table>
  </div>`;
}

export async function renderPendingChallanTablePngBlob(params: {
  challans: DeliveryChallan[];
  companyName: string;
  companyLogoDataUri?: string;
  accentColor?: string;
  title?: string;
  todayIso?: string;
}): Promise<Blob> {
  const {
    challans,
    companyName,
    companyLogoDataUri,
    accentColor = '#9E1B32',
    title,
    todayIso = getTodayIsoDate(),
  } = params;
  const heading =
    title ||
    (challans.length === 1
      ? 'PENDING CHALLAN RECEIVING STATUS'
      : 'PENDING CHALLAN RECEIVING LIST');

  const cols = [
    { label: 'SL', width: 42, align: 'center' as const },
    { label: 'Delivery Date', width: 102, align: 'left' as const },
    { label: 'Challan No', width: 138, align: 'left' as const },
    { label: 'PI No', width: 122, align: 'left' as const },
    { label: 'Customer', width: 225, align: 'left' as const },
    { label: 'Buyer', width: 112, align: 'left' as const },
    { label: 'Qty (Pcs)', width: 88, align: 'right' as const },
    { label: 'Box', width: 52, align: 'center' as const },
    { label: 'Pending Days', width: 108, align: 'center' as const },
    { label: 'Collection Plan', width: 185, align: 'left' as const },
  ];

  const padX = 24;
  const padTop = 22;
  const headerBlockH = 74;
  const tableHeaderH = 34;
  const rowH = 34;
  const footerH = 34;
  const bottomNoteH = 30;

  const tableW = cols.reduce((s, c) => s + c.width, 0);
  const canvasW = tableW + padX * 2;
  const canvasH =
    padTop + headerBlockH + tableHeaderH + challans.length * rowH + footerH + bottomNoteH + 16;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW * dpr;
  canvas.height = canvasH * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context not available');

  ctx.scale(dpr, dpr);

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Top accent bar
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, canvasW, 5);

  const totalQty = challans.reduce((s, c) => s + c.totalDispatchQty, 0);
  const totalCartons = challans.reduce((s, c) => s + c.cartonCount, 0);

  // Company Logo on left
  let titleStartX = padX;
  const activeLogoUri = companyLogoDataUri || MAINETTI_COMPANY_LOGO_DATA_URI;
  if (activeLogoUri) {
    try {
      const logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Logo load failed'));
        img.src = activeLogoUri;
      });
      const { w, h } = fitPdfLogoBox(logoImg.naturalWidth, logoImg.naturalHeight, 150, 52);
      ctx.drawImage(logoImg, padX, padTop + Math.max(0, (54 - h) / 2), w, h);
      titleStartX = padX + w + 18;
    } catch {
      titleStartX = padX;
    }
  }

  // Title block
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 17px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(companyName, titleStartX, padTop);

  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 13px Arial, sans-serif';
  ctx.fillText(heading, titleStartX, padTop + 23);

  ctx.fillStyle = '#475569';
  ctx.font = '500 11.5px Arial, sans-serif';
  ctx.fillText(
    `Report Date: ${formatDate(todayIso)}   |   Pending Challans: ${challans.length}   |   Total Qty: ${totalQty.toLocaleString('en-US')} Pcs (${totalCartons} Box)`,
    titleStartX,
    padTop + 43
  );

  const fitText = (text: string, maxPx: number): string => {
    const clean = (text || '').replace(/[\r\n]+/g, ' ').trim();
    if (ctx.measureText(clean).width <= maxPx) return clean;
    let t = clean;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxPx) {
      t = t.slice(0, -1);
    }
    return `${t}…`;
  };

  let y = padTop + headerBlockH;

  // Table header background
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(padX, y, tableW, tableHeaderH);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 11.5px Arial, sans-serif';
  ctx.textBaseline = 'middle';

  let x = padX;
  cols.forEach((col) => {
    const tx =
      col.align === 'right'
        ? x + col.width - 8
        : col.align === 'center'
        ? x + col.width / 2
        : x + 8;
    ctx.textAlign = col.align;
    ctx.fillText(col.label, tx, y + tableHeaderH / 2);
    x += col.width;
  });

  y += tableHeaderH;

  // Table rows
  challans.forEach((c, idx) => {
    const ageDays = getPendingAgeDays(c.deliveryDate, todayIso);
    const { plan } = parsePodRemarks(c.podRemarks);
    const pendingLabel =
      ageDays === 0 ? 'Today (0d)' : `${ageDays} day${ageDays === 1 ? '' : 's'}`;
    const planLabel = plan?.plannedDate
      ? `${formatDate(plan.plannedDate)}${plan.assignedTo ? ` · ${plan.assignedTo}` : ''}`
      : 'Not Planned';

    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.fillRect(padX, y, tableW, rowH);

    // Row border
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, y, tableW, rowH);

    const values = [
      String(idx + 1),
      formatDate(c.deliveryDate),
      c.challanNo,
      c.piNumber,
      c.customerName,
      c.retailer,
      c.totalDispatchQty.toLocaleString('en-US'),
      String(c.cartonCount),
      pendingLabel,
      planLabel,
    ];

    x = padX;
    cols.forEach((col, cIdx) => {
      if (cIdx > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + rowH);
        ctx.strokeStyle = '#E2E8F0';
        ctx.stroke();
      }

      if (cIdx === 8) {
        // Pending Days colored badge
        const badgeBg =
          ageDays >= 7 ? '#FEE2E2' : ageDays >= 3 ? '#FEF3C7' : '#EFF6FF';
        const badgeFg =
          ageDays >= 7 ? '#DC2626' : ageDays >= 3 ? '#B45309' : '#1D4ED8';
        const bw = col.width - 18;
        const bh = 21;
        const bx = x + 9;
        const by = y + (rowH - bh) / 2;
        ctx.fillStyle = badgeBg;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = badgeFg;
        ctx.font = '700 11px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(values[cIdx], x + col.width / 2, y + rowH / 2);
      } else {
        ctx.fillStyle =
          cIdx === 2
            ? '#0F172A'
            : cIdx === 3
            ? '#1D4ED8'
            : cIdx === 9 && planLabel === 'Not Planned'
            ? '#94A3B8'
            : '#1E293B';
        ctx.font =
          cIdx === 2 || cIdx === 3 || cIdx === 6
            ? '700 11.5px Arial, sans-serif'
            : '500 11.5px Arial, sans-serif';
        ctx.textAlign = col.align;
        const tx =
          col.align === 'right'
            ? x + col.width - 8
            : col.align === 'center'
            ? x + col.width / 2
            : x + 8;
        ctx.fillText(fitText(values[cIdx], col.width - 16), tx, y + rowH / 2);
      }

      x += col.width;
    });

    y += rowH;
  });

  // Footer total row
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(padX, y, tableW, footerH);
  ctx.strokeStyle = '#CBD5E1';
  ctx.strokeRect(padX, y, tableW, footerH);

  const leftColsW = cols.slice(0, 6).reduce((s, c) => s + c.width, 0);
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 11.5px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    `TOTAL (${challans.length} Pending Challan${challans.length === 1 ? '' : 's'})`,
    padX + leftColsW - 8,
    y + footerH / 2
  );
  ctx.fillText(
    totalQty.toLocaleString('en-US'),
    padX + leftColsW + cols[6].width - 8,
    y + footerH / 2
  );
  ctx.textAlign = 'center';
  ctx.fillText(
    String(totalCartons),
    padX + leftColsW + cols[6].width + cols[7].width / 2,
    y + footerH / 2
  );

  y += footerH + 14;
  ctx.fillStyle = '#64748B';
  ctx.font = '500 11px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    'Please collect the signed customer receiving challan copy and submit to Store / Accounts.',
    padX,
    y
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate PNG image'));
    }, 'image/png');
  });
}

export function normalizeWhatsAppPhone(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Bangladesh local 11-digit mobile numbers (01XXXXXXXXX -> 8801XXXXXXXXX)
  if (digits.length === 11 && digits.startsWith('01')) {
    return `88${digits}`;
  }
  return digits;
}

export function buildWhatsAppShareUrl(phone: string, text: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildMailtoShareUrl(email: string, subject: string, body: string): string {
  const cleanEmail = (email || '').trim();
  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
}

export function downloadChallanListPdf(params: {
  challans: DeliveryChallan[];
  companyName: string;
  companyAddress?: string;
  companyLogoDataUri?: string;
  accentColor?: string;
  preparedBy?: string;
  title?: string;
  todayIso?: string;
  filePrefix?: string;
}): void {
  const {
    challans,
    companyName,
    companyAddress = '',
    companyLogoDataUri,
    accentColor = '#9E1B32',
    preparedBy = '',
    title,
    todayIso = getTodayIsoDate(),
    filePrefix = 'Pending_Challan_List',
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 11;

  const heading =
    title ||
    (challans.length === 1
      ? 'PENDING CHALLAN RECEIVING STATUS'
      : 'PENDING CHALLAN RECEIVING LIST');

  const totalQty = challans.reduce((s, c) => s + c.totalDispatchQty, 0);
  const totalCartons = challans.reduce((s, c) => s + c.cartonCount, 0);
  const pendingCount = challans.filter(isChallanPendingReceiving).length;

  // Top brand accent bar
  const [ar, ag, ab] = hexToRgbTuple(accentColor);
  doc.setFillColor(ar, ag, ab);
  doc.rect(0, 0, pageWidth, 3.2, 'F');

  // Optional logo
  const logoUri = companyLogoDataUri || MAINETTI_COMPANY_LOGO_DATA_URI;
  let textStartX = marginX;
  if (logoUri) {
    try {
      const fmt = logoUri.includes('image/jpeg') || logoUri.includes('image/jpg') ? 'JPEG' : 'PNG';
      const props = doc.getImageProperties(logoUri);
      const { w, h } = fitPdfLogoBox(props.width, props.height, 40, 12);
      doc.addImage(logoUri, fmt, marginX, 6.2 + (12 - h) / 2, w, h);
      textStartX = marginX + w + 4;
    } catch {
      textStartX = marginX;
    }
  }

  // Company & Report Title
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(companyName, textStartX, 10.5);

  if (companyAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(companyAddress.slice(0, 110), textStartX, 14.8);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(29, 78, 216);
  doc.text(heading.toUpperCase(), textStartX, 19.8);

  // Right metadata block
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const rightX = pageWidth - marginX;
  doc.text(`Report Date: ${formatDate(todayIso)}`, rightX, 10.2, { align: 'right' });
  doc.text(
    `Challans: ${challans.length} (${pendingCount} Pending)  |  Qty: ${totalQty.toLocaleString('en-US')} Pcs (${totalCartons} Box)`,
    rightX,
    14.8,
    { align: 'right' }
  );
  if (preparedBy) {
    doc.text(`Prepared By: ${preparedBy}`, rightX, 19.4, { align: 'right' });
  }

  // Divider line
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(marginX, 22.5, pageWidth - marginX, 22.5);

  // Prepare table body & status metadata for color-coding
  const rowMeta: Array<{ ageDays: number; received: boolean; returned: boolean }> = [];

  const body = challans.map((c, idx) => {
    const received = isChallanReceived(c);
    const returned = isChallanReturned(c);
    const pending = isChallanPendingReceiving(c);
    const ageDays = pending ? getPendingAgeDays(c.deliveryDate, todayIso) : 0;
    const { plan, note } = parsePodRemarks(c.podRemarks);

    rowMeta.push({ ageDays, received, returned });

    const challanCell = c.gatePassNo ? `${c.challanNo}\nGP: ${c.gatePassNo}` : c.challanNo;
    const customerCell = c.customerDeliveryAddress
      ? `${c.customerName}\n${c.customerDeliveryAddress}`
      : c.customerName;

    const statusCell = received
      ? 'Received (POD)'
      : returned
      ? 'Returned'
      : ageDays === 0
      ? 'Today (0d Pending)'
      : `${ageDays} day${ageDays === 1 ? '' : 's'} pending`;

    const planOrReceivedCell = received
      ? `${formatDate(c.podDate, '—')}${c.podReceivedBy ? `\nBy: ${c.podReceivedBy}` : ''}${
          note ? `\n${note}` : ''
        }`
      : returned
      ? note || 'Returned to store'
      : plan?.plannedDate
      ? `${formatDate(plan.plannedDate)} (${plan.priority})${
          plan.assignedTo ? `\nCollector: ${plan.assignedTo}` : ''
        }${plan.vehicleNo ? ` · ${plan.vehicleNo}` : ''}${
          plan.notes ? `\n${plan.notes}` : ''
        }`
      : 'Not Planned Yet';

    return [
      String(idx + 1),
      formatDate(c.deliveryDate),
      challanCell,
      c.piNumber,
      customerCell,
      c.retailer,
      c.totalDispatchQty.toLocaleString('en-US'),
      String(c.cartonCount),
      statusCell,
      planOrReceivedCell,
    ];
  });

  autoTable(doc, {
    startY: 25,
    margin: { left: marginX, right: marginX, bottom: 20 },
    head: [
      [
        'SL',
        'Delivery Date',
        'Challan / GP',
        'PI No',
        'Customer & Delivery Address',
        'Buyer',
        'Qty (Pcs)',
        'Box',
        'Pending Days',
        'Collection Plan / POD Info',
      ],
    ],
    body,
    foot: [
      [
        '',
        '',
        '',
        '',
        `TOTAL (${challans.length} Challan${challans.length === 1 ? '' : 's'})`,
        '',
        totalQty.toLocaleString('en-US'),
        String(totalCartons),
        pendingCount > 0 ? `${pendingCount} Pending` : 'All Clear',
        'Please collect signed receiving copies',
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'left',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 31, fontStyle: 'bold' },
      3: { cellWidth: 27, textColor: [29, 78, 216], fontStyle: 'bold' },
      4: { cellWidth: 56 },
      5: { cellWidth: 24 },
      6: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 12, halign: 'center' },
      8: { cellWidth: 26, halign: 'center', fontStyle: 'bold' },
      9: { cellWidth: 47 },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 8) {
        const meta = rowMeta[hookData.row.index];
        if (!meta) return;
        if (meta.received) {
          hookData.cell.styles.textColor = [5, 150, 105];
          hookData.cell.styles.fillColor = [236, 253, 245];
        } else if (meta.returned) {
          hookData.cell.styles.textColor = [71, 85, 105];
        } else if (meta.ageDays >= 7) {
          hookData.cell.styles.textColor = [220, 38, 38];
          hookData.cell.styles.fillColor = [254, 226, 226];
        } else if (meta.ageDays >= 3) {
          hookData.cell.styles.textColor = [180, 83, 9];
          hookData.cell.styles.fillColor = [254, 243, 199];
        } else {
          hookData.cell.styles.textColor = [29, 78, 216];
          hookData.cell.styles.fillColor = [239, 246, 255];
        }
      }
      if (hookData.section === 'foot') {
        if (hookData.column.index === 4) hookData.cell.styles.halign = 'right';
        if (hookData.column.index === 6) hookData.cell.styles.halign = 'right';
        if (hookData.column.index === 7) hookData.cell.styles.halign = 'center';
        if (hookData.column.index === 8) hookData.cell.styles.halign = 'center';
      }
    },
  });

  // Page numbers & signature footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${companyName} — Challan Status & Collection Report (${formatDate(todayIso)})`,
      marginX,
      pageHeight - 7
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 7, {
      align: 'right',
    });
  }

  doc.save(`${filePrefix}_${formatDate(todayIso)}.pdf`);
}



