import React, { useEffect, useState } from 'react';
import { Eye, Lock } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { LoginPage } from './components/auth/LoginPage';
import { SqlConnectionGate } from './components/ui/SqlConnectionGate';
import { ToastContainer } from './components/ui/ToastContainer';
import { ArrangeUiProvider } from './context/ArrangeUiContext';
import { ErpProvider, useErp } from './context/ErpContext';
import { AdminCenterView } from './modules/AdminCenterView';
import { AppSettingsView } from './modules/AppSettingsView';
import { ArtworkMasterView } from './modules/ArtworkMasterView';
import { ChallanStatusView } from './modules/ChallanStatusView';
import { CustomerInvoicesView } from './modules/CustomerInvoicesView';
import { CustomerPIView } from './modules/CustomerPIView';
import { DashboardView } from './modules/DashboardView';
import { DeliveryChallanView } from './modules/DeliveryChallanView';
import { DeliveryReportView } from './modules/DeliveryReportView';
import { GoodsInventoryView } from './modules/GoodsInventoryView';
import { GrnStockView } from './modules/GrnStockView';
import { MasterDataView } from './modules/MasterDataView';
import { OrderAnalysisView } from './modules/OrderAnalysisView';
import { PendingPOOrdersView } from './modules/PendingPOOrdersView';
import { POIssueView } from './modules/POIssueView';
import { PiTraceabilityView } from './modules/PiTraceabilityView';
import { PriceBookView } from './modules/PriceBookView';
import { PurchaseReqView } from './modules/PurchaseReqView';
import { ReportsCenterView } from './modules/ReportsCenterView';
import { SettingsModal } from './modules/SettingsModal';
import { StockReportView } from './modules/StockReportView';
import { SupplierBillsView } from './modules/SupplierBillsView';
import { SupplierPaymentsView } from './modules/SupplierPaymentsView';
import { SupplierPOView } from './modules/SupplierPOView';
import { SuperAdminView } from './modules/SuperAdminView';
import { getPiLinesRemainingBalance } from './services/erpEngine';
import { ModuleKey } from './types/erp';
import { validateMandatoryDomFields } from './utils/fieldConfig';
import { getFirstAccessibleModule } from './utils/userAccessControl';

const READ_ONLY_BLOCKED_LABEL_RE =
  /\b(save|create|add\b|new\b|edit|update|delete|remove|void|cancel|issue\b|post\b|finalize|approve|reject|submit|import|upload|restore|reset|confirm|mark\s+completed|request\s+po|request\s+dispatch|follow-up|record\b|receive\b|pay\b|reverse)\b/i;

const READ_ONLY_SAFE_LABEL_RE =
  /\b(view|preview|print|pdf|export|csv|excel|download|close|hide|show|filter|clear|search|360|inspect|history|go\s+to|open\s+pi|seen|details|back|next|prev)\b/i;

