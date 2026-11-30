import type { ReactNode } from "react";
import { useLocation } from "wouter";
import { Lock, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useBilling } from "@/hooks/use-billing";

interface BillingPaywallProps {
  children: ReactNode;
  returnTo: string;
  /** When set, a single-report purchase can unlock this report. */
  reportId?: string | null;
  /** Shown above the lock while the full report is paid. Hidden once they have access. */
  preview?: ReactNode;
  title?: string;
  description?: string;
}

export function BillingPaywall({
  children,
  returnTo,
  reportId,
  preview,
  title = "Unlock the full report",
  description = "The DU percentage above is free. A plan or a one-off purchase unlocks the charts, recommendations, PDF, and sharing.",
}: BillingPaywallProps) {
  const [, setLocation] = useLocation();
  const { isLoading, hasAccess, billingUnreachable, isAuthenticated, login } = useBilling(reportId);
  const plansUrl = `/subscribe?returnTo=${encodeURIComponent(returnTo)}${reportId ? `&reportId=${encodeURIComponent(reportId)}` : ""}`;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  if (hasAccess || billingUnreachable) return <>{children}</>;

  return (
    <>
      {preview}
      <Card className="max-w-lg mx-auto">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-display font-bold">{title}</h2>
          <p className="text-muted-foreground">{description}</p>
          {isAuthenticated ? (
            <Button size="lg" className="w-full" onClick={() => setLocation(plansUrl)}>
              See plans
            </Button>
          ) : (
            <Button size="lg" className="w-full" onClick={() => login(plansUrl)}>
              <LogIn className="w-4 h-4 mr-2" />
              Log in to see plans
            </Button>
          )}
        </CardContent>
      </Card>
    </>
  );
}
