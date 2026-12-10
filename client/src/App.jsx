import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { AppProvider } from './context/AppContext.jsx';
import { AppShell } from './layouts/AppShell.jsx';
import { ApprovalCenterPlaceholderPage } from './pages/ApprovalCenterPlaceholderPage.jsx';
import { AuditLogsPlaceholderPage } from './pages/AuditLogsPlaceholderPage.jsx';
import { BatchDetailPage } from './pages/BatchDetailPage.jsx';
import { BatchesPage } from './pages/BatchesPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { IncidentsPage } from './pages/IncidentsPage.jsx';
import { InvestigationPage } from './pages/InvestigationPage.jsx';
import { ProductsPage } from './pages/ProductsPage.jsx';
import { SystemStatusPage } from './pages/SystemStatusPage.jsx';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/batches" element={<BatchesPage />} />
            <Route path="/batches/:batchId" element={<BatchDetailPage />} />
            <Route path="/incidents" element={<IncidentsPage />} />
            <Route path="/investigation" element={<InvestigationPage />} />
            <Route path="/investigation/:id" element={<InvestigationPage />} />
            <Route path="/approvals" element={<ApprovalCenterPlaceholderPage />} />
            <Route path="/audit-logs" element={<AuditLogsPlaceholderPage />} />
            <Route path="/audit" element={<Navigate to="/audit-logs" replace />} />
            <Route path="/settings" element={<SystemStatusPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        <Toaster richColors />
      </BrowserRouter>
    </AppProvider>
  );
}
