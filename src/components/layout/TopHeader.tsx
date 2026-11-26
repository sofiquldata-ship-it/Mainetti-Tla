import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Database,
  Info,
  Menu,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { ModuleKey } from '../../types/erp';
import { NAV_ITEMS } from './Sidebar';

interface TopHeaderProps {
  activeModule: ModuleKey;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onOpenMobileMenu: () => void;
  onOpenSettings: () => void;
  onNavigate: (module: ModuleKey) => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeModule,
  sidebarCollapsed,
  onExpandSidebar,
  onOpenMobileMenu,
  onOpenSettings,
  onNavigate,
}) => {
  const { notifications } = useErp();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  const current = NAV_ITEMS.find((n) => n.key === activeModule) || NAV_ITEMS[0];

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const criticalCount = notifications.filter((n) => n.severity === 'critical').length;

  return (
    <header className="no-print h-14 shrink-0 bg-white border-b border-[#E5E7EB] px-2.5 sm:px-5 flex items-center justify-between gap-2 sticky top-0 z-30">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {/* Mobile & Tablet Drawer Trigger (< lg) */}
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#9E1B32] hover:bg-[#FFF1F2] transition-colors"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Desktop Sidebar Expand Trigger (lg+) */}
        {sidebarCollapsed && (
          <button
            type="button"
            onClick={onExpandSidebar}
            className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" />
            <span>Menu</span>
          </button>
        )}

        <div className="min-w-0">
          <span className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-[#9E1B32] block leading-none mb-0.5 truncate">
            Mainetti TLA ERP
          </span>
          <span className="text-sm sm:text-xs font-semibold text-[#0F172A] truncate block">
            {current.label}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Notification Bell & Popover */}
        <div ref={bellRef} className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((o) => !o)}
            title="Live ERP Exception Alerts"
            aria-label="Live ERP Exception Alerts"
            className="relative inline-flex h-10 w-10 sm:h-auto sm:w-auto items-center justify-center rounded-lg border border-[#CBD5E1] bg-white sm:p-1.5 text-[#334155] hover:bg-[#F1F5F9] transition-colors"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span
                className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums ${
                  criticalCount > 0 ? 'bg-[#EF4444]' : 'bg-[#F59E0B]'
                }`}
              >
                {notifications.length}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="fixed inset-x-2.5 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[360px] max-h-[72dvh] sm:max-h-[420px] flex flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0F172A] truncate">
                    Operational Exception Alerts ({notifications.length})
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    Tap any alert to open its module
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('pi-traceability');
                    setAlertsOpen(false);
                  }}
                  className="text-[11px] font-semibold text-[#9E1B32] hover:underline whitespace-nowrap shrink-0"
                >
                  View All
                </button>
              </div>
              <div className="overflow-y-auto divide-y divide-[#F1F5F9]">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    No active procurement, store, finance, or delivery exceptions.
                  </div>
                ) : (
                  notifications.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => {
                        onNavigate(al.targetModule);
                        setAlertsOpen(false);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] transition-colors flex items-start gap-2.5"
                    >
                      {al.severity === 'critical' ? (
                        <ShieldAlert className="h-4 w-4 text-[#EF4444] shrink-0 mt-0.5" />
                      ) : al.severity === 'warning' ? (
                        <AlertTriangle className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" />
                      ) : (
                        <Info className="h-4 w-4 text-[#6366F1] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] truncate">
                            {al.category}
                          </span>
                          <span className="text-[10px] font-mono-tabular text-[#9E1B32] font-semibold shrink-0">
                            {al.refNo}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-[#0F172A] mt-0.5 truncate">
                          {al.title}
                        </p>
                        <p className="text-[11px] text-[#475569] mt-0.5 line-clamp-2">
                          {al.description}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings & Backup"
          aria-label="Settings and Backup"
          className="inline-flex h-10 sm:h-auto items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
        >
          <Database className="h-3.5 w-3.5 text-[#9E1B32]" />
          <span className="hidden sm:inline">Backup / Excel</span>
          <Settings className="h-3.5 w-3.5 text-[#64748B]" />
        </button>
      </div>
    </header>
  );
};
