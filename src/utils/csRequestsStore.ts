export type CsRequestType = 'PO_ISSUE_REQUEST' | 'DISPATCH_REQUEST';

export type CsRequestPriority = 'Normal' | 'High Priority' | 'Urgent';

export type CsRequestStatus = 'Pending' | 'Acknowledged' | 'Completed';

export interface CsRequestLineItem {
  piLineId: string;
  productCode: string;
  description: string;
  orderedQty: number;
  availableOrUnissuedQty: number;
  requestedQty: number;
}

export interface CsServiceRequest {
  id: string;
  requestNo: string;
  requestType: CsRequestType;
  piId: string;
  piNumber: string;
  customerName: string;
  retailer: string;
  customerOrderRef?: string;
  priority: CsRequestPriority;
  status: CsRequestStatus;
  targetDate: string;
  deliveryAddress?: string;
  receiverContact?: string;
  receiverPhone?: string;
  totalRequestedQty: number;
  remarks: string;
  lines: CsRequestLineItem[];
  requestedBy: string;
  requestedAt: string;
  completedDocNo?: string;
  completedQty?: number;
  completedBy?: string;
  completedAt?: string;
}

export interface CsRequesterNotification {
  id: string;
  requestId: string;
  requestNo: string;
  requestType: CsRequestType;
  piId: string;
  piNumber: string;
  customerName: string;
  docNo: string;
  completedQty: number;
  requestedBy: string;
  completedBy: string;
  completedAt: string;
  message: string;
  read: boolean;
}

const CS_REQUESTS_STORAGE_KEY = 'mainetti_erp_cs_service_requests_v1';
const CS_REQUESTER_NOTIFS_KEY = 'mainetti_erp_cs_requester_notifications_v1';

const emitCsRequestsUpdated = () => {
  window.dispatchEvent(new CustomEvent('erp-cs-requests-updated'));
};

export function loadCsServiceRequests(): CsServiceRequest[] {
  try {
    const raw = localStorage.getItem(CS_REQUESTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCsServiceRequests(requests: CsServiceRequest[]): void {
  try {
    localStorage.setItem(CS_REQUESTS_STORAGE_KEY, JSON.stringify(requests));
    emitCsRequestsUpdated();
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCsRequesterNotifications(): CsRequesterNotification[] {
  try {
    const raw = localStorage.getItem(CS_REQUESTER_NOTIFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCsRequesterNotifications(notifs: CsRequesterNotification[]): void {
  try {
    localStorage.setItem(CS_REQUESTER_NOTIFS_KEY, JSON.stringify(notifs));
    emitCsRequestsUpdated();
  } catch {
    // Ignore storage quota errors
  }
}

export function createCsServiceRequest(
  params: Omit<CsServiceRequest, 'id' | 'requestNo' | 'status' | 'requestedAt'>
): CsServiceRequest {
  const existing = loadCsServiceRequests();
  const prefix = params.requestType === 'PO_ISSUE_REQUEST' ? 'CS-PO-REQ' : 'CS-DSP-REQ';
  const count = existing.filter((r) => r.requestType === params.requestType).length + 1;
  const requestNo = `${prefix}-${String(count).padStart(4, '0')}`;

  const created: CsServiceRequest = {
    ...params,
    id: `csreq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    requestNo,
    status: 'Pending',
    requestedAt: new Date().toISOString(),
  };

  const next = [created, ...existing];
  saveCsServiceRequests(next);
  return created;
}

export function updateCsServiceRequestStatus(
  requestId: string,
  nextStatus: CsRequestStatus
): void {
  const existing = loadCsServiceRequests();
  const updated = existing.map((r) =>
    r.id === requestId ? { ...r, status: nextStatus } : r
  );
  saveCsServiceRequests(updated);
}

/**
 * Completes matching Pending/Acknowledged CS Requests when a Final Challan or Issued PO is saved,
 * and creates a live notification for each requested person.
 */
export function completeCsRequestsAndNotifyRequesters(params: {
  requestType: CsRequestType;
  piId?: string;
  piNumber?: string;
  docNo: string;
  completedQty: number;
  completedBy: string;
  extraDetail?: string;
}): CsRequesterNotification[] {
  const existing = loadCsServiceRequests();
  const piNumUpper = (params.piNumber || '').trim().toUpperCase();
  const nowIso = new Date().toISOString();

  const matchedRequests: CsServiceRequest[] = [];
  const updatedRequests = existing.map((req) => {
    const isSameType = req.requestType === params.requestType;
    const isOpen = req.status !== 'Completed';
    const isSamePi =
      (params.piId && req.piId === params.piId) ||
      (piNumUpper && req.piNumber.trim().toUpperCase() === piNumUpper);

    if (isSameType && isOpen && isSamePi) {
      const completedReq: CsServiceRequest = {
        ...req,
        status: 'Completed',
        completedDocNo: params.docNo,
        completedQty: params.completedQty,
        completedBy: params.completedBy,
        completedAt: nowIso,
      };
      matchedRequests.push(completedReq);
      return completedReq;
    }
    return req;
  });

  if (matchedRequests.length === 0) {
    return [];
  }

  const newNotifs: CsRequesterNotification[] = matchedRequests.map((req, idx) => {
    const label =
      params.requestType === 'DISPATCH_REQUEST'
        ? `Final Challan ${params.docNo} saved`
        : `Supplier PO ${params.docNo} issued`;
    const msg = `${label} for ${req.piNumber} (${req.customerName}) — ${params.completedQty.toLocaleString()} Pcs${
      params.extraDetail ? ` (${params.extraDetail})` : ''
    }. Request ${req.requestNo} is completed.`;

    return {
      id: `csnotif-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      requestId: req.id,
      requestNo: req.requestNo,
      requestType: req.requestType,
      piId: req.piId,
      piNumber: req.piNumber,
      customerName: req.customerName,
      docNo: params.docNo,
      completedQty: params.completedQty,
      requestedBy: req.requestedBy,
      completedBy: params.completedBy,
      completedAt: nowIso,
      message: msg,
      read: false,
    };
  });

  const prevNotifs = loadCsRequesterNotifications();
  try {
    localStorage.setItem(CS_REQUESTS_STORAGE_KEY, JSON.stringify(updatedRequests));
    localStorage.setItem(
      CS_REQUESTER_NOTIFS_KEY,
      JSON.stringify([...newNotifs, ...prevNotifs].slice(0, 60))
    );
    emitCsRequestsUpdated();
  } catch {
    // Ignore storage quota errors
  }

  return newNotifs;
}

export function markCsRequesterNotificationRead(notificationId: string): void {
  const existing = loadCsRequesterNotifications();
  const next = existing.map((n) => (n.id === notificationId ? { ...n, read: true } : n));
  saveCsRequesterNotifications(next);
}

export function markAllCsRequesterNotificationsRead(): void {
  const existing = loadCsRequesterNotifications();
  const next = existing.map((n) => ({ ...n, read: true }));
  saveCsRequesterNotifications(next);
}
