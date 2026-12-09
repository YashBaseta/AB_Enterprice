import React, { useState } from 'react';
import { ErpProvider, useErp } from './context/ErpContext';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { DashboardPage } from './pages/DashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { QuotationsPage } from './pages/QuotationsPage';
import { JobsPage } from './pages/JobsPage';
import { ProductionPage } from './pages/ProductionPage';
import { MachinesPage } from './pages/MachinesPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { ToolingPage } from './pages/ToolingPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { BillingPage } from './pages/BillingPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { QualityPage } from './pages/QualityPage';
import { DispatchPage } from './pages/DispatchPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';

function ErpRouter() {
  const { activePage, setActivePage, isAuthenticated, canAccess } = useErp();
  const [preselectedCustomerId, setPreselectedCustomerId] = useState(null);
  const [quoteLaunchMode, setQuoteLaunchMode] = useState(null); // 'manual' | 'excel' | null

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
      case 'materials':
        return <MaterialsPage />;
      case 'tooling':
        return <ToolingPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'billing':
        return <BillingPage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'quality':
        return <QualityPage />;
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

  return <Layout>{renderPage()}</Layout>;
}

export default function App() {
  return (
    <ErpProvider>
      <ErpRouter />
    </ErpProvider>
  );
}
