import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { calculateTestResults } from '@/lib/calculations';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { saveReport } from '@/lib/savedReports';
import { ReportContent } from '@/components/report/ReportContent';
import { BillingPaywall } from '@/components/billing/BillingPaywall';
import { NextStepsCard } from '@/components/report/NextStepsCard';
import { farmDirectory } from '@/lib/farmDirectory';
import { DEFAULT_TEST_INTERVAL_MONTHS } from '@workspace/sync';
import { useAccountType } from '@/lib/accountType';
import { useBusinessProfile } from '@/lib/businessProfile';
import { ShareReportButton } from '@/components/report/ShareReportDialog';

export default function Results() {
  const [, setLocation] = useLocation();
  const {
    volumes, systemParams, plan, windSpeed, testDate,
    sections, irrigatorType, operationData, reset,
  } = useAppStore();

  // Guard so the report is persisted exactly once per mount. Saving writes to
  // the local-first Dexie store AND enqueues an upsert with the SyncEngine,
  // which drains to the server when online — no separate API call needed.
  const savedRef = useRef(false);
  const isConsultant = useAccountType() === 'consultant';
  const profile = useBusinessProfile();
  const [savedId, setSavedId] = useState<string | null>(null);
  const irrigator = operationData.irrigatorId ? farmDirectory.getIrrigator(operationData.irrigatorId) : null;

  useEffect(() => {
    if (!plan || volumes.length === 0) setLocation('/');
  }, [plan, volumes, setLocation]);

  const results = useMemo(() =>
    calculateTestResults(volumes, systemParams.diameter, systemParams.targetDepth, sections),
    [volumes, systemParams.diameter, systemParams.targetDepth, sections]
  );

  useEffect(() => {
    if (!plan || !results || !volumes.some(v => v > 0)) return;
    if (savedRef.current) return;
    savedRef.current = true;
    saveReport({ irrigatorType, systemParams, plan, volumes, windSpeed, testDate, sections, operationData })
      .then((saved) => setSavedId(saved.id))
      .catch(() => {});
  }, [plan, results, volumes, irrigatorType, systemParams, windSpeed, testDate, sections, operationData]);

  if (!plan || !results) return null;

  const isPivot = irrigatorType === 'pivot';
  const totalSteps = isPivot ? 6 : 5;

  return (
    <AppLayout step={totalSteps} totalSteps={totalSteps} title="Test Results" showBack={false}>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <BillingPaywall
          returnTo="/results"
          reportId={savedId}
          preview={(
            <div className="max-w-3xl mx-auto px-6 pt-6 text-center" data-testid="du-preview">
              <p className="text-sm text-muted-foreground">Distribution uniformity</p>
              <p className="text-5xl font-display font-extrabold">{(results.du * 100).toFixed(1)}%</p>
              <p className="mt-1 font-semibold">
                {results.duStatus === "good" ? "Pass" : results.duStatus === "fair" ? "Attention" : "Fail"}
              </p>
            </div>
          )}
        >
          {!isConsultant && (
            <NextStepsCard
              duStatus={results.duStatus}
              du={results.du}
              testDate={testDate}
              intervalMonths={irrigator?.testIntervalMonths ?? DEFAULT_TEST_INTERVAL_MONTHS}
            />
          )}
          <ReportContent
            irrigatorType={irrigatorType}
            systemParams={systemParams}
            plan={plan}
            volumes={volumes}
            windSpeed={windSpeed}
            testDate={testDate}
            sections={sections}
            operationData={operationData}
            results={results}
            onPrint={() => window.print()}
            branding={profile}
            actions={savedId && (
              <ShareReportButton
                reportId={savedId}
                farmName={operationData.farmName}
                businessName={profile?.businessName}
                label={isConsultant ? 'Share with farmer' : 'Share report'}
              />
            )}
          />

          <div className="flex flex-col sm:flex-row gap-4 px-6 pb-8 no-print">
            <Button size="lg" className="flex-1" onClick={() => { reset(); setLocation('/'); }}>
              <RotateCcw className="w-5 h-5 mr-2" />
              Start New Test
            </Button>
          </div>
        </BillingPaywall>
      </motion.div>
    </AppLayout>
  );
}
