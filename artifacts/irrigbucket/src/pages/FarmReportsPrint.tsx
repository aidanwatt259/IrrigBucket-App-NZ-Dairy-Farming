import { useMemo } from 'react';
import { useLocation, useParams } from 'wouter';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { farmDirectory, useFarmDirectory } from '@/lib/farmDirectory';
import { calculateTestResults } from '@/lib/calculations';
import { useBusinessProfile } from '@/lib/businessProfile';
import { exportReportsCsv } from '@/lib/reportExport';
import { Button } from '@/components/ui/button';
import { ReportContent } from '@/components/report/ReportContent';
import { useSavedReports } from '@/components/farms/irrigatorRows';

/** Every report for one farm on a single page, one per printed sheet. */
export default function FarmReportsPrint() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  useFarmDirectory();
  const farm = farmDirectory.getFarm(params.id);
  const reports = useSavedReports();
  const profile = useBusinessProfile();

  const farmReports = useMemo(
    () =>
      reports
        .filter((r) => r.operationData?.farmId === params.id)
        .sort((a, b) => (b.testDate || b.savedAt).localeCompare(a.testDate || a.savedAt))
        .map((report) => ({
          report,
          results: calculateTestResults(report.volumes, report.systemParams.diameter, report.systemParams.targetDepth, report.sections),
        }))
        .filter((row): row is { report: typeof row.report; results: NonNullable<typeof row.results> } => row.results != null),
    [reports, params.id],
  );

  const farmName = farm?.name ?? 'Farm';

  return (
    <div className="min-h-screen bg-white">
      <header className="no-print sticky top-0 z-10 bg-white border-b">
        <div className="max-w-3xl mx-auto px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="ghost" size="icon" onClick={() => setLocation(`/farms/${params.id}`)} aria-label="Back to farm">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{farmName}</p>
              <p className="text-xs text-muted-foreground">
                {farmReports.length} {farmReports.length === 1 ? 'report' : 'reports'} · one per page
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              disabled={farmReports.length === 0}
              onClick={() => exportReportsCsv(farmReports.map((f) => f.report), farmName)}
            >
              <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
            </Button>
            <Button size="sm" disabled={farmReports.length === 0} onClick={() => window.print()} data-testid="print-all">
              <Printer className="w-3.5 h-3.5 mr-1.5" /> Print / Save PDF
            </Button>
          </div>
        </div>
      </header>

      {farmReports.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground py-16">No saved tests for this farm on this device yet.</p>
      ) : (
        farmReports.map(({ report, results }) => (
          <section key={report.id} style={{ breakAfter: 'page' }}>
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
              branding={profile}
            />
          </section>
        ))
      )}
    </div>
  );
}
