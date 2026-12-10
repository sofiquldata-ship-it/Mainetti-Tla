import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, History, PackageCheck, Plus, Printer, Save, Truck, X } from 'lucide-react';
import { DateInput } from '../ui/DateInput';
import { AuditLogEntry, DeliveryChallan, VehicleMaster } from '../../types/erp';
import { formatDate, formatNumber } from '../../utils/calculations';
import { useErp } from '../../context/ErpContext';
import {
  buildChallanHistory,
  exportChallanHistoryToCsv,
  isDraftChallan,
} from '../../utils/challanAuditGuard';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../../utils/uiStyles';
import { ChangeHistoryMatrixTable } from '../history/ChangeHistoryMatrixTable';

// ============================================================================
// 1. FINALIZE DRAFT CHALLAN WITH PACKET QTY MODAL
// ============================================================================
interface FinalizeChallanPacketModalProps {
  challan: DeliveryChallan | null;
  vehicles: VehicleMaster[];
  onClose: () => void;
  onConfirmFinalize: (params: {
    challanId: string;
    linePacketQtys: Record<string, number>;
    cartonCount: number;
    deliveryDate: string;
    vehicleNo: string;
    driverName: string;
    driverPhone: string;
    remarks: string;
    openPrintAfter: boolean;
  }) => void;
}

