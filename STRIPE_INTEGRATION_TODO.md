# Stripe Checkout setup

Hosted Checkout is already wired in [artifacts/api-server/src/routes/billing.ts](artifacts/api-server/src/routes/billing.ts). A signed-in user starts checkout from the Plans page. The API creates a Checkout Session and the browser is sent to Stripe. After payment, Stripe calls the existing webhook, which records a subscription or a single-report purchase.

The paywall is still off. Beta testers are not asked to pay until `STRIPE_PAYWALL_ENABLED` is `true` and both Stripe secrets are set.

## Values to Replace

The Checkout Session call has no sample placeholders left. These fields already use IrrigBucket’s live values, so they were not overwritten:

**Files:**
- [artifacts/api-server/src/routes/billing.ts](artifacts/api-server/src/routes/billing.ts)

| Field | Current value | What it does |
|-------|---------------|--------------|
| mode | `payment` for a single report, `subscription` for the monthly and yearly plans | Matches the plan the user picked. |
| success_url | `{your site}/subscribe?checkout=success&session_id={CHECKOUT_SESSION_ID}&returnTo=...` | Returns to Plans, then confirms the session. Keep `{CHECKOUT_SESSION_ID}`. |
| cancel_url | `{your site}/subscribe?checkout=cancel&returnTo=...` | Returns to Plans if they leave Checkout. |
| line_items | `price_data` in NZD from the plan prices (`$49` / `$490` / `$89` / `$25`, excluding GST) | Amounts come from the `PRICE_*_NZD` environment variables. This is not a `price_...` id. |

You do not need to paste Dashboard Price IDs for checkout to charge the right amount. The products you created in Stripe are for your own catalogue. Checkout builds the line from the plan the app already knows.

## Configured Parameters

These match the Checkout Studio settings. `ui_mode` is `hosted` because this repo uses `stripe@18.5.0` (API `2025-08-27.basil`). `hosted_page` belongs to stripe-node 21 and later.

**Files:**
- [artifacts/api-server/src/routes/billing.ts](artifacts/api-server/src/routes/billing.ts)

| Parameter | Value |
|-----------|-------|
| ui_mode | hosted |
| billing_address_collection | auto |
| phone_number_collection.enabled | false |
| automatic_tax.enabled | false |
| allow_promotion_codes | false |
| payment_method_collection | always, and only when mode is subscription |
| submit_type | auto |
| integration_identifier | hosted_web_0001 |
| origin_context | web |

`integration_identifier` was added to the Stripe API on 2026-03-25. This SDK’s pinned API version is older, so Stripe may answer “unknown parameter” when a session is created. If that happens, upgrade `stripe` to 21 or newer and change `ui_mode` from `hosted` to `hosted_page`.

The call still sends `customer`, `client_reference_id`, `metadata`, and subscription or payment-intent metadata. Checkout Studio does not list those. They are how a completed payment is tied to the IrrigBucket user, plan, and report.

## Setup and next steps

Server environment variables, names unchanged:

| Name | Role |
|------|------|
| `STRIPE_SECRET_KEY` | Secret key. Server only. Not a `VITE_` variable. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for `POST /api/stripe/webhook`. |
| `STRIPE_PAYWALL_ENABLED` | Leave unset, or anything other than `true`, while the beta should stay free. |

No publishable key is required. Customers pay on Stripe’s hosted page, not in the browser with Stripe.js.

The webhook endpoint must be `https://<your app>/api/stripe/webhook` and should send `checkout.session.completed` plus the subscription created, updated, and deleted events.

Test cards, with the paywall still off, will not be offered. When you turn the paywall on, use Stripe test keys and card `4242 4242 4242 4242`, any future expiry, and any CVC. See [Stripe testing](https://docs.stripe.com/testing).

Before charging anyone:

1. Run `pnpm --filter @workspace/db push` on Replit so `users.subscription_plan` and `report_purchases` exist.
2. Confirm the webhook signing secret matches the endpoint.
3. Set `STRIPE_PAYWALL_ENABLED` to `true` only when you want testers to see prices as a paywall.

Help: [support.stripe.com](https://support.stripe.com) and [docs.stripe.com/mcp](https://docs.stripe.com/mcp).
