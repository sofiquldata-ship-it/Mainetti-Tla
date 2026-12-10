import React, { useMemo, useState } from 'react';
import { Building2, Factory, Plus, Store, Tags, Trash2, Truck, Warehouse } from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge, getToneForStatus } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import {
  CurrencyCode,
  CustomerMaster,
  RetailerMaster,
  SupplierMaster,
  VehicleMaster,
  WarehouseMaster,
} from '../types/erp';
import {
  formatCurrencyUsd,
  formatNumber,
  getNextCustomerCode,
  getNextRetailerCode,
  getNextSupplierCode,
} from '../utils/calculations';
import { ProductOptionsPanel } from './ProductOptionsPanel';
import { FORM_INPUT_CLS } from '../utils/uiStyles';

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

  const handleDeleteCustomer = (c: CustomerMaster) => {
    if (!can('Delete Draft')) {
      notify('Only authorized admins/roles can delete master records.', 'error');
      return;
    }
    const hasPI = state.customerPIs.some((p) => p.customerName === c.name);
    if (hasPI) {
      notify(`Cannot delete ${c.name}: linked Proforma Invoices exist. Set status to Inactive instead.`, 'error');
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

  // Vehicle form state & handlers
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

  const nextVehicleCode = useMemo(
    () => `VEH-${String(state.vehicles.length + 1).padStart(2, '0')}`,
    [state.vehicles.length]
  );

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
    notify(editingVehicleId ? `Updated vehicle ${trimmedNum}.` : `Registered vehicle ${trimmedNum}.`, 'success');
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

  const vehicleCols: DataColumn<VehicleMaster>[] = [
    {
      key: 'code',
      header: 'Code & Reg No',
      sortValue: (v) => v.vehicleNumber,
      render: (v) => (
        <div>
          <p className="font-bold text-[#9E1B32]">{v.vehicleNumber}</p>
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
          <p className="font-medium text-[#0F172A]">{v.driverName || '-'}</p>
          <p className="text-[11px] text-[#64748B] font-mono-tabular">{v.driverPhone || '-'}</p>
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
      render: (v) => <StatusBadge label={v.status} tone={v.status === 'Available' ? 'success' : 'neutral'} />,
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
            }}
            className="rounded px-2 py-1 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              const hasChallan = state.deliveryChallans.some((c) => c.vehicleNo.trim().toUpperCase() === v.vehicleNumber.trim().toUpperCase());
              if (hasChallan) {
                notify(`Cannot delete vehicle ${v.vehicleNumber}: linked Delivery Challans exist.`, 'error');
                return;
              }
              deleteVehicle(v.id);
              notify(`Removed vehicle ${v.vehicleNumber}.`, 'info');
            }}
            className="rounded p-1.5 text-[#64748B] hover:text-[#9E1B32] hover:bg-[#F9EBEE]"
            title="Delete Vehicle"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const customerCols: DataColumn<CustomerMaster>[] = [
    {
      key: 'code',
      header: 'Code',
      sortValue: (r) => r.customerCode,
      render: (r) => <span className="font-mono-tabular font-semibold text-[#9E1B32]">{r.customerCode}</span>,
    },
    {
      key: 'name',
      header: 'Customer Name',
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{r.name}</p>
          <p className="text-[11px] text-[#64748B] truncate max-w-[240px]">{r.billingAddress}</p>
        </div>
      ),
    },
    {
      key: 'city',
      header: 'City',
      sortValue: (r) => r.city,
      render: (r) => <span>{r.city}</span>,
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F172A]">{r.contactPerson || '-'}</p>
          <p className="text-[#64748B]">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'bin',
      header: 'BIN / TIN',
      render: (r) => (
        <div className="text-[11px] font-mono-tabular">
          <p>BIN: {r.binNo || '-'}</p>
          <p className="text-[#64748B]">TIN: {r.tinNo || '-'}</p>
        </div>
      ),
    },
    {
      key: 'limit',
      header: 'Credit Limit',
      align: 'right',
      sortValue: (r) => r.creditLimitUsd,
      render: (r) => <span className="font-mono-tabular font-semibold">{formatCurrencyUsd(r.creditLimitUsd, 0)}</span>,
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
            }}
            className="rounded px-2 py-1 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => handleDeleteCustomer(r)}
            className="rounded p-1.5 text-[#64748B] hover:text-[#9E1B32] hover:bg-[#F9EBEE]"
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
      render: (r) => <span>{r.country}</span>,
    },
    {
      key: 'brand',
      header: 'Brand / Program Reference',
      render: (r) => <span className="text-xs text-[#475569]">{r.brandReference || '-'}</span>,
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
              setEditingRetailerId(r.id);
              setRetForm({
                retailerCode: r.retailerCode,
                name: r.name,
                country: r.country,
                brandReference: r.brandReference,
                status: r.status,
                remarks: r.remarks || '',
              });
            }}
            className="rounded px-2 py-1 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              deleteRetailerMaster(r.id);
              notify(`Removed retailer ${r.name}.`, 'info');
            }}
            className="rounded p-1.5 text-[#64748B] hover:text-[#9E1B32] hover:bg-[#F9EBEE]"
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
          <p className="text-[11px] text-[#64748B] truncate max-w-[230px]">{r.address}</p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact & Email',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.contactPerson} · {r.phone}</p>
          <p className="text-[#64748B]">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'bank',
      header: 'Bank / Routing (BEFTN)',
      render: (r) => (
        <div className="text-[11px]">
          <p className="font-medium text-[#0F172A]">{r.bankName}</p>
          <p className="font-mono-tabular text-[#64748B]">A/C: {r.bankAccount || '-'}</p>
        </div>
      ),
    },
    {
      key: 'lead',
      header: 'Lead Time',
      align: 'right',
      sortValue: (r) => r.leadTimeWd,
      render: (r) => <span className="font-mono-tabular">{r.leadTimeWd} WD</span>,
    },
    {
      key: 'rating',
      header: 'Rating',
      align: 'right',
      sortValue: (r) => r.rating,
      render: (r) => <span className="font-mono-tabular font-semibold">{r.rating.toFixed(1)} / 5</span>,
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
              setEditingSupplierId(r.id);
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
                remarks: r.remarks || '',
              });
            }}
            className="rounded px-2 py-1 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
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
            className="rounded p-1.5 text-[#64748B] hover:text-[#9E1B32] hover:bg-[#F9EBEE]"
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
          <p className="text-[11px] text-[#64748B]">{r.address}</p>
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
      render: (r) => <span className="text-xs font-medium">{r.managerName}</span>,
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
              setEditingWhId(r.id);
              setWhForm({
                code: r.code,
                name: r.name,
                address: r.address,
                locationRackDefault: r.locationRackDefault,
                managerName: r.managerName,
                status: r.status,
              });
            }}
            className="rounded px-2 py-1 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F1F5F9]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              deleteWarehouse(r.id);
              notify(`Removed warehouse ${r.name}.`, 'info');
            }}
            className="rounded p-1.5 text-[#64748B] hover:text-[#9E1B32] hover:bg-[#F9EBEE]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls = FORM_INPUT_CLS;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Enterprise Master Data Registry
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-lg border border-[#E5E7EB]">
          {(
            [
              { id: 'customers', label: `Customers (${state.settings.customers.length})`, icon: Building2 },
              { id: 'retailers', label: `Retailers (${state.retailerMasters.length})`, icon: Store },
              { id: 'suppliers', label: `Suppliers (${state.supplierMasters.length})`, icon: Factory },
              { id: 'warehouses', label: `Warehouses (${state.warehouses.length})`, icon: Warehouse },
              { id: 'vehicles', label: `Vehicles (${state.vehicles.length})`, icon: Truck },
              {
                id: 'mushak-types',
                label: `Mushak Types (${state.productOptions.filter((o) => o.category === 'Mushak Product Type').length})`,
                icon: Tags,
              },
              {
                id: 'uom',
                label: `Units of Measure (${state.productOptions.filter((o) => o.category === 'Unit of Measure').length})`,
                icon: Tags,
              },
              {
                id: 'materials',
                label: `Materials (${state.productOptions.filter((o) => o.category === 'Material / Substrate').length})`,
                icon: Tags,
              },
              {
                id: 'payment-terms',
                label: `Payment Terms (${state.productOptions.filter((o) => o.category === 'Payment Term').length})`,
                icon: Tags,
              },
              {
                id: 'shipping-terms',
                label: `Shipping Terms (${state.productOptions.filter((o) => o.category === 'Shipping Term').length})`,
                icon: Tags,
              },
              {
                id: 'shipping-modes',
                label: `Shipping Modes (${state.productOptions.filter((o) => o.category === 'Shipping Mode').length})`,
                icon: Tags,
              },
              {
                id: 'product-options',
                label: `Label & Fold Types (${state.productOptions.filter((o) => o.category === 'Label / Product Type' || o.category === 'Fold / Finish Type').length})`,
                icon: Tags,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#9E1B32] text-white'
                    : 'text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'customers' && (
        <ArrangeableBlockGrid
          layoutId="master-data:customers-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'form',
              title: 'Section 01 — Customer Master Form',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title={
                    editingCustomerId
                      ? 'Edit Customer Master'
                      : 'Register New Customer (Garment Factory / Buyer)'
                  }
                >
                  <form onSubmit={handleSaveCustomer} className="space-y-3.5">
                    <ArrangeableFieldGrid
                      layoutId="master-data:customers-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                      items={[
                        {
                          key: 'name',
                          label: 'Customer Name *',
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
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={custForm.phone}
                                onChange={(e) =>
                                  setCustForm({ ...custForm, phone: e.target.value })
                                }
                                className={inputCls}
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
                          className: 'sm:col-span-2',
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
                          className: 'sm:col-span-2',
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
                          render: () => (
                            <input
                              type="text"
                              value={custForm.binNo}
                              onChange={(e) => setCustForm({ ...custForm, binNo: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'tinNo',
                          label: 'TIN No',
                          render: () => (
                            <input
                              type="text"
                              value={custForm.tinNo}
                              onChange={(e) => setCustForm({ ...custForm, tinNo: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'creditLimitCurrency',
                          label: 'Credit Limit (USD) & Currency',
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
                        {
                          key: 'paymentTerms',
                          label: 'Default Payment Terms',
                          className: 'sm:col-span-2 lg:col-span-4',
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
                      ]}
                    />

                    <div className="flex items-center justify-end gap-2">
                      {editingCustomerId && (
                        <button
                          type="button"
                          onClick={() => setEditingCustomerId(null)}
                          className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-white"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{editingCustomerId ? 'Update Customer' : 'Save Customer'}</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'table',
              title: 'Customers Directory Table',
              render: () => (
                <DataTable
                  tableId="customers"
                  data={state.settings.customers}
                  columns={customerCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search customer code, name, city, BIN..."
                  searchFilter={(r, q) =>
                    `${r.customerCode} ${r.name} ${r.city} ${r.binNo} ${r.contactPerson}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'retailers' && (
        <ArrangeableBlockGrid
          layoutId="master-data:retailers-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'form',
              title: 'Section 02 — Retailer / Brand Form',
              render: () => (
                <MintSection
                  stepNumber="02"
                  title={
                    editingRetailerId ? 'Edit Retailer / Buyer' : 'Register Global Retailer / Brand'
                  }
                  subtitle="Active retailers automatically sync with Artwork, Price Book, and PI dropdowns"
                >
                  <form onSubmit={handleSaveRetailer} className="space-y-3.5">
                    <ArrangeableFieldGrid
                      layoutId="master-data:retailers-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5"
                      items={[
                        {
                          key: 'retailerCode',
                          label: 'Retailer Code (Auto)',
                          render: () => (
                            <input
                              type="text"
                              readOnly
                              tabIndex={-1}
                              value={editingRetailerId ? retForm.retailerCode : nextRetailerCode}
                              className={`${inputCls} font-mono-tabular bg-[#F8FAFC] text-[#475569] cursor-not-allowed`}
                            />
                          ),
                        },
                        {
                          key: 'name',
                          label: 'Retailer Name *',
                          render: () => (
                            <input
                              type="text"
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

                    <div className="flex justify-end gap-2">
                      {editingRetailerId && (
                        <button
                          type="button"
                          onClick={() => setEditingRetailerId(null)}
                          className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-white"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] whitespace-nowrap"
                      >
                        {editingRetailerId ? 'Update' : 'Add Retailer'}
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'table',
              title: 'Retailers Registry Table',
              render: () => (
                <DataTable
                  tableId="retailers"
                  data={state.retailerMasters}
                  columns={retailerCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search retailer code, name, country..."
                  searchFilter={(r, q) =>
                    `${r.retailerCode} ${r.name} ${r.country} ${r.brandReference}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'suppliers' && (
        <ArrangeableBlockGrid
          layoutId="master-data:suppliers-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'form',
              title: 'Section 03 — Supplier Master Form',
              render: () => (
                <MintSection
                  stepNumber="03"
                  title={
                    editingSupplierId
                      ? 'Edit Supplier Master'
                      : 'Register Approved Trims & Packaging Supplier'
                  }
                  subtitle={`Auto Supplier Code: ${
                    editingSupplierId
                      ? state.supplierMasters.find((s) => s.id === editingSupplierId)?.supplierCode
                      : nextSupplierCode
                  }`}
                >
                  <form onSubmit={handleSaveSupplier} className="space-y-3.5">
                    <ArrangeableFieldGrid
                      layoutId="master-data:suppliers-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                      items={[
                        {
                          key: 'name',
                          label: 'Supplier Name *',
                          render: () => (
                            <input
                              type="text"
                              value={supForm.name}
                              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'address',
                          label: 'Factory / Office Address',
                          className: 'sm:col-span-2',
                          render: () => (
                            <input
                              type="text"
                              value={supForm.address}
                              onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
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
                          key: 'contactPhone',
                          label: 'Contact Person & Phone',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={supForm.contactPerson}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, contactPerson: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
                                value={supForm.phone}
                                onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'email',
                          label: 'Primary Email',
                          render: () => (
                            <input
                              type="email"
                              value={supForm.email}
                              onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'binTin',
                          label: 'BIN & TIN',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={supForm.binNo}
                                onChange={(e) => setSupForm({ ...supForm, binNo: e.target.value })}
                                className={inputCls}
                              />
                              <input
                                type="text"
                                value={supForm.tinNo}
                                onChange={(e) => setSupForm({ ...supForm, tinNo: e.target.value })}
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'bank',
                          label: 'Bank Name & Account (BEFTN)',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={supForm.bankName}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, bankName: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
                                value={supForm.bankAccount}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, bankAccount: e.target.value })
                                }
                                className={inputCls}
                              />
                            </div>
                          ),
                        },
                        {
                          key: 'routingLeadTime',
                          label: 'Routing # & Lead Time (WD)',
                          render: () => (
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={supForm.routingNumber}
                                onChange={(e) =>
                                  setSupForm({ ...supForm, routingNumber: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="number"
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
                          key: 'paymentTerms',
                          label: 'Payment Terms',
                          render: () => (
                            <input
                              type="text"
                              value={supForm.paymentTerms}
                              onChange={(e) =>
                                setSupForm({ ...supForm, paymentTerms: e.target.value })
                              }
                              className={inputCls}
                            />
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
                      ]}
                    />

                    <div className="flex items-center justify-end gap-2">
                      {editingSupplierId && (
                        <button
                          type="button"
                          onClick={() => setEditingSupplierId(null)}
                          className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-white"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] whitespace-nowrap"
                      >
                        {editingSupplierId ? 'Update Supplier' : 'Save Supplier'}
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'table',
              title: 'Approved Suppliers Table',
              render: () => (
                <DataTable
                  tableId="suppliers"
                  data={state.supplierMasters}
                  columns={supplierCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search supplier code, name, bank, status..."
                  searchFilter={(r, q) =>
                    `${r.supplierCode} ${r.name} ${r.address} ${r.bankName} ${r.approvalStatus}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'warehouses' && (
        <ArrangeableBlockGrid
          layoutId="master-data:warehouses-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'form',
              title: 'Section 04 — Warehouse Form',
              render: () => (
                <MintSection
                  stepNumber="04"
                  title={
                    editingWhId ? 'Edit Warehouse Location' : 'Register Warehouse / Store Location'
                  }
                >
                  <form onSubmit={handleSaveWarehouse} className="space-y-3.5">
                    <ArrangeableFieldGrid
                      layoutId="master-data:warehouses-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5"
                      items={[
                        {
                          key: 'code',
                          label: 'Warehouse Code *',
                          render: () => (
                            <input
                              type="text"
                              value={whForm.code}
                              onChange={(e) => setWhForm({ ...whForm, code: e.target.value })}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'name',
                          label: 'Warehouse Name *',
                          render: () => (
                            <input
                              type="text"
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
                                value={whForm.locationRackDefault}
                                onChange={(e) =>
                                  setWhForm({ ...whForm, locationRackDefault: e.target.value })
                                }
                                className={inputCls}
                              />
                              <input
                                type="text"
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

                    <div className="flex justify-end gap-2">
                      {editingWhId && (
                        <button
                          type="button"
                          onClick={() => setEditingWhId(null)}
                          className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-white"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] whitespace-nowrap"
                      >
                        {editingWhId ? 'Update' : 'Save'}
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'table',
              title: 'Warehouses Registry Table',
              render: () => (
                <DataTable
                  tableId="warehouses"
                  data={state.warehouses}
                  columns={warehouseCols}
                  rowKey={(r) => r.id}
                  searchPlaceholder="Search warehouse code, name, manager..."
                  searchFilter={(r, q) =>
                    `${r.code} ${r.name} ${r.address} ${r.managerName}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'vehicles' && (
        <ArrangeableBlockGrid
          layoutId="master-data:vehicles-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'form',
              title: 'Section 05 — Vehicle & Logistics Form',
              render: () => (
                <MintSection
                  stepNumber="05"
                  title={editingVehicleId ? 'Edit Vehicle / Van' : 'Register Delivery Vehicle & Driver'}
                  subtitle={`Auto Vehicle Code: ${editingVehicleId ? state.vehicles.find(v => v.id === editingVehicleId)?.vehicleCode : nextVehicleCode}`}
                >
                  <form onSubmit={handleSaveVehicle} className="space-y-3.5">
                    <ArrangeableFieldGrid
                      layoutId="master-data:vehicles-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5"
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
                              value={vForm.capacityKg}
                              onChange={(e) => setVForm({ ...vForm, capacityKg: Number(e.target.value) })}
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
                                className={inputCls}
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

                    <div className="flex justify-end gap-2">
                      {editingVehicleId && (
                        <button
                          type="button"
                          onClick={() => setEditingVehicleId(null)}
                          className="h-9 px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#334155] hover:bg-white"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="submit"
                        className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{editingVehicleId ? 'Update Vehicle' : 'Register Vehicle'}</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'table',
              title: 'Vehicle & Logistics Register Table',
              render: () => (
                <DataTable
                  tableId="master-vehicles"
                  data={state.vehicles}
                  columns={vehicleCols}
                  rowKey={(v) => v.id}
                  searchPlaceholder="Search vehicle reg no, code, driver..."
                  searchFilter={(v, q) =>
                    `${v.vehicleCode} ${v.vehicleNumber} ${v.driverName} ${v.vehicleType} ${v.ownershipType}`
                      .toLowerCase()
                      .includes(q)
                  }
                />
              ),
            },
          ]}
        />
      )}

      {tab === 'mushak-types' && <ProductOptionsPanel defaultCategory="Mushak Product Type" />}
      {tab === 'uom' && <ProductOptionsPanel defaultCategory="Unit of Measure" />}
      {tab === 'materials' && <ProductOptionsPanel defaultCategory="Material / Substrate" />}
      {tab === 'payment-terms' && <ProductOptionsPanel defaultCategory="Payment Term" />}
      {tab === 'shipping-terms' && <ProductOptionsPanel defaultCategory="Shipping Term" />}
      {tab === 'shipping-modes' && <ProductOptionsPanel defaultCategory="Shipping Mode" />}
      {tab === 'product-options' && <ProductOptionsPanel defaultCategory="Label / Product Type" />}
    </div>
  );
};
