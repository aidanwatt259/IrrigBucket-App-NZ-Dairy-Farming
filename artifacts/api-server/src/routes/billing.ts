import { Router, type IRouter, type Request, type Response } from "express";
import { db, reportPurchasesTable, usersTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { isAdmin } from "../lib/admin";
import { parseAccountType, DEFAULT_ACCOUNT_TYPE } from "../lib/accountType";
import {
  getPlan,
  isPlanId,
  plansForAudience,
  subscriptionCoversAllReports,
  amountCents,
  type PlanId,
} from "../lib/billingPlans";
import { getRequestOrigin, getSafeReturnTo } from "../lib/origin";
import { getStripe, isStripeConfigured, paywallEnforced, upsertSubscriptionForUser } from "../lib/stripe";
import { supabase } from "../lib/supabase";

const router: IRouter = Router();

const PAYWALL_OFF = {
  error: "Billing is not open yet. Full reports are included during the beta.",
  code: "PAYWALL_OFF",
} as const;

function paymentIntentId(value: unknown): string | null {
  if (typeof value === "string" && value.startsWith("pi_")) return value;
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") return value.id;
  return null;
}

async function loadBillingUser(userId: string) {
  const [user] = await db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      accountType: usersTable.accountType,
      stripeCustomerId: usersTable.stripeCustomerId,
      subscriptionStatus: usersTable.subscriptionStatus,
      subscriptionPlan: usersTable.subscriptionPlan,
      subscriptionCurrentPeriodEnd: usersTable.subscriptionCurrentPeriodEnd,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return user ?? null;
}

async function hasReportPurchase(userId: string, reportId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: reportPurchasesTable.id })
    .from(reportPurchasesTable)
    .where(and(eq(reportPurchasesTable.userId, userId), eq(reportPurchasesTable.reportId, reportId)))
    .limit(1);
  return Boolean(row);
}

/** Insert a one-time unlock. Repeating the same Stripe payment does nothing. */
export async function recordReportPurchase(userId: string, reportId: string, paymentIntent: string): Promise<void> {
  await db
    .insert(reportPurchasesTable)
    .values({ userId, reportId, stripePaymentIntent: paymentIntent })
    .onConflictDoNothing({ target: reportPurchasesTable.stripePaymentIntent });
}

/**
 * Whether this request may see a full report.
 * With the paywall off (the beta default) everyone may.
 * With it on: an admin, a live subscription, or a purchase of `reportId`.
 */
export async function userHasPaidAccess(req: Request, reportId?: string): Promise<boolean> {
  if (!paywallEnforced()) return true;
  if (!req.user?.id) return false;
  if (isAdmin(req)) return true;
  const user = await loadBillingUser(req.user.id);
  if (!user) return false;
  if (subscriptionCoversAllReports(user.subscriptionPlan, user.subscriptionStatus)) return true;
  if (reportId && (await hasReportPurchase(user.id, reportId))) return true;
  return false;
}

/** "all" when every report is included; otherwise the report ids this user has bought. */
export async function paidReportScope(req: Request): Promise<"all" | Set<string>> {
  if (!req.user?.id || !paywallEnforced() || isAdmin(req)) return "all";
  const user = await loadBillingUser(req.user.id);
  if (!user) return new Set();
  if (subscriptionCoversAllReports(user.subscriptionPlan, user.subscriptionStatus)) return "all";
  const rows = await db
    .select({ reportId: reportPurchasesTable.reportId })
    .from(reportPurchasesTable)
    .where(eq(reportPurchasesTable.userId, user.id));
  return new Set(rows.map((row) => row.reportId));
}

async function ensureCustomer(user: NonNullable<Awaited<ReturnType<typeof loadBillingUser>>>): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const customer = await getStripe().customers.create({
    email: user.email ?? undefined,
    name: [user.firstName, user.lastName].filter(Boolean).join(" ") || undefined,
    metadata: { userId: user.id },
  });
  await db
    .update(usersTable)
    .set({ stripeCustomerId: customer.id, updatedAt: new Date() })
    .where(eq(usersTable.id, user.id));
  return customer.id;
}

