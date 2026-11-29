import { buildReportsCsv, reportsCsvFilename, todayString, type ReportCsvRow } from '@workspace/sync';
import { calculateTestResults } from '@/lib/calculations';
import type { SavedReport } from '@/lib/savedReports';
import { TYPE_NAMES } from '@/components/farms/irrigatorRows';

export function reportToCsvRow(report: SavedReport): ReportCsvRow {
  const { systemParams, operationData } = report;
  const results = calculateTestResults(report.volumes, systemParams.diameter, systemParams.targetDepth, report.sections);
  return {
    testDate: report.testDate || report.savedAt.slice(0, 10),
    farmName: operationData.farmName || null,
    irrigatorName: operationData.irrigatorName || null,
    irrigatorType: report.irrigatorType ? (TYPE_NAMES[report.irrigatorType] ?? report.irrigatorType) : null,
    assessorName: operationData.assessorName || null,
    du: results?.du ?? null,
    duStatus: results?.duStatus ?? null,
    avgDepthMm: results?.avgDepth ?? null,
    targetDepthMm: systemParams.targetDepth,
    bucketCount: results?.validVolumes.length ?? null,
    windSpeedKmh: report.windSpeed || null,
    reportId: report.id,
  };
}

/** CSV of the given reports, newest test first. */
export function reportsToCsv(reports: SavedReport[]): string {
  const rows = [...reports]
    .sort((a, b) => (b.testDate || b.savedAt).localeCompare(a.testDate || a.savedAt))
    .map(reportToCsvRow);
  return buildReportsCsv(rows);
}

export function downloadTextFile(filename: string, text: string, mime = 'text/plain'): void {
  // BOM so Excel opens UTF-8 (e.g. macrons in farm names) correctly.
  const blob = new Blob(['\ufeff', text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Download the reports as a CSV named after the farm (or "all-farms"). */
export function exportReportsCsv(reports: SavedReport[], scope: string | null): void {
  downloadTextFile(reportsCsvFilename(scope, todayString()), reportsToCsv(reports), 'text/csv');
}
