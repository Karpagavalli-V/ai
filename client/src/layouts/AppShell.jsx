import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  Bot,
  Boxes,
  CheckSquare,
  FileClock,
  KeyRound,
  LayoutDashboard,
  Package,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { OperatorSignInDialog } from '../components/auth/OperatorSignInDialog.jsx';
import { useAppContext } from '../context/AppContext.jsx';

const NAV_GROUPS = [
  {
    label: 'Monitor',
    items: [
      { title: 'Overview', url: '/', icon: LayoutDashboard, end: true },
      { title: 'Products', url: '/products', icon: Package },
      { title: 'Batch Tracking', url: '/batches', icon: Boxes },
      { title: 'Incidents', url: '/incidents', icon: AlertOctagon },
    ],
  },
  {
    label: 'Respond',
    items: [
      { title: 'AI Investigation', url: '/investigation', icon: Bot },
      { title: 'Approvals', url: '/approvals', icon: CheckSquare },
    ],
  },
  {
    label: 'Govern',
    items: [
      { title: 'Audit Logs', url: '/audit-logs', icon: FileClock },
      { title: 'System Status', url: '/settings', icon: Settings },
    ],
  },
];

const ROUTE_TITLES = {
  '/': 'Executive Risk Overview',
  '/products': 'Product Registry',
  '/batches': 'Batch Tracking & Traceability',
  '/incidents': 'Safety Incidents',
  '/investigation': 'Autonomous AI Investigation',
  '/approvals': 'Human-in-the-Loop Approval Center',
  '/audit-logs': 'Agent & Compliance Audit Logs',
  '/settings': 'System & Agent Diagnostics',
};

export function AppShell() {
  const { health, refreshHealth, auth, setSignInOpen } = useAppContext();
  const location = useLocation();
  const navigate = useNavigate();
  const [globalQuery, setGlobalQuery] = useState('');

  const pageTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/batches/')
      ? 'Batch Traceability Detail'
      : location.pathname.startsWith('/investigation/')
        ? 'Autonomous Investigation Detail'
        : 'RecallPilot AI');

  const isActive = (url, end) =>
    end ? location.pathname === url : location.pathname.startsWith(url);

  function handleGlobalSearch(event) {
    event.preventDefault();
    const term = globalQuery.trim();
    if (!term) return;
    navigate(`/batches?search=${encodeURIComponent(term)}`);
    setGlobalQuery('');
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <Link to="/" className="flex items-center gap-2.5 px-2 py-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0 group-data-[collapsible=icon]:hidden">
                <div className="truncate text-sm font-semibold tracking-tight text-sidebar-accent-foreground">
                  RecallPilot AI
                </div>
                <div className="truncate text-[11px] text-sidebar-foreground/70">
                  Supply-Chain Risk Console
                </div>
              </div>
            </Link>
          </SidebarHeader>

          <SidebarContent>
            {NAV_GROUPS.map((group) => (
              <SidebarGroup key={group.label}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => (
                      <SidebarMenuItem key={item.url}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive(item.url, item.end)}
                          tooltip={item.title}
                        >
                          <Link to={item.url}>
                            <item.icon className="h-4 w-4" />
                            <span>{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                        {item.badge && (
                          <SidebarMenuBadge className="bg-sidebar-accent px-1.5 text-[10px] text-sidebar-foreground/80">
                            {item.badge}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </SidebarContent>

          <SidebarFooter>
            <div className="rounded-lg border border-sidebar-border bg-sidebar-accent/70 px-3 py-2.5 text-xs text-sidebar-accent-foreground group-data-[collapsible=icon]:hidden">
              <div className="font-medium">
                {health.connected ? 'Express + MongoDB Live' : 'Backend Status'}
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-sidebar-foreground/75">
                {health.agentModel || 'Agent engine ready'}
              </div>
            </div>
          </SidebarFooter>
        </Sidebar>

        <SidebarInset>
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-6">
            <SidebarTrigger />
            <span className="truncate text-sm font-semibold text-foreground">{pageTitle}</span>

            <form
              onSubmit={handleGlobalSearch}
              className="relative ml-2 hidden max-w-xs flex-1 md:block"
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Jump to batch or product..."
                className="h-8 bg-card pl-9 text-xs"
                aria-label="Global batch search"
              />
            </form>

            <div className="ml-auto flex items-center gap-2.5">
              <span className="hidden rounded-full border border-warning/40 bg-warning/10 px-2.5 py-0.5 text-[11px] font-medium text-warning-foreground sm:inline-flex">
                SYNTHETIC DEMO DATA
              </span>

              <button
                type="button"
                onClick={refreshHealth}
                title="Refresh Express API & MongoDB health status"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-accent"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    health.loading
                      ? 'bg-muted-foreground'
                      : health.connected
                        ? 'bg-success'
                        : 'bg-destructive'
                  }`}
                />
                <span className="hidden sm:inline">
                  {health.loading
                    ? 'Checking API...'
                    : health.connected
                      ? 'API & MongoDB Online'
                      : 'API Disconnected'}
                </span>
                <RefreshCw className="h-3 w-3 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                title="Manage authenticated operator session and RBAC role"
                className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-accent"
              >
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                {auth.user ? (
                  <span className="hidden sm:inline">
                    {auth.user.name} ({auth.user.role})
                  </span>
                ) : (
                  <span>Sign In</span>
                )}
              </button>

              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                  {auth.user?.name
                    ? auth.user.name
                        .split(' ')
                        .map((part) => part[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()
                    : 'OP'}
                </AvatarFallback>
              </Avatar>
            </div>
          </header>

          <main className="flex-1 p-4 md:p-6 lg:p-8">
            <div className="mx-auto max-w-7xl">
              <Outlet />
            </div>
          </main>
        </SidebarInset>
      </div>
      <OperatorSignInDialog />
    </SidebarProvider>
  );
}
