import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Database,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  LayoutDashboard,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { ModuleKey } from '../../types/erp';
import { MAINETTI_COMPANY_LOGO_PATH } from '../../utils/companyLogo';
import {
  loadCsRequesterNotifications,
  loadCsServiceRequests,
} from '../../utils/csRequestsStore';
import { resolveCompanyIdentity } from '../../utils/themeEngine';

export interface NavItem {
  key: ModuleKey;
  label: string;
  shortCode: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Executive Overview',
    items: [
      { key: 'dashboard', label: 'MIS Dashboard', shortCode: '01', icon: LayoutDashboard },
    ],
  },
  {
    group: 'Master Data',
    items: [
      { key: 'master-data', label: 'Master Data', shortCode: '03', icon: Database },
      { key: 'artwork', label: 'Product Master', shortCode: '04', icon: Layers },
      { key: 'pricebook', label: 'Supplier Price Book', shortCode: '05', icon: Calculator },
    ],
  },
  {
    group: 'Sales & Procurement',
    items: [
      { key: 'customer-pi', label: 'Proforma Invoices', shortCode: '06', icon: FileText },
      { key: 'order-analysis', label: 'Order Analysis (CS)', shortCode: '06.1', icon: BarChart3 },
      { key: 'pending-po-orders', label: 'Pending PO Orders', shortCode: '06.2', icon: Clock },
      { key: 'po-issue', label: 'PO Issue', shortCode: '07', icon: ClipboardList },
    ],
  },
  {
    group: 'Store & Dispatch',
    items: [
      { key: 'goods-inventory', label: 'Goods Inventory', shortCode: '10', icon: PackageCheck },
      { key: 'stock-report', label: 'Stock Report', shortCode: '10.1', icon: Boxes },
      { key: 'delivery-challan', label: 'Challan & Dispatch', shortCode: '13', icon: Truck },
      { key: 'delivery-report', label: 'Delivery Report', shortCode: '13.1', icon: FileSpreadsheet },
      { key: 'challan-status', label: 'Challan Status', shortCode: '13.2', icon: ClipboardCheck },
    ],
  },
  {
    group: 'Commercial',
    items: [
      { key: 'customer-invoices', label: 'Commercial Invoices', shortCode: '14', icon: Receipt },
      { key: 'supplier-bills', label: 'Supplier Bills', shortCode: '14.1', icon: FileText },
      { key: 'supplier-payments', label: 'Supplier Payments', shortCode: '14.2', icon: Landmark },
    ],
  },
  {
    group: 'Administration',
    items: [
      { key: 'super-admin', label: 'Super Admin', shortCode: '15', icon: ShieldCheck },
      { key: 'admin-center', label: 'Admin & Import', shortCode: '16', icon: ShieldCheck },
      { key: 'app-settings', label: 'App Settings', shortCode: '17', icon: SlidersHorizontal },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

interface SidebarProps {
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
  pendingBillsCount: number;
  pendingPoOrdersCount?: number;
  pendingReceiptsCount?: number;
  pendingChallanReceivingCount?: number;
  pendingApprovalsCount?: number;
  alertsCount: number;
  isSuperAdmin?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenSettings,
  pendingBillsCount,
  pendingPoOrdersCount = 0,
  pendingReceiptsCount = 0,
  pendingChallanReceivingCount = 0,
  pendingApprovalsCount = 0,
  alertsCount,
  isSuperAdmin = false,
}) => {
  const { state, canViewPage, getPageAccess } = useErp();
  const activeLogoUri = state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH;
  const identity = resolveCompanyIdentity(state.settings);

  const [csRequests, setCsRequests] = useState(() => loadCsServiceRequests());
  const [csUnreadNotifs, setCsUnreadNotifs] = useState(() =>
    loadCsRequesterNotifications().filter((n) => !n.read)
  );
  useEffect(() => {
    const sync = () => {
      setCsRequests(loadCsServiceRequests());
      setCsUnreadNotifs(loadCsRequesterNotifications().filter((n) => !n.read));
    };
    window.addEventListener('erp-cs-requests-updated', sync);
    return () => window.removeEventListener('erp-cs-requests-updated', sync);
  }, []);

  const pendingCsPoReqCount = csRequests.filter(
    (r) => r.requestType === 'PO_ISSUE_REQUEST' && r.status === 'Pending'
  ).length;
  const pendingCsDispatchReqCount = csRequests.filter(
    (r) => r.requestType === 'DISPATCH_REQUEST' && r.status === 'Pending'
  ).length;
  const unreadCsDoneCount = csUnreadNotifs.length;

  const renderSidebarInner = (isMobileDrawer: boolean) => {
    const isCollapsed = isMobileDrawer ? false : collapsed;
    return (
      <>
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Block */}
          <div className="h-14 shrink-0 flex items-center justify-between gap-2 px-3 border-b border-white/15">
            {!isCollapsed ? (
              <div className="min-w-0 flex items-center gap-2">
                <div
                  className="shrink-0 rounded-md bg-white px-1.5 py-0.5 shadow-xs flex items-center justify-center overflow-hidden"
                  title={identity.companyName}
                >
                  <img
                    src={activeLogoUri}
                    alt={identity.companyName}
                    className="h-7 w-auto max-w-[96px] object-contain select-none"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-tight truncate">
                    {identity.shortBrandName}
                  </p>
                  <p className="text-[9.5px] font-medium opacity-75 truncate">
                    {identity.appSubtitle}
                  </p>
                </div>
              </div>
            ) : (
              <div
                className="mx-auto rounded-md bg-white p-1 flex items-center justify-center overflow-hidden"
                title={state.settings.companyName}
              >
                <img
                  src={activeLogoUri}
                  alt={state.settings.companyName}
                  className="h-6 w-8 object-contain select-none"
                />
              </div>
            )}
            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg opacity-85 hover:opacity-100 hover:bg-black/10 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              !isCollapsed && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title="Hide menu"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium opacity-85 hover:opacity-100 hover:bg-black/10 transition-colors whitespace-nowrap"
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                  <span>Hide menu</span>
                </button>
              )
            )}
          </div>

          {!isMobileDrawer && isCollapsed && (
            <div className="p-2 shrink-0 flex justify-center border-b border-current/15">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Show menu"
                className="p-2 rounded-lg opacity-85 hover:opacity-100 hover:bg-black/10 transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto p-2.5 space-y-3">
            {NAV_GROUPS.map((grp) => {
              const visibleItems = grp.items.filter(
                (item) =>
                  (item.key !== 'super-admin' || isSuperAdmin) && canViewPage(item.key)
              );
              if (visibleItems.length === 0) return null;
              return (
              <div key={grp.group} className="space-y-0.5">
                {!isCollapsed && (
                  <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider opacity-60">
                    {grp.group}
                  </p>
                )}
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.key;
                  const badgeCount =
                    item.key === 'supplier-bills'
                      ? pendingBillsCount
                      : item.key === 'order-analysis'
                      ? unreadCsDoneCount
                      : item.key === 'pending-po-orders'
                      ? pendingPoOrdersCount
                      : item.key === 'po-issue'
                      ? pendingCsPoReqCount
                      : item.key === 'delivery-challan'
                      ? pendingCsDispatchReqCount
                      : item.key === 'goods-inventory'
                      ? pendingReceiptsCount
                      : item.key === 'challan-status'
                      ? pendingChallanReceivingCount
                      : item.key === 'super-admin'
                      ? pendingApprovalsCount
                      : item.key === 'pi-traceability'
                      ? alertsCount
                      : 0;
                  const isCsRequestAlert =
                    (item.key === 'po-issue' && pendingCsPoReqCount > 0) ||
                    (item.key === 'delivery-challan' && pendingCsDispatchReqCount > 0);
                  const isCsDoneAlert =
                    item.key === 'order-analysis' && unreadCsDoneCount > 0;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onSelectModule(item.key)}
                      title={isCollapsed ? item.label : undefined}
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--erp-sidebar-active)',
                              color: 'var(--erp-sidebar-active-text)',
                            }
                          : undefined
                      }
                      className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 ${
                        isMobileDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'py-2 text-[13px]'
                      } text-left font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'shadow-sm'
                          : 'opacity-85 hover:opacity-100 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        {!isCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!isCollapsed && (
                        <span className="flex items-center gap-1.5 shrink-0">
                          {getPageAccess(item.key) === 'read' && (
                            <span
                              title="Read-Only Access"
                              className="rounded border border-current/25 bg-white/10 px-1 py-0.2 text-[9px] font-bold uppercase tracking-wide opacity-80"
                            >
                              RO
                            </span>
                          )}
                          {badgeCount > 0 && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                isCsDoneAlert
                                  ? 'bg-[#10B981] text-white shadow-xs animate-pulse'
                                  : isCsRequestAlert
                                  ? 'bg-[#F59E0B] text-[#0F172A] shadow-xs animate-pulse'
                                  : 'bg-white/20'
                              }`}
                            >
                              {isCsDoneAlert
                                ? `${badgeCount} DONE`
                                : isCsRequestAlert
                                ? `${badgeCount} REQ`
                                : badgeCount}
                            </span>
                          )}
                          {isActive && <span className="h-1.5 w-1.5 rounded-sm bg-current" />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Settings & Facility Info */}
        {(canViewPage('admin-center') || canViewPage('app-settings')) && (
          <div className="p-2.5 shrink-0 border-t border-current/15 space-y-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onOpenSettings}
              title={isCollapsed ? 'Settings & Backup' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 ${
                isMobileDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'py-2 text-[13px]'
              } font-medium opacity-85 hover:opacity-100 hover:bg-black/10 transition-colors whitespace-nowrap`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span>Settings & Backup</span>}
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {/* Desktop Collapsible Sidebar (lg+) */}
      <aside
        style={{
          backgroundColor: 'var(--erp-sidebar-bg)',
          borderColor: 'var(--erp-sidebar-border)',
          color: 'var(--erp-sidebar-text)',
        }}
        className={`no-print hidden lg:flex shrink-0 flex-col justify-between h-screen sticky top-0 transition-[width] duration-200 border-r ${
          collapsed ? 'w-16' : 'w-[240px]'
        }`}
      >
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile & Tablet Off-Canvas Drawer (< lg) */}
      <div
        className={`no-print fixed inset-0 z-50 lg:hidden transition-opacity duration-200 ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!mobileOpen}
      >
        <div
          className="fixed inset-0 bg-slate-900/55 backdrop-blur-[1px]"
          onClick={onCloseMobile}
        />
        <aside
          style={{
            backgroundColor: 'var(--erp-sidebar-bg)',
            borderColor: 'var(--erp-sidebar-border)',
            color: 'var(--erp-sidebar-text)',
          }}
          className={`fixed inset-y-0 left-0 z-10 w-[272px] max-w-[85vw] h-[100dvh] flex flex-col justify-between border-r shadow-2xl transform transition-transform duration-200 ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarInner(true)}
        </aside>
      </div>
    </>
  );
};
