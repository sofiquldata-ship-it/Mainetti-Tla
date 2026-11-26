import React from 'react';
import { Printer } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { useErp } from '../context/ErpContext';
import { CustomerPI } from '../types/erp';
import { formatCurrencyUsd, formatNumber } from '../utils/calculations';

interface PrintPIModalProps {
  pi: CustomerPI | null;
  onClose: () => void;
}

const COMMERCIAL_TERMS = [
  '1. Validity: This Proforma Invoice is valid for 15 (fifteen) days from the date of issue.',
  '2. Payment: Irrevocable Letter of Credit (L/C) at 30 days sight from delivery date / approved TT in favor of Mainetti TLA Solutions Bangladesh Pvt. Ltd.',
  '3. Bank Charges: All bank charges outside beneficiary bank (including advising, confirmation, and discrepancy fees) are on applicant account.',
  '4. Tolerance: Quantity & value tolerance of +/- 5% is acceptable for custom-manufactured trims and labels.',
  '5. Lead Time: Production commences upon receipt of confirmed L/C or Purchase Order and approved artwork sign-off.',
  '6. Inspection & Claims: Any quality or quantity discrepancy must be reported in writing within 3 (three) working days of goods receipt at factory.',
  '7. Partial Shipment & Transshipment: Allowed unless expressly prohibited in the L/C.',
  '8. Taxes & Duties: VAT / Mushak 6.3 will be issued in compliance with NBR regulations against BIN 004781902-0406 where applicable.',
  '9. Force Majeure: Seller shall not be liable for delays caused by customs, port congestion, strikes, or events beyond reasonable control.',
  '10. Governing Law: This Proforma Invoice is governed by the laws of the People’s Republic of Bangladesh and ICC UCP 600.',
];

