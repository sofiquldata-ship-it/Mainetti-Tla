import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Factory,
  Plus,
  Store,
  Trash2,
  Truck,
  Warehouse,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import {
  CurrencyCode,
  CustomerMaster,
  ProductOptionCategory,
  RetailerMaster,
  SupplierMaster,
  TaxInclusionMode,
  VehicleMaster,
  WarehouseMaster,
} from '../types/erp';
import {
  formatCurrencyUsd,
  formatNumber,
  formatPoTaxSummary,
  getNextCustomerCode,
  getNextRetailerCode,
  getNextSupplierCode,
  resolveSupplierDefaultTaxModes,
} from '../utils/calculations';
import { FORM_INPUT_CLS } from '../utils/uiStyles';
import { ProductOptionsPanel } from './ProductOptionsPanel';

type MasterTab =
  | 'customers'
  | 'retailers'
  | 'suppliers'
  | 'warehouses'
  | 'vehicles'
  | 'mushak-types'
  | 'uom'
  | 'materials'
  | 'payment-terms'
  | 'shipping-terms'
  | 'shipping-modes'
  | 'product-options';

const PRIMARY_ENTITY_TABS: Array<{
  id: 'customers' | 'retailers' | 'suppliers' | 'warehouses' | 'vehicles';
  label: string;
  singular: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'customers', label: 'Customers', singular: 'Customer', icon: Building2 },
  { id: 'retailers', label: 'Retailers', singular: 'Retailer', icon: Store },
  { id: 'suppliers', label: 'Suppliers', singular: 'Supplier', icon: Factory },
  { id: 'warehouses', label: 'Warehouses', singular: 'Warehouse', icon: Warehouse },
  { id: 'vehicles', label: 'Vehicles', singular: 'Vehicle', icon: Truck },
];

const LOOKUP_TABS: Array<{
  id: Exclude<MasterTab, 'customers' | 'retailers' | 'suppliers' | 'warehouses' | 'vehicles'>;
  label: string;
  singular: string;
  category: ProductOptionCategory;
}> = [
  { id: 'mushak-types', label: 'Mushak Types', singular: 'Mushak Type', category: 'Mushak Product Type' },
  { id: 'uom', label: 'Units of Measure', singular: 'Unit', category: 'Unit of Measure' },
  { id: 'materials', label: 'Materials', singular: 'Material', category: 'Material / Substrate' },
  { id: 'payment-terms', label: 'Payment Terms', singular: 'Payment Term', category: 'Payment Term' },
  { id: 'shipping-terms', label: 'Shipping Terms', singular: 'Shipping Term', category: 'Shipping Term' },
  { id: 'shipping-modes', label: 'Shipping Modes', singular: 'Shipping Mode', category: 'Shipping Mode' },
  { id: 'product-options', label: 'Label & Fold Types', singular: 'Option', category: 'Label / Product Type' },
];

function SegmentedStatusFilter<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string; count: number }>;
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#F1F5F9] p-1 border border-[#E2E8F0]">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              active
                ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <span>{opt.label}</span>
            <span className="ml-1 font-mono-tabular text-[11px] opacity-70">{opt.count}</span>
          </button>
        );
      })}
    </div>
  );
}

