import React, { useEffect, useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import { CreditCard, Printer, RotateCcw } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { KpiCard } from '../components/ui/KpiCard';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { SupplierPayment } from '../types/erp';
import {
  formatCurrencyBdt,
  formatDate,
  getNextPaymentVoucherNumber,
} from '../utils/calculations';
import { PrintPaymentVoucherModal } from './PrintPaymentVoucherModal';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';

export const SupplierPaymentsView: React.FC = () => {
  const {
    state,
    can,
    notify,
    postSupplierPaymentMulti,
    reverseSupplierPayment,
  } = useErp();

  const eligibleBills = useMemo(
    () =>
      state.supplierBills.filter(
        (b) =>
          (b.stage === 'Approved' || b.stage === 'Partially Paid') &&
          b.netPayableBdt - (b.amountPaidBdt || 0) > 0.5
      ),
    [state.supplierBills]
  );

  const supplierChoices = useMemo(() => {
    const names = new Set<string>();
    eligibleBills.forEach((b) => names.add(b.supplierName));
    state.supplierMasters.forEach((s) => names.add(s.name));
    return Array.from(names);
  }, [eligibleBills, state.supplierMasters]);

  const [selectedSupplier, setSelectedSupplier] = useState<string>(
    eligibleBills[0]?.supplierName || supplierChoices[0] || ''
  );

  useEffect(() => {
    if (!selectedSupplier && supplierChoices.length > 0) {
      setSelectedSupplier(eligibleBills[0]?.supplierName || supplierChoices[0]);
    }
  }, [eligibleBills, supplierChoices, selectedSupplier]);

  const supplierBills = useMemo(
    () => eligibleBills.filter((b) => b.supplierName === selectedSupplier),
    [eligibleBills, selectedSupplier]
  );

  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [advanceAmountBdt, setAdvanceAmountBdt] = useState<number>(0);
  const [paymentDate, setPaymentDate] = useState('2026-11-14');
  const [paymentMethod, setPaymentMethod] = useState<SupplierPayment['paymentMethod']>('BEFTN');
  const [transactionRef, setTransactionRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [printVoucher, setPrintVoucher] = useState<SupplierPayment | null>(null);

  useEffect(() => {
    const init: Record<string, number> = {};
    if (supplierBills[0]) {
      init[supplierBills[0].id] =
        Math.round((supplierBills[0].netPayableBdt - (supplierBills[0].amountPaidBdt || 0)) * 100) /
        100;
    }
    setAllocMap(init);
  }, [selectedSupplier]); // eslint-disable-line react-hooks/exhaustive-deps

  const nextVoucherNo = useMemo(
    () => getNextPaymentVoucherNumber(state.supplierPayments, state.settings.documentNumbers.financialYear),
    [state.supplierPayments, state.settings.documentNumbers.financialYear]
  );

  const totalAllocatedBdt = useMemo(
    () =>
      supplierBills.reduce((sum, b) => sum + Math.max(0, Number(allocMap[b.id]) || 0), 0),
    [supplierBills, allocMap]
  );
  const totalVoucherBdt = totalAllocatedBdt + Math.max(0, advanceAmountBdt || 0);

  const stats = useMemo(() => {
    const posted = state.supplierPayments.filter((p) => p.status === 'Posted');
    const totalPaid = posted.reduce((s, p) => s + p.paidAmountBdt, 0);
    const totalWithheld = posted.reduce((s, p) => s + p.withholdingBdt, 0);
    const totalOutstanding = eligibleBills.reduce(
      (s, b) => s + Math.max(0, b.netPayableBdt - (b.amountPaidBdt || 0)),
      0
    );
    return {
      vouchersCount: posted.length,
      totalPaid,
      totalWithheld,
      totalOutstanding,
    };
  }, [state.supplierPayments, eligibleBills]);

  const applyInstallmentPreset = (billId: string, outstanding: number, ratio: number) => {
    const amt = Math.round(outstanding * ratio * 100) / 100;
    setAllocMap((prev) => ({ ...prev, [billId]: amt }));
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Post')) {
      notify('Current user role does not have Post permission for Supplier Payments.', 'error');
      return;
    }
    if (!selectedSupplier) {
      notify('Select a supplier first.', 'error');
      return;
    }

    const allocations = supplierBills
      .map((b) => ({ billId: b.id, amountBdt: Math.max(0, Number(allocMap[b.id]) || 0) }))
      .filter((a) => a.amountBdt > 0);

    const res = postSupplierPaymentMulti({
      supplierName: selectedSupplier,
      paymentDate,
      paymentMethod,
      transactionRef,
      remarks,
      allocations,
      advanceAmountBdt: Math.max(0, Number(advanceAmountBdt) || 0),
    });

    if (!res.ok || !res.data) {
      notify(res.error || 'Payment failed validation.', 'error');
      return;
    }

    notify(
      `Payment Voucher ${res.data.voucherNumber} posted for ${formatCurrencyBdt(
        res.data.paidAmountBdt,
        0
      )} (${allocations.length > 0 ? `${allocations.length} bill(s)` : 'Advance Payment'}).`,
      'success'
    );
    setAllocMap({});
    setAdvanceAmountBdt(0);
    setTransactionRef('');
    setRemarks('');
  };

  const columns: DataColumn<SupplierPayment>[] = [
    {
      key: 'voucher',
      header: 'Voucher #',
      sortValue: (r) => r.voucherNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.voucherNumber}</p>
          <p className="text-[11px] text-[#64748B]">{formatDate(r.paymentDate)}</p>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Supplier & Bill Allocation',
      sortValue: (r) => r.supplierName,
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-[#0F172A]">{r.supplierName}</p>
            {r.isAdvance && <StatusBadge label="Advance" tone="indigo" />}
          </div>
          {r.allocations && r.allocations.length > 0 ? (
            <div className="text-[11px] font-mono-tabular text-[#64748B] space-y-0.5 mt-0.5">
              {r.allocations.map((a) => (
                <p key={a.billId}>
                  {a.billRefNo} ({a.poNumber}): {formatCurrencyBdt(a.allocatedAmountBdt, 0)}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-[11px] font-mono-tabular text-[#64748B]">
              {r.billRefNo} · {r.poNumber}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Method & Ref',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.paymentMethod}</p>
          <p className="font-mono-tabular text-[11px] text-[#64748B]">{r.transactionRef}</p>
        </div>
      ),
    },
    {
      key: 'paid',
      header: 'Paid (BDT)',
      align: 'right',
      sortValue: (r) => r.paidAmountBdt,
      render: (r) => (
        <div className="font-mono-tabular">
          <p className="font-bold text-[#065F46]">{formatCurrencyBdt(r.paidAmountBdt, 0)}</p>
          <p className="text-[10px] text-[#64748B]">Rem: {formatCurrencyBdt(r.remainingAmountBdt, 0)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          label={r.status}
          tone={r.status === 'Posted' ? 'success' : 'danger'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPrintVoucher(r)}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Voucher</span>
          </button>
          {r.status === 'Posted' && (
            <button
              type="button"
              onClick={() => {
                if (!can('Reject')) {
                  notify('Permission denied for payment reversal.', 'error');
                  return;
                }
                reverseSupplierPayment(r.id);
                notify(`Reversed ${r.voucherNumber} and restored bill balance.`, 'warning');
              }}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium bg-[#F9EBEE] text-[#881337] border border-[#F3C5CD]"
              title="Reverse Posted Payment"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reverse</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  return (
    <div className="space-y-2.5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
          Supplier Payment Vouchers, Multi-Bill Allocation & Settlement
        </h1>
        <p className="text-xs text-[#64748B]">
          Disburse BEFTN / RTGS / Cheque installments across one or multiple finance-approved bills or record supplier advances
        </p>
      </div>

      <ArrangeableBlockGrid
        layoutId="supplier-payments:kpis"
        gridClassName="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
        items={[
          {
            key: 'vouchersCount',
            title: 'Posted Vouchers',
            render: () => (
              <KpiCard label="Posted Vouchers" value={stats.vouchersCount} accent="indigo" />
            ),
          },
          {
            key: 'totalPaid',
            title: 'Total Disbursed (BDT)',
            render: () => (
              <KpiCard
                label="Total Disbursed (BDT)"
                value={formatCurrencyBdt(stats.totalPaid, 0)}
                accent="emerald"
              />
            ),
          },
          {
            key: 'totalWithheld',
            title: 'VDS & TDS Withheld',
            render: () => (
              <KpiCard
                label="VDS & TDS Withheld"
                value={formatCurrencyBdt(stats.totalWithheld, 0)}
                accent="amber"
              />
            ),
          },
          {
            key: 'totalOutstanding',
            title: 'Ready to Pay (Approved)',
            render: () => (
              <KpiCard
                label="Ready to Pay (Approved)"
                value={formatCurrencyBdt(stats.totalOutstanding, 0)}
                subValue={`${eligibleBills.length} bill(s) awaiting payment`}
                accent="crimson"
              />
            ),
          },
        ]}
      />

      <ArrangeableBlockGrid
        layoutId="supplier-payments:sections"
        gridClassName="space-y-2.5"
        items={[
          {
            key: 'voucherSection',
            title: '01 · Issue Payment Voucher',
            render: () => (
              <MintSection
                stepNumber="01"
                title={`Issue Payment Voucher (${nextVoucherNo})`}
                subtitle="Select Supplier to allocate partial installments across multiple bills or post an Advance Payment"
              >
                <form onSubmit={handleRecordPayment} className="space-y-2">
                  <ArrangeableFieldGrid
                    layoutId="supplier-payments:header-form"
                    gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                    items={[
                      {
                        key: 'selectedSupplier',
                        label: 'Supplier *',
                        labelClassName: labelCls,
                        render: () => (
                          <select
                            value={selectedSupplier}
                            onChange={(e) => setSelectedSupplier(e.target.value)}
                            className={inputCls}
                          >
                            <option value="">-- Select Supplier --</option>
                            {supplierChoices.map((s) => {
                              const supDue = eligibleBills
                                .filter((b) => b.supplierName === s)
                                .reduce(
                                  (sum, b) =>
                                    sum + Math.max(0, b.netPayableBdt - (b.amountPaidBdt || 0)),
                                  0
                                );
                              return (
                                <option key={s} value={s}>
                                  {s}{' '}
                                  {supDue > 0
                                    ? `(Due ${formatCurrencyBdt(supDue, 0)})`
                                    : '(No Open Bills)'}
                                </option>
                              );
                            })}
                          </select>
                        ),
                      },
                      {
                        key: 'paymentDate',
                        label: 'Payment Date',
                        labelClassName: labelCls,
                        render: () => (
                          <DateInput
                            value={paymentDate}
                            onChange={setPaymentDate}
                            className={inputCls}
                          />
                        ),
                      },
                      {
                        key: 'paymentMethod',
                        label: 'Payment Method',
                        labelClassName: labelCls,
                        render: () => (
                          <select
                            value={paymentMethod}
                            onChange={(e) =>
                              setPaymentMethod(e.target.value as SupplierPayment['paymentMethod'])
                            }
                            className={inputCls}
                          >
                            <option value="BEFTN">BEFTN</option>
                            <option value="RTGS">RTGS</option>
                            <option value="Cheque">Cheque</option>
                            <option value="Account Transfer">Account Transfer</option>
                          </select>
                        ),
                      },
                      {
                        key: 'transactionRef',
                        label: 'Bank Ref / Cheque No *',
                        labelClassName: labelCls,
                        render: () => (
                          <input
                            type="text"
                            value={transactionRef}
                            onChange={(e) => setTransactionRef(e.target.value)}
                            className={inputCls}
                          />
                        ),
                      },
                    ]}
                  />

                  {supplierBills.length > 0 ? (
                    <div className="rounded-lg border border-[#A7F3D0] bg-white overflow-hidden">
                      <div className="px-3.5 py-2 bg-[#ECFDF5] border-b border-[#A7F3D0] flex items-center justify-between text-xs">
                        <span className="font-bold text-[#065F46]">
                          Open Approved / Partially Paid Bills for {selectedSupplier} ({supplierBills.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const fill: Record<string, number> = {};
                            supplierBills.forEach((b) => {
                              fill[b.id] =
                                Math.round((b.netPayableBdt - (b.amountPaidBdt || 0)) * 100) / 100;
                            });
                            setAllocMap(fill);
                          }}
                          className="text-[11px] font-semibold text-[#9E1B32] hover:underline"
                        >
                          Auto-Fill All Open Balances
                        </button>
                      </div>
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F9EBEE] text-[#881337] border-b border-[#F3C5CD]">
                            <th className="px-3 py-2">Bill Ref / PO</th>
                            <th className="px-3 py-2 text-right">Net Payable</th>
                            <th className="px-3 py-2 text-right">Paid So Far</th>
                            <th className="px-3 py-2 text-right">Remaining Due</th>
                            <th className="px-3 py-2 text-center">Quick Installment</th>
                            <th className="px-3 py-2 text-right">Allocate Pay (BDT)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {supplierBills.map((b) => {
                            const paidSoFar = b.amountPaidBdt || 0;
                            const rem = Math.max(0, b.netPayableBdt - paidSoFar);
                            const alloc = allocMap[b.id] ?? 0;
                            return (
                              <tr key={b.id}>
                                <td className="px-3 py-2 font-mono-tabular">
                                  <p className="font-bold text-[#9E1B32]">{b.billRefNo}</p>
                                  <p className="text-[11px] text-[#64748B]">{b.poNumber} · {b.stage}</p>
                                </td>
                                <td className="px-3 py-2 text-right font-mono-tabular">
                                  {formatCurrencyBdt(b.netPayableBdt, 2)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono-tabular text-[#64748B]">
                                  {formatCurrencyBdt(paidSoFar, 2)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono-tabular font-bold text-[#92400E]">
                                  {formatCurrencyBdt(rem, 2)}
                                </td>
                                <td className="px-3 py-2 text-center">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => applyInstallmentPreset(b.id, rem, 1 / 3)}
                                      className="rounded border border-[#CBD5E1] px-1.5 py-0.5 text-[10px] font-semibold hover:bg-[#F1F5F9]"
                                    >
                                      1/3
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applyInstallmentPreset(b.id, rem, 0.5)}
                                      className="rounded border border-[#CBD5E1] px-1.5 py-0.5 text-[10px] font-semibold hover:bg-[#F1F5F9]"
                                    >
                                      50%
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => applyInstallmentPreset(b.id, rem, 1)}
                                      className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#065F46]"
                                    >
                                      Full
                                    </button>
                                  </div>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min={0}
                                    max={rem + 1}
                                    value={alloc}
                                    onChange={(e) =>
                                      setAllocMap((prev) => ({
                                        ...prev,
                                        [b.id]: Math.max(0, Number(e.target.value) || 0),
                                      }))
                                    }
                                    className="h-8 w-32 px-2 text-right text-xs font-mono-tabular font-bold rounded border border-[#CBD5E1]"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B] bg-white rounded-lg border border-[#E2E8F0] px-3 py-2">
                      No unpaid approved bills for {selectedSupplier || 'this supplier'}. You can still post an Advance Payment below.
                    </p>
                  )}

                  <div className="flex flex-wrap items-end gap-3.5">
                    <div className="flex-1 min-w-[260px]">
                      <ArrangeableFieldGrid
                        layoutId="supplier-payments:footer-form"
                        gridClassName="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
                        items={[
                          {
                            key: 'advanceAmountBdt',
                            label: 'Advance Payment (Optional BDT)',
                            labelClassName: labelCls,
                            render: () => (
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                value={advanceAmountBdt}
                                onChange={(e) =>
                                  setAdvanceAmountBdt(Math.max(0, Number(e.target.value) || 0))
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                            ),
                          },
                          {
                            key: 'remarks',
                            label: 'Narration / Remarks',
                            labelClassName: labelCls,
                            className: 'sm:col-span-2',
                            render: () => (
                              <input
                                type="text"
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                className={inputCls}
                              />
                            ),
                          },
                        ]}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 shrink-0">
                      <div className="text-right">
                        <span className="text-[10px] uppercase font-bold text-[#64748B] block">
                          Voucher Total
                        </span>
                        <span className="font-mono-tabular text-sm font-bold text-[#065F46]">
                          {formatCurrencyBdt(totalVoucherBdt, 0)}
                        </span>
                      </div>
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Post Voucher</span>
                      </button>
                    </div>
                  </div>
                </form>
              </MintSection>
            ),
          },
          {
            key: 'paymentsTable',
            title: '02 · Payment Voucher Register',
            render: () => (
              <DataTable
                tableId="supplier-payments"
                data={state.supplierPayments}
                columns={columns}
                rowKey={(r) => r.id}
                searchPlaceholder="Search voucher #, supplier, bill ref, method..."
                searchFilter={(r, q) =>
                  `${r.voucherNumber} ${r.supplierName} ${r.billRefNo} ${r.poNumber} ${r.transactionRef}`
                    .toLowerCase()
                    .includes(q)
                }
              />
            ),
          },
        ]}
      />

      <PrintPaymentVoucherModal
        payment={printVoucher}
        settings={state.settings}
        onClose={() => setPrintVoucher(null)}
      />
    </div>
  );
};
