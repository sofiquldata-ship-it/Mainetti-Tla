import React, { useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import { ArrowRightCircle, Check, Lock, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { getApprovedSuppliersForProduct } from '../services/erpEngine';
import { ModuleKey, PurchaseRequisition } from '../types/erp';
import {
  canChangePiSupplier,
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getAvailableStockForPILine,
  getNextPRNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { FORM_INPUT_CLS } from '../utils/uiStyles';

interface PurchaseReqViewProps {
  onNavigate?: (module: ModuleKey) => void;
}

export const PurchaseReqView: React.FC<PurchaseReqViewProps> = ({ onNavigate }) => {
  const {
    state,
    stockLedger,
    currentUser,
    can,
    notify,
    upsertPurchaseRequisition,
    deletePurchaseRequisition,
    autoGeneratePurchaseReqsForPI,
    autoGenerateProcurementFromPI,
  } = useErp();

  const nextPrNumber = useMemo(
    () => getNextPRNumber(state.purchaseRequisitions, state.settings.documentNumbers.financialYear),
    [state.purchaseRequisitions, state.settings.documentNumbers.financialYear]
  );

  const approvedPIs = useMemo(
    () => state.customerPIs.filter(isCustomerPiApproved),
    [state.customerPIs]
  );

  const [selectedPiId, setSelectedPiId] = useState<string>(approvedPIs[0]?.id || '');
  const [selectedLineId, setSelectedLineId] = useState<string>(approvedPIs[0]?.lines[0]?.id || '');
  const [requiredDate, setRequiredDate] = useState('2026-11-22');
  const [preferredSupplier, setPreferredSupplier] = useState('');
  const [remarks, setRemarks] = useState('');

  const allowSupplierChange = useMemo(
    () => canChangePiSupplier(currentUser.role),
    [currentUser.role]
  );

  const selectedPi = useMemo(
    () => approvedPIs.find((p) => p.id === selectedPiId),
    [approvedPIs, selectedPiId]
  );

  const selectedLine = useMemo(
    () => selectedPi?.lines.find((l) => l.id === selectedLineId) || selectedPi?.lines[0],
    [selectedPi, selectedLineId]
  );

  const availableStockQty = useMemo(() => {
    if (!selectedPi || !selectedLine) return 0;
    return getAvailableStockForPILine(stockLedger, selectedPi.piNumber, selectedLine.productCodeErp);
  }, [selectedPi, selectedLine, stockLedger]);

  const requiredPurchaseQty = useMemo(() => {
    if (!selectedLine) return 0;
    return Math.max(0, selectedLine.qty - availableStockQty);
  }, [selectedLine, availableStockQty]);

  // Rule 1: Approved Product-Supplier mappings from Price Book
  const supplierOptions = useMemo(() => {
    if (!selectedLine || !selectedPi) return [];
    return getApprovedSuppliersForProduct(
      state.priceBook,
      selectedLine.productCode,
      selectedPi.retailer
    );
  }, [state.priceBook, selectedLine, selectedPi]);

  const resolvedSupplier =
    preferredSupplier ||
    selectedLine?.selectedSupplierName ||
    selectedLine?.preferredSupplierName ||
    supplierOptions[0]?.supplierName ||
    '';

  const handleCreatePR = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Create')) {
      notify('Current role cannot create Purchase Requisitions.', 'error');
      return;
    }
    if (!selectedPi || !selectedLine) {
      notify('Select an Approved Customer PI and SKU line first.', 'error');
      return;
    }
    if (!isCustomerPiApproved(selectedPi)) {
      notify(`Blocked: PI ${selectedPi.piNumber} is "${selectedPi.status}". Approve the PI first.`, 'error');
      return;
    }
    if (!resolvedSupplier) {
      notify(`No Approved supplier mapping exists for ${selectedLine.productCode}.`, 'error');
      return;
    }
    if (requiredPurchaseQty <= 0) {
      notify('Required Purchase Qty is 0 because sufficient stock is already available.', 'warning');
      return;
    }

    const pr: PurchaseRequisition = {
      id: `pr-${Date.now()}`,
      prNumber: nextPrNumber,
      prDate: '2026-11-14',
      requiredDate,
      requestedBy: currentUser.fullName,
      department: 'Merchandising & Planning',
      piId: selectedPi.id,
      piNumber: selectedPi.piNumber,
      retailer: selectedPi.retailer,
      productCode: selectedLine.productCode,
      productCodeErp: selectedLine.productCodeErp,
      description: selectedLine.description,
      requiredQty: selectedLine.qty,
      availableStockQty,
      requiredPurchaseQty,
      preferredSupplier: resolvedSupplier,
      approvalStatus: 'Submitted',
      remarks,
      createdAt: new Date().toISOString(),
    };
    upsertPurchaseRequisition(pr);
    notify(`Purchase Requisition ${pr.prNumber} submitted for approval.`, 'success');
    setRemarks('');
  };

  const handleAutoGeneratePRsForSelectedPI = () => {
    if (!selectedPi) {
      notify('Select a Customer PI first.', 'error');
      return;
    }
    const res = autoGeneratePurchaseReqsForPI(selectedPi.id);
    if (!res.ok) {
      notify(res.error || 'Could not generate PRs.', 'error');
      return;
    }
    notify(
      res.createdCount > 0
        ? `Generated ${res.createdCount} Purchase Requisition(s) from ${selectedPi.piNumber}.`
        : `All SKU lines of ${selectedPi.piNumber} already have Purchase Requisitions.`,
      res.createdCount > 0 ? 'success' : 'info'
    );
  };

  const handleGenerateSupplierGroupedPOs = (piId: string) => {
    const res = autoGenerateProcurementFromPI(piId, { checkStockNetting: true });
    if (!res.ok) {
      notify(res.error || 'PO generation blocked.', 'error');
      return;
    }
    const createdPOs = res.createdPOs || [];
    notify(
      `Generated ${createdPOs.length} supplier-grouped PO(s): ${createdPOs
        .map((p) => `${p.poNumber} → ${p.supplierName}`)
        .join(', ')}`,
      'success'
    );
    if (onNavigate) onNavigate('supplier-po');
  };

  const handleApprovePR = (pr: PurchaseRequisition, approve: boolean) => {
    if (!can('Approve')) {
      notify('Your role lacks Approve permission.', 'error');
      return;
    }
    upsertPurchaseRequisition({
      ...pr,
      approvalStatus: approve ? 'Approved' : 'Rejected',
    });
    notify(`PR ${pr.prNumber} ${approve ? 'approved' : 'rejected'}.`, approve ? 'success' : 'warning');
  };

  const handleConvertToPO = (pr: PurchaseRequisition) => {
    if (!can('Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    if (pr.approvalStatus !== 'Approved') {
      notify('Only Approved PRs can be converted to a Supplier PO.', 'error');
      return;
    }
    // Use centralized Rule 2 supplier-grouped PO generator on the linked PI
    handleGenerateSupplierGroupedPOs(pr.piId);
  };

  const columns: DataColumn<PurchaseRequisition>[] = [
    {
      key: 'prNumber',
      header: 'PR Number',
      sortValue: (r) => r.prNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.prNumber}</p>
          <p className="text-[11px] text-[#64748B]">{formatDate(r.prDate)} · Due {formatDate(r.requiredDate)}</p>
        </div>
      ),
    },
    {
      key: 'pi',
      header: 'Linked PI & SKU',
      sortValue: (r) => r.piNumber,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.piNumber} ({r.retailer})</p>
          <p className="text-[11px] font-mono-tabular text-[#475569]">{r.productCodeErp}</p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Req / Stock / Buy',
      align: 'right',
      sortValue: (r) => r.requiredPurchaseQty,
      render: (r) => (
        <div className="font-mono-tabular text-xs">
          <p className="font-bold text-[#0F172A]">Buy: {formatNumber(r.requiredPurchaseQty)} Pcs</p>
          <p className="text-[11px] text-[#64748B]">
            Need {formatNumber(r.requiredQty)} - Stock {formatNumber(r.availableStockQty)}
          </p>
        </div>
      ),
    },
    {
      key: 'supplier',
      header: 'Assigned Supplier',
      render: (r) => <span className="text-xs font-medium text-[#0F172A]">{r.preferredSupplier}</span>,
    },
    {
      key: 'status',
      header: 'Approval Status',
      render: (r) => (
        <div>
          <StatusBadge label={r.approvalStatus} tone={getToneForStatus(r.approvalStatus)} />
          {r.linkedPoNumber && (
            <p className="text-[10px] font-mono-tabular text-[#047857] mt-0.5">{r.linkedPoNumber}</p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Workflow Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {(r.approvalStatus === 'Draft' || r.approvalStatus === 'Submitted') && (
            <>
              <button
                type="button"
                onClick={() => handleApprovePR(r, true)}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] hover:bg-[#D1FAE5]"
              >
                <Check className="h-3 w-3" />
                <span>Approve</span>
              </button>
              <button
                type="button"
                onClick={() => handleApprovePR(r, false)}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold bg-[#F9EBEE] text-[#881337] border border-[#F3C5CD]"
              >
                <X className="h-3 w-3" />
                <span>Reject</span>
              </button>
            </>
          )}
          {r.approvalStatus === 'Approved' && (
            <button
              type="button"
              onClick={() => handleConvertToPO(r)}
              className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold bg-[#9E1B32] text-white hover:bg-[#7D1527]"
              title="Generates supplier-grouped PO(s) for the linked PI"
            >
              <ArrowRightCircle className="h-3.5 w-3.5" />
              <span>Group & Issue PO</span>
            </button>
          )}
          {r.approvalStatus === 'Draft' && (
            <button
              type="button"
              onClick={() => {
                deletePurchaseRequisition(r.id);
                notify(`Deleted draft ${r.prNumber}.`, 'info');
              }}
              className="p-1.5 rounded text-[#64748B] hover:text-[#9E1B32]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;

  return (
    <div className="space-y-2.5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
          Purchase Requisition & Supplier-Grouped MRP
        </h1>
        <p className="text-xs text-[#64748B]">
          Net material requirement planning (Order Qty - Available Stock), PD-approved supplier enforcement, and automatic supplier-grouped PO generation
        </p>
      </div>

      <ArrangeableBlockGrid
        layoutId="purchase-req:sections"
        gridClassName="space-y-2.5"
        items={[
          {
            key: 'createPr',
            title: 'Section 01 — Create Purchase Requisition',
            render: () => (
              <MintSection
                stepNumber="01"
                title={`Create Purchase Requisition (${nextPrNumber})`}
                subtitle="Automatically checks available warehouse stock and Product Development approved suppliers"
              >
                <form onSubmit={handleCreatePR} className="space-y-2">
                  <div className="rounded-lg border border-[#A7F3D0] bg-white p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#065F46]">
                        Batch Auto-Procurement for Selected PI ({selectedPi?.piNumber || '—'})
                      </p>
                      <p className="text-[11px] text-[#475569]">
                        Auto-create PRs for all lines of {selectedPi?.piNumber || 'PI'} or generate 1 PO per unique Supplier
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAutoGeneratePRsForSelectedPI}
                        className="h-8 px-3 rounded-lg border border-[#10B981] bg-[#ECFDF5] text-[#065F46] text-xs font-semibold hover:bg-[#D1FAE5] inline-flex items-center gap-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Auto-Generate All PRs for PI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => selectedPi && handleGenerateSupplierGroupedPOs(selectedPi.id)}
                        className="h-8 px-3 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Auto-Generate Grouped POs</span>
                      </button>
                    </div>
                  </div>

                  <ArrangeableFieldGrid
                    layoutId="purchase-req:main-form"
                    gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                    items={[
                      {
                        key: 'customerPi',
                        label: 'Customer PI *',
                        render: () => (
                          <select
                            value={selectedPiId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setSelectedPiId(nextId);
                              const pi = approvedPIs.find((p) => p.id === nextId);
                              setSelectedLineId(pi?.lines[0]?.id || '');
                              setPreferredSupplier('');
                            }}
                            className={inputCls}
                          >
                            {approvedPIs.length === 0 ? (
                              <option value="">-- No Approved Customer PIs Available --</option>
                            ) : (
                              approvedPIs.map((pi) => (
                                <option key={pi.id} value={pi.id}>
                                  {pi.piNumber} · {pi.customerName}
                                </option>
                              ))
                            )}
                          </select>
                        ),
                      },
                      {
                        key: 'piLine',
                        label: 'PI SKU Line *',
                        render: () => (
                          <select
                            value={selectedLine?.id || ''}
                            onChange={(e) => {
                              setSelectedLineId(e.target.value);
                              setPreferredSupplier('');
                            }}
                            className={inputCls}
                          >
                            {(selectedPi?.lines || []).map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.productCodeErp} ({formatNumber(l.qty)} Pcs)
                              </option>
                            ))}
                          </select>
                        ),
                      },
                      {
                        key: 'requiredDate',
                        label: 'Required Delivery Date',
                        render: () => (
                          <DateInput
                            value={requiredDate}
                            onChange={setRequiredDate}
                            className={inputCls}
                          />
                        ),
                      },
                      {
                        key: 'approvedSupplier',
                        label: 'Approved Supplier',
                        extraLabelActions: !allowSupplierChange ? (
                          <Lock className="h-3 w-3 text-[#64748B]" />
                        ) : undefined,
                        render: () => (
                          <select
                            value={resolvedSupplier}
                            disabled={!allowSupplierChange}
                            onChange={(e) => setPreferredSupplier(e.target.value)}
                            className={`${inputCls} disabled:bg-[#F8FAFC]`}
                          >
                            {supplierOptions.length === 0 ? (
                              <option value={resolvedSupplier}>
                                {resolvedSupplier || '-- No Approved Supplier Mapped --'}
                              </option>
                            ) : (
                              supplierOptions.map((opt) => (
                                <option key={opt.id} value={opt.supplierName}>
                                  {opt.supplierName}
                                  {opt.isPreferred ? ' ★Preferred' : ''} ($
                                  {opt.netPoUnitPriceUsd.toFixed(4)} · {opt.agreedLeadTimeWd} WD)
                                </option>
                              ))
                            )}
                          </select>
                        ),
                      },
                    ]}
                  />

                  {/* Live Stock Netting Summary */}
                  <ArrangeableBlockGrid
                    layoutId="purchase-req:netting-cards"
                    gridClassName="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white p-3.5 rounded-lg border border-[#D1FAE5]"
                    items={[
                      {
                        key: 'piRequired',
                        title: 'PI Required Qty',
                        render: () => (
                          <div>
                            <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                              PI Required Qty
                            </p>
                            <p className="text-lg font-bold text-[#0F172A] font-mono-tabular">
                              {formatNumber(selectedLine?.qty || 0)} Pcs
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'availableStock',
                        title: 'Available Dhamrai Stock',
                        render: () => (
                          <div>
                            <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                              Available Dhamrai Stock
                            </p>
                            <p className="text-lg font-bold text-[#059669] font-mono-tabular">
                              - {formatNumber(availableStockQty)} Pcs
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'netPurchase',
                        title: 'Net Required Purchase Qty',
                        render: () => (
                          <div>
                            <p className="text-[11px] font-semibold text-[#9E1B32] uppercase">
                              Net Required Purchase Qty
                            </p>
                            <p className="text-lg font-bold text-[#9E1B32] font-mono-tabular">
                              {formatNumber(requiredPurchaseQty)} Pcs
                            </p>
                          </div>
                        ),
                      },
                    ]}
                  />

                  {/* Supplier Selection Comparison */}
                  {supplierOptions.length > 0 && (
                    <div className="bg-white rounded-lg border border-[#E5E7EB] overflow-hidden">
                      <div className="px-3 py-2 bg-[#F9EBEE] border-b border-[#F3C5CD] text-[11px] font-bold uppercase tracking-wider text-[#881337]">
                        Product Development Approved Suppliers ({selectedLine?.productCode})
                      </div>
                      <div className="divide-y divide-[#F1F5F9]">
                        {supplierOptions.map((opt) => (
                          <div
                            key={opt.id}
                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-[#FAFAFA]"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#0F172A]">
                                {opt.supplierName}
                              </span>
                              {opt.isPreferred && (
                                <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[10px] font-bold text-[#065F46]">
                                  Preferred
                                </span>
                              )}
                              <span className="text-[#64748B]">
                                · Lead: {opt.agreedLeadTimeWd} WD · MOQ: {formatNumber(opt.moq || 0)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 font-mono-tabular">
                              <span>Net BDT: {formatCurrencyBdt(opt.netBuyingPriceBdt, 4)}</span>
                              <span className="font-bold text-[#9E1B32]">
                                Net PO USD: {formatCurrencyUsd(opt.netPoUnitPriceUsd, 5)}
                              </span>
                              <button
                                type="button"
                                disabled={!allowSupplierChange}
                                onClick={() => setPreferredSupplier(opt.supplierName)}
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold disabled:opacity-60 ${
                                  resolvedSupplier === opt.supplierName
                                    ? 'bg-[#10B981] text-white'
                                    : 'border border-[#CBD5E1] text-[#334155]'
                                }`}
                              >
                                {resolvedSupplier === opt.supplierName ? 'Selected' : 'Select'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className={`${inputCls} flex-1 min-w-[240px]`}
                    />
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Submit Purchase Requisition</span>
                    </button>
                  </div>
                </form>
              </MintSection>
            ),
          },
          {
            key: 'prTable',
            title: 'Purchase Requisitions Register Table',
            render: () => (
              <DataTable
                tableId="purchase-requisitions"
                data={state.purchaseRequisitions}
                columns={columns}
                rowKey={(r) => r.id}
                searchPlaceholder="Search PR #, PI #, SKU, supplier..."
                searchFilter={(r, q) =>
                  `${r.prNumber} ${r.piNumber} ${r.productCodeErp} ${r.preferredSupplier} ${r.approvalStatus}`
                    .toLowerCase()
                    .includes(q)
                }
              />
            ),
          },
        ]}
      />
    </div>
  );
};
