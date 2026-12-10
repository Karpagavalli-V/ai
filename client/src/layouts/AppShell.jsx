import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertOctagon,
  Boxes,
  CheckSquare,
  FileSearch,
  LayoutDashboard,
  Menu,
  Package,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext.jsx';

const NAV_SECTIONS = [
  {
    label: 'Core Operations',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/products', label: 'Products', icon: Package },
      { to: '/batches', label: 'Batches', icon: Boxes },
      { to: '/incidents', label: 'Incidents', icon: AlertOctagon },
      { to: '/investigation', label: 'Investigation', icon: FileSearch },
    ],
  },
  {
    label: 'Governance (Phase 3–4)',
    items: [
      { to: '/approvals', label: 'Approval Center', icon: CheckSquare, badge: 'Soon' },
      { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText, badge: 'Soon' },
    ],
  },
];

const ROUTE_TITLES = {
  '/': 'Executive Risk Overview',
  '/products': 'Product Registry',
  '/batches': 'Batch Traceability',
  '/incidents': 'Safety Incidents',
  '/investigation': 'Autonomous Investigation',
  '/approvals': 'Human Approval Center',
  '/audit-logs': 'Agent Audit Logs',
};

export function AppShell() {
  const { sidebarOpen, setSidebarOpen, health, refreshHealth } = useAppContext();
  const location = useLocation();

  const pageTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/batches/')
      ? 'Batch Traceability Detail'
      : location.pathname.startsWith('/investigation/')
        ? 'Autonomous Investigation Detail'
        : 'RecallPilot AI');

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-white">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900">
              RecallPilot AI
            </div>
            <div className="text-[11px] text-slate-500">Supply-Chain Risk Console</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {section.label}
            </div>
            <ul className="mt-2 space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
          <div className="font-medium text-slate-800">Phase 2: Autonomous Agent</div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            OpenAI tool-calling engine active. Approvals & Audit Logs next.
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[80vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900">{pageTitle}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 sm:inline-flex">
              SYNTHETIC DEMO DATA
            </span>

            <button
              type="button"
              onClick={refreshHealth}
              title="Refresh API & MongoDB health status"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health.loading
                    ? 'bg-slate-400'
                    : health.connected
                      ? 'bg-emerald-500'
                      : 'bg-red-500'
                }`}
              />
              <span>
                {health.loading
                  ? 'Checking API...'
                  : health.connected
                    ? 'API & MongoDB Online'
                    : 'API Disconnected'}
              </span>
              <RefreshCw className="h-3 w-3 text-slate-400" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
