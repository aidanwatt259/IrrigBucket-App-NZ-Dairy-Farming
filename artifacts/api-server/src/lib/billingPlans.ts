/**
 * Prices are NZD, excluding GST. Change them with environment variables — no
 * code edit — then restart the API:
 *   PRICE_CONSULTANT_MONTHLY_NZD
 *   PRICE_CONSULTANT_YEARLY_NZD
 *   PRICE_FARMER_YEARLY_NZD
 *   PRICE_SINGLE_REPORT_NZD
 * Stripe Tax can add GST at checkout.
 */

export type PlanId = "consultant_monthly" | "consultant_yearly" | "farmer_yearly" | "single_report";

export type AccountAudience = "farmer" | "consultant";

export interface BillingPlan {
  id: PlanId;
  name: string;
  audience: AccountAudience;
  /** month/year bill again; once is a single report. */
  interval: "month" | "year" | "once";
  mode: "subscription" | "payment";
  amountNzd: number;
  currency: "nzd";
  display: string;
}

const DEFAULTS: Record<PlanId, number> = {
  consultant_monthly: 49,
  consultant_yearly: 490,
  farmer_yearly: 89,
  single_report: 25,
};

const ENV_KEYS: Record<PlanId, string> = {
  consultant_monthly: "PRICE_CONSULTANT_MONTHLY_NZD",
  consultant_yearly: "PRICE_CONSULTANT_YEARLY_NZD",
  farmer_yearly: "PRICE_FARMER_YEARLY_NZD",
  single_report: "PRICE_SINGLE_REPORT_NZD",
};

const COPY: Record<PlanId, Omit<BillingPlan, "amountNzd" | "currency" | "display">> = {
  consultant_monthly: {
    id: "consultant_monthly",
    name: "Consultant monthly",
    audience: "consultant",
    interval: "month",
    mode: "subscription",
  },
  consultant_yearly: {
    id: "consultant_yearly",
    name: "Consultant yearly",
    audience: "consultant",
    interval: "year",
    mode: "subscription",
  },
  farmer_yearly: {
    id: "farmer_yearly",
    name: "Farmer yearly",
    audience: "farmer",
    interval: "year",
    mode: "subscription",
  },
  single_report: {
    id: "single_report",
    name: "Single report",
    audience: "farmer",
    interval: "once",
    mode: "payment",
  },
};

export function isPlanId(value: unknown): value is PlanId {
  return value === "consultant_monthly" || value === "consultant_yearly" || value === "farmer_yearly" || value === "single_report";
}

/** Read one price. Unset uses the approved default. A bad value throws so a typo cannot silently undercharge. */
export function priceNzd(id: PlanId, env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[ENV_KEYS[id]];
  if (raw == null || raw.trim() === "") return DEFAULTS[id];
  const nzd = Number(raw);
  if (!Number.isFinite(nzd) || nzd <= 0) {
    throw new Error(`${ENV_KEYS[id]} must be a positive number`);
  }
  return nzd;
}

export function amountCents(nzd: number): number {
  return Math.round(nzd * 100);
}

export function formatNzd(amountNzd: number): string {
  return new Intl.NumberFormat("en-NZ", {
    style: "currency",
    currency: "NZD",
    maximumFractionDigits: amountNzd % 1 === 0 ? 0 : 2,
  }).format(amountNzd);
}

function displayFor(plan: Omit<BillingPlan, "display" | "currency">): string {
  const money = formatNzd(plan.amountNzd);
  if (plan.interval === "month") return `${money} / month`;
  if (plan.interval === "year") return `${money} / year`;
  return `${money} once`;
}

export function getPlan(id: PlanId, env: NodeJS.ProcessEnv = process.env): BillingPlan {
  const amountNzd = priceNzd(id, env);
  const base = { ...COPY[id], amountNzd, currency: "nzd" as const };
  return { ...base, display: displayFor(base) };
}

export function plansForAudience(audience: AccountAudience, env: NodeJS.ProcessEnv = process.env): BillingPlan[] {
  const ids: PlanId[] = audience === "consultant"
    ? ["consultant_monthly", "consultant_yearly"]
    : ["farmer_yearly", "single_report"];
  return ids.map((id) => getPlan(id, env));
}

/** A live subscription unlocks every report. A one-off purchase does not. */
export function subscriptionCoversAllReports(plan: string | null | undefined, status: string | null | undefined): boolean {
  const active = status === "active" || status === "trialing";
  if (!active) return false;
  // Older annual subscriptions have no plan id and still count.
  if (!plan) return true;
  return plan === "consultant_monthly" || plan === "consultant_yearly" || plan === "farmer_yearly";
}
