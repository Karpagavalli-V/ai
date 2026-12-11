import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RoleSelectField, resolveOperatorByRole } from '../components/auth/RoleSelectField.jsx';
import { LoadingState } from '../components/common/UiStates.jsx';
import { useAppContext } from '../context/AppContext.jsx';
import { extractApiError } from '../services/apiClient.js';

function getSafeRedirectTarget(location) {
  const from = location?.state?.from;
  if (!from || typeof from.pathname !== 'string') {
    return '/';
  }
  const path = `${from.pathname}${from.search || ''}`;
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/login')) {
    return '/';
  }
  return path;
}

function SupplyChainIllustration() {
  return (
    <div className="relative rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xs">
      <div className="mb-4 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-sky-200/80">
        <span>Supply-Chain Risk Telemetry</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] text-emerald-200">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Verified Ledger
        </span>
      </div>

      <svg
        viewBox="0 0 420 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="rp-trace-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.4" />
            <stop offset="50%" stopColor="#60A5FA" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#34D399" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {/* Subtle structural grid lines */}
        <path
          d="M20 45H400 M20 90H400 M20 135H400"
          stroke="white"
          strokeOpacity="0.06"
          strokeDasharray="4 4"
        />

        {/* Flow connectors */}
        <path
          d="M72 90 H148 C162 90 162 56 178 56 H244"
          stroke="url(#rp-trace-line)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M110 90 C156 90 156 126 178 126 H244"
          stroke="white"
          strokeOpacity="0.28"
          strokeWidth="1.75"
          strokeDasharray="4 4"
        />
        <path
          d="M294 56 C318 56 318 90 338 90 H352"
          stroke="#34D399"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
        <path
          d="M294 126 C318 126 318 90 338 90"
          stroke="white"
          strokeOpacity="0.28"
          strokeWidth="1.75"
          strokeDasharray="4 4"
        />

        {/* Node 1: Batch Origin */}
        <rect
          x="16"
          y="64"
          width="74"
          height="52"
          rx="10"
          fill="#0F294D"
          stroke="#38BDF8"
          strokeOpacity="0.45"
        />
        <text x="53" y="86" textAnchor="middle" fill="#E0F2FE" fontSize="10" fontWeight="600">
          BATCH LOT
        </text>
        <text x="53" y="102" textAnchor="middle" fill="#93C5FD" fontSize="8.5" fontFamily="monospace">
          Origin Mfg
        </text>

        {/* Node 2A: Certificate Check */}
        <rect
          x="178"
          y="30"
          width="116"
          height="52"
          rx="10"
          fill="#0F294D"
          stroke="#60A5FA"
          strokeOpacity="0.5"
        />
        <text x="236" y="52" textAnchor="middle" fill="#F0F9FF" fontSize="10" fontWeight="600">
          COA &amp; LAB AUDIT
        </text>
        <text x="236" y="68" textAnchor="middle" fill="#BAE6FD" fontSize="8.5" fontFamily="monospace">
          6 Agent Tools
        </text>

        {/* Node 2B: Transit Trace */}
        <rect
          x="178"
          y="100"
          width="116"
          height="52"
          rx="10"
          fill="#0F294D"
          stroke="white"
          strokeOpacity="0.22"
        />
        <text x="236" y="122" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600">
          COLD CHAIN
        </text>
        <text x="236" y="138" textAnchor="middle" fill="#94A3B8" fontSize="8.5" fontFamily="monospace">
          Shipment Ledger
        </text>

        {/* Node 3: Verified Human Gate */}
        <rect
          x="338"
          y="60"
          width="68"
          height="60"
          rx="12"
          fill="#064E3B"
          fillOpacity="0.65"
          stroke="#34D399"
          strokeOpacity="0.6"
        />
        <path
          d="M372 73L384 78V87C384 94.5 379 100 372 102.5C365 100 360 94.5 360 87V78L372 73Z"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M367 88L370.5 91.5L377.5 84.5"
          stroke="#6EE7B7"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x="372" y="114" textAnchor="middle" fill="#D1FAE5" fontSize="7.5" fontWeight="600">
          RBAC GATE
        </text>
      </svg>
    </div>
  );
}

