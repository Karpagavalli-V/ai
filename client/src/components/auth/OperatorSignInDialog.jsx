import { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppContext } from '../../context/AppContext.jsx';
import { extractApiError } from '../../services/apiClient.js';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { RoleSelectField, resolveOperatorByRole } from './RoleSelectField.jsx';

export function OperatorSignInDialog() {
  const { auth, signIn, signOut, signInOpen, setSignInOpen } = useAppContext();
  const [selectedRole, setSelectedRole] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!signInOpen) {
      setSelectedRole('');
      setPassword('');
      setShowPassword(false);
      setErrorMsg('');
    }
  }, [signInOpen]);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');

    const resolvedOperator = resolveOperatorByRole(selectedRole, auth.operators);
    if (!resolvedOperator) {
      setErrorMsg('Please select your role before signing in.');
      return;
    }

    if (!password) {
      setErrorMsg('Enter your password to continue.');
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
      toast.success(`Signed in as ${user.name} (${user.role})`);
    } catch (error) {
      setErrorMsg(extractApiError(error, 'Authentication failed.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    toast.info('Operator session signed out.');
    setSignInOpen(false);
  }

  return (
    <Dialog open={signInOpen} onOpenChange={setSignInOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Operator Session &amp; RBAC Sign-In
          </DialogTitle>
          <DialogDescription>
            Approval decisions and synthetic action execution require an authenticated server-verified
            operator session. Role permissions are enforced server-side.
          </DialogDescription>
        </DialogHeader>

        {auth.user && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <div className="min-w-0">
              <div className="font-semibold text-foreground">{auth.user.name}</div>
              <div className="truncate text-muted-foreground">{auth.user.email}</div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge value={auth.user.role} />
              <Button type="button" variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <RoleSelectField
            id="dialog-operator-role"
            label="Operator Role"
            value={selectedRole}
            onChange={(nextRole) => {
              setSelectedRole(nextRole);
              if (errorMsg) setErrorMsg('');
            }}
            operators={auth.operators}
            disabled={submitting}
            compact
          />

          <div className="space-y-1.5">
            <Label htmlFor="operator-passcode" className="text-xs font-semibold text-foreground">
              Password
            </Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="operator-passcode"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter your password"
                className="h-10 pr-10 pl-9 text-sm"
                autoComplete="current-password"
                disabled={submitting}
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
            <p className="text-[11px] text-muted-foreground">
              Only <code className="font-mono text-foreground">QA_APPROVER</code> may approve,
              reject, or execute actions.
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {errorMsg}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSignInOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[#0B1F3A] text-white hover:bg-[#132E56]"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Signing In...
                </>
              ) : (
                'Sign In'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
