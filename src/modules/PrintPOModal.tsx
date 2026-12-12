import React, { useMemo, useRef } from 'react';
import {
  Building2,
  Download,
  FileCheck2,
  ImagePlus,
  MapPin,
  PackageCheck,
  Printer,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { SupplierPO, TaxInclusionMode } from '../types/erp';
import { deriveLegacyVdsTdsMode, formatPoTaxSummary } from '../utils/calculations';
import { buildOfficialPODocument, downloadSupplierPOPdf } from '../utils/poDocument';
import { MAINETTI_COMPANY_LOGO_PATH, normalizeUploadedLogoDataUrl } from '../utils/companyLogo';

interface PrintPOModalProps {
  po: SupplierPO | null;
  onClose: () => void;
}

export const PrintPOModal: React.FC<PrintPOModalProps> = ({ po, onClose }) => {
  const { state, upsertSupplierPO, updateSettings, notify } = useErp();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const activePo = useMemo(
    () => (po ? state.supplierPOs.find((p) => p.id === po.id) || po : null),
    [po, state.supplierPOs]
  );

  const doc = useMemo(
    () => (activePo ? buildOfficialPODocument(activePo, state) : null),
    [activePo, state]
  );

  if (!activePo || !doc) return null;

  const customLogoUri = state.settings.companyLogoDataUri;

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const normalizedUri = await normalizeUploadedLogoDataUrl(file);
      updateSettings({
        ...state.settings,
        companyLogoDataUri: normalizedUri,
      });
      notify('Company logo updated across the full ERP.', 'success');
    } catch {
      notify('Could not read uploaded logo image.', 'error');
    }
  };

  const handleResetLogo = () => {
    updateSettings({
      ...state.settings,
      companyLogoDataUri: undefined,
    });
    notify('Reverted to default company logo.', 'info');
  };

  const handleSetTaxModes = (nextVds: TaxInclusionMode, nextTds: TaxInclusionMode) => {
    if (doc.vdsMode === nextVds && doc.tdsMode === nextTds) return;
    upsertSupplierPO({
      ...activePo,
      vdsMode: nextVds,
      tdsMode: nextTds,
      vdsTdsMode: deriveLegacyVdsTdsMode(nextVds, nextTds),
    });
    notify(
      `Updated PO ${activePo.poNumber} tax terms to ${formatPoTaxSummary(nextVds, nextTds)}.`,
      'success'
    );
  };

  return (
    <Modal
      open={Boolean(activePo)}
      onClose={onClose}
      title={`Purchase Order — ${activePo.poNumber}`}
      subtitle={`${activePo.supplierName} · Linked PI: ${doc.piNumber} · Buyer: ${doc.retailer}`}
      maxWidthClass="max-w-5xl"
      isPrintModal
      headerActions={
        <div className="inline-flex flex-wrap items-center gap-2">
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={handleUploadLogo}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
            title="Upload or change your company logo for PO Print & PDF"
          >
            <ImagePlus className="h-3.5 w-3.5 text-[#9E1B32]" />
            <span>Change Logo</span>
          </button>
          {customLogoUri && (
            <button
              type="button"
              onClick={handleResetLogo}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
              title="Reset to default logo"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] font-semibold"
              title="Switch PO VDS Term"
            >
              <span className="text-[10px] font-bold text-[#475569]">VDS:</span>
              <button
                type="button"
                onClick={() => handleSetTaxModes('excluding', doc.tdsMode)}
                className={`rounded-md px-2 py-0.5 whitespace-nowrap transition-colors cursor-pointer ${
                  doc.vdsMode === 'excluding'
                    ? 'bg-[#9E1B32] text-white shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Excl
              </button>
              <button
                type="button"
                onClick={() => handleSetTaxModes('including', doc.tdsMode)}
                className={`rounded-md px-2 py-0.5 whitespace-nowrap transition-colors cursor-pointer ${
                  doc.vdsMode === 'including'
                    ? 'bg-[#047857] text-white shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Incl
              </button>
            </div>
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] font-semibold"
              title="Switch PO TDS Term"
            >
              <span className="text-[10px] font-bold text-[#475569]">TDS:</span>
              <button
                type="button"
                onClick={() => handleSetTaxModes(doc.vdsMode, 'excluding')}
                className={`rounded-md px-2 py-0.5 whitespace-nowrap transition-colors cursor-pointer ${
                  doc.tdsMode === 'excluding'
                    ? 'bg-[#9E1B32] text-white shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Excl
              </button>
              <button
                type="button"
                onClick={() => handleSetTaxModes(doc.vdsMode, 'including')}
                className={`rounded-md px-2 py-0.5 whitespace-nowrap transition-colors cursor-pointer ${
                  doc.tdsMode === 'including'
                    ? 'bg-[#047857] text-white shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Incl
              </button>
            </div>
          </div>
          <StatusBadge label={doc.poStatus} tone={getToneForStatus(doc.poStatus)} />
          <button
            type="button"
            onClick={() => downloadSupplierPOPdf(activePo, state)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Official PO</span>
          </button>
        </div>
      }
    >
      {/* Crisp Slate Preview Backdrop Framing an Executive White A4 Sheet */}
      <div className="-m-3.5 sm:-m-5 bg-[#F1F5F9] p-2.5 sm:p-6 print:m-0 print:bg-white print:p-0">
        <div className="mx-auto max-w-[960px] rounded-xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden print:max-w-none print:rounded-none print:border-0 print:shadow-none">
          {/* Top Corporate Accent Bar */}
          <div className="h-1.5 w-full bg-[#9E1B32]" />

          <div className="p-3 sm:p-6 space-y-2 text-[11px] leading-snug text-[#0F172A] print:p-2 print:space-y-3">
            {/* Top Letterhead & Metadata Card */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 pb-3 border-b border-[#E2E8F0]">
              <div className="space-y-1.5">
                <div
                  onClick={() => logoInputRef.current?.click()}
                  title="Click to upload or change company logo"
                  className="group relative inline-flex items-center overflow-hidden cursor-pointer rounded hover:ring-2 hover:ring-[#9E1B32]/30 print:hover:ring-0"
                >
                  <img
                    src={customLogoUri || MAINETTI_COMPANY_LOGO_PATH}
                    alt="Company Logo"
                    className={
                      customLogoUri
                        ? 'h-11 max-w-[260px] w-auto object-contain object-left select-none'
                        : 'h-12 w-auto object-contain -ml-3.5 -mt-2 select-none'
                    }
                  />
                  <span className="print:hidden opacity-0 group-hover:opacity-100 transition-opacity ml-2 rounded bg-[#0F172A]/80 px-2 py-0.5 text-[9.5px] font-semibold text-white">
                    Click to Change Logo
                  </span>
                </div>
                <div className="pt-1 space-y-0.5">
                  <p className="text-[11.5px] font-extrabold text-[#166534] tracking-tight">
                    {doc.companyLegalName}
                  </p>
                  <p className="text-[10.5px] text-[#475569]">
                    {doc.officeAddressLine1}, {doc.officeAddressLine2}
                  </p>
                  <p className="text-[10.5px] text-[#475569]">
                    Tel: <span className="font-mono-tabular text-[#334155]">{doc.officePhone}</span>
                    <span className="mx-1.5 text-[#CBD5E1]">|</span>
                    Web: <span className="text-[#334155]">{doc.officeWebsite}</span>
                  </p>
                  <div className="pt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#334155]">
                    <span>
                      <span className="font-semibold text-[#64748B]">BIN #:</span>{' '}
                      <span className="font-mono-tabular font-semibold">{doc.binNo}</span>
                    </span>
                    <span>
                      <span className="font-semibold text-[#64748B]">TIN #:</span>{' '}
                      <span className="font-mono-tabular font-semibold">{doc.tinNo}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Metadata Panel */}
              <div className="w-full sm:w-[310px] shrink-0 rounded-lg border border-[#CBD5E1] overflow-hidden shadow-2xs">
                <div className="bg-[#1E293B] px-3 py-1.5 text-center">
                  <span className="text-[13.5px] font-extrabold tracking-[0.14em] text-white">
                    PURCHASE ORDER
                  </span>
                </div>
                <table className="w-full border-collapse text-[10px]">
                  <tbody className="divide-y divide-[#E2E8F0]">
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B] w-[46%]">
                        MISP
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-bold text-[#0F172A]">
                        {doc.mispNo}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        Order Number
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-extrabold text-[#9E1B32]">
                        {doc.orderNumber}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        Order Date
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-medium text-[#0F172A]">
                        {doc.orderDateFormatted}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        Required Delivery
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#065F46]">
                        {doc.requiredDeliveryDateFormatted}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3-Card Party Block: Purchase From | Invoice To | Deliver To */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#9E1B32] bg-[#F8FAFC] px-2.5 py-1.5">
                  <Building2 className="h-3 w-3 text-[#9E1B32]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Purchase From
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[11px] font-bold text-[#0F172A]">{doc.supplierName}</p>
                  <p className="text-[9.8px] text-[#475569] leading-relaxed">
                    {doc.supplierAddress}
                  </p>
                  {(doc.supplierContact || doc.supplierEmail) && (
                    <p className="pt-0.5 text-[9.5px] text-[#64748B]">
                      {doc.supplierContact ? `Attn: ${doc.supplierContact}` : ''}
                      {doc.supplierContact && doc.supplierEmail ? ' · ' : ''}
                      {doc.supplierEmail}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#9E1B32] bg-[#F8FAFC] px-2.5 py-1.5">
                  <FileCheck2 className="h-3 w-3 text-[#9E1B32]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Invoice To
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[10.5px] font-bold text-[#0F172A]">{doc.invoiceToCompany}</p>
                  <p className="text-[9.8px] text-[#475569] leading-relaxed">
                    {doc.invoiceToAddress}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#047857] bg-[#F8FAFC] px-2.5 py-1.5">
                  <MapPin className="h-3 w-3 text-[#047857]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Deliver To
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[10.5px] font-bold text-[#0F172A]">{doc.deliverToCompany}</p>
                  <p className="text-[9.8px] text-[#475569] leading-relaxed">
                    {doc.deliverToAddress}
                  </p>
                </div>
              </div>
            </div>

            {/* 11-Column Official Specification Table */}
            <div className="overflow-x-auto rounded-lg border border-[#CBD5E1] print:overflow-visible">
              <table className="w-full border-collapse text-[10px] print:text-[8.3px]">
                <thead>
                  <tr className="bg-[#1E293B] text-white font-semibold">
                    <th className="border-r border-[#334155] px-2 py-2 text-left">
                      Style/Model
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-left whitespace-nowrap">
                      Product
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-left min-w-[165px]">
                      Product Description
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-left">
                      Color
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-left">
                      Size
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-center whitespace-nowrap">
                      Barcode
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-right whitespace-nowrap">
                      Order Qty
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-right">
                      Unit Price Per Pcs
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-right whitespace-nowrap">
                      Total Price
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-left">
                      Product Name (Only For Mushok)
                    </th>
                    <th className="px-2 py-2 text-center whitespace-nowrap">HS Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {doc.lines.map((line, index) => (
                    <tr
                      key={line.id}
                      className={`align-middle ${
                        index % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
                      }`}
                    >
                      <td className="border-r border-[#E2E8F0] px-2 py-2 font-mono-tabular font-semibold text-[#0F172A] break-words">
                        {line.styleModel}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 font-medium text-[#334155] whitespace-nowrap">
                        {line.product}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-[#334155] break-words">
                        {line.productDescription}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-[#334155]">
                        {line.color}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-[#334155] whitespace-nowrap">
                        {line.size}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-center font-mono-tabular text-[#475569]">
                        {line.barcode}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono-tabular font-semibold text-[#0F172A] whitespace-nowrap">
                        {line.orderQtyFormatted}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono-tabular text-[#334155] whitespace-nowrap">
                        {line.unitPricePerPcs}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 text-right font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
                        ${line.totalPrice}
                      </td>
                      <td className="border-r border-[#E2E8F0] px-2 py-2 font-medium text-[#334155] whitespace-nowrap">
                        {line.mushakProductName}
                      </td>
                      <td className="px-2 py-2 text-center font-mono-tabular text-[#475569] whitespace-nowrap">
                        {line.hsCode}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#1E293B] bg-[#F1F5F9] font-bold text-[#0F172A]">
                    <td
                      colSpan={6}
                      className="border-r border-[#CBD5E1] px-2.5 py-2 text-right uppercase tracking-wider text-[9.5px] text-[#334155]"
                    >
                      Grand Total
                    </td>
                    <td className="border-r border-[#CBD5E1] px-2 py-2 text-right font-mono-tabular whitespace-nowrap">
                      {doc.grandTotalQtyFormatted}
                    </td>
                    <td className="border-r border-[#CBD5E1] px-2 py-2 text-right text-[9.5px] font-semibold text-[#64748B] whitespace-nowrap">
                      USD Total
                    </td>
                    <td className="border-r border-[#CBD5E1] px-2 py-2 text-right font-mono-tabular text-[11px] font-extrabold text-[#9E1B32] whitespace-nowrap">
                      ${doc.grandTotalAmountFormatted}
                    </td>
                    <td colSpan={2} className="px-2 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Footer Compliance & Packet Label Format Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 page-break-inside-avoid">
              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#9E1B32] shrink-0" />
                  <span className="text-[10px] font-bold text-[#0F172A]">
                    {doc.termsHeader}
                  </span>
                </div>
                <div className="p-3 space-y-1 text-[9.8px] text-[#334155]">
                  {doc.termsList.slice(0, 6).map((term) => (
                    <p key={term}>{term}</p>
                  ))}
                  <p>
                    7. The price mentioned in this Purchase Order is{' '}
                    {doc.vdsMode === doc.tdsMode ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleSetTaxModes(
                              doc.vdsMode === 'excluding' ? 'including' : 'excluding',
                              doc.tdsMode
                            )
                          }
                          title="Click to toggle VDS (Excluding / Including)"
                          className="inline-flex items-center rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1 py-0.2 font-semibold text-[#9E1B32] hover:border-[#9E1B32] hover:bg-[#FFF1F2] transition-colors cursor-pointer print:border-0 print:bg-transparent print:p-0 print:font-normal print:text-[#334155]"
                        >
                          {doc.vdsMode} VDS
                        </button>
                        {' & '}
                        <button
                          type="button"
                          onClick={() =>
                            handleSetTaxModes(
                              doc.vdsMode,
                              doc.tdsMode === 'excluding' ? 'including' : 'excluding'
                            )
                          }
                          title="Click to toggle TDS (Excluding / Including)"
                          className="inline-flex items-center rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1 py-0.2 font-semibold text-[#9E1B32] hover:border-[#9E1B32] hover:bg-[#FFF1F2] transition-colors cursor-pointer print:border-0 print:bg-transparent print:p-0 print:font-normal print:text-[#334155]"
                        >
                          TDS
                        </button>
                        .
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleSetTaxModes(
                              doc.vdsMode === 'excluding' ? 'including' : 'excluding',
                              doc.tdsMode
                            )
                          }
                          title="Click to toggle VDS (Excluding / Including)"
                          className="inline-flex items-center rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1 py-0.2 font-semibold text-[#9E1B32] hover:border-[#9E1B32] hover:bg-[#FFF1F2] transition-colors cursor-pointer print:border-0 print:bg-transparent print:p-0 print:font-normal print:text-[#334155]"
                        >
                          {doc.vdsMode} VDS
                        </button>
                        {' and '}
                        <button
                          type="button"
                          onClick={() =>
                            handleSetTaxModes(
                              doc.vdsMode,
                              doc.tdsMode === 'excluding' ? 'including' : 'excluding'
                            )
                          }
                          title="Click to toggle TDS (Excluding / Including)"
                          className="inline-flex items-center rounded border border-[#CBD5E1] bg-[#F8FAFC] px-1 py-0.2 font-semibold text-[#9E1B32] hover:border-[#9E1B32] hover:bg-[#FFF1F2] transition-colors cursor-pointer print:border-0 print:bg-transparent print:p-0 print:font-normal print:text-[#334155]"
                        >
                          {doc.tdsMode} TDS
                        </button>
                        .
                      </>
                    )}
                  </p>
                  {doc.termsList.slice(7).map((term) => (
                    <p key={term}>{term}</p>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
                  <PackageCheck className="h-3.5 w-3.5 text-[#047857] shrink-0" />
                  <span className="text-[10px] font-bold text-[#0F172A]">
                    {doc.packetLabelHeader}
                  </span>
                </div>
                <div className="p-3 space-y-1 text-[9.8px] text-[#334155]">
                  {doc.packetLabelItems.map((item) => (
                    <p key={item}>{item}</p>
                  ))}
                </div>
              </div>
            </div>

            {/* Official Signature & Acceptance Footer */}
            <div className="grid grid-cols-3 gap-3 pt-8 pb-1 text-center page-break-inside-avoid">
              <div>
                <div className="border-t border-[#94A3B8] pt-1.5">
                  <p className="text-[10px] font-bold text-[#0F172A]">Prepared / Issued By</p>
                  <p className="text-[9px] text-[#64748B]">{doc.createdBy}</p>
                </div>
              </div>
              <div>
                <div className="border-t border-[#94A3B8] pt-1.5">
                  <p className="text-[10px] font-bold text-[#9E1B32]">Authorized Signatory</p>
                  <p className="text-[9px] text-[#64748B]">
                    For {doc.companyLegalName}
                  </p>
                </div>
              </div>
              <div>
                <div className="border-t border-[#94A3B8] pt-1.5">
                  <p className="text-[10px] font-bold text-[#0F172A]">Supplier Acceptance & Seal</p>
                  <p className="text-[9px] text-[#64748B] truncate">{doc.supplierName}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
