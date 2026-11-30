import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";

// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const sessionsTable = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const usersTable = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email"),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  // "farmer" | "consultant" (see AccountType in the API spec).
  accountType: varchar("account_type").notNull().default("farmer"),
  // Consultant business profile, printed on their reports and share pages.
  businessName: varchar("business_name"),
  businessContactName: varchar("business_contact_name"),
  businessPhone: varchar("business_phone"),
  businessEmail: varchar("business_email"),
  businessWebsite: varchar("business_website"),
  // Small data: URL (PNG/JPEG/WebP), size-capped by the API.
  businessLogo: text("business_logo"),
  stripeCustomerId: varchar("stripe_customer_id"),
  stripeSubscriptionId: varchar("stripe_subscription_id"),
  subscriptionStatus: varchar("subscription_status"),
  // consultant_monthly | consultant_yearly | farmer_yearly. Null on older subscriptions.
  subscriptionPlan: varchar("subscription_plan"),
  subscriptionCurrentPeriodEnd: timestamp("subscription_current_period_end", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

/** One-time unlock of a single report (farmer "pay for this report"). */
export const reportPurchasesTable = pgTable(
  "report_purchases",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: varchar("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reportId: varchar("report_id").notNull(),
    stripePaymentIntent: varchar("stripe_payment_intent").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("report_purchases_payment_intent_idx").on(table.stripePaymentIntent),
    index("report_purchases_user_report_idx").on(table.userId, table.reportId),
  ],
);

export type UpsertUser = typeof usersTable.$inferInsert;
export type User = typeof usersTable.$inferSelect;
