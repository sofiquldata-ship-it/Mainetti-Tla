import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Menu,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { useArrangeUiContext } from '../../context/ArrangeUiContext';
import { useErp } from '../../context/ErpContext';
import { ModuleKey } from '../../types/erp';
import { isAdminRole } from '../../utils/fieldConfig';
import { Modal } from '../ui/Modal';
import { MAINETTI_COMPANY_LOGO_PATH } from '../../utils/companyLogo';
import {
  CsRequesterNotification,
  loadCsRequesterNotifications,
  markAllCsRequesterNotificationsRead,
  markCsRequesterNotificationRead,
} from '../../utils/csRequestsStore';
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
  const {
    state,
    currentUser,
    notifications,
    canViewPage,
    authenticateAndSwitchUser,
    logout,
    notify,
  } = useErp();
  const { fieldRulesMode, setFieldRulesMode } = useArrangeUiContext();
  const isAdminUser = isAdminRole(currentUser);
  const activeLogoUri = state.settings.companyLogoDataUri || MAINETTI_COMPANY_LOGO_PATH;
  const [alertsOpen, setAlertsOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAdminUser && fieldRulesMode) {
      setFieldRulesMode(false);
    }
  }, [isAdminUser, fieldRulesMode, setFieldRulesMode]);

  // User Sign-In / Switch Account Modal state
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  const selectedLoginCandidate = state.users.find(
    (u) =>
      u.email.trim().toLowerCase() === loginIdentifier.trim().toLowerCase() ||
      (u.username && u.username.trim().toLowerCase() === loginIdentifier.trim().toLowerCase())
  );

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const res = await authenticateAndSwitchUser(loginIdentifier, loginPassword);
      if (!res.ok) {
        setLoginError(res.error || 'Sign in failed.');
        return;
      }
      notify(`Signed in as ${res.user?.fullName} (${res.user?.role}).`, 'success');
      setLoginPassword('');
      setLoginModalOpen(false);
    } finally {
      setLoginBusy(false);
    }
  };

  const [csNotifs, setCsNotifs] = useState<CsRequesterNotification[]>(() =>
    loadCsRequesterNotifications().filter((n) => !n.read)
  );

  useEffect(() => {
    const sync = () =>
      setCsNotifs(loadCsRequesterNotifications().filter((n) => !n.read));
    window.addEventListener('erp-cs-requests-updated', sync);
    return () => window.removeEventListener('erp-cs-requests-updated', sync);
  }, []);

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
  const totalBellCount = notifications.length + csNotifs.length;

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

        <div className="flex items-center gap-2 min-w-0">
          <img
            src={activeLogoUri}
            alt={state.settings.companyName}
            className="lg:hidden h-7 w-auto max-w-[92px] object-contain shrink-0 select-none"
          />
          <div className="min-w-0">
            <span className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-[#9E1B32] block leading-none mb-0.5 truncate">
              {state.settings.companyName}
            </span>
            <span className="text-sm sm:text-xs font-semibold text-[#0F172A] truncate block">
              {current.label}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Notification Bell & Popover */}
        <div ref={bellRef} className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((o) => !o)}
            title="Live ERP Notifications & CS Request Updates"
            aria-label="Live ERP Notifications & CS Request Updates"
            className="relative inline-flex h-10 w-10 sm:h-auto sm:w-auto items-center justify-center rounded-lg border border-[#CBD5E1] bg-white sm:p-1.5 text-[#334155] hover:bg-[#F1F5F9] transition-colors"
          >
            <Bell className="h-4 w-4" />
            {totalBellCount > 0 && (
              <span
                className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums ${
                  csNotifs.length > 0
                    ? 'bg-[#059669]'
                    : criticalCount > 0
                    ? 'bg-[#EF4444]'
                    : 'bg-[#F59E0B]'
                }`}
              >
                {totalBellCount}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="fixed inset-x-2.5 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[375px] max-h-[72dvh] sm:max-h-[450px] flex flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0F172A] truncate">
                    Notifications ({totalBellCount})
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {csNotifs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllCsRequesterNotificationsRead()}
                      className="text-[11px] font-semibold text-[#059669] hover:underline whitespace-nowrap"
                    >
                      Mark CS Done Seen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('pi-traceability');
                      setAlertsOpen(false);
                    }}
                    className="text-[11px] font-semibold text-[#9E1B32] hover:underline whitespace-nowrap"
                  >
                    View All
                  </button>
                </div>
              </div>
              <div className="overflow-y-auto divide-y divide-[#F1F5F9]">
                {/* Unread CS Requester Completion Notifications (Final Challan Saved / PO Issued) */}
                {csNotifs.map((cn) => (
                  <button
                    key={cn.id}
                    type="button"
                    onClick={() => {
                      markCsRequesterNotificationRead(cn.id);
                      onNavigate('order-analysis');
                      setAlertsOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 bg-[#ECFDF5]/60 hover:bg-[#ECFDF5] transition-colors flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#047857] truncate">
                          {cn.requestType === 'DISPATCH_REQUEST'
                            ? 'Final Challan Saved'
                            : 'Supplier PO Issued'}
                        </span>
                        <span className="text-[10px] font-mono-tabular text-[#047857] font-bold shrink-0">
                          {cn.docNo}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#0F172A] mt-0.5 truncate">
                        Notify: {cn.requestedBy} ({cn.piNumber})
                      </p>
                      <p className="text-[11px] text-[#334155] mt-0.5 line-clamp-2">
                        {cn.message}
                      </p>
                    </div>
                  </button>
                ))}

                {totalBellCount === 0 ? (
                  <div className="p-6 text-center text-xs text-[#64748B]">
                    No active notifications or exceptions.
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

        {/* Active User Pill & Password Sign-In / Switcher */}
        <button
          type="button"
          onClick={() => {
            setLoginIdentifier(currentUser.username || currentUser.email);
            setLoginPassword('');
            setLoginError(null);
            setShowLoginPw(false);
            setLoginModalOpen(true);
          }}
          title={`Signed in as ${currentUser.fullName} (${currentUser.role}) — Click to switch account or sign in`}
          className="inline-flex h-10 sm:h-auto items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-left hover:bg-[#F1F5F9] transition-colors cursor-pointer"
        >
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#9E1B32] text-[10px] font-bold text-white shrink-0">
            {currentUser.fullName
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <span className="hidden md:flex flex-col leading-tight max-w-[135px]">
            <span className="text-[11px] font-bold text-[#0F172A] truncate">
              {currentUser.fullName}
            </span>
            <span className="text-[9.5px] font-medium text-[#64748B] truncate">
              {currentUser.role}
            </span>
          </span>
          <LogIn className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
        </button>

        {/* Log Out to Full-Screen Login Page */}
        <button
          type="button"
          onClick={() => {
            logout();
            notify('Signed out. Please enter User ID & Password to sign in.', 'info');
          }}
          title="Log Out & Lock ERP (Open Login Page)"
          aria-label="Log Out"
          className="inline-flex h-10 sm:h-auto items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-bold text-[#DC2626] hover:bg-[#FEE2E2] transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden xl:inline">Log Out</span>
        </button>

        {isAdminUser && (
          <button
            type="button"
            onClick={() => setFieldRulesMode((v) => !v)}
            title="Admin Only: Hide, Lock, or Mark Entry Fields Mandatory (*)"
            aria-label="Toggle Admin Field Rules"
            className={`inline-flex h-10 sm:h-auto items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              fieldRulesMode
                ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] ring-2 ring-[#3B82F6]/25'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
          >
            <Lock className={`h-3.5 w-3.5 ${fieldRulesMode ? 'text-[#1D4ED8]' : 'text-[#9E1B32]'}`} />
            <span className="hidden md:inline">
              {fieldRulesMode ? 'Done Field Rules' : 'Field Rules'}
            </span>
          </button>
        )}

        {canViewPage('app-settings') && (
          <button
            type="button"
            onClick={() => onNavigate('app-settings')}
            title="App Settings"
            aria-label="App Settings"
            className={`inline-flex h-10 sm:h-auto items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeModule === 'app-settings'
                ? 'border-[#9E1B32] bg-[#F9EBEE] text-[#9E1B32]'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#9E1B32]" />
            <span className="hidden md:inline">App Settings</span>
          </button>
        )}

        {(canViewPage('admin-center') || canViewPage('app-settings')) && (
          <button
            type="button"
            onClick={onOpenSettings}
            title="Quick Backup & Excel Import"
            aria-label="Quick Backup and Excel Import"
            className="inline-flex h-10 sm:h-auto items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
          >
            <Database className="h-3.5 w-3.5 text-[#9E1B32]" />
            <span className="hidden sm:inline">Backup / Excel</span>
            <Settings className="h-3.5 w-3.5 text-[#64748B]" />
          </button>
        )}
      </div>

      {/* User Sign In / Account Switch Modal */}
      <Modal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        title="Sign In / Switch ERP User Account"
        subtitle="Sign in with a user's username or email and password to test or use their assigned page permissions."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSignInSubmit} className="space-y-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <UserCheck className="h-4 w-4 text-[#059669] shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">Current Session</p>
                <p className="font-bold text-[#0F172A] truncate">
                  {currentUser.fullName}{' '}
                  <span className="font-normal text-[#64748B]">({currentUser.role})</span>
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
                Username or Email *
              </label>
              <input
                type="text"
                autoFocus
                value={loginIdentifier}
                onChange={(e) => {
                  setLoginIdentifier(e.target.value);
                  setLoginError(null);
                }}
                placeholder="e.g. sofiquldata@gmail.com or username"
                className="w-full h-9 px-3 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/25 focus:border-[#9E1B32]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                  Password{' '}
                  {selectedLoginCandidate?.role === 'Super Admin' &&
                  !selectedLoginCandidate?.passwordHash
                    ? '(Open for Admin)'
                    : '*'}
                </label>
                {selectedLoginCandidate && (
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                      selectedLoginCandidate.passwordHash
                        ? 'text-[#059669]'
                        : selectedLoginCandidate.role === 'Super Admin'
                        ? 'text-[#D97706]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    <Lock className="h-3 w-3" />
                    {selectedLoginCandidate.passwordHash
                      ? 'Password Required'
                      : selectedLoginCandidate.role === 'Super Admin'
                      ? 'Admin Open Mode'
                      : 'No Password Set (Blocked)'}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showLoginPw ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder={
                    selectedLoginCandidate?.role === 'Super Admin' &&
                    !selectedLoginCandidate?.passwordHash
                      ? 'Admin Open Mode — leave blank or enter password'
                      : 'Enter user password...'
                  }
                  className="w-full h-9 pl-3 pr-9 text-xs rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#9E1B32]/25 focus:border-[#9E1B32]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                  tabIndex={-1}
                >
                  {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626]">
                {loginError}
              </div>
            )}
          </div>

          {/* Quick Select Account List (populates identifier only — password still verified if set) */}
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              Select an ERP Account
            </p>
            <div className="max-h-[160px] overflow-y-auto divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
              {state.users
                .filter((u) => u.status === 'Active')
                .map((u) => {
                  const isPicked =
                    (u.username || u.email).toLowerCase() === loginIdentifier.trim().toLowerCase() ||
                    u.email.toLowerCase() === loginIdentifier.trim().toLowerCase();
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setLoginIdentifier(u.username || u.email);
                        setLoginPassword('');
                        setLoginError(null);
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isPicked ? 'bg-[#FFF1F2] text-[#9E1B32]' : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#0F172A] truncate">
                          {u.fullName}
                          {u.id === currentUser.id && (
                            <span className="ml-1.5 text-[10px] font-bold text-[#059669]">
                              (Active)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {u.username ? `@${u.username} · ` : ''}
                          {u.email} · {u.role}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          u.passwordHash
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : u.role === 'Super Admin'
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'bg-[#FEF2F2] text-[#DC2626]'
                        }`}
                      >
                        <KeyRound className="h-3 w-3" />
                        {u.passwordHash
                          ? 'PW Set'
                          : u.role === 'Super Admin'
                          ? 'Admin Open'
                          : 'Set PW Req'}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => {
                setLoginModalOpen(false);
                logout();
                notify('Locked ERP and opened the Login Page.', 'info');
              }}
              className="h-9 px-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs font-bold text-[#DC2626] hover:bg-[#FEE2E2] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Log Out to Login Page</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loginBusy}
                className="h-9 px-4 rounded-lg bg-[#9E1B32] text-white text-xs font-bold hover:bg-[#7D1527] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{loginBusy ? 'Verifying...' : 'Sign In'}</span>
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </header>
  );
};
