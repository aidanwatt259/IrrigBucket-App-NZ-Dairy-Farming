import { useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { ArrowLeft, Droplet, Loader2 } from 'lucide-react';
import { ApiError, claimFarm } from '@workspace/api-client-react';
import { useAuth } from '@workspace/replit-auth-web';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requestFarmSync, requestReportPull } from '@/lib/syncEngine';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.data as { error?: string; code?: string } | null;
    if (body?.code === 'CLAIM_NOT_SET_UP') return "Farm joining isn't switched on for this server yet.";
    if (body?.error) return body.error;
  }
  if (err instanceof TypeError) return "You're offline. Joining a farm needs an internet connection.";
  return 'Could not join that farm.';
}

export default function JoinFarm() {
  const params = useParams<{ code?: string }>();
  const [, setLocation] = useLocation();
  const { isAuthenticated, isLoading, login, user } = useAuth();
  const [code, setCode] = useState(params.code ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedName, setJoinedName] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!isAuthenticated) {
      login(`/join/${encodeURIComponent(code.trim())}`);
      return;
    }
    setBusy(true);
    try {
      const result = await claimFarm({ code }, { credentials: 'include' });
      await requestFarmSync();
      void requestReportPull();
      setJoinedName(result.farm.name);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-[var(--offline-banner-h,0px)] z-50 w-full bg-white border-b border-border/50 shadow-sm">
        <div className="max-w-lg mx-auto px-4 h-16 flex items-center gap-3">
          <button onClick={() => setLocation('/')} className="p-2 -ml-2 rounded-full hover:bg-muted" aria-label="Go back">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 p-2 rounded-xl text-primary">
              <Droplet className="w-5 h-5 fill-primary" />
            </div>
            <span className="font-display font-bold text-xl">Irrig<span className="text-primary">Bucket</span></span>
          </div>
        </div>
      </header>
      <main className="max-w-lg mx-auto px-4 py-12 space-y-6">
        <div>
          <h1 className="text-3xl font-display font-extrabold">Join a farm</h1>
          <p className="text-muted-foreground mt-2">
            Enter the code from your consultant. You will see that farm and the reports they have shared with you.
          </p>
        </div>
        {joinedName ? (
          <div className="space-y-4">
            <p className="font-semibold">You have joined {joinedName}.</p>
            <Button className="w-full" onClick={() => setLocation('/')}>Continue</Button>
          </div>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ABCD-EFGH"
              autoCapitalize="characters"
              autoFocus
              data-testid="claim-code-input"
              className="text-center font-display text-2xl tracking-widest h-14"
            />
            {user?.accountType === 'consultant' && (
              <p className="text-sm text-muted-foreground">
                This account is a consultant. Switch it to Farmer in the menu, then enter the code.
              </p>
            )}
            {error && <p className="text-sm text-destructive text-center">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || isLoading || code.trim().length < 8} data-testid="claim-submit">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : isAuthenticated ? 'Join farm' : 'Log in to join'}
            </Button>
          </form>
        )}
      </main>
    </div>
  );
}
