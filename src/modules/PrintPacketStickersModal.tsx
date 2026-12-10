import React, { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { Modal } from '../components/ui/Modal';
import { useErp } from '../context/ErpContext';
import { SupplierPO } from '../types/erp';
import { formatNumber } from '../utils/calculations';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';

interface PrintPacketStickersModalProps {
  po: SupplierPO | null;
  onPrinted?: (po: SupplierPO) => void;
  onClose: () => void;
}

interface PacketStickerData {
  key: string;
  orderNumber: string;
  product: string;
  productDescription: string;
  color: string;
  size: string;
  quantity: number;
  packetNoLabel: string;
}

export const PrintPacketStickersModal: React.FC<PrintPacketStickersModalProps> = ({
  po,
  onPrinted,
  onClose,
}) => {
  const { state } = useErp();
  const activeLogoUri = state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH;
  const [selectedLineId, setSelectedLineId] = useState<string>('ALL');

  const stickers = useMemo<PacketStickerData[]>(() => {
    if (!po) return [];
    const list: PacketStickerData[] = [];
    const targetLines =
      selectedLineId === 'ALL' ? po.lines : po.lines.filter((l) => l.id === selectedLineId);

    for (const line of targetLines) {
      const pcsPerPkt = Math.max(1, line.pcsPerPacket);
      const totalPkts = Math.max(1, Math.ceil(line.orderQty / pcsPerPkt));
      let remaining = line.orderQty;

      for (let i = 1; i <= totalPkts; i++) {
        const qtyInThisPacket = Math.min(pcsPerPkt, remaining);
        remaining -= qtyInThisPacket;
        list.push({
          key: `${line.id}-pkt-${i}`,
          orderNumber: po.poNumber,
          product: line.productCode,
          productDescription: line.description,
          color: line.color || 'STD',
          size: line.sizeMark || 'FREE',
          quantity: qtyInThisPacket,
          packetNoLabel: `${i} of ${totalPkts}`,
        });
      }
    }
    return list;
  }, [po, selectedLineId]);

  if (!po) return null;

  return (
    <Modal
      open={Boolean(po)}
      onClose={onClose}
      title={`7-Point Packet Sticker Sheet — ${po.poNumber}`}
      subtitle={`${stickers.length} thermal packet stickers ready for print`}
      maxWidthClass="max-w-5xl"
      isPrintModal
      headerActions={
        <div className="flex items-center gap-2">
          <select
            value={selectedLineId}
            onChange={(e) => setSelectedLineId(e.target.value)}
            className="h-8 px-2.5 text-xs rounded border border-[#94A3B8] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
          >
            <option value="ALL">All PO Lines ({po.totalPackets} pkts)</option>
            {po.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.productCode} ({l.totalPackets} pkts)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (onPrinted && po) onPrinted(po);
              window.print();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Packet Stickers</span>
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {stickers.map((s) => (
          <div
            key={s.key}
            className="page-break-inside-avoid rounded-md border-2 border-[#0F172A] bg-white p-3 text-[#0F172A]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#0F172A] pb-1.5 mb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <img
                  src={activeLogoUri}
                  alt={state.settings.companyName}
                  className="h-5 w-auto max-w-[90px] object-contain shrink-0 select-none"
                />
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#9E1B32] truncate">
                  {state.settings.companyName}
                </span>
              </div>
              <span className="font-mono-tabular text-xs font-extrabold bg-[#0F172A] text-white px-2 py-0.5 rounded shrink-0">
                PKT {s.packetNoLabel}
              </span>
            </div>

            <table className="w-full text-[11px] border-collapse">
              <tbody>
                <tr className="border-b border-[#E2E8F0]">
                  <td className="py-1 pr-2 font-bold text-[#475569] w-32">1. Order Number:</td>
                  <td className="py-1 font-mono-tabular font-bold text-[#0F172A]">
                    {s.orderNumber}
                  </td>
                </tr>
                <tr className="border-b border-[#E2E8F0]">
                  <td className="py-1 pr-2 font-bold text-[#475569]">2. Product:</td>
                  <td className="py-1 font-mono-tabular font-bold text-[#9E1B32]">{s.product}</td>
                </tr>
                <tr className="border-b border-[#E2E8F0]">
                  <td className="py-1 pr-2 font-bold text-[#475569] align-top">
                    3. Product Desc:
                  </td>
                  <td className="py-1 text-[10px] font-semibold break-all leading-tight">
                    {s.productDescription}
                  </td>
                </tr>
                <tr className="border-b border-[#E2E8F0]">
                  <td className="py-1 pr-2 font-bold text-[#475569]">4. Color:</td>
                  <td className="py-1 font-semibold">{s.color}</td>
                </tr>
                <tr className="border-b border-[#E2E8F0]">
                  <td className="py-1 pr-2 font-bold text-[#475569]">5. Size:</td>
                  <td className="py-1 font-semibold">{s.size}</td>
                </tr>
                <tr className="border-b border-[#E2E8F0]">
                  <td className="py-1 pr-2 font-bold text-[#475569]">6. Quantity:</td>
                  <td className="py-1 font-mono-tabular text-sm font-extrabold">
                    {formatNumber(s.quantity)} Pcs
                  </td>
                </tr>
                <tr>
                  <td className="py-1 pr-2 font-bold text-[#475569]">7. Packet No:</td>
                  <td className="py-1 font-mono-tabular font-extrabold text-[#0F172A]">
                    {s.packetNoLabel}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </Modal>
  );
};
