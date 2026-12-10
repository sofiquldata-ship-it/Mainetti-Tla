import React from 'react';
import { Printer } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { useErp } from '../context/ErpContext';
import { DeliveryChallan } from '../types/erp';
import { formatDate, formatNumber } from '../utils/calculations';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';

interface PrintCartonSlipModalProps {
  challan: DeliveryChallan | null;
  onClose: () => void;
}

export const PrintCartonSlipModal: React.FC<PrintCartonSlipModalProps> = ({
  challan,
  onClose,
}) => {
  const { state } = useErp();
  if (!challan) return null;
  const activeLogoUri = state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH;

  const totalCartons = Math.max(1, challan.cartonCount || 1);
  const slips = Array.from({ length: totalCartons }, (_, idx) => idx + 1);

  return (
    <Modal
      open={Boolean(challan)}
      onClose={onClose}
      title={`Carton Address Slips — ${challan.challanNo}`}
      subtitle={`${totalCartons} printable shipping carton labels`}
      maxWidthClass="max-w-4xl"
      isPrintModal
      headerActions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print Carton Slips</span>
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-2">
        {slips.map((cartonNo) => (
          <div
            key={cartonNo}
            className="page-break-inside-avoid rounded-lg border-2 border-[#0F172A] bg-white p-5 text-[#0F172A] space-y-3"
          >
            <div className="flex items-center justify-between gap-3 border-b-2 border-[#9E1B32] pb-2">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeLogoUri}
                  alt={state.settings.companyName}
                  className={
                    state.settings.companyLogoDataUri
                      ? 'h-9 max-w-[160px] w-auto object-contain shrink-0 select-none'
                      : 'h-9 w-auto object-contain shrink-0 select-none'
                  }
                />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#9E1B32] truncate">
                    {state.settings.companyName}
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    {state.settings.dhamraiStoreAddress || 'Central Store'} · Challan: {challan.challanNo} · Date: {formatDate(challan.deliveryDate)}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">Carton No</p>
                <p className="font-mono-tabular text-xl font-extrabold text-[#0F172A]">
                  {cartonNo} / {totalCartons}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-[#CBD5E1] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  Invoice To
                </p>
                <p className="text-base font-extrabold text-[#0F172A] mt-0.5">
                  {challan.customerName}
                </p>
                <p className="text-xs text-[#334155] mt-1">{challan.customerBillingAddress}</p>
              </div>
              <div className="rounded border border-[#CBD5E1] bg-[#FAFAFA] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  Deliver To
                </p>
                <p className="text-base font-extrabold text-[#9E1B32] mt-0.5">
                  {challan.customerDeliveryAddress}
                </p>
                <p className="text-xs text-[#334155] mt-1">
                  Van: <span className="font-mono-tabular font-bold">{challan.vehicleNo}</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded border border-[#CBD5E1] p-3 text-xs bg-[#F8FAFC]">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                  PI / Order Reference
                </span>
                <span className="font-mono-tabular text-sm font-extrabold text-[#0F172A]">
                  {challan.piNumber}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                  Retailer / Buyer
                </span>
                <span className="text-sm font-extrabold text-[#0F172A]">{challan.retailer}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                  Challan Total Qty
                </span>
                <span className="font-mono-tabular text-sm font-extrabold text-[#065F46]">
                  {formatNumber(challan.totalDispatchQty)} Pcs ({challan.deliveryClassification})
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
};
