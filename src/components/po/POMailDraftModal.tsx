import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Mail,
  Paperclip,
  Save,
  Send,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { SupplierMaster, SupplierPO } from '../../types/erp';
import { formatDate, getNextSupplierCode } from '../../utils/calculations';
import { buildCustomerPiPdfBlob, generateCustomerPiPdf } from '../../utils/generatePiPdf';
import { buildSupplierPOPdfBlob, downloadSupplierPOPdf } from '../../utils/poDocument';
import {
  MailAttachmentFile,
  buildPoDraftEmlBlob,
  buildPoGmailComposeUrl,
  buildPoMailtoUrl,
  triggerBlobDownload,
} from '../../utils/poMailDraft';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../../utils/uiStyles';
import { Modal } from '../ui/Modal';

export interface POMailDraftModalProps {
  po: SupplierPO | null;
  onClose: () => void;
  onDraftPrepared?: (poId: string) => void;
}

interface AttachedLayoutFile {
  id: string;
  file: File;
}

interface PreparedPdfFile {
  blob: Blob;
  fileName: string;
}

function resolveGreeting(po: SupplierPO, supMaster?: SupplierMaster): string {
  const raw = (supMaster?.contactPerson || po.supplierContact || '')
    .replace(/\(.*?\)/g, '')
    .trim();
  if (!raw) return `Mr. ${po.supplierName}`;
  if (/^(mr\.?|mrs\.?|ms\.?|dr\.?|engr\.?)\s+/i.test(raw)) {
    return raw;
  }
  const withoutMd = raw.replace(/^md\.?\s+/i, '').trim();
  return `Mr. ${withoutMd || raw}`;
}

