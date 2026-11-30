import { useCallback, useEffect, useState } from "react";
import {
  createBillingCheckout,
  createBillingPortal,
  getBillingStatus,
  type BillingPlan,
  type BillingStatus,
} from "@workspace/api-client-react";
import { useAuth } from "@workspace/replit-auth-web";

export type { BillingPlan, BillingStatus };

const BILLING_CACHE_KEY = "irrigbucket-billing-status";

/** A cached reply from before the paywall flag existed must not lock a beta tester out. */
function normalize(data: BillingStatus): BillingStatus {
  const paywallEnforced = data.paywallEnforced === true;
  return {
    ...data,
    paywallEnforced,
    hasAccess: paywallEnforced ? Boolean(data.hasAccess) : true,
    plans: data.plans ?? [],
  };
}

function readBillingCache(): BillingStatus | null {
  try {
    const raw = sessionStorage.getItem(BILLING_CACHE_KEY);
    if (!raw) return null;
    return normalize(JSON.parse(raw) as BillingStatus);
  } catch {
    return null;
  }
}

function writeBillingCache(data: BillingStatus) {
  try {
    sessionStorage.setItem(BILLING_CACHE_KEY, JSON.stringify(data));
  } catch {
    // storage unavailable
  }
}

export function useBilling(reportId?: string | null) {
  const { isAuthenticated, isLoading: authLoading, login, user } = useAuth();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = normalize(await getBillingStatus(
        reportId ? { reportId } : undefined,
        { credentials: "include" },
      ));
      writeBillingCache(data);
      setStatus(data);
    } catch {
      setError("Could not load billing status");
      setStatus(readBillingCache());
    } finally {
      setIsLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    if (authLoading) return;
    void refresh();
  }, [authLoading, isAuthenticated, refresh]);

  const startCheckout = useCallback(async (plan: string, returnTo = "/results", purchaseReportId?: string | null) => {
    const data = await createBillingCheckout(
      { plan: plan as BillingPlan["id"], returnTo, reportId: purchaseReportId || undefined },
      { credentials: "include" },
    );
    if (!data.url) throw new Error("Could not start checkout");
    window.location.href = data.url;
  }, []);

  const confirmCheckout = useCallback(async (sessionId: string) => {
    const res = await fetch("/api/billing/confirm", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      throw new Error(data.error || "Could not confirm payment");
    }
    await refresh();
  }, [refresh]);

  const openPortal = useCallback(async () => {
    const data = await createBillingPortal({ credentials: "include" });
    if (!data.url) throw new Error("Could not open billing portal");
    window.location.href = data.url;
  }, []);

  return {
    user,
    login,
    isAuthenticated,
    authLoading,
    status,
    isLoading: authLoading || isLoading,
    error,
    refresh,
    startCheckout,
    confirmCheckout,
    openPortal,
    hasAccess: status ? status.hasAccess : true,
    paywallEnforced: status?.paywallEnforced === true,
    billingUnreachable: Boolean(error) && !status,
    plans: status?.plans ?? [],
  };
}