export function LoginPage() {
  const { auth, signIn } = useAppContext();
  const location = useLocation();
  const navigate = useNavigate();

  const [selectedRole, setSelectedRole] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ role: '', password: '' });
  const [formError, setFormError] = useState('');

  const redirectTarget = getSafeRedirectTarget(location);

  if (auth.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md">
          <LoadingState message="Checking existing operator session..." />
        </div>
      </div>
    );
  }

  if (auth.user) {
    return <Navigate to={redirectTarget} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    const resolvedOperator = resolveOperatorByRole(selectedRole, auth.operators);
    const nextFieldErrors = {
      role: resolvedOperator ? '' : 'Please select your role before signing in.',
      password: password ? '' : 'Enter your password to sign in.',
    };
    setFieldErrors(nextFieldErrors);

    if (nextFieldErrors.role || nextFieldErrors.password) {
      return;
    }

    setSubmitting(true);
    try {
      const user = await signIn({
        email: resolvedOperator.email,
        identifier: resolvedOperator.actorId,
        password,
      });
      setPassword('');
      toast.success(`Welcome back, ${user.name}`);
      navigate(redirectTarget, { replace: true });
    } catch (error) {
      setFormError(extractApiError(error, 'Unable to sign in. Verify your credentials and try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen w-full bg-background lg:grid-cols-2">
      {/* Left Column: Clean Enterprise Sign-In Form */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-10 md:px-14 lg:px-16">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-2.5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B1F3A] text-white shadow-xs ring-1 ring-[#0B1F3A]/15">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#0B1F3A]">RecallPilot AI</div>
              <div className="text-[11px] font-medium text-muted-foreground">
                Safety &amp; Recall Governance
              </div>
            </div>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Overview
          </Link>
        </div>

        <main className="mx-auto my-10 w-full max-w-md">
          <div className="mb-8">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0B1F3A]/15 bg-[#0B1F3A]/5 px-2.5 py-0.5 text-[11px] font-semibold text-[#0B1F3A]">
              <Lock className="h-3 w-3" />
              Authorized Operator Access
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#0B1F3A]">
              Welcome back
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in to continue your product safety investigations.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <RoleSelectField
              id="login-role"
              label="Operator Role"
              value={selectedRole}
              onChange={(nextRole) => {
                setSelectedRole(nextRole);
                if (fieldErrors.role) {
                  setFieldErrors((prev) => ({ ...prev, role: '' }));
                }
                if (formError) setFormError('');
              }}
              operators={auth.operators}
              error={fieldErrors.role}
              disabled={submitting}
            />

            <div className="space-y-1.5">
              <Label htmlFor="login-password" className="text-xs font-semibold text-foreground">
                Password
              </Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: '' }));
                    }
                    if (formError) setFormError('');
                  }}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                  disabled={submitting}
                  className="h-10 bg-background pr-10 pl-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p id="login-password-error" className="text-xs font-medium text-destructive">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-10 w-full bg-[#0B1F3A] text-sm font-semibold text-white hover:bg-[#132E56]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </Button>
          </form>

          <div className="mt-6 rounded-xl border border-border bg-muted/30 p-3.5 text-xs text-muted-foreground">
            <div className="font-semibold text-foreground">Role-Based Access Control</div>
            <p className="mt-1 leading-relaxed">
              Sessions are cryptographically signed on the server. Operator capabilities enforce{' '}
              <span className="font-mono text-foreground">QA_APPROVER</span>,{' '}
              <span className="font-mono text-foreground">QA_ANALYST</span>, and{' '}
              <span className="font-mono text-foreground">VIEWER</span> permission boundaries.
            </p>
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-[11px] text-muted-foreground">
          <span>RecallPilot AI • Enterprise Product Safety Platform</span>
          <span>Signed-Session Authentication</span>
        </footer>
      </div>

      {/* Right Column: Navy-Blue Brand & Supply-Chain Investigation Panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#08162B] via-[#0B1F3A] to-[#132E56] p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.35), transparent 45%), radial-gradient(circle at 80% 80%, rgba(52, 211, 153, 0.25), transparent 45%)',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">
              Autonomous Recall Governance
            </div>
            <div className="text-xs text-sky-200/75">
              Supply-Chain Traceability • Human Approval • Audit Trail
            </div>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-lg space-y-8">
          <div className="space-y-3">
            <h2 className="text-2xl font-bold leading-snug tracking-tight text-white">
              Evidence-backed recall investigations with strict human oversight.
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              Trace production batches across distributors and retailers, isolate documentation
              discrepancies safely, and execute only explicitly approved corrective actions.
            </p>
          </div>

          <SupplyChainIllustration />

          <div className="space-y-3.5 text-xs">
            <div className="flex items-start gap-3">
              <FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              <div>
                <div className="font-semibold text-white">Deterministic &amp; Agentic Evidence</div>
                <p className="text-slate-300">
                  Every safety finding cites persisted MongoDB batch, shipment, and certificate IDs.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
              <div>
                <div className="font-semibold text-white">Protected Governance Workflows</div>
                <p className="text-slate-300">
                  Approval decisions and read-only audit inspection require authenticated sessions.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Beyond the Chat Box • Human-in-the-Loop Product Safety Operations
        </div>
      </aside>
    </div>
  );
}
