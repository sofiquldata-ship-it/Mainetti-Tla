import React, { useEffect, useMemo, useState } from 'react';
import { DateInput } from '../components/ui/DateInput';
import {
  CheckCircle2,
  Download,
  FilePlus2,
  Landmark,
  Printer,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { KpiCard } from '../components/ui/KpiCard';
import { MintSection } from '../components/ui/MintSection';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { CustomerInvoice, CustomerReceipt } from '../types/erp';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import {
  computeCustomerReceivablesSummary,
  formatCurrencyBdt,
  formatCurrencyUsd,
  formatDate,
  formatNumber,
  getNextCustomerInvoiceNumber,
  getNextCustomerReceiptNumber,
  isCustomerPiApproved,
} from '../utils/calculations';
import { exportGenericReportToExcel } from '../utils/excel';
import { getTodayIsoDate } from '../utils/challanCollectionPlan';

function addDaysToIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

type ArTab = 'invoices' | 'collections' | 'aging';

export const CustomerInvoicesView: React.FC = () => {
  const {
    state,
    can,
    notify,
    createCustomerInvoice,
    updateCustomerInvoiceStatus,
    postCustomerReceiptAction,
    reverseCustomerReceipt,
  } = useErp();

  const [tab, setTab] = useState<ArTab>('invoices');
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  // Issue Invoice state (Approved PIs only)
  const eligiblePIs = useMemo(
    () => state.customerPIs.filter(isCustomerPiApproved),
    [state.customerPIs]
  );
  const [selectedPiId, setSelectedPiId] = useState<string>(eligiblePIs[0]?.id || '');
  const [selectedChallanId, setSelectedChallanId] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState(() => getTodayIsoDate());
  const [dueDate, setDueDate] = useState(() => addDaysToIso(getTodayIsoDate(), 30));
  const [vatTaxPct, setVatTaxPct] = useState('0');
  const [invoiceRemarks, setInvoiceRemarks] = useState('');
  const [lineQtys, setLineQtys] = useState<Record<string, number>>({});
  const [printInvoice, setPrintInvoice] = useState<CustomerInvoice | null>(null);

  const selectedPI = useMemo(
    () => eligiblePIs.find((p) => p.id === selectedPiId),
    [eligiblePIs, selectedPiId]
  );

  const piChallans = useMemo(
    () =>
      selectedPI
        ? state.deliveryChallans.filter(
            (c) =>
              c.podStatus !== 'Draft' &&
              (c.piId === selectedPI.id || c.piNumber === selectedPI.piNumber)
          )
        : [],
    [selectedPI, state.deliveryChallans]
  );

  const podReadyChallans = useMemo(() => {
    const invoicedChallanIds = new Set(
      state.customerInvoices
        .filter((inv) => inv.status !== 'Cancelled' && inv.challanId)
        .map((inv) => inv.challanId as string)
    );
    const approvedPiIds = new Set(eligiblePIs.map((p) => p.id));
    return state.deliveryChallans.filter(
      (c) =>
        c.podStatus === 'Delivered (POD Confirmed)' &&
        !invoicedChallanIds.has(c.id) &&
        approvedPiIds.has(c.piId)
    );
  }, [state.deliveryChallans, state.customerInvoices, eligiblePIs]);

  const previouslyInvoicedByLine = useMemo(() => {
    const map = new Map<string, number>();
    if (!selectedPI) return map;
    for (const inv of state.customerInvoices) {
      if (inv.piId !== selectedPI.id || inv.status === 'Cancelled') continue;
      for (const l of inv.lines) {
        map.set(l.piLineId, (map.get(l.piLineId) || 0) + l.qty);
      }
    }
    return map;
  }, [selectedPI, state.customerInvoices]);

  useEffect(() => {
    if (!selectedPI) {
      setLineQtys({});
      return;
    }
    const init: Record<string, number> = {};
    if (selectedChallanId) {
      const ch = piChallans.find((c) => c.id === selectedChallanId);
      for (const line of selectedPI.lines) {
        const chLine = ch?.lines.find((l) => l.piLineId === line.id || l.productCodeErp === line.productCodeErp);
        const alreadyInv = previouslyInvoicedByLine.get(line.id) || 0;
        const maxRem = Math.max(0, line.qty - alreadyInv);
        init[line.id] = Math.min(maxRem, chLine ? chLine.dispatchQty : 0);
      }
    } else {
      for (const line of selectedPI.lines) {
        const alreadyInv = previouslyInvoicedByLine.get(line.id) || 0;
        init[line.id] = Math.max(0, line.qty - alreadyInv);
      }
    }
    setLineQtys(init);
  }, [selectedPiId, selectedChallanId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Record Customer Receipt / LC Collection state
  const openInvoices = useMemo(
    () =>
      state.customerInvoices.filter(
        (inv) =>
          inv.status !== 'Paid' &&
          inv.status !== 'Cancelled' &&
          inv.status !== 'Draft' &&
          inv.netReceivableUsd - (inv.collectedAmountUsd || 0) > 0.01
      ),
    [state.customerInvoices]
  );

  const customerChoices = useMemo(() => {
    const set = new Set<string>();
    openInvoices.forEach((i) => set.add(i.customerName));
    state.settings.customers.forEach((c) => set.add(c.name));
    return Array.from(set);
  }, [openInvoices, state.settings.customers]);

  const [recCustomer, setRecCustomer] = useState<string>(
    openInvoices[0]?.customerName || customerChoices[0] || ''
  );
  const [recDate, setRecDate] = useState(() => getTodayIsoDate());
  const [recMethod, setRecMethod] = useState<CustomerReceipt['paymentMethod']>('LC Realization');
  const [recBankRef, setRecBankRef] = useState('');
  const [recAmountUsd, setRecAmountUsd] = useState<number>(0);
  const [recRemarks, setRecRemarks] = useState('');
  const [invAllocMap, setInvAllocMap] = useState<Record<string, number>>({});

  const customerOpenInvoices = useMemo(
    () => openInvoices.filter((i) => i.customerName === recCustomer),
    [openInvoices, recCustomer]
  );

  useEffect(() => {
    const init: Record<string, number> = {};
    if (customerOpenInvoices[0]) {
      const rem = Math.max(
        0,
        customerOpenInvoices[0].netReceivableUsd - (customerOpenInvoices[0].collectedAmountUsd || 0)
      );
      init[customerOpenInvoices[0].id] = Math.round(rem * 100) / 100;
      setRecAmountUsd(Math.round(rem * 100) / 100);
    } else {
      setRecAmountUsd(0);
    }
    setInvAllocMap(init);
  }, [recCustomer]); // eslint-disable-line react-hooks/exhaustive-deps

  const receivableAging = useMemo(
    () =>
      computeCustomerReceivablesSummary(
        state.customerInvoices,
        state.customerReceipts,
        todayIso
      ),
    [state.customerInvoices, state.customerReceipts, todayIso]
  );

  const kpis = useMemo(() => {
    const activeInvs = state.customerInvoices.filter((i) => i.status !== 'Cancelled');
    const totalInvoicedUsd = activeInvs.reduce((s, i) => s + i.netReceivableUsd, 0);
    const totalCollectedUsd = activeInvs.reduce((s, i) => s + (i.collectedAmountUsd || 0), 0);
    const outstandingUsd = Math.max(0, totalInvoicedUsd - totalCollectedUsd);
    const overdueCount = activeInvs.filter(
      (i) => i.status === 'Overdue' || (i.status !== 'Paid' && i.dueDate < todayIso)
    ).length;
    return { totalInvoicedUsd, totalCollectedUsd, outstandingUsd, overdueCount };
  }, [state.customerInvoices, todayIso]);

  const nextInvoiceNo = useMemo(
    () =>
      getNextCustomerInvoiceNumber(
        state.customerInvoices,
        state.settings.documentNumbers.financialYear
      ),
    [state.customerInvoices, state.settings.documentNumbers.financialYear]
  );

  const nextReceiptNo = useMemo(
    () =>
      getNextCustomerReceiptNumber(
        state.customerReceipts,
        state.settings.documentNumbers.financialYear
      ),
    [state.customerReceipts, state.settings.documentNumbers.financialYear]
  );

  const handleIssueInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Post') && !can('Create')) {
      notify('Current user role lacks permission to issue Customer Invoices.', 'error');
      return;
    }
    if (!selectedPI) {
      notify('Select an approved Customer PI.', 'error');
      return;
    }

    const res = createCustomerInvoice({
      piId: selectedPI.id,
      challanId: selectedChallanId || undefined,
      invoiceDate,
      dueDate,
      vatTaxPct: Number(vatTaxPct) || 0,
      lineQtys,
      remarks: invoiceRemarks,
    });

    if (!res.ok || !res.data) {
      notify(res.error || 'Failed to issue Customer Invoice.', 'error');
      return;
    }

    notify(
      `Issued Customer Invoice ${res.data.invoiceNumber} for ${formatCurrencyUsd(
        res.data.netReceivableUsd
      )} (${res.data.piNumber}).`,
      'success'
    );
    setInvoiceRemarks('');
    setSelectedChallanId('');
  };

  const handlePostReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Post')) {
      notify('Current user role lacks Post permission for Customer Collections.', 'error');
      return;
    }
    if (!recCustomer) {
      notify('Select a Customer.', 'error');
      return;
    }

    const allocations = customerOpenInvoices
      .map((inv) => ({
        invoiceId: inv.id,
        amountUsd: Math.max(0, Number(invAllocMap[inv.id]) || 0),
      }))
      .filter((a) => a.amountUsd > 0);

    const res = postCustomerReceiptAction({
      customerName: recCustomer,
      receiptDate: recDate,
      paymentMethod: recMethod,
      bankReference: recBankRef,
      receivedAmountUsd: Number(recAmountUsd) || 0,
      allocations,
      remarks: recRemarks,
    });

    if (!res.ok || !res.data) {
      notify(res.error || 'Failed to post Customer Receipt.', 'error');
      return;
    }

    notify(
      `Posted Receipt ${res.data.receiptNumber} (${formatCurrencyUsd(res.data.receivedAmountUsd)}) for ${res.data.customerName}.`,
      'success'
    );
    setRecBankRef('');
    setRecRemarks('');
    setInvAllocMap({});
  };

  const invoiceColumns: DataColumn<CustomerInvoice>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice # / PI',
      sortValue: (r) => r.invoiceNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.invoiceNumber}</p>
          <p className="text-[11px] font-mono-tabular text-[#64748B]">
            {r.piNumber} {r.challanNo ? `· ${r.challanNo}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer & Dates',
      sortValue: (r) => r.customerName,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.customerName}</p>
          <p className="text-[11px] text-[#64748B]">
            Inv: {formatDate(r.invoiceDate)} · Due: {formatDate(r.dueDate)}
          </p>
        </div>
      ),
    },
    {
      key: 'netUsd',
      header: 'Receivable / Collected / Bal',
      align: 'right',
      sortValue: (r) => r.netReceivableUsd,
      render: (r) => {
        const collected = r.collectedAmountUsd || 0;
        const bal = Math.max(0, r.netReceivableUsd - collected);
        return (
          <div className="font-mono-tabular text-xs">
            <p className="font-bold text-[#0F172A]">{formatCurrencyUsd(r.netReceivableUsd)}</p>
            <p className="text-[11px] text-[#065F46]">
              Col: {formatCurrencyUsd(collected)} · Bal:{' '}
              <span className={bal > 0 ? 'font-bold text-[#B91C1C]' : 'text-[#64748B]'}>
                {formatCurrencyUsd(bal)}
              </span>
            </p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'AR Status',
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} tone={getToneForStatus(r.status)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPrintInvoice(r)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
          >
            <Printer className="h-3 w-3" />
            <span>Invoice</span>
          </button>
          {r.status !== 'Paid' && r.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => {
                setTab('collections');
                setRecCustomer(r.customerName);
                const rem = Math.max(0, r.netReceivableUsd - (r.collectedAmountUsd || 0));
                const rounded = Math.round(rem * 100) / 100;
                setInvAllocMap({ [r.id]: rounded });
                setRecAmountUsd(rounded);
              }}
              className="inline-flex items-center gap-1 rounded bg-[#065F46] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#047857]"
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>Collect</span>
            </button>
          )}
          {r.status !== 'Paid' && r.status !== 'Cancelled' && (r.collectedAmountUsd || 0) === 0 && (
            <button
              type="button"
              onClick={() => {
                if (!can('Reject')) {
                  notify('Permission denied.', 'error');
                  return;
                }
                updateCustomerInvoiceStatus(r.id, 'Cancelled');
                notify(`Cancelled Customer Invoice ${r.invoiceNumber}`, 'warning');
              }}
              className="p-1 rounded border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
              title="Cancel Unpaid Invoice"
            >
              <XCircle className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const receiptColumns: DataColumn<CustomerReceipt>[] = [
    {
      key: 'receiptNumber',
      header: 'Receipt #',
      sortValue: (r) => r.receiptNumber,
      render: (r) => (
        <div>
          <p className="font-mono-tabular font-bold text-[#9E1B32]">{r.receiptNumber}</p>
          <p className="text-[11px] text-[#64748B]">{formatDate(r.receiptDate)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer & Allocations',
      sortValue: (r) => r.customerName,
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-[#0F172A]">{r.customerName}</p>
            {r.isAdvance && <StatusBadge label="Advance Credit" tone="indigo" />}
          </div>
          {r.allocations.length > 0 ? (
            <p className="text-[11px] font-mono-tabular text-[#64748B]">
              {r.allocations.map((a) => `${a.invoiceNumber} ($${a.allocatedAmountUsd.toFixed(2)})`).join(', ')}
            </p>
          ) : (
            <p className="text-[11px] text-[#64748B]">Unallocated Customer Advance</p>
          )}
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Method / LC Ref',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.paymentMethod}</p>
          <p className="font-mono-tabular text-[11px] text-[#64748B]">{r.bankReference}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Received (USD / BDT)',
      align: 'right',
      sortValue: (r) => r.receivedAmountUsd,
      render: (r) => (
        <div className="font-mono-tabular">
          <p className="font-bold text-[#065F46]">{formatCurrencyUsd(r.receivedAmountUsd)}</p>
          <p className="text-[11px] text-[#64748B]">
            {formatCurrencyBdt(r.receivedAmountUsd * r.conversionRate, 0)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge label={r.status} tone={r.status === 'Posted' ? 'success' : 'danger'} />
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (r) =>
        r.status === 'Posted' ? (
          <button
            type="button"
            onClick={() => {
              if (!can('Reject')) {
                notify('Permission denied for receipt reversal.', 'error');
                return;
              }
              reverseCustomerReceipt(r.id);
              notify(`Reversed Receipt ${r.receiptNumber} and restored invoice balance.`, 'warning');
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium bg-[#F9EBEE] text-[#881337] border border-[#F3C5CD]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reverse</span>
          </button>
        ) : (
          <span className="text-[11px] text-[#94A3B8]">Reversed</span>
        ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Commercial Invoices &amp; Collections
          </h1>
          <p className="text-xs text-[#64748B]">
            Issue commercial invoices from approved PIs &amp; received challans, and track LC, TT &amp; BEFTN collections.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            exportGenericReportToExcel(
              'Customer_AR_Invoices',
              'Customer AR',
              state.customerInvoices.map((i) => ({
                'Invoice #': i.invoiceNumber,
                'PI #': i.piNumber,
                'Challan #': i.challanNo || '—',
                Customer: i.customerName,
                Retailer: i.retailer,
                'Invoice Date': formatDate(i.invoiceDate, ''),
                'Due Date': formatDate(i.dueDate, ''),
                'Subtotal (USD)': i.subtotalUsd,
                'VAT/Tax (USD)': i.vatTaxUsd,
                'Net Receivable (USD)': i.netReceivableUsd,
                'Collected (USD)': i.collectedAmountUsd,
                'Outstanding (USD)': Math.max(0, i.netReceivableUsd - i.collectedAmountUsd),
                Status: i.status,
              }))
            );
            notify('Exported Customer AR Invoices to Excel.');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9]"
        >
          <Download className="h-3.5 w-3.5 text-[#9E1B32]" />
          <span>Export AR (.xlsx)</span>
        </button>
      </div>

      <ArrangeableBlockGrid
        layoutId="customer-invoices:kpis"
        gridClassName="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
        items={[
          {
            key: 'totalInvoiced',
            title: 'Total Invoiced (USD)',
            render: () => (
              <KpiCard
                label="Total Invoiced (USD)"
                value={formatCurrencyUsd(kpis.totalInvoicedUsd)}
                subValue={formatCurrencyBdt(
                  kpis.totalInvoicedUsd * state.settings.defaultUsdToBdtRate,
                  0
                )}
                accent="indigo"
              />
            ),
          },
          {
            key: 'totalCollected',
            title: 'Collected Receipts',
            render: () => (
              <KpiCard
                label="Collected Receipts"
                value={formatCurrencyUsd(kpis.totalCollectedUsd)}
                accent="emerald"
              />
            ),
          },
          {
            key: 'outstanding',
            title: 'Receivables Outstanding',
            render: () => (
              <KpiCard
                label="Receivables Outstanding"
                value={formatCurrencyUsd(kpis.outstandingUsd)}
                subValue={`${openInvoices.length} open invoice(s)`}
                accent="amber"
              />
            ),
          },
          {
            key: 'overdue',
            title: 'Overdue AR Invoices',
            render: () => (
              <KpiCard
                label="Overdue AR Invoices"
                value={kpis.overdueCount}
                subValue="Past payment due date"
                accent="crimson"
              />
            ),
          },
        ]}
      />

      {/* AR Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-lg border border-[#E5E7EB] w-fit">
        {(
          [
            { id: 'invoices', label: `Customer Invoices (${state.customerInvoices.length})`, icon: FilePlus2 },
            { id: 'collections', label: `Customer Collections (${state.customerReceipts.length})`, icon: Landmark },
            { id: 'aging', label: `Receivable Aging (${receivableAging.length})`, icon: CheckCircle2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'invoices' && (
        <ArrangeableBlockGrid
          layoutId="customer-invoices:invoices-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'issueInvoice',
              title: '01 · Issue Customer Invoice',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title={`Issue Customer Invoice (${nextInvoiceNo})`}
                  subtitle="Supports partial or full PI invoicing; blocks over-invoicing above PI ordered quantity"
                >
                  <form onSubmit={handleIssueInvoice} className="space-y-2">
                    {podReadyChallans.length > 0 && (
                      <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-[#065F46]">
                          POD-Confirmed Challans Ready ({podReadyChallans.length}):
                        </span>
                        {podReadyChallans.slice(0, 6).map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              setSelectedPiId(ch.piId);
                              setSelectedChallanId(ch.id);
                            }}
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                              selectedChallanId === ch.id
                                ? 'border-[#065F46] bg-[#065F46] text-white'
                                : 'border-[#6EE7B7] bg-white text-[#065F46] hover:bg-[#D1FAE5]'
                            }`}
                          >
                            {ch.challanNo} · {ch.customerName}
                          </button>
                        ))}
                      </div>
                    )}
                    <ArrangeableFieldGrid
                      layoutId="customer-invoices:invoice-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
                      items={[
                        {
                          key: 'selectedPiId',
                          label: 'Customer Proforma Invoice *',
                          labelClassName: labelCls,
                          className: 'lg:col-span-2',
                          render: () => (
                            <select
                              value={selectedPiId}
                              onChange={(e) => {
                                setSelectedPiId(e.target.value);
                                setSelectedChallanId('');
                              }}
                              className={inputCls}
                            >
                              <option value="">-- Select Approved PI --</option>
                              {eligiblePIs.map((pi) => (
                                <option key={pi.id} value={pi.id}>
                                  {pi.piNumber} · {pi.customerName} ({pi.status})
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'selectedChallanId',
                          label: 'Link Delivery Challan (Optional)',
                          labelClassName: labelCls,
                          render: () => (
                            <select
                              value={selectedChallanId}
                              onChange={(e) => setSelectedChallanId(e.target.value)}
                              className={inputCls}
                            >
                              <option value="">All Un-Invoiced PI Balance</option>
                              {piChallans.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.challanNo} ({formatNumber(c.totalDispatchQty)} Pcs ·{' '}
                                  {c.podStatus === 'Delivered (POD Confirmed)'
                                    ? 'POD Received'
                                    : c.podStatus}
                                  )
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'invoiceDates',
                          label: 'Invoice Date / Due Date',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <DateInput
                                value={invoiceDate}
                                onChange={setInvoiceDate}
                                className={inputCls}
                              />
                              <DateInput
                                value={dueDate}
                                onChange={setDueDate}
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'vatRemarks',
                          label: 'VAT / Tax % & Remarks',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-3 gap-1.5">
                              <input
                                type="number"
                                step="0.1"
                                min={0}
                                value={vatTaxPct}
                                onChange={(e) => setVatTaxPct(e.target.value)}
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="text"
                                value={invoiceRemarks}
                                onChange={(e) => setInvoiceRemarks(e.target.value)}
                                className={`${inputCls} col-span-2`}
                              />
                            </div>
                          ),
                        },
                      ]}
                    />

                    {selectedPI && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="bg-[#F9EBEE] text-[#881337] border-b border-[#F3C5CD]">
                              <th className="px-3 py-2">SKU</th>
                              <th className="px-3 py-2 text-right">PI Qty</th>
                              <th className="px-3 py-2 text-right">Prev Invoiced</th>
                              <th className="px-3 py-2 text-right">Remaining</th>
                              <th className="px-3 py-2 text-right">Unit Price ($)</th>
                              <th className="px-3 py-2 text-right">Invoice Qty</th>
                              <th className="px-3 py-2 text-right">Line Total ($)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9]">
                            {selectedPI.lines.map((line) => {
                              const prevInv = previouslyInvoicedByLine.get(line.id) || 0;
                              const rem = Math.max(0, line.qty - prevInv);
                              const qty = lineQtys[line.id] ?? 0;
                              const unitEff = line.unitPriceUsd * (1 - (line.discountPct || 0) / 100);
                              return (
                                <tr key={line.id}>
                                  <td className="px-3 py-2 font-mono-tabular">
                                    <p className="font-bold text-[#9E1B32]">{line.productCodeErp}</p>
                                    <p className="text-[11px] text-[#64748B] font-sans">{line.description}</p>
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono-tabular">{formatNumber(line.qty)}</td>
                                  <td className="px-3 py-2 text-right font-mono-tabular text-[#64748B]">
                                    {formatNumber(prevInv)}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-[#92400E]">
                                    {formatNumber(rem)}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono-tabular">
                                    ${unitEff.toFixed(4)}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      max={rem}
                                      value={qty}
                                      onChange={(e) =>
                                        setLineQtys((prev) => ({
                                          ...prev,
                                          [line.id]: Math.max(0, Number(e.target.value) || 0),
                                        }))
                                      }
                                      className="h-8 w-24 px-2 text-right font-mono-tabular rounded border border-[#CBD5E1]"
                                    />
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono-tabular font-bold text-[#065F46]">
                                    {formatCurrencyUsd(qty * unitEff)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7D1527]"
                      >
                        <FilePlus2 className="h-4 w-4" />
                        <span>Issue Customer Invoice</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'invoicesTable',
              title: '02 · Customer Invoices Register',
              render: () => (
                <DataTable
                  tableId="customer-invoices"
                  data={state.customerInvoices}
                  columns={invoiceColumns}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search invoice #, PI #, customer, challan..."
                  searchFilter={(r, q) =>
                    `${r.invoiceNumber} ${r.piNumber} ${r.customerName} ${r.challanNo || ''} ${r.status}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'collections' && (
        <ArrangeableBlockGrid
          layoutId="customer-invoices:collections-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'recordReceipt',
              title: '01 · Record Customer Receipt / Collection',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title={`Record Customer Receipt / Collection (${nextReceiptNo})`}
                  subtitle="Allocate partial or full LC / TT / BEFTN collections against open Customer Invoices"
                >
                  <form onSubmit={handlePostReceipt} className="space-y-2">
                    <ArrangeableFieldGrid
                      layoutId="customer-invoices:receipt-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
                      items={[
                        {
                          key: 'recCustomer',
                          label: 'Customer *',
                          labelClassName: labelCls,
                          className: 'lg:col-span-2',
                          render: () => (
                            <select
                              value={recCustomer}
                              onChange={(e) => setRecCustomer(e.target.value)}
                              className={inputCls}
                            >
                              <option value="">-- Select Customer --</option>
                              {customerChoices.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                        {
                          key: 'recDateMethod',
                          label: 'Receipt Date & Method',
                          labelClassName: labelCls,
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <DateInput
                                value={recDate}
                                onChange={setRecDate}
                                className={inputCls}
                              />
                              <select
                                value={recMethod}
                                onChange={(e) =>
                                  setRecMethod(e.target.value as CustomerReceipt['paymentMethod'])
                                }
                                className={inputCls}
                              >
                                <option value="LC Realization">LC Realization</option>
                                <option value="TT">TT</option>
                                <option value="BEFTN">BEFTN</option>
                                <option value="Cheque">Cheque</option>
                                <option value="Cash">Cash</option>
                              </select>
                            </div>
                          ),
                        },
                        {
                          key: 'recBankRef',
                          label: 'Bank / LC Reference *',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="text"
                              required
                              value={recBankRef}
                              onChange={(e) => setRecBankRef(e.target.value)}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'recAmountUsd',
                          label: 'Received Amount (USD) *',
                          labelClassName: labelCls,
                          render: () => (
                            <input
                              type="number"
                              step="0.01"
                              min={0.01}
                              value={recAmountUsd}
                              onChange={(e) => setRecAmountUsd(Number(e.target.value) || 0)}
                              className={`${inputCls} font-mono-tabular font-bold`}
                            />
                          ),
                        },
                      ]}
                    />

                    {customerOpenInvoices.length > 0 && (
                      <div className="rounded-lg border border-[#A7F3D0] bg-white overflow-hidden">
                        <div className="px-3.5 py-2 bg-[#ECFDF5] border-b border-[#A7F3D0] flex items-center justify-between text-xs">
                          <span className="font-bold text-[#065F46]">
                            Open Invoices for {recCustomer} ({customerOpenInvoices.length})
                          </span>
                          <input
                            type="text"
                            value={recRemarks}
                            onChange={(e) => setRecRemarks(e.target.value)}
                            className="h-7 w-64 px-2 text-xs rounded border border-[#CBD5E1] bg-white"
                          />
                        </div>
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="bg-[#F9EBEE] text-[#881337] border-b border-[#F3C5CD]">
                              <th className="px-3 py-2">Invoice # / PI</th>
                              <th className="px-3 py-2">Due Date</th>
                              <th className="px-3 py-2 text-right">Net Invoice ($)</th>
                              <th className="px-3 py-2 text-right">Collected ($)</th>
                              <th className="px-3 py-2 text-right">Outstanding ($)</th>
                              <th className="px-3 py-2 text-right">Allocate ($)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9]">
                            {customerOpenInvoices.map((inv) => {
                              const rem = Math.max(0, inv.netReceivableUsd - (inv.collectedAmountUsd || 0));
                              const alloc = invAllocMap[inv.id] ?? 0;
                              return (
                                <tr key={inv.id}>
                                  <td className="px-3 py-2 font-mono-tabular">
                                    <p className="font-bold text-[#9E1B32]">{inv.invoiceNumber}</p>
                                    <p className="text-[11px] text-[#64748B]">{inv.piNumber}</p>
                                  </td>
                                  <td className="px-3 py-2 font-mono-tabular">{formatDate(inv.dueDate)}</td>
                                  <td className="px-3 py-2 text-right font-mono-tabular">
                                    {formatCurrencyUsd(inv.netReceivableUsd)}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono-tabular text-[#64748B]">
                                    {formatCurrencyUsd(inv.collectedAmountUsd || 0)}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono-tabular font-bold text-[#92400E]">
                                    {formatCurrencyUsd(rem)}
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min={0}
                                      max={rem + 0.01}
                                      value={alloc}
                                      onChange={(e) => {
                                        const v = Math.max(0, Number(e.target.value) || 0);
                                        const next = { ...invAllocMap, [inv.id]: v };
                                        setInvAllocMap(next);
                                        const sum = Object.values(next).reduce((s, n) => s + n, 0);
                                        setRecAmountUsd(Math.round(sum * 100) / 100);
                                      }}
                                      className="h-8 w-28 px-2 text-right font-mono-tabular font-bold rounded border border-[#CBD5E1]"
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
                      >
                        <Landmark className="h-4 w-4" />
                        <span>Post Customer Receipt</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'receiptsTable',
              title: '02 · Customer Receipts Register',
              render: () => (
                <DataTable
                  tableId="customer-receipts"
                  data={state.customerReceipts}
                  columns={receiptColumns}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search receipt #, customer, LC/bank ref..."
                  searchFilter={(r, q) =>
                    `${r.receiptNumber} ${r.customerName} ${r.bankReference} ${r.paymentMethod}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'aging' && (
        <MintSection
          stepNumber="01"
          title="Customer Receivable & Aging Summary"
          subtitle="Live customer-wise invoiced, collected, overdue, and advance credit positions"
        >
          <DataTable
            compact
            tableId="receivable-aging"
            data={receivableAging}
            rowKey={(r) => r.customerName}
            searchPlaceholder="Search customer name..."
            searchFilter={(r, q) => r.customerName.toLowerCase().includes(q)}
            columns={[
              {
                key: 'customerName',
                header: 'Customer Name',
                sortValue: (r) => r.customerName,
                render: (r) => (
                  <span className="font-semibold text-xs text-[#0F172A]">{r.customerName}</span>
                ),
              },
              {
                key: 'invoiced',
                header: 'Invoiced (USD)',
                align: 'right',
                sortValue: (r) => r.totalInvoicedUsd,
                render: (r) => (
                  <span className="font-mono-tabular text-xs">
                    {formatCurrencyUsd(r.totalInvoicedUsd)}
                  </span>
                ),
              },
              {
                key: 'collected',
                header: 'Collected (USD)',
                align: 'right',
                sortValue: (r) => r.totalCollectedUsd,
                render: (r) => (
                  <span className="font-mono-tabular text-xs text-[#065F46]">
                    {formatCurrencyUsd(r.totalCollectedUsd)}
                  </span>
                ),
              },
              {
                key: 'outstanding',
                header: 'Outstanding (USD)',
                align: 'right',
                sortValue: (r) => r.outstandingUsd,
                render: (r) => (
                  <span className="font-mono-tabular text-xs font-bold text-[#92400E]">
                    {formatCurrencyUsd(r.outstandingUsd)}
                  </span>
                ),
              },
              {
                key: 'overdue',
                header: 'Overdue (USD)',
                align: 'right',
                sortValue: (r) => r.overdueUsd,
                render: (r) => (
                  <span className="font-mono-tabular text-xs font-bold text-[#B91C1C]">
                    {formatCurrencyUsd(r.overdueUsd)}
                  </span>
                ),
              },
              {
                key: 'advance',
                header: 'Advance Credit (USD)',
                align: 'right',
                sortValue: (r) => r.unallocatedCreditUsd,
                render: (r) => (
                  <span className="font-mono-tabular text-xs text-[#4F46E5]">
                    {formatCurrencyUsd(r.unallocatedCreditUsd)}
                  </span>
                ),
              },
            ]}
          />
        </MintSection>
      )}

      {/* Printable Commercial Customer Invoice */}
      <Modal
        open={Boolean(printInvoice)}
        onClose={() => setPrintInvoice(null)}
        title={`Commercial Invoice — ${printInvoice?.invoiceNumber || ''}`}
        subtitle={printInvoice?.customerName}
        isPrintModal
        maxWidthClass="max-w-3xl"
        headerActions={
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9E1B32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7D1527]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Commercial Invoice</span>
          </button>
        }
      >
        {printInvoice && (
          <div className="space-y-2 text-xs text-[#0F172A]">
            <div className="border-b-2 border-[#9E1B32] pb-3 flex justify-between items-start gap-3">
              <div className="space-y-1">
                <img
                  src={state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH}
                  alt={state.settings.companyName}
                  className={
                    state.settings.companyLogoDataUri
                      ? 'h-10 max-w-[220px] w-auto object-contain object-left select-none'
                      : 'h-10 w-auto object-contain -ml-2 select-none'
                  }
                />
                <h2 className="font-bold text-base text-[#9E1B32]">{state.settings.companyName}</h2>
                <p>{state.settings.companyAddress}</p>
                <p>BIN: {state.settings.binNo} | TIN: {state.settings.tinNo}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-sm">COMMERCIAL INVOICE</p>
                <p className="font-mono-tabular font-bold">{printInvoice.invoiceNumber}</p>
                <p>PI Ref: {printInvoice.piNumber}</p>
                <p>Date: {formatDate(printInvoice.invoiceDate)} · Due: {formatDate(printInvoice.dueDate)}</p>
              </div>
            </div>
            <div className="bg-[#FAFAFA] p-3 rounded border border-[#E5E7EB] flex justify-between">
              <div>
                <p className="text-[10px] uppercase font-bold text-[#64748B]">Bill To Customer</p>
                <p className="font-bold text-sm">{printInvoice.customerName}</p>
                <p>Buyer / Retailer: {printInvoice.retailer}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase font-bold text-[#64748B]">Collection Status</p>
                <p className="font-bold">{printInvoice.status}</p>
                {printInvoice.challanNo && <p>Challan: {printInvoice.challanNo}</p>}
              </div>
            </div>
            <table className="w-full border-collapse border border-[#CBD5E1] font-mono-tabular">
              <thead>
                <tr className="bg-[#F9EBEE] text-[#881337]">
                  <th className="border border-[#CBD5E1] px-2.5 py-2 text-left">SKU</th>
                  <th className="border border-[#CBD5E1] px-2.5 py-2 text-left font-sans">Description</th>
                  <th className="border border-[#CBD5E1] px-2.5 py-2 text-right">Qty (Pcs)</th>
                  <th className="border border-[#CBD5E1] px-2.5 py-2 text-right">Unit ($)</th>
                  <th className="border border-[#CBD5E1] px-2.5 py-2 text-right">Total ($)</th>
                </tr>
              </thead>
              <tbody>
                {printInvoice.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-bold">{l.productCodeErp}</td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-sans">{l.description}</td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right">{formatNumber(l.qty)}</td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right">${l.unitPriceUsd.toFixed(4)}</td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right">${l.lineTotalUsd.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap justify-between items-end gap-4 pt-2 border-t border-[#E2E8F0]">
              <div className="text-[11px] text-[#475569] space-y-0.5">
                <p className="font-bold text-[#0F172A] uppercase text-[10px]">
                  Beneficiary Bank Details
                </p>
                <p>
                  {state.settings.bankName} — {state.settings.bankBranch}
                </p>
                <p className="font-mono-tabular">
                  A/C: {state.settings.bankAccountNo} · SWIFT: {state.settings.bankSwift}
                </p>
              </div>
              <div className="w-64 space-y-1 font-mono-tabular">
                <div className="flex justify-between">
                  <span className="font-sans">Subtotal:</span>
                  <strong>{formatCurrencyUsd(printInvoice.subtotalUsd)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">VAT / Tax ({printInvoice.vatTaxPct}%):</span>
                  <strong>{formatCurrencyUsd(printInvoice.vatTaxUsd)}</strong>
                </div>
                <div className="flex justify-between border-t border-[#CBD5E1] pt-1 text-sm text-[#9E1B32]">
                  <span className="font-sans font-bold">Net Receivable:</span>
                  <strong>{formatCurrencyUsd(printInvoice.netReceivableUsd)}</strong>
                </div>
                <div className="flex justify-between text-[#065F46]">
                  <span className="font-sans">Collected:</span>
                  <strong>{formatCurrencyUsd(printInvoice.collectedAmountUsd)}</strong>
                </div>
              </div>
            </div>
            <div className="pt-8 flex justify-end">
              <div className="w-56 text-center border-t border-[#64748B] pt-1 text-[11px]">
                <p className="font-bold text-[#0F172A]">
                  {state.settings.authorizedSignatory || 'Authorised Signatory'}
                </p>
                <p className="text-[#64748B]">For {state.settings.companyName}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
