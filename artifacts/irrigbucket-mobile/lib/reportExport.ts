import { Platform, Share } from 'react-native';
import { buildReportsCsv, reportsCsvFilename, todayString, type ReportCsvRow } from '@workspace/sync';

import { TYPE_NAMES } from '@/components/farms/MyIrrigators';
import type { SavedReport } from '@/context/WizardContext';
import { calculateTestResults } from '@/lib/calculations';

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

export function reportsToCsv(reports: SavedReport[]): string {
  const rows = [...reports]
    .sort((a, b) => (b.testDate || b.savedAt).localeCompare(a.testDate || a.savedAt))
    .map(reportToCsvRow);
  return buildReportsCsv(rows);
}

/** Hand the CSV to the share sheet (or download it when running on web). */
export async function shareReportsCsv(reports: SavedReport[], scope: string | null): Promise<void> {
  const csv = reportsToCsv(reports);
  const filename = reportsCsvFilename(scope, todayString());
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  await Share.share({ title: filename, message: csv }, { dialogTitle: filename, subject: filename });
}