const ErpShell: React.FC = () => {
  const {
    state,
    currentUser,
    isAuthenticated,
    notifications,
    approvalRequests,
    canViewPage,
    getPageAccess,
    setActiveModuleForPermissions,
    notify,
  } = useErp();
  const isSuperAdmin = currentUser.role === 'Super Admin';
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [pendingPoTargetPiId, setPendingPoTargetPiId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileNavOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    setActiveModuleForPermissions(activeModule);
  }, [activeModule, setActiveModuleForPermissions]);

  useEffect(() => {
    if ((!isSuperAdmin && activeModule === 'super-admin') || !canViewPage(activeModule)) {
      const fallback = getFirstAccessibleModule(currentUser);
      if (fallback !== activeModule) {
        setActiveModule(fallback);
      }
    }
  }, [isSuperAdmin, activeModule, canViewPage, currentUser]);

  const handleSelectModule = (key: ModuleKey) => {
    if ((key === 'super-admin' && !isSuperAdmin) || !canViewPage(key)) {
      notify('Access denied: You do not have permission to open this page.', 'error');
      setMobileNavOpen(false);
      return;
    }
    setActiveModule(key);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const activePageAccess = getPageAccess(activeModule);
  const isActivePageReadOnly = activePageAccess === 'read';
  const hasAnyPageAccess = canViewPage(activeModule);

  const handleReadOnlySubmitCapture = (e: React.FormEvent) => {
    if (isActivePageReadOnly) {
      e.preventDefault();
      e.stopPropagation();
      notify('Read-Only Access: You cannot save or submit changes on this page.', 'warning');
      return;
    }
    const targetForm = (e.target as HTMLElement | null)?.closest('form') as HTMLElement | null;
    const missingFieldLabel = validateMandatoryDomFields(targetForm || (e.currentTarget as HTMLElement));
    if (missingFieldLabel) {
      e.preventDefault();
      e.stopPropagation();
      notify(`"${missingFieldLabel}" is mandatory (*). Please enter a value before saving.`, 'error');
    }
  };

  const handleReadOnlyClickCapture = (e: React.MouseEvent) => {
    if (!isActivePageReadOnly) return;
    const target = e.target as HTMLElement | null;
    const btn = target?.closest('button');
    if (!btn) return;
    const label = `${btn.textContent || ''} ${btn.getAttribute('title') || ''} ${
      btn.getAttribute('aria-label') || ''
    }`.trim();
    if (!label) return;
    if (READ_ONLY_SAFE_LABEL_RE.test(label) && !READ_ONLY_BLOCKED_LABEL_RE.test(label)) {
      return;
    }
    if (READ_ONLY_BLOCKED_LABEL_RE.test(label) || btn.getAttribute('type') === 'submit') {
      e.preventDefault();
      e.stopPropagation();
      notify('Read-Only Access: Editing or creating records is disabled on this page.', 'warning');
    }
  };

  const pendingBillsCount = state.supplierBills.filter((b) => b.stage !== 'Paid').length;
  const pendingPoOrdersCount = state.customerPIs.filter((pi) => {
    if (pi.status === 'Completed') return false;
    const coverage = getPiLinesRemainingBalance(pi, state.supplierPOs);
    const totalPiQty = coverage.reduce((s, c) => s + c.piQty, 0);
    const remainingQty = coverage.reduce((s, c) => s + c.remainingQty, 0);
    return totalPiQty === 0 || remainingQty > 0;
  }).length;
  const pendingReceiptsCount = state.supplierPOs.filter(
    (po) =>
      po.status !== 'Cancelled' &&
      po.status !== 'Draft' &&
      po.status !== 'GRN Completed' &&
      po.status !== 'Closed'
  ).length;

  const pendingChallanReceivingCount = state.deliveryChallans.filter(
    (c) =>
      c.podStatus !== 'Draft' &&
      c.podStatus !== 'Delivered (POD Confirmed)' &&
      c.podStatus !== 'Returned'
  ).length;

  const pendingApprovalsCount = approvalRequests.filter((r) => r.status === 'Pending').length;

  if (!isAuthenticated) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  return (
    <ArrangeUiProvider activeModule={activeModule}>
      <div className="min-h-[100dvh] w-full max-w-full flex bg-[#FAFAFA] text-[#0F172A]">
        <Sidebar
          activeModule={activeModule}
          onSelectModule={handleSelectModule}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          onOpenSettings={() => {
            setMobileNavOpen(false);
            setSettingsOpen(true);
          }}
          pendingBillsCount={pendingBillsCount}
          pendingPoOrdersCount={pendingPoOrdersCount}
          pendingReceiptsCount={pendingReceiptsCount}
          pendingChallanReceivingCount={pendingChallanReceivingCount}
          pendingApprovalsCount={pendingApprovalsCount}
          alertsCount={notifications.length}
          isSuperAdmin={isSuperAdmin}
        />

        <div className="flex-1 min-w-0 w-full flex flex-col">
          <TopHeader
            activeModule={activeModule}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onOpenMobileMenu={() => setMobileNavOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onNavigate={handleSelectModule}
          />

          <main className="flex-1 min-w-0 w-full px-2.5 pt-2 pb-5 sm:px-3 lg:px-4 lg:pt-2 lg:pb-5 overflow-x-clip">
            {!hasAnyPageAccess ? (
              <div className="max-w-lg mx-auto my-12 rounded-2xl border border-[#FECACA] bg-white p-6 text-center shadow-xs space-y-2.5">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                  <Lock className="h-6 w-6" />
                </div>
                <h2 className="text-base font-bold text-[#0F172A]">No Page Access Assigned</h2>
                <p className="text-xs text-[#64748B]">
                  Your account (<strong>{currentUser.fullName}</strong>) currently has no permitted
                  pages. Please contact your ERP Administrator to enable page permissions.
                </p>
              </div>
            ) : (
              <div
                className="w-full min-w-0"
                onSubmitCapture={handleReadOnlySubmitCapture}
                onClickCapture={handleReadOnlyClickCapture}
              >
                {isActivePageReadOnly && (
                  <div className="no-print mb-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E3A8A]">
                    <div className="flex items-center gap-2">
                      <Eye className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                      <span>
                        <strong>Read-Only Mode:</strong> You can view, search, print, and export on
                        this page. Creating, editing, or deleting is restricted by Admin.
                      </span>
                    </div>
                    <span className="rounded bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                      Read Permission Only
                    </span>
                  </div>
                )}

                {activeModule === 'dashboard' && <DashboardView onNavigate={handleSelectModule} />}
                {activeModule === 'pi-traceability' && (
                  <PiTraceabilityView onNavigate={handleSelectModule} />
                )}
                {activeModule === 'master-data' && <MasterDataView />}
                {activeModule === 'artwork' && <ArtworkMasterView />}
                {activeModule === 'pricebook' && <PriceBookView />}
                {activeModule === 'customer-pi' && <CustomerPIView />}
                {activeModule === 'order-analysis' && (
                  <OrderAnalysisView onOpenPiPage={() => handleSelectModule('customer-pi')} />
                )}
                {activeModule === 'pending-po-orders' && (
                  <PendingPOOrdersView
                    onNavigate={handleSelectModule}
                    onIssuePoForPi={(piId) => {
                      setPendingPoTargetPiId(piId);
                      handleSelectModule('po-issue');
                    }}
                  />
                )}
                {activeModule === 'po-issue' && (
                  <POIssueView
                    initialPiId={pendingPoTargetPiId}
                    onClearInitialPiId={() => setPendingPoTargetPiId(null)}
                  />
                )}
                {activeModule === 'purchase-req' && (
                  <PurchaseReqView onNavigate={handleSelectModule} />
                )}
                {activeModule === 'supplier-po' && <SupplierPOView />}
                {activeModule === 'goods-inventory' && <GoodsInventoryView />}
                {activeModule === 'stock-report' && (
                  <StockReportView onNavigate={handleSelectModule} />
                )}
                {activeModule === 'grn-stock' && <GrnStockView />}
                {activeModule === 'supplier-bills' && <SupplierBillsView />}
                {activeModule === 'supplier-payments' && <SupplierPaymentsView />}
                {activeModule === 'customer-invoices' && <CustomerInvoicesView />}
                {activeModule === 'delivery-challan' && <DeliveryChallanView />}
                {activeModule === 'delivery-report' && <DeliveryReportView />}
                {activeModule === 'challan-status' && (
                  <ChallanStatusView onNavigate={handleSelectModule} />
                )}
                {activeModule === 'reports' && <ReportsCenterView />}
                {activeModule === 'super-admin' && isSuperAdmin && <SuperAdminView />}
                {activeModule === 'admin-center' && <AdminCenterView />}
                {activeModule === 'app-settings' && <AppSettingsView />}
              </div>
            )}
          </main>
        </div>

        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onOpenFullAppSettings={() => {
            setSettingsOpen(false);
            handleSelectModule('app-settings');
          }}
        />
        <ToastContainer />
      </div>
    </ArrangeUiProvider>
  );
};

export default function App() {
  return (
    <ErpProvider>
      <SqlConnectionGate>
        <ErpShell />
      </SqlConnectionGate>
    </ErpProvider>
  );
}
