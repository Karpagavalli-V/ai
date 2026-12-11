import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { AppProvider } from './context/AppContext.jsx';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { AppShell } from './layouts/AppShell.jsx';
import { ApprovalCenterPage } from './pages/ApprovalCenterPage.jsx';
import { AuditLogsPage } from './pages/AuditLogsPage.jsx';
import { BatchDetailPage } from './pages/BatchDetailPage.jsx';
import { BatchesPage } from './pages/BatchesPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { GovernanceLedgerPage } from './pages/GovernanceLedgerPage.jsx';
import { IncidentsPage } from './pages/IncidentsPage.jsx';
import { InvestigationPage } from './pages/InvestigationPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { ProductsPage } from './pages/ProductsPage.jsx';
import { SystemStatusPage } from './pages/SystemStatusPage.jsx';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/batches" element={<BatchesPage />} />
            <Route path="/batches/:batchId" element={<BatchDetailPage />} />
            <Route path="/incidents" element={<IncidentsPage />} />
            <Route path="/investigation" element={<InvestigationPage />} />
            <Route path="/investigation/:id" element={<InvestigationPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/approvals" element={<ApprovalCenterPage />} />
              <Route path="/audit-logs" element={<AuditLogsPage />} />
              <Route path="/ledger" element={<GovernanceLedgerPage />} />
            </Route>
            <Route path="/audit" element={<Navigate to="/audit-logs" replace />} />
            <Route path="/sheets" element={<Navigate to="/ledger" replace />} />
            <Route path="/settings" element={<SystemStatusPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        <Toaster richColors />
      </BrowserRouter>
    </AppProvider>
  );
}
