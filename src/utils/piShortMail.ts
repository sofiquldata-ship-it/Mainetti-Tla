import { CustomerMaster, CustomerPI, ErpSettings } from '../types/erp';
import { formatCurrencyUsd, formatDate, formatNumber } from './calculations';

export type ShortMailTarget = 'customer' | 'factory';
export type ShortMailFormat = 'compact' | 'detailed';

export interface PiShortMailConfig {
  factoryOpsTo: string;
  factoryOpsCc: string;
  customerDefaultCc: string;
  autoOpenAfterSave: boolean;
}

export interface PiShortMailLogEntry {
  piId: string;
  piNumber: string;
  customerSentAt?: string;
  customerSentBy?: string;
  customerTo?: string;
  factorySentAt?: string;
  factorySentBy?: string;
  factoryTo?: string;
}

export interface ShortMailDraft {
  to: string;
  cc: string;
  subject: string;
  body: string;
}

const CONFIG_STORAGE_KEY = 'mainetti_pi_short_mail_config_v1';
const LOG_STORAGE_KEY = 'mainetti_pi_short_mail_log_v1';
export const PI_SHORT_MAIL_EVENT = 'erp-pi-mail-log-updated';

const DEFAULT_CONFIG: PiShortMailConfig = {
  factoryOpsTo: 'factory.ops@mainetti-bd.com, production.planning@mainetti-bd.com',
  factoryOpsCc: '',
  customerDefaultCc: '',
  autoOpenAfterSave: true,
};

export function loadPiShortMailConfig(): PiShortMailConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<PiShortMailConfig>;
    return {
      factoryOpsTo:
        typeof parsed.factoryOpsTo === 'string' ? parsed.factoryOpsTo : DEFAULT_CONFIG.factoryOpsTo,
      factoryOpsCc: typeof parsed.factoryOpsCc === 'string' ? parsed.factoryOpsCc : '',
      customerDefaultCc:
        typeof parsed.customerDefaultCc === 'string' ? parsed.customerDefaultCc : '',
      autoOpenAfterSave:
        typeof parsed.autoOpenAfterSave === 'boolean'
          ? parsed.autoOpenAfterSave
          : DEFAULT_CONFIG.autoOpenAfterSave,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function savePiShortMailConfig(patch: Partial<PiShortMailConfig>): PiShortMailConfig {
  const next = { ...loadPiShortMailConfig(), ...patch };
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function loadPiShortMailLogs(): Record<string, PiShortMailLogEntry> {
  try {
    const raw = localStorage.getItem(LOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PiShortMailLogEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function recordPiShortMailSent(
  pi: CustomerPI,
  target: ShortMailTarget,
  sentBy: string,
  recipientTo: string
): PiShortMailLogEntry {
  const all = loadPiShortMailLogs();
  const prev: PiShortMailLogEntry = all[pi.id] || {
    piId: pi.id,
    piNumber: pi.piNumber,
  };
  const nowIso = new Date().toISOString();
  const updated: PiShortMailLogEntry =
    target === 'customer'
      ? {
          ...prev,
          piNumber: pi.piNumber,
          customerSentAt: nowIso,
          customerSentBy: sentBy,
          customerTo: recipientTo.trim(),
        }
      : {
          ...prev,
          piNumber: pi.piNumber,
          factorySentAt: nowIso,
          factorySentBy: sentBy,
          factoryTo: recipientTo.trim(),
        };

  all[pi.id] = updated;
  try {
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent(PI_SHORT_MAIL_EVENT));
  } catch {
    // ignore storage quota errors
  }
  return updated;
}

export function clearPiShortMailSent(piId: string, target: ShortMailTarget): void {
  const all = loadPiShortMailLogs();
  const prev = all[piId];
  if (!prev) return;
  const updated: PiShortMailLogEntry =
    target === 'customer'
      ? {
          ...prev,
          customerSentAt: undefined,
          customerSentBy: undefined,
          customerTo: undefined,
        }
      : {
          ...prev,
          factorySentAt: undefined,
          factorySentBy: undefined,
          factoryTo: undefined,
        };
  all[piId] = updated;
  try {
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent(PI_SHORT_MAIL_EVENT));
  } catch {
    // ignore
  }
}

export function buildCustomerShortMail(
  pi: CustomerPI,
  customer: CustomerMaster | undefined,
  _settings: ErpSettings,
  senderName: string,
  config: PiShortMailConfig
): ShortMailDraft {
  const revTag = (pi.revisionNo || 0) > 0 ? ` (Rev ${pi.revisionNo})` : '';
  const subject = `PI ${pi.piNumber}${revTag} - ${pi.customerName}`;

  const body = [
    `Dear Sir,`,
    '',
    `Please find attached Proforma Invoice ${pi.piNumber}${revTag} for ${pi.customerName} (Qty: ${formatNumber(
      pi.grandTotalQty
    )} Pcs, Value: ${formatCurrencyUsd(pi.grandTotalAmountUsd)}).`,
    `Kindly review and confirm.`,
    '',
    `Thanks,`,
    senderName || pi.salesperson || 'CS Team',
  ].join('\n');

  return {
    to: customer?.email?.trim() || '',
    cc: config.customerDefaultCc.trim(),
    subject,
    body,
  };
}

export function buildFactoryOpsShortMail(
  pi: CustomerPI,
  _settings: ErpSettings,
  senderName: string,
  config: PiShortMailConfig
): ShortMailDraft {
  const revTag = (pi.revisionNo || 0) > 0 ? ` (Rev ${pi.revisionNo})` : '';
  const buyerPart = pi.retailer ? ` | Buyer: ${pi.retailer}` : '';
  const subject = `New PI ${pi.piNumber}${revTag} - ${pi.customerName} (${formatNumber(
    pi.grandTotalQty
  )} Pcs)`;

  const body = [
    `Dear Team,`,
    '',
    `New PI ${pi.piNumber}${revTag} issued for ${pi.customerName}${buyerPart} — Qty: ${formatNumber(
      pi.grandTotalQty
    )} Pcs, Est. Delivery: ${formatDate(pi.estCompletionDate)}.`,
    `Please take necessary action for production.`,
    '',
    `Thanks,`,
    senderName || pi.salesperson || 'CS Team',
  ].join('\n');

  return {
    to: config.factoryOpsTo.trim(),
    cc: config.factoryOpsCc.trim(),
    subject,
    body,
  };
}

export function buildMailtoHref(draft: ShortMailDraft): string {
  const params = new URLSearchParams();
  if (draft.cc.trim()) params.set('cc', draft.cc.trim());
  params.set('subject', draft.subject);
  params.set('body', draft.body);
  // URLSearchParams encodes spaces as '+', which some mail clients render literally; use %20
  const query = params.toString().replace(/\+/g, '%20');
  const toEncoded = draft.to
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((addr) => encodeURIComponent(addr))
    .join(',');
  return `mailto:${toEncoded}?${query}`;
}

export function buildGmailComposeHref(draft: ShortMailDraft): string {
  const params = new URLSearchParams();
  params.set('view', 'cm');
  params.set('fs', '1');
  if (draft.to.trim()) params.set('to', draft.to.trim());
  if (draft.cc.trim()) params.set('cc', draft.cc.trim());
  params.set('su', draft.subject);
  params.set('body', draft.body);
  return `https://mail.google.com/mail/?${params.toString()}`;
}
