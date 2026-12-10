import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Factory,
  Mail,
  Save,
  Send,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { CustomerPI } from '../../types/erp';
import { generateCustomerPiPdf } from '../../utils/generatePiPdf';
import {
  PiShortMailConfig,
  PiShortMailLogEntry,
  ShortMailDraft,
  ShortMailTarget,
  buildCustomerShortMail,
  buildFactoryOpsShortMail,
  buildGmailComposeHref,
  buildMailtoHref,
  loadPiShortMailConfig,
  loadPiShortMailLogs,
  recordPiShortMailSent,
  savePiShortMailConfig,
} from '../../utils/piShortMail';
import { Modal } from '../ui/Modal';

interface PIShortMailModalProps {
  pi: CustomerPI | null;
  onClose: () => void;
  justCreated?: boolean;
}

export const PIShortMailModal: React.FC<PIShortMailModalProps> = ({
  pi,
  onClose,
  justCreated = false,
}) => {
  const { state, currentUser, notify } = useErp();

  const [activeTab, setActiveTab] = useState<ShortMailTarget>('customer');
  const [config, setConfig] = useState<PiShortMailConfig>(() => loadPiShortMailConfig());
  const [mailLog, setMailLog] = useState<PiShortMailLogEntry | null>(null);
  const [copied, setCopied] = useState(false);

  const [customerDraft, setCustomerDraft] = useState<ShortMailDraft>({
    to: '',
    cc: '',
    subject: '',
    body: '',
  });
  const [factoryDraft, setFactoryDraft] = useState<ShortMailDraft>({
    to: '',
    cc: '',
    subject: '',
    body: '',
  });

  const matchedCustomer = useMemo(() => {
    if (!pi) return undefined;
    return state.settings.customers.find(
      (c) => c.name.trim().toLowerCase() === pi.customerName.trim().toLowerCase()
    );
  }, [pi, state.settings.customers]);

  useEffect(() => {
    if (!pi) return;
    const latestConfig = loadPiShortMailConfig();
    setConfig(latestConfig);
    setActiveTab('customer');
    setCustomerDraft(
      buildCustomerShortMail(
        pi,
        matchedCustomer,
        state.settings,
        currentUser.fullName,
        latestConfig
      )
    );
    setFactoryDraft(
      buildFactoryOpsShortMail(pi, state.settings, currentUser.fullName, latestConfig)
    );
    setMailLog(loadPiShortMailLogs()[pi.id] || null);
    setCopied(false);
  }, [pi, matchedCustomer, state.settings, currentUser.fullName]);

  if (!pi) return null;

  const currentDraft = activeTab === 'customer' ? customerDraft : factoryDraft;
  const setCurrentDraft = (patch: Partial<ShortMailDraft>) => {
    if (activeTab === 'customer') {
      setCustomerDraft((prev) => ({ ...prev, ...patch }));
    } else {
      setFactoryDraft((prev) => ({ ...prev, ...patch }));
    }
  };

  const handleSaveFactoryDefault = () => {
    const updated = savePiShortMailConfig({ factoryOpsTo: factoryDraft.to.trim() });
    setConfig(updated);
    notify('Factory Operations email saved as default.', 'success');
  };

  const handleCopy = async () => {
    const text = `Subject: ${currentDraft.subject}\n\n${currentDraft.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      notify('Short mail copied!', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Could not copy automatically. Please copy manually.', 'warning');
    }
  };

  const handleMarkSent = (target: ShortMailTarget = activeTab) => {
    const draft = target === 'customer' ? customerDraft : factoryDraft;
    const entry = recordPiShortMailSent(pi, target, currentUser.fullName, draft.to);
    setMailLog(entry);
  };

  const customerSent = Boolean(mailLog?.customerSentAt);
  const factorySent = Boolean(mailLog?.factorySentAt);
  const mailtoHref = buildMailtoHref(currentDraft);
  const gmailHref = buildGmailComposeHref(currentDraft);

  return (
    <Modal
      open={Boolean(pi)}
      onClose={onClose}
      title={`Short Mail — ${pi.piNumber}`}
      subtitle={
        justCreated
          ? 'PI saved! Send a quick short mail to Customer & Factory Operations.'
          : `${pi.customerName}`
      }
      maxWidthClass="max-w-xl"
      headerActions={
        <button
          type="button"
          onClick={() => generateCustomerPiPdf(pi, state.settings)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
          title="Download PI PDF to attach"
        >
          <Download className="h-3.5 w-3.5 text-[#9E1B32]" />
          <span>PI PDF</span>
        </button>
      }
    >
      <div className="space-y-3">
        {/* Simple 2-Tab Switcher */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('customer');
              setCopied(false);
            }}
            className={`rounded-lg border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeTab === 'customer'
                ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span>Customer Mail</span>
            </span>
            {customerSent && <CheckCircle2 className="h-3.5 w-3.5 text-[#059669] shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('factory');
              setCopied(false);
            }}
            className={`rounded-lg border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeTab === 'factory'
                ? 'border-[#9E1B32] bg-[#FFF1F2] text-[#9E1B32]'
                : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Factory className="h-3.5 w-3.5 shrink-0" />
              <span>Factory Ops Mail</span>
            </span>
            {factorySent && <CheckCircle2 className="h-3.5 w-3.5 text-[#059669] shrink-0" />}
          </button>
        </div>

        {/* Minimal To / Subject / Short Message Fields */}
        <div className="space-y-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-[#475569]">To</label>
              {activeTab === 'factory' && (
                <button
                  type="button"
                  onClick={handleSaveFactoryDefault}
                  className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#9E1B32] hover:underline cursor-pointer"
                >
                  <Save className="h-3 w-3" />
                  <span>Save Default</span>
                </button>
              )}
            </div>
            <input
              type="text"
              value={currentDraft.to}
              onChange={(e) => setCurrentDraft({ to: e.target.value })}
              placeholder={
                activeTab === 'customer'
                  ? 'customer@email.com'
                  : 'factory.ops@company.com'
              }
              className="w-full h-9 px-3 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">Subject</label>
            <input
              type="text"
              value={currentDraft.subject}
              onChange={(e) => setCurrentDraft({ subject: e.target.value })}
              className="w-full h-9 px-3 text-xs font-semibold rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">Short Message</label>
            <textarea
              rows={6}
              value={currentDraft.body}
              onChange={(e) => setCurrentDraft({ body: e.target.value })}
              className="w-full p-2.5 text-xs leading-relaxed rounded-lg border border-[#CBD5E1] bg-[#FAFAFA] text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>
        </div>

        {/* Clean 1-Click Send Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={mailtoHref}
              onClick={() => handleMarkSent(activeTab)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold hover:bg-[#1E40AF] transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Open Mail App</span>
            </a>

            <a
              href={gmailHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleMarkSent(activeTab)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#9E1B32] text-white text-xs font-bold hover:bg-[#7D1527] transition-colors"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Gmail</span>
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>

            <button
              type="button"
              onClick={() => {
                handleCopy();
                handleMarkSent(activeTab);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#059669]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>

          {activeTab === 'customer' && !factorySent && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('factory');
                setCopied(false);
              }}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-[#F3C5CD] bg-[#FFF1F2] text-xs font-bold text-[#9E1B32] hover:bg-[#FFE4E6] cursor-pointer"
            >
              <span>Factory Mail</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Minimal Footer */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.autoOpenAfterSave}
              onChange={(e) => {
                const updated = savePiShortMailConfig({ autoOpenAfterSave: e.target.checked });
                setConfig(updated);
              }}
              className="h-3.5 w-3.5 rounded accent-[#9E1B32] cursor-pointer"
            />
            <span>Auto-open after PI save</span>
          </label>

          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
};
