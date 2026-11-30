import assert from "node:assert/strict";
import { test } from "node:test";

import {
  amountCents,
  getPlan,
  isPlanId,
  plansForAudience,
  priceNzd,
  subscriptionCoversAllReports,
} from "./billingPlans";

test("unset prices use the approved defaults", () => {
  const env = {};
  assert.equal(priceNzd("consultant_monthly", env), 49);
  assert.equal(priceNzd("consultant_yearly", env), 490);
  assert.equal(priceNzd("farmer_yearly", env), 89);
  assert.equal(priceNzd("single_report", env), 25);
});

test("environment variables override a price", () => {
  const plan = getPlan("consultant_monthly", { PRICE_CONSULTANT_MONTHLY_NZD: "55" });
  assert.equal(plan.amountNzd, 55);
  assert.equal(plan.display, "$55 / month");
  assert.equal(amountCents(55), 5500);
});

test("a bad price is rejected", () => {
  assert.throws(() => priceNzd("farmer_yearly", { PRICE_FARMER_YEARLY_NZD: "0" }));
  assert.throws(() => priceNzd("single_report", { PRICE_SINGLE_REPORT_NZD: "abc" }));
});

test("each account sees only its own plans", () => {
  assert.deepEqual(plansForAudience("consultant", {}).map((p) => p.id), ["consultant_monthly", "consultant_yearly"]);
  assert.deepEqual(plansForAudience("farmer", {}).map((p) => p.id), ["farmer_yearly", "single_report"]);
});

test("subscription coverage", () => {
  assert.equal(subscriptionCoversAllReports("consultant_yearly", "active"), true);
  assert.equal(subscriptionCoversAllReports("farmer_yearly", "trialing"), true);
  assert.equal(subscriptionCoversAllReports(null, "active"), true);
  assert.equal(subscriptionCoversAllReports("farmer_yearly", "canceled"), false);
  assert.equal(subscriptionCoversAllReports("single_report", "active"), false);
  assert.equal(isPlanId("farmer_yearly"), true);
  assert.equal(isPlanId("pro"), false);
});
