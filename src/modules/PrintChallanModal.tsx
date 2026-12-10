import React, { useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Download, MapPin, Printer } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { useErp } from '../context/ErpContext';
import { DeliveryChallan } from '../types/erp';
import {
  ChallanCopyMode,
  buildOfficialChallanDocument,
  downloadDeliveryChallanPdf,
} from '../utils/challanDocument';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';

interface PrintChallanModalProps {
  challan: DeliveryChallan | null;
  initialCopyMode?: ChallanCopyMode;
  onClose: () => void;
  onRequestFinalize?: (challan: DeliveryChallan) => void;
}

export const PrintChallanModal: React.FC<PrintChallanModalProps> = ({
  challan,
  initialCopyMode,
  onClose,
  onRequestFinalize,
}) => {
  const { state, logChallanPrint } = useErp();

  const activeChallan = useMemo(
    () => (challan ? state.deliveryChallans.find((c) => c.id === challan.id) || challan : null),
    [challan, state.deliveryChallans]
  );

  const isDraftChallan = activeChallan?.podStatus === 'Draft';
  const [overrideMode, setOverrideMode] = useState<ChallanCopyMode | null>(null);
  const [includeAllPiLines, setIncludeAllPiLines] = useState<boolean>(true);

  useEffect(() => {
    setOverrideMode(null);
    setIncludeAllPiLines(true);
  }, [challan?.id]);

  const effectiveCopyMode: ChallanCopyMode = useMemo(() => {
    if (!activeChallan) return 'final';
    if (isDraftChallan) return 'draft';
    if (overrideMode) return overrideMode;
    if (initialCopyMode) return initialCopyMode;
    return 'final';
  }, [activeChallan, isDraftChallan, overrideMode, initialCopyMode]);

  const doc = useMemo(
    () =>
      activeChallan
        ? buildOfficialChallanDocument(activeChallan, state, effectiveCopyMode, includeAllPiLines)
        : null,
    [activeChallan, state, effectiveCopyMode, includeAllPiLines]
  );

  if (!activeChallan || !doc) return null;

  const customLogoUri = state.settings.companyLogoDataUri;

  const handleClose = () => {
    setOverrideMode(null);
    onClose();
  };

  const handlePrint = () => {
    logChallanPrint(activeChallan, doc.isDraftCopy ? 'Draft' : 'Final');
    window.print();
  };

  const handleDownloadPdf = () => {
    logChallanPrint(activeChallan, doc.isDraftCopy ? 'Draft' : 'Final');
    downloadDeliveryChallanPdf(activeChallan, state, effectiveCopyMode, includeAllPiLines);
  };

  return (
    <Modal
      open={Boolean(activeChallan)}
      onClose={handleClose}
      title={
        doc.isDraftCopy
          ? `DRAFT COPY — Delivery Challan ${doc.challanNumber}`
          : `Final Delivery Challan / Gate Pass — ${doc.challanNumber}`
      }
      subtitle={`${doc.invoiceToName} · PI: ${doc.piNumber} · Van: ${doc.deliveryVanNo}`}
      maxWidthClass="max-w-5xl"
      isPrintModal
      headerActions={
        <div className="inline-flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setIncludeAllPiLines(true)}
              className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                includeAllPiLines
                  ? 'bg-[#1E293B] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
              title="Show all products of this PI (including 0-stock / not yet delivered items)"
            >
              All PI Items
            </button>
            <button
              type="button"
              onClick={() => setIncludeAllPiLines(false)}
              className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                !includeAllPiLines
                  ? 'bg-[#1E293B] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
              title="Show only items dispatched in this challan"
            >
              Dispatched Only
            </button>
          </div>

          {!isDraftChallan && (
            <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setOverrideMode('draft')}
                className={`rounded-md px-2 py-1 transition-colors ${
                  effectiveCopyMode === 'draft'
                    ? 'bg-[#B45309] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Draft Copy
              </button>
              <button
                type="button"
                onClick={() => setOverrideMode('final')}
                className={`rounded-md px-2 py-1 transition-colors ${
                  effectiveCopyMode === 'final'
                    ? 'bg-[#065F46] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Final Challan
              </button>
            </div>
          )}

          {isDraftChallan && onRequestFinalize && (
            <button
              type="button"
              onClick={() => {
                handleClose();
                onRequestFinalize(activeChallan);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] transition-colors cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Finalize + Packet Qty</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{doc.isDraftCopy ? 'Download Draft PDF' : 'Download Final PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer ${
              doc.isDraftCopy
                ? 'bg-[#B45309] hover:bg-[#92400E]'
                : 'bg-[#9E1B32] hover:bg-[#7D1527]'
            }`}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{doc.isDraftCopy ? 'Print Draft Copy' : 'Print Final Challan'}</span>
          </button>
        </div>
      }
    >
      {/* Crisp Executive A4 Sheet Preview */}
      <div className="-m-3.5 sm:-m-5 bg-[#F1F5F9] p-2.5 sm:p-6 print:m-0 print:bg-white print:p-0">
        <div className="mx-auto max-w-[960px] rounded-xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden print:max-w-none print:rounded-none print:border-0 print:shadow-none">
          {doc.isDraftCopy && (
            <div className="bg-[#FFFBEB] border-b border-[#F59E0B] px-4 py-1.5 text-center text-[10.5px] font-extrabold uppercase tracking-wider text-[#92400E]">
              DRAFT COPY — FOR INTERNAL CHECKING &amp; PACKET COUNTING ONLY
            </div>
          )}

          <div className="p-3 sm:p-5 space-y-2.5 text-[11px] leading-snug text-[#0F172A] print:p-2 print:space-y-2">
            {/* Top Letterhead & Metadata Card */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-2.5 border-b border-[#E2E8F0]">
              <div className="space-y-1.5">
                <div className="inline-flex items-center overflow-hidden">
                  <img
                    src={customLogoUri || MAINETTI_COMPANY_LOGO_PATH}
                    alt={doc.companyLegalName}
                    className={
                      customLogoUri
                        ? 'h-11 max-w-[260px] w-auto object-contain object-left select-none'
                        : 'h-12 w-auto object-contain -ml-3.5 -mt-2 select-none'
                    }
                  />
                </div>
                <div className="pt-1 space-y-0.5">
                  <p className="text-[11.5px] font-extrabold text-[#0F172A] tracking-tight">
                    {doc.companyLegalName}
                  </p>
                  <p className="text-[10.5px] text-[#475569]">{doc.factoryAddressLine1}</p>
                  <p className="text-[10.5px] text-[#475569]">{doc.factoryAddressLine2}</p>
                  <p className="text-[10.5px] font-mono-tabular text-[#334155]">
                    {doc.officePhone}
                  </p>
                </div>
              </div>

              {/* Right Metadata Panel */}
              <div className="w-full sm:w-[325px] shrink-0 rounded-lg border border-[#CBD5E1] overflow-hidden shadow-2xs">
                <div
                  className={`px-3 py-1.5 text-center ${
                    doc.isDraftCopy ? 'bg-[#B45309]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span className="text-[12px] font-extrabold tracking-[0.08em] text-white">
                    {doc.isDraftCopy
                      ? 'DELIVERY CHALLAN — DRAFT COPY'
                      : 'DELIVERY CHALLAN/GATE PASS'}
                  </span>
                </div>
                <table className="w-full border-collapse text-[10px]">
                  <tbody className="divide-y divide-[#E2E8F0]">
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B] w-[46%]">
                        DELIVERY DATE
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono-tabular font-medium text-[#0F172A]">
                        {doc.deliveryDateFormatted}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        PI-NUMBER
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono-tabular font-bold text-[#0F172A]">
                        {doc.piNumber}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        CHALLAN NUMBER
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono-tabular font-extrabold text-[#0F172A]">
                        {doc.challanNumber}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        RETAILER
                      </td>
                      <td className="px-2.5 py-1 text-right font-semibold text-[#0F172A]">
                        {doc.retailer}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        PRODUCTS
                      </td>
                      <td className="px-2.5 py-1 text-right font-semibold text-[#0F172A]">
                        {doc.productsCategory}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        NO OF DELIVERY
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono-tabular font-bold text-[#065F46]">
                        {doc.noOfDelivery}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        DELIVERY VAN NO
                      </td>
                      <td className="px-2.5 py-1 text-right font-mono-tabular font-bold text-[#0F172A]">
                        {doc.deliveryVanNo}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2-Card Party Block: INVOICE TO | DELIVER TO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
                  <Building2 className="h-3 w-3 text-[#475569]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    INVOICE TO (COMPANY NAME &amp; ADDRESS)
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[11.5px] font-bold text-[#0F172A]">{doc.invoiceToName}</p>
                  <p className="text-[10px] text-[#475569] leading-relaxed">
                    {doc.invoiceToAddress}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
                  <MapPin className="h-3 w-3 text-[#475569]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    DELIVER TO (COMPANY NAME &amp; ADDRESS)
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[11.5px] font-bold text-[#0F172A]">{doc.deliverToName}</p>
                  <p className="text-[10px] text-[#475569] leading-relaxed">
                    {doc.deliverToAddress}
                  </p>
                </div>
              </div>
            </div>

            {/* Measurement Bar + Clean Line Items Table */}
            <div className="rounded-lg border border-[#CBD5E1] overflow-hidden">
              <div className="bg-[#F8FAFC] border-b border-[#CBD5E1] px-3 py-1 flex items-center justify-center gap-3 text-[10px] font-bold uppercase tracking-wider text-[#334155]">
                <span>MEASUREMENT</span>
                <span className="font-mono-tabular text-[#0F172A]">{doc.measurementUnit}</span>
              </div>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[640px] print:min-w-0 border-collapse text-[10.5px]">
                  <thead>
                    <tr className="bg-[#1E293B] text-white text-[9.5px] uppercase tracking-wider">
                      <th className="px-2 py-1.5 text-center font-bold border-r border-[#334155] w-11">
                        SL NO
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold border-r border-[#334155] w-32">
                        STYLE NO
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold border-r border-[#334155] w-36">
                        MODEL/PRODUCT
                      </th>
                      <th className="px-2 py-1.5 text-left font-bold border-r border-[#334155]">
                        DESCRIPTION
                      </th>
                      <th className="px-2 py-1.5 text-right font-bold border-r border-[#334155] w-20">
                        ORDER QTY
                      </th>
                      <th className="px-2 py-1.5 text-right font-bold border-r border-[#334155] w-20">
                        DELIVERED QTY
                      </th>
                      <th className="px-2 py-1.5 text-right font-bold border-r border-[#334155] w-20">
                        DELIVERY QTY
                      </th>
                      <th className="px-2 py-1.5 text-right font-bold border-r border-[#334155] w-16">
                        PKT/BOX
                      </th>
                      <th className="px-2 py-1.5 text-right font-bold w-20">
                        BALANCE QTY
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {doc.lines.map((line, idx) => (
                      <tr
                        key={`${line.modelProduct}-${idx}`}
                        className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}
                      >
                        <td className="px-2 py-1.5 text-center font-mono-tabular border-r border-[#E2E8F0]">
                          {line.slNo}
                        </td>
                        <td className="px-2 py-1.5 font-mono-tabular font-semibold text-[#0F172A] border-r border-[#E2E8F0] break-words">
                          {line.styleNo}
                        </td>
                        <td className="px-2 py-1.5 font-mono-tabular font-bold text-[#0F172A] border-r border-[#E2E8F0] break-words">
                          {line.modelProduct}
                        </td>
                        <td className="px-2 py-1.5 text-[#1E293B] border-r border-[#E2E8F0] break-words">
                          {line.description}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono-tabular border-r border-[#E2E8F0]">
                          {line.orderQtyFormatted}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono-tabular text-[#475569] border-r border-[#E2E8F0]">
                          {line.deliveredQtyFormatted}
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono-tabular font-bold text-[#0F172A] border-r border-[#E2E8F0]">
                          {line.deliveryQtyFormatted}
                        </td>
                        {doc.isSharedCartonMode ? (
                          idx === 0 ? (
                            <td
                              rowSpan={doc.lines.length}
                              className="px-2 py-1.5 text-center align-middle font-mono-tabular font-bold text-[#065F46] bg-white border-r border-[#E2E8F0]"
                            >
                              {doc.sharedCartonCountFormatted}
                            </td>
                          ) : null
                        ) : (
                          <td className="px-2 py-1.5 text-right font-mono-tabular font-semibold text-[#065F46] border-r border-[#E2E8F0]">
                            {line.pktBoxFormatted}
                          </td>
                        )}
                        <td className="px-2 py-1.5 text-right font-mono-tabular text-[#475569]">
                          {line.balanceQtyFormatted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#F1F5F9] border-t-2 border-[#94A3B8] font-bold text-[11px]">
                      <td
                        colSpan={4}
                        className="px-3 py-1.5 text-center uppercase tracking-wider text-[#0F172A] border-r border-[#CBD5E1]"
                      >
                        TOTAL
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono-tabular text-[#0F172A] border-r border-[#CBD5E1]">
                        {doc.totalOrderQtyFormatted}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono-tabular text-[#475569] border-r border-[#CBD5E1]">
                        {doc.totalDeliveredQtyFormatted}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono-tabular font-extrabold text-[#0F172A] border-r border-[#CBD5E1]">
                        {doc.totalDeliveryQtyFormatted}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono-tabular font-extrabold text-[#065F46] border-r border-[#CBD5E1]">
                        {doc.totalPktBoxFormatted}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono-tabular text-[#0F172A]">
                        {doc.totalBalanceQtyFormatted}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Notes & Condition Certification */}
            <div className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-[9px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 divide-y sm:divide-y-0 sm:divide-x divide-[#CBD5E1]">
                <div className="sm:pr-3 leading-snug">
                  <p className="text-[#334155]">
                    <span className="font-bold text-[#0F172A] uppercase tracking-wider text-[8.5px] inline-flex items-center gap-1 mr-1">
                      <span className="h-1 w-1 rounded-full bg-[#9E1B32]"></span>
                      Receipt Note:
                    </span>
                    {doc.noteLeft}
                  </p>
                </div>
                <div className="pt-1.5 sm:pt-0 sm:pl-3 sm:text-right leading-snug">
                  <p className="text-[#334155]">
                    <span className="font-bold text-[#0F172A] uppercase tracking-wider text-[8.5px] mr-1">
                      Declaration:
                    </span>
                    {doc.noteRight}
                  </p>
                </div>
              </div>
            </div>

            {/* Two-Column Executive Signature Strip */}
            <div className="grid grid-cols-2 gap-8 pt-10 pb-1 text-center page-break-inside-avoid">
              <div className="flex flex-col items-center">
                <div className="w-56 border-t border-[#64748B] mb-1.5"></div>
                <p className="text-[10.5px] font-bold text-[#0F172A]">{doc.consigneeSignLabel}</p>
                <p className="text-[9px] text-[#64748B]">(Signature, Date &amp; Company Chop / Seal)</p>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-56 border-t border-[#64748B] mb-1.5"></div>
                <p className="text-[10.5px] font-bold text-[#0F172A]">{doc.authorisedSignLabel}</p>
                <p className="text-[9px] text-[#64748B]">Authorised Signatory</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
