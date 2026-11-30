import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { ApiError, createFarmClaimCode, deleteFarmClaimCode } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.data as { error?: string; code?: string } | null;
    if (body?.code === 'CLAIM_NOT_SET_UP') {
      return "Farm joining isn't switched on for this server yet.";
    }
    if (body?.error) return body.error;
  }
  if (err instanceof TypeError) return "You're offline. Creating a code needs an internet connection.";
  return 'Could not create a join code.';
}

function grouped(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** The code a farmer enters to join this farm. Shown to the consultant who owns it. */
export function FarmInvite({ farmId }: { farmId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(rotate = false) {
    setBusy(true);
    setError(null);
    try {
      const next = await createFarmClaimCode(farmId, rotate ? { rotate: true } : {}, { credentials: 'include' });
      setCode(next.code);
      setUrl(next.url);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load(false);
    // The farm id is the only input. Reload when the consultant opens another farm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmId]);

  async function revoke() {
    setBusy(true);
    setError(null);
    try {
      await deleteFarmClaimCode(farmId, { credentials: 'include' });
      setCode(null);
      setUrl(null);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Could not copy the code.');
    }
  }

  return (
    <Card className="p-6 space-y-3" data-testid="farm-invite">
      <div>
        <h2 className="text-xl font-display font-bold">Invite the farmer</h2>
        <p className="text-sm text-muted-foreground mt-1">
          They create a farmer account and enter this code. They then see this farm and the reports you have shared. You keep the farm.
        </p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {busy && !code ? (
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
      ) : code ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-display text-3xl font-extrabold tracking-widest" data-testid="claim-code">{grouped(code)}</p>
          <Button variant="outline" size="sm" onClick={() => void copy()} disabled={busy}>
            {copied ? <Check className="w-4 h-4 mr-1.5" /> : <Copy className="w-4 h-4 mr-1.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void load(true)} disabled={busy}>
            <RefreshCw className="w-4 h-4 mr-1.5" />
            New code
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void revoke()} disabled={busy}>
            Stop this code
          </Button>
        </div>
      ) : (
        <Button onClick={() => void load(false)} disabled={busy}>Create a join code</Button>
      )}
      {url && <p className="text-xs text-muted-foreground break-all">{url}</p>}
    </Card>
  );
}
