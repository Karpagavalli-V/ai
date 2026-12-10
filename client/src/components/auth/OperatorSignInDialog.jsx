import { useEffect, useState } from 'react';
import { KeyRound, Loader2, LogOut, ShieldCheck } from 'lucide-react';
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

export function OperatorSignInDialog() {
  const { auth, signIn, signOut, signInOpen, setSignInOpen } = useAppContext();
  const [selectedEmail, setSelectedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!selectedEmail && auth.operators?.length > 0) {
      setSelectedEmail(auth.operators[0].email);
    }
  }, [auth.operators, selectedEmail]);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');

    if (!selectedEmail || !password) {
      setErrorMsg('Select a synthetic operator and enter the passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await signIn({ email: selectedEmail, password });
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Synthetic Operator Profile</Label>
            <div className="space-y-2">
              {(auth.operators || []).map((op) => {
                const isSelected = selectedEmail === op.email;
                return (
                  <button
                    key={op.actorId}
                    type="button"
                    onClick={() => {
                      setSelectedEmail(op.email);
                      setErrorMsg('');
                    }}
                    className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-card hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{op.name}</span>
                      <StatusBadge value={op.role} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {op.title} • {op.email}
                    </div>
                  </button>
                );
              })}
              {(!auth.operators || auth.operators.length === 0) && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                  No operator profiles loaded. Check backend connection.
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="operator-passcode">Operator Passcode</Label>
              <button
                type="button"
                onClick={() => setPassword('RecallPilot-Demo-2026!')}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Use Demo Passcode
              </button>
            </div>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="operator-passcode"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter synthetic operator passcode..."
                className="pl-9 text-xs"
                autoComplete="current-password"
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Demo passcode: <code className="font-mono text-foreground">RecallPilot-Demo-2026!</code>{' '}
              • Only <code className="font-mono text-foreground">QA_APPROVER</code> may approve,
              reject, or execute actions.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSignInOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !selectedEmail}>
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
