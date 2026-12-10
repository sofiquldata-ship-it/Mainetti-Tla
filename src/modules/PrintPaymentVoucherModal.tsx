import React from 'react';
import { Printer } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { ErpSettings, SupplierPayment } from '../types/erp';
import { formatCurrencyBdt, formatDate } from '../utils/calculations';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';

interface PrintPaymentVoucherModalProps {
  payment: SupplierPayment | null;
  settings: ErpSettings;
  onClose: () => void;
}

export const PrintPaymentVoucherModal: React.FC<PrintPaymentVoucherModalProps> = ({
  payment,
  settings,
  onClose,
}) => {
  if (!payment) return null;

  return (
    <Modal
      open={Boolean(payment)}
      onClose={onClose}
      title={`Payment Voucher — ${payment.voucherNumber}`}
      subtitle={`${payment.supplierName} · ${formatDate(payment.paymentDate)}`}
      isPrintModal
      maxWidthClass="max-w-3xl"
      headerActions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print Voucher</span>
        </button>
      }
    >
      <div className="bg-white p-6 border border-[#E5E7EB] text-[#0F172A] space-y-2.5">
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#9E1B32] pb-4">
          <div className="space-y-1">
            <img
              src={settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH}
              alt={settings.companyName}
              className={
                settings.companyLogoDataUri
                  ? 'h-10 max-w-[220px] w-auto object-contain object-left select-none'
                  : 'h-10 w-auto object-contain -ml-2 select-none'
              }
            />
            <h1 className="text-lg font-extrabold text-[#9E1B32] uppercase tracking-tight">
              {settings.companyName}
            </h1>
            <p className="text-xs text-[#475569] mt-0.5">{settings.companyAddress}</p>
            <p className="text-[11px] font-mono-tabular text-[#475569] mt-0.5">
              BIN: {settings.binNo} | TIN: {settings.tinNo}
            </p>
          </div>
          <div className="text-right">
            <span className="inline-block px-3 py-1 rounded bg-[#9E1B32] text-white text-xs font-bold uppercase tracking-wider">
              Supplier Payment Voucher
            </span>
            <p className="text-sm font-mono-tabular font-bold mt-1.5">{payment.voucherNumber}</p>
            <p className="text-xs text-[#64748B]">Date: {formatDate(payment.paymentDate)}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 text-xs bg-[#FAFAFA] p-3.5 rounded-lg border border-[#E5E7EB]">
          <div className="space-y-1">
            <p className="text-[10px] font-bold uppercase text-[#64748B]">Payee / Supplier</p>
            <p className="font-bold text-sm">{payment.supplierName}</p>
            <p>Linked Bill: <span className="font-mono-tabular font-semibold">{payment.billRefNo}</span></p>
            <p>Linked PO: <span className="font-mono-tabular font-semibold">{payment.poNumber}</span></p>
          </div>
          <div className="space-y-1 sm:text-right print:text-right">
            <p className="text-[10px] font-bold uppercase text-[#64748B]">Disbursement Details</p>
            <p>Method: <span className="font-bold">{payment.paymentMethod}</span></p>
            <p>Bank / Account: <span className="font-mono-tabular">{payment.bankAccount}</span></p>
            <p>Ref / Cheque #: <span className="font-mono-tabular font-semibold">{payment.transactionRef}</span></p>
          </div>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[420px] print:min-w-0 text-xs border-collapse border border-[#CBD5E1]">
          <thead>
            <tr className="bg-[#F9EBEE] text-[#881337]">
              <th className="border border-[#CBD5E1] px-3 py-2 text-left">Particulars</th>
              <th className="border border-[#CBD5E1] px-3 py-2 text-right">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody className="font-mono-tabular">
            <tr>
              <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Gross Bill Value (PO Rate × Accepted Qty)</td>
              <td className="border border-[#CBD5E1] px-3 py-2 text-right">{formatCurrencyBdt(payment.grossBillBdt)}</td>
            </tr>
            <tr>
              <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Less: Statutory Withholding (VDS 10% + TDS 5%)</td>
              <td className="border border-[#CBD5E1] px-3 py-2 text-right text-[#9E1B32]">- {formatCurrencyBdt(payment.withholdingBdt)}</td>
            </tr>
            <tr className="bg-[#F8FAFC] font-semibold">
              <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Net Payable Bill Amount</td>
              <td className="border border-[#CBD5E1] px-3 py-2 text-right">{formatCurrencyBdt(payment.netPayableBdt)}</td>
            </tr>
            <tr className="bg-[#ECFDF5] font-bold text-[#065F46]">
              <td className="border border-[#CBD5E1] px-3 py-2.5 font-sans">Amount Paid Under This Voucher ({payment.status})</td>
              <td className="border border-[#CBD5E1] px-3 py-2.5 text-right text-sm">{formatCurrencyBdt(payment.paidAmountBdt)}</td>
            </tr>
            <tr>
              <td className="border border-[#CBD5E1] px-3 py-2 font-sans">Remaining Bill Balance After Payment</td>
              <td className="border border-[#CBD5E1] px-3 py-2 text-right">{formatCurrencyBdt(payment.remainingAmountBdt)}</td>
            </tr>
          </tbody>
        </table>
        </div>

        {payment.remarks && (
          <p className="text-xs text-[#475569]">
            <span className="font-semibold text-[#0F172A]">Remarks:</span> {payment.remarks}
          </p>
        )}

        <div className="grid grid-cols-3 gap-3 pt-10 text-center text-xs">
          <div className="border-t border-[#94A3B8] pt-1.5">
            <p className="font-semibold">{payment.createdBy}</p>
            <p className="text-[10px] text-[#64748B]">Prepared By (Accounts)</p>
          </div>
          <div className="border-t border-[#94A3B8] pt-1.5">
            <p className="font-semibold">Finance Manager</p>
            <p className="text-[10px] text-[#64748B]">Verified & Approved</p>
          </div>
          <div className="border-t border-[#94A3B8] pt-1.5">
            <p className="font-semibold">Receiver Signature</p>
            <p className="text-[10px] text-[#64748B]">Supplier Representative</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