export const MasterDataView: React.FC = () => {
  const {
    state,
    can,
    notify,
    upsertCustomerMaster,
    deleteCustomerMaster,
    upsertRetailerMaster,
    deleteRetailerMaster,
    upsertSupplierMaster,
    deleteSupplierMaster,
    upsertWarehouse,
    deleteWarehouse,
    upsertVehicle,
    deleteVehicle,
  } = useErp();

  const [tab, setTab] = useState<MasterTab>('customers');
  const [formOpen, setFormOpen] = useState(true);

  // Filter states for directory tables
  const [customerStatusFilter, setCustomerStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [retailerStatusFilter, setRetailerStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [supplierStatusFilter, setSupplierStatusFilter] = useState<
    'ALL' | SupplierMaster['approvalStatus']
  >('ALL');
  const [warehouseStatusFilter, setWarehouseStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [vehicleStatusFilter, setVehicleStatusFilter] = useState<'ALL' | VehicleMaster['status']>('ALL');

  // Customer form state
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [custForm, setCustForm] = useState<Omit<CustomerMaster, 'id' | 'customerCode'>>({
    name: '',
    billingAddress: '',
    deliveryAddress: '',
    city: 'Dhaka',
    contactPerson: '',
    phone: '',
    email: '',
    tinNo: '',
    binNo: '',
    paymentTerms: 'LC at 30 Days Sight from Delivery Date',
    creditLimitUsd: 50000,
    currency: 'USD',
    status: 'Active',
    remarks: '',
  });

  // Retailer form state
  const [editingRetailerId, setEditingRetailerId] = useState<string | null>(null);
  const [retForm, setRetForm] = useState<Omit<RetailerMaster, 'id'>>({
    retailerCode: '',
    name: '',
    country: 'South Korea',
    brandReference: '',
    status: 'Active',
    remarks: '',
  });

  // Supplier form state
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supForm, setSupForm] = useState<Omit<SupplierMaster, 'id' | 'supplierCode'>>({
    name: '',
    address: '',
    contactPerson: '',
    phone: '',
    email: '',
    ccEmails: '',
    binNo: '',
    tinNo: '',
    bankName: 'Dutch-Bangla Bank PLC',
    bankAccount: '',
    routingNumber: '',
    paymentTerms: '30 Days Credit from Bill Submission',
    currency: 'BDT',
    leadTimeWd: 7,
    rating: 4.5,
    approvalStatus: 'Approved',
    defaultVdsMode: 'excluding',
    defaultTdsMode: 'excluding',
    remarks: '',
  });

  // Warehouse form state
  const [editingWhId, setEditingWhId] = useState<string | null>(null);
  const [whForm, setWhForm] = useState<Omit<WarehouseMaster, 'id'>>({
    code: '',
    name: '',
    address: '',
    locationRackDefault: 'RACK-A1-BIN01',
    managerName: '',
    status: 'Active',
  });

  // Vehicle form state
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vForm, setVForm] = useState<Omit<VehicleMaster, 'id' | 'vehicleCode'>>({
    vehicleNumber: '',
    vehicleType: 'Covered Van',
    capacityKg: 3000,
    driverName: '',
    driverPhone: '',
    ownershipType: 'Company Owned',
    status: 'Available',
  });

  const nextCustomerCode = useMemo(
    () => getNextCustomerCode(state.settings.customers),
    [state.settings.customers]
  );
  const nextRetailerCode = useMemo(
    () => getNextRetailerCode(state.retailerMasters),
    [state.retailerMasters]
  );
  const nextSupplierCode = useMemo(
    () => getNextSupplierCode(state.supplierMasters),
    [state.supplierMasters]
  );
  const nextVehicleCode = useMemo(
    () => `VEH-${String(state.vehicles.length + 1).padStart(2, '0')}`,
    [state.vehicles.length]
  );

  // Reset edit states cleanly
  const resetCustomerForm = () => {
    setEditingCustomerId(null);
    setCustForm({
      name: '',
      billingAddress: '',
      deliveryAddress: '',
      city: 'Dhaka',
      contactPerson: '',
      phone: '',
      email: '',
      tinNo: '',
      binNo: '',
      paymentTerms: 'LC at 30 Days Sight from Delivery Date',
      creditLimitUsd: 50000,
      currency: 'USD',
      status: 'Active',
      remarks: '',
    });
  };

  // Customer Handlers
  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingCustomerId ? 'Edit' : 'Create')) {
      notify('Permission denied for current user role.', 'error');
      return;
    }
    if (!custForm.name.trim()) {
      notify('Customer Name is required.', 'error');
      return;
    }
    const existing = state.settings.customers.find((c) => c.id === editingCustomerId);
    const payload: CustomerMaster = {
      ...custForm,
      id: editingCustomerId || `cus-${Date.now()}`,
      customerCode: existing?.customerCode || nextCustomerCode,
    };
    upsertCustomerMaster(payload);
    notify(
      editingCustomerId
        ? `Updated customer ${payload.name} (${payload.customerCode}).`
        : `Created customer ${payload.name} (${payload.customerCode}).`,
      'success'
    );
    resetCustomerForm();
  };

  const handleDeleteCustomer = (c: CustomerMaster) => {
    if (!can('Delete Draft')) {
      notify('Only authorized admins/roles can delete master records.', 'error');
      return;
    }
    const hasPI = state.customerPIs.some((p) => p.customerName === c.name);
    if (hasPI) {
      notify(
        `Cannot delete ${c.name}: linked Proforma Invoices exist. Set status to Inactive instead.`,
        'error'
      );
      return;
    }
    deleteCustomerMaster(c.id);
    notify(`Deleted customer ${c.name}.`, 'info');
  };

  // Retailer Handlers
  const handleSaveRetailer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingRetailerId ? 'Edit' : 'Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    if (!retForm.name.trim()) {
      notify('Retailer Name is required.', 'error');
      return;
    }
    const existing = state.retailerMasters.find((r) => r.id === editingRetailerId);
    const payload: RetailerMaster = {
      ...retForm,
      id: editingRetailerId || `ret-${Date.now()}`,
      retailerCode: existing?.retailerCode || nextRetailerCode,
    };
    upsertRetailerMaster(payload);
    notify(`Saved retailer ${payload.name} (${payload.retailerCode}).`, 'success');
    setEditingRetailerId(null);
    setRetForm({
      retailerCode: '',
      name: '',
      country: 'South Korea',
      brandReference: '',
      status: 'Active',
      remarks: '',
    });
  };

  // Supplier Handlers
  const handleSaveSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingSupplierId ? 'Edit' : 'Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    if (!supForm.name.trim()) {
      notify('Supplier Name is required.', 'error');
      return;
    }
    const existing = state.supplierMasters.find((s) => s.id === editingSupplierId);
    const payload: SupplierMaster = {
      ...supForm,
      id: editingSupplierId || `sup-${Date.now()}`,
      supplierCode: existing?.supplierCode || nextSupplierCode,
    };
    upsertSupplierMaster(payload);
    notify(`Saved supplier ${payload.name} (${payload.supplierCode}).`, 'success');
    setEditingSupplierId(null);
    setSupForm({
      name: '',
      address: '',
      contactPerson: '',
      phone: '',
      email: '',
      ccEmails: '',
      binNo: '',
      tinNo: '',
      bankName: 'Dutch-Bangla Bank PLC',
      bankAccount: '',
      routingNumber: '',
      paymentTerms: '30 Days Credit from Bill Submission',
      currency: 'BDT',
      leadTimeWd: 7,
      rating: 4.5,
      approvalStatus: 'Approved',
      defaultVdsMode: 'excluding',
      defaultTdsMode: 'excluding',
      remarks: '',
    });
  };

  // Warehouse Handlers
  const handleSaveWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingWhId ? 'Edit' : 'Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    if (!whForm.code.trim() || !whForm.name.trim()) {
      notify('Warehouse Code and Name are required.', 'error');
      return;
    }
    const payload: WarehouseMaster = {
      ...whForm,
      id: editingWhId || `wh-${Date.now()}`,
    };
    upsertWarehouse(payload);
    notify(`Saved warehouse ${payload.name}.`, 'success');
    setEditingWhId(null);
    setWhForm({
      code: '',
      name: '',
      address: '',
      locationRackDefault: 'RACK-A1-BIN01',
      managerName: '',
      status: 'Active',
    });
  };

  // Vehicle Handlers
  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can(editingVehicleId ? 'Edit' : 'Create')) {
      notify('Permission denied.', 'error');
      return;
    }
    const trimmedNum = vForm.vehicleNumber.trim().toUpperCase();
    if (!trimmedNum) {
      notify('Vehicle Registration Number is required.', 'error');
      return;
    }
    const existing = state.vehicles.find((v) => v.id === editingVehicleId);
    const payload: VehicleMaster = {
      ...vForm,
      vehicleNumber: trimmedNum,
      id: editingVehicleId || `veh-${Date.now()}`,
      vehicleCode: existing?.vehicleCode || nextVehicleCode,
    };
    upsertVehicle(payload);
    notify(
      editingVehicleId ? `Updated vehicle ${trimmedNum}.` : `Registered vehicle ${trimmedNum}.`,
      'success'
    );
    setEditingVehicleId(null);
    setVForm({
      vehicleNumber: '',
      vehicleType: 'Covered Van',
      capacityKg: 3000,
      driverName: '',
      driverPhone: '',
      ownershipType: 'Company Owned',
      status: 'Available',
    });
  };

  // Filtered datasets
  const filteredCustomers = useMemo(() => {
    if (customerStatusFilter === 'ALL') return state.settings.customers;
    return state.settings.customers.filter((c) => c.status === customerStatusFilter);
  }, [state.settings.customers, customerStatusFilter]);

  const filteredRetailers = useMemo(() => {
    if (retailerStatusFilter === 'ALL') return state.retailerMasters;
    return state.retailerMasters.filter((r) => r.status === retailerStatusFilter);
  }, [state.retailerMasters, retailerStatusFilter]);

  const filteredSuppliers = useMemo(() => {
    if (supplierStatusFilter === 'ALL') return state.supplierMasters;
    return state.supplierMasters.filter((s) => s.approvalStatus === supplierStatusFilter);
  }, [state.supplierMasters, supplierStatusFilter]);

  const filteredWarehouses = useMemo(() => {
    if (warehouseStatusFilter === 'ALL') return state.warehouses;
    return state.warehouses.filter((w) => w.status === warehouseStatusFilter);
  }, [state.warehouses, warehouseStatusFilter]);

  const filteredVehicles = useMemo(() => {
    if (vehicleStatusFilter === 'ALL') return state.vehicles;
    return state.vehicles.filter((v) => v.status === vehicleStatusFilter);
  }, [state.vehicles, vehicleStatusFilter]);

  // Table Columns
  const customerCols: DataColumn<CustomerMaster>[] = [
    {
      key: 'code',
      header: 'Code',
      sortValue: (r) => r.customerCode,
      render: (r) => <span className="font-mono-tabular font-semibold text-[#9E1B32]">{r.customerCode}</span>,
    },
    {
      key: 'name',
      header: 'Customer / Factory',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.name}</p>
          <p className="text-[11px] text-[#64748B] truncate max-w-[260px]">
            {r.billingAddress || 'No billing address on file'}
          </p>
        </div>
      ),
    },
    {
      key: 'city',
      header: 'Zone / City',
      sortValue: (r) => r.city,
      render: (r) => <span className="text-xs text-[#334155]">{r.city || '—'}</span>,
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F172A]">{r.contactPerson || '—'}</p>
          <p className="text-[11px] text-[#64748B] font-mono-tabular">{r.phone || r.email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'bin',
      header: 'BIN / TIN',
      render: (r) => (
        <div className="text-[11px] font-mono-tabular text-[#334155]">
          <p>BIN: {r.binNo || '—'}</p>
          <p className="text-[#64748B]">TIN: {r.tinNo || '—'}</p>
        </div>
      ),
    },
    {
      key: 'limit',
      header: 'Credit Limit',
      align: 'right',
      sortValue: (r) => r.creditLimitUsd,
      render: (r) => (
        <span className="font-mono-tabular font-semibold text-[#0F172A]">
          {formatCurrencyUsd(r.creditLimitUsd, 0)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge label={r.status} tone={r.status === 'Active' ? 'success' : 'neutral'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setEditingCustomerId(r.id);
              setCustForm({
                name: r.name,
                billingAddress: r.billingAddress,
                deliveryAddress: r.deliveryAddress,
                city: r.city,
                contactPerson: r.contactPerson,
                phone: r.phone,
                email: r.email,
                tinNo: r.tinNo,
                binNo: r.binNo,
                paymentTerms: r.paymentTerms,
                creditLimitUsd: r.creditLimitUsd,
                currency: r.currency,
                status: r.status,
                remarks: r.remarks || '',
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] transition-colors cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => handleDeleteCustomer(r)}
            className="rounded-md p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
            title="Delete Customer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const retailerCols: DataColumn<RetailerMaster>[] = [
    {
      key: 'code',
      header: 'Code',
      sortValue: (r) => r.retailerCode,
      render: (r) => <span className="font-mono-tabular font-semibold text-[#9E1B32]">{r.retailerCode}</span>,
    },
    {
      key: 'name',
      header: 'Retailer / Buyer Name',
      sortValue: (r) => r.name,
      render: (r) => <span className="font-semibold text-[#0F172A]">{r.name}</span>,
    },
    {
      key: 'country',
      header: 'Origin Country',
      sortValue: (r) => r.country,
      render: (r) => <span className="text-xs text-[#334155]">{r.country || '—'}</span>,
    },
    {
      key: 'brand',
      header: 'Brand / Program Reference',
      render: (r) => <span className="text-xs text-[#475569]">{r.brandReference || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge label={r.status} tone={r.status === 'Active' ? 'success' : 'neutral'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setEditingRetailerId(r.id);
              setRetForm({
                retailerCode: r.retailerCode,
                name: r.name,
                country: r.country,
                brandReference: r.brandReference,
                status: r.status,
                remarks: r.remarks || '',
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] transition-colors cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              deleteRetailerMaster(r.id);
              notify(`Removed retailer ${r.name}.`, 'info');
            }}
            className="rounded-md p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const supplierCols: DataColumn<SupplierMaster>[] = [
    {
      key: 'code',
      header: 'Code',
      sortValue: (r) => r.supplierCode,
      render: (r) => <span className="font-mono-tabular font-semibold text-[#9E1B32]">{r.supplierCode}</span>,
    },
    {
      key: 'name',
      header: 'Supplier / Vendor',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.name}</p>
          <p className="text-[11px] text-[#64748B] truncate max-w-[230px]">{r.address || '—'}</p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact & Email',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F172A]">
            {r.contactPerson || '—'} {r.phone ? `· ${r.phone}` : ''}
          </p>
          <p className="text-[#64748B]">To: {r.email || '—'}</p>
          {r.ccEmails ? (
            <p className="text-[11px] text-[#64748B] truncate max-w-[230px]" title={r.ccEmails}>
              CC: {r.ccEmails}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'bank',
      header: 'Bank / Routing (BEFTN)',
      render: (r) => (
        <div className="text-[11px]">
          <p className="font-medium text-[#0F172A]">{r.bankName}</p>
          <p className="font-mono-tabular text-[#64748B]">A/C: {r.bankAccount || '—'}</p>
        </div>
      ),
    },
    {
      key: 'lead',
      header: 'Lead Time',
      align: 'right',
      sortValue: (r) => r.leadTimeWd,
      render: (r) => <span className="font-mono-tabular text-xs">{r.leadTimeWd} WD</span>,
    },
    {
      key: 'rating',
      header: 'Rating',
      align: 'right',
      sortValue: (r) => r.rating,
      render: (r) => <span className="font-mono-tabular font-semibold">{r.rating.toFixed(1)} / 5</span>,
    },
    {
      key: 'taxDefault',
      header: 'Default PO VDS / TDS',
      sortValue: (r) => {
        const { vdsMode, tdsMode } = resolveSupplierDefaultTaxModes(r);
        return formatPoTaxSummary(vdsMode, tdsMode);
      },
      render: (r) => {
        const { vdsMode, tdsMode } = resolveSupplierDefaultTaxModes(r);
        return (
          <div className="text-[11px] font-medium whitespace-nowrap">
            <span className={vdsMode === 'including' ? 'text-[#047857] font-semibold' : 'text-[#64748B]'}>
              VDS: {vdsMode === 'including' ? 'Incl' : 'Excl'}
            </span>
            <span className="mx-1 text-[#CBD5E1]">·</span>
            <span className={tdsMode === 'including' ? 'text-[#047857] font-semibold' : 'text-[#64748B]'}>
              TDS: {tdsMode === 'including' ? 'Incl' : 'Excl'}
            </span>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Approval',
      render: (r) => <StatusBadge label={r.approvalStatus} tone={getToneForStatus(r.approvalStatus)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setEditingSupplierId(r.id);
              const taxDef = resolveSupplierDefaultTaxModes(r);
              setSupForm({
                name: r.name,
                address: r.address,
                contactPerson: r.contactPerson,
                phone: r.phone,
                email: r.email,
                ccEmails: r.ccEmails,
                binNo: r.binNo,
                tinNo: r.tinNo,
                bankName: r.bankName,
                bankAccount: r.bankAccount,
                routingNumber: r.routingNumber,
                paymentTerms: r.paymentTerms,
                currency: r.currency,
                leadTimeWd: r.leadTimeWd,
                rating: r.rating,
                approvalStatus: r.approvalStatus,
                defaultVdsMode: taxDef.vdsMode,
                defaultTdsMode: taxDef.tdsMode,
                remarks: r.remarks || '',
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] transition-colors cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              const hasPO = state.supplierPOs.some((p) => p.supplierName === r.name);
              if (hasPO) {
                notify(`Cannot delete ${r.name}: linked Purchase Orders exist.`, 'error');
                return;
              }
              deleteSupplierMaster(r.id);
              notify(`Removed supplier ${r.name}.`, 'info');
            }}
            className="rounded-md p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const warehouseCols: DataColumn<WarehouseMaster>[] = [
    {
      key: 'code',
      header: 'WH Code',
      sortValue: (r) => r.code,
      render: (r) => <span className="font-mono-tabular font-semibold text-[#9E1B32]">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Warehouse / Store Name',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.name}</p>
          <p className="text-[11px] text-[#64748B]">{r.address || '—'}</p>
        </div>
      ),
    },
    {
      key: 'rack',
      header: 'Default Rack / Bin',
      render: (r) => <span className="font-mono-tabular text-xs">{r.locationRackDefault}</span>,
    },
    {
      key: 'manager',
      header: 'Store In-Charge',
      render: (r) => <span className="text-xs font-medium">{r.managerName || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge label={r.status} tone={r.status === 'Active' ? 'success' : 'neutral'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setEditingWhId(r.id);
              setWhForm({
                code: r.code,
                name: r.name,
                address: r.address,
                locationRackDefault: r.locationRackDefault,
                managerName: r.managerName,
                status: r.status,
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] transition-colors cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              deleteWarehouse(r.id);
              notify(`Removed warehouse ${r.name}.`, 'info');
            }}
            className="rounded-md p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const vehicleCols: DataColumn<VehicleMaster>[] = [
    {
      key: 'code',
      header: 'Code & Reg No',
      sortValue: (v) => v.vehicleNumber,
      render: (v) => (
        <div>
          <p className="font-semibold text-[#9E1B32] font-mono-tabular">{v.vehicleNumber}</p>
          <p className="text-[11px] text-[#64748B] font-mono-tabular">{v.vehicleCode}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type & Ownership',
      sortValue: (v) => v.vehicleType,
      render: (v) => (
        <div>
          <p className="font-medium text-[#0F172A]">{v.vehicleType}</p>
          <p className="text-[11px] text-[#64748B]">{v.ownershipType}</p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Driver Name & Phone',
      render: (v) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F172A]">{v.driverName || '—'}</p>
          <p className="text-[11px] text-[#64748B] font-mono-tabular">{v.driverPhone || '—'}</p>
        </div>
      ),
    },
    {
      key: 'capacity',
      header: 'Capacity',
      align: 'right',
      sortValue: (v) => v.capacityKg,
      render: (v) => <span className="font-mono-tabular font-semibold">{formatNumber(v.capacityKg)} Kg</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (v) => (
        <StatusBadge
          label={v.status}
          tone={v.status === 'Available' ? 'success' : v.status === 'On Trip' ? 'warning' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (v) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setEditingVehicleId(v.id);
              setVForm({
                vehicleNumber: v.vehicleNumber,
                vehicleType: v.vehicleType,
                capacityKg: v.capacityKg,
                driverName: v.driverName,
                driverPhone: v.driverPhone,
                ownershipType: v.ownershipType,
                status: v.status,
              });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] transition-colors cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              const hasChallan = state.deliveryChallans.some(
                (c) => c.vehicleNo.trim().toUpperCase() === v.vehicleNumber.trim().toUpperCase()
              );
              if (hasChallan) {
                notify(`Cannot delete vehicle ${v.vehicleNumber}: linked Delivery Challans exist.`, 'error');
                return;
              }
              deleteVehicle(v.id);
              notify(`Removed vehicle ${v.vehicleNumber}.`, 'info');
            }}
            className="rounded-md p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
            title="Delete Vehicle"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const getTabCount = (tabId: MasterTab): number => {
    switch (tabId) {
      case 'customers':
        return state.settings.customers.length;
      case 'retailers':
        return state.retailerMasters.length;
      case 'suppliers':
        return state.supplierMasters.length;
      case 'warehouses':
        return state.warehouses.length;
      case 'vehicles':
        return state.vehicles.length;
      case 'mushak-types':
        return state.productOptions.filter((o) => o.category === 'Mushak Product Type').length;
      case 'uom':
        return state.productOptions.filter((o) => o.category === 'Unit of Measure').length;
      case 'materials':
        return state.productOptions.filter((o) => o.category === 'Material / Substrate').length;
      case 'payment-terms':
        return state.productOptions.filter((o) => o.category === 'Payment Term').length;
      case 'shipping-terms':
        return state.productOptions.filter((o) => o.category === 'Shipping Term').length;
      case 'shipping-modes':
        return state.productOptions.filter((o) => o.category === 'Shipping Mode').length;
      case 'product-options':
        return state.productOptions.filter(
          (o) => o.category === 'Label / Product Type' || o.category === 'Fold / Finish Type'
        ).length;
    }
  };

  const totalCoreEntities =
    state.settings.customers.length +
    state.retailerMasters.length +
    state.supplierMasters.length +
    state.warehouses.length +
    state.vehicles.length;

  const activeSingular =
    PRIMARY_ENTITY_TABS.find((t) => t.id === tab)?.singular ||
    LOOKUP_TABS.find((t) => t.id === tab)?.singular ||
    'Record';

  const activeLookupTab = LOOKUP_TABS.find((t) => t.id === tab);
  const inputCls = FORM_INPUT_CLS;

  const renderFormShell = ({
    title,
    codeBadge,
    syncNote,
    submitLabel,
    isEditing,
    onCancelEdit,
    onSubmit,
    children,
  }: {
    title: string;
    codeBadge?: string;
    syncNote: string;
    submitLabel: string;
    isEditing: boolean;
    onCancelEdit?: () => void;
    onSubmit: (e: React.FormEvent) => void;
    children: React.ReactNode;
  }) => (
    <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
      <div className="px-4 sm:px-5 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
        <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <h2 className="text-sm font-semibold text-[#0F172A] truncate">{title}</h2>
          {codeBadge && (
            <>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span className="text-xs font-mono-tabular font-medium text-[#64748B]">
                {codeBadge}
              </span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((o) => !o)}
          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {formOpen ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Hide Form</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Show Form</span>
            </>
          )}
        </button>
      </div>

      {formOpen && (
        <form onSubmit={onSubmit}>
          <div className="p-4 sm:p-5">{children}</div>
          <div className="px-4 sm:px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#64748B]">{syncNote}</span>
            <div className="flex items-center gap-2 ml-auto">
              {isEditing && onCancelEdit && (
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{submitLabel}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );

  return (
    <div className="space-y-4">
      {/* Clean Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-[#0F172A] tracking-tight truncate">
            Master Data Registry
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B]">
            <span className="tabular-nums">{totalCoreEntities} core entities</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{state.productOptions.length} catalog &amp; trade lookups</span>
            <span aria-hidden="true">·</span>
            <span>Synced across PI, PO, GRN &amp; Dispatch</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setFormOpen((o) => !o)}
          className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            formOpen
              ? 'border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
              : 'bg-[#9E1B32] text-white hover:bg-[#7D1527]'
          }`}
        >
          {formOpen ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Collapse Entry Form</span>
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" />
              <span>New {activeSingular}</span>
            </>
          )}
        </button>
      </div>

      {/* Two-Tier Structured Workspace Navigation */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {/* Tier 1: Core Master Entities */}
        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F5F9] p-1">
            {PRIMARY_ENTITY_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              const count = getTabCount(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#0F172A] font-semibold shadow-xs'
                      : 'text-[#475569] font-medium hover:text-[#0F172A]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#9E1B32]' : 'text-[#64748B]'}`} />
                  <span>{t.label}</span>
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-[#9E1B32] font-semibold' : 'text-[#94A3B8]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="hidden xl:inline text-[11px] font-medium text-[#64748B] px-1">
            Click column headers to sort · Drag headers to reorder
          </span>
        </div>

        {/* Tier 2: Trade & Catalog Lookups */}
        <div className="px-3 py-1.5 border-t border-[#F1F5F9] bg-[#FAFAFA] flex items-center gap-1 overflow-x-auto">
          <span className="text-[11px] font-medium text-[#64748B] pr-2 shrink-0 whitespace-nowrap">
            Lookups
          </span>
          <span className="h-3.5 w-px bg-[#E2E8F0] mr-1 shrink-0" aria-hidden="true" />
          {LOOKUP_TABS.map((lt) => {
            const active = tab === lt.id;
            const count = getTabCount(lt.id);
            return (
              <button
                key={lt.id}
                type="button"
                onClick={() => setTab(lt.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F9EBEE] text-[#9E1B32] font-semibold'
                    : 'text-[#64748B] font-medium hover:text-[#0F172A] hover:bg-white'
                }`}
              >
                <span>{lt.label}</span>
                <span className="font-mono-tabular text-[11px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* CUSTOMERS TAB */}
      {tab === 'customers' && (
        <ArrangeableBlockGrid
          layoutId="master-data:customers-sections"
          gridClassName="space-y-4"
          items={[
            {
              key: 'form',
              title: 'Customer Master Form',
              render: () =>
                renderFormShell({
                  title: editingCustomerId
                    ? `Editing Customer · ${custForm.name || 'Customer'}`
                    : 'Register New Customer (Garment Factory / Buyer)',
                  codeBadge: `Code: ${
                    editingCustomerId
                      ? state.settings.customers.find((c) => c.id === editingCustomerId)?.customerCode
                      : nextCustomerCode
                  }`,
                  syncNote:
                    'Customers appear immediately in Customer PI, Delivery Challan, and Commercial Invoice selectors.',
                  submitLabel: editingCustomerId ? 'Update Customer' : 'Save Customer',
                  isEditing: Boolean(editingCustomerId),
                  onCancelEdit: resetCustomerForm,
                  onSubmit: handleSaveCustomer,
                  children: (
                    <ArrangeableFieldGrid
                      layoutId="master-data:customers-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-x-4 gap-y-2.5"
                      items={[
                        {
                          key: 'name',
                          label: 'Customer Name *',
                          className: 'sm:col-span-2 lg:col-span-4',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.name}
                              onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'city',
                          label: 'City / Industrial Zone',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.city}
                              onChange={(e) => setCustForm({ ...custForm, city: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'contactPerson',
                          label: 'Contact Person',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.contactPerson}
                              onChange={(e) =>
                                setCustForm({ ...custForm, contactPerson: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'phoneEmail',
                          label: 'Phone & Email',
                          className: 'sm:col-span-2 lg:col-span-4',
                          render: () => (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={custForm.phone}
                                onChange={(e) =>
                                  setCustForm({ ...custForm, phone: e.target.value })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="email"
                                value={custForm.email}
                                onChange={(e) =>
                                  setCustForm({ ...custForm, email: e.target.value })
                                }
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'billingAddress',
                          label: 'Billing Address',
                          className: 'sm:col-span-2 lg:col-span-6',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.billingAddress}
                              onChange={(e) =>
                                setCustForm({ ...custForm, billingAddress: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'deliveryAddress',
                          label: 'Factory Delivery Address',
                          className: 'sm:col-span-2 lg:col-span-6',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.deliveryAddress}
                              onChange={(e) =>
                                setCustForm({ ...custForm, deliveryAddress: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'binNo',
                          label: 'BIN No',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.binNo}
                              onChange={(e) => setCustForm({ ...custForm, binNo: e.target.value })}
                              className={`${inputCls} font-mono-tabular`}
                            />
                          ),
                        },
                        {
                          key: 'tinNo',
                          label: 'TIN No',
                          className: 'lg:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.tinNo}
                              onChange={(e) => setCustForm({ ...custForm, tinNo: e.target.value })}
                              className={`${inputCls} font-mono-tabular`}
                            />
                          ),
                        },
                        {
                          key: 'paymentTerms',
                          label: 'Default Payment Terms',
                          className: 'sm:col-span-2 lg:col-span-3',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.paymentTerms}
                              onChange={(e) =>
                                setCustForm({ ...custForm, paymentTerms: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'creditLimitCurrency',
                          label: 'Credit Limit & Currency',
                          className: 'lg:col-span-3',
                          render: () => (
                            <div className="grid grid-cols-3 gap-1.5">
                              <input
                                type="number"
                                value={custForm.creditLimitUsd}
                                onChange={(e) =>
                                  setCustForm({
                                    ...custForm,
                                    creditLimitUsd: Number(e.target.value),
                                  })
                                }
                                className={`${inputCls} col-span-2 font-mono-tabular`}
                              />
                              <select
                                value={custForm.currency}
                                onChange={(e) =>
                                  setCustForm({
                                    ...custForm,
                                    currency: e.target.value as CurrencyCode,
                                  })
                                }
                                className={inputCls}
                              >
                                <option value="USD">USD</option>
                                <option value="BDT">BDT</option>
                              </select>
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          label: 'Status',
                          className: 'lg:col-span-2',
                          render: () => (
                            <select
                              value={custForm.status}
                              onChange={(e) =>
                                setCustForm({
                                  ...custForm,
                                  status: e.target.value as 'Active' | 'Inactive',
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          ),
                        },
                      ]}
                    />
                  ),
                }),
            },
            {
              key: 'table',
              title: 'Customers Directory Table',
              render: () => (
                <DataTable
                  tableId="customers"
                  data={filteredCustomers}
                  columns={customerCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search customer code, name, city, BIN..."
                  searchFilter={(r, q) =>
                    `${r.customerCode} ${r.name} ${r.city} ${r.binNo} ${r.contactPerson}`
                      .toLowerCase()
                      .includes(q)
                  }
                  filterToolbar={
                    <SegmentedStatusFilter
                      value={customerStatusFilter}
                      onChange={setCustomerStatusFilter}
                      options={[
                        { value: 'ALL', label: 'All', count: state.settings.customers.length },
                        {
                          value: 'Active',
                          label: 'Active',
                          count: state.settings.customers.filter((c) => c.status === 'Active').length,
                        },
                        {
                          value: 'Inactive',
                          label: 'Inactive',
                          count: state.settings.customers.filter((c) => c.status === 'Inactive').length,
                        },
                      ]}
                    />
                  }
                />
              ),
            },
          ]}
        />
      )}

      {/* RETAILERS TAB */}
      {tab === 'retailers' && (
        <ArrangeableBlockGrid
          layoutId="master-data:retailers-sections"
          gridClassName="space-y-4"
          items={[
            {
              key: 'form',
              title: 'Retailer / Brand Form',
              render: () =>
                renderFormShell({
                  title: editingRetailerId
                    ? `Editing Retailer · ${retForm.name || 'Retailer'}`
                    : 'Register Global Retailer / Brand',
                  codeBadge: `Code: ${
                    editingRetailerId ? retForm.retailerCode : nextRetailerCode
                  }`,
                  syncNote:
                    'Active retailers sync automatically with Product Master, Price Book, and Proforma Invoice dropdowns.',
                  submitLabel: editingRetailerId ? 'Update Retailer' : 'Add Retailer',
                  isEditing: Boolean(editingRetailerId),
                  onCancelEdit: () => setEditingRetailerId(null),
                  onSubmit: handleSaveRetailer,
                  children: (
                    <ArrangeableFieldGrid
                      layoutId="master-data:retailers-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-3"
                      items={[
                        {
                          key: 'retailerCode',
                          label: 'Retailer Code',
                          render: () => (
                            <input
                              type="text"
                              readOnly
                              tabIndex={-1}
                              value={editingRetailerId ? retForm.retailerCode : nextRetailerCode}
                              className={`${inputCls} font-mono-tabular bg-[#F8FAFC] text-[#64748B] cursor-not-allowed`}
                            />
                          ),
                        },
                        {
                          key: 'name',
                          label: 'Retailer Name *',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. JAJU / E-Land / SPAO"
                              value={retForm.name}
                              onChange={(e) => setRetForm({ ...retForm, name: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'country',
                          label: 'Country',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. South Korea / UK"
                              value={retForm.country}
                              onChange={(e) => setRetForm({ ...retForm, country: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'brandReference',
                          label: 'Brand Program Reference',
                          render: () => (
                            <input
                              type="text"
                              placeholder="Division / trim standard"
                              value={retForm.brandReference}
                              onChange={(e) =>
                                setRetForm({ ...retForm, brandReference: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'status',
                          label: 'Status',
                          render: () => (
                            <select
                              value={retForm.status}
                              onChange={(e) =>
                                setRetForm({
                                  ...retForm,
                                  status: e.target.value as 'Active' | 'Inactive',
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          ),
                        },
                      ]}
                    />
                  ),
                }),
            },
            {
              key: 'table',
              title: 'Retailers Registry Table',
              render: () => (
                <DataTable
                  tableId="retailers"
                  data={filteredRetailers}
                  columns={retailerCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search retailer code, name, country..."
                  searchFilter={(r, q) =>
                    `${r.retailerCode} ${r.name} ${r.country} ${r.brandReference}`
                      .toLowerCase()
                      .includes(q)
                  }
                  filterToolbar={
                    <SegmentedStatusFilter
                      value={retailerStatusFilter}
                      onChange={setRetailerStatusFilter}
                      options={[
                        { value: 'ALL', label: 'All', count: state.retailerMasters.length },
                        {
                          value: 'Active',
                          label: 'Active',
                          count: state.retailerMasters.filter((r) => r.status === 'Active').length,
                        },
                        {
                          value: 'Inactive',
                          label: 'Inactive',
                          count: state.retailerMasters.filter((r) => r.status === 'Inactive').length,
                        },
                      ]}
                    />
                  }
                />
              ),
            },
          ]}
        />
      )}

      {/* SUPPLIERS TAB */}
      {tab === 'suppliers' && (
        <ArrangeableBlockGrid
          layoutId="master-data:suppliers-sections"
          gridClassName="space-y-4"
          items={[
            {
              key: 'form',
              title: 'Supplier Master Form',
              render: () =>
                renderFormShell({
                  title: editingSupplierId
                    ? `Editing Supplier · ${supForm.name || 'Supplier'}`
                    : 'Register Approved Trims & Packaging Supplier',
                  codeBadge: `Code: ${
                    editingSupplierId
                      ? state.supplierMasters.find((s) => s.id === editingSupplierId)?.supplierCode
                      : nextSupplierCode
                  }`,
                  syncNote:
                    'Approved suppliers sync with Supplier Price Book, PO Issue, and BEFTN Payment Disbursement.',
                  submitLabel: editingSupplierId ? 'Update Supplier' : 'Save Supplier',
                  isEditing: Boolean(editingSupplierId),
                  onCancelEdit: () => setEditingSupplierId(null),
                  onSubmit: handleSaveSupplier,
                  children: (
                    <ArrangeableFieldGrid
                      layoutId="master-data:suppliers-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3"
                      items={[
                        {
                          key: 'name',
                          label: 'Supplier Name *',
                          className: 'sm:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. Bengal Trims & Labels Ltd."
                              value={supForm.name}
                              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'approvalStatus',
                          label: 'Approval Status',
                          render: () => (
                            <select
                              value={supForm.approvalStatus}
                              onChange={(e) =>
                                setSupForm({
                                  ...supForm,
                                  approvalStatus: e.target.value as SupplierMaster['approvalStatus'],
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Approved">Approved</option>
                              <option value="Under Review">Under Review</option>
                              <option value="Suspended">Suspended</option>
                            </select>
                          ),
                        },
                        {
                          key: 'rating',
                          label: 'Rating (1 - 5)',
                          render: () => (
                            <input
                              type="number"
                              step="0.1"
                              min="1"
                              max="5"
                              value={supForm.rating}
                              onChange={(e) =>
                                setSupForm({ ...supForm, rating: Number(e.target.value) })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          ),
                        },
                        {
                          key: 'contactPhone',
                          label: 'Contact Person & Phone',
                          className: 'sm:col-span-2',
                          render: () => (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="Sales / Account contact"
                                value={supForm.contactPerson}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, contactPerson: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
                                placeholder="+880 17XX-XXXXXX"
                                value={supForm.phone}
                                onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                                className={`${inputCls} font-mono-tabular`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'email',
                          label: 'Primary Email (PO Mail To)',
                          render: () => (
                            <input
                              type="text"
                              placeholder="sales@supplier.com (comma separated)"
                              value={supForm.email}
                              onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'ccEmails',
                          label: 'CC Emails (PO Mail CC)',
                          render: () => (
                            <input
                              type="text"
                              placeholder="cc1@supplier.com, cc2@company.com"
                              value={supForm.ccEmails}
                              onChange={(e) => setSupForm({ ...supForm, ccEmails: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'routingLeadTime',
                          label: 'Routing # & Lead Time (WD)',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                placeholder="Routing No"
                                value={supForm.routingNumber}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, routingNumber: e.target.value })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="number"
                                placeholder="7"
                                value={supForm.leadTimeWd}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, leadTimeWd: Number(e.target.value) })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'address',
                          label: 'Factory / Office Address',
                          className: 'sm:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              placeholder="Supplier factory / head office street address"
                              value={supForm.address}
                              onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'binTin',
                          label: 'BIN & TIN',
                          className: 'sm:col-span-2',
                          render: () => (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="BIN No"
                                value={supForm.binNo}
                                onChange={(e) => setSupForm({ ...supForm, binNo: e.target.value })}
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="text"
                                placeholder="TIN No"
                                value={supForm.tinNo}
                                onChange={(e) => setSupForm({ ...supForm, tinNo: e.target.value })}
                                className={`${inputCls} font-mono-tabular`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'bank',
                          label: 'Bank Name & Account (BEFTN)',
                          className: 'sm:col-span-2',
                          render: () => (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                placeholder="Bank & Branch"
                                value={supForm.bankName}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, bankName: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
                                placeholder="Bank A/C Number"
                                value={supForm.bankAccount}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, bankAccount: e.target.value })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'paymentTerms',
                          label: 'Payment Terms',
                          className: 'sm:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. 30 Days Credit from Bill Submission"
                              value={supForm.paymentTerms}
                              onChange={(e) =>
                                setSupForm({ ...supForm, paymentTerms: e.target.value })
                              }
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'defaultTaxModes',
                          label: 'Default PO VDS & TDS Terms',
                          className: 'sm:col-span-2',
                          render: () => {
                            const vdsVal: TaxInclusionMode = supForm.defaultVdsMode || 'excluding';
                            const tdsVal: TaxInclusionMode = supForm.defaultTdsMode || 'excluding';
                            return (
                              <div className="grid grid-cols-2 gap-2">
                                <div className="flex items-center justify-between gap-1.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1">
                                  <span className="text-[11px] font-semibold text-[#475569] whitespace-nowrap">
                                    VDS:
                                  </span>
                                  <div className="inline-flex rounded border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
                                    {(['excluding', 'including'] as const).map((m) => (
                                      <button
                                        key={m}
                                        type="button"
                                        onClick={() =>
                                          setSupForm({ ...supForm, defaultVdsMode: m })
                                        }
                                        className={`rounded px-2 py-0.5 whitespace-nowrap cursor-pointer transition-colors ${
                                          vdsVal === m
                                            ? m === 'including'
                                              ? 'bg-[#047857] text-white'
                                              : 'bg-[#9E1B32] text-white'
                                            : 'text-[#475569] hover:text-[#0F172A]'
                                        }`}
                                      >
                                        {m === 'excluding' ? 'Excl' : 'Incl'}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-1.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1">
                                  <span className="text-[11px] font-semibold text-[#475569] whitespace-nowrap">
                                    TDS:
                                  </span>
                                  <div className="inline-flex rounded border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold">
                                    {(['excluding', 'including'] as const).map((m) => (
                                      <button
                                        key={m}
                                        type="button"
                                        onClick={() =>
                                          setSupForm({ ...supForm, defaultTdsMode: m })
                                        }
                                        className={`rounded px-2 py-0.5 whitespace-nowrap cursor-pointer transition-colors ${
                                          tdsVal === m
                                            ? m === 'including'
                                              ? 'bg-[#047857] text-white'
                                              : 'bg-[#9E1B32] text-white'
                                            : 'text-[#475569] hover:text-[#0F172A]'
                                        }`}
                                      >
                                        {m === 'excluding' ? 'Excl' : 'Incl'}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            );
                          },
                        },
                      ]}
                    />
                  ),
                }),
            },
            {
              key: 'table',
              title: 'Approved Suppliers Table',
              render: () => (
                <DataTable
                  tableId="suppliers"
                  data={filteredSuppliers}
                  columns={supplierCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search supplier code, name, bank, status..."
                  searchFilter={(r, q) =>
                    `${r.supplierCode} ${r.name} ${r.address} ${r.bankName} ${r.approvalStatus}`
                      .toLowerCase()
                      .includes(q)
                  }
                  filterToolbar={
                    <SegmentedStatusFilter
                      value={supplierStatusFilter}
                      onChange={setSupplierStatusFilter}
                      options={[
                        { value: 'ALL', label: 'All', count: state.supplierMasters.length },
                        {
                          value: 'Approved',
                          label: 'Approved',
                          count: state.supplierMasters.filter((s) => s.approvalStatus === 'Approved')
                            .length,
                        },
                        {
                          value: 'Under Review',
                          label: 'Review',
                          count: state.supplierMasters.filter(
                            (s) => s.approvalStatus === 'Under Review'
                          ).length,
                        },
                        {
                          value: 'Suspended',
                          label: 'Suspended',
                          count: state.supplierMasters.filter((s) => s.approvalStatus === 'Suspended')
                            .length,
                        },
                      ]}
                    />
                  }
                />
              ),
            },
          ]}
        />
      )}

      {/* WAREHOUSES TAB */}
      {tab === 'warehouses' && (
        <ArrangeableBlockGrid
          layoutId="master-data:warehouses-sections"
          gridClassName="space-y-4"
          items={[
            {
              key: 'form',
              title: 'Warehouse Form',
              render: () =>
                renderFormShell({
                  title: editingWhId
                    ? `Editing Warehouse · ${whForm.name || whForm.code}`
                    : 'Register Warehouse / Store Location',
                  syncNote:
                    'Warehouses are available across Goods Receiving (GRN), Stock Ledger, and Dispatch.',
                  submitLabel: editingWhId ? 'Update Warehouse' : 'Save Warehouse',
                  isEditing: Boolean(editingWhId),
                  onCancelEdit: () => setEditingWhId(null),
                  onSubmit: handleSaveWarehouse,
                  children: (
                    <ArrangeableFieldGrid
                      layoutId="master-data:warehouses-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-3"
                      items={[
                        {
                          key: 'code',
                          label: 'Warehouse Code *',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. WH-DMR-01"
                              value={whForm.code}
                              onChange={(e) => setWhForm({ ...whForm, code: e.target.value })}
                              className={`${inputCls} font-mono-tabular uppercase`}
                            />
                          ),
                        },
                        {
                          key: 'name',
                          label: 'Warehouse Name *',
                          render: () => (
                            <input
                              type="text"
                              placeholder="e.g. Dhamrai Central Store"
                              value={whForm.name}
                              onChange={(e) => setWhForm({ ...whForm, name: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'address',
                          label: 'Address',
                          render: () => (
                            <input
                              type="text"
                              placeholder="Store / hub address"
                              value={whForm.address}
                              onChange={(e) => setWhForm({ ...whForm, address: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'rackManager',
                          label: 'Default Rack & Manager',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                placeholder="RACK-A1"
                                value={whForm.locationRackDefault}
                                onChange={(e) =>
                                  setWhForm({ ...whForm, locationRackDefault: e.target.value })
                                }
                                className={`${inputCls} font-mono-tabular`}
                              />
                              <input
                                type="text"
                                placeholder="In-charge"
                                value={whForm.managerName}
                                onChange={(e) =>
                                  setWhForm({ ...whForm, managerName: e.target.value })
                                }
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          label: 'Status',
                          render: () => (
                            <select
                              value={whForm.status}
                              onChange={(e) =>
                                setWhForm({
                                  ...whForm,
                                  status: e.target.value as 'Active' | 'Inactive',
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Active">Active</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          ),
                        },
                      ]}
                    />
                  ),
                }),
            },
            {
              key: 'table',
              title: 'Warehouses Registry Table',
              render: () => (
                <DataTable
                  tableId="warehouses"
                  data={filteredWarehouses}
                  columns={warehouseCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search warehouse code, name, manager..."
                  searchFilter={(r, q) =>
                    `${r.code} ${r.name} ${r.address} ${r.managerName}`.toLowerCase().includes(q)
                  }
                  filterToolbar={
                    <SegmentedStatusFilter
                      value={warehouseStatusFilter}
                      onChange={setWarehouseStatusFilter}
                      options={[
                        { value: 'ALL', label: 'All', count: state.warehouses.length },
                        {
                          value: 'Active',
                          label: 'Active',
                          count: state.warehouses.filter((w) => w.status === 'Active').length,
                        },
                        {
                          value: 'Inactive',
                          label: 'Inactive',
                          count: state.warehouses.filter((w) => w.status === 'Inactive').length,
                        },
                      ]}
                    />
                  }
                />
              ),
            },
          ]}
        />
      )}

      {/* VEHICLES TAB */}
      {tab === 'vehicles' && (
        <ArrangeableBlockGrid
          layoutId="master-data:vehicles-sections"
          gridClassName="space-y-4"
          items={[
            {
              key: 'form',
              title: 'Vehicle & Logistics Form',
              render: () =>
                renderFormShell({
                  title: editingVehicleId
                    ? `Editing Vehicle · ${vForm.vehicleNumber}`
                    : 'Register Delivery Vehicle & Driver',
                  codeBadge: `Code: ${
                    editingVehicleId
                      ? state.vehicles.find((v) => v.id === editingVehicleId)?.vehicleCode
                      : nextVehicleCode
                  }`,
                  syncNote:
                    'Vehicles auto-populate driver name & phone inside Delivery Challan & Gate Pass.',
                  submitLabel: editingVehicleId ? 'Update Vehicle' : 'Register Vehicle',
                  isEditing: Boolean(editingVehicleId),
                  onCancelEdit: () => setEditingVehicleId(null),
                  onSubmit: handleSaveVehicle,
                  children: (
                    <ArrangeableFieldGrid
                      layoutId="master-data:vehicles-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-3"
                      items={[
                        {
                          key: 'vehicleNumber',
                          label: 'Vehicle Reg No *',
                          render: () => (
                            <input
                              type="text"
                              value={vForm.vehicleNumber}
                              onChange={(e) => setVForm({ ...vForm, vehicleNumber: e.target.value })}
                              placeholder="e.g. DM-MA-11-52-39"
                              className={`${inputCls} font-mono-tabular uppercase`}
                            />
                          ),
                        },
                        {
                          key: 'vehicleType',
                          label: 'Vehicle Type',
                          render: () => (
                            <select
                              value={vForm.vehicleType}
                              onChange={(e) =>
                                setVForm({
                                  ...vForm,
                                  vehicleType: e.target.value as VehicleMaster['vehicleType'],
                                })
                              }
                              className={inputCls}
                            >
                              <option value="Covered Van">Covered Van</option>
                              <option value="Pickup Truck">Pickup Truck</option>
                              <option value="Cargo Mini-Van">Cargo Mini-Van</option>
                            </select>
                          ),
                        },
                        {
                          key: 'capacityKg',
                          label: 'Capacity (Kg)',
                          render: () => (
                            <input
                              type="number"
                              placeholder="3000"
                              value={vForm.capacityKg}
                              onChange={(e) =>
                                setVForm({ ...vForm, capacityKg: Number(e.target.value) })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          ),
                        },
                        {
                          key: 'driver',
                          label: 'Driver Name & Phone',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                placeholder="Driver Name"
                                value={vForm.driverName}
                                onChange={(e) => setVForm({ ...vForm, driverName: e.target.value })}
                                className={inputCls}
                              />
                              <input
                                type="text"
                                placeholder="Phone"
                                value={vForm.driverPhone}
                                onChange={(e) => setVForm({ ...vForm, driverPhone: e.target.value })}
                                className={`${inputCls} font-mono-tabular`}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'ownershipType',
                          label: 'Ownership & Status',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={vForm.ownershipType}
                                onChange={(e) =>
                                  setVForm({
                                    ...vForm,
                                    ownershipType: e.target.value as VehicleMaster['ownershipType'],
                                  })
                                }
                                className={inputCls}
                              >
                                <option value="Company Owned">Company Owned</option>
                                <option value="3PL Contracted">3PL Contracted</option>
                              </select>
                              <select
                                value={vForm.status}
                                onChange={(e) =>
                                  setVForm({
                                    ...vForm,
                                    status: e.target.value as VehicleMaster['status'],
                                  })
                                }
                                className={inputCls}
                              >
                                <option value="Available">Available</option>
                                <option value="On Trip">On Trip</option>
                                <option value="Maintenance">Maintenance</option>
                              </select>
                            </div>
                          ),
                        },
                      ]}
                    />
                  ),
                }),
            },
            {
              key: 'table',
              title: 'Vehicle & Logistics Register Table',
              render: () => (
                <DataTable
                  tableId="master-vehicles"
                  data={filteredVehicles}
                  columns={vehicleCols}
                  rowKey={(v) => v.id}
                  searchPlaceholder="Search vehicle reg no, code, driver..."
                  searchFilter={(v, q) =>
                    `${v.vehicleCode} ${v.vehicleNumber} ${v.driverName} ${v.vehicleType} ${v.ownershipType}`
                      .toLowerCase()
                      .includes(q)
                  }
                  filterToolbar={
                    <SegmentedStatusFilter
                      value={vehicleStatusFilter}
                      onChange={setVehicleStatusFilter}
                      options={[
                        { value: 'ALL', label: 'All', count: state.vehicles.length },
                        {
                          value: 'Available',
                          label: 'Available',
                          count: state.vehicles.filter((v) => v.status === 'Available').length,
                        },
                        {
                          value: 'On Trip',
                          label: 'On Trip',
                          count: state.vehicles.filter((v) => v.status === 'On Trip').length,
                        },
                        {
                          value: 'Maintenance',
                          label: 'Maint.',
                          count: state.vehicles.filter((v) => v.status === 'Maintenance').length,
                        },
                      ]}
                    />
                  }
                />
              ),
            },
          ]}
        />
      )}

      {/* TRADE & CATALOG LOOKUPS */}
      {activeLookupTab && (
        <ProductOptionsPanel
          key={activeLookupTab.id}
          defaultCategory={activeLookupTab.category}
          formOpen={formOpen}
          onToggleForm={() => setFormOpen((o) => !o)}
        />
      )}
    </div>
  );
};
