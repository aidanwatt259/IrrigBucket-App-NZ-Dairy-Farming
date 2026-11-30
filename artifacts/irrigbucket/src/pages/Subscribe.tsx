import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Check, CreditCard, Droplet, Loader2, ShieldCheck } from "lucide-react";
import type { BillingPlan } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useBilling } from "@/hooks/use-billing";

const INCLUDED = [
  "Distribution uniformity (DU %) and Pass / Attention / Fail stay free",
  "A plan or a single-report purchase unlocks the full report, the PDF, and sharing",
  "Prices exclude GST",
];

export default function Subscribe() {
  const [, setLocation] = useLocation();
  const params = new URLSearchParams(window.location.search);
  const returnTo = params.get("returnTo") || "/";
  const reportId = params.get("reportId");
  const checkout = params.get("checkout");
  const sessionId = params.get("session_id");
  const {
    isLoading,
    hasAccess,
    paywallEnforced,
    isAuthenticated,
    login,
    startCheckout,
    confirmCheckout,
    openPortal,
    plans,
    status,
    error,
  } = useBilling(reportId);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const subscriptionActive = isAuthenticated &&
    (status?.status === "active" || status?.status === "trialing");
  const adminAccess = isAuthenticated && status?.status === "admin";
  const askingForPayment = paywallEnforced && !hasAccess && !adminAccess;

  useEffect(() => {
    if (checkout !== "success" || !sessionId || !isAuthenticated || hasAccess) return;
    void confirmCheckout(sessionId).catch((err: Error) => setActionError(err.message));
  }, [checkout, sessionId, isAuthenticated, hasAccess, confirmCheckout]);

  useEffect(() => {
    if (checkout === "success" && hasAccess && !isLoading && paywallEnforced) {
      setLocation(returnTo.startsWith("/") ? returnTo : "/");
    }
  }, [checkout, hasAccess, isLoading, paywallEnforced, returnTo, setLocation]);

  async function handleSubscribe(plan: BillingPlan) {
    setActionError(null);
    if (!isAuthenticated) {
      const next = `/subscribe?returnTo=${encodeURIComponent(returnTo)}${reportId ? `&reportId=${encodeURIComponent(reportId)}` : ""}`;
      login(next);
      return;
    }
    setBusyPlan(plan.id);
    try {
      await startCheckout(plan.id, returnTo, plan.id === "single_report" ? reportId : undefined);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Checkout failed");
      setBusyPlan(null);
    }
  }

  async function handlePortal() {
    setActionError(null);
    setBusyPlan("portal");
    try {
      await openPortal();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not open billing portal");
      setBusyPlan(null);
    }
  }

  const goBack = () => setLocation(returnTo.startsWith("/") ? returnTo : "/");

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-[var(--offline-banner-h,0px)] z-50 w-full bg-white border-b border-border/50 shadow-sm">
        <div className="max-w-3xl mx-auto w-full px-4 sm:px-6">
          <div className="flex items-center gap-3 h-16">
            <button
              onClick={() => setLocation("/")}
              className="p-2 -ml-2 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Go back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="bg-primary/10 p-2 rounded-xl text-primary">
                <Droplet className="w-5 h-5 fill-primary" />
              </div>
              <span className="font-display font-bold text-xl tracking-tight">
                Irrig<span className="text-primary">Bucket</span>
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-12">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          {checkout === "cancel" && (
            <p className="text-sm text-center text-muted-foreground bg-muted rounded-xl px-4 py-3">
              Checkout was cancelled. You can subscribe whenever you are ready.
            </p>
          )}

          <div className="text-center">
            <h1 className="text-3xl font-display font-extrabold">Plans</h1>
            <p className="text-muted-foreground mt-2">
              {askingForPayment
                ? "The DU percentage is free. A plan unlocks the full report."
                : "Full reports are included during the beta. You will not be asked to pay."}
            </p>
          </div>

          <ul className="space-y-2 text-sm">
            {INCLUDED.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {error && <p className="text-sm text-destructive text-center">{error}</p>}
          {actionError && <p className="text-sm text-destructive text-center">{actionError}</p>}
          {status && !status.configured && askingForPayment && (
            <p className="text-xs text-muted-foreground text-center">
              Checkout is not available yet. No payment is required at this time.
            </p>
          )}

          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : (
            <div className="space-y-3">
              {plans.map((plan) => (
                <Card key={plan.id}>
                  <CardContent className="p-5 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold">{plan.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {plan.id === "single_report" ? "Unlocks this report only" : "Every report on this account"}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-display font-bold">{plan.display}</p>
                      {askingForPayment && (plan.id !== "single_report" || reportId) && (
                        <Button
                          size="sm"
                          className="mt-2"
                          disabled={Boolean(busyPlan) || !status?.configured}
                          onClick={() => void handleSubscribe(plan)}
                          data-testid={`checkout-${plan.id}`}
                        >
                          {busyPlan === plan.id ? <Loader2 className="w-4 h-4 animate-spin" /> : isAuthenticated ? "Continue" : "Log in"}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
              {askingForPayment && !reportId && (
                <p className="text-xs text-muted-foreground text-center">
                  Open a report to buy just that one.
                </p>
              )}
            </div>
          )}

          {!isLoading && !askingForPayment && (
            <div className="space-y-3">
              <div className="flex items-center justify-center gap-2 text-sm text-primary font-semibold">
                <ShieldCheck className="w-4 h-4" />
                {adminAccess
                  ? "Administrator access — no subscription required"
                  : subscriptionActive
                    ? "Your subscription is active"
                    : "Included in the beta — no subscription required"}
              </div>
              <Button className="w-full" onClick={goBack}>Continue</Button>
              {subscriptionActive && status?.configured && !adminAccess && (
                <Button variant="outline" className="w-full" disabled={Boolean(busyPlan)} onClick={() => void handlePortal()}>
                  <CreditCard className="w-4 h-4 mr-2" />
                  Manage billing
                </Button>
              )}
            </div>
          )}
        </motion.div>
      </main>
    </div>
  );
}
