import React, { Suspense, lazy, useState } from 'react';
import { ErpProvider, useErp } from './context/ErpContext';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const QuotationsPage = lazy(() => import('./pages/QuotationsPage').then((m) => ({ default: m.QuotationsPage })));
const JobsPage = lazy(() => import('./pages/JobsPage').then((m) => ({ default: m.JobsPage })));
const ProductionPage = lazy(() => import('./pages/ProductionPage').then((m) => ({ default: m.ProductionPage })));
const MachinesPage = lazy(() => import('./pages/MachinesPage').then((m) => ({ default: m.MachinesPage })));
const MaterialRequestsPage = lazy(() => import('./pages/MaterialRequestsPage').then((m) => ({ default: m.MaterialRequestsPage })));
const MaterialsPage = lazy(() => import('./pages/MaterialsPage').then((m) => ({ default: m.MaterialsPage })));
const ProcurementPage = lazy(() => import('./pages/ProcurementPage').then((m) => ({ default: m.ProcurementPage })));
const ToolingPage = lazy(() => import('./pages/ToolingPage').then((m) => ({ default: m.ToolingPage })));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const BillingPage = lazy(() => import('./pages/BillingPage').then((m) => ({ default: m.BillingPage })));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage })));
const DispatchPage = lazy(() => import('./pages/DispatchPage').then((m) => ({ default: m.DispatchPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));

function ErpRouter() {
  const { activePage, setActivePage, isAuthenticated, canAccess } = useErp();
  const [preselectedCustomerId, setPreselectedCustomerId] = useState(null);
  const [quoteLaunchMode, setQuoteLaunchMode] = useState(null); // 'manual' | 'excel' | null
  const [billingLaunchTab, setBillingLaunchTab] = useState(null); // 'invoices' | 'proforma' | 'tax' | null
  const [openProcurementRequestId, setOpenProcurementRequestId] = useState(null);

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const handleCreateJobForCustomer = (customerId) => {
    setPreselectedCustomerId(customerId);
    setActivePage('jobs');
  };

  const handleOpenQuotation = (mode) => {
    setQuoteLaunchMode(mode);
    setActivePage('quotations');
  };

  const renderPage = () => {
    if (!canAccess(activePage)) {
      return (
        <div className="card card-body" style={{ textAlign: 'center', padding: 40 }}>
          <h2 style={{ marginTop: 0 }}>Access Restricted</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Your current role does not have permission to view this module.
          </p>
        </div>
      );
    }

    switch (activePage) {
      case 'dashboard':
        return <DashboardPage onOpenQuotation={handleOpenQuotation} />;
      case 'customers':
        return <CustomersPage onCreateJobForCustomer={handleCreateJobForCustomer} />;
      case 'quotations':
        return (
          <QuotationsPage
            launchMode={quoteLaunchMode}
            onClearLaunchMode={() => setQuoteLaunchMode(null)}
            onOpenBilling={(targetTab = 'proforma') => {
              setBillingLaunchTab(targetTab);
              setActivePage('billing');
            }}
          />
        );
      case 'jobs':
        return (
          <JobsPage
            preselectedCustomerId={preselectedCustomerId}
            onClearPreselectedCustomer={() => setPreselectedCustomerId(null)}
          />
        );
      case 'production':
        return <ProductionPage />;
      case 'machines':
        return <MachinesPage />;
      case 'material_requests':
        return <MaterialRequestsPage />;
      case 'materials':
        return <MaterialsPage />;
      case 'procurement':
        return (
          <ProcurementPage
            openRequestId={openProcurementRequestId}
            onClearOpenRequest={() => setOpenProcurementRequestId(null)}
          />
        );
      case 'tooling':
        return <ToolingPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'billing':
        return (
          <BillingPage
            launchTab={billingLaunchTab}
            onClearLaunchTab={() => setBillingLaunchTab(null)}
          />
        );
      case 'expenses':
        return <ExpensesPage />;
      case 'dispatch':
        return <DispatchPage />;
      case 'reports':
        return <ReportsPage />;
      case 'users':
        return <UsersPage />;
      default:
        return <DashboardPage onOpenQuotation={handleOpenQuotation} />;
    }
  };

  return (
    <Layout onOpenProcurementRequest={(requestId) => setOpenProcurementRequestId(requestId)}>
      <Suspense
        fallback={
          <div className="card module-loader" role="status" aria-live="polite">
            <span className="spinner-ring" aria-hidden="true" />
            <span>Loading workspace...</span>
          </div>
        }
      >
        {renderPage()}
      </Suspense>
    </Layout>
  );
}

export default function App() {
  return (
    <ErpProvider>
      <ErpRouter />
    </ErpProvider>
  );
}