router.get("/billing/status", async (req: Request, res: Response) => {
  const authenticated = req.isAuthenticated();
  const audience = parseAccountType(req.user?.accountType) ?? DEFAULT_ACCOUNT_TYPE;
  let plans;
  try {
    plans = plansForAudience(audience);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Invalid price configuration" });
    return;
  }
  const yearly = plans.find((plan) => plan.interval === "year") ?? plans[0];
  let status: string | null = null;
  let plan: string | null = null;
  let currentPeriodEnd: string | null = null;
  let hasAccess = !paywallEnforced();
  const reportId = typeof req.query.reportId === "string" ? req.query.reportId : "";
  let reportUnlocked: boolean | null = reportId ? false : null;

  if (authenticated && req.user) {
    if (isAdmin(req)) {
      hasAccess = true;
      status = "admin";
      if (reportId) reportUnlocked = true;
    } else {
      const user = await loadBillingUser(req.user.id);
      status = user?.subscriptionStatus ?? null;
      plan = user?.subscriptionPlan ?? null;
      currentPeriodEnd = user?.subscriptionCurrentPeriodEnd?.toISOString() ?? null;
      const covered = subscriptionCoversAllReports(plan, status);
      if (covered) hasAccess = true;
      if (reportId) {
        reportUnlocked = covered || (await hasReportPurchase(req.user.id, reportId));
        if (reportUnlocked) hasAccess = true;
      }
    }
  }

  res.setHeader("Cache-Control", "no-store");
  res.json({
    configured: isStripeConfigured(),
    paywallEnforced: paywallEnforced(),
    authenticated,
    hasAccess,
    accountType: audience,
    status,
    plan,
    currentPeriodEnd,
    reportUnlocked,
    plans,
    price: {
      amountNzd: yearly.amountNzd,
      currency: "nzd",
      interval: yearly.interval === "once" ? "once" : yearly.interval,
      display: yearly.display,
    },
  });
});

