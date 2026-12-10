import { AuditLogEntry, DeliveryChallan } from '../types/erp';
import { formatDate, formatDateTime, formatNumber } from './calculations';
import { HistoryEventTone, HistoryMatrixEvent } from '../components/history/ChangeHistoryMatrixTable';

export interface ChallanFieldChange {
  field: string;
  oldValue: string;
  newValue: string;
  highlight?: boolean;
}

export interface EncodedChallanAuditPayload {
  challanId: string;
  challanNo: string;
  actionLabel: string;
  tone: HistoryEventTone;
  note?: string;
  changes: ChallanFieldChange[];
}

const CHALLAN_AUDIT_MARKER = 'CHALLAN_AUDIT_JSON:';

export function isDraftChallan(challan: Pick<DeliveryChallan, 'podStatus'>): boolean {
  return challan.podStatus === 'Draft';
}

export function getChallanTotalPacketQty(challan: Pick<DeliveryChallan, 'lines' | 'totalPacketQty'>): number {
  const lineSum = (challan.lines || []).reduce((s, l) => s + Math.max(0, Number(l.packetQty) || 0), 0);
  if (lineSum > 0) return lineSum;
  return Math.max(0, Number(challan.totalPacketQty) || 0);
}

export function encodeChallanAuditDetails(payload: EncodedChallanAuditPayload): string {
  return `${CHALLAN_AUDIT_MARKER}${JSON.stringify(payload)}`;
}

export function parseChallanAuditDetails(details?: string): EncodedChallanAuditPayload | null {
  if (!details || !details.startsWith(CHALLAN_AUDIT_MARKER)) return null;
  try {
    const raw = details.slice(CHALLAN_AUDIT_MARKER.length);
    const parsed = JSON.parse(raw) as EncodedChallanAuditPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      challanId: String(parsed.challanId || ''),
      challanNo: String(parsed.challanNo || ''),
      actionLabel: String(parsed.actionLabel || 'Updated'),
      tone: parsed.tone || 'indigo',
      note: parsed.note,
      changes: Array.isArray(parsed.changes) ? parsed.changes : [],
    };
  } catch {
    return null;
  }
}

export function computeDeliveryChallanDiff(
  prev: DeliveryChallan,
  next: DeliveryChallan
): ChallanFieldChange[] {
  const changes: ChallanFieldChange[] = [];

  const prevStage = isDraftChallan(prev) ? 'Draft' : 'Finalized';
  const nextStage = isDraftChallan(next) ? 'Draft' : 'Finalized';
  if (prevStage !== nextStage) {
    changes.push({
      field: 'Challan Stage',
      oldValue: prevStage,
      newValue: nextStage,
      highlight: true,
    });
  }

  if (prev.challanNo !== next.challanNo) {
    changes.push({
      field: 'Challan No',
      oldValue: prev.challanNo,
      newValue: next.challanNo,
      highlight: true,
    });
  }

  if (prev.deliveryDate !== next.deliveryDate) {
    changes.push({
      field: 'Delivery Date',
      oldValue: formatDate(prev.deliveryDate),
      newValue: formatDate(next.deliveryDate),
    });
  }

  if ((prev.vehicleNo || '').toUpperCase() !== (next.vehicleNo || '').toUpperCase()) {
    changes.push({
      field: 'Vehicle / Van No',
      oldValue: prev.vehicleNo || '—',
      newValue: next.vehicleNo || '—',
    });
  }

  if ((prev.driverName || '') !== (next.driverName || '')) {
    changes.push({
      field: 'Driver Name',
      oldValue: prev.driverName || '—',
      newValue: next.driverName || '—',
    });
  }

  if ((prev.remarks || '') !== (next.remarks || '')) {
    changes.push({
      field: 'Remarks',
      oldValue: prev.remarks || '—',
      newValue: next.remarks || '—',
    });
  }

  if (prev.totalDispatchQty !== next.totalDispatchQty) {
    changes.push({
      field: 'Total Dispatch Qty',
      oldValue: `${formatNumber(prev.totalDispatchQty)} Pcs`,
      newValue: `${formatNumber(next.totalDispatchQty)} Pcs`,
      highlight: true,
    });
  }

  const prevPkts = getChallanTotalPacketQty(prev);
  const nextPkts = getChallanTotalPacketQty(next);
  if (prevPkts !== nextPkts) {
    changes.push({
      field: 'Total Packet Qty',
      oldValue: `${formatNumber(prevPkts)} Pkts`,
      newValue: `${formatNumber(nextPkts)} Pkts`,
      highlight: true,
    });
  }

  const prevCartons = Math.max(0, Number(prev.cartonCount) || 0);
  const nextCartons = Math.max(0, Number(next.cartonCount) || 0);
  if (prevCartons !== nextCartons) {
    changes.push({
      field: 'Total Carton / Box',
      oldValue: `${formatNumber(prevCartons)} Box`,
      newValue: `${formatNumber(nextCartons)} Box`,
      highlight: true,
    });
  }

  const prevLineMap = new Map(
    prev.lines.map((l) => [l.piLineId || l.productCodeErp, l])
  );
  const nextLineMap = new Map(
    next.lines.map((l) => [l.piLineId || l.productCodeErp, l])
  );

  for (const [key, nLine] of nextLineMap.entries()) {
    const pLine = prevLineMap.get(key);
    const label = nLine.productCode || nLine.productCodeErp;
    if (!pLine) {
      changes.push({
        field: `${label} (Added)`,
        oldValue: '—',
        newValue: `${formatNumber(nLine.dispatchQty)} Pcs / ${formatNumber(nLine.packetQty || 0)} Pkts`,
        highlight: true,
      });
      continue;
    }

    if (pLine.dispatchQty !== nLine.dispatchQty) {
      changes.push({
        field: `${label} (Dispatch Qty)`,
        oldValue: `${formatNumber(pLine.dispatchQty)} Pcs`,
        newValue: `${formatNumber(nLine.dispatchQty)} Pcs`,
        highlight: true,
      });
    }

    const oldPkt = Math.max(0, Number(pLine.packetQty) || 0);
    const newPkt = Math.max(0, Number(nLine.packetQty) || 0);
    if (oldPkt !== newPkt) {
      changes.push({
        field: `${label} (Packet Qty)`,
        oldValue: `${formatNumber(oldPkt)} Pkts`,
        newValue: `${formatNumber(newPkt)} Pkts`,
        highlight: true,
      });
    }
  }

  for (const [key, pLine] of prevLineMap.entries()) {
    if (!nextLineMap.has(key)) {
      const label = pLine.productCode || pLine.productCodeErp;
      changes.push({
        field: `${label} (Removed)`,
        oldValue: `${formatNumber(pLine.dispatchQty)} Pcs`,
        newValue: 'Removed',
        highlight: true,
      });
    }
  }

  return changes;
}