function buildDefaultSubject(po: SupplierPO): string {
  const poUnderscore = po.poNumber.trim().replace(/\//g, '_');
  const piPart = po.piNumber && po.piNumber !== 'DIRECT-PO' ? ` | PI: ${po.piNumber}` : '';
  const buyerPart = po.retailer ? ` (${po.retailer})` : '';
  return `Purchase Order ${poUnderscore}${piPart}${buyerPart} - ${po.supplierName}`;
}

function buildDefaultBody(po: SupplierPO, greetingName: string, senderName: string): string {
  const recipient = (greetingName || `Mr. ${po.supplierName}`).trim();
  const poUnderscore = po.poNumber.trim().replace(/\//g, '_');
  const delivDate = formatDate(po.expectedDeliveryDate || po.poDate);
  const piLine =
    po.piNumber && po.piNumber !== 'DIRECT-PO' ? ` (Ref PI: ${po.piNumber})` : '';
  return [
    `Dear ${recipient},`,
    '',
    `Please find the attached Purchase Order ${poUnderscore}${piLine} for your ref.`,
    `Please check the details & layout and arrange the delivery within ${delivDate}.`,
    '',
    'Thanks & Regards,',
    senderName || 'Procurement Team',
  ].join('\n');
}

export const POMailDraftModal: React.FC<POMailDraftModalProps> = ({
  po,
  onClose,
  onDraftPrepared,
}) => {
  const { state, currentUser, dbStatus, upsertSupplierMaster, notify } = useErp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initializedPoIdRef = useRef<string | null>(null);

  const [toEmails, setToEmails] = useState('');
  const [ccEmails, setCcEmails] = useState('');
  const [greetingName, setGreetingName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [includePoPdf, setIncludePoPdf] = useState(true);
  const [includePiPdf, setIncludePiPdf] = useState(false);
  const [layoutFiles, setLayoutFiles] = useState<AttachedLayoutFile[]>([]);
  const [isBuildingDraft, setIsBuildingDraft] = useState(false);
  const [copied, setCopied] = useState(false);
  const [profileSavedFlash, setProfileSavedFlash] = useState(false);
  const [downloadedPdfNotice, setDownloadedPdfNotice] = useState<string | null>(null);

  const supMaster = useMemo(() => {
    if (!po) return undefined;
    const norm = po.supplierName.trim().toUpperCase();
    return state.supplierMasters.find((s) => s.name.trim().toUpperCase() === norm);
  }, [po, state.supplierMasters]);

  const priceBookSupplier = useMemo(() => {
    if (!po) return undefined;
    const norm = po.supplierName.trim().toUpperCase();
    return state.priceBook.find((p) => p.supplierName.trim().toUpperCase() === norm);
  }, [po, state.priceBook]);

  const linkedPi = useMemo(() => {
    if (!po) return undefined;
    return state.customerPIs.find(
      (pi) =>
        (po.piId && pi.id === po.piId) ||
        (po.piNumber &&
          po.piNumber !== 'DIRECT-PO' &&
          pi.piNumber.trim().toUpperCase() === po.piNumber.trim().toUpperCase())
    );
  }, [po, state.customerPIs]);

  // Pre-generate real PO PDF & PI PDF blobs as soon as modal opens for this PO
  const { preparedPoPdf, pdfBuildError } = useMemo<{
    preparedPoPdf: PreparedPdfFile | null;
    pdfBuildError: string | null;
  }>(() => {
    if (!po) return { preparedPoPdf: null, pdfBuildError: null };
    try {
      const built = buildSupplierPOPdfBlob(po, state);
      return { preparedPoPdf: built, pdfBuildError: null };
    } catch (err) {
      return {
        preparedPoPdf: null,
        pdfBuildError: err instanceof Error ? err.message : 'Failed to build PO PDF.',
      };
    }
  }, [po, state]);

  const preparedPiPdf = useMemo<PreparedPdfFile | null>(() => {
    if (!linkedPi) return null;
    try {
      return buildCustomerPiPdfBlob(linkedPi, state.settings);
    } catch {
      return null;
    }
  }, [linkedPi, state.settings]);

  useEffect(() => {
    if (!po) {
      initializedPoIdRef.current = null;
      return;
    }
    if (initializedPoIdRef.current === po.id) return;
    initializedPoIdRef.current = po.id;

    const resolvedGreeting = resolveGreeting(po, supMaster);
    const resolvedTo = (
      supMaster?.email ||
      po.supplierEmail ||
      priceBookSupplier?.email ||
      ''
    ).trim();
    const resolvedCc = (
      supMaster?.ccEmails ||
      priceBookSupplier?.ccEmails ||
      ''
    ).trim();

    setToEmails(resolvedTo);
    setCcEmails(resolvedCc);
    setGreetingName(resolvedGreeting);
    setSubject(buildDefaultSubject(po));
    setBody(buildDefaultBody(po, resolvedGreeting, currentUser.fullName));
    setIncludePoPdf(true);
    setIncludePiPdf(false);
    setLayoutFiles([]);
    setCopied(false);
    setProfileSavedFlash(false);
    setDownloadedPdfNotice(null);
  }, [po, supMaster, priceBookSupplier, currentUser.fullName]);

  if (!po) return null;

  const poUnderscore = po.poNumber.trim().replace(/\//g, '_');
  const poPdfFileName =
    preparedPoPdf?.fileName ||
    `${poUnderscore}_${po.supplierName
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')}.pdf`;
  const piPdfFileName =
    preparedPiPdf?.fileName ||
    (linkedPi
      ? `PI-${(linkedPi.piNumber || 'Document').replace(/[^a-zA-Z0-9_-]+/g, '-')}.pdf`
      : '');

  const saveSupplierMailProfile = (showToast = false) => {
    const cleanTo = toEmails.trim();
    const cleanCc = ccEmails.trim();
    const cleanContact = greetingName.trim();

    if (supMaster) {
      const changed =
        cleanTo !== (supMaster.email || '').trim() ||
        cleanCc !== (supMaster.ccEmails || '').trim() ||
        (cleanContact !== '' && cleanContact !== (supMaster.contactPerson || '').trim());
      if (changed) {
        upsertSupplierMaster({
          ...supMaster,
          email: cleanTo,
          ccEmails: cleanCc,
          contactPerson: cleanContact || supMaster.contactPerson,
        });
      }
    } else if (cleanTo || cleanCc || cleanContact) {
      upsertSupplierMaster({
        id: `sup-${Date.now()}`,
        supplierCode: getNextSupplierCode(state.supplierMasters),
        name: po.supplierName.trim(),
        address: po.supplierAddress || priceBookSupplier?.supplierAddress || 'Dhaka, Bangladesh',
        contactPerson: cleanContact || po.supplierContact || `Mr. ${po.supplierName}`,
        phone: priceBookSupplier?.phone || '',
        email: cleanTo,
        ccEmails: cleanCc,
        binNo: '',
        tinNo: '',
        bankName: '',
        bankAccount: '',
        routingNumber: '',
        paymentTerms: po.paymentTerms || '60 Days Credit',
        currency: po.currency || 'USD',
        leadTimeWd: 5,
        rating: 5,
        approvalStatus: 'Approved',
        defaultVdsMode: 'excluding',
        defaultTdsMode: 'excluding',
      });
    }

    if (showToast) {
      setProfileSavedFlash(true);
      window.setTimeout(() => setProfileSavedFlash(false), 2500);
      notify(
        dbStatus === 'connected'
          ? `Saved To & CC to SQL Database for ${po.supplierName}. All future POs will auto-fill.`
          : `Saved To & CC for ${po.supplierName} in current session (connect SQL Server to persist permanently).`,
        dbStatus === 'connected' ? 'success' : 'info'
      );
    }
  };

  const handleGreetingChange = (nextGreeting: string) => {
    setGreetingName(nextGreeting);
    setBody(buildDefaultBody(po, nextGreeting, currentUser.fullName));
  };

  const handleAddLayoutFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    setLayoutFiles((prev) => [
      ...prev,
      ...picked.map((file, idx) => ({
        id: `att-${Date.now()}-${idx}-${file.name}`,
        file,
      })),
    ]);
    e.target.value = '';
  };

  const handleRemoveLayoutFile = (id: string) => {
    setLayoutFiles((prev) => prev.filter((item) => item.id !== id));
  };

  const downloadCheckedPdfs = (): string[] => {
    const downloaded: string[] = [];
    if (includePoPdf) {
      if (preparedPoPdf) {
        triggerBlobDownload(preparedPoPdf.blob, preparedPoPdf.fileName);
        downloaded.push(preparedPoPdf.fileName);
      } else {
        downloadSupplierPOPdf(po, state);
        downloaded.push(poPdfFileName);
      }
    }
    if (includePiPdf && linkedPi) {
      if (preparedPiPdf) {
        triggerBlobDownload(preparedPiPdf.blob, preparedPiPdf.fileName);
        downloaded.push(preparedPiPdf.fileName);
      } else {
        generateCustomerPiPdf(linkedPi, state.settings);
        downloaded.push(piPdfFileName);
      }
    }
    return downloaded;
  };

  const handleCopyMailText = async () => {
    saveSupplierMailProfile(false);
    const fullText = [
      toEmails.trim() ? `To: ${toEmails.trim()}` : '',
      ccEmails.trim() ? `Cc: ${ccEmails.trim()}` : '',
      `Subject: ${subject.trim()}`,
      '',
      body,
    ]
      .filter((line, idx) => idx >= 3 || Boolean(line))
      .join('\n');

    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = fullText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    onDraftPrepared?.(po.id);
    notify(`Mail To, CC, Subject & Body copied for ${poUnderscore}.`, 'success');
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleDownloadEmlDraft = async () => {
    setIsBuildingDraft(true);
    try {
      saveSupplierMailProfile(false);
      const attachments: MailAttachmentFile[] = [];

      if (includePoPdf) {
        const poFile = preparedPoPdf || buildSupplierPOPdfBlob(po, state);
        attachments.push({
          fileName: poFile.fileName,
          mimeType: 'application/pdf',
          blob: poFile.blob,
        });
      }
      if (includePiPdf && linkedPi) {
        const piFile = preparedPiPdf || buildCustomerPiPdfBlob(linkedPi, state.settings);
        attachments.push({
          fileName: piFile.fileName,
          mimeType: 'application/pdf',
          blob: piFile.blob,
        });
      }
      for (const item of layoutFiles) {
        attachments.push({
          fileName: item.file.name,
          mimeType: item.file.type || 'application/octet-stream',
          blob: item.file,
        });
      }

      const emlBlob = await buildPoDraftEmlBlob({
        to: toEmails,
        cc: ccEmails,
        subject,
        body,
        attachments,
      });

      const draftFileName = `${poUnderscore}_Mail_Draft.eml`;
      triggerBlobDownload(emlBlob, draftFileName);
      onDraftPrepared?.(po.id);
      setDownloadedPdfNotice(
        `Draft file "${draftFileName}" downloaded with ${attachments.length} embedded attachment(s). Double-click to open in Outlook / Mail.`
      );
      notify(
        `Draft ready (${draftFileName}) with ${attachments.length} attachment(s) embedded inside!`,
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Failed to build email draft.',
        'error'
      );
    } finally {
      setIsBuildingDraft(false);
    }
  };

  const handleWebOrAppLaunch = () => {
    saveSupplierMailProfile(false);
    const pdfs = downloadCheckedPdfs();
    onDraftPrepared?.(po.id);
    if (pdfs.length > 0) {
      const msg = `Downloaded ${pdfs.join(', ')} to your Downloads folder. Gmail/mailto URLs cannot auto-attach local files without Google OAuth, so drag the downloaded PDF + layout file into Gmail and send.`;
      setDownloadedPdfNotice(msg);
      notify(
        `Opened mail draft & downloaded ${pdfs.join(', ')}. Drop it + layout into Gmail and send.`,
        'success'
      );
    } else {
      notify('Opened mail draft with To, CC, Subject & Body.', 'success');
    }
  };

  const gmailHref = buildPoGmailComposeUrl({
    to: toEmails,
    cc: ccEmails,
    subject,
    body,
  });
  const mailtoHref = buildPoMailtoUrl({
    to: toEmails,
    cc: ccEmails,
    subject,
    body,
  });

  const attachmentCount =
    (includePoPdf ? 1 : 0) + (includePiPdf && linkedPi ? 1 : 0) + layoutFiles.length;
  const poPdfKb = preparedPoPdf ? Math.max(1, Math.round(preparedPoPdf.blob.size / 1024)) : null;

  return (
    <Modal
      open={Boolean(po)}
      onClose={onClose}
      title={`PO Mail Draft — ${poUnderscore}`}
      subtitle={`${po.supplierName} · PI: ${po.piNumber || 'Direct'} · Delivery Target: ${formatDate(
        po.expectedDeliveryDate || po.poDate
      )}`}
      maxWidthClass="max-w-2xl"
      headerActions={
        <button
          type="button"
          onClick={() => saveSupplierMailProfile(true)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
            profileSavedFlash
              ? 'border-[#047857] bg-[#047857] text-white'
              : 'border-[#047857] bg-[#ECFDF5] text-[#047857] hover:bg-[#047857] hover:text-white'
          }`}
          title={`Save To, CC, and Contact Name permanently for ${po.supplierName}`}
        >
          {profileSavedFlash ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
          <span>{profileSavedFlash ? 'Saved to DB' : 'Save To/CC for Supplier'}</span>
        </button>
      }
    >
      <div className="space-y-3 text-xs">
        {/* To & CC Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div>
            <label className={FORM_LABEL_CLS}>Mail To (Saved Supplier-Wise)</label>
            <input
              type="text"
              value={toEmails}
              onChange={(e) => setToEmails(e.target.value)}
              placeholder="supplier@company.com (comma separated)"
              className={FORM_INPUT_CLS}
            />
          </div>
          <div>
            <label className={FORM_LABEL_CLS}>CC Email(s) (Saved Supplier-Wise)</label>
            <input
              type="text"
              value={ccEmails}
              onChange={(e) => setCcEmails(e.target.value)}
              placeholder="merchandiser@..., manager@... (comma separated)"
              className={FORM_INPUT_CLS}
            />
          </div>
        </div>

        {/* Contact Greeting + Subject Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-4">
            <label className={FORM_LABEL_CLS}>Supplier Greeting</label>
            <input
              type="text"
              value={greetingName}
              onChange={(e) => handleGreetingChange(e.target.value)}
              className={FORM_INPUT_CLS}
            />
          </div>
          <div className="md:col-span-8">
            <label className={FORM_LABEL_CLS}>Subject Line</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className={`${FORM_INPUT_CLS} font-semibold`}
            />
          </div>
        </div>

        {/* Attachments Box (Auto PO PDF + Optional Linked PI PDF + Custom Layout Upload) */}
        <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0F172A]">
              <Paperclip className="h-3.5 w-3.5 text-[#9E1B32]" />
              <span>Attachments Ready ({attachmentCount})</span>
            </span>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleAddLayoutFiles}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-[#1D4ED8] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#EFF6FF] transition-colors cursor-pointer"
              >
                <Paperclip className="h-3 w-3" />
                <span>+ Attach Layout / File</span>
              </button>
            </div>
          </div>

          {pdfBuildError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] font-medium text-[#B91C1C]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>PO PDF error: {pdfBuildError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {/* Auto PO PDF */}
            <label
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                includePoPdf
                  ? 'border-[#047857] bg-[#ECFDF5] text-[#065F46]'
                  : 'border-[#CBD5E1] bg-white text-[#475569]'
              }`}
            >
              <input
                type="checkbox"
                checked={includePoPdf}
                onChange={(e) => setIncludePoPdf(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#047857]"
              />
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate max-w-[200px]">{poPdfFileName}</span>
              {poPdfKb !== null && (
                <span className="text-[10px] font-mono-tabular opacity-80">({poPdfKb} KB)</span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (preparedPoPdf) {
                    triggerBlobDownload(preparedPoPdf.blob, preparedPoPdf.fileName);
                  } else {
                    downloadSupplierPOPdf(po, state);
                  }
                  setDownloadedPdfNotice(`Downloaded "${poPdfFileName}".`);
                }}
                className="ml-1 rounded p-0.5 hover:bg-[#D1FAE5] text-[#047857]"
                title="Download PO PDF only"
              >
                <Download className="h-3 w-3" />
              </button>
            </label>

            {/* Optional Linked Customer PI PDF */}
            {linkedPi && (
              <label
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                  includePiPdf
                    ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E40AF]'
                    : 'border-[#CBD5E1] bg-white text-[#475569]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={includePiPdf}
                  onChange={(e) => setIncludePiPdf(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#1D4ED8]"
                />
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate max-w-[180px]">{piPdfFileName}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (preparedPiPdf) {
                      triggerBlobDownload(preparedPiPdf.blob, preparedPiPdf.fileName);
                    } else {
                      generateCustomerPiPdf(linkedPi, state.settings);
                    }
                    setDownloadedPdfNotice(`Downloaded "${piPdfFileName}".`);
                  }}
                  className="ml-1 rounded p-0.5 hover:bg-[#DBEAFE] text-[#1D4ED8]"
                  title="Download PI PDF only"
                >
                  <Download className="h-3 w-3" />
                </button>
              </label>
            )}

            {/* Custom Layout / Artwork Attachments */}
            {layoutFiles.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#9E1B32]/30 bg-[#FFF1F2] px-2.5 py-1.5 text-[11px] font-semibold text-[#9E1B32]"
              >
                <Paperclip className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[180px]">{item.file.name}</span>
                <span className="text-[10px] opacity-75">
                  ({Math.max(1, Math.round(item.file.size / 1024))} KB)
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveLayoutFile(item.id)}
                  className="rounded p-0.5 hover:bg-[#FECDD3] cursor-pointer"
                  title="Remove attachment"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          {downloadedPdfNotice ? (
            <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1.5 text-[11px] font-medium text-[#065F46]">
              {downloadedPdfNotice}
            </div>
          ) : (
            <p className="text-[10.5px] text-[#64748B]">
              <strong>Open Draft (.eml)</strong> embeds the PO PDF (+ any attached layout) inside the draft file for Outlook/Mail App.{' '}
              <strong>Gmail Web</strong> pre-fills To/CC/Subject/Body &amp; downloads the PDF so you can drop it + your layout into Gmail (browsers block Gmail URLs from auto-attaching files).
            </p>
          )}
        </div>

        {/* Email Body */}
        <div>
          <label className={FORM_LABEL_CLS}>Email Body</label>
          <textarea
            rows={6}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="w-full rounded-lg border border-[#94A3B8] bg-white p-3 font-sans text-xs leading-relaxed text-[#0F172A] focus:outline-none focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/20"
          />
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBuildingDraft}
              onClick={handleDownloadEmlDraft}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#9E1B32] text-white text-xs font-bold hover:bg-[#7D1527] disabled:opacity-60 transition-colors cursor-pointer"
              title="Download editable .eml email draft with To, CC, Subject, Body & PO PDF/Layout attached inside"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>{isBuildingDraft ? 'Building Draft...' : 'Open Draft (.eml)'}</span>
            </button>

            <a
              href={gmailHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleWebOrAppLaunch}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold hover:bg-[#1E40AF] transition-colors"
              title="Open Gmail Compose with To, CC, Subject, Body + download PO PDF"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Gmail Web + Download PDF</span>
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>

            <a
              href={mailtoHref}
              onClick={handleWebOrAppLaunch}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#047857] bg-[#ECFDF5] text-xs font-bold text-[#047857] hover:bg-[#047857] hover:text-white transition-colors"
              title="Open default Mail app with To, CC, Subject, Body + download PO PDF"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Mail App</span>
            </a>

            <button
              type="button"
              onClick={handleCopyMailText}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-bold text-[#334155] hover:bg-[#F8FAFC] cursor-pointer"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#047857]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
};
