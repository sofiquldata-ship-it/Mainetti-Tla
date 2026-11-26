import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  ShieldCheck,
  Upload,
  UserPlus,
} from 'lucide-react';
import { ArrangeableBlockGrid, ArrangeableFieldGrid } from '../components/ui/ArrangeableGrid';
import { DataColumn, DataTable } from '../components/ui/DataTable';
import { MintSection } from '../components/ui/MintSection';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useErp } from '../context/ErpContext';
import { FILTER_CONTROL_CLS, FORM_INPUT_CLS, FORM_LABEL_CLS } from '../utils/uiStyles';
import {
  ApprovalLimitConfig,
  ArtworkItem,
  AuditLogEntry,
  CustomerMaster,
  ErpDatabaseState,
  ErpRole,
  ErpUser,
  ImportBatchRecord,
  SupplierMaster,
} from '../types/erp';
import {
  buildArtworkFormulas,
  getNextCustomerCode,
  getNextSupplierCode,
  getRolePermissionsList,
} from '../utils/calculations';
import {
  ParsedExcelWorkbook,
  downloadImportErrorsExcel,
  exportFullBackupJson,
  inspectExcelWorkbook,
} from '../utils/excel';
import { mapAndValidatePriceBookRows } from '../utils/priceBookImport';
import { MAINETTI_COMPANY_LOGO_PATH } from '../utils/companyLogo';
import {
  SqlHealthResponse,
  SqlTableSummaryRow,
  fetchSqlHealth,
  fetchSqlTableSummary,
} from '../services/sqlApiClient';

type AdminTab = 'rbac' | 'import-center' | 'config' | 'audit' | 'backup';

const ALL_ROLES: ErpRole[] = [
  'Super Admin',
  'ERP Administrator',
  'Management',
  'Product Development',
  'TS Executive',
  'Sales Executive',
  'Commercial Executive',
  'Procurement Officer',
  'Procurement Manager',
  'Store Officer',
  'Store Manager',
  'Quality Inspector',
  'Logistics Officer',
  'Accounts Executive',
  'Finance Manager',
  'Dispatch Officer',
  'Security Officer',
  'Read-Only Auditor',
];

type ImportTargetModule = 'Artwork Master' | 'Price Book' | 'Customer Master' | 'Supplier Master';

