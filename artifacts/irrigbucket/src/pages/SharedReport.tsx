import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'wouter';
import { Droplet, Loader2, Printer, ShieldOff } from 'lucide-react';
import { ApiError, getSharedReport } from '@workspace/api-client-react';
import type { ReportBranding } from '@workspace/sync';
import { calculateTestResults } from '@/lib/calculations';
import type { SavedReport } from '@/lib/savedReports';
import { Button } from '@/components/ui/button';
import { ReportContent } from '@/components/report/ReportContent';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; report: SavedReport; branding: ReportBranding | null }
  | { kind: 'gone'; message: string }
  | { kind: 'error' };

/** Turn the server's report payload into the local SavedReport shape, defensively. */
function toSavedReport(id: string, data: unknown, fallbackDate: string | null): SavedReport | null {
  if (!data || typeof data !== 'object') return null;
  const r = data as Partial<SavedReport>;
  if (!r.systemParams || !Array.isArray(r.volumes)) return null;
  return {
    id,
    savedAt: r.savedAt ?? fallbackDate ?? new Date().toISOString(),
    irrigatorType: r.irrigatorType ?? null,
    systemParams: r.systemParams,
    plan: (r.plan ?? null) as SavedReport['plan'],
    volumes: r.volumes,
    windSpeed: r.windSpeed ?? 0,
    testDate: r.testDate ?? fallbackDate ?? '',
    sections: r.sections ?? [],
    operationData: (r.operationData ?? {}) as SavedReport['operationData'],
  };
}

/** Public, read-only view of a report opened from a share link (/r/:token). */
export default function SharedReport() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    getSharedReport(token)
      .then((res) => {
        if (!active) return;
        const report = toSavedReport(res.report.id, res.report.reportData, res.report.testDate ?? null);
        if (!report) {
          setState({ kind: 'gone', message: "This report can't be displayed." });
          return;
        }
        setState({ kind: 'ready', report, branding: res.branding ?? null });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          const message = (err.data as { error?: string } | null)?.error ?? 'This link is no longer active.';
          setState({ kind: 'gone', message });
        } else {
          setState({ kind: 'error' });
        }
      });
    return () => { active = false; };
  }, [token]);

  const results = useMemo(() => {
    if (state.kind !== 'ready') return null;
    const { systemParams, volumes, sections } = state.report;
    return calculateTestResults(volumes, systemParams.diameter, systemParams.targetDepth, sections);
  }, [state]);

  if (state.kind === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading report…
      </div>
    );
  }

  if (state.kind === 'gone' || state.kind === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-sm text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center">
            <ShieldOff className="w-6 h-6 text-slate-500" />
          </div>
          <h1 className="text-lg font-semibold">
            {state.kind === 'gone' ? "This report isn't available" : "Couldn't load this report"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {state.kind === 'gone' ? state.message : 'Check your connection and try again.'}
          </p>
          {state.kind === 'gone' && (
            <p className="text-sm text-muted-foreground">Ask whoever sent it to share the report again.</p>
          )}
          <Button variant="outline" asChild>
            <Link href="/">
              <Droplet className="w-4 h-4 mr-2" /> IrrigBucket
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const { report, branding } = state;
  const title = branding?.businessName ?? 'IrrigBucket';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print sticky top-0 z-10 bg-white border-b">
        <div className="max-w-3xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {branding?.logo ? (
              <img src={branding.logo} alt="" className="h-8 max-w-[120px] object-contain" />
            ) : (
              <Droplet className="w-5 h-5 text-primary shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{title}</p>
              <p className="text-xs text-muted-foreground">Irrigation test report shared with you</p>
            </div>
          </div>
          <Button size="sm" onClick={() => window.print()} data-testid="shared-print">
            <Printer className="w-3.5 h-3.5 mr-1.5" /> Download PDF
          </Button>
        </div>
      </header>

      <main className="bg-white">
        {results && (
          <ReportContent
            irrigatorType={report.irrigatorType}
            systemParams={report.systemParams}
            plan={report.plan ?? null}
            volumes={report.volumes}
            windSpeed={report.windSpeed}
            testDate={report.testDate}
            sections={report.sections}
            operationData={report.operationData}
            results={results}
            branding={branding}
          />
        )}
      </main>

      <footer className="no-print max-w-3xl mx-auto px-6 py-8 text-center text-xs text-muted-foreground space-y-1">
        <p>Shared read-only. Results follow the DairyNZ / IrrigationNZ bucket test method.</p>
        <p>
          <Link href="/" className="underline underline-offset-2">Tested with IrrigBucket</Link>
        </p>
      </footer>
    </div>
  );
}
