import { Router, type IRouter, type Request, type Response } from "express";
import { parseAccountType, DEFAULT_ACCOUNT_TYPE } from "../lib/accountType";
import { isAdmin } from "../lib/admin";
import { canEditFarm } from "../lib/farmUpsert";
import { decideClaim, generateClaimCode, isClaimCode, normalizeClaimCode } from "../lib/farmClaim";
import { getRequestOrigin } from "../lib/origin";
import { respondSupabaseError, supabase, type FarmRole } from "../lib/supabase";
import { fetchFarm, getFarmRole, isUuid, toFarmResponse, toIrrigatorResponse } from "./farms";

const router: IRouter = Router();

const MISSING_COLUMN_CODES = new Set(["42703", "PGRST204"]);

const NOT_SET_UP = {
  error: "Farm claims aren't set up yet. Run supabase-farm-claims.sql in Supabase.",
  code: "CLAIM_NOT_SET_UP",
} as const;

function errorCode(error: unknown): string {
  return String((error as { code?: unknown })?.code ?? "");
}

function claimUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/join/${code}`;
}

function requireUser(req: Request, res: Response): string | null {
  if (!req.isAuthenticated() || !req.user) {
    res.status(401).json({ error: "Authentication required" });
    return null;
  }
  return req.user.id;
}

async function editableFarm(req: Request, res: Response, farmId: string) {
  const userId = requireUser(req, res);
  if (!userId) return null;
  if (!isUuid(farmId)) {
    res.status(400).json({ error: "Invalid farm" });
    return null;
  }
  const farm = await fetchFarm(farmId);
  if (!farm || farm.deleted_at) {
    res.status(404).json({ error: "Farm not found" });
    return null;
  }
  const role = await getFarmRole(farmId, userId);
  if (!isAdmin(req) && !canEditFarm(role)) {
    res.status(403).json({ error: "Only the consultant who owns this farm can invite a farmer" });
    return null;
  }
  return farm;
}

router.post("/farms/:id/claim-code", async (req, res) => {
  try {
    const farm = await editableFarm(req, res, String(req.params.id));
    if (!farm) return;
    const rotate = req.body?.rotate === true;
    let code = rotate ? "" : (farm.claim_code ?? "");
    if (!isClaimCode(code)) {
      for (let attempt = 0; attempt < 5; attempt++) {
        code = generateClaimCode();
        const { error } = await supabase.from("farms").update({ claim_code: code }).eq("id", farm.id);
        if (!error) break;
        if (MISSING_COLUMN_CODES.has(errorCode(error))) {
          res.status(503).json(NOT_SET_UP);
          return;
        }
        if (error.code !== "23505" || attempt === 4) throw error;
      }
    }
    res.json({ code, url: claimUrl(getRequestOrigin(req), code) });
  } catch (err) {
    if (MISSING_COLUMN_CODES.has(errorCode(err))) {
      res.status(503).json(NOT_SET_UP);
      return;
    }
    respondSupabaseError(res, err, "Supabase claim code error:", {
      status: 500,
      error: "Failed to create a claim code",
    });
  }
});

router.delete("/farms/:id/claim-code", async (req, res) => {
  try {
    const farm = await editableFarm(req, res, String(req.params.id));
    if (!farm) return;
    const { error } = await supabase.from("farms").update({ claim_code: null }).eq("id", farm.id);
    if (error) throw error;
    res.json({ ok: true });
  } catch (err) {
    if (MISSING_COLUMN_CODES.has(errorCode(err))) {
      res.status(503).json(NOT_SET_UP);
      return;
    }
    respondSupabaseError(res, err, "Supabase claim code revoke error:", {
      status: 500,
      error: "Failed to revoke the claim code",
    });
  }
});

router.post("/farms/claim", async (req, res) => {
  const userId = requireUser(req, res);
  if (!userId) return;
  const code = normalizeClaimCode(req.body?.code);
  if (!isClaimCode(code)) {
    res.status(400).json({ error: "Enter the 8-character code from your consultant" });
    return;
  }

  try {
    const { data: farm, error } = await supabase
      .from("farms")
      .select("*")
      .eq("claim_code", code)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!farm) {
      res.status(404).json({ error: "That code doesn't match a farm" });
      return;
    }

    const existingRole = await getFarmRole(farm.id, userId);
    const accountType = parseAccountType(req.user?.accountType) ?? DEFAULT_ACCOUNT_TYPE;
    const decision = decideClaim({ accountType, existingRole });
    if (decision === "wrong_account") {
      res.status(400).json({ error: "Switch this account to Farmer, then enter the code again" });
      return;
    }

    let role: FarmRole = existingRole ?? "farmer";
    if (decision === "join") {
      const { error: memberError } = await supabase
        .from("farm_members")
        .insert({ farm_id: farm.id, user_id: userId, role: "farmer" });
      if (memberError && memberError.code !== "23505") throw memberError;
      role = "farmer";
    }

    const { data: irrigators, error: irrigatorError } = await supabase
      .from("irrigators")
      .select("*")
      .eq("farm_id", farm.id)
      .is("deleted_at", null);
    if (irrigatorError) throw irrigatorError;

    res.json({
      farm: toFarmResponse(farm, role),
      irrigators: (irrigators ?? []).map(toIrrigatorResponse),
    });
  } catch (err) {
    if (MISSING_COLUMN_CODES.has(errorCode(err))) {
      res.status(503).json(NOT_SET_UP);
      return;
    }
    respondSupabaseError(res, err, "Supabase farm claim error:", {
      status: 500,
      error: "Failed to join the farm",
    });
  }
});

export default router;
