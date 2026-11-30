-- IrrigBucket — Farmer claims a consultant-created farm (Phase 7)
-- Run this in your Supabase project: Dashboard → SQL Editor → New Query
-- (or: node scripts/apply-supabase-migration.mjs supabase-farm-claims.sql)
--
-- A consultant shares a short code. A farmer account enters it and becomes a
-- member of that farm. The consultant stays the owner. Every statement is
-- additive and idempotent — safe to run more than once.

ALTER TABLE public.farms
  ADD COLUMN IF NOT EXISTS claim_code text;

-- One live code per farm, and one farm per code. Dropped farms can reuse a code.
CREATE UNIQUE INDEX IF NOT EXISTS farms_claim_code_live_idx
  ON public.farms (claim_code)
  WHERE claim_code IS NOT NULL AND deleted_at IS NULL;
