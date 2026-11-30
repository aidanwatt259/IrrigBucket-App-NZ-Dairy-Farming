import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { Request, Response, NextFunction } from "express";

// Importing the router pulls in the database and Supabase clients, which
// throw at load when their env vars are missing. These values are never
// connected to: the cases below return before any query or Stripe call.
process.env.DATABASE_URL ??=
  "postgres://test:test@127.0.0.1:5432/billing-http-test";
process.env.SUPABASE_URL ??= "https://billing-http-test.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "billing-http-test-key";
// Assigned unconditionally: a real ADMIN_USER_ID in the environment would
// otherwise make the fake admin a normal user and trigger a database query.
process.env.ADMIN_USER_ID = "billing-http-test-admin";

const { default: express } = await import("express");
const { default: billingRouter } = await import("./billing");
const { handleStripeWebhook } = await import("./stripeWebhook");

type FakeUser = { id: string; accountType?: "farmer" | "consultant" };

let server: Server;
let baseUrl: string;
let currentUser: FakeUser | null = null;

function saveEnv(keys: string[]): Record<string, string | undefined> {
  return Object.fromEntries(keys.map((key) => [key, process.env[key]]));
}

function restoreEnv(saved: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

const PRICE_KEYS = [
  "PRICE_CONSULTANT_MONTHLY_NZD",
  "PRICE_CONSULTANT_YEARLY_NZD",
  "PRICE_FARMER_YEARLY_NZD",
  "PRICE_SINGLE_REPORT_NZD",
  "STRIPE_PAYWALL_ENABLED",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
];

before(async () => {
  const app = express();
  app.use("/api/stripe/webhook", express.raw({ type: "application/json" }), handleStripeWebhook);
  app.use(express.json());
  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.isAuthenticated = (() => currentUser !== null) as Request["isAuthenticated"];
    if (currentUser) {
      req.user = {
        id: currentUser.id,
        email: "billing-http@example.com",
        firstName: "Test",
        lastName: "User",
        profileImageUrl: null,
        accountType: currentUser.accountType,
      };
    }
    next();
  });
  app.use("/api", billingRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address === "string" || address === null) {
    throw new Error("Expected the test server to bind a TCP port");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  currentUser = null;
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

test("billing status while logged out offers farmer plans and does not charge", async () => {
  const saved = saveEnv(PRICE_KEYS);
  restoreEnv(Object.fromEntries(PRICE_KEYS.map((key) => [key, undefined])));
  currentUser = null;
  try {
    const res = await fetch(`${baseUrl}/api/billing/status`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      configured: boolean;
      paywallEnforced: boolean;
      authenticated: boolean;
      hasAccess: boolean;
      accountType: string;
      plans: { id: string; amountNzd: number; display: string }[];
    };
    assert.equal(body.configured, false);
    assert.equal(body.paywallEnforced, false);
    assert.equal(body.authenticated, false);
    assert.equal(body.hasAccess, true);
    assert.equal(body.accountType, "farmer");
    assert.deepEqual(
      body.plans.map((plan) => [plan.id, plan.amountNzd, plan.display]),
      [
        ["farmer_yearly", 89, "$89 / year"],
        ["single_report", 25, "$25 once"],
      ],
    );
  } finally {
    restoreEnv(saved);
  }
});

test("billing status for a consultant lists the consultant prices", async () => {
  const saved = saveEnv(PRICE_KEYS);
  restoreEnv(Object.fromEntries(PRICE_KEYS.map((key) => [key, undefined])));
  currentUser = { id: "billing-http-test-admin", accountType: "consultant" };
  try {
    const res = await fetch(`${baseUrl}/api/billing/status`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      hasAccess: boolean;
      accountType: string;
      status: string;
      plans: { id: string; amountNzd: number }[];
    };
    assert.equal(body.hasAccess, true);
    assert.equal(body.accountType, "consultant");
    assert.equal(body.status, "admin");
    assert.deepEqual(
      body.plans.map((plan) => [plan.id, plan.amountNzd]),
      [
        ["consultant_monthly", 49],
        ["consultant_yearly", 490],
      ],
    );
  } finally {
    currentUser = null;
    restoreEnv(saved);
  }
});

test("an env price override changes the amount the status endpoint quotes", async () => {
  const saved = saveEnv(PRICE_KEYS);
  process.env.PRICE_FARMER_YEARLY_NZD = "95";
  currentUser = null;
  try {
    const res = await fetch(`${baseUrl}/api/billing/status`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      plans: { id: string; amountNzd: number; display: string }[];
    };
    const yearly = body.plans.find((plan) => plan.id === "farmer_yearly");
    assert.equal(yearly?.amountNzd, 95);
    assert.equal(yearly?.display, "$95 / year");
  } finally {
    currentUser = null;
    restoreEnv(saved);
  }
});

test("checkout is refused while the paywall is off, even for a signed-in farmer", async () => {
  const saved = saveEnv(PRICE_KEYS);
  delete process.env.STRIPE_PAYWALL_ENABLED;
  currentUser = { id: "farmer-1", accountType: "farmer" };
  try {
    const res = await fetch(`${baseUrl}/api/billing/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        plan: "farmer_yearly",
        returnTo: "/results",
      }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, "PAYWALL_OFF");
  } finally {
    currentUser = null;
    restoreEnv(saved);
  }
});

test("checkout requires a session before it looks at the paywall", async () => {
  currentUser = null;
  const res = await fetch(`${baseUrl}/api/billing/checkout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ plan: "single_report", reportId: "report-12345678" }),
  });
  assert.equal(res.status, 401);
});

test("a logged-out status call reports the paywall once every Stripe switch is on", async () => {
  const saved = saveEnv(PRICE_KEYS);
  process.env.STRIPE_PAYWALL_ENABLED = "true";
  process.env.STRIPE_SECRET_KEY = "sk_test_billing_http";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_billing_http";
  currentUser = null;
  try {
    const res = await fetch(`${baseUrl}/api/billing/status`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      configured: boolean;
      paywallEnforced: boolean;
      hasAccess: boolean;
    };
    assert.equal(body.configured, true);
    assert.equal(body.paywallEnforced, true);
    assert.equal(body.hasAccess, false);
  } finally {
    currentUser = null;
    restoreEnv(saved);
  }
});

test("a webhook with a bad signature is rejected before any payment is recorded", async () => {
  const saved = saveEnv(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]);
  process.env.STRIPE_SECRET_KEY = "sk_test_billing_http";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_billing_http";
  try {
    const res = await fetch(`${baseUrl}/api/stripe/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": "t=1,v1=not-a-real-signature",
      },
      body: JSON.stringify({ type: "checkout.session.completed" }),
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error?: string };
    assert.equal(body.error, "Invalid signature");
  } finally {
    restoreEnv(saved);
  }
});

test("any one missing Stripe switch keeps the paywall off", async () => {
  const saved = saveEnv(PRICE_KEYS);
  process.env.STRIPE_PAYWALL_ENABLED = "true";
  process.env.STRIPE_SECRET_KEY = "sk_test_billing_http";
  delete process.env.STRIPE_WEBHOOK_SECRET;
  currentUser = null;
  try {
    const res = await fetch(`${baseUrl}/api/billing/status`);
    const body = (await res.json()) as { paywallEnforced: boolean; hasAccess: boolean };
    assert.equal(body.paywallEnforced, false);
    assert.equal(body.hasAccess, true);
  } finally {
    restoreEnv(saved);
  }
});
