import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, Loader2, Send, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  describeShareError, loadShare, shareMessage, shareReport, stopSharing, type ShareLink,
} from '@/lib/reportShare';

interface ShareReportButtonProps {
  reportId: string;
  farmName?: string | null;
  businessName?: string | null;
  size?: 'sm' | 'default';
  label?: string;
}

/** Opens the share dialog for one saved report. */
export function ShareReportButton({
  reportId, farmName, businessName, size = 'sm', label = 'Share with farmer',
}: ShareReportButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size={size} onClick={() => setOpen(true)} data-testid="share-report">
        <Share2 className="w-3.5 h-3.5 mr-1.5" />
        {label}
      </Button>
      <ShareReportDialog
        open={open}
        onOpenChange={setOpen}
        reportId={reportId}
        farmName={farmName}
        businessName={businessName}
      />
    </>
  );
}

interface ShareReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportId: string;
  farmName?: string | null;
  businessName?: string | null;
}

export function ShareReportDialog({ open, onOpenChange, reportId, farmName, businessName }: ShareReportDialogProps) {
  const [share, setShare] = useState<ShareLink | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setCopied(false);
    setLoading(true);
    loadShare(reportId)
      .then((s) => { if (!cancelled) setShare(s); })
      .catch((err) => { if (!cancelled) setError(describeShareError(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, reportId]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(describeShareError(err));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!share) return;
    try {
      await navigator.clipboard.writeText(share.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed — select the link and copy it manually.');
    }
  };

  const send = async () => {
    if (!share) return;
    try {
      await navigator.share({ title: 'Irrigation test report', text: shareMessage(farmName, businessName), url: share.url });
    } catch {
      // user dismissed the share sheet
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-primary" />
            Share this report
          </DialogTitle>
          <DialogDescription>
            Anyone with the link can view and download this report — no account needed. You can stop sharing at any time.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="w-4 h-4 animate-spin" /> Checking…
          </div>
        ) : share ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} className="text-xs" data-testid="share-url" />
              <Button type="button" variant="secondary" size="icon" onClick={copy} aria-label="Copy link" data-testid="copy-share">
                {copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {canNativeShare && (
                <Button type="button" size="sm" onClick={send}>
                  <Send className="w-3.5 h-3.5 mr-1.5" /> Send…
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={share.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Open
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Shared {new Date(share.createdAt).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' })}.
            </p>
          </div>
        ) : (
          <div className="py-2">
            <Button
              type="button"
              className="w-full"
              disabled={busy}
              onClick={() => run(async () => setShare(await shareReport(reportId)))}
              data-testid="create-share"
            >
              {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Link2 className="w-4 h-4 mr-2" />}
              Create link
            </Button>
          </div>
        )}

        {error && (
          <p className="text-sm text-destructive" role="alert">{error}</p>
        )}

        <DialogFooter className="flex-row justify-between sm:justify-between">
          {share ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => run(async () => { await stopSharing(reportId); setShare(null); })}
              data-testid="stop-sharing"
            >
              Stop sharing
            </Button>
          ) : <span />}
          <Button type="button" variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
