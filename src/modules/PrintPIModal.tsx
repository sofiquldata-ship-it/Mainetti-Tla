import React from 'react';
import { Building2, Download, FileText, Landmark, Mail, MapPin, Printer, Ship } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { CustomerPI } from '../types/erp';
import {
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';
import { generateCustomerPiPdf } from '../utils/generatePiPdf';

interface PrintPIModalProps {
  pi: CustomerPI | null;
  onClose: () => void;
  onOpenShortMail?: (pi: CustomerPI) => void;
}

export const PrintPIModal: React.FC<PrintPIModalProps> = ({ pi, onClose, onOpenShortMail }) => {
  const { state } = useErp();
  if (!pi) return null;

  const customLogoUri = state.settings.companyLogoDataUri;
  const currency = pi.currency || 'USD';
  const deliverToCompany =
    pi.deliveryToName && pi.deliveryToName.trim().length > 0 ? pi.deliveryToName : pi.customerName;
  const deliverToAddress = pi.customerDeliveryAddress || pi.customerAddress;
  const commercialTerms = [
    '1. Validity: This Proforma Invoice is valid for 15 (fifteen) days from the date of issue.',
    `2. Payment: Irrevocable Letter of Credit (L/C) at 30 days sight from delivery date / approved TT in favor of ${state.settings.companyName}.`,
    '3. Bank Charges: All bank charges outside beneficiary bank (including advising, confirmation, and discrepancy fees) are on applicant account.',
    '4. Tolerance: Quantity & value tolerance of +/- 5% is acceptable for custom-manufactured trims and labels.',
    '5. Lead Time: Production commences upon receipt of confirmed L/C or Purchase Order and approved artwork sign-off.',
    '6. Inspection & Claims: Any quality or quantity discrepancy must be reported in writing within 3 (three) working days of goods receipt at factory.',
    '7. Partial Shipment & Transshipment: Allowed unless expressly prohibited in the L/C.',
    `8. Taxes & Duties: VAT / Mushak 6.3 will be issued in compliance with NBR regulations against BIN ${state.settings.binNo || '—'} where applicable.`,
    '9. Force Majeure: Seller shall not be liable for delays caused by customs, port congestion, strikes, or events beyond reasonable control.',
    '10. Governing Law: This Proforma Invoice is governed by the laws of the People’s Republic of Bangladesh and ICC UCP 600.',
    ...(state.settings.piTermsNote?.trim() ? [`11. Special Note: ${state.settings.piTermsNote.trim()}`] : []),
  ];

  return (
    <Modal
      open={Boolean(pi)}
      onClose={onClose}
      title={`Proforma Invoice — ${pi.piNumber}`}
      subtitle={`${pi.customerName} · Buyer: ${pi.retailer}`}
      maxWidthClass="max-w-5xl"
      isPrintModal
      headerActions={
        <div className="inline-flex flex-wrap items-center gap-2">
          <StatusBadge label={pi.status} tone={getToneForStatus(pi.status)} />
          {onOpenShortMail && (
            <button
              type="button"
              onClick={() => onOpenShortMail(pi)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors cursor-pointer"
              title="Send Short Mail to Customer & Factory Operations"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Short Mail</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => generateCustomerPiPdf(pi, state.settings)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E293B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F172A] transition-colors cursor-pointer"
            title="Download Professional A4 PDF"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527] transition-colors cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print A4</span>
          </button>
        </div>
      }
    >
      {/* Executive A4 Sheet Framed on Crisp Slate Backdrop */}
      <div className="-m-3.5 sm:-m-5 bg-[#F1F5F9] p-2.5 sm:p-6 print:m-0 print:bg-white print:p-0">
        <div className="mx-auto max-w-[960px] rounded-xl border border-[#CBD5E1] bg-white shadow-sm overflow-hidden print:max-w-none print:rounded-none print:border-0 print:shadow-none">
          {/* Corporate Crimson or Draft Amber Accent Bar */}
          {!isCustomerPiApproved(pi) ? (
            <div className="bg-[#FFFBEB] border-b border-[#F59E0B] px-4 py-1.5 text-center text-[10.5px] font-extrabold uppercase tracking-wider text-[#92400E]">
              {pi.status.toUpperCase()} PROFORMA INVOICE — NOT APPROVED FOR PO / STOCK / DISPATCH
            </div>
          ) : (
            <div className="h-1.5 w-full bg-[#9E1B32]" />
          )}

          <div className="p-3.5 sm:p-6 space-y-3.5 text-[11px] leading-snug text-[#0F172A] print:p-2.5 print:space-y-2.5">
            {/* Top Letterhead & Structured PI Document Panel */}
            <div className="flex flex-col sm:flex-row print:flex-row sm:items-start sm:justify-between gap-3 pb-3.5 border-b border-[#E2E8F0]">
              <div className="space-y-1.5">
                <div className="inline-flex items-center overflow-hidden">
                  <img
                    src={customLogoUri || MAINETTI_COMPANY_LOGO_PATH}
                    alt={state.settings.companyName}
                    className={
                      customLogoUri
                        ? 'h-11 max-w-[260px] w-auto object-contain object-left select-none'
                        : 'h-12 w-auto object-contain -ml-3.5 -mt-2 select-none'
                    }
                  />
                </div>
                <div className="space-y-0.5">
                  <p className="text-[12px] font-extrabold text-[#9E1B32] tracking-tight">
                    {state.settings.companyName}
                  </p>
                  <p className="text-[10.5px] text-[#475569]">{state.settings.companyAddress}</p>
                  <p className="text-[10.5px] text-[#475569]">
                    Central Store: {state.settings.dhamraiStoreAddress}
                  </p>
                  <div className="pt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#334155]">
                    <span>
                      <span className="font-semibold text-[#64748B]">BIN #:</span>{' '}
                      <span className="font-mono-tabular font-semibold">
                        {state.settings.binNo}
                      </span>
                    </span>
                    <span>
                      <span className="font-semibold text-[#64748B]">TIN #:</span>{' '}
                      <span className="font-mono-tabular font-semibold">
                        {state.settings.tinNo}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Document Reference Box (Clean — PO Ref, Shipping & Payment moved below) */}
              <div className="w-full sm:w-[295px] print:w-[275px] shrink-0 rounded-lg border border-[#CBD5E1] overflow-hidden">
                <div className={`${!isCustomerPiApproved(pi) ? 'bg-[#B45309]' : 'bg-[#1E293B]'} px-3 py-1.5 text-center`}>
                  <span className="text-[13px] font-extrabold tracking-[0.14em] text-white uppercase">
                    {!isCustomerPiApproved(pi) ? `PROFORMA INVOICE (${pi.status.toUpperCase()})` : 'PROFORMA INVOICE'}
                  </span>
                </div>
                <table className="w-full border-collapse text-[10.5px]">
                  <tbody className="divide-y divide-[#E2E8F0]">
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B] w-[44%]">
                        PI Number
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-extrabold text-[#9E1B32]">
                        {pi.piNumber}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        PI Date
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {formatDate(pi.piDate)}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        Buyer / Retailer
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-bold text-[#0F172A]">
                        {pi.retailer || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="bg-[#F8FAFC] px-2.5 py-1.5 font-bold uppercase tracking-wider text-[9px] text-[#64748B]">
                        Est. Completion
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#065F46]">
                        {formatDate(pi.estCompletionDate)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2-Card Party Block: Invoice To (Applicant) & Deliver To (Consignee) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#9E1B32] bg-[#F8FAFC] px-3 py-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[#9E1B32]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Invoice To / Applicant
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[12px] font-bold text-[#0F172A]">{pi.customerName}</p>
                  <p className="text-[10.5px] text-[#475569] leading-relaxed">
                    {pi.customerAddress}
                  </p>
                  <p className="pt-0.5 text-[10px] text-[#334155]">
                    <span className="font-semibold text-[#64748B]">Customer BIN:</span>{' '}
                    <span className="font-mono-tabular font-semibold text-[#0F172A]">
                      {pi.customerBin || 'N/A'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#047857] bg-[#F8FAFC] px-3 py-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#047857]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Deliver To / Consignee
                  </span>
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="text-[12px] font-bold text-[#0F172A]">{deliverToCompany}</p>
                  <p className="text-[10.5px] text-[#475569] leading-relaxed">
                    {deliverToAddress}
                  </p>
                  <p className="pt-0.5 text-[10px] text-[#334155]">
                    <span className="font-semibold text-[#64748B]">Salesperson:</span>{' '}
                    <span className="font-semibold text-[#0F172A]">{pi.salesperson || '—'}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Line Items Table — Dedicated Customer PO Ref Column Included */}
            <div className="overflow-x-auto rounded-lg border border-[#CBD5E1] print:overflow-visible">
              <table className="w-full min-w-[680px] print:min-w-0 border-collapse text-[10.5px] print:text-[9px]">
                <thead>
                  <tr className="bg-[#1E293B] text-white">
                    <th className="border-r border-[#334155] px-2 py-2 text-center font-bold uppercase tracking-wider text-[9px] w-8">
                      #
                    </th>
                    <th className="border-r border-[#334155] px-2.5 py-2 text-left font-bold uppercase tracking-wider text-[9px] whitespace-nowrap">
                      Customer PO Ref
                    </th>
                    <th className="border-r border-[#334155] px-2.5 py-2 text-left font-bold uppercase tracking-wider text-[9px] whitespace-nowrap">
                      Product / SKU
                    </th>
                    <th className="border-r border-[#334155] px-2.5 py-2 text-left font-bold uppercase tracking-wider text-[9px]">
                      Technical Description
                    </th>
                    <th className="border-r border-[#334155] px-2 py-2 text-center font-bold uppercase tracking-wider text-[9px] whitespace-nowrap">
                      HS Code
                    </th>
                    <th className="border-r border-[#334155] px-2.5 py-2 text-right font-bold uppercase tracking-wider text-[9px] whitespace-nowrap">
                      Qty (Pcs)
                    </th>
                    <th className="border-r border-[#334155] px-2.5 py-2 text-right font-bold uppercase tracking-wider text-[9px] whitespace-nowrap">
                      Unit Price ({currency})
                    </th>
                    <th className="px-2.5 py-2 text-right font-bold uppercase tracking-wider text-[9px] whitespace-nowrap">
                      Total ({currency})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {pi.lines.map((line, idx) => {
                    const poRef = line.customerOrderRef || pi.customerOrderRef || '—';
                    const cleanedDesc = (line.description || '').replace(/_Unfold\b/gi, '');
                    const specMeta = [
                      line.productType,
                      line.productSize,
                      line.color ? `Color: ${line.color}` : '',
                      line.sizeMark ? `Size: ${line.sizeMark}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <tr key={line.id} className={idx % 2 === 1 ? 'bg-[#F8FAFC]/60' : 'bg-white'}>
                        <td className="border-r border-[#E2E8F0] px-2 py-2 text-center font-mono-tabular text-[#64748B]">
                          {idx + 1}
                        </td>
                        <td className="border-r border-[#E2E8F0] px-2.5 py-2 font-mono-tabular font-semibold text-[#0F172A] whitespace-nowrap">
                          {poRef}
                        </td>
                        <td className="border-r border-[#E2E8F0] px-2.5 py-2 font-mono-tabular">
                          <div className="font-semibold text-[#0F172A] whitespace-nowrap">
                            {line.productCode || line.artworkCode || '—'}
                          </div>
                          {line.artworkCode && line.artworkCode !== line.productCode && (
                            <div className="text-[9.5px] text-[#64748B] whitespace-nowrap">
                              {line.artworkCode}
                            </div>
                          )}
                        </td>
                        <td className="border-r border-[#E2E8F0] px-2.5 py-2">
                          {specMeta && (
                            <p className="font-semibold text-[#0F172A] text-[10px]">{specMeta}</p>
                          )}
                          <p className="text-[#334155] leading-snug">{cleanedDesc}</p>
                          {line.barcodeNo && (
                            <p className="text-[9.5px] font-mono-tabular text-[#64748B] mt-0.5">
                              Barcode: {line.barcodeNo}
                            </p>
                          )}
                        </td>
                        <td className="border-r border-[#E2E8F0] px-2 py-2 text-center font-mono-tabular text-[#334155] whitespace-nowrap">
                          {line.hsCode || '—'}
                        </td>
                        <td className="border-r border-[#E2E8F0] px-2.5 py-2 text-right font-mono-tabular font-semibold text-[#0F172A] whitespace-nowrap">
                          {formatNumber(line.qty)}
                        </td>
                        <td className="border-r border-[#E2E8F0] px-2.5 py-2 text-right font-mono-tabular text-[#334155] whitespace-nowrap">
                          ${line.unitPriceUsd.toFixed(4)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
                          {formatCurrencyUsd(line.lineTotalUsd)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-[#CBD5E1]">
                  {(pi.documentCost || 0) > 0 && (
                    <tr className="bg-[#FAFAFA] border-b border-[#E2E8F0]">
                      <td
                        colSpan={7}
                        className="border-r border-[#E2E8F0] px-2.5 py-1.5 text-right font-medium text-[#475569]"
                      >
                        Document Cost
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {formatCurrencyUsd(pi.documentCost || 0)}
                      </td>
                    </tr>
                  )}
                  {(pi.transportCost || 0) > 0 && (
                    <tr className="bg-[#FAFAFA] border-b border-[#E2E8F0]">
                      <td
                        colSpan={7}
                        className="border-r border-[#E2E8F0] px-2.5 py-1.5 text-right font-medium text-[#475569]"
                      >
                        Transport Cost
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {formatCurrencyUsd(pi.transportCost || 0)}
                      </td>
                    </tr>
                  )}
                  {(pi.freightCost || 0) > 0 && (
                    <tr className="bg-[#FAFAFA] border-b border-[#E2E8F0]">
                      <td
                        colSpan={7}
                        className="border-r border-[#E2E8F0] px-2.5 py-1.5 text-right font-medium text-[#475569]"
                      >
                        Freight Cost
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {formatCurrencyUsd(pi.freightCost || 0)}
                      </td>
                    </tr>
                  )}
                  {(pi.globalDiscountUsd || 0) > 0 && (
                    <tr className="bg-[#FAFAFA] border-b border-[#E2E8F0]">
                      <td
                        colSpan={7}
                        className="border-r border-[#E2E8F0] px-2.5 py-1.5 text-right font-medium text-[#047857]"
                      >
                        Discount
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono-tabular font-semibold text-[#047857]">
                        -{formatCurrencyUsd(pi.globalDiscountUsd || 0)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-[#F8FAFC]">
                    <td
                      colSpan={5}
                      className="border-r border-[#E2E8F0] px-2.5 py-2 text-right font-extrabold uppercase tracking-wide text-[#0F172A]"
                    >
                      Grand Total{' '}
                      <span className="font-mono-tabular font-semibold normal-case text-[#64748B]">
                        (Net Weight: {pi.totalNetWeightKgs.toFixed(2)} Kgs)
                      </span>
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2.5 py-2 text-right font-mono-tabular font-extrabold text-[#0F172A] whitespace-nowrap">
                      {formatNumber(pi.grandTotalQty)}
                    </td>
                    <td className="border-r border-[#E2E8F0] px-2.5 py-2 text-right text-[#94A3B8]">
                      —
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono-tabular font-extrabold text-[#9E1B32] text-xs whitespace-nowrap">
                      {formatCurrencyUsd(pi.grandTotalAmountUsd)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Amount in Words Highlight Banner */}
            <div className="rounded-lg border border-[#F2C6CE] bg-[#FDF4F5] px-3 py-2 flex flex-wrap items-baseline gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#9E1B32]">
                Amount in Words:
              </span>
              <span className="text-[11px] font-semibold italic text-[#0F172A]">
                {pi.amountInWords}
              </span>
            </div>

            {/* Below-PI Commercial Terms (Shipping Term / Mode & Payment Terms) + Bank Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2.5 page-break-inside-avoid">
              {/* Shipping Term / Mode & Payment Terms Card */}
              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#9E1B32] bg-[#F8FAFC] px-3 py-1.5">
                  <Ship className="h-3.5 w-3.5 text-[#9E1B32]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Payment &amp; Shipping Terms
                  </span>
                </div>
                <table className="w-full border-collapse text-[10.5px]">
                  <tbody className="divide-y divide-[#F1F5F9]">
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B] w-[42%]">
                        Payment Terms
                      </td>
                      <td className="px-3 py-1.5 font-bold text-[#0F172A]">
                        {pi.paymentTerms || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B]">
                        Shipping Term / Mode
                      </td>
                      <td className="px-3 py-1.5 font-bold text-[#0F172A]">
                        {[pi.shippingTerm, pi.shippingMode].filter(Boolean).join(' · ') || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B]">Currency</td>
                      <td className="px-3 py-1.5 font-mono-tabular font-bold text-[#0F172A]">
                        {currency}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B]">
                        Country of Origin
                      </td>
                      <td className="px-3 py-1.5 font-semibold text-[#334155]">Bangladesh</td>
                    </tr>
                    {pi.leadTimeDays ? (
                      <tr>
                        <td className="px-3 py-1.5 font-semibold text-[#64748B]">Lead Time</td>
                        <td className="px-3 py-1.5 font-mono-tabular font-semibold text-[#334155]">
                          {pi.leadTimeDays} Days
                        </td>
                      </tr>
                    ) : null}
                    {pi.remarks && (
                      <tr>
                        <td className="px-3 py-1.5 font-semibold text-[#64748B]">Remarks</td>
                        <td className="px-3 py-1.5 text-[#334155]">{pi.remarks}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Beneficiary Bank Details Card */}
              <div className="rounded-lg border border-[#CBD5E1] bg-white overflow-hidden">
                <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] border-l-[3px] border-l-[#1E293B] bg-[#F8FAFC] px-3 py-1.5">
                  <Landmark className="h-3.5 w-3.5 text-[#1E293B]" />
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#334155]">
                    Beneficiary Bank Details
                  </span>
                </div>
                <table className="w-full border-collapse text-[10.5px]">
                  <tbody className="divide-y divide-[#F1F5F9]">
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B] w-[36%]">
                        Beneficiary
                      </td>
                      <td className="px-3 py-1.5 font-bold text-[#0F172A]">
                        {state.settings.companyName}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B]">Bank &amp; Branch</td>
                      <td className="px-3 py-1.5 font-semibold text-[#0F172A]">
                        {state.settings.bankName} — {state.settings.bankBranch}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B]">Account No.</td>
                      <td className="px-3 py-1.5 font-mono-tabular font-bold text-[#0F172A]">
                        {state.settings.bankAccountNo}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-1.5 font-semibold text-[#64748B]">SWIFT Code</td>
                      <td className="px-3 py-1.5 font-mono-tabular font-bold text-[#9E1B32]">
                        {state.settings.bankSwift}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 10 Standard Commercial Terms & Conditions */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1.5 page-break-inside-avoid">
              <div className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-[#475569]" />
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#334155]">
                  Terms &amp; Conditions
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-5 gap-y-1 text-[9.5px] leading-snug text-[#334155]">
                {commercialTerms.map((term) => (
                  <p key={term}>{term}</p>
                ))}
              </div>
            </div>

            {/* Authorized Signatures */}
            <div className="grid grid-cols-2 gap-12 pt-10 pb-1 page-break-inside-avoid">
              <div className="border-t border-[#94A3B8] pt-1.5 text-center text-[10.5px]">
                <p className="font-bold text-[#0F172A]">Buyer / Applicant Acceptance</p>
                <p className="text-[10px] text-[#64748B]">{pi.customerName}</p>
              </div>
              <div className="border-t border-[#94A3B8] pt-1.5 text-center text-[10.5px]">
                <p className="font-bold text-[#9E1B32]">For {state.settings.companyName}</p>
                <p className="text-[10px] text-[#64748B]">
                  {state.settings.authorizedSignatory?.trim() || 'Authorized Signatory'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
