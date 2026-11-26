import React, { useEffect, useState } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { ToastContainer } from './components/ui/ToastContainer';
import { ArrangeUiProvider } from './context/ArrangeUiContext';
import { ErpProvider, useErp } from './context/ErpContext';
import { AdminCenterView } from './modules/AdminCenterView';
import { ArtworkMasterView } from './modules/ArtworkMasterView';
import { CustomerInvoicesView } from './modules/CustomerInvoicesView';
import { CustomerPIView } from './modules/CustomerPIView';
import { DashboardView } from './modules/DashboardView';
import { DeliveryChallanView } from './modules/DeliveryChallanView';
import { DeliveryReportView } from './modules/DeliveryReportView';
import { GoodsInventoryView } from './modules/GoodsInventoryView';
import { GrnStockView } from './modules/GrnStockView';
import { MasterDataView } from './modules/MasterDataView';
import { POIssueView } from './modules/POIssueView';
import { PiTraceabilityView } from './modules/PiTraceabilityView';
import { PriceBookView } from './modules/PriceBookView';
import { PurchaseReqView } from './modules/PurchaseReqView';
import { ReportsCenterView } from './modules/ReportsCenterView';
import { SettingsModal } from './modules/SettingsModal';
import { SupplierBillsView } from './modules/SupplierBillsView';
import { SupplierPaymentsView } from './modules/SupplierPaymentsView';
import { SupplierPOView } from './modules/SupplierPOView';
import { ModuleKey } from './types/erp';

const ErpShell: React.FC = () => {
  const { state, notifications } = useErp();
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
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

  const handleSelectModule = (key: ModuleKey) => {
    setActiveModule(key);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const pendingBillsCount = state.supplierBills.filter((b) => b.stage !== 'Paid').length;
  const pendingReceiptsCount = state.supplierPOs.filter(
    (po) =>
      po.status !== 'Cancelled' &&
      po.status !== 'Draft' &&
      po.status !== 'GRN Completed' &&
      po.status !== 'Closed'
  ).length;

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
          pendingReceiptsCount={pendingReceiptsCount}
          alertsCount={notifications.length}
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
            <div className="w-full min-w-0">
              {activeModule === 'dashboard' && <DashboardView onNavigate={handleSelectModule} />}
              {activeModule === 'pi-traceability' && (
                <PiTraceabilityView onNavigate={handleSelectModule} />
              )}
              {activeModule === 'master-data' && <MasterDataView />}
              {activeModule === 'artwork' && <ArtworkMasterView />}
              {activeModule === 'pricebook' && <PriceBookView />}
              {activeModule === 'customer-pi' && <CustomerPIView />}
              {activeModule === 'po-issue' && <POIssueView />}
              {activeModule === 'purchase-req' && (
                <PurchaseReqView onNavigate={handleSelectModule} />
              )}
              {activeModule === 'supplier-po' && <SupplierPOView />}
              {activeModule === 'goods-inventory' && <GoodsInventoryView />}
              {activeModule === 'grn-stock' && <GrnStockView />}
              {activeModule === 'supplier-bills' && <SupplierBillsView />}
              {activeModule === 'supplier-payments' && <SupplierPaymentsView />}
              {activeModule === 'customer-invoices' && <CustomerInvoicesView />}
              {activeModule === 'delivery-challan' && <DeliveryChallanView />}
              {activeModule === 'delivery-report' && <DeliveryReportView />}
              {activeModule === 'reports' && <ReportsCenterView />}
              {activeModule === 'admin-center' && <AdminCenterView />}
            </div>
          </main>
        </div>

        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <ToastContainer />
      </div>
    </ArrangeUiProvider>
  );
};

export default function App() {
  return (
    <ErpProvider>
      <ErpShell />
    </ErpProvider>
  );
}
