import React from 'react';
import {
  Calculator,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutDashboard,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { ModuleKey } from '../../types/erp';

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
      { key: 'master-data', label: 'Master Data Hub', shortCode: '03', icon: Database },
      { key: 'artwork', label: 'Product Master', shortCode: '04', icon: Layers },
      { key: 'pricebook', label: 'Supplier Price Book', shortCode: '05', icon: Calculator },
    ],
  },
  {
    group: 'Sales & Procurement',
    items: [
      { key: 'customer-pi', label: 'Proforma Invoices', shortCode: '06', icon: FileText },
      { key: 'po-issue', label: 'PO Issue', shortCode: '07', icon: ClipboardList },
    ],
  },
  {
    group: 'Store & Dispatch',
    items: [
      { key: 'goods-inventory', label: 'Goods Inventory', shortCode: '10', icon: PackageCheck },
      { key: 'delivery-challan', label: 'Challan & Dispatch', shortCode: '13', icon: Truck },
      { key: 'delivery-report', label: 'Delivery Report', shortCode: '13.1', icon: FileSpreadsheet },
      { key: 'admin-center', label: 'Admin & Import', shortCode: '15', icon: ShieldCheck },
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
  pendingReceiptsCount?: number;
  alertsCount: number;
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
  pendingReceiptsCount = 0,
  alertsCount,
}) => {
  const renderSidebarInner = (isMobileDrawer: boolean) => {
    const isCollapsed = isMobileDrawer ? false : collapsed;
    return (
      <>
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Block */}
          <div className="h-14 shrink-0 flex items-center justify-between px-3.5 border-b border-white/15">
            {!isCollapsed ? (
              <div className="min-w-0">
                <p className="text-sm font-bold tracking-tight text-white truncate">
                  Mainetti TLA
                </p>
                <p className="text-[10px] font-medium text-white/75 truncate">
                  Bangladesh Ops ERP
                </p>
              </div>
            ) : (
              <span className="mx-auto text-sm font-bold tracking-tight">MT</span>
            )}
            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              !isCollapsed && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title="Hide menu"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-white/85 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                  <span>Hide menu</span>
                </button>
              )
            )}
          </div>

          {!isMobileDrawer && isCollapsed && (
            <div className="p-2 shrink-0 flex justify-center border-b border-white/15">
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Show menu"
                className="p-2 rounded-lg text-white/85 hover:bg-white/10 hover:text-white transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto p-2.5 space-y-3">
            {NAV_GROUPS.map((grp) => (
              <div key={grp.group} className="space-y-0.5">
                {!isCollapsed && (
                  <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-white/55">
                    {grp.group}
                  </p>
                )}
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.key;
                  const badgeCount =
                    item.key === 'supplier-bills'
                      ? pendingBillsCount
                      : item.key === 'goods-inventory'
                      ? pendingReceiptsCount
                      : item.key === 'pi-traceability'
                      ? alertsCount
                      : 0;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onSelectModule(item.key)}
                      title={isCollapsed ? item.label : undefined}
                      className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 ${
                        isMobileDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'py-2 text-[13px]'
                      } text-left font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#B32841] text-white shadow-sm'
                          : 'text-white/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        {!isCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!isCollapsed && (
                        <span className="flex items-center gap-1.5 shrink-0">
                          {badgeCount > 0 && (
                            <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-white/20 text-white tabular-nums">
                              {badgeCount}
                            </span>
                          )}
                          {isActive && <span className="h-2 w-2 rounded-full bg-white" />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Settings & Facility Info */}
        <div className="p-2.5 shrink-0 border-t border-white/15 space-y-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onOpenSettings}
            title={isCollapsed ? 'Settings & Backup' : undefined}
            className={`w-full flex items-center gap-2.5 rounded-lg px-3 ${
              isMobileDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'py-2 text-[13px]'
            } font-medium text-white/85 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span>Settings & Backup</span>}
          </button>
        </div>
      </>
    );
  };

  return (
    <>
      {/* Desktop Collapsible Sidebar (lg+) */}
      <aside
        className={`no-print hidden lg:flex shrink-0 bg-[#9E1B32] text-white flex-col justify-between h-screen sticky top-0 transition-[width] duration-200 border-r border-[#7D1527] ${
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
          className={`fixed inset-y-0 left-0 z-10 w-[272px] max-w-[85vw] h-[100dvh] bg-[#9E1B32] text-white flex flex-col justify-between border-r border-[#7D1527] shadow-2xl transform transition-transform duration-200 ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarInner(true)}
        </aside>
      </div>
    </>
  );
};