router.post("/billing/checkout", async (req: Request, res: Response) => {
  if (!req.isAuthenticated() || !req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (!paywallEnforced()) {
    res.status(403).json(PAYWALL_OFF);
    return;
  }
  if (!isStripeConfigured()) {
    res.status(503).json({ error: "Stripe is not configured" });
    return;
  }
  if (!isPlanId(req.body?.plan)) {
    res.status(400).json({ error: "Choose a plan" });
    return;
  }
  const planId: PlanId = req.body.plan;

  const user = await loadBillingUser(req.user.id);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const audience = parseAccountType(user.accountType) ?? DEFAULT_ACCOUNT_TYPE;
  const plan = getPlan(planId);
  if (plan.audience !== audience) {
    res.status(400).json({ error: "That plan is for a different account type" });
    return;
  }
  if (isAdmin(req)) {
    res.json({ url: getSafeReturnTo(req.body?.returnTo) });
    return;
  }

  const reportId = typeof req.body?.reportId === "string" ? req.body.reportId : "";
  if (plan.id === "single_report") {
    if (!/^[A-Za-z0-9-]{8,80}$/.test(reportId)) {
      res.status(400).json({ error: "A report is required for a single-report purchase" });
      return;
    }
    const { data: report } = await supabase
      .from("reports")
      .select("id, user_id, deleted_at")
      .eq("id", reportId)
      .maybeSingle();
    if (!report || report.deleted_at || report.user_id !== user.id) {
      res.status(404).json({ error: "This report hasn't finished syncing yet. Try again in a moment." });
      return;
    }
    if (await hasReportPurchase(user.id, reportId)) {
      res.json({ url: getSafeReturnTo(req.body?.returnTo) });
      return;
    }
  }

  const origin = getRequestOrigin(req);
  const returnTo = getSafeReturnTo(req.body?.returnTo);
  const stripe = getStripe();
  const customerId = await ensureCustomer(user);

  if (plan.mode === "subscription" && subscriptionCoversAllReports(user.subscriptionPlan, user.subscriptionStatus)) {
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/subscribe`,
    });
    res.json({ url: portal.url });
    return;
  }

  const success = `${origin}/subscribe?checkout=success&session_id={CHECKOUT_SESSION_ID}&returnTo=${encodeURIComponent(returnTo)}`;
  const cancel = `${origin}/subscribe?checkout=cancel&returnTo=${encodeURIComponent(returnTo)}`;
  const metadata: Record<string, string> = { userId: user.id, plan: plan.id };
  if (plan.id === "single_report") metadata.reportId = reportId;

  const session = await stripe.checkout.sessions.create({
    // stripe@18.5.0 speaks API 2025-08-27.basil, which uses "hosted".
    // "hosted_page" starts at stripe-node 21.
    ui_mode: "hosted",
    mode: plan.mode,
    billing_address_collection: "auto",
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: false },
    allow_promotion_codes: false,
    submit_type: "auto",
    origin_context: "web",
    customer: customerId,
    client_reference_id: user.id,
    success_url: success,
    cancel_url: cancel,
    metadata,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "nzd",
          unit_amount: amountCents(plan.amountNzd),
          ...(plan.mode === "subscription"
            ? { recurring: { interval: plan.interval === "month" ? "month" as const : "year" as const } }
            : {}),
          product_data: {
            name: `IrrigBucket ${plan.name}`,
            description: plan.id === "single_report"
              ? "Unlock one irrigation test report"
              : "Full irrigation test reports, PDF export, and sharing",
          },
        },
      },
    ],
    ...(plan.mode === "subscription"
      ? { subscription_data: { metadata }, payment_method_collection: "always" as const }
      : { payment_intent_data: { metadata } }),
    // Added in API 2026-03-25. Sent through; stripe-node 18's types do not list it yet.
    ...({ integration_identifier: "hosted_web_0001" } as unknown as Record<string, string>),
  });

  if (!session.url) {
    res.status(500).json({ error: "Could not create checkout session" });
    return;
  }
  res.json({ url: session.url });
});

router.post("/billing/confirm", async (req: Request, res: Response) => {
  if (!req.isAuthenticated() || !req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (!isStripeConfigured()) {
    res.status(503).json({ error: "Stripe is not configured" });
    return;
  }
  const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  if (!sessionId.startsWith("cs_")) {
    res.status(400).json({ error: "Invalid checkout session" });
    return;
  }

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  if (session.client_reference_id !== req.user.id && session.metadata?.userId !== req.user.id) {
    res.status(403).json({ error: "Checkout session does not belong to this user" });
    return;
  }
  if (session.payment_status !== "paid" && session.status !== "complete") {
    res.status(402).json({ error: "Payment not complete" });
    return;
  }

  if (session.mode === "payment") {
    const intent = paymentIntentId(session.payment_intent);
    const reportId = session.metadata?.reportId ?? "";
    if (!intent || !reportId) {
      res.status(400).json({ error: "This payment is not tied to a report" });
      return;
    }
    await recordReportPurchase(req.user.id, reportId, intent);
    res.json({ ok: true, status: "paid" });
    return;
  }

  if (!session.subscription) {
    res.status(400).json({ error: "No subscription on checkout session" });
    return;
  }
  const subscription = await getStripe().subscriptions.retrieve(
    typeof session.subscription === "string" ? session.subscription : session.subscription.id,
  );
  await upsertSubscriptionForUser(req.user.id, subscription);
  res.json({ ok: true, status: subscription.status });
});

router.post("/billing/portal", async (req: Request, res: Response) => {
  if (!req.isAuthenticated() || !req.user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (!isStripeConfigured()) {
    res.status(503).json({ error: "Stripe is not configured" });
    return;
  }
  const user = await loadBillingUser(req.user.id);
  if (!user?.stripeCustomerId) {
    res.status(400).json({ error: "No billing account yet" });
    return;
  }
  const portal = await getStripe().billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${getRequestOrigin(req)}/subscribe`,
  });
  res.json({ url: portal.url });
});

export default router;