export const AdminCenterView: React.FC = () => {
  const {
    state,
    currentUser,
    can,
    notify,
    setActiveUser,
    upsertUser,
    upsertApprovalLimit,
    recordImportBatch,
    importArtworks,
    importPriceBookBatch,
    upsertCustomerMaster,
    upsertSupplierMaster,
    updateSettings,
    restoreFullBackup,
    resetToSeedData,
    syncNowToSqlServer,
    reloadFromSqlServer,
  } = useErp();

  const [tab, setTab] = useState<AdminTab>('rbac');
  const [sqlBusy, setSqlBusy] = useState(false);
  const [sqlHealth, setSqlHealth] = useState<SqlHealthResponse | null>(null);
  const [sqlTables, setSqlTables] = useState<SqlTableSummaryRow[]>([]);

  const handleCheckSqlServer = async () => {
    setSqlBusy(true);
    try {
      const health = await fetchSqlHealth();
      setSqlHealth(health);
      if (health?.connected) {
        const summary = await fetchSqlTableSummary();
        if (summary.ok) setSqlTables(summary.data);
        notify(`Connected to SQL Server Express (${health.database}) — ${health.tableCount} tables verified.`, 'success');
      } else {
        setSqlTables([]);
        notify(health?.message || 'SQL Server Express not connected. Configure .env on local PC.', 'warning');
      }
    } finally {
      setSqlBusy(false);
    }
  };

  // New User state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserDept, setNewUserDept] = useState('Procurement');
  const [newUserRole, setNewUserRole] = useState<ErpRole>('Procurement Officer');

  // 14-Step Excel Import Center state
  const importFileRef = useRef<HTMLInputElement>(null);
  const jsonBackupRef = useRef<HTMLInputElement>(null);
  const companyLogoRef = useRef<HTMLInputElement>(null);
  const [parsedWb, setParsedWb] = useState<ParsedExcelWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [targetModule, setTargetModule] = useState<ImportTargetModule>('Artwork Master');
  const [validationResult, setValidationResult] = useState<{
    totalRows: number;
    newRows: number;
    existingRows: number;
    errors: Array<{ rowNumber: number; identifier: string; errorMessage: string }>;
  } | null>(null);

  // Settings form
  const [settingsDraft, setSettingsDraft] = useState(state.settings);

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Manage Settings')) {
      notify('Only Super Admin or ERP Administrator can manage users.', 'error');
      return;
    }
    if (!newUserName.trim() || !newUserEmail.trim()) {
      notify('User name and email are required.', 'error');
      return;
    }
    const u: ErpUser = {
      id: `usr-${Date.now()}`,
      fullName: newUserName.trim(),
      email: newUserEmail.trim(),
      department: newUserDept,
      role: newUserRole,
      status: 'Active',
    };
    upsertUser(u);
    notify(`Added user ${u.fullName} (${u.role}).`, 'success');
    setNewUserName('');
    setNewUserEmail('');
  };

  const handleInspectExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const wb = await inspectExcelWorkbook(file);
      setParsedWb(wb);
      setSelectedSheet(wb.sheetNames[0] || '');
      setValidationResult(null);
      notify(`Loaded "${wb.fileName}" with ${wb.sheetNames.length} worksheet(s).`, 'info');
    } catch {
      notify('Failed to read Excel file. Ensure valid .xlsx or .xls format.', 'error');
    }
    e.target.value = '';
  };

  const handleValidateImport = () => {
    if (!parsedWb || !selectedSheet) return;
    const sheet = parsedWb.sheets[selectedSheet];
    if (!sheet) return;
    const errors: Array<{ rowNumber: number; identifier: string; errorMessage: string }> = [];
    let newRows = 0;
    let existingRows = 0;

    sheet.rows.forEach((r, idx) => {
      const rowNum = idx + 2;
      if (targetModule === 'Artwork Master') {
        const code = String(r['Artwork Code'] ?? r['artworkCode'] ?? '').trim();
        const prod = String(r['Product Code'] ?? r['productCode'] ?? '').trim();
        if (!code || !prod) {
          errors.push({ rowNumber: rowNum, identifier: code || '(blank)', errorMessage: 'Missing Artwork Code or Product Code' });
        } else if (state.artworks.some((a) => a.artworkCode === code)) {
          existingRows++;
        } else {
          newRows++;
        }
      } else if (targetModule === 'Price Book') {
        // Validated cleanly in batch below using mapAndValidatePriceBookRows
        return;
      } else if (targetModule === 'Customer Master') {
        const name = String(r['Customer Name'] ?? r['Name'] ?? '').trim();
        if (!name) {
          errors.push({ rowNumber: rowNum, identifier: '(blank)', errorMessage: 'Missing Customer Name' });
        } else if (state.settings.customers.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          existingRows++;
        } else {
          newRows++;
        }
      } else if (targetModule === 'Supplier Master') {
        const name = String(r['Supplier Name'] ?? r['Name'] ?? '').trim();
        if (!name) {
          errors.push({ rowNumber: rowNum, identifier: '(blank)', errorMessage: 'Missing Supplier Name' });
        } else if (state.supplierMasters.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
          existingRows++;
        } else {
          newRows++;
        }
      }
    });

    if (targetModule === 'Price Book') {
      const pbSummary = mapAndValidatePriceBookRows({
        rawRows: sheet.rows,
        existingPriceBook: state.priceBook,
        defaults: {
          usdToBdtRate: state.settings.defaultUsdToBdtRate,
          vatRatePct: state.settings.defaultVatRatePct,
          tdsRatePct: state.settings.defaultTdsRatePct,
          vdsRatePct: state.settings.defaultVdsRatePct,
        },
      });
      const pbErrors = pbSummary.rows
        .filter((r) => r.status === 'error')
        .map((r) => ({
          rowNumber: r.rowNumber,
          identifier: `Row ${r.rowNumber}`,
          errorMessage: r.errorMessage || 'Invalid Price Book row',
        }));
      setValidationResult({
        totalRows: pbSummary.totalRows,
        newRows: pbSummary.validNew,
        existingRows: pbSummary.validExisting,
        errors: pbErrors,
      });
      notify(
        `Validated ${pbSummary.totalRows} rows: ${pbSummary.validNew} new, ${pbSummary.validExisting} existing, ${pbErrors.length} error(s).`,
        'info'
      );
      return;
    }

    setValidationResult({
      totalRows: sheet.rows.length,
      newRows,
      existingRows,
      errors,
    });
    notify(`Validated ${sheet.rows.length} rows: ${newRows} new, ${existingRows} existing, ${errors.length} error(s).`, 'info');
  };

  const handleConfirmImport = () => {
    if (!can('Create')) {
      notify('Current user role lacks import/create permission.', 'error');
      return;
    }
    if (!parsedWb || !selectedSheet) return;
    const sheet = parsedWb.sheets[selectedSheet];
    if (!sheet) return;

    let inserted = 0;
    let updated = 0;
    const errorCount = validationResult?.errors.length || 0;

    if (targetModule === 'Artwork Master') {
      const items: ArtworkItem[] = [];
      sheet.rows.forEach((r, idx) => {
        const artworkCode = String(r['Artwork Code'] ?? r['artworkCode'] ?? '').trim();
        const productCode = String(r['Product Code'] ?? r['productCode'] ?? '').trim();
        if (!artworkCode || !productCode) return;
        const color = String(r['Color'] ?? 'Black');
        const sizeMark = String(r['Size Mark'] ?? 'FREE');
        const barcodeNo = String(r['Barcode No'] ?? '');
        const width = Number(r['Width (MM)'] ?? r['Width'] ?? 30);
        const length = Number(r['Length (MM)'] ?? r['Length'] ?? 60);
        const labelType = (String(r['Label Type'] ?? 'Care Label') as ArtworkItem['labelType']);
        const foldType = (String(r['Fold Type'] ?? 'Fold') as ArtworkItem['foldType']);
        const formulas = buildArtworkFormulas({
          productCode,
          color,
          sizeMark,
          barcodeNo,
          width,
          length,
          labelType,
          foldType,
        });
        items.push({
          id: `art-imp-${Date.now()}-${idx}`,
          artworkCode,
          fileName: String(r['File Name'] ?? `${artworkCode}.ai`),
          labelType,
          retailer: String(r['Retailer'] ?? 'JAJU'),
          customer: String(r['Customer'] ?? ''),
          productCode,
          barcodeNo,
          color,
          sizeMark,
          unit: 'MM',
          width,
          length,
          foldType,
          frontBackColor: String(r['Front/Back Color'] ?? 'Black on White'),
          cylinderGearSize: String(r['Cylinder Gear Size'] ?? '100T'),
          noOfPlates: Number(r['No of Plates'] ?? 2),
          plateThickness: String(r['Plate Thickness'] ?? '1.14mm'),
          platesUps: Number(r['Plates Ups'] ?? 4),
          stitchingValue: String(r['Stitching Value'] ?? '4mm'),
          platesAvailable: (String(r['Plates Available'] ?? 'Yes') as ArtworkItem['platesAvailable']),
          revision: 'Rev 1',
          workflowStatus: 'Approved',
          effectiveDate: '2026-11-14',
          productCodeErp: formulas.productCodeErp,
          technicalDescription: formulas.technicalDescription,
          updatedAt: '2026-11-14',
        });
        inserted++;
      });
      if (items.length > 0) importArtworks(items);
    } else if (targetModule === 'Price Book') {
      const pbSummary = mapAndValidatePriceBookRows({
        rawRows: sheet.rows,
        existingPriceBook: state.priceBook,
        defaults: {
          usdToBdtRate: state.settings.defaultUsdToBdtRate,
          vatRatePct: state.settings.defaultVatRatePct,
          tdsRatePct: state.settings.defaultTdsRatePct,
          vdsRatePct: state.settings.defaultVdsRatePct,
        },
      });
      const validItems = pbSummary.rows
        .filter((r) => r.status !== 'error' && r.item)
        .map((r) => r.item!);
      if (validItems.length > 0) {
        const res = importPriceBookBatch({
          items: validItems,
          mode: 'update',
          sourceLabel: parsedWb.fileName,
          errorCount: pbSummary.errorCount,
        });
        notify(
          `Import committed to Price Book: +${res.inserted} new, ${res.updated} updated${
            res.createdMastersCount > 0 ? ` (+${res.createdMastersCount} Master records synced)` : ''
          }.`,
          'success'
        );
      } else {
        notify('No valid Price Book rows to import.', 'warning');
      }
      setParsedWb(null);
      setValidationResult(null);
      return;
    } else if (targetModule === 'Customer Master') {
      sheet.rows.forEach((r, idx) => {
        const name = String(r['Customer Name'] ?? r['Name'] ?? '').trim();
        if (!name) return;
        const existing = state.settings.customers.find((c) => c.name.toLowerCase() === name.toLowerCase());
        const payload: CustomerMaster = {
          id: existing?.id || `cus-imp-${Date.now()}-${idx}`,
          customerCode: existing?.customerCode || getNextCustomerCode(state.settings.customers),
          name,
          billingAddress: String(r['Billing Address'] ?? 'Dhaka, Bangladesh'),
          deliveryAddress: String(r['Delivery Address'] ?? 'Dhaka, Bangladesh'),
          city: String(r['City'] ?? 'Dhaka'),
          contactPerson: String(r['Contact Person'] ?? ''),
          phone: String(r['Phone'] ?? ''),
          email: String(r['Email'] ?? ''),
          tinNo: String(r['TIN'] ?? ''),
          binNo: String(r['BIN'] ?? ''),
          paymentTerms: 'LC at 30 Days Sight from Delivery Date',
          creditLimitUsd: Number(r['Credit Limit'] ?? 50000),
          currency: 'USD',
          status: 'Active',
        };
        upsertCustomerMaster(payload);
        if (existing) updated++;
        else inserted++;
      });
    } else if (targetModule === 'Supplier Master') {
      sheet.rows.forEach((r, idx) => {
        const name = String(r['Supplier Name'] ?? r['Name'] ?? '').trim();
        if (!name) return;
        const existing = state.supplierMasters.find((s) => s.name.toLowerCase() === name.toLowerCase());
        const payload: SupplierMaster = {
          id: existing?.id || `sup-imp-${Date.now()}-${idx}`,
          supplierCode: existing?.supplierCode || getNextSupplierCode(state.supplierMasters),
          name,
          address: String(r['Address'] ?? 'Savar, Dhaka'),
          contactPerson: String(r['Contact Person'] ?? ''),
          phone: String(r['Phone'] ?? ''),
          email: String(r['Email'] ?? ''),
          ccEmails: '',
          binNo: String(r['BIN'] ?? ''),
          tinNo: String(r['TIN'] ?? ''),
          bankName: String(r['Bank Name'] ?? 'Dutch-Bangla Bank PLC'),
          bankAccount: String(r['Bank Account'] ?? ''),
          routingNumber: String(r['Routing Number'] ?? ''),
          paymentTerms: '30 Days Credit from Bill Submission',
          currency: 'BDT',
          leadTimeWd: Number(r['Lead Time'] ?? 7),
          rating: 4.5,
          approvalStatus: 'Approved',
        };
        upsertSupplierMaster(payload);
        if (existing) updated++;
        else inserted++;
      });
    }

    recordImportBatch({
      id: `imp-${Date.now()}`,
      batchCode: `IMP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(state.importBatches.length + 1).padStart(3, '0')}`,
      moduleName: targetModule,
      fileName: parsedWb.fileName,
      importedAt: new Date().toISOString(),
      importedBy: currentUser.fullName,
      totalRows: sheet.rows.length,
      insertedRows: inserted,
      updatedRows: updated,
      errorRows: errorCount,
    });
    notify(`Import committed to ${targetModule}: +${inserted} new, ${updated} updated.`, 'success');
    setParsedWb(null);
    setValidationResult(null);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!can('Manage Settings')) {
      notify('Only Super Admin or ERP Administrator can update system settings.', 'error');
      return;
    }
    updateSettings(settingsDraft);
    notify('Saved Company, Tax, Bank & Document Numbering settings.', 'success');
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ErpDatabaseState;
      if (!parsed.artworks || !parsed.settings) {
        notify('Invalid Mainetti ERP backup JSON file.', 'error');
        return;
      }
      restoreFullBackup(parsed);
    } catch {
      notify('Failed to parse backup JSON file.', 'error');
    }
    e.target.value = '';
  };

  const inputCls = FORM_INPUT_CLS;
  const labelCls = FORM_LABEL_CLS;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Administration, RBAC & Data Management
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-lg border border-[#E5E7EB]">
          {(
            [
              { id: 'rbac', label: 'Users & RBAC (18 Roles)', icon: ShieldCheck },
              { id: 'import-center', label: 'Excel Import Center', icon: FileSpreadsheet },
              { id: 'config', label: 'Doc Numbers & Tax', icon: Settings },
              { id: 'audit', label: `Audit Trail (${state.auditLogs.length})`, icon: History },
              { id: 'backup', label: 'Backup & Restore', icon: Database },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  tab === t.id ? 'bg-[#9E1B32] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: RBAC & APPROVAL LIMITS */}
      {tab === 'rbac' && (
        <ArrangeableBlockGrid
          layoutId="admin-center:rbac-sections"
          gridClassName="space-y-2.5"
          items={[
            {
              key: 'userSwitcher',
              title: 'Section 01 — Active User & Role Switcher',
              render: () => (
                <MintSection
                  stepNumber="01"
                  title="Active User & Role Switcher (Live RBAC Testing)"
                  subtitle={`Signed in as: ${currentUser.fullName} (${currentUser.role})`}
                >
                  <ArrangeableBlockGrid
                    layoutId="admin-center:user-cards"
                    gridClassName="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
                    items={state.users.map((u) => ({
                      key: u.id,
                      title: `${u.fullName} (${u.role})`,
                      render: () => {
                        const isActive = u.id === currentUser.id;
                        const perms = getRolePermissionsList(u.role);
                        return (
                          <div
                            className={`p-3.5 rounded-lg border bg-white flex flex-col justify-between gap-2 h-full ${
                              isActive
                                ? 'border-[#9E1B32] ring-2 ring-[#9E1B32]/15'
                                : 'border-[#E5E7EB]'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-bold text-[#0F172A]">{u.fullName}</p>
                                <StatusBadge label={u.role} tone={isActive ? 'danger' : 'indigo'} />
                              </div>
                              <p className="text-[11px] text-[#64748B] mt-0.5">
                                {u.department} · {u.email}
                              </p>
                              <p className="text-[10px] text-[#475569] mt-2 leading-relaxed">
                                Permissions: {perms.join(', ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveUser(u.id);
                                notify(
                                  `Switched active session to ${u.fullName} (${u.role}).`,
                                  'info'
                                );
                              }}
                              className={`w-full py-1.5 rounded-md text-xs font-semibold ${
                                isActive
                                  ? 'bg-[#9E1B32] text-white'
                                  : 'border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]'
                              }`}
                            >
                              {isActive ? 'Active Session' : 'Switch to This User'}
                            </button>
                          </div>
                        );
                      },
                    }))}
                  />

                  <form
                    onSubmit={handleAddUser}
                    className="mt-4 pt-4 border-t border-[#D1FAE5] space-y-3"
                  >
                    <ArrangeableFieldGrid
                      layoutId="admin-center:add-user-form"
                      gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                      items={[
                        {
                          key: 'fullName',
                          label: 'Full Name *',
                          render: () => (
                            <input
                              type="text"
                              value={newUserName}
                              onChange={(e) => setNewUserName(e.target.value)}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'email',
                          label: 'Email *',
                          render: () => (
                            <input
                              type="email"
                              value={newUserEmail}
                              onChange={(e) => setNewUserEmail(e.target.value)}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'department',
                          label: 'Department',
                          render: () => (
                            <input
                              type="text"
                              value={newUserDept}
                              onChange={(e) => setNewUserDept(e.target.value)}
                              className={inputCls}
                            />
                          ),
                        },
                        {
                          key: 'role',
                          label: 'Role',
                          render: () => (
                            <select
                              value={newUserRole}
                              onChange={(e) => setNewUserRole(e.target.value as ErpRole)}
                              className={inputCls}
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ),
                        },
                      ]}
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="h-9 px-3 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center justify-center gap-1.5"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Add User</span>
                      </button>
                    </div>
                  </form>
                </MintSection>
              ),
            },
            {
              key: 'approvalLimits',
              title: 'Maker-Checker & Approval Amount Limits Table',
              render: () => (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-[#0F172A] px-1">
                    Maker-Checker & Approval Amount Limits
                  </h3>
                  <DataTable
                    compact
                    tableId="approval-limits"
                    data={state.approvalLimits}
                    rowKey={(lim) => lim.id}
                    columns={
                      [
                        {
                          key: 'documentType',
                          header: 'Document Type',
                          sortValue: (lim) => lim.documentType,
                          render: (lim) => (
                            <span className="font-semibold">{lim.documentType}</span>
                          ),
                        },
                        {
                          key: 'role',
                          header: 'Approver Role',
                          sortValue: (lim) => lim.role,
                          render: (lim) => <span>{lim.role}</span>,
                        },
                        {
                          key: 'maxLimit',
                          header: 'Max Limit (USD)',
                          align: 'right',
                          sortValue: (lim) => lim.maxAmountUsd,
                          render: (lim) => (
                            <input
                              type="number"
                              value={lim.maxAmountUsd}
                              onChange={(e) =>
                                upsertApprovalLimit({
                                  ...lim,
                                  maxAmountUsd: Number(e.target.value),
                                })
                              }
                              className="w-28 h-7 px-2 text-right rounded border border-[#CBD5E1] font-mono-tabular"
                            />
                          ),
                        },
                        {
                          key: 'makerChecker',
                          header: 'Maker-Checker Enforced',
                          render: (lim) => (
                            <label className="inline-flex items-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={lim.requireMakerChecker}
                                onChange={(e) =>
                                  upsertApprovalLimit({
                                    ...lim,
                                    requireMakerChecker: e.target.checked,
                                  })
                                }
                                className="accent-[#9E1B32]"
                              />
                              <span className="ml-1.5 text-[#475569]">
                                {lim.requireMakerChecker ? 'Strict 2-Step Approval' : 'Single Step'}
                              </span>
                            </label>
                          ),
                        },
                      ] as DataColumn<ApprovalLimitConfig>[]
                    }
                  />
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 2: EXCEL IMPORT CENTER */}
      {tab === 'import-center' && (
        <div className="space-y-2.5">
          <MintSection
            stepNumber="01"
            title="Centralized 14-Step Excel Import Center"
            subtitle="Upload .xlsx/.xls workbook -> Select Worksheet -> Map & Validate -> Preview Errors vs New/Existing -> Commit Batch"
          >
            <input
              ref={importFileRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleInspectExcel}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className={labelCls}>Target ERP Module</label>
                <select
                  value={targetModule}
                  onChange={(e) => setTargetModule(e.target.value as ImportTargetModule)}
                  className={`${FILTER_CONTROL_CLS} font-semibold`}
                >
                  <option value="Artwork Master">Artwork Master</option>
                  <option value="Price Book">Supplier Price Book</option>
                  <option value="Customer Master">Customer Master</option>
                  <option value="Supplier Master">Supplier Master</option>
                </select>
              </div>
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => importFileRef.current?.click()}
                  className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Select Excel File (.xlsx / .xls)</span>
                </button>
              </div>
            </div>

            {parsedWb && (
              <div className="mt-4 p-4 bg-white rounded-lg border border-[#D1FAE5] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#0F172A]">
                      File: {parsedWb.fileName} ({parsedWb.sheetNames.length} sheet(s))
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Columns detected: {parsedWb.sheets[selectedSheet]?.headers.join(', ') || 'None'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedSheet}
                      onChange={(e) => {
                        setSelectedSheet(e.target.value);
                        setValidationResult(null);
                      }}
                      className="h-8 px-2.5 text-xs rounded border border-[#CBD5E1]"
                    >
                      {parsedWb.sheetNames.map((s) => (
                        <option key={s} value={s}>
                          Sheet: {s} ({parsedWb.sheets[s].rows.length} rows)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleValidateImport}
                      className="h-8 px-3 rounded bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#334155]"
                    >
                      Validate Rows
                    </button>
                  </div>
                </div>

                {validationResult && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
                      <span>Total: <strong>{validationResult.totalRows}</strong></span>
                      <span className="text-[#059669]">New Inserts: <strong>{validationResult.newRows}</strong></span>
                      <span className="text-[#4F46E5]">Existing Matches: <strong>{validationResult.existingRows}</strong></span>
                      <span className="text-[#9E1B32]">Errors: <strong>{validationResult.errors.length}</strong></span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {validationResult.errors.length > 0 && (
                        <button
                          type="button"
                          onClick={() => downloadImportErrorsExcel(targetModule, validationResult.errors)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3C5CD] bg-[#F9EBEE] px-3 py-1.5 text-xs font-semibold text-[#881337]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download Validation Errors (.xlsx)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleConfirmImport}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#059669]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Commit Valid Rows to {targetModule}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </MintSection>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#0F172A] px-1">
              Import Batch History ({state.importBatches.length})
            </h3>
            <DataTable
              compact
              tableId="import-batches"
              data={state.importBatches}
              rowKey={(b) => b.id}
              columns={
                [
                  {
                    key: 'batchCode',
                    header: 'Batch Code',
                    sortValue: (b) => b.batchCode,
                    render: (b) => (
                      <span className="font-mono-tabular font-semibold text-[#9E1B32]">
                        {b.batchCode}
                      </span>
                    ),
                  },
                  {
                    key: 'moduleName',
                    header: 'Module',
                    sortValue: (b) => b.moduleName,
                    render: (b) => <span className="font-medium">{b.moduleName}</span>,
                  },
                  {
                    key: 'fileName',
                    header: 'File Name',
                    sortValue: (b) => b.fileName,
                    render: (b) => <span className="text-[#475569]">{b.fileName}</span>,
                  },
                  {
                    key: 'importedBy',
                    header: 'Imported By',
                    sortValue: (b) => b.importedBy,
                    render: (b) => <span>{b.importedBy}</span>,
                  },
                  {
                    key: 'totalRows',
                    header: 'Total',
                    align: 'right',
                    sortValue: (b) => b.totalRows,
                    render: (b) => <span className="font-mono-tabular">{b.totalRows}</span>,
                  },
                  {
                    key: 'insertedRows',
                    header: 'Inserted',
                    align: 'right',
                    sortValue: (b) => b.insertedRows,
                    render: (b) => (
                      <span className="font-mono-tabular text-[#059669]">{b.insertedRows}</span>
                    ),
                  },
                  {
                    key: 'updatedRows',
                    header: 'Updated',
                    align: 'right',
                    sortValue: (b) => b.updatedRows,
                    render: (b) => <span className="font-mono-tabular">{b.updatedRows}</span>,
                  },
                  {
                    key: 'errorRows',
                    header: 'Errors',
                    align: 'right',
                    sortValue: (b) => b.errorRows,
                    render: (b) => (
                      <span className="font-mono-tabular text-[#9E1B32]">{b.errorRows}</span>
                    ),
                  },
                ] as DataColumn<ImportBatchRecord>[]
              }
            />
          </div>
        </div>
      )}

      {/* TAB 3: DOC NUMBERS & TAX SETTINGS */}
      {tab === 'config' && (
        <MintSection
          stepNumber="01"
          title="Company Profile, Tax Defaults, Bank Details & Document Numbering"
        >
          <div className="mb-4 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5">
                <img
                  src={state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH}
                  alt="Company Logo"
                  className="h-10 w-auto max-w-[220px] object-contain"
                />
              </div>
              <div>
                <p className="text-xs font-bold text-[#0F172A]">
                  Company Logo (PO Print &amp; PDF Letterhead)
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Upload PNG / JPG logo to display on Official Purchase Orders &amp; Downloaded PDFs.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={companyLogoRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      const nextSettings = {
                        ...state.settings,
                        companyLogoDataUri: reader.result,
                      };
                      updateSettings(nextSettings);
                      setSettingsDraft((prev) => ({
                        ...prev,
                        companyLogoDataUri: reader.result as string,
                      }));
                      notify('Company logo updated permanently for PO Prints & PDFs.', 'success');
                    }
                  };
                  reader.readAsDataURL(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => companyLogoRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Logo</span>
              </button>
              {state.settings.companyLogoDataUri && (
                <button
                  type="button"
                  onClick={() => {
                    const nextSettings = {
                      ...state.settings,
                      companyLogoDataUri: undefined,
                    };
                    updateSettings(nextSettings);
                    setSettingsDraft((prev) => ({
                      ...prev,
                      companyLogoDataUri: undefined,
                    }));
                    notify('Reverted to default Mainetti company logo.', 'info');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Default</span>
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-2">
            <ArrangeableFieldGrid
              layoutId="admin-center:config-form"
              gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
              items={[
                {
                  key: 'companyName',
                  label: 'Company Legal Name',
                  className: 'sm:col-span-2',
                  render: () => (
                    <input
                      type="text"
                      value={settingsDraft.companyName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, companyName: e.target.value })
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
                      value={settingsDraft.binNo}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, binNo: e.target.value })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
                {
                  key: 'tinNo',
                  label: 'TIN No',
                  render: () => (
                    <input
                      type="text"
                      value={settingsDraft.tinNo}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, tinNo: e.target.value })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
                {
                  key: 'usdToBdtRate',
                  label: 'Default USD → BDT Rate',
                  render: () => (
                    <input
                      type="number"
                      value={settingsDraft.defaultUsdToBdtRate}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          defaultUsdToBdtRate: Number(e.target.value),
                        })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
                {
                  key: 'taxDefaults',
                  label: 'Default VAT % / TDS % / VDS %',
                  render: () => (
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="number"
                        value={settingsDraft.defaultVatRatePct}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            defaultVatRatePct: Number(e.target.value),
                          })
                        }
                        className={`${inputCls} font-mono-tabular`}
                      />
                      <input
                        type="number"
                        value={settingsDraft.defaultTdsRatePct}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            defaultTdsRatePct: Number(e.target.value),
                          })
                        }
                        className={`${inputCls} font-mono-tabular`}
                      />
                      <input
                        type="number"
                        value={settingsDraft.defaultVdsRatePct}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            defaultVdsRatePct: Number(e.target.value),
                          })
                        }
                        className={`${inputCls} font-mono-tabular`}
                      />
                    </div>
                  ),
                },
                {
                  key: 'costingMethod',
                  label: 'Inventory Costing Method',
                  render: () => (
                    <select
                      value={settingsDraft.costingMethod}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          costingMethod: e.target.value as 'Weighted Average Cost' | 'FIFO',
                        })
                      }
                      className={inputCls}
                    >
                      <option value="Weighted Average Cost">Weighted Average Cost</option>
                      <option value="FIFO">FIFO</option>
                    </select>
                  ),
                },
                {
                  key: 'financialYear',
                  label: 'Financial Year',
                  render: () => (
                    <input
                      type="text"
                      value={settingsDraft.documentNumbers.financialYear}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          documentNumbers: {
                            ...settingsDraft.documentNumbers,
                            financialYear: e.target.value,
                          },
                        })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
                {
                  key: 'piPrefix',
                  label: 'PI Prefix',
                  render: () => (
                    <input
                      type="text"
                      value={settingsDraft.documentNumbers.piPrefix}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          documentNumbers: {
                            ...settingsDraft.documentNumbers,
                            piPrefix: e.target.value,
                          },
                        })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
                {
                  key: 'challanPrefix',
                  label: 'Challan Prefix',
                  render: () => (
                    <input
                      type="text"
                      value={settingsDraft.documentNumbers.challanPrefix}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          documentNumbers: {
                            ...settingsDraft.documentNumbers,
                            challanPrefix: e.target.value,
                          },
                        })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
                {
                  key: 'paymentPrefix',
                  label: 'Payment Voucher Prefix',
                  render: () => (
                    <input
                      type="text"
                      value={settingsDraft.documentNumbers.paymentPrefix}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          documentNumbers: {
                            ...settingsDraft.documentNumbers,
                            paymentPrefix: e.target.value,
                          },
                        })
                      }
                      className={`${inputCls} font-mono-tabular`}
                    />
                  ),
                },
              ]}
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527]"
              >
                Save Configuration
              </button>
            </div>
          </form>
        </MintSection>
      )}

      {/* TAB 4: IMMUTABLE AUDIT TRAIL */}
      {tab === 'audit' && (
        <div className="space-y-2">
          <div className="px-1 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0F172A]">
              System Audit Trail ({state.auditLogs.length} Events)
            </h3>
            <span className="text-xs text-[#64748B]">
              Append-only transactional & approval audit log
            </span>
          </div>
          <DataTable
            compact
            tableId="audit-trail"
            data={state.auditLogs}
            rowKey={(log) => log.id}
            searchPlaceholder="Search user, module, action, doc ref..."
            searchFilter={(log, q) =>
              `${log.userName} ${log.userRole} ${log.module} ${log.action} ${log.documentRef} ${log.details}`
                .toLowerCase()
                .includes(q)
            }
            columns={
              [
                {
                  key: 'timestamp',
                  header: 'Timestamp',
                  sortValue: (log) => log.timestamp,
                  render: (log) => (
                    <span className="font-mono-tabular text-[11px] text-[#64748B]">
                      {log.timestamp.replace('T', ' ').slice(0, 19)}
                    </span>
                  ),
                },
                {
                  key: 'user',
                  header: 'User & Role',
                  sortValue: (log) => log.userName,
                  render: (log) => (
                    <span>
                      <span className="font-semibold">{log.userName}</span>{' '}
                      <span className="text-[10px] text-[#64748B]">({log.userRole})</span>
                    </span>
                  ),
                },
                {
                  key: 'module',
                  header: 'Module',
                  sortValue: (log) => log.module,
                  render: (log) => <span className="font-medium">{log.module}</span>,
                },
                {
                  key: 'action',
                  header: 'Action',
                  sortValue: (log) => log.action,
                  render: (log) => (
                    <span className="px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#3730A3] font-mono-tabular text-[10px] font-bold">
                      {log.action}
                    </span>
                  ),
                },
                {
                  key: 'documentRef',
                  header: 'Document Ref',
                  sortValue: (log) => log.documentRef,
                  render: (log) => (
                    <span className="font-mono-tabular font-semibold text-[#9E1B32]">
                      {log.documentRef}
                    </span>
                  ),
                },
                {
                  key: 'details',
                  header: 'Details',
                  render: (log) => <span className="text-[#475569]">{log.details}</span>,
                },
              ] as DataColumn<AuditLogEntry>[]
            }
          />
        </div>
      )}

      {/* TAB 5: BACKUP, RESTORE & SQL SERVER EXPRESS SYNC */}
      {tab === 'backup' && (
        <div className="space-y-3">
          <MintSection
            stepNumber="01"
            title="Database Backup, Restore & Seed Reset"
            subtitle="Export or restore complete ERP snapshots (JSON) or reset DEMO seed data"
          >
            <input
              ref={jsonBackupRef}
              type="file"
              accept=".json"
              onChange={handleRestoreJson}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  exportFullBackupJson(state);
                  notify('Downloaded complete JSON database backup.', 'success');
                }}
                className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-semibold hover:bg-[#7D1527] inline-flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Full JSON Backup</span>
              </button>

              <button
                type="button"
                onClick={() => jsonBackupRef.current?.click()}
                className="h-9 px-4 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] inline-flex items-center gap-1.5"
              >
                <Upload className="h-3.5 w-3.5 text-[#9E1B32]" />
                <span>Restore from JSON Backup</span>
              </button>

              <button
                type="button"
                onClick={resetToSeedData}
                className="h-9 px-4 rounded-lg border border-[#F3C5CD] bg-[#F9EBEE] text-xs font-semibold text-[#881337] hover:bg-[#F5DCE1] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset to DEMO Seed Data</span>
              </button>
            </div>
          </MintSection>

          <MintSection
            stepNumber="02"
            title="Local SQL Server Express Synchronization (40 Dedicated Tables)"
            subtitle="Configure DB_SERVER, DB_INSTANCE, DB_NAME, DB_USER, DB_PASSWORD in .env on your local PC and run scripts 01–05 in /database/"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={sqlBusy}
                  onClick={handleCheckSqlServer}
                  className="h-9 px-4 rounded-lg bg-[#1E293B] text-white text-xs font-semibold hover:bg-[#0F172A] disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <Server className="h-3.5 w-3.5" />
                  <span>{sqlBusy ? 'Checking...' : 'Test SQL Server Express & Audit Tables'}</span>
                </button>

                <button
                  type="button"
                  disabled={sqlBusy}
                  onClick={async () => {
                    setSqlBusy(true);
                    try {
                      const res = await syncNowToSqlServer();
                      if (res.ok) {
                        const summary = await fetchSqlTableSummary();
                        if (summary.ok) setSqlTables(summary.data);
                      }
                    } finally {
                      setSqlBusy(false);
                    }
                  }}
                  className="h-9 px-4 rounded-lg bg-[#047857] text-white text-xs font-semibold hover:bg-[#065F46] disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>Push All Data to SQL Server Tables</span>
                </button>

                <button
                  type="button"
                  disabled={sqlBusy}
                  onClick={async () => {
                    setSqlBusy(true);
                    try {
                      await reloadFromSqlServer();
                    } finally {
                      setSqlBusy(false);
                    }
                  }}
                  className="h-9 px-4 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#1E293B]" />
                  <span>Reload Live Data from SQL Server</span>
                </button>
              </div>

              {sqlHealth && (
                <div className="rounded-lg border border-[#CBD5E1] bg-white p-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[#0F172A]">
                      Target: <span className="font-mono-tabular">{sqlHealth.server}</span> /{' '}
                      <span className="font-mono-tabular">{sqlHealth.database}</span>
                    </div>
                    <StatusBadge
                      label={sqlHealth.connected ? `Connected (${sqlHealth.tableCount} tables)` : 'Local Storage Mode'}
                      tone={sqlHealth.connected ? 'success' : 'warning'}
                    />
                  </div>
                  <p className="text-[#475569]">{sqlHealth.message}</p>

                  {sqlTables.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-2 border-t border-[#E2E8F0]">
                      {sqlTables.map((t) => (
                        <div
                          key={t.TableName}
                          className="flex items-center justify-between rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px]"
                        >
                          <span className="font-mono-tabular text-[#0F172A] truncate">{t.TableName}</span>
                          <span className="font-mono-tabular font-bold text-[#047857] ml-2">
                            {t.TotalRows}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </MintSection>
        </div>
      )}
    </div>
  );
};