export function buildChallanHistory(
  challan: DeliveryChallan,
  auditLogs: AuditLogEntry[]
): HistoryMatrixEvent[] {
  const events: HistoryMatrixEvent[] = [];
  let hasCreationEvent = false;

  for (const log of auditLogs) {
    const parsed = parseChallanAuditDetails(log.details);
    const matchesByPayload = parsed && parsed.challanId === challan.id;
    const matchesByRef =
      (log.module === 'Delivery Challan' || log.module === 'Logistics & POD') &&
      (log.documentRef === challan.challanNo || log.documentRef.includes(challan.challanNo));

    if (!matchesByPayload && !matchesByRef) continue;

    if (
      log.action === 'DISPATCH_CHALLAN' ||
      log.action === 'CREATE_DRAFT_CHALLAN' ||
      parsed?.actionLabel === 'Draft Created' ||
      parsed?.actionLabel === 'Created'
    ) {
      hasCreationEvent = true;
    }

    if (parsed) {
      events.push({
        id: log.id,
        timestamp: log.timestamp,
        userName: log.userName,
        userRole: log.userRole,
        actionLabel: parsed.actionLabel,
        tone: parsed.tone,
        note: parsed.note,
        changes: parsed.changes,
      });
    } else {
      let actionLabel = log.action;
      let tone: HistoryEventTone = 'indigo';
      if (log.action === 'DISPATCH_CHALLAN') {
        actionLabel = 'Dispatched';
        tone = 'success';
      } else if (log.action === 'CREATE_DRAFT_CHALLAN') {
        actionLabel = 'Draft Created';
        tone = 'warning';
      } else if (log.action === 'DELIVERY_RETURN') {
        actionLabel = 'Returned';
        tone = 'danger';
      } else if (log.action === 'UPDATE_POD') {
        actionLabel = 'POD Updated';
        tone = 'neutral';
      }

      events.push({
        id: log.id,
        timestamp: log.timestamp,
        userName: log.userName,
        userRole: log.userRole,
        actionLabel,
        tone,
        changes: [],
        summaryFallback: log.details,
      });
    }
  }

  if (!hasCreationEvent) {
    const pkts = getChallanTotalPacketQty(challan);
    const isDraft = isDraftChallan(challan);
    events.push({
      id: `ch-init-${challan.id}`,
      timestamp: challan.createdAt || challan.deliveryDate,
      userName: 'Dispatch System',
      actionLabel: isDraft ? 'Draft Created' : 'Created',
      tone: isDraft ? 'warning' : 'success',
      changes: [
        {
          field: 'Challan Created',
          oldValue: '—',
          newValue: `${formatNumber(challan.totalDispatchQty)} Pcs${pkts > 0 ? ` · ${formatNumber(pkts)} Pkts` : ''} · ${challan.vehicleNo}`,
        },
      ],
    });
  }

  return events.sort((a, b) => Date.parse(a.timestamp || '') - Date.parse(b.timestamp || ''));
}

export function exportChallanHistoryToCsv(
  challan: DeliveryChallan,
  events: HistoryMatrixEvent[]
): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['#', 'Date & Time', 'User', 'Action', 'Changed Field', 'Previous', 'Updated', 'Note'];
  const rows: string[][] = [];

  events.forEach((ev, idx) => {
    const step = String(idx + 1).padStart(2, '0');
    if (ev.changes.length === 0) {
      rows.push([
        step,
        formatDateTime(ev.timestamp),
        ev.userName,
        ev.actionLabel,
        'Event',
        '—',
        ev.summaryFallback || ev.actionLabel,
        ev.note || '',
      ]);
    } else {
      ev.changes.forEach((ch) => {
        rows.push([
          step,
          formatDateTime(ev.timestamp),
          ev.userName,
          ev.actionLabel,
          ch.field,
          ch.oldValue,
          ch.newValue,
          ev.note || '',
        ]);
      });
    }
  });

  const csv =
    '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.setAttribute('download', `Challan_History_${challan.challanNo.replace(/[^A-Za-z0-9_-]+/g, '_')}.csv`);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