export const PrintPIModal: React.FC<PrintPIModalProps> = ({ pi, onClose }) => {
  const { state } = useErp();
  if (!pi) return null;

  return (
    <Modal
      open={Boolean(pi)}
      onClose={onClose}
      title={`Proforma Invoice — ${pi.piNumber}`}
      subtitle={`${pi.customerName} · ${pi.retailer}`}
      maxWidthClass="max-w-4xl"
      isPrintModal
      headerActions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print PI (A4)</span>
        </button>
      }
    >
      <div className="bg-white text-[#0F172A] text-xs leading-relaxed space-y-2.5 p-2">
        {/* Letterhead */}
        <div className="flex flex-col sm:flex-row print:flex-row items-start justify-between gap-2 border-b-2 border-[#9E1B32] pb-3">
          <div>
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#9E1B32]">
              {state.settings.companyName}
            </h1>
            <p className="text-[11px] text-[#334155]">{state.settings.companyAddress}</p>
            <p className="text-[11px] text-[#334155]">
              Central Store: {state.settings.dhamraiStoreAddress}
            </p>
            <p className="text-[11px] font-semibold text-[#0F172A] mt-0.5">
              BIN: {state.settings.binNo} · TIN: {state.settings.tinNo}
            </p>
          </div>
          <div className="sm:text-right print:text-right">
            <p className="text-base font-extrabold uppercase tracking-wider text-[#0F172A]">
              PROFORMA INVOICE
            </p>
            <p className="font-mono-tabular text-sm font-bold text-[#9E1B32] mt-0.5">
              {pi.piNumber}
            </p>
            <p className="text-[11px] text-[#475569]">Date: {pi.piDate}</p>
          </div>
        </div>

        {/* Party & Commercial Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2">
          <div className="rounded border border-[#CBD5E1] p-3 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Invoice To / Applicant
            </p>
            <p className="text-sm font-bold text-[#0F172A]">{pi.customerName}</p>
            <p className="text-[11px] text-[#334155]">{pi.customerAddress}</p>
            <p className="text-[11px] text-[#334155]">
              Deliver To:{' '}
              {pi.deliveryToName && pi.deliveryToName !== pi.customerName
                ? `${pi.deliveryToName}${pi.customerDeliveryAddress ? ` — ${pi.customerDeliveryAddress}` : ''}`
                : pi.customerDeliveryAddress || pi.customerAddress}
            </p>
            <p className="text-[11px] font-semibold text-[#0F172A]">
              Customer BIN: {pi.customerBin || 'N/A'}
            </p>
          </div>

          <div className="rounded border border-[#CBD5E1] p-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
            <div>
              <span className="text-[#64748B] block">Buyer / Retailer</span>
              <span className="font-bold text-[#0F172A]">{pi.retailer}</span>
            </div>
            <div>
              <span className="text-[#64748B] block">Customer PO Ref</span>
              <span className="font-mono-tabular font-bold text-[#0F172A]">
                {pi.customerOrderRef || 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-[#64748B] block">Shipping Term / Mode</span>
              <span className="font-semibold text-[#0F172A]">
                {pi.shippingTerm} · {pi.shippingMode}
              </span>
            </div>
            <div>
              <span className="text-[#64748B] block">Est. Completion</span>
              <span className="font-semibold text-[#0F172A]">{pi.estCompletionDate}</span>
            </div>
            <div className="col-span-2">
              <span className="text-[#64748B] block">Payment Terms</span>
              <span className="font-semibold text-[#0F172A]">{pi.paymentTerms}</span>
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[600px] print:min-w-0 border-collapse border border-[#CBD5E1] text-[11px]">
          <thead>
            <tr className="bg-[#F9EBEE] text-[#881337]">
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-center w-8">#</th>
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-left">Artwork / SKU</th>
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-left">Technical Description</th>
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-center">HS Code</th>
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">Qty (Pcs)</th>
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">Unit Price (USD)</th>
              <th className="border border-[#CBD5E1] px-2 py-1.5 text-right">Total (USD)</th>
            </tr>
          </thead>
          <tbody>
            {pi.lines.map((line, idx) => (
              <tr key={line.id}>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-center tabular-nums">
                  {idx + 1}
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 font-mono-tabular font-semibold text-[#0F172A]">
                  {line.customerOrderRef || pi.customerOrderRef || '—'}
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 break-all">
                  {(line.productType || line.productSize) && (
                    <p className="font-semibold text-[#0F172A]">
                      {line.productType || ''}
                      {line.productType && line.productSize ? ' · ' : ''}
                      {line.productSize || ''}
                    </p>
                  )}
                  <p>{(line.description || '').replace(/_Unfold\b/gi, '')}</p>
                  {line.barcodeNo && (
                    <p className="text-[10px] font-mono-tabular text-[#475569]">
                      Barcode: {line.barcodeNo}
                    </p>
                  )}
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-center font-mono-tabular">
                  {line.hsCode}
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-right font-mono-tabular font-semibold">
                  {formatNumber(line.qty)}
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-right font-mono-tabular">
                  ${line.unitPriceUsd.toFixed(4)}
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-right font-mono-tabular font-bold">
                  {formatCurrencyUsd(line.lineTotalUsd)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {(pi.documentCost || 0) > 0 && (
              <tr className="bg-[#FAFAFA]">
                <td colSpan={6} className="border border-[#CBD5E1] px-2 py-1.5 text-right font-medium text-[#475569]">
                  Document Cost
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-right font-mono-tabular">
                  {formatCurrencyUsd(pi.documentCost || 0)}
                </td>
              </tr>
            )}
            {(pi.transportCost || 0) > 0 && (
              <tr className="bg-[#FAFAFA]">
                <td colSpan={6} className="border border-[#CBD5E1] px-2 py-1.5 text-right font-medium text-[#475569]">
                  Transport Cost
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-right font-mono-tabular">
                  {formatCurrencyUsd(pi.transportCost || 0)}
                </td>
              </tr>
            )}
            {(pi.freightCost || 0) > 0 && (
              <tr className="bg-[#FAFAFA]">
                <td colSpan={6} className="border border-[#CBD5E1] px-2 py-1.5 text-right font-medium text-[#475569]">
                  Freight Cost
                </td>
                <td className="border border-[#CBD5E1] px-2 py-1.5 text-right font-mono-tabular">
                  {formatCurrencyUsd(pi.freightCost || 0)}
                </td>
              </tr>
            )}
            <tr className="bg-[#F8FAFC] font-bold">
              <td colSpan={4} className="border border-[#CBD5E1] px-2 py-2 text-right">
                GRAND TOTAL (Net Weight: {pi.totalNetWeightKgs.toFixed(2)} Kgs)
              </td>
              <td className="border border-[#CBD5E1] px-2 py-2 text-right font-mono-tabular">
                {formatNumber(pi.grandTotalQty)}
              </td>
              <td className="border border-[#CBD5E1] px-2 py-2 text-right">—</td>
              <td className="border border-[#CBD5E1] px-2 py-2 text-right font-mono-tabular text-[#9E1B32] text-xs">
                {formatCurrencyUsd(pi.grandTotalAmountUsd)}
              </td>
            </tr>
          </tfoot>
        </table>
        </div>

        {/* Amount in Words & Bank Details */}
        <div className="rounded border border-[#CBD5E1] bg-[#FAFAFA] p-3 space-y-2">
          <p className="text-xs">
            <span className="font-bold text-[#0F172A]">Amount in Words: </span>
            <span className="font-semibold italic text-[#881337]">{pi.amountInWords}</span>
          </p>
          <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 text-[11px]">
            <div>
              <p className="font-bold uppercase text-[#64748B] text-[10px]">
                Beneficiary Bank Details
              </p>
              <p className="font-bold text-[#0F172A]">
                {state.settings.bankName} — {state.settings.bankBranch}
              </p>
              <p>
                A/C No: <span className="font-mono-tabular font-bold">{state.settings.bankAccountNo}</span> · SWIFT:{' '}
                <span className="font-mono-tabular font-bold">{state.settings.bankSwift}</span>
              </p>
            </div>
            <div>
              <p className="font-bold uppercase text-[#64748B] text-[10px]">
                Beneficiary & Origin
              </p>
              <p className="font-semibold text-[#0F172A]">{state.settings.companyName}</p>
              <p>Country of Origin: Bangladesh · Salesperson: {pi.salesperson}</p>
            </div>
          </div>
        </div>

        {/* 10 Commercial Terms & Conditions */}
        <div className="space-y-1 page-break-inside-avoid">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
            Terms & Conditions
          </p>
          <div className="grid grid-cols-1 gap-0.5 text-[10px] text-[#334155]">
            {COMMERCIAL_TERMS.map((term) => (
              <p key={term}>{term}</p>
            ))}
          </div>
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-2 gap-12 pt-8 page-break-inside-avoid">
          <div className="border-t border-[#94A3B8] pt-1.5 text-center text-[11px]">
            <p className="font-bold text-[#0F172A]">Buyer / Applicant Acceptance</p>
            <p className="text-[#64748B]">{pi.customerName}</p>
          </div>
          <div className="border-t border-[#94A3B8] pt-1.5 text-center text-[11px]">
            <p className="font-bold text-[#9E1B32]">For Mainetti TLA Solutions Bangladesh Pvt. Ltd.</p>
            <p className="text-[#64748B]">Authorized Signatory</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