export const FinalizeChallanPacketModal: React.FC<FinalizeChallanPacketModalProps> = ({
  challan,
  vehicles,
  onClose,
  onConfirmFinalize,
}) => {
  const { upsertVehicle, notify } = useErp();
  const [linePackets, setLinePackets] = useState<Record<string, number>>({});
  const [cartonCount, setCartonCount] = useState(0);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');

  const [newVehicleModalOpen, setNewVehicleModalOpen] = useState(false);
  const [newVehForm, setNewVehForm] = useState<Omit<VehicleMaster, 'id'>>({
    vehicleCode: `VEH-${String(vehicles.length + 1).padStart(2, '0')}`,
    vehicleNumber: '',
    vehicleType: 'Covered Van',
    driverName: '',
    driverPhone: '',
    capacityKg: 3000,
    ownershipType: 'Company Owned',
    status: 'Available',
  });

  useEffect(() => {
    if (!challan) return;
    const init: Record<string, number> = {};
    challan.lines.forEach((l) => {
      const key = l.piLineId || l.productCodeErp;
      init[key] = Math.max(0, Number(l.packetQty) || 0);
    });
    setLinePackets(init);
    setCartonCount(Math.max(0, Number(challan.cartonCount) || 0));
    setDeliveryDate(challan.deliveryDate);
    setVehicleNo(challan.vehicleNo);
    setDriverName(challan.driverName || '');
    setDriverPhone(challan.driverPhone || '');
    setRemarks(challan.remarks || '');
    setError('');
  }, [challan]);

  if (!challan) return null;

  const totalPackets = challan.lines.reduce((s, l) => {
    const key = l.piLineId || l.productCodeErp;
    return s + Math.max(0, Math.round(Number(linePackets[key]) || 0));
  }, 0);

  const handleVehicleChange = (nextVeh: string) => {
    setVehicleNo(nextVeh);
    const match = vehicles.find(
      (v) => v.vehicleNumber.trim().toUpperCase() === nextVeh.trim().toUpperCase()
    );
    if (match) {
      setDriverName(match.driverName);
      setDriverPhone(match.driverPhone);
    }
  };

  const submit = (openPrintAfter: boolean) => {
    const cleanCarton = Math.max(0, Math.round(Number(cartonCount) || 0));
    if (totalPackets <= 0 && cleanCarton <= 0) {
      setError('Please enter Packet Qty or Total Carton / Box (> 0) before finalizing.');
      return;
    }
    setError('');
    onConfirmFinalize({
      challanId: challan.id,
      linePacketQtys: linePackets,
      cartonCount: cleanCarton,
      deliveryDate,
      vehicleNo,
      driverName,
      driverPhone,
      remarks,
      openPrintAfter,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#065F46] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <PackageCheck className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                Finalize Delivery Challan — {challan.challanNo}
              </h2>
              <p className="text-[11px] text-white/85 truncate">
                {challan.customerName} · PI {challan.piNumber} · {formatNumber(challan.totalDispatchQty)} Pcs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className={FORM_LABEL_CLS}>Final Delivery Date *</label>
              <DateInput
                value={deliveryDate}
                onChange={setDeliveryDate}
                className={FORM_INPUT_CLS}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={FORM_LABEL_CLS}>Vehicle / Van No *</label>
                <button
                  type="button"
                  onClick={() => setNewVehicleModalOpen(true)}
                  className="text-[11px] font-bold text-[#065F46] hover:underline inline-flex items-center gap-0.5"
                  title="Add New Vehicle"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New</span>
                </button>
              </div>
              <select
                value={vehicleNo}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__ADD_NEW__') {
                    setNewVehicleModalOpen(true);
                    return;
                  }
                  handleVehicleChange(val);
                }}
                className={`${FORM_INPUT_CLS} font-mono-tabular uppercase font-bold`}
              >
                <option value="" />
                <option value="__ADD_NEW__">+ Add New Vehicle...</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.vehicleNumber}>
                    {v.vehicleNumber}
                  </option>
                ))}
                {vehicleNo && !vehicles.some((v) => v.vehicleNumber === vehicleNo) && (
                  <option value={vehicleNo}>{vehicleNo}</option>
                )}
              </select>
            </div>
            <div>
              <label className={FORM_LABEL_CLS}>Total Carton / Box</label>
              <input
                type="number"
                min={0}
                value={cartonCount || ''}
                onChange={(e) => {
                  setCartonCount(Math.max(0, Math.round(Number(e.target.value) || 0)));
                  if (error) setError('');
                }}
                placeholder="0"
                className={`${FORM_INPUT_CLS} font-mono-tabular font-bold text-[#065F46]`}
              />
            </div>
            <div>
              <label className={FORM_LABEL_CLS}>Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional final gate note..."
                className={FORM_INPUT_CLS}
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0]">
                <tr className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                  <th className="py-2 px-2.5 text-left">SKU / Product</th>
                  <th className="py-2 px-2.5 text-right">Dispatch Qty (Pcs)</th>
                  <th className="py-2 px-2.5 text-right w-32">Packet Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {challan.lines.map((line, idx) => {
                  const key = line.piLineId || line.productCodeErp;
                  const val = linePackets[key] ?? 0;
                  return (
                    <tr key={key}>
                      <td className="py-2 px-2.5">
                        <p className="font-mono-tabular font-bold text-[#9E1B32]">
                          {line.productCode}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {line.color} / {line.sizeMark}
                        </p>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-tabular font-bold text-[#0F172A]">
                        {formatNumber(line.dispatchQty)}
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          autoFocus={idx === 0}
                          value={val || ''}
                          onChange={(e) => {
                            const next = Math.max(0, Math.round(Number(e.target.value) || 0));
                            setLinePackets((prev) => ({ ...prev, [key]: next }));
                            if (error) setError('');
                          }}
                          placeholder="0"
                          className="h-8 w-24 rounded border border-[#CBD5E1] bg-white px-2 text-right font-mono-tabular font-bold text-[#065F46] focus:border-[#065F46] focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#ECFDF5] border-t border-[#A7F3D0] font-bold text-xs">
                  <td className="py-2 px-2.5 text-[#065F46]">
                    Total {cartonCount > 0 ? `(${formatNumber(cartonCount)} Carton/Box)` : ''}
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono-tabular text-[#0F172A]">
                    {formatNumber(challan.totalDispatchQty)} Pcs
                  </td>
                  <td className="py-2 px-2.5 text-right font-mono-tabular text-[#065F46]">
                    {formatNumber(totalPackets)} Pkts
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {error && <p className="text-xs font-semibold text-[#DC2626]">{error}</p>}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => submit(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#065F46] bg-white px-3.5 py-2 text-xs font-semibold text-[#065F46] hover:bg-[#ECFDF5]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Finalize Only</span>
            </button>
            <button
              type="button"
              onClick={() => submit(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] px-4 py-2 text-xs font-semibold text-white"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Finalize &amp; Print Final Challan</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Vehicle Modal */}
      {newVehicleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#E5E7EB] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#065F46] text-white">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4" />
                <h2 className="text-sm font-bold">Add New Fleet Vehicle / Van</h2>
              </div>
              <button
                type="button"
                onClick={() => setNewVehicleModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmedNum = newVehForm.vehicleNumber.trim().toUpperCase();
                if (!trimmedNum) {
                  notify('Vehicle Number is required.', 'error');
                  return;
                }
                const exists = vehicles.some(
                  (v) => v.vehicleNumber.trim().toUpperCase() === trimmedNum
                );
                if (exists) {
                  notify(`Vehicle "${trimmedNum}" already exists.`, 'error');
                  return;
                }

                const vehId = `veh-${Date.now()}`;
                const payload: VehicleMaster = {
                  ...newVehForm,
                  id: vehId,
                  vehicleNumber: trimmedNum,
                  vehicleCode: `VEH-${String(vehicles.length + 1).padStart(2, '0')}`,
                };
                upsertVehicle(payload);
                setVehicleNo(trimmedNum);
                setDriverName(payload.driverName);
                setDriverPhone(payload.driverPhone);
                notify(`Added and selected vehicle ${trimmedNum}.`, 'success');
                setNewVehicleModalOpen(false);
                setNewVehForm({
                  vehicleCode: `VEH-${String(vehicles.length + 2).padStart(2, '0')}`,
                  vehicleNumber: '',
                  vehicleType: 'Covered Van',
                  driverName: '',
                  driverPhone: '',
                  capacityKg: 3000,
                  ownershipType: 'Company Owned',
                  status: 'Available',
                });
              }}
              className="p-5 space-y-3.5 text-xs"
            >
              <div>
                <label className={FORM_LABEL_CLS}>Vehicle Number / Plate *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. DM-HA-11-9988"
                  value={newVehForm.vehicleNumber}
                  onChange={(e) => setNewVehForm({ ...newVehForm, vehicleNumber: e.target.value })}
                  className={`${FORM_INPUT_CLS} uppercase font-mono-tabular font-bold`}
                />
              </div>
              <div>
                <label className={FORM_LABEL_CLS}>Vehicle Type</label>
                <select
                  value={newVehForm.vehicleType}
                  onChange={(e) =>
                    setNewVehForm({
                      ...newVehForm,
                      vehicleType: e.target.value as VehicleMaster['vehicleType'],
                    })
                  }
                  className={FORM_INPUT_CLS}
                >
                  <option value="Covered Van">Covered Van</option>
                  <option value="Pickup Truck">Pickup Truck</option>
                  <option value="Cargo Mini-Van">Cargo Mini-Van</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={FORM_LABEL_CLS}>Driver Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Md. Rahim"
                    value={newVehForm.driverName}
                    onChange={(e) => setNewVehForm({ ...newVehForm, driverName: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Driver Phone</label>
                  <input
                    type="text"
                    placeholder="e.g. 01711..."
                    value={newVehForm.driverPhone}
                    onChange={(e) => setNewVehForm({ ...newVehForm, driverPhone: e.target.value })}
                    className={`${FORM_INPUT_CLS} font-mono-tabular`}
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setNewVehicleModalOpen(false)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save &amp; Select</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. DELIVERY CHALLAN HISTORY MODAL (ROW-BASED AUDIT TRAIL)
// ============================================================================
interface ChallanHistoryModalProps {
  challan: DeliveryChallan | null;
  auditLogs: AuditLogEntry[];
  onClose: () => void;
}

export const ChallanHistoryModal: React.FC<ChallanHistoryModalProps> = ({
  challan,
  auditLogs,
  onClose,
}) => {
  const events = useMemo(() => {
    if (!challan) return [];
    return buildChallanHistory(challan, auditLogs);
  }, [challan, auditLogs]);

  if (!challan) return null;

  const isDraft = isDraftChallan(challan);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-xl bg-white shadow-2xl border border-[#E2E8F0] overflow-hidden my-4 flex flex-col max-h-[90vh]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#9E1B32] text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                Challan History — {challan.challanNo} ({isDraft ? 'Draft' : 'Finalized'})
              </h2>
              <p className="text-[11px] text-white/85 truncate">
                {challan.customerName} · PI {challan.piNumber} · {formatDate(challan.deliveryDate)} ·{' '}
                {formatNumber(challan.totalDispatchQty)} Pcs
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportChallanHistoryToCsv(challan, events)}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto">
          <ChangeHistoryMatrixTable
            events={events}
            emptyMessage="No change history recorded yet for this Delivery Challan."
            searchPlaceholder="Filter field, qty, packet, user..."
          />
        </div>
      </div>
    </div>
  );
};
